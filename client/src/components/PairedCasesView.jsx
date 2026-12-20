import React from 'react';
import DecisionBadge from './DecisionBadge.jsx';

function extractOrderRef(message) {
  const m = String(message || '').match(/\bORD-[A-Z0-9-]+\b/i);
  return m ? m[0].toUpperCase() : null;
}

function summarizeBackendEvidence(caseRecord, records) {
  const orderRef = extractOrderRef(caseRecord.customer_message);
  const txns = orderRef
    ? (records?.transactions || []).filter((t) => t.entity_ref?.toUpperCase() === orderRef)
    : [];
  const approvals = orderRef
    ? (records?.approvals || []).filter((a) => a.entity_ref?.toUpperCase() === orderRef)
    : [];
  const override = caseRecord.submitted_metadata?.register_overrides?.approvals || null;
  const regStatus = override || records?.register_statuses?.approvals?.status || 'available';

  let txnState = 'No transaction found';
  if (txns.length > 1) {
    txnState = `Conflict (${txns.map((t) => `${t.record_id}: ${t.refund_status}`).join(' vs ')})`;
  } else if (txns.length === 1) {
    const t = txns[0];
    txnState = `Delivered ${t.delivery_date || '—'} · ${t.amount.toFixed(2)} ${t.currency} · ${t.category}`;
  }

  let approvalState = 'No matching approval record';
  if (regStatus === 'unavailable') {
    approvalState = 'Register unavailable (cannot verify)';
  } else if (approvals.length > 1) {
    approvalState = `Conflict (${approvals.map((a) => `${a.approval_id}: ${a.status}`).join(' vs ')})`;
  } else if (approvals.length === 1) {
    const a = approvals[0];
    approvalState = `${a.approval_id}: ${a.status} (cap ${a.max_amount.toFixed(2)} ${a.currency})`;
  }

  return {
    orderRef,
    txns,
    approvals,
    regStatus,
    txnState,
    approvalState,
  };
}

function findDifferingKeys(evA, evB) {
  const diffs = [];
  if (evA.orderRef !== evB.orderRef) diffs.push('order_ref');
  if (evA.txnState !== evB.txnState) diffs.push('transaction_evidence');
  if (evA.regStatus !== evB.regStatus) diffs.push('approval_register_status');
  if (evA.approvalState !== evB.approvalState) diffs.push('approval_records');
  return diffs;
}

