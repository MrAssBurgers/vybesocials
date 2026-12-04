import { rewardAlternatives, rewardRoutines } from './moveRewardPlan.js';

/**
 * Exercises the coach may use. Mirrors src/features/move/moveWorkout.ts (exerciseCatalog):
 * id -> [name, required app equipment, measure].
 */
export const coachExercises: Record<string, [string, string[], 'reps' | 'seconds']> = {
  'leg-press': ['Leg press', ['leg-press'], 'reps'],
  'dumbbell-romanian-deadlift': ['Dumbbell Romanian deadlift', ['dumbbells'], 'reps'],
  'dumbbell-bench-press': ['Dumbbell bench press', ['dumbbells', 'bench'], 'reps'],
  'supported-dumbbell-row': ['Supported dumbbell row', ['dumbbells', 'bench'], 'reps'],
  'dead-bug': ['Dead bug', [], 'reps'],
  'forearm-plank': ['Forearm plank', [], 'seconds'],
  'goblet-squat-to-bench': ['Goblet squat to a bench', ['dumbbells', 'bench'], 'reps'],
  'glute-bridge': ['Glute bridge', [], 'reps'],
  'dumbbell-shoulder-press': ['Dumbbell shoulder press', ['dumbbells'], 'reps'],
  'lat-pulldown': ['Lat pulldown', ['lat-pulldown'], 'reps'],
  'reverse-crunch': ['Reverse crunch', [], 'reps'],
  'side-plank': ['Side plank', [], 'seconds'],
  'bodyweight-squat': ['Bodyweight squat', [], 'reps'],
  'bodyweight-hip-hinge': ['Bodyweight hip hinge', [], 'reps'],
  'incline-push-up': ['Incline push-up', ['bench'], 'reps'],
  'wall-push-up': ['Wall push-up', [], 'reps'],
  'prone-w-raise': ['Prone W raise', [], 'reps'],
  'heel-slide': ['Heel slide', [], 'reps'],
  'knee-plank': ['Kneeling forearm plank', [], 'seconds'],
  'bird-dog': ['Bird dog', [], 'reps'],
  'bent-knee-side-plank': ['Bent-knee side plank', [], 'seconds'],
};
export const appGearIds = ['bench', 'dumbbells', 'leg-press', 'lat-pulldown'];

/** The catalog and slot rules, written for the model. Only exercises the user's equipment allows are listed. */
export function workoutGuide(gear: string[]) {
  const fits = (id: string) => coachExercises[id][1].every(item => gear.includes(item));
  const slots = (routine: 'A' | 'B') => rewardRoutines[routine].map((slot, i) =>
    `${i + 1}. ${[slot, ...rewardAlternatives[slot]].filter(fits).map(id => `${id} (${coachExercises[id][0]}, ${coachExercises[id][2]})`).join(' | ') || 'skip'}`).join('; ');
  return `Workout slots. Routine A: ${slots('A')}. Routine B: ${slots('B')}. Pick one routine, then for each slot in order use at most one listed exercise or skip it. Never use an exercise that is not listed.`;
}

const text = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === 'number' ? Math.round(v) : Number.NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export type CoachWorkout = { title: string; routine: 'A' | 'B'; minutes: 15 | 30 | 45 | 60; exercises: { exerciseId: string; sets: number; target: number; note: string }[] };

/** Keeps only catalog exercises the user's equipment allows, in routine slot order, with bounded sets and targets. */
export function cleanCoachWorkout(raw: unknown, gear: string[]): CoachWorkout | null {
  if (!raw || typeof raw !== 'object') return null;
  const w = raw as Record<string, unknown>;
  if (w.routine !== 'A' && w.routine !== 'B' || !Array.isArray(w.exercises)) return null;
  const slots = rewardRoutines[w.routine];
  const exercises: CoachWorkout['exercises'] = [];
  let nextSlot = 0;
  for (const item of w.exercises.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const id = typeof e.exerciseId === 'string' ? e.exerciseId : '';
    if (!Object.hasOwn(coachExercises, id) || exercises.some(x => x.exerciseId === id)) continue;
    if (!coachExercises[id][1].every(need => gear.includes(need))) continue;
    let slot = nextSlot;
    while (slot < slots.length && slots[slot] !== id && !rewardAlternatives[slots[slot]].includes(id)) slot++;
    if (slot === slots.length) continue;
    nextSlot = slot + 1;
    const seconds = coachExercises[id][2] === 'seconds';
    exercises.push({ exerciseId: id, sets: int(e.sets, 1, 3, 2), target: int(e.target, seconds ? 10 : 4, seconds ? 60 : 15, seconds ? 20 : 8), note: text(e.note, 160) });
  }
  if (!exercises.length) return null;
  const minutes = ([15, 30, 45, 60] as const).reduce((best, m) => Math.abs(m - Number(w.minutes)) < Math.abs(best - Number(w.minutes)) ? m : best, 30);
  return { title: text(w.title, 60) || 'GymBro workout', routine: w.routine, minutes, exercises };
}

export type CoachRecipe = { name: string; minutes: number; servings: number; ingredients: { item: string; amount: string }[]; steps: string[]; tags: string[] };

