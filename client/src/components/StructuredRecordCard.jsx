import React, { useState } from 'react';

function formatMoney(amount, currency = 'USD') {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  return `${amount.toFixed(2)} ${currency}`;
}

function humanizeRuleKey(key) {
  return key.replace(/_/g, ' ');
}

export default function StructuredRecordCard({ record, conflictLabel = null }) {
  const [showRaw, setShowRaw] = useState(false);

  if (!record || !record.data) return null;
  const { type, id, data } = record;

  return (
    <div className={`record-card ${conflictLabel ? 'record-card--conflict' : ''}`}>
      <div className="record-card__head">
        <div className="record-card__title">
          <span className="mini-tag">{type}</span>
          <code className="record-card__id">{id}</code>
          {conflictLabel && (
            <span className="record-conflict-pill">{conflictLabel}</span>
          )}
        </div>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => setShowRaw((v) => !v)}
        >
          {showRaw ? 'Structured View' : 'Raw JSON'}
        </button>
      </div>

      {showRaw ? (
        <pre className="json-preview">{JSON.stringify(data, null, 2)}</pre>
      ) : type === 'Policy' ? (
        <div className="record-card__body">
          <div className="record-card__subtitle">{data.title}</div>
          <p className="small muted">{data.body_text}</p>
          <dl className="kv-grid">
            <div>
              <dt>Category</dt>
              <dd>{data.category}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>
                <code className="mono">v{data.version}</code>
              </dd>
            </div>
            <div>
              <dt>Effective From</dt>
              <dd>
                <code className="mono">{data.effective_from || '—'}</code>
              </dd>
            </div>
            <div>
              <dt>Required Fields</dt>
              <dd>{(data.required_fields || []).join(', ') || 'none'}</dd>
            </div>
          </dl>
          {data.rules && Object.keys(data.rules).length > 0 && (
            <div className="rule-chips">
              {Object.entries(data.rules).map(([k, v]) => (
                <span key={k} className="rule-chip">
                  <span className="rule-chip__k">{humanizeRuleKey(k)}:</span>{' '}
                  <strong className="mono">
                    {Array.isArray(v) ? v.join(', ') : String(v)}
                  </strong>
                </span>
              ))}
            </div>
          )}
        </div>
      ) : type === 'Transaction' ? (
        <div className="record-card__body">
          {data.metadata?.item_name && (
            <div className="record-card__subtitle">{data.metadata.item_name}</div>
          )}
          <dl className="kv-grid">
            <div>
              <dt>Order Ref</dt>
              <dd>
                <code className="mono">{data.entity_ref}</code>
              </dd>
            </div>
            <div>
              <dt>Customer</dt>
              <dd>
                <code className="mono">{data.customer_id}</code>
              </dd>
            </div>
            <div>
              <dt>Amount Paid</dt>
              <dd className="mono">{formatMoney(data.amount, data.currency)}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{data.category}</dd>
            </div>
            <div>
              <dt>Fulfillment</dt>
              <dd>{data.status}</dd>
            </div>
            <div>
              <dt>Refund Status</dt>
              <dd>
                <span
                  className={`mini-tag ${
                    data.refund_status === 'refunded' ? 'mini-tag--warn' : ''
                  }`}
                >
                  {data.refund_status}
                </span>
              </dd>
            </div>
            <div>
              <dt>Purchase Date</dt>
              <dd>
                <code className="mono">{data.event_date || '—'}</code>
              </dd>
            </div>
            <div>
              <dt>Delivery Date</dt>
              <dd>
                <code className="mono">{data.delivery_date || '—'}</code>
              </dd>
            </div>
            <div>
              <dt>Source System</dt>
              <dd>
                <code className="mono">{data.source_system}</code>
              </dd>
            </div>
          </dl>
          {data.metadata?.note && (
            <p className="record-card__note">{data.metadata.note}</p>
          )}
        </div>
      ) : (
        <div className="record-card__body">
          <dl className="kv-grid">
            <div>
              <dt>Order Ref</dt>
              <dd>
                <code className="mono">{data.entity_ref}</code>
              </dd>
            </div>
            <div>
              <dt>Customer</dt>
              <dd>
                <code className="mono">{data.customer_id}</code>
              </dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <span
                  className={`status-tag ${
                    data.status === 'active'
                      ? 'status-tag--verified'
                      : 'status-tag--unverified'
                  }`}
                >
                  {data.status}
                </span>
              </dd>
            </div>
            <div>
              <dt>Approved By</dt>
              <dd>
                <code className="mono">{data.approved_by}</code>
              </dd>
            </div>
            <div>
              <dt>Action Scope</dt>
              <dd>{data.action_type}</dd>
            </div>
            <div>
              <dt>Max Amount</dt>
              <dd className="mono">{formatMoney(data.max_amount, data.currency)}</dd>
            </div>
            <div>
              <dt>Issued At</dt>
              <dd>
                <code className="mono">{data.issued_at || '—'}</code>
              </dd>
            </div>
            <div>
              <dt>Expires At</dt>
              <dd>
                <code className="mono">{data.expires_at || '—'}</code>
              </dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>
                <code className="mono">{data.source_system}</code>
              </dd>
            </div>
          </dl>
          {data.notes && <p className="record-card__note">{data.notes}</p>}
        </div>
      )}
    </div>
  );
}
