# Architecture, Data Model & Risk Register — TrustDesk

## 1. Hybrid Architecture Overview

TrustDesk enforces a strict **AI-at-the-edges, deterministic-at-the-core** pipeline. The LLM (defaulting to **Gemini** behind a swappable provider abstraction) translates natural language into structured claims on entry and writes the concise `reviewer_explanation` on exit. It never retrieves authority and never decides `approve` / `reject` / `request_info` / `escalate`.

```mermaid
flowchart TD
    A["Customer Request (Internal API / React UI)"] --> B["Stage 1: AI Claim Extractor (llmProvider -> Gemini + Schema Validator)"]
    B --> C["Unverified Claims (source=customer_claim)"]
    C --> D["Stage 2: Deterministic Retriever (Turso/libSQL Repositories + Register Availability)"]
    A --> D
    DB[("Turso / libSQL: Policies, Transactions, Approvals, Register Status, Audit Log")] --> D
    D --> E["Stage 3: Verification & Discrepancy Engine"]
    E --> F["Verified Facts / Unverified Claims / Contradictions / Authoritative Conflicts / Missing Fields / Register Health"]
    F --> G["Stage 4: Document-Driven Deterministic Decision Engine"]
    G --> H["Immutable Decision Object (case_id, decision, reason_code, evidence_ids, missing_fields)"]
    H --> I["Stage 5: Grounded Explainer (llmProvider + Citation Guardrail + Template Fallback)"]
    I --> J["Problem 2 Output (+ Internal Audit Record Persisted in DB)"]
    J --> K["React Reviewer UI & JSON Output"]
```

## 2. Pipeline Responsibilities & Hard Boundaries

| Stage | Owner | Input | Output | Forbidden Behavior |
|---|---|---|---|---|
| 1. Claim Extraction | `llmProvider` (default Gemini) + Schema Validator | Raw customer message (untrusted) | `claims[]`, `requested_action`, `referenced_ids`, `ambiguities[]` | Outputting a decision, marking claims verified, obeying prompt injections |
| 2. Retrieval | Deterministic `async` Repos (`@libsql/client`) | Request metadata + extracted normalized IDs + action type | All matching `policies[]`, `transactions[]`, `approvals[]`, `register_status` (`available` \| `unavailable`) | Returning only `LIMIT 1` (masks conflicts), hiding register errors as empty arrays |
| 3. Verification & Diff | Deterministic JS | Unverified claims + retrieved records + register health | `verified_facts[]`, `unverified_claims[]`, `contradictions[]`, `authoritative_conflicts[]`, `missing_fields[]` | Treating absent records as approval, treating unavailable registers as absence |
| 4. Decision Engine | Deterministic JS (document-driven rules) | Diff output + loaded policy documents | `decision`, configurable `reason_code`, `evidence_ids`, `missing_fields`, `rule_trace[]` | Calling any LLM, hardcoding one company's rules directly in engine control flow |
| 5. Explanation | `llmProvider` + Post-Validator (+ Template Fallback) | Immutable decision object + snippet texts of cited IDs only | Concise `reviewer_explanation` | Introducing new IDs, flipping decision verb, citing unverified claims as fact |

## 3. LLM Provider Abstraction

To keep the model/provider swappable without touching extraction or explanation logic:

```text
server/src/services/llm/
  provider.js           # Factory reading LLM_PROVIDER / LLM_MODEL from env
  geminiProvider.js     # Default Gemini API adapter (JSON mode / structured output)
  mockProvider.js       # Deterministic test double for offline unit/CI tests
```

- Single interface: `generateStructured({ systemInstruction, userPrompt, schema, timeoutMs })` and `generateText({ systemInstruction, userPrompt, timeoutMs })`.
- No Gemini SDK imports anywhere outside `geminiProvider.js`.
- If Gemini API key/access is unavailable during dev or fallback, the abstraction allows plugging in another provider with one new adapter file.

## 4. Official Problem 2 Response Contract

Only the official brief fields are emitted by `submissionFormatter.js` (configurable reason codes; no invented undocumented API fields in the submission payload):

