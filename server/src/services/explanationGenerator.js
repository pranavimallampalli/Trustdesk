import { formatProblem2Response } from '../schemas/problem2Schema.js';

const ID_TOKEN_RE = /\b(?:POL|TXN|APR)-[A-Z0-9-]+\b/g;

const CONFLICTING_DECISION_TERMS = {
  approve: /\b(rejected|denied|refused|escalated|cannot be approved)\b/i,
  reject: /\b(approved for refund|approved the refund|request approved|decision is approve)\b/i,
  request_info: /\b(final approval|approved for refund|permanently rejected|request rejected)\b/i,
  escalate: /\b(approved for refund|request rejected|permanently denied)\b/i,
};

/**
 * Generates a concise, deterministic reviewer_explanation grounded strictly
 * in the immutable decision object and verified authoritative findings.
 * Serves as Phase 3 primary generator AND Phase 4 LLM fallback template.
 */
export function generateDeterministicExplanation({ decisionResult, verification }) {
  const { decision, reason_code, evidence_ids, missing_fields, decision_detail } = decisionResult;
  const parts = [];

  parts.push(`Decision: ${decision} (${reason_code}).`);
  if (decision_detail) {
    parts.push(decision_detail);
  }

  if (verification?.authoritative_conflicts?.length > 0) {
    const first = verification.authoritative_conflicts[0];
    parts.push(
      `Conflicting fields detected: ${first.field} (${first.record_ids.join(', ')}).`
    );
  } else if (
    verification?.contradictions?.length > 0 &&
    (!verification.contradictions[0].record_id ||
      evidence_ids.includes(verification.contradictions[0].record_id))
  ) {
    const first = verification.contradictions[0];
    parts.push(`Discrepancy noted: ${first.detail}`);
  }

  if (missing_fields.length > 0) {
    parts.push(`Missing required information: ${missing_fields.join(', ')}.`);
  }

  if (evidence_ids.length > 0) {
    parts.push(`Evidence: ${evidence_ids.join(', ')}.`);
  }

  return parts.join(' ').trim();
}

/**
 * Validates that an explanation (template or future LLM output) never:
 *   1. References policy/record/approval IDs outside evidence_ids.
 *   2. Uses wording contradicting the final deterministic decision.
 *   3. Returns an empty string.
 */
export function validateExplanationGrounding({ explanation, decision, evidenceIds = [] }) {
  const errors = [];
  if (typeof explanation !== 'string' || explanation.trim().length === 0) {
    return { valid: false, errors: ['Explanation must be a non-empty string'] };
  }

  const allowedSet = new Set(evidenceIds);
  const citedTokens = explanation.match(ID_TOKEN_RE) || [];
  for (const token of citedTokens) {
    if (!allowedSet.has(token)) {
      errors.push(`Explanation cites unauthorized/unsupported ID "${token}"`);
    }
  }

  const forbiddenRe = CONFLICTING_DECISION_TERMS[decision];
  if (forbiddenRe && forbiddenRe.test(explanation)) {
    errors.push(`Explanation wording contradicts final decision "${decision}"`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Combines Stages 3 -> 4 -> 5 (deterministic template) and enforces the exact
 * six-field Problem 2 output contract.
 */
export function buildDeterministicEvaluation({ caseId, verification, decisionResult }) {
  const explanation = generateDeterministicExplanation({ decisionResult, verification });
  const grounding = validateExplanationGrounding({
    explanation,
    decision: decisionResult.decision,
    evidenceIds: decisionResult.evidence_ids,
  });

  if (!grounding.valid) {
    throw new Error(`Deterministic explanation failed grounding check: ${grounding.errors.join('; ')}`);
  }

  const response = formatProblem2Response({
    case_id: caseId,
    decision: decisionResult.decision,
    reason_code: decisionResult.reason_code,
    evidence_ids: decisionResult.evidence_ids,
    missing_fields: decisionResult.missing_fields,
    reviewer_explanation: explanation,
  });

  return {
    response,
    explanation_source: 'deterministic_template',
    verification,
    decision_result: decisionResult,
  };
}
