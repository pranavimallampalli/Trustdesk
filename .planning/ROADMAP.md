# Roadmap — TrustDesk

> **Status:** Updated plan awaiting review. No implementation (and no `git init` / app files) begins until approved.

Mapped to the hackathon development priorities and confirmed decisions:

## Phase 1: Contract Alignment, Policy Pack & Git Bootstrap
*Maps to Priorities 1 & 2 — Understand evaluation requirements & prepare repo.*
- **Goal:** Initialize Git safely, confirm policy rules and configurable reason codes, and author the generic document-driven e-commerce fixture pack.
- **Deliverables:**
  - Initialize Git (`git init`) and configure `.gitignore` (`.env*`, `node_modules`, local `*.db*`, build artifacts, logs) + `.env.example` placeholders **before** any application code.
  - Lock `submissionFormatter.js` contract spec: `case_id`, `decision`, `reason_code`, `evidence_ids`, `missing_fields`, `reviewer_explanation`.
  - Configurable `reasonCodes.js` design (swappable once exact evaluator contract is confirmed).
  - Document-driven e-commerce fixture blueprint: policies (refunds, returns, exceptions, conflict rules), transactions, customers, and approval register records covering all 4 manager-approval outcomes (no match on available register, unavailable register, conflicting approvals, verified active approval).
  - Documented resolution or tracking for remaining evaluator-contract uncertainties (`U-1`–`U-9`).
- **Exit Criteria:** Git repo initialized with clean `.gitignore`; policy documents and fixture scenarios reviewed; zero secrets tracked.

## Phase 2: Turso/libSQL Validation, Project Skeleton & Deterministic Retrieval
*Maps to Priority 2 — Establish architecture and data models.*
- **Goal:** Validate Turso/libSQL + Vercel compatibility *before* building full backend features, then stand up the Express + React skeleton, DB schema, seed loader, and conflict-safe `async` repositories.
- **Deliverables:**
  - **Compatibility spike:** verify `@libsql/client` with current Node.js, local `file:` URL mode, remote Turso connection (if provisioned), and Vercel serverless bundling (avoiding native-addon SQLite packages in serverless path).
  - `server/` and `client/` scaffold with minimal dependencies.
  - Idempotent schema (`policies`, `customers`, `transactions`, `approvals`, `register_status`, `cases`, `evaluations`) + `seedLoader.js` for generic fixture packs.
  - `async` repository layer and `recordRetriever.js` (no `LIMIT 1` on authoritative lookups; explicit `register_status` tracking distinguishing `available` empty results from `unavailable` failures).
- **Exit Criteria:** Compatibility spike passes; seeded local DB loads cleanly; retrieval returns full duplicate/conflicting record sets and propagates `unavailable` register state accurately.

## Phase 3: Fact Verification & Deterministic Decision Engine
*Maps to Priority 3 — Build a working decision engine.*
- **Goal:** Implement and unit-test the generic, document-driven deterministic core completely independent of any LLM.
- **Deliverables:**
  - `factVerifier.js` separating `verified_facts`, `unverified_claims`, `contradictions`, `authoritative_conflicts`, and `missing_fields` alongside register availability.
  - `decisionEngine.js` evaluating loaded policy documents with strict precedence:
    1. Authoritative conflict (including conflicting approval records) → `escalate`
    2. Mandatory policy escalation → `escalate`
    3. Unavailable required register (including unavailable approval register) → `request_info`
    4. Missing required evidence / identifiers → `request_info`
    5. Manager approval checks (available + no match → `reject`; verified active approval satisfying policy → `approve`)
    6. Remaining policy eligibility/violation rules → `approve` / `reject`
  - `submissionFormatter.js` emitting exact Problem 2 response fields.
  - Deterministic template `reviewer_explanation` generator (baseline & fallback).
  - Comprehensive unit tests using mock extracted claims covering all 4 outcomes, all 4 manager-approval branches, and paired cases.
- **Exit Criteria:** 100% deterministic pass rate on unit tests with valid `evidence_ids`, zero company-specific hardcoding in engine logic, and exact Problem 2 field conformance.

