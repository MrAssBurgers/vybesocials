import { useEffect, useId, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { exerciseCatalog } from './moveWorkout';

/* Side-view skeletal illustrations.
   Each demo has two key poses. Bones rotate about their parent joint with (near) constant length,
   so limbs swing through real arcs instead of stretching, and the root joint stays planted. */

type Point = [number, number];
// Landmark order: head, shoulder, hip, knee, foot, elbow, hand.
type Pose = [Point, Point, Point, Point, Point, Point, Point];
const HEAD = 0, SHOULDER = 1, HIP = 2, KNEE = 3, FOOT = 4, ELBOW = 5, HAND = 6;
type Prop = 'dumbbell' | 'goblet' | 'sled' | 'bar';
type Demo = {
  start: Pose; finish: Pose; apparatus?: string;
  /** Which joint stays put while the body moves. Standing work pivots on the foot, lying or seated work on the hip. */
  root?: 'foot' | 'hip';
  /** Labels for start→finish and finish→start. */
  phases: [string, string];
  /** Seconds for start→finish and back; the lowering half is the slower one. */
  tempo?: [number, number];
  hold?: 'breathe' | 'lift';
  prop?: Prop;
  /** Far-side limbs move opposite the near side (dead bug, bird dog). */
  alternate?: boolean;
  /** Joint whose path is traced to show range of motion. */
  trail?: number;
};

const standing: Pose = [[66,18],[65,31],[65,55],[64,73],[64,91],[67,44],[66,54]];
const squat: Pose = [[66,40],[62,50],[46,64],[71,69],[63,91],[75,49],[83,42]];
const supine: Pose = [[22,81],[33,81],[66,81],[82,57],[98,86],[45,85],[58,85]];
const tabletop: Pose = [[29,44],[43,53],[76,55],[77,78],[96,85],[40,70],[37,87]];
const hinge: Pose = [[91,44],[79,44],[52,56],[66,72],[64,91],[81,58],[81,72]];
const bench = 'M20 74 H88 M29 74 V91 M81 74 V91';
const floor = 'M8 91 H120';
const plankPose: Pose = [[26,50],[37,57],[61,66],[79,76],[99,85],[36,85],[20,85]];
const kneePlank: Pose = [[27,52],[37,61],[60,69],[80,85],[97,82],[37,85],[20,85]];

const demos: Record<string, Demo> = {
  'bodyweight-squat': { start: standing, finish: squat, phases: ['Sit back', 'Drive up'], tempo: [1.5, 1.05], trail: HIP },
  'goblet-squat-to-bench': { start: standing, finish: squat, apparatus: 'M24 69 H52 M29 69 V90 M48 69 V90', phases: ['Sit to the bench', 'Stand tall'], tempo: [1.5, 1.05], prop: 'goblet', trail: HIP },
  'leg-press': { start: [[22,42],[27,53],[39,74],[62,49],[62,61],[34,63],[40,68]], finish: [[22,42],[27,53],[39,74],[65,55],[92,35],[34,63],[40,68]],
    apparatus: 'M15 40 L32 80 H50 M41 87 L108 32', root: 'hip', phases: ['Press', 'Control back'], tempo: [1.05, 1.5], prop: 'sled', trail: FOOT },
  'bodyweight-hip-hinge': { start: standing, finish: hinge, phases: ['Hips back', 'Stand tall'], tempo: [1.5, 1.05], trail: HAND },
  'dumbbell-romanian-deadlift': { start: standing, finish: hinge, phases: ['Hips back', 'Stand tall'], tempo: [1.5, 1.05], prop: 'dumbbell', trail: HAND },
  'dumbbell-bench-press': { start: [[23,66],[35,65],[65,66],[82,67],[84,90],[46,75],[47,56]], finish: [[23,66],[35,65],[65,66],[82,67],[84,90],[36,47],[36,29]],
    apparatus: bench, root: 'hip', phases: ['Press up', 'Lower slowly'], tempo: [1.05, 1.5], prop: 'dumbbell', trail: HAND },
  'supported-dumbbell-row': { start: [[33,40],[43,49],[75,50],[83,64],[91,89],[45,65],[47,79]], finish: [[33,40],[43,49],[75,50],[83,64],[91,89],[62,46],[60,60]],
    apparatus: 'M20 67 H66 M25 67 V90 M58 67 V90', phases: ['Elbow to hip', 'Lower'], tempo: [1, 1.4], prop: 'dumbbell', trail: HAND },
  'dead-bug': { start: [[24,84],[36,80],[69,80],[70,59],[91,59],[37,62],[37,45]], finish: [[24,84],[36,80],[69,80],[88,73],[106,72],[21,68],[10,56]],
    root: 'hip', phases: ['Reach away', 'Back to center'], tempo: [1.4, 1.1], alternate: true },
  'forearm-plank': { start: plankPose, finish: plankPose, root: 'foot', phases: ['Hold', 'Breathe'], hold: 'breathe' },
  'glute-bridge': { start: supine, finish: [[22,81],[34,80],[65,58],[87,48],[98,86],[45,85],[58,85]], phases: ['Lift hips', 'Lower'], tempo: [1, 1.4], trail: HIP },
  'dumbbell-shoulder-press': { start: [[64,27],[62,40],[63,63],[62,77],[62,91],[77,45],[78,32]], finish: [[64,27],[62,40],[63,63],[62,77],[62,91],[67,24],[68,8]],
    phases: ['Press up', 'Lower'], tempo: [1.05, 1.45], prop: 'dumbbell', trail: HAND },
  'lat-pulldown': { start: [[58,40],[59,51],[60,72],[79,72],[79,91],[58,33],[58,16]], finish: [[58,40],[59,51],[60,72],[79,72],[79,91],[43,58],[54,46]],
    apparatus: 'M33 14 V8 H95 V89 M44 79 H72 M52 79 V91', root: 'hip', phases: ['Pull to chest', 'Release'], tempo: [1.05, 1.5], prop: 'bar', trail: HAND },
  'reverse-crunch': { start: [[22,83],[35,81],[66,81],[74,57],[91,58],[44,86],[56,86]], finish: [[22,83],[35,81],[61,71],[54,51],[73,49],[44,86],[56,86]],
    root: 'hip', phases: ['Curl knees in', 'Lower'], tempo: [1.05, 1.45], trail: KNEE },
  'side-plank': { start: [[25,59],[35,69],[64,76],[80,81],[103,86],[37,87],[49,87]], finish: [[28,42],[37,53],[64,64],[80,75],[103,86],[37,87],[49,87]],
    phases: ['Lift', 'Hold'], hold: 'lift', tempo: [1.3, 1.1] },
  'incline-push-up': { start: [[29,28],[39,40],[62,58],[79,70],[104,88],[40,56],[40,72]], finish: [[20,46],[32,51],[62,63],[79,72],[104,88],[49,57],[40,72]],
    apparatus: 'M18 75 H52 M24 75 V91 M47 75 V91', phases: ['Lower', 'Push away'], tempo: [1.45, 1.05], trail: SHOULDER },
  'wall-push-up': { start: [[57,25],[55,38],[67,58],[79,73],[88,90],[41,38],[25,38]], finish: [[38,29],[39,40],[58,61],[73,73],[88,90],[39,51],[25,38]],
    apparatus: 'M23 10 V91', phases: ['Lean in', 'Push away'], tempo: [1.4, 1.05], trail: SHOULDER },
  'prone-w-raise': { start: [[25,78],[38,81],[70,82],[90,83],[110,84],[46,86],[37,88]], finish: [[25,75],[38,79],[70,82],[90,83],[110,84],[45,67],[33,62]],
    root: 'hip', phases: ['Lift arms', 'Lower'], tempo: [1.1, 1.4], trail: HAND },
  'heel-slide': { start: supine, finish: [[22,81],[33,81],[66,81],[86,79],[108,85],[45,85],[58,85]], root: 'hip', phases: ['Slide out', 'Draw back'], tempo: [1.3, 1.3], trail: FOOT },
  'bird-dog': { start: tabletop, finish: [[29,44],[43,53],[76,55],[93,54],[111,53],[28,49],[14,47]], root: 'hip', phases: ['Reach long', 'Return'], tempo: [1.4, 1.1], alternate: true },
  'knee-plank': { start: kneePlank, finish: kneePlank, root: 'foot', phases: ['Hold', 'Breathe'], hold: 'breathe' },
  'bent-knee-side-plank': { start: [[26,57],[35,68],[62,77],[78,86],[93,77],[36,87],[48,87]], finish: [[28,44],[37,55],[60,65],[78,86],[93,77],[36,87],[48,87]],
    phases: ['Lift', 'Hold'], hold: 'lift', tempo: [1.3, 1.1] },
};

/* ---------- Kinematics ---------- */
const footTree: [number, number][] = [[FOOT,KNEE],[KNEE,HIP],[HIP,SHOULDER],[SHOULDER,HEAD],[SHOULDER,ELBOW],[ELBOW,HAND]];
const hipTree: [number, number][] = [[HIP,KNEE],[KNEE,FOOT],[HIP,SHOULDER],[SHOULDER,HEAD],[SHOULDER,ELBOW],[ELBOW,HAND]];
const turn = (a: number, b: number, t: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; };

export function blendPose(a: Pose, b: Pose, t: number, root: 'foot' | 'hip' = 'foot'): Pose {
  const tree = root === 'foot' ? footTree : hipTree;
  const r = root === 'foot' ? FOOT : HIP;
  const out: Point[] = [];
  out[r] = [a[r][0] + (b[r][0] - a[r][0]) * t, a[r][1] + (b[r][1] - a[r][1]) * t];
  for (const [p, c] of tree) {
    const ax = a[c][0] - a[p][0], ay = a[c][1] - a[p][1], bx = b[c][0] - b[p][0], by = b[c][1] - b[p][1];
    const angle = turn(Math.atan2(ay, ax), Math.atan2(by, bx), t);
    const length = Math.hypot(ax, ay) + (Math.hypot(bx, by) - Math.hypot(ax, ay)) * t;
    out[c] = [out[p][0] + Math.cos(angle) * length, out[p][1] + Math.sin(angle) * length];
  }
  return out as Pose;
}

const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Position in the rep at `seconds`: t is 0 at the start pose and 1 at the finish pose. */
export function repState(demo: Demo, seconds: number) {
  if (demo.hold === 'breathe') return { t: 0, phase: 0, rep: Math.floor(seconds), breath: Math.sin(seconds * Math.PI * 2 / 3.6) };
  const [go, back] = demo.tempo ?? [1.2, 1.2];
  const pauseA = demo.hold === 'lift' ? .5 : .35, pauseB = demo.hold === 'lift' ? 2.4 : .3;
  const cycle = pauseA + go + pauseB + back;
  const rep = Math.floor(seconds / cycle);
  let x = seconds % cycle;
  if (x < pauseA) return { t: 0, phase: 0, rep, breath: 0 };
  x -= pauseA;
  if (x < go) return { t: ease(x / go), phase: 0, rep, breath: 0 };
  x -= go;
  if (x < pauseB) return { t: 1, phase: 1, rep, breath: demo.hold === 'lift' ? Math.sin(x * Math.PI * 2 / 2.4) : 0 };
  x -= pauseB;
  return { t: 1 - ease(x / back), phase: 1, rep, breath: 0 };
}

/* ---------- Geometry ---------- */
const fmt = (p: Point) => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
const line = (...pts: Point[]) => 'M' + pts.map(fmt).join(' L');
type Shape = {
  farLeg: string; farArm: string; torso: string; neck: string; nearLeg: string; nearArm: string;
  head: Point; joints: Point[]; shadowX: number; prop: string | null; cable: string | null;
};
const FAR: Point = [-2.6, -1.8];
const shift = (p: Point): Point => [p[0] + FAR[0], p[1] + FAR[1]];

function shape(demo: Demo, t: number, breath = 0): Shape {
  const root = demo.root ?? 'foot';
  const near = blendPose(demo.start, demo.finish, t, root);
  if (breath) for (const i of [HEAD, SHOULDER, HIP]) near[i] = [near[i][0], near[i][1] - breath * .7];
  const far = demo.alternate ? blendPose(demo.start, demo.finish, 1 - t, root) : near;
  const farLegPts = demo.alternate ? [near[HIP], far[KNEE], far[FOOT]] : [near[HIP], near[KNEE], near[FOOT]].map(shift);
  const farArmPts = demo.alternate ? [near[SHOULDER], far[ELBOW], far[HAND]] : [near[SHOULDER], near[ELBOW], near[HAND]].map(shift);
  const foot = near[FOOT], knee = near[KNEE];
  const toe: Point = [foot[0] + (foot[0] >= knee[0] ? 5 : -5) * (Math.abs(foot[1] - knee[1]) > 8 ? 1 : .2), foot[1] + (Math.abs(foot[1] - knee[1]) > 8 ? 0 : 4)];
  let prop: string | null = null, cable: string | null = null;
  const hand = near[HAND], elbow = near[ELBOW];
  const forearm = Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]) * 180 / Math.PI;
  if (demo.prop === 'dumbbell') prop = `translate(${fmt(hand)}) rotate(${(forearm + 90).toFixed(1)})`;
  if (demo.prop === 'goblet') prop = `translate(${fmt(hand)}) rotate(0)`;
  if (demo.prop === 'bar') { prop = `translate(${fmt(hand)}) rotate(0)`; cable = `M${hand[0].toFixed(1)} ${hand[1].toFixed(1)} L${hand[0].toFixed(1)} 9`; }
  if (demo.prop === 'sled') {
    const shin = Math.atan2(foot[1] - knee[1], foot[0] - knee[0]) * 180 / Math.PI;
    prop = `translate(${fmt(foot)}) rotate(${(shin + 90).toFixed(1)})`;
  }
  return {
    farLeg: line(...farLegPts), farArm: line(...farArmPts),
    torso: line(near[HIP], near[SHOULDER]), neck: line(near[SHOULDER], near[HEAD]),
    nearLeg: line(near[HIP], near[KNEE], near[FOOT], toe), nearArm: line(near[SHOULDER], near[ELBOW], near[HAND]),
    head: near[HEAD], joints: [near[HIP], near[KNEE], near[ELBOW]], shadowX: (near[HIP][0] + near[FOOT][0]) / 2, prop, cable,
  };
}

