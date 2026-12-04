import { estimatedOneRepMax } from './moveHistory';
import { loadText, prescribe, type Prescription } from './moveProgression';
import { convertMoveLoad, exerciseCatalog, type MoveEffort, type MoveSession, type MoveSetLog, type MoveUnit } from './moveWorkout';

/**
 * Everything the finished-workout recap shows, worked out from the workout and your earlier ones:
 * time, sets, weight moved, how it felt, new personal bests, a comparison with last time for each
 * exercise, and what VYBE will ask for next time.
 */
export type Trend = 'up' | 'same' | 'down' | 'first';
export interface RecapBest { exerciseId: string; kind: 'heaviest' | 'strength' | 'reps' | 'hold'; text: string }
export interface RecapExercise {
  exerciseId: string;
  name: string;
  logs: MoveSetLog[];
  /** Compared with the last workout that had this exercise. */
  trend: Trend;
  vsLast: string;
  best: RecapBest | null;
  next: { label: string; reason: string } | null;
}
export interface Recap {
  headline: string;
  minutes: number;
  sets: number;
  plannedSets: number;
  reps: number;
  /** Weight × reps over every loaded set, in the workout's unit. */
  volume: number;
  holdSeconds: number;
  efforts: Record<MoveEffort, number>;
  bests: RecapBest[];
  exercises: RecapExercise[];
  /** Volume change from the last workout of the same routine, in percent; null with nothing to compare. */
  volumeChange: number | null;
  nextRoutine: 'A' | 'B';
}

const sides = (log: MoveSetLog) => exerciseCatalog[log.exerciseId]?.perSide ? 2 : 1;
const loadIn = (log: MoveSetLog, unit: MoveUnit) => log.load == null || log.load <= 0 ? null : convertMoveLoad(log.load, log.unit, unit);
const round = (n: number) => Math.round(n * 10) / 10;
const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');

export function sessionVolume(session: MoveSession, unit: MoveUnit = session.unit): number {
  return Math.round(session.logs.reduce((sum, log) => {
    const load = loadIn(log, unit);
    return log.measure === 'reps' && load != null ? sum + load * log.amount * sides(log) : sum;
  }, 0));
}

interface Peak { heaviest: number | null; heaviestReps: number; strength: number | null; amount: number; topLoad: number | null; topReps: number }
function peak(logs: MoveSetLog[], unit: MoveUnit): Peak {
  let heaviest: number | null = null, heaviestReps = 0, strength: number | null = null, amount = 0;
  for (const log of logs) {
    amount = Math.max(amount, log.amount);
    const load = loadIn(log, unit);
    if (load == null || log.measure !== 'reps') continue;
    if (heaviest == null || load > heaviest || (load === heaviest && log.amount > heaviestReps)) { heaviest = load; heaviestReps = log.amount; }
    const e1rm = estimatedOneRepMax(load, log.amount);
    if (e1rm != null && (strength == null || e1rm > strength)) strength = e1rm;
  }
  return { heaviest, heaviestReps, strength, amount, topLoad: heaviest, topReps: heaviestReps };
}

const earlier = (history: MoveSession[], session: MoveSession) =>
  history.filter(s => s.id !== session.id && s.status !== 'active' && s.logs.length > 0 && s.startedAt <= session.startedAt);

