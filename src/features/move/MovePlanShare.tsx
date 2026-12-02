import {MOVE_OWNER_PREVIEW} from './movePreview';
import {useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {getDocument,setDocument} from '@/lib/firebase/firestoreDb';
import {exerciseCatalog,moveRoutines,type MoveSession} from './moveWorkout';
import type {BuddyPlan} from './GymBro';
import type {MoveOwner} from './moveService';
import {SendWorkoutCard} from './MoveSharing';
import {MoveCalendar} from './MoveCalendar';

export {readSharedPlan} from './moveCards';
export function MovePlanShare({owner,plan,onStart,onBuddy,session}:{owner:MoveOwner;plan:BuddyPlan;onStart:(p:BuddyPlan)=>void;onBuddy:(p:BuddyPlan)=>void;session?:MoveSession}) {
  const [routine,setRoutine]=useState(plan.routine);
  const [minutes,setMinutes]=useState(plan.minutes);
  const [summary,setSummary]=useState(false);
  const [milestone,setMilestone]=useState(false);
  const [kind,setKind]=useState(plan.days?'week':plan.swap?'swap':'template');
  const [days,setDays]=useState<1|2|3>(plan.days??2);
  const [swap,setSwap]=useState(plan.swap??'bodyweight-squat');
  const [preview,setPreview]=useState(false);
  const [notice,setNotice]=useState('');
  const [saved,setSaved]=useState<BuddyPlan|null>(null);
  const location='profiles/'+owner.profileId+'/move_preferences';
  useEffect(()=>{let live=true;getDocument<BuddyPlan>(location,'saved-plan').then(p=>{if(live&&p&&['A','B'].includes(p.routine)&&[15,30,45,60].includes(p.minutes))setSaved(p);}).catch(()=>{});return ()=>{live=false;};},[location]);
  const copy:BuddyPlan={routine,minutes,...(kind==='week'?{days}:{}),...(kind==='swap'?{swap}:{})};
  const text='VYBE MOVE · Workout '+routine+' · '+minutes+' minutes'+(kind==='week'?' · '+days+' strength days per week':kind==='swap'?' · Try '+(exerciseCatalog[swap]?.name??'an alternative'):'')+(summary&&session?' · '+session.logs.length+' sets logged · '+session.status:'')+(milestone&&session?.status==='completed'?' · Workout '+session.routine+' complete':'');
  const url=new URL('/workout','https://vybehub.app');
  url.search=new URLSearchParams({plan:'1',routine,minutes:String(minutes)}).toString();
  if(copy.days)url.searchParams.set('days',String(days));if(copy.swap)url.searchParams.set('swap',swap);
  async function share(){
    try{if(navigator.share)await navigator.share({title:'VYBE MOVE',text,url:url.href});else{await navigator.clipboard.writeText(text+'\n'+url.href);setNotice('Workout card copied. Paste it into a VYBE DM.');}}catch(e){if((e as Error).name!=='AbortError')setNotice('Could not share the card.');}
  }
  async function save(){try{await setDocument(location,'saved-plan',{...copy,version:1},false);setSaved(copy);setNotice('Personal plan saved.');}catch{setNotice('Could not save your plan.');}}
  return <section className="mv-panel mv-flow"><h2>{session?'Your workout card':'Your training plan'}</h2>
    {saved&&<Button variant="outline" onClick={()=>{setRoutine(saved.routine);setMinutes(saved.minutes);setKind(saved.days?'week':saved.swap?'swap':'template');setDays(saved.days??2);setSwap(saved.swap??'bodyweight-squat');}}>Load saved workout {saved.routine}</Button>}
    <label>Plan type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="template">Workout template</option><option value="week">Weekly training plan</option><option value="swap">Exercise substitution</option></select></label>
    {kind==='week'&&<label>Strength days per week<select value={days} onChange={e=>setDays(+e.target.value as 1|2|3)}>{[1,2,3].map(n=><option key={n}>{n}</option>)}</select></label>}
    {kind==='swap'&&<label>Suggested movement<select value={swap} onChange={e=>setSwap(e.target.value)}>{Object.entries(exerciseCatalog).map(([id,e])=><option key={id} value={id}>{e.name}</option>)}</select></label>}
    <div className="mv-fields"><label>Plan<select value={routine} disabled={!!session} onChange={e=>setRoutine(e.target.value as 'A'|'B')}><option>A</option><option>B</option></select></label>
    <label>Session length<select value={minutes} onChange={e=>setMinutes(+e.target.value)}>{[15,30,45,60].map(n=><option value={n} key={n}>{n} min</option>)}</select></label></div>
    <ul className="mv-plan-list">{moveRoutines[routine].map(id=><li key={id}>{exerciseCatalog[id].name}</li>)}</ul>
    <div className="mv-actions"><Button onClick={()=>onStart(copy)}>Adapt and start</Button><Button variant="outline" onClick={save}>Save personal copy</Button>{!MOVE_OWNER_PREVIEW&&<Button variant="outline" onClick={()=>onBuddy(copy)}>Invite a GymBro</Button>}</div>
    <details className="mv-details" onToggle={e=>setPreview(e.currentTarget.open)}><summary>Preview share card</summary>
    {session&&<label className="mv-choice"><input type="checkbox" checked={summary} onChange={e=>setSummary(e.target.checked)}/>Include set count and completion status</label>}
    {session?.status==='completed'&&<label className="mv-choice"><input type="checkbox" checked={milestone} onChange={e=>setMilestone(e.target.checked)}/>Share my workout completion milestone</label>}
    <article className="mv-buddy"><b>{text}</b><p>Opens a personal copy of the A/B template.</p></article>{!MOVE_OWNER_PREVIEW&&<Button onClick={share}>Share workout card</Button>}
    {preview&&!MOVE_OWNER_PREVIEW&&<SendWorkoutCard owner={owner} text={text} url={url.href}/>}</details>
    <MoveCalendar minutes={minutes}/><p role="status">{notice}</p></section>;
}
