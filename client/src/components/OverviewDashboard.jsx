import React from 'react';
import DecisionBadge from './DecisionBadge.jsx';
import { PlusIcon } from './Icons.jsx';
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
      <section className="band-error" role="alert">
        <h2 className="heading-serif">Unable to reach TrustDesk backend</h2>
        <p className="muted">{loadError}</p>
        <button type="button" className="btn btn--primary" onClick={onRetry}>
          Retry Connection
        </button>
      </section>
    );
  }

  if (isLoading && cases.length === 0) {
    return (
      <div className="ws-bands" aria-busy="true" aria-label="Loading workspace">
        <div className="ws-band ws-brief">
          <div className="skeleton skeleton--lg" />
          <div className="skeleton skeleton--sm" />
        </div>
        <div className="ws-split-band">
          <div className="stack">
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
          </div>
          <div className="stack">
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
          </div>
        </div>
      </div>
    );
  }

  const attentionCases = cases
    .filter((c) => {
      const d = c.latest_evaluation?.decision;
      return !d || d === 'escalate' || d === 'request_info';
    })
    .sort((a, b) => {
      const rank = (c) => {
        const d = c.latest_evaluation?.decision;
        if (d === 'escalate') return 0;
        if (d === 'request_info') return 1;
        return 2;
      };
      return rank(a) - rank(b) || a.case_id.localeCompare(b.case_id);
    })
    .slice(0, 7);

  const recentEvaluated = cases
    .filter((c) => c.latest_evaluation)
    .sort((a, b) =>
      (b.latest_evaluation?.created_at || '').localeCompare(
        a.latest_evaluation?.created_at || ''
      )
    )
    .slice(0, 7);

  const policyCount = records?.policies?.length ?? health?.policies_loaded ?? 0;
  const txnCount = records?.transactions?.length ?? 0;
  const approvalCount = records?.approvals?.length ?? 0;
  const approvalRegStatus = records?.register_statuses?.approvals?.status || 'unknown';
  const evaluatedTotal =
    summaryCounts.approve +
    summaryCounts.reject +
    summaryCounts.request_info +
    summaryCounts.escalate;

  return (
    <div className="ws-bands">
      {/* BAND 1: Editorial Desk Brief + Prominent Start Action (full-width, ruled) */}
      <section className="ws-band ws-brief" aria-label="TrustDesk workspace brief">
        <div className="ws-brief__left">
          <p className="kicker">Evidence-First Review Desk</p>
          <h1 className="ws-brief__headline">
            Separate customer claims from verified policy facts.
          </h1>
          <p className="ws-brief__lead">
            Submit a complaint into the full-width intake workspace, reconcile every claim
            against authoritative records, and explore counterfactual outcomes without altering
            saved verdicts.
          </p>
        </div>

        <div className="ws-brief__right">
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
            className="text-link"
            onClick={() => onFilterInvestigations('all')}
          >
            Browse all {summaryCounts.total} investigations →
          </button>
        </div>
      </section>

      {/* BAND 2: Asymmetric Two-Column Ruled Registers (62% / 38% — zero card boxes) */}
      <div className="ws-split-band">
        {/* Left: Needs Attention Register */}
        <section className="ws-column" aria-label="Investigations needing attention">
          <div className="section-rule-head">
            <div>
              <p className="kicker kicker--terracotta">Priority Queue</p>
              <h2 className="heading-serif">Needs Attention</h2>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => onFilterInvestigations('pending')}
            >
              {summaryCounts.pending} pending · View queue →
            </button>
          </div>

          {attentionCases.length === 0 ? (
            <p className="muted empty-note ws-empty">
              All investigations are resolved. Start a new investigation to evaluate another request.
            </p>
          ) : (
            <ol className="index-list">
              {attentionCases.map((c, i) => {
                const ev = c.latest_evaluation;
                const stateClass = !ev ? 'pending' : ev.decision;
                const statusText = !ev
                  ? 'Awaiting review'
                  : ev.decision === 'escalate'
                  ? 'Escalated'
                  : 'Info requested';

                return (
                  <li key={c.case_id} className="index-list__item">
                    <button
                      type="button"
                      className={`index-row index-row--${stateClass}`}
                      onClick={() => onOpenCase(c.case_id)}
                    >
                      <span className="index-row__num mono">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <div className="index-row__body">
                        <div className="index-row__top">
                          <code className="index-row__id mono">{c.case_id}</code>
                          <span className={`state-pill state-pill--${stateClass}`}>
                            {statusText}
                          </span>
                          {ev?.reason_code && (
                            <span className="index-row__reason mono">{ev.reason_code}</span>
                          )}
                        </div>
                        <p className="index-row__msg">{c.customer_message}</p>
                      </div>
                      <span className="index-row__cta">
                        {ev ? 'Inspect →' : 'Open →'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Right: Recent Evaluated Decisions Ledger */}
        <section className="ws-column ws-column--rail" aria-label="Recent decisions">
          <div className="section-rule-head">
            <div>
              <p className="kicker">Activity Ledger</p>
              <h2 className="heading-serif">Recent Decisions</h2>
            </div>
            <span className="mono section-count">{evaluatedTotal} evaluated</span>
          </div>

          {recentEvaluated.length === 0 ? (
            <p className="muted empty-note ws-empty">No completed decisions recorded yet.</p>
          ) : (
            <ul className="ledger-compact">
              {recentEvaluated.map((c) => {
                const ev = c.latest_evaluation;
                const ts = formatDecisionTimestamp(ev.created_at);
                return (
                  <li key={c.case_id}>
                    <button
                      type="button"
                      className="ledger-compact__row"
                      onClick={() => onOpenCase(c.case_id)}
                    >
                      <div className="ledger-compact__top">
                        <code className="mono">{c.case_id}</code>
                        <DecisionBadge decision={ev.decision} size="sm" />
                      </div>
                      <div className="ledger-compact__bottom">
                        <span className="mono muted">{ev.reason_code}</span>
                        <span className="mono muted">{ts || c.submitted_at || '—'}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* BAND 3: Slim Horizontal Authoritative Sources & Engine Strip */}
      <section className="ws-library-strip" aria-label="Authoritative evidence sources and status">
        <div className="ws-library-strip__items">
          <div className="strip-stat">
            <span className="strip-stat__label">Policies</span>
            <span className="strip-stat__val mono">{policyCount}</span>
          </div>
          <div className="strip-stat__sep" aria-hidden="true" />
          <div className="strip-stat">
            <span className="strip-stat__label">Transactions</span>
            <span className="strip-stat__val mono">{txnCount}</span>
          </div>
          <div className="strip-stat__sep" aria-hidden="true" />
          <div className="strip-stat">
            <span className="strip-stat__label">Approvals</span>
            <span className="strip-stat__val mono">{approvalCount}</span>
          </div>
          <div className="strip-stat__sep" aria-hidden="true" />
          <div className="strip-stat">
            <span className="strip-stat__label">Approval Register</span>
            <span className="strip-stat__val mono">{approvalRegStatus}</span>
          </div>
          <div className="strip-stat__sep" aria-hidden="true" />
          <div className="strip-stat">
            <span className="strip-stat__label">Decision Authority</span>
            <span className="strip-stat__val mono">Deterministic</span>
          </div>
        </div>

        <button
          type="button"
          className="text-link"
          onClick={() => onNavigate('library')}
        >
          Open Evidence Library →
        </button>
      </section>
    </div>
  );
}
