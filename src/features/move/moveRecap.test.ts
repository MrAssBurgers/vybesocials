import { describe, expect, it } from 'vitest';
import { buildRecap, sessionVolume } from './moveRecap';
import { beginSets, createSession, logSet, nextAfterRest, type MoveCustomExercise, type MoveEffort, type MoveSession } from './moveWorkout';

const day = 86400000;
const start = Date.UTC(2026, 10, 20, 17);
type Set = [load: number | null, reps: number, effort?: MoveEffort];

/** Logs every set in order, a minute apart, and returns the finished workout. */
function workout(id: string, at: number, routine: 'A' | 'B', plan: { exerciseId: string; target: number; sets: Set[] }[]): MoveSession {
  const custom: MoveCustomExercise[] = plan.map(p => ({ exerciseId: p.exerciseId, sets: p.sets.length, target: p.target }));
  let s = beginSets(createSession({ id, now: at, routine, readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false, custom }), at);
  let t = at;
  for (const p of plan) for (const [load, amount, effort = 'moderate'] of p.sets) {
    if (s.timer && s.phase === 'rest') s = nextAfterRest(s, t += 1000);
    s = logSet(s, { amount, load, unit: 'lb', effort, youth: false }, t += 60000);
  }
  return s;
}

const first = workout('w1', start, 'A', [
  { exerciseId: 'leg-press', target: 8, sets: [[140, 8], [150, 8]] },
  { exerciseId: 'forearm-plank', target: 30, sets: [[null, 30], [null, 25]] },
]);
const second = workout('w2', start + 7 * day, 'A', [
  { exerciseId: 'leg-press', target: 8, sets: [[150, 8], [160, 8, 'hard']] },
  { exerciseId: 'forearm-plank', target: 30, sets: [[null, 35], [null, 30]] },
]);

describe('workout recap', () => {
  it('treats a first workout as the starting point, not a best', () => {
    const r = buildRecap(first, [first], { youth: false });
    expect(r.bests).toEqual([]);
    expect(r.exercises.map(e => e.trend)).toEqual(['first', 'first']);
    expect(r.exercises[0].vsLast).toBe('First time logged. This is your starting point.');
    expect(r.volumeChange).toBeNull();
    expect(r).toMatchObject({ sets: 4, plannedSets: 4, reps: 16, holdSeconds: 55, volume: 140 * 8 + 150 * 8, nextRoutine: 'B' });
  });

  it('finds new bests, compares each move with last time and the whole workout with the last Workout A', () => {
    const r = buildRecap(second, [first, second], { youth: false });
    expect(r.bests.map(b => b.kind)).toEqual(['heaviest', 'hold']);
    expect(r.bests[0].text).toBe('Heaviest yet: 160 lb × 8');
    expect(r.bests[1].text).toBe('Longest hold yet: 35 s');
    expect(r.headline).toBe('2 new personal bests.');
    expect(r.exercises[0]).toMatchObject({ trend: 'up', vsLast: '+10 lb on your top set since last time' });
    expect(r.exercises[1]).toMatchObject({ trend: 'up', vsLast: '+5 s on your best set since last time' });
    expect(r.volumeChange).toBe(Math.round(((150 + 160) * 8 - (140 + 150) * 8) / ((140 + 150) * 8) * 100));
    expect(r.efforts).toEqual({ easy: 0, moderate: 3, hard: 1 });
  });

  it('says what next time asks for', () => {
    const r = buildRecap(second, [first, second], { youth: false });
    expect(r.exercises[0].next?.label).toMatch(/^\d+ lb × \d+ reps$/);
    expect(r.exercises[1].next?.label).toMatch(/^\d+ s$/);
  });

  it('shows a drop honestly and ignores later or unfinished workouts', () => {
    const lighter = workout('w3', start + 14 * day, 'A', [{ exerciseId: 'leg-press', target: 8, sets: [[140, 8], [150, 6]] }]);
    const later = workout('w4', start + 21 * day, 'A', [{ exerciseId: 'leg-press', target: 8, sets: [[300, 8]] }]);
    const open = { ...workout('w5', start + 10 * day, 'A', [{ exerciseId: 'leg-press', target: 8, sets: [[400, 8]] }]), status: 'active' as const };
    const r = buildRecap(lighter, [first, second, lighter, later, open], { youth: false });
    expect(r.exercises[0]).toMatchObject({ trend: 'down', vsLast: '−10 lb on your top set since last time', best: null });
    expect(r.bests).toEqual([]);
    expect(r.volumeChange).toBeLessThan(0);
  });

  it('counts both sides of a one-side-at-a-time move and converts kilograms', () => {
    const s = workout('w6', start, 'B', [{ exerciseId: 'supported-dumbbell-row', target: 10, sets: [[25, 10]] }]);
    expect(sessionVolume(s)).toBe(500);
    const kg = { ...s, logs: s.logs.map(l => ({ ...l, unit: 'kg' as const })) };
    expect(sessionVolume(kg, 'lb')).toBeGreaterThan(1100);
  });
});

describe('a hard set', () => {
  it('eases the moves still to come but keeps the finished move’s planned reps', () => {
    const custom = [{ exerciseId: 'dumbbell-bench-press', sets: 1, target: 12 }, { exerciseId: 'leg-press', sets: 2, target: 15 }];
    const fresh = beginSets(createSession({ id: 'h1', now: start, routine: 'A', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false, custom }), start);
    const s = logSet(fresh, { amount: 8, load: 50, unit: 'lb', effort: 'hard', youth: false }, start + 60000);
    expect(s.exerciseIndex).toBe(0);
    expect(s.plan[0].target).toBe(12);
    expect(s.plan[1].target).toBeLessThanOrEqual(15);
    expect(s.plan[1].suggestion).toContain('That set felt hard');
  });
});
