import React from 'react';
import DecisionBadge from './DecisionBadge.jsx';

const OUTCOME_META = [
  { key: 'approve', label: 'Approve', stroke: '#2d936c', barClass: 'dist--approve' },
  { key: 'reject', label: 'Reject', stroke: '#c14b4b', barClass: 'dist--reject' },
  { key: 'request_info', label: 'Request Info', stroke: '#c78c28', barClass: 'dist--request_info' },
  { key: 'escalate', label: 'Escalate', stroke: '#7c62b5', barClass: 'dist--escalate' },
];

/** Clean inline SVG Donut Ring Gauge — zero charting dependency */
function OutcomeDonut({ counts, total }) {
  const size = 152;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="donut-wrap" role="img" aria-label={`Decision distribution across ${total} evaluated cases`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="donut-svg">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.1)"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          OUTCOME_META.map((item) => {
            const val = counts[item.key] || 0;
            if (val === 0) return null;
            const segLen = (val / total) * circumference;
            const gap = total > val ? 3 : 0;
            const dash = Math.max(2, segLen - gap);
            const dashArray = `${dash} ${circumference - dash}`;
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += segLen;
            return (
              <circle
                key={item.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={item.stroke}
                strokeWidth={strokeWidth}
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                className="donut-seg"
              />
            );
          })}
      </svg>
      <div className="donut-center">
        <span className="donut-center__num">{total}</span>
        <span className="donut-center__lbl">Evaluated</span>
      </div>
    </div>
  );
}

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
      <section className="card state-card--error" role="alert">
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
        <div className="masthead-skeleton">
          <div className="skeleton skeleton--lg" />
          <div className="skeleton skeleton--sm" />
        </div>
        <div className="kpi-grid-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="kpi-card">
              <div className="skeleton skeleton--xs" />
              <div className="skeleton skeleton--lg" />
            </div>
          ))}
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

  const coveragePct =
    summaryCounts.total > 0
      ? Math.round((evaluatedTotal / summaryCounts.total) * 100)
      : 0;

  const exceptionRate =
    evaluatedTotal > 0
      ? Math.round(((summaryCounts.reject + summaryCounts.escalate) / evaluatedTotal) * 100)
      : 0;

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
    <div className="stack-lg">
      {/* Executive Navy Masthead with Antique-Gold Rule & SVG Outcome Ring */}
      <section className="exec-masthead" aria-label="Executive evaluation summary">
        <div className="exec-masthead__left">
          <div className="exec-kicker">
            <span className="gold-rule" aria-hidden="true" />
            <span>Trust &amp; Compliance Briefing</span>
          </div>
          <h2 className="exec-headline">
            Policy-grounded verdicts, separated cleanly from customer claims.
          </h2>
          <p className="exec-subcopy">
            Every request passes through untrusted claim extraction, full multi-record retrieval,
            and a deterministic precedence engine before any explanation is written.
          </p>

          <div className="exec-metrics">
            <div className="exec-stat">
              <span className="exec-stat__val">{coveragePct}%</span>
              <span className="exec-stat__lbl">
                Coverage ({evaluatedTotal}/{summaryCounts.total})
              </span>
            </div>
            <div className="exec-stat__divider" aria-hidden="true" />
            <div className="exec-stat">
              <span className="exec-stat__val">{exceptionRate}%</span>
              <span className="exec-stat__lbl">Reject &amp; Escalate Share</span>
            </div>
            <div className="exec-stat__divider" aria-hidden="true" />
            <div className="exec-stat">
              <span className="exec-stat__val">{pairedGroups.length}</span>
              <span className="exec-stat__lbl">Paired Exhibits</span>
            </div>
          </div>

          <div className="exec-actions">
            <button
              type="button"
              className="btn btn--gold"
              onClick={() => onNavigate('review')}
            >
              Open Evaluate Workbench
            </button>
            <button
              type="button"
              className="btn btn--navy-ghost"
              onClick={() => onNavigate('pairs')}
            >
              Inspect Paired Exhibits
            </button>
          </div>
        </div>

        <div className="exec-masthead__right">
          <OutcomeDonut counts={summaryCounts} total={evaluatedTotal} />
          <div className="exec-donut-legend">
            {OUTCOME_META.map((item) => (
              <button
                key={item.key}
                type="button"
                className="exec-legend-btn"
                onClick={() => onFilterQueue(item.key)}
              >
                <span
                  className="exec-legend-swatch"
                  style={{ background: item.stroke }}
                  aria-hidden="true"
                />
                <span className="exec-legend-name">{item.label}</span>
                <span className="exec-legend-num">{summaryCounts[item.key] || 0}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Four Crisp Editorial Decision Ledgers */}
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
              <div className="kpi-meter" aria-hidden="true">
                <div
                  className={`kpi-meter__fill ${item.barClass}`}
                  style={{ width: `${share}%` }}
                />
              </div>
              <span className="kpi-card__hint">
                Filter queue →
              </span>
            </button>
          );
        })}
      </section>

      {/* Lower Asymmetric Editorial Band */}
      <div className="overview-grid">
        {/* Recent Investigation Feed */}
        <section className="card paper-card">
          <div className="card__header">
            <div>
              <p className="eyebrow eyebrow--gold">01 · Investigation Ledger</p>
              <h2>Recent Evaluation Activity</h2>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => onFilterQueue('all')}
            >
              Full Queue ({summaryCounts.total})
            </button>
          </div>

          {recentCases.length === 0 ? (
            <div className="state-empty">
              <p className="state-empty__title">No cases in workspace yet</p>
              <p className="muted small">
                Submit a customer request to generate your first evidence-backed dossier.
              </p>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => onNavigate('review')}
              >
                New Evaluation
              </button>
            </div>
          ) : (
            <div className="activity-list">
              {recentCases.map((c, idx) => {
                const ev = c.latest_evaluation;
                return (
                  <button
                    key={c.case_id}
                    type="button"
                    className={`activity-row activity-row--${ev?.decision || 'pending'}`}
                    onClick={() => onOpenCase(c.case_id)}
                  >
                    <span className="activity-row__idx">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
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
                      {ev ? 'Dossier →' : 'Draft →'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: Paired Exhibits Spotlight + Governance Seal */}
        <div className="stack">
          <section className="card paper-card">
            <div className="card__header">
              <div>
                <p className="eyebrow eyebrow--gold">02 · Deception Exhibits</p>
                <h2>Paired Case Comparisons</h2>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => onNavigate('pairs')}
              >
                Compare
              </button>
            </div>
            <p className="muted small">
              Identical persuasive claims diverge strictly on verified backend records.
            </p>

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
                      <p className="muted small">{items.length} linked exhibits</p>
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

          <section className="card governance-card">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">03 · System Integrity</p>
                <h3>Operational Status</h3>
              </div>
              <span
                className={`status-tag ${
                  health?.status === 'ok' ? 'status-tag--verified' : 'status-tag--unverified'
                }`}
              >
                {health?.status === 'ok' ? 'Operational' : 'Check'}
              </span>
            </div>
            <dl className="integrity-list">
              <div>
                <dt>Storage</dt>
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
                <dt>Authority</dt>
                <dd>Deterministic</dd>
              </div>
            </dl>
            <p className="governance-note">
              The LLM never determines final outcomes or promotes customer claims to fact.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
