// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalizeRewardPlan, rewardSetAt, validRewardAmount } from '../../functions/src/_shared/moveRewardPlan';

const entry = (exerciseId: string, sets = 1) => ({ exerciseId, sets });
const routineA = ['leg-press', 'dumbbell-romanian-deadlift', 'dumbbell-bench-press', 'supported-dumbbell-row', 'dead-bug', 'forearm-plank'];
const routineB = ['goblet-squat-to-bench', 'glute-bridge', 'dumbbell-shoulder-press', 'lat-pulldown', 'reverse-crunch', 'side-plank'];
const invalid = expect.objectContaining({ code: 'invalid-argument' });

describe('MOVE reward plan admission', () => {
  it.each([
    ['A', routineA.map(id => entry(id, 3))],
    ['B', routineB.map(id => entry(id, 3))],
    ['A', ['bodyweight-squat', 'wall-push-up', 'heel-slide'].map(id => entry(id))],
    ['B', ['leg-press', 'incline-push-up', 'dead-bug'].map(id => entry(id))],
    ['B', ['bodyweight-hip-hinge', 'prone-w-raise', 'knee-plank'].map(id => entry(id, 2))],
    ['A', [entry('dead-bug'), entry('bird-dog')]],
    ['A', [entry('knee-plank')]],
  ])('accepts full, shortened and adapted %s routines', (routine, plan) => {
    const normalized = normalizeRewardPlan(routine, plan);
    expect(normalized).toEqual(plan);
    expect(normalized).not.toBe(plan);
  });

  it('rejects malformed, duplicate, cross-routine, transitive-only and slot-sharing plans', () => {
    for (const plan of [
      null, {}, [], Array(1), [null], [[]], ['leg-press'], [entry('unknown')], [entry('constructor')],
      [{ sets: 1 }], [{ exerciseId: 'leg-press' }], [{ ...entry('leg-press'), xp: 5 }],
      [Object.assign(Object.create({ exerciseId: 'leg-press' }), { sets: 1 })],
      Object.assign([entry('leg-press')], { xp: 5 }),
      [entry('leg-press'), entry('bodyweight-squat')], [entry('dead-bug'), entry('dead-bug')],
      [entry('lat-pulldown')], [entry('reverse-crunch')],
      [...routineA.map(id => entry(id)), entry('knee-plank')],
    ]) {
      expect(() => normalizeRewardPlan('A', plan)).toThrowError(invalid);
    }
    // Goal-based plans may reorder moves when each still fills its own slot.
    expect(normalizeRewardPlan('A', [entry('forearm-plank'), entry('leg-press')]).map(e => e.exerciseId)).toEqual(['forearm-plank', 'leg-press']);
    expect(normalizeRewardPlan('A', [entry('bird-dog'), entry('dead-bug')])).toHaveLength(2);
    for (const routine of [null, {}, 'a', 'C', 'toString']) {
      expect(() => normalizeRewardPlan(routine, [entry('leg-press')])).toThrowError(invalid);
    }
    for (const sets of [null, false, '1', 0, -1, 1.5, 4, Infinity, NaN]) {
      expect(() => normalizeRewardPlan('B', [{ exerciseId: 'side-plank', sets }])).toThrowError(invalid);
    }
  });
});

describe('MOVE reward set matching', () => {
  it('resolves zero-based ordinals against each planned set and stops at the final slot', () => {
    const plan = normalizeRewardPlan('A', [entry('leg-press', 2), entry('dead-bug'), entry('forearm-plank', 3)]);
    expect(Array.from({ length: 6 }, (_, i) => rewardSetAt(plan, i)?.exerciseId)).toEqual([
      'leg-press', 'leg-press', 'dead-bug', 'forearm-plank', 'forearm-plank', 'forearm-plank',
    ]);
    for (const ordinal of [-1, 0.5, NaN, Infinity, 6]) expect(rewardSetAt(plan, ordinal)).toBeNull();
    const maximum = normalizeRewardPlan('B', routineB.map(id => entry(id, 3)));
    expect(rewardSetAt(maximum, 17)?.exerciseId).toBe('side-plank');
    expect(rewardSetAt(maximum, 18)).toBeNull();
  });

  it('allows the registered exercise and its direct substitutions, excluding exercises already planned', () => {
    const plan = normalizeRewardPlan('A', [entry('incline-push-up'), entry('heel-slide'), entry('bird-dog')]);
    expect(rewardSetAt(plan, 0)).toEqual({ exerciseId: 'incline-push-up', alternatives: ['wall-push-up', 'dumbbell-bench-press'] });
    expect(rewardSetAt(plan, 1)).toEqual({ exerciseId: 'heel-slide', alternatives: ['dead-bug'] });
    expect(rewardSetAt(plan, 2)).toEqual({ exerciseId: 'bird-dog', alternatives: ['dead-bug'] });
    const b = normalizeRewardPlan('B', [entry('glute-bridge')]);
    expect(rewardSetAt(b, 0)).toEqual({ exerciseId: 'glute-bridge', alternatives: ['bodyweight-hip-hinge'] });
  });

  it('checks the performed exercise against the whole-rep or whole-second limits', () => {
    const timed = ['forearm-plank', 'side-plank', 'bent-knee-side-plank', 'knee-plank'];
    const reps = [...routineA, ...routineB, 'bodyweight-squat', 'bodyweight-hip-hinge', 'incline-push-up',
      'wall-push-up', 'prone-w-raise', 'heel-slide', 'bird-dog'].filter(id => !timed.includes(id));
    for (const id of [...timed, ...reps]) {
      const max = timed.includes(id) ? 600 : 100;
      expect(validRewardAmount(id, 1)).toBe(true);
      expect(validRewardAmount(id, max)).toBe(true);
      for (const amount of [max + 1, -1, 0, 1.5, NaN, Infinity, null, '1', true]) {
        expect(validRewardAmount(id, amount)).toBe(false);
      }
    }
    for (const id of ['invented', '__proto__', 'toString']) expect(validRewardAmount(id, 1)).toBe(false);
  });
});
