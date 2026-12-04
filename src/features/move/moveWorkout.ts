import { learnTopSet, nextSet, prescribe, rampFor, setPlan, type SetPlan, type SetReps } from './moveProgression';
import { restRemainingMs, type RestTimerCheckpoint } from './restTimer';

export type MoveRoutine = 'A' | 'B';
export type MoveUnit = 'lb' | 'kg';
export type MoveEffort = 'easy' | 'moderate' | 'hard';
export type MoveReadiness = 'ready' | 'lighter';
export type MoveExperience = 'new' | 'regular';
export type MoveDaysPerWeek = 1 | 2 | 3;
export interface MoveBodyWeight { value: number; unit: MoveUnit }
type Measure = 'reps' | 'seconds';
type Movement = 'squat' | 'hinge' | 'press' | 'row' | 'core' | 'plank' | 'bridge' | 'overhead' | 'pulldown';

export interface MoveExercise {
  name: string;
  movement: Movement;
  cues: string[];
  alternatives: string[];
  equipment: string[];
  measure: Measure;
  perSide: boolean;
  target: number;
  usesLoad: boolean;
}

function exercise(name: string, movement: Movement, cues: string[], alternatives: string[],
  options: Partial<Pick<MoveExercise, 'equipment' | 'measure' | 'perSide' | 'target' | 'usesLoad'>> = {}): MoveExercise {
  return { name, movement, cues, alternatives, equipment: [], measure: 'reps', perSide: false, target: 8, usesLoad: false, ...options };
}

export const exerciseCatalog: Record<string, MoveExercise> = {
  'leg-press': exercise('Leg press', 'squat', [
    'Set the seat so your back stays supported and put both feet flat on the platform.',
    'Push smoothly through your feet. Bring the platform back under control.',
  ], ['bodyweight-squat', 'goblet-squat-to-bench'], { equipment: ['leg-press'], usesLoad: true }),
  'dumbbell-romanian-deadlift': exercise('Dumbbell Romanian deadlift', 'hinge', [
    'Hold the weights close to your thighs with a soft bend in your knees.',
    'Send your hips back, keeping the weights close. Stand tall again.',
  ], ['bodyweight-hip-hinge', 'glute-bridge'], { equipment: ['dumbbells'], usesLoad: true }),
  'dumbbell-bench-press': exercise('Dumbbell bench press', 'press', [
    'Lie on a stable bench with your feet planted and a dumbbell in each hand.',
    'Press up from chest height, then lower the weights smoothly.',
  ], ['incline-push-up', 'wall-push-up'], { equipment: ['dumbbells', 'bench'], usesLoad: true }),
  'supported-dumbbell-row': exercise('Supported dumbbell row', 'row', [
    'Support your free hand on a stable bench. Keep your torso still as you draw your elbow toward your hip.',
    'Lower slowly and switch arms. Record the reps completed on each side.',
  ], ['prone-w-raise'], { equipment: ['dumbbells', 'bench'], perSide: true, usesLoad: true }),
  'dead-bug': exercise('Dead bug', 'core', [
    'Lie on your back with your arms up and knees bent. Reach one arm and the opposite leg away.',
    'Return to center and alternate sides. Record reps per side.',
  ], ['heel-slide', 'bird-dog'], { perSide: true, target: 6 }),
  'forearm-plank': exercise('Forearm plank', 'plank', [
    'Place your elbows under your shoulders and step your feet back.',
    'Keep your head, hips and heels in line. Breathe through the hold.',
  ], ['knee-plank', 'bird-dog'], { measure: 'seconds', target: 20 }),
  'goblet-squat-to-bench': exercise('Goblet squat to a bench', 'squat', [
    'Stand in front of a stable bench and hold one dumbbell close to your chest.',
    'Bend your knees and hips to touch the bench gently. Press through your feet to stand.',
  ], ['bodyweight-squat', 'leg-press'], { equipment: ['dumbbells', 'bench'], usesLoad: true }),
  'glute-bridge': exercise('Glute bridge', 'bridge', [
    'Lie on your back with your knees bent and feet flat.',
    'Press through your feet to lift your hips, pause briefly, then lower with control.',
  ], ['bodyweight-hip-hinge']),
  'dumbbell-shoulder-press': exercise('Dumbbell shoulder press', 'overhead', [
    'Stand with your feet planted. Hold the weights at shoulder height.',
    'Press overhead without leaning back. Return the weights gently to your shoulders.',
  ], ['incline-push-up', 'wall-push-up'], { equipment: ['dumbbells'], usesLoad: true }),
  'lat-pulldown': exercise('Lat pulldown', 'pulldown', [
    'Adjust the thigh pad and sit tall with your hands comfortably apart on the bar.',
    'Draw your elbows down toward your sides. Let the bar return slowly.',
  ], ['supported-dumbbell-row', 'prone-w-raise'], { equipment: ['lat-pulldown'], usesLoad: true }),
  'reverse-crunch': exercise('Reverse crunch', 'core', [
    'Lie on your back with bent knees and rest your arms at your sides.',
    'Gently curl your pelvis toward your ribs, then lower without swinging your legs.',
  ], ['dead-bug', 'heel-slide'], { target: 6 }),
  'side-plank': exercise('Side plank', 'plank', [
    'Lie on one side with your elbow under your shoulder. Lift your hips and breathe steadily.',
    'Switch sides halfway through the timer. Record the seconds held on each side.',
  ], ['bent-knee-side-plank', 'knee-plank'], { perSide: true, measure: 'seconds', target: 15 }),
  'bodyweight-squat': exercise('Bodyweight squat', 'squat', [
    'Stand with your feet comfortably apart. Bend your knees and sit your hips back.',
    'Keep your feet planted as you stand. Use a comfortable range.',
  ], ['goblet-squat-to-bench', 'leg-press']),
  'bodyweight-hip-hinge': exercise('Bodyweight hip hinge', 'hinge', [
    'Stand tall with soft knees and rest your hands on your hips.',
    'Push your hips back, then bring them forward to stand tall.',
  ], ['glute-bridge', 'dumbbell-romanian-deadlift']),
  'incline-push-up': exercise('Incline push-up', 'press', [
    'Place your hands on a stable bench and step your feet back.',
    'Lower your chest toward the edge and push away with your body in a straight line.',
  ], ['wall-push-up', 'dumbbell-bench-press'], { equipment: ['bench'] }),
  'wall-push-up': exercise('Wall push-up', 'press', [
    'Place your hands on a wall at chest height and step back a little.',
    'Bend your elbows to bring your chest closer, then press away.',
  ], ['incline-push-up']),
  'prone-w-raise': exercise('Prone W raise', 'row', [
    'Lie face down and bend your arms into a W, with elbows below shoulder height.',
    'Gently lift your hands and elbows a little, pause, then lower.',
  ], ['supported-dumbbell-row', 'lat-pulldown']),
  'heel-slide': exercise('Heel slide', 'core', [
    'Lie on your back with knees bent and feet down. Slide one heel away and back.',
    'Alternate legs, keeping your hips still. Record reps per side.',
  ], ['dead-bug', 'bird-dog'], { perSide: true, target: 6 }),
  'knee-plank': exercise('Kneeling forearm plank', 'plank', [
    'Start on your forearms and knees with your elbows under your shoulders.',
    'Bring your hips in line with your shoulders and knees. Breathe through the hold.',
  ], ['forearm-plank', 'bird-dog'], { measure: 'seconds', target: 15 }),
  'bird-dog': exercise('Bird dog', 'core', [
    'Start on hands and knees. Reach one arm forward and the opposite leg back.',
    'Return smoothly and switch sides. Record reps per side.',
  ], ['dead-bug', 'heel-slide'], { perSide: true, target: 6 }),
  'bent-knee-side-plank': exercise('Bent-knee side plank', 'plank', [
    'Lie on your side with knees bent and elbow under your shoulder. Lift your hips.',
    'Switch sides halfway through the timer. Record the seconds held on each side.',
  ], ['knee-plank', 'side-plank'], { perSide: true, measure: 'seconds', target: 12 }),
};