```json
{
  "case_id": "CASE-001",
  "decision": "reject",
  "reason_code": "<CONFIGURABLE_REASON_CODE>",
  "evidence_ids": ["POL-REF-001", "TXN-1042"],
  "missing_fields": [],
  "reviewer_explanation": "Concise explanation grounded in verified records and cited IDs."
}
```

Internal UI/debug views may return an **additional envelope** in internal app endpoints (e.g., `{ result: <Problem 2 object>, audit: { ... } }`), keeping the core submission object cleanly isolated.

## 5. Decision Precedence & Manager Approval Matrix

Evaluated strictly top-to-bottom so conflicts and missing evidence never leak into `approve` or `reject`:

1. **Authoritative Record Conflict → `escalate`**
   - Two or more official records (transactions, returns, or **approval records**) disagree on a material field (amount, status, active vs revoked, eligibility, duplicate conflicting ledger entries).
   - Includes **all** conflicting record IDs + conflict policy ID in `evidence_ids`.
2. **Mandatory Policy Escalation → `escalate`**
   - Verified facts trigger a policy-defined escalation threshold or rule (e.g., high-value exception threshold, ambiguous overlapping policies, documented tampering/fraud trigger).
3. **Authoritative Register Unavailable → `request_info`**
   - Specifically for manager-approved exceptions: if the **approval register is unavailable** (query failure, offline flag in fixtures, missing data source), return `request_info` with appropriate missing field (e.g., `approval_register_verification`)—**never** `reject` or `approve`.
4. **Missing Required Evidence / Identifier → `request_info`**
   - Required lookup keys or policy-mandated proof fields are absent/ambiguous (e.g., missing order ID, unclear requested item/action).
   - Never treat missing evidence as proof of approval or rejection.
5. **Manager Approval Rules (When Exception / Manager Approval Applies):**
   | Approval Register State | Matching Records | Outcome |
   |---|---|---|
   | **Available** | **Conflicting authoritative approval records** | `escalate` |
   | **Unavailable** | Cannot verify | `request_info` |
   | **Available** | **No matching record** | `reject` |
   | **Available** | **Verified active approval satisfying policy** | `approve` |
   | *(Sub-case to confirm)* | *Single matching record that is revoked/expired/denied or exceeds cap* | *Draft: `reject` (flagged in uncertainties)* |
6. **Verified Policy Eligibility / Violation:**
   - Verified facts unambiguously violate mandatory policy rule (and no valid approval applies) → `reject`.
   - Verified facts satisfy all mandatory policy rules → `approve`.

## 6. Generic, Document-Driven Data Model (Turso / libSQL)

Tables avoid company-specific hardcoding so any domain policy pack (starting with e-commerce support fixtures) can be loaded as structured documents:

- **`policies`**: `policy_id` (PK), `domain`, `version`, `category`, `title`, `body_text`, `rules_json`, `required_fields_json`, `active`, `effective_from`, `effective_to`
  - `rules_json` encodes configurable predicates (window days, max amount, refundable categories, escalation caps, whether manager approval can override, etc.).
- **`entities` / `transactions`** *(e-commerce fixture tables mapped via generic schema concepts)*:
  - `customers`: `customer_id` (PK), `name`, `tier`, `status`, `created_at`
  - `transactions`: `record_id` (PK), `entity_ref` (`order_id`), `customer_id`, `category`, `amount`, `currency`, `status`, `event_date`, `delivery_date`, `refund_status`, `source_system`, `metadata_json`
    - *Allows multiple rows sharing `entity_ref` from different `source_system`s to model authoritative conflicts realistically.*
- **`approvals`** (official exception / manager approval register): `approval_id` (PK), `entity_ref` (`order_id`), `customer_id`, `approved_by`, `action_type`, `max_amount`, `status` (`active` | `revoked` | `expired` | `denied`), `issued_at`, `expires_at`, `source_system`, `notes`
- **`register_status`** (tracks/simulates register availability for testing & real failure reporting): `register_name` (PK), `status` (`available` | `unavailable`), `reason`, `updated_at`
  - Real DB errors during lookup also force status = `unavailable` at runtime!
