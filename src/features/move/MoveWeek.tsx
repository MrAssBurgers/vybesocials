import type { CSSProperties } from 'react';
import type { MoveSession } from './moveWorkout';

export function MoveWeek({entries, today = new Date()}: {entries: MoveSession[]; today?: Date}) {
  const monday = new Date(today.getFullYear(),today.getMonth(),today.getDate());
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const weeklyDays = entries[0]?.daysPerWeek ?? 2;
  const scheduled = weeklyDays === 3 ? [0,2,4] : weeklyDays === 2 ? [0,3] : [0];
  const logged = new Map<string,number>();
  for (const session of entries) {
    for (const log of session.logs) {
      const key = new Date(log.at).toDateString();
      logged.set(key,(logged.get(key) ?? 0) + 1);
    }
  }
  const week = Array.from({length:7},(_,index) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + index);
    const key = date.toDateString();
    const previous = new Date(date);
    previous.setDate(previous.getDate() - 1);
    const sets = logged.get(key) ?? 0;
    const strength = scheduled.includes(index) && !logged.has(previous.toDateString());
    return { key, day:date.toLocaleDateString(undefined,{weekday:'short'}), sets, strength, today:key === today.toDateString() };
  });
  const max = Math.max(1,...week.map(d => d.sets));
  const sum = week.reduce((n,d) => n + d.sets,0);
  return <section className="mv-panel mv-week mv-flow">
    <div className="mv-line"><h2>This week</h2><span>{sum} {sum === 1 ? 'set' : 'sets'} logged</span></div>
    <ol aria-label="Strength schedule and logged sets">{week.map(d => <li key={d.key} aria-current={d.today ? 'date' : undefined}>
      <span>{d.day}</span><div className="mv-track" aria-hidden="true"><i style={{'--mv-share':(d.sets / max * 100) + '%'} as CSSProperties} /></div>
      <strong>{d.sets}</strong><span className="mv-day-type" data-type={d.sets ? 'trained' : d.strength ? 'strength' : 'recovery'}>{d.sets ? 'Trained' : d.strength ? 'Strength' : 'Recovery'}</span>
    </li>)}</ol>
    <p className="mv-week__key" aria-hidden="true">{(['strength','recovery','trained'] as const).map(type => <span key={type}><i className="mv-day-type" data-type={type}/>{type[0].toUpperCase() + type.slice(1)}</span>)}</p>
  </section>;
}
