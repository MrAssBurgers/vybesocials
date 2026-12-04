import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import { canUseMove } from '@/features/move/movePreview';
import { Navigate, useSearchParams } from 'react-router-dom';
import { GymBro,shareProgress,type BuddyPlan } from '@/features/move/GymBro';
import { MoveCoach } from '@/features/move/MoveCoach';
import { MovePlanShare,readSharedPlan } from '@/features/move/MovePlanShare';
import { FitnessSettings,MoveRankings,ScoreCard } from '@/features/move/MoveProgress';
import { RhythmRing,weeklyRhythm } from '@/features/move/MoveRhythm';
import { MoveMilestones } from '@/features/move/MoveMilestones';
import { moveCall,defaultSettings,type ScoreSummary } from '@/features/move/moveService';
import { useMoveAwards } from '@/features/move/useMoveAwards';
import { MoveAudioProvider } from '@/features/move/MoveAudio';
import { MoveReceipt } from '@/features/move/MoveReceipt';
import { Activity, Apple, ArrowLeft, ArrowRight, CheckCheck, CirclePause, Clock3, Dumbbell, Flame, History, Layers, Medal, Settings2, Sparkles, Sun, Timer, TrendingUp, Users, Zap, type LucideIcon } from 'lucide-react';
import { FitnessToday } from '@/features/move/FitnessToday';
import { FitnessFuel } from '@/features/move/FitnessFuel';
import { ExerciseLibrary } from '@/features/move/ExerciseLibrary';
import { FitnessRecords } from '@/features/move/FitnessRecords';
import { useFitnessDay } from '@/features/move/fitnessDay';
import { ExerciseThumb } from '@/features/move/ExerciseMotion';
import { moveRoutines, exerciseCatalog, finishPartial, isEmptySession, type MoveCustomExercise } from '@/features/move/moveWorkout';
import { loadGymProfile, type GymProfile } from '@/features/move/moveGym';
import { AreaSwitch, StartingAreaPicker, markAreaOpened } from '@/components/home/VybeAreas';
import { readAreaPreference, saveAreaPreference, type AreaPreference } from '@/features/move/fitnessDay';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { useMoveJournal } from '@/features/move/useMoveJournal';
import { type MoveSession } from '@/features/move/moveWorkout';
import { MoveSessionView, MoveSummary } from '@/features/move/MoveSessionView';
import { MoveSetup } from '@/features/move/MoveSetup';
import { MoveImport } from '@/features/move/MoveImport';
import { MoveAIPlan, PLAN_SAVED_EVENT, upgradeSavedPlan } from '@/features/move/MoveAIPlan';
import { MoveNextTargets, NextTarget } from '@/features/move/MoveNextTargets';
import { cleanSavedWorkouts, plannedRoutine, type SavedPlanWorkouts } from '@/features/move/movePlanEngine';
const BirthdayReview = lazy(() => import('@/components/friends/DiscoveryBirthdayReview'));
import '@/features/move/move-workout.css';
import '@/features/move/move-motion.css';
import '@/features/move/move-redesign.css';
import '@/features/move/move-fitness.css';
import '@/features/move/move-fitness-motion.css';
import { CountUp } from '@/features/move/moveMotion';
import { calculateAgeFromDateOfBirth } from '@/lib/adPrivacy';
import { getDocument } from '@/lib/firebase/firestoreDb';
import { BetaBadge } from '@/components/ui/beta-badge';

const formatSetCount = (n: number) => n + (n === 1 ? ' set' : ' sets');
// Main sections. Coach and Settings open from the header so they are one tap away everywhere.
const dashboardTabs: Array<[string, LucideIcon]> = [['Today', Sun], ['Train', Dumbbell], ['Fuel', Apple], ['Progress', TrendingUp], ['Community', Users]];
const HISTORY_PREVIEW = 4;
function weekSets(entries: MoveSession[], now = new Date()) {
  const monday = new Date(now); monday.setHours(0,0,0,0); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return entries.reduce((n, s) => n + s.logs.filter(l => l.at >= monday.getTime()).length, 0);
}

export default function WorkoutPage() {
  const { user, profile } = useAuth();
  const [query]=useSearchParams();
  if (user && !canUseMove(user.id)) return <Navigate to="/home" replace/>;
  if (!user || !profile || profile.user_id !== user.id) return <main className="mv-page page-scroll-fix"><p role="status">Opening your workout profile…</p></main>;
  return <MoveWorkspace key={JSON.stringify([user.id,profile.id,query.toString()])} uid={user.id} profileId={profile.id}/>;
}

