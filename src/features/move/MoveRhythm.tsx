import {useId} from 'react';
import type {MoveSession} from './moveWorkout';

export function weeklyRhythm(entries:MoveSession[],now=new Date()) {
  const monday=new Date(now);monday.setHours(0,0,0,0);monday.setDate(monday.getDate()-(monday.getDay()+6)%7);
  const next=new Date(monday);next.setDate(monday.getDate()+7);
  const finished=entries.filter(s=>s.status==='completed');
  const week=finished.filter(s=>s.startedAt>=monday.getTime()&&s.startedAt<next.getTime());
  return {count:week.length,goal:entries[0]?.daysPerWeek??2,finished:finished.length,sets:entries.reduce((n,s)=>n+s.logs.length,0),
    cardioMinutes:Math.floor(entries.reduce((n,s)=>n+(s.cardio?.seconds??0),0)/60)};
}
export function RhythmRing({entries}:{entries:MoveSession[]}) {
  const {count,goal}=weeklyRhythm(entries);
  const id=useId();
  return <section className="mv-rhythm mv-panel"><div className="mv-orbit">
    <svg viewBox="0 0 120 120" aria-hidden><defs><linearGradient id={id} x2="1" y2="1"><stop style={{stopColor:'hsl(var(--primary))'}}/><stop offset="1" style={{stopColor:'hsl(var(--accent))'}}/></linearGradient></defs>
    <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" opacity=".12" strokeWidth="8"/>
    <circle className="mv-orbit-fill" cx="60" cy="60" r="50" pathLength="100" strokeDasharray="100" strokeDashoffset={100*(1-Math.min(1,count/goal))} strokeLinecap="round" stroke={'url(#'+id+')'} fill="none" strokeWidth="8" transform="rotate(-90 60 60)"/></svg>
    <b aria-hidden>{count}<small> / {goal}</small></b></div>
    <div><h2>Your weekly rhythm</h2><p>{count} of {goal} workouts completed</p><small>{count>=goal?'Weekly goal reached':count?'Room for recovery between sessions.':'Your first session starts the ring.'}</small></div></section>;
}
