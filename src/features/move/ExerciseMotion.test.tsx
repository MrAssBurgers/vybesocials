import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { demoPose, repState, ExerciseMotion } from './ExerciseMotion';
import { bone, distance, solvePose, type Point, type PoseSpec, type Skeleton } from './exerciseRig';
import { demos, FLOOR } from './exerciseDemos';
import { exerciseCatalog } from './moveWorkout';

const samples = Array.from({ length: 21 }, (_, i) => i / 20);
const every = (fn: (id: string, s: Skeleton, t: number) => void) => {
  for (const [id, demo] of Object.entries(demos)) for (const rep of demo.alternate ? [0, 1] : [0]) for (const t of samples) fn(id, demoPose(demo, t, rep), t);
};
const rootOf = (pose: PoseSpec, s: Skeleton): Point =>
  pose.root === 'hip' ? s.hip : pose.root === 'shoulder' ? s.shoulder : pose.root === 'knee' ? s.near.knee : pose.root === 'toe' ? s.near.toe : s.near.ankle;

describe('exercise skeleton', () => {
  it('has a demo and an illustration for every catalog exercise', () => {
    for (const id of Object.keys(exerciseCatalog)) {
      expect(demos[id], id).toBeDefined();
      const { container, unmount } = render(<ExerciseMotion id={id}/>);
      expect(container.querySelector('svg.mv-figure'), id).not.toBeNull();
      unmount();
    }
  });

  it('never stretches a bone at any point in any rep', () => {
    every((id, s) => {
      for (const side of [s.near, s.far]) {
        expect(distance(s.hip, side.knee), id).toBeCloseTo(bone.thigh, 4);
        expect(distance(side.knee, side.ankle), id).toBeCloseTo(bone.shank, 4);
        expect(distance(s.shoulder, side.elbow), id).toBeCloseTo(bone.upper, 4);
        expect(distance(side.elbow, side.wrist), id).toBeCloseTo(bone.fore, 4);
      }
      expect(distance(s.hip, s.shoulder), id).toBeCloseTo(bone.trunk, 4);
    });
  });

  it('keeps the planted point still through the whole rep', () => {
    for (const [id, demo] of Object.entries(demos)) {
      if (demo.start.at.join() !== demo.finish.at.join()) continue;
      for (const t of samples) {
        const p = rootOf(demo.start, demoPose(demo, t));
        expect(p[0], id).toBeCloseTo(demo.start.at[0], 4);
        expect(p[1], id).toBeCloseTo(demo.start.at[1], 4);
      }
    }
  });

  it('keeps hands and feet on a bench, wall or floor where they are planted', () => {
    for (const [id, demo] of Object.entries(demos)) {
      for (const limb of ['leg', 'arm'] as const) {
        const a = demo.start[limb], b = demo.finish[limb];
        if (Array.isArray(a) || Array.isArray(b) || (a as { to: Point }).to.join() !== (b as { to: Point }).to.join()) continue;
        const target = (a as { to: Point }).to;
        for (const t of samples) {
          const s = demoPose(demo, t);
          const end = limb === 'leg' ? s.near.ankle : s.near.wrist;
          expect(distance(end, target), `${id} ${limb} at ${t}`).toBeLessThan(.01);
        }
      }
    }
  });

  it('points the toes the way the person faces whenever they stand on their feet', () => {
    every((id, s) => {
      for (const side of [s.near, s.far]) {
        const shin = Math.atan2(side.ankle[0] - side.knee[0], side.knee[1] - side.ankle[1]) * 180 / Math.PI;
        const standing = Math.abs(side.ankle[1] - 88.2) < .6 && Math.abs(Math.abs(shin) - 180) < 50;
        if (standing) expect(side.toe[0], id).toBeGreaterThan(side.heel[0] + 5);
      }
    });
  });

  it('never pushes a joint through the floor', () => {
    every((id, s, t) => {
      for (const p of [s.hip, s.shoulder, s.near.knee, s.near.ankle, s.near.elbow, s.near.wrist, s.far.knee, s.far.ankle, s.far.elbow, s.far.wrist]) {
        expect(p[1], `${id} at ${t}`).toBeLessThanOrEqual(FLOOR - 1);
      }
      expect(s.head[1] + bone.headRadius, id).toBeLessThanOrEqual(FLOOR + .5);
    });
  });

  it('switches sides on alternate reps of dead bug and bird dog', () => {
    for (const id of ['dead-bug', 'bird-dog']) {
      const first = demoPose(demos[id], 1, 0), second = demoPose(demos[id], 1, 1);
      expect(second.near.wrist[0]).toBeCloseTo(first.far.wrist[0], 4);
      expect(second.far.ankle[0]).toBeCloseTo(first.near.ankle[0], 4);
    }
  });

  it('puts a standing ankle 2.8 units above the floor so the sole rests on it', () => {
    const s = solvePose({ at: [60, 88.2], root: 'ankle', trunk: 0, leg: [180, 180], arm: [180, 180], foot: 90 });
    expect(s.near.toe[1]).toBeCloseTo(88.2 + bone.ankle, 4);
    expect(s.near.toe[0]).toBeGreaterThan(s.near.heel[0]);
  });

  it('keeps rep progress between the two poses with pauses at each end', () => {
    const demo = { tempo: [1.5, 1] as [number, number] };
    for (let s = 0; s < 12; s += .05) {
      const state = repState(demo, s);
      expect(state.t).toBeGreaterThanOrEqual(0);
      expect(state.t).toBeLessThanOrEqual(1);
    }
    expect(repState(demo, .1).t).toBe(0);
    expect(repState(demo, .35 + 1.5 + .1).t).toBe(1);
    expect(repState(demo, .35 + 1.5 + .3 + 1 + .35 + .1).rep).toBe(1);
  });
});
