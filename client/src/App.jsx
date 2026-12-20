import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  evaluateCase,
  fetchCaseDetail,
  fetchCases,
  fetchHealth,
  fetchRecords,
} from './api.js';
import AppShell from './components/AppShell.jsx';
import OverviewDashboard from './components/OverviewDashboard.jsx';
import InvestigationLauncher from './components/InvestigationLauncher.jsx';
import DecisionReview from './components/DecisionReview.jsx';
import EvidenceInspector from './components/EvidenceInspector.jsx';
import CaseQueueView from './components/CaseQueueView.jsx';
import PairedCasesView from './components/PairedCasesView.jsx';
import ReferenceRecordsView from './components/ReferenceRecordsView.jsx';
import { ArrowLeftIcon, LabIcon, PairsIcon, PlusIcon } from './components/Icons.jsx';

export default function App() {
  const [activeView, setActiveView] = useState('workspace');
  const [health, setHealth] = useState(null);
  const [records, setRecords] = useState(null);
  const [cases, setCases] = useState([]);
  const [caseFilter, setCaseFilter] = useState('all');
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Investigation Launcher slide-over state
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [draftPrefill, setDraftPrefill] = useState(null);
  const [formResetTick, setFormResetTick] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lastPayload, setLastPayload] = useState(null);

  // Active Investigation Dossier state
  const [currentResult, setCurrentResult] = useState(null);
  const [currentAudit, setCurrentAudit] = useState(null);
  const [currentCaseMeta, setCurrentCaseMeta] = useState(null);
  const [currentCustomerMessage, setCurrentCustomerMessage] = useState('');
  const [selectedEvidenceId, setSelectedEvidenceId] = useState(null);
  const [evidenceSelectTick, setEvidenceSelectTick] = useState(0);

  // Decision Sandbox & Contextual Paired Comparison state
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [sandboxFocusTick, setSandboxFocusTick] = useState(0);
  const [showPairedCompare, setShowPairedCompare] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const pairedRef = useRef(null);

  function handleSelectEvidence(id) {
    setSelectedEvidenceId(id);
    setEvidenceSelectTick((n) => n + 1);
  }

  function handleExploreDecision() {
    setSandboxOpen(true);
    setSandboxFocusTick((n) => n + 1);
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
    const counts = {
      total: cases.length,
      approve: 0,
      reject: 0,
      request_info: 0,
      escalate: 0,
      pending: 0,
    };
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

  const totalLibraryRecords =
    (records?.policies?.length || 0) +
    (records?.transactions?.length || 0) +
    (records?.approvals?.length || 0);

  function openFreshLauncher() {
    setSubmitError('');
    setDraftPrefill(null);
    setFormResetTick((n) => n + 1);
    setLauncherOpen(true);
  }

  function closeLauncher() {
    if (isSubmitting) return;
    setLauncherOpen(false);
  }

  function loadCaseIntoLauncher(detail) {
    setSubmitError('');
    setDraftPrefill({
      key: `${detail.case_id}-${Date.now()}`,
      case_id: detail.case_id,
      customer_id: detail.customer_id || '',
      submitted_at: detail.submitted_at || '',
      approvalOverride: detail.submitted_metadata?.register_overrides?.approvals || 'default',
      customer_message: detail.customer_message,
    });
    setLauncherOpen(true);
  }

  async function handleEvaluate(payload) {
    setLastPayload(payload);
    setIsSubmitting(true);
    setSubmitError('');
    try {
      const data = await evaluateCase(payload);
      const localTimestamp = new Date().toISOString();
      setCurrentResult(data.result);
      setCurrentAudit({
        ...data.audit,
        submitted_at: payload.submitted_at || new Date().toISOString().slice(0, 10),
        created_at: data.audit?.created_at || localTimestamp,
      });
      setCurrentCaseMeta({
        case_id: data.result.case_id,
        pair_group_id: payload.pair_group_id || null,
        customer_id: payload.customer_id || null,
      });
      setCurrentCustomerMessage(payload.customer_message || '');
      setSelectedEvidenceId(data.result.evidence_ids?.[0] || null);
      setSandboxOpen(false);
      setShowPairedCompare(false);
      setDraftPrefill(null);
      setFormResetTick((n) => n + 1);
      setLauncherOpen(false);
      setActiveView('investigation');
      setStatusMessage(
        `Investigation complete for ${data.result.case_id}: ${data.result.decision} (${data.result.reason_code}).`
      );

      const c = await fetchCases();
      const updatedCases = c.cases || [];
      setCases(updatedCases);
      const persisted = updatedCases.find((item) => item.case_id === data.result.case_id);
      if (persisted) {
        setCurrentCaseMeta((prev) => ({
          ...prev,
          pair_group_id: persisted.pair_group_id || prev?.pair_group_id || null,
          customer_id: persisted.customer_id || prev?.customer_id || null,
        }));
      }
      const persistedTs = persisted?.latest_evaluation?.created_at;
      if (persistedTs) {
        setCurrentAudit((prev) =>
          prev && prev.evaluation_id === data.audit?.evaluation_id
            ? { ...prev, created_at: persistedTs }
            : prev
        );
      }
    } catch (err) {
      setSubmitError(err.message || 'Investigation request failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  function applyEvaluationToDossier(detail, { openSandbox = false } = {}) {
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
      submitted_at: detail.submitted_at || null,
      policy_version: ev.policy_version,
      is_persisted: true,
      retrieved_records: ev.retrieved_records || null,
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
    setCurrentCaseMeta({
      case_id: detail.case_id,
      pair_group_id: detail.pair_group_id || null,
      customer_id: detail.customer_id || null,
    });
    setCurrentCustomerMessage(detail.customer_message || '');
    setSelectedEvidenceId(ev.evidence_ids?.[0] || null);
    setShowPairedCompare(false);
    setSandboxOpen(openSandbox);
    setActiveView('investigation');
    if (openSandbox) {
      setTimeout(() => setSandboxFocusTick((n) => n + 1), 120);
    }
  }

  function handleFilterInvestigations(filterKey) {
    setCaseFilter(filterKey);
    setActiveView('investigations');
  }

  async function handleEvaluateExplicit(detail) {
    await handleEvaluate({
      case_id: detail.case_id,
      customer_id: detail.customer_id || undefined,
      submitted_at: detail.submitted_at || undefined,
      pair_group_id: detail.pair_group_id || undefined,
      scenario_type: detail.scenario_type || undefined,
      register_overrides: detail.submitted_metadata?.register_overrides || undefined,
      customer_message: detail.customer_message,
    });
  }

  /**
   * Opens a case for inspection WITHOUT automatically triggering POST /api/evaluate.
   * For pending cases, opens the launcher prefilled for explicit reviewer action.
   */
  async function handleOpenCase(caseId) {
    try {
      const detail = await fetchCaseDetail(caseId);
      if (!detail.latest_evaluation) {
        loadCaseIntoLauncher(detail);
        return;
      }
      applyEvaluationToDossier(detail);
    } catch (err) {
      setLoadError(err.message || 'Failed to load investigation details.');
    }
  }

  function handleTogglePairedCompare() {
    setShowPairedCompare((open) => {
      const next = !open;
      if (next) {
        requestAnimationFrame(() => {
          const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          pairedRef.current?.scrollIntoView({
            behavior: reduced ? 'auto' : 'smooth',
            block: 'start',
          });
        });
      }
      return next;
    });
  }

  const activePairGroupId = currentCaseMeta?.pair_group_id || null;

  return (
    <AppShell
      activeView={activeView}
      onNavigate={setActiveView}
      health={health}
      counts={{
        cases: cases.length,
        records: totalLibraryRecords,
      }}
      onRefresh={refreshOverview}
      isRefreshing={isRefreshing}
      headerTitle={
        activeView === 'investigation' && currentResult
          ? `Investigation · ${currentResult.case_id}`
          : null
      }
      headerActions={
        <button
          type="button"
          className="btn btn--primary btn--icon-text"
          onClick={openFreshLauncher}
        >
          <PlusIcon width={15} height={15} />
          <span>Start Investigation</span>
        </button>
      }
    >
      <div className="sr-only" role="status" aria-live="polite">
        {statusMessage}
      </div>

      {loadError && activeView !== 'workspace' && activeView !== 'investigations' && (
        <div className="alert alert--error alert--inline" role="alert">
          <span>{loadError}</span>
          <button type="button" className="btn btn--secondary btn--sm" onClick={refreshOverview}>
            Retry
          </button>
        </div>
      )}

      <div key={activeView} className="view-stage">
        {activeView === 'workspace' && (
          <OverviewDashboard
            cases={cases}
            records={records}
            summaryCounts={summaryCounts}
            health={health}
            isLoading={isInitialLoading}
            loadError={loadError}
            onRetry={refreshOverview}
            onStartInvestigation={openFreshLauncher}
            onNavigate={setActiveView}
            onOpenCase={handleOpenCase}
            onFilterInvestigations={handleFilterInvestigations}
          />
        )}

        {activeView === 'investigations' && (
          <CaseQueueView
            cases={cases}
            summaryCounts={summaryCounts}
            activeFilter={caseFilter}
            onFilterChange={setCaseFilter}
            isLoading={isInitialLoading}
            loadError={loadError}
            onRetry={refreshOverview}
            onInspectInvestigation={(detail) => applyEvaluationToDossier(detail)}
            onExploreInvestigation={(detail) =>
              applyEvaluationToDossier(detail, { openSandbox: true })
            }
            onOpenLauncher={loadCaseIntoLauncher}
            onEvaluateExplicit={handleEvaluateExplicit}
            isSubmitting={isSubmitting}
          />
        )}

        {activeView === 'investigation' && (
          <div className="investigation-page">
            <div className="dossier-action-bar">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setActiveView('investigations')}
              >
                <ArrowLeftIcon width={15} height={15} />
                <span>Back to Investigations</span>
              </button>

              <div className="dossier-action-bar__right">
                {activePairGroupId && (
                  <button
                    type="button"
                    className={`btn btn--secondary btn--sm ${
                      showPairedCompare ? 'is-toggled' : ''
                    }`}
                    aria-expanded={showPairedCompare}
                    onClick={handleTogglePairedCompare}
                  >
                    <PairsIcon width={15} height={15} />
                    <span>
                      {showPairedCompare
                        ? 'Hide Paired Comparison'
                        : 'Compare with Paired Case'}
                    </span>
                  </button>
                )}
                {currentResult && (
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={handleExploreDecision}
                  >
                    <LabIcon width={15} height={15} />
                    <span>Explore this decision</span>
                  </button>
                )}
              </div>
            </div>

            {currentResult ? (
              <>
                <DecisionReview
                  result={currentResult}
                  decisionTimestamp={currentAudit?.created_at || null}
                  selectedEvidenceId={selectedEvidenceId}
                  onSelectEvidence={handleSelectEvidence}
                  onExploreDecision={handleExploreDecision}
                  sandboxOpen={sandboxOpen}
                />

                <EvidenceInspector
                  audit={currentAudit}
                  result={currentResult}
                  records={records}
                  customerMessage={currentCustomerMessage}
                  selectedEvidenceId={selectedEvidenceId}
                  evidenceSelectTick={evidenceSelectTick}
                  onSelectEvidence={handleSelectEvidence}
                  sandboxOpen={sandboxOpen}
                  sandboxFocusTick={sandboxFocusTick}
                  onToggleSandbox={setSandboxOpen}
                />

                {activePairGroupId && showPairedCompare && (
                  <section
                    ref={pairedRef}
                    className="panel"
                    aria-label="Contextual paired case comparison"
                  >
                    <div className="panel__head">
                      <div>
                        <p className="kicker">Contextual Comparison</p>
                        <h2 className="panel__title-serif">
                          Paired Case Exhibit · <code className="mono">{activePairGroupId}</code>
                        </h2>
                      </div>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => setShowPairedCompare(false)}
                      >
                        Close Comparison
                      </button>
                    </div>
                    <PairedCasesView
                      pairedGroups={pairedGroups}
                      records={records}
                      focusPairGroupId={activePairGroupId}
                      onOpenCase={handleOpenCase}
                    />
                  </section>
                )}
              </>
            ) : (
              <section className="panel empty-block">
                <p className="empty-block__title">No investigation selected</p>
                <p className="muted">
                  Open a case from Investigations or start a new investigation.
                </p>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={openFreshLauncher}
                  >
                    Start Investigation
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => setActiveView('investigations')}
                  >
                    Back to Investigations
                  </button>
                </div>
              </section>
            )}
          </div>
        )}

        {activeView === 'library' && (
          <ReferenceRecordsView
            records={records}
            isLoading={isInitialLoading}
            loadError={loadError}
            onRetry={refreshOverview}
          />
        )}
      </div>

      {/* Accessible Slide-Over Investigation Launcher */}
      <InvestigationLauncher
        isOpen={launcherOpen}
        onClose={closeLauncher}
        onSubmit={handleEvaluate}
        isSubmitting={isSubmitting}
        error={submitError}
        prefill={draftPrefill}
        resetTick={formResetTick}
      />
    </AppShell>
  );
}
