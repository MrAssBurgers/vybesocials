import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, BatteryLow, BookOpen, Droplets, Eye, EyeOff, Moon, Pencil, Sparkles, Utensils, Watch } from 'lucide-react';
import { CountUp, usePulse } from './moveMotion';
import { Button } from '@/components/ui/button';
import { MoveWeek } from './MoveWeek';
import { WaterCard, type FitnessDayState } from './FitnessFuel';
import { readTodayLayout, saveTodayLayout, type TodayCard, type TodayLayout } from './fitnessDay';
import type { SavedPlanWorkouts } from './movePlanEngine';
import type { MoveSession } from './moveWorkout';

const cardNames: Record<TodayCard, string> = { checkin: 'Check-in', quick: 'Quick actions', schedule: 'This week', highlights: 'Highlights', history: 'Workout history' };
const energyWords = ['', 'Drained', 'Low', 'Okay', 'Good', 'Great'];
const sorenessWords = ['', 'None', 'A little', 'Some', 'Very sore', 'Painful'];

/** Today's plan entry, Monday-first, from the saved plan. */
export function todaysPlan(plan: SavedPlanWorkouts | null, now = new Date()) {
  return plan?.schedule?.[(now.getDay() + 6) % 7] ?? null;
}

/** Check-in guidance stays general. Pain is never something to train through. */
export function checkInAdvice(energy: number | null, soreness: number | null): string | null {
  if (soreness === 5) return 'Pain is a signal to stop, not push. Skip the sore area today, and check in with a doctor or physio if it lasts.';
  if (soreness === 4 || energy === 1) return 'Go easy today: choose the lighter option when you start, or swap in a walk and some mobility.';
  if (energy === 2) return 'A shorter, lighter session still counts. Start it and see how the warmup feels.';
  if (energy != null && energy >= 4 && soreness != null && soreness <= 2) return 'You are fresh. A good day to push your planned sets.';
  return null;
}

function Scale({ label, words, value, onChange }: { label: string; words: string[]; value: number | null; onChange: (v: number) => void }) {
  return <fieldset className="mv-scale"><legend>{label}{value ? <span className="mv-soft"> · {words[value]}</span> : null}</legend>
    <div role="radiogroup" aria-label={label}>{[1, 2, 3, 4, 5].map(n => <label key={n} data-on={value === n || undefined} title={words[n]}>
      <input type="radio" name={'mv-' + label} checked={value === n} onChange={() => onChange(n)}/><span>{n}</span><span className="sr-only">{words[n]}</span></label>)}</div></fieldset>;
}

