import {MOVE_OWNER_PREVIEW} from './movePreview';
import {useEffect,useState} from 'react';
import {Bookmark,Dumbbell,Play,RotateCcw,Share2,Users} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {ExerciseThumb} from './ExerciseMotion';
import {getDocument,setDocument} from '@/lib/firebase/firestoreDb';
import {exerciseCatalog,moveRoutines,type MoveCustomExercise,type MoveSession} from './moveWorkout';
import type {BuddyPlan} from './GymBro';
import type {MoveOwner} from './moveService';
import {SendWorkoutCard} from './MoveSharing';
import {MoveCalendar} from './MoveCalendar';

export {readSharedPlan} from './moveCards';
type SavedPlan = BuddyPlan & {custom?:MoveCustomExercise[];title?:string};
export function MovePlanShare({owner,plan,onStart,onBuddy,session}:{owner:MoveOwner;plan:BuddyPlan;onStart:(p:SavedPlan)=>void;onBuddy:(p:BuddyPlan)=>void;session?:MoveSession}) {
  const [routine,setRoutine]=useState(plan.routine);
  const [minutes,setMinutes]=useState(plan.minutes);
  const [summary,setSummary]=useState(false);
  const [milestone,setMilestone]=useState(false);
  const [kind,setKind]=useState(plan.days?'week':plan.swap?'swap':'template');
  const [days,setDays]=useState<1|2|3>(plan.days??2);
  const [swap,setSwap]=useState(plan.swap??'bodyweight-squat');
  const [preview,setPreview]=useState(false);
  const [notice,setNotice]=useState('');
  const [saved,setSaved]=useState<SavedPlan|null>(null);
  const location='profiles/'+owner.profileId+'/move_preferences';
  useEffect(()=>{let live=true;getDocument<SavedPlan>(location,'saved-plan').then(p=>{if(live&&p&&['A','B'].includes(p.routine)&&[15,30,45,60].includes(p.minutes))setSaved({...p,custom:Array.isArray(p.custom)?p.custom.filter(e=>e&&typeof e.exerciseId==='string'&&Number.isFinite(e.sets)&&Number.isFinite(e.target)).slice(0,6):undefined,title:typeof p.title==='string'?p.title.slice(0,60):undefined});}).catch(()=>{});return ()=>{live=false;};},[location]);
  const copy:BuddyPlan={routine,minutes,...(kind==='week'?{days}:{}),...(kind==='swap'?{swap}:{})};
  const text='VYBE MOVE · Workout '+routine+' · '+minutes+' minutes'+(kind==='week'?' · '+days+' strength days per week':kind==='swap'?' · Try '+(exerciseCatalog[swap]?.name??'an alternative'):'')+(summary&&session?' · '+session.logs.length+' sets logged · '+session.status:'')+(milestone&&session?.status==='completed'?' · Workout '+session.routine+' complete':'');
  const url=new URL('/workout','https://vybehub.app');
  url.search=new URLSearchParams({plan:'1',routine,minutes:String(minutes)}).toString();
  if(copy.days)url.searchParams.set('days',String(days));if(copy.swap)url.searchParams.set('swap',swap);
  async function share(){
    try{if(navigator.share)await navigator.share({title:'VYBE MOVE',text,url:url.href});else{await navigator.clipboard.writeText(text+'\n'+url.href);setNotice('Workout card copied. Paste it into a VYBE DM.');}}catch(e){if((e as Error).name!=='AbortError')setNotice('Could not share the card.');}
  }
  async function save(){try{await setDocument(location,'saved-plan',{...copy,version:1},false);setSaved(copy);setNotice('Personal plan saved.');}catch{setNotice('Could not save your plan.');}}
  const kinds:[string,string][]=[['template','Template'],['week','Weekly'],['swap','Swap a move']];
  return <section className="mv-panel mv-flow mv-tplan"><div className="mv-tplan__head"><div><span className="mv-aiplan__badge mv-tplan__badge"><Dumbbell aria-hidden/>{session?'Share':'Workouts'}</span>
    <h2>{session?'Your workout card':'Your training plan'}</h2></div>
    {saved&&<Button size="sm" variant="outline" onClick={()=>{setRoutine(saved.routine);setMinutes(saved.minutes);setKind(saved.days?'week':saved.swap?'swap':'template');setDays(saved.days??2);setSwap(saved.swap??'bodyweight-squat');}}><RotateCcw aria-hidden/>Load saved</Button>}</div>
    {!session&&!!saved?.custom?.length&&<article className="mv-coachcard" aria-label="Saved GymBro workout"><header><span className="mv-coachcard__icon" aria-hidden><Dumbbell/></span><div><b>{saved.title||'GymBro workout'}</b><small>Saved from GymBro AI · {saved.minutes} min</small></div></header>
      <ol className="mv-coachcard__moves">{saved.custom.filter(e=>exerciseCatalog[e.exerciseId]).map(e=><li key={e.exerciseId}><ExerciseThumb id={e.exerciseId}/><div><b>{exerciseCatalog[e.exerciseId].name}</b><small>{e.sets} × {e.target}{exerciseCatalog[e.exerciseId].measure==='seconds'?' s':''}</small></div></li>)}</ol>
      <div className="mv-coachcard__actions"><Button size="sm" onClick={()=>onStart({routine:saved.routine,minutes:saved.minutes,title:saved.title,custom:saved.custom})}><Play aria-hidden/>Start saved workout</Button></div></article>}
    {!session&&<div className="mv-seg mv-tplan__ab" role="radiogroup" aria-label="Plan">{(['A','B'] as const).map(r=><label key={r}><input type="radio" name="mv-tplan-routine" checked={routine===r} onChange={()=>setRoutine(r)}/>Workout {r}</label>)}</div>}
    <ul className="mv-tplan__moves" aria-label={'Workout '+routine+' movements'}>{moveRoutines[routine].map((id,i)=><li key={id} style={{animationDelay:i*40+'ms'}}><ExerciseThumb id={id}/><div><b>{exerciseCatalog[id].name}</b><small>{exerciseCatalog[id].movement} · {exerciseCatalog[id].measure==='seconds'?exerciseCatalog[id].target+' s':exerciseCatalog[id].target+' reps'}{exerciseCatalog[id].perSide?' each side':''}</small></div></li>)}</ul>
    <div className="mv-sched">
      <div><span className="mv-sched__label">Session length</span><div className="mv-seg" role="radiogroup" aria-label="Session length">{[15,30,45,60].map(n=><label key={n}><input type="radio" name="mv-tplan-min" checked={minutes===n} onChange={()=>setMinutes(n)}/>{n}m</label>)}</div></div>
      <div><span className="mv-sched__label">Plan type</span><div className="mv-seg" role="radiogroup" aria-label="Plan type">{kinds.map(([id,name])=><label key={id}><input type="radio" name="mv-tplan-kind" checked={kind===id} onChange={()=>setKind(id)}/>{name}</label>)}</div></div>
      {kind==='week'&&<div><span className="mv-sched__label">Strength days per week</span><div className="mv-seg" role="radiogroup" aria-label="Strength days per week">{([1,2,3] as const).map(n=><label key={n}><input type="radio" name="mv-tplan-days" checked={days===n} onChange={()=>setDays(n)}/>{n}</label>)}</div></div>}
      {kind==='swap'&&<label>Suggested movement<select value={swap} onChange={e=>setSwap(e.target.value)}>{Object.entries(exerciseCatalog).map(([id,e])=><option key={id} value={id}>{e.name}</option>)}</select></label>}
    </div>
    <div className="mv-tplan__actions"><Button className="mv-aiplan__go" onClick={()=>onStart(copy)}><Play aria-hidden/>Adapt and start</Button>
      <div className="mv-actions"><Button variant="outline" onClick={save}><Bookmark aria-hidden/>Save copy</Button>{!MOVE_OWNER_PREVIEW&&<Button variant="outline" onClick={()=>onBuddy(copy)}><Users aria-hidden/>Invite a GymBro</Button>}</div></div>
    <details className="mv-details" onToggle={e=>setPreview(e.currentTarget.open)}><summary>Preview share card</summary>
    {session&&<label className="mv-choice"><input type="checkbox" checked={summary} onChange={e=>setSummary(e.target.checked)}/>Include set count and completion status</label>}
    {session?.status==='completed'&&<label className="mv-choice"><input type="checkbox" checked={milestone} onChange={e=>setMilestone(e.target.checked)}/>Share my workout completion milestone</label>}
    <article className="mv-buddy"><b>{text}</b><p>Opens a personal copy of the A/B template.</p></article>{!MOVE_OWNER_PREVIEW&&<Button onClick={share}><Share2 aria-hidden/>Share workout card</Button>}
    {preview&&!MOVE_OWNER_PREVIEW&&<SendWorkoutCard owner={owner} text={text} url={url.href}/>}</details>
    <MoveCalendar minutes={minutes}/>{notice&&<p role="status">{notice}</p>}</section>;
}
