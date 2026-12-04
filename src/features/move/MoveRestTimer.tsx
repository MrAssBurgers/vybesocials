import { useEffect, useReducer, useRef, type ReactNode } from 'react';
import { Minus, Pause, Play, Plus, RotateCcw, SkipForward } from 'lucide-react';
import { useTimerTone } from './MoveAudio';
import { Button } from '@/components/ui/button';
import { restRemainingMs, type RestTimerCheckpoint } from './restTimer';
import './move-rest-timer.css';

export { startRestTimer, type RestTimerCheckpoint } from './restTimer';

type Props = {
  timer: RestTimerCheckpoint;
  onChange: (timer: RestTimerCheckpoint) => void;
  onNextSet: () => void;
  label?: string;
  actionLabel?: string;
  /** Optional preview of what comes after this timer. */
  upNext?: ReactNode;
  /** Why the timer is this long, shown under the dial. */
  note?: ReactNode;
  /** Seconds the minus and plus buttons take off or add. */
  step?: number;
  onAdjust?: (deltaSeconds: number) => void;
  /** Starts the timer over from its full length. */
  onReset?: () => void;
  /** Quick lengths to pick from, in seconds. */
  lengths?: readonly number[];
  onLength?: (seconds: number) => void;
};
const MAX_MS = 10 * 60000;
const MIN_MS = 5000;
const lengthText = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

export function MoveRestTimer({ timer, onChange, onNextSet, label = 'Rest', actionLabel = 'Next set', upNext, note, step = 15, onAdjust, onReset, lengths, onLength }: Props) {
  const [, refresh] = useReducer((tick: number) => tick + 1, 0);
  const remainingMs = restRemainingMs(timer, Date.now());
  const seconds = Math.ceil(remainingMs / 1000);
  const lastSeconds=useRef(seconds);
  const play=useTimerTone();
  useEffect(()=>{
    if(seconds===0 && lastSeconds.current>0 && timer.state==='running' && Date.now()-timer.endsAtMs<1500)play();
    lastSeconds.current=seconds;
  },[seconds,timer,play]);
  const clock = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  const runningLabel = label === 'Rest' ? 'Rest between sets' : label;
  const status = seconds === 0 ? label + ' complete' : timer.state === 'paused' ? label + ' paused' : runningLabel;

  useEffect(() => {
    if (timer.state !== 'running') return;
    let timeout: number;
    function tick() {
      window.clearTimeout(timeout);
      if (document.hidden) return;
      refresh();
      const left = restRemainingMs(timer, Date.now());
      if (left > 0) timeout = window.setTimeout(tick, left % 1000 || 1000);
    }

    tick();
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('pageshow', tick);
    };
  }, [timer]);

  function togglePause() {
    const now = Date.now();
    const left = restRemainingMs(timer, now);
    if (left === 0) {
      refresh();
      return;
    }
    if (timer.state === 'running') {
      onChange({ state: 'paused', durationMs: timer.durationMs, remainingMs: left });
    } else {
      onChange({ state: 'running', durationMs: timer.durationMs, endsAtMs: now + left });
    }
  }

  const share = timer.durationMs ? remainingMs / timer.durationMs : 0;
  const phase = seconds === 0 ? 'done' : timer.state === 'paused' ? 'paused' : seconds <= 5 ? 'final' : 'running';
  return (
    <section className="move-rest" data-phase={phase} aria-label={label + ' timer'}>
      <p className="text-sm font-medium" role="status">{status}</p>
      <div className="move-rest__dial">
        <span className="move-rest__halo" aria-hidden="true" />
        <svg viewBox="0 0 120 120" fill="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="move-rest-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{stopColor:'hsl(var(--primary))'}} />
              <stop offset="1" style={{stopColor:'hsl(var(--accent))'}} />
            </linearGradient>
          </defs>
          <circle className="move-rest__track" cx="60" cy="60" r="52" />
          {/* A soft wider ring for the glow: a blur filter here is drawn as a square layer on Android and leaves a seam. */}
          <circle className="move-rest__glow" cx="60" cy="60" r="52" pathLength="100" stroke="url(#move-rest-grad)"
            strokeDasharray="100" strokeDashoffset={100 * (1 - share)} transform="rotate(-90 60 60)" />
          <circle className="move-rest__arc" cx="60" cy="60" r="52" pathLength="100" stroke="url(#move-rest-grad)"
            strokeDasharray="100" strokeDashoffset={100 * (1 - share)}
            transform="rotate(-90 60 60)" />
        </svg>
        <span className="move-rest__center">
          <span role="timer" aria-label={label + ' remaining'} className="move-rest__time" key={phase === 'final' ? seconds : 'steady'}>{clock}</span>
          <small aria-hidden="true">{phase === 'done' ? 'Ready' : phase === 'paused' ? 'Paused' : label}</small>
        </span>
      </div>
      {note && <p className="move-rest__why">{note}</p>}
      {(onAdjust || onReset) && <div className="move-rest__tune" role="group" aria-label={label + ' length'}>
        {onAdjust && <Button type="button" variant="outline" className="move-rest__ghost" disabled={seconds === 0 || timer.durationMs <= MIN_MS} onClick={() => onAdjust(-step)} aria-label={'Take off ' + step + ' seconds'}>
          <Minus aria-hidden />{step} s
        </Button>}
        {onReset && <Button type="button" variant="outline" className="move-rest__ghost" onClick={onReset} aria-label={'Restart ' + label.toLowerCase() + ' timer'}>
          <RotateCcw aria-hidden />Reset
        </Button>}
        {onAdjust && <Button type="button" variant="outline" className="move-rest__ghost" disabled={timer.durationMs >= MAX_MS} onClick={() => onAdjust(step)} aria-label={'Add ' + step + ' seconds'}>
          <Plus aria-hidden />{step} s
        </Button>}
      </div>}
      {lengths && onLength && <div className="move-rest__lengths" role="group" aria-label={'Set ' + label.toLowerCase() + ' length'}>
        {lengths.map(s => <button key={s} type="button" aria-pressed={timer.durationMs === s * 1000} onClick={() => onLength(s)}>{lengthText(s)}</button>)}
      </div>}
      {upNext && <div className="move-rest__next">{upNext}</div>}
      <div className="move-rest__actions">
        <Button type="button" variant="outline" className="move-rest__ghost" disabled={seconds === 0} onClick={togglePause}>
          {timer.state === 'paused' ? <Play aria-hidden /> : <Pause aria-hidden />}
          {(timer.state === 'paused' ? 'Resume ' : 'Pause ') + label.toLowerCase()}
        </Button>
        <Button type="button" className="move-rest__go" onClick={onNextSet}>{actionLabel}<SkipForward aria-hidden /></Button>
      </div>
    </section>
  );
}
