/**
 * A side-view human skeleton for the exercise illustrations.
 *
 * Bones have fixed lengths from standard body-segment proportions (Winter, Biomechanics and Motor
 * Control of Human Movement, 2009), scaled to a 72-unit-tall person, so limbs never stretch.
 * A pose is a set of joint angles (how real lifters move: knee, hip and trunk angles at the top and
 * bottom of each rep) plus the one point that stays planted. Limbs that touch something fixed (hands
 * on a bench, feet on the floor or a sled) are solved with two-bone inverse kinematics so the contact
 * never slides. Angles are measured in degrees from straight up, clockwise, and the person faces +x.
 */
export type Point = [number, number];

const H = 72;
export const bone = {
  trunk: .29 * H, thigh: .245 * H, shank: .246 * H, upper: .186 * H, fore: .146 * H,
  /** Wrist to the middle of the grip. */
  grip: .045 * H,
  /** Shoulder to the middle of the head. */
  head: .118 * H, headRadius: .068 * H,
  /** Ankle to the toes, ankle to the heel, and ankle height above the sole. */
  toe: .11 * H, heel: .04 * H, ankle: .039 * H,
} as const;

/** A limb as two segment angles (hip→knee and knee→ankle, or shoulder→elbow and elbow→wrist), or a planted end point. */
export type Limb = readonly [number, number] | { readonly to: Point; readonly bend: 1 | -1 };
export type Root = 'ankle' | 'toe' | 'knee' | 'hip' | 'shoulder';

export interface PoseSpec {
  /** Where the root joint is (for `toe`, the toe tip touching the ground). */
  at: Point;
  root: Root;
  /** Hip → shoulder. */
  trunk: number;
  /** Shoulder → head; defaults to the trunk. */
  head?: number;
  leg: Limb;
  arm: Limb;
  farLeg?: Limb;
  farArm?: Limb;
  /** Ankle → toe. Defaults to a neutral ankle: 90° in front of the shin, so toes always point the way the body faces. */
  foot?: number;
  farFoot?: number;
}

export interface Skeleton {
  head: Point; shoulder: Point; hip: Point;
  near: LimbJoints; far: LimbJoints;
}
export interface LimbJoints { knee: Point; ankle: Point; heel: Point; toe: Point; elbow: Point; wrist: Point; grip: Point }

const rad = (deg: number) => deg * Math.PI / 180;
export const vec = (deg: number, length: number): Point => [Math.sin(rad(deg)) * length, -Math.cos(rad(deg)) * length];
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const angleOf = (from: Point, to: Point) => Math.atan2(to[0] - from[0], -(to[1] - from[1])) * 180 / Math.PI;
export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Two-bone inverse kinematics: the middle joint for a limb from `base` reaching `target`. `bend` picks the side it folds to. */
export function solveLimb(base: Point, target: Point, first: number, second: number, bend: 1 | -1): [Point, Point] {
  const reach = Math.min(first + second - 1e-3, Math.max(Math.abs(first - second) + 1e-3, distance(base, target)));
  const direction = angleOf(base, target);
  const end = add(base, vec(direction, reach));
  const cosA = (first * first + reach * reach - second * second) / (2 * first * reach);
  const spread = Math.acos(Math.max(-1, Math.min(1, cosA))) * 180 / Math.PI;
  return [add(base, vec(direction + bend * spread, first)), end];
}

const isAngles = (limb: Limb): limb is readonly [number, number] => Array.isArray(limb);

/** Segment angles of a limb from its joints (for feet and props). */
const limbAngles = (base: Point, mid: Point, end: Point): [number, number] => [angleOf(base, mid), angleOf(mid, end)];

function legFrom(hip: Point, limb: Limb, foot: number | undefined) {
  const [knee, ankle] = isAngles(limb)
    ? (() => { const k = add(hip, vec(limb[0], bone.thigh)); return [k, add(k, vec(limb[1], bone.shank))] as [Point, Point]; })()
    : solveLimb(hip, limb.to, bone.thigh, bone.shank, limb.bend);
  return withFoot(knee, ankle, foot);
}

function withFoot(knee: Point, ankle: Point, foot: number | undefined) {
  const shank = angleOf(knee, ankle);
  const direction = foot ?? shank - 90;
  const sole = vec(direction + 90, bone.ankle);
  return { knee, ankle, toe: add(add(ankle, vec(direction, bone.toe)), sole), heel: add(add(ankle, vec(direction + 180, bone.heel)), sole) };
}

