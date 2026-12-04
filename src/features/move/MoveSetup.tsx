import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BatteryMedium, Dumbbell, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ExerciseThumb } from './ExerciseMotion';
import { loadText, setPlan } from './moveProgression';
import { createSession, exerciseCatalog, moveRoutines, type MoveCustomExercise, type MoveSession } from './moveWorkout';

type Props = { entries: MoveSession[]; onStart: (session: MoveSession) => void; onCancel: () => void; busy: boolean; youth?: boolean; preset?:{routine:'A'|'B';minutes:number;equipment?:string[];days?:1|2|3;swap?:string;custom?:MoveCustomExercise[];title?:string}; gym?:{name:string;equipment:string[]}|null };
const equipmentChoices = [['bench', 'Bench'], ['dumbbells', 'Dumbbells'], ['leg-press', 'Leg press'], ['lat-pulldown', 'Lat pulldown']];

export function MoveSetup({ entries, onStart, onCancel, busy, youth, preset, gym }: Props) {
  const last = entries[0];
  const [routine, setRoutine] = useState<'A'|'B'>(preset?.routine ?? (last?.routine === 'A' ? 'B' : 'A'));
  const [unit, setUnit] = useState<'lb'|'kg'>(last?.unit ?? 'lb');
  const [experience, setExperience] = useState<'new'|'regular'>(last?.experience ?? 'new');
  const [minutes, setMinutes] = useState(preset?.minutes ?? last?.availableMinutes ?? 30);
  const [days, setDays] = useState<1|2|3>(preset?.days ?? last?.daysPerWeek ?? 2);
  const [bodyWeight, setBodyWeight] = useState(last?.bodyWeight ? String(last.bodyWeight.value) : '');
  const [bodyUnit, setBodyUnit] = useState<'lb'|'kg'>(last?.bodyWeight?.unit ?? last?.unit ?? 'lb');
  const [readiness, setReadiness] = useState<'ready'|'lighter'>('ready');
  const gymGear = gym?.equipment.filter(id => equipmentChoices.some(([choice]) => choice === id)) ?? [];
  const [equipment, setEquipment] = useState<string[]>(preset?.equipment ?? (gymGear.length ? gymGear : last?.equipment ?? []));
  const [gearTouched, setGearTouched] = useState(!!preset?.equipment);
  // The saved gym loads after the form opens: apply its equipment until the user changes it.
  const gymKey = gymGear.join(',');
  useEffect(() => { if (!gearTouched && gymKey) setEquipment(gymKey.split(',')); }, [gymKey, gearTouched]);
  const [restricted, setRestricted] = useState<string[]>(last?.restrictedIds ?? []);
  const [error, setError] = useState('');
  // The exact session Start will create, rebuilt as you change any choice, so what you see is what you do.
  const live = useMemo(() => {
    try {
      const weight = bodyWeight === '' || !(Number(bodyWeight) > 0) ? null : {value:Number(bodyWeight),unit:bodyUnit};
      return createSession({ id: 'preview', routine, unit, experience, minutes, daysPerWeek:days, bodyWeight:weight, equipment, restrictedIds: restricted, readiness, history: entries, youth, preferredExercise:preset?.swap, custom: preset?.custom });
    } catch { return null; }
  }, [routine, unit, experience, minutes, days, bodyWeight, bodyUnit, equipment, restricted, readiness, entries, youth, preset]);
  const planned = preset?.custom?.map(item => item.exerciseId).filter(id => exerciseCatalog[id]) ?? [];
  const swapped = live ? planned.filter(id => !live.plan.some(step => step.exerciseId === id)) : [];
  function toggle(values: string[], value: string) {
    return values.includes(value) ? values.filter(item => item !== value) : [...values, value];
  }
  function prepare() {
    setError('');
    try {
      const weight = bodyWeight === '' ? null : {value:Number(bodyWeight),unit:bodyUnit};
      if (weight && (!Number.isFinite(weight.value) || weight.value <= 0)) throw new Error('Check your optional body weight.');
      const session = createSession({ routine, unit, experience, minutes, daysPerWeek:days, bodyWeight:weight, equipment, restrictedIds: restricted, readiness, history: entries, youth, preferredExercise:preset?.swap, custom: preset?.custom });
      if (!session.plan.length) { setError('No movements fit these choices. Review your equipment and exclusions.'); return; }
      onStart(session);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not prepare this session.'); }
  }
  const moves = live && <section className="mv-buddy mv-flow mv-setup__moves" aria-label="Your session">
    <h3>{planned.length ? 'Today’s moves from your plan' : 'Your ' + minutes + '-minute session'}</h3>
    <ol className="mv-plan-list">{live.plan.map(step => { const ex = exerciseCatalog[step.exerciseId]; return <li key={step.exerciseId}><ExerciseThumb id={step.exerciseId}/><div>
      <b>{ex.name}</b> · {(() => { const sets = Array.from({ length: step.sets }, (_, i) => setPlan(step, i, live.unit));
        if (sets[0].ramp) return sets.map(p => p.target).join(' / ') + ' ' + ex.measure + (ex.perSide ? ' per side' : '') + ', light to heavy' + (sets.at(-1)!.load != null ? ' up to ' + loadText(step.exerciseId, sets.at(-1)!.load!, live.unit) : '');
        return step.sets + ' × ' + step.target + ' ' + ex.measure + (ex.perSide ? ' per side' : '') + (step.suggestedLoad != null ? ' @ ' + loadText(step.exerciseId, step.suggestedLoad, live.unit) : ''); })()}</div></li>; })}</ol>
    {swapped.length > 0 && <p className="mv-note" role="status">{swapped.map(id => exerciseCatalog[id].name).join(', ')} {swapped.length === 1 ? 'was' : 'were'} swapped because the equipment for {swapped.length === 1 ? 'it' : 'them'} isn’t ticked below. Tick it to keep your plan.</p>}
  </section>;
  return <form className="mv-panel mv-flow" onSubmit={(event:FormEvent)=>{event.preventDefault();prepare();}}>
    <h2>{preset?.title ? preset.title : 'Plan your session'}</h2>
    {planned.length > 0 ? moves : <fieldset><legend>Strength routine</legend><div className="mv-routines">
      {(['A','B'] as const).map(id => <label key={id} className="mv-routine">
        <input type="radio" name="routine" checked={routine === id} onChange={() => setRoutine(id)} />
        <span className="mv-routine__name">Workout {id}{last?.routine && last.routine !== id && <small>Up next</small>}</span>
        <span className="mv-routine__strip">{moveRoutines[id].slice(0,4).map(ex => <ExerciseThumb key={ex} id={ex}/>)}</span>
        <small className="mv-routine__list">{moveRoutines[id].slice(0,3).map(ex => exerciseCatalog[ex]?.name).join(' · ')}…</small>
      </label>)}
    </div></fieldset>}
    <fieldset><legend>How do you feel?</legend><div className="mv-readiness">
      <label className="mv-ready-card"><input type="radio" name="readiness" value="ready" checked={readiness === 'ready'} onChange={() => setReadiness('ready')}/><Zap aria-hidden/><b>Ready to train</b><small>Full planned session</small></label>
      <label className="mv-ready-card"><input type="radio" name="readiness" value="lighter" checked={readiness === 'lighter'} onChange={() => setReadiness('lighter')}/><BatteryMedium aria-hidden/><b>I want a lighter day</b><small>Fewer sets, same rest</small></label>
    </div></fieldset>
    <fieldset><legend>Available time</legend><div className="mv-seg" role="radiogroup" aria-label="Available time">
      {[15,30,45,60].map(n => <label key={n}><input type="radio" name="minutes" value={n} checked={minutes === n} onChange={() => setMinutes(n)}/>{n} min</label>)}
    </div></fieldset>
    <div className="mv-fields">
      <label>Strength days per week<select value={days} onChange={e => setDays(Number(e.target.value) as 1|2|3)}>{[1,2,3].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <label>Experience<select value={experience} onChange={e => setExperience(e.target.value as typeof experience)}><option value="new">Getting started</option><option value="regular">Training regularly</option></select></label>
      <label>Load units<select value={unit} onChange={e => setUnit(e.target.value as typeof unit)}><option value="lb">Pounds (lb)</option><option value="kg">Kilograms (kg)</option></select></label>
    </div>
    <fieldset><legend>Equipment you have</legend><p>{gymGear.length && !gearTouched ? 'Using the equipment saved for ' + gym!.name + '.' : 'Leave unchecked for a bodyweight session.'}</p><div className="mv-chips">
      {equipmentChoices.map(([key, label]) => <label className="mv-choice" key={key}><input type="checkbox" checked={equipment.includes(key)} onChange={() => { setGearTouched(true); setEquipment(toggle(equipment, key)); }}/>{label}</label>)}
    </div></fieldset>
    <details className="mv-details"><summary>Personal measurements (optional)</summary><div className="mv-fields">
      <label>Body weight<input type="number" min="0.1" step="any" inputMode="decimal" value={bodyWeight} onChange={e => setBodyWeight(e.target.value)} /></label>
      <label>Body weight unit<select value={bodyUnit} onChange={e => setBodyUnit(e.target.value as typeof bodyUnit)}><option value="lb">Pounds (lb)</option><option value="kg">Kilograms (kg)</option></select></label>
    </div></details>
    <details className="mv-details"><summary>Movements to avoid {restricted.length > 0 && '(' + restricted.length + ')'}</summary>
      <div className="mv-chips">{Object.entries(exerciseCatalog).map(([id, exercise]) => <label key={id} className="mv-choice"><input type="checkbox" checked={restricted.includes(id)} onChange={() => setRestricted(toggle(restricted,id))}/>{exercise.name}</label>)}</div>
    </details>
    {planned.length === 0 && moves}
    {error && <p role="alert">{error}</p>}
    <div className="mv-actions mv-dock"><Button className="mv-go" type="submit" disabled={busy}><Dumbbell aria-hidden />Start warmup</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button></div>
  </form>;
}
