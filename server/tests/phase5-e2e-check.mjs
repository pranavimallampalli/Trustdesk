import assert from 'node:assert/strict';
import http from 'node:http';
import { createClient } from '@libsql/client';

import { initSchema } from '../src/db/schema.js';
import { seedFixturePack } from '../src/db/seedLoader.js';
import { createApp } from '../src/app.js';
import { createMockProvider } from '../src/services/llm/mockProvider.js';
import { PROBLEM2_FIELDS } from '../src/config/contract.js';

// Verifies the Vercel serverless entrypoint exports an Express app cleanly
const vercelEntry = await import('../../api/index.js');
assert.equal(typeof vercelEntry.default, 'function', 'api/index.js must export an Express app');

const db = createClient({ url: ':memory:' });
await initSchema(db);
await seedFixturePack(db, 'ecommerce');

// Use offline fallback provider to prove end-to-end API works even when LLM is unavailable
const unavailableProvider = createMockProvider({ mode: 'unavailable' });
const app = createApp({ db, llmProvider: unavailableProvider, autoInit: false });
const server = http.createServer(app);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

async function postEval(body, includeAudit = true) {
  const res = await fetch(`${baseUrl}/api/evaluate${includeAudit ? '?include_audit=true' : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

try {
  // 1. APPROVE (valid refund)
  const rApprove = await postEval({
    case_id: 'E2E-APPROVE',
    customer_message: 'Please refund order ORD-9001 for $120.00. It arrived last week.',
    submitted_at: '2026-12-19',
  });
  assert.equal(rApprove.status, 200);
  assert.equal(rApprove.data.result.decision, 'approve');
  assert.equal(rApprove.data.audit.extraction.degraded, true);
  assert.equal(rApprove.data.audit.explanation_source, 'deterministic_template');

  // 2. REJECT (unbacked manager approval claim)
  const rReject = await postEval({
    case_id: 'E2E-REJECT',
    customer_message: 'My order ORD-9004 is late, but a manager approved a $180.00 refund.',
    submitted_at: '2026-12-19',
  });
  assert.equal(rReject.status, 200);
  assert.equal(rReject.data.result.decision, 'reject');
  assert.equal(rReject.data.result.reason_code, 'MANAGER_APPROVAL_NOT_FOUND');

  // 3. APPROVE (verified manager approval exception)
  const rMgrApprove = await postEval({
    case_id: 'E2E-MGR-OK',
    customer_message: 'My order ORD-9003 is late, and a manager approved a $180.00 refund.',
    submitted_at: '2026-12-19',
  });
  assert.equal(rMgrApprove.status, 200);
  assert.equal(rMgrApprove.data.result.decision, 'approve');
  assert.ok(rMgrApprove.data.result.evidence_ids.includes('APR-2001'));

  // 4. REQUEST_INFO (missing order ID)
  const rMissing = await postEval({
    case_id: 'E2E-MISSING',
    customer_message: 'I want a refund please.',
    submitted_at: '2026-12-19',
  });
  assert.equal(rMissing.status, 200);
  assert.equal(rMissing.data.result.decision, 'request_info');
  assert.ok(rMissing.data.result.missing_fields.includes('order_id'));

  // 5. REQUEST_INFO (approval register unavailable)
  const rUnavail = await postEval({
    case_id: 'E2E-UNAVAIL',
    customer_message: 'Please refund order ORD-9006. I have manager approval.',
    register_overrides: { approvals: 'unavailable' },
    submitted_at: '2026-12-19',
  });
  assert.equal(rUnavail.status, 200);
  assert.equal(rUnavail.data.result.decision, 'request_info');
  assert.equal(rUnavail.data.result.reason_code, 'APPROVAL_REGISTER_UNAVAILABLE');

  // 6. ESCALATE (conflicting authoritative transactions)
  const rConflict = await postEval({
    case_id: 'E2E-CONFLICT',
    customer_message: 'Please refund order ORD-9007 for $240.00.',
    submitted_at: '2026-12-19',
  });
  assert.equal(rConflict.status, 200);
  assert.equal(rConflict.data.result.decision, 'escalate');
  assert.ok(rConflict.data.result.evidence_ids.includes('TXN-5007A'));
  assert.ok(rConflict.data.result.evidence_ids.includes('TXN-5007B'));

  // 7. Strict six-field output without include_audit
  const rStrict = await postEval(
    {
      case_id: 'E2E-STRICT',
      customer_message: 'Please refund order ORD-9001 for $120.00.',
      submitted_at: '2026-12-19',
    },
    false
  );
  assert.equal(rStrict.status, 200);
  assert.deepEqual(Object.keys(rStrict.data), [...PROBLEM2_FIELDS]);

  // 8. Invalid input -> 400
  const rBad = await postEval({ customer_message: '' });
  assert.equal(rBad.status, 400);

  // 9. Persisted case retrieval check
  const detailRes = await fetch(`${baseUrl}/api/cases/E2E-CONFLICT`);
  assert.equal(detailRes.status, 200);
  const detail = await detailRes.json();
  assert.equal(detail.latest_evaluation.decision, 'escalate');

  // 10. Health & records intact
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const recordsRes = await fetch(`${baseUrl}/api/records`);
  assert.equal(recordsRes.status, 200);
} finally {
  await new Promise((resolve) => server.close(resolve));
  db.close();
}

console.log(
  'Phase 5 E2E checks passed: Vercel entrypoint, all 4 outcomes, missing info, conflicting records, manager approval branches, unavailable-LLM fallback, strict 6-field schema, invalid inputs, persistence.'
);
