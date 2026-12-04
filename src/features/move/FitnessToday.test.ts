import { describe, expect, it } from 'vitest';
import { checkInAdvice, todaysPlan } from './FitnessToday';

describe('Today', () => {
  it('never encourages training through pain', () => {
    expect(checkInAdvice(5, 5)).toMatch(/stop/);
    expect(checkInAdvice(1, 1)).toMatch(/easy/);
    expect(checkInAdvice(5, 1)).toMatch(/fresh/);
    expect(checkInAdvice(null, null)).toBeNull();
  });
  it('reads today from a Monday-first schedule', () => {
    const schedule = ['strength', 'rest', 'cardio', 'rest', 'strength', 'rest', 'rest'].map(kind => ({ kind, title: kind, minutes: 30 })) as never;
    expect(todaysPlan({ minutes: 30, equipment: [], workouts: {}, schedule }, new Date(2026, 11, 2))?.kind).toBe('cardio'); // Wednesday
    expect(todaysPlan(null)).toBeNull();
  });
});
