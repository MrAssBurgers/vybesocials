import { describe, expect, it } from 'vitest';
import { buildWeeklyPlan, cleanSavedWorkouts, plannedRoutine, planWorkouts, type PlanInput } from './movePlanEngine';
import { normalizeRewardPlan } from '../../../functions/src/_shared/moveRewardPlan';
import { beginSets, createSession, finishPartial, logSet } from './moveWorkout';

const base: PlanInput = { goals: ['muscle'], location: 'gym', days: 3, minutes: 45, experience: 'some', youth: false, equipment: ['dumbbells', 'bench', 'leg-press', 'lat-pulldown'] };
const dose = (input: Partial<PlanInput>) => planWorkouts(buildWeeklyPlan({ ...base, ...input }))[0].exercises[0];

describe('plan generator workouts', () => {
  it('picks sets and reps from the goal and experience', () => {
    expect(dose({})).toMatchObject({ sets: 3, target: 10 });
    expect(dose({ goals: ['strength'] })).toMatchObject({ sets: 3, target: 6 });
    expect(dose({ goals: ['endurance'] })).toMatchObject({ sets: 2, target: 15 });
    expect(dose({ experience: 'new' })).toMatchObject({ sets: 2, target: 10 });
    expect(dose({ youth: true, goals: ['strength'] })).toMatchObject({ sets: 2, target: 12 });
  });

  it('builds both workouts in slot order with only owned equipment, so rewards still validate', () => {
    const list = planWorkouts(buildWeeklyPlan({ ...base, location: 'home-bodyweight', equipment: [] }));
    expect(list.map(w => w.routine)).toEqual(['A', 'B']);
    for (const w of list) {
      expect(w.exercises.every(e => !['leg-press', 'lat-pulldown', 'dumbbell-bench-press'].includes(e.exerciseId))).toBe(true);
      expect(() => normalizeRewardPlan(w.routine, w.exercises.map(({ exerciseId, sets }) => ({ exerciseId, sets })))).not.toThrow();
      const session = createSession({ routine: w.routine, readiness: 'ready', minutes: 45, experience: 'some', unit: 'lb', equipment: [], custom: w.exercises, now: 1 });
      expect(session.plan.map(p => p.exerciseId)).toEqual(w.exercises.map(e => e.exerciseId));
    }
  });

  it('keeps short sessions short and holds in seconds', () => {
    const [a] = planWorkouts(buildWeeklyPlan({ ...base, minutes: 15 }));
    expect(a.exercises).toHaveLength(3);
    expect(a.exercises.at(-1)).toMatchObject({ exerciseId: 'forearm-plank', target: 30 });
  });

  it('reads back only well-formed saved plan workouts', () => {
    expect(cleanSavedWorkouts({ source: 'ai-plan', minutes: 45, equipment: ['bench'], workouts: { A: { title: 'Plan', custom: [{ exerciseId: 'dead-bug', sets: 2, target: 10 }, { exerciseId: 'nope', sets: 1, target: 1 }] } } }))
      .toEqual({ minutes: 45, equipment: ['bench'], workouts: { A: { title: 'Plan', custom: [{ exerciseId: 'dead-bug', sets: 2, target: 10 }] } } });
    expect(cleanSavedWorkouts({ routine: 'A', minutes: 30 })).toBeNull();
  });
});

describe('next workout from the saved week', () => {
  const day = (kind: string, routine?: string) => ({ kind, title: kind, minutes: 45, ...(routine ? { routine } : {}) });
  // Monday-first: A, rest, B, rest, A, intervals, rest (the owner's live plan shape).
  const saved = cleanSavedWorkouts({ source: 'ai-plan', minutes: 45, equipment: [], updatedAt: 1700000000000,
    workouts: { A: { title: 'A', custom: [{ exerciseId: 'leg-press', sets: 2, target: 8 }] }, B: { title: 'B', custom: [{ exerciseId: 'glute-bridge', sets: 2, target: 10 }] } },
    schedule: [day('strength', 'A'), day('rest'), day('strength', 'B'), day('rest'), day('strength', 'A'), day('intervals'), day('rest')] })!;
  const wednesday = new Date(2026, 11, 2, 9), thursday = new Date(2026, 11, 3, 9), friday = new Date(2026, 11, 4, 9);
  const logged = (routine: 'A' | 'B', at: Date) => {
    const s = beginSets(createSession({ id: routine + at.getTime(), now: at.getTime(), routine, readiness: 'ready', minutes: 30, experience: 'new', unit: 'lb' }), at.getTime());
    return finishPartial(logSet(s, { amount: 8, effort: 'moderate', load: 20 }, at.getTime() + 1), at.getTime() + 2);
  };

  it('keeps the saved time stamp so newer plans can replace untouched workouts', () => {
    expect(saved.updatedAt).toBe(1700000000000);
  });

  it("follows today's strength day, skips rest days and moves on once today is done", () => {
    expect(plannedRoutine(saved, [], wednesday)).toBe('B');
    expect(plannedRoutine(saved, [], thursday)).toBe('A');
    expect(plannedRoutine(saved, [logged('A', friday)], friday)).toBe('A');
    expect(plannedRoutine(saved, [logged('B', wednesday)], wednesday)).toBe('A');
  });

  it('alternates from the last logged workout without a schedule', () => {
    const plain = { ...saved, schedule: undefined };
    expect(plannedRoutine(plain, [logged('A', thursday)], friday)).toBe('B');
    expect(plannedRoutine(null, [logged('B', thursday)], friday)).toBe('A');
  });
});
