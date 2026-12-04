import {useEffect,useRef,useState} from 'react';
import {moveCall,type MoveOwner} from './moveService';
import {plannedOrdinal,type MoveSession} from './moveWorkout';

type Award = {fitnessXp:number;totalFitnessXp:number;completionXp?:number;limit:string|null};
type Retry = {session:MoveSession;ordinal:number|null};
export function useMoveAwards(owner:MoveOwner,onAward:()=>void) {
  const [notice,setNotice]=useState('');
  const [retry,setRetry]=useState<Retry|null>(null);
  const live=useRef(true);
  const tail=useRef(Promise.resolve());
  useEffect(()=>{live.current=true;return ()=>{live.current=false;};},[]);
  function request(session:MoveSession,ordinal:number|null) {
    if(session.provenance==='imported')return;
    tail.current=tail.current.then(async()=>{
      if(!live.current)return;
      if(ordinal===null) {
        await moveCall('moveWorkoutReward',owner,{action:'allocate',sessionId:session.id,routine:session.routine,plan:session.plan.map(({exerciseId,sets})=>({exerciseId,sets}))});
        if(live.current){setNotice('Workout enrolled for fitness XP.');setRetry(null);}
      } else {
        const log=session.logs[ordinal];
        const slot=plannedOrdinal(session,log.planIndex,log.setNumber);
        const receipt=await moveCall<Award>('moveWorkoutReward',owner,{action:'awardSet',sessionId:session.id,ordinal:slot,exerciseId:log.exerciseId,amount:log.amount});
        if(live.current){setNotice('+'+receipt.fitnessXp+' fitness XP'+(receipt.limit?' · '+receipt.limit+' limit reached':'')+'.');setRetry(null);onAward();}
      }
    }).catch(error=>{
      if(!live.current)return;
      // An undone set that is logged again keeps the XP already counted for that planned slot.
      if(/already has a different result/.test(error instanceof Error?error.message:'')){setNotice('Set updated. XP for this set was already counted.');setRetry(null);return;}
      setNotice('Workout saved. Fitness XP has not been confirmed.');setRetry(old=>old??{session,ordinal});
    });
  }
  function skip(session:MoveSession) {
    const skipped=session.skipped?.at(-1);
    if(!skipped||session.provenance==='imported')return;
    tail.current=tail.current.then(()=>live.current?moveCall('moveWorkoutReward',owner,{action:'skip',sessionId:session.id,...skipped}).then(()=>{}):undefined)
      .catch(()=>{if(live.current)setNotice('Movement skipped. Reward sync needs attention.');});
  }
  return {notice,request,skip,retry:retry?()=>request(retry.session,retry.ordinal):null};
}
