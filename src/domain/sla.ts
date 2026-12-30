import { addWorkingDays, workingDaysBetween, type CalendarDate } from './dates';
import type { OrderStage } from './stages';

export const SERVICES = ['POLICE_CERT', 'APOSTILLE', 'FINGERPRINT'] as const;
export type Service = (typeof SERVICES)[number];

/** Target turnaround per service, in working days. */
export const SERVICE_TARGET_WORKING_DAYS: Record<Service, number> = {
  POLICE_CERT: 10,
  APOSTILLE: 7,
  FINGERPRINT: 3,
};

/** "At risk" = due today or within this many working days. */
export const AT_RISK_WORKING_DAYS = 2;

/** Due date = receivedOn + target working days (Day 1 is the first working day after receivedOn). */
export function dueDate(receivedOn: CalendarDate, service: Service): CalendarDate {
  return addWorkingDays(receivedOn, SERVICE_TARGET_WORKING_DAYS[service]);
}

/**
 * SLA status of an order on a given day.
 *
 * Held orders are NOT exempt: the SLA clock keeps running while an order is on
 * hold, so a held order can be LATE or AT_RISK. The customer is still waiting,
 * and hiding a late order behind "on hold" is exactly how late orders get
 * noticed too late. The UI shows the hold as a separate badge. (See NOTES.md.)
 */
export type SlaStatus = 'DELIVERED' | 'LATE' | 'AT_RISK' | 'ON_TRACK';

export function slaStatus(stage: OrderStage, due: CalendarDate, today: CalendarDate): SlaStatus {
  if (stage === 'DELIVERED') return 'DELIVERED';
  if (due < today) return 'LATE';
  if (workingDaysBetween(today, due) <= AT_RISK_WORKING_DAYS) return 'AT_RISK';
  return 'ON_TRACK';
}

/** Working days past the due date (0 if not past due). */
export function workingDaysOverdue(due: CalendarDate, today: CalendarDate): number {
  return Math.max(0, workingDaysBetween(due, today));
}
