import { describe, expect, it } from 'vitest';
import {
  applyStageAction,
  diffStageState,
  isMissingHoldReason,
  STAGES,
  type Stage,
  type StageState,
} from '../src/domain/stages';

const TODAY = '2027-01-11';

function at(stage: StageState['stage'], extra: Partial<StageState> = {}): StageState {
  return { stage, stageSince: '2027-01-04', heldFrom: null, holdReason: null, ...extra };
}

function expectError(result: ReturnType<typeof applyStageAction>, message: RegExp) {
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toMatch(message);
}

describe('MOVE', () => {
  it('allows exactly the next stage and stamps stageSince with today', () => {
    expect(applyStageAction(at('RECEIVED'), { type: 'MOVE', toStage: 'DOCS_CHECKED' }, TODAY)).toEqual({
      ok: true,
      state: { stage: 'DOCS_CHECKED', stageSince: TODAY, heldFrom: null, holdReason: null },
    });
    expect(applyStageAction(at('ISSUED'), { type: 'MOVE', toStage: 'DELIVERED' }, TODAY).ok).toBe(true);
  });

  // Build every (from, to) pair and check that only "to = next" is accepted.
  const allPairs = STAGES.flatMap((from) => STAGES.map((to) => [from, to] as [Stage, Stage]));
  const illegalPairs = allPairs.filter(([from, to]) => STAGES.indexOf(to) !== STAGES.indexOf(from) + 1);

  it.each(illegalPairs)('rejects %s -> %s (skip, step back, same stage or past delivered)', (from, to) => {
    const result = applyStageAction(at(from), { type: 'MOVE', toStage: to }, TODAY);
    expect(result.ok).toBe(false);
  });

  it('has 4 legal and 21 illegal moves in total', () => {
    expect(allPairs.length - illegalPairs.length).toBe(4);
    expect(illegalPairs.length).toBe(21);
  });

  it('rejects any move while on hold, even to the stage after heldFrom', () => {
    const held = at('ON_HOLD', { heldFrom: 'SUBMITTED', holdReason: 'Waiting for police' });
    for (const to of STAGES) {
      expectError(applyStageAction(held, { type: 'MOVE', toStage: to }, TODAY), /on hold/i);
    }
  });

  it('explains that delivered is the end', () => {
    expectError(
      applyStageAction(at('DELIVERED'), { type: 'MOVE', toStage: 'DELIVERED' }, TODAY),
      /already delivered/i,
    );
  });
});

describe('HOLD and RESUME', () => {
  const holdable = STAGES.filter((s) => s !== 'DELIVERED');

  it.each(holdable)('hold from %s then resume returns to %s', (stage) => {
    const held = applyStageAction(at(stage), { type: 'HOLD', reason: 'Passport scan unreadable' }, TODAY);
    expect(held).toEqual({
      ok: true,
      state: { stage: 'ON_HOLD', stageSince: TODAY, heldFrom: stage, holdReason: 'Passport scan unreadable' },
    });
    if (!held.ok) return;

    const resumed = applyStageAction(held.state, { type: 'RESUME' }, '2027-01-12');
    expect(resumed).toEqual({
      ok: true,
      state: { stage, stageSince: '2027-01-12', heldFrom: null, holdReason: null },
    });
  });

  it('rejects a hold without a reason (empty or whitespace only)', () => {
    expectError(applyStageAction(at('RECEIVED'), { type: 'HOLD', reason: '' }, TODAY), /reason is required/i);
    expectError(applyStageAction(at('RECEIVED'), { type: 'HOLD', reason: '   ' }, TODAY), /reason is required/i);
  });

  it('trims the reason', () => {
    const result = applyStageAction(at('RECEIVED'), { type: 'HOLD', reason: '  Waiting on FBI  ' }, TODAY);
    expect(result.ok && result.state.holdReason).toBe('Waiting on FBI');
  });

  it('rejects holding an order that is already on hold', () => {
    const held = at('ON_HOLD', { heldFrom: 'RECEIVED', holdReason: 'x' });
    expectError(applyStageAction(held, { type: 'HOLD', reason: 'another' }, TODAY), /already on hold/i);
  });

  it('rejects holding a delivered order', () => {
    expectError(applyStageAction(at('DELIVERED'), { type: 'HOLD', reason: 'x' }, TODAY), /delivered/i);
  });

  it('rejects resuming an order that is not on hold', () => {
    expectError(applyStageAction(at('SUBMITTED'), { type: 'RESUME' }, TODAY), /not on hold/i);
  });

  it('rejects resuming when heldFrom is unknown', () => {
    const broken = at('ON_HOLD', { heldFrom: null, holdReason: 'x' });
    expectError(applyStageAction(broken, { type: 'RESUME' }, TODAY), /stage it left/i);
  });
});

describe('imported hold with no reason (PT-1009)', () => {
  const pt1009 = at('ON_HOLD', { heldFrom: 'DOCS_CHECKED', holdReason: null, stageSince: '2026-12-29' });

  it('is flagged as missing a reason', () => {
    expect(isMissingHoldReason(pt1009)).toBe(true);
    expect(isMissingHoldReason(at('ON_HOLD', { holdReason: 'ok' }))).toBe(false);
    expect(isMissingHoldReason(at('RECEIVED'))).toBe(false);
  });

  it('cannot be resumed until a reason is recorded', () => {
    expectError(applyStageAction(pt1009, { type: 'RESUME' }, TODAY), /no recorded reason/i);
  });

  it('can have its reason set, which keeps the hold start date, and then be resumed', () => {
    const fixed = applyStageAction(pt1009, { type: 'SET_HOLD_REASON', reason: 'Awaiting signed form' }, TODAY);
    expect(fixed).toEqual({ ok: true, state: { ...pt1009, holdReason: 'Awaiting signed form' } });
    if (!fixed.ok) return;
    const resumed = applyStageAction(fixed.state, { type: 'RESUME' }, TODAY);
    expect(resumed.ok && resumed.state.stage).toBe('DOCS_CHECKED');
  });

  it('rejects an empty reason, and setting a reason when not on hold', () => {
    expectError(applyStageAction(pt1009, { type: 'SET_HOLD_REASON', reason: ' ' }, TODAY), /cannot be empty/i);
    expectError(
      applyStageAction(at('RECEIVED'), { type: 'SET_HOLD_REASON', reason: 'x' }, TODAY),
      /only an order on hold/i,
    );
  });
});

describe('diffStageState', () => {
  it('lists the stage and reason changes for a hold', () => {
    const before = at('SUBMITTED');
    const after: StageState = { stage: 'ON_HOLD', stageSince: TODAY, heldFrom: 'SUBMITTED', holdReason: 'x' };
    expect(diffStageState(before, after)).toEqual([
      { field: 'stage', from: 'SUBMITTED', to: 'ON_HOLD' },
      { field: 'holdReason', from: null, to: 'x' },
    ]);
  });

  it('is empty when nothing changed', () => {
    expect(diffStageState(at('RECEIVED'), at('RECEIVED'))).toEqual([]);
  });
});
