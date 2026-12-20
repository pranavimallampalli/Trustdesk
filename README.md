# TrustDesk

AI-assisted, policy-grounded customer support investigation system built for the **Klymb AI Vibe Code Hackathon — Problem 2: Deception Challenge**.

TrustDesk separates untrusted customer claims from verified authoritative records, detects contradictions and conflicting records, and reaches deterministic, evidence-backed decisions (`approve`, `reject`, `request_info`, `escalate`). **The LLM never determines final outcomes.**

## Live Links & Release Metadata

- **Live Production App:** https://trustdesk-app.vercel.app *(currently serving `main` release `f3e1aac`)*
- **GitHub Repository:** https://github.com/pranavimallampalli/Trustdesk
- **Latest `redesign-review` Preview:** `https://trustdesk-qj6esg0gm-pranavi-mallampalli.vercel.app` (`dpl_9K6BsVE8ChxjViNeoPzyAqizKkEc`, commit `b90cf2a`, protected by Vercel Authentication for anonymous visitors)
- **Prompt & Development Log:** [PROMPTS.md](PROMPTS.md)

> **Note:** The latest semantic-colour refinement changes on `redesign-review` are prepared locally and pending final commit/merge before promoting to production.

## Key Features & Primary Workflow

1. **New Investigation (Default Workspace):** Centered Bright AI Workspace intake with a **Customer Complaint** composer, always-visible case metadata (`Case ID`, `Customer ID`, `Evaluation Date`, `Approval Register Mode`), verbatim `customer_message` handling (never silently modified), and 4 starter scenario cards (`Standard Refund`, `Manager Approval`, `Conflicting Records`, `Missing Information`) that load fictional demo scenarios only on click.
2. **Overview:** Cool-blue welcome banner with real backend counts (`Pending`, `Escalated`, `Info Req.`, `Approved`), scannable card-row **Active Queue** with search and filter tabs, and a **Quick Actions** rail (`New Investigation`, `Official Policies`, `Escalated Queue`, `All Cases`).
3. **Investigations Queue:** Searchable, sortable register with status filters and a read-only detail drawer. Opening a pending case **never** triggers evaluation automatically.
4. **Investigation Dossier & Evidence Reconciliation Ledger:** Persistent verdict ribbon, sticky right inspector with clickable evidence IDs and vertical **Policy Gate Trace**, 3-column **Evidence Reconciliation Ledger** (`CUSTOMER CLAIM` UNVERIFIED vs `ASSESSMENT` vs `VERIFIED RECORDS`), contextual paired-case comparison, and collapsible **Technical Audit Details** (default collapsed).
5. **Decision Sandbox (In-Memory Counterfactual Lab):** Reuses the **actual backend deterministic modules** directly in the browser to test hypothetical evidence overrides (approval scope, revoked approval, duplicate refund, unavailable approval/transaction registers). Includes strict historical baseline parity verification, clearly displays **`SIMULATED · NOT SAVED`**, and performs **zero** database writes, API calls, or Gemini calls.
6. **Official Policies:** Structured handbook displaying company policies, transaction records, and the manager approval register with aligned equal-height cards, inline conflict indicators, and optional Raw JSON toggle.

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

### Decision Principles
- **Official policies govern all outcomes** (loaded from `server/src/db/fixtures/ecommerce/`).
- **Customer claims never become verified facts** without corroborating authoritative records.
- **Manager approval rules:**
  - Approval register **available**, no matching record → `reject`
  - Approval register **unavailable** → `request_info`
  - **Conflicting authoritative approval records** → `escalate`
  - **Verified active approval matching order & customer** → `approve`
- **Authoritative conflicts** always trigger `escalate`.
- **Missing information or unavailable registers** always trigger `request_info`.
- **Prompt injections** inside customer messages are ignored; forbidden decision/authority fields are stripped before verification.

## Problem 2 Input & Output Contract

**`POST /api/evaluate`:**
- `customer_message` *(required, string, max 5,000 chars)* — treated as untrusted input.
- `case_id`, `customer_id`, `submitted_at` (`YYYY-MM-DD`, strict UTC calendar validation), `pair_group_id`, `register_overrides` *(optional)*.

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

Pass `?include_audit=true` on `POST /api/evaluate` to receive `{ result, audit }`. See [docs/API.md](docs/API.md).

## Technology Stack

- **Language:** JavaScript (ESM, Node.js)
- **Frontend (`client/`):** React `^19.1.0`, React DOM `^19.1.0`, Vite `^6.3.5`, `@vitejs/plugin-react` `^4.4.1`, Google Fonts (`Plus Jakarta Sans`, `Inter`, `IBM Plex Mono`). Custom CSS design system (`tokens.css`, `app.css`, `ai-workspace.css`) and inline SVG icons—no UI component library or charting dependency.
- **Backend (`server/`):** Express `^5.3.0`, `@libsql/client` `^0.18.0`, `cors` `^2.8.6`, `dotenv` `^18.0.10`.
- **AI Layer:** Google Gemini REST API (`gemini-3.5-flash-lite` default) via Node built-in `fetch` + `AbortController` behind a swappable provider abstraction (`server/src/services/llm/`)—zero LLM SDK dependency.
- **Database:** Turso / libSQL (`libsql://` in production; `file:./data/local/trustdesk.db` for local dev).
- **Hosting:** Vercel (`vercel.json` with `functions["api/index.js"].includeFiles = "server/src/db/fixtures/**"`, static build `client/dist`).

