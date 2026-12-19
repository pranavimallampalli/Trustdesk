import assert from 'node:assert/strict';
import http from 'node:http';
import { createClient } from '@libsql/client';

import { initSchema } from '../src/db/schema.js';
import { seedFixturePack } from '../src/db/seedLoader.js';
import { createRecordRetriever } from '../src/services/recordRetriever.js';
import { verifyFacts } from '../src/services/factVerifier.js';
import { evaluateDecision } from '../src/services/decisionEngine.js';
import { fallbackMinimalExtraction } from '../src/services/claimExtractor.js';
import { validateEvaluateRequest } from '../src/services/evaluator.js';
import { createMockProvider } from '../src/services/llm/mockProvider.js';
import { createApp } from '../src/app.js';
import { getReasonCode } from '../src/config/reasonCodes.js';

const db = createClient({ url: ':memory:' });
await initSchema(db);
const seeded = await seedFixturePack(db, 'ecommerce');
assert.equal(seeded.counts.policies, 4);
assert.equal(seeded.counts.transactions, 11);
assert.equal(seeded.counts.approvals, 3);
assert.equal(seeded.counts.cases, 12);

const retriever = createRecordRetriever(db);

// 1. CRITICAL REGRESSION: Cross-order / cross-customer approval reuse MUST be rejected
// Customer B (ORD-9004) tries to borrow APR-2001 (which belongs to Customer A's ORD-9003)
const borrowedRetrieved = await retriever.retrieve({
  entityRefs: ['ORD-9004'],
  approvalIds: ['APR-2001'],
});
const borrowedVerification = verifyFacts({
  claims: {
    requested_action: 'refund',
    entity_refs: ['ORD-9004'],
    approval_ids: ['APR-2001'],
    claimed_amount: 180.0,
    claimed_manager_approval: true,
  },
  retrieved: borrowedRetrieved,
  evaluationDate: '2026-12-19',
});
const borrowedDecision = evaluateDecision({
  caseId: 'AUDIT-CROSS-ORDER',
  verification: borrowedVerification,
});
assert.equal(borrowedDecision.decision, 'reject', 'Foreign approval must NEVER approve another order');
assert.equal(borrowedDecision.reason_code, getReasonCode('APPROVAL_SCOPE_EXCEEDED'));
assert.ok(borrowedDecision.evidence_ids.includes('APR-2001'));

// Same order_ref but mismatched customer_id MUST also be rejected
const basePolicies = await retriever.retrieve({ entityRefs: [] });
const mismatchCustVerif = verifyFacts({
  claims: {
    requested_action: 'refund',
    entity_refs: ['ORD-X'],
    claimed_amount: 100.0,
    claimed_manager_approval: true,
  },
  retrieved: {
    policies: basePolicies.policies,
    transactions: [
      {
        record_id: 'TXN-X',
        entity_ref: 'ORD-X',
        customer_id: 'CUST-B',
        category: 'apparel',
        amount: 100.0,
        currency: 'USD',
        status: 'delivered',
        event_date: '2026-10-01',
        delivery_date: '2026-10-05',
        refund_status: 'none',
        source_system: 'order_ledger',
      },
    ],
    approvals: [
      {
        approval_id: 'APR-X',
        entity_ref: 'ORD-X',
        customer_id: 'CUST-A',
        approved_by: 'MGR-1',
        action_type: 'refund',
        max_amount: 100.0,
        currency: 'USD',
        status: 'active',
        issued_at: '2026-12-01',
        expires_at: '2026-12-31',
        source_system: 'approval_register',
      },
    ],
    register_statuses: {
      transactions: { status: 'available', reason: 'ok' },
      approvals: { status: 'available', reason: 'ok' },
    },
  },
  evaluationDate: '2026-12-19',
});
const mismatchCustDec = evaluateDecision({
  caseId: 'AUDIT-CROSS-CUST',
  verification: mismatchCustVerif,
});
assert.equal(mismatchCustDec.decision, 'reject');
assert.equal(mismatchCustDec.reason_code, getReasonCode('APPROVAL_SCOPE_EXCEEDED'));

// 2. IMPORTANT REGRESSION: Multiple non-conflicting orders return clear single_order_id request_info
const multiRetrieved = await retriever.retrieve({ entityRefs: ['ORD-9001', 'ORD-9002'] });
const multiVerif = verifyFacts({
  claims: {
    requested_action: 'refund',
    entity_refs: ['ORD-9001', 'ORD-9002'],
    claimed_amount: 120.0,
    claimed_manager_approval: false,
  },
  retrieved: multiRetrieved,
  evaluationDate: '2026-12-19',
});
const multiDec = evaluateDecision({ caseId: 'AUDIT-MULTI', verification: multiVerif });
assert.equal(multiDec.decision, 'request_info');
assert.deepEqual(multiDec.missing_fields, ['single_order_id']);

