import { describe, expect, it } from 'vitest';
import { buildWeeklyPlan, planSources, validPlanInput, type PlanInput } from './movePlanEngine';

const base: PlanInput = { goals: ['muscle'], location: 'gym', days: 4, minutes: 45, experience: 'some', youth: false };
const strengthIndexes = (input: PlanInput) => buildWeeklyPlan(input).week.flatMap((d, i) => d.kind === 'strength' ? [i] : []);

describe('evidence-based MOVE plans', () => {
  it('uses exactly the chosen number of training days and never stacks full-body days', () => {
    for (const days of [2, 3, 4, 5, 6]) for (const goals of [['muscle'], ['endurance'], ['abs', 'lose-fat']] as PlanInput['goals'][]) {
      const plan = buildWeeklyPlan({ ...base, days, goals });
      expect(plan.week.filter(d => d.kind !== 'rest' && !(d.kind === 'mobility' && d.minutes === 10))).toHaveLength(days);
      const strength = strengthIndexes({ ...base, days, goals });
      strength.slice(1).forEach((day, i) => expect(day - strength[i]).toBeGreaterThan(1));
    }
  });

  it('trains each muscle at least twice a week for muscle goals and alternates A/B', () => {
    const plan = buildWeeklyPlan(base);
    expect(plan.strengthDays).toBe(3);
    expect(plan.week.filter(d => d.routine).map(d => d.routine)).toEqual(['A', 'B', 'A']);
    expect(plan.sources).toEqual(expect.arrayContaining(['schoenfeld2016', 'schoenfeld2017']));
  });

  it('tells the truth about abs and jawlines and cites the spot-reduction trial', () => {
    const plan = buildWeeklyPlan({ ...base, goals: ['abs', 'jawline'] });
    expect(plan.insights.map(i => i.title)).toEqual(expect.arrayContaining(['The truth about abs', 'The truth about jawlines']));
    expect(plan.sources).toContain('vispute2011');
  });

  it('keeps young users away from weight-loss and protein advice', () => {
    const plan = buildWeeklyPlan({ ...base, goals: ['lose-fat', 'muscle'], youth: true });
    const text = JSON.stringify(plan);
    expect(text).not.toMatch(/g per kg|1\.6 g|deficit|calorie target/i);
    expect(plan.headline).not.toMatch(/lose weight/i);
    expect(plan.sources).toEqual(expect.arrayContaining(['faigenbaum2009', 'paruthi2016']));
    expect(plan.sources).not.toContain('morton2018');
  });

  it('matches equipment to the training place and cites only known sources with DOI links', () => {
    expect(buildWeeklyPlan({ ...base, location: 'home-bodyweight' }).equipment).toEqual([]);
    expect(buildWeeklyPlan(base).equipment).toContain('leg-press');
    for (const source of Object.values(planSources)) expect(source.url).toMatch(/^https:\/\/doi\.org\/10\./);
  });

  it('builds around the equipment a looked-up gym actually has', () => {
    const gym = { ...base, goals: ['lose-fat'] as typeof base.goals, experience: 'some' as const, equipment: ['dumbbells', 'rower'] as const, gymName: 'Iron Works' };
    const plan = buildWeeklyPlan({ ...gym, equipment: [...gym.equipment] });
    expect(plan.equipment).toEqual(['dumbbells']);
    expect(plan.week.filter(d => d.kind === 'cardio' || d.kind === 'intervals').every(d => d.detail.includes('rower'))).toBe(true);
    expect(validPlanInput({ ...gym, equipment: ['laser-cannon'] })).toBe(false);
    expect(validPlanInput({ ...gym, gymName: 'x'.repeat(121) })).toBe(false);
  });

  it('rejects malformed input', () => {
    expect(validPlanInput(base)).toBe(true);
    expect(validPlanInput({ ...base, goals: [] })).toBe(false);
    expect(validPlanInput({ ...base, goals: ['abs', 'muscle', 'health', 'posture', 'mobility'] })).toBe(false);
    expect(validPlanInput({ ...base, days: 7 })).toBe(false);
    expect(validPlanInput({ ...base, location: 'moon' })).toBe(false);
  });
});
