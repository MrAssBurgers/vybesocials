import { ArrowDown, ArrowUp, Equal, TrendingUp } from 'lucide-react';
import { exerciseCatalog, moveRoutines, type MoveRoutine, type MoveSession, type MoveUnit } from './moveWorkout';
import { prescribe, type Prescription } from './moveProgression';
import type { SavedPlanWorkouts } from './movePlanEngine';

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const amount = (p: Prescription) => p.target + (exerciseCatalog[p.exerciseId]?.measure === 'seconds' ? ' s' : ' reps');
export const targetText = (p: Prescription) => p.load != null ? fmt(p.load) + ' ' + p.unit + ' × ' + p.target : amount(p);
const changeText = (p: Prescription) => p.delta == null || p.delta === 0 ? 'Same' :
  (p.delta > 0 ? '+' : '−') + fmt(Math.abs(p.delta)) + (p.load != null ? ' ' + p.unit : exerciseCatalog[p.exerciseId]?.measure === 'seconds' ? ' s' : '');

function ChangeIcon({ p }: { p: Prescription }) {
  if (p.change === 'up' || p.change === 'reps-up') return <ArrowUp aria-hidden/>;
  if (p.change === 'down' || p.change === 'deload') return <ArrowDown aria-hidden/>;
  return <Equal aria-hidden/>;
}

/** One-line next target under an exercise name, for example "↑ 200 lb × 5". Hidden until there is history. */
export function NextTarget({ entries, id, target, unit, youth }: { entries: MoveSession[]; id: string; target?: number; unit: MoveUnit; youth: boolean }) {
  const ex = exerciseCatalog[id];
  if (!ex) return null;
  const p = prescribe(entries, id, { target: target ?? ex.target, unit, youth });
  if (p.change === 'start') return null;
  return <small className="mv-next" data-change={p.change}><ChangeIcon p={p}/>{targetText(p)}</small>;
}

/** Train tab card: what VYBE wants you to lift next, per exercise, and why. */
export function MoveNextTargets({ entries, plan, youth, onAddBirthday }: { entries: MoveSession[]; plan: SavedPlanWorkouts | null; youth: boolean; onAddBirthday?: () => void }) {
  const unit: MoveUnit = entries.find(s => s.logs.length)?.unit ?? 'lb';
  const rows: { routine: MoveRoutine; id: string; target?: number }[] = [];
  for (const routine of ['A', 'B'] as const) {
    const list = plan?.workouts[routine]?.custom.map(e => ({ id: e.exerciseId, target: e.target })) ?? moveRoutines[routine].map(id => ({ id, target: undefined }));
    for (const item of list) if (!rows.some(r => r.id === item.id)) rows.push({ routine, ...item });
  }
  // Also include anything you logged that is not in the current plan, such as a swap.
  for (const s of entries) for (const l of s.logs) if (exerciseCatalog[l.exerciseId] && !rows.some(r => r.id === l.exerciseId)) rows.push({ routine: s.routine, id: l.exerciseId });
  const items = rows.map(r => ({ ...r, p: prescribe(entries, r.id, { target: r.target ?? exerciseCatalog[r.id].target, unit, youth }) }));
  const learned = items.filter(i => i.p.change !== 'start');
  return <section className="mv-panel mv-flow mv-nexttargets" aria-labelledby="mv-next-title">
    <div className="mv-line"><h2 id="mv-next-title">Your next targets</h2><TrendingUp aria-hidden/></div>
    {learned.length === 0 ? <p className="mv-soft">Log a workout with your weights and how each set felt. VYBE then sets your next weight or reps for every exercise.</p> : <>
      <p className="mv-soft mv-small">Built from your last sets: weight goes up when you hit every rep with reps to spare, holds when it was hard, and drops after a miss or pain.{youth && !onAddBirthday ? ' Increases stay smaller for members under 18.' : ''}</p>
      <ul className="mv-nexttargets__list">{learned.map(({ id, p }) => <li key={id} data-change={p.change}>
        <div className="mv-nexttargets__head"><b>{exerciseCatalog[id].name}</b><span className="mv-next" data-change={p.change}><ChangeIcon p={p}/>{changeText(p)}</span></div>
        <strong className="mv-nexttargets__target">{targetText(p)}</strong>
        <small>{p.reason}</small></li>)}</ul></>}
    {onAddBirthday && <p className="mv-soft mv-small">VYBE doesn't know your age yet, so weight jumps use teen-safe limits. <button type="button" className="mv-linkbtn" onClick={onAddBirthday}>Add your birthday</button></p>}
  </section>;
}