export function buildRecap(session: MoveSession, history: MoveSession[], options: { youth: boolean }): Recap {
  const unit = session.unit;
  const before = earlier(history, session).sort((a, b) => b.updatedAt - a.updatedAt);
  const efforts: Record<MoveEffort, number> = { easy: 0, moderate: 0, hard: 0 };
  for (const log of session.logs) efforts[log.effort] += 1;
  const reps = session.logs.filter(l => l.measure === 'reps').reduce((n, l) => n + l.amount * sides(l), 0);
  const holdSeconds = session.logs.filter(l => l.measure === 'seconds').reduce((n, l) => n + l.amount * sides(l), 0);
  const lastAt = session.logs.at(-1)?.at ?? session.startedAt;
  const minutes = Math.max(1, Math.round((lastAt - session.startedAt) / 60000));
  const volume = sessionVolume(session);

  const order: string[] = [];
  for (const log of session.logs) if (!order.includes(log.exerciseId)) order.push(log.exerciseId);
  const exercises: RecapExercise[] = order.map(exerciseId => {
    const ex = exerciseCatalog[exerciseId];
    const logs = session.logs.filter(l => l.exerciseId === exerciseId);
    const now = peak(logs, unit);
    const pastLogs = before.flatMap(s => s.logs.filter(l => l.exerciseId === exerciseId));
    const last = before.find(s => s.logs.some(l => l.exerciseId === exerciseId));
    const then = last ? peak(last.logs.filter(l => l.exerciseId === exerciseId), unit) : null;
    const ever = pastLogs.length ? peak(pastLogs, unit) : null;
    const timed = ex?.measure === 'seconds';
    const word = timed ? ' s' : ' reps';

    // Personal bests against every earlier workout (a first time is a baseline, not a best).
    let best: RecapBest | null = null;
    if (ever) {
      if (now.heaviest != null && (ever.heaviest == null || now.heaviest > ever.heaviest)) best = { exerciseId, kind: 'heaviest', text: 'Heaviest yet: ' + loadText(exerciseId, now.heaviest, unit) + ' × ' + now.heaviestReps };
      else if (now.strength != null && ever.strength != null && now.strength > ever.strength + 0.05) best = { exerciseId, kind: 'strength', text: 'Strongest yet: about ' + Math.round(now.strength) + ' ' + unit + ' estimated max' };
      else if (now.heaviest == null && now.amount > ever.amount) best = { exerciseId, kind: timed ? 'hold' : 'reps', text: (timed ? 'Longest hold yet: ' : 'Most reps yet: ') + now.amount + word };
    }

    let trend: Trend = 'first', vsLast = 'First time logged. This is your starting point.';
    if (then) {
      if (now.topLoad != null && then.topLoad != null) {
        const d = round(now.topLoad - then.topLoad), r = now.topReps - then.topReps;
        trend = d > 0 || (d === 0 && r > 0) ? 'up' : d < 0 || (d === 0 && r < 0) ? 'down' : 'same';
        vsLast = d !== 0 ? (d > 0 ? '+' : '−') + Math.abs(d) + ' ' + unit + ' on your top set since last time'
          : r !== 0 ? 'Same top weight, ' + (r > 0 ? '+' : '−') + plural(Math.abs(r), 'rep') : 'Matched last time’s top set';
      } else {
        const d = now.amount - then.amount;
        trend = d > 0 ? 'up' : d < 0 ? 'down' : 'same';
        vsLast = d === 0 ? 'Matched last time' : (d > 0 ? '+' : '−') + Math.abs(d) + word + ' on your best set since last time';
      }
    }

    const plan = session.plan.find(p => p.exerciseId === exerciseId);
    let next: RecapExercise['next'] = null;
    if (plan && ex) {
      const p: Prescription = prescribe([session, ...before], exerciseId, { target: plan.target, unit, youth: options.youth });
      const amount = p.target + (timed ? ' s' : ' reps');
      next = { label: p.load != null ? loadText(exerciseId, p.load, unit) + ' × ' + amount : amount, reason: p.reason };
    }
    return { exerciseId, name: ex?.name ?? exerciseId, logs, trend, vsLast, best, next };
  });

  const bests = exercises.flatMap(e => e.best ? [e.best] : []);
  const sameRoutine = before.find(s => s.routine === session.routine);
  const lastVolume = sameRoutine ? sessionVolume(sameRoutine, unit) : 0;
  const volumeChange = sameRoutine && lastVolume > 0 && volume > 0 ? Math.round((volume - lastVolume) / lastVolume * 100) : null;
  const plannedSets = session.plan.reduce((n, p) => n + p.sets, 0);
  const complete = session.status === 'completed';
  const headline = !session.logs.length ? 'No sets logged this time.'
    : bests.length ? (bests.length === 1 ? 'A new personal best.' : bests.length + ' new personal bests.')
    : volumeChange != null && volumeChange >= 3 ? 'You moved ' + volumeChange + '% more than last time.'
    : complete ? 'Every planned set done.'
    : 'Every logged set still counts.';
  return { headline, minutes, sets: session.logs.length, plannedSets, reps, volume, holdSeconds, efforts, bests, exercises, volumeChange,
    nextRoutine: session.routine === 'A' ? 'B' : 'A' };
}
