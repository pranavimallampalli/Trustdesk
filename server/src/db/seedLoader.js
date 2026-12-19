import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENV } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadFixtureJson(packDir, filename) {
  const fullPath = path.join(packDir, filename);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

/**
 * Loads a generic document-driven fixture pack into the database idempotently.
 * Intentionally does NOT load expected_outcomes.json into runtime storage.
 */
export async function seedFixturePack(db, packName = ENV.FIXTURE_PACK) {
  const packDir = path.join(__dirname, 'fixtures', packName);
  if (!fs.existsSync(packDir)) {
    throw new Error(`Fixture pack not found: ${packName} (${packDir})`);
  }

  const policies = loadFixtureJson(packDir, 'policies.json');
  const customers = loadFixtureJson(packDir, 'customers.json');
  const transactions = loadFixtureJson(packDir, 'transactions.json');
  const approvals = loadFixtureJson(packDir, 'approvals.json');
  const registerStatuses = loadFixtureJson(packDir, 'register_status.json');
  const cases = loadFixtureJson(packDir, 'cases.json');

  const statements = [];

  for (const p of policies) {
    statements.push({
      sql: `INSERT OR REPLACE INTO policies
        (policy_id, domain, version, category, title, body_text, required_fields_json, rules_json, active, effective_from, effective_to)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        p.policy_id,
        p.domain,
        p.version,
        p.category,
        p.title,
        p.body_text,
        JSON.stringify(p.required_fields || []),
        JSON.stringify(p.rules || {}),
        p.active ? 1 : 0,
        p.effective_from,
        p.effective_to ?? null,
      ],
    });
  }

  for (const c of customers) {
    statements.push({
      sql: `INSERT OR REPLACE INTO customers
        (customer_id, display_name, tier, status, created_at)
        VALUES (?, ?, ?, ?, ?)`,
      args: [c.customer_id, c.display_name, c.tier, c.status, c.created_at],
    });
  }

  for (const t of transactions) {
    statements.push({
      sql: `INSERT OR REPLACE INTO transactions
        (record_id, entity_ref, customer_id, category, amount, currency, status, event_date, delivery_date, refund_status, source_system, metadata_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        t.record_id,
        t.entity_ref,
        t.customer_id,
        t.category,
        t.amount,
        t.currency || 'USD',
        t.status,
        t.event_date,
        t.delivery_date ?? null,
        t.refund_status || 'none',
        t.source_system,
        JSON.stringify(t.metadata || {}),
      ],
    });
  }

  for (const a of approvals) {
    statements.push({
      sql: `INSERT OR REPLACE INTO approvals
        (approval_id, entity_ref, customer_id, approved_by, action_type, max_amount, currency, status, issued_at, expires_at, source_system, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        a.approval_id,
        a.entity_ref,
        a.customer_id,
        a.approved_by,
        a.action_type,
        a.max_amount,
        a.currency || 'USD',
        a.status,
        a.issued_at,
        a.expires_at ?? null,
        a.source_system,
        a.notes || '',
      ],
    });
  }

  for (const r of registerStatuses) {
    statements.push({
      sql: `INSERT OR REPLACE INTO register_status
        (register_name, status, reason, updated_at)
        VALUES (?, ?, ?, ?)`,
      args: [r.register_name, r.status, r.reason || '', r.updated_at],
    });
  }

  const nowIso = new Date().toISOString();
  for (const cs of cases) {
    statements.push({
      sql: `INSERT OR REPLACE INTO cases
        (case_id, pair_group_id, scenario_type, customer_id, customer_message, submitted_metadata_json, submitted_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        cs.case_id,
        cs.pair_group_id ?? null,
        cs.scenario_type ?? null,
        cs.customer_id ?? null,
        cs.customer_message,
        JSON.stringify({ register_overrides: cs.register_overrides || null }),
        cs.submitted_at,
        nowIso,
      ],
    });
  }

  // Execute all seed inserts atomically so transient network errors never leave
  // policies populated while other fixture tables remain empty.
  if (typeof db.batch === 'function') {
    await db.batch(statements, 'write');
  } else {
    for (const stmt of statements) {
      await db.execute(stmt);
    }
  }

  return {
    pack: packName,
    counts: {
      policies: policies.length,
      customers: customers.length,
      transactions: transactions.length,
      approvals: approvals.length,
      register_status: registerStatuses.length,
      cases: cases.length,
    },
  };
}
