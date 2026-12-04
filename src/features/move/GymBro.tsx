import {MOVE_OWNER_PREVIEW} from './movePreview';
import { AvatarImg } from '@/components/ui/avatar';
import {useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {createDmChat} from '@/lib/firebase/chats';
import {MoveCalendar} from './MoveCalendar';
import {Users,Hand} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {useFriends} from '@/hooks/useFriends';
import {exerciseCatalog,type MoveRoutine,type MoveSession} from './moveWorkout';
import {moveCall,type MoveOwner} from './moveService';

export type BuddyPlan = import('./moveCards').SharedMovePlan & {roomId?:string;sessionId?:string|null};
type Member = {id:string;name:string;avatar:string|null};
type Progress = {sets:number;status:string;exercise:string;at:number};
type Room = BuddyPlan & {id:string;host:string;guest:string;people:Member[];ready:Record<string,boolean>;state:string;starts:number;goal?:number;weeklyCount?:number;pace:string;sessionId:string|null;presence?:Record<string,number>;progress:Record<string,Progress>;messages:{id:string;by:string;text:string}[]};
export function shareProgress(owner:MoveOwner,roomId:string,session:MoveSession) {
  const status = session.status === 'partial' ? 'finished early' : session.status === 'completed' ? 'finished' : session.timer?.state==='paused' ? 'paused' : session.phase==='rest' ? 'resting' : 'training';
  return moveCall('gymBroSession',owner,{action:'progress',roomId,sessionId:session.id,status,sets:session.logs.length,
    exercise:session.plan[Math.min(session.exerciseIndex,session.plan.length-1)].exerciseId});
}

export function GymBro({owner,initialFriend,plan,onTrain,session,activeRoom,onBind,onLeave}:{owner:MoveOwner;initialFriend?:string;plan:BuddyPlan;onTrain:(plan:BuddyPlan)=>void;session?:MoveSession;activeRoom:string|null;onBind:(roomId:string)=>void;onLeave:()=>void}) {
  const {data:friends=[]}=useFriends();
  const navigate=useNavigate();
  const [target,setTarget]=useState(initialFriend??'');
  const [routine,setRoutine]=useState(plan.routine);
  const [minutes,setMinutes]=useState(plan.minutes);
  const [goal,setGoal]=useState(0);
  const [when,setWhen]=useState('');
  const [pace,setPace]=useState('individual');
  const [rooms,setRooms]=useState<Room[]>([]);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [draft,setDraft]=useState('');
  const [revision,setRevision]=useState(0);
  const inviteId=useRef(crypto.randomUUID());
  useEffect(()=>{
    if(!activeRoom||!session||session.status!=='active')return;
    const beat=()=>{if(!document.hidden)void moveCall('gymBroSession',owner,{action:'heartbeat',roomId:activeRoom}).catch(()=>{});};
    beat();const timer=setInterval(beat,30000);return ()=>clearInterval(timer);
  },[owner.uid,owner.profileId,activeRoom,session?.id,session?.status]);
  useEffect(()=>{
    let live=true;
    let timer:ReturnType<typeof setTimeout>;
    async function poll(){
      try {const result=await moveCall<{rooms:Room[]}>('gymBroSession',owner,{action:'list'});
        if(live){setRooms(result.rooms);setLoading(false);const match=session&&result.rooms.find(r=>r.state==='live'&&r.sessionId===session.id);
          if(match && match.id!==activeRoom)onBind(match.id);}
      }catch{if(live){setRooms([]);setLoading(false);setError('Could not refresh your lobby.');}}
      finally{if(live)timer=setTimeout(poll,document.hidden?30000:7000);}
    }
    void poll();return ()=>{live=false;clearTimeout(timer);};
  },[owner.uid,owner.profileId,revision,session?.id,activeRoom,onBind]);
  async function act(action:string,roomId:string,extra:Record<string,unknown>={}){
    if(busy)return;
    setBusy(true);setError('');
    try {await moveCall('gymBroSession',owner,{action,roomId,...extra});setRevision(n=>n+1);
      if(action==='invite'){inviteId.current=crypto.randomUUID();setTarget('');}
      if(action==='chat')setDraft('');
      if(action==='leave')onLeave();
    }catch{setError('Could not update the session. Check your connection and friendship, then retry.');}
    finally{setBusy(false);}
  }
  const button=(label:string,action:string,room:Room,extra?:Record<string,unknown>)=><Button disabled={busy} variant="outline" onClick={()=>void act(action,room.id,extra)}>{label}</Button>;
  return <section className="mv-panel mv-flow"><div className="mv-line"><h2>GymBro</h2><Users aria-hidden/></div>
    {MOVE_OWNER_PREVIEW&&<p>Friend invitations and shared sessions open when Fitness is available to friends.</p>}
    {!MOVE_OWNER_PREVIEW&&!session&&<details open={!!initialFriend} className="mv-details"><summary>Work out together</summary><form className="mv-flow" onSubmit={e=>{e.preventDefault();void act('invite',inviteId.current,{target,routine,minutes,pace,goal:goal||null,days:plan.days??null,swap:plan.swap??null,starts:when?new Date(when).getTime():null});}}>
      <label>VYBE friend<select required value={target} onChange={e=>setTarget(e.target.value)}><option value="">Choose a friend</option>{friends.map(f=><option key={f.id} value={f.id}>{f.display_name||f.username}</option>)}</select></label>
      <div className="mv-fields"><label>Workout<select value={routine} onChange={e=>setRoutine(e.target.value as MoveRoutine)}><option>A</option><option>B</option></select></label><label>Minutes<select value={minutes} onChange={e=>setMinutes(+e.target.value)}>{[15,30,45,60].map(n=><option key={n}>{n}</option>)}</select></label></div>
      <label>Schedule for later (optional, local time)<input type="datetime-local" value={when} onChange={e=>setWhen(e.target.value)}/></label>
      <label>Pace<select value={pace} onChange={e=>setPace(e.target.value)}><option value="individual">At our own pace</option><option value="together">Follow together</option></select></label>
      <label>Weekly goal together<select value={goal} onChange={e=>setGoal(+e.target.value)}><option value={0}>No shared goal</option>{[1,2,3].map(n=><option key={n} value={n}>{n} shared {n===1?'workout':'workouts'}</option>)}</select></label>
      <p>Your friend can see your exercise, set count, status and chat. Loads and health notes stay private.</p>
      <Button disabled={busy||!target}>Send workout invitation</Button></form></details>}
    {loading&&<p role="status">Checking invitations…</p>}
    {rooms.filter(r=>session?r.id===activeRoom||r.sessionId===session.id:true).map(r=>{
      const guest=owner.profileId===r.guest;
      const other=r.people.find(p=>p.id!==owner.profileId);
      return <article key={r.id} className="mv-buddy mv-flow"><div className="mv-line"><h3>{other?.name} · Workout {r.routine}</h3><strong>{r.state}</strong></div>
        <p>{r.minutes} min · {new Date(r.starts).toLocaleString()} · {r.pace==='together'?'Follow together':'Individual pace'}</p>
        {!!r.goal&&<p>Weekly buddy goal · {r.weeklyCount??0} of {r.goal} shared workouts · resets Monday UTC</p>}
        {r.swap&&<p>Suggested movement · {exerciseCatalog[r.swap]?.name}</p>}
        {r.pace==='together'&&r.state==='live'&&other&&<p role="status">{r.progress[other.id]?.status==='resting'?'Your partner is resting.':r.progress[other.id]?.status==='training'?'Your partner is on '+exerciseCatalog[r.progress[other.id].exercise]?.name+'.':'Check your partner’s status before your next set.'} Start when you feel ready.</p>}
        {r.starts>Date.now()&&<MoveCalendar minutes={r.minutes} initialTime={r.starts}/>}
        {r.state==='completed'&&<div className="mv-buddy-finish"><Hand aria-hidden/><strong>Finished together</strong><p>Both workouts are saved in your individual journals.</p></div>}
        {r.state==='pending'&&<><p>Accept to share your exercise, set count and workout status.</p><div className="mv-actions">{guest?<>{button('Accept','accept',r)}{button('Decline','decline',r)}</>:button('Cancel invite','cancel',r)}</div></>}
        {['accepted','live'].includes(r.state)&&<>
          {r.people.map(p=><div className="mv-partner" key={p.id}>{p.avatar&&<AvatarImg alt="" src={p.avatar}/>}<strong>{p.name}</strong><span>{r.progress[p.id]?exerciseCatalog[r.progress[p.id].exercise]?.name+' · '+r.progress[p.id].sets+' sets · '+r.progress[p.id].status:r.ready[p.id]?'Ready':'Getting ready'}</span>
            {r.progress[p.id]&&<small>{!['finished','finished early'].includes(r.progress[p.id].status)&&Date.now()-Math.max(r.presence?.[p.id]??0,r.progress[p.id].at)>90000?'Connection unconfirmed · ':''}Updated {new Date(r.progress[p.id].at).toLocaleTimeString()}</small>}</div>)}
          {other&&<button onClick={async()=>{try{const id=await createDmChat(other.id);if(id)navigate('/messages/'+encodeURIComponent(id));else setError('Chat is unavailable.');}catch{setError('Chat is unavailable.');}}}>Open friend chat and call controls</button>}
          <div className="mv-actions">{r.state==='accepted'&&!r.ready[owner.profileId]&&button('I’m ready','ready',r)}
          {r.state==='accepted'&&!guest&&r.ready[r.host]&&r.ready[r.guest]&&button('Start shared session','start',r)}
          {r.state==='live'&&!session&&<Button onClick={()=>onTrain({...r,roomId:r.id})}>Open my workout</Button>}
          {button('Leave and continue solo','leave',r)}</div>
          <ul aria-label="Session chat">{r.messages.map(m=><li key={m.id}><strong>{r.people.find(p=>p.id===m.by)?.name}</strong> {m.text}</li>)}</ul>
          <form className="mv-actions" onSubmit={e=>{e.preventDefault();if(draft.trim())void act('chat',r.id,{text:draft,eventId:crypto.randomUUID()});}}>
            <input aria-label="Session message" maxLength={280} value={draft} onChange={e=>setDraft(e.target.value)}/><Button disabled={busy||!draft.trim()}>Send</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={()=>act('chat',r.id,{text:'High five!',eventId:crypto.randomUUID()})}><Hand/>High five</Button></form>
        </>}
      </article>;
    })}
    {!rooms.length&&!loading&&!error&&<p>Your workout invitations will appear here.</p>}
    {error&&<p role="status">{error} <button onClick={()=>{setError('');setRevision(n=>n+1);}}>Refresh lobby</button></p>}
  </section>;
}
