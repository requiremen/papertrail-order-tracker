import { workingDaysBetween, type CalendarDate } from './dates';
import { findPossibleDuplicates } from './duplicates';
import { summariseOrder, type Order, type OrderSummary } from './order';
import { PRIORITY_WEIGHTS } from './priorityWeights';
import { workingDaysOverdue } from './sla';

export interface ScoreBreakdown {
  slaPoints: number;
  neededByPoints: number;
  stagePoints: number;
  total: number;
}

export interface RankedOrder {
  rank: number;
  order: OrderSummary;
  score: ScoreBreakdown;
  reason: string;
  workingDaysOnHold: number | null;
}

export interface ExcludedHold {
  order: OrderSummary;
  workingDaysOnHold: number;
}

export interface TodaysTenResult {
  picks: RankedOrder[];
  excludedHolds: ExcludedHold[];
  totalOpenCount: number;
}

function pluralDays(n: number): string {
  return n === 1 ? '1 working day' : `${n} working days`;
}

function scoreSla(dueDate: CalendarDate, today: CalendarDate): { points: number; clause: string | null } {
  if (dueDate < today) {
    const overdue = workingDaysOverdue(dueDate, today);
    return {
      points: PRIORITY_WEIGHTS.OVERDUE_BASE + overdue * PRIORITY_WEIGHTS.OVERDUE_PER_WORKING_DAY,
      clause: `${pluralDays(overdue)} overdue`,
    };
  }
  const daysUntil = workingDaysBetween(today, dueDate);
  if (daysUntil <= PRIORITY_WEIGHTS.DUE_SOON_WINDOW_WORKING_DAYS) {
    const points =
      (PRIORITY_WEIGHTS.DUE_SOON_WINDOW_WORKING_DAYS + 1 - daysUntil) * PRIORITY_WEIGHTS.DUE_SOON_PER_WORKING_DAY;
    const clause = daysUntil === 0 ? 'Due today' : daysUntil === 1 ? 'Due tomorrow' : `Due in ${pluralDays(daysUntil)}`;
    return { points, clause };
  }
  return { points: 0, clause: null };
}

function scoreNeededBy(order: OrderSummary, today: CalendarDate): { points: number; clause: string | null } {
  if (!order.neededBy) return { points: 0, clause: null };
  const earlyNote = order.neededByBeforeDue ? ' (before SLA due date)' : '';

  if (order.neededBy < today) {
    const past = workingDaysBetween(order.neededBy, today);
    return {
      points: PRIORITY_WEIGHTS.NEEDED_OVERDUE_BASE + past * PRIORITY_WEIGHTS.NEEDED_OVERDUE_PER_WORKING_DAY,
      clause: `customer needed ${pluralDays(past)} ago${earlyNote}`,
    };
  }
  const daysUntil = workingDaysBetween(today, order.neededBy);
  if (daysUntil <= PRIORITY_WEIGHTS.NEEDED_SOON_WINDOW_WORKING_DAYS) {
    const points =
      (PRIORITY_WEIGHTS.NEEDED_SOON_WINDOW_WORKING_DAYS + 1 - daysUntil) *
      PRIORITY_WEIGHTS.NEEDED_SOON_PER_WORKING_DAY;
    const when =
      daysUntil === 0
        ? 'customer needs today'
        : daysUntil === 1
          ? 'customer needs tomorrow'
          : `customer needs in ${pluralDays(daysUntil)}`;
    return { points, clause: `${when}${earlyNote}` };
  }
  return { points: 0, clause: null };
}

function buildReason(
  order: OrderSummary,
  workingDaysOnHold: number | null,
  slaClause: string | null,
  neededClause: string | null,
  total: number,
): string {
  const clauses: string[] = [];

  if (slaClause) clauses.push(slaClause);

  if (order.onHold && workingDaysOnHold !== null) {
    const suffix = order.missingHoldReason
      ? ' (hold reason missing — chase or update)'
      : ' (stale hold — follow up)';
    clauses.push(`on hold for ${pluralDays(workingDaysOnHold)}${suffix}`);
  }

  if (neededClause) clauses.push(neededClause);

  if (order.stage === 'ISSUED') {
    clauses.push('quick win — Issued, one step from Delivered');
  } else if (order.stage === 'SUBMITTED') {
    clauses.push('at Submitted');
  } else if (order.stage === 'DOCS_CHECKED') {
    clauses.push('at Docs checked');
  }

  if (order.possibleDuplicateOf.length > 0) {
    clauses.push(`check possible duplicate of ${order.possibleDuplicateOf.join(', ')}`);
  }

  if (clauses.length === 0 && total === 0) {
    return `Open order, due ${order.dueDate}`;
  }

  return clauses.join(' · ');
}

/**
 * Rank open orders for "Today's 10" using the transparent weights in
 * src/domain/priorityWeights.ts. Pure: the caller supplies `today`.
 */
export function pickTodaysTen(orders: Order[], today: CalendarDate): TodaysTenResult {
  const duplicates = findPossibleDuplicates(orders);
  const openOrders = orders
    .map((order) => summariseOrder(order, today, duplicates))
    .filter((summary) => summary.stage !== 'DELIVERED');

  const excludedHolds: ExcludedHold[] = [];
  const candidates: Omit<RankedOrder, 'rank'>[] = [];

  for (const order of openOrders) {
    let workingDaysOnHold: number | null = null;
    if (order.stage === 'ON_HOLD') {
      workingDaysOnHold = Math.max(0, workingDaysBetween(order.stageSince, today));
      if (workingDaysOnHold < PRIORITY_WEIGHTS.STALE_HOLD_WORKING_DAYS) {
        excludedHolds.push({ order, workingDaysOnHold });
        continue;
      }
    }

    const sla = scoreSla(order.dueDate, today);
    const needed = scoreNeededBy(order, today);
    // Stale holds must be unblocked first, so they get no quick-win bonus.
    const stagePoints = order.stage === 'ON_HOLD' ? 0 : PRIORITY_WEIGHTS.STAGE_BONUS[order.stage];
    const total = sla.points + needed.points + stagePoints;

    candidates.push({
      order,
      score: { slaPoints: sla.points, neededByPoints: needed.points, stagePoints, total },
      reason: buildReason(order, workingDaysOnHold, sla.clause, needed.clause, total),
      workingDaysOnHold,
    });
  }

  excludedHolds.sort((a, b) => {
    if (a.workingDaysOnHold !== b.workingDaysOnHold) return b.workingDaysOnHold - a.workingDaysOnHold;
    return a.order.reference.localeCompare(b.order.reference);
  });

  candidates.sort((a, b) => {
    if (a.score.total !== b.score.total) return b.score.total - a.score.total;
    if (a.order.dueDate !== b.order.dueDate) return a.order.dueDate < b.order.dueDate ? -1 : 1;
    return a.order.reference.localeCompare(b.order.reference);
  });

  const picks: RankedOrder[] = candidates.slice(0, PRIORITY_WEIGHTS.MAX_PICKS).map((item, index) => ({
    rank: index + 1,
    ...item,
  }));

  return {
    picks,
    excludedHolds,
    totalOpenCount: openOrders.length,
  };
}
