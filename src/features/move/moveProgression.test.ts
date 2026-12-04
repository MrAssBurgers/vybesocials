import { describe, expect, it } from 'vitest';
import { beginSets, createSession, finishPartial, logSet, nextAfterRest, type MoveEffort, type MoveSession, type MoveUnit } from './moveWorkout';
import { estimatedMax, learnTopSet, loadText, nextSet, prescribe, rampFor, setPlan } from './moveProgression';

const day = 86400000;
const now = Date.UTC(2026, 11, 4, 12);

/** One finished workout of a single exercise: every set at the given load, reps and effort. */
function did(exerciseId: string, target: number, sets: { amount: number; load?: number | null; effort?: MoveEffort; pain?: boolean }[],
  at = now - 3 * day, unit: MoveUnit = 'lb', id = 'w' + at + exerciseId): MoveSession {
  let s = beginSets(createSession({ id, now: at, routine: exerciseId === 'glute-bridge' || exerciseId === 'side-plank' ? 'B' : 'A', readiness: 'ready',
    minutes: 45, experience: 'regular', unit, youth: false, custom: [{ exerciseId, sets: sets.length, target }] }), at);
  let t = at;
  for (const set of sets) {
    s = logSet(s, { amount: set.amount, load: set.load ?? null, unit, effort: set.effort ?? 'moderate', pain: set.pain }, ++t);
    if (s.phase === 'rest') s = nextAfterRest(s, ++t);
  }
  return s.status === 'active' ? finishPartial(s, ++t) : s;
}
const adult = { unit: 'lb' as const, youth: false, now };

describe('weight progression from logged sets', () => {
  it('turns 180 lb × 5 that felt easy into 200 lb next time', () => {
    const history = [did('leg-press', 5, [{ amount: 5, load: 180, effort: 'easy' }, { amount: 5, load: 180, effort: 'easy' }])];
    const p = prescribe(history, 'leg-press', { target: 5, ...adult });
    expect(p).toMatchObject({ load: 200, target: 5, change: 'up', delta: 20 });
    expect(p.reason).toContain('180 lb × 5');
    expect(p.reason).toContain('200 lb');
  });

  it('adds less when the sets felt solid, and caps increases for members under 18', () => {
    const solid = [did('leg-press', 5, [{ amount: 5, load: 180 }, { amount: 5, load: 180 }])];
    expect(prescribe(solid, 'leg-press', { target: 5, ...adult }).load).toBe(190);
    const easy = [did('leg-press', 5, [{ amount: 5, load: 180, effort: 'easy' }])];
    expect(prescribe(easy, 'leg-press', { target: 5, unit: 'lb', youth: true, now }).load).toBe(190);
  });

  it('always moves at least one real step and rounds to dumbbell or plate jumps', () => {
    const history = [did('dumbbell-bench-press', 10, [{ amount: 10, load: 25 }, { amount: 10, load: 25 }])];
    // Two dumbbells: the total moves 10 lb (5 per hand) or 4 kg (2 per hand).
    expect(prescribe(history, 'dumbbell-bench-press', { target: 10, ...adult }).load).toBe(30);
    expect(prescribe(history, 'dumbbell-bench-press', { target: 10, unit: 'kg', youth: false, now }).load).toBe(12);
    const pair = [did('dumbbell-bench-press', 10, [{ amount: 10, load: 40 }, { amount: 10, load: 40 }])];
    expect(prescribe(pair, 'dumbbell-bench-press', { target: 10, ...adult }).load).toBe(50);
  });

  it('holds the weight when every rep was hit but it felt hard, or one rep was missed', () => {
    const hard = [did('leg-press', 5, [{ amount: 5, load: 180, effort: 'hard' }])];
    expect(prescribe(hard, 'leg-press', { target: 5, ...adult })).toMatchObject({ load: 180, change: 'hold' });
    const close = [did('leg-press', 5, [{ amount: 5, load: 180 }, { amount: 4, load: 180 }])];
    expect(prescribe(close, 'leg-press', { target: 5, ...adult })).toMatchObject({ load: 180, change: 'hold' });
  });

  it('steps down after a bigger miss and resets about 10% after two misses in a row', () => {
    const missed = did('leg-press', 5, [{ amount: 3, load: 180 }], now - 2 * day);
    expect(prescribe([missed], 'leg-press', { target: 5, ...adult })).toMatchObject({ load: 170, change: 'down' });
    const before = did('leg-press', 5, [{ amount: 4, load: 180 }], now - 6 * day);
    expect(prescribe([missed, before], 'leg-press', { target: 5, ...adult })).toMatchObject({ load: 160, change: 'deload' });
  });

  it('goes lighter after pain or a long break', () => {
    const pain = [did('leg-press', 5, [{ amount: 5, load: 180, pain: true }])];
    expect(prescribe(pain, 'leg-press', { target: 5, ...adult })).toMatchObject({ load: 160, change: 'deload' });
    const old = [did('leg-press', 5, [{ amount: 5, load: 180, effort: 'easy' }], now - 40 * day)];
    expect(prescribe(old, 'leg-press', { target: 5, ...adult })).toMatchObject({ load: 160, change: 'deload' });
  });

  it('converts your last effort to a new rep target', () => {
    const history = [did('leg-press', 5, [{ amount: 5, load: 180, effort: 'easy' }])];
    const p = prescribe(history, 'leg-press', { target: 12, ...adult });
    expect(p.target).toBe(12);
    expect(p.load).toBeLessThan(180);
    expect(p.load! % 10).toBe(0);
  });

  it('uses the newest workout and its units', () => {
    const older = did('leg-press', 5, [{ amount: 5, load: 100 }], now - 9 * day);
    const newer = did('leg-press', 5, [{ amount: 5, load: 80, effort: 'easy' }], now - 2 * day, 'kg');
    expect(prescribe([older, newer], 'leg-press', { target: 5, ...adult })).toMatchObject({ load: 190, change: 'up' });
    expect(prescribe([older, newer], 'leg-press', { target: 5, unit: 'kg', youth: false, now })).toMatchObject({ load: 85 });
  });

  it('explains how to pick a first weight when there is no history', () => {
    const p = prescribe([], 'leg-press', { target: 8, ...adult });
    expect(p).toMatchObject({ change: 'start', load: null });
    expect(p.reason).toContain('10 times');
  });

  it('adds reserve reps to the strength estimate', () => {
    expect(estimatedMax(100, 5, 'hard')).toBeCloseTo(116.67, 1);
    expect(estimatedMax(100, 5, 'easy')).toBeCloseTo(130, 1);
  });
});

