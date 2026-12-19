/**
 * Single configurable registry for Problem 2 reason codes.
 *
 * Provisional defaults are used until the exact evaluator reason-code catalog
 * is confirmed. Override any key at runtime via REASON_CODES_OVERRIDE_JSON
 * (a JSON object mapping internal key -> evaluator reason_code string).
 */

export const DEFAULT_REASON_CODES = Object.freeze({
  // Conflict & escalation outcomes
  AUTHORITATIVE_CONFLICT: 'AUTHORITATIVE_CONFLICT',
  APPROVAL_CONFLICT: 'CONFLICTING_APPROVAL_RECORDS',
  POLICY_ESCALATION_REQUIRED: 'POLICY_ESCALATION_REQUIRED',

  // Missing evidence & unavailable register outcomes
  APPROVAL_REGISTER_UNAVAILABLE: 'APPROVAL_REGISTER_UNAVAILABLE',
  MISSING_REQUIRED_INFO: 'MISSING_REQUIRED_INFO',
  EXTRACTION_INCOMPLETE: 'EXTRACTION_INCOMPLETE',

  // Manager approval outcomes
  APPROVAL_NOT_FOUND: 'MANAGER_APPROVAL_NOT_FOUND',
  APPROVAL_INVALID_OR_EXPIRED: 'MANAGER_APPROVAL_INVALID',
  APPROVAL_SCOPE_EXCEEDED: 'MANAGER_APPROVAL_SCOPE_EXCEEDED',
  APPROVAL_VERIFIED_APPROVED: 'MANAGER_APPROVAL_VERIFIED',

  // Standard policy outcomes
  RETURN_WINDOW_EXPIRED: 'RETURN_WINDOW_EXPIRED',
  NON_REFUNDABLE_CATEGORY: 'NON_REFUNDABLE_CATEGORY',
  ALREADY_REFUNDED: 'ALREADY_REFUNDED',
  AMOUNT_EXCEEDS_VERIFIED: 'REFUND_AMOUNT_EXCEEDS_VERIFIED',
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND',
  POLICY_ELIGIBLE_APPROVED: 'POLICY_ELIGIBLE',
  POLICY_VIOLATION_REJECTED: 'POLICY_VIOLATION',
});

let activeReasonCodes = { ...DEFAULT_REASON_CODES };

/**
 * Loads optional JSON overrides from process.env.REASON_CODES_OVERRIDE_JSON.
 * Fails fast on invalid JSON or unknown internal keys so typos cannot sneak in.
 */
export function loadReasonCodes(overridesJson = process.env.REASON_CODES_OVERRIDE_JSON) {
  if (!overridesJson) {
    activeReasonCodes = { ...DEFAULT_REASON_CODES };
    return activeReasonCodes;
  }

  let parsed;
  try {
    parsed = JSON.parse(overridesJson);
  } catch (err) {
    throw new Error(`Invalid REASON_CODES_OVERRIDE_JSON: ${err.message}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('REASON_CODES_OVERRIDE_JSON must be a JSON object.');
  }

  const next = { ...DEFAULT_REASON_CODES };
  for (const [key, value] of Object.entries(parsed)) {
    if (!(key in DEFAULT_REASON_CODES)) {
      throw new Error(`Unknown reason code key in override: "${key}"`);
    }
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new Error(`Reason code override for "${key}" must be a non-empty string.`);
    }
    next[key] = value.trim();
  }

  activeReasonCodes = Object.freeze(next);
  return activeReasonCodes;
}

export function getReasonCode(internalKey) {
  if (!(internalKey in activeReasonCodes)) {
    throw new Error(`Unknown internal reason code key: "${internalKey}"`);
  }
  return activeReasonCodes[internalKey];
}

export function getAllReasonCodes() {
  return { ...activeReasonCodes };
}