export const moveRoutines: Record<MoveRoutine, readonly string[]> = {
  A: ['leg-press', 'dumbbell-romanian-deadlift', 'dumbbell-bench-press', 'supported-dumbbell-row', 'dead-bug', 'forearm-plank'],
  B: ['goblet-squat-to-bench', 'glute-bridge', 'dumbbell-shoulder-press', 'lat-pulldown', 'reverse-crunch', 'side-plank'],
};

export interface MovePlanEntry {
  exerciseId: string;
  sets: number;
  target: number;
  restSeconds: number;
  suggestedLoad: number | null;
  suggestion: string;
  /** Reps for one upcoming set, changed by VYBE from how the set before it went. */
  adjusted?: SetReps;
}

export interface MoveSetLog {
  exerciseId: string;
  planIndex: number;
  setNumber: number;
  amount: number;
  measure: Measure;
  effort: MoveEffort;
  pain: boolean;
  load: number | null;
  unit: MoveUnit;
  method: 'manual' | 'camera';
  at: number;
}

export interface MoveSession {
  skipped?: {planIndex:number;afterSets:number}[];
  id: string;
  readonly provenance?: 'imported';
  startedAt: number;
  updatedAt: number;
  status: 'active' | 'partial' | 'completed';
  routine: MoveRoutine;
  readiness: MoveReadiness;
  unit: MoveUnit;
  availableMinutes?: number;
  experience?: MoveExperience;
  daysPerWeek?: MoveDaysPerWeek;
  bodyWeight?: MoveBodyWeight | null;
  equipment: string[];
  restrictedIds: string[];
  phase: 'warmup' | 'exercise' | 'rest' | 'summary';
  exerciseIndex: number;
  plan: MovePlanEntry[];
  logs: MoveSetLog[];
  timer: RestTimerCheckpoint | null;
  cardio: { timer: RestTimerCheckpoint | null; seconds: number } | null;
}

export interface CreateMoveSessionOptions {
  preferredExercise?:string;
  routine: MoveRoutine;
  readiness: MoveReadiness;
  minutes: number;
  experience: MoveExperience;
  unit: MoveUnit;
  youth?: boolean;
  daysPerWeek?: MoveDaysPerWeek;
  bodyWeight?: MoveBodyWeight | null;
  equipment?: string[];
  restrictedIds?: string[];
  history?: MoveSession[];
  id?: string;
  now?: number;
  /** A coach-built workout: catalog exercises in routine slot order, with sets and targets. */
  custom?: MoveCustomExercise[];
}

export interface MoveCustomExercise { exerciseId: string; sets: number; target: number; note?: string }

