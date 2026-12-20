import React from 'react';
import DecisionBadge from './DecisionBadge.jsx';
import { PlusIcon, RecordsIcon } from './Icons.jsx';
import { formatDecisionTimestamp } from '../utils/format.js';

export default function OverviewDashboard({
  cases,
  records,
  summaryCounts,
  health,
  isLoading,
  loadError,
  onRetry,
  onStartInvestigation,
  onNavigate,
  onOpenCase,
  onFilterInvestigations,
}) {
  if (loadError && cases.length === 0) {
    return (
      <section className="panel panel--error" role="alert">
        <h2 className="panel__title-serif">Unable to reach TrustDesk backend</h2>
        <p className="muted">{loadError}</p>
        <div>
          <button type="button" className="btn btn--primary" onClick={onRetry}>
            Retry Connection
          </button>
        </div>
      </section>
    );
  }

  if (isLoading && cases.length === 0) {
    return (
      <div className="stack-lg" aria-busy="true" aria-label="Loading workspace">
        <div className="ws-welcome-skeleton">
          <div className="skeleton skeleton--lg" />
          <div className="skeleton skeleton--sm" />
        </div>
        <div className="ws-grid">
          <div className="panel">
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
          </div>
          <div className="panel">
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
          </div>
        </div>
      </div>
    );
  }

  const recentCases = cases
    .slice()
    .sort((a, b) => {
      const aTime = a.latest_evaluation?.created_at || a.created_at || '';
      const bTime = b.latest_evaluation?.created_at || b.created_at || '';
      return bTime.localeCompare(aTime) || a.case_id.localeCompare(b.case_id);
    })
    .slice(0, 8);

  const unresolvedCases = cases
    .filter((c) => {
      const d = c.latest_evaluation?.decision;
      return !d || d === 'request_info' || d === 'escalate';
    })
    .sort((a, b) => {
      // Pending first, then escalate, then request_info
      const rank = (c) => {
        const d = c.latest_evaluation?.decision;
        if (!d) return 0;
        if (d === 'escalate') return 1;
        return 2;
      };
      return rank(a) - rank(b) || a.case_id.localeCompare(b.case_id);
    })
    .slice(0, 6);

  const policyCount = records?.policies?.length ?? health?.policies_loaded ?? 0;
  const txnCount = records?.transactions?.length ?? 0;
  const approvalCount = records?.approvals?.length ?? 0;
  const approvalRegStatus = records?.register_statuses?.approvals?.status || 'unknown';

  return (
    <div className="workspace-page">
      {/* Structured Welcome & Primary Action Band (flat, calm, editorial) */}
      <section className="ws-intro" aria-label="Workspace introduction">
        <div className="ws-intro__main">
          <p className="kicker">Decision-Support Workbench</p>
          <h2 className="ws-intro__title">
            Evidence-backed review for customer support requests.
          </h2>
          <p className="ws-intro__copy">
            Customer statements are treated strictly as unverified claims until checked against
            official policies, transaction records, and the manager approval register.
          </p>
        </div>

        <div className="ws-intro__actions">
          <button
            type="button"
            className="btn btn--primary btn--lg"
            onClick={onStartInvestigation}
          >
            <PlusIcon width={16} height={16} />
            <span>Start Investigation</span>
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => onNavigate('investigations')}
          >
            Open Register ({summaryCounts.total})
          </button>
        </div>
      </section>

      {/* Main Two-Column Asymmetric Workspace Layout */}
      <div className="ws-grid">
        {/* Left: Structured Recent Investigations Register */}
        <section className="panel" aria-label="Recent investigations">
          <div className="panel__head">
            <div>
              <p className="kicker">Active Register</p>
              <h2 className="panel__title-serif">Recent Investigations</h2>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => onFilterInvestigations('all')}
            >
              View all ({summaryCounts.total})
            </button>
          </div>

          {recentCases.length === 0 ? (
            <div className="empty-block">
              <p className="empty-block__title">No investigations recorded yet</p>
              <p className="muted">
                Launch your first investigation to extract claims, verify records, and generate a
                deterministic decision dossier.
              </p>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={onStartInvestigation}
              >
                Start Investigation
              </button>
            </div>
          ) : (
            <div className="register-wrap">
              <table className="register-table">
                <thead>
                  <tr>
                    <th>Case ID</th>
                    <th>Statement</th>
                    <th>Status</th>
                    <th>Last Activity</th>
                    <th className="col-action">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recentCases.map((c) => {
                    const ev = c.latest_evaluation;
                    const ts = formatDecisionTimestamp(ev?.created_at || c.created_at);
                    return (
                      <tr key={c.case_id} onClick={() => onOpenCase(c.case_id)}>
                        <td className="cell-id">
                          <code className="mono">{c.case_id}</code>
                          {c.customer_id && (
                            <span className="cell-sub mono">{c.customer_id}</span>
                          )}
                        </td>
                        <td className="cell-msg">
                          <span>{c.customer_message}</span>
                        </td>
                        <td className="cell-status">
                          <DecisionBadge decision={ev?.decision} size="sm" />
                        </td>
                        <td className="cell-time mono">{ts || c.submitted_at || '—'}</td>
                        <td className="col-action">
                          <button
                            type="button"
                            className="link-action"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenCase(c.case_id);
                            }}
                          >
                            {ev ? 'Open →' : 'Review →'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Rail: Pending / Unresolved Queue + Compact Library & Status */}
        <div className="ws-rail">
          <section className="panel" aria-label="Pending and unresolved investigations">
            <div className="panel__head">
              <div>
                <p className="kicker kicker--terracotta">Needs Attention</p>
                <h2 className="panel__title-serif">Unresolved Cases</h2>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => onFilterInvestigations('pending')}
              >
                Pending ({summaryCounts.pending})
              </button>
            </div>

            {unresolvedCases.length === 0 ? (
              <p className="muted empty-note">No pending, escalated, or incomplete cases.</p>
            ) : (
              <ul className="unresolved-list">
                {unresolvedCases.map((c) => {
                  const ev = c.latest_evaluation;
                  const stateLabel = !ev
                    ? 'Awaiting evaluation'
                    : ev.decision === 'escalate'
                    ? 'Escalated'
                    : 'Info requested';
                  return (
                    <li key={c.case_id}>
                      <button
                        type="button"
                        className="unresolved-item"
                        onClick={() => onOpenCase(c.case_id)}
                      >
                        <div className="unresolved-item__top">
                          <code className="mono">{c.case_id}</code>
                          <span
                            className={`state-pill state-pill--${
                              ev?.decision || 'pending'
                            }`}
                          >
                            {stateLabel}
                          </span>
                        </div>
                        <p className="unresolved-item__msg">{c.customer_message}</p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="panel panel--muted" aria-label="Evidence library and system status">
            <div className="panel__head">
              <div>
                <p className="kicker">Authoritative Sources</p>
                <h3 className="panel__subtitle-serif">Evidence Library</h3>
              </div>
              <RecordsIcon width={16} height={16} className="muted-icon" />
            </div>

            <dl className="compact-facts">
              <div>
                <dt>Official Policies</dt>
                <dd className="mono">{policyCount}</dd>
              </div>
              <div>
                <dt>Transactions</dt>
                <dd className="mono">{txnCount}</dd>
              </div>
              <div>
                <dt>Approvals</dt>
                <dd className="mono">{approvalCount}</dd>
              </div>
              <div>
                <dt>Approval Register</dt>
                <dd className="mono">{approvalRegStatus}</dd>
              </div>
            </dl>

            <div className="panel__divider" />

            <dl className="compact-facts">
              <div>
                <dt>Evaluated</dt>
                <dd className="mono">
                  {summaryCounts.approve +
                    summaryCounts.reject +
                    summaryCounts.request_info +
                    summaryCounts.escalate}
                </dd>
              </div>
              <div>
                <dt>Pending</dt>
                <dd className="mono">{summaryCounts.pending}</dd>
              </div>
            </dl>

            <button
              type="button"
              className="btn btn--secondary btn--sm btn--full"
              onClick={() => onNavigate('library')}
            >
              Browse Evidence Library
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
