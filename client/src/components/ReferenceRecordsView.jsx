import React, { useMemo, useState } from 'react';
import StructuredRecordCard from './StructuredRecordCard.jsx';
import { SearchIcon } from './Icons.jsx';

function detectConflictingOrderRefs(records, fields) {
  const byOrder = new Map();
  for (const r of records || []) {
    const key = String(r.entity_ref || '').toUpperCase();
    if (!key) continue;
    if (!byOrder.has(key)) byOrder.set(key, []);
    byOrder.get(key).push(r);
  }
  const conflicting = new Set();
  for (const [orderRef, group] of byOrder.entries()) {
    if (group.length < 2) continue;
    for (const f of fields) {
      const vals = new Set(group.map((g) => JSON.stringify(g[f] ?? null)));
      if (vals.size > 1) {
        conflicting.add(orderRef);
        break;
      }
    }
  }
  return conflicting;
}

export default function ReferenceRecordsView({ records, isLoading, loadError, onRetry }) {
  const [section, setSection] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const policies = records?.policies || [];
  const transactions = records?.transactions || [];
  const approvals = records?.approvals || [];
  const approvalRegisterStatus = records?.register_statuses?.approvals?.status || 'unknown';

  const conflictingTxnOrders = useMemo(
    () =>
      detectConflictingOrderRefs(transactions, [
        'amount',
        'currency',
        'status',
        'refund_status',
        'category',
        'delivery_date',
      ]),
    [transactions]
  );

  const conflictingApprovalOrders = useMemo(
    () =>
      detectConflictingOrderRefs(approvals, [
        'status',
        'max_amount',
        'currency',
        'action_type',
        'expires_at',
      ]),
    [approvals]
  );

  const matchesSearch = (obj) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return JSON.stringify(obj).toLowerCase().includes(q);
  };

  const filteredPolicies = useMemo(() => {
    if (statusFilter === 'conflicts') return [];
    return policies.filter(matchesSearch);
  }, [policies, search, statusFilter]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (statusFilter === 'conflicts' && !conflictingTxnOrders.has(String(t.entity_ref).toUpperCase())) {
        return false;
      }
      if (statusFilter === 'active' && t.status !== 'delivered') return false;
      return matchesSearch(t);
    });
  }, [transactions, search, statusFilter, conflictingTxnOrders]);

  const filteredApprovals = useMemo(() => {
    return approvals.filter((a) => {
      if (statusFilter === 'conflicts' && !conflictingApprovalOrders.has(String(a.entity_ref).toUpperCase())) {
        return false;
      }
      if (statusFilter === 'active' && a.status !== 'active') return false;
      return matchesSearch(a);
    });
  }, [approvals, search, statusFilter, conflictingApprovalOrders]);

  if (loadError && !records) {
    return (
      <section className="card state-card--error" role="alert">
        <h2>Unable to load reference records</h2>
        <p className="muted small">{loadError}</p>
        <div>
          <button type="button" className="btn btn--primary btn--sm" onClick={onRetry}>
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (isLoading && !records) {
    return (
      <div className="records-grid" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card">
            <div className="skeleton skeleton--sm" />
            <div className="skeleton skeleton--row" />
          </div>
        ))}
      </div>
    );
  }

  const totalConflicts = conflictingTxnOrders.size + conflictingApprovalOrders.size;

  return (
    <div className="stack">
      <section className="panel" aria-label="Evidence Library filters">
        <div className="toolbar">
          <div className="search-field">
            <SearchIcon className="search-field__icon" width={16} height={16} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search policy ID, order ref, category, source system, or rule…"
              aria-label="Search evidence library"
            />
          </div>

          <span
            className={`status-tag ${
              approvalRegisterStatus === 'available'
                ? 'status-tag--verified'
                : 'status-tag--unverified'
            }`}
          >
            Approval Register: {approvalRegisterStatus}
          </span>
        </div>

        <div className="chip-bar-split">
          <div className="chip-bar" role="group" aria-label="Filter record type">
            {[
              { id: 'all', label: 'All', count: policies.length + transactions.length + approvals.length },
              { id: 'policies', label: 'Policies', count: policies.length },
              { id: 'transactions', label: 'Transactions', count: transactions.length },
              { id: 'approvals', label: 'Approvals', count: approvals.length },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`filter-chip ${section === tab.id ? 'is-active' : ''}`}
                aria-pressed={section === tab.id}
                onClick={() => setSection(tab.id)}
              >
                <span>{tab.label}</span>
                <span className="filter-chip__count">{tab.count}</span>
              </button>
            ))}
          </div>

          <div className="chip-bar" role="group" aria-label="Filter record status">
            <button
              type="button"
              className={`filter-chip ${statusFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              All States
            </button>
            <button
              type="button"
              className={`filter-chip ${statusFilter === 'conflicts' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('conflicts')}
            >
              <span>Conflicts</span>
              <span className="filter-chip__count">{totalConflicts}</span>
            </button>
          </div>
        </div>
      </section>

      {(section === 'all' || section === 'policies') && filteredPolicies.length > 0 && (
        <section className="stack-sm">
          <div className="archive-header">
            <span className="archive-header__idx">01</span>
            <h2>Official Policies</h2>
            <span className="archive-header__count">{filteredPolicies.length} documents</span>
          </div>
          <div className="records-grid">
            {filteredPolicies.map((p) => (
              <StructuredRecordCard
                key={p.policy_id}
                record={{ type: 'Policy', id: p.policy_id, data: p }}
              />
            ))}
          </div>
        </section>
      )}

      {(section === 'all' || section === 'transactions') && filteredTransactions.length > 0 && (
        <section className="stack-sm">
          <div className="archive-header">
            <span className="archive-header__idx">02</span>
            <h2>Transaction Ledger</h2>
            <span className="archive-header__count">
              {filteredTransactions.length} records
              {conflictingTxnOrders.size > 0
                ? ` · ${conflictingTxnOrders.size} conflicting`
                : ''}
            </span>
          </div>
          <div className="records-grid">
            {filteredTransactions.map((t) => {
              const isConflict = conflictingTxnOrders.has(String(t.entity_ref).toUpperCase());
              return (
                <div
                  key={t.record_id}
                  className={isConflict ? 'record-wrap record-wrap--conflict' : 'record-wrap'}
                >
                  {isConflict && (
                    <div className="record-flag record-flag--conflict">
                      Conflicting authoritative records for {t.entity_ref}
                    </div>
                  )}
                  <StructuredRecordCard
                    record={{ type: 'Transaction', id: t.record_id, data: t }}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {(section === 'all' || section === 'approvals') && filteredApprovals.length > 0 && (
        <section className="stack-sm">
          <div className="archive-header">
            <span className="archive-header__idx">03</span>
            <h2>Manager Approval Register</h2>
            <span className="archive-header__count">
              {filteredApprovals.length} records
              {conflictingApprovalOrders.size > 0
                ? ` · ${conflictingApprovalOrders.size} conflicting`
                : ''}
            </span>
          </div>
          <div className="records-grid">
            {filteredApprovals.map((a) => {
              const isConflict = conflictingApprovalOrders.has(String(a.entity_ref).toUpperCase());
              return (
                <div
                  key={a.approval_id}
                  className={isConflict ? 'record-wrap record-wrap--conflict' : 'record-wrap'}
                >
                  {isConflict && (
                    <div className="record-flag record-flag--conflict">
                      Conflicting approval records for {a.entity_ref}
                    </div>
                  )}
                  <StructuredRecordCard
                    record={{ type: 'Approval', id: a.approval_id, data: a }}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {filteredPolicies.length === 0 &&
        filteredTransactions.length === 0 &&
        filteredApprovals.length === 0 && (
          <section className="card state-empty">
            <p className="state-empty__title">No matching records</p>
            <p className="muted small">Clear your search or filter to see all authoritative data.</p>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                setSearch('');
                setSection('all');
                setStatusFilter('all');
              }}
            >
              Reset Filters
            </button>
          </section>
        )}
    </div>
  );
}
