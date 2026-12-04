import type { PoseSpec } from './exerciseRig';

/**
 * Key poses for every catalog exercise, as joint angles from how the lift is coached and measured:
 * - Squats to parallel: knee about 110–120° bent, shins forward about 30–35°, trunk leaning about 40°.
 * - Romanian deadlift: hips push back, knees soft (about 30°), trunk about 60–65° forward, weights close to the legs.
 * - Presses and pulls: forearms stay vertical under the load; elbows finish beside the body on rows and pulldowns.
 * - Planks and bridges: one straight line from shoulders to knees or heels.
 * Every person faces +x (to the right). Floor is y = 91; a standing ankle sits 2.8 above it.
 */
export type Prop = 'dumbbell' | 'goblet' | 'bar' | 'sled';
export type TrailJoint = 'hip' | 'grip' | 'ankle' | 'knee' | 'shoulder';
export interface Demo {
  start: PoseSpec; finish: PoseSpec;
  /** Fixed equipment, as SVG path data in the 128 × 100 view. */
  apparatus?: string;
  /** Labels for start→finish and finish→start. */
  phases: [string, string];
  /** Seconds for start→finish and back; the lowering half is the slower one. */
  tempo?: [number, number];
  hold?: 'breathe' | 'lift';
  prop?: Prop;
  /** The far hand holds a weight too. */
  pair?: boolean;
  /** Each rep switches sides (dead bug, bird dog). */
  alternate?: boolean;
  /** Joint whose path is traced to show the range of motion. */
  trail?: TrailJoint;
}

export const FLOOR = 91;
const ANKLE_Y = 88.2;
const floor = (x: number) => [x, ANKLE_Y] as [number, number];

// Standing: shins, thighs and trunk vertical, arms by the sides.
const stand = (x: number, arm: PoseSpec['arm'] = [180, 177]): PoseSpec => ({ at: floor(x), root: 'ankle', trunk: 0, head: 3, leg: [180, 180], arm, foot: 90 });
// Parallel squat: thigh just below level (100°), shin 32° forward, trunk 42° forward.
const squatBottom = (x: number, arm: PoseSpec['arm'], trunk = 42): PoseSpec => ({ at: floor(x), root: 'ankle', trunk, head: trunk - 12, leg: [100, 212], arm, foot: 90 });

