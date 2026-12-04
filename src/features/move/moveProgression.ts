import { convertMoveLoad, exerciseCatalog, type MoveEffort, type MoveSession, type MoveSetLog, type MoveUnit } from './moveWorkout';

/**
 * Progressive overload from what you actually logged.
 *
 * Method (double progression with an effort-adjusted strength estimate):
 * - Each logged set gives reps, load and effort. Effort maps to reps in reserve (RIR):
 *   easy ≈ 4 left, moderate ≈ 2 left, hard ≈ 0 left (Zourdos et al. 2016; Helms et al. 2016).
 * - Estimated max = load × (1 + (reps + RIR) / 30) (Epley, with reserve added), from the worst
 *   working set at the top load, so one good set doesn't inflate the next jump.
 * - Next load = the load you could lift for the target reps with 2 in reserve (1 for heavy sets of 6 or fewer,
 *   3 for members under 18), rounded to real plate or dumbbell steps.
 * - Hit every rep without a hard set: go up at least one step, at most 10% a week (5% under 18), which matches
 *   ACSM's 2–10% guidance (ACSM 2009) and NSCA youth guidance (Faigenbaum et al. 2009).
 * - Hit it but it was hard: hold and own the weight. Missed by one rep: hold. Missed by more: one step down.
 *   Missed twice in a row at the same weight, felt pain, or away for 4+ weeks: about 10% down.
 * - Bodyweight and timed moves progress reps or seconds the same way, then point to a harder variation.
 */

export type ProgressionChange = 'start' | 'up' | 'hold' | 'down' | 'deload' | 'reps-up' | 'harder';
export interface Prescription {
  exerciseId: string;
  load: number | null;
  unit: MoveUnit;
  target: number;
  change: ProgressionChange;
  /** Load or rep difference from last time, in the prescription's unit. */
  delta: number | null;
  /** One sentence for the person: what to do and why. */
  reason: string;
  last: { at: number; load: number | null; amount: number; effort: MoveEffort; target: number } | null;
}
export interface PrescribeOptions { target: number; unit: MoveUnit; youth: boolean; now?: number; /** Lighter day: stay under last time. */ lighter?: boolean }

const DAY = 86400000;
const reserve: Record<MoveEffort, number> = { easy: 4, moderate: 2, hard: 0 };
const effortRank: Record<MoveEffort, number> = { easy: 0, moderate: 1, hard: 2 };
const effortWords: Record<MoveEffort, string> = { easy: 'felt easy', moderate: 'felt solid', hard: 'felt hard' };

/** Real-world jumps: leg press plates, dumbbell pairs, cable stacks. */
export function loadStep(exerciseId: string, unit: MoveUnit): number {
  if (exerciseId === 'leg-press') return unit === 'lb' ? 10 : 5;
  if (exerciseCatalog[exerciseId]?.equipment.includes('lat-pulldown')) return unit === 'lb' ? 5 : 2.5;
  return unit === 'lb' ? 5 : 2;
}
const roundTo = (value: number, step: number) => Math.round(Math.round(value / step) * step * 100) / 100;
/** About 10% lighter on real equipment; at least one step down. */
const tenPercentLess = (load: number, step: number) => { const r = roundTo(load * 0.9, step); return r < load ? r : Math.max(0, roundTo(load - step, step)); };

/** Epley estimate with the reps you had left added back in. */
export function estimatedMax(load: number, reps: number, effort: MoveEffort): number {
  return load * (1 + (reps + reserve[effort]) / 30);
}

interface Exposure { session: MoveSession; sets: MoveSetLog[]; target: number }

/** Finished or partial workouts where this exercise was actually logged, newest first. */
export function exposures(entries: MoveSession[], exerciseId: string, excludeId?: string): Exposure[] {
  return entries
    .filter(s => s.id !== excludeId && s.status !== 'active' && s.logs.some(l => l.exerciseId === exerciseId))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(session => ({ session, sets: session.logs.filter(l => l.exerciseId === exerciseId),
      target: session.plan.find(p => p.exerciseId === exerciseId)?.target ?? exerciseCatalog[exerciseId].target }));
}

