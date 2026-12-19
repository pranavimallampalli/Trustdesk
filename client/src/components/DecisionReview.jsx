import React, { useState } from 'react';
import DecisionBadge from './DecisionBadge.jsx';

export default function DecisionReview({
  result,
  selectedEvidenceId,
  onSelectEvidence,
}) {
  const [showJson, setShowJson] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!result) return null;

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
    <section className={`card decision-card decision-card--${result.decision}`}>
      <div className="decision-card__top">
        <div>
          <p className="eyebrow">Decision Dossier · Deterministic Verdict</p>
          <div className="decision-card__heading">
            <DecisionBadge decision={result.decision} size="lg" />
            <code className="reason-code">{result.reason_code}</code>
          </div>
        </div>
        <div className="decision-card__meta">
          <span className="meta-label">Case ID</span>
          <code className="meta-value">{result.case_id}</code>
        </div>
      </div>

      <div className="decision-card__explanation">
        <h3>Reviewer Explanation</h3>
        <p className="editorial-prose">{result.reviewer_explanation}</p>
      </div>

      <div className="decision-card__grid">
        <div>
          <span className="meta-label">
            Evidence Citations ({result.evidence_ids.length})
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
            Missing Fields ({result.missing_fields.length})
          </span>
          {result.missing_fields.length === 0 ? (
            <p className="muted small">None — all required information verified</p>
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
    </section>
  );
}
