import { describe, expect, it } from 'vitest';
import { emailsMatch, normaliseEmail } from '../src/domain/email';
import { findPossibleDuplicates } from '../src/domain/duplicates';
import { matchesFilters, normaliseReference, summariseOrder, type Order } from '../src/domain/order';

describe('email normalisation', () => {
  it('trims and lowercases (PT-1003 seed email)', () => {
    expect(normaliseEmail('Mei.Tanaka@Example.com ')).toBe('mei.tanaka@example.com');
    expect(normaliseEmail('  ASHA.MENON@EXAMPLE.COM\t')).toBe('asha.menon@example.com');
  });

  it('compares case-insensitively and ignores surrounding spaces', () => {
    expect(emailsMatch('mei.tanaka@example.com', ' MEI.TANAKA@example.COM ')).toBe(true);
    expect(emailsMatch('mei.tanaka@example.com', 'mei.tanaka@example.org')).toBe(false);
  });

  it('normalises references the same way for lookups', () => {
    expect(normaliseReference(' pt-1003 ')).toBe('PT-1003');
  });
});

const base: Order = {
  reference: 'PT-1',
  customerName: 'A',
  email: 'a@example.com',
  service: 'FINGERPRINT',
  receivedOn: '2027-01-08',
  stage: 'RECEIVED',
  stageSince: '2027-01-08',
  neededBy: null,
  heldFrom: null,
  holdReason: null,
};

describe('findPossibleDuplicates', () => {
  it('flags same email + service + received date, both ways (PT-1007 / PT-1008)', () => {
    const dups = findPossibleDuplicates([
      { ...base, reference: 'PT-1007' },
      { ...base, reference: 'PT-1008', email: ' A@Example.com' },
      { ...base, reference: 'PT-1009', service: 'APOSTILLE' },
    ]);
    expect(dups.get('PT-1007')).toEqual(['PT-1008']);
    expect(dups.get('PT-1008')).toEqual(['PT-1007']);
    expect(dups.has('PT-1009')).toBe(false);
  });
});

describe('summariseOrder and filters', () => {
  const today = '2027-01-11';

  it('keeps neededBy separate from the SLA due date and flags when it is earlier', () => {
    const s = summariseOrder({ ...base, neededBy: '2027-01-12' }, today);
    expect(s.dueDate).toBe('2027-01-13');
    expect(s.neededBy).toBe('2027-01-12');
    expect(s.neededByBeforeDue).toBe(true);
  });

  it('offers no next stage while on hold or when delivered', () => {
    expect(summariseOrder({ ...base, stage: 'ON_HOLD', heldFrom: 'RECEIVED', holdReason: 'x' }, today).nextStage).toBeNull();
    expect(summariseOrder({ ...base, stage: 'DELIVERED' }, today).nextStage).toBeNull();
    expect(summariseOrder(base, today).nextStage).toBe('DOCS_CHECKED');
  });

  it('filters by stage and by SLA status', () => {
    const late = summariseOrder({ ...base, receivedOn: '2027-01-04' }, today); // due 2027-01-07
    const atRisk = summariseOrder(base, today); // due 2027-01-13
    const onTrack = summariseOrder({ ...base, service: 'POLICE_CERT', stage: 'SUBMITTED' }, today);

    expect([late, atRisk, onTrack].filter((o) => matchesFilters(o, { status: 'LATE_OR_AT_RISK' }))).toEqual([late, atRisk]);
    expect([late, atRisk, onTrack].filter((o) => matchesFilters(o, { status: 'LATE' }))).toEqual([late]);
    expect([late, atRisk, onTrack].filter((o) => matchesFilters(o, { stage: 'SUBMITTED' }))).toEqual([onTrack]);
    expect([late, atRisk, onTrack].filter((o) => matchesFilters(o, {}))).toHaveLength(3);
  });
});
