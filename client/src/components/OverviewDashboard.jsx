import React from 'react';
import DecisionBadge from './DecisionBadge.jsx';

const OUTCOME_META = [
  { key: 'approve', label: 'Approve', colorClass: 'dist--approve' },
  { key: 'reject', label: 'Reject', colorClass: 'dist--reject' },
  { key: 'request_info', label: 'Request Info', colorClass: 'dist--request_info' },
  { key: 'escalate', label: 'Escalate', colorClass: 'dist--escalate' },
];

export default function OverviewDashboard({
  cases,
  pairedGroups,
  summaryCounts,
  health,
  isLoading,
  loadError,
  onRetry,
  onNavigate,
  onFilterQueue,
  onOpenCase,
}) {
  if (loadError && cases.length === 0) {
    return (
      <section className="card state-card state-card--error" role="alert">
        <h2>Unable to load dashboard data</h2>
        <p className="muted small">{loadError}</p>
        <div>
          <button type="button" className="btn btn--primary btn--sm" onClick={onRetry}>
            Retry Connection
          </button>
        </div>
      </section>
    );
  }

  if (isLoading && cases.length === 0) {
    return (
      <div className="stack" aria-busy="true" aria-label="Loading dashboard">
        <div className="kpi-grid-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="kpi-card">
              <div className="skeleton skeleton--xs" />
              <div className="skeleton skeleton--lg" />
              <div className="skeleton skeleton--sm" />
            </div>
          ))}
        </div>
        <div className="card">
          <div className="skeleton skeleton--sm" />
          <div className="skeleton skeleton--bar" />
        </div>
        <div className="overview-grid">
          <div className="card">
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
          </div>
          <div className="card">
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
          </div>
        </div>
      </div>
    );
  }

  const evaluatedTotal =
    summaryCounts.approve +
    summaryCounts.reject +
    summaryCounts.request_info +
    summaryCounts.escalate;

  const recentCases = cases
    .slice()
    .sort((a, b) => {
      const aTime = a.latest_evaluation?.created_at || a.created_at || '';
      const bTime = b.latest_evaluation?.created_at || b.created_at || '';
      return bTime.localeCompare(aTime);
    })
    .slice(0, 6);

  const pct = (n) => (evaluatedTotal > 0 ? Math.round((n / evaluatedTotal) * 100) : 0);

  return (
    <div className="stack">
      {/* 4 Meaningful Decision KPIs */}
      <section className="kpi-grid-4" aria-label="Decision outcomes summary">
        {OUTCOME_META.map((item) => {
          const value = summaryCounts[item.key] || 0;
          const share = pct(value);
          return (
            <button
              key={item.key}
              type="button"
              className={`kpi-card kpi-card--interactive kpi-card--${item.key}`}
              onClick={() => onFilterQueue(item.key)}
            >
              <div className="kpi-card__top">
                <span className="kpi-card__label">{item.label}</span>
                <span className="kpi-card__share">{share}%</span>
              </div>
              <strong className="kpi-card__value">{value}</strong>
              <span className="kpi-card__hint">
                {value === 1 ? '1 evaluated case' : `${value} evaluated cases`}
              </span>
            </button>
          );
        })}
      </section>

      {/* Proportional Decision Distribution Strip */}
      <section className="card dist-card" aria-label="Decision distribution">
        <div className="dist-card__head">
          <div>
            <h2>Decision Distribution</h2>
            <p className="muted small">
              {evaluatedTotal} of {summaryCounts.total} total requests evaluated
              {summaryCounts.pending > 0 ? ` · ${summaryCounts.pending} awaiting evaluation` : ''}
            </p>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => onFilterQueue('all')}
          >
            Open Case Queue
          </button>
        </div>

        <div
          className="dist-bar"
          role="img"
          aria-label={`Evaluated breakdown: ${summaryCounts.approve} approve, ${summaryCounts.reject} reject, ${summaryCounts.request_info} request info, ${summaryCounts.escalate} escalate`}
        >
          {evaluatedTotal === 0 ? (
            <div className="dist-bar__empty" />
          ) : (
            OUTCOME_META.map((item) => {
              const value = summaryCounts[item.key] || 0;
              if (value === 0) return null;
              return (
                <div
                  key={item.key}
                  className={`dist-bar__seg ${item.colorClass}`}
                  style={{ width: `${(value / evaluatedTotal) * 100}%` }}
                  title={`${item.label}: ${value} (${pct(value)}%)`}
                />
              );
            })
          )}
        </div>

        <div className="dist-legend">
          {OUTCOME_META.map((item) => (
            <div key={item.key} className="dist-legend__item">
              <span className={`dist-legend__dot ${item.colorClass}`} aria-hidden="true" />
              <span>{item.label}</span>
              <code className="mono">{summaryCounts[item.key] || 0}</code>
            </div>
          ))}
          {summaryCounts.pending > 0 && (
            <div className="dist-legend__item">
              <span className="dist-legend__dot dist--pending" aria-hidden="true" />
              <span>Pending</span>
              <code className="mono">{summaryCounts.pending}</code>
            </div>
          )}
        </div>
      </section>

      {/* Lower Two-Column Band */}
      <div className="overview-grid">
        {/* Recent Activity */}
        <section className="card">
          <div className="card__header">
            <div>
              <h2>Recent Activity</h2>
              <p className="muted small">
                Inspect completed verdicts or open pending requests in the workbench.
              </p>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => onNavigate('cases')}
            >
              View All
            </button>
          </div>

          {recentCases.length === 0 ? (
            <div className="state-empty">
              <p className="state-empty__title">No cases in workspace yet</p>
              <p className="muted small">Submit a customer request to create your first decision dossier.</p>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => onNavigate('review')}
              >
                Open Evaluate Workbench
              </button>
            </div>
          ) : (
            <div className="activity-list">
              {recentCases.map((c) => {
                const ev = c.latest_evaluation;
                return (
                  <button
                    key={c.case_id}
                    type="button"
                    className="activity-row"
                    onClick={() => onOpenCase(c.case_id)}
                  >
                    <div className="activity-row__main">
                      <div className="activity-row__top">
                        <code className="activity-row__id">{c.case_id}</code>
                        <DecisionBadge decision={ev?.decision} size="sm" />
                        {ev?.reason_code && (
                          <code className="mini-code">{ev.reason_code}</code>
                        )}
                      </div>
                      <p className="activity-row__msg">{c.customer_message}</p>
                    </div>
                    <span className="activity-row__action">
                      {ev ? 'Inspect →' : 'Open →'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: Paired Challenge + System Integrity */}
        <div className="stack">
          <section className="card">
            <div className="card__header">
              <div>
                <h2>Paired Deception Cases</h2>
                <p className="muted small">
                  Similar customer narratives verified against contrasting backend evidence.
                </p>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => onNavigate('pairs')}
              >
                Compare
              </button>
            </div>

            {pairedGroups.length === 0 ? (
              <p className="muted small empty-note">No paired groups loaded.</p>
            ) : (
              <div className="pair-summary-list">
                {pairedGroups.map(([groupId, items]) => (
                  <button
                    key={groupId}
                    type="button"
                    className="pair-summary-item"
                    onClick={() => onNavigate('pairs')}
                  >
                    <div>
                      <code className="activity-row__id">{groupId}</code>
                      <p className="muted small">{items.length} linked cases</p>
                    </div>
                    <div className="pill-row">
                      {items.map((item) => (
                        <DecisionBadge
                          key={item.case_id}
                          decision={item.latest_evaluation?.decision}
                          size="sm"
                        />
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="card integrity-card">
            <div className="panel-heading">
              <h3>Guardrails &amp; System Health</h3>
              <span className={`status-tag ${health?.status === 'ok' ? 'status-tag--verified' : 'status-tag--unverified'}`}>
                {health?.status === 'ok' ? 'Operational' : 'Check Status'}
              </span>
            </div>
            <dl className="integrity-list">
              <div>
                <dt>Database</dt>
                <dd>{health?.db || 'connecting'}</dd>
              </div>
              <div>
                <dt>Active Policies</dt>
                <dd>{health?.policies_loaded ?? '—'}</dd>
              </div>
              <div>
                <dt>Claim Extractor</dt>
                <dd>{health?.llm_provider || '—'}</dd>
              </div>
              <div>
                <dt>Decision Authority</dt>
                <dd>Deterministic engine</dd>
              </div>
            </dl>
            <p className="muted small">
              Customer statements remain unverified until corroborated by official policy and record IDs.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
