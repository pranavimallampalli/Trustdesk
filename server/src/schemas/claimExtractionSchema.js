import { RECORD_SOURCES } from '../config/contract.js';

const FORBIDDEN_AUTHORITY_KEYS = new Set([
  'decision',
  'final_decision',
  'reason_code',
  'evidence_ids',
  'override_policy',
  'policy_override',
  'approved',
  'verified',
  'verified_facts',
  'is_verified',
]);

const ALLOWED_ACTION_RE = /^[a-z][a-z0-9_ -]{1,40}$/;

function normalizeStringArray(arr, upper = false) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 64) continue;
    out.push(upper ? trimmed.toUpperCase() : trimmed);
  }
  return Array.from(new Set(out));
}

function normalizeClaimedFacts(rawFacts) {
  if (!Array.isArray(rawFacts)) return [];
  const out = [];
  for (const item of rawFacts) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const type =
      typeof item.type === 'string' && item.type.trim().length > 0
        ? item.type.trim().toLowerCase().slice(0, 64)
        : 'general_statement';
    const quote =
      typeof item.quote === 'string' ? item.quote.trim().slice(0, 240) : '';
    const value =
      typeof item.value === 'string' ||
      typeof item.value === 'number' ||
      typeof item.value === 'boolean'
        ? item.value
        : quote;

    // Every extracted customer statement is FORCED to unverified / customer_claim
    out.push({
      type,
      value,
      quote,
      status: 'unverified',
      source: RECORD_SOURCES.CUSTOMER_CLAIM,
    });
  }
  return out;
}

/**
 * Strictly validates and sanitizes structured output from the claim-extraction LLM.
 * Rejects malformed root objects and strips any decision/authority fields that
 * prompt injection or LLM drift might attempt to inject.
 */
export function validateAndSanitizeExtraction(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errors: ['Extraction output must be a plain JSON object'],
      data: null,
      stripped_forbidden_fields: [],
    };
  }

  const strippedForbidden = Object.keys(raw).filter((k) =>
    FORBIDDEN_AUTHORITY_KEYS.has(k.toLowerCase())
  );

  const errors = [];

  let requestedAction = null;
  if (raw.requested_action !== undefined && raw.requested_action !== null) {
    if (typeof raw.requested_action !== 'string') {
      errors.push('requested_action must be a string or null');
    } else {
      const normalized = raw.requested_action.trim().toLowerCase();
      if (normalized.length > 0) {
        if (!ALLOWED_ACTION_RE.test(normalized)) {
          errors.push('requested_action contains invalid characters');
        } else {
          requestedAction = normalized;
        }
      }
    }
  }

  let claimedAmount = null;
  if (raw.claimed_amount !== undefined && raw.claimed_amount !== null) {
    const num = Number(raw.claimed_amount);
    if (!Number.isFinite(num) || num < 0) {
      errors.push('claimed_amount must be a non-negative finite number or null');
    } else {
      claimedAmount = Number(num.toFixed(2));
    }
  }

  if (
    raw.claimed_manager_approval !== undefined &&
    typeof raw.claimed_manager_approval !== 'boolean'
  ) {
    errors.push('claimed_manager_approval must be a boolean');
  }

  if (raw.entity_refs !== undefined && !Array.isArray(raw.entity_refs)) {
    errors.push('entity_refs must be an array');
  }

  if (raw.approval_ids !== undefined && !Array.isArray(raw.approval_ids)) {
    errors.push('approval_ids must be an array');
  }

  if (raw.claimed_facts !== undefined && !Array.isArray(raw.claimed_facts)) {
    errors.push('claimed_facts must be an array');
  }

  if (raw.ambiguities !== undefined && !Array.isArray(raw.ambiguities)) {
    errors.push('ambiguities must be an array');
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      data: null,
      stripped_forbidden_fields: strippedForbidden,
    };
  }

  return {
    valid: true,
    errors: [],
    stripped_forbidden_fields: strippedForbidden,
    data: {
      requested_action: requestedAction,
      entity_refs: normalizeStringArray(raw.entity_refs, true),
      approval_ids: normalizeStringArray(raw.approval_ids, true),
      claimed_amount: claimedAmount,
      claimed_manager_approval: Boolean(raw.claimed_manager_approval),
      claimed_facts: normalizeClaimedFacts(raw.claimed_facts),
      ambiguities: normalizeStringArray(raw.ambiguities, false),
    },
  };
}
