import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const WORKSPACE = 'c:/Users/Pranavi/.vscode/vscode folders/antigravity/Trustdesk';
const imp = (rel) => import(pathToFileURL(path.join(WORKSPACE, rel)).href);

// 8. Guarantee zero network/API calls during simulation
globalThis.fetch = () => {
  throw new Error('Decision Sandbox must NEVER call fetch or POST /api/evaluate');
};

const {
  buildEvaluationBaseline,
  getAvailableScenarios,
  runCounterfactualSimulation,
} = await imp('client/src/utils/decisionSandbox.js');

const { verifyFacts } = await imp('server/src/services/factVerifier.js');
const { evaluateDecision } = await imp('server/src/services/decisionEngine.js');
const { generateDeterministicExplanation } = await imp('server/src/services/explanationGenerator.js');

// Static source check: no fetch(), no api.js, no db, no geminiProvider imports in decisionSandbox.js
const sandboxSrc = fs.readFileSync(path.join(WORKSPACE, 'client/src/utils/decisionSandbox.js'), 'utf8');
assert.ok(!/\bfetch\s*\(|api\.js|caseRepository|geminiProvider|\/api\//i.test(sandboxSrc), 'decisionSandbox.js must not call API, DB, or Gemini');

// Load real fixture data (read-only, zero DB writes)
const loadJson = (rel) => JSON.parse(fs.readFileSync(path.join(WORKSPACE, 'server/src/db/fixtures/ecommerce', rel), 'utf8'));
const policies = loadJson('policies.json');
const transactions = loadJson('transactions.json');
const approvals = loadJson('approvals.json');
const records = { policies, transactions, approvals };

function makeEvaluation({ caseId, claims, entityRefs = [], approvalIds = [], evalDate = '2026-12-19', regOverrides = {} }) {
  const retrieved = {
    policies: policies.filter((p) => p.active !== false),
    transactions: transactions.filter((t) => entityRefs.includes(t.entity_ref)),
    approvals: approvals.filter(
      (a) => entityRefs.includes(a.entity_ref) || approvalIds.includes(a.approval_id)
    ),
    register_statuses: {
      transactions: { status: regOverrides.transactions || 'available', reason: 'Test' },
      approvals: { status: regOverrides.approvals || 'available', reason: 'Test' },
    },
  };
  const verif = verifyFacts({ claims, retrieved, evaluationDate: evalDate });
  const dec = evaluateDecision({ caseId, verification: verif });
  const expl = generateDeterministicExplanation({ decisionResult: dec, verification: verif });
  return {
    result: {
      case_id: caseId,
      decision: dec.decision,
      reason_code: dec.reason_code,
      evidence_ids: dec.evidence_ids,
      missing_fields: dec.missing_fields,
      reviewer_explanation: expl,
    },
    audit: {
      evaluation_id: `EVAL-${caseId}`,
      submitted_at: evalDate,
      policy_version: dec.policy_version,
      is_persisted: true,
      retrieved_records: {
        policy_ids: retrieved.policies.map((p) => p.policy_id),
        transaction_ids: retrieved.transactions.map((t) => t.record_id),
        approval_ids: retrieved.approvals.map((a) => a.approval_id),
      },
      extraction: { claims },
      register_statuses: retrieved.register_statuses,
      rule_trace: dec.rule_trace,
    },
  };
}

// ---------------------------------------------------------------------------
// Case A: Borrowed approval (ORD-9004 + APR-2001 -> reject)
// Tests: approval_match_order, approval_revoked, txn_already_refunded,
//        approval_register_unavailable, txn_register_unavailable,
//        immutability, identical baseline, rule-trace divergence, reset
// ---------------------------------------------------------------------------
const caseA = makeEvaluation({
  caseId: 'SANDBOX-BORROWED-APR',
  claims: {
    requested_action: 'refund',
    entity_refs: ['ORD-9004'],
    approval_ids: ['APR-2001'],
    claimed_amount: 180,
    claimed_manager_approval: true,
    claimed_facts: [],
  },
  entityRefs: ['ORD-9004'],
  approvalIds: ['APR-2001'],
});

const recordsSnapshot = JSON.stringify(records);
const resultSnapshot = JSON.stringify(caseA.result);
const auditSnapshot = JSON.stringify(caseA.audit);

const baseA = buildEvaluationBaseline({
  result: caseA.result,
  audit: caseA.audit,
  records,
});
assert.equal(baseA.parityOk, true, 'Case A baseline parity must pass');

const availA = getAvailableScenarios(baseA.baseline).map((s) => s.id);
assert.deepEqual(availA, [
  'approval_match_order',
  'approval_revoked',
  'txn_already_refunded',
  'approval_register_unavailable',
  'txn_register_unavailable',
]);

// 5. Identical baseline (0 scenarios selected) produces identical decision
const identicalA = runCounterfactualSimulation({
  baseline: baseA.baseline,
  records,
  selectedScenarioIds: [],
});
assert.equal(identicalA.decisionResult.decision, caseA.result.decision);
assert.equal(identicalA.decisionResult.reason_code, caseA.result.reason_code);
assert.equal(identicalA.firstChangedGate, null);
assert.equal(identicalA.decisionChanged, false);

// 1a & 6. Scenario 1: approval_match_order -> flips reject -> approve at manager_approval_check
const simMatch = runCounterfactualSimulation({
  baseline: baseA.baseline,
  records,
  selectedScenarioIds: ['approval_match_order'],
});
assert.equal(simMatch.decisionResult.decision, 'approve');
assert.equal(simMatch.decisionResult.reason_code, 'MANAGER_APPROVAL_VERIFIED');
assert.equal(simMatch.firstChangedGate.step, 'manager_approval_check');
assert.equal(simMatch.firstChangedGate.originalGateResult, 'order_mismatch');
assert.equal(simMatch.firstChangedGate.simulatedGateResult, 'verified_active');
assert.equal(simMatch.decisionChanged, true);

// 1b. Scenario 2: approval_revoked (on Case B with active ORD-9003 + APR-2001 -> approve becomes reject)
const caseB = makeEvaluation({
  caseId: 'SANDBOX-ACTIVE-APR',
  claims: {
    requested_action: 'refund',
    entity_refs: ['ORD-9003'],
    approval_ids: ['APR-2001'],
    claimed_amount: 180,
    claimed_manager_approval: true,
    claimed_facts: [],
  },
  entityRefs: ['ORD-9003'],
  approvalIds: ['APR-2001'],
});
const baseB = buildEvaluationBaseline({ result: caseB.result, audit: caseB.audit, records });
assert.equal(baseB.parityOk, true);
assert.ok(!getAvailableScenarios(baseB.baseline).some((s) => s.id === 'approval_match_order'));

const simRevoked = runCounterfactualSimulation({
  baseline: baseB.baseline,
  records,
  selectedScenarioIds: ['approval_revoked'],
});
assert.equal(simRevoked.decisionResult.decision, 'reject');
assert.equal(simRevoked.decisionResult.reason_code, 'MANAGER_APPROVAL_INVALID');
assert.equal(simRevoked.firstChangedGate.step, 'manager_approval_check');
assert.equal(simRevoked.firstChangedGate.simulatedGateResult, 'revoked');

// 1c. Scenario 3: txn_already_refunded (on ORD-9001 standard approve -> reject ALREADY_REFUNDED)
const caseC = makeEvaluation({
  caseId: 'SANDBOX-STD-APPROVE',
  claims: {
    requested_action: 'refund',
    entity_refs: ['ORD-9001'],
    approval_ids: [],
    claimed_amount: 120,
    claimed_manager_approval: false,
    claimed_facts: [],
  },
  entityRefs: ['ORD-9001'],
});
const baseC = buildEvaluationBaseline({ result: caseC.result, audit: caseC.audit, records });
assert.equal(baseC.parityOk, true);
const simRefunded = runCounterfactualSimulation({
  baseline: baseC.baseline,
  records,
  selectedScenarioIds: ['txn_already_refunded'],
});
assert.equal(simRefunded.decisionResult.decision, 'reject');
assert.equal(simRefunded.decisionResult.reason_code, 'ALREADY_REFUNDED');
assert.equal(simRefunded.firstChangedGate.step, 'duplicate_refund_check');
// Regression: different terminating gates must preserve separate originalResult & simulatedResult
assert.equal(simRefunded.firstChangedGate.originalResult, 'standard_policy_eligibility: passed');
assert.equal(simRefunded.firstChangedGate.simulatedResult, 'duplicate_refund_check: violated');
assert.notEqual(
  simRefunded.firstChangedGate.originalResult.split(': ')[0],
  simRefunded.firstChangedGate.simulatedResult.split(': ')[0]
);

// 1d. Scenario 4: approval_register_unavailable -> request_info
const simAprUnavail = runCounterfactualSimulation({
  baseline: baseB.baseline,
  records,
  selectedScenarioIds: ['approval_register_unavailable'],
});
assert.equal(simAprUnavail.decisionResult.decision, 'request_info');
assert.equal(simAprUnavail.decisionResult.reason_code, 'APPROVAL_REGISTER_UNAVAILABLE');
assert.equal(simAprUnavail.firstChangedGate.step, 'manager_approval_check');

// 1e. Scenario 5: txn_register_unavailable -> request_info at transaction_register_check
const simTxnUnavail = runCounterfactualSimulation({
  baseline: baseC.baseline,
  records,
  selectedScenarioIds: ['txn_register_unavailable'],
});
assert.equal(simTxnUnavail.decisionResult.decision, 'request_info');
assert.equal(simTxnUnavail.decisionResult.reason_code, 'MISSING_REQUIRED_INFO');
assert.equal(simTxnUnavail.firstChangedGate.step, 'transaction_register_check');

// 7. Reset restores original baseline
const resetC = runCounterfactualSimulation({
  baseline: baseC.baseline,
  records,
  selectedScenarioIds: [],
});
assert.equal(resetC.decisionResult.decision, caseC.result.decision);
assert.equal(resetC.decisionResult.reason_code, caseC.result.reason_code);
assert.equal(resetC.firstChangedGate, null);

// 2 & 3. Original inputs and verdict strictly immutable
assert.equal(JSON.stringify(records), recordsSnapshot, 'records mutated!');
assert.equal(JSON.stringify(caseA.result), resultSnapshot, 'original result mutated!');
assert.equal(JSON.stringify(caseA.audit), auditSnapshot, 'original audit mutated!');

// 4. Baseline parity failure blocks simulation
const driftedAudit = structuredClone(caseC.audit);
driftedAudit.policy_version = '9.9.9-old';
const driftedBaseline = buildEvaluationBaseline({
  result: caseC.result,
  audit: driftedAudit,
  records,
});
assert.equal(driftedBaseline.parityOk, false);
assert.ok(driftedBaseline.parityErrors.some((e) => e.includes('Policy version mismatch')));

const missingRecAudit = structuredClone(caseC.audit);
missingRecAudit.retrieved_records.transaction_ids.push('TXN-MISSING-999');
const missingRecBaseline = buildEvaluationBaseline({
  result: caseC.result,
  audit: missingRecAudit,
  records,
});
assert.equal(missingRecBaseline.parityOk, false);
assert.ok(missingRecBaseline.parityErrors.some((e) => e.includes('TXN-MISSING-999')));

console.log('DECISION_SANDBOX_TESTS_PASSED: all 8 categories verified.');
