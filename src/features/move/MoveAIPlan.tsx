import { useEffect, useState } from 'react';
import { BookOpen, Check, Dumbbell, ExternalLink, Footprints, Loader2, LocateFixed, MapPin, Moon, Play, Plus, RefreshCw, Search, Sparkles, StretchHorizontal, X, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { moveCall, type MoveOwner } from './moveService';
import type { BuddyPlan } from './GymBro';
import { buildWeeklyPlan, gymEquipment, planGoals, planLocations, planSources, planWorkouts, validPlanInput, type GymEquipmentId, type PlanWorkout, type PlanDayKind, type PlanExperience, type PlanGoal, type PlanInput, type PlanLocation, type WeeklyPlan } from './movePlanEngine';
import { loadGymProfile, lookUpGym, lookUpGymNear, saveGymProfile, type GymProfile } from './moveGym';
import { exerciseCatalog } from './moveWorkout';
import { setDocument } from '@/lib/firebase/firestoreDb';

/** Other MOVE views reload the saved plan when this fires. */
export const PLAN_SAVED_EVENT = 'vybe-move-plan-saved';

type Coach = { summary: string; tips: string[] };
const dayIcon: Record<PlanDayKind, typeof Dumbbell> = { strength: Dumbbell, cardio: Footprints, intervals: Zap, mobility: StretchHorizontal, rest: Moon };
const storageKey = (owner: MoveOwner) => 'vybe.move.aiPlan.' + JSON.stringify([owner.uid, owner.profileId]);
const presetGear: Record<PlanLocation, GymEquipmentId[]> = { gym: [], 'home-dumbbells': ['dumbbells'], 'home-bodyweight': [], outdoors: ['turf'] };
const label = (id: GymEquipmentId) => gymEquipment.find(([key]) => key === id)!;
/** Version 5: the goal sets each workout's moves, order, sets, reps and rest. */
export const SAVED_PLAN_VERSION = 5;
const scheduleOf = (plan: WeeklyPlan) => plan.week.map(d => ({ kind: d.kind, title: d.title, minutes: d.minutes, ...(d.routine ? { routine: d.routine } : {}) }));
const dayKey = (d: unknown) => { const v = (d ?? {}) as Record<string, unknown>; return [v.kind, v.title, v.minutes, v.routine ?? ''].join('|'); };

/** The `move_preferences/saved-plan` document for a weekly plan; Start and the Today card read it. */
function savedPlanDoc(next: WeeklyPlan, list: PlanWorkout[]) {
  const first = list[0];
  return { routine: first.routine, minutes: next.input.minutes, days: Math.min(3, Math.max(1, next.strengthDays)), title: first.title, custom: first.exercises,
    workouts: Object.fromEntries(list.map(w => [w.routine, { title: w.title, custom: w.exercises }])), source: 'ai-plan', equipment: next.equipment,
    schedule: scheduleOf(next), updatedAt: Date.now(), version: SAVED_PLAN_VERSION };
}

/**
 * Rebuilds a plan saved by an older version of the planner, so its workouts follow the current goal rules.
 * Only when this device's saved plan answers produce the same week, minutes and equipment, so a plan
 * made elsewhere is never replaced.
 */
export async function upgradeSavedPlan(owner: MoveOwner, youth: boolean, saved: unknown): Promise<boolean> {
  const doc = saved as Record<string, unknown> | null;
  if (!doc || doc.source !== 'ai-plan' || Number(doc.version) >= SAVED_PLAN_VERSION) return false;
  let input: PlanInput;
  try { input = { ...JSON.parse(localStorage.getItem(storageKey(owner)) ?? 'null')?.input, youth }; } catch { return false; }
  if (!validPlanInput(input)) return false;
  const next = buildWeeklyPlan(input);
  const list = planWorkouts(next);
  const sameWeek = Array.isArray(doc.schedule) && doc.schedule.map(dayKey).join(',') === scheduleOf(next).map(dayKey).join(',');
  const sameGear = Array.isArray(doc.equipment) && [...doc.equipment].sort().join(',') === [...next.equipment].sort().join(',');
  if (!list.length || !sameWeek || !sameGear || Number(doc.minutes) !== input.minutes) return false;
  await setDocument('profiles/' + owner.profileId + '/move_preferences', 'saved-plan', savedPlanDoc(next, list), false);
  window.dispatchEvent(new Event(PLAN_SAVED_EVENT));
  return true;
}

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
  const [applied, setApplied] = useState('');
  const workouts: PlanWorkout[] = plan ? planWorkouts(plan) : [];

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

  async function findGym(near = false) {
    if (!near && place.trim().length < 3) { setNotice('Type your gym name and city, or its address.'); return; }
    setSearching(true); setNotice('');
    try {
      const found = near ? await lookUpGymNear(owner, place) : await lookUpGym(owner, place.trim());
      setGym(found); setGear(found.equipment); setLocation('gym');
      void saveGymProfile(owner, found);
      if (!found.equipment.length) setAddOpen(true);
    } catch (error) { setNotice(error instanceof Error && error.message ? error.message : 'Gym lookup is unavailable right now. Add your equipment yourself.'); setAddOpen(true); }
    finally { setSearching(false); }
  }
  function keepGear() { if (gym) { const next = { ...gym, equipment: gear }; setGym(next); void saveGymProfile(owner, next); } }

  /** Writes this plan's workouts into My plan, so Start and the Today card use them. */
  async function applyPlan(next: ReturnType<typeof buildWeeklyPlan>) {
    const list = planWorkouts(next);
    if (!list.length) return;
    const first = list[0];
    try {
      await setDocument('profiles/' + owner.profileId + '/move_preferences', 'saved-plan', savedPlanDoc(next, list), false);
      setApplied('Your workouts now follow this plan: ' + first.dose + '. ' + first.focus);
      window.dispatchEvent(new Event(PLAN_SAVED_EVENT));
    } catch { setApplied('Your plan is ready below, but it could not be saved to your account. Try again.'); }
  }

  async function generate() {
    const input: PlanInput = { goals, location, days, minutes, experience, youth, equipment: gear, ...(location === 'gym' && gym ? { gymName: gym.name } : {}) };
    if (!validPlanInput(input)) { setNotice('Pick 1 to 4 goals.'); return; }
    keepGear();
    const next = buildWeeklyPlan(input);
    setPlan(next); setCoach(null); setNotice(''); setApplied(''); setThinking(true);
    void applyPlan(next);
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
      <button type="button" className="mv-gym__near" disabled={searching} onClick={() => void findGym(true)}><LocateFixed aria-hidden/>Use my location{place.trim().length >= 3 ? ' to find ' + place.trim().slice(0, 40) : ' to find the nearest gym'}</button>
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
        {d.routine && <Button size="sm" aria-label={'Start ' + d.day + ' workout ' + d.routine} onClick={() => { const w = workouts.find(x => x.routine === d.routine); onStart({ routine: d.routine!, minutes: d.minutes, days: Math.min(3, Math.max(1, plan.strengthDays)) as 1 | 2 | 3, ...(w ? { custom: w.exercises, title: w.title } : {}) }, plan.equipment); }}><Play aria-hidden/>Start</Button>}
      </li>; })}</ol>
      {applied && <p role="status" className="mv-aiplan__applied"><Check aria-hidden/>{applied}</p>}
      {workouts.length > 0 && <div className="mv-aiplan__workouts"><h3><Dumbbell aria-hidden/>Your workouts</h3>
        <p className="mv-soft mv-small">Built for your goal: {workouts[0].dose}. {workouts[0].focus}</p>
        {workouts.map(w => <article key={w.routine}><b>Workout {w.routine}</b><ul>{w.exercises.map(e => <li key={e.exerciseId}>
          <span>{exerciseCatalog[e.exerciseId]?.name ?? e.exerciseId}</span><small>{e.sets} x {e.target}{exerciseCatalog[e.exerciseId]?.measure === 'seconds' ? ' s' : ''}</small></li>)}</ul></article>)}
        <p className="mv-aiplan__cites">Sets and reps from <a href={planSources.acsm2009.url} target="_blank" rel="noopener noreferrer">ACSM</a>, <a href={planSources.schoenfeld2017.url} target="_blank" rel="noopener noreferrer">Schoenfeld 2017</a> and <a href={planSources.faigenbaum2009.url} target="_blank" rel="noopener noreferrer">NSCA youth guidance</a>. They adapt to your equipment.</p></div>}
      <div className="mv-aiplan__why"><h3><BookOpen aria-hidden/>Why this works</h3>
        {plan.insights.map(item => <article key={item.title}><b>{item.title}</b><p>{item.body}</p>
          <p className="mv-aiplan__cites">{item.sources.map(id => <a key={id} href={planSources[id].url} target="_blank" rel="noopener noreferrer">{planSources[id].label}</a>)}</p></article>)}</div>
      <details className="mv-details"><summary>Research references ({plan.sources.length})</summary>
        <ol className="mv-aiplan__refs">{plan.sources.map(id => <li key={id}><a href={planSources[id].url} target="_blank" rel="noopener noreferrer">{planSources[id].citation}</a></li>)}</ol></details>
      <p className="mv-aiplan__fine">General fitness education, not medical advice. VYBE never sets calorie or body-fat targets.</p>
    </div>}
  </section>;
}
