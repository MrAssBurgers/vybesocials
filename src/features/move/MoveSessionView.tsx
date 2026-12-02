import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Check, CheckCheck, CircleHelp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MoveRestTimer } from './MoveRestTimer';
import { ExerciseMotion } from './ExerciseMotion';
import { restRemainingMs } from './restTimer';
import {skipMovement} from './moveWorkout';
import { availableSubstitutions, beginSets, exerciseCatalog, finishCardio, finishPartial, logSet, nextAfterRest, setTimer, startCardio, substitute, toggleCardio, type MoveSession } from './moveWorkout';

type Props = { session: MoveSession; change: (session: MoveSession) => void; busy: boolean };
const AutoCount = import.meta.env.VITE_MOVE_AUTO_COUNT === 'true'
  ? lazy(() => import('./MoveAutoCount').then(module => ({ default: module.MoveAutoCount })))
  : null;
export function MoveSessionView({ session, change, busy }: Props) {
  const planned = session.plan[session.exerciseIndex];
  const exercise = exerciseCatalog[planned?.exerciseId];
  const setCount = session.logs.filter(log => log.planIndex === session.exerciseIndex).length;
  const total = session.plan.reduce((n, e) => n + e.sets, 0);
  const [confirmEnd, setConfirmEnd] = useState(false);
  if (!exercise) return <p role="alert">This movement is unavailable. Return to your workout history.</p>;
  const progress = <div className="mv-meter" role="progressbar" aria-label="Planned sets logged" aria-valuenow={session.logs.length} aria-valuemin={0} aria-valuemax={total}><span style={{width: 100 * session.logs.length / Math.max(1,total) + '%'}} /></div>;
  return <div className="mv-flow">
    <div className="mv-panel mv-progress"><div className="mv-line"><strong>Workout {session.routine}</strong><span>{session.logs.length} / {total} sets</span></div>{progress}</div>
    <article className="mv-panel mv-flow mv-active" key={session.phase + planned.exerciseId + setCount}>
      {session.phase === 'warmup' && <>
        <h2>Warmup</h2><p>Start with comfortable movement and a light practice set for your first exercise.</p>
        {session.timer && <MoveRestTimer timer={session.timer} label="Warmup" actionLabel="Begin exercises" onChange={timer => change(setTimer(session,timer))} onNextSet={() => change(beginSets(session))} />}
      </>}
      {session.phase === 'rest' && <>
        <div className="mv-kicker"><CheckCheck aria-hidden/> Set logged</div>
        <h2>Rest before your next set</h2>
        {session.timer && <MoveRestTimer timer={session.timer} onChange={timer => change(setTimer(session,timer))} onNextSet={() => change(nextAfterRest(session))} />}
      </>}
      {session.phase === 'exercise' && <>
        <span className="mv-kicker">Exercise {session.exerciseIndex + 1} of {session.plan.length}</span>
        <h2>{exercise.name}</h2>
        <p>Set {setCount + 1} of {planned.sets} · {planned.target} {exercise.measure}{exercise.perSide ? ' per side' : ''}</p>
        <ExerciseMotion id={planned.exerciseId}/>
        <div className="mv-technique"><strong><CircleHelp aria-hidden/>Technique</strong><ul>{exercise.cues.map(cue => <li key={cue}>{cue}</li>)}</ul></div>
        {planned.suggestion && <p>{planned.suggestion}</p>}
        {planned.suggestedLoad != null && <p>Suggested load: <strong>{planned.suggestedLoad} {session.unit}</strong></p>}
        <SetForm key={session.id + ':' + session.exerciseIndex + ':' + setCount} session={session} busy={busy} change={change}/>
        <Button type="button" variant="ghost" disabled={busy} onClick={()=>change(skipMovement(session))}>Skip this movement</Button>
        {availableSubstitutions(session).length > 0 && <label>Swap this exercise<select aria-label="Swap this exercise" value="" onChange={e => {if (e.target.value) change(substitute(session,e.target.value));}}>
          <option value="">Choose an alternative</option>{availableSubstitutions(session).map(id => <option key={id} value={id}>{exerciseCatalog[id].name}</option>)}
        </select></label>}
      </>}
    </article>
    {confirmEnd ? <div className="mv-panel mv-flow"><h3>Finish this session early?</h3><p>Your logged sets will stay in your history.</p><div className="mv-actions"><Button disabled={busy} onClick={() => change(finishPartial(session))}>Save partial workout</Button><Button variant="outline" onClick={() => setConfirmEnd(false)}>Keep training</Button></div></div> :
      <Button className="mv-finish" variant="ghost" onClick={() => setConfirmEnd(true)}>Finish early</Button>}
  </div>;
}

