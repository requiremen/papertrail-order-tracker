'use client';

import { useState } from 'react';
import { formatDate } from '@/components/labels';
import type { CustomerOrderView } from '@/domain/customerStatus';

const STEP_MARKER = {
  done: '✓',
  current: '●',
  todo: '○',
} as const;

export default function TrackOrderPage() {
  const [reference, setReference] = useState('');
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<CustomerOrderView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference, email }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? 'Could not check order status right now.');
        return;
      }
      setResult(body.order);
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Track your order</h1>
      <p className="muted">Enter the order reference and email address used when you placed your order.</p>

      <form className="card stack" onSubmit={onSubmit}>
        <label>
          Order reference
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="e.g. PT-1001"
            autoComplete="off"
            required
          />
        </label>
        <label>
          Email address
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            required
          />
        </label>
        <div>
          <button type="submit" disabled={busy}>
            {busy ? 'Checking…' : 'Check status'}
          </button>
        </div>
      </form>

      {error && (
        <p className="error" role="alert" style={{ maxWidth: 640 }}>
          {error}
        </p>
      )}

      {result && (
        <section className="card" aria-live="polite">
          <div className="muted small">
            {result.reference} · {result.serviceLabel}
          </div>
          <h2 style={{ marginTop: 6, marginBottom: 8 }}>{result.headline}</h2>
          <p>{result.detail}</p>

          <ol className="steps" aria-label="Order progress">
            {result.steps.map((step) => (
              <li key={step.label} className={step.state}>
                {STEP_MARKER[step.state]} {step.label}
                {step.state === 'current' && result.onHold ? ' (paused)' : ''}
              </li>
            ))}
          </ol>

          {result.deliveredOn && (
            <p>
              <strong>Delivered on {formatDate(result.deliveredOn)}.</strong>
            </p>
          )}

          {result.estimatedDate && (
            <p>
              <strong>Estimated completion: {formatDate(result.estimatedDate)}</strong>
              {result.estimatedNote && <div className="muted small">{result.estimatedNote}</div>}
            </p>
          )}

          <p className="muted small" style={{ marginBottom: 0 }}>
            Questions? Email <a href={`mailto:${result.supportEmail}`}>{result.supportEmail}</a> and quote{' '}
            <strong>{result.reference}</strong>.
          </p>
        </section>
      )}
    </>
  );
}
