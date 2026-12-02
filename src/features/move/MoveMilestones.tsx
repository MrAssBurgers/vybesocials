import {Flag,Medal,Repeat2} from 'lucide-react';
import type {MoveSession} from './moveWorkout';
import {weeklyRhythm} from './MoveRhythm';

export function MoveMilestones({entries,now=new Date()}:{entries:MoveSession[];now?:Date}) {
  const stats=weeklyRhythm(entries,now);
  const start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-(start.getDay()+6)%7-35);
  const weeks=Array.from({length:6},(_,i)=>{const a=new Date(start);a.setDate(a.getDate()+7*i);const b=new Date(a);b.setDate(a.getDate()+7);
    return {label:a.toLocaleDateString(undefined,{month:'short',day:'numeric'}),count:entries.filter(s=>s.status==='completed'&&s.startedAt>=a.getTime()&&s.startedAt<b.getTime()).length};});
  const max=Math.max(1,...weeks.map(w=>w.count));
  const both=['A','B'].every(r=>entries.some(s=>s.routine===r&&s.status==='completed'));
  return <section className="mv-panel mv-flow"><h2>Your last six weeks</h2><ol className="mv-trend" aria-label="Completed workouts per week">{weeks.map(w=><li key={w.label}><span>{w.count}</span><i style={{height:(4+42*w.count/max)+'px'}}/><small>{w.label}</small></li>)}</ol>
    <div className="mv-fields"><div><b>{stats.finished}</b> finished workouts</div><div><b>{stats.sets}</b> logged sets</div><div><b>{stats.cardioMinutes}</b> cardio minutes</div></div>
    <h3>Milestones</h3><ul className="mv-chip-awards">{[[Flag,'First workout',stats.finished>=1],[Repeat2,'Both routines',both],[Medal,'Weekly goal',stats.count>=stats.goal]].map(([Icon,label,earned])=>{
      const Mark=Icon as typeof Flag;
      return <li key={String(label)} data-earned={Boolean(earned)}><Mark aria-hidden size={16}/>{String(label)} · {earned?'Earned':'Ahead'}</li>;})}</ul>
  </section>;
}
