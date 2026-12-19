import { verifyFacts } from '../../../server/src/services/factVerifier.js';
import { evaluateDecision } from '../../../server/src/services/decisionEngine.js';
import { generateDeterministicExplanation } from '../../../server/src/services/explanationGenerator.js';
import { APPROVAL_STATUSES, REGISTER_STATUSES } from '../../../server/src/config/contract.js';
import '../../../server/src/config/reasonCodes.js';

export const SANDBOX_SCENARIOS = [
  {
    id: 'approval_match_order',
    title: 'Approval scope matches this order',
    description: 'Re-scopes retrieved manager approval to this order and customer.',
  },
  {
    id: 'approval_revoked',
    title: 'Approval status is revoked',
    description: 'Simulates an approval record whose status was revoked.',
  },
  {
    id: 'txn_already_refunded',
    title: 'Transaction already refunded',
    description: 'Simulates refund_status = refunded on the authoritative transaction.',
  },
  {
    id: 'approval_register_unavailable',
    title: 'Approval register unavailable',
    description: 'Simulates an outage of the manager approval register.',
  },
  {
    id: 'txn_register_unavailable',
    title: 'Transaction register unavailable',
    description: 'Simulates an outage of the primary transaction register.',
  },
];

function cloneData(value) {
  return structuredClone(value);
}

function selectBaselineRecords({ claims, audit, records }) {
  const allPolicies = Array.isArray(records?.policies) ? records.policies : [];
  const allTxns = Array.isArray(records?.transactions) ? records.transactions : [];
  const allAprs = Array.isArray(records?.approvals) ? records.approvals : [];

  const retIds = audit?.retrieved_records;
  const hasStoredIds = Boolean(
    retIds &&
      (Array.isArray(retIds.policy_ids) ||
        Array.isArray(retIds.transaction_ids) ||
        Array.isArray(retIds.approval_ids))
  );

  if (hasStoredIds) {
    const polIds = Array.isArray(retIds.policy_ids) ? retIds.policy_ids : [];
    const txnIds = Array.isArray(retIds.transaction_ids) ? retIds.transaction_ids : [];
    const aprIds = Array.isArray(retIds.approval_ids) ? retIds.approval_ids : [];

    const policies = allPolicies.filter((p) => polIds.includes(p.policy_id));
    const transactions = allTxns.filter((t) => txnIds.includes(t.record_id));
    const approvals = allAprs.filter((a) => aprIds.includes(a.approval_id));

    const missingIds = [
      ...polIds.filter((id) => !policies.some((p) => p.policy_id === id)),
      ...txnIds.filter((id) => !transactions.some((t) => t.record_id === id)),
      ...aprIds.filter((id) => !approvals.some((a) => a.approval_id === id)),
    ];

    return {
      policies: cloneData(policies),
      transactions: cloneData(transactions),
      approvals: cloneData(approvals),
      missingIds,
    };
  }

  // Fresh session evaluation: reconstruct from extracted entity_refs & approval_ids
  const entitySet = new Set(
    (claims?.entity_refs || []).map((r) => String(r).trim().toUpperCase()).filter(Boolean)
  );
  const aprSet = new Set(
    (claims?.approval_ids || []).map((a) => String(a).trim().toUpperCase()).filter(Boolean)
  );

  const policies = allPolicies.filter((p) => p.active !== false);
  const transactions = allTxns
    .filter((t) => entitySet.has(String(t.entity_ref || '').trim().toUpperCase()))
    .sort((a, b) => a.record_id.localeCompare(b.record_id));
  const approvals = allAprs
    .filter(
      (a) =>
        entitySet.has(String(a.entity_ref || '').trim().toUpperCase()) ||
        aprSet.has(String(a.approval_id || '').trim().toUpperCase())
    )
    .sort((a, b) => a.approval_id.localeCompare(b.approval_id));

  return {
    policies: cloneData(policies),
    transactions: cloneData(transactions),
    approvals: cloneData(approvals),
    missingIds: [],
  };
}

/**
 * Reconstructs the evaluation baseline and enforces strict parity against the
 * persisted/active verdict before allowing counterfactual simulation.
 */
