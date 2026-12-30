'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { HistoryDrawer } from '@/components/HistoryDrawer';
import { formatDate, SERVICE_LABELS, STAGE_LABELS } from '@/components/labels';
import { StatusBadges } from '@/components/StatusBadges';
import { useActorName } from '@/components/useActorName';
import type { OrderSummary, StatusFilter } from '@/domain/order';
import { ORDER_STAGES, type OrderStage, type StageAction } from '@/domain/stages';

const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  LATE_OR_AT_RISK: 'Late or at risk',
  LATE: 'Late',
  AT_RISK: 'At risk',
  ON_TRACK: 'On track',
};

/** Which order has the reason form open, and whether it is a new hold or fixing a reason. */
type ReasonForm = { reference: string; type: 'HOLD' | 'SET_HOLD_REASON'; reason: string };

export default function OpsOrdersPage() {
  const [actor, setActor] = useActorName();
  const [stage, setStage] = useState<OrderStage | ''>('');
  const [status, setStatus] = useState<StatusFilter | ''>('');
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [today, setToday] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reasonForm, setReasonForm] = useState<ReasonForm | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (stage) params.set('stage', stage);
    if (status) params.set('status', status);
    const res = await fetch(`/api/orders?${params}`);
    const body = await res.json();
    if (!res.ok) {
      setError(body.error ?? 'Could not load orders');
      return;
    }
    setOrders(body.orders);
    setToday(body.today);
  }, [stage, status]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(reference: string, action: StageAction) {
    if (!actor.trim()) {
      setError('Enter your name at the top before making changes.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(reference)}/actions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...action, actor }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(`${reference}: ${body.error}`);
      } else {
        setReasonForm(null);
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Orders</h1>
      <p className="muted">
        Today is {formatDate(today)}. Due dates count working days (Mon–Fri) from the received date.
      </p>

      <div className="toolbar">
        <label>
          Your name{' '}
          <input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="Recorded in history" />
        </label>
        <label>
          Stage{' '}
          <select value={stage} onChange={(e) => setStage(e.target.value as OrderStage | '')}>
            <option value="">All stages</option>
            {ORDER_STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status{' '}
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter | '')}>
            <option value="">Any status</option>
            {Object.entries(STATUS_FILTER_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p className="error" role="alert">
          {error} <button onClick={() => setError(null)}>Dismiss</button>
        </p>
      )}

      {orders === null ? (
        <p>Loading…</p>
      ) : (
        <table className="orders">
          <thead>
            <tr>
              <th>Reference</th>
              <th>Customer</th>
              <th>Service</th>
              <th>Stage</th>
              <th>Due (SLA)</th>
              <th>Status</th>
              <th>Needed by</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {orders.length === 0 && (
              <tr>
                <td colSpan={8}>No orders match these filters.</td>
              </tr>
            )}
            {orders.map((o) => (
              <Fragment key={o.reference}>
                <tr>
                  <td>
                    <strong>{o.reference}</strong>
                    {o.possibleDuplicateOf.length > 0 && (
                      <div className="flag">Possible duplicate of {o.possibleDuplicateOf.join(', ')}</div>
                    )}
                    {o.missingHoldReason && <div className="flag">Hold reason missing</div>}
                  </td>
                  <td>
                    {o.customerName}
                    <div className="muted small">{o.email}</div>
                  </td>
                  <td>{SERVICE_LABELS[o.service]}</td>
                  <td>
                    {STAGE_LABELS[o.stage]}
                    {o.onHold && o.heldFrom && <div className="muted small">from {STAGE_LABELS[o.heldFrom]}</div>}
                    {o.onHold && o.holdReason && <div className="small">“{o.holdReason}”</div>}
                    <div className="muted small">since {formatDate(o.stageSince)}</div>
                  </td>
                  <td>{formatDate(o.dueDate)}</td>
                  <td>
                    <StatusBadges order={o} />
                  </td>
                  <td>
                    {formatDate(o.neededBy)}
                    {o.neededByBeforeDue && o.stage !== 'DELIVERED' && (
                      <div className="flag">Before SLA due date</div>
                    )}
                  </td>
                  <td className="actions">
                    {o.nextStage && (
                      <button
                        disabled={busy}
                        onClick={() => act(o.reference, { type: 'MOVE', toStage: o.nextStage! })}
                      >
                        Move to {STAGE_LABELS[o.nextStage]}
                      </button>
                    )}
                    {!o.onHold && o.stage !== 'DELIVERED' && (
                      <button
                        disabled={busy}
                        onClick={() => setReasonForm({ reference: o.reference, type: 'HOLD', reason: '' })}
                      >
                        Hold…
                      </button>
                    )}
                    {o.onHold && o.missingHoldReason && (
                      <button
                        disabled={busy}
                        onClick={() => setReasonForm({ reference: o.reference, type: 'SET_HOLD_REASON', reason: '' })}
                      >
                        Add hold reason…
                      </button>
                    )}
                    {o.onHold && (
                      <button
                        disabled={busy || o.missingHoldReason}
                        title={o.missingHoldReason ? 'Add the missing hold reason first' : undefined}
                        onClick={() => act(o.reference, { type: 'RESUME' })}
                      >
                        Resume
                      </button>
                    )}
                    <button onClick={() => setHistoryFor(o.reference)}>History</button>
                  </td>
                </tr>

                {reasonForm?.reference === o.reference && (
                  <tr className="reason-row">
                    <td colSpan={8}>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          act(o.reference, { type: reasonForm.type, reason: reasonForm.reason });
                        }}
                      >
                        <label>
                          {reasonForm.type === 'HOLD'
                            ? `Why is ${o.reference} going on hold?`
                            : `Why was ${o.reference} put on hold?`}{' '}
                          <input
                            autoFocus
                            size={50}
                            value={reasonForm.reason}
                            onChange={(e) => setReasonForm({ ...reasonForm, reason: e.target.value })}
                            placeholder="Internal only – customers never see this"
                          />
                        </label>{' '}
                        <button type="submit" disabled={busy}>
                          {reasonForm.type === 'HOLD' ? 'Put on hold' : 'Save reason'}
                        </button>{' '}
                        <button type="button" onClick={() => setReasonForm(null)}>
                          Cancel
                        </button>
                      </form>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}

      {historyFor && <HistoryDrawer reference={historyFor} onClose={() => setHistoryFor(null)} />}
    </>
  );
}