function trailPath(demo: Demo) {
  if (demo.trail == null || demo.hold) return null;
  const pts: Point[] = [];
  for (let i = 0; i <= 24; i++) pts.push(blendPose(demo.start, demo.finish, i / 24, demo.root)[demo.trail]);
  return line(...pts);
}

function PropGlyph({ kind }: { kind: Prop }) {
  if (kind === 'dumbbell') return <g><rect x="-5.2" y="-1" width="10.4" height="2" rx="1"/><rect x="-7" y="-3.4" width="3" height="6.8" rx="1.2"/><rect x="4" y="-3.4" width="3" height="6.8" rx="1.2"/></g>;
  if (kind === 'goblet') return <g><rect x="-1" y="-6" width="2" height="12" rx="1"/><rect x="-3.6" y="-8" width="7.2" height="3" rx="1.2"/><rect x="-3.6" y="5" width="7.2" height="3" rx="1.2"/></g>;
  if (kind === 'bar') return <rect x="-15" y="-1.2" width="30" height="2.4" rx="1.2"/>;
  return <rect x="-10" y="-1.6" width="20" height="3.2" rx="1.4"/>;
}

/* ---------- Rendering ---------- */
function Figure({ demo, t = 0, live = false, paused = false, compact = false, onTick }: {
  demo: Demo; t?: number; live?: boolean; paused?: boolean; compact?: boolean;
  onTick?: (state: ReturnType<typeof repState>) => void;
}) {
  const gid = 'mvfig' + useId().replace(/:/g, '');
  const svg = useRef<SVGSVGElement>(null);
  const tick = useRef(onTick);
  tick.current = onTick;
  const first = shape(demo, t);
  const trail = compact ? null : trailPath(demo);

  useEffect(() => {
    const node = svg.current;
    if (!live || paused || !node) return;
    let frame = 0, visible = true, last = -1;
    const started = performance.now();
    const q = <T extends Element>(part: string) => node.querySelector<T>(`[data-part="${part}"]`);
    const parts = {
      farLeg: q<SVGPathElement>('farLeg'), farArm: q<SVGPathElement>('farArm'), torso: q<SVGPathElement>('torso'), neck: q<SVGPathElement>('neck'),
      nearLeg: q<SVGPathElement>('nearLeg'), nearArm: q<SVGPathElement>('nearArm'), head: q<SVGCircleElement>('head'), shadow: q<SVGEllipseElement>('shadow'),
      prop: q<SVGGElement>('prop'), cable: q<SVGPathElement>('cable'), joints: [0, 1, 2].map(i => q<SVGCircleElement>('joint' + i)),
    };
    const paint = (now: number) => {
      frame = requestAnimationFrame(paint);
      if (!visible || document.hidden) return;
      if (compact && now - last < 33) return; // thumbnails at ~30 fps
      last = now;
      const state = repState(demo, (now - started) / 1000);
      const s = shape(demo, state.t, state.breath);
      parts.farLeg?.setAttribute('d', s.farLeg); parts.farArm?.setAttribute('d', s.farArm);
      parts.torso?.setAttribute('d', s.torso); parts.neck?.setAttribute('d', s.neck);
      parts.nearLeg?.setAttribute('d', s.nearLeg); parts.nearArm?.setAttribute('d', s.nearArm);
      parts.head?.setAttribute('cx', s.head[0].toFixed(1)); parts.head?.setAttribute('cy', s.head[1].toFixed(1));
      parts.shadow?.setAttribute('cx', s.shadowX.toFixed(1));
      s.joints.forEach((j, i) => { parts.joints[i]?.setAttribute('cx', j[0].toFixed(1)); parts.joints[i]?.setAttribute('cy', j[1].toFixed(1)); });
      if (s.prop) parts.prop?.setAttribute('transform', s.prop);
      if (s.cable) parts.cable?.setAttribute('d', s.cable);
      tick.current?.(state);
    };
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => { visible = e.isIntersecting; }) : null;
    io?.observe(node);
    frame = requestAnimationFrame(paint);
    return () => { cancelAnimationFrame(frame); io?.disconnect(); };
  }, [demo, live, paused, compact]);

  const P = { stopColor: 'hsl(var(--primary))' }, A = { stopColor: 'hsl(var(--accent))' };
  return <svg ref={svg} viewBox="0 0 128 100" aria-hidden="true" className="mv-figure" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      {/* User-space units: a perfectly flat limb has a zero-height box, which would hide a bounding-box gradient. */}
      <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="10" y1="10" x2="118" y2="95"><stop offset="0" style={P}/><stop offset="1" style={A}/></linearGradient>
      <radialGradient id={gid + 's'}><stop offset="0" style={{ stopColor: 'hsl(var(--foreground))', stopOpacity: .28 }}/><stop offset="1" style={{ stopColor: 'hsl(var(--foreground))', stopOpacity: 0 }}/></radialGradient>
    </defs>
    <path className="mv-fig-floor" d={floor}/>
    <ellipse data-part="shadow" cx={first.shadowX} cy="92.5" rx={compact ? 20 : 24} ry="2.6" fill={`url(#${gid}s)`}/>
    {demo.apparatus && <path className="mv-fig-gear" d={demo.apparatus}/>}
    {trail && <path className="mv-fig-trail" d={trail} stroke={`url(#${gid})`}/>}
    {first.cable && <path data-part="cable" className="mv-fig-cable" d={first.cable}/>}
    <g className="mv-fig-far" stroke={`url(#${gid})`}>
      <path data-part="farLeg" d={first.farLeg} strokeWidth="5.5"/>
      <path data-part="farArm" d={first.farArm} strokeWidth="4.6"/>
    </g>
    <g stroke={`url(#${gid})`} className="mv-fig-body">
      <path data-part="nearLeg" d={first.nearLeg} strokeWidth="6.4"/>
      <path data-part="torso" d={first.torso} strokeWidth="9.5"/>
      <path data-part="neck" d={first.neck} strokeWidth="4.5"/>
      <path data-part="nearArm" d={first.nearArm} strokeWidth="5.4"/>
    </g>
    {first.prop && demo.prop && <g data-part="prop" className="mv-fig-prop" transform={first.prop}><PropGlyph kind={demo.prop}/></g>}
    {first.joints.map((j, i) => <circle key={i} data-part={'joint' + i} className="mv-fig-joint" cx={j[0]} cy={j[1]} r={i === 0 ? 2.4 : 1.9}/>)}
    <circle data-part="head" className="mv-fig-head" cx={first.head[0]} cy={first.head[1]} r="6.8"/>
  </svg>;
}

