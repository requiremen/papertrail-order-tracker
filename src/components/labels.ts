import type { Service } from '@/domain/sla';
import type { OrderStage } from '@/domain/stages';

/** Staff-facing labels (the customer page uses its own wording from the domain). */
export const STAGE_LABELS: Record<OrderStage, string> = {
  RECEIVED: 'Received',
  DOCS_CHECKED: 'Docs checked',
  SUBMITTED: 'Submitted',
  ISSUED: 'Issued',
  DELIVERED: 'Delivered',
  ON_HOLD: 'On hold',
};

export const SERVICE_LABELS: Record<Service, string> = {
  POLICE_CERT: 'Police certificate',
  APOSTILLE: 'Apostille',
  FINGERPRINT: 'Fingerprinting',
};

/** "2027-01-11" -> "Mon 11 Jan 2027", formatted without touching timezones. */
export function formatDate(date: string | null): string {
  if (!date) return '—';
  const [y, m, d] = date.split('-').map(Number);
  // Build the date in UTC and format it in UTC so the day can never shift.
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
