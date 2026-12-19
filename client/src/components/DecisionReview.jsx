import React, { useState } from 'react';
import DecisionBadge from './DecisionBadge.jsx';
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
}) {
  const [showJson, setShowJson] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!result) return null;

  const formattedTs = formatDecisionTimestamp(decisionTimestamp);

  const exactContract = {
    case_id: result.case_id,
    decision: result.decision,
    reason_code: result.reason_code,
    evidence_ids: result.evidence_ids,
    missing_fields: result.missing_fields,
    reviewer_explanation: result.reviewer_explanation,
  };

  async function handleCopyJson() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(exactContract, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className={`dossier-card dossier-card--${result.decision}`}>
      {/* Rich Midnight-Navy Dossier Masthead */}
      <div className="dossier-masthead">
        <div className="dossier-masthead__left">
          <div className="dossier-kicker">
            <span className="gold-rule" aria-hidden="true" />
            <span>Official Decision Dossier · {result.case_id}</span>
          </div>
          <h2 className="dossier-headline">
            {VERDICT_HEADLINES[result.decision] || 'Decision Summary'}
          </h2>
          <div className="decision-card__heading">
            <DecisionBadge decision={result.decision} size="lg" />
            <code className="dossier-reason-code">{result.reason_code}</code>
            {formattedTs && (
              <span className="dossier-timestamp" title="Decision timestamp">
                {formattedTs}
              </span>
            )}
          </div>
        </div>

        <div className="dossier-seal" aria-label={`${result.evidence_ids.length} authoritative citations`}>
          <span className="dossier-seal__num">{result.evidence_ids.length}</span>
          <span className="dossier-seal__lbl">Citations</span>
        </div>
      </div>

      <div className="dossier-body">
        <div className="dossier-explanation">
          <span className="meta-label">Grounded Reviewer Explanation</span>
          <p className="editorial-prose editorial-prose--lead">{result.reviewer_explanation}</p>
        </div>

        <div className="decision-card__grid">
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

        <div className="decision-card__footer">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => setShowJson((v) => !v)}
          >
            {showJson ? 'Hide 6-Field Contract JSON' : 'View 6-Field Contract JSON'}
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
          <pre className="json-preview">{JSON.stringify(exactContract, null, 2)}</pre>
        )}
      </div>
    </section>
  );
}
