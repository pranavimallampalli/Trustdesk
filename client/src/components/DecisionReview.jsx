import React, { useState } from 'react';
import DecisionBadge from './DecisionBadge.jsx';
import { LabIcon } from './Icons.jsx';
import { formatDecisionTimestamp } from '../utils/format.js';

const VERDICT_HEADLINES = {
  approve: 'Request Approved on Verified Evidence',
  reject: 'Request Rejected Under Policy Rules',
  request_info: 'Additional Verification Required',
  escalate: 'Escalated for Senior Compliance Review',
};

export default function DecisionReview({
  result,
  decisionTimestamp = null,
  selectedEvidenceId,
  onSelectEvidence,
  onExploreDecision = null,
  sandboxOpen = false,
}) {
  const [showJson, setShowJson] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!result) return null;

  const formattedTs = formatDecisionTimestamp(decisionTimestamp);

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

  return (
    <section className={`dossier-card dossier-card--${result.decision}`} aria-label="Final decision dossier">
      <div className="dossier-head">
        <div className="dossier-head__main">
          <div className="dossier-kicker">
            <span className="kicker">Final Verdict · {result.case_id}</span>
            {formattedTs && (
              <span className="dossier-timestamp mono">{formattedTs}</span>
            )}
          </div>
          <h2 className="dossier-headline">
            {VERDICT_HEADLINES[result.decision] || 'Decision Summary'}
          </h2>
          <div className="dossier-verdict-row">
            <DecisionBadge decision={result.decision} size="lg" />
            <code className="reason-code">{result.reason_code}</code>
          </div>
        </div>

        <div className="dossier-head__side">
          <div className="dossier-cite-count" aria-label={`${result.evidence_ids.length} cited records`}>
            <span className="dossier-cite-count__num">{result.evidence_ids.length}</span>
            <span className="dossier-cite-count__lbl">Cited Records</span>
          </div>
          {onExploreDecision && (
            <button
              type="button"
              className="btn btn--primary btn--sm"
              aria-expanded={sandboxOpen}
              onClick={onExploreDecision}
            >
              <LabIcon width={15} height={15} />
              <span>{sandboxOpen ? 'Viewing Sandbox' : 'Explore this decision'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="dossier-body">
        <div className="dossier-explanation">
          <span className="meta-label">Reviewer Explanation</span>
          <p className="dossier-explanation__text">{result.reviewer_explanation}</p>
        </div>

        <div className="dossier-meta-grid">
          <div>
            <span className="meta-label">
              Traceable Evidence IDs ({result.evidence_ids.length})
            </span>
            {result.evidence_ids.length === 0 ? (
              <p className="muted small">None cited</p>
            ) : (
              <div className="pill-row">
                {result.evidence_ids.map((id) => {
                  const active = selectedEvidenceId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`evidence-pill ${active ? 'is-selected' : ''}`}
                      aria-pressed={active}
                      onClick={() => onSelectEvidence && onSelectEvidence(id)}
                      title={`Inspect ${id}`}
                    >
                      {id}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <span className="meta-label">
              Missing Required Fields ({result.missing_fields.length})
            </span>
            {result.missing_fields.length === 0 ? (
              <p className="muted small">None — all required fields satisfied</p>
            ) : (
              <div className="pill-row">
                {result.missing_fields.map((field) => (
                  <span key={field} className="missing-pill">
                    {field}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="dossier-footer">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => setShowJson((v) => !v)}
          >
            {showJson ? 'Hide Decision JSON' : 'View Decision JSON'}
          </button>
          <button
            type="button"
            className={`btn btn--ghost btn--sm ${copied ? 'btn--copied' : ''}`}
            aria-live="polite"
            onClick={handleCopyJson}
          >
            {copied ? 'Copied JSON ✓' : 'Copy JSON'}
          </button>
        </div>

        {showJson && (
          <pre className="json-preview">{JSON.stringify(decisionPayload, null, 2)}</pre>
        )}
      </div>
    </section>
  );
}
