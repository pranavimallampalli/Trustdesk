import assert from 'node:assert/strict';
import http from 'node:http';
import { createClient } from '@libsql/client';
import { createClient as createWebClient } from '@libsql/client/web';

import { initSchema } from '../src/db/schema.js';
import { seedFixturePack } from '../src/db/seedLoader.js';
import { createPolicyRepository } from '../src/repositories/policyRepository.js';
import { createTransactionRepository } from '../src/repositories/transactionRepository.js';
import { createApprovalRepository } from '../src/repositories/approvalRepository.js';
import { createCaseRepository } from '../src/repositories/caseRepository.js';
import { createRecordRetriever } from '../src/services/recordRetriever.js';
import { createApp } from '../src/app.js';
import { REGISTER_STATUSES } from '../src/config/contract.js';

// 1. Time-boxed Turso/libSQL + Vercel serverless compatibility check
assert.equal(typeof createClient, 'function', '@libsql/client must export createClient');
assert.equal(typeof createWebClient, 'function', '@libsql/client/web must export createClient (for Vercel/edge/HTTP mode)');

// In-memory libSQL DB verifies pure SQLite-compatible execution without native addons
const db = createClient({ url: ':memory:' });
await initSchema(db);
const seeded = await seedFixturePack(db, 'ecommerce');
assert.equal(seeded.counts.policies, 4);
assert.equal(seeded.counts.transactions, 11);
assert.equal(seeded.counts.approvals, 3);

// Re-seeding must be idempotent
const reseeded = await seedFixturePack(db, 'ecommerce');
assert.equal(reseeded.counts.policies, 4);
const policyRepo = createPolicyRepository(db);
assert.equal((await policyRepo.listActivePolicies()).length, 4);

// 2. Verify NO LIMIT 1 masking on authoritative transaction conflicts (ORD-9007)
const txnRepo = createTransactionRepository(db);
const ord9007Txns = await txnRepo.findByEntityRef('ORD-9007');
assert.equal(ord9007Txns.length, 2, 'Expected both conflicting transaction records for ORD-9007');
assert.deepEqual(
  ord9007Txns.map((t) => t.record_id),
  ['TXN-5007A', 'TXN-5007B']
);

// 3. Verify NO LIMIT 1 masking on conflicting approval records (ORD-9005)
const approvalRepo = createApprovalRepository(db);
const ord9005Approvals = await approvalRepo.lookupApprovals({ entityRef: 'ORD-9005' });
assert.equal(ord9005Approvals.register_status, REGISTER_STATUSES.AVAILABLE);
assert.equal(ord9005Approvals.records.length, 2, 'Expected both conflicting approval records for ORD-9005');

// 4. Verify available empty vs unavailable approval register separation
const ord9004Approvals = await approvalRepo.lookupApprovals({ entityRef: 'ORD-9004' });
assert.equal(ord9004Approvals.register_status, REGISTER_STATUSES.AVAILABLE);
assert.equal(ord9004Approvals.records.length, 0);

const ord9006Unavailable = await approvalRepo.lookupApprovals({
  entityRef: 'ORD-9006',
  overrideStatus: REGISTER_STATUSES.UNAVAILABLE,
});
assert.equal(ord9006Unavailable.register_status, REGISTER_STATUSES.UNAVAILABLE);
assert.equal(ord9006Unavailable.records.length, 0);

// 5. Verify retriever combines all layers cleanly
const retriever = createRecordRetriever(db);
const retrievedConflict = await retriever.retrieve({ entityRefs: ['ORD-9005'] });
assert.equal(retrievedConflict.policies.length, 4);
assert.equal(retrievedConflict.transactions.length, 1);
assert.equal(retrievedConflict.approvals.length, 2);
assert.equal(retrievedConflict.register_statuses.approvals.status, REGISTER_STATUSES.AVAILABLE);

const retrievedUnavailable = await retriever.retrieve({
  entityRefs: ['ORD-9006'],
  registerOverrides: { approvals: REGISTER_STATUSES.UNAVAILABLE },
});
assert.equal(retrievedUnavailable.register_statuses.approvals.status, REGISTER_STATUSES.UNAVAILABLE);

// 6. Verify case repository persistence
const caseRepo = createCaseRepository(db);
const loadedCase = await caseRepo.getCaseWithLatestEvaluation('CASE-001');
assert.equal(loadedCase.case_id, 'CASE-001');
assert.equal(loadedCase.latest_evaluation, null);

// 7. Verify Express app endpoints (/api/health & /api/records) in-process
const app = createApp({ db, autoInit: false });
const server = http.createServer(app);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

try {
  const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, 'ok');
  assert.equal(health.policies_loaded, 4);

  const recordsRes = await fetch(`http://127.0.0.1:${port}/api/records`);
  assert.equal(recordsRes.status, 200);
  const records = await recordsRes.json();
  assert.equal(records.policies.length, 4);
  assert.equal(records.transactions.length, 11);
  assert.equal(records.approvals.length, 3);
  assert.equal(records.cases.length, 12);
} finally {
  await new Promise((resolve) => server.close(resolve));
  db.close();
}

console.log('Phase 2 checks passed: @libsql/client + web export, idempotent seed, conflict-safe retrieval, register status separation, Express /api/health & /api/records.');
