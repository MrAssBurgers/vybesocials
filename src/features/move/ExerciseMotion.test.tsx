import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { blendPose, repState, ExerciseMotion } from './ExerciseMotion';
import { exerciseCatalog } from './moveWorkout';

type Pose = Parameters<typeof blendPose>[0];
const standing: Pose = [[66,18],[65,31],[65,55],[64,73],[64,91],[67,44],[66,54]];
const squat: Pose = [[66,40],[62,50],[46,64],[71,69],[63,91],[75,49],[83,42]];
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('exercise illustration kinematics', () => {
  it('returns the key poses at both ends of the rep', () => {
    blendPose(standing, squat, 0).forEach((p, i) => { expect(p[0]).toBeCloseTo(standing[i][0], 5); expect(p[1]).toBeCloseTo(standing[i][1], 5); });
    blendPose(standing, squat, 1).forEach((p, i) => { expect(p[0]).toBeCloseTo(squat[i][0], 5); expect(p[1]).toBeCloseTo(squat[i][1], 5); });
  });

  it('keeps the planted foot still and bones close to length mid-rep', () => {
    const mid = blendPose(standing, squat, .5, 'foot');
    // The two key poses place the foot one unit apart, so it may only drift between them.
    expect(mid[4][0]).toBeGreaterThanOrEqual(63);
    expect(mid[4][0]).toBeLessThanOrEqual(64);
    expect(mid[4][1]).toBe(91);
    // Thigh (hip→knee) length stays between its two key-pose lengths instead of collapsing.
    const a = dist(standing[2], standing[3]), b = dist(squat[2], squat[3]);
    expect(dist(mid[2], mid[3])).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-6);
    expect(dist(mid[2], mid[3])).toBeLessThanOrEqual(Math.max(a, b) + 1e-6);
  });

  it('keeps rep progress between the two poses with pauses at each end', () => {
    const demo = { start: standing, finish: squat, phases: ['Down', 'Up'] as [string, string], tempo: [1.5, 1] as [number, number] };
    for (let s = 0; s < 12; s += .05) {
      const state = repState(demo, s);
      expect(state.t).toBeGreaterThanOrEqual(0);
      expect(state.t).toBeLessThanOrEqual(1);
    }
    expect(repState(demo, .1).t).toBe(0);
    expect(repState(demo, .35 + 1.5 + .1).t).toBe(1);
    expect(repState(demo, .35 + 1.5 + .3 + 1 + .35 + .1).rep).toBe(1);
  });

  it('has an illustration for every catalog exercise', () => {
    for (const id of Object.keys(exerciseCatalog)) {
      const { container, unmount } = render(<ExerciseMotion id={id}/>);
      expect(container.querySelector('svg.mv-figure'), id).not.toBeNull();
      unmount();
    }
  });
});
