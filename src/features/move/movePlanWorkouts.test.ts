import { describe, expect, it } from 'vitest';
import { buildWeeklyPlan, cleanSavedWorkouts, plannedRoutine, planWorkouts, type PlanInput } from './movePlanEngine';
import { normalizeRewardPlan } from '../../../functions/src/_shared/moveRewardPlan';
import { beginSets, createSession, finishPartial, logSet } from './moveWorkout';

const base: PlanInput = { goals: ['muscle'], location: 'gym', days: 3, minutes: 45, experience: 'some', youth: false, equipment: ['dumbbells', 'bench', 'leg-press', 'lat-pulldown'] };
const dose = (input: Partial<PlanInput>) => planWorkouts(buildWeeklyPlan({ ...base, ...input }))[0].exercises[0];

describe('plan generator workouts', () => {
  it('picks sets and reps from the goal and experience', () => {
    // Weighted moves: 3 light-to-heavy sets; the target is the top set.
    expect(dose({})).toMatchObject({ sets: 3, target: 8 });
    expect(dose({ goals: ['strength'] })).toMatchObject({ sets: 3, target: 4 });
    expect(dose({ goals: ['health'] })).toMatchObject({ sets: 3, target: 4 });
    expect(dose({ goals: ['endurance'] })).toMatchObject({ sets: 3, target: 10 });
    expect(dose({ youth: true, goals: ['strength'] })).toMatchObject({ sets: 3, target: 6 });
    expect(dose({ goals: ['strength'] }).note).toContain('12 / 8 / 4');
    // Bodyweight moves keep straight sets from the goal.
    const home = (input: Partial<PlanInput>) => planWorkouts(buildWeeklyPlan({ ...base, location: 'home-bodyweight', equipment: [], ...input }))[0].exercises[0];
    expect(home({})).toMatchObject({ sets: 3, target: 10 });
    expect(home({ goals: ['strength'] })).toMatchObject({ sets: 3, target: 6 });
    expect(home({ goals: ['endurance'] })).toMatchObject({ sets: 2, target: 15 });
    expect(home({ youth: true, goals: ['health'] })).toMatchObject({ sets: 2, target: 12 });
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
    const [a] = planWorkouts(buildWeeklyPlan({ ...base, goals: ['health'], minutes: 15 }));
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

describe('workouts shaped by the goal', () => {
  const ids = (input: Partial<PlanInput>, routine = 0) => planWorkouts(buildWeeklyPlan({ ...base, ...input }))[routine].exercises.map(e => e.exerciseId);
  const workout = (input: Partial<PlanInput>, routine = 0) => planWorkouts(buildWeeklyPlan({ ...base, ...input }))[routine];
  const valid = (input: Partial<PlanInput>) => {
    for (const w of planWorkouts(buildWeeklyPlan({ ...base, ...input }))) {
      expect(() => normalizeRewardPlan(w.routine, w.exercises.map(({ exerciseId, sets }) => ({ exerciseId, sets })))).not.toThrow();
      const session = createSession({ routine: w.routine, readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false,
        equipment: plan(input).equipment, custom: w.exercises, now: 1 });
      expect(session.plan.map(p => p.exerciseId)).toEqual(w.exercises.map(e => e.exerciseId));
    }
  };
  const plan = (input: Partial<PlanInput>) => buildWeeklyPlan({ ...base, ...input });

  it('puts back and pulling moves first for posture, with bird dogs and extra back sets', () => {
    expect(ids({ goals: ['posture'] })).toEqual(['supported-dumbbell-row', 'dumbbell-romanian-deadlift', 'leg-press', 'dumbbell-bench-press', 'bird-dog', 'forearm-plank']);
    expect(ids({ goals: ['posture'] }, 1)[0]).toBe('lat-pulldown');
    expect(workout({ goals: ['posture'] }).exercises[0]).toMatchObject({ sets: 3 });
    valid({ goals: ['posture'] });
  });

  it('alternates legs and upper body for stamina and fat loss, with 15 reps and short rests', () => {
    expect(ids({ goals: ['lose-fat'] })).toEqual(['leg-press', 'dumbbell-bench-press', 'dumbbell-romanian-deadlift', 'supported-dumbbell-row', 'dead-bug', 'forearm-plank']);
    const [first] = createSession({ routine: 'A', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false, custom: workout({ goals: ['endurance'] }).exercises, now: 1 }).plan;
    expect(first).toMatchObject({ target: 10, sets: 3 });
    const bridge = createSession({ routine: 'B', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false, custom: workout({ goals: ['endurance'] }, 1).exercises, now: 1 }).plan
      .find(p => p.exerciseId === 'glute-bridge');
    expect(bridge).toMatchObject({ target: 15, restSeconds: 60 });
    valid({ goals: ['lose-fat'] });
  });

  it('keeps heavy lifts first with long rests for strength, and drops core first in short sessions', () => {
    const [first] = createSession({ routine: 'A', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false, custom: workout({ goals: ['strength'] }).exercises, now: 1 }).plan;
    expect(first).toMatchObject({ exerciseId: 'leg-press', target: 4, sets: 3, restSeconds: 180 });
    expect(ids({ goals: ['strength'], minutes: 15 })).toEqual(['leg-press', 'dumbbell-bench-press', 'supported-dumbbell-row']);
    expect(ids({ goals: ['strength'], minutes: 15 }, 1)).toEqual(['goblet-squat-to-bench', 'dumbbell-shoulder-press', 'lat-pulldown']);
    valid({ goals: ['strength'], minutes: 15 });
  });

  it('picks loaded versions for muscle and strength when the gym has them', () => {
    expect(ids({ goals: ['muscle'] }, 1)).toContain('goblet-squat-to-bench');
    expect(ids({ goals: ['muscle'] })).toEqual(['leg-press', 'dumbbell-bench-press', 'dumbbell-romanian-deadlift', 'supported-dumbbell-row', 'dead-bug', 'forearm-plank']);
  });

  it('keeps and adds core work for abs, after the big lifts', () => {
    expect(ids({ goals: ['abs'], minutes: 15 })).toEqual(['leg-press', 'dead-bug', 'forearm-plank']);
    const core = workout({ goals: ['abs'] }).exercises.filter(e => ['dead-bug', 'forearm-plank'].includes(e.exerciseId));
    expect(core.every(e => e.sets === 3)).toBe(true);
    expect(workout({ goals: ['muscle', 'abs'] }).exercises.find(e => e.exerciseId === 'dead-bug')).toMatchObject({ sets: 3 });
    valid({ goals: ['abs'], minutes: 15 });
  });

  it('gives each goal a different workout', () => {
    const shapes = (['strength', 'muscle', 'lose-fat', 'abs', 'posture'] as const).map(g => JSON.stringify(workout({ goals: [g] }).exercises));
    expect(new Set(shapes).size).toBe(shapes.length);
  });

  it('still builds valid workouts at home without equipment', () => {
    for (const goals of [['posture'], ['strength'], ['abs'], ['lose-fat']] as PlanInput['goals'][]) valid({ goals, location: 'home-bodyweight', equipment: [] });
  });
});

describe('reward plans in any order', () => {
  it('accepts reordered moves that each fill their own slot and rejects two moves for one slot', () => {
    expect(normalizeRewardPlan('A', [{ exerciseId: 'supported-dumbbell-row', sets: 3 }, { exerciseId: 'leg-press', sets: 2 }, { exerciseId: 'bird-dog', sets: 2 }, { exerciseId: 'forearm-plank', sets: 2 }]))
      .toHaveLength(4);
    expect(() => normalizeRewardPlan('A', [{ exerciseId: 'leg-press', sets: 2 }, { exerciseId: 'bodyweight-squat', sets: 2 }])).toThrow();
    expect(() => normalizeRewardPlan('A', [{ exerciseId: 'lat-pulldown', sets: 2 }])).toThrow();
  });
});
