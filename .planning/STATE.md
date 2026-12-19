# Project State — TrustDesk

**Current Phase:** Phase 3 Complete (Ready for Phase 4: LLM Provider Abstraction & Gemini Integration)
**Status:** `phase_3_complete`
**Last Updated:** 2026-12-19

## Confirmed Decisions

1. **Official Problem 2 Output Fields:** `case_id`, `decision` (`approve` | `reject` | `request_info` | `escalate`), `reason_code` (configurable until evaluator contract confirmed), `evidence_ids`, `missing_fields`, `reviewer_explanation`. No undocumented evaluator API requirements invented.
2. **Domain & Genericity:** E-commerce customer support fixtures (refunds, returns, transactions, manager-approved exceptions) on a **generic, document-driven** engine—no hardcoded single company.
3. **LLM Layer:** **Gemini** preferred for claim extraction (and grounded `reviewer_explanation`) when API access is available, behind a **swappable provider abstraction**.
4. **Database & Deployment:** **Turso/libSQL** preferred for persistent storage with **Vercel** deployment. Compatibility (`@libsql/client` + Node/Vercel serverless + local file mode) **must be validated before full implementation**.
5. **Manager Approval Rules:**
   - Approval register available, no matching record → `reject`.
   - Approval register unavailable → `request_info`.
   - Conflicting authoritative approval records → `escalate`.
   - Verified approval satisfying policy → `approve`.
6. **Git & Secret Hygiene:** Git initialized and `.gitignore` configured before application implementation. Never commit API keys, credentials, or environment files.

## Phase 1 Artifacts Added

- `.gitignore` — excludes `.env*` (except `.env.example`), keys/credentials, `node_modules`, local DB files, build outputs, logs, and OS/editor artifacts.
- `.env.example` — placeholder env vars only (`LLM_PROVIDER`, `LLM_MODEL`, `GEMINI_API_KEY`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `FIXTURE_PACK`, `VITE_API_BASE_URL`).
- `server/package.json` — minimal ESM manifest (zero external dependencies).
- `server/src/config/contract.js` — official Problem 2 fields, allowed decisions, register statuses, approval statuses, and 4-branch manager approval decision map.
- `server/src/config/reasonCodes.js` — single configurable reason-code registry with `REASON_CODES_OVERRIDE_JSON` override support.
- `server/src/schemas/problem2Schema.js` — strict formatter and validator emitting only official Problem 2 fields.
- `server/src/db/fixtures/ecommerce/` — generic document-driven fixtures: `policies.json` (4), `customers.json` (5 synthetic), `transactions.json` (11 incl. conflict pair), `approvals.json` (3 incl. active + conflict pair), `register_status.json`, `cases.json` (12 incl. 3 paired groups + missing info + prompt injection), `expected_outcomes.json`.
- `server/tests/phase1-check.mjs` — zero-dependency Phase 1 verification script (passed).

## Remaining Evaluator-Contract Uncertainties

1. **Exact `reason_code` catalog** (strings, casing, fixed enum vs descriptive codes).
2. **Submission transport/format** (JSON array, JSONL, API POST, CLI, or live web app URL).
3. **Input case schema & dynamic dataset injection** (whether evaluator passes its own policies/records per test run).
4. **`evidence_ids` conventions** (minimal decisive IDs vs all inspected IDs; ordering/deduplication rules).
5. **`missing_fields` naming convention** (snake_case keys vs descriptive text).
6. **`reviewer_explanation` constraints** (length cap, plain text vs formatted, keyword/rubric criteria).
7. **Compound edge-case precedence** (e.g., missing order ID + claimed manager approval; verified partial approval below requested amount; single revoked/expired/denied approval record with no conflict).
8. **`PROMPTS.md` scope** (runtime prompts only vs build/development prompts).
9. **Scoring rubric weights** (accuracy vs reason codes vs citations vs paired cases vs UI/explanations).

