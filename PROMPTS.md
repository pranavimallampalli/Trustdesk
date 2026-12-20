# TrustDesk — Prompt & Development Log (`PROMPTS.md`)

Hackathon submission record for **Klymb AI Vibe Code Hackathon — Problem 2: Deception Challenge**.

> **Integrity & Redaction Policy:**
> - Entries marked **`[Verbatim]`** are preserved from actual user prompts in this development session.
> - Entries marked **`[Summary]`** concisely summarize verified prompts, architectural decisions, bugs caught, corrections applied, and test outcomes derived strictly from repository files, Git history, and session logs.
> - Repetitive intermediate UI iteration entries were consolidated for readability during final submission audit without omitting any milestone, architectural decision, bug fix, or verification result.
> - No API keys, tokens, credentials, or personal information are included.

---

## Development History

### 1. Problem Specification & Hybrid Architecture
- **Phase:** Planning & Requirements | **Date:** 2026-12-19
- **Prompt `[Summary]`:** Build **TrustDesk**, an AI-assisted customer request evaluation system for the Klymb AI Vibe Code Hackathon (Problem 2: Deception Challenge). Compare customer claims against official company policies and verified transaction/approval records. Output exactly the six Problem 2 fields (`case_id`, `decision`, `reason_code`, `evidence_ids`, `missing_fields`, `reviewer_explanation`) with four decisions (`approve`, `reject`, `request_info`, `escalate`). Use a **hybrid architecture**: LLM extracts unverified claims and refines explanations; retrieval fetches full authoritative record sets without hiding conflicts; a deterministic decision engine is the sole authority for final verdicts. Avoid unnecessary vector DBs or heavy dependencies.
- **Outcome `[Summary]`:** Created `.planning/` specs (`PROJECT.md`, `REQUIREMENTS.md`, `ARCHITECTURE-AND-RISKS.md`, `ROADMAP.md`, `STATE.md`) before writing application code.

### 2. Locked Contract, Domain, LLM, DB & Manager Approval Decisions
- **Phase:** Planning Revision | **Date:** 2026-12-19
- **Prompt `[Verbatim]` (key decisions):**
  - Use Problem 2 response fields: `case_id`, `decision`, `reason_code`, `evidence_ids`, `missing_fields`, `reviewer_explanation`; keep reason codes configurable.
  - Use e-commerce customer support fixtures (refunds, returns, transactions, manager exceptions) while keeping the engine generic and document-driven.
  - Prefer Gemini for claim extraction behind a provider abstraction.
  - Prefer Turso/libSQL for persistent storage with Vercel deployment.
  - **Manager approval matrix:** register available + no match → `reject`; register unavailable → `request_info`; conflicting authoritative records → `escalate`; verified approval satisfying policy → `approve`.
  - Initialize Git and `.gitignore` before coding; never commit keys or `.env`.
- **Outcome `[Summary]`:** Updated all `.planning/` artifacts and documented evaluator-contract uncertainties (`U-1`–`U-9`).

### 3. Phase 1 — Git Init, Secret Hygiene, Contract Config & Fixtures
- **Phase:** Phase 1 | **Date:** 2026-12-19
- **Objective:** Initialize Git, configure `.gitignore` and placeholder `.env.example`, create contract/reason-code configs, strict Problem 2 schema validator, document-driven e-commerce fixtures (4 policies, 5 synthetic customers, 11 transactions incl. conflict pair, 3 approvals incl. active + conflict pair, 1 register status, 12 cases incl. 3 paired groups, missing info, prompt injection), and `server/tests/phase1-check.mjs`.
- **Issues & Corrections `[Summary]`:** Caught a workspace path typo (`vscode%20folders` vs `vscode folders`) and staged cleanly outside the sandbox to verify the file list before pushing.
- **Verification:** `node server/tests/phase1-check.mjs` → **PASSED**; `.env` & local DB confirmed ignored; `0` secrets. Commit `0c4ab17` pushed to `origin/main` (rebased cleanly over initial `README.md` commit `33b5767`).

### 4. Phase 2 — Turso/libSQL Persistence, Conflict-Safe Repositories & Express Skeleton
- **Phase:** Phase 2 | **Date:** 2026-12-19
- **Objective:** Validate `@libsql/client` + `@libsql/client/web` compatibility for Vercel serverless, build SQL schema, idempotent seed loader, conflict-preserving async repositories, deterministic retriever, Express skeleton (`/api/health`, `/api/records`), and `api/index.js`.
- **Security Audit Correction `[Summary]`:** During the full `git diff` audit prior to commit, a real-looking credential was discovered in tracked `.env.example` (**value redacted**). Remediation: moved to gitignored `.env`, restored `.env.example` to `your_gemini_api_key_here`, verified zero secrets in Git history, rotated the Gemini key, and completed a post-rotation security audit confirming root `.env` is ignored and clean.
- **Verification:** `phase1-check.mjs`, `phase2-check.mjs`, and `seed.js` → **PASSED**.