/** Small looping preview used in plan strips. Static when motion is reduced. */
export function ExerciseThumb({ id }: { id: string }) {
  const reduce = useReducedMotion();
  const demo = demos[id];
  if (!demo) return null;
  return <span className="mv-thumb" aria-hidden="true"><Figure demo={demo} compact live={!reduce} t={demo.hold === 'lift' ? 1 : 0}/></span>;
}

export function useReducedMotion() {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(!!query?.matches || document.documentElement.classList.contains('reduce-motion') || document.body.classList.contains('reduce-motion'));
    sync();
    query?.addEventListener('change', sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => { query?.removeEventListener('change', sync); observer.disconnect(); };
  }, []);
  return reduce;
}

export function ExerciseMotion({ id }: { id: string }) {
  const [paused, setPaused] = useState(false);
  const reduce = useReducedMotion();
  const hud = useRef<HTMLDivElement>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const lastPhase = useRef('');
  const demo = demos[id];
  if (!demo) return null;
  const name = exerciseCatalog[id].name;
  const still = reduce || paused;
  const holdLabel = demo.hold === 'breathe';
  return <figure className="mv-demo" data-still={still || undefined} aria-label={name + ' movement illustration'}>
    {still ? <div className="mv-frames">
      <div><Figure demo={demo} t={0}/><span>{holdLabel ? 'Position' : 'Start'}</span></div>
      {!holdLabel && <div><Figure demo={demo} t={1}/><span>{demo.hold === 'lift' ? 'Hold' : 'Finish'}</span></div>}
    </div> : <div className="mv-stage-fig">
      <div className="mv-demo__hud" ref={hud} aria-hidden="true"><span className="mv-demo__phase">{demo.phases[0]}</span><b className="mv-demo__rep">{holdLabel ? '0 s' : 'Rep 1'}</b></div>
      <Figure demo={demo} live onTick={state => {
        const label = demo.phases[state.phase];
        const box = hud.current;
        if (box) {
          if (label !== lastPhase.current) {
            lastPhase.current = label;
            const el = box.querySelector('.mv-demo__phase');
            if (el) { el.textContent = label; el.classList.remove('mv-flip'); void (el as HTMLElement).offsetWidth; el.classList.add('mv-flip'); }
          }
          const rep = box.querySelector('.mv-demo__rep');
          const text = holdLabel ? state.rep + ' s' : 'Rep ' + (state.rep % 8 + 1);
          if (rep && rep.textContent !== text) rep.textContent = text;
        }
        if (meter.current) meter.current.style.transform = `scaleX(${holdLabel ? (state.breath + 1) / 2 : state.t})`;
      }}/>
      <div className="mv-demo__foot">
        <span className="mv-tempo" aria-hidden="true"><i ref={meter}/></span>
        <button type="button" className="mv-demo__toggle" aria-pressed={false} aria-label="Pause demo" onClick={() => setPaused(true)}><Pause aria-hidden/></button>
      </div>
    </div>}
    {still && !reduce && <button type="button" aria-pressed onClick={() => setPaused(false)}><Play aria-hidden/>Play demo</button>}
  </figure>;
}
