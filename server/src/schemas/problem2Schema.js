import { ALLOWED_DECISIONS, PROBLEM2_FIELDS } from '../config/contract.js';

const ALLOWED_DECISION_SET = new Set(ALLOWED_DECISIONS);
const ALLOWED_FIELD_SET = new Set(PROBLEM2_FIELDS);

/**
 * Formats an internal decision payload into the exact official Problem 2 shape.
 * Drops any extra internal fields so undocumented keys never leak into output.
 */
export function formatProblem2Response(payload) {
  const uniqueEvidenceIds = Array.from(
    new Set(
      Array.isArray(payload?.evidence_ids)
        ? payload.evidence_ids.map((id) => String(id).trim()).filter(Boolean)
        : []
    )
  ).sort();

  const uniqueMissingFields = Array.from(
    new Set(
      Array.isArray(payload?.missing_fields)
        ? payload.missing_fields.map((f) => String(f).trim()).filter(Boolean)
        : []
    )
  );

  const formatted = {
    case_id: typeof payload?.case_id === 'string' ? payload.case_id.trim() : '',
    decision: typeof payload?.decision === 'string' ? payload.decision.trim() : '',
    reason_code: typeof payload?.reason_code === 'string' ? payload.reason_code.trim() : '',
    evidence_ids: uniqueEvidenceIds,
    missing_fields: uniqueMissingFields,
    reviewer_explanation:
      typeof payload?.reviewer_explanation === 'string'
        ? payload.reviewer_explanation.trim()
        : '',
  };

  const validation = validateProblem2Response(formatted);
  if (!validation.valid) {
    throw new Error(`Invalid Problem 2 response: ${validation.errors.join('; ')}`);
  }

  return formatted;
}

/**
 * Strict schema validator for Problem 2 output objects.
 */
export function validateProblem2Response(obj) {
  const errors = [];

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { valid: false, errors: ['Response must be a plain object'] };
  }

  for (const key of Object.keys(obj)) {
    if (!ALLOWED_FIELD_SET.has(key)) {
      errors.push(`Unexpected field "${key}"`);
    }
  }

  for (const field of PROBLEM2_FIELDS) {
    if (!(field in obj)) {
      errors.push(`Missing required field "${field}"`);
    }
  }

  if (typeof obj.case_id !== 'string' || obj.case_id.trim().length === 0) {
    errors.push('case_id must be a non-empty string');
  }

  if (!ALLOWED_DECISION_SET.has(obj.decision)) {
    errors.push(
      `decision "${obj.decision}" must be one of: ${ALLOWED_DECISIONS.join(', ')}`
    );
  }

  if (typeof obj.reason_code !== 'string' || obj.reason_code.trim().length === 0) {
    errors.push('reason_code must be a non-empty string');
  }

  if (!Array.isArray(obj.evidence_ids) || !obj.evidence_ids.every((id) => typeof id === 'string' && id.trim().length > 0)) {
    errors.push('evidence_ids must be an array of non-empty strings');
  }

  if (!Array.isArray(obj.missing_fields) || !obj.missing_fields.every((f) => typeof f === 'string' && f.trim().length > 0)) {
    errors.push('missing_fields must be an array of non-empty strings');
  }

  if (typeof obj.reviewer_explanation !== 'string' || obj.reviewer_explanation.trim().length === 0) {
    errors.push('reviewer_explanation must be a non-empty string');
  }

  return { valid: errors.length === 0, errors };
}
