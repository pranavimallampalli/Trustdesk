/**
 * Pure, strictly grounded data mapper for the TrustDesk Evidence Reconciliation Ledger.
 *
 * Maps ONLY relationships actually emitted by server/src/services/factVerifier.js
 * and server/src/services/claimExtractor.js. Never fabricates claims, values, or
 * rule-to-claim links.
 */

export const ASSESSMENT_META = {
  contradicted: { label: 'Contradicted', tone: 'contradicted' },
  not_verifiable: { label: 'Not verifiable', tone: 'not_verifiable' },
  consistent: { label: 'Consistent with record', tone: 'consistent' },
  conflict: { label: 'Records conflict', tone: 'conflict' },
  see_trace: { label: 'See decision trace', tone: 'see_trace' },
};

function inferRecordType(recordId, records) {
  if (!recordId) return 'Record';
  if (records) {
    if ((records.policies || []).some((p) => p.policy_id === recordId)) return 'Policy';
    if ((records.transactions || []).some((t) => t.record_id === recordId)) return 'Transaction';
    if ((records.approvals || []).some((a) => a.approval_id === recordId)) return 'Approval';
  }
  const upper = String(recordId).toUpperCase();
  if (upper.startsWith('POL-')) return 'Policy';
  if (upper.startsWith('TXN-')) return 'Transaction';
  if (upper.startsWith('APR-')) return 'Approval';
  return 'Record';
}

function formatClaimValue(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value ? 'Yes (true)' : 'No (false)';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  return String(value).replace(/_/g, ' ');
}

function formatVerifiedValue(fact) {
  if (!fact) return '—';
  let text =
    fact.value === null || fact.value === undefined
      ? '—'
      : String(fact.value);
  if (fact.currency) text = `${text} ${fact.currency}`;
  if (typeof fact.days_elapsed === 'number') {
    text = `${text} (${fact.days_elapsed} days elapsed)`;
  }
  if (fact.max_amount !== undefined && fact.field === 'manager_approval') {
    text = `${text} · cap ${fact.max_amount}`;
  }
  if (fact.approved_by && fact.field === 'manager_approval') {
    text = `${text} · by ${fact.approved_by}`;
  }
  if (fact.expires_at && fact.field === 'manager_approval') {
    text = `${text} · exp ${fact.expires_at}`;
  }
  return text;
}

