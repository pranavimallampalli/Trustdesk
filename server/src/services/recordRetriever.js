import { createPolicyRepository } from '../repositories/policyRepository.js';
import { createTransactionRepository } from '../repositories/transactionRepository.js';
import { createApprovalRepository } from '../repositories/approvalRepository.js';
import { REGISTER_STATUSES } from '../config/contract.js';

/**
 * Stage 2: Deterministic multi-table record and policy retriever.
 * Never drops conflicting records and never conflates register unavailability
 * with an empty approval lookup.
 */
export function createRecordRetriever(db) {
  const policyRepo = createPolicyRepository(db);
  const transactionRepo = createTransactionRepository(db);
  const approvalRepo = createApprovalRepository(db);

  return {
    async retrieve({
      entityRefs = [],
      approvalIds = [],
      customerId = null,
      registerOverrides = null,
    } = {}) {
      const policies = await policyRepo.listActivePolicies();

      const uniqueRefs = Array.from(
        new Set(entityRefs.map((r) => String(r).trim()).filter(Boolean))
      );
      const uniqueApprovalIds = Array.from(
        new Set(approvalIds.map((a) => String(a).trim()).filter(Boolean))
      );

      // Fetch ALL matching transactions across referenced entity IDs
      const txnMap = new Map();
      let txnRegisterStatus = REGISTER_STATUSES.AVAILABLE;
      let txnRegisterReason = 'OK';

      try {
        for (const ref of uniqueRefs) {
          const rows = await transactionRepo.findByEntityRef(ref);
          for (const row of rows) {
            txnMap.set(row.record_id, row);
          }
        }
        // Only fall back to customer-wide lookup if zero entity refs were provided
        // AND caller explicitly wants context (we still preserve missing order_id elsewhere).
        if (uniqueRefs.length === 0 && customerId) {
          const rows = await transactionRepo.findByCustomerId(customerId);
          for (const row of rows) {
            txnMap.set(row.record_id, row);
          }
        }
      } catch (err) {
        txnRegisterStatus = REGISTER_STATUSES.UNAVAILABLE;
        txnRegisterReason = `Transaction lookup failed: ${err.message}`;
      }

      // Fetch ALL matching approvals across entity refs & explicit approval IDs
      const approvalOverride = registerOverrides?.approvals ?? null;
      let approvalRegisterStatus = REGISTER_STATUSES.AVAILABLE;
      let approvalRegisterReason = 'OK';
      const approvalMap = new Map();

      if (approvalOverride === REGISTER_STATUSES.UNAVAILABLE) {
        approvalRegisterStatus = REGISTER_STATUSES.UNAVAILABLE;
        approvalRegisterReason = 'Per-case register override (unavailable)';
      } else if (uniqueRefs.length === 0 && uniqueApprovalIds.length === 0) {
        const reg = await approvalRepo.getRegisterStatus('approvals', approvalOverride);
        approvalRegisterStatus = reg.status;
        approvalRegisterReason = reg.reason;
      } else {
        const targets = uniqueRefs.length > 0 ? uniqueRefs : [null];
        for (const ref of targets) {
          const result = await approvalRepo.lookupApprovals({
            entityRef: ref,
            approvalIds: uniqueApprovalIds,
            overrideStatus: approvalOverride,
          });
          if (result.register_status === REGISTER_STATUSES.UNAVAILABLE) {
            approvalRegisterStatus = REGISTER_STATUSES.UNAVAILABLE;
            approvalRegisterReason = result.reason;
            break;
          }
          approvalRegisterReason = result.reason;
          for (const rec of result.records) {
            approvalMap.set(rec.approval_id, rec);
          }
        }
      }

      const transactions = Array.from(txnMap.values()).sort((a, b) =>
        a.record_id.localeCompare(b.record_id)
      );
      const approvals = Array.from(approvalMap.values()).sort((a, b) =>
        a.approval_id.localeCompare(b.approval_id)
      );

      return {
        policies,
        transactions,
        approvals,
        register_statuses: {
          transactions: {
            status: txnRegisterStatus,
            reason: txnRegisterReason,
          },
          approvals: {
            status: approvalRegisterStatus,
            reason: approvalRegisterReason,
          },
        },
      };
    },
  };
}
