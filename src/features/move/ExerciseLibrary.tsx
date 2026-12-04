import { useMemo, useState } from 'react';
import { ArrowLeft, Heart, Play, Search, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ExerciseMotion, ExerciseThumb } from './ExerciseMotion';
import { exerciseCatalog, type MoveSession } from './moveWorkout';
import { equipmentLabel, exerciseGuide, movementLabels, searchExercises, type Muscle } from './exerciseGuide';
import { personalRecords } from './moveHistory';
import { useFavorites } from './fitnessDay';
import type { MoveOwner } from './moveService';
import { usePulse } from './moveMotion';

const muscles: Muscle[] = ['quads', 'glutes', 'hamstrings', 'chest', 'shoulders', 'triceps', 'upper back', 'lats', 'biceps', 'core', 'obliques', 'lower back'];
const patterns = [...new Set(Object.values(movementLabels))];

export function ExerciseLibrary({ owner, entries, ownedGear }: { owner: MoveOwner; entries: MoveSession[]; ownedGear: string[] }) {
  const [text, setText] = useState('');
  const [muscle, setMuscle] = useState<Muscle | ''>('');
  const [pattern, setPattern] = useState('');
  const [gear, setGear] = useState<'all' | 'none' | 'mine'>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [pulse, bump] = usePulse();
  const { favorites, toggle } = useFavorites(owner);
  const records = useMemo(() => new Map(personalRecords(entries).map(r => [r.exerciseId, r])), [entries]);
  const results = searchExercises({ text, muscle, pattern, gear, owned: ownedGear, favorites, onlyFavorites });

  if (open && exerciseCatalog[open]) {
    const ex = exerciseCatalog[open], guide = exerciseGuide[open], record = records.get(open);
    const fav = favorites.includes(open);
    return <article className="mv-panel mv-flow mv-library-detail" aria-labelledby="mv-ex-title">
      <button type="button" className="mv-back" onClick={() => setOpen(null)}><ArrowLeft aria-hidden/>All exercises</button>
      <div className="mv-line"><h2 id="mv-ex-title">{ex.name}</h2>
        <Button variant="ghost" size="icon" aria-pressed={fav} aria-label={fav ? 'Remove from favorites' : 'Add to favorites'} className="mv-favbtn" onClick={() => { bump(); toggle(open); }}><Heart aria-hidden fill={fav ? 'currentColor' : 'none'}/>{pulse > 0 && fav && <span key={pulse} className="mv-burst" aria-hidden="true"/>}</Button></div>
      <ul className="mv-tags" aria-label="Exercise details"><li>{movementLabels[ex.movement]}</li><li>{guide.level === 'starter' ? 'Beginner friendly' : 'Building strength'}</li>
        <li>{ex.equipment.length ? ex.equipment.map(equipmentLabel).join(' + ') : 'No equipment'}</li><li>{ex.target} {ex.measure}{ex.perSide ? ' per side' : ''}</li></ul>
      <ExerciseMotion id={open}/>
      <section><h3>Muscles</h3><p><strong>Main:</strong> {guide.primary.join(', ')}{guide.secondary.length ? <><br/><strong>Also:</strong> {guide.secondary.join(', ')}</> : null}</p></section>
      <section><h3>Setup</h3><p>{guide.setup}</p></section>
      <section><h3>How to do it</h3><ol>{ex.cues.map(c => <li key={c}>{c}</li>)}</ol></section>
      <section><h3><TriangleAlert aria-hidden className="mv-inline-icon"/>Common mistakes</h3><ul>{guide.mistakes.map(m => <li key={m}>{m}</li>)}</ul></section>
      {ex.alternatives.length > 0 && <section><h3>Alternatives</h3><div className="mv-chiprow">{ex.alternatives.filter(id => exerciseCatalog[id]).map(id =>
        <button type="button" key={id} className="mv-chip" onClick={() => setOpen(id)}>{exerciseCatalog[id].name}</button>)}</div></section>}
      <section><h3>Your history</h3>{record ? <ul className="mv-recordlist">
        <li><span>Best {ex.measure === 'seconds' ? 'hold' : 'set'}</span><b>{record.bestAmount} {ex.measure}</b></li>
        {record.heaviest && <li><span>Heaviest</span><b>{record.heaviest.load} {record.heaviest.unit} × {record.heaviest.amount}</b></li>}
        {record.estimated1rm && <li><span>Estimated 1-rep max</span><b>{record.estimated1rm.value} {record.estimated1rm.unit} <small>(estimate)</small></b></li>}
        <li><span>Sets logged</span><b>{record.sets}</b></li></ul> : <p className="mv-soft">You have not logged this exercise yet.</p>}</section>
    </article>;
  }

  return <section className="mv-panel mv-flow mv-library" aria-labelledby="mv-lib-title">
    <div className="mv-line"><h2 id="mv-lib-title">Exercise library</h2><span className="mv-soft">{results.length} of {Object.keys(exerciseCatalog).length}</span></div>
    <label className="mv-search"><Search aria-hidden/><span className="sr-only">Search exercises</span>
      <input type="search" placeholder="Search by name, muscle or equipment" value={text} onChange={e => setText(e.target.value)}/></label>
    <div className="mv-filters">
      <label><span className="sr-only">Muscle</span><select value={muscle} onChange={e => setMuscle(e.target.value as Muscle | '')}><option value="">Any muscle</option>{muscles.map(m => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}</select></label>
      <label><span className="sr-only">Movement</span><select value={pattern} onChange={e => setPattern(e.target.value)}><option value="">Any movement</option>{patterns.map(p => <option key={p}>{p}</option>)}</select></label>
      <label><span className="sr-only">Equipment</span><select value={gear} onChange={e => setGear(e.target.value as typeof gear)}><option value="all">Any equipment</option><option value="mine">Gear I have</option><option value="none">No equipment</option></select></label>
      <button type="button" className="mv-chip" aria-pressed={onlyFavorites} onClick={() => setOnlyFavorites(v => !v)}><Heart aria-hidden fill={onlyFavorites ? 'currentColor' : 'none'}/>Favorites</button>
    </div>
    {results.length === 0 ? <p className="mv-soft" role="status">No exercises match. Clear a filter to see more.</p> :
      <ul className="mv-library__list">{results.map(id => { const ex = exerciseCatalog[id], record = records.get(id);
        return <li key={id}><button type="button" onClick={() => setOpen(id)}><ExerciseThumb id={id}/>
          <span><strong>{ex.name}{favorites.includes(id) && <Heart aria-label="Favorite" className="mv-fav" fill="currentColor"/>}</strong>
            <small>{exerciseGuide[id].primary.join(', ')} · {ex.equipment.length ? ex.equipment.map(equipmentLabel).join(' + ') : 'No equipment'}</small>
            {record && <small className="mv-library__pr">Best {record.bestAmount} {ex.measure}{record.heaviest ? ' · ' + record.heaviest.load + ' ' + record.heaviest.unit : ''}</small>}</span>
          <Play aria-hidden/></button></li>; })}</ul>}
    <p className="mv-soft mv-small">Exercise animations and coaching notes are original to VYBE. Stop any exercise that causes pain.</p>
  </section>;
}

