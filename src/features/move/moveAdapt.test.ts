import { describe, expect, it } from 'vitest';
import { fitReps, learnTopSet, nextSet, setPlan } from './moveProgression';
import { restRemainingMs } from './restTimer';
import {
  adjustTimer, beginSets, createSession, isMoveSession, logSet, nextAfterRest, resetTimer, restAfter, restFor, setTimerLength,
  type MoveCustomExercise, type MoveSession,
} from './moveWorkout';

const now = Date.UTC(2026, 11, 4, 12);
const lb = (youth: boolean) => ({ unit: 'lb' as const, youth });
const legPress = { exerciseId: 'leg-press', target: 8 };
const session = (custom: MoveCustomExercise[], routine: 'A' | 'B' = 'A'): MoveSession =>
  beginSets(createSession({ id: 'adapt', now, routine, readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false, custom }), now);

describe('the next set’s reps follow what you just did', () => {
  it('moves reps at most 2 either way; easy can only add, hard or short can only remove', () => {
    expect(fitReps(8, 13, 'moderate', false)).toBe(10);
    expect(fitReps(8, 3, 'moderate', false)).toBe(6);
    expect(fitReps(8, 5, 'easy', false)).toBe(8);
    expect(fitReps(8, 12, 'hard', false)).toBe(8);
    expect(fitReps(8, 12, 'moderate', true)).toBe(8);
    expect(fitReps(2, -4, 'hard', true)).toBe(1);
  });

  it('adds reps when the weight jump is capped and takes them off after a grind', () => {
    // Under 18 the weight may only rise 10%, so the extra strength shows up as reps.
    expect(nextSet(legPress, { amount: 12, load: 140, unit: 'lb', effort: 'easy' }, lb(true))).toMatchObject({ load: 150, target: 10 });
    expect(nextSet(legPress, { amount: 12, load: 140, unit: 'lb', effort: 'moderate' }, lb(false))).toMatchObject({ load: 150, target: 9 });
    // Only 3 of 8 and it was hard: the weight can drop at most 20%, so the reps come down too.
    expect(nextSet(legPress, { amount: 3, load: 140, unit: 'lb', effort: 'hard' }, lb(false))).toMatchObject({ load: 120, target: 7 });
    // On target: no change.
    expect(nextSet(legPress, { amount: 8, load: 140, unit: 'lb', effort: 'moderate' }, lb(false))).toMatchObject({ load: 140, target: 8 });
    // The adult example stays at the planned reps.
    expect(nextSet(legPress, { amount: 12, load: 140, unit: 'lb', effort: 'easy' }, lb(false))).toMatchObject({ load: 160, target: 8 });
  });

  it('changes a light-to-heavy set’s reps from the set before it', () => {
    const rdl = { exerciseId: 'dumbbell-romanian-deadlift', sets: 3, target: 4, suggestedLoad: null };
    expect(learnTopSet(rdl, 0, { amount: 12, load: 40, unit: 'lb', effort: 'easy' }, lb(false))).toMatchObject({ top: 80, reps: 8 });
    expect(learnTopSet(rdl, 0, { amount: 10, load: 40, unit: 'lb', effort: 'hard' }, lb(false))).toMatchObject({ reps: 6 });
    const learned = learnTopSet(rdl, 0, { amount: 12, load: 40, unit: 'lb', effort: 'moderate' }, lb(false));
    expect(learned).toMatchObject({ reps: 10 });
    expect(learned?.reason).toContain('2 more reps than planned');
  });

  it('keeps the plan’s rep target and stores only the next set’s reps in the workout', () => {
    let s = session([{ exerciseId: 'dumbbell-romanian-deadlift', sets: 3, target: 4 }]);
    s = logSet(s, { amount: 12, load: 40, unit: 'lb', effort: 'moderate', youth: false }, now + 1);
    expect(s.plan[0].target).toBe(4);
    expect(s.plan[0].adjusted).toEqual({ set: 1, target: 10 });
    expect(setPlan(s.plan[0], 1, 'lb').target).toBe(10);
    expect(setPlan(s.plan[0], 2, 'lb').target).toBe(4);
    expect(isMoveSession(s)).toBe(true);
    // Set 2 asked for 10; getting 8 of 10 counts as short.
    s = logSet(nextAfterRest(s, now + 2), { amount: 8, load: 40, unit: 'lb', effort: 'moderate', youth: false }, now + 3);
    expect(s.plan[0].adjusted?.set).toBe(2);
    expect(isMoveSession(s)).toBe(true);
  });

  it('stores straight-set rep changes the same way', () => {
    let s = session([{ exerciseId: 'leg-press', sets: 2, target: 12 }]);
    s = logSet(s, { amount: 4, load: 140, unit: 'lb', effort: 'hard', youth: false }, now + 1);
    expect(s.plan[0]).toMatchObject({ target: 12, suggestedLoad: 120, adjusted: { set: 1, target: 10 } });
    expect(isMoveSession(s)).toBe(true);
  });

  it('rejects a malformed rep change in a saved workout', () => {
    const s = logSet(session([{ exerciseId: 'leg-press', sets: 2, target: 12 }]), { amount: 4, load: 140, unit: 'lb', effort: 'hard', youth: false }, now + 1);
    for (const adjusted of [{ set: -1, target: 8 }, { set: 1, target: 0 }, { set: 1, target: 8, extra: 1 }, 'x']) {
      expect(isMoveSession({ ...s, plan: [{ ...s.plan[0], adjusted }] })).toBe(false);
    }
  });
});

