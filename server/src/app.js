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

export function createApp({
  db = null,
  llmProvider = null,
  enableLlmExplanation = true,
  autoInit = true,
} = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const resolveDb = () => db || getDb();
  const resolveLlm = () => llmProvider || createLlmProvider();

  if (autoInit) {
    app.use(async (_req, res, next) => {
      try {
        await ensureDbReady(resolveDb());
        next();
      } catch (err) {
        res.status(500).json({ error: 'Database initialization failed', detail: err.message });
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
  app.post('/api/evaluate', async (req, res) => {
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

  // Handle malformed JSON request bodies cleanly
  app.use((err, _req, res, next) => {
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
      res.status(500).json({ error: 'Failed to read records', detail: err.message });
    }
  });

  return app;
}

export default createApp;
