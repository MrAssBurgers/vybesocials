import { exerciseCatalog, type MoveSession, type MoveSetLog, type MoveUnit } from './moveWorkout';

const runningTimer = (seconds: number, now: number) => ({ state: 'running' as const, durationMs: seconds * 1000, endsAtMs: now + seconds * 1000 });

/**
 * Takes back the most recent set while the workout is still open. The cursor returns to that set,
 * so the next log reuses its planned slot and no duplicate set is created.
 * Refused once a later movement was skipped (the skip record counts sets that came before it).
 */
export function undoLastSet(session: MoveSession, now = Date.now()): MoveSession {
  const last = session.logs.at(-1);
  if (session.status !== 'active' || !last || (session.phase !== 'rest' && session.phase !== 'exercise')) return session;
  if ((session.skipped ?? []).some(skip => skip.planIndex >= last.planIndex)) return session;
  const entry = session.plan[last.planIndex];
  const exercise = exerciseCatalog[entry.exerciseId];
  const timer = exercise.measure === 'seconds' ? runningTimer(entry.target * (exercise.perSide ? 2 : 1), now) : null;
  return { ...session, logs: session.logs.slice(0, -1), exerciseIndex: last.planIndex, phase: 'exercise', timer, updatedAt: now };
}

export const canUndoLastSet = (session: MoveSession) => undoLastSet(session, session.updatedAt) !== session;

export interface PreviousPerformance { at: number; sets: Pick<MoveSetLog, 'amount' | 'load' | 'unit' | 'measure'>[] }

/** The last finished or partial workout that included this exercise, with every set logged for it. */
export function previousPerformance(entries: MoveSession[], exerciseId: string, excludeId?: string): PreviousPerformance | null {
  let best: PreviousPerformance | null = null;
  for (const session of entries) {
    if (session.id === excludeId || session.status === 'active') continue;
    const sets = session.logs.filter(log => log.exerciseId === exerciseId);
    if (!sets.length) continue;
    const at = sets[sets.length - 1].at;
    if (!best || at > best.at) best = { at, sets: sets.map(({ amount, load, unit, measure }) => ({ amount, load, unit, measure })) };
  }
  return best;
}

export function describeSets(previous: PreviousPerformance): string {
  return previous.sets.map(set => set.amount + (set.measure === 'seconds' ? 's' : '') + (set.load != null ? ' × ' + set.load + ' ' + set.unit : '')).join(', ');
}

/**
 * Epley estimate. Only for loaded sets of 1–12 reps, where the formula is reasonable.
 * Always shown with the word "estimated": it is not a tested max.
 */
export function estimatedOneRepMax(load: number | null, reps: number): number | null {
  if (load == null || load <= 0 || !Number.isInteger(reps) || reps < 1 || reps > 12) return null;
  return Math.round((reps === 1 ? load : load * (1 + reps / 30)) * 10) / 10;
}

export interface ExerciseRecord {
  exerciseId: string;
  bestAmount: number;
  measure: 'reps' | 'seconds';
  heaviest: { load: number; unit: MoveUnit; amount: number; at: number } | null;
  estimated1rm: { value: number; unit: MoveUnit; at: number } | null;
  volume: number;
  sets: number;
  lastAt: number;
}

/** Personal records per exercise from saved workouts. Loads are compared within one unit only. */
export function personalRecords(entries: MoveSession[]): ExerciseRecord[] {
  const records = new Map<string, ExerciseRecord>();
  for (const session of entries) {
    if (session.status === 'active') continue;
    for (const log of session.logs) {
      const record = records.get(log.exerciseId) ?? { exerciseId: log.exerciseId, bestAmount: 0, measure: log.measure, heaviest: null, estimated1rm: null, volume: 0, sets: 0, lastAt: 0 };
      record.sets += 1;
      record.lastAt = Math.max(record.lastAt, log.at);
      record.bestAmount = Math.max(record.bestAmount, log.amount);
      if (log.load != null && log.load > 0) {
        if (!record.heaviest || (record.heaviest.unit === log.unit && log.load > record.heaviest.load)) record.heaviest = { load: log.load, unit: log.unit, amount: log.amount, at: log.at };
        if (log.measure === 'reps') {
          record.volume += log.load * log.amount * (exerciseCatalog[log.exerciseId]?.perSide ? 2 : 1);
          const e1rm = estimatedOneRepMax(log.load, log.amount);
          if (e1rm != null && (!record.estimated1rm || (record.estimated1rm.unit === log.unit && e1rm > record.estimated1rm.value))) record.estimated1rm = { value: e1rm, unit: log.unit, at: log.at };
        }
      }
      records.set(log.exerciseId, record);
    }
  }
  return [...records.values()].sort((a, b) => b.lastAt - a.lastAt);
}