const allEquipment = ['dumbbells', 'bench', 'leg-press', 'lat-pulldown'];
const knownExercise = (id: string) => Object.prototype.hasOwnProperty.call(exerciseCatalog, id);
const runningTimer = (seconds: number, now: number): RestTimerCheckpoint =>
  ({ state: 'running', durationMs: seconds * 1000, endsAtMs: now + seconds * 1000 });
const practiceCue = 'Start with light, controlled practice. Pick a load you can move smoothly and ask a qualified coach about unfamiliar lifts.';
const bodyweightCue = 'Start with a comfortable range and move slowly enough to stay in control.';

export function convertMoveLoad(load: number, from: MoveUnit, to: MoveUnit): number {
  if (from === to) return load;
  const converted = from === 'lb' ? load * 0.45359237 : load / 0.45359237;
  return Math.round(converted * 100) / 100;
}

function allowed(id: string, equipment: string[], restricted: string[]): boolean {
  return knownExercise(id) && !restricted.includes(id) && exerciseCatalog[id].equipment.every(item => equipment.includes(item));
}

function planEntry(id: string, sets: number, lighter: boolean): MovePlanEntry {
  const ex = exerciseCatalog[id];
  const target = lighter ? Math.max(4, ex.target - (ex.measure === 'seconds' ? 5 : 2)) : ex.target;
  return { exerciseId: id, sets, target, restSeconds: 90, suggestedLoad: null, suggestion: ex.usesLoad ? practiceCue : bodyweightCue };
}

/** Apply what the member logged before: a learned weight for loaded lifts, reps or seconds otherwise. */
function applyProgression(entry: MovePlanEntry, history: MoveSession[], unit: MoveUnit, youth: boolean, lighter: boolean,
  now: number): MovePlanEntry {
  const ex = exerciseCatalog[entry.exerciseId];
  const p = prescribe(history, entry.exerciseId, { target: entry.target, unit, youth, now, lighter });
  // First time: keep a coach note or lighter-day note, otherwise explain how to pick a starting weight.
  const generic = entry.suggestion === practiceCue || entry.suggestion === bodyweightCue;
  if (p.change === 'start') {
    if (generic && rampFor(entry.exerciseId, entry.sets, entry.target)) return { ...entry, suggestion: 'First time: start light. Pick a weight you could lift about 20 times and do 12. VYBE sets each heavier set from how it felt.' };
    return generic && p.reason ? { ...entry, suggestion: p.reason } : entry;
  }
  const [min, max] = ex.measure === 'seconds' ? [5, 600] : [1, 100];
  const target = p.load == null ? Math.min(max, Math.max(min, p.target)) : entry.target;
  return { ...entry, target, suggestedLoad: p.load != null && validLoad(p.load) ? p.load : null, suggestion: p.reason.slice(0, 500) };
}

/** A workout that was opened but never logged anything (for example, replaced by a new plan). */
export function isEmptySession(session: MoveSession): boolean {
  return session.status !== 'active' && session.logs.length === 0 && !(session.cardio && session.cardio.seconds > 0);
}

/** Gives each exercise its own routine slot (the slot's move or a listed alternative), in any order. Mirrors the reward server. */
export function assignSlots(slots: readonly string[], ids: readonly string[]): number[] | null {
  const fits = (id: string, slot: number) => slots[slot] === id || exerciseCatalog[slots[slot]].alternatives.includes(id);
  const taken = slots.map(() => false);
  const result: number[] = [];
  const place = (i: number): boolean => {
    if (i === ids.length) return true;
    for (let slot = 0; slot < slots.length; slot++) {
      if (taken[slot] || !fits(ids[i], slot)) continue;
      taken[slot] = true; result[i] = slot;
      if (place(i + 1)) return true;
      taken[slot] = false;
    }
    return false;
  };
  return ids.length <= slots.length && place(0) ? result : null;
}

/** Rest between sets from the rep target: heavy sets 3 min, moderate 90 s, high-rep 60 s (ACSM 2009). */
export function restForTarget(target: number, measure: Measure): number {
  if (measure === 'seconds') return 90;
  return target <= 6 ? 180 : target <= 12 ? 90 : 60;
}

export interface RestPlan { seconds: number; why: string }
const restText = (seconds: number) => seconds >= 60 && seconds % 60 === 0 ? seconds / 60 + ' min' : seconds > 60 ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : seconds + ' s';
/** Your own change to an exercise's rest, kept between -3 and +3 minutes in 5-second steps. */
export const clampRestAdjust = (seconds: number) => Number.isFinite(seconds) ? Math.max(-180, Math.min(180, Math.round(seconds / 5) * 5)) : 0;

/**
 * Rest before a set, from what that set is and how the last one went (ACSM 2009; de Salles et al. 2009):
 * - Loaded sets of 6 reps or fewer: 3 min. 7–12 reps: 90 s (2 min for big loaded leg moves: squats, hinges). More: 60 s.
 * - Build-up sets before a top set: 60–90 s, since they are meant to be easy.
 * - Holds: 60 s. Bodyweight sets: 60 s, core 45 s.
 * - A hard set adds 30 s (at least 2 min for loaded lifts); an easy one takes 15 s off, except before a top set.
 * - Your own change for that exercise (from the timer's buttons) is added last.
 */
