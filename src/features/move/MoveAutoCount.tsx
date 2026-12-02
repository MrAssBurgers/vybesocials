import { useEffect, useRef, useState } from 'react';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { Button } from '@/components/ui/button';
import { SquatCounter, type SquatReading } from './poseCounting';
import simdLoader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import simdBinary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import legacyLoader from '@mediapipe/tasks-vision/vision_wasm_nosimd_internal.js?url';
import legacyBinary from '@mediapipe/tasks-vision/vision_wasm_nosimd_internal.wasm?url';
import modelAsset from './assets/pose_landmarker_lite.task?url';
import modelLicense from './assets/pose-license.txt?url';
import './move-auto-count.css';

type Props = { exerciseId: string; onConfirm: (count: number) => void };
type Mode = 'idle' | 'running' | 'review';
const messages: Record<SquatReading['status'], string> = {
  calibrating: 'Stand still and tall for calibration.',
  standing: 'Tracking your squat.',
  lowered: 'Return to standing to complete the rep.',
  lost: 'Tracking paused. Show your whole body and stand still to recalibrate.',
  multiple: 'Tracking paused. Keep one person in view and stand still to recalibrate.',
  position: 'Position changed. Stand still to recalibrate.',
};

function sameOriginAsset(path: string) {
  const url = new URL(path, window.location.href);
  if (url.origin !== window.location.origin) throw new Error('Local pose assets are unavailable.');
  return url.href;
}

async function loadTracker() {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const simd = await FilesetResolver.isSimdSupported();
  return PoseLandmarker.createFromOptions({
    wasmLoaderPath: sameOriginAsset(simd ? simdLoader : legacyLoader),
    wasmBinaryPath: sameOriginAsset(simd ? simdBinary : legacyBinary),
  }, {
    baseOptions: { modelAssetPath: sameOriginAsset(modelAsset), delegate: 'CPU' },
    runningMode: 'VIDEO',
    numPoses: 2, // Suspend counting when another person enters the frame.
    minPoseDetectionConfidence: 0.65, minPosePresenceConfidence: 0.65, minTrackingConfidence: 0.65,
    outputSegmentationMasks: false,
  });
}

/** Experimental. Permission and model initialization happen only after the user's start action. */
export function MoveAutoCount({ exerciseId, onConfirm }: Props) {
  if (import.meta.env.VITE_MOVE_AUTO_COUNT !== 'true' || exerciseId !== 'bodyweight-squat') return null;
  return <SquatCamera onConfirm={onConfirm} />;
}

