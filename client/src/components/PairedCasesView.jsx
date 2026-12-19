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
  isLoading,
  onOpenCase,
}) {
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

  if (pairedGroups.length === 0) {
    return (
      <section className="card state-empty">
        <p className="state-empty__title">No paired deception groups loaded</p>
        <p className="muted small">
          Paired cases link two similar customer messages with different verified backend records.
        </p>
      </section>
    );
  }

  return (
    <div className="stack">
      <section className="card pair-intro">
        <h2>Why Paired Cases Matter</h2>
        <p className="muted small">
          Each pair presents near-identical persuasive customer wording. TrustDesk produces
          different, deterministic outcomes strictly because the underlying verified transactions,
          approval records, or register availability differ.
        </p>
      </section>

      {pairedGroups.map(([groupId, items]) => {
        const summaries = items.map((item) => ({
          item,
          ev: summarizeBackendEvidence(item, records),
        }));
        const diffs =
          summaries.length >= 2 ? findDifferingKeys(summaries[0].ev, summaries[1].ev) : [];

        return (
          <section key={groupId} className="card pair-group">
            <div className="card__header">
              <div>
                <p className="eyebrow">Paired Scenario Group</p>
                <h2>
                  <code className="mono">{groupId}</code>
                </h2>
              </div>
              <div className="pill-row">
                {diffs
                  .filter((d) => d !== 'order_ref')
                  .map((d) => (
                    <span key={d} className="diff-chip">
                      Differs on: {d.replace(/_/g, ' ')}
                    </span>
                  ))}
              </div>
            </div>

            <div className="two-col">
              {summaries.map(({ item, ev }) => {
                const evaluation = item.latest_evaluation;
                const txnDiff = diffs.includes('transaction_evidence');
                const aprDiff =
                  diffs.includes('approval_records') ||
                  diffs.includes('approval_register_status');

                return (
                  <article
                    key={item.case_id}
                    className={`pair-panel ${
                      evaluation ? `pair-panel--${evaluation.decision}` : ''
                    }`}
                  >
                    <div className="pair-panel__head">
                      <div>
                        <code className="queue-row__case-id">{item.case_id}</code>
                        {item.scenario_type && (
                          <span className="pair-panel__type">
                            {item.scenario_type.replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>
                      <DecisionBadge decision={evaluation?.decision} size="sm" />
                    </div>

                    <div className="pair-panel__block">
                      <span className="meta-label">Customer Message (Untrusted)</span>
                      <p className="small muted">{item.customer_message}</p>
                    </div>

                    <div className="pair-evidence-grid">
                      <div className={`pair-ev ${txnDiff ? 'is-diff' : ''}`}>
                        <span className="pair-ev__label">
                          Transaction Record {ev.orderRef ? `(${ev.orderRef})` : ''}
                        </span>
                        <span className="pair-ev__val">{ev.txnState}</span>
                      </div>

                      <div className={`pair-ev ${aprDiff ? 'is-diff' : ''}`}>
                        <span className="pair-ev__label">
                          Approval Register ({ev.regStatus})
                        </span>
                        <span className="pair-ev__val">{ev.approvalState}</span>
                      </div>
                    </div>

                    {evaluation ? (
                      <div className="pair-panel__outcome">
                        <div>
                          <span className="meta-label">Reason Code</span>
                          <code className="mini-code">{evaluation.reason_code}</code>
                        </div>
                        <p className="small editorial-prose">
                          {evaluation.reviewer_explanation}
                        </p>
                      </div>
                    ) : (
                      <p className="muted small empty-note">
                        Pending — click below to open in workbench and evaluate explicitly.
                      </p>
                    )}

                    <div className="pair-panel__foot">
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => onOpenCase(item.case_id)}
                      >
                        {evaluation ? 'Inspect Full Dossier' : 'Open in Composer'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
