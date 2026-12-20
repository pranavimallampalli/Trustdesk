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

  if (!result || !audit) {
    return (
      <section className="lab-shell" aria-label="Decision Sandbox">
        <div className="lab-banner">
          <div>
            <span className="lab-badge">SIMULATED · NOT SAVED</span>
            <h2 className="lab-title">Decision Testing Sandbox</h2>
          </div>
        </div>
        <div className="lab-body">
          <p className="muted">
            Simulation is unavailable until this investigation has a completed evaluation result
            and audit record.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      id="decision-sandbox-section"
      className="lab-shell"
      aria-label="Decision Sandbox Controlled Testing Workspace"
    >
      {/* Distinctive Controlled Testing Workspace Banner */}
      <div className="lab-banner">
        <div className="lab-banner__left">
          <div className="lab-banner__tags">
            <span className="lab-badge">SIMULATED · NOT SAVED</span>
            <span className="lab-mode mono">
              In-Memory Only · Zero DB Writes · Deterministic Engine
            </span>
          </div>
          <h2 className="lab-title">Decision Testing Sandbox</h2>
          <p className="lab-subtitle">
            Toggle hypothetical evidence overrides to inspect exactly which policy gate changes
            the verdict. Saved records and case history are never modified.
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
        <div id="decision-sandbox-lab" className="lab-body">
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
              <div className="lab-baseline-strip">
                <span className="mono lab-baseline-strip__state">
                  {baselineInfo.isHistorical
                    ? 'PARITY VERIFIED · RECONSTRUCTED HISTORICAL BASELINE'
                    : 'PARITY VERIFIED · LIVE SESSION BASELINE'}
                </span>
                <span className="lab-baseline-strip__note">
                  Case <code className="mono">{result.case_id}</code> · {selectedIds.length} override{selectedIds.length === 1 ? '' : 's'} active
                </span>
              </div>

              {/* Side-by-Side Locked Baseline vs In-Memory Simulation */}
              <div className="lab-compare">
                <div className="lab-verdict-pane lab-verdict-pane--baseline">
                  <div className="lab-verdict-pane__head">
                    <span className="lab-pane-label">Saved Baseline</span>
                    <span className="lab-lock-tag mono">LOCKED</span>
                  </div>
                  <div className="lab-verdict-pane__badges">
                    <DecisionBadge decision={result.decision} size="md" />
                    <code className="reason-code">{result.reason_code}</code>
                  </div>
                  <p className="small lab-verdict-pane__desc">{result.reviewer_explanation}</p>
                </div>

                <div className="lab-compare__arrow" aria-hidden="true">→</div>

                <div
                  className={`lab-verdict-pane lab-verdict-pane--sim ${
                    simulation ? `lab-verdict-pane--outcome-${simulation.decisionResult.decision}` : ''
                  } ${simulation?.decisionChanged ? 'is-shifted' : ''}`}
                >
                  <div className="lab-verdict-pane__head">
                    <span className="lab-pane-label">Counterfactual Outcome</span>
                    <span className="lab-badge lab-badge--sm">SIMULATED · NOT SAVED</span>
                  </div>
                  {simulation ? (
                    <>
                      <div className="lab-verdict-pane__badges">
                        <DecisionBadge decision={simulation.decisionResult.decision} size="md" />
                        <code className="reason-code">{simulation.decisionResult.reason_code}</code>
                      </div>
                      <p className="small lab-verdict-pane__desc">{simulation.explanation}</p>
                    </>
                  ) : (
                    <p className="small muted empty-note">
                      Select one or more evidence scenarios below to compute the counterfactual
                      verdict in memory.
                    </p>
                  )}
                </div>
              </div>

              {/* Scenario Selector */}
              <div className="lab-scenarios">
                <div className="lab-scenarios__head">
                  <div>
                    <span className="meta-label">Select Hypothetical Evidence Overrides</span>
                    <p className="muted small">
                      Toggle combinations to observe deterministic gate precedence.
                    </p>
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={selectedIds.length === 0}
                      onClick={resetSimulation}
                    >
                      Reset to Baseline
                    </button>
                    <button
                      type="button"
                      className="btn btn--destructive-outline btn--sm"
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
                    className="lab-scenario-grid"
                    role="group"
                    aria-label="Counterfactual scenarios"
                  >
                    {scenarios.map((sc) => {
                      const active = selectedIds.includes(sc.id);
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          className={`lab-scenario-card ${active ? 'is-active' : ''}`}
                          aria-pressed={active}
                          onClick={() => toggleScenario(sc.id)}
                        >
                          <div className="lab-scenario-card__top">
                            <span className="lab-scenario-card__title">{sc.title}</span>
                            <span className="lab-scenario-card__pill mono">
                              {active ? 'ACTIVE' : 'OFF'}
                            </span>
                          </div>
                          <span className="lab-scenario-card__desc">{sc.description}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Diff Output */}
              {simulation && (
                <div className="lab-diff">
                  <div className="lab-diff__head">
                    <span className="meta-label">Gate &amp; Evidence Delta</span>
                    <span
                      className={`lab-delta-pill mono ${
                        simulation.decisionChanged ? 'is-changed' : 'is-same'
                      }`}
                    >
                      {simulation.decisionChanged ? 'OUTCOME CHANGED' : 'OUTCOME UNCHANGED'}
                    </span>
                  </div>

                  <div className="lab-diff__grid">
                    <div className="lab-diff__cell">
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

                    <div className="lab-diff__cell">
                      <span className="meta-label">Verdict Shift</span>
                      <span className="mono small lab-shift-line">
                        {result.decision} ({result.reason_code})
                        <span className="lab-shift-arrow"> → </span>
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
                      <span className="lab-badge lab-badge--sm">SIMULATED · NOT SAVED</span>
                      <span className="small">
                        Counterfactual Reconciliation Ledger — authoritative database records unchanged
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
