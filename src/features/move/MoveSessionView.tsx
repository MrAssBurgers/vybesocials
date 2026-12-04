import { lazy, Suspense, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { ArrowRight, Check, CheckCheck, ChevronDown, Clock, Dumbbell, Flag, History, Minus, Plus, Repeat2, SkipForward, Sparkles, Target, Timer, Trophy, TrendingDown, TrendingUp, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MoveRestTimer } from './MoveRestTimer';
import { ExerciseMotion, Figure } from './ExerciseMotion';
import { demos } from './exerciseDemos';
import { buildRecap, type Trend } from './moveRecap';
import { restRemainingMs } from './restTimer';
import { adjustTimer, resetTimer, restAfter, setTimerLength, skipMovement } from './moveWorkout';
import { readRestAdjust, saveRestAdjust } from './restPrefs';
import { dumbbellPairs, loadText, setPlan, type SetPlan } from './moveProgression';
import { canUndoLastSet, describeSets, previousPerformance, undoLastSet, type PreviousPerformance } from './moveHistory';
import { availableSubstitutions, beginSets, exerciseCatalog, finishCardio, finishPartial, logSet, nextAfterRest, setTimer, startCardio, substitute, toggleCardio, type MoveEffort, type MoveSession } from './moveWorkout';

type Props = { session: MoveSession; change: (session: MoveSession) => void; busy: boolean; history?: MoveSession[]; youth?: boolean; restAdjust?: Readonly<Record<string, number>> };
const AutoCount = import.meta.env.VITE_MOVE_AUTO_COUNT === 'true'
  ? lazy(() => import('./MoveAutoCount').then(module => ({ default: module.MoveAutoCount })))
  : null;

const restLines = ['Breathe. Shake it out.', 'Sip some water.', 'Reset your grip and posture.', 'Easy breaths. You earned this one.'];
const restLengths = [30, 60, 90, 120, 180, 240] as const;

/** The exercise the current rest is for: the next set of this one, or the first set of the next. */
function restingFor(session: MoveSession): string | null {
  const last = session.logs.at(-1);
  if (!last) return null;
  const done = session.logs.filter(log => log.planIndex === last.planIndex).length;
  return session.plan[done < session.plan[last.planIndex].sets ? last.planIndex : last.planIndex + 1]?.exerciseId ?? null;
}

/** One pill per planned set, grouped by movement, so progress reads at a glance between sets. */
function SetTrack({ session }: { session: MoveSession }) {
  const total = session.plan.reduce((n, e) => n + e.sets, 0);
  const skipped = new Set((session.skipped ?? []).map(s => s.planIndex));
  return <div className="mv-track-wrap">
    <div className="mv-line"><strong>Workout {session.routine}</strong><span className="mv-count">{session.logs.length} / {total} sets</span></div>
    <div className="mv-settrack" role="progressbar" aria-label="Planned sets logged" aria-valuenow={session.logs.length} aria-valuemin={0} aria-valuemax={total}>
      {session.plan.map((step, index) => {
        const done = session.logs.filter(log => log.planIndex === index).length;
        return <span key={index} className="mv-settrack__group" data-current={index === session.exerciseIndex || undefined} data-skipped={skipped.has(index) || undefined}>
          {Array.from({ length: step.sets }, (_, set) => <i key={set} data-done={set < done || undefined}
            data-live={index === session.exerciseIndex && set === done && session.phase === 'exercise' || undefined} />)}
        </span>;
      })}
    </div>
  </div>;
}

function UpNext({ session }: { session: MoveSession }) {
  const index = session.exerciseIndex;
  const step = session.plan[index];
  const done = session.logs.filter(log => log.planIndex === index).length;
  const nextIndex = done >= step.sets ? index + 1 : index;
  const next = session.plan[nextIndex];
  if (!next) return null;
  const ex = exerciseCatalog[next.exerciseId];
  const set = nextIndex === index ? done + 1 : 1;
  return <p className="mv-upnext"><span>Up next</span><strong>{ex.name}</strong>
    <small>Set {set} of {next.sets} · {(() => { const p = setPlan(next, set - 1, session.unit); return (p.load != null ? loadText(next.exerciseId, p.load, session.unit) + ' × ' : '') + p.target; })()} {ex.measure}{ex.perSide ? ' per side' : ''}</small></p>;
}

const setLabel = (p: SetPlan, number: number, first: boolean) => p.ramp ? (p.top ? 'Top set' : 'Build-up set ' + number) : first ? 'Today' : 'This set';

/** The light-to-heavy sets for this exercise, with the current one marked. Finished sets show what you did. */
function RampLine({ session }: { session: MoveSession }) {
  const plan = session.plan[session.exerciseIndex], unit = session.unit, exerciseId = plan.exerciseId;
  const done = session.logs.filter(log => log.planIndex === session.exerciseIndex);
  const current = done.length;
  const sets = Array.from({ length: plan.sets }, (_, i) => setPlan(plan, i, unit));
  if (!sets[0].ramp) return null;
  const measure = exerciseCatalog[exerciseId]?.measure ?? 'reps';
  return <ol className="mv-ramp" aria-label="Light to heavy sets">{sets.map((p, i) => {
    const log = done[i];
    const amount = log ? log.amount : p.target, load = log ? (log.load != null && log.unit === unit ? log.load : null) : p.load;
    return <li key={i} data-current={i === current || undefined} data-done={i < current || undefined}>
      <b>{amount} {measure}</b><span>{load != null ? loadText(exerciseId, load, unit) : i === 0 ? 'light' : 'heavier'}</span></li>;
  })}</ol>;
}

const gearNames: Record<string, string> = { dumbbells: 'dumbbells', bench: 'a bench', 'leg-press': 'a leg press machine', 'lat-pulldown': 'a cable machine' };
const gearText = (id: string) => {
  const ex = exerciseCatalog[id];
  if (!ex.equipment.length) return 'No equipment';
  const text = ex.equipment.map(g => gearNames[g] ?? g).join(' and ');
  return 'Needs ' + text;
};

/** Alternatives for the current exercise, each with how it moves and what it needs. */
function SwapPanel({ session, change, busy, swaps, onClose }: { session: MoveSession; change: Props['change']; busy: boolean; swaps: string[]; onClose: () => void }) {
  const current = exerciseCatalog[session.plan[session.exerciseIndex].exerciseId];
  return <section id="mv-swap-panel" className="mv-swapsheet" aria-labelledby="mv-swap-title">
    <div className="mv-swapsheet__head">
      <div><h3 id="mv-swap-title">Change exercise</h3><p className="mv-soft">Instead of {current.name}. Your sets and progress carry over to the new move.</p></div>
      <button type="button" className="mv-swapsheet__close" aria-label="Close" onClick={onClose}><X aria-hidden/></button>
    </div>
    <ul>{swaps.map(id => { const ex = exerciseCatalog[id], demo = demos[id]; return <li key={id}>
      <span className="mv-swapsheet__fig" aria-hidden="true">{demo && <Figure demo={demo} t={.6} compact/>}</span>
      <span className="mv-swapsheet__text"><b>{ex.name}</b><small>{gearText(id)}{ex.measure === 'seconds' ? ', timed hold' : ex.usesLoad ? ', add weight' : ', bodyweight'}</small><small className="mv-soft">{ex.cues[0]}</small></span>
      <Button type="button" size="sm" disabled={busy} onClick={() => { change(substitute(session, id)); onClose(); }} aria-label={'Use ' + ex.name}>Use this</Button>
    </li>; })}</ul>
  </section>;
}

function UndoSet({ session, change, busy }: Props) {
  if (!canUndoLastSet(session)) return null;
  const last = session.logs.at(-1)!;
  return <Button type="button" variant="ghost" className="mv-undo" disabled={busy} onClick={() => change(undoLastSet(session))}>
    <Undo2 aria-hidden/>Undo last set · {exerciseCatalog[last.exerciseId]?.name} {last.amount}{last.measure === 'seconds' ? 's' : ''}</Button>;
}

export function MoveSessionView({ session, change, busy, history = [], youth }: Props) {
  const planned = session.plan[session.exerciseIndex];
  const exercise = exerciseCatalog[planned?.exerciseId];
  const setCount = session.logs.filter(log => log.planIndex === session.exerciseIndex).length;
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [restPrefs, setRestPrefs] = useState(readRestAdjust);
  const [swapOpen, setSwapOpen] = useState(false);
  if (!exercise) return <p role="alert">This movement is unavailable. Return to your workout history.</p>;
  const lastLog = session.logs.at(-1);
  const swaps = availableSubstitutions(session);
  const previous = previousPerformance(history, planned.exerciseId, session.id);
  const current = setPlan(planned, setCount, session.unit);
  return <div className="mv-flow mv-session" data-phase={session.phase}>
    <SetTrack session={session} />
    <article className="mv-panel mv-flow mv-active mv-stage" key={session.phase + planned.exerciseId + setCount}>
      {session.phase === 'warmup' && <>
        <div className="mv-kicker"><Sparkles aria-hidden/>Step 1 · Wake up</div>
        <h2>Warmup</h2><p>Start with comfortable movement and a light practice set for your first exercise.</p>
        <ul className="mv-warm-list" aria-label="Warmup ideas"><li>Easy marching or walking</li><li>Arm circles both ways</li><li>A few slow bodyweight squats</li></ul>
        {session.timer && <MoveRestTimer timer={session.timer} label="Warmup" actionLabel="Begin exercises" step={30}
          onAdjust={d => change(adjustTimer(session, d * 1000))} onReset={() => change(resetTimer(session))}
          onChange={timer => change(setTimer(session,timer))} onNextSet={() => change(beginSets(session))} />}
      </>}
      {session.phase === 'rest' && <>
        <div className="mv-logged-burst" aria-hidden="true"><span><Check/></span>{Array.from({length:8},(_,i)=><i key={i} style={{'--i':i} as CSSProperties}/>)}</div>
        <div className="mv-kicker mv-kicker--center"><CheckCheck aria-hidden/> Set logged{lastLog ? ' · ' + lastLog.amount + ' ' + lastLog.measure : ''}</div>
        <h2 className="mv-center">Rest before your next set</h2>
        {lastLog && lastLog.planIndex === session.exerciseIndex && setCount < planned.sets ? <>
          {(() => { const p = setPlan(planned, setCount, session.unit); return p.load != null && <p className="mv-today-target"><TrendingUp aria-hidden/><span>{p.top && p.ramp ? 'Next: top set' : 'Next set'}</span><strong>{loadText(planned.exerciseId, p.load, session.unit)} × {p.target}</strong></p>; })()}
          <RampLine session={session}/>
          {planned.suggestion && <p className="mv-note mv-note--coach">{planned.suggestion}</p>}
        </> : <p className="mv-center mv-soft">{restLines[session.logs.length % restLines.length]}</p>}
        {session.timer && (() => {
          const forId = restingFor(session);
          const mine = forId ? restPrefs[forId] ?? 0 : 0;
          const plan = restAfter(session, restPrefs), base = restAfter(session);
          const keep = (seconds: number) => { if (forId) setRestPrefs(saveRestAdjust(forId, seconds)); };
          return <MoveRestTimer timer={session.timer} upNext={<UpNext session={session}/>}
            note={plan && <>{plan.why}{mine !== 0 && forId && base && <> <button type="button" className="mv-linkbtn" onClick={() => { keep(0); change(setTimerLength(session, base.seconds)); }}>Use VYBE’s time ({Math.floor(base.seconds / 60)}:{String(base.seconds % 60).padStart(2, '0')})</button></>}</>}
            onAdjust={d => { change(adjustTimer(session, d * 1000)); keep(mine + d); }}
            onReset={() => change(resetTimer(session))}
            lengths={restLengths} onLength={seconds => { change(setTimerLength(session, seconds)); if (base) keep(seconds - base.seconds); }}
            onChange={timer => change(setTimer(session,timer))} onNextSet={() => change(nextAfterRest(session))} />;
        })()}
        <UndoSet session={session} change={change} busy={busy}/>
      </>}
      {session.phase === 'exercise' && <>
        <div className="mv-stage__head">
          <span className="mv-kicker">Exercise {session.exerciseIndex + 1} of {session.plan.length}</span>
          <h2>{exercise.name}</h2>
          <div className="mv-target">
            <span className="mv-pill mv-pill--brand"><Target aria-hidden/>{current.target} {exercise.measure}{exercise.perSide ? ' per side' : ''}</span>
            <span className="mv-pill">Set {setCount + 1} of {planned.sets}</span>
            <span className="mv-dots" aria-hidden="true">{Array.from({length:planned.sets},(_,i)=><i key={i} data-done={i < setCount || undefined} data-live={i === setCount || undefined}/>)}</span>
          </div>
        </div>
        <ExerciseMotion id={planned.exerciseId}/>
        {exercise.perSide && <p className="mv-note">{exercise.measure === 'seconds' ? 'Hold each side. Record the seconds for one side.' : 'Work both sides. Record the reps you finish on each side.'}</p>}
        <details className="mv-technique" open={setCount === 0}>
          <summary><span>How to do it</span><ChevronDown aria-hidden/></summary>
          <ol>{exercise.cues.map(cue => <li key={cue}>{cue}</li>)}</ol>
        </details>
        {planned.suggestion && <p className="mv-note mv-note--coach">{planned.suggestion}</p>}
        {current.load != null && <p className="mv-today-target"><TrendingUp aria-hidden/><span>{setLabel(current, setCount + 1, setCount === 0)}</span><strong>{loadText(planned.exerciseId, current.load, session.unit)} × {current.target}</strong></p>}
        <RampLine session={session}/>
        {previous && <p className="mv-previous"><History aria-hidden/><span>Last time ({new Date(previous.at).toLocaleDateString(undefined,{month:'short',day:'numeric'})})</span><strong>{describeSets(previous)}</strong></p>}
        {planned.adjusted?.set === setCount && (() => { const was = setPlan({ ...planned, adjusted: undefined }, setCount, session.unit).target;
          return was !== current.target && <p className="mv-note" role="status">{current.target > was ? 'Up' : 'Down'} from {was} to {current.target} {exercise.measure} after your last set.</p>; })()}
        <SetForm key={session.id + ':' + session.exerciseIndex + ':' + setCount} session={session} busy={busy} change={change} previous={previous} youth={youth} restAdjust={restPrefs}/>
        <div className="mv-side-actions">
          {swaps.length > 0 && <Button type="button" variant="outline" className="mv-swap-btn" aria-expanded={swapOpen} aria-controls="mv-swap-panel" onClick={() => setSwapOpen(o => !o)}>
            <Repeat2 aria-hidden/>Change exercise</Button>}
          <Button type="button" variant="ghost" disabled={busy} onClick={()=>change(skipMovement(session))}><SkipForward aria-hidden/>Skip this movement</Button>
          <UndoSet session={session} change={change} busy={busy}/>
        </div>
        {swapOpen && swaps.length > 0 && <SwapPanel session={session} change={change} busy={busy} swaps={swaps} onClose={() => setSwapOpen(false)}/>}
      </>}
    </article>
    {confirmEnd ? <div className="mv-panel mv-flow mv-confirm" role="group" aria-label="Finish early"><h3>Finish this session early?</h3><p>Your logged sets will stay in your history.</p><div className="mv-actions"><Button disabled={busy} onClick={() => change(finishPartial(session))}>Save partial workout</Button><Button variant="outline" onClick={() => setConfirmEnd(false)}>Keep training</Button></div></div> :
      <Button className="mv-finish" variant="ghost" onClick={() => setConfirmEnd(true)}><Flag aria-hidden/>Finish early</Button>}
  </div>;
}

const efforts: { value: MoveEffort; label: string; hint: string }[] = [
  { value: 'easy', label: 'Easy', hint: 'Plenty left' },
  { value: 'moderate', label: 'Moderate', hint: 'A couple left' },
  { value: 'hard', label: 'Hard', hint: 'Near my limit' },
];

function SetForm({session, busy, change, previous, youth, restAdjust}: Props & { previous?: PreviousPerformance | null }) {
  const step = session.plan[session.exerciseIndex];
  const exercise = exerciseCatalog[step.exerciseId];
  const timed = exercise.measure === 'seconds';
  const max = timed ? 600 : 100;
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'manual'|'camera'>('manual');
  // Start from the weight VYBE set for this set (from your last set, or your history), else this workout's last weight.
  const earlier = session.logs.filter(log => log.planIndex === session.exerciseIndex && log.load != null).at(-1);
  const now = setPlan(step, session.logs.filter(log => log.planIndex === session.exerciseIndex).length, session.unit);
  const [load, setLoad] = useState(exercise.usesLoad ? now.load != null ? String(now.load) : earlier?.load != null ? String(earlier.load) : '' : '');
  const setNumber = session.logs.filter(log => log.planIndex === session.exerciseIndex).length;
  const lastMatch = previous?.sets[Math.min(setNumber, (previous?.sets.length ?? 1) - 1)];
  const sameUnit = lastMatch && (lastMatch.load == null || lastMatch.unit === session.unit);
  // Build-up sets should feel easy; the top set is where the effort goes.
  const [effort, setEffort] = useState<MoveEffort>(now.ramp && !now.top ? 'easy' : 'moderate');
  const [pain, setPain] = useState(false);
  const [error, setError] = useState('');
  const bump = (delta: number) => {
    const current = Number(amount);
    const base = amount === '' || !Number.isFinite(current) ? now.target - (delta > 0 ? delta : 0) : current;
    setAmount(String(Math.min(max, Math.max(1, base + delta))));
    setMethod('manual');
  };
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const entered = Number(amount);
      if (!Number.isSafeInteger(entered) || entered < 1) throw new Error('Enter the amount you completed.');
      const weight = load === '' ? undefined : Number(load);
      if (weight !== undefined && (!Number.isFinite(weight) || weight < 0)) throw new Error('Check the load you entered.');
      change(logSet(session,{amount:entered,load:weight,unit:session.unit,effort,pain,method,youth,restAdjust}));
    } catch (err) { setError(err instanceof Error ? err.message : 'Check this set.'); }
  }
  const label = (timed ? 'Seconds' : 'Reps') + ' completed' + (exercise.perSide ? ' per side' : '');
  return <>{AutoCount && step.exerciseId === 'bodyweight-squat' && <Suspense fallback={null}>
    <AutoCount exerciseId={step.exerciseId} onConfirm={count => {setAmount(String(count)); setMethod('camera');}}/>
  </Suspense>}<form className="mv-flow mv-setform" onSubmit={submit}>
    {timed && session.timer && <MoveRestTimer label="Hold" actionLabel="Use elapsed time" timer={session.timer} step={5}
      onAdjust={d => change(adjustTimer(session, d * 1000))} onReset={() => change(resetTimer(session))}
      onChange={t => change(setTimer(session,t))} onNextSet={() => {
      const timer = session.timer!;
      const elapsed = Math.floor((timer.durationMs - restRemainingMs(timer,Date.now())) / (exercise.perSide ? 2000 : 1000));
      setAmount(elapsed > 0 ? String(elapsed) : '');
      change(setTimer(session,{state:'paused',durationMs:timer.durationMs,remainingMs:restRemainingMs(timer,Date.now())}));
    }} />}
    <div className="mv-stepper">
      <label htmlFor={'mv-amount-' + session.id}>{label}</label>
      <div className="mv-stepper__row">
        <button type="button" className="mv-stepper__btn" aria-label={'One fewer ' + exercise.measure.replace(/s$/, '')} disabled={busy} onClick={() => bump(-1)}><Minus aria-hidden/></button>
        <input id={'mv-amount-' + session.id} className="mv-stepper__value" type="number" min="1" max={max} step="1" required inputMode="numeric"
          placeholder={String(now.target)} value={amount} onChange={e => {setAmount(e.target.value); setMethod('manual');}}/>
        <button type="button" className="mv-stepper__btn" aria-label={'One more ' + exercise.measure.replace(/s$/, '')} disabled={busy} onClick={() => bump(1)}><Plus aria-hidden/></button>
      </div>
      {amount !== String(now.target) && <button type="button" className="mv-hit" onClick={() => {setAmount(String(now.target)); setMethod('manual');}}>
        <Target aria-hidden/>I hit the target · {now.target}</button>}
      {lastMatch && sameUnit && <button type="button" className="mv-hit" onClick={() => {setAmount(String(Math.min(max, lastMatch.amount))); if (lastMatch.load != null && exercise.usesLoad) setLoad(String(lastMatch.load)); setMethod('manual');}}>
        <History aria-hidden/>Same as last time · {lastMatch.amount}{lastMatch.load != null && exercise.usesLoad ? ' × ' + lastMatch.load + ' ' + lastMatch.unit : ''}</button>}
      {method === 'camera' && <small className="mv-soft">Counted with Auto Count. Adjust it if it looks off.</small>}
    </div>
    {exercise.usesLoad && <label className="mv-load">{(dumbbellPairs.has(step.exerciseId) ? 'Weight, both dumbbells (' : step.suggestedLoad != null ? 'Weight (' : 'Load (') + session.unit + (step.suggestedLoad != null || dumbbellPairs.has(step.exerciseId) ? ')' : ', optional)')}<input type="number" min="0" step="any" inputMode="decimal" value={load} onChange={e => setLoad(e.target.value)} />{dumbbellPairs.has(step.exerciseId) && Number(load) > 0 && <small className="mv-soft">{Math.round(Number(load) / 2 * 100) / 100} {session.unit} in each hand</small>}</label>}
    <fieldset className="mv-effort"><legend>Effort</legend><div className="mv-effort__row">
      {efforts.map(e => <label key={e.value} data-effort={e.value} className="mv-effort__card">
        <input type="radio" name={'effort-' + session.id} value={e.value} checked={effort === e.value} onChange={() => setEffort(e.value)}/>
        <span className="mv-effort__bar" aria-hidden="true"><i/><i/><i/></span><b>{e.label}</b><small>{e.hint}</small>
      </label>)}
    </div></fieldset>
    <label className="mv-choice mv-pain" data-on={pain || undefined}><input type="checkbox" checked={pain} onChange={e => setPain(e.target.checked)} />I felt pain during this set</label>
    {pain && <p className="mv-note mv-note--warn">We will save this set and end the session. If pain continues, check in with a doctor or physio.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="mv-dock"><Button className="mv-session-submit" type="submit" disabled={busy}><Check aria-hidden />{pain ? 'Log set and stop' : 'Log set'}</Button></div>
  </form></>;
}