// 3. IMPORTANT REGRESSION: Comma-formatted currency in fallback extractor ($1,200.00 -> 1200, not 1)
const commaFallback = fallbackMinimalExtraction('Please refund $1,200.00 for order ORD-9010.');
assert.equal(commaFallback.claimed_amount, 1200);
assert.deepEqual(commaFallback.entity_refs, ['ORD-9010']);

// 4. IMPORTANT REGRESSION: Invalid calendar dates rejected at request validation
assert.equal(
  validateEvaluateRequest({ customer_message: 'Refund ORD-9001', submitted_at: '2026-02-31' }).valid,
  false
);
assert.equal(
  validateEvaluateRequest({ customer_message: 'Refund ORD-9001', submitted_at: '2026-99-99' }).valid,
  false
);
assert.equal(
  validateEvaluateRequest({ customer_message: 'Refund ORD-9001', submitted_at: '2026-12-19' }).valid,
  true
);

// 5. IMPORTANT REGRESSION: Atomic batch seed check (seedFixturePack calls db.batch with 'write')
let batchCalled = false;
const spyDb = {
  async batch(stmts, mode) {
    batchCalled = true;
    assert.equal(mode, 'write');
    assert.ok(stmts.length === 4 + 5 + 11 + 3 + 1 + 12);
    return [];
  },
};
await seedFixturePack(spyDb, 'ecommerce');
assert.equal(batchCalled, true, 'seedFixturePack must execute inserts in a single write batch');

// 6. IMPORTANT REGRESSION: API security headers, body limit (413), CORS, sanitized 500, and rate limit (429)
const app = createApp({
  db,
  llmProvider: createMockProvider({ mode: 'unavailable' }),
  autoInit: false,
  rateLimitMax: 2,
  rateLimitWindowMs: 60_000,
});
const server = http.createServer(app);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  const hRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(hRes.status, 200);
  assert.equal(hRes.headers.get('x-powered-by'), null);
  assert.equal(hRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(hRes.headers.get('x-frame-options'), 'DENY');
  assert.equal(hRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

  // Disallowed origin does not receive Access-Control-Allow-Origin
  const badCors = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(badCors.headers.get('access-control-allow-origin'), null);

  // Allowed origin receives matching CORS header
  const goodCors = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://trustdesk-app.vercel.app' },
  });
  assert.equal(goodCors.headers.get('access-control-allow-origin'), 'https://trustdesk-app.vercel.app');

  // Oversized JSON payload (>64KB) -> 413
  const bigBody = JSON.stringify({ customer_message: 'x'.repeat(70_000) });
  const bigRes = await fetch(`${baseUrl}/api/evaluate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: bigBody,
  });
  assert.equal(bigRes.status, 413);

  // Rate limiter kicks in after 2 requests (429 + Retry-After)
  const r1 = await fetch(`${baseUrl}/api/evaluate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ case_id: 'RL-1', customer_message: 'Refund ORD-9001' }),
  });
  assert.equal(r1.status, 200);
  const r2 = await fetch(`${baseUrl}/api/evaluate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ case_id: 'RL-2', customer_message: 'Refund ORD-9001' }),
  });
  assert.equal(r2.status, 200);
  const r3 = await fetch(`${baseUrl}/api/evaluate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ case_id: 'RL-3', customer_message: 'Refund ORD-9001' }),
  });
  assert.equal(r3.status, 429);
  assert.ok(Number(r3.headers.get('retry-after')) >= 1);
} finally {
  await new Promise((resolve) => server.close(resolve));
  db.close();
}

// 7. Sanitized 500 error check (no internal DB error message leaked to caller)
const brokenDb = {
  async execute() {
    throw new Error('SECRET_INTERNAL_DSN_DETAILS');
  },
};
const brokenApp = createApp({ db: brokenDb, autoInit: true });
const brokenServer = http.createServer(brokenApp);
await new Promise((resolve) => brokenServer.listen(0, '127.0.0.1', resolve));
const brokenPort = brokenServer.address().port;

try {
  const errRes = await fetch(`http://127.0.0.1:${brokenPort}/api/health`);
  assert.equal(errRes.status, 500);
  const errBody = await errRes.text();
  assert.equal(errBody.includes('SECRET_INTERNAL_DSN_DETAILS'), false, 'Raw DB error must not leak!');
} finally {
  await new Promise((resolve) => brokenServer.close(resolve));
}

console.log(
  'Phase 6 audit checks passed: cross-order/customer approval theft blocked, multi-order disambiguation, comma-amount parsing, calendar date validation, atomic batch seeding, security headers, CORS allowlist, 413 payload limit, 429 rate limit, and sanitized 500 errors.'
);
