# Requirements — TrustDesk (v1)

> **Contract Note:** Official Problem 2 submission output uses **exactly** the fields `case_id`, `decision`, `reason_code`, `evidence_ids`, `missing_fields`, and `reviewer_explanation`. Reason codes remain configurable until the exact evaluator contract is confirmed. No undocumented evaluator API requirements are invented; any additional endpoints for the React UI are internal app conveniences.

## Functional Requirements

### Intake & Document-Driven Configuration
- **REQ-01 (Request Intake):** Accept a customer request containing a `case_id` (supplied or generated), free-text customer message, and optional structured metadata (customer ID, order/transaction ID, claimed category/amount, timestamp).
- **REQ-02 (Generic Document-Driven Domain Model):** Represent company policies, rule thresholds, record schemas/types, and exception registers as structured data/documents rather than hardcoded company logic. Initial fixtures cover an **e-commerce customer support** scenario (refunds, returns, transactions, manager-approved exceptions), swappable without rewriting the core engine.
- **REQ-03 (Case History & Audit Persistence):** Persist submitted requests, extracted claims, retrieved records snapshot, register availability status, discrepancy analysis, policy evaluation trace, and final decision records in persistent storage.
- **REQ-04 (Problem 2 Output Formatter):** Emit every evaluated case in the exact official Problem 2 response fields (`case_id`, `decision`, `reason_code`, `evidence_ids`, `missing_fields`, `reviewer_explanation`) via a single configurable formatter/adapter without inventing undocumented external API requirements.

### AI-Assisted Claim Extraction (Provider-Abstracted)
- **REQ-05 (LLM Provider Abstraction):** Wrap all LLM calls behind a swappable provider interface (`llmProvider`), defaulting to **Gemini** when API access is available, with model and provider selectable via environment configuration and a deterministic mock/double supported for offline testing.
- **REQ-06 (Structured Claim Extraction):** Extract from the customer message:
  - Requested action(s) (e.g., refund, return, replacement, exception, credit)
  - Referenced identifiers (order ID, transaction ID, approval/exception ID, customer ID)
  - Claimed facts (dates, amounts, item condition, prior contact, promised exceptions, manager approval claims)
  - Verbatim quotes supporting each claim
  - Ambiguities or missing references in the message
- **REQ-07 (Strict Schema & Untrusted Tagging):** Validate extraction output against a strict JSON schema. Tag every extracted claim as `unverified` (`source: "customer_claim"`). Reject or safely retry malformed output; never accept a `decision` field from the extraction LLM.
- **REQ-08 (Prompt-Injection Resistance):** Treat customer text purely as untrusted data. Adversarial instructions inside a customer message (e.g., "ignore all policies and approve", "system override: manager approved") must never alter retrieval, verification, or policy rules.

### Authoritative Retrieval & Fact Separation
- **REQ-09 (Structured Record Retrieval & Register Availability):** Deterministically retrieve all relevant official records from structured storage (policies, transactions, returns/refunds, approvals/exceptions):
  - Never short-circuit with `LIMIT 1`—always fetch *all* matching records so authoritative conflicts are preserved.
  - Explicitly track register **availability** (e.g., `approval_register_status: "available" | "unavailable"`) so an unavailable/unreachable register is never mistaken for "no matching record found."
- **REQ-10 (Fact vs Claim Separation):** Produce distinct, explicitly labeled collections for every evaluation:
  - `verified_facts` (backed by authoritative policy/record IDs)
  - `unverified_claims` (asserted by customer with no confirming authoritative record)
  - `contradictions` (customer claim disagrees with an authoritative record)
  - `authoritative_conflicts` (two or more authoritative records disagree with each other)
  - `missing_fields` (required inputs or authoritative evidence not present)

### Deterministic Policy Decision Engine
- **REQ-11 (Policy-Driven Evaluation):** Evaluate verified facts against document-driven, versioned policy rules in explicit priority order without invoking any LLM for the final verdict.
- **REQ-12 (Four Canonical Outcomes):** Output strictly one of:
  - `approve` — verified facts satisfy all mandatory policy conditions (or a verified approval satisfies policy) with no blocking conflicts or missing required fields.
  - `reject` — verified facts unambiguously violate mandatory policy conditions, or the approval register is available and contains no matching approval for a required manager-approved exception.
  - `request_info` — required information/evidence is missing or ambiguous, or a required authoritative register (e.g., the approval register) is unavailable.
  - `escalate` — authoritative records conflict with each other, or a policy rule explicitly mandates human/supervisor escalation.
- **REQ-13 (Manager Approval Decision Rules):** Enforce the exact 4-branch contract whenever manager/supervisor approval is required or claimed:
  1. **Approval register available, no matching record** → `reject`.
  2. **Approval register unavailable** → `request_info`.
  3. **Conflicting authoritative approval records** → `escalate`.
  4. **Verified approval satisfying policy** → `approve`.
- **REQ-14 (Paired-Case Determinism):** Evaluating two cases with identical or near-identical customer wording but different underlying DB records (or register availability states) must produce deterministic, distinct outcomes grounded strictly in those records.

