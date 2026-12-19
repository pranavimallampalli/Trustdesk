function mapTransactionRow(row) {
  return {
    record_id: row.record_id,
    entity_ref: row.entity_ref,
    customer_id: row.customer_id,
    category: row.category,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    event_date: row.event_date,
    delivery_date: row.delivery_date ?? null,
    refund_status: row.refund_status,
    source_system: row.source_system,
    metadata: JSON.parse(row.metadata_json || '{}'),
  };
}

/**
 * Authoritative transaction repository.
 * NEVER uses LIMIT 1 so conflicting records from multiple source_systems
 * are always returned in full.
 */
export function createTransactionRepository(db) {
  return {
    async findByEntityRef(entityRef) {
      if (!entityRef) return [];
      const res = await db.execute({
        sql: 'SELECT * FROM transactions WHERE UPPER(entity_ref) = UPPER(?) ORDER BY record_id ASC',
        args: [String(entityRef).trim()],
      });
      return res.rows.map(mapTransactionRow);
    },

    async findByCustomerId(customerId) {
      if (!customerId) return [];
      const res = await db.execute({
        sql: 'SELECT * FROM transactions WHERE UPPER(customer_id) = UPPER(?) ORDER BY record_id ASC',
        args: [String(customerId).trim()],
      });
      return res.rows.map(mapTransactionRow);
    },

    async findByRecordId(recordId) {
      if (!recordId) return [];
      const res = await db.execute({
        sql: 'SELECT * FROM transactions WHERE UPPER(record_id) = UPPER(?) ORDER BY record_id ASC',
        args: [String(recordId).trim()],
      });
      return res.rows.map(mapTransactionRow);
    },

    async listAll() {
      const res = await db.execute('SELECT * FROM transactions ORDER BY record_id ASC');
      return res.rows.map(mapTransactionRow);
    },
  };
}