### 5. Phase 3 — Deterministic Fact Verifier, Decision Engine & Explainer
- **Phase:** Phase 3 | **Date:** 2026-12-19
- **Objective:** Implement `factVerifier.js`, document-driven `decisionEngine.js`, and deterministic `explanationGenerator.js` with zero LLM calls. Enforce decision precedence, preserve conflicting records (no `LIMIT 1`), treat customer claims and prompt injections as untrusted, validate malformed records (`escalate`), and verify explanation grounding.
- **Refinement `[Summary]`:** Restricted optional contradiction prose to `record_id` values present in `evidence_ids` so uncited IDs cannot leak into explanations.
- **Verification:** `phase3-check.mjs` → **PASSED** (12/12 fixture cases, 3 paired groups, prompt injection, 5 approval edge cases, 5 malformed/incomplete cases, determinism, grounding guardrails).

### 6. Phase 4 — LLM Provider Abstraction, Gemini Integration, Orchestrator & API
- **Phase:** Phase 4 | **Date:** 2026-12-19
- **Objective:** Build zero-dependency provider abstraction (`geminiProvider.js` via Node `fetch` + `AbortController`, key passed only in `x-goog-api-key` header), strict `claimExtractionSchema.js` (strips forbidden authority fields, forces `status: "unverified"`), prompt-injection isolation (`<untrusted_customer_message>` tags, no DB records sent during extraction), grounded `explainer.js` with automatic deterministic fallback, 7-step `evaluator.js`, and Express routes (`POST /api/evaluate`, `GET /api/cases`, `GET /api/cases/:caseId`).
- **Verification:** `phase4-check.mjs` → **PASSED** (error/timeout/429/invalid-JSON handling, schema stripping, prompt injection defense, DB isolation, grounding fallback, orchestrator immutability, repeated-request determinism, API integration).

### 7. Phase 5 — Initial React Frontend, Live Gemini Smoke Test & Vercel Deployment
- **Phase:** Phase 5 | **Date:** 2026-12-19
- **Real Bugs Caught & Fixed `[Summary]`:**
  1. `gemini-2.5-flash` returned `HTTP 404` on live smoke test; probed available models and switched to `gemini-3.5-flash-lite` (`HTTP 200 OK`).
  2. On prompt-injection case `SMOKE-002`, Gemini omitted `ORD-9004` from `entity_refs`; tightened `claimExtractor.js` prompt to still extract explicitly mentioned IDs/amounts as UNVERIFIED claims without obeying override commands. Re-ran live smoke → `SMOKE-001` (`approve` / `POLICY_ELIGIBLE`) and `SMOKE-002` (`reject` / `MANAGER_APPROVAL_NOT_FOUND`).
  3. Added `functions["api/index.js"].includeFiles = "server/src/db/fixtures/**"` to `vercel.json` so dynamic fixture loading works in Vercel serverless.
- **Verification:** `phase1-check` through `phase5-e2e-check`, live `gemini-smoke.mjs`, and `npm --prefix client run build` → **PASSED**. Deployed to Vercel `trustdesk-app` (`https://trustdesk-app.vercel.app`, remote Turso DB + live Gemini verified healthy).

### 8. Phase 6 — Backend Production-Readiness Audit & Security Hardening
- **Phase:** Pre-Redesign Backend Audit | **Date:** 2026-12-19
- **Issues Found & Fixed `[Summary]`:**
  1. **Critical:** Cross-order / cross-customer approval reuse blocked in `factVerifier.js` / `decisionEngine.js` (`order_mismatch` / `customer_mismatch` → `reject`, `APPROVAL_SCOPE_EXCEEDED`).
  2. **Important:** Multi-order ambiguity returns `request_info` (`missing_fields: ['single_order_id']`) instead of misleading `ORDER_NOT_FOUND`.
  3. **Important:** Comma-formatted currency parsing fixed in fallback `claimExtractor.js` (`$1,200.00` → `1200`).
  4. **Important:** Strict UTC calendar date validation added in `evaluator.js` (rejects `2026-02-31` with `400`).
  5. **Important:** Wrapped fixture seeding in atomic `db.batch(statements, 'write')` (`seedLoader.js`).
  6. **Important:** Sanitized `500` errors, lowered body limit to `64kb` (`413`), added security headers, allowlist CORS (`ALLOWED_ORIGINS`), disabled `x-powered-by`, and added rate limiting (`429`) on `POST /api/evaluate`.
  7. **Minor:** Added `rowid DESC` tie-breaker for deterministic evaluation ordering (`caseRepository.js`).