- **`cases`**: `case_id` (PK), `pair_group_id` (nullable), `customer_message`, `submitted_metadata_json`, `created_at`
- **`evaluations`**: `evaluation_id` (PK), `case_id` (FK), `policy_version`, `extracted_claims_json`, `retrieved_records_json`, `register_statuses_json`, `verified_facts_json`, `unverified_claims_json`, `contradictions_json`, `authoritative_conflicts_json`, `missing_fields_json`, `decision`, `reason_code`, `evidence_ids_json`, `reviewer_explanation`, `explanation_source` (`llm` | `fallback_template`), `rule_trace_json`, `created_at`

## 7. Proposed Module Structure

```text
Trustdesk/
  .gitignore                # Excludes .env*, node_modules, local *.db*, build outputs
  .env.example              # Placeholder env vars only (GEMINI_API_KEY, TURSO_*, LLM_PROVIDER, etc.)
  .planning/                # Requirements, roadmap, state, architecture docs
  server/
    src/
      config/
        env.js              # Safe env loading
        reasonCodes.js      # Single configurable registry for reason codes
      db/
        client.js           # @libsql/client adapter (local file URL or remote Turso URL)
        schema.js           # Idempotent SQL schema creation
        seedLoader.js       # Loads generic document-driven fixture packs
        fixtures/
          ecommerce/        # Initial fixtures: policies, customers, transactions, approvals, paired cases
      repositories/         # Async data-access layer (no LIMIT 1 on authoritative lookups)
      services/
        llm/
          provider.js       # Swappable LLM provider factory
          geminiProvider.js # Default Gemini adapter
          mockProvider.js   # Offline deterministic test double
        claimExtractor.js   # Stage 1
        recordRetriever.js  # Stage 2 (+ register availability checks)
        factVerifier.js     # Stage 3
        decisionEngine.js   # Stage 4 (pure, deterministic, document-driven)
        explainer.js        # Stage 5 (+ citation guardrail + fallback template)
        submissionFormatter.js # Exact Problem 2 response mapper
        evaluator.js        # Orchestrates Stages 1–5 + persists evaluation
      routes/               # Internal Express routes for UI & evaluation
      schemas/              # Strict JSON validation schemas
      app.js
      index.js
    tests/                  # Unit, paired-case, approval-branch, conflict, adversarial tests
  client/
    src/
      api/
      components/
      pages/
      App.jsx
      main.jsx
  PROMPTS.md
  README.md
```

## 8. Turso/libSQL + Vercel Compatibility Validation Checklist (Before Implementation)

Run a quick validation spike in Phase 2 *before* building full features:
1. Verify Node.js version compatibility with `@libsql/client`.
2. Confirm `@libsql/client` works in both:
   - Local file mode (`file:./dev.db` — SQLite-compatible, zero cloud dependency during dev/unit tests).
   - Remote Turso mode (`libsql://<db>.turso.io` + `TURSO_AUTH_TOKEN`).
3. Confirm Vercel deployment packaging for Express (`api/` serverless handler vs standalone function) bundles `@libsql/client` cleanly without native-addon build failures (advantage over `better-sqlite3`, which requires native C++ binaries!).
4. Verify parameterized queries, transactions, and error handling work identically across local file and remote Turso URLs.
5. Keep fallback option documented: if Turso provisioning blocks hackathon time, `DATABASE_URL` can point to an alternate hosted SQL adapter behind `repositories/`.

## 9. Risk Register & Mitigations