export const demos: Record<string, Demo> = {
  'bodyweight-squat': {
    start: stand(58), finish: squatBottom(58, [88, 90]),
    phases: ['Sit back and down', 'Drive up'], tempo: [1.5, 1.05], trail: 'hip',
  },
  'goblet-squat-to-bench': {
    start: stand(64, [172, 24]), finish: { ...squatBottom(64, [190, 42], 34), head: 22 },
    apparatus: 'M34 72 H52 M37 72 V91 M49 72 V91', phases: ['Sit to the bench', 'Stand tall'], tempo: [1.5, 1.05], prop: 'goblet', trail: 'hip',
  },
  'leg-press': {
    // Seated in a 45° sled, back on the pad; the feet push the platform along the rail.
    // Bottom: knees about 90°. Top: legs long with the knees soft, never locked.
    start: { at: [40, 72], root: 'hip', trunk: -48, head: -34, leg: { to: [57.5, 54.5], bend: -1 }, arm: { to: [42, 73], bend: 1 }, foot: -45 },
    finish: { at: [40, 72], root: 'hip', trunk: -48, head: -34, leg: { to: [64.5, 47.5], bend: -1 }, arm: { to: [42, 73], bend: 1 }, foot: -45 },
    apparatus: 'M19.5 58.9 L37.3 75 H50 M44 75 V91 M62 62.4 L102 22.4 V91 M68 56.4 V91', phases: ['Press', 'Control back'], tempo: [1.05, 1.5], prop: 'sled', trail: 'ankle',
  },
  'bodyweight-hip-hinge': {
    start: stand(56, [180, 180]), finish: { at: floor(56), root: 'ankle', trunk: 65, head: 55, leg: [150, 182], arm: [170, 170], foot: 90 },
    phases: ['Hips back', 'Stand tall'], tempo: [1.5, 1.05], trail: 'hip',
  },
  'dumbbell-romanian-deadlift': {
    start: stand(56, [180, 180]), finish: { at: floor(56), root: 'ankle', trunk: 65, head: 55, leg: [150, 182], arm: [170, 170], foot: 90 },
    phases: ['Hips back, weights close', 'Squeeze up tall'], tempo: [1.5, 1.05], prop: 'dumbbell', pair: true, trail: 'grip',
  },
  'dumbbell-bench-press': {
    // Lying on a flat bench, feet flat on the floor; forearms stay vertical under the dumbbells.
    // Bottom: elbows just below the bench, dumbbells over the lower chest. Top: arms straight over the shoulders.
    start: { at: [72, 67], root: 'hip', trunk: -90, head: -90, leg: { to: [93, ANKLE_Y], bend: -1 }, arm: [112, 0], foot: 90 },
    finish: { at: [72, 67], root: 'hip', trunk: -90, head: -90, leg: { to: [93, ANKLE_Y], bend: -1 }, arm: [6, 0], foot: 90 },
    apparatus: 'M24 72 H84 M30 72 V91 M78 72 V91', phases: ['Press up', 'Lower slowly'], tempo: [1.05, 1.5], prop: 'dumbbell', pair: true, trail: 'grip',
  },
  'supported-dumbbell-row': {
    // Far knee and hand on the bench, back flat, near foot on the floor; the near arm rows.
    start: { at: [40, 55], root: 'hip', trunk: 82, head: 84, leg: { to: [34, ANKLE_Y], bend: 1 }, farLeg: [180, -90], farFoot: -95,
      arm: [180, 180], farArm: { to: [63, 72], bend: -1 }, foot: 90 },
    finish: { at: [40, 55], root: 'hip', trunk: 82, head: 84, leg: { to: [34, ANKLE_Y], bend: 1 }, farLeg: [180, -90], farFoot: -95,
      arm: [-78, 182], farArm: { to: [63, 72], bend: -1 }, foot: 90 },
    apparatus: 'M22 72.6 H72 M26 72.6 V91 M66 72.6 V91', phases: ['Elbow to hip', 'Lower slowly'], tempo: [1, 1.4], prop: 'dumbbell', trail: 'grip',
  },
  'dead-bug': {
    // On the back, arms up and knees over hips; one arm and the opposite leg reach long, just above the floor.
    start: { at: [72, 84], root: 'hip', trunk: -90, head: -94, leg: [0, 90], arm: [0, 0] },
    finish: { at: [72, 84], root: 'hip', trunk: -90, head: -94, leg: [0, 90], farLeg: [82, 86], arm: [-76, -80], farArm: [0, 0] },
    phases: ['Reach away', 'Back to center'], tempo: [1.4, 1.1], alternate: true,
  },
  'forearm-plank': {
    // Elbows under shoulders, forearms flat, one straight line from heels to head.
    start: { at: [22, 90.4], root: 'toe', trunk: 83, head: 86, leg: [-97, -97], arm: [180, 90] },
    finish: { at: [22, 90.4], root: 'toe', trunk: 83, head: 86, leg: [-97, -97], arm: [180, 90] },
    phases: ['Hold', 'Breathe'], hold: 'breathe',
  },
  'glute-bridge': {
    // Upper back on the floor, feet flat; hips lift until shoulders, hips and knees line up.
    start: { at: [30, 84], root: 'shoulder', trunk: -90, head: -90, leg: { to: [76, ANKLE_Y], bend: -1 }, arm: [92, 90], foot: 90 },
    finish: { at: [30, 84], root: 'shoulder', trunk: -112, head: -90, leg: { to: [76, ANKLE_Y], bend: -1 }, arm: [92, 90], foot: 90 },
    phases: ['Lift hips', 'Lower slowly'], tempo: [1, 1.4], trail: 'hip',
  },
  'dumbbell-shoulder-press': {
    // Standing tall; dumbbells start at shoulder height with forearms vertical and press straight overhead.
    start: stand(60, [160, 10]), finish: stand(60, [6, 2]),
    phases: ['Press up', 'Lower to shoulders'], tempo: [1.05, 1.45], prop: 'dumbbell', pair: true, trail: 'grip',
  },
  'lat-pulldown': {
    // Seated, thighs under the pad, slight lean back; the bar comes to the upper chest with elbows down and back.
    start: { at: [58, 70.5], root: 'hip', trunk: -16, head: -8, leg: [90, 180], arm: [20, 12], foot: 90 },
    finish: { at: [58, 70.5], root: 'hip', trunk: -20, head: -10, leg: [90, 180], arm: [160, 6], foot: 90 },
    apparatus: 'M44 72.5 H72 M58 72.5 V91 M70 62 H84 M104 6 V91 M58 6 H104', phases: ['Pull to chest', 'Arms long'], tempo: [1.05, 1.5], prop: 'bar', trail: 'grip',
  },
  'reverse-crunch': {
    // On the back, knees over hips; curl the hips up and the knees toward the chest.
    start: { at: [43, 84], root: 'shoulder', trunk: -90, head: -94, leg: [0, 90], arm: [92, 90] },
    finish: { at: [43, 84], root: 'shoulder', trunk: -104, head: -94, leg: [-42, 48], arm: [92, 90] },
    phases: ['Curl knees in', 'Lower slowly'], tempo: [1.05, 1.45], trail: 'knee',
  },
  'side-plank': {
    // Seen from the front: feet stacked, elbow under the shoulder, hips lift into one straight line.
    // The elbow stays planted under the shoulder while the hips rise; the top arm reaches up.
    start: { at: [24, 88.2], root: 'ankle', trunk: 66, head: 70, leg: [-96, -96], arm: [180, 90], farArm: [2, 2], foot: -6 },
    finish: { at: [24, 88.2], root: 'ankle', trunk: 77, head: 80, leg: [-103, -103], arm: [180, 90], farArm: [2, 2], foot: -13 },
    phases: ['Lift hips', 'Hold the line'], hold: 'lift', tempo: [1.3, 1.1],
  },
  'incline-push-up': {
    // Hands on a bench, body straight from heels to head; lower the chest to the bench edge.
    start: { at: [30, 90.4], root: 'toe', trunk: 60, head: 64, leg: [-120, -120], arm: { to: [94, 70], bend: 1 } },
    finish: { at: [30, 90.4], root: 'toe', trunk: 68, head: 72, leg: [-112, -112], arm: { to: [94, 70], bend: 1 } },
    apparatus: 'M88 72 H118 M92 72 V91 M114 72 V91', phases: ['Lower', 'Push away'], tempo: [1.45, 1.05], trail: 'shoulder',
  },
  'wall-push-up': {
    // Hands on the wall at shoulder height; the body leans in as one straight line.
    start: { at: [54, ANKLE_Y], root: 'ankle', trunk: 20, head: 22, leg: [200, 200], arm: { to: [96, 37], bend: 1 }, foot: 96 },
    finish: { at: [54, ANKLE_Y], root: 'ankle', trunk: 32, head: 34, leg: [212, 212], arm: { to: [96, 37], bend: 1 }, foot: 102 },
    apparatus: 'M100 6 V91', phases: ['Lean in', 'Push away'], tempo: [1.4, 1.05], trail: 'shoulder',
  },
  'prone-w-raise': {
    // Face down, forehead low; lift the arms into a W by squeezing the shoulder blades.
    // Seen from the side the elbows sit back by the ribs and the hands forward by the shoulders, then both lift off the floor.
    start: { at: [52, 85], root: 'hip', trunk: 90, head: 96, leg: [-95, -95], arm: [255, 95], foot: -95 },
    finish: { at: [52, 85], root: 'hip', trunk: 87, head: 91, leg: [-95, -95], arm: [300, 70], foot: -95 },
    phases: ['Lift arms', 'Lower slowly'], tempo: [1.1, 1.4], trail: 'grip',
  },
  'heel-slide': {
    // On the back, knees bent; slide one heel out until the leg is long, then draw it back.
    start: { at: [56, 84], root: 'hip', trunk: -90, head: -94, leg: { to: [78, ANKLE_Y], bend: -1 }, arm: [92, 90], foot: 90, farFoot: 90 },
    finish: { at: [56, 84], root: 'hip', trunk: -90, head: -94, leg: { to: [90.6, ANKLE_Y], bend: -1 }, farLeg: { to: [78, ANKLE_Y], bend: -1 }, arm: [92, 90], foot: 20, farFoot: 90 },
    phases: ['Slide out', 'Draw back'], tempo: [1.3, 1.3], trail: 'ankle',
  },
  'bird-dog': {
    // Hands under shoulders, knees under hips; reach one arm forward and the opposite leg back.
    start: { at: [46, 70.4], root: 'hip', trunk: 82, head: 92, leg: [180, -90], arm: { to: [67, 88.4], bend: -1 }, foot: -92 },
    finish: { at: [46, 70.4], root: 'hip', trunk: 82, head: 88, leg: [180, -90], farLeg: [-86, -88], arm: [86, 88], farArm: { to: [67, 88.4], bend: -1 }, foot: -92 },
    phases: ['Reach long', 'Return'], tempo: [1.4, 1.1], alternate: true,
  },
  'knee-plank': {
    start: { at: [44, 88.5], root: 'knee', trunk: 72, head: 78, leg: [-108, -90], arm: [180, 90], foot: -92 },
    finish: { at: [44, 88.5], root: 'knee', trunk: 72, head: 78, leg: [-108, -90], arm: [180, 90], foot: -92 },
    phases: ['Hold', 'Breathe'], hold: 'breathe',
  },
  'bent-knee-side-plank': {
    // Knees down with the shins behind; the hips lift into one line from knees to head.
    start: { at: [40, 88.5], root: 'knee', trunk: 62, head: 66, leg: [-100, -90], arm: [180, 90], farArm: [2, 2], foot: -92 },
    finish: { at: [40, 88.5], root: 'knee', trunk: 70, head: 74, leg: [-110, -90], arm: [180, 90], farArm: [2, 2], foot: -92 },
    phases: ['Lift hips', 'Hold the line'], hold: 'lift', tempo: [1.3, 1.1],
  },
};