## Phase 4: LLM Provider Abstraction, Gemini Extraction & Grounded Explanation
*Maps to Priority 4 — Implement AI-assisted extraction.*
- **Goal:** Add swappable AI integration defaulting to **Gemini** strictly at pipeline entry and exit, with validation, prompt-injection hardening, and citation guardrails.
- **Deliverables:**
  - `llm/provider.js` factory + `geminiProvider.js` + `mockProvider.js`.
  - `claimExtractor.js` with structured JSON schema validation, retry/timeout handling, and strict `unverified` tagging (cannot emit `decision`).
  - Prompt-injection framing treating customer messages strictly as untrusted data.
  - `explainer.js` generating concise `reviewer_explanation` strictly from the immutable decision payload, with citation whitelist + decision-alignment validator and automatic deterministic template fallback.
  - `evaluator.js` orchestrating Stages 1–5 and persisting full audit traces.
  - Draft `PROMPTS.md`.
- **Exit Criteria:** End-to-end evaluation runs cleanly with Gemini (when API access is available) and offline with `mockProvider`; malformed/timeout failures never crash or silently approve; hallucinated IDs trigger fallback.

## Phase 5: Internal Express API & React Reviewer Dashboard
*Maps to Priority 5 — Build the frontend.*
- **Goal:** Build internal app endpoints (clearly separated from undocumented external API assumptions) and a clean React reviewer interface.
- **Deliverables:**
  - Internal Express routes (`health`, `evaluate`, `cases`, `cases/:caseId`, `records`, batch/submission export for testing).
  - React dashboard:
    - **Evaluate Case:** request input form + quick-load e-commerce & paired demo scenarios (including register-unavailable toggle/case if helpful for demoing).
    - **Decision & Evidence View:** `case_id`, `decision`, `reason_code`, `reviewer_explanation`, Verified Facts vs Unverified Claims, Contradictions & Authoritative Conflicts, Missing Fields, inspectable Evidence Citations.
    - **Case History:** searchable/filterable log of persisted evaluations.
    - **Paired Case Comparison:** side-by-side comparison proving similar messages yield different outcomes based on verified records.
    - **Document/Record Inspector:** read-only viewer for official policies, transactions, and approval records.
- **Exit Criteria:** Full manual walkthrough succeeds locally from request intake through citation inspection, paired comparison, and Problem 2 JSON output verification.

## Phase 6: Paired-Case, Edge-Case & Adversarial Testing
*Maps to Priority 6 — Test paired cases and edge cases.*
- **Goal:** Stress-test deception resistance, conflict detection, manager-approval branches, unavailable registers, and schema compliance.
- **Deliverables:**
  - Paired-case suite: valid vs missing approval on available register; available vs unavailable approval register; clean record vs conflicting authoritative records; within vs expired window; complete info vs missing identifier.
  - Adversarial suite: prompt injection, fabricated approval/order IDs, mixed truth + false amounts, already-refunded requests, self-contradictory messages.
  - Failure-mode suite: LLM invalid JSON, LLM timeout, explanation ID hallucination fallback, DB read error forcing `unavailable` → `request_info`.
  - Schema check confirming every exported record has exactly `case_id`, `decision`, `reason_code`, `evidence_ids`, `missing_fields`, `reviewer_explanation`.
- **Exit Criteria:** All tests pass with zero unauthorized approvals, zero fabricated citations, and zero silent conflict/register-failure swallowing.

## Phase 7: Early Vercel Deployment, Turso Persistence & Live Verification
*Maps to Priorities 7 & 8 — Deploy early & verify deployed app and API.*
- **Goal:** Deploy to Vercel backed by persistent Turso/libSQL, seed official fixtures, and verify end-to-end live behavior. *(Deploy a minimal health/skeleton build as early as Phase 2/4 if convenient to surface platform quirks early.)*
- **Deliverables:**
  - Remote Turso database provisioned, schema applied, e-commerce fixtures seeded.
  - Vercel project configured with env vars (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `GEMINI_API_KEY`, `LLM_PROVIDER`, `LLM_MODEL`)—zero secrets committed.
  - Live verification script/checklist confirming health check, live evaluation, all 4 decisions, manager-approval branches, persistence across reloads/cold starts, and UI rendering.
- **Exit Criteria:** Deployed app and API respond cleanly with verified durable persistence and zero secret exposure.

## Phase 8: Final Submission & `PROMPTS.md`
*Maps to Priority 9 — Prepare `PROMPTS.md` and final submission.*
- **Goal:** Finalize hackathon documentation and verified submission artifacts.
- **Deliverables:**
  - Completed `PROMPTS.md` (runtime extraction/explanation/hardening prompts + development prompt summary as needed).
  - Final `README.md` with architecture diagram, local setup, live URL, paired-case demo guide, and Problem 2 contract notes.
  - Final output validated against any updated official evaluator contract (`reason_code` catalog, transport format, etc.).
- **Exit Criteria:** Clean Git status, verified secret-free repository, all deliverables ready for judging.