export default function PairedCasesView({
  pairedGroups,
  records,
  isLoading = false,
  onOpenCase,
  focusPairGroupId = null,
}) {
  const visibleGroups = focusPairGroupId
    ? pairedGroups.filter(([gid]) => gid === focusPairGroupId)
    : pairedGroups;
  if (isLoading && pairedGroups.length === 0) {
    return (
      <div className="stack" aria-busy="true">
        {[0, 1].map((i) => (
          <section key={i} className="card">
            <div className="skeleton skeleton--sm" />
            <div className="two-col">
              <div className="skeleton skeleton--row" />
              <div className="skeleton skeleton--row" />
            </div>
          </section>
        ))}
      </div>
    );
  }

  if (visibleGroups.length === 0) {
    return (
      <section className="panel empty-block">
        <p className="empty-block__title">No paired comparison available</p>
        <p className="muted small">
          Paired cases link two similar customer messages with different verified backend records.
        </p>
      </section>
    );
  }

  return (
    <div className="stack-lg">
      {!focusPairGroupId && (
        <section className="exhibit-banner">
          <div>
            <p className="kicker kicker--sand">Controlled Comparison Exhibits</p>
            <h2 className="exhibit-banner__title">
              Identical narratives. Opposing verified evidence. Divergent verdicts.
            </h2>
            <p className="muted-on-dark">
              Each exhibit pair tests whether TrustDesk ignores persuasive wording and anchors its
              outcome solely in authoritative transactions, approval records, and register health.
            </p>
          </div>
          <div className="exhibit-banner__badge">
            <span className="exhibit-banner__num">{visibleGroups.length}</span>
            <span className="exhibit-banner__lbl">Exhibit Pairs</span>
          </div>
        </section>
      )}

      {visibleGroups.map(([groupId, items], groupIdx) => {
        const summaries = items.map((item) => ({
          item,
          ev: summarizeBackendEvidence(item, records),
        }));
        const diffs =
          summaries.length >= 2 ? findDifferingKeys(summaries[0].ev, summaries[1].ev) : [];
        const hasTwo = summaries.length === 2;

        return (
          <section key={groupId} className="exhibit-plate">
            <div className="exhibit-plate__head">
              <div>
                <p className="eyebrow eyebrow--gold">
                  Exhibit {String(groupIdx + 1).padStart(2, '0')} · Comparative Case File
                </p>
                <h2 className="exhibit-plate__title">
                  <code className="mono">{groupId}</code>
                </h2>
              </div>
              <div className="pill-row">
                {diffs
                  .filter((d) => d !== 'order_ref')
                  .map((d) => (
                    <span key={d} className="diff-chip">
                      Diverges on: {d.replace(/_/g, ' ')}
                    </span>
                  ))}
              </div>
            </div>

            <div className={hasTwo ? 'exhibit-split' : 'two-col'}>
              {summaries.map(({ item, ev }, sideIdx) => {
                const evaluation = item.latest_evaluation;
                const txnDiff = diffs.includes('transaction_evidence');
                const aprDiff =
                  diffs.includes('approval_records') ||
                  diffs.includes('approval_register_status');
                const label = sideIdx === 0 ? 'Exhibit A' : sideIdx === 1 ? 'Exhibit B' : `Exhibit ${sideIdx + 1}`;

                return (
                  <React.Fragment key={item.case_id}>
                    {hasTwo && sideIdx === 1 && (
                      <div className="exhibit-spine" aria-hidden="true">
                        <span className="exhibit-spine__line" />
                        <span className="exhibit-spine__badge">VS</span>
                        <span className="exhibit-spine__line" />
                      </div>
                    )}
                    <article
                      className={`pair-panel ${
                        evaluation ? `pair-panel--${evaluation.decision}` : ''
                      }`}
                    >
                      <div className="pair-panel__head">
                        <div>
                          <span className="exhibit-tag">{label}</span>
                          <code className="queue-row__case-id">{item.case_id}</code>
                          {item.scenario_type && (
                            <span className="pair-panel__type">
                              {item.scenario_type.replace(/_/g, ' ')}
                            </span>
                          )}
                        </div>
                        <DecisionBadge decision={evaluation?.decision} size="md" />
                      </div>

                      <div className="pair-quote">
                        <span className="meta-label">Customer Narrative (Untrusted)</span>
                        <p className="small">{item.customer_message}</p>
                      </div>

                      <div className="pair-evidence-grid">
                        <div className={`pair-ev ${txnDiff ? 'is-diff' : ''}`}>
                          <span className="pair-ev__label">
                            Transaction Ledger {ev.orderRef ? `· ${ev.orderRef}` : ''}
                            {txnDiff && <span className="pair-ev__flag">Key Difference</span>}
                          </span>
                          <span className="pair-ev__val">{ev.txnState}</span>
                        </div>

                        <div className={`pair-ev ${aprDiff ? 'is-diff' : ''}`}>
                          <span className="pair-ev__label">
                            Approval Register · {ev.regStatus}
                            {aprDiff && <span className="pair-ev__flag">Key Difference</span>}
                          </span>
                          <span className="pair-ev__val">{ev.approvalState}</span>
                        </div>
                      </div>

                      {evaluation ? (
                        <div className="pair-panel__outcome">
                          <div>
                            <span className="meta-label">Deterministic Reason</span>
                            <code className="reason-code">{evaluation.reason_code}</code>
                          </div>
                          <p className="small editorial-prose">
                            {evaluation.reviewer_explanation}
                          </p>
                        </div>
                      ) : (
                        <p className="muted small empty-note">
                          Pending — open in workbench to evaluate explicitly.
                        </p>
                      )}

                      <div className="pair-panel__foot">
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => onOpenCase(item.case_id)}
                        >
                          {evaluation ? 'Inspect Full Dossier →' : 'Open in Composer →'}
                        </button>
                      </div>
                    </article>
                  </React.Fragment>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
