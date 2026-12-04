import { canUseMove, MOVE_OWNER_PREVIEW } from './movePreview';
import { AvatarImg } from '@/components/ui/avatar';
import { useEffect, useState } from 'react';
import { Activity, Globe, Lock, Medal, MessageCircle, PartyPopper, Sparkles, Trophy, UserRound, Users, Volume2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { moveCall, type MoveOwner, type MoveSettings, type ScoreSummary } from './moveService';

const badgeCache = new Map<string, {points:number;level:number}>();
const badgeKey = (uid:string,target:string) => 'vybe.move.badge.'+uid+'.'+target;
function readBadge(uid:string,target:string) {
  const memo = badgeCache.get(uid+target);
  if (memo) return memo;
  try { const v = JSON.parse(localStorage.getItem(badgeKey(uid,target)) ?? 'null'); return v && Number.isFinite(v.points) ? {points:Number(v.points),level:Number(v.level)||1} : null; } catch { return null; }
}
function keepBadge(uid:string,target:string,value:{points:number;level:number}|null) {
  if (value) badgeCache.set(uid+target,value); else badgeCache.delete(uid+target);
  try { if (value) localStorage.setItem(badgeKey(uid,target),JSON.stringify(value)); else localStorage.removeItem(badgeKey(uid,target)); } catch { /* Optional. */ }
}

/**
 * Small Move Score chip on your profile. Shows the last known score at once, keeps it through
 * failed refreshes (retrying with backoff), and refreshes when you come back to the app.
 * Hidden only when the server says the score is not visible.
 */
export function MoveProfileBadge({target}:{target:string}) {
  const {user,profile} = useAuth();
  const uid = user?.id ?? '';
  const ready = canUseMove(uid) && !!profile && profile.user_id === uid;
  const profileId = ready ? profile!.id : '';
  const [score,setScore] = useState(()=>uid ? readBadge(uid,target) : null);
  const [refresh,setRefresh] = useState(0);
  useEffect(()=>{ if (uid) setScore(readBadge(uid,target)); },[uid,target]);
  useEffect(()=>{
    const again = () => { if (document.visibilityState === 'visible') setRefresh(n=>n+1); };
    document.addEventListener('visibilitychange',again); window.addEventListener('focus',again);
    return ()=>{ document.removeEventListener('visibilitychange',again); window.removeEventListener('focus',again); };
  },[]);
  useEffect(()=>{
    if (!profileId) return;
    let active=true, timer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt:number) => moveCall<ScoreSummary>('moveFitness',{uid,profileId},{action:'summary',target}).then(summary=>{
      if (!active) return;
      const next = summary.visible && summary.points != null ? {points:summary.points,level:summary.level ?? 1} : null;
      keepBadge(uid,target,next); setScore(next);
    }).catch(()=>{ if (active && attempt < 3) timer = setTimeout(()=>load(attempt+1), 1500 * 2 ** attempt); });
    load(0);
    return ()=>{ active=false; if (timer) clearTimeout(timer); };
  },[uid,profileId,target,refresh]);
  if (!canUseMove(uid) || !score) return null;
  return <Link className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-primary/20 to-accent/20 px-2 text-[10px] font-semibold text-foreground ring-1 ring-primary/30" to={'/workout?score='+encodeURIComponent(target)} aria-label={'Move Score '+score.points+', fitness level '+score.level}><Activity size={11} aria-hidden/>{score.points}<span className="opacity-70">Lv {score.level}</span></Link>;
}

type BoardRow = { id:string;name:string;avatar:string|null;points:number;level:number;rank:number };
export function MoveRankings({owner}:{owner:MoveOwner}) {
  const [period,setPeriod]=useState('week');
  const [audience,setAudience]=useState('friends');
  const [rows,setRows]=useState<BoardRow[]>([]);
  const [cursor,setCursor]=useState<string|null>(null);
  const [next,setNext]=useState<string|null>(null);
  const [status,setStatus]=useState('Loading rankings…');
  const [attempt,setAttempt]=useState(0);
  const [finding,setFinding]=useState(false);
  const [position,setPosition]=useState('');
  useEffect(()=>{
    let active=true;
    if(!cursor){setRows([]);setPosition('');}
    setNext(null);setStatus('Loading rankings…');
    moveCall<{rows:BoardRow[];cursor:string|null}>('moveFitness',owner,{action:'board',period,audience,cursor})
      .then(page=>{if(!active)return;setRows(old=>cursor?[...old,...page.rows.filter(r=>!old.some(x=>x.id===r.id))]:page.rows);setNext(page.cursor);setStatus('');})
      .catch(()=>{if(active)setStatus('Rankings are unavailable.');});
    return ()=>{active=false;};
  },[owner.uid,owner.profileId,period,audience,cursor,attempt]);
  return <section className="mv-panel mv-flow"><div className="mv-line"><h2>Leaderboards</h2><Trophy aria-hidden/></div>
    <div className="mv-fields"><label>Audience<select disabled={finding} value={audience} onChange={e=>{setCursor(null);setAudience(e.target.value);}}><option value="friends">Friends</option><option value="community">Community</option></select></label>
    <label>Period<select disabled={finding} value={period} onChange={e=>{setCursor(null);setPeriod(e.target.value);}}><option value="week">This week</option><option value="all">All time</option></select></label></div>
    {period==='week'&&<p>The week resets Monday at 00:00 UTC.</p>}
    <Button variant="outline" disabled={finding} onClick={async()=>{
      setFinding(true);setPosition('Checking your position…');
      try{
        let pageCursor:string|null=null;
        do{
          const p:{rows:BoardRow[];cursor:string|null}=await moveCall('moveFitness',owner,{action:'board',period,audience,cursor:pageCursor,findMe:true});
          if(p.rows[0]){setPosition('Your rank: '+p.rows[0].rank);return;}pageCursor=p.cursor;
        }while(pageCursor);
        setPosition('You are not listed on this leaderboard.');
      }catch{setPosition('Rank could not be confirmed.');}finally{setFinding(false);}
    }}>Find my rank</Button>{position&&<p role="status">{position}</p>}
    <ol className="mv-board">{rows.map(r=><li key={r.id}><strong>{r.rank}</strong>{r.avatar&&<AvatarImg alt="" src={r.avatar}/>}<span>{r.name}{r.id===owner.profileId?' (you)':''}<small>Level {r.level}</small></span><b>{r.points} pts</b></li>)}</ol>
    {status?<p role="status">{status}</p>:!rows.length&&<p>No visible scores on this page.</p>}
    {status==='Rankings are unavailable.'&&<Button onClick={()=>setAttempt(v=>v+1)}>Retry</Button>}
    {next&&<Button variant="outline" onClick={()=>setCursor(next)}>More rankings</Button>}</section>;
}

