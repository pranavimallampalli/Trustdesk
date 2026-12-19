# Project State — TrustDesk

**Current Phase:** Phase 1 Complete (Ready for Phase 2: Turso/libSQL Validation & Skeleton)
**Status:** `phase_1_complete_awaiting_review`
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

No remote is configured, and nothing has been committed or pushed. Staged files were checked for secrets and personal information before presenting `git status` and the staged file list.

## Next Action

Review the Git status, staged file list, and secret-hygiene check. Once confirmed, we can commit Phase 1 locally (if desired) and proceed to **Phase 2** (starting with the Turso/libSQL + Vercel compatibility validation).
