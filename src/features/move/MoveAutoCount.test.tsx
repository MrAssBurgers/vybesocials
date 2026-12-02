import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveAutoCount } from './MoveAutoCount';
import type { PosePoint } from './poseCounting';

const runtime = vi.hoisted(() => ({
  create: vi.fn(), close: vi.fn(), detect: vi.fn(), simd: vi.fn().mockResolvedValue(true),
}));
vi.mock('@mediapipe/tasks-vision', () => ({
  PoseLandmarker: { createFromOptions: runtime.create }, FilesetResolver: { isSimdSupported: runtime.simd },
}));

let track: EventTarget & { stop: ReturnType<typeof vi.fn> };
let stream: MediaStream;
let raf: FrameRequestCallback;
let now: number;
const camera = vi.fn();
const originalDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
const shape = (y: number) => ({ x: 0.5, y, visibility: 0.98 });
function landmarks(bottom: boolean) {
  const pose = Array.from({ length: 33 }, () => ({ ...shape(0.5), visibility: 0 }));
  pose[0] = shape(bottom ? 0.30 : 0.12); pose[11] = shape(bottom ? 0.38 : 0.21);
  pose[23] = { ...shape(bottom ? 0.62 : 0.44), x: bottom ? 0.44 : 0.50 };
  pose[25] = { ...shape(bottom ? 0.67 : 0.64), x: bottom ? 0.62 : 0.50 };
  pose[27] = shape(0.84);
  return pose;
}

beforeEach(() => {
  vi.stubEnv('VITE_MOVE_AUTO_COUNT', 'true');
  now = 100;
  track = Object.assign(new EventTarget(), { stop: vi.fn() });
  stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  camera.mockReset().mockResolvedValue(stream);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: camera } });
  runtime.create.mockReset().mockResolvedValue({ close: runtime.close, detectForVideo: runtime.detect });
  runtime.close.mockClear();
  runtime.detect.mockReset();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { raf = cb; return 1; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks();
  if (originalDevices) Object.defineProperty(navigator, 'mediaDevices', originalDevices);
  else Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('optional squat camera', () => {
  it('stays dormant when disabled or on unsupported movements and waits for an explicit start', () => {
    vi.stubEnv('VITE_MOVE_AUTO_COUNT', '');
    const view = render(<MoveAutoCount exerciseId="bodyweight-squat" onConfirm={vi.fn()} />);
    expect(view.container).toBeEmptyDOMElement();
    vi.stubEnv('VITE_MOVE_AUTO_COUNT', 'true');
    view.rerender(<MoveAutoCount exerciseId="side-plank" onConfirm={vi.fn()} />);
    expect(view.container).toBeEmptyDOMElement();
    view.rerender(<MoveAutoCount exerciseId="bodyweight-squat" onConfirm={vi.fn()} />);
    expect(screen.getByText('Start Auto Count')).toBeVisible();
    expect(runtime.create).not.toHaveBeenCalled(); expect(camera).not.toHaveBeenCalled();
  });

  it('loads local runtime assets and requests only the selected camera, handling permission denial', async () => {
    camera.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
    const confirm = vi.fn();
    render(<MoveAutoCount exerciseId="bodyweight-squat" onConfirm={confirm} />);
    fireEvent.change(screen.getByLabelText('Camera'), { target: { value: 'environment' } });
    fireEvent.click(screen.getByText('Start Auto Count'));
    expect(await screen.findByText(/permission was denied/)).toBeVisible();
    expect(camera).toHaveBeenCalledWith({ audio: false, video: expect.objectContaining({ facingMode: { ideal: 'environment' } }) });
    const [files, options] = runtime.create.mock.calls[0];
    for (const url of [files.wasmLoaderPath, files.wasmBinaryPath, options.baseOptions.modelAssetPath]) {
      expect(new URL(url).origin).toBe(window.location.origin);
    }
    expect(options).toMatchObject({ runningMode: 'VIDEO', numPoses: 2, outputSegmentationMasks: false });
    expect(runtime.close).toHaveBeenCalledOnce(); expect(confirm).not.toHaveBeenCalled();
  });

  it('offers manual entry if the runtime or WebView camera is unavailable', async () => {
    runtime.create.mockRejectedValueOnce(new Error('wasm unavailable'));
    render(<MoveAutoCount exerciseId="bodyweight-squat" onConfirm={vi.fn()} />);
    fireEvent.click(screen.getByText('Start Auto Count'));
    expect(await screen.findByText(/tracker could not load/)).toBeVisible();
    expect(camera).not.toHaveBeenCalled();
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    fireEvent.click(screen.getByText('Start Auto Count'));
    expect(await screen.findByText(/unavailable here/)).toBeVisible();
  });

  it('releases a stream if a permission response arrives after leaving the workout', async () => {
    let grant!: (media: MediaStream) => void;
    camera.mockReturnValueOnce(new Promise<MediaStream>(resolve => { grant = resolve; }));
    const view = render(<MoveAutoCount exerciseId="bodyweight-squat" onConfirm={vi.fn()} />);
    fireEvent.click(screen.getByText('Start Auto Count'));
    await waitFor(() => expect(camera).toHaveBeenCalledOnce());
    view.unmount();
    await act(async () => grant(stream));
    expect(track.stop).toHaveBeenCalledOnce(); expect(runtime.close).toHaveBeenCalledOnce();
  });

  it.each(['mute', 'ended', 'pagehide'])('releases camera and tracking on %s', async event => {
    render(<MoveAutoCount exerciseId="bodyweight-squat" onConfirm={vi.fn()} />);
    fireEvent.click(screen.getByText('Start Auto Count'));
    await screen.findByText(/stand still and tall/i);
    act(() => { (event === 'pagehide' ? window : track).dispatchEvent(new Event(event)); });
    expect(await screen.findByText(/Camera interrupted/)).toBeVisible();
    expect(track.stop).toHaveBeenCalledOnce(); expect(runtime.close).toHaveBeenCalledOnce();
  });

  it('requires user review of a real movement cycle and allows a correction before handoff', async () => {
    const confirm = vi.fn();
    render(<MoveAutoCount exerciseId="bodyweight-squat" onConfirm={confirm} />);
    fireEvent.click(screen.getByText('Start Auto Count'));
    await screen.findByText(/stand still and tall/i);
    const video = screen.getByLabelText('Live squat camera preview');
    for (const [key,value] of Object.entries({ readyState: 3, videoWidth: 640, videoHeight: 640 })) {
      Object.defineProperty(video, key, { configurable: true, value });
    }
    Object.defineProperty(video, 'currentTime', { configurable: true, get: () => now / 1000 });
    let points = landmarks(false);
    runtime.detect.mockImplementation((_video, _ms, callback: (result: { landmarks: PosePoint[][] }) => void) => callback({ landmarks: [points] }));
    function frames(bottom: boolean) {
      points = landmarks(bottom);
      act(() => { for (let i = 0; i < 12; i++) { now += 100; raf(now); } });
    }
    frames(false); frames(true); frames(false);
    expect(screen.getByLabelText('Detected reps')).toHaveTextContent('1 rep');
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Stop camera'));
    expect(track.stop).toHaveBeenCalledOnce();
    const input = screen.getByLabelText('Review counted reps');
    fireEvent.change(input, { target: { value: '0' } });
    expect(screen.getByText('Use count')).toBeDisabled();
    fireEvent.change(input, { target: { value: '2' } });
    fireEvent.click(screen.getByText('Use count'));
    expect(confirm).toHaveBeenCalledWith(2);
    expect(screen.getByText(/choose Log set to save/)).toBeVisible();
  });
});
