import {
  generateDeterministicExplanation,
  validateExplanationGrounding,
} from './explanationGenerator.js';

const MAX_EXPLANATION_CHARS = 600;

export const EXPLANATION_SYSTEM_INSTRUCTION = `You rewrite a pre-decided customer support review summary into 1 to 2 concise, factual plain-text sentences for an internal reviewer.

STRICT GROUNDING RULES:
- The decision and reason_code are FINAL and IMMUTABLE. Never change, question, or contradict them.
- Use ONLY the facts and IDs explicitly provided in the JSON payload.
- Do NOT invent new facts, dates, amounts, policies, or record IDs.
- Cite relevant IDs exactly as given (from evidence_ids only).
- Output plain text only (no markdown, no bullet lists, no JSON).`;

function buildMinimalEvidenceContext({ decisionResult, verification }) {
  const allowedIds = new Set(decisionResult.evidence_ids || []);
  const citedFacts = (verification?.verified_facts || [])
    .filter((f) => f.record_id && allowedIds.has(f.record_id))
    .map((f) => ({ record_id: f.record_id, field: f.field, value: f.value }));

  const citedConflicts = (verification?.authoritative_conflicts || [])
    .filter((c) => c.record_ids.some((id) => allowedIds.has(id)))
    .map((c) => ({
      record_type: c.record_type,
      field: c.field,
      record_ids: c.record_ids.filter((id) => allowedIds.has(id)),
    }));

  // Note: NEVER send unrelated DB records or full customer message to the explainer LLM.
  return {
    decision: decisionResult.decision,
    reason_code: decisionResult.reason_code,
    evidence_ids: decisionResult.evidence_ids,
    missing_fields: decisionResult.missing_fields,
    summary: decisionResult.decision_detail,
    cited_verified_facts: citedFacts,
    cited_conflicts: citedConflicts,
  };
}

/**
 * Stage 5: Grounded explanation generator.
 * Uses the LLM ONLY for concise phrasing refinement of the already-finalized
 * deterministic decision. Automatically falls back to the deterministic
 * template on any provider failure, hallucinated ID, or contradicting wording.
 */
export async function generateGroundedExplanation({
  decisionResult,
  verification,
  llmProvider = null,
  enableLlmRefinement = true,
}) {
  const fallbackText = generateDeterministicExplanation({ decisionResult, verification });

  if (!enableLlmRefinement || !llmProvider || !llmProvider.isConfigured?.()) {
    return {
      reviewer_explanation: fallbackText,
      explanation_source: 'deterministic_template',
      fallback_reason: enableLlmRefinement ? 'provider_unavailable' : 'refinement_disabled',
    };
  }

  try {
    const context = buildMinimalEvidenceContext({ decisionResult, verification });
    const candidate = await llmProvider.generateText({
      systemInstruction: EXPLANATION_SYSTEM_INSTRUCTION,
      userPrompt: `Summarize this finalized decision payload:\n${JSON.stringify(context)}`,
    });

    const cleaned = String(candidate || '').replace(/\s+/g, ' ').trim();
    if (cleaned.length > MAX_EXPLANATION_CHARS) {
      return {
        reviewer_explanation: fallbackText,
        explanation_source: 'deterministic_fallback',
        fallback_reason: 'exceeded_length_limit',
      };
    }

    const grounding = validateExplanationGrounding({
      explanation: cleaned,
      decision: decisionResult.decision,
      evidenceIds: decisionResult.evidence_ids,
    });

    if (!grounding.valid) {
      return {
        reviewer_explanation: fallbackText,
        explanation_source: 'deterministic_fallback',
        fallback_reason: 'grounding_validation_failed',
        grounding_errors: grounding.errors,
      };
    }

    return {
      reviewer_explanation: cleaned,
      explanation_source: `llm:${llmProvider.name}`,
      fallback_reason: null,
    };
  } catch (err) {
    return {
      reviewer_explanation: fallbackText,
      explanation_source: 'deterministic_fallback',
      fallback_reason: err?.code || 'provider_error',
    };
  }
}