function armFrom(shoulder: Point, limb: Limb) {
  const [elbow, wrist] = isAngles(limb)
    ? (() => { const e = add(shoulder, vec(limb[0], bone.upper)); return [e, add(e, vec(limb[1], bone.fore))] as [Point, Point]; })()
    : solveLimb(shoulder, limb.to, bone.upper, bone.fore, limb.bend);
  const [, fore] = limbAngles(shoulder, elbow, wrist);
  return { elbow, wrist, grip: add(wrist, vec(fore, bone.grip)) };
}

/** Joint positions for a pose. The root joint sits exactly at `at`; everything else hangs off it. */
export function solvePose(pose: PoseSpec): Skeleton {
  let hip: Point;
  const leg = pose.leg;
  if (pose.root === 'hip') hip = pose.at;
  else if (pose.root === 'shoulder') hip = sub(pose.at, vec(pose.trunk, bone.trunk));
  else {
    if (!isAngles(leg)) throw new Error('Legs need angles when the pose stands on its feet or knees.');
    let knee: Point;
    if (pose.root === 'knee') knee = pose.at;
    else {
      // Walk up from the floor: toe → ankle (toes stay where they touch), or the ankle itself.
      let ankle = pose.at;
      if (pose.root === 'toe') {
        const direction = pose.foot ?? leg[1] - 90;
        ankle = sub(sub(pose.at, vec(direction, bone.toe)), vec(direction + 90, bone.ankle));
      }
      knee = sub(ankle, vec(leg[1], bone.shank));
    }
    hip = sub(knee, vec(leg[0], bone.thigh));
  }
  const shoulder = pose.root === 'shoulder' ? pose.at : add(hip, vec(pose.trunk, bone.trunk));
  const head = add(shoulder, vec(pose.head ?? pose.trunk, bone.head));
  const nearLeg = legFrom(hip, leg, pose.foot);
  const farLeg = legFrom(hip, pose.farLeg ?? leg, pose.farFoot ?? (pose.farLeg ? undefined : pose.foot));
  return { head, shoulder, hip, near: { ...nearLeg, ...armFrom(shoulder, pose.arm) }, far: { ...farLeg, ...armFrom(shoulder, pose.farArm ?? pose.arm) } };
}

/* ---------- Blending two poses ---------- */
const turn = (a: number, b: number, t: number) => { let d = b - a; while (d > 180) d -= 360; while (d < -180) d += 360; return a + d * t; };
const mixPoint = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function mixLimb(a: Limb, b: Limb, t: number): Limb {
  if (isAngles(a) && isAngles(b)) return [turn(a[0], b[0], t), turn(a[1], b[1], t)];
  if (!isAngles(a) && !isAngles(b)) return { to: mixPoint(a.to, b.to, t), bend: a.bend };
  return t < .5 ? a : b;
}
const mixOptional = (a: number | undefined, b: number | undefined, t: number) => a == null || b == null ? (t < .5 ? a : b) : turn(a, b, t);

/** In-between pose: joint angles turn smoothly (so limbs swing in real arcs) and planted points stay planted. */
export function blendPose(a: PoseSpec, b: PoseSpec, t: number): PoseSpec {
  return {
    at: mixPoint(a.at, b.at, t), root: a.root, trunk: turn(a.trunk, b.trunk, t), head: mixOptional(a.head ?? a.trunk, b.head ?? b.trunk, t),
    leg: mixLimb(a.leg, b.leg, t), arm: mixLimb(a.arm, b.arm, t),
    farLeg: a.farLeg || b.farLeg ? mixLimb(a.farLeg ?? a.leg, b.farLeg ?? b.leg, t) : undefined,
    farArm: a.farArm || b.farArm ? mixLimb(a.farArm ?? a.arm, b.farArm ?? b.arm, t) : undefined,
    foot: mixOptional(a.foot, b.foot, t), farFoot: mixOptional(a.farFoot, b.farFoot, t),
  };
}

/** The same pose with the near and far limbs swapped (alternating sides, such as dead bug and bird dog). */
export function mirrorLimbs(pose: PoseSpec): PoseSpec {
  return { ...pose, leg: pose.farLeg ?? pose.leg, farLeg: pose.leg, arm: pose.farArm ?? pose.arm, farArm: pose.arm, foot: pose.farFoot, farFoot: pose.foot };
}
