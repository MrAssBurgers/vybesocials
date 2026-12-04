import { describe, expect, it } from 'vitest';
import { exerciseCatalog } from './moveWorkout';
import { exerciseGuide, searchExercises } from './exerciseGuide';

describe('exercise library', () => {
  it('covers every catalog exercise with muscles, setup and mistakes', () => {
    for (const id of Object.keys(exerciseCatalog)) {
      expect(exerciseGuide[id], id).toBeDefined();
      expect(exerciseGuide[id].primary.length, id).toBeGreaterThan(0);
      expect(exerciseGuide[id].mistakes.length, id).toBeGreaterThan(1);
    }
  });
  it('searches by name and muscle and filters by gear', () => {
    expect(searchExercises({ text: 'press' })).toContain('leg-press');
    expect(searchExercises({ muscle: 'lats' })).toEqual(['lat-pulldown', 'supported-dumbbell-row']);
    expect(searchExercises({ gear: 'none' }).every(id => exerciseCatalog[id].equipment.length === 0)).toBe(true);
    expect(searchExercises({ gear: 'mine', owned: ['dumbbells'] })).toContain('dumbbell-shoulder-press');
    expect(searchExercises({ gear: 'mine', owned: ['dumbbells'] })).not.toContain('dumbbell-bench-press');
    expect(searchExercises({ onlyFavorites: true, favorites: ['glute-bridge'] })).toEqual(['glute-bridge']);
  });
});
