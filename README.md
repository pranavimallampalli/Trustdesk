# TrustDesk

AI-assisted, policy-grounded customer request evaluation system built for the **Klymb AI Vibe Code Hackathon — Problem 2: Deception Challenge**.

TrustDesk separates untrusted customer claims from verified authoritative records, detects contradictions and conflicting records, and reaches deterministic, evidence-backed decisions (`approve`, `reject`, `request_info`, `escalate`). **The LLM never determines final outcomes.**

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

## Decision Principles

- **Official policies govern all outcomes** (loaded as structured documents in `server/src/db/fixtures/ecommerce/policies.json`).
- **Customer statements never become verified facts** without corroborating authoritative records.
- **Manager approval 4-branch contract:**
  - Approval register **available**, no matching record -> `reject`
  - Approval register **unavailable** -> `request_info`
  - **Conflicting authoritative approval records** -> `escalate`
  - **Verified active approval satisfying policy** -> `approve`
- **Authoritative conflicts** (transactions or approvals) always trigger `escalate`.
- **Missing information or unavailable registers** always trigger `request_info` (never approval or rejection).
- **Prompt injection** inside customer messages is ignored by design; extraction strips any forbidden decision/authority fields.

## Problem 2 Output Contract

Default response from `POST /api/evaluate` returns **only** the six official fields:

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

Pass `?include_audit=true` on `POST /api/evaluate` to inspect the internal audit envelope (`verified_facts`, `unverified_claims`, `contradictions`, `authoritative_conflicts`, `rule_trace`, `extraction`, `explanation_source`). See [docs/API.md](docs/API.md).

## Technology Stack & Dependencies

- **Language:** JavaScript (ESM, Node.js `v24.14.0` tested)
- **Frontend (`client/`):** React `^19.1.0`, React DOM `^19.1.0`, Vite `^6.3.5`, `@vitejs/plugin-react` `^4.4.1` (custom restrained compliance CSS; no heavy UI library)
- **Backend (`server/`):** Express `^5.3.0`, `@libsql/client` `^0.18.0`, `cors` `^2.8.6`, `dotenv` `^18.0.10`
- **AI Layer:** Google Gemini REST API (`gemini-3.5-flash-lite` default) via Node built-in `fetch` + `AbortController` behind a swappable provider abstraction (`server/src/services/llm/`) — zero LLM SDK dependency
- **Database:** libSQL / Turso (`file:./data/local/trustdesk.db` for local dev; remote `libsql://` Turso DB for Vercel persistence)
- **Deployment Target:** Vercel (`vercel.json` + `api/index.js` serverless Express adapter + `client/dist` static output)

## Local Setup

1. **Copy environment template** (never commit `.env`):
   ```powershell
   Copy-Item .env.example .env
   ```
   Set `GEMINI_API_KEY` in root `.env`. Keep `LLM_MODEL=gemini-3.5-flash-lite` (note: `gemini-2.5-flash` returned HTTP 404 for new keys during live testing).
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
   npm --prefix client run build
   ```
   *(Optional live Gemini smoke test using fictional fixture cases: `node server/tests/gemini-smoke.mjs`)*
5. **Run locally (two terminals):**
   ```powershell
   npm --prefix server run dev   # http://localhost:3001
   npm --prefix client run dev   # http://localhost:5173 (proxies /api -> :3001)
   ```

## Deployment Status & Vercel Setup

- **Deployment URL:** *Pending — not yet deployed from this environment.*
- **Current Blockers:**
  1. `TURSO_DATABASE_URL` is currently set to local `file:` mode and `TURSO_AUTH_TOKEN` is unset (Vercel serverless requires a remote `libsql://` Turso database for durable persistence).
  2. `vercel` CLI and `turso` CLI are not installed/authenticated in this environment.
- **To Deploy via GitHub-Connected Vercel:**
  1. Create a Turso database and obtain `TURSO_DATABASE_URL` (`libsql://...`) and `TURSO_AUTH_TOKEN`.
  2. Import `https://github.com/pranavimallampalli/Trustdesk.git` in Vercel (`vercel.json` is pre-configured with `installCommand`, `buildCommand`, `outputDirectory: "client/dist"`, and `/api/(.*)` -> `/api/index.js`).
  3. Add server environment variables in Vercel Project Settings (**do NOT prefix with `VITE_`**):
     - `TURSO_DATABASE_URL`
     - `TURSO_AUTH_TOKEN`
     - `GEMINI_API_KEY`
     - `LLM_PROVIDER=gemini`
     - `LLM_MODEL=gemini-3.5-flash-lite`
     - `FIXTURE_PACK=ecommerce`
  4. Deploy `main`. On first cold start, `ensureDbReady()` initializes the schema and seeds the fixture pack idempotently if empty.
  5. Verify live URL: `GET /api/health`, `POST /api/evaluate`, refresh persistence in Case Queue, and all 4 decision outcomes.

## Hackathon Prompt Evidence

See [PROMPTS.md](PROMPTS.md) for verified verbatim development prompts, security audit notes, live Gemini findings, iterations, and test outcomes.
