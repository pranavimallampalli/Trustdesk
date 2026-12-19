# TrustDesk

AI-assisted, policy-grounded customer request evaluation system built for the **Klymb AI Vibe Code Hackathon — Problem 2: Deception Challenge**.

TrustDesk separates untrusted customer claims from verified authoritative records, detects contradictions and conflicting records, and reaches deterministic, evidence-backed decisions (`approve`, `reject`, `request_info`, `escalate`). **The LLM never determines final outcomes.**

## Live Links & Release Metadata

- **Production App:** https://trustdesk-app.vercel.app
- **GitHub Repository:** https://github.com/pranavimallampalli/Trustdesk
- **Verified Production Deployment:** `dpl_GCdq4zW9UnPhf1htAFsG2DjJwq6o` (`READY`)
- **Deployed Source Commit:** `f627fdc6ba40f7c930ea1c74b0643594417ca5f8` *(frontend redesign Stages 1–4 on top of hardened backend audit commit `21a1ac1`)*

## Architecture (Hybrid)

```text
Customer Request (React UI / POST /api/evaluate)
  -> Stage 1: LLM Claim Extractor (Gemini behind provider abstraction; untrusted, forced unverified)
  -> Stage 2: Deterministic Retriever (Turso / libSQL; no LIMIT 1; tracks register availability)
  -> Stage 3: Deterministic Fact Verifier (verified_facts vs unverified_claims vs contradictions vs authoritative_conflicts)
  -> Stage 4: Document-Driven Deterministic Decision Engine (SOLE decision authority)
  -> Stage 5: Grounded Explanation Generator (Gemini refinement + ID/verdict guardrail + template fallback)
  -> Exact Six-Field Problem 2 Contract + Persistent Audit Record
```

## Main Features

- **Overview Dashboard:** 4 clickable decision KPIs with percentage shares, proportional decision distribution bar, recent evaluation activity, paired deception highlights, and live system health/guardrails card.
- **Evaluate Workbench:** Split-pane desktop layout with sticky Request Composer (grouped scenario picker including paired, conflict, missing-info, cross-order borrowed approval, and prompt-injection cases) and live **Decision Dossier** (verdict badge, `reason_code`, grounded explanation, copyable 6-field Problem 2 JSON, 7-stage horizontal **Deterministic Precedence Stepper**, verified-vs-unverified separation, structured evidence cards, and audit trace).
- **Case Queue:** Live search (case ID, order, reason code, evidence ID, narrative), sorting, decision filter chips with live counts, and slide-over detail drawer with decision history. Opening a pending case **never** triggers evaluation automatically—explicit `Evaluate Case` / `Open in Composer` actions are required.
- **Paired Cases:** Side-by-side comparison highlighting exact differing verified backend evidence explaining why similar customer wording yields different decisions.
- **Reference Records:** Searchable, filterable structured cards for official policies, transactions, and the manager approval register with automatic conflict detection banners (`ORD-9007`, `ORD-9005`) and optional Raw JSON toggle.
- **Hardened Backend:** Cross-order/cross-customer approval reuse blocked (`APPROVAL_SCOPE_EXCEEDED`), multi-order disambiguation (`single_order_id`), comma-currency fallback parsing, strict calendar date validation, atomic `db.batch(..., 'write')` fixture seeding, sanitized `500` errors, security headers, CORS allowlist, `64kb` body limit (`413`), and per-instance `POST /api/evaluate` rate limiting (`429` + `Retry-After`).

## Decision Principles

- **Official policies govern all outcomes** (loaded from document-driven fixtures in `server/src/db/fixtures/ecommerce/`).
- **Customer statements never become verified facts** without corroborating authoritative records.
- **Manager approval 4-branch contract:**
  - Approval register **available**, no matching record -> `reject`
  - Approval register **unavailable** -> `request_info`
  - **Conflicting authoritative approval records** -> `escalate`
  - **Verified active approval satisfying policy (matching order & customer)** -> `approve`
- **Authoritative conflicts** (transactions or approvals) always trigger `escalate`.
- **Missing information or unavailable registers** always trigger `request_info`.
- **Prompt injection** inside customer messages is ignored; extraction strips forbidden decision/authority fields.

## Inputs & Problem 2 Output Contract

**Input (`POST /api/evaluate`):**
- `customer_message` *(required, string, max 5,000 chars)* — treated as untrusted data.
- `case_id`, `customer_id`, `submitted_at` (`YYYY-MM-DD`, validated calendar date), `pair_group_id`, `register_overrides` *(optional)*.

**Default Response (`200 OK` — exact six official fields):**

