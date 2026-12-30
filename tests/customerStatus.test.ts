import { describe, expect, it } from 'vitest';
import seed from '../data/orders.json';
import {
  CUSTOMER_LOOKUP_ERROR,
  lookupCustomerOrder,
} from '../src/domain/customerStatus';
import { validateImport } from '../src/domain/importOrders';
import { createRateLimiter } from '../src/server/rateLimit';

const TODAY = '2027-01-11';
const SUPPORT = 'support@papertrail.example';
const seedOrders = validateImport(seed).orders;
const byRef = (ref: string) => seedOrders.find((o) => o.reference === ref)!;

describe('customer lookup', () => {
  it('matches mixed-case email with surrounding spaces (PT-1003)', () => {
    const result = lookupCustomerOrder(byRef('PT-1003'), '  MEI.TANAKA@example.com ', TODAY, SUPPORT);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.view.reference).toBe('PT-1003');
      expect(result.view.headline).toMatch(/received/i);
    }
  });

  it('returns the exact same error for unknown reference, wrong email, and mismatched customer', () => {
    const unknown = lookupCustomerOrder(null, 'asha.menon@example.com', TODAY, SUPPORT);
    const wrongEmail = lookupCustomerOrder(byRef('PT-1001'), 'wrong@example.com', TODAY, SUPPORT);
    const otherCustomer = lookupCustomerOrder(byRef('PT-1001'), 'daniel.okoro@example.com', TODAY, SUPPORT);

    expect(unknown).toEqual({ ok: false, error: CUSTOMER_LOOKUP_ERROR });
    expect(wrongEmail).toEqual({ ok: false, error: CUSTOMER_LOOKUP_ERROR });
    expect(otherCustomer).toEqual({ ok: false, error: CUSTOMER_LOOKUP_ERROR });
    if (!unknown.ok && !wrongEmail.ok && !otherCustomer.ok) {
      expect(unknown.error).toBe(wrongEmail.error);
      expect(wrongEmail.error).toBe(otherCustomer.error);
    }
  });

  it('never leaks internal fields, hold reasons, names, emails, SLA jargon, or duplicates', () => {
    const internalTokens = ['POLICE_CERT', 'DOCS_CHECKED', 'ON_HOLD', 'LATE', 'AT_RISK', 'ON_TRACK', 'SLA'];
    for (const order of seedOrders) {
      const result = lookupCustomerOrder(order, order.email, TODAY, SUPPORT);
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      const serialised = JSON.stringify(result.view);

      expect(serialised).not.toContain(order.customerName);
      expect(serialised).not.toContain(order.email);
      if (order.holdReason) expect(serialised).not.toContain(order.holdReason);
      if (order.neededBy) expect(serialised).not.toContain(order.neededBy);
      for (const token of internalTokens) {
        expect(serialised).not.toContain(token);
      }
    }

    const pt1004 = lookupCustomerOrder(byRef('PT-1004'), byRef('PT-1004').email, TODAY, SUPPORT);
    expect(pt1004.ok && pt1004.view.detail).toMatch(/waiting on something from you or an authority/i);
    expect(pt1004.ok && pt1004.view.supportEmail).toBe(SUPPORT);
    expect(pt1004.ok && JSON.stringify(pt1004.view)).not.toContain('Passport scan unreadable');

    const pt1007 = lookupCustomerOrder(byRef('PT-1007'), byRef('PT-1007').email, TODAY, SUPPORT);
    expect(pt1007.ok && JSON.stringify(pt1007.view)).not.toContain('PT-1008');
  });

  it('shows delivered orders as complete with all 5 steps done and no future estimate', () => {
    const pt1005 = lookupCustomerOrder(byRef('PT-1005'), byRef('PT-1005').email, TODAY, SUPPORT);
    expect(pt1005.ok).toBe(true);
    if (!pt1005.ok) return;
    expect(pt1005.view.deliveredOn).toBe('2027-01-05');
    expect(pt1005.view.estimatedDate).toBeNull();
    expect(pt1005.view.steps.every((s) => s.state === 'done')).toBe(true);
  });

  it('never shows a past date as the estimated completion for overdue open orders (PT-1001)', () => {
    // PT-1001 was due 2027-01-07; today is Mon 2027-01-11 -> updated estimate is Wed 2027-01-13.
    const pt1001 = lookupCustomerOrder(byRef('PT-1001'), byRef('PT-1001').email, TODAY, SUPPORT);
    expect(pt1001.ok).toBe(true);
    if (!pt1001.ok) return;
    expect(pt1001.view.estimatedDate).toBe('2027-01-13');
    expect(pt1001.view.headline).toBe("We've submitted your application to the authorities");
  });
});

describe('rate limiter', () => {
  it('allows up to max requests per window, blocks the next, then resets', () => {
    const limiter = createRateLimiter(3, 60_000);
    expect(limiter.check('1.2.3.4', 0)).toEqual({ allowed: true });
    expect(limiter.check('1.2.3.4', 1000)).toEqual({ allowed: true });
    expect(limiter.check('1.2.3.4', 2000)).toEqual({ allowed: true });

    const blocked = limiter.check('1.2.3.4', 3000);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.retryAfterSeconds).toBe(57);

    // Separate client is unaffected.
    expect(limiter.check('5.6.7.8', 3000)).toEqual({ allowed: true });

    // Window expiry resets the counter.
    expect(limiter.check('1.2.3.4', 60_000)).toEqual({ allowed: true });
  });
});
