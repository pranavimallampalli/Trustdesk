# TrustDesk

**Hackathon:** Klymb AI Vibe Code Hackathon — Problem 2: Deception Challenge
**Status:** Updated plan awaiting review before implementation

## Problem Statement

TrustDesk is an AI-assisted customer request evaluation system. Customers submit requests containing explanations, claims, and sometimes misleading or deceptive statements. TrustDesk compares customer claims against official company policies and verified records, separates verified facts from unverified claims, and produces reliable, evidence-backed decisions for customer support agents and internal reviewers.

While initial fixtures model an **e-commerce customer support** scenario (refunds, returns, transactions, and manager-approved exceptions), the underlying system is **generic and document-driven** rather than hardcoded to a single company.

## Target Users

- **Customer support agents** who need fast, policy-accurate, defensible decisions on customer requests.
- **Internal reviewers / escalations specialists** who need clear evidence trails, contradiction breakdowns, and conflict flags before taking action.

## Official Problem 2 Response Contract

Only the official brief response fields are committed for submission output (no undocumented API requirements invented):

- `case_id`
- `decision` — strictly one of: `approve`, `reject`, `request_info`, `escalate`
- `reason_code` — configurable catalog until the exact evaluator contract is confirmed
- `evidence_ids` — exact original policy and record IDs relied upon
- `missing_fields` — missing required fields/evidence (empty array when none)
- `reviewer_explanation` — concise explanation grounded in the decision and cited evidence

## Decision Principles (Non-Negotiable)

1. **Policy Authority:** Official company policies govern all outcomes.
2. **Zero Implicit Trust:** Customer statements never automatically become verified facts.
3. **Manager Approval Verification:**
   - Approval register **available** with **no matching record** → `reject`.
   - Approval register **unavailable** → `request_info`.
   - **Conflicting authoritative approval records** → `escalate`.
   - **Verified approval satisfying policy** → `approve`.
4. **Honest Uncertainty:** Missing evidence (or unavailable authoritative registers) must never be treated as proof of approval or rejection.
5. **Conflict Safety:** Conflicting authoritative records must always trigger `escalate`.
6. **Paired-Case Sensitivity:** Cases with similar persuasive customer messages but different verified backend records must yield different, correct decisions.
7. **Deterministic Control:** The LLM never independently chooses the final decision outcome.
8. **Generic & Document-Driven:** Policies, thresholds, and fixtures live in structured data/config rather than hardcoded company-specific logic.

## Technology Decisions

- **Frontend:** React (JavaScript)
- **Backend:** Node.js + Express (JavaScript)
- **Database:** **Turso/libSQL** preferred for persistent storage with Vercel deployment (local SQLite/libSQL file for development). **Validate Vercel + `@libsql/client` compatibility before implementation.**
- **AI Layer:** **Gemini** preferred for claim extraction (and grounded `reviewer_explanation`) if API access is available, wrapped behind a **provider abstraction** so models/providers can be changed independently.
- **Deployment:** Vercel.
- **Git & Hygiene:** Initialize Git and configure `.gitignore` before application implementation. Never commit API keys, credentials, or environment files.
- **Simplicity First:** No vector databases, microservices, heavy ORMs, or unnecessary infrastructure unless testing proves a genuine need.

## Remaining Evaluator-Contract Uncertainties

1. Exact allowed `reason_code` catalog, casing, and strictness.
2. Exact submission format/transport (API endpoint, JSON/JSONL file, CLI, or live UI).
3. Exact input payload schema and whether the evaluator supplies custom policy/record datasets dynamically.
4. `evidence_ids` conventions (minimal vs full IDs, ordering, policy + record mixing).
5. `missing_fields` naming convention (standardized snake_case keys vs descriptive labels).
6. `reviewer_explanation` constraints (length cap, format, automated vs rubric grading).
7. Precedence rules on compound edge cases (e.g., missing order ID + claimed manager approval; partial verified approval for less than requested amount; revoked/expired approval record without conflict).
8. `PROMPTS.md` expectations (runtime prompts only vs development prompts).
9. Scoring rubric weights across decision accuracy, reason codes, citations, paired cases, and explanations.
