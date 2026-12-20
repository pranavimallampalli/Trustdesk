import React, { useMemo, useState } from 'react';
import DecisionBadge from './DecisionBadge.jsx';
import {
  ConflictIcon,
  MissingIcon,
  PlusIcon,
  QueueIcon,
  RecordsIcon,
  SearchIcon,
  ShieldCheckIcon,
} from './Icons.jsx';
import { formatDecisionTimestamp } from '../utils/format.js';

const REGISTER_TABS = [
  { key: 'unresolved', label: 'Needs Action' },
  { key: 'pending', label: 'Pending' },
  { key: 'escalate', label: 'Escalated' },
  { key: 'request_info', label: 'Info Req.' },
  { key: 'all', label: 'All Cases' },
];

function formatScenarioLabel(scenarioType) {
  if (!scenarioType) return 'Customer request';
  return String(scenarioType)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getRowStatus(caseRow) {
  const d = caseRow.latest_evaluation?.decision;
  if (!d) return { key: 'pending', label: 'Awaiting review' };
  if (d === 'escalate') return { key: 'escalate', label: 'Escalated' };
  if (d === 'request_info') return { key: 'request_info', label: 'Info requested' };
  return { key: 'resolved', label: 'Resolved' };
}

function getLastActivity(caseRow) {
  const evTs = formatDecisionTimestamp(caseRow.latest_evaluation?.created_at);
  if (evTs) return evTs;
  if (caseRow.submitted_at) return caseRow.submitted_at;
  return '—';
}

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
  const [activeTab, setActiveTab] = useState('unresolved');
  const [searchQuery, setSearchQuery] = useState('');

  const registerCounts = useMemo(() => {
    const unresolved = cases.filter((c) => {
      const d = c.latest_evaluation?.decision;
      return !d || d === 'escalate' || d === 'request_info';
    }).length;
    return {
      unresolved,
      pending: summaryCounts.pending,
      escalate: summaryCounts.escalate,
      request_info: summaryCounts.request_info,
      all: summaryCounts.total,
    };
  }, [cases, summaryCounts]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = cases.slice();

    if (activeTab === 'unresolved') {
      list = list.filter((c) => {
        const d = c.latest_evaluation?.decision;
        return !d || d === 'escalate' || d === 'request_info';
      });
    } else if (activeTab === 'pending') {
      list = list.filter((c) => !c.latest_evaluation);
    } else if (activeTab === 'escalate' || activeTab === 'request_info') {
      list = list.filter((c) => c.latest_evaluation?.decision === activeTab);
    }

    if (q) {
      list = list.filter((c) => {
        const ev = c.latest_evaluation;
        const haystack = [
          c.case_id,
          c.customer_id,
          c.scenario_type,
          c.customer_message,
          ev?.decision,
          ev?.reason_code,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    const priorityRank = (c) => {
      const d = c.latest_evaluation?.decision;
      if (d === 'escalate') return 0;
      if (d === 'request_info') return 1;
      if (!d) return 2;
      return 3;
    };

    return list.sort((a, b) => {
      const diff = priorityRank(a) - priorityRank(b);
      if (diff !== 0) return diff;
      const aTs = a.latest_evaluation?.created_at || a.submitted_at || '';
      const bTs = b.latest_evaluation?.created_at || b.submitted_at || '';
      return bTs.localeCompare(aTs) || a.case_id.localeCompare(b.case_id);
    });
  }, [cases, activeTab, searchQuery]);

  const pendingQueue = useMemo(
    () =>
      cases
        .filter((c) => !c.latest_evaluation)
        .sort((a, b) => a.case_id.localeCompare(b.case_id))
        .slice(0, 4),
    [cases]
  );

  const recentActivity = useMemo(
    () =>
      cases
        .filter((c) => c.latest_evaluation)
        .sort((a, b) =>
          (b.latest_evaluation?.created_at || '').localeCompare(
            a.latest_evaluation?.created_at || ''
          )
        )
        .slice(0, 4),
    [cases]
  );

  if (loadError && cases.length === 0) {
    return (
      <section className="band-error" role="alert">
        <h2 className="ov-title">Unable to reach TrustDesk backend</h2>
        <p className="muted">{loadError}</p>
        <button type="button" className="btn-pill btn-pill--primary" onClick={onRetry}>
          Retry Connection
        </button>
      </section>
    );
  }

  if (isLoading && cases.length === 0) {
    return (
      <div className="ov-layout" aria-busy="true" aria-label="Loading overview">
        <div className="skeleton skeleton--lg" />
        <div className="ov-grid">
          <div className="ov-surface stack">
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
          </div>
          <div className="ov-surface stack">
            <div className="skeleton skeleton--row" />
            <div className="skeleton skeleton--row" />
          </div>
        </div>
      </div>
    );
  }

  const policyCount = records?.policies?.length ?? health?.policies_loaded ?? 0;
  const txnCount = records?.transactions?.length ?? 0;
  const approvalCount = records?.approvals?.length ?? 0;
  const latestTimestamp = recentActivity[0] ? getLastActivity(recentActivity[0]) : '—';

  return (
    <div className="ov-layout">
      {/* Main Grid: Soft Welcome Banner + Investigation Queue | Quick Actions Rail */}
      <div className="ov-grid">
        <div className="ov-main">
          {/* Luminous Welcome Banner with Icon-Badged Real Counts */}
          <section className="ov-banner" aria-label="Workload summary">
            <div className="ov-banner__top">
              <div>
                <h1 className="ov-title">Support Investigations</h1>
                <p className="ov-subtitle">
                  {registerCounts.unresolved > 0
                    ? `${registerCounts.unresolved} open request${registerCounts.unresolved === 1 ? '' : 's'} need review across ${summaryCounts.total} total investigations.`
                    : `All ${summaryCounts.total} investigations have a recorded decision.`}
                </p>
              </div>
              <span className="ov-banner__ts mono">Updated: {latestTimestamp}</span>
            </div>

            <div className="ov-tiles" role="group" aria-label="Real investigation counts">
              <button
                type="button"
                className={`ov-tile ${activeTab === 'pending' ? 'is-selected' : ''}`}
                onClick={() => setActiveTab('pending')}
              >
                <span className="ov-tile__icon ov-tile__icon--blue" aria-hidden="true">
                  <MissingIcon width={18} height={18} />
                </span>
                <span className="ov-tile__data">
                  <span className="ov-tile__label">Pending</span>
                  <span className="ov-tile__val mono">{summaryCounts.pending}</span>
                </span>
              </button>

              <button
                type="button"
                className={`ov-tile ${activeTab === 'escalate' ? 'is-selected' : ''}`}
                onClick={() => setActiveTab('escalate')}
              >
                <span className="ov-tile__icon ov-tile__icon--indigo" aria-hidden="true">
                  <ConflictIcon width={18} height={18} />
                </span>
                <span className="ov-tile__data">
                  <span className="ov-tile__label">Escalated</span>
                  <span className="ov-tile__val mono">{summaryCounts.escalate}</span>
                </span>
              </button>

              <button
                type="button"
                className={`ov-tile ${activeTab === 'request_info' ? 'is-selected' : ''}`}
                onClick={() => setActiveTab('request_info')}
              >
                <span className="ov-tile__icon ov-tile__icon--sky" aria-hidden="true">
                  <QueueIcon width={18} height={18} />
                </span>
                <span className="ov-tile__data">
                  <span className="ov-tile__label">Info Req.</span>
                  <span className="ov-tile__val mono">{summaryCounts.request_info}</span>
                </span>
              </button>

              <button
                type="button"
                className="ov-tile"
                onClick={() => onFilterInvestigations('approve')}
              >
                <span className="ov-tile__icon ov-tile__icon--emerald" aria-hidden="true">
                  <ShieldCheckIcon width={18} height={18} />
                </span>
                <span className="ov-tile__data">
                  <span className="ov-tile__label">Approved</span>
                  <span className="ov-tile__val mono">{summaryCounts.approve}</span>
                </span>
              </button>
            </div>
          </section>

          {/* Rounded Investigation Queue Table Card */}
          <section className="ov-surface" aria-label="Investigation queue">
            <div className="ov-surface__head">
              <div>
                <h2 className="ov-surface__title">Active Queue</h2>
                <p className="ov-surface__sub">
                  Select any row to inspect evidence or continue review.
                </p>
              </div>
              <button
                type="button"
                className="btn-pill btn-pill--primary btn-pill--sm"
                onClick={onStartInvestigation}
              >
                <PlusIcon width={14} height={14} />
                <span>New Investigation</span>
              </button>
            </div>

            <div className="ov-toolbar">
              <div className="ov-tabs" role="tablist" aria-label="Filter queue">
                {REGISTER_TABS.map((tab) => {
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`ov-tab ${isActive ? 'is-active' : ''}`}
                      onClick={() => setActiveTab(tab.key)}
                    >
                      <span>{tab.label}</span>
                      <span className="ov-tab__count mono">{registerCounts[tab.key]}</span>
                    </button>
                  );
                })}
              </div>

              <label className="cmd-search ov-search">
                <SearchIcon width={14} height={14} className="cmd-search__icon" />
                <span className="sr-only">Search investigations</span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ID, customer, issue…"
                />
              </label>
            </div>

            <div className="ov-list-wrap">
              {filteredRows.length === 0 ? (
                <div className="cmd-empty">
                  <p className="cmd-empty__title">No investigations match this filter</p>
                  <p className="muted small">
                    Clear your search or choose another tab to see more cases.
                  </p>
                  {searchQuery && (
                    <button
                      type="button"
                      className="btn-pill btn-pill--secondary btn-pill--sm"
                      onClick={() => setSearchQuery('')}
                    >
                      Clear search
                    </button>
                  )}
                </div>
              ) : (
                <ul className="ov-case-list" aria-label="Active investigation cases">
                  {filteredRows.map((c) => {
                    const ev = c.latest_evaluation;
                    const rowStatus = getRowStatus(c);
                    const CaseIcon =
                      rowStatus.key === 'escalate'
                        ? ConflictIcon
                        : rowStatus.key === 'pending'
                        ? MissingIcon
                        : rowStatus.key === 'request_info'
                        ? QueueIcon
                        : ShieldCheckIcon;
                    return (
                      <li key={c.case_id} className="ov-case-list__item">
                        <button
                          type="button"
                          className={`ov-case-item ov-case-item--${rowStatus.key}`}
                          onClick={() => onOpenCase(c.case_id)}
                        >
                          <span
                            className={`ov-case-item__icon ov-case-item__icon--${rowStatus.key}`}
                            aria-hidden="true"
                          >
                            <CaseIcon width={18} height={18} />
                          </span>

                          <div className="ov-case-item__primary">
                            <span className="ov-case-item__title">
                              {formatScenarioLabel(c.scenario_type)}
                            </span>
                            <span className="ov-case-item__meta mono">
                              {c.case_id}
                              {c.customer_id ? ` · ${c.customer_id}` : ''}
                            </span>
                          </div>

                          <p className="ov-case-item__excerpt">{c.customer_message}</p>

                          <div className="ov-case-item__status">
                            {ev ? (
                              <DecisionBadge decision={ev.decision} size="sm" />
                            ) : (
                              <span className={`cmd-status cmd-status--${rowStatus.key}`}>
                                {rowStatus.label}
                              </span>
                            )}
                          </div>

                          <span className="ov-case-item__time mono">{getLastActivity(c)}</span>

                          <span className="ov-case-item__action" aria-hidden="true">
                            {ev ? 'Inspect →' : 'Review →'}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="ov-surface__foot">
              <span className="mono ov-foot-meta">
                Showing {filteredRows.length} of {summaryCounts.total} investigations
              </span>
              <button
                type="button"
                className="btn-pill btn-pill--secondary btn-pill--sm"
                onClick={() => onFilterInvestigations('all')}
              >
                View all investigations →
              </button>
            </div>
          </section>
        </div>

        {/* Right Rail: Quick Actions + Pending Reviews + Recent Decisions */}
        <aside className="ov-rail" aria-label="Quick actions and recent activity">
          {/* Quick Actions Card (inspired by uploaded reference) */}
          <section className="ov-side-card">
            <h2 className="ov-side-card__title">Quick Actions</h2>
            <div className="ov-actions">
              <button
                type="button"
                className="ov-action-btn ov-action-btn--primary"
                onClick={onStartInvestigation}
              >
                <span className="ov-action-btn__icon" aria-hidden="true">
                  <PlusIcon width={16} height={16} />
                </span>
                <span>New Investigation</span>
              </button>

              <button
                type="button"
                className="ov-action-btn"
                onClick={() => onNavigate('library')}
              >
                <span className="ov-action-btn__icon" aria-hidden="true">
                  <RecordsIcon width={16} height={16} />
                </span>
                <span>Official Policies ({policyCount})</span>
              </button>

              <button
                type="button"
                className="ov-action-btn"
                onClick={() => onFilterInvestigations('escalate')}
              >
                <span className="ov-action-btn__icon" aria-hidden="true">
                  <ConflictIcon width={16} height={16} />
                </span>
                <span>Escalated Queue ({summaryCounts.escalate})</span>
              </button>

              <button
                type="button"
                className="ov-action-btn"
                onClick={() => onFilterInvestigations('all')}
              >
                <span className="ov-action-btn__icon" aria-hidden="true">
                  <QueueIcon width={16} height={16} />
                </span>
                <span>All Cases ({summaryCounts.total})</span>
              </button>
            </div>
          </section>

          {/* Pending Reviews */}
          <section className="ov-side-card">
            <div className="ov-side-card__head">
              <h2 className="ov-side-card__title">Pending Reviews</h2>
              <span className="ov-pill-count mono">{summaryCounts.pending}</span>
            </div>
            {pendingQueue.length === 0 ? (
              <p className="muted small">No cases waiting for review.</p>
            ) : (
              <ul className="ov-mini-list">
                {pendingQueue.map((c) => (
                  <li key={c.case_id}>
                    <button
                      type="button"
                      className="ov-mini-item"
                      onClick={() => onOpenCase(c.case_id)}
                    >
                      <span className="ov-mini-item__id mono">{c.case_id}</span>
                      <span className="ov-mini-item__sub">
                        {formatScenarioLabel(c.scenario_type)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recent Decisions */}
          <section className="ov-side-card">
            <div className="ov-side-card__head">
              <h2 className="ov-side-card__title">Recent Decisions</h2>
              <span className="ov-pill-count mono">{policyCount + txnCount + approvalCount} refs</span>
            </div>
            {recentActivity.length === 0 ? (
              <p className="muted small">No completed decisions yet.</p>
            ) : (
              <ul className="ov-mini-list">
                {recentActivity.map((c) => {
                  const ev = c.latest_evaluation;
                  return (
                    <li key={c.case_id}>
                      <button
                        type="button"
                        className="ov-mini-item"
                        onClick={() => onOpenCase(c.case_id)}
                      >
                        <div className="ov-mini-item__top">
                          <span className="ov-mini-item__id mono">{c.case_id}</span>
                          <DecisionBadge decision={ev.decision} size="sm" />
                        </div>
                        <span className="ov-mini-item__sub mono">{getLastActivity(c)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