function SquatCamera({ onConfirm }: Pick<Props, 'onConfirm'>) {
  const [mode, setMode] = useState<Mode>('idle');
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [message, setMessage] = useState('');
  const [count, setCount] = useState(0);
  const [correction, setCorrection] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopRef = useRef<(reason?: string) => void>();

  useEffect(() => {
    if (mode !== 'running') return;
    const video = videoRef.current;
    if (!video) return;
    let closed = false;
    let stream: MediaStream | null = null;
    let tracker: PoseLandmarker | null = null;
    let animation = 0;
    let watchdog = 0;
    let lastTime = -1;
    let nextSampleAt = 0;
    let lastFreshFrame = performance.now();
    let confirmedCycles = 0;
    const counter = new SquatCounter();

    function release() {
      if (closed) return;
      closed = true;
      window.clearTimeout(watchdog);
      cancelAnimationFrame(animation);
      for (const track of stream?.getTracks() ?? []) {
        track.removeEventListener('ended', interrupted);
        track.removeEventListener('mute', interrupted);
        track.stop();
      }
      video!.srcObject = null;
      tracker?.close();
      tracker = null;
      if (stopRef.current === stop) stopRef.current = undefined;
    }
    function stop(reason = '') {
      if (closed) return;
      release();
      setMessage(reason);
      setCorrection(String(confirmedCycles));
      setMode(confirmedCycles ? 'review' : 'idle');
    }
    function interrupted() { stop('Camera interrupted. Start again or enter your reps manually.'); }
    function hide() { if (document.hidden) interrupted(); }

    function inspect(now: number) {
      if (closed || !tracker) return;
      if (now - lastFreshFrame > 6000) { interrupted(); return; }
      if (video!.readyState >= 2 && now >= nextSampleAt && video!.currentTime !== lastTime) {
        lastTime = video!.currentTime;
        lastFreshFrame = now;
        try {
          // One synchronous inference at a time. Drop stale frames and leave time for the UI.
          tracker.detectForVideo(video!, now, result => {
            const reading = counter.observe(result.landmarks, now, video!.videoWidth / video!.videoHeight);
            confirmedCycles = reading.count;
            setCount(reading.count);
            setMessage(messages[reading.status]);
          });
        } catch {
          stop('Tracking stopped on this device. You can enter your reps manually.');
          return;
        }
        nextSampleAt = performance.now() + 80;
      }
      animation = requestAnimationFrame(inspect);
    }
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia || typeof WebAssembly === 'undefined' || window.isSecureContext === false) {
        stop('Auto Count is unavailable here. You can enter your reps manually.');
        return;
      }
      try {
        setMessage('Preparing on-device tracking…');
        const loaded = await loadTracker();
        if (closed) { loaded.close(); return; }
        tracker = loaded;
      } catch {
        stop('The on-device tracker could not load. You can enter your reps manually.');
        return;
      }
      try {
        setMessage('Waiting for camera access…');
        const acquired = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 24 } },
        });
        if (closed) { acquired.getTracks().forEach(track => track.stop()); return; }
        stream = acquired;
        for (const track of stream.getVideoTracks()) {
          track.addEventListener('ended', interrupted);
          track.addEventListener('mute', interrupted);
        }
        video!.srcObject = stream;
        await video!.play();
        if (closed) return;
        window.clearTimeout(watchdog);
        lastFreshFrame = performance.now();
        setMessage(messages.calibrating);
        animation = requestAnimationFrame(inspect);
      } catch (error) {
        const denied = error instanceof DOMException && error.name === 'NotAllowedError';
        stop(denied ? 'Camera permission was denied. You can enter your reps manually.' :
          'The camera could not start. You can enter your reps manually.');
      }
    }
    stopRef.current = stop;
    watchdog = window.setTimeout(() => stop('The camera took too long to start. Try again or enter your reps manually.'), 45000);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', interrupted);
    void start();
    return () => {
      release();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', interrupted);
    };
  }, [mode, facing]);

  const correctedCount = Number(correction);
  const canConfirm = Number.isInteger(correctedCount) && correctedCount >= 1 && correctedCount <= 100;
  return <section className="mv-counter" aria-label="Squat Auto Count">
    <h3>Auto Count <small>Experimental</small></h3>
    {mode === 'idle' && <>
      <p>Set your phone to one side so your head, hips, knees and feet stay in view. Camera frames stay on this device. If you are sharing video in a call, pause your call camera before counting or log reps manually.</p>
      <label>Camera<select value={facing} onChange={e => setFacing(e.target.value === 'environment' ? 'environment' : 'user')}>
        <option value="user">Front camera</option><option value="environment">Back camera</option>
      </select></label>
      <Button type="button" variant="outline" onClick={() => { setCount(0); setMessage(''); setMode('running'); }}>Start Auto Count</Button>
    </>}
    {mode === 'running' && <>
      <video ref={videoRef} muted playsInline aria-label="Live squat camera preview" />
      <output aria-label="Detected reps">{count} {count === 1 ? 'rep' : 'reps'}</output>
      <Button type="button" variant="outline" onClick={() => stopRef.current?.()}>Stop camera</Button>
    </>}
    {message && <p role="status">{message}</p>}
    {mode === 'review' && <>
      <label>Review counted reps<input type="number" min="1" max="100" step="1" inputMode="numeric" value={correction} onChange={e => setCorrection(e.target.value)} /></label>
      <div className="mv-actions"><Button type="button" disabled={!canConfirm} onClick={() => {
        onConfirm(correctedCount); setMessage('Count added. Review the set and choose Log set to save it.'); setMode('idle');
      }}>Use count</Button><Button type="button" variant="ghost" onClick={() => { setMode('idle'); setMessage(''); }}>Discard</Button></div>
    </>}
    <a href={modelLicense} target="_blank" rel="noreferrer">Tracking model license</a>
  </section>;
}
