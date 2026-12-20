import React, { useEffect, useMemo, useState } from 'react';
import DecisionBadge from './DecisionBadge.jsx';
import ReconciliationLedger from './ReconciliationLedger.jsx';
import {
  buildEvaluationBaseline,
  getAvailableScenarios,
  runCounterfactualSimulation,
} from '../utils/decisionSandbox.js';

function parseGateEntry(entryStr) {
  if (!entryStr || entryStr === 'Not reached') {
    return { gate: null, value: 'Not reached' };
  }
  const idx = entryStr.indexOf(': ');
  if (idx === -1) {
    return { gate: null, value: entryStr };
  }
  return {
    gate: entryStr.slice(0, idx),
    value: entryStr.slice(idx + 2),
  };
}

export default function DecisionSandboxPanel({
  result,
  audit,
  records,
  customerMessage = '',
  isOpen: controlledOpen,
  onToggleOpen = null,
  onSelectEvidence,
  embeddedStage = false,
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  const isControlled = typeof controlledOpen === 'boolean';
  const isOpen = embeddedStage ? true : isControlled ? controlledOpen : internalOpen;

  function setOpen(next) {
    if (onToggleOpen) onToggleOpen(next);
    if (!isControlled) setInternalOpen(next);
  }

  // Clear selected scenarios whenever switching investigations
  useEffect(() => {
    setSelectedIds([]);
    if (!isControlled) setInternalOpen(false);
  }, [result?.case_id, audit?.evaluation_id, isControlled]);

  const baselineInfo = useMemo(
    () =>
      buildEvaluationBaseline({
        result,
        audit,
        records,
        evaluationDate: audit?.submitted_at || null,
      }),
    [result, audit, records]
  );

  const scenarios = useMemo(
    () => (baselineInfo.parityOk ? getAvailableScenarios(baselineInfo.baseline) : []),
    [baselineInfo]
  );

  const simulation = useMemo(() => {
    if (!baselineInfo.parityOk || selectedIds.length === 0) return null;
    return runCounterfactualSimulation({
      baseline: baselineInfo.baseline,
      records,
      selectedScenarioIds: selectedIds,
    });
  }, [baselineInfo, records, selectedIds]);

  function toggleScenario(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function resetSimulation() {
    setSelectedIds([]);
  }

  // Never silently return null — explain clearly if exploration data is missing
  if (!result || !audit) {
    return (
      <section className="panel sandbox-shell" aria-label="Decision Sandbox">
        <div className="sandbox-shell__head">
          <div>
            <p className="kicker kicker--terracotta">Counterfactual Laboratory</p>
            <h2 className="panel__title-serif">Decision Sandbox</h2>
          </div>
        </div>
        <p className="muted">
          Decision exploration is unavailable because this investigation does not yet have a
          complete evaluation result and audit record.
        </p>
      </section>
    );
  }

  return (
    <section
      id="decision-sandbox-section"
      className="panel sandbox-shell"
      aria-label="Decision Sandbox Counterfactual Laboratory"
    >
      <div className="sandbox-shell__head">
        <div>
          <div className="sandbox-shell__kicker-row">
            <span className="kicker kicker--terracotta">Counterfactual Laboratory</span>
            <span className="sandbox-mode-pill mono">Isolated · No DB Writes · No LLM</span>
          </div>
          <h2 className="panel__title-serif">Decision Sandbox</h2>
          <p className="muted small">
            Explore how hypothetical changes to authoritative evidence alter deterministic policy
            gates without modifying records or the saved verdict.
          </p>
        </div>

        {!embeddedStage && (
          <button
            type="button"
            className={`btn btn--sm ${isOpen ? 'btn--secondary' : 'btn--primary'}`}
            aria-expanded={isOpen}
            aria-controls="decision-sandbox-lab"
            onClick={() => setOpen(!isOpen)}
          >
            {isOpen ? 'Collapse Sandbox' : 'Explore this decision'}
          </button>
        )}
      </div>

      {isOpen && (
        <div id="decision-sandbox-lab" className="sandbox-lab">
          {!baselineInfo.parityOk ? (
            <div className="sandbox-blocked" role="alert">
              <strong>Simulation Disabled — Historical Baseline Drift Detected</strong>
              <p className="small">
                Historical evaluations store record IDs rather than full record snapshots. Current
                records no longer reproduce this evaluation&apos;s exact baseline, so TrustDesk
                refuses to simulate against mismatched evidence.
              </p>
              <ul className="sandbox-error-list">
                {baselineInfo.parityErrors.map((err, i) => (
                  <li key={`perr-${i}`} className="small">{err}</li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              <div className="sandbox-baseline-note">
                <span className="mono">
                  {baselineInfo.isHistorical
                    ? 'RECONSTRUCTED HISTORICAL BASELINE (PARITY VERIFIED)'
                    : 'LIVE SESSION BASELINE (PARITY VERIFIED)'}
                </span>
                <span>
                  Original verdict and authoritative database records remain immutable.
                </span>
              </div>

              <div className="sandbox-compare-grid">
                <div className="sandbox-panel sandbox-panel--original">
                  <div className="sandbox-panel__head">
                    <span className="meta-label">Original Saved Decision</span>
                    <span className="status-tag status-tag--verified">Immutable</span>
                  </div>
                  <div className="sandbox-verdict-row">
                    <DecisionBadge decision={result.decision} size="md" />
                    <code className="reason-code">{result.reason_code}</code>
                  </div>
                  <p className="small muted">{result.reviewer_explanation}</p>
                </div>

                <div className="sandbox-panel sandbox-panel--simulated">
                  <div className="sandbox-panel__head">
                    <span className="meta-label">Simulated Decision</span>
                    <span className="sandbox-unsaved-badge">SIMULATED · NOT SAVED</span>
                  </div>
                  {simulation ? (
                    <>
                      <div className="sandbox-verdict-row">
                        <DecisionBadge decision={simulation.decisionResult.decision} size="md" />
                        <code className="reason-code">{simulation.decisionResult.reason_code}</code>
                      </div>
                      <p className="small">{simulation.explanation}</p>
                    </>
                  ) : (
                    <p className="small muted empty-note">
                      Select one or more hypothetical evidence scenarios below to recalculate the
                      deterministic outcome in memory.
                    </p>
                  )}
                </div>
              </div>

              <div className="sandbox-controls-box">
                <div className="sandbox-controls-box__head">
                  <span className="meta-label">Hypothetical Evidence Scenarios</span>
                  <div className="sandbox-btn-row">
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={selectedIds.length === 0}
                      onClick={resetSimulation}
                    >
                      Reset to Original Evidence
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={selectedIds.length === 0}
                      onClick={resetSimulation}
                    >
                      Clear Simulation
                    </button>
                  </div>
                </div>

                {scenarios.length === 0 ? (
                  <p className="muted small empty-note">
                    No applicable counterfactual toggles for this case&apos;s retrieved evidence.
                  </p>
                ) : (
                  <div
                    className="sandbox-scenario-grid"
                    role="group"
                    aria-label="Counterfactual scenarios"
                  >
                    {scenarios.map((sc) => {
                      const active = selectedIds.includes(sc.id);
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          className={`sandbox-scenario-btn ${active ? 'is-active' : ''}`}
                          aria-pressed={active}
                          onClick={() => toggleScenario(sc.id)}
                        >
                          <span className="sandbox-scenario-btn__title">{sc.title}</span>
                          <span className="sandbox-scenario-btn__desc">{sc.description}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {simulation && (
                <div className="sandbox-diff-box">
                  <div className="sandbox-panel__head">
                    <span className="meta-label">Decision Difference</span>
                    <span className="sandbox-unsaved-badge">
                      {simulation.decisionChanged ? 'OUTCOME CHANGED' : 'OUTCOME UNCHANGED'}
                    </span>
                  </div>

                  <div className="sandbox-diff-grid">
                    <div className="sandbox-diff-item">
                      <span className="meta-label">First Changed Policy Gate</span>
                      {simulation.firstChangedGate ? (() => {
                        const orig = parseGateEntry(simulation.firstChangedGate.originalResult);
                        const sim = parseGateEntry(simulation.firstChangedGate.simulatedResult);
                        const sameGate = Boolean(orig.gate && sim.gate && orig.gate === sim.gate);

                        if (sameGate) {
                          return (
                            <div className="sandbox-gate-change">
                              <code className="mini-code">{orig.gate}</code>
                              <span className="mono small">
                                {orig.value} → <strong>{sim.value}</strong>
                              </span>
                            </div>
                          );
                        }

                        return (
                          <div className="sandbox-gate-split">
                            <div className="sandbox-gate-split__row">
                              <span className="small muted">Original gate:</span>
                              <code className="mini-code">{orig.gate || 'Not reached'}</code>
                              <span className="small muted">Original result:</span>
                              <span className="mono small">{orig.value}</span>
                            </div>
                            <div className="sandbox-gate-split__row">
                              <span className="small muted">Simulated gate:</span>
                              <code className="mini-code">{sim.gate || 'Not reached'}</code>
                              <span className="small muted">Simulated result:</span>
                              <strong className="mono small">{sim.value}</strong>
                            </div>
                          </div>
                        );
                      })() : (
                        <span className="small muted">No rule gate diverged.</span>
                      )}
                    </div>

                    <div className="sandbox-diff-item">
                      <span className="meta-label">Decision Shift</span>
                      <span className="mono small">
                        {result.decision} ({result.reason_code}) →{' '}
                        <strong>
                          {simulation.decisionResult.decision} (
                          {simulation.decisionResult.reason_code})
                        </strong>
                      </span>
                    </div>
                  </div>

                  {simulation.evidenceDiffs.length > 0 && (
                    <div className="sandbox-evidence-diffs">
                      <span className="meta-label">Modified Evidence Inputs</span>
                      <ul className="sandbox-diff-list">
                        {simulation.evidenceDiffs.map((d, idx) => (
                          <li key={`ediff-${idx}`}>
                            <span className="sandbox-diff-label">{d.label}</span>
                            <code className="mini-code">{d.recordId}</code>
                            <span className="mono small">
                              Original: {d.originalValue} → Simulated:{' '}
                              <strong>{d.simulatedValue}</strong>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="sandbox-ledger-wrap">
                    <div className="sandbox-ledger-banner">
                      <span className="sandbox-unsaved-badge">SIMULATED · NOT SAVED</span>
                      <span className="small">
                        Counterfactual Evidence Reconciliation Ledger (authoritative records unchanged)
                      </span>
                    </div>
                    <ReconciliationLedger
                      audit={simulation.simulatedAudit}
                      records={simulation.simulatedRecords}
                      customerMessage={customerMessage}
                      onSelectEvidence={onSelectEvidence}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
