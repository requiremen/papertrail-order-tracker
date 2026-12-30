'use client';

import { useEffect, useState } from 'react';

interface HistoryEntry {
  id: number;
  action: string;
  field: string;
  fromValue: string | null;
  toValue: string | null;
  actor: string;
  createdAt: string;
}

const FIELD_LABELS: Record<string, string> = { stage: 'Stage', holdReason: 'Hold reason' };

/** Side panel listing every recorded change for one order, oldest first. */
export function HistoryDrawer({ reference, onClose }: { reference: string; onClose: () => void }) {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEntries(null);
    setError(null);
    fetch(`/api/orders/${encodeURIComponent(reference)}/history`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? 'Could not load history');
        setEntries(body.history);
      })
      .catch((e: Error) => setError(e.message));
  }, [reference]);

  return (
    <aside className="drawer" aria-label={`History for ${reference}`}>
      <div className="drawer-header">
        <h2>History · {reference}</h2>
        <button onClick={onClose}>Close</button>
      </div>
      <p className="muted">Changes made in this app. Imported state has no history.</p>
      {error && <p className="error">{error}</p>}
      {entries === null && !error && <p>Loading…</p>}
      {entries?.length === 0 && <p>No changes recorded yet.</p>}
      <ol className="history">
        {entries?.map((e) => (
          <li key={e.id}>
            <div className="muted">
              {new Date(e.createdAt).toLocaleString()} · {e.actor} · {e.action}
            </div>
            <div>
              {FIELD_LABELS[e.field] ?? e.field}: <code>{e.fromValue ?? '—'}</code> → <code>{e.toValue ?? '—'}</code>
            </div>
          </li>
        ))}
      </ol>
    </aside>
  );
}
