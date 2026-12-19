import React from 'react';

const LABELS = {
  approve: 'Approve',
  reject: 'Reject',
  request_info: 'Request Info',
  escalate: 'Escalate',
  pending: 'Not Evaluated',
};

export default function DecisionBadge({ decision, size = 'md' }) {
  const key = decision || 'pending';
  const label = LABELS[key] || key;
  return (
    <span className={`badge badge--${key} badge--${size}`}>
      <span className="badge__dot" aria-hidden="true" />
      {label}
    </span>
  );
}