describe('rep and time progression without weights', () => {
  it('adds reps or seconds, holds when hard, and eases off after pain', () => {
    const easy = [did('glute-bridge', 10, [{ amount: 10, effort: 'easy' }])];
    expect(prescribe(easy, 'glute-bridge', { target: 10, ...adult })).toMatchObject({ target: 12, change: 'reps-up', load: null });
    const solid = [did('glute-bridge', 10, [{ amount: 10 }])];
    expect(prescribe(solid, 'glute-bridge', { target: 10, ...adult }).target).toBe(11);
    const hard = [did('glute-bridge', 10, [{ amount: 10, effort: 'hard' }])];
    expect(prescribe(hard, 'glute-bridge', { target: 10, ...adult })).toMatchObject({ target: 10, change: 'hold' });
    const pain = [did('glute-bridge', 10, [{ amount: 10, pain: true }])];
    expect(prescribe(pain, 'glute-bridge', { target: 10, ...adult })).toMatchObject({ target: 8, change: 'down' });
    const capped = [did('glute-bridge', 15, [{ amount: 15, effort: 'easy' }]), did('glute-bridge', 15, [{ amount: 15 }], now - 9 * day)];
    expect(prescribe(capped, 'glute-bridge', { target: 15, ...adult }).target).toBe(17);
    const plank = [did('forearm-plank', 30, [{ amount: 30, effort: 'easy' }])];
    expect(prescribe(plank, 'forearm-plank', { target: 30, ...adult })).toMatchObject({ target: 40, change: 'reps-up' });
  });

  it('ignores workouts that never logged the exercise', () => {
    const empty = finishPartial(createSession({ id: 'empty', now: now - day, routine: 'A', readiness: 'ready', minutes: 30, experience: 'new', unit: 'lb' }), now - day);
    expect(prescribe([empty], 'leg-press', { target: 8, ...adult }).change).toBe('start');
  });
});