## Repository Structure

```text
Trustdesk/
├── api/index.js                       # Vercel serverless entrypoint
├── client/
│   ├── src/
│   │   ├── components/                # AppShell, NewInvestigationView, OverviewDashboard,
│   │   │                              # CaseQueueView, InvestigationDossierView, ReconciliationLedger,
│   │   │                              # DecisionSandboxPanel, ReferenceRecordsView, StructuredRecordCard
│   │   ├── styles/                    # tokens.css, app.css, ai-workspace.css
│   │   ├── utils/                     # decisionSandbox.js, reconciliation.js, format.js
│   │   ├── api.js
│   │   └── App.jsx
│   └── tests/decision-sandbox-check.mjs
├── server/
│   ├── src/
│   │   ├── config/                    # env.js, contract.js, reasonCodes.js
│   │   ├── db/                        # client.js, schema.js, seedLoader.js, seed.js, fixtures/ecommerce/
│   │   ├── repositories/              # policy, transaction, approval, case repositories
│   │   ├── schemas/                   # problem2Schema.js, claimExtractionSchema.js
│   │   ├── services/                  # llm/, claimExtractor, recordRetriever, factVerifier,
│   │   │                              # decisionEngine, explanationGenerator, explainer, evaluator
│   │   ├── app.js
│   │   └── index.js
│   └── tests/                         # phase1–phase6 checks & gemini-smoke.mjs
├── docs/API.md
├── vercel.json
├── .env.example
├── PROMPTS.md
└── README.md
```

## Local Setup & Running

1. **Configure environment** (copy template; never commit `.env`):
   ```powershell
   Copy-Item .env.example .env
   ```
   | Variable | Purpose |
   | --- | --- |
   | `NODE_ENV` | Runtime mode (`development` / `production`) |
   | `PORT` | Local Express API port (`3001`) |
   | `LLM_PROVIDER` | LLM adapter (`gemini` or `mock`) |
   | `LLM_MODEL` | Gemini model ID (`gemini-3.5-flash-lite`) |
   | `GEMINI_API_KEY` | Google Gemini API key *(keep secret)* |
   | `LLM_TIMEOUT_MS` | Request timeout in milliseconds (`15000`) |
   | `TURSO_DATABASE_URL` | `file:./data/local/trustdesk.db` locally or `libsql://...` in production |
   | `TURSO_AUTH_TOKEN` | Turso database auth token *(keep secret, required for remote DB)* |
   | `FIXTURE_PACK` | Document-driven fixture pack (`ecommerce`) |
   | `VITE_API_BASE_URL` | Frontend API base path (`/api` default) |

2. **Install dependencies:**
   ```powershell
   npm --prefix server install
   npm --prefix client install
   ```

3. **Seed local database:**
   ```powershell
   node server/src/db/seed.js
   ```

4. **Run frontend and backend (two terminals):**
   ```powershell
   npm --prefix server run dev   # http://localhost:3001
   npm --prefix client run dev   # http://localhost:5173 (proxies /api -> :3001)
   ```

## Testing

```powershell
node server/tests/phase1-check.mjs
node server/tests/phase2-check.mjs
node server/tests/phase3-check.mjs
node server/tests/phase4-check.mjs
node server/tests/phase5-e2e-check.mjs
node server/tests/phase6-audit-check.mjs
node client/tests/decision-sandbox-check.mjs
npm --prefix client run build
```

Optional live Gemini smoke test (requires `GEMINI_API_KEY` in root `.env`):
```powershell
node server/tests/gemini-smoke.mjs
```

## Security & Privacy

- API keys are read strictly on the backend and passed via the `x-goog-api-key` header (never exposed in client bundles or logs).
- `.env` and `.env.*` (except `.env.example`), `node_modules/`, local `.db` files, and `dist/` are excluded via `.gitignore`.
- Customer messages are treated as untrusted input wrapped in `<untrusted_customer_message>` tags; no authoritative DB records are sent during extraction.
- Express hardens responses with security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`), disabled `x-powered-by`, CORS allowlist (`ALLOWED_ORIGINS`), `64kb` body limit (`413`), sanitized `500` errors, and per-instance rate limiting (`429`) on `POST /api/evaluate`.

## Known Limitations

- The currently live production domain (`https://trustdesk-app.vercel.app`) serves `main` commit `f3e1aac`; the redesigned Bright AI Workspace UI is on `redesign-review` awaiting final approval/merge to production.
- Rate limiting on `POST /api/evaluate` is per serverless instance; enable Vercel WAF rules for global enforcement at high traffic.
- `register_overrides` remains enabled on `POST /api/evaluate` for demonstrating the unavailable approval register branch (it can only trigger `request_info`, never `approve`).
- `reason_code` values remain configurable in `server/src/config/reasonCodes.js` pending any finalized evaluator enum.
- Automated Chrome DevTools screenshot verification was unavailable in this session (`DevToolsActivePort` missing); visual review was completed manually by the author.

## Author

Solo hackathon project by **Pranavi Mallampalli** ([@pranavimallampalli](https://github.com/pranavimallampalli)) for the **Klymb AI Vibe Code Hackathon — Problem 2: Deception Challenge**.