function useCountUp(target: number, run: boolean) {
  const [value, setValue] = useState(run ? 0 : target);
  useEffect(() => {
    if (!run) { setValue(target); return; }
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 900);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, run]);
  return value;
}

function Stat({ value, label, animate, icon, format = String }: { value: number; label: string; animate: boolean; icon: React.ReactNode; format?: (n: number) => string }) {
  const shown = useCountUp(value, animate);
  return <div className="mv-stat">{icon}<b>{format(shown)}</b><span>{label}</span></div>;
}

const trendIcon = (trend: Trend) => trend === 'up' ? <TrendingUp aria-hidden/> : trend === 'down' ? <TrendingDown aria-hidden/> : trend === 'same' ? <Minus aria-hidden/> : <Sparkles aria-hidden/>;
const feelings: { key: MoveEffort; label: string }[] = [{ key: 'easy', label: 'Easy' }, { key: 'moderate', label: 'Moderate' }, { key: 'hard', label: 'Hard' }];

export function MoveSummary({ session, change, busy, history = [], youth = true }: Props) {
  const [minutes,setMinutes] = useState(10);
  const complete = session.status === 'completed';
  const [fresh] = useState(() => complete && Date.now() - session.updatedAt < 60000);
  const reduce = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion'));
  const animate = fresh && !reduce;
  const recap = buildRecap(session, history, { youth });
  const unit = session.unit;
  const number = (n: number) => n.toLocaleString();
  const date = new Date(session.startedAt).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  return <article className="mv-panel mv-flow mv-summary mv-recap" data-celebrate={complete} data-fresh={fresh || undefined}>
    {complete && <div className="mv-confetti" aria-hidden="true">{Array.from({length:18},(_,i)=><i key={i} style={{'--i':i} as CSSProperties}/>)}</div>}
    <header className="mv-recap__hero">
      <div className="mv-medal" aria-hidden="true">{complete ? (recap.bests.length ? <Trophy/> : <CheckCheck/>) : <Flag/>}</div>
      <div className="mv-kicker mv-kicker--center">{complete ? 'Workout ' + session.routine + ' complete' : 'Partial workout'}</div>
      <h2 className="mv-center">{recap.headline}</h2>
      <p className="mv-center mv-soft">{date}{session.logs.length ? ', ' + recap.minutes + ' min' : ''}{session.provenance === 'imported' ? ', imported' : ''}</p>
    </header>
    {session.logs.length > 0 && <>
      <div className="mv-stats">
        <Stat icon={<Clock aria-hidden/>} value={recap.minutes} label="minutes" animate={animate}/>
        <Stat icon={<Check aria-hidden/>} value={recap.sets} label={'of ' + recap.plannedSets + ' sets'} animate={animate}/>
        {recap.volume > 0 ? <Stat icon={<Dumbbell aria-hidden/>} value={recap.volume} label={unit + ' lifted'} animate={animate} format={number}/>
          : recap.reps > 0 ? <Stat icon={<Repeat2 aria-hidden/>} value={recap.reps} label="total reps" animate={animate}/>
          : <Stat icon={<Timer aria-hidden/>} value={recap.holdSeconds} label="seconds held" animate={animate}/>}
      </div>
      {recap.volumeChange != null && <p className="mv-recap__delta" data-trend={recap.volumeChange > 0 ? 'up' : recap.volumeChange < 0 ? 'down' : 'same'}>
        {recap.volumeChange > 0 ? <TrendingUp aria-hidden/> : recap.volumeChange < 0 ? <TrendingDown aria-hidden/> : <Minus aria-hidden/>}
        {recap.volumeChange === 0 ? 'Same weight moved as your last Workout ' + session.routine : Math.abs(recap.volumeChange) + '% ' + (recap.volumeChange > 0 ? 'more' : 'less') + ' weight moved than your last Workout ' + session.routine}
      </p>}
      <section className="mv-recap__feel" aria-label="How your sets felt">
        <h3>How it felt</h3>
        <div className="mv-recap__bar" aria-hidden="true">{feelings.map(f => recap.efforts[f.key] > 0 && <i key={f.key} data-effort={f.key} style={{ flexGrow: recap.efforts[f.key] }}/>)}</div>
        <ul>{feelings.map(f => <li key={f.key} data-effort={f.key}><i aria-hidden/>{f.label}<b>{recap.efforts[f.key]}</b></li>)}</ul>
      </section>
      {recap.bests.length > 0 && <section className="mv-recap__bests" aria-label="New personal bests">
        <h3><Trophy aria-hidden/>New personal bests</h3>
        <ul>{recap.bests.map(b => <li key={b.exerciseId}><b>{exerciseCatalog[b.exerciseId]?.name}</b><span>{b.text}</span></li>)}</ul>
      </section>}
      <section aria-label="Exercises">
        <h3 className="mv-recap__title">Your sets</h3>
        <ol className="mv-recap__list">{recap.exercises.map(e => { const ex = exerciseCatalog[e.exerciseId]; return <li key={e.exerciseId} className="mv-recap__ex">
          <div className="mv-recap__exhead"><b>{e.name}</b>{e.best && <span className="mv-recap__pr"><Trophy aria-hidden/>Best</span>}</div>
          <span className="mv-log__sets">{e.logs.map((log, i) => <strong key={i} data-effort={log.effort}>{log.load != null && log.load > 0 ? loadText(e.exerciseId, log.load, log.unit) + ' × ' : ''}{log.amount}{log.measure === 'seconds' ? ' s' : ''}{ex?.perSide ? ' each side' : ''}</strong>)}</span>
          <p className="mv-recap__vs" data-trend={e.trend}>{trendIcon(e.trend)}{e.vsLast}</p>
          {e.next && <p className="mv-recap__next"><Target aria-hidden/><span>Next time</span><strong>{e.next.label}</strong></p>}
        </li>; })}</ol>
      </section>
      {complete && session.provenance !== 'imported' && <p className="mv-recap__up"><ArrowRight aria-hidden/><span>Next up: <b>Workout {recap.nextRoutine}</b>{recap.efforts.hard > 0 ? '. Some sets were hard, so give those muscles a day to recover.' : '.'}</span></p>}
    </>}
    {session.logs.length === 0 && <p>You ended this session before logging a set.</p>}
    {session.provenance === 'imported' && session.cardio && <p>Cardio: {Math.floor(session.cardio.seconds / 60)}m {session.cardio.seconds % 60}s</p>}
    {complete && session.provenance !== 'imported' && <section className="mv-flow mv-cardio">
      <h3>Optional cardio</h3>
      {session.cardio?.timer ? <MoveRestTimer label="Cardio" actionLabel="Finish cardio" timer={session.cardio.timer} onChange={() => change(toggleCardio(session))} onNextSet={() => change(finishCardio(session))}/> :
        session.cardio ? <p>{Math.floor(session.cardio.seconds / 60)}m {session.cardio.seconds % 60}s logged</p> :
          <div className="mv-actions"><div className="mv-seg" role="radiogroup" aria-label="Cardio minutes">{[5,10,15,20].map(n => <label key={n}><input type="radio" name={'cardio-' + session.id} checked={minutes === n} onChange={() => setMinutes(n)}/>{n} min</label>)}</div>
            <Button variant="outline" disabled={busy} onClick={() => change(startCardio(session,minutes))}>Start cardio</Button></div>}
    </section>}
  </article>;
}
