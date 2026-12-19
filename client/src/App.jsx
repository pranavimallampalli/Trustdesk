import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  evaluateCase,
  fetchCaseDetail,
  fetchCases,
  fetchHealth,
  fetchRecords,
} from './api.js';
import AppShell from './components/AppShell.jsx';
import CaseSubmissionForm from './components/CaseSubmissionForm.jsx';
import DecisionReview from './components/DecisionReview.jsx';
import EvidenceInspector from './components/EvidenceInspector.jsx';
import CaseQueueView from './components/CaseQueueView.jsx';
import PairedCasesView from './components/PairedCasesView.jsx';
import ReferenceRecordsView from './components/ReferenceRecordsView.jsx';

export default function App() {
  const [activeView, setActiveView] = useState('review');
  const [health, setHealth] = useState(null);
  const [records, setRecords] = useState(null);
  const [cases, setCases] = useState([]);
  const [caseFilter, setCaseFilter] = useState('all');
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lastPayload, setLastPayload] = useState(null);
  const [currentResult, setCurrentResult] = useState(null);
  const [currentAudit, setCurrentAudit] = useState(null);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState(null);
  const [evidenceSelectTick, setEvidenceSelectTick] = useState(0);
  const [currentCustomerMessage, setCurrentCustomerMessage] = useState('');
  const [draftPrefill, setDraftPrefill] = useState(null);
  const [formResetTick, setFormResetTick] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const dossierRef = useRef(null);

  function handleSelectEvidence(id) {
    setSelectedEvidenceId(id);
    setEvidenceSelectTick((n) => n + 1);
  }

  async function refreshOverview() {
    setIsRefreshing(true);
    try {
      const [h, r, c] = await Promise.all([fetchHealth(), fetchRecords(), fetchCases()]);
      setHealth(h);
      setRecords(r);
      setCases(c.cases || []);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message || 'Unable to connect to TrustDesk backend.');
    } finally {
      setIsRefreshing(false);
      setIsInitialLoading(false);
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
    setLastPayload(payload);
    setIsSubmitting(true);
    setSubmitError('');
    try {
      const data = await evaluateCase(payload);
      const localTimestamp = new Date().toISOString();
      setCurrentResult(data.result);
      setCurrentAudit({ ...data.audit, created_at: data.audit?.created_at || localTimestamp });
      setCurrentCustomerMessage(payload.customer_message || '');
      setSelectedEvidenceId(data.result.evidence_ids?.[0] || null);
      setDraftPrefill(null);
      setFormResetTick((n) => n + 1);
      setStatusMessage(
        `Evaluation complete for ${data.result.case_id}: ${data.result.decision} (${data.result.reason_code}).`
      );
      setActiveView('review');
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      requestAnimationFrame(() => {
        if (window.innerWidth < 1120 && dossierRef.current) {
          dossierRef.current.scrollIntoView({
            behavior: reduced ? 'auto' : 'smooth',
            block: 'start',
          });
        }
      });
      const c = await fetchCases();
      const updatedCases = c.cases || [];
      setCases(updatedCases);
      const persisted = updatedCases.find((item) => item.case_id === data.result.case_id);
      const persistedTs = persisted?.latest_evaluation?.created_at;
      if (persistedTs) {
        setCurrentAudit((prev) =>
          prev && prev.evaluation_id === data.audit?.evaluation_id
            ? { ...prev, created_at: persistedTs }
            : prev
        );
      }
    } catch (err) {
      setSubmitError(err.message || 'Evaluation request failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleNewEvaluation() {
    setSubmitError('');
    setCurrentResult(null);
    setCurrentAudit(null);
    setCurrentCustomerMessage('');
    setSelectedEvidenceId(null);
    setDraftPrefill(null);
    setFormResetTick((n) => n + 1);
    setActiveView('review');
  }

  function handleFilterQueue(filterKey) {
    setCaseFilter(filterKey);
    setActiveView('cases');
  }

  function applyEvaluationToWorkbench(detail) {
    const ev = detail.latest_evaluation;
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
      created_at: ev.created_at || null,
      policy_version: ev.policy_version,
      is_persisted: true,
      extraction: {
        source: null,
        provider: null,
        model: null,
        degraded: null,
        error_code: null,
        stripped_forbidden_fields: null,
        claims: ev.extracted_claims,
      },
      register_statuses: ev.register_statuses,
      verified_facts: ev.verified_facts,
      unverified_claims: ev.unverified_claims,
      contradictions: ev.contradictions,
      authoritative_conflicts: ev.authoritative_conflicts,
      record_anomalies: null,
      rule_trace: ev.rule_trace,
      explanation_source: ev.explanation_source ?? null,
      explanation_fallback_reason: ev.explanation_fallback_reason ?? null,
    });
    setCurrentCustomerMessage(detail.customer_message || '');
    setSelectedEvidenceId(ev.evidence_ids?.[0] || null);
    setActiveView('review');
  }

  function loadCaseIntoComposer(detail) {
    setSubmitError('');
    setCurrentResult(null);
    setCurrentAudit(null);
    setCurrentCustomerMessage('');
    setSelectedEvidenceId(null);
    setDraftPrefill({
      key: `${detail.case_id}-${Date.now()}`,
      case_id: detail.case_id,
      customer_id: detail.customer_id || '',
      submitted_at: detail.submitted_at || '2026-12-19',
      approvalOverride: detail.submitted_metadata?.register_overrides?.approvals || 'default',
      customer_message: detail.customer_message,
    });
    setActiveView('review');
  }

  async function handleEvaluateExplicit(detail) {
    await handleEvaluate({
      case_id: detail.case_id,
      customer_id: detail.customer_id || undefined,
      submitted_at: detail.submitted_at || '2026-12-19',
      pair_group_id: detail.pair_group_id || undefined,
      scenario_type: detail.scenario_type || undefined,
      register_overrides: detail.submitted_metadata?.register_overrides || undefined,
      customer_message: detail.customer_message,
    });
  }

  /**
   * Opens a case for inspection WITHOUT automatically triggering POST /api/evaluate.
   * For unevaluated cases, loads the request into the composer for explicit evaluation.
   */
  async function handleOpenCase(caseId) {
    try {
      const detail = await fetchCaseDetail(caseId);
      if (!detail.latest_evaluation) {
        loadCaseIntoComposer(detail);
        return;
      }
      applyEvaluationToWorkbench(detail);
    } catch (err) {
      setLoadError(err.message || 'Failed to load case details.');
    }
  }

  return (
    <AppShell
      activeView={activeView}
      onNavigate={setActiveView}
      health={health}
      counts={{
        cases: cases.length,
        pairs: pairedGroups.length,
        policies: records?.policies?.length,
      }}
      onRefresh={refreshOverview}
      isRefreshing={isRefreshing}
      headerActions={
        activeView !== 'review' || currentResult ? (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={handleNewEvaluation}
          >
            New Evaluation
          </button>
        ) : null
      }
    >
      <div className="sr-only" role="status" aria-live="polite">
        {statusMessage}
      </div>

      {loadError && (
        <div className="alert alert--error" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span>{loadError}</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={refreshOverview}>
            Retry
          </button>
        </div>
      )}

      <div key={activeView} className="view-stage">
      {activeView === 'review' && (
        <div className="workbench">
          <div className="workbench__composer">
            <CaseSubmissionForm
              onSubmit={handleEvaluate}
              isSubmitting={isSubmitting}
              error={submitError}
              prefill={draftPrefill}
              resetTick={formResetTick}
            />
          </div>

          <div ref={dossierRef} className="workbench__dossier">
            {isSubmitting ? (
              <div className="stack" aria-busy="true" aria-label="Running deterministic evaluation">
                <section className="card">
                  <div className="skeleton skeleton--xs" />
                  <div className="skeleton skeleton--lg" />
                  <div className="skeleton skeleton--row" />
                </section>
                <section className="card">
                  <div className="skeleton skeleton--sm" />
                  <div className="skeleton skeleton--bar" />
                </section>
                <div className="two-col">
                  <section className="card">
                    <div className="skeleton skeleton--sm" />
                    <div className="skeleton skeleton--row" />
                  </section>
                  <section className="card">
                    <div className="skeleton skeleton--sm" />
                    <div className="skeleton skeleton--row" />
                  </section>
                </div>
              </div>
            ) : submitError && !currentResult ? (
              <section className="card state-card--error" role="alert">
                <h2>Evaluation failed</h2>
                <p className="muted small">{submitError}</p>
                {lastPayload && (
                  <div>
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={() => handleEvaluate(lastPayload)}
                    >
                      Retry Evaluation
                    </button>
                  </div>
                )}
              </section>
            ) : currentResult ? (
              <>
                <DecisionReview
                  result={currentResult}
                  decisionTimestamp={currentAudit?.created_at || null}
                  selectedEvidenceId={selectedEvidenceId}
                  onSelectEvidence={handleSelectEvidence}
                />
                <EvidenceInspector
                  audit={currentAudit}
                  result={currentResult}
                  records={records}
                  customerMessage={currentCustomerMessage}
                  selectedEvidenceId={selectedEvidenceId}
                  evidenceSelectTick={evidenceSelectTick}
                  onSelectEvidence={handleSelectEvidence}
                />
              </>
            ) : (
              <section className="card dossier-empty">
                <div>
                  <p className="eyebrow">Decision Dossier</p>
                  <h2>Ready to evaluate a customer request</h2>
                </div>
                <p className="muted small">
                  Enter a customer message on the left and click{' '}
                  <strong>Evaluate Request</strong> to inspect the deterministic verdict,
                  Evidence Reconciliation Ledger, and authoritative records here.
                </p>
                <ol className="flow-steps">
                  <li>
                    <span className="flow-steps__num">01</span>
                    <strong>Extract Claims</strong>
                    <span className="muted small">All customer statements start unverified.</span>
                  </li>
                  <li>
                    <span className="flow-steps__num">02</span>
                    <strong>Verify Records</strong>
                    <span className="muted small">Policies, ledgers &amp; approvals checked in full.</span>
                  </li>
                  <li>
                    <span className="flow-steps__num">03</span>
                    <strong>Emit Verdict</strong>
                    <span className="muted small">Structured decision record with traceable evidence IDs.</span>
                  </li>
                </ol>
              </section>
            )}
          </div>
        </div>
      )}

      {activeView === 'cases' && (
        <CaseQueueView
          cases={cases}
          summaryCounts={summaryCounts}
          activeFilter={caseFilter}
          onFilterChange={setCaseFilter}
          isLoading={isInitialLoading}
          loadError={loadError}
          onRetry={refreshOverview}
          onInspectInWorkbench={applyEvaluationToWorkbench}
          onOpenComposer={loadCaseIntoComposer}
          onEvaluateExplicit={handleEvaluateExplicit}
          isSubmitting={isSubmitting}
        />
      )}

      {activeView === 'pairs' && (
        <PairedCasesView
          pairedGroups={pairedGroups}
          records={records}
          isLoading={isInitialLoading}
          onOpenCase={handleOpenCase}
        />
      )}

      {activeView === 'records' && (
        <ReferenceRecordsView
          records={records}
          isLoading={isInitialLoading}
          loadError={loadError}
          onRetry={refreshOverview}
        />
      )}
      </div>
    </AppShell>
  );
}