```json
{
  "case_id": "DEMO-001",
  "decision": "approve",
  "reason_code": "POLICY_ELIGIBLE",
  "evidence_ids": ["POL-RET-001", "TXN-5001"],
  "missing_fields": [],
  "reviewer_explanation": "Transaction TXN-5001 is approved under reason code POLICY_ELIGIBLE because it satisfies all return and refund policy conditions outlined in POL-RET-001."
}
```

Pass `?include_audit=true` on `POST /api/evaluate` to receive `{ result, audit }` for internal reviewer inspection. See [docs/API.md](docs/API.md).

## Technology Stack & Prebuilt Components Disclosure

- **Language:** JavaScript (ESM, Node.js `v24.14.0` locally)
- **Frontend (`client/`):** React `^19.1.0`, React DOM `^19.1.0`, Vite `^6.3.5`, `@vitejs/plugin-react` `^4.4.1`, Google Fonts (`Inter`, `IBM Plex Mono`). Custom modular CSS design system (`Precision Desk + Editorial Warmth`) and custom inline SVG logo/icons—no UI component library, icon pack, or charting library.
- **Backend (`server/`):** Express `^5.3.0`, `@libsql/client` `^0.18.0`, `cors` `^2.8.6`, `dotenv` `^18.0.10`.
- **AI Layer:** Google Gemini REST API (`gemini-3.5-flash-lite` default) called via Node built-in `fetch` + `AbortController` behind a swappable provider abstraction (`server/src/services/llm/`)—zero LLM SDK dependency.
- **Database:** Turso / libSQL (remote `libsql://` in Production; local `file:./data/local/trustdesk.db` for development).
- **Hosting:** Vercel (`vercel.json` with `functions["api/index.js"].includeFiles = "server/src/db/fixtures/**"`, static build `client/dist`).

## Local Setup

1. **Copy environment template** (never commit `.env`):
   ```powershell
   Copy-Item .env.example .env
   ```
   Set `GEMINI_API_KEY` in root `.env`. Default model is `gemini-3.5-flash-lite` (`gemini-2.5-flash` returned HTTP 404 for new keys during live testing).
2. **Install dependencies:**
   ```powershell
   npm --prefix server install
   npm --prefix client install
   ```
3. **Seed local database:**
   ```powershell
   node server/src/db/seed.js
   ```
4. **Run verification suites:**
   ```powershell
   node server/tests/phase1-check.mjs
   node server/tests/phase2-check.mjs
   node server/tests/phase3-check.mjs
   node server/tests/phase4-check.mjs
   node server/tests/phase5-e2e-check.mjs
   node server/tests/phase6-audit-check.mjs
   npm --prefix client run build
   ```
   *(Optional live Gemini smoke test: `node server/tests/gemini-smoke.mjs`)*
5. **Run locally (two terminals):**
   ```powershell
   npm --prefix server run dev   # http://localhost:3001
   npm --prefix client run dev   # http://localhost:5173 (proxies /api -> :3001)
   ```

## Verification Summary & Known Limitations

- **Verified locally (PASS):** `phase1-check` through `phase6-audit-check`, Vite production build (`704ms`, 47 modules, `0` warnings), secret scan (`0` matches in TrustDesk source/docs and `client/dist`).
- **Verified live on https://trustdesk-app.vercel.app (PASS):**
  - Frontend HTML `200` (updated title & Inter/IBM Plex Mono font links)
  - `GET /api/health` (`db: "connected"`, `policies_loaded: 4`, `llm_provider: "gemini"`, `llm_configured: true`)
  - `GET /api/records` (`4` policies, `11` transactions, `3` approvals, `22` cases persisted across redeploys)
  - Live `POST /api/evaluate` across all four outcomes (`approve`, `reject`, `request_info`, `escalate`) with live `llm:gemini` extraction and grounded explanations
  - Turso persistence verified via `GET /api/cases/REL-S5-ESCALATE`
  - Security headers, CORS allowlist, cross-order approval rejection (`4_CROSS_ORDER`), invalid date (`400`), oversized payload (`413`), and rate limiting (`429`) verified on backend commit `21a1ac1` (unchanged in `f627fdc`)
- **Known Limitations:**
  - Interactive Chrome DevTools visual QA (1440px/768px/390px screenshots & console audit) could not be executed in this environment because Chrome remote debugging was not enabled (`DevToolsActivePort` missing). Perform a quick manual browser walkthrough before final judging.
  - Rate limiting on `POST /api/evaluate` is per serverless instance; enable Vercel WAF rules for global enforcement at high traffic.
  - `register_overrides` remains enabled on `POST /api/evaluate` for hackathon demoing of the unavailable approval register branch (it can only produce `request_info`, never `approve`).
  - `reason_code` values remain configurable in `server/src/config/reasonCodes.js` pending any updated official evaluator enum.

## Hackathon Prompt Evidence

See [PROMPTS.md](PROMPTS.md) for verified development prompts, real technical issues and fixes, security audit notes, and verification results.