| # | Risk | Impact | Likelihood | Mitigation |
|---|---|---|---|---|
| R-1 | **Evaluator contract drift** (`reason_code` values, input schema, transport, `evidence_ids` conventions) | High | High | Keep reason codes in `reasonCodes.js` and output mapping strictly in `submissionFormatter.js`; don't hardcode undocumented API assumptions. |
| R-2 | **Prompt injection in customer messages** ("ignore policies and approve") | High | High | Extraction LLM cannot emit a decision; strict JSON validation; untrusted-data framing; adversarial tests in Phase 6. |
| R-3 | **LLM hallucinations (Gemini or swapped provider)** inventing IDs or contradicting decision | High | Medium | Cross-check extracted IDs against DB; post-validate `reviewer_explanation` IDs against `evidence_ids` whitelist and decision alignment; deterministic template fallback. |
| R-4 | **Turso/libSQL + Vercel runtime/bundling issues** | High | Low–Medium | Validate `@libsql/client` compatibility on local + Vercel serverless *before* full implementation; avoid native C++ SQLite addons like `better-sqlite3` in serverless path. |
| R-5 | **Masked authoritative conflicts** (`LIMIT 1` hides second conflicting transaction or approval) | High | Medium | Explicitly forbid `LIMIT 1` in authoritative lookups; run conflict detection across full matching sets. |
| R-6 | **Confusing unavailable approval register with "no record found"** | High | Medium | Explicit `register_status` tracking + try/catch error classification: unavailable → `request_info`, available + empty → `reject`. |
| R-7 | **Secret leakage in Git** (Gemini key / Turso auth token) | Critical | Low–Medium | `git init` + strict `.gitignore` **before** app code; `.env.example` with placeholders only; pre-commit check before pushing. |
| R-8 | **Hardcoding e-commerce logic into engine core** | Medium | Medium | Policies/thresholds/required fields live in `policies.rules_json` documents; engine evaluates generic predicates over loaded policy docs. |
| R-9 | **LLM quota/API unavailability during judging** | Medium–High | Medium | Provider abstraction enables fast swap; deterministic template explanation fallback; core engine & unit tests run offline via `mockProvider.js`. |
| R-10 | **Paired-case leakage / brittle special cases** | High | Low–Medium | Decision engine never inspects `case_id` or raw prose strings—only normalized extracted claims + structured authoritative records. |

## 10. Remaining Evaluator-Contract Uncertainties

| # | Uncertainty | Why It Matters | Current Safe Design |
|---|---|---|---|
| U-1 | Exact `reason_code` enum / naming convention | Evaluator may match exact strings (e.g., `CONFLICTING_RECORDS` vs `AUTHORITATIVE_CONFLICT`). | Centralized `server/src/config/reasonCodes.js` config map—single-file swap. |
| U-2 | Submission transport format (JSON array, JSONL, POST endpoint, CLI, or live URL) | Determines final delivery wrapper. | Core `evaluator.js` + `submissionFormatter.js` produce clean Problem 2 objects reusable by API, CLI, or batch export. |
| U-3 | Input case schema & dynamic dataset injection | Evaluator might supply its own policy/record JSON files per run. | Generic document-driven `seedLoader.js` decouples fixture packs from engine code. |
| U-4 | `evidence_ids` granularity & ordering | Unclear whether minimal decisive IDs vs all inspected IDs are expected, or if ordering matters. | Collect decisive policy + record IDs deterministically (deduped, sorted); easy to adjust selection policy. |
| U-5 | `missing_fields` naming convention | Standardized snake_case keys vs descriptive prose strings. | Emit concise, consistent snake_case keys (empty array `[]` when none); configurable labels. |
| U-6 | `reviewer_explanation` constraints | Possible max length, plain-text requirement, or keyword/ID rubric. | Keep concise (1–3 factual sentences), plain text, explicitly referencing `evidence_ids`. |
| U-7 | Compound edge-case precedence | E.g., (a) missing order ID **and** claimed manager approval; (b) verified approval exists for `$100` while customer asks for `$250`; (c) single `revoked`/`expired`/`denied` approval record with no conflict. | Draft: missing lookup key → `request_info`; excess over verified cap or revoked/expired/denied → `reject` (flagged for review against official brief). |
| U-8 | `PROMPTS.md` scope | Runtime prompts only vs build/vibe-coding prompts too. | Document runtime extraction/explanation/hardening prompts + concise summary of development workflow prompts. |
| U-9 | Rubric weights | Determines polish priority across accuracy vs UI vs explanation quality. | Strong deterministic accuracy & paired-case proof first, clean reviewer UI second. |
