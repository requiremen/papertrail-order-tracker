import type { CalendarDate } from './dates';
import { normaliseEmail } from './email';
import type { Service } from './sla';

type DuplicateKeyFields = { reference: string; email: string; service: Service; receivedOn: CalendarDate };

/**
 * Orders that look like the same order entered twice (e.g. PT-1007 / PT-1008):
 * same customer email, same service, received the same day.
 *
 * We only flag them. Deleting or merging is a human decision: the customer may
 * genuinely have ordered twice (e.g. one certificate per country), and an order
 * may already have been paid for.
 *
 * Returns reference -> the other references it may duplicate.
 */
export function findPossibleDuplicates(orders: DuplicateKeyFields[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const order of orders) {
    const key = `${normaliseEmail(order.email)}|${order.service}|${order.receivedOn}`;
    groups.set(key, [...(groups.get(key) ?? []), order.reference]);
  }

  const result = new Map<string, string[]>();
  for (const references of groups.values()) {
    if (references.length < 2) continue;
    for (const reference of references) {
      result.set(
        reference,
        references.filter((other) => other !== reference),
      );
    }
  }
  return result;
}
