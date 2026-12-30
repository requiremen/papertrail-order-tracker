import type { OrderSummary } from '@/domain/order';

const SLA_BADGES = {
  LATE: { label: 'Late', className: 'badge badge-late' },
  AT_RISK: { label: 'At risk', className: 'badge badge-risk' },
  ON_TRACK: { label: 'On track', className: 'badge badge-ok' },
  DELIVERED: { label: 'Delivered', className: 'badge badge-done' },
} as const;

/**
 * The SLA badge, plus an "On hold" badge when held. Holds do not stop the SLA
 * clock, so a held order can show both "On hold" and "Late".
 */
export function StatusBadges({ order }: { order: OrderSummary }) {
  const sla = SLA_BADGES[order.slaStatus];
  return (
    <span className="badges">
      {order.onHold && <span className="badge badge-hold">On hold</span>}
      <span className={sla.className}>{sla.label}</span>
    </span>
  );
}
