import { describe, expect, it } from 'vitest';
import seed from '../data/orders.json';
import { validateImport } from '../src/domain/importOrders';

describe('validateImport on the real seed file', () => {
  const report = validateImport(seed);
  const byRef = (ref: string) => report.problems.filter((p) => p.reference === ref).map((p) => p.message);

  it('imports all 12 orders (nothing in the sample is unrecoverable)', () => {
    expect(report.orders).toHaveLength(12);
    expect(report.problems.filter((p) => p.severity === 'error')).toEqual([]);
  });

  it('normalises the PT-1003 email and reports it', () => {
    expect(report.orders.find((o) => o.reference === 'PT-1003')?.email).toBe('mei.tanaka@example.com');
    expect(byRef('PT-1003').join()).toMatch(/Email normalised/);
  });

  it('keeps both PT-1007 and PT-1008 and flags them as possible duplicates', () => {
    expect(report.orders.map((o) => o.reference)).toEqual(expect.arrayContaining(['PT-1007', 'PT-1008']));
    expect(byRef('PT-1007').join()).toMatch(/Possible duplicate of PT-1008/);
    expect(byRef('PT-1008').join()).toMatch(/Possible duplicate of PT-1007/);
  });

  it('imports PT-1009 with a null hold reason and flags it', () => {
    const pt1009 = report.orders.find((o) => o.reference === 'PT-1009');
    expect(pt1009?.holdReason).toBeNull();
    expect(byRef('PT-1009').join()).toMatch(/without a hold reason/);
  });

  it('reports neededBy earlier than the SLA due date for PT-1007, PT-1008 and PT-1011', () => {
    for (const ref of ['PT-1007', 'PT-1008', 'PT-1011']) {
      expect(byRef(ref).join()).toMatch(/before the SLA due date/);
    }
  });
});

describe('validateImport on bad input', () => {
  it('reports a non-array instead of throwing', () => {
    expect(validateImport({ not: 'an array' }).problems[0]).toMatchObject({ severity: 'error' });
  });

  it('skips broken rows with a clear message and keeps the good ones', () => {
    const good = {
      reference: 'PT-2000',
      customerName: 'Good',
      email: 'good@example.com',
      service: 'APOSTILLE',
      receivedOn: '2027-01-04',
      stage: 'RECEIVED',
      stageSince: '2027-01-04',
      neededBy: null,
      heldFrom: null,
      holdReason: null,
    };
    const report = validateImport([
      good,
      { ...good, reference: 'PT-2001', service: 'VISA', receivedOn: '2027-02-30' },
      { ...good, reference: 'PT-2002', email: 'not-an-email' },
      { ...good, reference: 'PT-2003', stage: 'ON_HOLD', heldFrom: null, holdReason: 'x' },
      { ...good }, // duplicate reference
      null,
    ]);

    expect(report.orders.map((o) => o.reference)).toEqual(['PT-2000']);
    const messages = report.problems.map((p) => `${p.row} ${p.reference} ${p.message}`);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^2 PT-2001 service/),
        expect.stringMatching(/^2 PT-2001 receivedOn must be a real date/),
        expect.stringMatching(/^3 PT-2002 email is not a valid email/),
        expect.stringMatching(/^4 PT-2003 .*heldFrom is missing/),
        expect.stringMatching(/^5 PT-2000 .*appears more than once/),
        expect.stringMatching(/^6 null/),
      ]),
    );
  });

  it('clears hold fields on orders that are not on hold', () => {
    const report = validateImport([
      {
        reference: 'PT-3000',
        customerName: 'X',
        email: 'x@example.com',
        service: 'FINGERPRINT',
        receivedOn: '2027-01-04',
        stage: 'SUBMITTED',
        stageSince: '2027-01-05',
        heldFrom: 'RECEIVED',
        holdReason: 'stale',
      },
    ]);
    expect(report.orders[0]).toMatchObject({ heldFrom: null, holdReason: null, neededBy: null });
    expect(report.problems[0].message).toMatch(/cleared/);
  });
});
