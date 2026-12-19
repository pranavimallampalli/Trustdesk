import crypto from 'node:crypto';
import { createRecordRetriever } from './recordRetriever.js';
import { extractCustomerClaims } from './claimExtractor.js';
import { verifyFacts } from './factVerifier.js';
import { evaluateDecision } from './decisionEngine.js';
import { generateGroundedExplanation } from './explainer.js';
import { formatProblem2Response } from '../schemas/problem2Schema.js';
import { createCaseRepository } from '../repositories/caseRepository.js';

/**
 * Validates incoming case submission payload.
 */
export function validateEvaluateRequest(body) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, errors: ['Request body must be a JSON object'] };
  }

  if (typeof body.customer_message !== 'string' || body.customer_message.trim().length === 0) {
    errors.push('customer_message is required and must be a non-empty string');
  } else if (body.customer_message.length > 5000) {
    errors.push('customer_message exceeds maximum length of 5000 characters');
  }

  if (body.case_id !== undefined && body.case_id !== null) {
    if (typeof body.case_id !== 'string' || body.case_id.trim().length === 0 || body.case_id.length > 100) {
      errors.push('case_id must be a non-empty string up to 100 characters');
    }
  }

  if (body.customer_id !== undefined && body.customer_id !== null) {
    if (typeof body.customer_id !== 'string' || body.customer_id.trim().length === 0 || body.customer_id.length > 100) {
      errors.push('customer_id must be a non-empty string up to 100 characters');
    }
  }

  if (body.submitted_at !== undefined && body.submitted_at !== null) {
    if (typeof body.submitted_at !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.submitted_at)) {
      errors.push('submitted_at must use YYYY-MM-DD format');
    } else {
      const [y, m, d] = body.submitted_at.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
        errors.push('submitted_at must be a valid calendar date');
      }
    }
  }

  if (body.register_overrides !== undefined && body.register_overrides !== null) {
    if (typeof body.register_overrides !== 'object' || Array.isArray(body.register_overrides)) {
      errors.push('register_overrides must be an object or null');
    } else if (
      body.register_overrides.approvals !== undefined &&
      !['available', 'unavailable'].includes(body.register_overrides.approvals)
    ) {
      errors.push('register_overrides.approvals must be "available" or "unavailable"');
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Full 7-step TrustDesk evaluation orchestrator:
 *   1. Validate & normalize customer request
 *   2. LLM claim extraction (untrusted, forced unverified)
 *   3. Deterministic authoritative record retrieval (no LIMIT 1)
 *   4. Deterministic fact verification & conflict detection
 *   5. Deterministic policy decision engine (SOLE authority for decision)
 *   6. Grounded explanation generation (LLM refinement + guardrail + fallback)
 *   7. Exact six-field Problem 2 output validation + audit persistence
 */
export function createEvaluator({ db, llmProvider, enableLlmExplanation = true }) {
  const retriever = createRecordRetriever(db);
  const caseRepo = createCaseRepository(db);

  return {
    async evaluateCase(input = {}) {
      const caseId =
        typeof input.case_id === 'string' && input.case_id.trim().length > 0
          ? input.case_id.trim()
          : `CASE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

      const customerMessage = String(input.customer_message || '').trim();
      const evaluationDate =
        typeof input.submitted_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.submitted_at)
          ? input.submitted_at
          : new Date().toISOString().slice(0, 10);

      // Step 2: LLM claim extraction (customer message ONLY; never DB records)
      const extraction = await extractCustomerClaims({
        customerMessage,
        llmProvider,
      });

      // Step 3: Deterministic authoritative retrieval (do not auto-pull unrelated orders)
      const retrieved = await retriever.retrieve({
        entityRefs: extraction.claims.entity_refs,
        approvalIds: extraction.claims.approval_ids,
        customerId: null,
        registerOverrides: input.register_overrides || null,
      });

      // Step 4: Deterministic fact verification & conflict detection
      const verification = verifyFacts({
        claims: extraction.claims,
        retrieved,
        evaluationDate,
      });

      // Step 5: Deterministic policy decision engine (sole authority)
      const decisionResult = evaluateDecision({
        caseId,
        verification,
      });

      // Step 6: Grounded explanation generation (with deterministic fallback)
      const explanationResult = await generateGroundedExplanation({
        decisionResult,
        verification,
        llmProvider,
        enableLlmRefinement: enableLlmExplanation,
      });

      // Step 7: Strict six-field Problem 2 output contract
      const result = formatProblem2Response({
        case_id: caseId,
        decision: decisionResult.decision,
        reason_code: decisionResult.reason_code,
        evidence_ids: decisionResult.evidence_ids,
        missing_fields: decisionResult.missing_fields,
        reviewer_explanation: explanationResult.reviewer_explanation,
      });

      const evaluationId = `EVAL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const audit = {
        evaluation_id: evaluationId,
        policy_version: decisionResult.policy_version,
        extraction: {
          source: extraction.extraction_source,
          provider: extraction.provider,
          model: extraction.model,
          degraded: extraction.degraded,
          error_code: extraction.error_code,
          stripped_forbidden_fields: extraction.stripped_forbidden_fields,
          claims: extraction.claims,
        },
        register_statuses: retrieved.register_statuses,
        verified_facts: verification.verified_facts,
        unverified_claims: verification.unverified_claims,
        contradictions: verification.contradictions,
        authoritative_conflicts: verification.authoritative_conflicts,
        record_anomalies: verification.record_anomalies,
        rule_trace: decisionResult.rule_trace,
        explanation_source: explanationResult.explanation_source,
        explanation_fallback_reason: explanationResult.fallback_reason,
      };

      // Persist case & evaluation record (no API keys or secrets stored)
      await caseRepo.upsertCase({
        case_id: caseId,
        pair_group_id: input.pair_group_id ?? null,
        scenario_type: input.scenario_type ?? null,
        customer_id: input.customer_id ?? null,
        customer_message: customerMessage,
        submitted_metadata: {
          register_overrides: input.register_overrides || null,
        },
        submitted_at: evaluationDate,
      });

      await caseRepo.saveEvaluation({
        evaluation_id: evaluationId,
        case_id: caseId,
        policy_version: decisionResult.policy_version,
        extracted_claims: extraction.claims,
        retrieved_records: {
          policy_ids: retrieved.policies.map((p) => p.policy_id),
          transaction_ids: retrieved.transactions.map((t) => t.record_id),
          approval_ids: retrieved.approvals.map((a) => a.approval_id),
        },
        register_statuses: retrieved.register_statuses,
        verified_facts: verification.verified_facts,
        unverified_claims: verification.unverified_claims,
        contradictions: verification.contradictions,
        authoritative_conflicts: verification.authoritative_conflicts,
        missing_fields: result.missing_fields,
        decision: result.decision,
        reason_code: result.reason_code,
        evidence_ids: result.evidence_ids,
        reviewer_explanation: result.reviewer_explanation,
        explanation_source: explanationResult.explanation_source,
        rule_trace: decisionResult.rule_trace,
      });

      return { result, audit };
    },
  };
}
