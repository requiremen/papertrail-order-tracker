/**
 * Order use-cases: the only code that talks to the database about orders.
 * Every rule decision is delegated to the pure domain layer (src/domain).
 */
import type { Order as OrderRow } from '@prisma/client';
import type { CalendarDate } from '../domain/dates';
import { findPossibleDuplicates } from '../domain/duplicates';
import {
  compareForOpsList,
  matchesFilters,
  summariseOrder,
  type Order,
  type OrderFilters,
  type OrderSummary,
} from '../domain/order';
import { orderStageSchema, serviceSchema, stageSchema } from '../domain/schemas';
import { applyStageAction, diffStageState, type FieldChange, type StageAction } from '../domain/stages';
import { prisma } from './db';

export class OrderNotFoundError extends Error {}
/** The requested change breaks a business rule (illegal transition, missing reason, ...). */
export class RuleViolationError extends Error {}
/** The order changed between our read and our write (e.g. two people clicked at once). */
export class ConcurrentUpdateError extends Error {}

/**
 * SQLite hands back plain strings. Parse the enum-like columns so a bad value
 * in the database fails loudly here instead of confusing the rules later.
 */
export function toDomainOrder(row: OrderRow): Order {
  return {
    reference: row.reference,
    customerName: row.customerName,
    email: row.email,
    service: serviceSchema.parse(row.service),
    receivedOn: row.receivedOn,
    stage: orderStageSchema.parse(row.stage),
    stageSince: row.stageSince,
    neededBy: row.neededBy,
    heldFrom: stageSchema.nullable().parse(row.heldFrom),
    holdReason: row.holdReason,
  };
}

export async function getAllOrders(): Promise<Order[]> {
  const rows = await prisma.order.findMany({ orderBy: { reference: 'asc' } });
  return rows.map(toDomainOrder);
}

export async function findOrder(reference: string): Promise<Order | null> {
  const row = await prisma.order.findUnique({ where: { reference } });
  return row ? toDomainOrder(row) : null;
}

/**
 * Status is derived from today's date, so filtering happens in memory after
 * computing it. Fine for hundreds of orders; at scale we would store dueDate
 * as a column and filter in SQL.
 */
export async function listOrders(today: CalendarDate, filters: OrderFilters): Promise<OrderSummary[]> {
  const orders = await getAllOrders();
  // Duplicates are detected across all orders, not just the filtered ones.
  const duplicates = findPossibleDuplicates(orders);
  return orders
    .map((order) => summariseOrder(order, today, duplicates))
    .filter((summary) => matchesFilters(summary, filters))
    .sort(compareForOpsList);
}

export interface ActionOutcome {
  reference: string;
  changes: FieldChange[];
}

/**
 * Apply a stage action and write its history rows in ONE transaction:
 * either the order changes and the history is recorded, or neither happens.
 */
export async function applyOrderAction(
  reference: string,
  action: StageAction,
  actor: string,
  today: CalendarDate,
): Promise<ActionOutcome> {
  // Interactive transaction: Prisma passes `tx`, a client bound to the open
  // transaction. Throwing inside the callback rolls everything back.
  return prisma.$transaction(async (tx) => {
    const row = await tx.order.findUnique({ where: { reference } });
    if (!row) throw new OrderNotFoundError(`Order ${reference} was not found.`);
    const before = toDomainOrder(row);

    const result = applyStageAction(before, action, today);
    if (!result.ok) throw new RuleViolationError(result.error);

    // Conditional update: only write if the order is still in the state we
    // just checked. updateMany (unlike update) accepts non-unique filters and
    // returns a count, so count 0 means someone else changed it first.
    const { count } = await tx.order.updateMany({
      where: { reference, stage: before.stage, holdReason: before.holdReason },
      data: result.state,
    });
    if (count !== 1) {
      throw new ConcurrentUpdateError('This order was just changed by someone else. Refresh and try again.');
    }

    const changes = diffStageState(before, result.state);
    await tx.orderHistory.createMany({
      data: changes.map((change) => ({
        orderReference: reference,
        action: action.type,
        field: change.field,
        fromValue: change.from,
        toValue: change.to,
        actor,
      })),
    });

    return { reference, changes };
  });
}

export async function getOrderHistory(reference: string) {
  const order = await prisma.order.findUnique({
    where: { reference },
    // `include` + `orderBy` loads the related history rows in the same call.
    include: { history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } },
  });
  if (!order) throw new OrderNotFoundError(`Order ${reference} was not found.`);
  return order.history.map((h) => ({
    id: h.id,
    action: h.action,
    field: h.field,
    fromValue: h.fromValue,
    toValue: h.toValue,
    actor: h.actor,
    createdAt: h.createdAt.toISOString(),
  }));
}