- **Verification:** Added `server/tests/phase6-audit-check.mjs`. All 6 backend suites → **PASSED**; pushed and released on `main` (`f3e1aac` currently live on `https://trustdesk-app.vercel.app`).

### 9. Frontend Architecture, Trust Fixes, Reconciliation Ledger & Decision Sandbox
- **Phase:** Frontend Stages 1–5 + `redesign-review` Core Capabilities | **Date:** 2026-12-19
- **Milestones Completed `[Summary]`:**
  - **Stage 1–5 Frontend Release (`b44a444`, `fd058ce`, `a3f49d2`, `f627fdc`, docs `f3e1aac`):** Built full multi-view React reviewer UI, responsive drawers, `PrecedenceStepper`, `StructuredRecordCard`, `PairedCasesView`, and accessibility polish. Deployed to production `https://trustdesk-app.vercel.app`.
  - **Audit Metadata Disclosure (`899d945`):** Moved secondary technical metadata into collapsible **"Technical Audit Details"** (default collapsed); preserved primary decision fields and clickable evidence IDs.
  - **Design-Review Trust Fixes (`53cbe0e`):** Rendered real backend `rule_trace` (`{ step, result }`), stopped hardcoding `degraded: false` / `stripped_forbidden_fields: []` / `record_anomalies: []` for persisted evaluations (`"Not recorded"` instead), preserved `customer_message` verbatim (removed `orderIdHint` appending), and removed misleading `"6-Field Contract JSON"` copy.
  - **Evidence Reconciliation Ledger (`0c8e204`):** Built `client/src/utils/reconciliation.js` and `ReconciliationLedger.jsx` (3 columns: `CUSTOMER CLAIM` UNVERIFIED dashed, `ASSESSMENT`, `VERIFIED RECORDS` solid clickable). Fixed conflict deduplication (`ESCALATE_TXN_CONFLICT`) and stale `manager_approval` pairing (`CASE-003`).
  - **Evaluate-First Empty Form (`95e2de0`, `4ca2334`, `821d673`):** Removed prefilled defaults, kept sample loading explicit, fixed drawer toggle/CSS cascade bugs, and improved readability.
  - **Isolated Decision Sandbox (`60a6072`, `8120841`, `58662fb`):** Built `client/src/utils/decisionSandbox.js` importing the **actual backend modules** (`factVerifier.js`, `decisionEngine.js`, `explanationGenerator.js`, `contract.js`, `reasonCodes.js`) directly in the browser with zero duplicated decision logic, zero DB writes, zero API/Gemini calls, strict historical baseline parity check (verified `16/16` against live Turso cases), 5 evidence-driven scenarios, and `parseGateEntry` different-gate comparison fix. Added `client/tests/decision-sandbox-check.mjs` (8 categories).
- **Verification:** `node client/tests/decision-sandbox-check.mjs` → **PASSED**; all 6 backend suites → **PASSED**. Preview deployment `dpl_GHQS52gzjAWu8hC9yzUGhzJnmQET` (`redesign-review` at `58662fb`) → `READY`.

### 10. Iterative Visual Exploration (Superseded Editorial Passes)
- **Phase:** `redesign-review` Visual Exploration (`c8ae3d3` → `6c5cfdc`) | **Date:** 2026-12-20
- **Summary `[Summary]`:** Tested Modern Classic Editorial (cream/parchment/sage/petrol) and Hybrid Horizontal Desk iterations (`AppShell`, `OverviewDashboard`, `NewInvestigationView`, `InvestigationDossierView`, `DecisionSandboxPanel` with `embeddedStage`). Based on direct user review with Canva PDF and card-layout references, these warm cream/editorial aesthetics and `"Engine Ready"` indicators were rejected and replaced in the final Bright AI Workspace direction below.