export function FitnessToday({ uid, fitness, entries, plan, hasActive, hero, highlights, history, onTab, onCoach }: {
  uid: string; fitness: FitnessDayState; entries: MoveSession[]; plan: SavedPlanWorkouts | null; hasActive: boolean;
  hero: ReactNode; highlights: ReactNode; history: ReactNode; onTab: (tab: string) => void; onCoach: () => void;
}) {
  const [layout, setLayout] = useState<TodayLayout>(() => readTodayLayout(uid));
  const [editing, setEditing] = useState(false);
  const [splash, bump] = usePulse();
  const { day, update } = fitness;
  const today = todaysPlan(plan);
  const restDay = !hasActive && today && (today.kind === 'rest' || today.kind === 'mobility');
  const advice = checkInAdvice(day.energy, day.soreness);
  const change = (next: TodayLayout) => { setLayout(next); saveTodayLayout(uid, next); };
  const move = (card: TodayCard, by: number) => { const order = [...layout.order]; const i = order.indexOf(card), j = i + by; if (j < 0 || j >= order.length) return; [order[i], order[j]] = [order[j], order[i]]; change({ ...layout, order }); };
  const toggle = (card: TodayCard) => change({ ...layout, hidden: layout.hidden.includes(card) ? layout.hidden.filter(c => c !== card) : [...layout.hidden, card] });

  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const trained = new Set(entries.flatMap(s => s.logs.map(l => new Date(l.at).toDateString())));
  const cards: Record<TodayCard, ReactNode> = {
    checkin: <section className="mv-panel mv-flow mv-checkin" aria-labelledby="mv-checkin-title">
      <div className="mv-line"><h2 id="mv-checkin-title">How are you today?</h2><BatteryLow aria-hidden/></div>
      <Scale label="Energy" words={energyWords} value={day.energy} onChange={v => update(d => ({ ...d, energy: v }))}/>
      <Scale label="Soreness" words={sorenessWords} value={day.soreness} onChange={v => update(d => ({ ...d, soreness: v }))}/>
      {advice && <p className="mv-note mv-note--coach" role="status">{advice}</p>}
      <p className="mv-soft mv-small">Private to you. Check-ins are not shared or used for ads.</p>
    </section>,
    quick: <section className="mv-quick" aria-label="Quick actions">
      <button type="button" onClick={() => onTab('Fuel')}><Utensils aria-hidden/><span>Log food</span></button>
      <button type="button" onClick={() => { bump(); update(d => ({ ...d, waterMl: Math.min(10000, d.waterMl + 250) })); }}><Droplets aria-hidden/><span>+1 water</span><small><CountUp value={day.waterMl}/> ml</small>
        {splash > 0 && <span key={splash} className="mv-splash" aria-hidden="true"><i/><i/><i/><i/><i/></span>}</button>
      <button type="button" onClick={() => onTab('Train')}><Watch aria-hidden/><span>Log activity</span></button>
      <button type="button" onClick={() => onTab('Train')}><BookOpen aria-hidden/><span>Exercises</span></button>
      <button type="button" onClick={onCoach}><Sparkles aria-hidden/><span>Ask coach</span></button>
    </section>,
    schedule: plan?.schedule ? <section className="mv-panel mv-flow mv-schedule" aria-labelledby="mv-sched-title">
      <div className="mv-line"><h2 id="mv-sched-title">This week’s plan</h2><button type="button" className="mv-linkbtn" onClick={() => onTab('Train')}>Edit plan</button></div>
      <ol>{plan.schedule.map((d, i) => { const date = new Date(monday); date.setDate(monday.getDate() + i); const isToday = date.toDateString() === new Date().toDateString();
        return <li key={i} data-kind={d.kind} aria-current={isToday ? 'date' : undefined} data-done={trained.has(date.toDateString()) || undefined}>
          <span>{date.toLocaleDateString(undefined, { weekday: 'short' })}</span><b>{d.kind === 'strength' ? d.routine ?? 'S' : d.kind === 'rest' ? '–' : d.kind[0].toUpperCase()}</b><small>{d.title}</small></li>; })}</ol>
    </section> : <MoveWeek entries={entries}/>,
    highlights: <>{highlights}<WaterCard fitness={fitness} compact/></>,
    history,
  };
  return <div className="mv-dashboard mv-today">
    {restDay && <section className="mv-panel mv-rest" aria-labelledby="mv-rest-title">
      <Moon aria-hidden/><div><h2 id="mv-rest-title">{today!.kind === 'rest' ? 'Rest day' : 'Light mobility day'}</h2>
        <p>Recovery is part of the plan. Muscles adapt between sessions. Walk, stretch, hydrate, sleep well. You can still train below if you feel great.</p></div></section>}
    {hero}
    {layout.order.filter(c => !layout.hidden.includes(c)).map(card => <div key={card} className="mv-todaycard">{cards[card]}</div>)}
    <div className="mv-today__edit">
      {editing ? <section className="mv-panel mv-flow" aria-labelledby="mv-edit-title"><h2 id="mv-edit-title">Arrange Today</h2>
        <ul className="mv-arrange">{layout.order.map((card, i) => { const hidden = layout.hidden.includes(card); return <li key={card} data-hidden={hidden || undefined}><span>{cardNames[card]}</span>
          <Button variant="ghost" size="icon" aria-label={'Move ' + cardNames[card] + ' up'} disabled={i === 0} onClick={() => move(card, -1)}><ArrowUp aria-hidden/></Button>
          <Button variant="ghost" size="icon" aria-label={'Move ' + cardNames[card] + ' down'} disabled={i === layout.order.length - 1} onClick={() => move(card, 1)}><ArrowDown aria-hidden/></Button>
          <Button variant="ghost" size="icon" aria-label={(hidden ? 'Show ' : 'Hide ') + cardNames[card]} aria-pressed={!hidden} onClick={() => toggle(card)}>{hidden ? <EyeOff aria-hidden/> : <Eye aria-hidden/>}</Button></li>; })}</ul>
        <Button onClick={() => setEditing(false)}>Done</Button></section> :
        <Button variant="ghost" onClick={() => setEditing(true)}><Pencil aria-hidden/>Arrange Today</Button>}
    </div>
  </div>;
}