describe('rest fits the move and the set', () => {
  it('gives heavy sets a full rest, build-up sets and holds a short one', () => {
    expect(restFor('leg-press', { target: 4, top: true, ramp: { reps: [12, 8, 4], share: [.5, .75, 1] } }, 'easy').seconds).toBe(180);
    expect(restFor('leg-press', { target: 8, top: false, ramp: { reps: [12, 8, 4], share: [.5, .75, 1] } }, 'moderate').seconds).toBe(90);
    expect(restFor('leg-press', { target: 8, top: true, ramp: null }, 'moderate').seconds).toBe(120);
    expect(restFor('dumbbell-bench-press', { target: 8, top: true, ramp: null }, 'moderate').seconds).toBe(90);
    expect(restFor('forearm-plank', { target: 20, top: true, ramp: null }, 'moderate').seconds).toBe(60);
    expect(restFor('dead-bug', { target: 6, top: true, ramp: null }, 'moderate').seconds).toBe(45);
  });

  it('adds time after a hard set, trims it after an easy one, and adds your own change', () => {
    expect(restFor('dumbbell-bench-press', { target: 8, top: true, ramp: null }, 'hard').seconds).toBe(120);
    expect(restFor('dumbbell-bench-press', { target: 8, top: true, ramp: null }, 'easy').seconds).toBe(75);
    const mine = restFor('dumbbell-bench-press', { target: 8, top: true, ramp: null }, 'moderate', 30);
    expect(mine.seconds).toBe(120);
    expect(mine.why).toContain('Includes your +30 s');
    expect(restFor('dumbbell-bench-press', { target: 8, top: true, ramp: null }, 'moderate', -999).seconds).toBe(15);
  });

  it('uses your saved change for that exercise when the set is logged', () => {
    const s = session([{ exerciseId: 'dumbbell-bench-press', sets: 2, target: 12 }]);
    const plain = logSet(s, { amount: 12, load: 50, unit: 'lb', effort: 'moderate', youth: false }, now + 1);
    const mine = logSet(s, { amount: 12, load: 50, unit: 'lb', effort: 'moderate', youth: false, restAdjust: { 'dumbbell-bench-press': 45 } }, now + 1);
    expect(mine.timer!.durationMs - plain.timer!.durationMs).toBe(45000);
    expect(restAfter(mine, { 'dumbbell-bench-press': 45 })?.seconds).toBe(mine.timer!.durationMs / 1000);
  });

  it('keeps the rest for the set’s purpose when fatigue trims its reps', () => {
    // A hard 8 at 30 lb rounds back to 30 lb and trims the next set to 6 reps, but it is still an 8-rep set: 2 min plus 30 s.
    const s = logSet(session([{ exerciseId: 'leg-press', sets: 2, target: 8 }]), { amount: 8, load: 30, unit: 'lb', effort: 'hard' }, now + 1);
    expect(s.plan[0]).toMatchObject({ suggestedLoad: 30, adjusted: { set: 1, target: 6 } });
    expect(s.timer?.durationMs).toBe(150000);
  });

  it('rests for the next exercise’s first set when moving on', () => {
    let s = session([{ exerciseId: 'dumbbell-bench-press', sets: 1, target: 8 }, { exerciseId: 'forearm-plank', sets: 1, target: 20 }]);
    s = logSet(s, { amount: 8, load: 50, unit: 'lb', effort: 'moderate', youth: false }, now + 1);
    expect(s.timer?.durationMs).toBe(60000);
  });
});

describe('timer controls', () => {
  const resting = () => logSet(session([{ exerciseId: 'dumbbell-bench-press', sets: 2, target: 8 }]), { amount: 8, load: 50, unit: 'lb', effort: 'moderate', youth: false }, now);

  it('adds and takes off time, never below 5 seconds or above 10 minutes', () => {
    const s = resting();
    const longer = adjustTimer(s, 15000, now + 10000);
    expect(longer.timer?.durationMs).toBe(105000);
    expect(restRemainingMs(longer.timer!, now + 10000)).toBe(95000);
    const shorter = adjustTimer(s, -15000, now + 10000);
    expect(restRemainingMs(shorter.timer!, now + 10000)).toBe(65000);
    expect(adjustTimer(s, -600000, now).timer?.durationMs).toBe(5000);
    expect(adjustTimer(s, 3600000, now).timer?.durationMs).toBe(600000);
    for (const t of [longer, shorter]) expect(isMoveSession(t)).toBe(true);
  });

  it('restarts a finished timer when you add time, and resets to the full length', () => {
    const s = resting();
    const done = now + 200000;
    const again = adjustTimer(s, 15000, done);
    expect(again.timer?.state).toBe('running');
    expect(restRemainingMs(again.timer!, done)).toBe(15000);
    const reset = resetTimer(s, now + 50000);
    expect(restRemainingMs(reset.timer!, now + 50000)).toBe(90000);
  });

  it('sets a new length you pick', () => {
    const s = resting();
    expect(setTimerLength(s, 180, now + 1000).timer).toEqual({ state: 'running', durationMs: 180000, endsAtMs: now + 181000 });
    expect(setTimerLength(s, 2, now)).toBe(s);
    expect(setTimerLength(s, 1.5, now)).toBe(s);
  });

  it('works on a hold and keeps a paused timer paused', () => {
    const s = session([{ exerciseId: 'forearm-plank', sets: 2, target: 20 }]);
    expect(adjustTimer(s, 5000, now).timer?.durationMs).toBe(25000);
    const paused = { ...s, timer: { state: 'paused' as const, durationMs: 20000, remainingMs: 8000 } };
    expect(adjustTimer(paused, 5000, now).timer).toEqual({ state: 'paused', durationMs: 25000, remainingMs: 13000 });
    expect(isMoveSession(adjustTimer(s, 5000, now))).toBe(true);
  });
});