function topSets(exposure: Exposure, unit: MoveUnit) {
  const loads = exposure.sets.map(s => s.load == null ? null : convertMoveLoad(s.load, s.unit, unit));
  const known = loads.filter((x): x is number => x != null && x > 0);
  if (!known.length) return null;
  const top = Math.max(...known);
  const working = exposure.sets.filter((_, i) => loads[i] != null && Math.abs((loads[i] as number) - top) <= 0.5);
  const reps = Math.min(...working.map(s => s.amount));
  const effort = working.reduce<MoveEffort>((worst, s) => effortRank[s.effort] > effortRank[worst] ? s.effort : worst, 'easy');
  return { load: top, reps, effort, hitTarget: working.length > 0 && working.every(s => s.amount >= exposure.target) };
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

export function prescribe(entries: MoveSession[], exerciseId: string, options: PrescribeOptions, excludeId?: string): Prescription {
  const ex = exerciseCatalog[exerciseId];
  const { unit, youth } = options;
  const now = options.now ?? Date.now();
  const target = Math.max(1, Math.round(options.target));
  const history = exposures(entries, exerciseId, excludeId);
  const base: Prescription = { exerciseId, load: null, unit, target, change: 'start', delta: null, reason: '', last: null };
  if (!ex) return { ...base, reason: '' };
  const timed = ex.measure === 'seconds';

  if (!history.length) {
    return { ...base, reason: ex.usesLoad
      ? 'First time: pick a weight you could lift about ' + (target + 2) + ' times with good form. Log it and VYBE sets your next weight from it.'
      : 'First time: move with control and log what you finish. VYBE builds from there.' };
  }

  const latest = history[0];
  const lastSet = latest.sets[latest.sets.length - 1];
  const pain = latest.sets.some(s => s.pain);
  const away = now - latest.session.updatedAt > 28 * DAY;
  const top = ex.usesLoad ? topSets(latest, unit) : null;
  const last = { at: latest.session.updatedAt, load: top?.load ?? null, amount: top?.reps ?? Math.min(...latest.sets.map(s => s.amount)),
    effort: top?.effort ?? lastSet.effort, target: latest.target };

  // Loaded lifts: change the weight.
  if (top) {
    const step = loadStep(exerciseId, unit);
    const was = fmt(top.load) + ' ' + unit + ' × ' + top.reps;
    const done = (load: number, change: ProgressionChange, reason: string): Prescription =>
      ({ ...base, load, change, delta: Math.round((load - top.load) * 100) / 100, reason, last });
    if (pain) return done(tenPercentLess(top.load, step), 'deload',
      'You marked pain last time (' + was + '). Go about 10% lighter, keep it smooth, and stop if it comes back.');
    if (away) return done(tenPercentLess(top.load, step), 'deload',
      'Welcome back. It has been a few weeks since ' + was + ', so start about 10% lighter and build back up.');
    if (options.lighter) {
      const light = roundTo(top.load * 0.9, step);
      return light < top.load ? done(light, 'down', 'Lighter day: about 10% under last time (' + was + '). Keep every rep smooth.')
        : done(top.load, 'hold', 'Lighter day: keep ' + fmt(top.load) + ' ' + unit + ' and do fewer reps. Keep every rep smooth.');
    }

    const goalReserve = youth ? 3 : target <= 6 ? 1 : 2;
    const ideal = estimatedMax(top.load, top.reps, top.effort) / (1 + (target + goalReserve) / 30);
    const maxUp = youth ? 0.05 : 0.10;
    const upper = Math.max(top.load + step, top.load * (1 + maxUp));

    // New rep target in your plan: convert last time's effort to the new rep range.
    if (target !== latest.target) {
      const next = Math.max(step, roundTo(Math.min(ideal, upper), step));
      const change: ProgressionChange = next > top.load ? 'up' : next < top.load ? 'down' : 'hold';
      return done(next, change, 'New target of ' + target + ' reps. From ' + was + ' (' + effortWords[top.effort] + '), ' + fmt(next) + ' ' + unit + ' fits it.');
    }

    if (top.hitTarget && top.effort !== 'hard') {
      const next = Math.max(top.load + step, roundTo(Math.min(Math.max(ideal, top.load + step), upper), step));
      return done(next, 'up', 'Last time ' + was + ' ' + effortWords[top.effort] + ' and you hit every rep. Go up to ' + fmt(next) + ' ' + unit + '.');
    }
    if (top.hitTarget) return done(top.load, 'hold',
      'You hit ' + was + ' but it felt hard. Stay at ' + fmt(top.load) + ' ' + unit + ' until it moves smoother, then VYBE adds weight.');

    const previous = history[1] ? topSets(history[1], unit) : null;
    const stalled = !!previous && Math.abs(previous.load - top.load) <= 0.5 && !previous.hitTarget;
    if (stalled) return done(tenPercentLess(top.load, step), 'deload',
      'Two sessions in a row short of ' + latest.target + ' reps at ' + fmt(top.load) + ' ' + unit + '. Reset about 10% lighter and build back past it.');
    if (top.reps >= latest.target - 1) return done(top.load, 'hold',
      'One rep short last time (' + was + '). Stay at ' + fmt(top.load) + ' ' + unit + ' and get all ' + target + '.');
    const lower = Math.max(0, top.load - step);
    return done(lower, 'down', 'Last time stopped at ' + top.reps + ' of ' + latest.target + ' reps at ' + fmt(top.load) + ' ' + unit + '. Drop to ' + fmt(lower) + ' ' + unit + ' and own every rep.');
  }

  // Bodyweight, timed, or loaded moves logged without a weight: change reps or seconds.
  const unitWord = timed ? 's' : ' reps';
  const minDone = Math.min(...latest.sets.map(s => s.amount));
  const worst = latest.sets.reduce<MoveEffort>((w, s) => effortRank[s.effort] > effortRank[w] ? s.effort : w, 'easy');
  const hit = latest.sets.every(s => s.amount >= latest.target);
  const cap = timed ? 90 : 20;
  const at = (t: number, change: ProgressionChange, reason: string): Prescription =>
    ({ ...base, target: Math.min(timed ? 600 : 100, Math.max(1, t)), change, delta: t - latest.target, reason, last });
  if (pain) return at(Math.max(1, latest.target - (timed ? 10 : 2)), 'down', 'You marked pain last time. Do a bit less and keep the range comfortable.');
  if (options.lighter) return at(Math.min(target, latest.target), 'hold', 'Lighter day: keep it at or under last time and stay comfortable.');
  if (hit && worst !== 'hard') {
    if (latest.target >= cap) return at(latest.target, 'harder', ex.usesLoad ? 'You own ' + latest.target + unitWord + '. Log a light weight next time and VYBE builds from it.'
      : 'You own ' + latest.target + unitWord + '. Make it harder: slow each rep to 3 seconds down or pick a tougher variation.');
    const add = timed ? (worst === 'easy' ? 10 : 5) : (worst === 'easy' ? 2 : 1);
    const next = Math.min(cap, Math.max(target, latest.target + add));
    return at(next, 'reps-up', 'You hit ' + minDone + unitWord + ' and it ' + effortWords[worst] + '. Go for ' + next + unitWord + '.');
  }
  return at(latest.target, 'hold', hit ? 'You hit it but it felt hard. Repeat ' + latest.target + unitWord + ' and make it smoother.'
    : 'Last time reached ' + minDone + ' of ' + latest.target + unitWord + '. Repeat the target.');
}

export interface NextSet { load: number | null; target: number; change: 'up' | 'hold' | 'down'; reason: string }
export interface NextSetOptions { unit: MoveUnit; youth: boolean; /** Lighter day: never go up. */ lighter?: boolean }

/**
 * Set-to-set adjustment inside one workout: the set you just logged sets the next one.
 *
 * Loaded lifts: estimate today's strength from that set (Epley, with the reps you had left added back),
 * then pick the weight for the planned reps that leaves 2 in reserve (1 at 6 reps or fewer, 3 under 18).
 * This is RPE / reps-in-reserve load adjustment (Helms et al. 2018) and works like DAPRE (Knight 1979),
 * which sets the next set's weight from the reps you just did. Real plate or dumbbell steps; one set can
 * move the weight at most 25% up (10% under 18) or 20% down. No increase after a miss or a hard set.
 *
 * Bodyweight and timed moves: add a rep or two (5–10 s) when the set went past the target with reps
 * to spare, repeat it when it felt hard, and aim just past what you did after a miss.
 */
export function nextSet(entry: { exerciseId: string; target: number }, set: { amount: number; load: number | null; unit: MoveUnit; effort: MoveEffort },
  options: NextSetOptions): NextSet | null {
  const ex = exerciseCatalog[entry.exerciseId];
  if (!ex) return null;
  const { unit, youth, lighter } = options;
  const target = entry.target;
  const missed = set.amount < target;

  if (ex.usesLoad) {
    if (set.load == null || set.load <= 0) return null;
    const load = convertMoveLoad(set.load, set.unit, unit);
    const step = loadStep(entry.exerciseId, unit);
    const goalReserve = youth ? 3 : target <= 6 ? 1 : 2;
    const ideal = estimatedMax(load, set.amount, set.effort) / (1 + (target + goalReserve) / 30);
    const canGoUp = !missed && set.effort !== 'hard' && !lighter;
    const upper = canGoUp ? load * (1 + (youth ? 0.10 : 0.25)) : load;
    const lower = load * 0.8;
    let next = roundTo(Math.min(upper, Math.max(lower, ideal)), step);
    if (next > upper) next = Math.floor(upper / step) * step;
    if (next < lower) next = Math.ceil(lower / step) * step;
    next = Math.min(2500, Math.round(next * 100) / 100);
    if (next <= 0 || (next > load && !canGoUp)) next = load;
    const was = fmt(load) + ' ' + unit + ' × ' + set.amount;
    const plan = fmt(next) + ' ' + unit + ' × ' + target;
    const left = goalReserve === 1 ? 'about 1 rep' : 'about ' + goalReserve + ' reps';
    if (next > load) return { load: next, target, change: 'up', reason: was + ' ' + effortWords[set.effort] + ', so that weight is too light for ' + target +
      ' reps. Next set: ' + plan + ', stopping with ' + left + ' left.' };
    if (next < load) return { load: next, target, change: 'down', reason: (missed ? 'You got ' + set.amount + ' of ' + target + ' at ' + fmt(load) + ' ' + unit + '.'
      : was + ' felt hard.') + ' Next set: ' + plan + ' so you finish every rep with ' + left + ' left.' };
    return { load: next, target, change: 'hold', reason: missed ? 'You got ' + set.amount + ' of ' + target + ' at ' + fmt(load) + ' ' + unit + '. Stay at ' + plan + '.'
      : set.effort === 'hard' ? was + ' felt hard. Stay at ' + plan + ' and keep the form clean.'
      : lighter && ideal > load ? 'Lighter day: stay at ' + plan + ' even though it felt good.'
      : was + ' was right where it should be. Stay at ' + plan + '.' };
  }

  const timed = ex.measure === 'seconds';
  const word = timed ? ' s' : ' reps';
  const cap = Math.max(target, timed ? 90 : 20);
  let next: number;
  if (set.effort === 'hard') next = Math.min(target, set.amount);
  else if (missed) next = Math.min(target, set.amount + (timed ? 5 : 1));
  else next = lighter ? target : Math.min(cap, set.amount, target + (set.effort === 'easy' ? (timed ? 10 : 2) : (timed ? 5 : 1)));
  next = Math.max(1, Math.min(timed ? 600 : 100, next));
  const did = set.amount + word;
  if (next > target) return { load: null, target: next, change: 'up', reason: did + ' ' + effortWords[set.effort] + '. Next set: go for ' + next + word + '.' };
  if (next < target) return { load: null, target: next, change: 'down', reason: (set.effort === 'hard' ? did + ' felt hard.' : 'You got ' + did + ' of ' + target + '.') +
    ' Next set: aim for ' + next + word + '.' };
  return { load: null, target, change: 'hold', reason: set.effort === 'hard' ? did + ' felt hard. Repeat ' + target + word + ' and keep it smooth.'
    : 'Right on target. Repeat ' + target + word + '.' };
}

/** Short label like "3 × 5 @ 200 lb" for lists. */
export function prescriptionLabel(p: Prescription, sets?: number): string {
  const ex = exerciseCatalog[p.exerciseId];
  const amount = p.target + (ex?.measure === 'seconds' ? ' s' : '');
  const head = (sets ? sets + ' × ' : '') + amount;
  if (p.load == null) return head;
  return head + ' @ ' + fmt(p.load) + ' ' + p.unit;
}
