'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatDate, SERVICE_LABELS, STAGE_LABELS } from '@/components/labels';
import { StatusBadges } from '@/components/StatusBadges';
import type { ExcludedHold, RankedOrder } from '@/domain/priority';
import type { PRIORITY_WEIGHTS } from '@/domain/priorityWeights';

interface TodayResponse {
  today: string;
  weights: typeof PRIORITY_WEIGHTS;
  picks: RankedOrder[];
  excludedHolds: ExcludedHold[];
  totalOpenCount: number;
}

function formatBreakdown(score: RankedOrder['score']): string {
  const parts: string[] = [];
  if (score.slaPoints > 0) parts.push(`SLA ${score.slaPoints}`);
  if (score.neededByPoints > 0) parts.push(`Needed by ${score.neededByPoints}`);
  if (score.stagePoints > 0) parts.push(`Stage ${score.stagePoints}`);
  return parts.length > 0 ? parts.join(' + ') : 'No urgency points';
}

export default function TodaysTenPage() {
  const [data, setData] = useState<TodayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/today')
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? 'Could not load Today’s 10');
        setData(body);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <>
      <h1>Today&apos;s 10</h1>
      {data && (
        <p className="muted">
          Top {data.picks.length} of {data.totalOpenCount} open orders to work on first for {formatDate(data.today)}.
          Take actions from the <Link href="/">Ops orders</Link> page.
        </p>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {!data && !error && <p>Loading…</p>}

      {data && (
        <>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Reference</th>
                <th>Customer / Service</th>
                <th>Stage</th>
                <th>Due (SLA) / Needed by</th>
                <th>Status</th>
                <th>Score</th>
                <th>Why pick this order</th>
              </tr>
            </thead>
            <tbody>
              {data.picks.length === 0 && (
                <tr>
                  <td colSpan={8}>No open orders to prioritise today.</td>
                </tr>
              )}
              {data.picks.map((pick) => {
                const o = pick.order;
                return (
                  <tr key={o.reference}>
                    <td>
                      <strong>{pick.rank}</strong>
                    </td>
                    <td>
                      <strong>{o.reference}</strong>
                    </td>
                    <td>
                      {o.customerName}
                      <div className="muted small">{SERVICE_LABELS[o.service]}</div>
                    </td>
                    <td>{STAGE_LABELS[o.stage]}</td>
                    <td>
                      {formatDate(o.dueDate)}
                      {o.neededBy && <div className="muted small">Needed: {formatDate(o.neededBy)}</div>}
                    </td>
                    <td>
                      <StatusBadges order={o} />
                    </td>
                    <td>
                      <strong>{pick.score.total}</strong>
                      <div className="muted small">{formatBreakdown(pick.score)}</div>
                    </td>
                    <td>{pick.reason}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {data.excludedHolds.length > 0 && (
            <section className="card" style={{ maxWidth: 820 }}>
              <h2 style={{ marginTop: 0, fontSize: 16 }}>Skipped fresh holds ({data.excludedHolds.length})</h2>
              <p className="muted small">
                Orders on hold for fewer than {data.weights.STALE_HOLD_WORKING_DAYS} working days are left out so we
                don&apos;t burn morning slots chasing waits that are still fresh.
              </p>
              <ul style={{ marginBottom: 0 }}>
                {data.excludedHolds.map(({ order, workingDaysOnHold }) => (
                  <li key={order.reference}>
                    <strong>{order.reference}</strong> ({order.customerName}) — on hold {workingDaysOnHold}{' '}
                    {workingDaysOnHold === 1 ? 'working day' : 'working days'}
                    {order.holdReason ? `: “${order.holdReason}”` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card" style={{ maxWidth: 820 }}>
            <h2 style={{ marginTop: 0, fontSize: 16 }}>How this ranking works</h2>
            <p>
              Every open order (excluding delivered orders and holds younger than{' '}
              {data.weights.STALE_HOLD_WORKING_DAYS} working days) gets a transparent additive score defined in{' '}
              <code>src/domain/priorityWeights.ts</code>:
            </p>
            <ul style={{ marginBottom: 0 }}>
              <li>
                <strong>SLA urgency:</strong> overdue orders start at {data.weights.OVERDUE_BASE} +{' '}
                {data.weights.OVERDUE_PER_WORKING_DAY} per working day overdue. Orders due within{' '}
                {data.weights.DUE_SOON_WINDOW_WORKING_DAYS} working days score (
                {data.weights.DUE_SOON_WINDOW_WORKING_DAYS + 1} − days until due) ×{' '}
                {data.weights.DUE_SOON_PER_WORKING_DAY}.
              </li>
              <li>
                <strong>Customer needed-by pressure:</strong> past <code>neededBy</code> scores{' '}
                {data.weights.NEEDED_OVERDUE_BASE} + {data.weights.NEEDED_OVERDUE_PER_WORKING_DAY} per working day
                past; within {data.weights.NEEDED_SOON_WINDOW_WORKING_DAYS} working days scores (
                {data.weights.NEEDED_SOON_WINDOW_WORKING_DAYS + 1} − days until) ×{' '}
                {data.weights.NEEDED_SOON_PER_WORKING_DAY}.
              </li>
              <li>
                <strong>Stage quick-win bonus:</strong> Received {data.weights.STAGE_BONUS.RECEIVED}, Docs checked{' '}
                {data.weights.STAGE_BONUS.DOCS_CHECKED}, Submitted {data.weights.STAGE_BONUS.SUBMITTED}, Issued{' '}
                {data.weights.STAGE_BONUS.ISSUED}. Stale holds ({data.weights.STALE_HOLD_WORKING_DAYS}+ working days)
                get 0 stage points because they need unblocking first.
              </li>
              <li>
                <strong>Tie-breaker:</strong> earlier SLA due date, then reference number.
              </li>
            </ul>
          </section>
        </>
      )}
    </>
  );
}
