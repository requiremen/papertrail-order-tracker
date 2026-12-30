import { describe, expect, it } from 'vitest';
import { dueDate, slaStatus, workingDaysOverdue } from '../src/domain/sla';

const MONDAY = '2027-01-11'; // the brief's "today"
const FRIDAY = '2027-01-15';

describe('dueDate', () => {
  it('uses each service target in working days', () => {
    // Received Monday 2027-01-11.
    expect(dueDate(MONDAY, 'FINGERPRINT')).toBe('2027-01-14'); // 3 working days
    expect(dueDate(MONDAY, 'APOSTILLE')).toBe('2027-01-20'); // 7 working days
    expect(dueDate(MONDAY, 'POLICE_CERT')).toBe('2027-01-25'); // 10 working days
  });

  it('handles orders received on a Friday', () => {
    expect(dueDate('2027-01-08', 'FINGERPRINT')).toBe('2027-01-13'); // PT-1007: Mon, Tue, Wed
  });

  it('handles orders received on a Saturday', () => {
    // PT-1006: received Sat 2027-01-02, so Mon 2027-01-04 is day 1.
    expect(dueDate('2027-01-02', 'POLICE_CERT')).toBe('2027-01-15');
  });

  it('matches hand-checked due dates from the sample data', () => {
    expect(dueDate('2026-12-24', 'POLICE_CERT')).toBe('2027-01-07'); // PT-1001
    expect(dueDate('2026-12-31', 'APOSTILLE')).toBe('2027-01-11'); // PT-1002
    expect(dueDate('2027-01-07', 'FINGERPRINT')).toBe('2027-01-12'); // PT-1003
    expect(dueDate('2027-01-08', 'POLICE_CERT')).toBe('2027-01-22'); // PT-1011
  });
});

describe('slaStatus boundaries (today = Monday 2027-01-11)', () => {
  it('due yesterday (last working day) is LATE', () => {
    expect(slaStatus('SUBMITTED', '2027-01-08', MONDAY)).toBe('LATE');
  });

  it('due today is AT_RISK, not late', () => {
    expect(slaStatus('SUBMITTED', MONDAY, MONDAY)).toBe('AT_RISK');
  });

  it('due in +1 and +2 working days is AT_RISK', () => {
    expect(slaStatus('RECEIVED', '2027-01-12', MONDAY)).toBe('AT_RISK');
    expect(slaStatus('RECEIVED', '2027-01-13', MONDAY)).toBe('AT_RISK');
  });

  it('due in +3 working days is ON_TRACK', () => {
    expect(slaStatus('RECEIVED', '2027-01-14', MONDAY)).toBe('ON_TRACK');
  });

  it('counts working days, not calendar days, across a weekend', () => {
    // From Friday, Tuesday is +2 working days (4 calendar days) -> at risk.
    expect(slaStatus('RECEIVED', '2027-01-19', FRIDAY)).toBe('AT_RISK');
    // Wednesday is +3 working days -> on track.
    expect(slaStatus('RECEIVED', '2027-01-20', FRIDAY)).toBe('ON_TRACK');
  });

  it('a delivered order is never late or at risk', () => {
    expect(slaStatus('DELIVERED', '2026-12-01', MONDAY)).toBe('DELIVERED');
    expect(slaStatus('DELIVERED', MONDAY, MONDAY)).toBe('DELIVERED');
  });

  it('an order on hold still has a running SLA clock', () => {
    expect(slaStatus('ON_HOLD', '2027-01-06', MONDAY)).toBe('LATE');
    expect(slaStatus('ON_HOLD', '2027-01-12', MONDAY)).toBe('AT_RISK');
  });
});

describe('workingDaysOverdue', () => {
  it('counts working days past due, and 0 when not overdue', () => {
    expect(workingDaysOverdue('2027-01-07', MONDAY)).toBe(2); // Thu -> Mon
    expect(workingDaysOverdue(MONDAY, MONDAY)).toBe(0);
    expect(workingDaysOverdue('2027-01-20', MONDAY)).toBe(0);
  });
});
