import { describe, expect, it } from 'vitest';
import { createSession, beginSets, logSet, nextAfterRest, skipMovement, isMoveSession, type MoveSession } from './moveWorkout';
import { canUndoLastSet, estimatedOneRepMax, personalRecords, previousPerformance, undoLastSet } from './moveHistory';

const start = (now = 1_000_000) => beginSets(createSession({ routine: 'A', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', equipment: ['dumbbells', 'bench', 'leg-press', 'lat-pulldown'], now, id: 's1' }), now);

describe('undoLastSet', () => {
  it('takes back the set just logged and returns to it without duplicating', () => {
    let s = start();
    s = logSet(s, { amount: 8, effort: 'moderate', load: 100 }, 1_000_100);
    expect(s.phase).toBe('rest');
    const undone = undoLastSet(s, 1_000_200);
    expect(undone.logs).toHaveLength(0);
    expect(undone.phase).toBe('exercise');
    expect(undone.exerciseIndex).toBe(0);
    expect(isMoveSession(undone)).toBe(true);
    const relogged = logSet(undone, { amount: 9, effort: 'moderate', load: 100 }, 1_000_300);
    expect(relogged.logs.map(l => l.setNumber)).toEqual([1]);
  });

  it('can step back into the previous movement after rest moved on', () => {
    let s = start();
    for (let i = 0; i < s.plan[0].sets; i++) { s = logSet(s, { amount: 8, effort: 'moderate', load: 100 }, 1_000_100 + i); s = nextAfterRest(s, 1_000_200 + i); }
    expect(s.exerciseIndex).toBe(1);
    const undone = undoLastSet(s, 1_001_000);
    expect(undone.exerciseIndex).toBe(0);
    expect(undone.logs).toHaveLength(s.plan[0].sets - 1);
    expect(isMoveSession(undone)).toBe(true);
  });

  it('refuses after a skip, before any set, and on finished workouts', () => {
    let s = start();
    expect(canUndoLastSet(s)).toBe(false);
    s = logSet(s, { amount: 8, effort: 'moderate' }, 1_000_100);
    s = nextAfterRest(s, 1_000_200);
    s = skipMovement(s, 1_000_300);
    expect(undoLastSet(s, 1_000_400)).toBe(s);
    const done = { ...start(), status: 'completed', phase: 'summary', timer: null } as MoveSession;
    expect(undoLastSet(done)).toBe(done);
  });
});

describe('history', () => {
  const finished = (id: string, at: number, amount: number, load: number | null): MoveSession => {
    let s = createSession({ routine: 'A', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', equipment: ['dumbbells', 'bench', 'leg-press', 'lat-pulldown'], now: at, id });
    s = beginSets(s, at);
    s = logSet(s, { amount, effort: 'moderate', load }, at + 10);
    return { ...s, status: 'partial', phase: 'summary', timer: null };
  };
  it('finds the most recent result for an exercise and skips the open workout', () => {
    const entries = [finished('old', 1000, 6, 90), finished('new', 5000, 8, 100), { ...start(9000), id: 'open' }];
    const prev = previousPerformance(entries, 'leg-press', 'open');
    expect(prev?.sets).toEqual([{ amount: 8, load: 100, unit: 'lb', measure: 'reps' }]);
  });
  it('labels nothing as a max outside 1–12 reps and computes Epley', () => {
    expect(estimatedOneRepMax(100, 10)).toBeCloseTo(133.3, 1);
    expect(estimatedOneRepMax(100, 1)).toBe(100);
    expect(estimatedOneRepMax(100, 15)).toBeNull();
    expect(estimatedOneRepMax(null, 5)).toBeNull();
  });
  it('builds records with heaviest load and volume', () => {
    const [record] = personalRecords([finished('a', 1000, 8, 100), finished('b', 2000, 5, 120)]);
    expect(record.exerciseId).toBe('leg-press');
    expect(record.heaviest).toMatchObject({ load: 120, amount: 5 });
    expect(record.volume).toBe(800 + 600);
    expect(record.estimated1rm?.value).toBe(140);
  });
});
