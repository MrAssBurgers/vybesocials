import { useEffect, useState } from 'react';
import { BookOpen, Dumbbell, Footprints, Moon, Play, RefreshCw, Sparkles, StretchHorizontal, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { moveCall, type MoveOwner } from './moveService';
import type { BuddyPlan } from './GymBro';
import { buildWeeklyPlan, planGoals, planLocations, planSources, validPlanInput, type PlanDayKind, type PlanExperience, type PlanGoal, type PlanInput, type PlanLocation, type WeeklyPlan } from './movePlanEngine';

type Coach = { summary: string; tips: string[] };
const dayIcon: Record<PlanDayKind, typeof Dumbbell> = { strength: Dumbbell, cardio: Footprints, intervals: Zap, mobility: StretchHorizontal, rest: Moon };
const storageKey = (owner: MoveOwner) => 'vybe.move.aiPlan.' + JSON.stringify([owner.uid, owner.profileId]);

/** AI plan builder: an evidence engine sets the plan, and the AI coach explains it. */
export function MoveAIPlan({ owner, youth, onStart }: { owner: MoveOwner; youth: boolean; onStart: (plan: BuddyPlan, equipment?: string[]) => void }) {
  const [goals, setGoals] = useState<PlanGoal[]>(['health']);
  const [location, setLocation] = useState<PlanLocation>('gym');
  const [days, setDays] = useState(3);
  const [minutes, setMinutes] = useState<PlanInput['minutes']>(45);
  const [experience, setExperience] = useState<PlanExperience>('new');
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [coach, setCoach] = useState<Coach | null>(null);
  const [thinking, setThinking] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey(owner)) ?? 'null');
      if (saved && validPlanInput({ ...saved.input, youth })) {
        const input = { ...saved.input, youth } as PlanInput;
        setGoals(input.goals); setLocation(input.location); setDays(input.days); setMinutes(input.minutes); setExperience(input.experience);
        setPlan(buildWeeklyPlan(input));
        if (typeof saved.coach?.summary === 'string') setCoach({ summary: saved.coach.summary, tips: Array.isArray(saved.coach.tips) ? saved.coach.tips.filter((t: unknown) => typeof t === 'string') : [] });
      }
    } catch { /* A saved plan is optional. */ }
  }, [owner.uid, owner.profileId, youth]);

  const toggleGoal = (id: PlanGoal) => setGoals(current => current.includes(id) ? current.filter(g => g !== id) : current.length >= 4 ? current : [...current, id]);

  async function generate() {
    const input: PlanInput = { goals, location, days, minutes, experience, youth };
    if (!validPlanInput(input)) { setNotice('Pick 1 to 4 goals.'); return; }
    const next = buildWeeklyPlan(input);
    setPlan(next); setCoach(null); setNotice(''); setThinking(true);
    const remember = (c: Coach | null) => { try { localStorage.setItem(storageKey(owner), JSON.stringify({ input: { goals, location, days, minutes, experience }, coach: c })); } catch { /* optional */ } };
    remember(null);
    try {
      const result = await moveCall<Coach>('gymBroCoach', owner, { action: 'plan', goals, location, days, minutes, experience, youth });
      if (typeof result?.summary === 'string') { setCoach(result); remember(result); }
    } catch { setNotice('The AI coach is busy right now, but your research-based plan is ready below.'); }
    finally { setThinking(false); }
  }

  return <section className="mv-panel mv-flow mv-aiplan" aria-labelledby="mv-aiplan-title">
    <div className="mv-aiplan__head"><span className="mv-aiplan__badge"><Sparkles aria-hidden/>AI plan</span>
      <h2 id="mv-aiplan-title">Build my plan</h2>
      <p>Tell VYBE your goals and where you train. Your plan follows peer-reviewed exercise research, and the AI coach explains why.</p></div>

    <fieldset><legend>What are your goals? <small>Pick up to 4</small></legend>
      <div className="mv-goal-grid">{planGoals.map(([id, label, emoji]) => <label key={id} className="mv-goal" data-on={goals.includes(id) || undefined}>
        <input type="checkbox" checked={goals.includes(id)} onChange={() => toggleGoal(id)} disabled={!goals.includes(id) && goals.length >= 4}/>
        <span aria-hidden>{emoji}</span>{label}</label>)}</div></fieldset>

    <fieldset><legend>Where do you work out?</legend>
      <div className="mv-place-grid">{planLocations.map(([id, label, hint]) => <label key={id} className="mv-place" data-on={location === id || undefined}>
        <input type="radio" name="mv-place" checked={location === id} onChange={() => setLocation(id)}/><b>{label}</b><small>{hint}</small></label>)}</div></fieldset>

    <fieldset><legend>Days a week</legend>
      <div className="mv-seg" role="radiogroup" aria-label="Days a week">{[2, 3, 4, 5, 6].map(n => <label key={n}><input type="radio" name="mv-days" checked={days === n} onChange={() => setDays(n)}/>{n}</label>)}</div></fieldset>
    <div className="mv-fields">
      <label>Time per workout<select value={minutes} onChange={e => setMinutes(+e.target.value as PlanInput['minutes'])}>{[15, 30, 45, 60].map(n => <option key={n} value={n}>{n} min</option>)}</select></label>
      <label>Experience<select value={experience} onChange={e => setExperience(e.target.value as PlanExperience)}><option value="new">New to training</option><option value="some">Some experience</option><option value="experienced">Experienced</option></select></label>
    </div>
    <Button size="lg" className="mv-aiplan__go" onClick={generate} disabled={thinking}>{plan ? <RefreshCw aria-hidden/> : <Sparkles aria-hidden/>}{plan ? 'Rebuild my plan' : 'Generate my AI plan'}</Button>
    {notice && <p role="status" className="mv-aiplan__notice">{notice}</p>}

    {plan && <div className="mv-aiplan__result" key={plan.headline + plan.input.location + plan.input.minutes + plan.input.experience}>
      <h3>{plan.headline}</h3>
      <div className="mv-aiplan__coach" aria-live="polite">{thinking ? <p className="mv-aiplan__typing"><Sparkles aria-hidden/>VYBE AI is personalizing your plan<i/><i/><i/></p>
        : coach ? <><p>{coach.summary}</p>{coach.tips.length > 0 && <ul>{coach.tips.map(t => <li key={t}>{t}</li>)}</ul>}</> : null}</div>
      <ol className="mv-plan-week" aria-label="Your week">{plan.week.map((d, i) => { const Icon = dayIcon[d.kind]; return <li key={d.day} data-kind={d.kind} style={{ animationDelay: i * 50 + 'ms' }}>
        <span className="mv-plan-week__day">{d.day}</span><Icon aria-hidden/>
        <div><b>{d.title}</b><small>{d.detail}{d.minutes ? ' · ' + d.minutes + ' min' : ''}</small></div>
        {d.routine && <Button size="sm" aria-label={'Start ' + d.day + ' workout ' + d.routine} onClick={() => onStart({ routine: d.routine!, minutes: d.minutes, days: Math.min(3, Math.max(1, plan.strengthDays)) as 1 | 2 | 3 }, plan.equipment)}><Play aria-hidden/>Start</Button>}
      </li>; })}</ol>
      <div className="mv-aiplan__why"><h3><BookOpen aria-hidden/>Why this works</h3>
        {plan.insights.map(item => <article key={item.title}><b>{item.title}</b><p>{item.body}</p>
          <p className="mv-aiplan__cites">{item.sources.map(id => <a key={id} href={planSources[id].url} target="_blank" rel="noopener noreferrer">{planSources[id].label}</a>)}</p></article>)}</div>
      <details className="mv-details"><summary>Research references ({plan.sources.length})</summary>
        <ol className="mv-aiplan__refs">{plan.sources.map(id => <li key={id}><a href={planSources[id].url} target="_blank" rel="noopener noreferrer">{planSources[id].citation}</a></li>)}</ol></details>
      <p className="mv-aiplan__fine">General fitness education, not medical advice. VYBE never sets calorie or body-fat targets.</p>
    </div>}
  </section>;
}
