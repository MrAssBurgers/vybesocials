import { describe, expect, it } from 'vitest';
import { cleanDay, cleanFood, dayTotals, localDayKey, recentFoods } from './fitnessDay';

describe('fitness day log', () => {
  it('keeps unknown nutrition distinct from zero', () => {
    const foods = [cleanFood({ id: 'a', name: 'Oats', meal: 'breakfast', servings: 1, calories: 150, protein: 5, carbs: null, fat: 0, at: 1 })!,
      cleanFood({ id: 'b', name: 'Mystery bar', meal: 'snack', servings: 2, calories: null, protein: null, carbs: null, fat: null, at: 2 })!];
    const t = dayTotals(foods);
    expect(t.calories).toEqual({ value: 150, unknown: 1 });
    expect(t.fat).toEqual({ value: 0, unknown: 1 });
    expect(t.carbs).toEqual({ value: 0, unknown: 2 });
  });
  it('drops malformed values and clamps scales', () => {
    expect(cleanDay({ energy: 9, soreness: 3, waterMl: -5, foods: [{ id: 'x' }] })).toEqual({ energy: null, soreness: 3, waterMl: 0, foods: [] });
    expect(cleanDay(null).waterMl).toBe(0);
  });
  it('lists recent foods once, newest first', () => {
    const f = (name: string, at: number) => cleanFood({ id: name + at, name, meal: 'lunch', calories: 1, at })!;
    const r = recentFoods([{ energy: null, soreness: null, waterMl: 0, foods: [f('Rice', 1), f('Eggs', 3)] }, { energy: null, soreness: null, waterMl: 0, foods: [f('rice', 5)] }]);
    expect(r.map(x => x.name)).toEqual(['rice', 'Eggs']);
  });
  it('uses the local calendar day', () => {
    expect(localDayKey(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});
