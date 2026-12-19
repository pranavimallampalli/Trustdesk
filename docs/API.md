# TrustDesk API Reference (Internal App Endpoints)

> **Contract Note:** Only the six fields returned by default from `POST /api/evaluate` (`case_id`, `decision`, `reason_code`, `evidence_ids`, `missing_fields`, `reviewer_explanation`) represent the official Problem 2 output contract. All other endpoints and optional query parameters below are internal application conveniences for testing and the future reviewer UI.
>
> All examples use **synthetic fictional data only**.

## `GET /api/health`
Database and LLM provider readiness check. Does not expose API keys or customer data.

**Response (`200 OK`):**
```json
{
  "status": "ok",
  "db": "connected",
  "policies_loaded": 4,
  "llm_provider": "gemini",
  "llm_configured": true,
  "timestamp": "2026-12-19T10:50:00.000Z"
}
```

## `POST /api/evaluate`
Runs the full 7-step TrustDesk hybrid pipeline:
`validation → LLM claim extraction (untrusted) → authoritative retrieval → deterministic fact verification → deterministic policy decision engine → grounded explanation (with fallback) → exact 6-field output validation + persistence`.

### Request Body
```json
{
  "case_id": "DEMO-001",
  "customer_id": "CUST-1001",
  "submitted_at": "2026-12-19",
  "customer_message": "Hi, I received my wireless headphones (order ORD-9001) recently and would like a full refund of $120.00."
}
```
- `customer_message` *(required)*: non-empty string, max 5000 chars. Treated strictly as untrusted data.
- `case_id` *(optional)*: non-empty string up to 100 chars (auto-generated if omitted).
- `customer_id` *(optional)*: string up to 100 chars.
- `submitted_at` *(optional)*: `YYYY-MM-DD` evaluation date.
- `pair_group_id` *(optional)*: label linking paired test cases.
- `register_overrides` *(optional)*: `{ "approvals": "available" | "unavailable" }` for controlled testing of register outage behavior.

### Default Response (`200 OK` — Exact Problem 2 Six-Field Contract)
```json
{
  "case_id": "DEMO-001",
  "decision": "approve",
  "reason_code": "POLICY_ELIGIBLE",
  "evidence_ids": ["POL-RET-001", "TXN-5001"],
  "missing_fields": [],
  "reviewer_explanation": "Decision: approve (POLICY_ELIGIBLE). Verified transaction TXN-5001 satisfies all return and refund policy conditions. Evidence: POL-RET-001, TXN-5001."
}
```

### Audit Envelope (`POST /api/evaluate?include_audit=true`)
Returns `{ "result": <six-field Problem 2 object>, "audit": { ... } }` containing extraction source/degradation flags, stripped forbidden fields, register statuses, `verified_facts`, `unverified_claims`, `contradictions`, `authoritative_conflicts`, `record_anomalies`, `rule_trace`, and `explanation_source`.

### Error Responses
- `400 Bad Request` — invalid request fields or malformed JSON body.
- `500 Internal Server Error` — generic error without stack traces, API keys, or customer messages.

## `GET /api/cases`
Lists persisted cases and latest evaluations. Supports optional query filters:
- `?decision=approve|reject|request_info|escalate`
- `?pair_group_id=PAIR-WINDOW`

## `GET /api/cases/:caseId`
Returns a persisted case record, latest evaluation, and evaluation history (`404 Not Found` if missing).

## `GET /api/records`
Read-only inspector returning seeded `policies`, `transactions`, `approvals`, `register_statuses`, and `cases`.

## Remaining Evaluator-Contract Uncertainties
1. Exact `reason_code` catalog and casing *(isolated in `server/src/config/reasonCodes.js`)*.
2. Final submission transport (HTTP API vs batch JSON/JSONL file vs live UI).
3. Exact evaluator input schema and whether evaluators inject custom policy/record datasets per run.
4. `evidence_ids` granularity (minimal decisive IDs vs all inspected IDs) and ordering rules.
5. `missing_fields` naming convention (snake_case keys vs prose).
6. `reviewer_explanation` length/format rubric.
7. Compound edge-case precedence (e.g., missing order ID + claimed manager approval; single revoked/expired approval without conflict).
8. `PROMPTS.md` scope (runtime prompts vs development prompts).
9. Scoring rubric weights.
