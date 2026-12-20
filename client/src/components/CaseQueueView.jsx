import React, { useEffect, useMemo, useRef, useState } from 'react';
import DecisionBadge from './DecisionBadge.jsx';
import { ChevronDownIcon, CloseIcon, LabIcon, SearchIcon } from './Icons.jsx';
import { fetchCaseDetail } from '../api.js';
import { formatDecisionTimestamp } from '../utils/format.js';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'approve', label: 'Approve' },
  { key: 'reject', label: 'Reject' },
  { key: 'request_info', label: 'Request Info' },
  { key: 'escalate', label: 'Escalate' },
];

export default function CaseQueueView({
  cases,
  summaryCounts,
  activeFilter,
  onFilterChange,
  isLoading,
  loadError,
  onRetry,
  onInspectInvestigation,
  onExploreInvestigation,
  onOpenLauncher,
  onEvaluateExplicit,
  isSubmitting,
}) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('recent');
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [drawerDetail, setDrawerDetail] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState('');
  const [drawerAuditOpen, setDrawerAuditOpen] = useState(false);
  const drawerTriggerRef = useRef(null);
  const drawerCloseRef = useRef(null);

  function closeDrawer() {
    setSelectedCaseId(null);
    const trigger = drawerTriggerRef.current;
    if (trigger && typeof trigger.focus === 'function') {
      requestAnimationFrame(() => trigger.focus());
    }
  }

  useEffect(() => {
    if (!selectedCaseId) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawerCloseRef.current?.focus();

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        closeDrawer();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedCaseId]);

  async function openDrawer(caseId, triggerEl = null) {
    if (triggerEl) drawerTriggerRef.current = triggerEl;
    setSelectedCaseId(caseId);
    setDrawerLoading(true);
    setDrawerError('');
    setDrawerDetail(null);
    setDrawerAuditOpen(false);
    try {
      // Strictly read-only GET — NEVER triggers POST /api/evaluate
      const detail = await fetchCaseDetail(caseId);
      setDrawerDetail(detail);
    } catch (err) {
      setDrawerError(err.message || 'Unable to load investigation details.');
    } finally {
      setDrawerLoading(false);
    }
  }

  const filterCounts = {
    all: summaryCounts.total,
    pending: summaryCounts.pending,
    approve: summaryCounts.approve,
    reject: summaryCounts.reject,
    request_info: summaryCounts.request_info,
    escalate: summaryCounts.escalate,
  };

  const visibleCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = cases.slice();

    if (activeFilter === 'pending') {
      list = list.filter((c) => !c.latest_evaluation);
    } else if (activeFilter !== 'all') {
      list = list.filter((c) => c.latest_evaluation?.decision === activeFilter);
    }

    if (q) {
      list = list.filter((c) => {
        const ev = c.latest_evaluation;
        const haystack = [
          c.case_id,
          c.scenario_type,
          c.customer_id,
          c.pair_group_id,
          c.customer_message,
          ev?.decision,
          ev?.reason_code,
          ...(ev?.evidence_ids || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    list.sort((a, b) => {
      if (sortBy === 'case_id') return a.case_id.localeCompare(b.case_id);
      if (sortBy === 'decision') {
        const ad = a.latest_evaluation?.decision || 'zzz';
        const bd = b.latest_evaluation?.decision || 'zzz';
        return ad.localeCompare(bd) || a.case_id.localeCompare(b.case_id);
      }
      const at = a.latest_evaluation?.created_at || a.created_at || '';
      const bt = b.latest_evaluation?.created_at || b.created_at || '';
      return bt.localeCompare(at) || a.case_id.localeCompare(b.case_id);
    });

    return list;
  }, [cases, activeFilter, search, sortBy]);

  if (loadError && cases.length === 0) {
    return (
      <section className="panel panel--error" role="alert">
        <h2 className="panel__title-serif">Unable to load investigations</h2>
        <p className="muted">{loadError}</p>
        <div>
          <button type="button" className="btn btn--primary btn--sm" onClick={onRetry}>
            Retry
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="investigations-page">
      <section className="panel" aria-label="Investigations register">
        <div className="toolbar">
          <div className="search-field">
            <SearchIcon className="search-field__icon" width={16} height={16} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search case ID, customer, order, reason code, or statement…"
              aria-label="Search investigations"
            />
          </div>

          <div>
            <label htmlFor="queue-sort" className="sr-only">
              Sort investigations
            </label>
            <select
              id="queue-sort"
              className="compact-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="recent">Sort: Most Recent</option>
              <option value="case_id">Sort: Case ID</option>
              <option value="decision">Sort: Decision</option>
            </select>
          </div>
        </div>

        <div className="chip-bar" role="group" aria-label="Filter investigations by status">
          {FILTERS.map((f) => {
            const active = activeFilter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                className={`filter-chip ${active ? 'is-active' : ''}`}
                aria-pressed={active}
                onClick={() => onFilterChange(f.key)}
              >
                <span>{f.label}</span>
                <span className="filter-chip__count mono">{filterCounts[f.key] ?? 0}</span>
              </button>
            );
          })}
        </div>

        {isLoading && cases.length === 0 ? (
          <div className="stack" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton skeleton--row" />
            ))}
          </div>
        ) : visibleCases.length === 0 ? (
          <div className="empty-block">
            <p className="empty-block__title">No matching investigations</p>
            <p className="muted">
              Clear your search query or switch to a different status filter.
            </p>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => {
                setSearch('');
                onFilterChange('all');
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="register-wrap">
            <table className="register-table">
              <thead>
                <tr>
                  <th>Case ID</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Decision</th>
                  <th>Last Activity</th>
                  <th className="col-action">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleCases.map((c) => {
                  const ev = c.latest_evaluation;
                  const isSelected = selectedCaseId === c.case_id;
                  const ts = formatDecisionTimestamp(ev?.created_at || c.created_at);
                  return (
                    <tr
                      key={c.case_id}
                      className={isSelected ? 'is-selected' : ''}
                      onClick={(e) => openDrawer(c.case_id, e.currentTarget)}
                    >
                      <td className="cell-id">
                        <code className="mono">{c.case_id}</code>
                        {c.pair_group_id && (
                          <span className="cell-sub">Paired exhibit</span>
                        )}
                      </td>
                      <td className="mono cell-customer">{c.customer_id || '—'}</td>
                      <td>
                        <span className={`state-pill ${ev ? 'state-pill--evaluated' : 'state-pill--pending'}`}>
                          {ev ? 'Evaluated' : 'Pending'}
                        </span>
                      </td>
                      <td>
                        <DecisionBadge decision={ev?.decision} size="sm" />
                      </td>
                      <td className="cell-time mono">{ts || c.submitted_at || '—'}</td>
                      <td className="col-action">
                        <button
                          type="button"
                          className="link-action"
                          aria-expanded={isSelected}
                          onClick={(e) => {
                            e.stopPropagation();
                            openDrawer(c.case_id, e.currentTarget);
                          }}
                        >
                          Open →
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

      {/* Read-only Investigation Detail Drawer */}
      {selectedCaseId && (
        <>
          <div
            className="drawer-backdrop"
            aria-hidden="true"
            onClick={closeDrawer}
          />
          <aside
            className="drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="case-drawer-title"
          >
            <div className="drawer__head">
              <div>
                <p className="kicker kicker--sand">Investigation Summary</p>
                <h2 id="case-drawer-title" className="drawer__title-mono mono">
                  {selectedCaseId}
                </h2>
              </div>
              <button
                ref={drawerCloseRef}
                type="button"
                className="icon-btn icon-btn--on-dark"
                aria-label="Close investigation summary"
                onClick={closeDrawer}
              >
                <CloseIcon width={16} height={16} />
              </button>
            </div>

            <div className="drawer__body">
              {drawerLoading ? (
                <div className="stack" aria-busy="true">
                  <div className="skeleton skeleton--lg" />
                  <div className="skeleton skeleton--row" />
                  <div className="skeleton skeleton--row" />
                </div>
              ) : drawerError ? (
                <div className="panel panel--error" role="alert">
                  <p className="small">{drawerError}</p>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => openDrawer(selectedCaseId)}
                  >
                    Retry
                  </button>
                </div>
              ) : drawerDetail ? (
                <div className="stack">
                  <div className="drawer-section">
                    <span className="meta-label">Evaluation Status</span>
                    {drawerDetail.latest_evaluation ? (
                      <>
                        <div className="pill-row">
                          <DecisionBadge
                            decision={drawerDetail.latest_evaluation.decision}
                            size="md"
                          />
                          <code className="reason-code">
                            {drawerDetail.latest_evaluation.reason_code}
                          </code>
                        </div>
                        {formatDecisionTimestamp(drawerDetail.latest_evaluation.created_at) && (
                          <p className="muted small mono">
                            Decided {formatDecisionTimestamp(drawerDetail.latest_evaluation.created_at)}
                          </p>
                        )}
                      </>
                    ) : (
                      <div className="pending-callout">
                        <DecisionBadge decision="pending" size="md" />
                        <p className="small muted">
                          Opening this investigation did not trigger evaluation. Begin
                          investigation explicitly when ready.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="drawer-section">
                    <div className="panel-heading">
                      <span className="meta-label">Original Customer Message</span>
                      <span className="status-tag status-tag--unverified">Unverified</span>
                    </div>
                    <blockquote className="statement-box">
                      {drawerDetail.customer_message}
                    </blockquote>
                  </div>

                  {drawerDetail.latest_evaluation && (
                    <>
                      <div className="drawer-section">
                        <span className="meta-label">Reviewer Explanation</span>
                        <p className="small">
                          {drawerDetail.latest_evaluation.reviewer_explanation}
                        </p>
                      </div>

                      <div className="drawer-section">
                        <span className="meta-label">
                          Evidence References ({drawerDetail.latest_evaluation.evidence_ids.length})
                        </span>
                        {drawerDetail.latest_evaluation.evidence_ids.length === 0 ? (
                          <p className="muted small">None cited</p>
                        ) : (
                          <div className="pill-row">
                            {drawerDetail.latest_evaluation.evidence_ids.map((id) => (
                              <span key={id} className="evidence-pill">
                                {id}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {drawerDetail.latest_evaluation.missing_fields?.length > 0 && (
                        <div className="drawer-section">
                          <span className="meta-label">Missing Fields</span>
                          <div className="pill-row">
                            {drawerDetail.latest_evaluation.missing_fields.map((f) => (
                              <span key={f} className="missing-pill">
                                {f}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="drawer-section">
                        <span className="meta-label">
                          Evaluation History ({drawerDetail.evaluation_history?.length || 0})
                        </span>
                        <ul className="history-list">
                          {(drawerDetail.evaluation_history || []).map((ev) => (
                            <li key={ev.evaluation_id} className="history-item">
                              <div className="history-item__top">
                                <DecisionBadge decision={ev.decision} size="sm" />
                                <code className="mini-code">{ev.reason_code}</code>
                              </div>
                              <div className="history-item__meta mono">
                                <span>{formatDecisionTimestamp(ev.created_at) || '—'}</span>
                                <span>·</span>
                                <span>
                                  {ev.evidence_ids?.length || 0} ref
                                  {(ev.evidence_ids?.length || 0) === 1 ? '' : 's'}
                                </span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}

                  <div className="drawer-section">
                    <div className="audit-collapse audit-collapse--compact">
                      <button
                        type="button"
                        className="audit-collapse__toggle"
                        aria-expanded={drawerAuditOpen}
                        aria-controls="drawer-technical-audit-panel"
                        onClick={() => setDrawerAuditOpen((open) => !open)}
                      >
                        <div className="audit-collapse__title-wrap">
                          <span className="audit-collapse__title">Technical Audit Details</span>
                          <span className="audit-collapse__hint">
                            IDs, source metadata, and submission references
                          </span>
                        </div>
                        <ChevronDownIcon
                          className={`audit-collapse__chevron ${drawerAuditOpen ? 'is-open' : ''}`}
                          width={16}
                          height={16}
                        />
                      </button>

                      <div
                        id="drawer-technical-audit-panel"
                        className={`audit-collapse__panel ${drawerAuditOpen ? 'is-open' : ''}`}
                        aria-hidden={!drawerAuditOpen}
                      >
                        <div className="audit-collapse__inner">
                          <dl className="drawer-kv">
                            {drawerDetail.latest_evaluation && (
                              <>
                                <div>
                                  <dt>Evaluation ID</dt>
                                  <dd className="mono">{drawerDetail.latest_evaluation.evaluation_id}</dd>
                                </div>
                                <div>
                                  <dt>Explanation Source</dt>
                                  <dd className="mono">{drawerDetail.latest_evaluation.explanation_source || '—'}</dd>
                                </div>
                                <div>
                                  <dt>Policy Version</dt>
                                  <dd className="mono">{drawerDetail.latest_evaluation.policy_version || '—'}</dd>
                                </div>
                              </>
                            )}
                            <div>
                              <dt>Customer ID</dt>
                              <dd className="mono">{drawerDetail.customer_id || '—'}</dd>
                            </div>
                            <div>
                              <dt>Submitted</dt>
                              <dd className="mono">{drawerDetail.submitted_at || '—'}</dd>
                            </div>
                            {drawerDetail.pair_group_id && (
                              <div>
                                <dt>Pair Group</dt>
                                <dd className="mono">{drawerDetail.pair_group_id}</dd>
                              </div>
                            )}
                            {drawerDetail.submitted_metadata?.register_overrides?.approvals && (
                              <div>
                                <dt>Register Override</dt>
                                <dd className="mono">
                                  {drawerDetail.submitted_metadata.register_overrides.approvals}
                                </dd>
                              </div>
                            )}
                          </dl>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {drawerDetail && (
              <div className="drawer__foot">
                {drawerDetail.latest_evaluation ? (
                  <>
                    <button
                      type="button"
                      className="btn btn--primary btn--grow"
                      onClick={() => {
                        onInspectInvestigation(drawerDetail);
                        setSelectedCaseId(null);
                      }}
                    >
                      Inspect Full Dossier
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => {
                        onExploreInvestigation(drawerDetail);
                        setSelectedCaseId(null);
                      }}
                    >
                      <LabIcon width={15} height={15} />
                      <span>Explore this decision</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn--primary btn--grow"
                      disabled={isSubmitting}
                      onClick={async () => {
                        const target = drawerDetail;
                        setSelectedCaseId(null);
                        await onEvaluateExplicit(target);
                      }}
                    >
                      {isSubmitting ? 'Investigating…' : 'Begin Investigation'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => {
                        onOpenLauncher(drawerDetail);
                        setSelectedCaseId(null);
                      }}
                    >
                      Open in Launcher
                    </button>
                  </>
                )}
              </div>
            )}
          </aside>
        </>
      )}
    </div>
  );
}
