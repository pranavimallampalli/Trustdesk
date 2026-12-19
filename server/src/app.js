import express from 'express';
import cors from 'cors';
import { getDb } from './db/client.js';
import { initSchema } from './db/schema.js';
import { seedFixturePack } from './db/seedLoader.js';
import { createPolicyRepository } from './repositories/policyRepository.js';
import { createTransactionRepository } from './repositories/transactionRepository.js';
import { createApprovalRepository } from './repositories/approvalRepository.js';
import { createCaseRepository } from './repositories/caseRepository.js';
import { loadReasonCodes } from './config/reasonCodes.js';
import { createLlmProvider } from './services/llm/provider.js';
import { createEvaluator, validateEvaluateRequest } from './services/evaluator.js';

let initPromise = null;

/**
 * Ensures schema (and optional idempotent seed on empty DB) runs once per process/cold start.
 * Safe for both local server and Vercel serverless cold starts.
 */
export async function ensureDbReady(db = getDb()) {
  if (!initPromise) {
    initPromise = (async () => {
      loadReasonCodes();
      await initSchema(db);
      const countRes = await db.execute('SELECT COUNT(*) AS cnt FROM policies');
      const count = Number(countRes.rows[0]?.cnt ?? 0);
      if (count === 0) {
        await seedFixturePack(db);
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://trustdesk-app.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function getAllowedOrigins() {
  const configured = process.env.ALLOWED_ORIGINS;
  if (!configured) return new Set(DEFAULT_ALLOWED_ORIGINS);
  return new Set(
    configured
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean)
  );
}

/**
 * Lightweight zero-dependency per-instance sliding-window rate limiter.
 * Protects paid Gemini API calls and DB writes from basic burst abuse.
 * Note: For global cross-instance enforcement on Vercel, pair with Vercel WAF rules.
 */
function createRateLimiter({ windowMs = 60_000, maxRequests = 30 } = {}) {
  const hits = new Map();

  return (req, res, next) => {
    const now = Date.now();
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const key = forwarded || req.ip || req.socket?.remoteAddress || 'unknown';

    const timestamps = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    if (timestamps.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - timestamps[0])) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Rate limit exceeded. Please retry shortly.',
        retry_after_seconds: retryAfterSec,
      });
      return;
    }

    timestamps.push(now);
    hits.set(key, timestamps);

    // Opportunistic bound so map cannot grow unboundedly
    if (hits.size > 1000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) hits.delete(k);
      }
    }
    next();
  };
}

export function createApp({
  db = null,
  llmProvider = null,
  enableLlmExplanation = true,
  autoInit = true,
  rateLimitMax = 30,
  rateLimitWindowMs = 60_000,
} = {}) {
  const app = express();
  const allowedOrigins = getAllowedOrigins();
  const evaluateLimiter = createRateLimiter({
    windowMs: rateLimitWindowMs,
    maxRequests: rateLimitMax,
  });

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / server-to-server requests with no Origin header
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      methods: ['GET', 'POST', 'OPTIONS'],
    })
  );
  app.use(express.json({ limit: '64kb' }));

  const resolveDb = () => db || getDb();
  const resolveLlm = () => llmProvider || createLlmProvider();

  if (autoInit) {
    app.use(async (_req, res, next) => {
      try {
        await ensureDbReady(resolveDb());
        next();
      } catch (err) {
        console.error('[trustdesk] db_init_failed:', err?.name || 'Error');
        res.status(500).json({ error: 'Database initialization failed' });
      }
    });
  }

  // Internal health check (not part of Problem 2 response schema)
  app.get('/api/health', async (_req, res) => {
    try {
      const database = resolveDb();
      const provider = resolveLlm();
      await database.execute('SELECT 1 AS ok');
      const policiesRes = await database.execute('SELECT COUNT(*) AS cnt FROM policies');
      res.json({
        status: 'ok',
        db: 'connected',
        policies_loaded: Number(policiesRes.rows[0]?.cnt ?? 0),
        llm_provider: provider.name,
        llm_configured: provider.isConfigured(),
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({ status: 'error', db: 'unavailable' });
    }
  });

  // Evaluate a customer request through the hybrid pipeline.
  // Returns the EXACT six-field Problem 2 JSON contract by default.
  // Pass ?include_audit=true to receive { result, audit } for internal reviewer views.
  app.post('/api/evaluate', evaluateLimiter, async (req, res) => {
    const validation = validateEvaluateRequest(req.body);
    if (!validation.valid) {
      res.status(400).json({
        error: 'Invalid evaluation request',
        details: validation.errors,
      });
      return;
    }

    try {
      const evaluator = createEvaluator({
        db: resolveDb(),
        llmProvider: resolveLlm(),
        enableLlmExplanation,
      });
      const { result, audit } = await evaluator.evaluateCase(req.body);

      const includeAudit = req.query.include_audit === 'true';
      if (includeAudit) {
        res.status(200).json({ result, audit });
        return;
      }

      res.status(200).json(result);
    } catch {
      // Never leak API keys, stack traces, or raw customer messages in HTTP errors
      res.status(500).json({ error: 'Evaluation failed due to an internal error' });
    }
  });

  // Internal case history endpoints
  app.get('/api/cases', async (req, res) => {
    try {
      const caseRepo = createCaseRepository(resolveDb());
      const decision =
        typeof req.query.decision === 'string' && req.query.decision.trim().length > 0
          ? req.query.decision.trim()
          : undefined;
      const pairGroupId =
        typeof req.query.pair_group_id === 'string' && req.query.pair_group_id.trim().length > 0
          ? req.query.pair_group_id.trim()
          : undefined;

      const cases = await caseRepo.listCases({ decision, pairGroupId });
      res.json({ cases });
    } catch {
      res.status(500).json({ error: 'Failed to list cases' });
    }
  });

  app.get('/api/cases/:caseId', async (req, res) => {
    try {
      const caseRepo = createCaseRepository(resolveDb());
      const caseRecord = await caseRepo.getCaseWithLatestEvaluation(req.params.caseId);
      if (!caseRecord) {
        res.status(404).json({ error: 'Case not found' });
        return;
      }
      res.json(caseRecord);
    } catch {
      res.status(500).json({ error: 'Failed to retrieve case' });
    }
  });

  // Handle oversized & malformed JSON request bodies cleanly
  app.use((err, _req, res, next) => {
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload exceeds 64KB limit' });
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON request body' });
      return;
    }
    next(err);
  });

  // Internal read-only record inspector (policies, transactions, approvals, cases)
  app.get('/api/records', async (_req, res) => {
    try {
      const database = resolveDb();
      const policyRepo = createPolicyRepository(database);
      const txnRepo = createTransactionRepository(database);
      const approvalRepo = createApprovalRepository(database);
      const caseRepo = createCaseRepository(database);

      const [policies, transactions, approvals, approvalRegister, cases] = await Promise.all([
        policyRepo.listAll(),
        txnRepo.listAll(),
        approvalRepo.listAll(),
        approvalRepo.getRegisterStatus('approvals'),
        caseRepo.listCases(),
      ]);

      res.json({
        policies,
        transactions,
        approvals,
        register_statuses: { approvals: approvalRegister },
        cases,
      });
    } catch (err) {
      console.error('[trustdesk] records_read_failed:', err?.name || 'Error');
      res.status(500).json({ error: 'Failed to read records' });
    }
  });

  return app;
}

export default createApp;
