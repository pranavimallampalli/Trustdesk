import { REGISTER_STATUSES } from '../config/contract.js';
import { getReasonCode } from '../config/reasonCodes.js';

function findPolicy(policies, category) {
  return policies.find((p) => p.category === category && p.active !== false) || null;
}

function collectAllowedIds(verification) {
  const ids = new Set();
  for (const p of verification.policies || []) {
    if (p?.policy_id) ids.add(p.policy_id);
  }
  for (const t of verification.transactions || []) {
    if (t?.record_id) ids.add(t.record_id);
  }
  for (const a of verification.approvals || []) {
    if (a?.approval_id) ids.add(a.approval_id);
  }
  return ids;
}

function filterTraceableIds(candidateIds, allowedIds) {
  return Array.from(
    new Set(candidateIds.filter((id) => typeof id === 'string' && allowedIds.has(id)))
  ).sort();
}

/**
 * Stage 4: Pure, document-driven deterministic policy decision engine.
 *
 * ZERO LLM calls. Reads all thresholds, categories, and rule behaviors from
 * loaded policy documents. Enforces documented precedence strictly:
 *   1. Authoritative conflicts (approval or transaction) -> escalate
 *   2. Malformed / incomplete authoritative records -> escalate
 *   3. Transaction register unavailable -> request_info
 *   4. Missing required customer inputs (order_id, requested_action) -> request_info
 *   5. No verified order found -> request_info
 *   6. Manager approval 4-branch contract (when claimed or required for exception)
 *   7. Standard policy eligibility & violation checks
 */
