import { useEffect, useId, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { exerciseCatalog } from './moveWorkout';
import { blendPose, bone, mirrorLimbs, solvePose, type Point, type Skeleton } from './exerciseRig';
import { demos, FLOOR, type Demo, type Prop } from './exerciseDemos';

/* Side-view skeleton illustrations. Poses and bone lengths live in exerciseDemos.ts and exerciseRig.ts. */

type Joint = 'hip' | 'grip' | 'ankle' | 'knee' | 'shoulder';
export type { Demo };
export { blendPose };

const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Position in the rep at `seconds`: t is 0 at the start pose and 1 at the finish pose. */
export function repState(demo: Pick<Demo, 'hold' | 'tempo'>, seconds: number) {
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

/** The pose at a point in the rep. Alternating moves switch sides on every other rep; holds breathe. */
export function demoPose(demo: Demo, t: number, rep = 0, breath = 0): Skeleton {
  let a = demo.start, b = demo.finish;
  if (demo.alternate && rep % 2 === 1) { a = mirrorLimbs(a); b = mirrorLimbs(b); }
  const pose = blendPose(a, b, t);
  return solvePose(breath ? { ...pose, trunk: pose.trunk - breath * .8, head: (pose.head ?? pose.trunk) - breath * .8 } : pose);
}

/* ---------- Geometry ---------- */
const fmt = (p: Point) => p[0].toFixed(2) + ' ' + p[1].toFixed(2);
const line = (...pts: Point[]) => 'M' + pts.map(fmt).join(' L');
const shift = (p: Point, d: Point): Point => [p[0] + d[0], p[1] + d[1]];
const angle = (a: Point, b: Point) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
const sameLimb = (a: unknown, b: unknown) => a === undefined || JSON.stringify(a) === JSON.stringify(b);

type Parts = Record<'farThigh' | 'farShin' | 'farFoot' | 'farUpper' | 'farFore' | 'thigh' | 'shin' | 'foot' | 'torso' | 'neck' | 'upper' | 'fore', string>
  & { head: Point; hand: Point; farHand: Point; joints: Point[]; shadowX: number; prop: string | null; farProp: string | null; cable: string | null };

function parts(demo: Demo, s: Skeleton): Parts {
  // A far limb that mirrors the near one sits a little behind it, so both read without overlapping.
  const legDepth: Point = sameLimb(demo.start.farLeg, demo.start.leg) && sameLimb(demo.finish.farLeg, demo.finish.leg) ? [-2.4, 0] : [0, 0];
  const armDepth: Point = sameLimb(demo.start.farArm, demo.start.arm) && sameLimb(demo.finish.farArm, demo.finish.arm) ? [-2.2, -1] : [0, 0];
  const n = s.near, f = s.far;
  const fl = (p: Point) => shift(p, legDepth), fa = (p: Point) => shift(p, armDepth);
  const foot = (j: typeof n, m: (p: Point) => Point) => line(m(j.ankle), m(j.heel), m(j.toe)) + ' Z';
  const towardHead = shift(s.shoulder, [(s.head[0] - s.shoulder[0]) * .45, (s.head[1] - s.shoulder[1]) * .45]);
  let prop: string | null = null, farProp: string | null = null, cable: string | null = null;
  if (demo.prop === 'dumbbell') { prop = `translate(${fmt(n.grip)})`; if (demo.pair) farProp = `translate(${fmt(fa(f.grip))})`; }
  if (demo.prop === 'goblet') prop = `translate(${fmt(n.grip)})`;
  if (demo.prop === 'bar') { prop = `translate(${fmt(n.grip)})`; cable = line(n.grip, [n.grip[0], 6]); }
  if (demo.prop === 'sled') prop = `translate(${fmt([(n.heel[0] + n.toe[0]) / 2, (n.heel[1] + n.toe[1]) / 2])}) rotate(${angle(n.heel, n.toe).toFixed(1)})`;
  return {
    farThigh: line(fl(s.hip), fl(f.knee)), farShin: line(fl(f.knee), fl(f.ankle)), farFoot: foot(f, fl),
    farUpper: line(fa(s.shoulder), fa(f.elbow)), farFore: line(fa(f.elbow), fa(f.wrist), fa(f.grip)),
    thigh: line(s.hip, n.knee), shin: line(n.knee, n.ankle), foot: foot(n, p => p),
    torso: line(s.hip, s.shoulder), neck: line(s.shoulder, towardHead),
    upper: line(s.shoulder, n.elbow), fore: line(n.elbow, n.wrist, n.grip),
    head: s.head, hand: n.grip, farHand: fa(f.grip), joints: [s.hip, n.knee, n.elbow],
    shadowX: (s.hip[0] * 2 + s.shoulder[0] + n.ankle[0]) / 4, prop, farProp, cable,
  };
}

const jointOf = (s: Skeleton, joint: Joint): Point => joint === 'hip' ? s.hip : joint === 'shoulder' ? s.shoulder : s.near[joint];
function trailPath(demo: Demo) {
  if (!demo.trail || demo.hold || demo.alternate) return null;
  const pts: Point[] = [];
  for (let i = 0; i <= 24; i++) pts.push(jointOf(demoPose(demo, i / 24), demo.trail));
  return line(...pts);
}

function PropGlyph({ kind }: { kind: Prop }) {
  // Seen from the side, a dumbbell or bar points into the screen, so it shows as its round end.
  if (kind === 'dumbbell') return <g><circle r="3.6"/><circle r="1.3" className="mv-fig-prop__hub"/></g>;
  if (kind === 'bar') return <g><circle r="1.9"/></g>;
  if (kind === 'goblet') return <g><rect x="-.9" y="-4" width="1.8" height="8" rx=".9"/><rect x="-3" y="-6.4" width="6" height="2.8" rx="1.1"/><rect x="-3" y="3.6" width="6" height="2.8" rx="1.1"/></g>;
  return <rect x="-12" y=".8" width="24" height="3" rx="1.2"/>;
}

/* ---------- Rendering ---------- */
const limbParts = ['farThigh', 'farShin', 'farFoot', 'farUpper', 'farFore', 'thigh', 'shin', 'foot', 'torso', 'neck', 'upper', 'fore'] as const;

export function Figure({ demo, t = 0, live = false, paused = false, compact = false, onTick }: {
  demo: Demo; t?: number; live?: boolean; paused?: boolean; compact?: boolean;
  onTick?: (state: ReturnType<typeof repState>) => void;
}) {
  const gid = 'mvfig' + useId().replace(/:/g, '');
  const svg = useRef<SVGSVGElement>(null);
  const tick = useRef(onTick);
  tick.current = onTick;
  const first = parts(demo, demoPose(demo, t));
  const trail = compact ? null : trailPath(demo);

  useEffect(() => {
    const node = svg.current;
    if (!live || paused || !node) return;
    let frame = 0, visible = true, last = -1;
    const started = performance.now();
    const q = <T extends Element>(part: string) => node.querySelector<T>(`[data-part="${part}"]`);
    const paths = limbParts.map(name => [name, q<SVGPathElement>(name)] as const);
    const head = q<SVGCircleElement>('head'), hand = q<SVGCircleElement>('hand'), farHand = q<SVGCircleElement>('farHand'), shadow = q<SVGEllipseElement>('shadow');
    const prop = q<SVGGElement>('prop'), farProp = q<SVGGElement>('farProp'), cable = q<SVGPathElement>('cable');
    const joints = [0, 1, 2].map(i => q<SVGCircleElement>('joint' + i));
    const place = (el: SVGCircleElement | null, p: Point) => { el?.setAttribute('cx', p[0].toFixed(2)); el?.setAttribute('cy', p[1].toFixed(2)); };
    const paint = (now: number) => {
      frame = requestAnimationFrame(paint);
      if (!visible || document.hidden) return;
      if (compact && now - last < 33) return; // thumbnails at ~30 fps
      last = now;
      const state = repState(demo, (now - started) / 1000);
      const p = parts(demo, demoPose(demo, state.t, state.rep, state.breath));
      for (const [name, el] of paths) el?.setAttribute('d', p[name]);
      place(head, p.head); place(hand, p.hand); place(farHand, p.farHand);
      shadow?.setAttribute('cx', p.shadowX.toFixed(2));
      p.joints.forEach((j, i) => place(joints[i], j));
      if (p.prop) prop?.setAttribute('transform', p.prop);
      if (p.farProp) farProp?.setAttribute('transform', p.farProp);
      if (p.cable) cable?.setAttribute('d', p.cable);
      tick.current?.(state);
    };
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => { visible = e.isIntersecting; }) : null;
    io?.observe(node);
    frame = requestAnimationFrame(paint);
    return () => { cancelAnimationFrame(frame); io?.disconnect(); };
  }, [demo, live, paused, compact]);

  const P = { stopColor: 'hsl(var(--primary))' }, A = { stopColor: 'hsl(var(--accent))' };
  const stroke = `url(#${gid})`;
  return <svg ref={svg} viewBox="0 0 128 100" aria-hidden="true" className="mv-figure" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      {/* User-space units: a perfectly flat limb has a zero-height box, which would hide a bounding-box gradient. */}
      <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="10" y1="10" x2="118" y2="95"><stop offset="0" style={P}/><stop offset="1" style={A}/></linearGradient>
      <radialGradient id={gid + 's'}><stop offset="0" style={{ stopColor: 'hsl(var(--foreground))', stopOpacity: .28 }}/><stop offset="1" style={{ stopColor: 'hsl(var(--foreground))', stopOpacity: 0 }}/></radialGradient>
    </defs>
    <path className="mv-fig-floor" d={'M4 ' + FLOOR + ' H124'}/>
    <ellipse data-part="shadow" cx={first.shadowX} cy={FLOOR + 1.5} rx={compact ? 20 : 26} ry="2.6" fill={`url(#${gid}s)`}/>
    {demo.apparatus && <path className="mv-fig-gear" d={demo.apparatus}/>}
    {trail && <path className="mv-fig-trail" d={trail} stroke={stroke}/>}
    {first.cable && <path data-part="cable" className="mv-fig-cable" d={first.cable}/>}
    <g className="mv-fig-far" stroke={stroke}>
      <path data-part="farThigh" d={first.farThigh} strokeWidth="6.2"/>
      <path data-part="farShin" d={first.farShin} strokeWidth="4.8"/>
      <path data-part="farFoot" d={first.farFoot} strokeWidth="2.2" fill={stroke}/>
      <path data-part="farUpper" d={first.farUpper} strokeWidth="4.6"/>
      <path data-part="farFore" d={first.farFore} strokeWidth="3.6"/>
      <circle data-part="farHand" cx={first.farHand[0]} cy={first.farHand[1]} r="1.9" fill={stroke} stroke="none"/>
    </g>
    {first.farProp && demo.prop && <g data-part="farProp" className="mv-fig-prop mv-fig-prop--far" transform={first.farProp}><PropGlyph kind={demo.prop}/></g>}
    <g stroke={stroke} className="mv-fig-body">
      <path data-part="thigh" d={first.thigh} strokeWidth="6.8"/>
      <path data-part="shin" d={first.shin} strokeWidth="5.2"/>
      <path data-part="foot" d={first.foot} strokeWidth="2.4" fill={stroke}/>
      <path data-part="torso" d={first.torso} strokeWidth="10"/>
      <path data-part="neck" d={first.neck} strokeWidth="4.4"/>
      <path data-part="upper" d={first.upper} strokeWidth="5"/>
      <path data-part="fore" d={first.fore} strokeWidth="4"/>
      <circle data-part="hand" cx={first.hand[0]} cy={first.hand[1]} r="2.1" fill={stroke} stroke="none"/>
    </g>
    {first.prop && demo.prop && <g data-part="prop" className="mv-fig-prop" transform={first.prop}><PropGlyph kind={demo.prop}/></g>}
    {first.joints.map((j, i) => <circle key={i} data-part={'joint' + i} className="mv-fig-joint" cx={j[0]} cy={j[1]} r={i === 0 ? 2.2 : 1.6}/>)}
    <circle data-part="head" className="mv-fig-head" cx={first.head[0]} cy={first.head[1]} r={bone.headRadius}/>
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
