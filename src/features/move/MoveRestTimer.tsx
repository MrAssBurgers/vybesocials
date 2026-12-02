import { useEffect, useReducer, useRef } from 'react';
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
};

export function MoveRestTimer({ timer, onChange, onNextSet, label = 'Rest', actionLabel = 'Next set' }: Props) {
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

  return (
    <section className="move-rest" aria-label={label + ' timer'}>
      <p className="text-sm font-medium" role="status">{status}</p>
      <div className="move-rest__dial">
        <svg viewBox="0 0 120 120" fill="none" aria-hidden="true" focusable="false">
          <circle className="move-rest__track" cx="60" cy="60" r="54" />
          <circle className="move-rest__arc" cx="60" cy="60" r="54" pathLength="100"
            strokeDasharray="100" strokeDashoffset={100 * (1 - remainingMs / timer.durationMs)}
            transform="rotate(-90 60 60)" />
        </svg>
        <span role="timer" aria-label={label + ' remaining'} className="move-rest__time">{clock}</span>
      </div>
      <div className="move-rest__actions">
        <Button type="button" variant="outline" disabled={seconds === 0} onClick={togglePause}>
          {(timer.state === 'paused' ? 'Resume ' : 'Pause ') + label.toLowerCase()}
        </Button>
        <Button type="button" onClick={onNextSet}>{actionLabel}</Button>
      </div>
    </section>
  );
}
