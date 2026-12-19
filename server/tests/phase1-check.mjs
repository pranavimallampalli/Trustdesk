import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ALLOWED_DECISIONS,
  PROBLEM2_FIELDS,
} from '../src/config/contract.js';
import {
  DEFAULT_REASON_CODES,
  getReasonCode,
  loadReasonCodes,
} from '../src/config/reasonCodes.js';
import {
  formatProblem2Response,
  validateProblem2Response,
} from '../src/schemas/problem2Schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureDir = path.resolve(__dirname, '../src/db/fixtures/ecommerce');

function readJson(filename) {
  return JSON.parse(fs.readFileSync(path.join(fixtureDir, filename), 'utf8'));
}

// 1. Validate Problem 2 schema formatter & strictness
const validSample = formatProblem2Response({
  case_id: 'CASE-001',
  decision: 'approve',
  reason_code: getReasonCode('POLICY_ELIGIBLE_APPROVED'),
  evidence_ids: ['TXN-5001', 'POL-RET-001', 'TXN-5001'],
  missing_fields: [],
  reviewer_explanation: 'Order TXN-5001 is within the 30-day window under POL-RET-001.',
  extra_internal_field_should_be_dropped: true,
});
assert.deepEqual(Object.keys(validSample), [...PROBLEM2_FIELDS]);
assert.deepEqual(validSample.evidence_ids, ['POL-RET-001', 'TXN-5001']);
assert.equal(validateProblem2Response(validSample).valid, true);

assert.equal(
  validateProblem2Response({ ...validSample, unexpected: 'x' }).valid,
  false
);
assert.equal(
  validateProblem2Response({ ...validSample, decision: 'maybe' }).valid,
  false
);

// 2. Validate configurable reason code overrides
loadReasonCodes(JSON.stringify({ POLICY_ELIGIBLE_APPROVED: 'CUSTOM_OK' }));
assert.equal(getReasonCode('POLICY_ELIGIBLE_APPROVED'), 'CUSTOM_OK');
assert.throws(() => loadReasonCodes(JSON.stringify({ UNKNOWN_KEY: 'X' })));
loadReasonCodes(''); // reset to defaults
assert.equal(getReasonCode('POLICY_ELIGIBLE_APPROVED'), DEFAULT_REASON_CODES.POLICY_ELIGIBLE_APPROVED);

// 3. Validate fixture integrity & references
const policies = readJson('policies.json');
const customers = readJson('customers.json');
const transactions = readJson('transactions.json');
const approvals = readJson('approvals.json');
const registerStatus = readJson('register_status.json');
const cases = readJson('cases.json');
const expected = readJson('expected_outcomes.json');

const policyIds = new Set(policies.map((p) => p.policy_id));
const customerIds = new Set(customers.map((c) => c.customer_id));
const txnIds = new Set(transactions.map((t) => t.record_id));
const approvalIds = new Set(approvals.map((a) => a.approval_id));
const allKnownIds = new Set([...policyIds, ...txnIds, ...approvalIds]);
const caseIds = new Set(cases.map((c) => c.case_id));

assert.ok(policies.length >= 4, 'Expected policy documents');
assert.ok(customers.length >= 1, 'Expected customer fixtures');
assert.ok(transactions.length >= 1, 'Expected transaction fixtures');
assert.ok(approvals.length >= 3, 'Expected approval fixtures (active + conflict pair)');
assert.equal(registerStatus[0].register_name, 'approvals');
assert.equal(cases.length, expected.length, 'Every case must have an expected outcome entry');

for (const txn of transactions) {
  assert.ok(customerIds.has(txn.customer_id), `Unknown customer_id in ${txn.record_id}`);
}
for (const apr of approvals) {
  assert.ok(customerIds.has(apr.customer_id), `Unknown customer_id in ${apr.approval_id}`);
}
for (const exp of expected) {
  assert.ok(caseIds.has(exp.case_id), `Expected outcome references unknown case ${exp.case_id}`);
  assert.ok(ALLOWED_DECISIONS.includes(exp.expected_decision), `Invalid decision in ${exp.case_id}`);
  assert.ok(exp.expected_reason_key in DEFAULT_REASON_CODES, `Unknown reason key in ${exp.case_id}`);
  for (const eid of exp.required_evidence_ids) {
    assert.ok(allKnownIds.has(eid), `Unknown evidence ID ${eid} in ${exp.case_id}`);
  }
}

console.log(
  `Phase 1 checks passed: ${policies.length} policies, ${customers.length} customers, ${transactions.length} transactions, ${approvals.length} approvals, ${cases.length} cases.`
);