export function restFor(exerciseId: string, next: Pick<SetPlan, 'target' | 'top' | 'ramp'>, effort: MoveEffort, mine = 0): RestPlan {
  const ex = exerciseCatalog[exerciseId];
  let seconds: number, why: string;
  if (!ex || ex.measure === 'seconds') { seconds = 60; why = 'Holds recover quickly'; }
  else if (!ex.usesLoad) { seconds = ex.movement === 'core' ? 45 : 60; why = ex.movement === 'core' ? 'Core sets recover quickly' : 'Bodyweight sets recover quickly'; }
  else if (next.ramp && !next.top) { seconds = next.target >= 12 ? 60 : 90; why = 'Build-up set next, so a short rest'; }
  else {
    seconds = next.target <= 6 ? 180 : next.target <= 12 ? 90 : 60;
    why = next.target <= 6 ? 'Heavy ' + (next.ramp ? 'top ' : '') + 'set of ' + next.target + ' next, so a full rest' : next.target + ' reps next';
    if ((ex.movement === 'squat' || ex.movement === 'hinge') && next.target > 6 && next.target <= 12) { seconds += 30; why += ', plus 30 s for a big leg move'; }
  }
  if (effort === 'hard') { seconds = Math.max(seconds + 30, ex?.usesLoad ? 120 : 90); why += '. That set felt hard, so extra time'; }
  else if (effort === 'easy' && !(next.ramp && next.top) && seconds > 45) { seconds -= 15; why += '. It felt easy, so 15 s less'; }
  const yours = clampRestAdjust(mine);
  const total = Math.max(15, Math.min(600, seconds + yours));
  if (total !== seconds) why += '. Includes your ' + (total > seconds ? '+' : '−') + restText(Math.abs(total - seconds));
  return { seconds: total, why: why + ': ' + restText(total) + '.' };
}

/** The rest after the last logged set: for the set that comes next, in this exercise or the next one. */
export function restAfter(session: MoveSession, mine: Readonly<Record<string, number>> = {}): RestPlan | null {
  const last = session.logs.at(-1);
  if (!last) return null;
  const entry = session.plan[last.planIndex];
  const done = session.logs.filter(log => log.planIndex === last.planIndex).length;
  const [index, set] = entry && done < entry.sets ? [last.planIndex, done] : [last.planIndex + 1, 0];
  const next = session.plan[index];
  if (!next) return null;
  // Rest follows what the set is for (heavy, build-up, high reps), not reps trimmed for fatigue.
  return restFor(next.exerciseId, setPlan({ ...next, adjusted: undefined }, set, session.unit), last.effort, mine[next.exerciseId] ?? 0);
}

/**
 * Turns a coach or plan workout into plan entries, in the order given. Each exercise takes its own
 * routine slot (so rewards still validate), swaps to an allowed alternative for that slot when
 * equipment is missing, and keeps sets and targets inside safe bounds. Rest follows the rep target.
 */
export function coachPlan(items: MoveCustomExercise[], routine: MoveRoutine, equipment: string[], restricted: string[], lighter = false): MovePlanEntry[] {
  const slots = moveRoutines[routine];
  const kept: MoveCustomExercise[] = [];
  for (const item of items.slice(0, slots.length)) {
    if (knownExercise(item.exerciseId) && !kept.some(k => k.exerciseId === item.exerciseId) &&
      assignSlots(slots, [...kept, item].map(k => k.exerciseId))) kept.push(item);
  }
  const assigned = assignSlots(slots, kept.map(k => k.exerciseId)) ?? [];
  const plan: MovePlanEntry[] = [];
  kept.forEach((item, i) => {
    const slotId = slots[assigned[i]];
    const later = kept.slice(i + 1).map(k => k.exerciseId).filter(id => allowed(id, equipment, restricted));
    const choices = [item.exerciseId, slotId, ...exerciseCatalog[slotId].alternatives];
    const id = choices.find(candidate => allowed(candidate, equipment, restricted) && !plan.some(entry => entry.exerciseId === candidate) && !later.includes(candidate));
    if (!id) return;
    const ex = exerciseCatalog[id];
    const sets = Math.min(lighter ? 1 : 3, Math.max(1, Math.round(item.sets) || 1));
    const [min, max] = ex.measure === 'seconds' ? [10, 60] : [4, 15];
    const asked = id === item.exerciseId && Number.isFinite(item.target) ? Math.round(item.target) : ex.target;
    const target = Math.min(max, Math.max(min, lighter ? Math.min(asked, ex.target) : asked));
    const note = typeof item.note === 'string' ? item.note.trim().slice(0, 160) : '';
    plan.push({ ...planEntry(id, sets, false), target, restSeconds: restForTarget(target, ex.measure), suggestion: note || (ex.usesLoad ? practiceCue : bodyweightCue) });
  });
  return plan;
}