export function buildEvaluationBaseline({ result, audit, records, evaluationDate = null }) {
  if (!result || !audit || !records) {
    return {
      parityOk: false,
      parityErrors: ['Evaluation result, audit context, or reference records are unavailable.'],
      isHistorical: Boolean(audit?.is_persisted),
      baseline: null,
    };
  }

  const claims = cloneData(audit.extraction?.claims || {});
  const evalDate =
    evaluationDate ||
    audit.submitted_at ||
    String(audit.created_at || '').slice(0, 10) ||
    new Date().toISOString().slice(0, 10);

  const { policies, transactions, approvals, missingIds } = selectBaselineRecords({
    claims,
    audit,
    records,
  });

  const registerStatuses = cloneData(
    audit.register_statuses || {
      transactions: { status: REGISTER_STATUSES.AVAILABLE, reason: 'Default' },
      approvals: { status: REGISTER_STATUSES.AVAILABLE, reason: 'Default' },
    }
  );

  const retrieved = {
    policies,
    transactions,
    approvals,
    register_statuses: registerStatuses,
  };

  const verification = verifyFacts({
    claims: cloneData(claims),
    retrieved: cloneData(retrieved),
    evaluationDate: evalDate,
  });
  const decisionResult = evaluateDecision({
    caseId: result.case_id,
    verification,
  });

  const parityErrors = [];
  if (missingIds.length > 0) {
    parityErrors.push(`Referenced historical record IDs no longer exist: ${missingIds.join(', ')}.`);
  }
  if (audit.policy_version && decisionResult.policy_version !== audit.policy_version) {
    parityErrors.push(
      `Policy version mismatch (persisted ${audit.policy_version} vs current ${decisionResult.policy_version}).`
    );
  }
  if (decisionResult.decision !== result.decision) {
    parityErrors.push(
      `Decision mismatch (persisted ${result.decision} vs reconstructed ${decisionResult.decision}).`
    );
  }
  if (decisionResult.reason_code !== result.reason_code) {
    parityErrors.push(
      `Reason code mismatch (persisted ${result.reason_code} vs reconstructed ${decisionResult.reason_code}).`
    );
  }
  if (JSON.stringify(decisionResult.evidence_ids) !== JSON.stringify(result.evidence_ids || [])) {
    parityErrors.push('Cited evidence IDs differ from persisted evaluation.');
  }
  if (JSON.stringify(decisionResult.missing_fields) !== JSON.stringify(result.missing_fields || [])) {
    parityErrors.push('Missing fields differ from persisted evaluation.');
  }
  if (JSON.stringify(decisionResult.rule_trace) !== JSON.stringify(audit.rule_trace || [])) {
    parityErrors.push('Rule trace diverges from persisted evaluation.');
  }

  return {
    parityOk: parityErrors.length === 0,
    parityErrors,
    isHistorical: Boolean(audit.is_persisted),
    baseline: {
      caseId: result.case_id,
      claims,
      retrieved,
      evaluationDate: evalDate,
      verification,
      decisionResult,
    },
  };
}

/**
 * Returns only counterfactual scenarios applicable to the current investigation's evidence.
 */
export function getAvailableScenarios(baseline) {
  if (!baseline) return [];
  const txns = baseline.retrieved?.transactions || [];
  const aprs = baseline.retrieved?.approvals || [];
  const reg = baseline.retrieved?.register_statuses || {};
  const singleTxn = txns.length === 1 ? txns[0] : null;

  const available = [];

  if (
    singleTxn &&
    aprs.length > 0 &&
    aprs.some(
      (a) =>
        String(a.entity_ref || '').toUpperCase() !== String(singleTxn.entity_ref || '').toUpperCase() ||
        (a.customer_id &&
          singleTxn.customer_id &&
          String(a.customer_id).toUpperCase() !== String(singleTxn.customer_id).toUpperCase())
    )
  ) {
    available.push(SANDBOX_SCENARIOS.find((s) => s.id === 'approval_match_order'));
  }

  if (aprs.length > 0 && aprs.some((a) => a.status !== APPROVAL_STATUSES.REVOKED)) {
    available.push(SANDBOX_SCENARIOS.find((s) => s.id === 'approval_revoked'));
  }

  if (singleTxn && singleTxn.refund_status !== 'refunded') {
    available.push(SANDBOX_SCENARIOS.find((s) => s.id === 'txn_already_refunded'));
  }

  if (
    reg.approvals?.status !== REGISTER_STATUSES.UNAVAILABLE &&
    (baseline.claims?.claimed_manager_approval || aprs.length > 0)
  ) {
    available.push(SANDBOX_SCENARIOS.find((s) => s.id === 'approval_register_unavailable'));
  }

  if (reg.transactions?.status !== REGISTER_STATUSES.UNAVAILABLE) {
    available.push(SANDBOX_SCENARIOS.find((s) => s.id === 'txn_register_unavailable'));
  }

  return available.filter(Boolean);
}

export function diffRuleTraces(originalTrace = [], simulatedTrace = []) {
  const maxLen = Math.max(originalTrace.length, simulatedTrace.length);
  for (let i = 0; i < maxLen; i += 1) {
    const orig = originalTrace[i] || null;
    const sim = simulatedTrace[i] || null;
    if (!orig || !sim || orig.step !== sim.step || orig.result !== sim.result) {
      return {
        index: i,
        step: sim?.step || orig?.step || 'unknown_gate',
        originalResult: orig ? `${orig.step}: ${orig.result}` : 'Not reached',
        simulatedResult: sim ? `${sim.step}: ${sim.result}` : 'Not reached',
        originalGateResult: orig?.result || 'not_reached',
        simulatedGateResult: sim?.result || 'not_reached',
      };
    }
  }
  return null;
}

/**
 * Runs an isolated counterfactual simulation in memory without touching DB, API, or Gemini.
 */