const coachStyles:[MoveSettings['style'],string,string,string][]=[['calm','🧘','Calm','Supportive and patient'],['energetic','🔥','Hype','Energetic gymbro vibes'],['direct','🎯','Direct','Straight to the point']];
const visibilityOptions:[MoveSettings['visibility'],typeof Lock,string,string][]=[['private',Lock,'Only me','Your score stays private'],['friends',Users,'Friends','Show on friends leaderboard'],['community',Globe,'Everyone','Community and friends']];
export function FitnessSettings({owner,settings,onSave}:{owner:MoveOwner;settings:MoveSettings;onSave:(s:MoveSettings)=>void}) {
  const [draft,setDraft]=useState(settings);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const changed=JSON.stringify(draft)!==JSON.stringify(settings);
  async function save() {setBusy(true);try{await moveCall('moveFitness',owner,{action:'settings',...draft});onSave(draft);setStatus('Saved to your account.');}catch{setStatus('Could not save. Community rankings require an eligible adult public account.');}finally{setBusy(false);}}
  return <section className="mv-panel mv-flow mv-you" aria-labelledby="mv-you-title">
    <div className="mv-you__head"><span className="mv-aiplan__badge"><UserRound aria-hidden/>You</span><h2 id="mv-you-title">Make MOVE yours</h2><p>Your coach, your privacy, your vibe.</p></div>
    <fieldset><legend className="mv-you__legend"><MessageCircle aria-hidden/>Coach personality</legend>
      <div className="mv-you__cards">{coachStyles.map(([id,emoji,name,hint])=><label key={id} className="mv-you__card" data-on={draft.style===id||undefined}>
        <input type="radio" name="mv-style" checked={draft.style===id} onChange={()=>setDraft({...draft,style:id})}/><span aria-hidden>{emoji}</span><b>{name}</b><small>{hint}</small></label>)}</div></fieldset>
    <fieldset disabled={MOVE_OWNER_PREVIEW}><legend className="mv-you__legend"><Trophy aria-hidden/>Who sees your Move Score</legend>
      <div className="mv-you__rows">{visibilityOptions.map(([id,Icon,name,hint])=><label key={id} className="mv-you__row" data-on={draft.visibility===id||undefined}>
        <input type="radio" name="mv-visibility" checked={draft.visibility===id} onChange={()=>setDraft({...draft,visibility:id})}/><Icon aria-hidden/><span><b>{name}</b><small>{hint}</small></span><i className="mv-you__radio" aria-hidden/></label>)}</div></fieldset>
    <fieldset><legend className="mv-you__legend"><Sparkles aria-hidden/>During workouts</legend>
      <div className="mv-you__rows">
        <label className="mv-you__row"><Volume2 aria-hidden/><span><b>Timer sounds</b><small>Beeps for rest and holds</small></span><Switch checked={draft.sounds} onCheckedChange={v=>setDraft({...draft,sounds:v})} aria-label="Timer sounds"/></label>
        <label className="mv-you__row"><PartyPopper aria-hidden/><span><b>Celebrations</b><small>Confetti when you finish</small></span><Switch checked={draft.celebrations} onCheckedChange={v=>setDraft({...draft,celebrations:v})} aria-label="Workout celebrations"/></label>
      </div></fieldset>
    <Button className="mv-aiplan__go" disabled={busy||!changed} onClick={save}>{busy?'Saving…':changed?'Save fitness settings':'All saved'}</Button><p role="status" className="mv-aiplan__notice">{status}</p></section>;
}
const XP_PER_LEVEL = 72; // Mirrors the level formula in functions/src/moveScores.ts.
export function ScoreCard({summary}:{summary:ScoreSummary|null}) {
  const points = summary?.points ?? 0, level = summary?.level ?? 1;
  const into = points - (level - 1) * XP_PER_LEVEL;
  const showBar = !!summary?.visible && into >= 0 && into < XP_PER_LEVEL;
  return <section className="mv-panel mv-score"><span className="mv-score__badge" aria-hidden="true"><Medal/><b>{summary?.visible ? level : '–'}</b></span><div className="mv-score__body"><h2>Move Score</h2>
    {summary?.visible?<p><strong>{summary.points}</strong> points · Fitness level {summary.level}</p>:<p>Score unavailable</p>}
    {showBar && <><div className="mv-xpbar" role="progressbar" aria-label={'Progress to fitness level ' + (level + 1)} aria-valuemin={0} aria-valuemax={XP_PER_LEVEL} aria-valuenow={into}><i style={{width: (100 * into / XP_PER_LEVEL) + '%'}}/></div>
      <small>{XP_PER_LEVEL - into} XP to level {level + 1}</small></>}</div></section>;
}