export function createSession(options: CreateMoveSessionOptions): MoveSession {
  if (!boundedInt(options.minutes, 1, 600)) throw new RangeError('Choose a session length between 1 and 600 minutes.');
  if (options.daysPerWeek !== undefined && !boundedInt(options.daysPerWeek, 1, 3)) throw new RangeError('Choose 1–3 strength days per week.');
  if (options.bodyWeight != null && !validBodyWeight(options.bodyWeight)) throw new RangeError('Check the optional body weight and units.');
  const now = options.now ?? Date.now();
  const equipment = [...new Set(options.equipment ?? allEquipment)];
  const restrictedIds = [...new Set(options.restrictedIds ?? [])];
  const history = (options.history ?? []).filter(s => s.status !== 'active' && !isEmptySession(s) && s.updatedAt <= now)
    .slice().sort((a, b) => b.updatedAt - a.updatedAt);
  const latest = history[0];
  const recovering = !!latest && (latest.status === 'partial' || latest.logs.some(log => log.effort === 'hard' || log.pain));
  const lighter = options.readiness === 'lighter' || recovering;
  const short = options.minutes < 30;
  const sets = short || lighter ? 1 : options.youth === false && options.experience === 'regular' && options.minutes >= 45 ? 3 : 2;
  const base = moveRoutines[options.routine];
  const plan: MovePlanEntry[] = [];
  const coach = options.custom?.length ? coachPlan(options.custom, options.routine, equipment, restrictedIds, lighter) : [];
  // If nothing from the coach fits this equipment, fall back to the standard routine.
  const custom = coach.length ? coach : null;
  const youth = options.youth !== false;
  if (custom) plan.push(...custom.map(entry => applyProgression(entry, history, options.unit, youth, lighter, now)));
  // Short sessions keep a lower-body, upper-body and core movement, with full rest.
  const exerciseIds = custom ? [] : short ? [base[0], base[2], base[4]] : base;
  for (const baseId of exerciseIds) {
    const choices=[baseId, ...exerciseCatalog[baseId].alternatives];
    if(options.preferredExercise && choices.includes(options.preferredExercise))choices.unshift(options.preferredExercise);
    const id = choices.find(candidate =>
      allowed(candidate, equipment, restrictedIds) && !plan.some(entry => entry.exerciseId === candidate));
    if (!id) continue;
    const entry = planEntry(id, sets, lighter);
    if (lighter) {
      entry.suggestion = recovering ? 'Keep this session lighter after your last workout. Use an easy, controlled effort.' :
        'You chose a lighter day. Keep each set comfortable and take your full rest.';
    }
    plan.push(applyProgression(entry, history, options.unit, youth, lighter, now));
  }
  if (!plan.length) throw new RangeError('No movements fit your equipment and restrictions for this workout.');
  return {
    id: options.id ?? crypto.randomUUID(), startedAt: now, updatedAt: now, status: 'active',
    routine: options.routine, readiness: options.readiness, unit: options.unit, equipment, restrictedIds,
    availableMinutes: options.minutes, experience: options.experience, daysPerWeek: options.daysPerWeek ?? 2,
    bodyWeight: options.bodyWeight ? { value: options.bodyWeight.value, unit: options.bodyWeight.unit } : null,
    phase: 'warmup', exerciseIndex: 0, plan, logs: [], timer: runningTimer(180, now), cardio: null,
  };
}

function beginExercise(session: MoveSession, index: number, now: number): MoveSession {
  const entry = session.plan[index];
  const ex = exerciseCatalog[entry.exerciseId];
  const timer = ex.measure === 'seconds' ? runningTimer(entry.target * (ex.perSide ? 2 : 1), now) : null;
  return { ...session, exerciseIndex: index, phase: 'exercise', timer, updatedAt: now };
}

export function beginSets(session: MoveSession, now = Date.now()): MoveSession {
  return session.status === 'active' && session.phase === 'warmup' ? beginExercise(session, 0, now) : session;
}

export function availableSubstitutions(session: MoveSession): string[] {
  if (session.status !== 'active' || session.phase !== 'exercise') return [];
  const id = session.plan[session.exerciseIndex].exerciseId;
  return exerciseCatalog[id].alternatives.filter(candidate => allowed(candidate, session.equipment, session.restrictedIds) &&
    !session.plan.some(entry => entry.exerciseId === candidate));
}

export function substitute(session: MoveSession, id: string, now = Date.now()): MoveSession {
  if (!availableSubstitutions(session).includes(id)) return session;
  const current = session.plan[session.exerciseIndex];
  const replacement = planEntry(id, current.sets, session.readiness === 'lighter' || current.target < exerciseCatalog[current.exerciseId].target);
  const plan = session.plan.map((entry, i) => i === session.exerciseIndex ? replacement : entry);
  return beginExercise({ ...session, plan }, session.exerciseIndex, now);
}

export function finishPartial(session: MoveSession, now = Date.now()): MoveSession {
  return session.status === 'active' ? { ...session, status: 'partial', phase: 'summary', timer: null, updatedAt: now } : session;
}

export interface MoveSetInput {
  amount: number;
  effort: MoveEffort;
  pain?: boolean;
  load?: number | null;
  unit?: MoveUnit;
  method?: 'manual' | 'camera';
  /** Members under 18 (or unknown age) get smaller set-to-set jumps. Defaults to true. */
  youth?: boolean;
  /** Your own rest changes by exercise, in seconds (from the rest timer's buttons). */
  restAdjust?: Readonly<Record<string, number>>;
}

function validAmount(amount: unknown, measure: Measure): amount is number {
  return typeof amount === 'number' && Number.isInteger(amount) && amount >= 1 && amount <= (measure === 'seconds' ? 600 : 100);
}

function validLoad(load: unknown): load is number | null {
  return load === null || (typeof load === 'number' && Number.isFinite(load) && load >= 0 && load <= 2500);
}

const isEffort = (value: unknown) => value === 'easy' || value === 'moderate' || value === 'hard';
const isUnit = (value: unknown) => value === 'lb' || value === 'kg';

