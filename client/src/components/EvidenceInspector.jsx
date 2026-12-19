import React from 'react';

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

export default function EvidenceInspector({ audit, result, records, selectedEvidenceId }) {
  if (!audit || !result) return null;

  const verifiedFacts = audit.verified_facts || [];
  const unverifiedClaims = audit.unverified_claims || [];
  const contradictions = audit.contradictions || [];
  const conflicts = audit.authoritative_conflicts || [];
  const anomalies = audit.record_anomalies || [];
  const ruleTrace = audit.rule_trace || [];
  const registerStatuses = audit.register_statuses || {};
  const extraction = audit.extraction || {};
  const inspectedRecord = lookupRecord(records, selectedEvidenceId);

  return (
    <section className="stack">
      {(conflicts.length > 0 || contradictions.length > 0 || anomalies.length > 0) && (
        <div className="card card--alert">
          <h2>Discrepancies & Conflicts</h2>
          {conflicts.map((c, idx) => (
            <div key={`conf-${idx}`} className="alert alert--escalate">
              <strong>Authoritative {c.record_type} conflict</strong> on{' '}
              <code>{c.field}</code> for <code>{c.entity_ref}</code>:{' '}
              {c.detail} Records: <code>{c.record_ids.join(', ')}</code>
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

      <div className="two-col">
        <div className="card fact-panel fact-panel--verified">
          <div className="panel-heading">
            <h3>Verified Facts</h3>
            <span className="status-tag status-tag--verified">Authoritative</span>
          </div>
          <p className="muted small">
            Established strictly from official policy and database records.
          </p>
          {verifiedFacts.length === 0 ? (
            <p className="muted small empty-note">No verified record facts established.</p>
          ) : (
            <ul className="fact-list">
              {verifiedFacts.map((fact, idx) => (
                <li key={`vf-${idx}`} className="fact-item">
                  <div className="fact-item__head">
                    <span className="fact-item__field">{fact.field}</span>
                    {fact.record_id && <code className="mini-code">{fact.record_id}</code>}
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
            <span className="status-tag status-tag--unverified">Untrusted Input</span>
          </div>
          <p className="muted small">
            Statements asserted by the customer. Never treated as established facts unless
            corroborated.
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

      {inspectedRecord && (
        <div className="card">
          <div className="panel-heading">
            <h3>
              Source Record: <code>{inspectedRecord.id}</code>
            </h3>
            <span className="mini-tag">{inspectedRecord.type}</span>
          </div>
          <pre className="json-preview">{JSON.stringify(inspectedRecord.data, null, 2)}</pre>
        </div>
      )}

      <div className="card">
        <h2>Audit & Pipeline Trace</h2>
        <div className="audit-grid">
          <div className="audit-stat">
            <span className="meta-label">Extraction Source</span>
            <code>{extraction.source || 'n/a'}</code>
            {extraction.degraded && (
              <span className="mini-tag mini-tag--warn">
                fallback ({extraction.error_code || 'degraded'})
              </span>
            )}
          </div>
          <div className="audit-stat">
            <span className="meta-label">Explanation Source</span>
            <code>{audit.explanation_source || 'n/a'}</code>
            {audit.explanation_fallback_reason && (
              <span className="mini-tag mini-tag--warn">
                {audit.explanation_fallback_reason}
              </span>
            )}
          </div>
          <div className="audit-stat">
            <span className="meta-label">Policy Version</span>
            <code>{audit.policy_version || '1.0.0'}</code>
          </div>
          <div className="audit-stat">
            <span className="meta-label">Approval Register</span>
            <code>{registerStatuses.approvals?.status || 'unknown'}</code>
          </div>
          <div className="audit-stat">
            <span className="meta-label">Transaction Register</span>
            <code>{registerStatuses.transactions?.status || 'unknown'}</code>
          </div>
          <div className="audit-stat">
            <span className="meta-label">Stripped Authority Keys</span>
            <code>
              {extraction.stripped_forbidden_fields?.length
                ? extraction.stripped_forbidden_fields.join(', ')
                : 'none'}
            </code>
          </div>
        </div>

        {ruleTrace.length > 0 && (
          <div className="trace-list">
            <h3>Deterministic Precedence Trace</h3>
            <ol>
              {ruleTrace.map((step, idx) => (
                <li key={`step-${idx}`}>
                  <code>{step.step}</code> → <strong>{step.result}</strong>
                  {step.record_id ? ` (${step.record_id})` : ''}
                  {step.approval_id ? ` (${step.approval_id})` : ''}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