## Git Status Note

- Phase 1 committed and pushed to `https://github.com/pranavimallampalli/Trustdesk.git` (`main` at `0c4ab17`, rebased cleanly onto remote `33b5767` preserving `README.md`).
- Phase 2 files are complete locally and verified; not yet committed/pushed.

## Phase 2 Artifacts Added & Verified

- **Turso/libSQL + Vercel compatibility spike (passed):** Installed minimal deps (`express`, `cors`, `@libsql/client`, `dotenv`; 0 vulnerabilities, zero native C++ addons). Verified `@libsql/client` (`:memory:` and local `file:./data/local/trustdesk.db`) plus `@libsql/client/web` export and Vercel serverless entrypoint `api/index.js`.
- `server/src/config/env.js` — safe `.env` loading with defaults.
- `server/src/db/client.js` — `@libsql/client` wrapper supporting `:memory:`, local `file:`, and remote `libsql://` URLs.
- `server/src/db/schema.js` — idempotent SQL schema for `policies`, `customers`, `transactions`, `approvals`, `register_status`, `cases`, `evaluations`.
- `server/src/db/seedLoader.js` + `server/src/db/seed.js` — generic document-driven fixture loader (never seeds `expected_outcomes.json`).
- `server/src/repositories/` — `async` `policyRepository.js`, `transactionRepository.js`, `approvalRepository.js`, `caseRepository.js` (zero `LIMIT 1` on authoritative lookups; explicit `available` vs `unavailable` register status).
- `server/src/services/recordRetriever.js` — Stage 2 deterministic retriever combining policies, transactions, approvals, and register health.
- `server/src/app.js` + `server/src/index.js` + `api/index.js` — Express app factory with `/api/health` and `/api/records` reusable across local Node and Vercel serverless.
- `server/tests/phase2-check.mjs` — passed all DB, idempotency, conflict-preservation, register-availability, and HTTP endpoint assertions.

## Phase 3 Artifacts Added & Verified

- `server/src/services/factVerifier.js` — Stage 3 pure deterministic verifier: separates `verified_facts`, `unverified_claims`, `contradictions`, `authoritative_conflicts`, `missing_fields`, and `record_anomalies`; validates transaction/approval record integrity; evaluates official approval register state (`available` vs `unavailable`, active/revoked/expired/denied/scope/currency/action checks); ignores injected decision properties.
- `server/src/services/decisionEngine.js` — Stage 4 pure document-driven deterministic policy evaluator: reads all thresholds/categories/decisions from policy documents; enforces documented precedence (authoritative conflict → malformed record → transaction register unavailable → missing required inputs → unrecognized order → 4-branch manager approval contract → standard policy rules); guarantees traceable `evidence_ids` filtered against authoritative retrieved IDs.
- `server/src/services/explanationGenerator.js` — Stage 5 deterministic template `reviewer_explanation` generator + `validateExplanationGrounding` guardrail (blocks fabricated policy/record IDs, empty explanations, and wording contradicting the final decision) + `buildDeterministicEvaluation` enforcing the exact 6-field Problem 2 contract.
- `server/tests/phase3-check.mjs` — comprehensive verification suite covering all 12 fixture cases, 3 paired groups, prompt injection (`CASE-012`), revoked/expired/denied/scope-exceeded/conflicting approvals, malformed/incomplete records, unavailable registers, determinism, and explanation grounding guardrails.
- **Verification results:** `phase1-check.mjs`, `phase2-check.mjs`, `phase3-check.mjs`, and `seed.js` all **PASSED** (zero extra dependencies installed; `.env` root credential location confirmed).

## Next Action

Ready to start **Phase 4**: implement `llm/provider.js`, `geminiProvider.js`, `mockProvider.js`, `claimExtractor.js` (strict schema validation + prompt-injection framing), and `explainer.js` (Gemini-grounded explanation with automatic `explanationGenerator.js` fallback).
