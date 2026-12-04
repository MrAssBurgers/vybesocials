import { describe, expect, it } from 'vitest';
import { avoidTerms, cleanCoachRecipe, cleanCoachWorkout, plainReply, wantsWebSearch, workoutGuide } from '../../../functions/src/_shared/coachAgent';
import { normalizeRewardPlan } from '../../../functions/src/_shared/moveRewardPlan';
import { coachPlan, createSession } from './moveWorkout';

describe('GymBro coach workouts', () => {
  it('keeps only exercises the equipment allows, in routine slot order, so rewards still validate', () => {
    const workout = cleanCoachWorkout({ title: 'Push day', routine: 'A', minutes: 33, exercises: [
      { exerciseId: 'leg-press', sets: 3, target: 10 },            // no leg press: dropped
      { exerciseId: 'bodyweight-squat', sets: 5, target: 40 },     // clamped
      { exerciseId: 'made-up-move', sets: 2, target: 8 },          // not in the catalog
      { exerciseId: 'dumbbell-bench-press', sets: 2, target: 8, note: 'Slow down' },
      { exerciseId: 'forearm-plank', sets: 2, target: 90 },
    ] }, ['dumbbells', 'bench'])!;
    expect(workout.minutes).toBe(30);
    expect(workout.exercises.map(e => e.exerciseId)).toEqual(['bodyweight-squat', 'dumbbell-bench-press', 'forearm-plank']);
    expect(workout.exercises[0]).toMatchObject({ sets: 3, target: 15 });
    expect(workout.exercises[2].target).toBe(60);
    expect(() => normalizeRewardPlan('A', workout.exercises.map(({ exerciseId, sets }) => ({ exerciseId, sets })))).not.toThrow();
  });

  it('returns null when nothing fits and lists only allowed moves to the model', () => {
    expect(cleanCoachWorkout({ routine: 'B', exercises: [{ exerciseId: 'lat-pulldown', sets: 2, target: 8 }] }, [])).toBeNull();
    const guide = workoutGuide([]);
    expect(guide).not.toContain('lat-pulldown (');
    expect(guide).toContain('bodyweight-squat (');
  });

  it('starts a session from a coach workout and swaps moves the user cannot do', () => {
    const custom = [{ exerciseId: 'dumbbell-bench-press', sets: 3, target: 10, note: 'Elbows tucked' }, { exerciseId: 'dead-bug', sets: 2, target: 8 }];
    const session = createSession({ routine: 'A', readiness: 'ready', minutes: 30, experience: 'new', unit: 'lb', equipment: [], custom, now: 1 });
    expect(session.plan.map(p => p.exerciseId)).toEqual(['wall-push-up', 'dead-bug']);
    expect(session.plan[1]).toMatchObject({ sets: 2, target: 8 });
    expect(() => normalizeRewardPlan('A', session.plan.map(({ exerciseId, sets }) => ({ exerciseId, sets })))).not.toThrow();
  });

  it('keeps the coach sets and cue when the move fits, and falls back to the standard routine when none fit', () => {
    const plan = coachPlan([{ exerciseId: 'dumbbell-shoulder-press', sets: 3, target: 10, note: 'Ribs down' }], 'B', ['dumbbells'], []);
    expect(plan).toEqual([expect.objectContaining({ exerciseId: 'dumbbell-shoulder-press', sets: 3, target: 10, suggestion: 'Ribs down' })]);
    const fallback = createSession({ routine: 'B', readiness: 'ready', minutes: 30, experience: 'new', unit: 'lb', equipment: [], custom: [{ exerciseId: 'nope', sets: 1, target: 8 }], now: 1 });
    expect(fallback.plan.length).toBeGreaterThan(1);
  });
});

describe('GymBro coach recipes', () => {
  it('drops a recipe that uses an allergy or excluded ingredient', () => {
    const avoid = avoidTerms('Peanuts, shellfish', ['oats']);
    const recipe = { name: 'Protein oats', minutes: 10, servings: 1, ingredients: [{ item: 'Rolled oats', amount: '50 g' }], steps: ['Cook the oats.'] };
    expect(cleanCoachRecipe(recipe, avoid)).toEqual({ recipe: null, blocked: true });
    const ok = cleanCoachRecipe({ ...recipe, name: 'Egg wrap', ingredients: [{ item: 'Eggs', amount: '2' }], steps: ['Scramble.'] }, avoid);
    expect(ok.recipe).toMatchObject({ name: 'Egg wrap', servings: 1 });
  });

  it('searches the web only for questions that need fresh facts', () => {
    expect(wantsWebSearch('Can you look up the best protein powder brands?')).toBe(true);
    expect(wantsWebSearch('Build me a 30 minute workout')).toBe(false);
  });
  it('turns a web-search answer into plain chat text', () => {
    expect(plainReply('Aim for **10–20 hard sets** per week. ([doi.org](https://doi.org/10.1249/x?utm_source=openai))\n\nSee [this review](https://example.org/a).'))
      .toBe('Aim for 10–20 hard sets per week.\n\nSee this review.');
  });
});

describe('gym lookup', () => {
  it('keeps the listed source pages when the answer has no inline citations', async () => {
    const { mergeGymSources } = await import('../../../functions/src/_shared/coachAgent');
    expect(mergeGymSources([], [{ url: 'https://www.planetfitness.com/gyms/frisco?utm_source=openai', title: 'PF Frisco' }, { url: 'http://insecure.example' }, 'junk']))
      .toEqual([{ uri: 'https://www.planetfitness.com/gyms/frisco', title: 'PF Frisco' }]);
  });
  it('maps named machines to equipment and rounds coordinates', async () => {
    const { gymEquipmentFrom, nearPoint } = await import('../../../functions/src/_shared/coachAgent');
    const vocab = ['dumbbells', 'barbell', 'bench', 'squat-rack', 'turf', 'bike', 'stair-climber'];
    expect(gymEquipmentFrom(['bench', 'laser'], ['power racks', 'deadlift platforms', 'turf', 'step mills', 'spin bikes'], vocab).sort())
      .toEqual(['barbell', 'bench', 'bike', 'dumbbells', 'squat-rack', 'stair-climber', 'turf']);
    expect(nearPoint({ lat: 33.16789, lng: -96.93421 })).toEqual({ lat: 33.17, lng: -96.93 });
    expect(nearPoint({ lat: 120, lng: 0 })).toBeNull();
  });
});
