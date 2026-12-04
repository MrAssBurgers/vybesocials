import { useMemo } from 'react';
import { Trophy } from 'lucide-react';
import { exerciseCatalog, type MoveSession } from './moveWorkout';
import { personalRecords } from './moveHistory';

/** Weekly training volume (load × reps) for the last few weeks, Monday-first. */
export function weeklyVolume(entries: MoveSession[], weeks = 6, now = new Date()) {
  const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const starts = Array.from({ length: weeks }, (_, i) => { const d = new Date(monday); d.setDate(d.getDate() - 7 * (weeks - 1 - i)); return d.getTime(); });
  const out = starts.map(start => ({ start, sets: 0, volume: 0 }));
  for (const s of entries) for (const log of s.logs) {
    const i = starts.findIndex((start, k) => log.at >= start && (k === starts.length - 1 || log.at < starts[k + 1]));
    if (i < 0) continue;
    out[i].sets += 1;
    if (log.load && log.measure === 'reps') out[i].volume += log.load * log.amount * (exerciseCatalog[log.exerciseId]?.perSide ? 2 : 1);
  }
  return out;
}

export function FitnessRecords({ entries }: { entries: MoveSession[] }) {
  const records = useMemo(() => personalRecords(entries), [entries]);
  const weeks = useMemo(() => weeklyVolume(entries), [entries]);
  const unit = entries.find(s => s.logs.some(l => l.load))?.unit ?? 'lb';
  const thisWeek = weeks.at(-1)?.volume ?? 0;
  return <>
    <section className="mv-panel mv-flow" aria-labelledby="mv-pr-title">
      <div className="mv-line"><h2 id="mv-pr-title">Personal records</h2><Trophy aria-hidden/></div>
      {records.length === 0 ? <p className="mv-soft">Finish a workout to start your records.</p> :
        <ul className="mv-recordtable">{records.slice(0, 12).map(r => <li key={r.exerciseId}><strong>{exerciseCatalog[r.exerciseId]?.name ?? r.exerciseId}</strong>
          <span>Best {r.bestAmount} {r.measure}</span>
          {r.heaviest && <span>{r.heaviest.load} {r.heaviest.unit} × {r.heaviest.amount}</span>}
          {r.estimated1rm && <span title="Estimated with the Epley formula. Not a tested max.">≈ {r.estimated1rm.value} {r.estimated1rm.unit} est. 1RM</span>}</li>)}</ul>}
      {thisWeek > 0 && <p className="mv-soft mv-small">Loaded volume this week: {Math.round(thisWeek)} {unit} (weight × reps).</p>}
      <p className="mv-soft mv-small">Estimated 1-rep max uses the Epley formula on sets of 12 reps or fewer. It is an estimate, not a tested max.</p>
    </section>
  </>;
}
