import { useState, type FormEvent } from 'react';
import { Dumbbell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createSession, exerciseCatalog, type MoveSession } from './moveWorkout';

type Props = { entries: MoveSession[]; onStart: (session: MoveSession) => void; onCancel: () => void; busy: boolean; youth?: boolean; preset?:{routine:'A'|'B';minutes:number;equipment?:string[];days?:1|2|3;swap?:string} };
const equipmentChoices = [['bench', 'Bench'], ['dumbbells', 'Dumbbells'], ['leg-press', 'Leg press'], ['lat-pulldown', 'Lat pulldown']];

export function MoveSetup({ entries, onStart, onCancel, busy, youth, preset }: Props) {
  const last = entries[0];
  const [routine, setRoutine] = useState<'A'|'B'>(preset?.routine ?? (last?.routine === 'A' ? 'B' : 'A'));
  const [unit, setUnit] = useState<'lb'|'kg'>(last?.unit ?? 'lb');
  const [experience, setExperience] = useState<'new'|'regular'>(last?.experience ?? 'new');
  const [minutes, setMinutes] = useState(preset?.minutes ?? last?.availableMinutes ?? 30);
  const [days, setDays] = useState<1|2|3>(preset?.days ?? last?.daysPerWeek ?? 2);
  const [bodyWeight, setBodyWeight] = useState(last?.bodyWeight ? String(last.bodyWeight.value) : '');
  const [bodyUnit, setBodyUnit] = useState<'lb'|'kg'>(last?.bodyWeight?.unit ?? last?.unit ?? 'lb');
  const [readiness, setReadiness] = useState<'ready'|'lighter'>('ready');
  const [equipment, setEquipment] = useState<string[]>(preset?.equipment ?? last?.equipment ?? []);
  const [restricted, setRestricted] = useState<string[]>(last?.restrictedIds ?? []);
  const [preview,setPreview]=useState<MoveSession|null>(null);
  const [error, setError] = useState('');
  function toggle(values: string[], value: string) {
    return values.includes(value) ? values.filter(item => item !== value) : [...values, value];
  }
  function prepare(previewOnly: boolean) {
    setError('');
    try {
      const weight = bodyWeight === '' ? null : {value:Number(bodyWeight),unit:bodyUnit};
      if (weight && (!Number.isFinite(weight.value) || weight.value <= 0)) throw new Error('Check your optional body weight.');
      const session = createSession({ routine, unit, experience, minutes, daysPerWeek:days, bodyWeight:weight, equipment, restrictedIds: restricted, readiness, history: entries, youth, preferredExercise:preset?.swap });
      if (!session.plan.length) { setError('No movements fit these choices. Review your equipment and exclusions.'); return; }
      if(previewOnly)setPreview(session);
      else onStart(session);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not prepare this session.'); }
  }
  return <form className="mv-panel mv-flow" onSubmit={(event:FormEvent)=>{event.preventDefault();prepare(false);}} onChangeCapture={()=>setPreview(null)}>
    <h2>Plan your session</h2>
    <fieldset><legend>Strength routine</legend><div className="mv-pair">
      {(['A','B'] as const).map(id => <label key={id} className="mv-choice">
        <input type="radio" name="routine" checked={routine === id} onChange={() => setRoutine(id)} />Workout {id}
      </label>)}
    </div></fieldset>
    <div className="mv-fields">
      <label>How do you feel?<select value={readiness} onChange={e => setReadiness(e.target.value as typeof readiness)}><option value="ready">Ready to train</option><option value="lighter">I want a lighter day</option></select></label>
      <label>Available time<select value={minutes} onChange={e => setMinutes(Number(e.target.value))}>{[15,30,45,60].map(n => <option key={n} value={n}>{n} minutes</option>)}</select></label>
      <label>Strength days per week<select value={days} onChange={e => setDays(Number(e.target.value) as 1|2|3)}>{[1,2,3].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <label>Experience<select value={experience} onChange={e => setExperience(e.target.value as typeof experience)}><option value="new">Getting started</option><option value="regular">Training regularly</option></select></label>
      <label>Load units<select value={unit} onChange={e => setUnit(e.target.value as typeof unit)}><option value="lb">Pounds (lb)</option><option value="kg">Kilograms (kg)</option></select></label>
    </div>
    <fieldset><legend>Equipment you have</legend><p>Leave unchecked for a bodyweight session.</p><div className="mv-chips">
      {equipmentChoices.map(([key, label]) => <label className="mv-choice" key={key}><input type="checkbox" checked={equipment.includes(key)} onChange={() => setEquipment(toggle(equipment, key))}/>{label}</label>)}
    </div></fieldset>
    <details className="mv-details"><summary>Personal measurements (optional)</summary><div className="mv-fields">
      <label>Body weight<input type="number" min="0.1" step="any" inputMode="decimal" value={bodyWeight} onChange={e => setBodyWeight(e.target.value)} /></label>
      <label>Body weight unit<select value={bodyUnit} onChange={e => setBodyUnit(e.target.value as typeof bodyUnit)}><option value="lb">Pounds (lb)</option><option value="kg">Kilograms (kg)</option></select></label>
    </div></details>
    <details className="mv-details"><summary>Movements to avoid {restricted.length > 0 && '(' + restricted.length + ')'}</summary>
      <div className="mv-chips">{Object.entries(exerciseCatalog).map(([id, exercise]) => <label key={id} className="mv-choice"><input type="checkbox" checked={restricted.includes(id)} onChange={() => setRestricted(toggle(restricted,id))}/>{exercise.name}</label>)}</div>
    </details>
    <Button variant="outline" type="button" onClick={()=>prepare(true)}>Preview my session</Button>
    {preview&&<section className="mv-buddy mv-flow" aria-label="Personalized session preview"><h3>Your {minutes}-minute plan</h3>
      <p>Start with a 3-minute warmup. Your {readiness==='lighter'?'lighter day':'session length'}, experience, equipment and movement choices shape this session.</p>
      <ol className="mv-plan-list">{preview.plan.map(step=>{const ex=exerciseCatalog[step.exerciseId];return <li key={step.exerciseId}><b>{ex.name}</b> · {step.sets} × {step.target} {ex.measure}{ex.perSide?' per side':''}<p>{ex.cues[0]} Rest {step.restSeconds} seconds between sets.</p></li>;})}</ol></section>}
    {error && <p role="alert">{error}</p>}
    <div className="mv-actions"><Button type="submit" disabled={busy}><Dumbbell aria-hidden />Start warmup</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button></div>
  </form>;
}
