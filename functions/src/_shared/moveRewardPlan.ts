import { HttpsError } from 'firebase-functions/v2/https';

// Server-owned subset of the MOVE workout catalog needed to validate reward events.
const alternatives: Record<string, readonly string[]> = {
  'leg-press': ['bodyweight-squat', 'goblet-squat-to-bench'],
  'dumbbell-romanian-deadlift': ['bodyweight-hip-hinge', 'glute-bridge'],
  'dumbbell-bench-press': ['incline-push-up', 'wall-push-up'],
  'supported-dumbbell-row': ['prone-w-raise'],
  'dead-bug': ['heel-slide', 'bird-dog'],
  'forearm-plank': ['knee-plank', 'bird-dog'],
  'goblet-squat-to-bench': ['bodyweight-squat', 'leg-press'],
  'glute-bridge': ['bodyweight-hip-hinge'],
  'dumbbell-shoulder-press': ['incline-push-up', 'wall-push-up'],
  'lat-pulldown': ['supported-dumbbell-row', 'prone-w-raise'],
  'reverse-crunch': ['dead-bug', 'heel-slide'],
  'side-plank': ['bent-knee-side-plank', 'knee-plank'],
  'bodyweight-squat': ['goblet-squat-to-bench', 'leg-press'],
  'bodyweight-hip-hinge': ['glute-bridge', 'dumbbell-romanian-deadlift'],
  'incline-push-up': ['wall-push-up', 'dumbbell-bench-press'],
  'wall-push-up': ['incline-push-up'],
  'prone-w-raise': ['supported-dumbbell-row', 'lat-pulldown'],
  'heel-slide': ['dead-bug', 'bird-dog'],
  'knee-plank': ['forearm-plank', 'bird-dog'],
  'bird-dog': ['dead-bug', 'heel-slide'],
  'bent-knee-side-plank': ['knee-plank', 'side-plank'],
};

export const alternativesForGymBro = (exercise: unknown): boolean =>
  typeof exercise === 'string' && Object.hasOwn(alternatives, exercise);

export const rewardRoutines = {
  A: ['leg-press', 'dumbbell-romanian-deadlift', 'dumbbell-bench-press', 'supported-dumbbell-row', 'dead-bug', 'forearm-plank'],
  B: ['goblet-squat-to-bench', 'glute-bridge', 'dumbbell-shoulder-press', 'lat-pulldown', 'reverse-crunch', 'side-plank'],
};
const timed = new Set(['forearm-plank', 'side-plank', 'knee-plank', 'bent-knee-side-plank']);

type PlanEntry = { exerciseId: string; sets: number };
const invalidPlan = () => new HttpsError('invalid-argument', 'Invalid MOVE workout plan.');

export function normalizeRewardPlan(routine: unknown, plan: unknown): PlanEntry[] {
  if (routine !== 'A' && routine !== 'B') throw invalidPlan();
  const slots = rewardRoutines[routine];
  if (!Array.isArray(plan) || plan.length < 1 || plan.length > slots.length ||
      Reflect.ownKeys(plan).length !== plan.length + 1) throw invalidPlan();

  const normalized: PlanEntry[] = [];
  const used = new Set<string>();
  for (const entry of plan) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
        Reflect.ownKeys(entry).length !== 2 || !Object.hasOwn(entry, 'exerciseId') || !Object.hasOwn(entry, 'sets')) {
      throw invalidPlan();
    }
    const { exerciseId, sets } = entry;
    if (typeof exerciseId !== 'string' || used.has(exerciseId) ||
        !Number.isInteger(sets) || sets < 1 || sets > 3) throw invalidPlan();
    used.add(exerciseId);
    normalized.push({ exerciseId, sets });
  }
  // Goal-based plans may reorder moves (for example pulls first for posture). Each move still
  // needs its own routine slot: the slot's exercise or one of its listed alternatives.
  if (!assignSlots(slots, normalized.map(entry => entry.exerciseId))) throw invalidPlan();
  return normalized;
}

/** Gives each exercise a distinct slot it may fill, in any order; null when that is impossible. */
export function assignSlots(slots: readonly string[], exerciseIds: readonly string[]): number[] | null {
  const fits = (id: string, slot: number) => slots[slot] === id || (alternatives[slots[slot]]?.includes(id) ?? false);
  const taken = new Array<boolean>(slots.length).fill(false);
  const result: number[] = [];
  const place = (i: number): boolean => {
    if (i === exerciseIds.length) return true;
    for (let slot = 0; slot < slots.length; slot++) {
      if (taken[slot] || !fits(exerciseIds[i], slot)) continue;
      taken[slot] = true; result[i] = slot;
      if (place(i + 1)) return true;
      taken[slot] = false;
    }
    return false;
  };
  return exerciseIds.length <= slots.length && place(0) ? result : null;
}

export function rewardSetAt(plan: readonly PlanEntry[], ordinal: number): { exerciseId: string; alternatives: readonly string[] } | null {
  if (!Number.isInteger(ordinal) || ordinal < 0) return null;
  let remaining = ordinal;
  for (const { exerciseId, sets } of plan) {
    if (remaining < sets) {
      return {
        exerciseId,
        alternatives: alternatives[exerciseId].filter(id => !plan.some(entry => entry.exerciseId === id)),
      };
    }
    remaining -= sets;
  }
  return null;
}

export function validRewardAmount(exerciseId: string, amount: unknown): boolean {
  return Object.hasOwn(alternatives, exerciseId) && typeof amount === 'number' && Number.isInteger(amount) &&
    amount >= 1 && amount <= (timed.has(exerciseId) ? 600 : 100);
}
export { alternatives as rewardAlternatives };