/** Splits the user's free-text allergies and excluded ingredients into lowercase terms. */
export function avoidTerms(allergies: unknown, excluded: unknown): string[] {
  const list = [...(typeof allergies === 'string' ? allergies.split(/[,;\n]/) : []), ...(Array.isArray(excluded) ? excluded : [])];
  return [...new Set(list.map(v => text(v, 60).toLowerCase()).filter(v => v.length >= 2))];
}

/** A recipe is dropped whole if any ingredient or step names an allergy or excluded ingredient. */
export function cleanCoachRecipe(raw: unknown, avoid: string[]): { recipe: CoachRecipe | null; blocked: boolean } {
  if (!raw || typeof raw !== 'object') return { recipe: null, blocked: false };
  const r = raw as Record<string, unknown>;
  const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : []).slice(0, 20).map(i => {
    const row = (i && typeof i === 'object' ? i : {}) as Record<string, unknown>;
    return { item: text(row.item ?? row.name, 60), amount: text(row.amount, 30) };
  }).filter(i => i.item);
  const steps = (Array.isArray(r.steps) ? r.steps : []).slice(0, 12).map(s => text(s, 240)).filter(Boolean);
  const name = text(r.name, 80);
  if (!name || !ingredients.length || !steps.length) return { recipe: null, blocked: false };
  const words = [name, ...ingredients.map(i => i.item), ...steps].join(' \n ').toLowerCase();
  if (avoid.some(term => words.includes(term))) return { recipe: null, blocked: true };
  return { recipe: { name, minutes: int(r.minutes, 1, 240, 20), servings: int(r.servings, 1, 12, 2), ingredients, steps,
    tags: (Array.isArray(r.tags) ? r.tags : []).slice(0, 4).map(t => text(t, 24)).filter(Boolean) }, blocked: false };
}

/** Questions that need fresh facts from the web (products, prices, studies, places, "look it up"). */
export function wantsWebSearch(message: string) {
  return /\b(search|look\s*(?:it\s*|this\s*|that\s*)?up|find|online|google|internet|web|latest|current|newest|recent|study|studies|research|evidence|science|scientific|price|prices|cost|cheap|brand|product|store|stores|near me|hours|review|reviews|best|versus|vs\.?|compare|my gym)\b/i.test(message);
}

/** Chat bubbles show plain text: drop inline citation links and markdown emphasis (sources are listed separately). */
export function plainReply(text: string) {
  return text
    .replace(/\s*\(\s*\[[^\]]*\]\(\s*https?:[^)]*\)\s*\)/g, '')
    .replace(/\[([^\]]+)\]\(\s*https?:[^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1$2')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/** Approximate coordinates from the app (already rounded on the device); anything else is ignored. */
export function nearPoint(value: unknown): { lat: number; lng: number } | null {
  if (!value || typeof value !== 'object') return null;
  const { lat, lng } = value as Record<string, unknown>;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 };
}

/** Citations from the search tool plus the https pages the model listed in its JSON, without duplicates. */
export function mergeGymSources(cited: { uri: string; title: string }[], listed: unknown): { uri: string; title: string }[] {
  const extra = (Array.isArray(listed) ? listed : []).map(s => {
    const row = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    const uri = typeof row.url === 'string' ? row.url : typeof row.uri === 'string' ? row.uri : '';
    return { uri: uri.replace(/[?&]utm_source=openai$/, ''), title: text(row.title, 120) };
  }).filter(s => /^https:\/\/[^\s/]+\.[^\s]+$/i.test(s.uri) && s.uri.length <= 500);
  const seen = new Set<string>();
  return [...cited, ...extra].filter(s => !seen.has(s.uri) && !!seen.add(s.uri)).slice(0, 6);
}

const equipmentWords: [RegExp, string[]][] = [
  [/power rack|squat rack|squat cage|half rack/i, ['squat-rack', 'barbell']], [/deadlift platform|olympic|barbell|free weight/i, ['barbell', 'dumbbells']],
  [/dumbbell|free weight/i, ['dumbbells']], [/bench/i, ['bench']], [/smith/i, ['smith-machine']], [/cable|functional trainer|crossover/i, ['cable-machine']],
  [/leg press/i, ['leg-press']], [/pulldown|pull-down/i, ['lat-pulldown']], [/pull-?up|chin-?up|rig\b/i, ['pull-up-bar']], [/kettlebell/i, ['kettlebells']],
  [/band/i, ['resistance-bands']], [/treadmill/i, ['treadmill']], [/spin|cycle|bike/i, ['bike']], [/rower|rowing/i, ['rower']], [/elliptical/i, ['elliptical']],
  [/stair|step ?mill/i, ['stair-climber']], [/pool|swim/i, ['pool']], [/turf/i, ['turf']],
];

/** Equipment ids the model returned, plus ids clearly named in its amenity list (e.g. "power racks"). */
export function gymEquipmentFrom(raw: unknown, other: string[], vocabulary: readonly string[]): string[] {
  const ids = (Array.isArray(raw) ? raw : []).filter((id): id is string => typeof id === 'string' && vocabulary.includes(id));
  for (const item of other) for (const [pattern, mapped] of equipmentWords) if (pattern.test(item)) ids.push(...mapped);
  return [...new Set(ids.filter(id => vocabulary.includes(id)))];
}
