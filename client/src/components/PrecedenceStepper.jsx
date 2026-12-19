import React from 'react';

const STAGES = [
  {
    id: 'conflicts',
    label: 'Conflicts',
    steps: ['approval_conflict_check', 'transaction_conflict_check'],
  },
  {
    id: 'integrity',
    label: 'Integrity',
    steps: ['record_integrity_check'],
  },
  {
    id: 'register',
    label: 'Register',
    steps: ['transaction_register_check'],
  },
  {
    id: 'inputs',
    label: 'Inputs',
    steps: ['missing_required_fields_check'],
  },
  {
    id: 'order',
    label: 'Order',
    steps: ['transaction_lookup_check'],
  },
  {
    id: 'approval',
    label: 'Approval',
    steps: ['manager_approval_check'],
  },
  {
    id: 'policy',
    label: 'Policy',
    steps: [
      'duplicate_refund_check',
      'amount_cap_check',
      'category_eligibility_check',
      'high_value_escalation_check',
      'return_window_check',
      'standard_policy_eligibility',
    ],
  },
];

function resolveStageState(stage, trace) {
  const matches = trace.filter((item) => stage.steps.includes(item.step));
  if (matches.length === 0) {
    return { status: 'skipped', detail: 'Not reached' };
  }

  const last = matches[matches.length - 1];
  const r = last.result;

  if (r === 'clear' || r === 'available' || r === 'found') {
    return { status: 'pass', detail: r };
  }
  if (r === 'not_applicable') {
    return { status: 'neutral', detail: 'n/a' };
  }
  if (r === 'passed' || r === 'verified_active') {
    return { status: 'decided-approve', detail: r.replace(/_/g, ' ') };
  }
  if (r === 'triggered') {
    return { status: 'decided', detail: last.step.replace(/_check$/, '').replace(/_/g, ' ') };
  }
  if (r === 'unavailable' || r === 'not_found' || r === 'multiple_orders' || r === 'missing_date' || r === 'register_unavailable') {
    return { status: 'warn', detail: r.replace(/_/g, ' ') };
  }
  if (
    r === 'violated' ||
    r === 'revoked' ||
    r === 'expired' ||
    r === 'denied' ||
    r === 'scope_exceeded' ||
    r === 'action_mismatch' ||
    r === 'currency_mismatch' ||
    r === 'order_mismatch' ||
    r === 'customer_mismatch'
  ) {
    return { status: 'fail', detail: r.replace(/_/g, ' ') };
  }

  return { status: 'neutral', detail: String(r || '').replace(/_/g, ' ') };
}

export default function PrecedenceStepper({ ruleTrace = [], decision }) {
  if (!Array.isArray(ruleTrace) || ruleTrace.length === 0) {
    return null;
  }

  return (
    <div className="stepper-card" aria-label="Deterministic decision precedence evaluation">
      <div className="panel-heading">
        <h3>Deterministic Precedence Trace</h3>
        <span className="muted small">Evaluated left → right · stops at first decisive gate</span>
      </div>

      <div className="stepper-wrap">
        <ol className="stepper">
          {STAGES.map((stage, idx) => {
            const { status, detail } = resolveStageState(stage, ruleTrace);
            const isDecisive = status === 'decided' || status === 'decided-approve' || status === 'fail' || status === 'warn';
            return (
              <li
                key={stage.id}
                className={`stepper__item stepper__item--${status} ${
                  isDecisive && decision ? `stepper__item--tone-${decision}` : ''
                }`}
                aria-label={`${stage.label}: ${detail}`}
              >
                <div className="stepper__node">
                  <span className="stepper__num">{idx + 1}</span>
                </div>
                <span className="stepper__label">{stage.label}</span>
                <span className="stepper__detail">{detail}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
