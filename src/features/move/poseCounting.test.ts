import { describe, expect, it } from 'vitest';
import { SquatCounter, type PosePoint, type SquatReading } from './poseCounting';

function legFrame(lowered = false, xOffset = 0) {
  const points: PosePoint[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const joint = (index: number, x: number, y: number) => { points[index] = { x: x + xOffset, y, visibility: 0.98 }; };
  joint(0, 0.49, lowered ? 0.31 : 0.12);
  joint(11, 0.49, lowered ? 0.38 : 0.21);
  joint(23, lowered ? 0.44 : 0.50, lowered ? 0.62 : 0.44);
  joint(25, lowered ? 0.62 : 0.50, lowered ? 0.67 : 0.64);
  joint(27, 0.50, 0.84);
  return points;
}

function capture() {
  const counter = new SquatCounter();
  let t = 100;
  let last: SquatReading = { status: 'calibrating', count: 0 };
  function frames(poses: PosePoint[][], number: number, step = 100) {
    for (let i = 0; i < number; i++) { t += step; last = counter.observe(poses, t, 1); }
    return last;
  }
  return { frames, squat: () => { frames([legFrame(true)], 12); return frames([legFrame()], 12); } };
}

describe('bodyweight squat tracking', () => {
  it('requires an upright calibration followed by a full down-up cycle', () => {
    const video = capture();
    expect(video.frames([legFrame(true)], 12)).toEqual({ count: 0, status: 'calibrating' });
    expect(video.frames([legFrame()], 10)).toEqual({ count: 0, status: 'standing' });
    expect(video.frames([legFrame(true)], 12)).toEqual({ count: 0, status: 'lowered' });
    expect(video.frames([legFrame()], 12)).toEqual({ count: 1, status: 'standing' });
    expect(video.frames([legFrame()], 45).count).toBe(1);
    expect(video.squat().count).toBe(2);
  });

  it('rejects single-frame jitter, partial descents and angle changes without a hip drop', () => {
    const video = capture();
    video.frames([legFrame()], 10);
    for (let i = 0; i < 20; i++) {
      video.frames([legFrame(true)], 1);
      expect(video.frames([legFrame()], 4).count).toBe(0);
    }
    const falseDip = legFrame(true);
    falseDip[23].y = 0.44;
    video.frames([falseDip], 10);
    expect(video.frames([legFrame()], 10).count).toBe(0);
  });

  it('discards an interrupted rep after joint loss, multiple people, position change or a frame gap', () => {
    const hidden = legFrame(true);
    hidden[25].visibility = 0.35;
    for (const reason of ['hidden', 'multiple', 'jump', 'gap'] as const) {
      const video = capture();
      video.frames([legFrame()], 10);
      expect(video.squat().count).toBe(1);
      video.frames([legFrame(true)], 10);
      if (reason === 'hidden') expect(video.frames([hidden], 1).status).toBe('lost');
      if (reason === 'multiple') expect(video.frames([legFrame(true), legFrame()], 1).status).toBe('multiple');
      if (reason === 'jump') expect(video.frames([legFrame(true, 0.22)], 1).status).toBe('position');
      if (reason === 'gap') expect(video.frames([legFrame()], 1, 1500).status).toBe('calibrating');
      expect(video.frames([legFrame()], 10)).toEqual({ count: 1, status: 'standing' });
      expect(video.squat().count).toBe(2);
    }
  });

  it('accepts either visible side, discards a side switch mid-cycle and rejects out-of-frame joints', () => {
    function rightSide(lowered: boolean) {
      const frame = legFrame(lowered);
      for (const id of [11, 23, 25, 27]) {
        frame[id + 1] = { ...frame[id] };
        frame[id].visibility = 0.1;
      }
      return frame;
    }
    const video = capture();
    video.frames([rightSide(false)], 10);
    video.frames([rightSide(true)], 12);
    expect(video.frames([legFrame()], 1).status).toBe('lost');
    video.frames([rightSide(false)], 10);
    video.frames([rightSide(true)], 12);
    expect(video.frames([rightSide(false)], 12).count).toBe(1);
    const clipped = rightSide(true);
    clipped[28].y = 1.1;
    expect(video.frames([clipped], 1).status).toBe('lost');
  });
});