export function logSet(session: MoveSession, input: MoveSetInput, now = Date.now()): MoveSession {
  if (session.status !== 'active' || session.phase !== 'exercise') return session;
  const entry = session.plan[session.exerciseIndex];
  const ex = exerciseCatalog[entry.exerciseId];
  if (!validAmount(input.amount, ex.measure)) throw new RangeError(ex.measure === 'seconds' ? 'Enter 1–600 whole seconds.' : 'Enter 1–100 whole reps.');
  if (!isEffort(input.effort)) throw new RangeError('Choose how the set felt.');
  const load = input.load ?? null;
  const unit = input.unit ?? session.unit;
  const method = input.method ?? 'manual';
  if (!validLoad(load) || !isUnit(unit)) throw new RangeError('Enter a valid load and unit.');
  if (method !== 'manual' && method !== 'camera') throw new RangeError('Choose a tracking method.');
  const setNumber = session.logs.filter(log => log.planIndex === session.exerciseIndex).length + 1;
  const log: MoveSetLog = {
    exerciseId: entry.exerciseId, planIndex: session.exerciseIndex, setNumber, amount: input.amount, measure: ex.measure,
    effort: input.effort, pain: input.pain === true, load, unit, method, at: now,
  };
  const logged = { ...session, updatedAt: now, logs: [...session.logs, log] };
  if (log.pain) return finishPartial(logged, now);
  if (setNumber === entry.sets && session.exerciseIndex === session.plan.length - 1) {
    return { ...logged, status: session.skipped?.length?'partial':'completed', phase: 'summary', timer: null };
  }
  const upcoming = setNumber < entry.sets ? setPlan(entry, setNumber, session.unit) : null;
  // A hard set eases the exercises still to come. The current one keeps its plan target: its next set is set
  // from this one below, and a finished exercise's target is what next week's progression reads.
  let plan = log.effort === 'hard' ? session.plan.map((step, index) =>
    index <= session.exerciseIndex ? step : {
      ...step, target: Math.min(step.target, exerciseCatalog[step.exerciseId].target), suggestedLoad: null,
      suggestion: 'That set felt hard. Keep the remaining sets comfortable or finish early.',
    }) : session.plan;
  // More sets of this exercise to go: the set just logged sets the next one's weight and reps.
  const options = { unit: session.unit, youth: input.youth !== false, lighter: session.readiness === 'lighter' };
  const { adjusted: _done, ...base } = entry;
  if (upcoming?.ramp) {
    const learned = learnTopSet(entry, setNumber - 1, log, options);
    if (learned) plan = plan.map((step, index) => index !== session.exerciseIndex ? step : { ...base, suggestedLoad: validLoad(learned.top) ? learned.top : null,
      suggestion: learned.reason, adjusted: { set: setNumber, target: learned.reps } });
  } else {
    const next = upcoming ? nextSet({ ...entry, asked: setPlan(entry, setNumber - 1, session.unit).target }, log, options) : null;
    // Loaded lifts keep the plan's rep target (next week's progression reads it); only the next set's reps change.
    if (next) plan = plan.map((step, index) => index !== session.exerciseIndex ? step : ex.usesLoad && next.load != null
      ? { ...base, suggestedLoad: validLoad(next.load) ? next.load : null, suggestion: next.reason.slice(0, 500), adjusted: { set: setNumber, target: next.target } }
      : { ...base, target: next.target, suggestedLoad: next.load != null && validLoad(next.load) ? next.load : null, suggestion: next.reason.slice(0, 500) });
  }
  const rest = restAfter({ ...logged, plan }, input.restAdjust) ?? { seconds: entry.restSeconds };
  return { ...logged, plan, phase: 'rest', timer: runningTimer(rest.seconds, now) };
}

export function nextAfterRest(session: MoveSession, now = Date.now()): MoveSession {
  if (session.status !== 'active' || session.phase !== 'rest') return session;
  const index = session.exerciseIndex;
  const done = session.logs.filter(log => log.planIndex === index).length;
  return beginExercise(session, done === session.plan[index].sets ? index + 1 : index, now);
}

export function skipMovement(session:MoveSession,now=Date.now()):MoveSession {
  if(session.status!=='active'||session.phase!=='exercise')return session;
  const planIndex=session.exerciseIndex;
  const afterSets=session.logs.filter(s=>s.planIndex===planIndex).length;
  const updated={...session,skipped:[...(session.skipped??[]),{planIndex,afterSets}]};
  return planIndex+1===session.plan.length?finishPartial(updated,now):beginExercise(updated,planIndex+1,now);
}

export function plannedOrdinal(session:MoveSession,planIndex:number,setNumber:number) {
  return session.plan.slice(0,planIndex).reduce((n,step)=>n+step.sets,0)+setNumber-1;
}

function toggledTimer(timer: RestTimerCheckpoint, now: number): RestTimerCheckpoint {
  const remainingMs = restRemainingMs(timer, now);
  if (remainingMs === 0) return timer;
  return timer.state === 'running' ? { state: 'paused', durationMs: timer.durationMs, remainingMs } :
    { state: 'running', durationMs: timer.durationMs, endsAtMs: now + remainingMs };
}

export function setTimer(session: MoveSession, timer: RestTimerCheckpoint, now = Date.now()): MoveSession {
  if (session.status !== 'active' || !session.timer || !validTimer(timer) || timer.durationMs !== session.timer.durationMs) return session;
  return { ...session, updatedAt: now, timer };
}

