import { clampRestAdjust } from './moveWorkout';

/**
 * Your own rest changes, per exercise, on this device. When you add or take off time (or pick a length)
 * during a rest, VYBE keeps that change for the exercise and adds it to every later rest for it.
 */
const KEY = 'vybe.move.restAdjust.v1';

export function readRestAdjust(): Record<string, number> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, number> = {};
    for (const [id, value] of Object.entries(raw)) if (typeof value === 'number' && id.length <= 80) { const v = clampRestAdjust(value); if (v) out[id] = v; }
    return out;
  } catch { return {}; }
}

/** Sets this exercise's change to `seconds` (0 removes it) and returns the updated map. */
export function saveRestAdjust(exerciseId: string, seconds: number): Record<string, number> {
  const all = readRestAdjust();
  const value = clampRestAdjust(seconds);
  if (value) all[exerciseId] = value; else delete all[exerciseId];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode: keep it for this visit only */ }
  return all;
}
