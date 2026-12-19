import { REGISTER_STATUSES } from '../config/contract.js';

function mapApprovalRow(row) {
  return {
    approval_id: row.approval_id,
    entity_ref: row.entity_ref,
    customer_id: row.customer_id,
    approved_by: row.approved_by,
    action_type: row.action_type,
    max_amount: Number(row.max_amount),
    currency: row.currency,
    status: row.status,
    issued_at: row.issued_at,
    expires_at: row.expires_at ?? null,
    source_system: row.source_system,
    notes: row.notes || '',
  };
}

/**
 * Official approval/exception register repository.
 * NEVER uses LIMIT 1 so conflicting approval records always surface.
 * Explicitly separates register availability ("available" vs "unavailable")
 * from empty query results.
 */
export function createApprovalRepository(db) {
  async function getRegisterStatus(registerName = 'approvals', overrideStatus = null) {
    if (
      overrideStatus === REGISTER_STATUSES.UNAVAILABLE ||
      overrideStatus === REGISTER_STATUSES.AVAILABLE
    ) {
      return {
        register_name: registerName,
        status: overrideStatus,
        reason: `Per-case register override (${overrideStatus})`,
      };
    }

    try {
      const res = await db.execute({
        sql: 'SELECT * FROM register_status WHERE register_name = ?',
        args: [registerName],
      });
      if (res.rows.length === 0) {
        return {
          register_name: registerName,
          status: REGISTER_STATUSES.UNAVAILABLE,
          reason: 'No register_status entry configured for approvals register',
        };
      }
      const row = res.rows[0];
      return {
        register_name: row.register_name,
        status:
          row.status === REGISTER_STATUSES.AVAILABLE
            ? REGISTER_STATUSES.AVAILABLE
            : REGISTER_STATUSES.UNAVAILABLE,
        reason: row.reason || '',
      };
    } catch (err) {
      return {
        register_name: registerName,
        status: REGISTER_STATUSES.UNAVAILABLE,
        reason: `Register status lookup failed: ${err.message}`,
      };
    }
  }

  return {
    getRegisterStatus,

    async lookupApprovals({ entityRef, approvalIds = [], overrideStatus = null }) {
      const register = await getRegisterStatus('approvals', overrideStatus);
      if (register.status === REGISTER_STATUSES.UNAVAILABLE) {
        return {
          register_status: REGISTER_STATUSES.UNAVAILABLE,
          reason: register.reason,
          records: [],
        };
      }

      try {
        const byId = new Map();

        if (entityRef) {
          const res = await db.execute({
            sql: 'SELECT * FROM approvals WHERE UPPER(entity_ref) = UPPER(?) ORDER BY approval_id ASC',
            args: [String(entityRef).trim()],
          });
          for (const row of res.rows) {
            byId.set(row.approval_id, mapApprovalRow(row));
          }
        }

        for (const aid of approvalIds) {
          if (!aid) continue;
          const res = await db.execute({
            sql: 'SELECT * FROM approvals WHERE UPPER(approval_id) = UPPER(?) ORDER BY approval_id ASC',
            args: [String(aid).trim()],
          });
          for (const row of res.rows) {
            byId.set(row.approval_id, mapApprovalRow(row));
          }
        }

        return {
          register_status: REGISTER_STATUSES.AVAILABLE,
          reason: register.reason,
          records: Array.from(byId.values()).sort((a, b) =>
            a.approval_id.localeCompare(b.approval_id)
          ),
        };
      } catch (err) {
        // Never treat a failed authoritative lookup as "no matching record found"
        return {
          register_status: REGISTER_STATUSES.UNAVAILABLE,
          reason: `Approval register query failed: ${err.message}`,
          records: [],
        };
      }
    },

    async listAll() {
      const res = await db.execute('SELECT * FROM approvals ORDER BY approval_id ASC');
      return res.rows.map(mapApprovalRow);
    },
  };
}