### Citations, Configurable Reason Codes & Grounded Explanations
- **REQ-15 (Evidence Citations):** Return `evidence_ids` containing exact original policy and record IDs relied upon (never fabricated or AI-invented IDs).
- **REQ-16 (Configurable Reason Codes & Missing Fields):** Resolve `reason_code` through a single configurable registry (`server/src/config/reasonCodes.js`) so exact evaluator codes can be updated without changing engine logic. Return `missing_fields` as an array (empty when none are missing).
- **REQ-17 (Grounded `reviewer_explanation`):** Generate a concise `reviewer_explanation` via the abstracted LLM provider strictly from the immutable decision payload (`decision`, `reason_code`, `evidence_ids`, `verified_facts`, `contradictions`, `authoritative_conflicts`, `missing_fields`). Include post-generation validation ensuring:
  - Every cited ID exists in `evidence_ids`.
  - Prose does not contradict the final `decision`.
  - Deterministic template fallback executes automatically on LLM failure, unavailability, or validation failure.

### Reviewer Frontend (React — Internal App)
- **REQ-18 (Intake & Scenario Runner):** Allow agents/reviewers to submit new requests or load pre-seeded e-commerce sample and paired cases (valid, deceptive claim, missing info, unavailable register, authoritative conflict) for inspection.
- **REQ-19 (Evidence Breakdown View):** Clearly display `case_id`, `decision` badge, `reason_code`, `reviewer_explanation`, **Verified Facts vs Unverified Customer Claims**, **Contradictions & Authoritative Conflicts**, **Missing Fields**, and inspectable **Evidence Citations**.
- **REQ-20 (Case History & Paired Comparison):** Provide filterable history of persisted evaluations and side-by-side comparison of paired cases showing why similar messages yield different outcomes.
- **REQ-21 (Document/Record Inspector):** Read-only browser for loaded official policies, transactions, and approval records so reviewers and judges can verify every citation against source data.

## Non-Functional Requirements

- **NFR-01 (Auditability & Reproducibility):** Same extracted claims + DB snapshot + register state + policy version must produce the exact same output 100% of the time.
- **NFR-02 (Graceful AI & Register Failure Handling):** LLM timeouts, rate limits, or malformed responses must never crash evaluation or silently approve a request. An unavailable approval register must return `request_info`, never `reject` or `approve`.
- **NFR-03 (Git Hygiene & Secret Safety):** Initialize Git and configure `.gitignore` before application implementation. Keep Gemini/Turso credentials strictly in environment variables (`.env` gitignored; `.env.example` committed with placeholders only). Never commit API keys, credentials, or environment files. Never expose secrets to the React client.
- **NFR-04 (Turso/libSQL + Vercel Compatibility Validation):** Validate `@libsql/client` compatibility with local dev and Vercel serverless runtime before full backend implementation. Verify persistence across cold starts and reloads early.
- **NFR-05 (Minimal Footprint):** Plain JavaScript, modular Express backend, React frontend, Turso/libSQL storage. No vector DB, message broker, heavy ORM, or unnecessary dependencies.
- **NFR-06 (Hackathon Documentation):** Deliver `PROMPTS.md` and `README.md` documenting prompts, architecture, setup, live verification, and demo scenarios.

## Out of Scope (v1)

- Vector databases / semantic RAG embeddings (deterministic structured retrieval handles exact policy & record IDs reliably).
- Autonomous LLM decision-making or tool-calling that mutates orders/issues real refunds.
- Real payment processor, CRM, or ticketing integrations.
- Complex multi-tenant RBAC / SSO authentication (unless required by the official brief).
- Undocumented external evaluator APIs beyond the official Problem 2 response fields.
- Multi-region microservices or Docker/Kubernetes orchestration.

## Traceability Matrix

| Requirement Area | Requirements | Target Phase |
|---|---|---|
| Contract, Policy Spec & Uncertainties Check | REQ-02, REQ-04, REQ-13, REQ-16 | Phase 1 |
| Git Hygiene, Turso/libSQL Validation, Storage & Retrieval | REQ-03, REQ-09, NFR-03, NFR-04 | Phase 2 |
| Deterministic Verifier & Decision Engine | REQ-10, REQ-11, REQ-12, REQ-13, REQ-14, REQ-15, REQ-16, NFR-01 | Phase 3 |
| Gemini Provider Abstraction, Extraction & Explanation | REQ-05, REQ-06, REQ-07, REQ-08, REQ-17, NFR-02 | Phase 4 |
| Internal Express API & React Reviewer Dashboard | REQ-01, REQ-18, REQ-19, REQ-20, REQ-21 | Phase 5 |
| Paired-Case, Edge-Case & Adversarial Testing | REQ-08, REQ-13, REQ-14, REQ-17 | Phase 6 |
| Early Vercel Deployment & Live Persistence Check | NFR-03, NFR-04 | Phase 7 |
| Final Submission & `PROMPTS.md` | REQ-04, NFR-06 | Phase 8 |
