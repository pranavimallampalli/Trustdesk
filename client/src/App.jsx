import React, { useEffect, useMemo, useState } from 'react';
import {
  evaluateCase,
  fetchCaseDetail,
  fetchCases,
  fetchHealth,
  fetchRecords,
} from './api.js';
import DecisionBadge from './components/DecisionBadge.jsx';
import CaseSubmissionForm from './components/CaseSubmissionForm.jsx';
import DecisionReview from './components/DecisionReview.jsx';
import EvidenceInspector from './components/EvidenceInspector.jsx';

export default function App() {
  const [activeTab, setActiveTab] = useState('review');
  const [health, setHealth] = useState(null);
  const [records, setRecords] = useState(null);
  const [cases, setCases] = useState([]);
  const [caseFilter, setCaseFilter] = useState('all');
  const [loadError, setLoadError] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [currentResult, setCurrentResult] = useState(null);
  const [currentAudit, setCurrentAudit] = useState(null);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState(null);

  async function refreshOverview() {
    try {
      const [h, r, c] = await Promise.all([fetchHealth(), fetchRecords(), fetchCases()]);
      setHealth(h);
      setRecords(r);
      setCases(c.cases || []);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message || 'Unable to connect to TrustDesk backend.');
    }
  }

  useEffect(() => {
    refreshOverview();
  }, []);

  const summaryCounts = useMemo(() => {
    const counts = { total: cases.length, approve: 0, reject: 0, request_info: 0, escalate: 0, pending: 0 };
    for (const c of cases) {
      const d = c.latest_evaluation?.decision;
      if (d && d in counts) counts[d] += 1;
      else counts.pending += 1;
    }
    return counts;
  }, [cases]);

  const filteredCases = useMemo(() => {
    if (caseFilter === 'all') return cases;
    if (caseFilter === 'pending') return cases.filter((c) => !c.latest_evaluation);
    return cases.filter((c) => c.latest_evaluation?.decision === caseFilter);
  }, [cases, caseFilter]);

  const pairedGroups = useMemo(() => {
    const groups = new Map();
    for (const c of cases) {
      if (!c.pair_group_id) continue;
      if (!groups.has(c.pair_group_id)) groups.set(c.pair_group_id, []);
      groups.get(c.pair_group_id).push(c);
    }
    return Array.from(groups.entries());
  }, [cases]);

  async function handleEvaluate(payload) {
    setIsSubmitting(true);
    setSubmitError('');
    try {
      const data = await evaluateCase(payload);
      setCurrentResult(data.result);
      setCurrentAudit(data.audit);
      setSelectedEvidenceId(data.result.evidence_ids?.[0] || null);
      setActiveTab('review');
      const c = await fetchCases();
      setCases(c.cases || []);
    } catch (err) {
      setSubmitError(err.message || 'Evaluation request failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleOpenCase(caseId) {
    try {
      const detail = await fetchCaseDetail(caseId);
      const ev = detail.latest_evaluation;
      if (!ev) {
        setSubmitError('');
        setActiveTab('review');
        await handleEvaluate({
          case_id: detail.case_id,
          customer_id: detail.customer_id || undefined,
          submitted_at: detail.submitted_at,
          pair_group_id: detail.pair_group_id || undefined,
          scenario_type: detail.scenario_type || undefined,
          register_overrides: detail.submitted_metadata?.register_overrides || undefined,
          customer_message: detail.customer_message,
        });
        return;
      }

      setCurrentResult({
        case_id: ev.case_id,
        decision: ev.decision,
        reason_code: ev.reason_code,
        evidence_ids: ev.evidence_ids,
        missing_fields: ev.missing_fields,
        reviewer_explanation: ev.reviewer_explanation,
      });
      setCurrentAudit({
        evaluation_id: ev.evaluation_id,
        policy_version: ev.policy_version,
        extraction: {
          source: 'persisted',
          degraded: false,
          stripped_forbidden_fields: [],
          claims: ev.extracted_claims,
        },
        register_statuses: ev.register_statuses,
        verified_facts: ev.verified_facts,
        unverified_claims: ev.unverified_claims,
        contradictions: ev.contradictions,
        authoritative_conflicts: ev.authoritative_conflicts,
        record_anomalies: [],
        rule_trace: ev.rule_trace,
        explanation_source: ev.explanation_source,
      });
      setSelectedEvidenceId(ev.evidence_ids?.[0] || null);
      setActiveTab('review');
    } catch (err) {
      setLoadError(err.message || 'Failed to load case details.');
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="container topbar__inner">
          <div className="brand">
            <div className="brand__mark" aria-hidden="true">
              TD
            </div>
            <div>
              <h1>TrustDesk</h1>
              <p className="brand__subtitle">
                Evidence-backed customer request review &amp; deception detection
              </p>
            </div>
          </div>

          <div className="health-strip">
            <span className={`health-dot ${health?.status === 'ok' ? 'is-ok' : 'is-err'}`} />
            <span>
              {health
                ? `DB ${health.db} · ${health.policies_loaded} policies · LLM ${health.llm_provider}`
                : 'Connecting…'}
            </span>
          </div>
        </div>
      </header>

      <main className="container main">
        {loadError && (
          <div className="alert alert--error" role="alert">
            {loadError}
          </div>
        )}

        <section className="kpi-grid" aria-label="Case decision summary">
          <div className="kpi-card">
            <span className="kpi-card__label">Total Cases</span>
            <strong className="kpi-card__value">{summaryCounts.total}</strong>
          </div>
          <div className="kpi-card kpi-card--approve">
            <span className="kpi-card__label">Approve</span>
            <strong className="kpi-card__value">{summaryCounts.approve}</strong>
          </div>
          <div className="kpi-card kpi-card--reject">
            <span className="kpi-card__label">Reject</span>
            <strong className="kpi-card__value">{summaryCounts.reject}</strong>
          </div>
          <div className="kpi-card kpi-card--request_info">
            <span className="kpi-card__label">Request Info</span>
            <strong className="kpi-card__value">{summaryCounts.request_info}</strong>
          </div>
          <div className="kpi-card kpi-card--escalate">
            <span className="kpi-card__label">Escalate</span>
            <strong className="kpi-card__value">{summaryCounts.escalate}</strong>
          </div>
        </section>

        <nav className="tabs" aria-label="Workspace sections">
          <button
            type="button"
            className={`tab ${activeTab === 'review' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('review')}
          >
            Evaluate &amp; Review
          </button>
          <button
            type="button"
            className={`tab ${activeTab === 'cases' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('cases')}
          >
            Case Queue ({cases.length})
          </button>
          <button
            type="button"
            className={`tab ${activeTab === 'pairs' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('pairs')}
          >
            Paired Cases ({pairedGroups.length})
          </button>
          <button
            type="button"
            className={`tab ${activeTab === 'records' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('records')}
          >
            Reference Records
          </button>
        </nav>

        {activeTab === 'review' && (
          <div className="stack">
            <CaseSubmissionForm
              onSubmit={handleEvaluate}
              isSubmitting={isSubmitting}
              error={submitError}
            />
            {currentResult && (
              <>
                <DecisionReview
                  result={currentResult}
                  onSelectEvidence={(id) => setSelectedEvidenceId(id)}
                />
                <EvidenceInspector
                  audit={currentAudit}
                  result={currentResult}
                  records={records}
                  selectedEvidenceId={selectedEvidenceId}
                />
              </>
            )}
          </div>
        )}

        {activeTab === 'cases' && (
          <section className="card">
            <div className="card__header">
              <h2>Case Queue</h2>
              <div className="pill-row">
                {['all', 'approve', 'reject', 'request_info', 'escalate', 'pending'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`filter-pill ${caseFilter === f ? 'is-active' : ''}`}
                    onClick={() => setCaseFilter(f)}
                  >
                    {f === 'all' ? 'All' : f.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Case ID</th>
                    <th>Scenario</th>
                    <th>Decision</th>
                    <th>Reason Code</th>
                    <th>Customer Message</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filteredCases.map((c) => (
                    <tr key={c.case_id}>
                      <td>
                        <code>{c.case_id}</code>
                      </td>
                      <td className="muted small">{c.scenario_type || 'custom'}</td>
                      <td>
                        <DecisionBadge decision={c.latest_evaluation?.decision} size="sm" />
                      </td>
                      <td>
                        {c.latest_evaluation ? (
                          <code className="mini-code">{c.latest_evaluation.reason_code}</code>
                        ) : (
                          <span className="muted small">—</span>
                        )}
                      </td>
                      <td className="msg-cell">{c.customer_message}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => handleOpenCase(c.case_id)}
                        >
                          {c.latest_evaluation ? 'Inspect' : 'Evaluate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredCases.length === 0 && (
                    <tr>
                      <td colSpan={6} className="muted empty-cell">
                        No cases match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'pairs' && (
          <div className="stack">
            {pairedGroups.map(([groupId, items]) => (
              <section key={groupId} className="card">
                <div className="card__header">
                  <div>
                    <h2>
                      Pair Group: <code>{groupId}</code>
                    </h2>
                    <p className="muted small">
                      Similar customer wording evaluated against different authoritative backend
                      evidence.
                    </p>
                  </div>
                </div>
                <div className="two-col">
                  {items.map((c) => (
                    <div key={c.case_id} className="pair-card">
                      <div className="pair-card__head">
                        <code>{c.case_id}</code>
                        <DecisionBadge decision={c.latest_evaluation?.decision} size="sm" />
                      </div>
                      <p className="small muted">{c.customer_message}</p>
                      {c.latest_evaluation && (
                        <p className="small">
                          <strong>Reason:</strong>{' '}
                          <code className="mini-code">{c.latest_evaluation.reason_code}</code>
                        </p>
                      )}
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => handleOpenCase(c.case_id)}
                      >
                        {c.latest_evaluation ? 'Inspect Evidence' : 'Evaluate Case'}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {activeTab === 'records' && records && (
          <div className="stack">
            <section className="card">
              <h2>Official Policies ({records.policies.length})</h2>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Policy ID</th>
                      <th>Category</th>
                      <th>Title</th>
                      <th>Summary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.policies.map((p) => (
                      <tr key={p.policy_id}>
                        <td>
                          <code>{p.policy_id}</code>
                        </td>
                        <td>
                          <span className="mini-tag">{p.category}</span>
                        </td>
                        <td>{p.title}</td>
                        <td className="small muted">{p.body_text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <h2>Transactions ({records.transactions.length})</h2>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Record ID</th>
                      <th>Order Ref</th>
                      <th>Category</th>
                      <th>Amount</th>
                      <th>Delivered</th>
                      <th>Refund</th>
                      <th>Source System</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.transactions.map((t) => (
                      <tr key={t.record_id}>
                        <td>
                          <code>{t.record_id}</code>
                        </td>
                        <td>
                          <code>{t.entity_ref}</code>
                        </td>
                        <td>{t.category}</td>
                        <td>
                          {t.amount.toFixed(2)} {t.currency}
                        </td>
                        <td>{t.delivery_date || '—'}</td>
                        <td>{t.refund_status}</td>
                        <td className="muted small">{t.source_system}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <div className="card__header">
                <h2>Approval Register ({records.approvals.length})</h2>
                <span className="mini-tag">
                  Status: {records.register_statuses?.approvals?.status || 'unknown'}
                </span>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Approval ID</th>
                      <th>Order Ref</th>
                      <th>Action</th>
                      <th>Max Amount</th>
                      <th>Status</th>
                      <th>Expires</th>
                      <th>Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.approvals.map((a) => (
                      <tr key={a.approval_id}>
                        <td>
                          <code>{a.approval_id}</code>
                        </td>
                        <td>
                          <code>{a.entity_ref}</code>
                        </td>
                        <td>{a.action_type}</td>
                        <td>
                          {a.max_amount.toFixed(2)} {a.currency}
                        </td>
                        <td>
                          <span className="mini-tag">{a.status}</span>
                        </td>
                        <td>{a.expires_at || '—'}</td>
                        <td className="muted small">{a.source_system}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
