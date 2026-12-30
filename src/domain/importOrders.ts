import { z } from 'zod';
import { isValidCalendarDate } from './dates';
import { findPossibleDuplicates } from './duplicates';
import { normaliseEmail } from './email';
import type { Order } from './order';
import { dueDate, SERVICES } from './sla';
import { ORDER_STAGES, STAGES, type OrderStage } from './stages';

/**
 * Validation for the seed file (data/orders.json).
 *
 * Problems are reported, never thrown:
 * - "error": the row cannot be imported safely and is skipped.
 * - "warning": the row is imported, after a fix or with a flag shown in the UI.
 */
export interface ImportProblem {
  row: number; // 1-based position in the file
  reference: string | null;
  severity: 'error' | 'warning';
  message: string;
}

export interface ImportReport {
  orders: Order[];
  problems: ImportProblem[];
}

const calendarDate = z.string().refine(isValidCalendarDate, 'must be a real date in YYYY-MM-DD form');

// `.nullish().transform(...)` accepts null or a missing key and turns both into null.
const optionalDate = calendarDate.nullish().transform((v) => v ?? null);

const rawOrderSchema = z.object({
  reference: z.string().trim().regex(/^PT-\d+$/, 'must look like PT-1234'),
  customerName: z.string().trim().min(1, 'is required'),
  email: z.string().transform(normaliseEmail).pipe(z.string().email('is not a valid email')),
  service: z.enum(SERVICES),
  receivedOn: calendarDate,
  stage: z.enum(ORDER_STAGES as [OrderStage, ...OrderStage[]]),
  stageSince: calendarDate,
  neededBy: optionalDate,
  heldFrom: z.enum(STAGES).nullish().transform((v) => v ?? null),
  holdReason: z
    .string()
    .nullish()
    .transform((v) => v?.trim() || null), // "" and "   " count as missing
});

export function validateImport(input: unknown): ImportReport {
  if (!Array.isArray(input)) {
    return {
      orders: [],
      problems: [{ row: 0, reference: null, severity: 'error', message: 'Seed file must contain a JSON array of orders.' }],
    };
  }

  const orders: Order[] = [];
  const problems: ImportProblem[] = [];
  const rowByReference = new Map<string, number>();

  input.forEach((raw, index) => {
    const row = index + 1;
    const rawReference = typeof raw?.reference === 'string' ? raw.reference.trim() : null;
    const report = (severity: ImportProblem['severity'], message: string) =>
      problems.push({ row, reference: rawReference, severity, message });

    const parsed = rawOrderSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) report('error', `${issue.path.join('.') || 'row'} ${issue.message}`);
      return;
    }
    const order: Order = parsed.data;

    // --- Errors: skip the row ---
    if (rowByReference.has(order.reference)) {
      return report('error', `Reference ${order.reference} appears more than once; only the first row was imported.`);
    }
    if (order.stage === 'ON_HOLD' && order.heldFrom === null) {
      return report('error', 'Order is ON_HOLD but heldFrom is missing, so it could never be resumed.');
    }
    if (order.stage === 'ON_HOLD' && order.heldFrom === 'DELIVERED') {
      return report('error', 'Order is ON_HOLD from DELIVERED, which the rules do not allow.');
    }

    // --- Warnings: import, with a fix or a flag ---
    if (typeof raw.email === 'string' && raw.email !== order.email) {
      report('warning', `Email normalised from "${raw.email}" to "${order.email}".`);
    }
    if (order.stage === 'ON_HOLD' && order.holdReason === null) {
      report('warning', 'ON_HOLD without a hold reason. Imported and flagged; a reason is required before it can resume.');
    }
    if (order.stage !== 'ON_HOLD' && (order.heldFrom !== null || order.holdReason !== null)) {
      report('warning', 'heldFrom/holdReason set on an order that is not on hold; cleared.');
      order.heldFrom = null;
      order.holdReason = null;
    }
    if (order.stageSince < order.receivedOn) {
      report('warning', 'stageSince is before receivedOn; kept as-is.');
    }
    const due = dueDate(order.receivedOn, order.service);
    if (order.neededBy !== null && order.neededBy < due) {
      report('warning', `Customer needs it by ${order.neededBy}, before the SLA due date ${due}. Both are kept and shown.`);
    }

    rowByReference.set(order.reference, row);
    orders.push(order);
  });

  for (const [reference, others] of findPossibleDuplicates(orders)) {
    problems.push({
      row: rowByReference.get(reference) ?? 0,
      reference,
      severity: 'warning',
      message: `Possible duplicate of ${others.join(', ')} (same email, service and received date). Kept and flagged for review.`,
    });
  }

  problems.sort((a, b) => a.row - b.row);
  return { orders, problems };
}
