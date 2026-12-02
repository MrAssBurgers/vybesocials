export type SharedMovePlan={routine:'A'|'B';minutes:number;days?:1|2|3;swap?:string};
export function readSharedPlan(query:URLSearchParams):SharedMovePlan|null {
  const routine=query.get('routine'),minutes=Number(query.get('minutes')),days=Number(query.get('days'));
  if(query.get('plan')!=='1'||(routine!=='A'&&routine!=='B')||![15,30,45,60].includes(minutes))return null;
  const swap=query.get('swap');
  return {routine,minutes,...([1,2,3].includes(days)?{days:days as 1|2|3}:{}),...(swap&&/^[a-z][a-z-]{1,48}$/.test(swap)?{swap}:{})};
}
export function parseMoveMessage(text:unknown){
  if(typeof text!=='string'||text.length>1100||!text.startsWith('VYBE MOVE · '))return null;
  const lines=text.split('\n');if(lines.length!==2||lines[0].length>250)return null;
  try{
    const url=new URL(lines[1]);
    if(url.origin!=='https://vybehub.app'||url.pathname!=='/workout'||url.username||url.password)return null;
    const plan=readSharedPlan(url.searchParams);if(!plan)return null;
    const query=new URLSearchParams({plan:'1',routine:plan.routine,minutes:String(plan.minutes)});
    if(plan.days)query.set('days',String(plan.days));if(plan.swap)query.set('swap',plan.swap);
    return {title:lines[0],path:'/workout?'+query,plan};
  }catch{return null;}
}
