import type { CalendarDate } from './dates';
import { dueDate, slaStatus, type Service, type SlaStatus } from './sla';
import { isMissingHoldReason, nextStage, type OrderStage, type Stage } from './stages';

/** An order as the domain sees it (same fields as the database row). */
export interface Order {
  reference: string;
  customerName: string;
  email: string;
  service: Service;
  receivedOn: CalendarDate;
  stage: OrderStage;
  stageSince: CalendarDate;
  neededBy: CalendarDate | null;
  heldFrom: Stage | null;
  holdReason: string | null;
}

/** What the ops list needs: the order plus everything derived from it for a given day. */
export interface OrderSummary extends Order {
  dueDate: CalendarDate;
  slaStatus: SlaStatus;
  onHold: boolean;
  missingHoldReason: boolean;
  /** Customer needs it before our SLA due date. */
  neededByBeforeDue: boolean;
  /** Stage a MOVE should target next, or null if on hold / delivered. */
  nextStage: Stage | null;
  possibleDuplicateOf: string[];
}

export function summariseOrder(
  order: Order,
  today: CalendarDate,
  duplicates: Map<string, string[]> = new Map(),
): OrderSummary {
  const due = dueDate(order.receivedOn, order.service);
  return {
    ...order,
    dueDate: due,
    slaStatus: slaStatus(order.stage, due, today),
    onHold: order.stage === 'ON_HOLD',
    missingHoldReason: isMissingHoldReason(order),
    neededByBeforeDue: order.neededBy !== null && order.neededBy < due,
    nextStage: order.stage === 'ON_HOLD' ? null : nextStage(order.stage),
    possibleDuplicateOf: duplicates.get(order.reference) ?? [],
  };
}

export const STATUS_FILTERS = ['LATE', 'AT_RISK', 'LATE_OR_AT_RISK', 'ON_TRACK'] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export interface OrderFilters {
  stage?: OrderStage;
  status?: StatusFilter;
}

export function matchesFilters(order: OrderSummary, filters: OrderFilters): boolean {
  if (filters.stage && order.stage !== filters.stage) return false;
  switch (filters.status) {
    case undefined:
      return true;
    case 'LATE_OR_AT_RISK':
      return order.slaStatus === 'LATE' || order.slaStatus === 'AT_RISK';
    default:
      return order.slaStatus === filters.status;
  }
}

/** Ops list order: open orders by due date (most urgent first), delivered orders last. */
export function compareForOpsList(a: OrderSummary, b: OrderSummary): number {
  const aDone = a.stage === 'DELIVERED' ? 1 : 0;
  const bDone = b.stage === 'DELIVERED' ? 1 : 0;
  if (aDone !== bDone) return aDone - bDone;
  if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
  return a.reference.localeCompare(b.reference);
}

/** References are case-insensitive for lookups ("pt-1003 " finds PT-1003). */
export function normaliseReference(raw: string): string {
  return raw.trim().toUpperCase();
}