describe('set-to-set adjustment inside a workout', () => {
  const adultSet = { unit: 'lb' as const, youth: false };
  const leg = { exerciseId: 'leg-press', target: 8 };

  it('turns 140 lb × 12 with reps to spare into a heavier set for the planned reps', () => {
    expect(nextSet(leg, { amount: 12, load: 140, unit: 'lb', effort: 'easy' }, adultSet)).toMatchObject({ load: 160, target: 8, change: 'up' });
    expect(nextSet(leg, { amount: 12, load: 140, unit: 'lb', effort: 'moderate' }, adultSet)).toMatchObject({ load: 150, change: 'up' });
    const seven = nextSet({ exerciseId: 'leg-press', target: 7 }, { amount: 12, load: 140, unit: 'lb', effort: 'easy' }, adultSet)!;
    expect(seven).toMatchObject({ load: 170, target: 7, change: 'up' });
    expect(seven.reason).toContain('Next set: 170 lb × 7');
  });

  it('keeps jumps smaller for members under 18 and never goes up on a lighter day', () => {
    expect(nextSet(leg, { amount: 12, load: 140, unit: 'lb', effort: 'easy' }, { unit: 'lb', youth: true })!.load).toBe(150);
    expect(nextSet(leg, { amount: 12, load: 140, unit: 'lb', effort: 'easy' }, { ...adultSet, lighter: true })).toMatchObject({ load: 140, change: 'hold' });
  });

  it('holds on target, never adds weight after a miss or a hard set, and drops after a bigger miss', () => {
    expect(nextSet(leg, { amount: 8, load: 140, unit: 'lb', effort: 'moderate' }, adultSet)).toMatchObject({ load: 140, change: 'hold' });
    expect(nextSet(leg, { amount: 7, load: 140, unit: 'lb', effort: 'easy' }, adultSet)!.load).toBeLessThanOrEqual(140);
    expect(nextSet(leg, { amount: 8, load: 140, unit: 'lb', effort: 'hard' }, adultSet)).toMatchObject({ load: 130, change: 'down' });
    expect(nextSet(leg, { amount: 4, load: 140, unit: 'lb', effort: 'hard' }, adultSet)).toMatchObject({ load: 120, change: 'down' });
  });

  it('caps one set at 25% up and 20% down, on real dumbbell steps', () => {
    expect(nextSet(leg, { amount: 30, load: 100, unit: 'lb', effort: 'easy' }, adultSet)!.load).toBe(120);
    expect(nextSet(leg, { amount: 1, load: 100, unit: 'lb', effort: 'hard' }, adultSet)!.load).toBe(80);
    expect(nextSet({ exerciseId: 'dumbbell-bench-press', target: 10 }, { amount: 15, load: 25, unit: 'lb', effort: 'easy' }, adultSet)!.load).toBe(30);
    expect(nextSet({ exerciseId: 'leg-press', target: 8 }, { amount: 12, load: 140, unit: 'lb', effort: 'easy' }, { unit: 'kg', youth: false })!.load).toBe(75);
  });

  it('moves reps or seconds for bodyweight and timed moves', () => {
    const bridge = { exerciseId: 'glute-bridge', target: 10 };
    expect(nextSet(bridge, { amount: 14, load: null, unit: 'lb', effort: 'easy' }, adultSet)).toMatchObject({ target: 12, change: 'up', load: null });
    expect(nextSet(bridge, { amount: 10, load: null, unit: 'lb', effort: 'moderate' }, adultSet)).toMatchObject({ target: 10, change: 'hold' });
    expect(nextSet(bridge, { amount: 6, load: null, unit: 'lb', effort: 'moderate' }, adultSet)).toMatchObject({ target: 7, change: 'down' });
    expect(nextSet(bridge, { amount: 8, load: null, unit: 'lb', effort: 'hard' }, adultSet)).toMatchObject({ target: 8, change: 'down' });
    expect(nextSet({ exerciseId: 'forearm-plank', target: 20 }, { amount: 35, load: null, unit: 'lb', effort: 'easy' }, adultSet)).toMatchObject({ target: 30 });
  });

  it('carries straight sets into the workout: the next set opens at the new weight', () => {
    // Single-set days and sets above 10 reps stay straight sets.
    expect(rampFor('leg-press', 3, 12)).toBeNull();
    let s = beginSets(createSession({ id: 'live', now, routine: 'A', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false,
      custom: [{ exerciseId: 'leg-press', sets: 3, target: 12 }] }), now);
    s = logSet(s, { amount: 16, load: 140, unit: 'lb', effort: 'easy', youth: false }, now + 1);
    expect(s.plan[0]).toMatchObject({ target: 12, suggestedLoad: 160 });
  });
});

