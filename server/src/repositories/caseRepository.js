function mapCaseRow(row) {
  return {
    case_id: row.case_id,
    pair_group_id: row.pair_group_id ?? null,
    scenario_type: row.scenario_type ?? null,
    customer_id: row.customer_id ?? null,
    customer_message: row.customer_message,
    submitted_metadata: JSON.parse(row.submitted_metadata_json || '{}'),
    submitted_at: row.submitted_at,
    created_at: row.created_at,
  };
}

function mapEvaluationRow(row) {
  return {
    evaluation_id: row.evaluation_id,
    case_id: row.case_id,
    policy_version: row.policy_version,
    extracted_claims: JSON.parse(row.extracted_claims_json || '{}'),
    retrieved_records: JSON.parse(row.retrieved_records_json || '{}'),
    register_statuses: JSON.parse(row.register_statuses_json || '{}'),
    verified_facts: JSON.parse(row.verified_facts_json || '[]'),
    unverified_claims: JSON.parse(row.unverified_claims_json || '[]'),
    contradictions: JSON.parse(row.contradictions_json || '[]'),
    authoritative_conflicts: JSON.parse(row.authoritative_conflicts_json || '[]'),
    missing_fields: JSON.parse(row.missing_fields_json || '[]'),
    decision: row.decision,
    reason_code: row.reason_code,
    evidence_ids: JSON.parse(row.evidence_ids_json || '[]'),
    reviewer_explanation: row.reviewer_explanation,
    explanation_source: row.explanation_source,
    rule_trace: JSON.parse(row.rule_trace_json || '[]'),
    created_at: row.created_at,
  };
}

export function createCaseRepository(db) {
  return {
    async upsertCase(record) {
      const nowIso = new Date().toISOString();
      await db.execute({
        sql: `INSERT OR REPLACE INTO cases
          (case_id, pair_group_id, scenario_type, customer_id, customer_message, submitted_metadata_json, submitted_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          record.case_id,
          record.pair_group_id ?? null,
          record.scenario_type ?? null,
          record.customer_id ?? null,
          record.customer_message,
          JSON.stringify(record.submitted_metadata || {}),
          record.submitted_at || nowIso.slice(0, 10),
          record.created_at || nowIso,
        ],
      });
    },

    async saveEvaluation(evalRecord) {
      const nowIso = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO evaluations
          (evaluation_id, case_id, policy_version, extracted_claims_json, retrieved_records_json, register_statuses_json,
           verified_facts_json, unverified_claims_json, contradictions_json, authoritative_conflicts_json, missing_fields_json,
           decision, reason_code, evidence_ids_json, reviewer_explanation, explanation_source, rule_trace_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          evalRecord.evaluation_id,
          evalRecord.case_id,
          evalRecord.policy_version,
          JSON.stringify(evalRecord.extracted_claims || {}),
          JSON.stringify(evalRecord.retrieved_records || {}),
          JSON.stringify(evalRecord.register_statuses || {}),
          JSON.stringify(evalRecord.verified_facts || []),
          JSON.stringify(evalRecord.unverified_claims || []),
          JSON.stringify(evalRecord.contradictions || []),
          JSON.stringify(evalRecord.authoritative_conflicts || []),
          JSON.stringify(evalRecord.missing_fields || []),
          evalRecord.decision,
          evalRecord.reason_code,
          JSON.stringify(evalRecord.evidence_ids || []),
          evalRecord.reviewer_explanation,
          evalRecord.explanation_source,
          JSON.stringify(evalRecord.rule_trace || []),
          evalRecord.created_at || nowIso,
        ],
      });
    },

    async listCases({ decision, pairGroupId } = {}) {
      const res = await db.execute(
        'SELECT * FROM cases ORDER BY case_id ASC'
      );
      const evalRes = await db.execute(
        'SELECT * FROM evaluations ORDER BY created_at DESC, rowid DESC'
      );

      const latestEvalByCase = new Map();
      for (const row of evalRes.rows) {
        if (!latestEvalByCase.has(row.case_id)) {
          latestEvalByCase.set(row.case_id, mapEvaluationRow(row));
        }
      }

      let combined = res.rows.map((row) => ({
        ...mapCaseRow(row),
        latest_evaluation: latestEvalByCase.get(row.case_id) || null,
      }));

      if (decision) {
        combined = combined.filter(
          (c) => c.latest_evaluation && c.latest_evaluation.decision === decision
        );
      }
      if (pairGroupId) {
        combined = combined.filter((c) => c.pair_group_id === pairGroupId);
      }
      return combined;
    },

    async getCaseWithLatestEvaluation(caseId) {
      const res = await db.execute({
        sql: 'SELECT * FROM cases WHERE case_id = ?',
        args: [caseId],
      });
      if (res.rows.length === 0) return null;

      const evalRes = await db.execute({
        sql: 'SELECT * FROM evaluations WHERE case_id = ? ORDER BY created_at DESC, rowid DESC',
        args: [caseId],
      });

      return {
        ...mapCaseRow(res.rows[0]),
        latest_evaluation:
          evalRes.rows.length > 0 ? mapEvaluationRow(evalRes.rows[0]) : null,
        evaluation_history: evalRes.rows.map(mapEvaluationRow),
      };
    },
  };
}
