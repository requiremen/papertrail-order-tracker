import type { Stage } from './stages';

/**
 * All weights for Part 2 ("Today's 10") live in this one file so the ranking
 * stays transparent and easy to tune with the operations lead.
 */
export const PRIORITY_WEIGHTS = {
  MAX_PICKS: 10,
  /** Holds younger than this are skipped; holds at or above this resurface to chase. */
  STALE_HOLD_WORKING_DAYS: 5,

  /** Overdue orders: OVERDUE_BASE + daysOverdue * OVERDUE_PER_WORKING_DAY. */
  OVERDUE_BASE: 40,
  OVERDUE_PER_WORKING_DAY: 15,

  /** Not-yet-late orders due within 0..5 working days: (WINDOW + 1 - daysUntilDue) * PER_DAY. */
  DUE_SOON_WINDOW_WORKING_DAYS: 5,
  DUE_SOON_PER_WORKING_DAY: 8,

  /** Customer neededBy deadline: past neededBy or within 0..5 working days. */
  NEEDED_OVERDUE_BASE: 30,
  NEEDED_OVERDUE_PER_WORKING_DAY: 10,
  NEEDED_SOON_WINDOW_WORKING_DAYS: 5,
  NEEDED_SOON_PER_WORKING_DAY: 5,

  /** Quick-win bonus: orders closer to DELIVERED finish faster and clear a customer wait. */
  STAGE_BONUS: {
    RECEIVED: 0,
    DOCS_CHECKED: 4,
    SUBMITTED: 8,
    ISSUED: 18,
    DELIVERED: 0,
  } satisfies Record<Stage, number>,
} as const;
