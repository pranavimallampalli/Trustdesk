function mapPolicyRow(row) {
  return {
    policy_id: row.policy_id,
    domain: row.domain,
    version: row.version,
    category: row.category,
    title: row.title,
    body_text: row.body_text,
    required_fields: JSON.parse(row.required_fields_json || '[]'),
    rules: JSON.parse(row.rules_json || '{}'),
    active: Boolean(row.active),
    effective_from: row.effective_from,
    effective_to: row.effective_to ?? null,
  };
}

export function createPolicyRepository(db) {
  return {
    async listActivePolicies() {
      const res = await db.execute(
        'SELECT * FROM policies WHERE active = 1 ORDER BY policy_id ASC'
      );
      return res.rows.map(mapPolicyRow);
    },

    async listAll() {
      const res = await db.execute('SELECT * FROM policies ORDER BY policy_id ASC');
      return res.rows.map(mapPolicyRow);
    },

    async getPolicyById(policyId) {
      const res = await db.execute({
        sql: 'SELECT * FROM policies WHERE policy_id = ?',
        args: [policyId],
      });
      return res.rows.length > 0 ? mapPolicyRow(res.rows[0]) : null;
    },
  };
}
