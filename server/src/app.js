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

export function createApp({ db = null, autoInit = true } = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const resolveDb = () => db || getDb();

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
      await database.execute('SELECT 1 AS ok');
      const policiesRes = await database.execute('SELECT COUNT(*) AS cnt FROM policies');
      res.json({
        status: 'ok',
        db: 'connected',
        policies_loaded: Number(policiesRes.rows[0]?.cnt ?? 0),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(503).json({ status: 'error', db: 'unavailable', detail: err.message });
    }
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
