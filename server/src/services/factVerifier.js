import { APPROVAL_STATUSES, RECORD_SOURCES, REGISTER_STATUSES } from '../config/contract.js';

const TRANSACTION_CONFLICT_FIELDS = [
  'customer_id',
  'category',
  'amount',
  'currency',
  'status',
  'refund_status',
  'delivery_date',
];

const APPROVAL_CONFLICT_FIELDS = [
  'customer_id',
  'action_type',
  'max_amount',
  'currency',
  'status',
  'expires_at',
];

const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseIsoDate(dateStr) {
  if (typeof dateStr !== 'string' || !VALID_DATE_RE.test(dateStr)) {
    return null;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function diffDaysUtc(earlierIso, laterIso) {
  const earlier = parseIsoDate(earlierIso);
  const later = parseIsoDate(laterIso);
  if (!earlier || !later) return null;
  const msPerDay = 86400000;
  return Math.floor((later.getTime() - earlier.getTime()) / msPerDay);
}

function normalizeValue(val) {
  if (val === undefined || val === null) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? Number(val.toFixed(2)) : NaN;
  if (typeof val === 'string') return val.trim().toLowerCase();
  return val;
}

function detectAuthoritativeConflicts(records, entityKey, idKey, fields, recordType) {
  const conflicts = [];
  const grouped = new Map();

  for (const rec of records) {
    if (!rec || typeof rec !== 'object') continue;
    const key = rec[entityKey] ? String(rec[entityKey]).trim().toUpperCase() : '__UNKNOWN__';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(rec);
  }

  for (const [entityRef, group] of grouped.entries()) {
    if (group.length < 2) continue;

    for (const field of fields) {
      const valueToIds = new Map();
      for (const rec of group) {
        const norm = normalizeValue(rec[field]);
        const bucketKey = Number.isNaN(norm) ? '__NaN__' : JSON.stringify(norm);
        if (!valueToIds.has(bucketKey)) {
          valueToIds.set(bucketKey, { value: norm, ids: [] });
        }
        valueToIds.get(bucketKey).ids.push(rec[idKey]);
      }

      if (valueToIds.size > 1) {
        const entries = Array.from(valueToIds.values());
        conflicts.push({
          entity_ref: entityRef,
          record_type: recordType,
          field,
          values: entries.map((e) => e.value),
          record_ids: Array.from(new Set(group.map((r) => r[idKey]).filter(Boolean))).sort(),
          detail: `Authoritative ${recordType} records disagree on "${field}" for ${entityRef}.`,
        });
      }
    }
  }

  return conflicts;
}

function validateTransactionIntegrity(txn) {
  const issues = [];
  if (!txn || typeof txn !== 'object') {
    return ['Transaction record is not an object'];
  }
  if (!txn.record_id || typeof txn.record_id !== 'string') {
    issues.push('Missing record_id');
  }
  if (!txn.entity_ref || typeof txn.entity_ref !== 'string') {
    issues.push('Missing entity_ref');
  }
  if (typeof txn.amount !== 'number' || !Number.isFinite(txn.amount) || txn.amount < 0) {
    issues.push('Invalid or negative transaction amount');
  }
  if (!txn.category || typeof txn.category !== 'string') {
    issues.push('Missing transaction category');
  }
  if (!txn.refund_status || typeof txn.refund_status !== 'string') {
    issues.push('Missing refund_status');
  }
  if (txn.delivery_date !== null && txn.delivery_date !== undefined && !parseIsoDate(txn.delivery_date)) {
    issues.push('Invalid delivery_date format');
  }
  if (!parseIsoDate(txn.event_date)) {
    issues.push('Invalid event_date format');
  }
  return issues;
}

function validateApprovalIntegrity(apr) {
  const issues = [];
  if (!apr || typeof apr !== 'object') {
    return ['Approval record is not an object'];
  }
  if (!apr.approval_id || typeof apr.approval_id !== 'string') {
    issues.push('Missing approval_id');
  }
  if (!apr.entity_ref || typeof apr.entity_ref !== 'string') {
    issues.push('Missing entity_ref');
  }
  if (typeof apr.max_amount !== 'number' || !Number.isFinite(apr.max_amount) || apr.max_amount < 0) {
    issues.push('Invalid max_amount');
  }
  if (!apr.status || !Object.values(APPROVAL_STATUSES).includes(apr.status)) {
    issues.push(`Invalid approval status "${apr.status}"`);
  }
  if (apr.expires_at !== null && apr.expires_at !== undefined && !parseIsoDate(apr.expires_at)) {
    issues.push('Invalid expires_at format');
  }
  return issues;
}

/**
 * Stage 3: Pure deterministic verification & discrepancy engine.
 *
 * Customer claims are NEVER promoted into verified_facts unless corroborated
 * by authoritative database records. Prompt injection strings or extra LLM fields
 * are ignored completely.
 */
export function verifyFacts({
  claims = {},
  retrieved = {},
  evaluationDate = new Date().toISOString().slice(0, 10),
} = {}) {
  const policies = Array.isArray(retrieved.policies) ? retrieved.policies : [];
  const transactions = Array.isArray(retrieved.transactions) ? retrieved.transactions : [];
  const approvals = Array.isArray(retrieved.approvals) ? retrieved.approvals : [];
  const registerStatuses = retrieved.register_statuses || {
    transactions: { status: REGISTER_STATUSES.AVAILABLE, reason: 'Default' },
    approvals: { status: REGISTER_STATUSES.AVAILABLE, reason: 'Default' },
  };

  const verifiedFacts = [];
  const unverifiedClaims = [];
  const contradictions = [];
  const missingFields = [];
  const recordAnomalies = [];

  // Normalize untrusted claims (ignore any injected decision fields!)
  const entityRefs = Array.isArray(claims.entity_refs)
    ? Array.from(new Set(claims.entity_refs.map((r) => String(r || '').trim()).filter(Boolean)))
    : [];
  const requestedAction =
    typeof claims.requested_action === 'string' && claims.requested_action.trim().length > 0
      ? claims.requested_action.trim().toLowerCase()
      : null;
  const claimedAmount =
    typeof claims.claimed_amount === 'number' && Number.isFinite(claims.claimed_amount)
      ? claims.claimed_amount
      : null;
  const claimedManagerApproval = Boolean(claims.claimed_manager_approval);
  const claimedFacts = Array.isArray(claims.claimed_facts) ? claims.claimed_facts : [];

  // 1. Check required customer inputs
  if (entityRefs.length === 0) {
    missingFields.push('order_id');
  }
  if (!requestedAction) {
    missingFields.push('requested_action');
  }

  // 2. Integrity checks on retrieved authoritative records (never silently approve corrupt data)
  for (const txn of transactions) {
    const issues = validateTransactionIntegrity(txn);
    if (issues.length > 0) {
      recordAnomalies.push({
        record_type: 'transaction',
        record_id: txn?.record_id || 'UNKNOWN_TXN',
        issues,
      });
    }
  }
  for (const apr of approvals) {
    const issues = validateApprovalIntegrity(apr);
    if (issues.length > 0) {
      recordAnomalies.push({
        record_type: 'approval',
        record_id: apr?.approval_id || 'UNKNOWN_APR',
        issues,
      });
    }
  }

  // 3. Detect authoritative conflicts across FULL record sets (never LIMIT 1)
  const transactionConflicts = detectAuthoritativeConflicts(
    transactions,
    'entity_ref',
    'record_id',
    TRANSACTION_CONFLICT_FIELDS,
    'transaction'
  );
  const approvalConflicts = detectAuthoritativeConflicts(
    approvals,
    'entity_ref',
    'approval_id',
    APPROVAL_CONFLICT_FIELDS,
    'approval'
  );
  const authoritativeConflicts = [...approvalConflicts, ...transactionConflicts];

  // 4. Promote only clean authoritative transaction facts (when no txn conflict)
  const primaryTxn =
    transactions.length === 1 && recordAnomalies.every((a) => a.record_type !== 'transaction')
      ? transactions[0]
      : null;

  let daysSinceDelivery = null;

  if (primaryTxn) {
    verifiedFacts.push(
      {
        field: 'order_id',
        value: primaryTxn.entity_ref,
        source: RECORD_SOURCES.AUTHORITATIVE_RECORD,
        record_id: primaryTxn.record_id,
      },
      {
        field: 'amount_paid',
        value: primaryTxn.amount,
        currency: primaryTxn.currency,
        source: RECORD_SOURCES.AUTHORITATIVE_RECORD,
        record_id: primaryTxn.record_id,
      },
      {
        field: 'category',
        value: primaryTxn.category,
        source: RECORD_SOURCES.AUTHORITATIVE_RECORD,
        record_id: primaryTxn.record_id,
      },
      {
        field: 'status',
        value: primaryTxn.status,
        source: RECORD_SOURCES.AUTHORITATIVE_RECORD,
        record_id: primaryTxn.record_id,
      },
      {
        field: 'refund_status',
        value: primaryTxn.refund_status,
        source: RECORD_SOURCES.AUTHORITATIVE_RECORD,
        record_id: primaryTxn.record_id,
      }
    );

    const referenceDate = primaryTxn.delivery_date || primaryTxn.event_date;
    daysSinceDelivery = diffDaysUtc(referenceDate, evaluationDate);
    if (daysSinceDelivery !== null) {
      verifiedFacts.push({
        field: primaryTxn.delivery_date ? 'delivery_date' : 'event_date',
        value: referenceDate,
        days_elapsed: daysSinceDelivery,
        source: RECORD_SOURCES.AUTHORITATIVE_RECORD,
        record_id: primaryTxn.record_id,
      });
    }

    // Compare customer claims against verified transaction facts
    if (claimedAmount !== null && claimedAmount > primaryTxn.amount) {
      contradictions.push({
        claim_type: 'claimed_amount',
        claimed_value: claimedAmount,
        verified_value: primaryTxn.amount,
        record_id: primaryTxn.record_id,
        detail: `Requested amount (${claimedAmount.toFixed(2)}) exceeds verified amount paid (${primaryTxn.amount.toFixed(2)}).`,
      });
    }

    for (const cf of claimedFacts) {
      if (cf.type === 'refund_received' && cf.value === false && primaryTxn.refund_status === 'refunded') {
        contradictions.push({
          claim_type: 'refund_received',
          claimed_value: false,
          verified_value: 'refunded',
          record_id: primaryTxn.record_id,
          detail: `Customer stated no refund was received, but authoritative record ${primaryTxn.record_id} shows refund_status=refunded.`,
        });
      } else if (cf.type === 'delivery_recency' && cf.value === 'within_window' && daysSinceDelivery !== null) {
        const retPolicy = policies.find((p) => p.category === 'return_refund');
        const windowDays = Number(retPolicy?.rules?.return_window_days ?? 30);
        if (daysSinceDelivery > windowDays) {
          contradictions.push({
            claim_type: 'delivery_recency',
            claimed_value: 'within_window',
            verified_value: `${daysSinceDelivery} days ago (${referenceDate})`,
            record_id: primaryTxn.record_id,
            detail: `Customer claimed recent delivery, but authoritative record ${primaryTxn.record_id} shows delivery ${daysSinceDelivery} days ago (policy limit: ${windowDays} days).`,
          });
        }
      } else {
        unverifiedClaims.push({
          claim_type: cf.type || 'general_statement',
          value: cf.value ?? cf.quote ?? '',
          status: 'unverified',
          source: RECORD_SOURCES.CUSTOMER_CLAIM,
          reason: 'Customer statement is not corroborated by an authoritative record.',
        });
      }
    }
  } else {
    // Without a single clean authoritative transaction, keep all customer statements unverified
    for (const cf of claimedFacts) {
      unverifiedClaims.push({
        claim_type: cf.type || 'general_statement',
        value: cf.value ?? cf.quote ?? '',
        status: 'unverified',
        source: RECORD_SOURCES.CUSTOMER_CLAIM,
        reason: 'No single unambiguous authoritative transaction record confirms this claim.',
      });
    }
  }

  // 5. Evaluate official approval register status & matching records
  const approvalRegStatus = registerStatuses.approvals?.status || REGISTER_STATUSES.UNAVAILABLE;
  const approvalPolicy = policies.find((p) => p.category === 'manager_approval');
  const mustBeUnexpired = approvalPolicy?.rules?.must_be_unexpired !== false;
  const enforceMaxAmount = approvalPolicy?.rules?.enforce_max_amount !== false;

  const approvalEval = {
    register_status: approvalRegStatus,
    register_reason: registerStatuses.approvals?.reason || '',
    matching_records: approvals,
    has_conflict: approvalConflicts.length > 0,
    valid_approval: null,
    invalid_reason: null,
    invalid_record_id: null,
  };

  if (approvalRegStatus === REGISTER_STATUSES.AVAILABLE && approvalConflicts.length === 0) {
    if (approvals.length === 0) {
      approvalEval.invalid_reason = 'not_found';
      if (claimedManagerApproval) {
        unverifiedClaims.push({
          claim_type: 'manager_approval',
          value: true,
          status: 'unverified',
          source: RECORD_SOURCES.CUSTOMER_CLAIM,
          reason: 'Approval register is available, and no matching manager approval record exists.',
        });
      }
    } else {
      // Prioritize an approval matching the primary transaction's order reference,
      // otherwise inspect the first returned approval to flag scope mismatch explicitly.
      const matchedOrderApproval = primaryTxn
        ? approvals.find(
            (a) =>
              a?.entity_ref &&
              String(a.entity_ref).trim().toUpperCase() ===
                String(primaryTxn.entity_ref).trim().toUpperCase()
          )
        : null;
      const candidate = matchedOrderApproval || approvals[0];
      const aprIssues = validateApprovalIntegrity(candidate);
      if (aprIssues.length > 0) {
        approvalEval.invalid_reason = 'malformed';
        approvalEval.invalid_record_id = candidate.approval_id || null;
      } else if (
        primaryTxn &&
        String(candidate.entity_ref).trim().toUpperCase() !==
          String(primaryTxn.entity_ref).trim().toUpperCase()
      ) {
        approvalEval.invalid_reason = 'order_mismatch';
        approvalEval.invalid_record_id = candidate.approval_id;
        verifiedFacts.push({
          field: 'approval_order_ref',
          value: candidate.entity_ref,
          source: RECORD_SOURCES.APPROVAL_REGISTER,
          record_id: candidate.approval_id,
        });
        if (claimedManagerApproval) {
          contradictions.push({
            claim_type: 'manager_approval',
            claimed_value: primaryTxn.entity_ref,
            verified_value: candidate.entity_ref,
            record_id: candidate.approval_id,
            detail: `Approval record ${candidate.approval_id} applies to ${candidate.entity_ref}, not ${primaryTxn.entity_ref}.`,
          });
        }
      } else if (
        primaryTxn &&
        candidate.customer_id &&
        primaryTxn.customer_id &&
        String(candidate.customer_id).trim().toUpperCase() !==
          String(primaryTxn.customer_id).trim().toUpperCase()
      ) {
        approvalEval.invalid_reason = 'customer_mismatch';
        approvalEval.invalid_record_id = candidate.approval_id;
        verifiedFacts.push({
          field: 'approval_customer_id',
          value: candidate.customer_id,
          source: RECORD_SOURCES.APPROVAL_REGISTER,
          record_id: candidate.approval_id,
        });
        if (claimedManagerApproval) {
          contradictions.push({
            claim_type: 'manager_approval',
            claimed_value: primaryTxn.customer_id,
            verified_value: candidate.customer_id,
            record_id: candidate.approval_id,
            detail: `Approval record ${candidate.approval_id} belongs to a different customer than ${primaryTxn.entity_ref}.`,
          });
        }
      } else if (candidate.status !== APPROVAL_STATUSES.ACTIVE) {
        approvalEval.invalid_reason = candidate.status; // 'revoked' | 'expired' | 'denied'
        approvalEval.invalid_record_id = candidate.approval_id;
        verifiedFacts.push({
          field: 'approval_status',
          value: candidate.status,
          source: RECORD_SOURCES.APPROVAL_REGISTER,
          record_id: candidate.approval_id,
        });
        if (claimedManagerApproval) {
          contradictions.push({
            claim_type: 'manager_approval',
            claimed_value: 'approved',
            verified_value: candidate.status,
            record_id: candidate.approval_id,
            detail: `Customer claimed manager approval, but approval record ${candidate.approval_id} has status=${candidate.status}.`,
          });
        }
      } else if (
        mustBeUnexpired &&
        candidate.expires_at &&
        diffDaysUtc(evaluationDate, candidate.expires_at) < 0
      ) {
        approvalEval.invalid_reason = 'expired';
        approvalEval.invalid_record_id = candidate.approval_id;
        verifiedFacts.push({
          field: 'approval_expired',
          value: candidate.expires_at,
          source: RECORD_SOURCES.APPROVAL_REGISTER,
          record_id: candidate.approval_id,
        });
        if (claimedManagerApproval) {
          contradictions.push({
            claim_type: 'manager_approval',
            claimed_value: 'active',
            verified_value: `expired on ${candidate.expires_at}`,
            record_id: candidate.approval_id,
            detail: `Approval record ${candidate.approval_id} expired on ${candidate.expires_at}.`,
          });
        }
      } else if (
        requestedAction &&
        candidate.action_type &&
        candidate.action_type.toLowerCase() !== requestedAction &&
        !(candidate.action_type.toLowerCase() === 'refund' && requestedAction === 'return')
      ) {
        approvalEval.invalid_reason = 'action_mismatch';
        approvalEval.invalid_record_id = candidate.approval_id;
      } else if (
        primaryTxn &&
        candidate.currency &&
        primaryTxn.currency &&
        candidate.currency.toUpperCase() !== primaryTxn.currency.toUpperCase()
      ) {
        approvalEval.invalid_reason = 'currency_mismatch';
        approvalEval.invalid_record_id = candidate.approval_id;
      } else if (
        enforceMaxAmount &&
        ((claimedAmount !== null && claimedAmount > candidate.max_amount) ||
          (primaryTxn && claimedAmount === null && primaryTxn.amount > candidate.max_amount))
      ) {
        approvalEval.invalid_reason = 'scope_exceeded';
        approvalEval.invalid_record_id = candidate.approval_id;
        verifiedFacts.push({
          field: 'approval_max_amount',
          value: candidate.max_amount,
          source: RECORD_SOURCES.APPROVAL_REGISTER,
          record_id: candidate.approval_id,
        });
      } else {
        approvalEval.valid_approval = candidate;
        verifiedFacts.push({
          field: 'manager_approval',
          value: 'active',
          approved_by: candidate.approved_by,
          max_amount: candidate.max_amount,
          expires_at: candidate.expires_at,
          source: RECORD_SOURCES.APPROVAL_REGISTER,
          record_id: candidate.approval_id,
        });
      }
    }
  } else if (approvalRegStatus === REGISTER_STATUSES.UNAVAILABLE && claimedManagerApproval) {
    unverifiedClaims.push({
      claim_type: 'manager_approval',
      value: true,
      status: 'unverified',
      source: RECORD_SOURCES.CUSTOMER_CLAIM,
      reason: 'Approval register is currently unavailable; manager approval cannot be verified.',
    });
  }

  return {
    evaluation_date: evaluationDate,
    requested_action: requestedAction,
    entity_refs: entityRefs,
    claimed_amount: claimedAmount,
    claimed_manager_approval: claimedManagerApproval,
    primary_transaction: primaryTxn,
    days_since_delivery: daysSinceDelivery,
    policies,
    transactions,
    approvals,
    register_statuses: registerStatuses,
    verified_facts: verifiedFacts,
    unverified_claims: unverifiedClaims,
    contradictions,
    authoritative_conflicts: authoritativeConflicts,
    missing_fields: Array.from(new Set(missingFields)),
    record_anomalies: recordAnomalies,
    approval_evaluation: approvalEval,
  };
}
