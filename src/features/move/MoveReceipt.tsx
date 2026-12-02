import {useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {moveCall,type MoveOwner} from './moveService';
import {plannedOrdinal,type MoveSession} from './moveWorkout';

type Receipt = {enrolled:boolean;next:number;fitnessXp:number;completionXp:number;globalXp:number;level:number;limit:string|null};
export function MoveReceipt({owner,session,revision}:{owner:MoveOwner;session:MoveSession;revision:number}) {
  const [receipt,setReceipt]=useState<Receipt|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    if(session.provenance==='imported')return;
    let live=true;
    moveCall<Receipt>('moveFitness',owner,{action:'receipts',sessionId:session.id}).then(r=>{if(live){setReceipt(r);setError('');}}).catch(()=>{if(live)setError('Could not confirm session rewards.');});
    return ()=>{live=false;};
  },[owner.uid,owner.profileId,session.id,session.provenance,revision,reload]);
  async function retry(){
    if(!receipt)return;
    const log=session.logs.find(x=>plannedOrdinal(session,x.planIndex,x.setNumber)===receipt.next);
    const skip=session.skipped?.find(x=>plannedOrdinal(session,x.planIndex,x.afterSets+1)===receipt.next);
    if(!log&&!skip)return;
    setBusy(true);
    try{await moveCall('moveWorkoutReward',owner,log?{action:'awardSet',sessionId:session.id,ordinal:receipt.next,exerciseId:log.exerciseId,amount:log.amount}:{action:'skip',sessionId:session.id,...skip});setReload(n=>n+1);}
    catch{setError('This set could not be credited. The server checks workout order, time and limits.');}
    finally{setBusy(false);}
  }
  return <section className="mv-panel mv-flow"><h2>Session rewards</h2>
    {session.provenance==='imported'?<p>Imported history earns no competitive points.</p>:<>
    {receipt&&<><p>{receipt.enrolled?'Server-confirmed results':'This workout did not enroll for XP.'}</p><dl className="mv-receipt">
    {Object.entries({'Set XP':receipt.fitnessXp-receipt.completionXp,'Completion XP':receipt.completionXp,'Move Score earned':receipt.fitnessXp,'Global VYBE XP':receipt.globalXp,'Fitness level':receipt.level}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {receipt.limit&&<p>{receipt.limit} XP limit reached</p>}
    {receipt.enrolled&&(session.logs.some(x=>plannedOrdinal(session,x.planIndex,x.setNumber)===receipt.next)||session.skipped?.some(x=>plannedOrdinal(session,x.planIndex,x.afterSets+1)===receipt.next))&&<Button disabled={busy} onClick={retry}>Check next unconfirmed set</Button>}</>}
    {error&&<p role="status">{error} <button onClick={()=>setReload(n=>n+1)}>Refresh rewards</button></p>}</>}
  </section>;
}
