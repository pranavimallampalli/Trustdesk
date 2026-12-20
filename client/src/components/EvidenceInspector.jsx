import React, { useEffect, useRef, useState } from 'react';
import ReconciliationLedger from './ReconciliationLedger.jsx';
import DecisionSandboxPanel from './DecisionSandboxPanel.jsx';
import PrecedenceStepper from './PrecedenceStepper.jsx';
import StructuredRecordCard from './StructuredRecordCard.jsx';
import { ChevronDownIcon } from './Icons.jsx';
import { formatDecisionTimestamp } from '../utils/format.js';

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

export default function EvidenceInspector({
  audit,
  result,
  records,
  customerMessage = '',
  selectedEvidenceId,
  evidenceSelectTick = 0,
  onSelectEvidence,
  sandboxOpen = false,
  sandboxFocusTick = 0,
  onToggleSandbox,
}) {
  const inspectorRef = useRef(null);
  const sandboxRef = useRef(null);
  const [isHighlighted, setIsHighlighted] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);

  useEffect(() => {
    setAuditOpen(false);
  }, [audit?.evaluation_id]);

  useEffect(() => {
    if (!evidenceSelectTick || !inspectorRef.current) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    inspectorRef.current.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'nearest',
    });
    setIsHighlighted(true);
    const t = setTimeout(() => setIsHighlighted(false), 700);
    return () => clearTimeout(t);
  }, [evidenceSelectTick]);

  useEffect(() => {
    if (!sandboxFocusTick || !sandboxRef.current) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    sandboxRef.current.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
    return undefined;
  }, [sandboxFocusTick]);

  if (!audit || !result) return null;

  const anomaliesRecorded = Array.isArray(audit.record_anomalies);
  const anomalies = anomaliesRecorded ? audit.record_anomalies : [];
  const ruleTrace = audit.rule_trace || [];
  const registerStatuses = audit.register_statuses || {};
  const extraction = audit.extraction || {};
  const formattedTs = formatDecisionTimestamp(audit.created_at);
  const providerSummary = [extraction.provider, extraction.model].filter(Boolean).join(' · ') || null;
  const extractionSourceLabel = extraction.source || 'Not recorded';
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

  return (
    <div className="stack-lg">
      {/* Evidence Reconciliation Ledger */}
      <ReconciliationLedger
        audit={audit}
        records={records}
        customerMessage={customerMessage}
        selectedEvidenceId={selectedEvidenceId}
        onSelectEvidence={onSelectEvidence}
      />

      {/* Deterministic Policy Checks */}
      <PrecedenceStepper ruleTrace={ruleTrace} decision={result.decision} />

      {/* Decision Sandbox Counterfactual Laboratory */}
      <div ref={sandboxRef}>
        <DecisionSandboxPanel
          result={result}
          audit={audit}
          records={records}
          customerMessage={customerMessage}
          isOpen={sandboxOpen}
          onToggleOpen={onToggleSandbox}
          onSelectEvidence={onSelectEvidence}
        />
      </div>

      {/* Evidence Record Inspector */}
      {inspectedRecord && (
        <section
          ref={inspectorRef}
          className={`panel record-inspector-card ${isHighlighted ? 'is-highlighted' : ''}`}
          aria-label="Evidence Record Inspector"
        >
          <div className="panel__head">
            <div>
              <p className="kicker">Source Inspection</p>
              <h2 className="panel__title-serif">Evidence Record Inspector</h2>
              <p className="muted small">
                Structured view of cited authoritative policy, transaction, and approval records.
              </p>
            </div>
            {citedRecords.length > 1 && (
              <div className="pill-row">
                {citedRecords.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    className={`evidence-pill ${inspectedRecord.id === rec.id ? 'is-selected' : ''}`}
                    onClick={() => onSelectEvidence && onSelectEvidence(rec.id)}
                  >
                    {rec.id}
                  </button>
                ))}
              </div>
            )}
          </div>
          <StructuredRecordCard record={inspectedRecord} />
        </section>
      )}

      {/* Technical Audit Details (collapsed by default) */}
      <section className="panel audit-collapse" aria-label="Technical Audit Details">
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
                <code className="mono">{extractionSourceLabel}</code>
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

            {ruleTrace.length > 0 && (
              <div className="audit-trace-box">
                <span className="meta-label">Processing Trace ({ruleTrace.length} steps)</span>
                <ol className="audit-trace-list">
                  {ruleTrace.map((entry, idx) => {
                    const stepName = entry?.step || 'Not recorded';
                    const stepResult = entry?.result || 'Not recorded';
                    const extras = [];
                    if (entry?.record_id) extras.push(`record ${entry.record_id}`);
                    if (entry?.approval_id) extras.push(`approval ${entry.approval_id}`);
                    if (Array.isArray(entry?.fields) && entry.fields.length > 0) {
                      extras.push(`fields: ${entry.fields.join(', ')}`);
                    }
                    return (
                      <li key={`trace-${idx}`}>
                        <code className="mini-code">{stepName}</code>
                        <span className="audit-trace-outcome">{stepResult}</span>
                        {extras.length > 0 && (
                          <span className="muted small"> ({extras.join(' · ')})</span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