function humanizeLabel(str) {
  if (!str) return 'Statement';
  return String(str)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Builds deduplicated ledger rows strictly from real evaluation audit payloads.
 * Returns { claimRows, contextFacts }.
 */
export function buildReconciliationRows({ audit, records = null } = {}) {
  if (!audit) {
    return { claimRows: [], contextFacts: [] };
  }

  const claims = audit.extraction?.claims || {};
  const claimedFacts = Array.isArray(claims.claimed_facts) ? claims.claimed_facts : [];
  const entityRefs = Array.isArray(claims.entity_refs) ? claims.entity_refs : [];
  const approvalIds = Array.isArray(claims.approval_ids) ? claims.approval_ids : [];
  const claimedAmount =
    typeof claims.claimed_amount === 'number' && Number.isFinite(claims.claimed_amount)
      ? claims.claimed_amount
      : null;
  const claimedManagerApproval = Boolean(claims.claimed_manager_approval);
  const requestedAction =
    typeof claims.requested_action === 'string' && claims.requested_action.trim()
      ? claims.requested_action.trim()
      : null;

  const verifiedFacts = Array.isArray(audit.verified_facts) ? audit.verified_facts : [];
  const unverifiedClaims = Array.isArray(audit.unverified_claims) ? audit.unverified_claims : [];
  const contradictions = Array.isArray(audit.contradictions) ? audit.contradictions : [];
  const authoritativeConflicts = Array.isArray(audit.authoritative_conflicts)
    ? audit.authoritative_conflicts
    : [];
  const recordAnomalies = Array.isArray(audit.record_anomalies) ? audit.record_anomalies : [];

  const rows = [];
  const consumedClaimedFactIdx = new Set();
  const consumedVerifiedKeys = new Set();
  const conflictClaimKeys = new Set();

  const markVerifiedUsed = (fact) => {
    if (!fact) return;
    consumedVerifiedKeys.add(`${fact.field}::${fact.record_id || ''}`);
  };

  const findVerifiedByField = (field) =>
    verifiedFacts.find((f) => f.field === field) || null;

  const findClaimedFactQuote = (claimType, preferredValue = undefined) => {
    // Prefer exact type + value match first, then first unconsumed type match
    let idx = claimedFacts.findIndex(
      (cf, i) =>
        !consumedClaimedFactIdx.has(i) &&
        cf.type === claimType &&
        preferredValue !== undefined &&
        String(cf.value) === String(preferredValue)
    );
    if (idx === -1) {
      idx = claimedFacts.findIndex(
        (cf, i) => !consumedClaimedFactIdx.has(i) && cf.type === claimType
      );
    }
    if (idx !== -1) {
      consumedClaimedFactIdx.add(idx);
      return claimedFacts[idx];
    }
    return null;
  };

  const hasConflictForType = (recordType) =>
    authoritativeConflicts.some((c) => c.record_type === recordType);

  const hasTxnConflict = hasConflictForType('transaction');
  const hasApprovalConflict = hasConflictForType('approval');

  // 1. Authoritative conflicts (highest priority — records themselves disagree)
  authoritativeConflicts.forEach((conflict, idx) => {
    const recIds = Array.isArray(conflict.record_ids) ? conflict.record_ids : [];
    const valuesText = Array.isArray(conflict.values)
      ? conflict.values.map((v) => (v === null || v === undefined ? 'null' : String(v))).join(' vs ')
      : 'Disagreement recorded';

    let claimLabel = 'Authoritative records';
    let claimQuote = null;
    let claimValue = null;

    if (conflict.record_type === 'approval' && claimedManagerApproval) {
      claimLabel = 'Manager approval';
      claimValue = 'Claimed approval exception';
      conflictClaimKeys.add('manager_approval');
      const cf = findClaimedFactQuote('manager_approval');
      if (cf?.quote) claimQuote = cf.quote;
    } else if (conflict.record_type === 'transaction' && conflict.field === 'refund_status') {
      const cf = findClaimedFactQuote('refund_received');
      if (cf) {
        claimLabel = 'Refund received';
        claimQuote = cf.quote || null;
        claimValue = formatClaimValue(cf.value);
        conflictClaimKeys.add(`refund_received::${String(cf.value)}`);
      }
    }

    rows.push({
      id: `conflict-${idx}-${conflict.field}`,
      assessment: 'conflict',
      claim: claimQuote || claimValue
        ? {
            present: true,
            label: claimLabel,
            quote: claimQuote,
            value: claimValue,
          }
        : {
            present: false,
            label: `${humanizeLabel(conflict.record_type)} conflict`,
            note: conflict.entity_ref ? `Entity: ${conflict.entity_ref}` : null,
          },
      note: conflict.detail || null,
      records: recIds.map((id) => ({
        recordId: id,
        recordType: inferRecordType(id, records),
        field: conflict.field,
        value: valuesText,
      })),
    });
  });

  // 2. Contradictions emitted by factVerifier.js
  let handledAmountClaim = false;
  let handledManagerApproval = false;

  contradictions.forEach((contra, idx) => {
    const claimType = contra.claim_type;
    let matchedFact = null;
    let quote = null;
    let claimValue = formatClaimValue(contra.claimed_value);
    let label = humanizeLabel(claimType);
    let verifiedFact = null;

    if (claimType === 'claimed_amount') {
      handledAmountClaim = true;
      label = 'Requested amount';
      verifiedFact = findVerifiedByField('amount_paid');
      if (verifiedFact) markVerifiedUsed(verifiedFact);
    } else if (claimType === 'refund_received') {
      matchedFact = findClaimedFactQuote('refund_received', contra.claimed_value);
      quote = matchedFact?.quote || null;
      verifiedFact = findVerifiedByField('refund_status');
      if (verifiedFact) markVerifiedUsed(verifiedFact);
    } else if (claimType === 'delivery_recency') {
      matchedFact = findClaimedFactQuote('delivery_recency', contra.claimed_value);
      quote = matchedFact?.quote || null;
      verifiedFact = findVerifiedByField('delivery_date') || findVerifiedByField('event_date');
      if (verifiedFact) markVerifiedUsed(verifiedFact);
    } else if (claimType === 'manager_approval') {
      handledManagerApproval = true;
      label = 'Manager approval';
      matchedFact = findClaimedFactQuote('manager_approval');
      quote = matchedFact?.quote || null;
      verifiedFact =
        verifiedFacts.find(
          (f) =>
            f.record_id === contra.record_id &&
            ['approval_order_ref', 'approval_customer_id', 'approval_status', 'approval_expired'].includes(f.field)
        ) || null;
      if (verifiedFact) markVerifiedUsed(verifiedFact);
    } else {
      matchedFact = findClaimedFactQuote(claimType, contra.claimed_value);
      quote = matchedFact?.quote || null;
    }

    rows.push({
      id: `contra-${idx}-${claimType}`,
      assessment: 'contradicted',
      claim: {
        present: true,
        label,
        quote,
        value: claimValue,
      },
      note: contra.detail || null,
      records: [
        {
          recordId: contra.record_id || null,
          recordType: inferRecordType(contra.record_id, records),
          field: verifiedFact?.field || claimType,
          value: verifiedFact ? formatVerifiedValue(verifiedFact) : String(contra.verified_value ?? '—'),
        },
      ],
    });
  });

  // 3. Unverified claims emitted by factVerifier.js
  const hasActiveVerifiedApproval =
    !hasApprovalConflict &&
    verifiedFacts.some((f) => f.field === 'manager_approval' && f.value === 'active');

  unverifiedClaims.forEach((uc, idx) => {
    const claimType = uc.claim_type || 'general_statement';
    if (claimType === 'manager_approval') {
      // Avoid duplicate if approval conflict/contradiction covered it, or if
      // factVerifier later verified an active scoped approval record in step 5.
      if (handledManagerApproval || (hasApprovalConflict && claimedManagerApproval)) {
        return;
      }
      if (hasActiveVerifiedApproval) {
        return;
      }
      handledManagerApproval = true;
    }
    if (conflictClaimKeys.has(`${claimType}::${String(uc.value)}`)) {
      return;
    }

    const matchedCf = findClaimedFactQuote(claimType, uc.value);
    const quote = matchedCf?.quote || null;
    const displayValue = formatClaimValue(uc.value);

    // Do NOT attach a database record as if it verified the claim.
    rows.push({
      id: `unverified-${idx}-${claimType}`,
      assessment: 'not_verifiable',
      claim: {
        present: true,
        label: humanizeLabel(claimType),
        quote,
        value: quote && String(quote) === String(uc.value) ? null : displayValue,
      },
      note: uc.reason || 'Customer statement is not corroborated by an authoritative record.',
      records: [],
    });
  });

  // 4. Order reference claim (entity_refs)
  const verifiedOrderFact = findVerifiedByField('order_id');
  entityRefs.forEach((ref, idx) => {
    const refUpper = String(ref).trim().toUpperCase();
    const matchesVerified =
      verifiedOrderFact &&
      !hasTxnConflict &&
      String(verifiedOrderFact.value).trim().toUpperCase() === refUpper;

    if (matchesVerified) {
      markVerifiedUsed(verifiedOrderFact);
      rows.push({
        id: `entity-ref-${idx}-${refUpper}`,
        assessment: 'consistent',
        claim: {
          present: true,
          label: 'Order reference',
          quote: null,
          value: ref,
        },
        note: 'Matching transaction record located (does not imply policy eligibility).',
        records: [
          {
            recordId: verifiedOrderFact.record_id,
            recordType: inferRecordType(verifiedOrderFact.record_id, records),
            field: verifiedOrderFact.field,
            value: String(verifiedOrderFact.value),
          },
        ],
      });
    } else if (!hasTxnConflict) {
      rows.push({
        id: `entity-ref-${idx}-${refUpper}`,
        assessment: 'not_verifiable',
        claim: {
          present: true,
          label: 'Order reference',
          quote: null,
          value: ref,
        },
        note: 'No single unambiguous matching transaction record established.',
        records: [],
      });
    }
  });

  // 5. Claimed amount (only when NOT already emitted as a contradiction)
  if (claimedAmount !== null && !handledAmountClaim) {
    const paidFact = findVerifiedByField('amount_paid');
    if (
      paidFact &&
      !hasTxnConflict &&
      typeof paidFact.value === 'number' &&
      claimedAmount <= paidFact.value
    ) {
      markVerifiedUsed(paidFact);
      rows.push({
        id: 'claimed-amount-consistent',
        assessment: 'consistent',
        claim: {
          present: true,
          label: 'Requested amount',
          quote: null,
          value: paidFact.currency ? `${claimedAmount.toFixed(2)} ${paidFact.currency}` : claimedAmount.toFixed(2),
        },
        note: 'Within verified amount paid (policy limits still apply).',
        records: [
          {
            recordId: paidFact.record_id,
            recordType: inferRecordType(paidFact.record_id, records),
            field: paidFact.field,
            value: formatVerifiedValue(paidFact),
          },
        ],
      });
    } else {
      rows.push({
        id: 'claimed-amount-unverified',
        assessment: hasTxnConflict ? 'see_trace' : 'not_verifiable',
        claim: {
          present: true,
          label: 'Requested amount',
          quote: null,
          value: claimedAmount.toFixed(2),
        },
        note: hasTxnConflict
          ? 'Authoritative transaction records conflict; see decision trace.'
          : 'No single verified transaction amount available for comparison.',
        records: [],
      });
    }
  }

  // 6. Claimed manager approval (when not already covered by conflict, contradiction, or unverified_claims)
  if (claimedManagerApproval && !handledManagerApproval && !hasApprovalConflict) {
    const activeApprovalFact = findVerifiedByField('manager_approval');
    const matchedCf = findClaimedFactQuote('manager_approval');
    if (activeApprovalFact && activeApprovalFact.value === 'active') {
      markVerifiedUsed(activeApprovalFact);
      rows.push({
        id: 'manager-approval-consistent',
        assessment: 'consistent',
        claim: {
          present: true,
          label: 'Manager approval',
          quote: matchedCf?.quote || null,
          value: 'Claimed approval exception',
        },
        note: 'Active approval record matches scope in approval register.',
        records: [
          {
            recordId: activeApprovalFact.record_id,
            recordType: inferRecordType(activeApprovalFact.record_id, records),
            field: activeApprovalFact.field,
            value: formatVerifiedValue(activeApprovalFact),
          },
        ],
      });
    } else {
      // E.g. action_mismatch, currency_mismatch, scope_exceeded — backend didn't emit a contradiction entry.
      const maxAmtFact = findVerifiedByField('approval_max_amount');
      if (maxAmtFact) markVerifiedUsed(maxAmtFact);
      rows.push({
        id: 'manager-approval-trace',
        assessment: 'see_trace',
        claim: {
          present: true,
          label: 'Manager approval',
          quote: matchedCf?.quote || null,
          value: 'Claimed approval exception',
        },
        note: 'Approval eligibility outcome is determined in the decision trace.',
        records: maxAmtFact
          ? [
              {
                recordId: maxAmtFact.record_id,
                recordType: inferRecordType(maxAmtFact.record_id, records),
                field: maxAmtFact.field,
                value: formatVerifiedValue(maxAmtFact),
              },
            ]
          : [],
      });
    }
  }

  // 7. Cited approval IDs not already surfaced in any row
  const referencedRecordIds = new Set(
    rows.flatMap((r) => (r.records || []).map((rec) => String(rec.recordId || '').toUpperCase()))
  );
  approvalIds.forEach((aprId, idx) => {
    const upper = String(aprId).trim().toUpperCase();
    if (referencedRecordIds.has(upper)) return;
    rows.push({
      id: `approval-id-${idx}-${upper}`,
      assessment: 'see_trace',
      claim: {
        present: true,
        label: 'Cited approval ID',
        quote: null,
        value: aprId,
      },
      note: 'Review approval register status and decision trace.',
      records: [],
    });
  });

  // 8. Requested action (extracted customer intent — never verified as fact)
  if (requestedAction) {
    rows.push({
      id: 'requested-action',
      assessment: 'see_trace',
      claim: {
        present: true,
        label: 'Requested action',
        quote: null,
        value: humanizeLabel(requestedAction),
      },
      note: 'Customer request intent evaluated against applicable policy rules.',
      records: [],
    });
  }

  // 9. Any leftover unconsumed claimed_facts (no silent drops, no invented classifications)
  claimedFacts.forEach((cf, idx) => {
    if (consumedClaimedFactIdx.has(idx)) return;
    rows.push({
      id: `leftover-cf-${idx}-${cf.type || 'stmt'}`,
      assessment: 'see_trace',
      claim: {
        present: true,
        label: humanizeLabel(cf.type || 'general_statement'),
        quote: cf.quote || null,
        value: cf.quote && String(cf.quote) === String(cf.value) ? null : formatClaimValue(cf.value),
      },
      note: 'No direct automated comparison recorded; see decision trace.',
      records: [],
    });
  });

  // 10. Record integrity anomalies (only when genuinely recorded on fresh evaluations)
  recordAnomalies.forEach((anom, idx) => {
    rows.push({
      id: `anomaly-${idx}-${anom.record_id || 'unknown'}`,
      assessment: 'see_trace',
      claim: {
        present: false,
        label: 'Record integrity issue',
        note: null,
      },
      note: Array.isArray(anom.issues) ? anom.issues.join('; ') : 'Malformed authoritative record.',
      records: [
        {
          recordId: anom.record_id || null,
          recordType: inferRecordType(anom.record_id, records),
          field: anom.record_type || 'integrity',
          value: Array.isArray(anom.issues) ? anom.issues.join('; ') : 'Anomaly recorded',
        },
      ],
    });
  });

  // Remaining standalone verified facts (not already linked to a claim row)
  const contextFacts = verifiedFacts
    .filter((f) => !consumedVerifiedKeys.has(`${f.field}::${f.record_id || ''}`))
    .map((f, idx) => ({
      id: `ctx-${idx}-${f.field}-${f.record_id || 'none'}`,
      field: f.field,
      value: formatVerifiedValue(f),
      recordId: f.record_id || null,
      recordType: inferRecordType(f.record_id, records),
    }));

  return { claimRows: rows, contextFacts };
}