function SetForm({session, busy, change}: Props) {
  const step = session.plan[session.exerciseIndex];
  const exercise = exerciseCatalog[step.exerciseId];
  const timed = exercise.measure === 'seconds';
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'manual'|'camera'>('manual');
  const [load, setLoad] = useState('');
  const [effort, setEffort] = useState<'easy'|'moderate'|'hard'>('moderate');
  const [pain, setPain] = useState(false);
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const entered = Number(amount);
      if (!Number.isSafeInteger(entered) || entered < 1) throw new Error('Enter the amount you completed.');
      const weight = load === '' ? undefined : Number(load);
      if (weight !== undefined && (!Number.isFinite(weight) || weight < 0)) throw new Error('Check the load you entered.');
      change(logSet(session,{amount:entered,load:weight,unit:session.unit,effort,pain,method}));
    } catch (err) { setError(err instanceof Error ? err.message : 'Check this set.'); }
  }
  return <>{AutoCount && step.exerciseId === 'bodyweight-squat' && <Suspense fallback={null}>
    <AutoCount exerciseId={step.exerciseId} onConfirm={count => {setAmount(String(count)); setMethod('camera');}}/>
  </Suspense>}<form className="mv-flow" onSubmit={submit}>
    {timed && session.timer && <MoveRestTimer label="Hold" actionLabel="Use elapsed time" timer={session.timer} onChange={t => change(setTimer(session,t))} onNextSet={() => {
      const timer = session.timer!;
      const elapsed = Math.floor((timer.durationMs - restRemainingMs(timer,Date.now())) / (exercise.perSide ? 2000 : 1000));
      setAmount(elapsed > 0 ? String(elapsed) : '');
      change(setTimer(session,{state:'paused',durationMs:timer.durationMs,remainingMs:restRemainingMs(timer,Date.now())}));
    }} />}
    <div className="mv-fields">
      <label>{timed ? 'Seconds' : 'Reps'} completed{exercise.perSide ? ' per side' : ''}<input type="number" min="1" step="1" required inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)}/></label>
      {exercise.usesLoad && <label>Load ({session.unit}, optional)<input type="number" min="0" step="any" inputMode="decimal" value={load} onChange={e => setLoad(e.target.value)} /></label>}
      <label>Effort<select value={effort} onChange={e => setEffort(e.target.value as typeof effort)}><option value="easy">Easy</option><option value="moderate">Moderate</option><option value="hard">Hard</option></select></label>
    </div>
    <label className="mv-choice"><input type="checkbox" checked={pain} onChange={e => setPain(e.target.checked)} />I felt pain during this set</label>
    {error && <p role="alert">{error}</p>}
    <Button className="mv-session-submit" type="submit" disabled={busy}><Check aria-hidden />{pain ? 'Log set and stop' : 'Log set'}</Button>
  </form></>;
}

export function MoveSummary({ session, change, busy }: Props) {
  const [minutes,setMinutes] = useState(10);
  return <article className="mv-panel mv-flow mv-summary" data-celebrate={session.status==='completed'}>
    <div className="mv-kicker"><CheckCheck aria-hidden/>{session.status === 'completed' ? 'Workout complete' : 'Partial workout'}</div>
    <h2>Workout {session.routine}</h2><p>{session.logs.length} {session.logs.length === 1 ? 'set' : 'sets'} logged · {new Date(session.startedAt).toLocaleDateString()}{session.provenance === 'imported' ? ' · Imported' : ''}</p>
    <ul className="mv-log">{session.logs.map((log,i) => <li key={i}><span>{exerciseCatalog[log.exerciseId]?.name}</span><strong>{log.amount} {log.measure}{exerciseCatalog[log.exerciseId]?.perSide ? ' / side' : ''}{log.load != null ? ' · ' + log.load + ' ' + log.unit : ''}</strong></li>)}</ul>
    {session.logs.length === 0 && <p>You ended this session before logging a set.</p>}
    {session.provenance === 'imported' && session.cardio && <p>Cardio: {Math.floor(session.cardio.seconds / 60)}m {session.cardio.seconds % 60}s</p>}
    {session.status === 'completed' && session.provenance !== 'imported' && <section className="mv-flow">
      <h3>Optional cardio</h3>
      {session.cardio?.timer ? <MoveRestTimer label="Cardio" actionLabel="Finish cardio" timer={session.cardio.timer} onChange={() => change(toggleCardio(session))} onNextSet={() => change(finishCardio(session))}/> :
        session.cardio ? <p>{Math.floor(session.cardio.seconds / 60)}m {session.cardio.seconds % 60}s logged</p> :
          <div className="mv-actions"><label>Minutes<select value={minutes} onChange={e => setMinutes(Number(e.target.value))}>{[5,10,15,20].map(n => <option key={n}>{n}</option>)}</select></label><Button variant="outline" disabled={busy} onClick={() => change(startCardio(session,minutes))}>Start cardio</Button></div>}
    </section>}
  </article>;
}