export function runCounterfactualSimulation({ baseline, records, selectedScenarioIds = [] }) {
  if (!baseline) return null;

  const simClaims = cloneData(baseline.claims);
  const simRetrieved = cloneData(baseline.retrieved);
  const simRecords = cloneData(records || { policies: [], transactions: [], approvals: [] });
  const evidenceDiffs = [];

  const selected = new Set(selectedScenarioIds);

  if (selected.has('approval_match_order') && simRetrieved.transactions.length === 1) {
    const txn = simRetrieved.transactions[0];
    for (const apr of simRetrieved.approvals) {
      const origScope = `${apr.entity_ref} (${apr.customer_id})`;
      const nextScope = `${txn.entity_ref} (${txn.customer_id})`;
      if (origScope !== nextScope) {
        apr.entity_ref = txn.entity_ref;
        apr.customer_id = txn.customer_id;
        evidenceDiffs.push({
          label: 'Approval scope',
          recordId: apr.approval_id,
          originalValue: origScope,
          simulatedValue: nextScope,
        });
      }
    }
  }

  if (selected.has('approval_revoked')) {
    for (const apr of simRetrieved.approvals) {
      if (apr.status !== APPROVAL_STATUSES.REVOKED) {
        evidenceDiffs.push({
          label: 'Approval status',
          recordId: apr.approval_id,
          originalValue: apr.status,
          simulatedValue: APPROVAL_STATUSES.REVOKED,
        });
        apr.status = APPROVAL_STATUSES.REVOKED;
      }
    }
  }

  if (selected.has('txn_already_refunded') && simRetrieved.transactions.length === 1) {
    const txn = simRetrieved.transactions[0];
    if (txn.refund_status !== 'refunded') {
      evidenceDiffs.push({
        label: 'Transaction refund status',
        recordId: txn.record_id,
        originalValue: txn.refund_status,
        simulatedValue: 'refunded',
      });
      txn.refund_status = 'refunded';
    }
  }

  if (selected.has('approval_register_unavailable')) {
    const orig = simRetrieved.register_statuses.approvals?.status || REGISTER_STATUSES.AVAILABLE;
    if (orig !== REGISTER_STATUSES.UNAVAILABLE) {
      simRetrieved.register_statuses.approvals = {
        status: REGISTER_STATUSES.UNAVAILABLE,
        reason: 'Simulated unavailability in Decision Sandbox',
      };
      evidenceDiffs.push({
        label: 'Approval register',
        recordId: 'approval_register',
        originalValue: orig,
        simulatedValue: REGISTER_STATUSES.UNAVAILABLE,
      });
    }
  }

  if (selected.has('txn_register_unavailable')) {
    const orig = simRetrieved.register_statuses.transactions?.status || REGISTER_STATUSES.AVAILABLE;
    if (orig !== REGISTER_STATUSES.UNAVAILABLE) {
      simRetrieved.register_statuses.transactions = {
        status: REGISTER_STATUSES.UNAVAILABLE,
        reason: 'Simulated unavailability in Decision Sandbox',
      };
      evidenceDiffs.push({
        label: 'Transaction register',
        recordId: 'transaction_register',
        originalValue: orig,
        simulatedValue: REGISTER_STATUSES.UNAVAILABLE,
      });
    }
  }

  // Sync cloned records with simulated transactions/approvals for ReconciliationLedger
  simRecords.transactions = (simRecords.transactions || []).map(
    (t) => simRetrieved.transactions.find((st) => st.record_id === t.record_id) || t
  );
  simRecords.approvals = (simRecords.approvals || []).map(
    (a) => simRetrieved.approvals.find((sa) => sa.approval_id === a.approval_id) || a
  );

  const verification = verifyFacts({
    claims: simClaims,
    retrieved: simRetrieved,
    evaluationDate: baseline.evaluationDate,
  });
  const decisionResult = evaluateDecision({
    caseId: baseline.caseId,
    verification,
  });
  const explanation = generateDeterministicExplanation({ decisionResult, verification });
  const firstChangedGate = diffRuleTraces(
    baseline.decisionResult.rule_trace,
    decisionResult.rule_trace
  );

  const simulatedAudit = {
    evaluation_id: 'SIMULATED',
    policy_version: decisionResult.policy_version,
    extraction: {
      source: 'reused_baseline',
      claims: simClaims,
    },
    register_statuses: simRetrieved.register_statuses,
    verified_facts: verification.verified_facts,
    unverified_claims: verification.unverified_claims,
    contradictions: verification.contradictions,
    authoritative_conflicts: verification.authoritative_conflicts,
    record_anomalies: verification.record_anomalies,
    rule_trace: decisionResult.rule_trace,
    explanation_source: 'deterministic_template',
  };

  return {
    isSimulated: true,
    selectedScenarioIds: Array.from(selected),
    decisionResult,
    explanation,
    verification,
    simulatedAudit,
    simulatedRecords: simRecords,
    evidenceDiffs,
    firstChangedGate,
    decisionChanged:
      decisionResult.decision !== baseline.decisionResult.decision ||
      decisionResult.reason_code !== baseline.decisionResult.reason_code,
  };
}
