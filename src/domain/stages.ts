import type { CalendarDate } from './dates';

/** The five working stages, in order. */
export const STAGES = ['RECEIVED', 'DOCS_CHECKED', 'SUBMITTED', 'ISSUED', 'DELIVERED'] as const;
export type Stage = (typeof STAGES)[number];

/** ON_HOLD is not a step in the sequence; it pauses the order at one of the stages above. */
export type OrderStage = Stage | 'ON_HOLD';
export const ORDER_STAGES: readonly OrderStage[] = [...STAGES, 'ON_HOLD'];

/** The part of an order that stage transitions read and change. */
export interface StageState {
  stage: OrderStage;
  stageSince: CalendarDate;
  heldFrom: Stage | null;
  holdReason: string | null;
}

export type StageAction =
  | { type: 'MOVE'; toStage: Stage }
  | { type: 'HOLD'; reason: string }
  | { type: 'RESUME' }
  | { type: 'SET_HOLD_REASON'; reason: string };

export type TransitionResult = { ok: true; state: StageState } | { ok: false; error: string };

export function nextStage(stage: Stage): Stage | null {
  const index = STAGES.indexOf(stage);
  return index < STAGES.length - 1 ? STAGES[index + 1] : null;
}

/** An imported ON_HOLD order can arrive without a reason (PT-1009). */
export function isMissingHoldReason(state: Pick<StageState, 'stage' | 'holdReason'>): boolean {
  return state.stage === 'ON_HOLD' && !state.holdReason?.trim();
}

function fail(error: string): TransitionResult {
  return { ok: false, error };
}

/**
 * Every stage rule lives here. Returns the new state or a human-readable error.
 * Pure: the caller supplies `today`, which becomes the new stageSince.
 *
 * MOVE carries the stage the caller expects to move to (not just "advance").
 * That lets us reject skips and step-backs explicitly, and it makes a double
 * click safe: the second request asks for a stage that is no longer next.
 */
export function applyStageAction(
  current: StageState,
  action: StageAction,
  today: CalendarDate,
): TransitionResult {
  switch (action.type) {
    case 'MOVE': {
      if (current.stage === 'ON_HOLD') {
        return fail('This order is on hold. Resume it before moving it to another stage.');
      }
      const expected = nextStage(current.stage);
      if (expected === null) {
        return fail('This order is already delivered; there is no next stage.');
      }
      if (action.toStage !== expected) {
        return fail(
          `Cannot move from ${current.stage} to ${action.toStage}. The only allowed next stage is ${expected}.`,
        );
      }
      return { ok: true, state: { stage: expected, stageSince: today, heldFrom: null, holdReason: null } };
    }

    case 'HOLD': {
      const reason = action.reason.trim();
      if (current.stage === 'ON_HOLD') return fail('This order is already on hold.');
      if (current.stage === 'DELIVERED') return fail('A delivered order cannot be put on hold.');
      if (!reason) return fail('A reason is required to put an order on hold.');
      return {
        ok: true,
        state: { stage: 'ON_HOLD', stageSince: today, heldFrom: current.stage, holdReason: reason },
      };
    }

    case 'RESUME': {
      if (current.stage !== 'ON_HOLD') return fail('This order is not on hold.');
      if (current.heldFrom === null) {
        return fail('This order has no record of the stage it left, so it cannot be resumed automatically.');
      }
      if (isMissingHoldReason(current)) {
        return fail('This hold has no recorded reason. Add the reason before resuming the order.');
      }
      return {
        ok: true,
        state: { stage: current.heldFrom, stageSince: today, heldFrom: null, holdReason: null },
      };
    }

    case 'SET_HOLD_REASON': {
      const reason = action.reason.trim();
      if (current.stage !== 'ON_HOLD') return fail('Only an order on hold has a hold reason.');
      if (!reason) return fail('The hold reason cannot be empty.');
      // Editing the reason does not restart the hold, so stageSince stays the same.
      return { ok: true, state: { ...current, holdReason: reason } };
    }
  }
}

/** One audit entry per changed field, used to write OrderHistory rows. */
export interface FieldChange {
  field: 'stage' | 'holdReason';
  from: string | null;
  to: string | null;
}

/**
 * What changed between two states. heldFrom and stageSince are left out on
 * purpose: heldFrom always equals the "from" of the stage change into ON_HOLD,
 * and stageSince is implied by the history row's timestamp.
 */
export function diffStageState(before: StageState, after: StageState): FieldChange[] {
  const changes: FieldChange[] = [];
  if (before.stage !== after.stage) changes.push({ field: 'stage', from: before.stage, to: after.stage });
  if ((before.holdReason ?? null) !== (after.holdReason ?? null)) {
    changes.push({ field: 'holdReason', from: before.holdReason, to: after.holdReason });
  }
  return changes;
}
