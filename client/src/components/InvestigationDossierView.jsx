import React, { useEffect, useRef, useState } from 'react';
import DecisionBadge from './DecisionBadge.jsx';
import ReconciliationLedger from './ReconciliationLedger.jsx';
import DecisionSandboxPanel from './DecisionSandboxPanel.jsx';
import StructuredRecordCard from './StructuredRecordCard.jsx';
import PairedCasesView from './PairedCasesView.jsx';
import { ArrowLeftIcon, ChevronDownIcon, LabIcon, PairsIcon } from './Icons.jsx';
import { formatDecisionTimestamp } from '../utils/format.js';

const VERDICT_HEADLINES = {
  approve: 'Approved on Verified Evidence',
  reject: 'Rejected Under Policy Rules',
  request_info: 'Additional Verification Required',
  escalate: 'Escalated for Review',
};

function lookupRecord(records, id) {
  if (!records || !id) return null;
  const pol = (records.policies || []).find((p) => p.policy_id === id);
  if (pol) return { type: 'Policy', id: pol.policy_id, data: pol };
  const txn = (records.transactions || []).find((t) => t.record_id === id);
  if (txn) return { type: 'Transaction', id: txn.record_id, data: txn };
  const apr = (records.approvals || []).find((a) => a.approval_id === id);
  if (apr) return { type: 'Approval', id: apr.approval_id, data: apr };
  return null;
}

