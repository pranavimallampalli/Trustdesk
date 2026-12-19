/**
 * Official Problem 2 contract constants (Klymb AI Vibe Code Hackathon).
 * Keep undocumented external API assumptions out of this module.
 */

export const PROBLEM2_FIELDS = Object.freeze([
  'case_id',
  'decision',
  'reason_code',
  'evidence_ids',
  'missing_fields',
  'reviewer_explanation',
]);

export const ALLOWED_DECISIONS = Object.freeze([
  'approve',
  'reject',
  'request_info',
  'escalate',
]);

export const REGISTER_STATUSES = Object.freeze({
  AVAILABLE: 'available',
  UNAVAILABLE: 'unavailable',
});

export const RECORD_SOURCES = Object.freeze({
  CUSTOMER_CLAIM: 'customer_claim',
  OFFICIAL_POLICY: 'official_policy',
  AUTHORITATIVE_RECORD: 'authoritative_record',
  APPROVAL_REGISTER: 'approval_register',
});

export const APPROVAL_STATUSES = Object.freeze({
  ACTIVE: 'active',
  REVOKED: 'revoked',
  EXPIRED: 'expired',
  DENIED: 'denied',
});

/**
 * Confirmed 4-branch contract for manager approval evaluation.
 */
export const MANAGER_APPROVAL_DECISIONS = Object.freeze({
  REGISTER_AVAILABLE_NO_MATCH: 'reject',
  REGISTER_UNAVAILABLE: 'request_info',
  CONFLICTING_RECORDS: 'escalate',
  VERIFIED_SATISFIES_POLICY: 'approve',
});