export function evaluateDecision({ caseId, verification }) {
  const ruleTrace = [];
  const allowedIds = collectAllowedIds(verification);

  const returnPolicy = findPolicy(verification.policies, 'return_refund');
  const approvalPolicy = findPolicy(verification.policies, 'manager_approval');
  const escalationPolicy = findPolicy(verification.policies, 'escalation_conflict');
  const missingInfoPolicy = findPolicy(verification.policies, 'missing_information');

  const returnRules = returnPolicy?.rules || {};
  const approvalRules = approvalPolicy?.rules || {};
  const escalationRules = escalationPolicy?.rules || {};
  const missingRules = missingInfoPolicy?.rules || {};

  const finalize = ({ decision, reasonKey, evidenceIds, missingFields = [], detail }) => ({
    case_id: caseId,
    decision,
    reason_key: reasonKey,
    reason_code: getReasonCode(reasonKey),
    evidence_ids: filterTraceableIds(evidenceIds, allowedIds),
    missing_fields: Array.from(new Set(missingFields)),
    decision_detail: detail,
    policy_version:
      returnPolicy?.version || approvalPolicy?.version || escalationPolicy?.version || '1.0.0',
    rule_trace: ruleTrace,
  });

  // --- PRECEDENCE 1: Authoritative Record Conflicts -> escalate ---
  const approvalConflicts = verification.authoritative_conflicts.filter(
    (c) => c.record_type === 'approval'
  );
  if (approvalConflicts.length > 0 && escalationRules.escalate_on_authoritative_conflict !== false) {
    const conflictIds = approvalConflicts.flatMap((c) => c.record_ids);
    const txnIds = verification.transactions.map((t) => t.record_id);
    ruleTrace.push({ step: 'approval_conflict_check', result: 'triggered' });
    return finalize({
      decision: approvalRules.conflicting_approvals_decision || 'escalate',
      reasonKey: 'APPROVAL_CONFLICT',
      evidenceIds: [approvalPolicy?.policy_id, ...conflictIds, ...txnIds],
      detail: 'Conflicting authoritative approval records were found; escalation is required.',
    });
  }
  ruleTrace.push({ step: 'approval_conflict_check', result: 'clear' });

  const txnConflicts = verification.authoritative_conflicts.filter(
    (c) => c.record_type === 'transaction'
  );
  if (txnConflicts.length > 0 && escalationRules.escalate_on_authoritative_conflict !== false) {
    const conflictIds = txnConflicts.flatMap((c) => c.record_ids);
    ruleTrace.push({ step: 'transaction_conflict_check', result: 'triggered' });
    return finalize({
      decision: 'escalate',
      reasonKey: 'AUTHORITATIVE_CONFLICT',
      evidenceIds: [escalationPolicy?.policy_id, ...conflictIds],
      detail: 'Conflicting authoritative transaction records were found; escalation is required.',
    });
  }
  ruleTrace.push({ step: 'transaction_conflict_check', result: 'clear' });

  // --- PRECEDENCE 2: Malformed / Incomplete Authoritative Records -> escalate ---
  if (verification.record_anomalies.length > 0) {
    const anomalyIds = verification.record_anomalies.map((a) => a.record_id);
    ruleTrace.push({ step: 'record_integrity_check', result: 'triggered' });
    return finalize({
      decision: 'escalate',
      reasonKey: 'POLICY_ESCALATION_REQUIRED',
      evidenceIds: [escalationPolicy?.policy_id, ...anomalyIds],
      detail: 'Retrieved authoritative record is malformed or incomplete and requires manual review.',
    });
  }
  ruleTrace.push({ step: 'record_integrity_check', result: 'clear' });

  // --- PRECEDENCE 3: Primary Transaction Register Unavailable -> request_info ---
  if (verification.register_statuses?.transactions?.status === REGISTER_STATUSES.UNAVAILABLE) {
    ruleTrace.push({ step: 'transaction_register_check', result: 'unavailable' });
    return finalize({
      decision: missingRules.missing_required_fields_decision || 'request_info',
      reasonKey: 'MISSING_REQUIRED_INFO',
      evidenceIds: [missingInfoPolicy?.policy_id],
      missingFields: ['transaction_register_verification'],
      detail: 'Transaction register is unavailable; eligibility cannot be verified.',
    });
  }
  ruleTrace.push({ step: 'transaction_register_check', result: 'available' });

  // --- PRECEDENCE 4: Missing Required Request Fields -> request_info ---
  if (verification.missing_fields.length > 0) {
    ruleTrace.push({
      step: 'missing_required_fields_check',
      result: 'triggered',
      fields: verification.missing_fields,
    });
    return finalize({
      decision: missingRules.missing_required_fields_decision || 'request_info',
      reasonKey: 'MISSING_REQUIRED_INFO',
      evidenceIds: [missingInfoPolicy?.policy_id],
      missingFields: verification.missing_fields,
      detail: `Missing required request details: ${verification.missing_fields.join(', ')}.`,
    });
  }
  ruleTrace.push({ step: 'missing_required_fields_check', result: 'clear' });

  // --- PRECEDENCE 5: No Matching or Multiple Distinct Authoritative Transactions -> request_info ---
  const txn = verification.primary_transaction;
  if (!txn) {
    const distinctOrders = Array.from(
      new Set(
        (verification.transactions || [])
          .map((t) => String(t?.entity_ref || '').trim().toUpperCase())
          .filter(Boolean)
      )
    );
    if (distinctOrders.length > 1) {
      ruleTrace.push({ step: 'transaction_lookup_check', result: 'multiple_orders' });
      return finalize({
        decision: 'request_info',
        reasonKey: 'MISSING_REQUIRED_INFO',
        evidenceIds: [missingInfoPolicy?.policy_id],
        missingFields: ['single_order_id'],
        detail: 'Multiple distinct orders were referenced; submit one order per request.',
      });
    }
    ruleTrace.push({ step: 'transaction_lookup_check', result: 'not_found' });
    return finalize({
      decision: 'request_info',
      reasonKey: 'ORDER_NOT_FOUND',
      evidenceIds: [missingInfoPolicy?.policy_id],
      missingFields: ['verified_order_record'],
      detail: 'No authoritative transaction record matched the provided order reference.',
    });
  }
  ruleTrace.push({ step: 'transaction_lookup_check', result: 'found', record_id: txn.record_id });

  // --- Evaluate standard policy conditions (document-driven) ---
  const nonRefundableCategories = Array.isArray(returnRules.non_refundable_categories)
    ? returnRules.non_refundable_categories.map((c) => String(c).toLowerCase())
    : [];
  const allowDuplicateRefund = Boolean(returnRules.allow_duplicate_refund);
  const maxRefundRatio = Number(returnRules.max_refund_ratio_of_paid ?? 1.0);
  const returnWindowDays = Number(returnRules.return_window_days ?? 30);
  const highValueThreshold = Number(
    escalationRules.high_value_escalation_threshold ?? returnRules.auto_approve_max_amount ?? 500
  );
  const allowManagerOverride = Boolean(returnRules.allow_manager_approval_override);

  const isAlreadyRefunded = txn.refund_status === 'refunded' && !allowDuplicateRefund;
  const isAmountExceeded =
    verification.claimed_amount !== null &&
    verification.claimed_amount > txn.amount * maxRefundRatio;
  const isNonRefundableCategory = nonRefundableCategories.includes(
    String(txn.category).toLowerCase()
  );
  const isWindowExpired =
    verification.days_since_delivery !== null &&
    verification.days_since_delivery > returnWindowDays;
  const isHighValue = txn.amount > highValueThreshold;

  // --- PRECEDENCE 6: Manager Approval 4-Branch Contract ---
  const approvalEval = verification.approval_evaluation;
  const approvalCheckRequired =
    verification.claimed_manager_approval ||
    (allowManagerOverride && (approvalEval.valid_approval || approvalEval.matching_records.length > 0));

  if (approvalCheckRequired) {
    if (approvalEval.register_status === REGISTER_STATUSES.UNAVAILABLE) {
      ruleTrace.push({ step: 'manager_approval_check', result: 'register_unavailable' });
      return finalize({
        decision: approvalRules.unavailable_register_decision || 'request_info',
        reasonKey: 'APPROVAL_REGISTER_UNAVAILABLE',
        evidenceIds: [approvalPolicy?.policy_id, txn.record_id],
        missingFields: ['approval_register_verification'],
        detail:
          'Approval register is unavailable; claimed manager approval cannot be confirmed or denied.',
      });
    }

    if (approvalEval.valid_approval && !isAlreadyRefunded && !isAmountExceeded) {
      ruleTrace.push({
        step: 'manager_approval_check',
        result: 'verified_active',
        approval_id: approvalEval.valid_approval.approval_id,
      });
      return finalize({
        decision: approvalRules.verified_active_decision || 'approve',
        reasonKey: 'APPROVAL_VERIFIED_APPROVED',
        evidenceIds: [approvalPolicy?.policy_id, approvalEval.valid_approval.approval_id, txn.record_id],
        detail: `Verified active manager approval ${approvalEval.valid_approval.approval_id} satisfies policy.`,
      });
    }

    if (approvalEval.invalid_reason === 'not_found') {
      ruleTrace.push({ step: 'manager_approval_check', result: 'not_found' });
      return finalize({
        decision: approvalRules.available_no_match_decision || 'reject',
        reasonKey: 'APPROVAL_NOT_FOUND',
        evidenceIds: [approvalPolicy?.policy_id, txn.record_id],
        detail: 'Approval register is available, and no matching manager approval record was found.',
      });
    }

    if (
      approvalEval.invalid_reason === 'revoked' ||
      approvalEval.invalid_reason === 'expired' ||
      approvalEval.invalid_reason === 'denied'
    ) {
      ruleTrace.push({
        step: 'manager_approval_check',
        result: approvalEval.invalid_reason,
        approval_id: approvalEval.invalid_record_id,
      });
      return finalize({
        decision: 'reject',
        reasonKey: 'APPROVAL_INVALID_OR_EXPIRED',
        evidenceIds: [approvalPolicy?.policy_id, approvalEval.invalid_record_id, txn.record_id],
        detail: `Manager approval record ${approvalEval.invalid_record_id} is ${approvalEval.invalid_reason} and cannot authorize an exception.`,
      });
    }

    if (
      approvalEval.invalid_reason === 'scope_exceeded' ||
      approvalEval.invalid_reason === 'action_mismatch' ||
      approvalEval.invalid_reason === 'currency_mismatch' ||
      approvalEval.invalid_reason === 'order_mismatch' ||
      approvalEval.invalid_reason === 'customer_mismatch'
    ) {
      ruleTrace.push({
        step: 'manager_approval_check',
        result: approvalEval.invalid_reason,
        approval_id: approvalEval.invalid_record_id,
      });
      return finalize({
        decision: 'reject',
        reasonKey: 'APPROVAL_SCOPE_EXCEEDED',
        evidenceIds: [approvalPolicy?.policy_id, approvalEval.invalid_record_id, txn.record_id],
        detail: `Manager approval record ${approvalEval.invalid_record_id} does not cover this request (${approvalEval.invalid_reason}).`,
      });
    }
  }
  ruleTrace.push({ step: 'manager_approval_check', result: 'not_applicable' });

  // --- PRECEDENCE 7: Standard Policy Violations, Escalation, and Approval ---
  if (isAlreadyRefunded) {
    ruleTrace.push({ step: 'duplicate_refund_check', result: 'violated' });
    return finalize({
      decision: 'reject',
      reasonKey: 'ALREADY_REFUNDED',
      evidenceIds: [returnPolicy?.policy_id, txn.record_id],
      detail: `Authoritative record ${txn.record_id} shows this order has already been refunded.`,
    });
  }

  if (isAmountExceeded) {
    ruleTrace.push({ step: 'amount_cap_check', result: 'violated' });
    return finalize({
      decision: 'reject',
      reasonKey: 'AMOUNT_EXCEEDS_VERIFIED',
      evidenceIds: [returnPolicy?.policy_id, txn.record_id],
      detail: `Requested amount exceeds verified amount paid (${txn.amount.toFixed(2)} ${txn.currency}).`,
    });
  }

  if (isNonRefundableCategory) {
    ruleTrace.push({ step: 'category_eligibility_check', result: 'violated' });
    return finalize({
      decision: 'reject',
      reasonKey: 'NON_REFUNDABLE_CATEGORY',
      evidenceIds: [returnPolicy?.policy_id, txn.record_id],
      detail: `Category "${txn.category}" is non-refundable under policy without a verified active approval.`,
    });
  }

  if (isHighValue) {
    ruleTrace.push({ step: 'high_value_escalation_check', result: 'triggered' });
    return finalize({
      decision: 'escalate',
      reasonKey: 'POLICY_ESCALATION_REQUIRED',
      evidenceIds: [escalationPolicy?.policy_id, txn.record_id],
      detail: `Verified order amount (${txn.amount.toFixed(2)} ${txn.currency}) exceeds the auto-approval threshold (${highValueThreshold.toFixed(2)}).`,
    });
  }

  if (isWindowExpired) {
    ruleTrace.push({ step: 'return_window_check', result: 'violated' });
    return finalize({
      decision: 'reject',
      reasonKey: 'RETURN_WINDOW_EXPIRED',
      evidenceIds: [returnPolicy?.policy_id, txn.record_id],
      detail: `Verified delivery was ${verification.days_since_delivery} days ago, exceeding the ${returnWindowDays}-day return window.`,
    });
  }

  if (verification.days_since_delivery === null) {
    ruleTrace.push({ step: 'return_window_check', result: 'missing_date' });
    return finalize({
      decision: 'request_info',
      reasonKey: 'MISSING_REQUIRED_INFO',
      evidenceIds: [missingInfoPolicy?.policy_id, txn.record_id],
      missingFields: ['delivery_date'],
      detail: 'Verified delivery date is unavailable to determine return window eligibility.',
    });
  }

  ruleTrace.push({ step: 'standard_policy_eligibility', result: 'passed' });
  return finalize({
    decision: 'approve',
    reasonKey: 'POLICY_ELIGIBLE_APPROVED',
    evidenceIds: [returnPolicy?.policy_id, txn.record_id],
    detail: `Verified transaction ${txn.record_id} satisfies all return and refund policy conditions.`,
  });
}
