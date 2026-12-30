import { isValidCalendarDate, type CalendarDate } from './domain/dates';

/**
 * The single place that decides what "today" is.
 *
 * The brief fixes today at Monday 2027-01-11 so results are comparable.
 * Override with the TODAY environment variable, e.g. `TODAY=2027-01-15 npm run dev`.
 * Business logic never reads the clock: callers get today from here and pass it in.
 */
export const DEFAULT_TODAY: CalendarDate = '2027-01-11';

export function getToday(): CalendarDate {
  const value = process.env.TODAY?.trim() || DEFAULT_TODAY;
  if (!isValidCalendarDate(value)) {
    throw new Error(`TODAY must be a real date in YYYY-MM-DD form, got "${value}"`);
  }
  return value;
}

/** Shown to customers whenever we cannot give details (e.g. order on hold). */
export const SUPPORT_EMAIL = 'support@papertrail.example';