/** Adds rest time between sets. Bounded so a reopened app can never inflate a rest beyond ten minutes. */
export const MAX_REST_MS = 10 * 60 * 1000;
const MIN_TIMER_MS = 5000;
const adjustable = (session: MoveSession) => session.status === 'active' && !!session.timer && session.phase !== 'summary';

/**
 * Makes the running timer (warmup, rest or a hold) longer or shorter by `deltaMs`, keeping it between
 * 5 seconds and 10 minutes. Adding time to a finished timer starts it again with just that time.
 */
export function adjustTimer(session: MoveSession, deltaMs: number, now = Date.now()): MoveSession {
  const timer = session.timer;
  if (!adjustable(session) || !timer || !Number.isSafeInteger(deltaMs) || deltaMs === 0) return session;
  const left = restRemainingMs(timer, now);
  const durationMs = Math.max(MIN_TIMER_MS, Math.min(MAX_REST_MS, timer.durationMs + deltaMs));
  const remaining = Math.max(0, Math.min(durationMs, left + deltaMs));
  if (durationMs === timer.durationMs && remaining === left) return session;
  const running = timer.state === 'running' || (left === 0 && remaining > 0);
  const next: RestTimerCheckpoint = running ? { state: 'running', durationMs, endsAtMs: now + remaining } : { state: 'paused', durationMs, remainingMs: remaining };
  return { ...session, updatedAt: now, timer: next };
}

/** Starts the timer over from its full length. */
export function resetTimer(session: MoveSession, now = Date.now()): MoveSession {
  const timer = session.timer;
  if (!adjustable(session) || !timer) return session;
  return { ...session, updatedAt: now, timer: runningTimer(timer.durationMs / 1000, now) };
}

/** Starts the timer again at a length you pick (5 seconds to 10 minutes). */
export function setTimerLength(session: MoveSession, seconds: number, now = Date.now()): MoveSession {
  if (!adjustable(session) || !Number.isInteger(seconds) || seconds * 1000 < MIN_TIMER_MS || seconds * 1000 > MAX_REST_MS) return session;
  return { ...session, updatedAt: now, timer: runningTimer(seconds, now) };
}

export function extendRest(session: MoveSession, addMs = 15000, now = Date.now()): MoveSession {
  if (session.phase !== 'rest' || !session.timer || addMs <= 0 || restRemainingMs(session.timer, now) === 0) return session;
  return adjustTimer(session, addMs, now);
}

export function toggleTimer(session: MoveSession, now = Date.now()): MoveSession {
  return session.timer ? setTimer(session, toggledTimer(session.timer, now), now) : session;
}

export function startCardio(session: MoveSession, minutes: number, now = Date.now()): MoveSession {
  if (session.provenance === 'imported' || session.status !== 'completed' || session.cardio !== null) return session;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 60) throw new RangeError('Choose 1–60 minutes of cardio.');
  return { ...session, updatedAt: now, cardio: { timer: runningTimer(minutes * 60, now), seconds: 0 } };
}

export function toggleCardio(session: MoveSession, now = Date.now()): MoveSession {
  const timer = session.cardio?.timer;
  if (!timer) return session;
  return { ...session, updatedAt: now, cardio: { timer: toggledTimer(timer, now), seconds: 0 } };
}

export function finishCardio(session: MoveSession, now = Date.now()): MoveSession {
  const timer = session.cardio?.timer;
  if (!timer) return session;
  const seconds = Math.floor((timer.durationMs - restRemainingMs(timer, now)) / 1000);
  return { ...session, updatedAt: now, cardio: { timer: null, seconds } };
}

type UnknownRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is UnknownRecord => value !== null && typeof value === 'object' && !Array.isArray(value);
const onlyKeys = (value: UnknownRecord, allowedKeys: readonly string[]) => Object.keys(value).every(key => allowedKeys.includes(key));
const boundedInt = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
const epochMs = (value: unknown): value is number => boundedInt(value, 0, Number.MAX_SAFE_INTEGER);
const stringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= 128 && value.every(item => typeof item === 'string' && item.length <= 160);

function validBodyWeight(weight: unknown): weight is MoveBodyWeight {
  return isRecord(weight) && onlyKeys(weight, ['value', 'unit']) && typeof weight.value === 'number' &&
    Number.isFinite(weight.value) && weight.value > 0 && weight.value <= 2500 && isUnit(weight.unit);
}

function validTimer(timer: unknown): timer is RestTimerCheckpoint {
  if (!isRecord(timer) || !boundedInt(timer.durationMs, 1, 3600000)) return false;
  if (timer.state === 'paused') return onlyKeys(timer, ['state', 'durationMs', 'remainingMs']) && boundedInt(timer.remainingMs, 0, timer.durationMs);
  return timer.state === 'running' && onlyKeys(timer, ['state', 'durationMs', 'endsAtMs']) && epochMs(timer.endsAtMs);
}

function validPlan(entry: unknown): entry is MovePlanEntry {
  if (!isRecord(entry) || typeof entry.exerciseId !== 'string' || !knownExercise(entry.exerciseId)) return false;
  const measure = exerciseCatalog[entry.exerciseId].measure;
  if ('adjusted' in entry && (!isRecord(entry.adjusted) || !onlyKeys(entry.adjusted, ['set', 'target']) ||
    !boundedInt(entry.adjusted.set, 0, 9) || !validAmount(entry.adjusted.target, measure))) return false;
  return onlyKeys(entry, ['exerciseId', 'sets', 'target', 'restSeconds', 'suggestedLoad', 'suggestion', 'adjusted']) &&
    boundedInt(entry.sets, 1, 10) && validAmount(entry.target, measure) &&
    boundedInt(entry.restSeconds, 1, 600) && validLoad(entry.suggestedLoad) && typeof entry.suggestion === 'string' && entry.suggestion.length <= 500;
}