export default function InvestigationDossierView({
  result,
  audit,
  records,
  caseMeta,
  customerMessage = '',
  pairedGroups = [],
  stageMode = 'dossier',
  onStageModeChange,
  selectedEvidenceId,
  onSelectEvidence,
  onBack,
  onOpenCase,
}) {
  const [auditOpen, setAuditOpen] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showPaired, setShowPaired] = useState(false);
  const pairedRef = useRef(null);

  useEffect(() => {
    setAuditOpen(false);
    setShowJson(false);
    setShowPaired(false);
  }, [result?.case_id, audit?.evaluation_id]);

  if (!result || !audit) {
    return (
      <section className="band-error">
        <h2 className="heading-serif">No investigation selected</h2>
        <p className="muted">Choose a case from Investigations or begin a new investigation.</p>
        <button type="button" className="btn btn--secondary" onClick={onBack}>
          Back to Investigations
        </button>
      </section>
    );
  }

  const pairGroupId = caseMeta?.pair_group_id || null;
  const ruleTrace = Array.isArray(audit.rule_trace) ? audit.rule_trace : [];
  const registerStatuses = audit.register_statuses || {};
  const extraction = audit.extraction || {};
  const formattedTs = formatDecisionTimestamp(audit.created_at);
  const providerSummary = [extraction.provider, extraction.model].filter(Boolean).join(' · ') || null;
  const anomaliesRecorded = Array.isArray(audit.record_anomalies);
  const anomalies = anomaliesRecorded ? audit.record_anomalies : [];
  const strippedRecorded = Array.isArray(extraction.stripped_forbidden_fields);
  const strippedSummary = strippedRecorded
    ? extraction.stripped_forbidden_fields.length > 0
      ? extraction.stripped_forbidden_fields.join(', ')
      : 'None'
    : 'Not recorded';
  const anomaliesSummary = anomaliesRecorded
    ? anomalies.length > 0
      ? anomalies.map((a) => a.record_id).filter(Boolean).join(', ') || `${anomalies.length} found`
      : 'None'
    : 'Not recorded';

  const citedRecords = (result.evidence_ids || [])
    .map((id) => lookupRecord(records, id))
    .filter(Boolean);
  const inspectedRecord =
    lookupRecord(records, selectedEvidenceId) || citedRecords[0] || null;

  const decisionPayload = {
    case_id: result.case_id,
    decision: result.decision,
    reason_code: result.reason_code,
    evidence_ids: result.evidence_ids,
    missing_fields: result.missing_fields,
    reviewer_explanation: result.reviewer_explanation,
  };

  async function handleCopyJson() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(decisionPayload, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function handleTogglePaired() {
    if (stageMode === 'sandbox') {
      onStageModeChange('dossier');
      setShowPaired(true);
    } else {
      setShowPaired((prev) => !prev);
    }
    requestAnimationFrame(() => {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      pairedRef.current?.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'start',
      });
    });
  }

  return (
    <div className="dossier-page">
      {/* Persistent Verdict Ribbon directly below Horizontal Masthead */}
      <div className={`verdict-ribbon verdict-ribbon--${result.decision}`}>
        <div className="verdict-ribbon__left">
          <button
            type="button"
            className="text-link text-link--muted"
            onClick={onBack}
          >
            <ArrowLeftIcon width={14} height={14} />
            <span>Investigations</span>
          </button>
          <span className="verdict-ribbon__sep" aria-hidden="true">/</span>
          <code className="verdict-ribbon__id mono">{result.case_id}</code>
          <DecisionBadge decision={result.decision} size="sm" />
          <code className="verdict-ribbon__reason mono">{result.reason_code}</code>
          {formattedTs && (
            <span className="verdict-ribbon__ts mono">{formattedTs}</span>
          )}
        </div>

        <div className="verdict-ribbon__right">
          {pairGroupId && (
            <button
              type="button"
              className={`btn btn--secondary btn--sm ${showPaired && stageMode === 'dossier' ? 'is-toggled' : ''}`}
              aria-expanded={showPaired && stageMode === 'dossier'}
              onClick={handleTogglePaired}
            >
              <PairsIcon width={14} height={14} />
              <span>{showPaired && stageMode === 'dossier' ? 'Hide Paired' : 'Compare Paired'}</span>
            </button>
          )}

          <div className="stage-switch" role="tablist" aria-label="Investigation stage">
            <button
              type="button"
              role="tab"
              aria-selected={stageMode === 'dossier'}
              className={`stage-switch__btn ${stageMode === 'dossier' ? 'is-active' : ''}`}
              onClick={() => onStageModeChange('dossier')}
            >
              Dossier
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={stageMode === 'sandbox'}
              className={`stage-switch__btn stage-switch__btn--lab ${
                stageMode === 'sandbox' ? 'is-active' : ''
              }`}
              onClick={() => onStageModeChange('sandbox')}
            >
              <LabIcon width={14} height={14} />
              <span>Decision Sandbox</span>
            </button>
          </div>
        </div>
      </div>

      {/* FULL-WIDTH DEDICATED DECISION SANDBOX WORKSPACE STATE */}
      {stageMode === 'sandbox' ? (
        <div className="sandbox-stage">
          <div className="sandbox-stage__nav">
            <button
              type="button"
              className="text-link"
              onClick={() => onStageModeChange('dossier')}
            >
              <ArrowLeftIcon width={14} height={14} />
              <span>Back to Investigation Dossier</span>
            </button>
          </div>
          <DecisionSandboxPanel
            result={result}
            audit={audit}
            records={records}
            customerMessage={customerMessage}
            isOpen={true}
            embeddedStage={true}
            onSelectEvidence={(id) => {
              onSelectEvidence(id);
              onStageModeChange('dossier');
            }}
          />
        </div>
      ) : (
        /* GENUINE SPLIT-STAGE DOSSIER (Left Main 62% | Sticky Right Inspector 38%) */
        <div className="split-stage">
          {/* LEFT MAIN STAGE */}
          <div className="split-stage__main">
            {/* Evidence Reconciliation Ledger (includes verbatim Customer Complaint) */}
            <ReconciliationLedger
              audit={audit}
              records={records}
              customerMessage={customerMessage}
              selectedEvidenceId={selectedEvidenceId}
              onSelectEvidence={onSelectEvidence}
            />

            {/* Contextual Paired-Case Comparison */}
            {pairGroupId && showPaired && (
              <section ref={pairedRef} className="stage-section" aria-label="Contextual paired case comparison">
                <div className="section-rule-head">
                  <div>
                    <p className="kicker">Contextual Comparison</p>
                    <h2 className="heading-serif">
                      Paired Exhibit · <code className="mono">{pairGroupId}</code>
                    </h2>
                  </div>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setShowPaired(false)}
                  >
                    Hide comparison
                  </button>
                </div>
                <PairedCasesView
                  pairedGroups={pairedGroups}
                  records={records}
                  focusPairGroupId={pairGroupId}
                  onOpenCase={onOpenCase}
                />
              </section>
            )}

            {/* Collapsible Technical Audit Details */}
            <section className="audit-collapse stage-audit" aria-label="Technical Audit Details">
              <button
                type="button"
                className="audit-collapse__toggle"
                aria-expanded={auditOpen}
                aria-controls="technical-audit-panel"
                onClick={() => setAuditOpen((open) => !open)}
              >
                <div className="audit-collapse__title-wrap">
                  <span className="audit-collapse__title">Technical Audit Details</span>
                  <span className="audit-collapse__hint">
                    Evaluation ID, provider metadata, policy version, register state, and rule trace
                  </span>
                </div>
                <ChevronDownIcon
                  className={`audit-collapse__chevron ${auditOpen ? 'is-open' : ''}`}
                  width={16}
                  height={16}
                />
              </button>

              <div
                id="technical-audit-panel"
                className={`audit-collapse__panel ${auditOpen ? 'is-open' : ''}`}
                aria-hidden={!auditOpen}
              >
                <div className="audit-collapse__inner">
                  <div className="audit-grid">
                    <div className="audit-stat">
                      <span className="meta-label">Evaluation ID</span>
                      <code className="mono">{audit.evaluation_id || '—'}</code>
                    </div>
                    <div className="audit-stat">
                      <span className="meta-label">Decision Timestamp</span>
                      <code className="mono">{formattedTs || '—'}</code>
                    </div>
                    <div className="audit-stat">
                      <span className="meta-label">Policy Version</span>
                      <code className="mono">{audit.policy_version || '1.0.0'}</code>
                    </div>
                    <div className="audit-stat">
                      <span className="meta-label">Extraction Source</span>
                      <code className="mono">{extraction.source || 'Not recorded'}</code>
                      {extraction.degraded === true && (
                        <span className="mini-tag mini-tag--warn">
                          fallback ({extraction.error_code || 'degraded'})
                        </span>
                      )}
                      {typeof extraction.degraded !== 'boolean' && (
                        <span className="mini-tag">Fallback status: Not recorded</span>
                      )}
                    </div>
                    <div className="audit-stat">
                      <span className="meta-label">Provider / Model</span>
                      <code className="mono">{providerSummary || 'Not recorded'}</code>
                    </div>
                    <div className="audit-stat">
                      <span className="meta-label">Explanation Source</span>
                      <code className="mono">{audit.explanation_source || 'Not recorded'}</code>
                      {audit.explanation_fallback_reason ? (
                        <span className="mini-tag mini-tag--warn">
                          {audit.explanation_fallback_reason}
                        </span>
                      ) : audit.is_persisted ? (
                        <span className="mini-tag">Fallback reason: Not recorded</span>
                      ) : null}
                    </div>
                    <div className="audit-stat">
                      <span className="meta-label">Approval Register</span>
                      <code className="mono">{registerStatuses.approvals?.status || 'Not recorded'}</code>
                    </div>
                    <div className="audit-stat">
                      <span className="meta-label">Transaction Register</span>
                      <code className="mono">{registerStatuses.transactions?.status || 'Not recorded'}</code>
                    </div>
                    <div className="audit-stat">
                      <span className="meta-label">Stripped Authority Keys</span>
                      <code className="mono">{strippedSummary}</code>
                    </div>
                    <div className="audit-stat">
                      <span className="meta-label">Record Anomalies</span>
                      <code className="mono">{anomaliesSummary}</code>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* PERSISTENT STICKY RIGHT INSPECTOR */}
          <aside className="split-stage__inspector" aria-label="Decision and evidence inspector">
            {/* 1. Final Verdict Summary */}
            <div className={`inspector-verdict inspector-verdict--${result.decision}`}>
              <p className="kicker">Final Verdict</p>
              <h2 className="inspector-verdict__headline">
                {VERDICT_HEADLINES[result.decision] || 'Decision Summary'}
              </h2>
              <div className="inspector-verdict__badges">
                <DecisionBadge decision={result.decision} size="md" />
                <code className="reason-code">{result.reason_code}</code>
              </div>
              <p className="inspector-verdict__text">{result.reviewer_explanation}</p>

              <button
                type="button"
                className="btn btn--primary btn--full"
                onClick={() => onStageModeChange('sandbox')}
              >
                <LabIcon width={15} height={15} />
                <span>Explore this decision</span>
              </button>

              <div className="inspector-verdict__refs">
                <span className="meta-label">
                  Cited Evidence ({result.evidence_ids.length})
                </span>
                {result.evidence_ids.length === 0 ? (
                  <span className="muted small">None cited</span>
                ) : (
                  <div className="pill-row">
                    {result.evidence_ids.map((id) => (
                      <button
                        key={id}
                        type="button"
                        className={`evidence-pill ${selectedEvidenceId === id ? 'is-selected' : ''}`}
                        aria-pressed={selectedEvidenceId === id}
                        onClick={() => onSelectEvidence(id)}
                      >
                        {id}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {result.missing_fields?.length > 0 && (
                <div className="inspector-verdict__refs">
                  <span className="meta-label">Missing Required Fields</span>
                  <div className="pill-row">
                    {result.missing_fields.map((f) => (
                      <span key={f} className="missing-pill">{f}</span>
                    ))}
                  </div>
                </div>
              )}

              <div className="inspector-verdict__utils">
                <button
                  type="button"
                  className="text-link text-link--muted"
                  onClick={() => setShowJson((v) => !v)}
                >
                  {showJson ? 'Hide JSON' : 'View Decision JSON'}
                </button>
                <button
                  type="button"
                  className={`text-link text-link--muted ${copied ? 'is-copied' : ''}`}
                  onClick={handleCopyJson}
                >
                  {copied ? 'Copied ✓' : 'Copy JSON'}
                </button>
              </div>
              {showJson && (
                <pre className="json-preview">{JSON.stringify(decisionPayload, null, 2)}</pre>
              )}
            </div>

            {/* 2. Vertical Policy Gate Trace */}
            {ruleTrace.length > 0 && (
              <div className="inspector-block">
                <div className="inspector-block__head">
                  <span className="meta-label">Policy Gate Trace</span>
                  <span className="mono section-count">{ruleTrace.length} steps</span>
                </div>
                <ol className="gate-trace-vertical">
                  {ruleTrace.map((entry, idx) => {
                    const stepName = entry?.step || 'Not recorded';
                    const stepResult = entry?.result || 'Not recorded';
                    const isDecisive = idx === ruleTrace.length - 1;
                    return (
                      <li
                        key={`gate-${idx}`}
                        className={`gate-trace-item ${isDecisive ? 'is-decisive' : ''}`}
                      >
                        <span className="gate-trace-item__idx mono">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="gate-trace-item__body">
                          <code className="gate-trace-item__step mono">{stepName}</code>
                          <span className="gate-trace-item__res mono">{stepResult}</span>
                          {entry?.record_id && (
                            <button
                              type="button"
                              className="inline-ref mono"
                              onClick={() => onSelectEvidence(entry.record_id)}
                            >
                              {entry.record_id}
                            </button>
                          )}
                          {entry?.approval_id && (
                            <button
                              type="button"
                              className="inline-ref mono"
                              onClick={() => onSelectEvidence(entry.approval_id)}
                            >
                              {entry.approval_id}
                            </button>
                          )}
                          {Array.isArray(entry?.fields) && entry.fields.length > 0 && (
                            <span className="muted small">({entry.fields.join(', ')})</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            {/* 3. Live Evidence Record Inspector */}
            {inspectedRecord && (
              <div className="inspector-block">
                <div className="inspector-block__head">
                  <span className="meta-label">Record Inspector</span>
                  <span className="mono section-count">{inspectedRecord.type}</span>
                </div>
                <StructuredRecordCard record={inspectedRecord} />
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