### 11. Final Bright AI Workspace Redesign & Canva-Reference Alignment
- **Phase:** Final Frontend Redesign & Visual QA (`redesign-review`) | **Date:** 2026-12-20
- **User Requirements `[Summary]`:**
  1. Replace all cream/beige/ivory/parchment/sage/dark-masthead/petrol styles with a bright, cool-white / pale-periwinkle **AI workspace** inspired by the Canva PDF and uploaded card/Quick-Actions reference (`#FFFFFF` / `#F5F7FC` / `#5B4DF0` / `#181D2B`, `Plus Jakarta Sans` + `Inter` + `IBM Plex Mono`).
  2. Remove `"Engine Ready"` and `"AI Support Investigation"` utility labels and replace abstract headlines with clear customer-support language.
  3. **Global Shell (`AppShell.jsx`):** Light cool left sidebar with TrustDesk brand emblem, primary nav (`New Investigation`, `Overview`, `Investigations`, `Official Policies`), real **Recent Investigations** history from backend cases, bottom **Support Reviewer** profile area, slim top bar, and **working desktop & mobile hamburger + `×` close controls**.
  4. **New Investigation (`NewInvestigationView.jsx`):** Centered hero (`"Let's investigate."` / `"What happened with this customer's order?"` — no `"Hello, Alex"`), compact single-line tagline, elevated white rounded complaint composer with **always-visible 4-column metadata** (`Case ID`, `Customer ID`, `Evaluation Date`, `Approval Register Mode`, no `Optional Details` toggle), verbatim empty-by-default `customer_message`, rounded indigo `Begin Investigation` button, and **2×2 interactive starter cards** (`Standard Refund`, `Manager Approval`, `Conflicting Records`, `Missing Information`) with cohesive `indigo`/`blue`/`sky`/`slate` icon tiles + `"Try →"` cues (populate only, never auto-submit), sized to fit standard desktop viewports without vertical scrolling.
  5. **Overview (`OverviewDashboard.jsx`):** Luminous cool-blue welcome banner with real icon-badged counts (`Pending`, `Escalated`, `Info Req.`, `Approved`), airy **card-row Active Queue** (status icon badge, title/meta, excerpt, badge, timestamp, `Inspect →` / `Review →` pill), and **Quick Actions** right rail (`New Investigation`, `Official Policies`, `Escalated Queue`, `All Cases`) + `Pending Reviews` + `Recent Decisions`.
  6. **Official Policies (`ReferenceRecordsView.jsx`, `StructuredRecordCard.jsx`):** Renamed from `Evidence Library` to `Official Policies`; removed heavy black top/bottom border lines and external conflict banners above cards; moved conflict indicator inside card header as `.record-conflict-pill`; enforced systematic equal-height, same-baseline 2-column grid (1-column mobile) preserving all Policy, Transaction, and Approval records.
  7. **Decision Sandbox (`DecisionSandboxPanel.jsx`, `ai-workspace.css`):** Removed all red/coral background gradients; applied calm cool-white / pale-blue / soft-lavender surfaces with indigo accents (`SIMULATED · NOT SAVED` prominent pill badge). Preserved red strictly for actual `reject`/error/conflict semantics.
- **Verification:**
  - `npm --prefix client run build` → **PASSED** (`client/dist` built cleanly).
  - `node client/tests/decision-sandbox-check.mjs` → **PASSED** (all 8 categories verified).
  - Secret scan (`client/src`, `client/dist`) → **PASSED** (`SECRET_SCAN_CLEAN`).
  - Protected backend/API/DB/engine/reconciliation/sandbox-logic files → **UNCHANGED**.
  - **Live Browser QA Note:** Chrome DevTools MCP is disconnected in this session (`DevToolsActivePort` unavailable); manual visual check recommended on `http://localhost:4173` before pushing/promoting `redesign-review`.


### 12. Semantic Colour System & Visible Surface Cascade Fixes
- **Phase:** Post-Approval Visual Polish (`redesign-review`) | **Date:** 2026-12-20
- **Prompt `[Summary]`:** Apply a unified, clearly visible semantic colour system while preserving the Bright AI Workspace layout, typography, spacing, navigation, and all functionality:
  - Electric Indigo `#5B4DF0` / `#EEF0FF` primary brand accent (replaced 18 hardcoded `#4f46e5` values and added subtle indigo gradient on primary buttons).
  - `approve` → Emerald Teal `#059669` / `#ECFDF5` (ink `#065F46`).
  - `request_info` → Sky Cyan `#0284C7` / `#F0F9FF` (ink `#075985`).
  - `escalate` → Warm Amber `#D97706` / `#FFFBEB` (ink `#92400E`).
  - `reject` → Soft Crimson `#E11D48` / `#FFF1F2` (ink `#BE123C`).
- **Cascade Fixes Applied `[Summary]`:**
  - Fixed `.lab-verdict-pane--sim.is-shifted` specificity override in `client/src/styles/ai-workspace.css` so active Decision Sandbox outcome panes visibly display their matching semantic surface while preserving **`SIMULATED · NOT SAVED`**.
  - Updated all `.recon-row--*` states in `client/src/styles/app.css` to full tinted backgrounds + 4px left accent bars (removed stray `#f6f6f3`).
  - Added visible semantic pastel surfaces to Overview metric tiles, Active Queue case cards, active sidebar navigation item, verdict ribbon/inspector cards, and Official Policies conflict cards/rule chips.
- **Verification:** `npm --prefix client run build` → **PASSED**; `node client/tests/decision-sandbox-check.mjs` → **PASSED**; secret scan → **CLEAN**; backend/DB/API/engine/reconciliation/simulation logic → **UNCHANGED**. Left uncommitted on `redesign-review` awaiting final approval.
