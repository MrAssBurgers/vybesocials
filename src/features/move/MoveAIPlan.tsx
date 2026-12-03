import { useEffect, useState } from 'react';
import { BookOpen, Check, Dumbbell, ExternalLink, Footprints, Loader2, MapPin, Moon, Play, Plus, RefreshCw, Search, Sparkles, StretchHorizontal, X, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { moveCall, type MoveOwner } from './moveService';
import type { BuddyPlan } from './GymBro';
import { buildWeeklyPlan, gymEquipment, planGoals, planLocations, planSources, validPlanInput, type GymEquipmentId, type PlanDayKind, type PlanExperience, type PlanGoal, type PlanInput, type PlanLocation, type WeeklyPlan } from './movePlanEngine';
import { loadGymProfile, lookUpGym, saveGymProfile, type GymProfile } from './moveGym';

type Coach = { summary: string; tips: string[] };
const dayIcon: Record<PlanDayKind, typeof Dumbbell> = { strength: Dumbbell, cardio: Footprints, intervals: Zap, mobility: StretchHorizontal, rest: Moon };
const storageKey = (owner: MoveOwner) => 'vybe.move.aiPlan.' + JSON.stringify([owner.uid, owner.profileId]);
const presetGear: Record<PlanLocation, GymEquipmentId[]> = { gym: [], 'home-dumbbells': ['dumbbells'], 'home-bodyweight': [], outdoors: ['turf'] };
const label = (id: GymEquipmentId) => gymEquipment.find(([key]) => key === id)!;

/** AI plan builder: your gym's real equipment, your goals, an evidence engine for the numbers and an AI coach for the why. */
export function MoveAIPlan({ owner, youth, onStart }: { owner: MoveOwner; youth: boolean; onStart: (plan: BuddyPlan, equipment?: string[]) => void }) {
  const [goals, setGoals] = useState<PlanGoal[]>(['health']);
  const [location, setLocation] = useState<PlanLocation>('gym');
  const [days, setDays] = useState(3);
  const [minutes, setMinutes] = useState<PlanInput['minutes']>(45);
  const [experience, setExperience] = useState<PlanExperience>('new');
  const [gym, setGym] = useState<GymProfile | null>(null);
  const [gear, setGear] = useState<GymEquipmentId[]>([]);
  const [place, setPlace] = useState('');
  const [searching, setSearching] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [coach, setCoach] = useState<Coach | null>(null);
  const [thinking, setThinking] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let live = true;
    void loadGymProfile(owner).then(profile => { if (live && profile) { setGym(profile); setGear(profile.equipment); } });
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey(owner)) ?? 'null');
      if (saved && validPlanInput({ ...saved.input, youth })) {
        const input = { ...saved.input, youth } as PlanInput;
        setGoals(input.goals); setLocation(input.location); setDays(input.days); setMinutes(input.minutes); setExperience(input.experience);
        if (input.equipment) setGear(input.equipment);
        setPlan(buildWeeklyPlan(input));
        if (typeof saved.coach?.summary === 'string') setCoach({ summary: saved.coach.summary, tips: Array.isArray(saved.coach.tips) ? saved.coach.tips.filter((t: unknown) => typeof t === 'string') : [] });
      }
    } catch { /* A saved plan is optional. */ }
    return () => { live = false; };
  }, [owner.uid, owner.profileId, youth]);

  const toggleGoal = (id: PlanGoal) => setGoals(current => current.includes(id) ? current.filter(g => g !== id) : current.length >= 4 ? current : [...current, id]);
  const toggleGear = (id: GymEquipmentId) => setGear(current => current.includes(id) ? current.filter(g => g !== id) : [...current, id]);
  function pickLocation(id: PlanLocation) { setLocation(id); if (id !== 'gym') setGear(presetGear[id]); else if (gym) setGear(gym.equipment); }

  async function findGym() {
    if (place.trim().length < 3) { setNotice('Type your gym name and city, or its address.'); return; }
    setSearching(true); setNotice('');
    try {
      const found = await lookUpGym(owner, place.trim());
      setGym(found); setGear(found.equipment); setLocation('gym');
      void saveGymProfile(owner, found);
      if (!found.equipment.length) setAddOpen(true);
    } catch (error) { setNotice(error instanceof Error && error.message ? error.message : 'Gym lookup is unavailable right now. Add your equipment yourself.'); setAddOpen(true); }
    finally { setSearching(false); }
  }
  function keepGear() { if (gym) { const next = { ...gym, equipment: gear }; setGym(next); void saveGymProfile(owner, next); } }

  async function generate() {
    const input: PlanInput = { goals, location, days, minutes, experience, youth, equipment: gear, ...(location === 'gym' && gym ? { gymName: gym.name } : {}) };
    if (!validPlanInput(input)) { setNotice('Pick 1 to 4 goals.'); return; }
    keepGear();
    const next = buildWeeklyPlan(input);
    setPlan(next); setCoach(null); setNotice(''); setThinking(true);
    const remember = (c: Coach | null) => { try { localStorage.setItem(storageKey(owner), JSON.stringify({ input: { goals, location, days, minutes, experience, equipment: gear, ...(input.gymName ? { gymName: input.gymName } : {}) }, coach: c })); } catch { /* optional */ } };
    remember(null);
    try {
      const result = await moveCall<Coach>('gymBroCoach', owner, { action: 'plan', goals, location, days, minutes, experience, youth, equipment: gear, ...(input.gymName ? { gymName: input.gymName } : {}) });
      if (typeof result?.summary === 'string') { setCoach(result); remember(result); }
    } catch { setNotice('The AI coach could not answer right now, but your research-based plan is ready below.'); }
    finally { setThinking(false); }
  }

  const spare = gymEquipment.filter(([id]) => !gear.includes(id));
  return <section className="mv-panel mv-flow mv-aiplan" aria-labelledby="mv-aiplan-title">
    <div className="mv-aiplan__head"><span className="mv-aiplan__badge"><Sparkles aria-hidden/>AI plan</span>
      <h2 id="mv-aiplan-title">Build my plan</h2>
      <p>Find your gym, pick your goals, and get a week built on its real equipment and peer-reviewed research.</p></div>

    <div className="mv-step"><span className="mv-step__n">1</span><h3>Where do you train?</h3></div>
    <div className="mv-place-grid">{planLocations.map(([id, name, hint]) => <label key={id} className="mv-place" data-on={location === id || undefined}>
      <input type="radio" name="mv-place" checked={location === id} onChange={() => pickLocation(id)}/><b>{name}</b><small>{hint}</small></label>)}</div>

    {location === 'gym' && <div className="mv-gym">
      <form className="mv-gym__search" onSubmit={e => { e.preventDefault(); void findGym(); }}>
        <MapPin aria-hidden/><input aria-label="Gym name and city, or address" maxLength={160} value={place} onChange={e => setPlace(e.target.value)} placeholder="Gym name + city, or street address"/>
        <Button type="submit" size="sm" disabled={searching || place.trim().length < 3}>{searching ? <Loader2 className="animate-spin" aria-hidden/> : <Search aria-hidden/>}{searching ? 'Searching' : 'Find'}</Button>
      </form>
      {searching && <p className="mv-aiplan__typing"><Sparkles aria-hidden/>VYBE AI is looking up your gym's equipment<i/><i/><i/></p>}
      {gym && !searching && <article className="mv-gym__card">
        <div className="mv-gym__title"><span aria-hidden>🏟️</span><div><b>{gym.name}</b>{gym.address && <small>{gym.address}</small>}</div></div>
        <p>{gym.summary}</p>
        {gym.other.length > 0 && <p className="mv-gym__other">Also listed: {gym.other.join(' · ')}</p>}
        {gym.sources.length > 0 && <p className="mv-aiplan__cites">{gym.sources.map(s => <a key={s.uri} href={s.uri} target="_blank" rel="noopener noreferrer">{s.title || new URL(s.uri).hostname}<ExternalLink aria-hidden/></a>)}</p>}
        {gym.checkedAt > 0 && <small className="mv-gym__checked">Checked {new Date(gym.checkedAt).toLocaleDateString()} · always confirm on the floor</small>}
      </article>}
    </div>}

    <fieldset className="mv-gear"><legend>{location === 'gym' && gym ? 'Equipment at ' + gym.name : 'Equipment you have'} <small>Tap to remove</small></legend>
      <div className="mv-goal-grid">{gear.length ? gear.map(id => { const [, name, emoji] = label(id); return <button type="button" key={id} className="mv-goal" data-on onClick={() => toggleGear(id)} aria-label={'Remove ' + name}><span aria-hidden>{emoji}</span>{name}<X aria-hidden className="mv-gear__x"/></button>; })
        : <p className="mv-gear__empty">{location === 'home-bodyweight' ? 'Bodyweight only. Add anything you have.' : 'No equipment yet. Find your gym or add what you have.'}</p>}</div>
      <button type="button" className="mv-gear__add" aria-expanded={addOpen} onClick={() => setAddOpen(v => !v)}><Plus aria-hidden/>{addOpen ? 'Done adding' : 'Add equipment'}</button>
      {addOpen && <div className="mv-goal-grid mv-gear__spare">{spare.map(([id, name, emoji]) => <button type="button" key={id} className="mv-goal" onClick={() => toggleGear(id)}><span aria-hidden>{emoji}</span>{name}<Plus aria-hidden className="mv-gear__x"/></button>)}</div>}
    </fieldset>

    <div className="mv-step"><span className="mv-step__n">2</span><h3>What are your goals? <small>Pick up to 4</small></h3></div>
    <div className="mv-goal-grid" role="group" aria-label="Goals">{planGoals.map(([id, name, emoji]) => <label key={id} className="mv-goal" data-on={goals.includes(id) || undefined}>
      <input type="checkbox" checked={goals.includes(id)} onChange={() => toggleGoal(id)} disabled={!goals.includes(id) && goals.length >= 4}/>
      <span aria-hidden>{emoji}</span>{name}{goals.includes(id) && <Check aria-hidden className="mv-gear__x"/>}</label>)}</div>

    <div className="mv-step"><span className="mv-step__n">3</span><h3>Your schedule</h3></div>
    <div className="mv-sched">
      <div><span className="mv-sched__label">Days a week</span><div className="mv-seg" role="radiogroup" aria-label="Days a week">{[2, 3, 4, 5, 6].map(n => <label key={n}><input type="radio" name="mv-days" checked={days === n} onChange={() => setDays(n)}/>{n}</label>)}</div></div>
      <div><span className="mv-sched__label">Minutes per workout</span><div className="mv-seg" role="radiogroup" aria-label="Minutes per workout">{([15, 30, 45, 60] as const).map(n => <label key={n}><input type="radio" name="mv-minutes" checked={minutes === n} onChange={() => setMinutes(n)}/>{n}</label>)}</div></div>
      <div><span className="mv-sched__label">Experience</span><div className="mv-seg" role="radiogroup" aria-label="Experience">{([['new', 'New'], ['some', 'Some'], ['experienced', 'Pro']] as const).map(([id, name]) => <label key={id}><input type="radio" name="mv-exp" checked={experience === id} onChange={() => setExperience(id)}/>{name}</label>)}</div></div>
    </div>

    <Button size="lg" className="mv-aiplan__go" onClick={generate} disabled={thinking}>{plan ? <RefreshCw aria-hidden/> : <Sparkles aria-hidden/>}{plan ? 'Rebuild my plan' : 'Generate my AI plan'}</Button>
    {notice && <p role="status" className="mv-aiplan__notice">{notice}</p>}

    {plan && <div className="mv-aiplan__result" key={JSON.stringify(plan.input)}>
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
