/**
 * Calendar-date helpers.
 *
 * A CalendarDate is a plain "YYYY-MM-DD" string with no time and no timezone.
 * For arithmetic we turn it into a "day number" (days since 1970-01-01) using
 * only UTC functions, so the server's local timezone can never shift a date.
 * ISO strings also compare correctly with < and >, which keeps the rules readable.
 */

export type CalendarDate = string;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real date in YYYY-MM-DD form (rejects "2027-02-30"). */
export function isValidCalendarDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.getUTCFullYear() === y && utc.getUTCMonth() === m - 1 && utc.getUTCDate() === d;
}

function toDayNumber(date: CalendarDate): number {
  if (!isValidCalendarDate(date)) {
    throw new Error(`Invalid calendar date: "${date}" (expected YYYY-MM-DD)`);
  }
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / MS_PER_DAY;
}

function fromDayNumber(dayNumber: number): CalendarDate {
  return new Date(dayNumber * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** 0 = Sunday … 6 = Saturday. 1970-01-01 (day 0) was a Thursday. */
export function dayOfWeek(date: CalendarDate): number {
  return (((toDayNumber(date) + 4) % 7) + 7) % 7;
}

/** Working days are Monday to Friday. Public holidays are ignored by the brief. */
export function isWorkingDay(date: CalendarDate): boolean {
  const dow = dayOfWeek(date);
  return dow !== 0 && dow !== 6;
}

/**
 * The date of the n-th working day after `start` (start itself never counts).
 * So "Day 1" is the first working day after receivedOn, even when receivedOn is
 * a Friday or a weekend.
 */
export function addWorkingDays(start: CalendarDate, n: number): CalendarDate {
  if (!Number.isInteger(n) || n < 0) throw new Error(`n must be a whole number >= 0, got ${n}`);
  let date = start;
  let counted = 0;
  while (counted < n) {
    date = addDays(date, 1);
    if (isWorkingDay(date)) counted++;
  }
  return date;
}

/**
 * Signed count of working days from `from` to `to`.
 * Counts working days in (from, to] when to is later, and returns the negative
 * count of working days in (to, from] when to is earlier. Same day = 0.
 *
 * Examples: Mon -> Wed = 2, Fri -> Mon = 1, Mon -> previous Fri = -1.
 */
export function workingDaysBetween(from: CalendarDate, to: CalendarDate): number {
  if (from === to) return 0;
  const [start, end, sign] = from < to ? [from, to, 1] : [to, from, -1];
  let count = 0;
  for (let date = addDays(start, 1); date <= end; date = addDays(date, 1)) {
    if (isWorkingDay(date)) count++;
  }
  return sign * count;
}
