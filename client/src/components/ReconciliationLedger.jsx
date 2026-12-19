import React from 'react';
import { ASSESSMENT_META, buildReconciliationRows } from '../utils/reconciliation.js';

export default function ReconciliationLedger({
  audit,
  records = null,
  customerMessage = '',
  selectedEvidenceId = null,
  onSelectEvidence,
}) {
  const { claimRows, contextFacts } = buildReconciliationRows({ audit, records });
  const hasMessage = typeof customerMessage === 'string' && customerMessage.trim().length > 0;

  return (
    <section className="card recon-card" aria-label="Evidence Reconciliation Ledger">
      <div className="recon-card__head">
        <div>
          <p className="eyebrow eyebrow--gold">Side-by-Side Verification</p>
          <h2>Evidence Reconciliation Ledger</h2>
        </div>
        <span className="recon-count mono">
          {claimRows.length} item{claimRows.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Original verbatim customer message kept strictly separate from extracted claims */}
      <div className="recon-source-box">
        <div className="recon-source-box__head">
          <span className="meta-label">Original Customer Statement</span>
          <span className="recon-unverified-tag">UNVERIFIED · Verbatim</span>
        </div>
        {hasMessage ? (
          <blockquote className="recon-source-box__text">{customerMessage}</blockquote>
        ) : (
          <p className="muted small empty-note">
            Original customer statement not available for this evaluation view.
          </p>
        )}
      </div>

      {/* 3-Column Reconciliation Table */}
      {claimRows.length === 0 ? (
        <div className="recon-empty">
          <p className="muted small">
            No structured customer claims or conflicts were recorded for this evaluation.
            Inspect the authoritative record context and deterministic decision trace below.
          </p>
        </div>
      ) : (
        <div className="recon-table" role="table" aria-label="Customer claims compared against authoritative records">
          <div className="recon-table__head" role="row">
            <div role="columnheader">Customer Claim</div>
            <div role="columnheader">Assessment</div>
            <div role="columnheader">Verified Records</div>
          </div>

          {claimRows.map((row) => {
            const meta = ASSESSMENT_META[row.assessment] || ASSESSMENT_META.see_trace;
            return (
              <div
                key={row.id}
                role="row"
                className={`recon-row recon-row--${meta.tone}`}
              >
                {/* Column 1: Customer Claim (dashed untrusted surface) */}
                <div className="recon-cell recon-cell--claim" role="cell">
                  <span className="recon-col-label" aria-hidden="true">Customer Claim</span>
                  {row.claim.present ? (
                    <div className="recon-claim-box">
                      <div className="recon-claim-box__top">
                        <span className="recon-claim-box__label">{row.claim.label}</span>
                        <span className="recon-unverified-tag">UNVERIFIED</span>
                      </div>
                      {row.claim.quote && (
                        <blockquote className="recon-claim-box__quote">
                          “{row.claim.quote}”
                        </blockquote>
                      )}
                      {row.claim.value && (
                        <div className="recon-claim-box__val">{row.claim.value}</div>
                      )}
                    </div>
                  ) : (
                    <div className="recon-claim-none">
                      <span className="recon-claim-box__label">{row.claim.label}</span>
                      <span className="muted small">
                        {row.claim.note || 'No matching extracted claim'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Column 2: Assessment */}
                <div className="recon-cell recon-cell--assessment" role="cell">
                  <span className="recon-col-label" aria-hidden="true">Assessment</span>
                  <span className={`recon-pill recon-pill--${meta.tone}`}>
                    {meta.label}
                  </span>
                  {row.note && <p className="recon-assessment-note">{row.note}</p>}
                </div>

                {/* Column 3: Verified Records (solid surface + monospace values + clickable ID) */}
                <div className="recon-cell recon-cell--record" role="cell">
                  <span className="recon-col-label" aria-hidden="true">Verified Records</span>
                  {row.records.length === 0 ? (
                    <span className="recon-record-none">
                      {row.assessment === 'see_trace'
                        ? 'Refer to decision trace'
                        : 'No authoritative record linked'}
                    </span>
                  ) : (
                    <div className="recon-record-stack">
                      {row.records.map((rec, i) => {
                        const isSelected = rec.recordId && selectedEvidenceId === rec.recordId;
                        return (
                          <div key={`${row.id}-rec-${i}`} className="recon-record-box">
                            <div className="recon-record-box__head">
                              <span className="recon-record-field">{rec.field}</span>
                              {rec.recordId && (
                                <button
                                  type="button"
                                  className={`recon-ref-btn ${isSelected ? 'is-selected' : ''}`}
                                  aria-pressed={isSelected}
                                  onClick={() => onSelectEvidence && onSelectEvidence(rec.recordId)}
                                  title={`Inspect ${rec.recordType} ${rec.recordId}`}
                                >
                                  <span className="recon-ref-type">{rec.recordType}</span>
                                  <span className="mono">{rec.recordId}</span>
                                </button>
                              )}
                            </div>
                            <div className="recon-record-val mono">{rec.value}</div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Standalone Authoritative Facts not tied to an extracted claim */}
      {contextFacts.length > 0 && (
        <div className="recon-context">
          <div className="recon-context__head">
            <span className="meta-label">Additional Authoritative Record Context</span>
            <span className="muted small">
              Verified fields without a paired extracted claim
            </span>
          </div>
          <div className="recon-context-grid">
            {contextFacts.map((fact) => {
              const isSelected = fact.recordId && selectedEvidenceId === fact.recordId;
              return (
                <div key={fact.id} className="recon-context-item">
                  <div className="recon-record-box__head">
                    <span className="recon-record-field">{fact.field}</span>
                    {fact.recordId && (
                      <button
                        type="button"
                        className={`recon-ref-btn ${isSelected ? 'is-selected' : ''}`}
                        aria-pressed={isSelected}
                        onClick={() => onSelectEvidence && onSelectEvidence(fact.recordId)}
                        title={`Inspect ${fact.recordType} ${fact.recordId}`}
                      >
                        <span className="recon-ref-type">{fact.recordType}</span>
                        <span className="mono">{fact.recordId}</span>
                      </button>
                    )}
                  </div>
                  <div className="recon-record-val mono">{fact.value}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="recon-footnote">
        Customer statements remain <strong>UNVERIFIED</strong> even when a value matches an
        authoritative record. Final decisions are governed solely by deterministic policy rules.
      </p>
    </section>
  );
}
