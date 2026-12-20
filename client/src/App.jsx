import React, { useEffect, useMemo, useState } from 'react';
import {
  evaluateCase,
  fetchCaseDetail,
  fetchCases,
  fetchHealth,
  fetchRecords,
} from './api.js';
import AppShell from './components/AppShell.jsx';
import OverviewDashboard from './components/OverviewDashboard.jsx';
import NewInvestigationView from './components/NewInvestigationView.jsx';
import InvestigationDossierView from './components/InvestigationDossierView.jsx';
import CaseQueueView from './components/CaseQueueView.jsx';
import ReferenceRecordsView from './components/ReferenceRecordsView.jsx';

export default function App() {
  const [activeView, setActiveView] = useState('new');
  const [health, setHealth] = useState(null);
  const [records, setRecords] = useState(null);
  const [cases, setCases] = useState([]);
  const [caseFilter, setCaseFilter] = useState('all');
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Dedicated Full-Workspace New Investigation state
  const [draftPrefill, setDraftPrefill] = useState(null);
  const [formResetTick, setFormResetTick] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Active Investigation Dossier state
  const [currentResult, setCurrentResult] = useState(null);
  const [currentAudit, setCurrentAudit] = useState(null);
  const [currentCaseMeta, setCurrentCaseMeta] = useState(null);
  const [currentCustomerMessage, setCurrentCustomerMessage] = useState('');
  const [selectedEvidenceId, setSelectedEvidenceId] = useState(null);
  const [stageMode, setStageMode] = useState('dossier');
  const [statusMessage, setStatusMessage] = useState('');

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

  function openNewInvestigation() {
    setSubmitError('');
    setDraftPrefill(null);
    setFormResetTick((n) => n + 1);
    setActiveView('new');
  }

  function loadCaseIntoNewWorkspace(detail) {
    setSubmitError('');
    setDraftPrefill({
      key: `${detail.case_id}-${Date.now()}`,
      case_id: detail.case_id,
      customer_id: detail.customer_id || '',
      submitted_at: detail.submitted_at || '',
      approvalOverride: detail.submitted_metadata?.register_overrides?.approvals || 'default',
      customer_message: detail.customer_message,
    });
    setActiveView('new');
  }

  async function handleEvaluate(payload) {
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
      setStageMode('dossier');
      setDraftPrefill(null);
      setFormResetTick((n) => n + 1);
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
    setStageMode(openSandbox ? 'sandbox' : 'dossier');
    setActiveView('investigation');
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
   * For pending cases, opens the dedicated New Investigation workspace prefilled.
   */
  async function handleOpenCase(caseId) {
    try {
      const detail = await fetchCaseDetail(caseId);
      if (!detail.latest_evaluation) {
        loadCaseIntoNewWorkspace(detail);
        return;
      }
      applyEvaluationToDossier(detail);
    } catch (err) {
      setLoadError(err.message || 'Failed to load investigation details.');
    }
  }

  return (
    <AppShell
      activeView={activeView}
      onNavigate={setActiveView}
      onNewInvestigation={openNewInvestigation}
      recentCases={cases}
      onOpenCase={handleOpenCase}
      health={health}
      counts={{
        cases: cases.length,
        records: totalLibraryRecords,
      }}
      onRefresh={refreshOverview}
      isRefreshing={isRefreshing}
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
            onStartInvestigation={openNewInvestigation}
            onNavigate={setActiveView}
            onOpenCase={handleOpenCase}
            onFilterInvestigations={handleFilterInvestigations}
          />
        )}

        {activeView === 'new' && (
          <NewInvestigationView
            onSubmit={handleEvaluate}
            onBack={() => setActiveView('workspace')}
            isSubmitting={isSubmitting}
            error={submitError}
            prefill={draftPrefill}
            resetTick={formResetTick}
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
            onOpenLauncher={loadCaseIntoNewWorkspace}
            onEvaluateExplicit={handleEvaluateExplicit}
            isSubmitting={isSubmitting}
          />
        )}

        {activeView === 'investigation' && (
          <InvestigationDossierView
            result={currentResult}
            audit={currentAudit}
            records={records}
            caseMeta={currentCaseMeta}
            customerMessage={currentCustomerMessage}
            pairedGroups={pairedGroups}
            stageMode={stageMode}
            onStageModeChange={setStageMode}
            selectedEvidenceId={selectedEvidenceId}
            onSelectEvidence={setSelectedEvidenceId}
            onBack={() => setActiveView('investigations')}
            onOpenCase={handleOpenCase}
          />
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
    </AppShell>
  );
}
