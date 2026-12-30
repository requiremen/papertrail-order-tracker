import { addWorkingDays, type CalendarDate } from './dates';
import { emailsMatch } from './email';
import type { Order } from './order';
import { dueDate, type Service } from './sla';
import { STAGES, type OrderStage, type Stage } from './stages';

/** Identical error for unknown reference and wrong email, to prevent enumeration. */
export const CUSTOMER_LOOKUP_ERROR =
  "We couldn't find an order matching that reference and email. Please check both and try again.";

export const CUSTOMER_SERVICE_LABELS: Record<Service, string> = {
  POLICE_CERT: 'Police certificate',
  APOSTILLE: 'Apostille',
  FINGERPRINT: 'Fingerprinting',
};

const CUSTOMER_STEP_LABELS: Record<Stage, string> = {
  RECEIVED: 'Order received',
  DOCS_CHECKED: 'Documents checked',
  SUBMITTED: 'Submitted to authority',
  ISSUED: 'Document issued',
  DELIVERED: 'Delivered',
};

const CUSTOMER_COPY: Record<OrderStage, { headline: string; detail: string }> = {
  RECEIVED: {
    headline: "We've received your order",
    detail: 'Your order is in our queue and our team will check your documents shortly.',
  },
  DOCS_CHECKED: {
    headline: "We've checked your documents",
    detail: "Everything looks in order and we're preparing your application for submission.",
  },
  SUBMITTED: {
    headline: "We've submitted your application to the authorities",
    detail: "The issuing authority is processing your request. We'll update this page as soon as it's issued.",
  },
  ISSUED: {
    headline: 'Your document has been issued',
    detail: 'We have your completed document and are preparing it for delivery.',
  },
  DELIVERED: {
    headline: 'Your document has been delivered',
    detail: 'This order is complete. Contact us if you have any questions about your document.',
  },
  ON_HOLD: {
    headline: 'Your order is temporarily on hold',
    detail:
      "We're waiting on something from you or an authority before we can continue. Please check your email inbox or contact us quoting your order reference.",
  },
};

/**
 * Strictly customer-safe order view.
 * Never includes internal hold reasons, customer name/email, SLA jargon,
 * staff names, history, neededBy, or duplicate/data-quality flags.
 */
export interface CustomerOrderView {
  reference: string;
  serviceLabel: string;
  headline: string;
  detail: string;
  steps: { label: string; state: 'done' | 'current' | 'todo' }[];
  onHold: boolean;
  estimatedDate: CalendarDate | null;
  estimatedNote: string | null;
  deliveredOn: CalendarDate | null;
  supportEmail: string;
}

export function toCustomerOrderView(
  order: Order,
  today: CalendarDate,
  supportEmail: string,
): CustomerOrderView {
  const copy = CUSTOMER_COPY[order.stage];
  const isDelivered = order.stage === 'DELIVERED';
  const activeStage: Stage = order.stage === 'ON_HOLD' ? (order.heldFrom ?? 'RECEIVED') : order.stage;
  const activeIndex = STAGES.indexOf(activeStage);

  const steps = STAGES.map((stage, index) => {
    let state: 'done' | 'current' | 'todo';
    if (isDelivered || index < activeIndex) {
      state = 'done';
    } else if (index === activeIndex) {
      state = 'current';
    } else {
      state = 'todo';
    }
    return { label: CUSTOMER_STEP_LABELS[stage], state };
  });

  if (isDelivered) {
    return {
      reference: order.reference,
      serviceLabel: CUSTOMER_SERVICE_LABELS[order.service],
      headline: copy.headline,
      detail: copy.detail,
      steps,
      onHold: false,
      estimatedDate: null,
      estimatedNote: null,
      deliveredOn: order.stageSince,
      supportEmail,
    };
  }

  // Never show a past target date as a future estimate.
  const due = dueDate(order.receivedOn, order.service);
  const isPastEstimate = due < today;
  const estimatedDate = isPastEstimate ? addWorkingDays(today, 2) : due;

  let estimatedNote: string;
  if (order.stage === 'ON_HOLD') {
    estimatedNote = 'This estimate may move depending on when we can resume your order.';
  } else if (isPastEstimate) {
    estimatedNote = 'Your order is taking a little longer than usual — this is our updated estimate.';
  } else {
    estimatedNote = 'Based on our usual turnaround time (Monday to Friday).';
  }

  return {
    reference: order.reference,
    serviceLabel: CUSTOMER_SERVICE_LABELS[order.service],
    headline: copy.headline,
    detail: copy.detail,
    steps,
    onHold: order.stage === 'ON_HOLD',
    estimatedDate,
    estimatedNote,
    deliveredOn: null,
    supportEmail,
  };
}

export type CustomerLookupResult =
  | { ok: true; view: CustomerOrderView }
  | { ok: false; error: string };

/**
 * Verify reference + email and project to a customer-safe view.
 * Missing order and mismatched email return the exact same error string.
 */
export function lookupCustomerOrder(
  order: Order | null,
  emailInput: string,
  today: CalendarDate,
  supportEmail: string,
): CustomerLookupResult {
  if (!order || !emailsMatch(order.email, emailInput)) {
    return { ok: false, error: CUSTOMER_LOOKUP_ERROR };
  }
  return { ok: true, view: toCustomerOrderView(order, today, supportEmail) };
}
