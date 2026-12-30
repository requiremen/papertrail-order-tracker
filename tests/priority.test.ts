import { describe, expect, it } from 'vitest';
import seed from '../data/orders.json';
import { validateImport } from '../src/domain/importOrders';
import type { Order } from '../src/domain/order';
import { pickTodaysTen } from '../src/domain/priority';
import { PRIORITY_WEIGHTS } from '../src/domain/priorityWeights';

const TODAY = '2027-01-11';
const seedOrders = validateImport(seed).orders;

function makeOrder(overrides: Partial<Order> & { reference: string }): Order {
  return {
    customerName: 'Test Customer',
    email: `${overrides.reference.toLowerCase()}@example.com`,
    service: 'POLICE_CERT',
    receivedOn: '2027-01-08',
    stage: 'RECEIVED',
    stageSince: '2027-01-08',
    neededBy: null,
    heldFrom: null,
    holdReason: null,
    ...overrides,
  };
}

describe('pickTodaysTen', () => {
  it('excludes delivered orders and fresh holds, but resurfaces stale holds', () => {
    const result = pickTodaysTen(seedOrders, TODAY);
    const pickRefs = result.picks.map((p) => p.order.reference);

    // PT-1005 is delivered.
    expect(pickRefs).not.toContain('PT-1005');
    // PT-1004 has been on hold since 2027-01-06 -> 3 working days (< 5).
    expect(pickRefs).not.toContain('PT-1004');
    expect(result.excludedHolds.map((h) => h.order.reference)).toEqual(['PT-1004']);
    expect(result.excludedHolds[0].workingDaysOnHold).toBe(3);

    // PT-1009 has been on hold since 2026-12-29 -> 9 working days (>= 5), so it resurfaces.
    const pt1009 = result.picks.find((p) => p.order.reference === 'PT-1009');
    expect(pt1009).toBeDefined();
    expect(pt1009?.workingDaysOnHold).toBe(9);
    expect(pt1009?.score.stagePoints).toBe(0);
    expect(pt1009?.reason).toMatch(/hold reason missing/i);
  });

  it('orders overdue > due today > due soon > far away with no boundary inversion', () => {
    const overdue1 = makeOrder({ reference: 'PT-1', service: 'FINGERPRINT', receivedOn: '2027-01-05' }); // due 2027-01-08 (-1 wd)
    const dueToday = makeOrder({ reference: 'PT-2', service: 'FINGERPRINT', receivedOn: '2027-01-06' }); // due 2027-01-11 (0 wd)
    const dueSoon = makeOrder({ reference: 'PT-3', service: 'FINGERPRINT', receivedOn: '2027-01-08' }); // due 2027-01-13 (+2 wd)
    const farAway = makeOrder({ reference: 'PT-4', service: 'POLICE_CERT', receivedOn: '2027-01-11' }); // due 2027-01-25 (+10 wd)

    const { picks } = pickTodaysTen([farAway, dueSoon, dueToday, overdue1], TODAY);
    expect(picks.map((p) => p.order.reference)).toEqual(['PT-1', 'PT-2', 'PT-3', 'PT-4']);
    expect(picks[0].score.slaPoints).toBeGreaterThan(picks[1].score.slaPoints);
    expect(picks[1].score.slaPoints).toBeGreaterThan(picks[2].score.slaPoints);
    expect(picks[2].score.slaPoints).toBeGreaterThan(picks[3].score.slaPoints);
  });

  it('boosts orders with tight neededBy even when SLA due date is far away (PT-1011)', () => {
    const { picks } = pickTodaysTen(seedOrders, TODAY);
    const pt1011 = picks.find((p) => p.order.reference === 'PT-1011');
    const pt1006 = picks.find((p) => p.order.reference === 'PT-1006');
    expect(pt1011?.score.neededByPoints).toBeGreaterThan(0);
    expect(pt1011?.reason).toMatch(/before SLA due date/i);
    // PT-1011 is due 2027-01-22 (0 SLA points) but neededBy 2027-01-14 (+3 wd).
    expect(pt1011!.score.slaPoints).toBe(0);
    expect(pt1006).toBeDefined();
  });

  it('uses the quick-win stage bonus to break equal-lateness ties (PT-1010 vs PT-1012)', () => {
    const { picks } = pickTodaysTen(seedOrders, TODAY);
    const pt1010 = picks.find((p) => p.order.reference === 'PT-1010')!;
    const pt1012 = picks.find((p) => p.order.reference === 'PT-1012')!;
    // Both are 1 working day overdue (due 2027-01-08).
    expect(pt1010.score.slaPoints).toBe(pt1012.score.slaPoints);
    expect(pt1010.score.total).toBeGreaterThan(pt1012.score.total);
    expect(pt1010.rank).toBeLessThan(pt1012.rank);
    expect(pt1010.reason).toMatch(/quick win/i);
  });

  it('caps results at MAX_PICKS (10) and keeps score breakdown consistent', () => {
    const many = Array.from({ length: 15 }, (_, i) =>
      makeOrder({ reference: `PT-${2001 + i}`, receivedOn: '2027-01-08' }),
    );
    const result = pickTodaysTen(many, TODAY);
    expect(result.totalOpenCount).toBe(15);
    expect(result.picks).toHaveLength(PRIORITY_WEIGHTS.MAX_PICKS);
    for (const [i, pick] of result.picks.entries()) {
      expect(pick.rank).toBe(i + 1);
      expect(pick.score.total).toBe(pick.score.slaPoints + pick.score.neededByPoints + pick.score.stagePoints);
      expect(pick.reason.length).toBeGreaterThan(0);
    }
  });
});
