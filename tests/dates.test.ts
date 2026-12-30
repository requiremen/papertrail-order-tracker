import { describe, expect, it } from 'vitest';
import {
  addDays,
  addWorkingDays,
  dayOfWeek,
  isValidCalendarDate,
  isWorkingDay,
  workingDaysBetween,
} from '../src/domain/dates';

// Reference week: Mon 2027-01-11 … Sun 2027-01-17.

describe('calendar dates', () => {
  it('validates real YYYY-MM-DD dates only', () => {
    expect(isValidCalendarDate('2027-01-11')).toBe(true);
    expect(isValidCalendarDate('2028-02-29')).toBe(true); // leap year
    expect(isValidCalendarDate('2027-02-29')).toBe(false);
    expect(isValidCalendarDate('2027-1-11')).toBe(false);
    expect(isValidCalendarDate('11/01/2027')).toBe(false);
    expect(isValidCalendarDate('')).toBe(false);
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('knows the day of the week', () => {
    expect(dayOfWeek('2027-01-11')).toBe(1); // Monday
    expect(dayOfWeek('2027-01-16')).toBe(6); // Saturday
    expect(dayOfWeek('2027-01-17')).toBe(0); // Sunday
  });

  it('treats Monday to Friday as working days', () => {
    expect(isWorkingDay('2027-01-11')).toBe(true);
    expect(isWorkingDay('2027-01-15')).toBe(true);
    expect(isWorkingDay('2027-01-16')).toBe(false);
    expect(isWorkingDay('2027-01-17')).toBe(false);
  });
});

describe('addWorkingDays', () => {
  it('never counts the start day itself', () => {
    expect(addWorkingDays('2027-01-11', 1)).toBe('2027-01-12');
    expect(addWorkingDays('2027-01-11', 0)).toBe('2027-01-11');
  });

  it('skips the weekend when starting on a Friday', () => {
    expect(addWorkingDays('2027-01-15', 1)).toBe('2027-01-18'); // Fri -> Mon
    expect(addWorkingDays('2027-01-15', 3)).toBe('2027-01-20'); // Fri -> Wed
  });

  it('makes Monday day 1 when starting on a Saturday or Sunday', () => {
    expect(addWorkingDays('2027-01-16', 1)).toBe('2027-01-18'); // Sat -> Mon
    expect(addWorkingDays('2027-01-17', 1)).toBe('2027-01-18'); // Sun -> Mon
    expect(addWorkingDays('2027-01-16', 5)).toBe('2027-01-22'); // Sat -> Fri
  });

  it('crosses several weekends', () => {
    expect(addWorkingDays('2027-01-11', 10)).toBe('2027-01-25');
  });

  it('rejects negative or fractional counts', () => {
    expect(() => addWorkingDays('2027-01-11', -1)).toThrow();
    expect(() => addWorkingDays('2027-01-11', 1.5)).toThrow();
  });
});

describe('workingDaysBetween', () => {
  it('is 0 for the same day', () => {
    expect(workingDaysBetween('2027-01-11', '2027-01-11')).toBe(0);
  });

  it('counts forward, skipping weekends', () => {
    expect(workingDaysBetween('2027-01-11', '2027-01-13')).toBe(2); // Mon -> Wed
    expect(workingDaysBetween('2027-01-15', '2027-01-18')).toBe(1); // Fri -> Mon
    expect(workingDaysBetween('2027-01-16', '2027-01-18')).toBe(1); // Sat -> Mon
  });

  it('is negative when the target is in the past', () => {
    expect(workingDaysBetween('2027-01-11', '2027-01-08')).toBe(-1); // Mon -> previous Fri
    expect(workingDaysBetween('2027-01-11', '2027-01-07')).toBe(-2);
  });

  it('is the inverse of addWorkingDays', () => {
    const due = addWorkingDays('2027-01-08', 7);
    expect(workingDaysBetween('2027-01-08', due)).toBe(7);
  });
});
