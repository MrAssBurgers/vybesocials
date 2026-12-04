import { afterEach, describe, expect, it, vi } from 'vitest';

const writes = vi.hoisted(() => [] as unknown[]);
vi.mock('@/lib/firebase/firestoreDb', () => ({ setDocument: vi.fn(async (_path: string, _id: string, data: unknown) => { writes.push(data); }) }));

import { SAVED_PLAN_VERSION, upgradeSavedPlan } from './MoveAIPlan';
import { buildWeeklyPlan, type PlanInput } from './movePlanEngine';

const owner = { uid: 'u1', profileId: 'p1' };
const input = { goals: ['posture'], location: 'gym', days: 3, minutes: 45, experience: 'some', equipment: ['dumbbells', 'bench', 'leg-press', 'lat-pulldown'] } as Omit<PlanInput, 'youth'>;
const oldDoc = (youth: boolean, over: Record<string, unknown> = {}) => {
  const plan = buildWeeklyPlan({ ...input, youth } as PlanInput);
  return { source: 'ai-plan', version: 4, minutes: 45, equipment: plan.equipment,
    schedule: plan.week.map(d => ({ minutes: d.minutes, title: d.title, kind: d.kind, ...(d.routine ? { routine: d.routine } : {}) })), ...over };
};

afterEach(() => { writes.length = 0; localStorage.clear(); });

describe('upgrading a plan saved by the older planner', () => {
  it('rebuilds it from this device’s answers so the goal sets the order', async () => {
    localStorage.setItem('vybe.move.aiPlan.' + JSON.stringify(['u1', 'p1']), JSON.stringify({ input }));
    expect(await upgradeSavedPlan(owner, true, oldDoc(true))).toBe(true);
    const doc = writes[0] as { version: number; workouts: { A: { custom: { exerciseId: string }[] } } };
    expect(doc.version).toBe(SAVED_PLAN_VERSION);
    expect(doc.workouts.A.custom[0].exerciseId).toBe('supported-dumbbell-row');
  });

  it('leaves current plans, other devices’ plans and coach workouts alone', async () => {
    localStorage.setItem('vybe.move.aiPlan.' + JSON.stringify(['u1', 'p1']), JSON.stringify({ input }));
    expect(await upgradeSavedPlan(owner, true, oldDoc(true, { version: SAVED_PLAN_VERSION }))).toBe(false);
    expect(await upgradeSavedPlan(owner, true, oldDoc(true, { minutes: 30 }))).toBe(false);
    expect(await upgradeSavedPlan(owner, true, { routine: 'A', minutes: 45, custom: [], version: 2 })).toBe(false);
    localStorage.clear();
    expect(await upgradeSavedPlan(owner, true, oldDoc(true))).toBe(false);
    expect(writes).toHaveLength(0);
  });
});
