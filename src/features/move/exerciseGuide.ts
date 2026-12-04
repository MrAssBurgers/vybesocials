import { exerciseCatalog } from './moveWorkout';

/** Original coaching notes for each catalog exercise. Keys are the stable exercise IDs used in saved workouts. */
export type Muscle = 'quads' | 'glutes' | 'hamstrings' | 'chest' | 'triceps' | 'shoulders' | 'upper back' | 'lats' | 'biceps' | 'core' | 'obliques' | 'lower back';
export interface ExerciseGuide { primary: Muscle[]; secondary: Muscle[]; level: 'starter' | 'building'; setup: string; mistakes: string[] }

export const exerciseGuide: Record<string, ExerciseGuide> = {
  'leg-press': { primary: ['quads', 'glutes'], secondary: ['hamstrings'], level: 'building', setup: 'Seat back flat on the pad, feet hip-width in the middle of the platform, safety handles within reach.', mistakes: ['Letting your lower back lift off the pad at the bottom', 'Locking your knees hard at the top', 'Letting your knees cave inward'] },
  'dumbbell-romanian-deadlift': { primary: ['hamstrings', 'glutes'], secondary: ['lower back', 'upper back'], level: 'building', setup: 'Stand tall, feet hip-width, dumbbells in front of your thighs, shoulders set back.', mistakes: ['Rounding your back to reach lower', 'Bending your knees into a squat', 'Letting the weights drift away from your legs'] },
  'dumbbell-bench-press': { primary: ['chest'], secondary: ['triceps', 'shoulders'], level: 'building', setup: 'Sit on the bench end with the dumbbells on your thighs, then lie back and bring them to chest height.', mistakes: ['Flaring your elbows straight out to the sides', 'Bouncing the weights at the bottom', 'Lifting your hips off the bench'] },
  'supported-dumbbell-row': { primary: ['upper back', 'lats'], secondary: ['biceps'], level: 'starter', setup: 'One hand and the same-side knee on the bench, flat back, dumbbell hanging under your shoulder.', mistakes: ['Twisting your torso to lift the weight', 'Shrugging your shoulder toward your ear', 'Yanking the weight up quickly'] },
  'dead-bug': { primary: ['core'], secondary: ['obliques'], level: 'starter', setup: 'Lie on your back, arms pointing up, hips and knees bent to 90 degrees.', mistakes: ['Letting your lower back arch off the floor', 'Moving too fast to stay controlled', 'Holding your breath'] },
  'forearm-plank': { primary: ['core'], secondary: ['shoulders', 'glutes'], level: 'starter', setup: 'Forearms on the floor with elbows under shoulders, legs straight behind you.', mistakes: ['Hips sagging toward the floor', 'Hips piking up high', 'Looking forward and straining your neck'] },
  'goblet-squat-to-bench': { primary: ['quads', 'glutes'], secondary: ['core'], level: 'starter', setup: 'Stand a short step in front of a bench, feet a little wider than hips, dumbbell held vertically at your chest.', mistakes: ['Dropping onto the bench instead of touching lightly', 'Heels lifting off the floor', 'Leaning far forward with the weight'] },
  'glute-bridge': { primary: ['glutes'], secondary: ['hamstrings', 'core'], level: 'starter', setup: 'Lie on your back, knees bent, feet flat and close enough to touch with your fingertips.', mistakes: ['Arching your lower back at the top', 'Pushing through your toes', 'Rushing the lowering phase'] },
  'dumbbell-shoulder-press': { primary: ['shoulders'], secondary: ['triceps', 'core'], level: 'building', setup: 'Stand with feet hip-width and ribs down, dumbbells at shoulder height with palms facing forward or in.', mistakes: ['Leaning back to finish the press', 'Pressing the weights forward instead of overhead', 'Shrugging hard at the top'] },
  'lat-pulldown': { primary: ['lats'], secondary: ['biceps', 'upper back'], level: 'starter', setup: 'Knees snug under the pad, hands a little wider than your shoulders, chest tall.', mistakes: ['Pulling the bar behind your neck', 'Leaning far back to use body weight', 'Letting the bar snap up'] },
  'reverse-crunch': { primary: ['core'], secondary: ['obliques'], level: 'starter', setup: 'Lie on your back with knees bent toward your chest and arms long by your sides.', mistakes: ['Swinging your legs for momentum', 'Pushing hard through your hands', 'Dropping your legs quickly'] },
  'side-plank': { primary: ['obliques'], secondary: ['core', 'shoulders'], level: 'building', setup: 'On your side with elbow under shoulder, legs stacked or staggered, body in one line.', mistakes: ['Hips sinking toward the floor', 'Rolling your chest forward', 'Elbow drifting away from under your shoulder'] },
  'bodyweight-squat': { primary: ['quads', 'glutes'], secondary: ['core'], level: 'starter', setup: 'Feet about shoulder-width, toes turned out slightly, arms forward for balance.', mistakes: ['Knees collapsing inward', 'Heels rising', 'Rounding forward at the bottom'] },
  'bodyweight-hip-hinge': { primary: ['hamstrings', 'glutes'], secondary: ['lower back'], level: 'starter', setup: 'Stand with feet hip-width, soft knees, hands on hips.', mistakes: ['Bending at the waist instead of the hips', 'Squatting down instead of hinging', 'Letting your back round'] },
  'incline-push-up': { primary: ['chest'], secondary: ['triceps', 'shoulders', 'core'], level: 'starter', setup: 'Hands on a stable bench edge slightly wider than shoulders, body straight from head to heels.', mistakes: ['Hips sagging', 'Elbows flaring straight out', 'Only moving your head toward the bench'] },
  'wall-push-up': { primary: ['chest'], secondary: ['triceps', 'shoulders'], level: 'starter', setup: 'Stand an arm’s length from a wall, hands flat at chest height.', mistakes: ['Standing too close to get a real range', 'Bending at the hips', 'Locking elbows hard at the top'] },
  'prone-w-raise': { primary: ['upper back'], secondary: ['shoulders'], level: 'starter', setup: 'Lie face down with your forehead on a towel, arms bent into a W shape.', mistakes: ['Lifting your chest and arching your back', 'Shrugging your shoulders', 'Jerking the arms up'] },
  'heel-slide': { primary: ['core'], secondary: [], level: 'starter', setup: 'Lie on your back, knees bent, feet flat, lower back gently against the floor.', mistakes: ['Letting your back arch as the leg slides', 'Rocking your hips side to side', 'Holding your breath'] },
  'knee-plank': { primary: ['core'], secondary: ['shoulders'], level: 'starter', setup: 'Forearms and knees on the floor, elbows under shoulders, hips lowered in line.', mistakes: ['Hips high in the air', 'Sagging between the shoulders', 'Clenching your jaw and holding your breath'] },
  'bird-dog': { primary: ['core'], secondary: ['glutes', 'lower back'], level: 'starter', setup: 'Hands under shoulders and knees under hips, back flat like a table.', mistakes: ['Lifting the leg too high and arching', 'Shifting your hips to one side', 'Rushing between sides'] },
  'bent-knee-side-plank': { primary: ['obliques'], secondary: ['core'], level: 'starter', setup: 'On your side with knees bent behind you and elbow under shoulder.', mistakes: ['Hips sinking back down', 'Rolling forward', 'Pushing your shoulder up toward your ear'] },
};

