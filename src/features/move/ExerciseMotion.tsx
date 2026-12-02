import { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { exerciseCatalog } from './moveWorkout';

// Side-view landmarks in order: head, shoulder, hip, knee, ankle, elbow, wrist.
type Point = [number, number];
type Pose = [Point, Point, Point, Point, Point, Point, Point];
type Demo = { start: Pose; finish: Pose; apparatus?: string; hold?: boolean };
const standing: Pose = [[66,18],[65,31],[65,55],[64,73],[64,91],[67,44],[66,54]];
const squat: Pose = [[66,40],[62,50],[46,64],[71,69],[63,91],[75,49],[83,42]];
const supine: Pose = [[22,81],[33,81],[66,81],[82,57],[98,86],[45,85],[58,85]];
const tabletop: Pose = [[29,44],[43,53],[76,55],[77,78],[96,85],[40,70],[37,87]];
const bench = 'M20 74 H88 M29 74 V91 M81 74 V91';
const floor = 'M12 91 H119';
const plank: Demo = { start:[[26,50],[37,57],[61,66],[79,76],[99,85],[36,85],[20,85]], finish:[[26,50],[37,57],[61,66],[79,76],[99,85],[36,85],[20,85]],hold:true };
const demos: Record<string,Demo> = {
  'bodyweight-squat':{start:standing,finish:squat},
  'goblet-squat-to-bench':{start:standing,finish:squat,apparatus:'M24 69 H52 M29 69 V90 M48 69 V90'},
  'leg-press':{start:[[22,42],[27,53],[39,74],[62,49],[62,61],[34,63],[40,68]],finish:[[22,42],[27,53],[39,74],[65,55],[92,35],[34,63],[40,68]],apparatus:'M15 40 L32 80 H50 M41 87 L108 32'},
  'bodyweight-hip-hinge':{start:standing,finish:[[91,44],[79,44],[52,56],[66,72],[64,91],[81,58],[81,72]]},
  'dumbbell-bench-press':{start:[[23,66],[35,65],[65,66],[82,67],[84,90],[46,75],[47,56]],finish:[[23,66],[35,65],[65,66],[82,67],[84,90],[36,47],[36,29]],apparatus:bench},
  'supported-dumbbell-row':{start:[[33,40],[43,49],[75,50],[83,64],[91,89],[45,65],[47,79]],finish:[[33,40],[43,49],[75,50],[83,64],[91,89],[62,46],[60,60]],apparatus:'M20 67 H66 M25 67 V90 M58 67 V90'},
  'dead-bug':{start:[[24,84],[36,80],[69,80],[70,59],[91,59],[37,62],[37,45]],finish:[[24,84],[36,80],[69,80],[88,73],[106,72],[21,68],[10,56]]},
  'forearm-plank':plank,
  'glute-bridge':{start:supine,finish:[[22,81],[34,80],[65,58],[87,48],[98,86],[45,85],[58,85]]},
  'dumbbell-shoulder-press':{start:[[64,27],[62,40],[63,63],[62,77],[62,91],[77,45],[78,32]],finish:[[64,27],[62,40],[63,63],[62,77],[62,91],[67,24],[68,8]]},
  'lat-pulldown':{start:[[58,40],[59,51],[60,72],[79,72],[79,91],[58,33],[58,16]],finish:[[58,40],[59,51],[60,72],[79,72],[79,91],[43,58],[54,46]],apparatus:'M33 14 V8 H95 V89 M44 79 H72 M52 79 V91'},
  'reverse-crunch':{start:[[22,83],[35,81],[66,81],[74,57],[91,58],[44,86],[56,86]],finish:[[22,83],[35,81],[61,71],[54,51],[73,49],[44,86],[56,86]]},
  'side-plank':{start:[[25,59],[35,69],[64,76],[80,81],[103,86],[37,87],[49,87]],finish:[[28,42],[37,53],[64,64],[80,75],[103,86],[37,87],[49,87]],hold:true},
  'incline-push-up':{start:[[29,28],[39,40],[62,58],[79,70],[104,88],[40,56],[40,72]],finish:[[20,46],[32,51],[62,63],[79,72],[104,88],[49,57],[40,72]],apparatus:'M18 75 H52 M24 75 V91 M47 75 V91'},
  'wall-push-up':{start:[[57,25],[55,38],[67,58],[79,73],[88,90],[41,38],[25,38]],finish:[[38,29],[39,40],[58,61],[73,73],[88,90],[39,51],[25,38]],apparatus:'M23 12 V90'},
  'prone-w-raise':{start:[[25,78],[38,81],[70,82],[90,83],[110,84],[46,86],[37,88]],finish:[[25,75],[38,79],[70,82],[90,83],[110,84],[45,67],[33,62]]},
  'heel-slide':{start:supine,finish:[[22,81],[33,81],[66,81],[86,79],[108,85],[45,85],[58,85]]},
  'bird-dog':{start:tabletop,finish:[[29,44],[43,53],[76,55],[93,54],[111,53],[28,49],[14,47]]},
  'knee-plank':{start:[[27,52],[37,61],[60,69],[80,85],[97,82],[37,85],[20,85]],finish:[[27,52],[37,61],[60,69],[80,85],[97,82],[37,85],[20,85]],hold:true},
  'bent-knee-side-plank':{start:[[26,57],[35,68],[62,77],[78,86],[93,77],[36,87],[48,87]],finish:[[28,44],[37,55],[60,65],[78,86],[93,77],[36,87],[48,87]],hold:true},
};
demos['dumbbell-romanian-deadlift'] = demos['bodyweight-hip-hinge'];

function Figure({demo,finish=false,animate=false}: {demo:Demo; finish?:boolean; animate?:boolean}) {
  const path = (pose:Pose) => {
    const [head,shoulder,hip,knee,foot,elbow,hand] = pose;
    return 'M'+head+' L'+shoulder+' L'+hip+' L'+knee+' L'+foot+' l-6,1 M'+shoulder+' L'+elbow+' L'+hand;
  };
  const pose = finish ? demo.finish : demo.start;
  const motion = (attributeName:string,start:string|number,end:string|number) =>
    animate ? <animate attributeName={attributeName} values={[start,start,end,end,start].join(';')} keyTimes="0;0.12;0.5;0.68;1" dur="3.2s" repeatCount="indefinite"/> : null;
  return <svg viewBox="0 0 128 100" aria-hidden="true" className="mv-figure" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={floor} stroke="#73816e" strokeWidth="1.5"/>
    {demo.apparatus && <path d={demo.apparatus} stroke="#8aa092" strokeWidth="3"/>}
    <path d={path(pose)} stroke="#d7f69a" strokeWidth="6">{motion('d',path(demo.start),path(demo.finish))}</path>
    <circle cx={pose[0][0]} cy={pose[0][1]} r="7" fill="#f4f6ed">
      {motion('cx',demo.start[0][0],demo.finish[0][0])}{motion('cy',demo.start[0][1],demo.finish[0][1])}
    </circle>
  </svg>;
}

export function ExerciseMotion({id}:{id:string}) {
  const [paused,setPaused] = useState(false);
  const [reduce,setReduce] = useState(true);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(!!query?.matches || document.documentElement.classList.contains('reduce-motion') || document.body.classList.contains('reduce-motion'));
    sync();
    query?.addEventListener('change',sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
    observer.observe(document.body,{attributes:true,attributeFilter:['class']});
    return () => { query?.removeEventListener('change',sync); observer.disconnect(); };
  },[]);
  const demo = demos[id];
  if (!demo) return null;
  const still = reduce || paused || demo.hold;
  return <figure className="mv-demo" aria-label={exerciseCatalog[id].name + ' movement illustration'}>
    <div className="mv-frames">{still ? <>
      <div><Figure demo={demo}/><span>{demo.hold ? 'Position' : 'Start'}</span></div>
      {(!demo.hold || demo.start !== demo.finish && id.includes('side-plank')) && <div><Figure demo={demo} finish/><span>{demo.hold ? 'Hold' : 'Finish'}</span></div>}
    </> : <div><Figure demo={demo} animate/></div>}</div>
    {!reduce && !demo.hold && <button type="button" aria-pressed={paused} onClick={() => setPaused(value=>!value)}>{paused ? <Play aria-hidden/> : <Pause aria-hidden/>}{paused ? 'Play demo' : 'Pause demo'}</button>}
  </figure>;
}
