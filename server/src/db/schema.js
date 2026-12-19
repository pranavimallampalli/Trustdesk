/**
 * Idempotent SQL schema for TrustDesk (SQLite / Turso libSQL compatible).
 * Designed around generic, document-driven policies and authoritative records.
 */

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS policies (
    policy_id TEXT PRIMARY KEY,
    domain TEXT NOT NULL,
    version TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    body_text TEXT NOT NULL,
    required_fields_json TEXT NOT NULL,
    rules_json TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    effective_from TEXT NOT NULL,
    effective_to TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS customers (
    customer_id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    tier TEXT NOT NULL DEFAULT 'standard',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  )`,

  // Intentionally allows multiple rows sharing entity_ref from different source_systems
  // so authoritative conflicts are preserved and never overwritten.
  `CREATE TABLE IF NOT EXISTS transactions (
    record_id TEXT PRIMARY KEY,
    entity_ref TEXT NOT NULL,
    customer_id TEXT NOT NULL,
    category TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL,
    event_date TEXT NOT NULL,
    delivery_date TEXT,
    refund_status TEXT NOT NULL DEFAULT 'none',
    source_system TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}'
  )`,

  `CREATE INDEX IF NOT EXISTS idx_transactions_entity_ref ON transactions (entity_ref)`,
  `CREATE INDEX IF NOT EXISTS idx_transactions_customer_id ON transactions (customer_id)`,

  // Official manager approval / exception register. Multiple rows per entity_ref allowed
  // so conflicting approval records trigger escalation.
  `CREATE TABLE IF NOT EXISTS approvals (
    approval_id TEXT PRIMARY KEY,
    entity_ref TEXT NOT NULL,
    customer_id TEXT NOT NULL,
    approved_by TEXT NOT NULL,
    action_type TEXT NOT NULL,
    max_amount REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL,
    issued_at TEXT NOT NULL,
    expires_at TEXT,
    source_system TEXT NOT NULL,
    notes TEXT DEFAULT ''
  )`,

  `CREATE INDEX IF NOT EXISTS idx_approvals_entity_ref ON approvals (entity_ref)`,
  `CREATE INDEX IF NOT EXISTS idx_approvals_customer_id ON approvals (customer_id)`,

  `CREATE TABLE IF NOT EXISTS register_status (
    register_name TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    reason TEXT DEFAULT '',
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS cases (
    case_id TEXT PRIMARY KEY,
    pair_group_id TEXT,
    scenario_type TEXT,
    customer_id TEXT,
    customer_message TEXT NOT NULL,
    submitted_metadata_json TEXT NOT NULL DEFAULT '{}',
    submitted_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS evaluations (
    evaluation_id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    policy_version TEXT NOT NULL,
    extracted_claims_json TEXT NOT NULL,
    retrieved_records_json TEXT NOT NULL,
    register_statuses_json TEXT NOT NULL,
    verified_facts_json TEXT NOT NULL,
    unverified_claims_json TEXT NOT NULL,
    contradictions_json TEXT NOT NULL,
    authoritative_conflicts_json TEXT NOT NULL,
    missing_fields_json TEXT NOT NULL,
    decision TEXT NOT NULL,
    reason_code TEXT NOT NULL,
    evidence_ids_json TEXT NOT NULL,
    reviewer_explanation TEXT NOT NULL,
    explanation_source TEXT NOT NULL,
    rule_trace_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (case_id) REFERENCES cases (case_id)
  )`,

  `CREATE INDEX IF NOT EXISTS idx_evaluations_case_id ON evaluations (case_id)`,
];

export async function initSchema(db) {
  for (const sql of SCHEMA_STATEMENTS) {
    await db.execute(sql);
  }
}