const equipmentLabels: Record<string, string> = { dumbbells: 'Dumbbells', bench: 'Bench', 'leg-press': 'Leg press', 'lat-pulldown': 'Lat pulldown' };
export const equipmentLabel = (id: string) => equipmentLabels[id] ?? id;
export const movementLabels: Record<string, string> = { squat: 'Squat', hinge: 'Hinge', press: 'Push', row: 'Pull', pulldown: 'Pull', overhead: 'Overhead', core: 'Core', plank: 'Core', bridge: 'Hinge' };

export interface LibraryFilter { text?: string; muscle?: Muscle | ''; gear?: 'none' | 'mine' | 'all'; owned?: string[]; pattern?: string; favorites?: string[]; onlyFavorites?: boolean }

export function searchExercises(filter: LibraryFilter): string[] {
  const text = (filter.text ?? '').trim().toLowerCase();
  return Object.keys(exerciseCatalog).filter(id => {
    const ex = exerciseCatalog[id], guide = exerciseGuide[id];
    if (!guide) return false;
    if (filter.onlyFavorites && !(filter.favorites ?? []).includes(id)) return false;
    if (filter.muscle && !guide.primary.includes(filter.muscle) && !guide.secondary.includes(filter.muscle)) return false;
    if (filter.pattern && movementLabels[ex.movement] !== filter.pattern) return false;
    if (filter.gear === 'none' && ex.equipment.length) return false;
    if (filter.gear === 'mine' && !ex.equipment.every(item => (filter.owned ?? []).includes(item))) return false;
    if (!text) return true;
    return [ex.name, ...guide.primary, ...guide.secondary, movementLabels[ex.movement], ...ex.equipment.map(equipmentLabel)].some(word => word.toLowerCase().includes(text));
  }).sort((a, b) => exerciseCatalog[a].name.localeCompare(exerciseCatalog[b].name));
}