describe('light-to-heavy sets', () => {
  const opts = { unit: 'lb' as const, youth: false };
  const rdl = { exerciseId: 'dumbbell-romanian-deadlift', sets: 3, target: 4, suggestedLoad: null as number | null };

  it('builds 12 / 8 / 4 at about half, three quarters and the top weight, on real dumbbell pairs', () => {
    expect(rampFor('dumbbell-romanian-deadlift', 3, 4)).toEqual({ reps: [12, 8, 4], share: [0.5, 0.75, 1] });
    expect(rampFor('leg-press', 3, 8)!.reps).toEqual([12, 10, 8]);
    expect(rampFor('leg-press', 2, 6)!.reps).toEqual([12, 6]);
    expect(rampFor('glute-bridge', 3, 4)).toBeNull();
    const at = (i: number) => setPlan({ ...rdl, suggestedLoad: 80 }, i, 'lb');
    expect([at(0), at(1), at(2)].map(p => [p.target, p.load])).toEqual([[12, 40], [8, 60], [4, 80]]);
    expect(at(2).top).toBe(true);
    expect(loadText('dumbbell-romanian-deadlift', 40, 'lb')).toBe('40 lb (20 + 20)');
    expect(loadText('leg-press', 40, 'lb')).toBe('40 lb');
  });

  it('learns the top weight from an easy first set, then holds it when the build-up stays easy', () => {
    const first = learnTopSet(rdl, 0, { amount: 12, load: 40, unit: 'lb', effort: 'easy' }, opts)!;
    expect(first.top).toBe(80);
    expect(first.reason).toContain('Next set: 60 lb (30 + 30) × 8');
    const second = learnTopSet({ ...rdl, suggestedLoad: 80 }, 1, { amount: 8, load: 60, unit: 'lb', effort: 'easy' }, opts)!;
    expect(second.top).toBe(80);
    expect(second.reason).toContain('Next set: 80 lb (40 + 40) × 4, your top set');
  });

  it('brings the top set down when a build-up set was harder than planned or short', () => {
    expect(learnTopSet({ ...rdl, suggestedLoad: 80 }, 1, { amount: 8, load: 60, unit: 'lb', effort: 'moderate' }, opts)!.top).toBe(70);
    expect(learnTopSet({ ...rdl, suggestedLoad: 80 }, 1, { amount: 8, load: 60, unit: 'lb', effort: 'hard' }, opts)!.top).toBeLessThan(80);
    const short = learnTopSet({ ...rdl, suggestedLoad: 80 }, 1, { amount: 5, load: 60, unit: 'lb', effort: 'moderate' }, opts)!;
    expect(short.top).toBeLessThan(80);
    expect(short.reason).toContain('comes down');
  });

  it('raises the top set when a build-up set flew past the reps, within the per-set cap', () => {
    const flew = learnTopSet({ ...rdl, suggestedLoad: 80 }, 1, { amount: 20, load: 60, unit: 'lb', effort: 'easy' }, opts)!;
    expect(flew.top).toBe(90);
    expect(flew.reason).toContain('goes up to 90 lb');
    expect(learnTopSet({ ...rdl, suggestedLoad: 80 }, 1, { amount: 9, load: 60, unit: 'lb', effort: 'easy' }, opts)!.top).toBe(80);
    expect(learnTopSet({ ...rdl, suggestedLoad: 80 }, 1, { amount: 20, load: 60, unit: 'lb', effort: 'easy' }, { unit: 'lb', youth: true })!.top).toBe(80);
    expect(learnTopSet({ ...rdl, suggestedLoad: 80 }, 1, { amount: 20, load: 60, unit: 'lb', effort: 'easy' }, { ...opts, lighter: true })!.top).toBe(80);
  });

  it('runs through a whole workout: rest is short before build-up sets and long before the top set', () => {
    let s = beginSets(createSession({ id: 'ramp', now, routine: 'A', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false,
      custom: [{ exerciseId: 'dumbbell-romanian-deadlift', sets: 3, target: 4 }] }), now);
    expect(s.plan[0].suggestion).toContain('start light');
    s = logSet(s, { amount: 12, load: 40, unit: 'lb', effort: 'easy', youth: false }, now + 1);
    expect(s.plan[0]).toMatchObject({ target: 4, suggestedLoad: 80 });
    // Build-up set next after an easy set: 90 s less 15.
    expect(s.timer?.durationMs).toBe(75000);
    s = logSet(nextAfterRest(s, now + 2), { amount: 8, load: 60, unit: 'lb', effort: 'easy', youth: false }, now + 3);
    expect(s.timer?.durationMs).toBe(180000);
    s = logSet(nextAfterRest(s, now + 4), { amount: 4, load: 80, unit: 'lb', effort: 'moderate', youth: false }, now + 5);
    expect(s.status).toBe('completed');
    // Next week builds from the top set.
    expect(prescribe([s], 'dumbbell-romanian-deadlift', { target: 4, unit: 'lb', youth: false, now: now + day })).toMatchObject({ load: 90, change: 'up' });
  });
});