export function MoveWorkspace({uid, profileId}: {uid: string; profileId: string}) {
  const [params]=useSearchParams();
  const owner={uid,profileId};
  const lastLane=useRef(0);
  const [tab,setTab]=useState(params.has('buddy')||params.has('lobby')?'Community':params.has('score')?'Progress':readSharedPlan(params)?'Train':'Today');
  const fitnessDay=useFitnessDay(owner);
  const [areaPreference,setAreaPreference]=useState<AreaPreference>(()=>readAreaPreference(uid));
  useEffect(()=>{markAreaOpened();},[]);
  const [aiPlan,setAiPlan]=useState<SavedPlanWorkouts|null>(null);
  const [preset,setPreset]=useState<(BuddyPlan & {equipment?:string[];custom?:MoveCustomExercise[];title?:string})|undefined>();
  const [gym,setGym]=useState<GymProfile|null>(null);
  // Workouts default to the equipment saved for your gym.
  useEffect(()=>{let live=true;void loadGymProfile(owner).then(g=>{if(live)setGym(g);});return()=>{live=false;};},[uid,profileId]);
  // The plan generator's workouts become the next workout on Today.
  const [savedPlan,setSavedPlan]=useState<unknown>(null);
  useEffect(()=>{let live=true;const load=()=>{void getDocument('profiles/'+profileId+'/move_preferences','saved-plan').then(p=>{if(live){setSavedPlan(p);setAiPlan(cleanSavedWorkouts(p));}}).catch(()=>{});};
    load();window.addEventListener(PLAN_SAVED_EVENT,load);return()=>{live=false;window.removeEventListener(PLAN_SAVED_EVENT,load);};},[profileId]);
  const [room,setRoom]=useState<string|null>(null);
  const buddyKey=(id:string)=>'vybe.move.buddy.'+JSON.stringify([uid,profileId,id]);
  function bindRoom(id:string,roomId:string|null){
    try{if(roomId)localStorage.setItem(buddyKey(id),roomId);else localStorage.removeItem(buddyKey(id));}catch{/* The server still owns membership. */}
    setRoom(roomId);
  }
  function openEntry(id:string){
    let linked=null;
    try{linked=localStorage.getItem(buddyKey(id));}catch{/* Storage is optional. */}
    setRoom(linked);setSelectedId(id);
  }
  const [socialNotice,setSocialNotice]=useState('');
  const [summary,setSummary]=useState<ScoreSummary|null>(null);
  const [otherScore,setOtherScore]=useState<ScoreSummary|null>(null);
  const [settings,setSettings]=useState(defaultSettings);
  const [scoreRevision,refreshScore]=useState(0);
  const awards=useMoveAwards(owner,()=>refreshScore(n=>n+1));
  const target=params.get('score');
  useEffect(()=>{
    let live=true;
    moveCall<ScoreSummary>('moveFitness',owner,{action:'summary'}).then(r=>{if(live){setSummary(r);if(r.settings)setSettings(r.settings);}}).catch(()=>{});
    setOtherScore(null);
    if(target&&target!==profileId)moveCall<ScoreSummary>('moveFitness',owner,{action:'summary',target}).then(r=>{if(live)setOtherScore(r);}).catch(()=>{});
    return ()=>{live=false;};
  },[uid,profileId,target,scoreRevision]);
  const journal = useMoveJournal(uid,profileId);
  const [setup, setSetup] = useState(false);
  const [selectedId, setSelectedId] = useState<string|null>(null);
  const [writeError, setWriteError] = useState('');
  const [failed, setFailed] = useState<MoveSession|null>(null);
  const [youth, setYouth] = useState(true);
  // Without a saved birthday, Fitness keeps teen-safe limits. Adding one unlocks adult progressions.
  const [ageKnown, setAgeKnown] = useState(true);
  const [birthday, setBirthday] = useState(false);
  const [ageRevision, setAgeRevision] = useState(0);
  const [ageReady, setAgeReady] = useState(false);
  // A plan saved by an older planner is rebuilt once, so its workouts follow the goal's moves, order and dose.
  const upgradeTried = useRef(false);
  useEffect(() => {
    if (!ageReady || !savedPlan || upgradeTried.current) return;
    upgradeTried.current = true;
    void upgradeSavedPlan(owner, youth, savedPlan).catch(() => {});
  }, [ageReady, savedPlan, youth, owner]);
  const [busy, setBusy] = useState(false);
  const [allHistory, setAllHistory] = useState(false);
  const writing = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  // Workouts that were opened and closed without a single set (for example, replaced by a new plan) stay out of history and stats.
  const entries = journal.entries.filter(item => !isEmptySession(item));
  const active = journal.entries.find(item => item.status === 'active');
  // An untouched workout from an older plan or an earlier day gives way to the plan you have now.
  const stale = !!active && active.logs.length === 0 && !(active.cardio && active.cardio.seconds > 0) &&
    ((aiPlan?.updatedAt ?? 0) > active.startedAt || new Date(active.startedAt).toDateString() !== new Date().toDateString());
  const current = stale ? undefined : active;
  const selected = journal.entries.find(item => item.id === selectedId);
  const history = entries.filter(item => item.status !== 'active');
  const screenKey = setup ? 'setup' : selected ? selected.id + ':' + selected.phase + ':' + selected.exerciseIndex : 'dashboard';
  const lastScreen = useRef(screenKey);
  useEffect(() => {
    let current = true;
    void getDocument<{user_id: string; date_of_birth?: string}>('profile_private',profileId).then(record => {
      const age = record?.user_id === uid && record.date_of_birth ? calculateAgeFromDateOfBirth(record.date_of_birth) : null;
      if (current) { setYouth(age == null || age < 18); setAgeKnown(age != null); setAgeReady(true); }
    }).catch(() => { if (current) setAgeReady(true); });
    return () => { current = false; };
  }, [profileId,uid,ageRevision]);

  useEffect(() => {
    if (screenKey !== lastScreen.current) title.current?.focus();
    lastScreen.current = screenKey;
  }, [screenKey]);

  async function save(session: MoveSession) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setWriteError('');
    try {
      if (await journal.save(session)) {
        const previous=journal.entries.find(item=>item.id===session.id);
        if (!previous && session.phase==='warmup') awards.request(session,null);
        if(previous && (session.skipped?.length??0)>(previous.skipped?.length??0))awards.skip(session);
        if (previous && session.logs.length===previous.logs.length+1) awards.request(session,session.logs.length-1);
        if(room)bindRoom(session.id,room);
        if(room)void shareProgress(owner,room,session).then(()=>setSocialNotice('')).catch(()=>setSocialNotice('Your workout is saved. Buddy progress could not sync.'));
        setFailed(null);
        setSelectedId(session.id);
        setSetup(false);
      } else { setFailed(session); setWriteError('This change could not be saved. Try again before leaving.'); }
    } catch { setFailed(session); setWriteError('This change could not be saved. Try again before leaving.'); }
    finally { writing.current = false; setBusy(false); }
  }
  function dashboard() { setSelectedId(null); setSetup(false); setWriteError(''); setFailed(null); setTab('Today'); }
  /** Close an untouched workout so the plan you pick next replaces it. Logged sets are never discarded. */
  async function closeEmpty(session: MoveSession) {
    if (session.logs.length > 0) return false;
    try { if (await journal.save(finishPartial(session))) return true; } catch { /* reported below */ }
    setSocialNotice('Your earlier workout could not be closed. Check your connection and try again.');
    return false;
  }
  async function openPlan(plan:BuddyPlan & {custom?:MoveCustomExercise[];title?:string},equipment?:string[]) {
    if(plan.sessionId&&plan.roomId){
      const linked=journal.entries.find(s=>s.id===plan.sessionId);
      if(!linked){setSocialNotice('Your personal workout has not synced yet. Refresh your journal before joining.');return;}
      bindRoom(linked.id,plan.roomId);setSelectedId(linked.id);return;
    }
    // A workout you opened but never logged gets replaced by the one you just picked.
    if(active && !plan.roomId && active.logs.length===0 && !(active.cardio && active.cardio.seconds>0)){
      if(!await closeEmpty(active))return;
    } else if(active){
      if(plan.roomId && active.routine!==plan.routine){setSocialNotice('Finish or save your current workout before joining a different plan.');return;}
      bindRoom(active.id,plan.roomId??null);setSelectedId(active.id);
      if(plan.roomId)void shareProgress(owner,plan.roomId,active).catch(()=>setSocialNotice('Could not sync buddy progress.'));
      return;
    }
    // A planned workout already fits your gear: keep every machine and weight it names so nothing swaps to a bodyweight move.
    const gear=plan.custom?.length?[...new Set([...(equipment??[]),...plan.custom.flatMap(e=>exerciseCatalog[e.exerciseId]?.equipment??[])])]:equipment;
    setRoom(plan.roomId??null);setPreset({...plan,equipment:gear});setSetup(true);setSelectedId(null);
  }
  const plan=preset??readSharedPlan(params)??{routine:'A' as const,minutes:30};
  const openBuddy=(p:BuddyPlan)=>{setPreset(p);setSelectedId(null);setSetup(false);setTab('Community');};
  const syncLabels = {loading:'Checking your account',synced:'Saved to your account',pending:'Saved on this device · sync pending',syncing:'Syncing to your account',offline:'Offline · sync pending',conflict:'Two copies need review',error:'Sync needs attention'};
  const historyCard = <section className="mv-panel mv-history">
    <div className="mv-line"><h2>Workout history</h2><History aria-hidden/></div>
    {history.length === 0 ? <p>Your finished and partial workouts will appear here.</p> :
      <ul className="mv-history-list">{(allHistory ? history : history.slice(0, HISTORY_PREVIEW)).map(item => <li key={item.id}><button type="button" onClick={() => openEntry(item.id)}>
        {item.status === 'completed' ? <CheckCheck aria-hidden/> : <CirclePause aria-hidden/>}
        <span><strong>Workout {item.routine}</strong><small>{new Date(item.startedAt).toLocaleDateString(undefined,{month:'short',day:'numeric'})} · {formatSetCount(item.logs.length)} · {item.status === 'partial' ? 'Partial' : 'Completed'}{item.provenance === 'imported' ? ' · Imported' : ''}</small></span><ArrowRight aria-hidden/>
      </button></li>)}</ul>}
    {history.length > HISTORY_PREVIEW && <button type="button" className="mv-more" aria-expanded={allHistory} onClick={() => setAllHistory(v => !v)}>{allHistory ? 'Show fewer' : 'Show all ' + history.length + ' workouts'}</button>}
    {journal.entries.filter(item => item.status === 'active' && item.id !== active?.id).map(item => <Button variant="outline" key={item.id} onClick={() => openEntry(item.id)}>Resume workout {item.routine} · {new Date(item.startedAt).toLocaleDateString()}</Button>)}
  </section>;
  // Coach and Settings live in the header, so the tab marker fades out where it was instead of sliding away.
  const tabIndex = dashboardTabs.findIndex(([name]) => name === tab);
  if (tabIndex >= 0) lastLane.current = tabIndex;
  const laneIndex = lastLane.current;
  const heading = setup ? 'Get ready' : selected ? (selected.status === 'active' ? 'Your session' : 'Session recap') : 'VYBE MOVE';
  return <MoveAudioProvider enabled={settings.sounds}><main className="mv-page page-scroll-fix" data-celebrations={settings.celebrations}>
    <div className="mv-wrap" data-view={setup || selected ? 'session' : 'dashboard'}>
      {setup || selected ? <button type="button" className="mv-back" onClick={dashboard}><ArrowLeft aria-hidden/>Workout dashboard</button> :
        <AreaSwitch />}
      <header className="mv-title"><div className="mv-title__row"><div className="mv-brand"><Activity aria-hidden/><span>{setup || selected ? 'VYBE MOVE' : 'Training'}</span><BetaBadge /></div>
        {summary?.visible && summary.points != null && !setup && !selected && <button type="button" className="mv-score-chip" onClick={()=>setTab('Progress')} aria-label={'Move Score ' + summary.points + ', fitness level ' + (summary.level ?? 1) + '. Open progress'}>
          <Medal aria-hidden/><b><CountUp value={summary.points}/></b><span>Lv {summary.level ?? 1}</span></button>}
        {!setup && !selected && <div className="mv-headtools">
          <button type="button" className="mv-headbtn" aria-pressed={tab==='Coach'} onClick={()=>setTab(tab==='Coach'?'Today':'Coach')}><Sparkles aria-hidden/><span>Coach</span></button>
          <button type="button" className="mv-headbtn" aria-pressed={tab==='You'} aria-label="Fitness settings" onClick={()=>setTab(tab==='You'?'Today':'You')}><Settings2 aria-hidden/></button></div>}</div>
        <h1 ref={title} tabIndex={-1}>{heading}</h1></header>
      {(!journal.ready && !journal.entries.length) ? <p role="status">Loading workouts…</p> : <>
        {!setup&&!selected&&<nav className="mv-tabs mv-tabs--five" aria-label="Fitness sections" data-no-auto-contrast style={{'--tab-i': laneIndex} as CSSProperties} data-lane={dashboardTabs.some(([name]) => name === tab) || undefined}>
          <span className="mv-tabs__lane" aria-hidden="true"/>{dashboardTabs.map(([name,Icon])=><button key={name} aria-pressed={name===tab} aria-current={name===tab?'page':undefined} onClick={()=>setTab(name)}><Icon aria-hidden/>{name}</button>)}</nav>}
        <div className="mv-scene" key={setup ? 'setup' : selected ? 'session-' + selected.id : tab} data-scene={setup ? 'setup' : selected ? 'session' : tab}>
        {setup ? <MoveSetup entries={entries} preset={preset} gym={gym} onStart={save} onCancel={dashboard} busy={busy} youth={youth}/> :
          selected ? (selected.status === 'active' ? <MoveSessionView session={selected} history={entries} youth={youth} busy={busy || journal.conflicts.some(item => item.id === selected.id)} change={save}/> : <MoveSummary session={selected} history={entries} youth={youth} busy={busy} change={save}/>) :
          tab==='Community'?<div className="mv-flow mv-tab-pane"><GymBro owner={owner} initialFriend={params.get('buddy')??undefined} plan={plan} onTrain={openPlan} activeRoom={room} onBind={setRoom} onLeave={()=>setRoom(null)}/><MoveRankings owner={owner}/></div>:
          tab==='Fuel'?<FitnessFuel owner={owner} youth={youth}/>:
          tab==='Coach'?<MoveCoach owner={owner} progress={weeklyRhythm(entries)} style={settings.style} onPlan={openPlan}/>:
          tab==='Train'?<div className="mv-flow mv-tab-pane"><MoveAIPlan owner={owner} youth={youth} onStart={openPlan}/><MoveNextTargets entries={entries} plan={aiPlan} youth={youth} onAddBirthday={ageKnown ? undefined : () => setBirthday(true)}/><ExerciseLibrary owner={owner} entries={entries} ownedGear={aiPlan?.equipment.length?aiPlan.equipment:gym?.equipment??[]}/><MovePlanShare owner={owner} plan={plan} onStart={openPlan} onBuddy={openBuddy}/><MoveImport entries={journal.entries} onSave={journal.save}/></div>:
          tab==='You'?<div className="mv-flow mv-tab-pane"><FitnessSettings key={JSON.stringify(settings)} owner={owner} settings={settings} onSave={setSettings}/>
            <section className="mv-panel mv-flow"><StartingAreaPicker legend="When VYBE opens, start in" value={areaPreference} onChange={v=>{setAreaPreference(v);saveAreaPreference(uid,v);}}/><p className="mv-soft mv-small">Saved on this device. You can always switch between Social and Fitness at the top.</p></section></div>:
          tab==='Progress'?<div className="mv-flow mv-tab-pane"><ScoreCard summary={target&&target!==profileId?otherScore:summary}/>
            <FitnessRecords entries={entries}/><MoveMilestones entries={entries}/>{historyCard}</div>:
            <FitnessToday uid={uid} fitness={fitnessDay} entries={entries} plan={aiPlan} hasActive={!!current} onTab={setTab} onCoach={()=>setTab('Coach')}
              history={historyCard} highlights={<>{(() => { const r = weeklyRhythm(entries); return <ul className="mv-stats" aria-label="Your training stats">
                <li><Flame aria-hidden/><b><CountUp value={r.finished} fromZero/></b><span>Workouts done</span></li>
                <li><Layers aria-hidden/><b><CountUp value={weekSets(entries)} fromZero/></b><span>Sets this week</span></li>
                <li><Timer aria-hidden/><b><CountUp value={r.cardioMinutes} fromZero/></b><span>Cardio min</span></li></ul>; })()}<RhythmRing entries={entries}/></>}
              hero={(() => { const r = current ? current.routine : plannedRoutine(aiPlan, entries); const planned = !current ? aiPlan?.workouts[r] : undefined;
                const ids = current ? current.plan.map(p => p.exerciseId) : planned ? planned.custom.map(e => e.exerciseId) : moveRoutines[r];
                const start = () => { if (current) { openEntry(current.id); return; }
                  if (planned) { void openPlan({ routine: r, minutes: aiPlan!.minutes, custom: planned.custom, title: planned.title }, aiPlan!.equipment.length ? aiPlan!.equipment : undefined); return; }
                  void (async () => { if (active && !await closeEmpty(active)) return; setRoom(null); setPreset(undefined); setSetup(true); })(); };
                return <section className="mv-hero" data-active={!!current || undefined}>
                <div className="mv-lanes" aria-hidden="true"><i/><i/><i/><i/></div>
                <div className="mv-kicker"><Dumbbell aria-hidden/>{current ? 'In progress' : 'Guided strength'}</div>
                <h2>{current ? 'Pick up where you left off.' : 'Your next workout.'}</h2>
                <p>{current ? 'Workout ' + current.routine + ' · ' + formatSetCount(current.logs.length) + ' logged' : stale ? 'Your plan changed, so this is the updated workout.' : 'Choose a strength session that fits your time and equipment.'}</p>
                <div className="mv-hero__plan" role="group" aria-label={'Workout ' + r + ' movements'}>
                  <span className="mv-hero__tag">{planned ? planned.title : 'Workout ' + r}{planned ? ' · from your plan' : ''}</span>
                  <ul className="mv-hero__chips" aria-label="Workout details"><li><Layers aria-hidden/>{ids.length} moves</li>{current ? <li><Flame aria-hidden/>{formatSetCount(current.logs.length)} done</li> : <li><Timer aria-hidden/>{planned ? aiPlan!.minutes : entries[0]?.availableMinutes ?? 30} min</li>}</ul>
                  <ul>{ids.slice(0,6).map((id, i) => <li key={id} data-done={current ? current.logs.some(l => l.planIndex === i) || undefined : undefined}><ExerciseThumb id={id}/><span className="mv-hero__name">{exerciseCatalog[id]?.name}</span>
                    {!current && <NextTarget entries={entries} id={id} target={planned?.custom[i]?.target} unit={entries[0]?.unit ?? 'lb'} youth={youth}/>}</li>)}</ul></div>
                {current && <div className="mv-hero__meter" aria-hidden="true"><i style={{width: 100 * current.logs.length / Math.max(1, current.plan.reduce((n, p) => n + p.sets, 0)) + '%'}}/></div>}
                <Button size="lg" className="mv-cta" onClick={start}>{current ? 'Resume workout' : 'Start a workout'}<ArrowRight aria-hidden/></Button>
              </section>; })()}/>}
        </div>
      </>}
      {birthday && <Suspense fallback={null}><BirthdayReview onClose={() => setBirthday(false)} onSaved={() => { setBirthday(false); setAgeRevision(n => n + 1); }}/></Suspense>}
      {selected&&selected.status!=='active'&&<MovePlanShare owner={owner} plan={{routine:selected.routine,minutes:selected.availableMinutes??30}} session={selected} onStart={openPlan} onBuddy={openBuddy}/>}
      {selected&&selected.status!=='active'&&<MoveReceipt key={selected.id} owner={owner} session={selected} revision={scoreRevision}/>}
      {selected&&room&&<GymBro owner={owner} plan={plan} onTrain={openPlan} session={selected} activeRoom={room} onBind={setRoom} onLeave={()=>bindRoom(selected.id,null)}/>}
      {selected&&awards.notice&&<div className="mv-feedback" data-xp={awards.notice.startsWith('+') || undefined} key={awards.notice} role="status">{awards.notice.startsWith('+')&&<Zap aria-hidden/>}{awards.notice}{awards.retry&&<Button variant="outline" onClick={awards.retry}>Retry XP</Button>}</div>}
      {socialNotice&&<p role="status">{socialNotice}</p>}
      <div className="mv-sync" role="status" data-state={journal.syncState}><Clock3 aria-hidden/>{syncLabels[journal.syncState]}</div>
      {(writeError || journal.error) && <div className="mv-panel mv-flow" role="alert"><p>{writeError || journal.error}</p><Button variant="outline" onClick={() => failed ? save(failed) : journal.retry()}>{failed ? 'Retry save' : 'Retry sync'}</Button></div>}
      {journal.conflicts.map(item => <article key={item.id} className="mv-panel mv-flow"><h2>Choose a workout copy</h2><p>Workout {item.local.routine} was edited on two devices. Your copy has {item.local.logs.length} sets. {item.remote ? 'The account copy has ' + item.remote.logs.length + ' sets.' : 'The account copy was removed.'}</p><div className="mv-actions"><Button onClick={() => journal.resolveConflict(item.id,'local')}>Keep this device’s copy</Button><Button variant="outline" onClick={() => journal.resolveConflict(item.id,'remote')}>Use account copy</Button></div></article>)}
    </div>
  </main></MoveAudioProvider>;
}
