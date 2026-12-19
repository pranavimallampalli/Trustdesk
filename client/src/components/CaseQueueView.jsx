import React, { useEffect, useMemo, useRef, useState } from 'react';
import DecisionBadge from './DecisionBadge.jsx';
import { ChevronDownIcon, CloseIcon, SearchIcon } from './Icons.jsx';
import { fetchCaseDetail } from '../api.js';
import { formatDecisionTimestamp } from '../utils/format.js';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'approve', label: 'Approve' },
  { key: 'reject', label: 'Reject' },
  { key: 'request_info', label: 'Request Info' },
  { key: 'escalate', label: 'Escalate' },
  { key: 'pending', label: 'Pending' },
];

export default function CaseQueueView({
  cases,
  summaryCounts,
  activeFilter,
  onFilterChange,
  isLoading,
  loadError,
  onRetry,
  onInspectInWorkbench,
  onOpenComposer,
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
      // STRICTLY read-only GET — NEVER triggers POST /api/evaluate
      const detail = await fetchCaseDetail(caseId);
      setDrawerDetail(detail);
    } catch (err) {
      setDrawerError(err.message || 'Unable to load case details.');
    } finally {
      setDrawerLoading(false);
    }
  }

  const filterCounts = {
    all: summaryCounts.total,
    approve: summaryCounts.approve,
    reject: summaryCounts.reject,
    request_info: summaryCounts.request_info,
    escalate: summaryCounts.escalate,
    pending: summaryCounts.pending,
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
      <section className="card state-card--error" role="alert">
        <h2>Unable to load case queue</h2>
        <p className="muted small">{loadError}</p>
        <div>
          <button type="button" className="btn btn--primary btn--sm" onClick={onRetry}>
            Retry
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="queue-layout">
      <section className="card queue-card">
        {/* Toolbar: Search + Sort */}
        <div className="queue-toolbar">
          <div className="search-field">
            <SearchIcon className="search-field__icon" width={16} height={16} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search case ID, order, reason code, evidence ID, or message…"
              aria-label="Search cases"
            />
          </div>

          <div className="queue-toolbar__meta">
            <label htmlFor="queue-sort" className="sr-only">
              Sort cases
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

        {/* Decision Status Filter Chips with Count Badges */}
        <div className="chip-bar" role="group" aria-label="Filter cases by decision">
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
                <span className="filter-chip__count">{filterCounts[f.key] ?? 0}</span>
              </button>
            );
          })}
        </div>

        {/* Queue Rows */}
        {isLoading && cases.length === 0 ? (
          <div className="stack" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton skeleton--row" />
            ))}
          </div>
        ) : visibleCases.length === 0 ? (
          <div className="state-empty">
            <p className="state-empty__title">No matching cases</p>
            <p className="muted small">
              Try clearing your search query or switching to a different decision filter.
            </p>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                setSearch('');
                onFilterChange('all');
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="queue-list" role="list">
            {visibleCases.map((c) => {
              const ev = c.latest_evaluation;
              const isSelected = selectedCaseId === c.case_id;
              return (
                <button
                  key={c.case_id}
                  type="button"
                  role="listitem"
                  className={`queue-row ${isSelected ? 'is-selected' : ''}`}
                  aria-expanded={isSelected}
                  onClick={(e) => openDrawer(c.case_id, e.currentTarget)}
                >
                  <div className="queue-row__head">
                    <div className="queue-row__ids">
                      <code className="queue-row__case-id">{c.case_id}</code>
                    </div>
                    <DecisionBadge decision={ev?.decision} size="sm" />
                  </div>

                  <p className="queue-row__msg">{c.customer_message}</p>

                  <div className="queue-row__foot">
                    {ev ? (
                      <>
                        {formatDecisionTimestamp(ev.created_at) && (
                          <span className="muted small mono">
                            {formatDecisionTimestamp(ev.created_at)}
                          </span>
                        )}
                        <span className="muted small">
                          {ev.evidence_ids?.length || 0} evidence ref{(ev.evidence_ids?.length || 0) === 1 ? '' : 's'}
                        </span>
                      </>
                    ) : (
                      <span className="muted small">Awaiting explicit evaluation</span>
                    )}
                    <span className="queue-row__cta">View details →</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Slide-Over Detail Drawer */}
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
                <p className="eyebrow">Case Record</p>
                <h2 id="case-drawer-title" className="mono">{selectedCaseId}</h2>
              </div>
              <button
                ref={drawerCloseRef}
                type="button"
                className="icon-btn"
                aria-label="Close case details"
                onClick={closeDrawer}
              >
                <CloseIcon />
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
                <div className="card state-card--error" role="alert">
                  <p className="small">{drawerError}</p>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => openDrawer(selectedCaseId)}
                  >
                    Retry
                  </button>
                </div>
              ) : drawerDetail ? (
                <div className="stack">
                  {/* Status Banner */}
                  <div className="drawer-section">
                    <span className="meta-label">Decision Summary</span>
                    {drawerDetail.latest_evaluation ? (
                      <>
                        <div className="pill-row" style={{ alignItems: 'center' }}>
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
                          Opening this case did not trigger evaluation. Run evaluation explicitly
                          below or open it in the workbench composer.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Untrusted Customer Statement */}
                  <div className="drawer-section">
                    <div className="panel-heading">
                      <span className="meta-label">Customer Statement</span>
                      <span className="status-tag status-tag--unverified">Untrusted</span>
                    </div>
                    <blockquote className="statement-box">
                      {drawerDetail.customer_message}
                    </blockquote>
                  </div>

                  {/* Latest Explanation & Evidence Refs */}
                  {drawerDetail.latest_evaluation && (
                    <>
                      <div className="drawer-section">
                        <span className="meta-label">Reviewer Explanation</span>
                        <p className="small editorial-prose">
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

                      {/* Decision History */}
                      <div className="drawer-section">
                        <span className="meta-label">
                          Decision History ({drawerDetail.evaluation_history?.length || 0})
                        </span>
                        <ul className="history-list">
                          {(drawerDetail.evaluation_history || []).map((ev) => (
                            <li key={ev.evaluation_id} className="history-item">
                              <div className="history-item__top">
                                <DecisionBadge decision={ev.decision} size="sm" />
                                <code className="mini-code">{ev.reason_code}</code>
                              </div>
                              <div className="history-item__meta">
                                <span>{formatDecisionTimestamp(ev.created_at) || '—'}</span>
                                <span>·</span>
                                <span>{ev.evidence_ids?.length || 0} evidence ref{(ev.evidence_ids?.length || 0) === 1 ? '' : 's'}</span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}

                  {/* Collapsible Technical Audit Details inside drawer */}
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
                            {drawerDetail.scenario_type && (
                              <div>
                                <dt>Scenario</dt>
                                <dd className="mono">{drawerDetail.scenario_type}</dd>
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

                          {drawerDetail.evaluation_history?.length > 0 && (
                            <div className="audit-trace-box">
                              <span className="meta-label">History Traceability IDs</span>
                              <ul className="audit-trace-list">
                                {drawerDetail.evaluation_history.map((ev) => (
                                  <li key={`trace-${ev.evaluation_id}`}>
                                    <code className="mini-code">{ev.evaluation_id}</code>
                                    <span className="muted small"> · {ev.explanation_source || '—'}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Drawer Actions */}
            {drawerDetail && (
              <div className="drawer__foot">
                {drawerDetail.latest_evaluation ? (
                  <>
                    <button
                      type="button"
                      className="btn btn--primary btn--grow"
                      onClick={() => {
                        onInspectInWorkbench(drawerDetail);
                        setSelectedCaseId(null);
                      }}
                    >
                      Inspect Full Dossier
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={() => {
                        onOpenComposer(drawerDetail);
                        setSelectedCaseId(null);
                      }}
                    >
                      Re-open in Composer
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
                      {isSubmitting ? 'Evaluating…' : 'Evaluate Case'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={() => {
                        onOpenComposer(drawerDetail);
                        setSelectedCaseId(null);
                      }}
                    >
                      Open in Composer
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
