import React, { useEffect, useRef, useState } from 'react';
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
  selectedEvidenceId,
  evidenceSelectTick = 0,
  onSelectEvidence,
}) {
  const inspectorRef = useRef(null);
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

  if (!audit || !result) return null;

  const verifiedFacts = audit.verified_facts || [];
  const unverifiedClaims = audit.unverified_claims || [];
  const contradictions = audit.contradictions || [];
  const conflicts = audit.authoritative_conflicts || [];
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
    <section className="stack">
      {/* Horizontal Deterministic Precedence Stepper */}
      <PrecedenceStepper ruleTrace={ruleTrace} decision={result.decision} />

      {/* Discrepancies & Authoritative Conflicts */}
      {(conflicts.length > 0 || contradictions.length > 0 || anomalies.length > 0) && (
        <div className="card card--alert">
          <h2>Discrepancies &amp; Conflicts</h2>
          {conflicts.map((c, idx) => (
            <div key={`conf-${idx}`} className="alert alert--escalate">
              <strong>Authoritative {c.record_type} conflict</strong> on{' '}
              <code>{c.field}</code> for <code>{c.entity_ref}</code>: {c.detail}{' '}
              Records: <code>{c.record_ids.join(', ')}</code>
            </div>
          ))}
          {contradictions.map((c, idx) => (
            <div key={`contra-${idx}`} className="alert alert--reject">
              <strong>Claim contradiction ({c.claim_type}):</strong> {c.detail}
            </div>
          ))}
          {anomalies.map((a, idx) => (
            <div key={`anom-${idx}`} className="alert alert--escalate">
              <strong>Record anomaly ({a.record_id}):</strong> {a.issues.join('; ')}
            </div>
          ))}
        </div>
      )}

      {/* Side-by-Side Verified Facts vs Unverified Claims */}
      <div className="two-col">
        <div className="card fact-panel fact-panel--verified">
          <div className="panel-heading">
            <h3>Verified Facts</h3>
            <span className="status-tag status-tag--verified">Authoritative</span>
          </div>
          <p className="muted small">
            Established solely from official policy and database records.
          </p>
          {verifiedFacts.length === 0 ? (
            <p className="muted small empty-note">No verified record facts established.</p>
          ) : (
            <ul className="fact-list">
              {verifiedFacts.map((fact, idx) => (
                <li key={`vf-${idx}`} className="fact-item">
                  <div className="fact-item__head">
                    <span className="fact-item__field">{fact.field}</span>
                    {fact.record_id && (
                      <button
                        type="button"
                        className="mini-code-btn"
                        onClick={() => onSelectEvidence && onSelectEvidence(fact.record_id)}
                      >
                        {fact.record_id}
                      </button>
                    )}
                  </div>
                  <div className="fact-item__value">
                    {String(fact.value)}
                    {fact.currency ? ` ${fact.currency}` : ''}
                    {typeof fact.days_elapsed === 'number'
                      ? ` (${fact.days_elapsed} days elapsed)`
                      : ''}
                    {fact.max_amount !== undefined ? ` — cap ${fact.max_amount}` : ''}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card fact-panel fact-panel--unverified">
          <div className="panel-heading">
            <h3>Unverified Customer Claims</h3>
            <span className="status-tag status-tag--unverified">Untrusted</span>
          </div>
          <p className="muted small">
            Customer assertions are never promoted to fact without corroboration.
          </p>
          {unverifiedClaims.length === 0 ? (
            <p className="muted small empty-note">No standalone unverified claims recorded.</p>
          ) : (
            <ul className="fact-list">
              {unverifiedClaims.map((claim, idx) => (
                <li key={`uc-${idx}`} className="fact-item fact-item--dashed">
                  <div className="fact-item__head">
                    <span className="fact-item__field">{claim.claim_type}</span>
                    <span className="mini-tag">unverified</span>
                  </div>
                  <div className="fact-item__value">{String(claim.value)}</div>
                  {claim.reason && <div className="fact-item__note">{claim.reason}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Structured Policy / Transaction / Approval Evidence Card */}
      {inspectedRecord && (
        <div
          ref={inspectorRef}
          className={`card record-inspector-card ${isHighlighted ? 'is-highlighted' : ''}`}
        >
          <div className="card__header">
            <div>
              <h2>Evidence Record Inspector</h2>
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
        </div>
      )}

      {/* Collapsible Technical Audit Details (collapsed by default) */}
      <section className="card audit-collapse" aria-label="Technical Audit Details">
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
              Evaluation ID, provider &amp; processing metadata, policy version, and register state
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
                <code>{audit.evaluation_id || '—'}</code>
              </div>
              <div className="audit-stat">
                <span className="meta-label">Decision Timestamp</span>
                <code>{formattedTs || '—'}</code>
              </div>
              <div className="audit-stat">
                <span className="meta-label">Policy Version</span>
                <code>{audit.policy_version || '1.0.0'}</code>
              </div>
              <div className="audit-stat">
                <span className="meta-label">Extraction Source</span>
                <code>{extractionSourceLabel}</code>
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
                <code>{providerSummary || 'Not recorded'}</code>
              </div>
              <div className="audit-stat">
                <span className="meta-label">Explanation Source</span>
                <code>{audit.explanation_source || 'Not recorded'}</code>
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
                <code>{registerStatuses.approvals?.status || 'Not recorded'}</code>
              </div>
              <div className="audit-stat">
                <span className="meta-label">Transaction Register</span>
                <code>{registerStatuses.transactions?.status || 'Not recorded'}</code>
              </div>
              <div className="audit-stat">
                <span className="meta-label">Stripped Authority Keys</span>
                <code>{strippedSummary}</code>
              </div>
              <div className="audit-stat">
                <span className="meta-label">Record Anomalies</span>
                <code>{anomaliesSummary}</code>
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
    </section>
  );
}