function validLog(value: unknown): value is MoveSetLog {
  if (!isRecord(value) || typeof value.exerciseId !== 'string' || !knownExercise(value.exerciseId)) return false;
  const measure = exerciseCatalog[value.exerciseId].measure;
  return onlyKeys(value, ['exerciseId', 'planIndex', 'setNumber', 'amount', 'measure', 'effort', 'pain', 'load', 'unit', 'method', 'at']) &&
    value.measure === measure && validAmount(value.amount, measure) && boundedInt(value.planIndex, 0, 23) &&
    boundedInt(value.setNumber, 1, 10) && isEffort(value.effort) && typeof value.pain === 'boolean' && validLoad(value.load) &&
    isUnit(value.unit) && (value.method === 'manual' || value.method === 'camera') && epochMs(value.at);
}

// Check persisted checkpoints before using an exercise id or advancing a possibly stale cursor.
export function isMoveSession(value: unknown): value is MoveSession {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.length || value.id.length > 128 ||
    !onlyKeys(value, ['id', 'provenance', 'startedAt', 'updatedAt', 'status', 'routine', 'readiness', 'unit', 'availableMinutes', 'experience',
        'daysPerWeek', 'bodyWeight', 'equipment', 'restrictedIds', 'phase', 'exerciseIndex', 'plan', 'logs', 'timer', 'cardio','skipped']) ||
    !epochMs(value.startedAt) || !epochMs(value.updatedAt) || value.updatedAt < value.startedAt ||
    (value.routine !== 'A' && value.routine !== 'B') || (value.readiness !== 'ready' && value.readiness !== 'lighter') ||
    !isUnit(value.unit) || !stringList(value.equipment) || !stringList(value.restrictedIds)) return false;
  // The identifier keeps an import recognizable even if a caller drops its provenance field.
  const importId = /^import-[a-f0-9]{64}$/.test(value.id);
  if ('provenance' in value ? value.provenance !== 'imported' || !importId : importId) return false;
  if (importId && (value.status === 'active' || value.phase !== 'summary' ||
    (isRecord(value.cardio) && value.cardio.timer !== null))) return false;
  if (('availableMinutes' in value && !boundedInt(value.availableMinutes, 1, 600)) ||
    ('experience' in value && value.experience !== 'regular' && value.experience !== 'new') ||
    ('daysPerWeek' in value && !boundedInt(value.daysPerWeek, 1, 3)) ||
    ('bodyWeight' in value && value.bodyWeight !== null && !validBodyWeight(value.bodyWeight))) return false;

  const { plan, logs, exerciseIndex: index, cardio, phase, status, timer } = value;
  if (!Array.isArray(plan) || !plan.length || plan.length > 24 || !plan.every(validPlan) || !boundedInt(index, 0, plan.length - 1) ||
      !Array.isArray(logs) || logs.length > 240 || !logs.every(validLog)) return false;
  if (timer !== null && !validTimer(timer)) return false;
  if (cardio !== null && (!isRecord(cardio) || !onlyKeys(cardio, ['timer', 'seconds']) || status !== 'completed' || !boundedInt(cardio.seconds, 0, 3600) ||
    (cardio.timer !== null && !validTimer(cardio.timer)))) return false;
  if (status !== 'active' && status !== 'partial' && status !== 'completed') return false;
  if (phase !== 'warmup' && phase !== 'exercise' && phase !== 'rest' && phase !== 'summary') return false;
  if ((phase === 'summary') !== (status !== 'active')) return false;
  const timed = phase === 'warmup' || phase === 'rest' || (phase === 'exercise' && exerciseCatalog[plan[index].exerciseId].measure === 'seconds');
  if (timed !== (timer !== null)) return false;

  const counts: number[] = plan.map(() => 0);
  const expectedSets=plan.map(step=>step.sets);
  if(value.skipped!==undefined){
    if(!Array.isArray(value.skipped)||value.skipped.length>plan.length)return false;
    let previous=-1;
    for(const skip of value.skipped){
      if(!isRecord(skip)||!boundedInt(skip.planIndex,previous+1,plan.length-1)||!boundedInt(skip.afterSets,0,expectedSets[skip.planIndex]-1))return false;
      previous=skip.planIndex;expectedSets[previous]=skip.afterSets;
    }
  }
  let expectedIndex = 0;
  while(expectedSets[expectedIndex]===0)expectedIndex++;
  for (const log of logs) {
    if (log.planIndex !== expectedIndex || log.planIndex > index || log.setNumber !== counts[expectedIndex] + 1) return false;
    counts[expectedIndex] += 1;
    if (counts[expectedIndex] === expectedSets[expectedIndex]) {
      expectedIndex++;
      while(expectedSets[expectedIndex]===0)expectedIndex++;
    }
  }
  if (phase === 'warmup') return logs.length === 0 && index === 0;
  if (phase === 'exercise') return expectedIndex === index;
  if (phase === 'rest') return logs.length > 0 && logs[logs.length - 1].planIndex === index && expectedIndex < plan.length;
  if (status === 'completed') return expectedIndex === plan.length;
  return true;
}
