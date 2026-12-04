import { describe, expect, it } from 'vitest';
import { restRemainingMs } from './restTimer';
import {
  availableSubstitutions, beginSets, extendRest, MAX_REST_MS, convertMoveLoad, createSession, exerciseCatalog, finishCardio,
  finishPartial, isMoveSession, logSet, moveRoutines, nextAfterRest, setTimer, startCardio, substitute,
  toggleCardio, toggleTimer, type CreateMoveSessionOptions, type MoveSession, type MoveSetInput,
} from './moveWorkout';

const day = 86400000;
const start = Date.UTC(2026, 11, 1);
function workout(overrides: Partial<CreateMoveSessionOptions> = {}) {
  return createSession({
    now: start, id: 'workout', routine: 'A', readiness: 'ready', minutes: 30, experience: 'new', unit: 'lb', ...overrides,
  });
}

function perform(session: MoveSession, customize?: (ex: string) => Partial<MoveSetInput>) {
  let now = session.startedAt;
  let active = beginSets(session, now);
  while (active.status === 'active') {
    expect(isMoveSession(JSON.parse(JSON.stringify(active)))).toBe(true);
    const step = active.plan[active.exerciseIndex];
    const exercise = exerciseCatalog[step.exerciseId];
    active = logSet(active, {
      amount: step.target, effort: 'moderate', load: exercise.usesLoad ? 20 : null, ...customize?.(step.exerciseId),
    }, ++now);
    expect(isMoveSession(active)).toBe(true);
    if (active.phase === 'rest') active = nextAfterRest(active, ++now);
  }
  return active;
}

describe('MOVE routine selection', () => {
  it('includes both original six-movement routines and accessible, load-free alternatives', () => {
    expect(workout().plan.map(p => p.exerciseId)).toEqual(moveRoutines.A);
    expect(workout({ routine: 'B' }).plan.map(p => p.exerciseId)).toEqual(moveRoutines.B);
    for (const exercise of Object.values(exerciseCatalog)) {
      expect(exercise.cues.length).toBeGreaterThan(1);
      expect(exercise.alternatives.every(id => !!exerciseCatalog[id])).toBe(true);
    }
    const plan = workout({ equipment: [], restrictedIds: ['bodyweight-squat'] }).plan;
    expect(plan.every(p => exerciseCatalog[p.exerciseId].equipment.length === 0)).toBe(true);
    expect(plan.some(p => p.exerciseId === 'bodyweight-squat')).toBe(false);
    expect(() => workout({ restrictedIds: Object.keys(exerciseCatalog) })).toThrow(/No movements/);
  });

  it('offers a supported dumbbell row for pulldowns, with per-side guidance', () => {
    const plan = workout({ routine: 'B', equipment: ['dumbbells', 'bench'] }).plan;
    expect(plan[3].exerciseId).toBe('supported-dumbbell-row');
    expect(exerciseCatalog[plan[3].exerciseId].perSide).toBe(true);
  });

  it('reduces work on short and lighter days without reducing recovery', () => {
    const standard = workout();
    const short = workout({ minutes: 15 });
    const light = workout({ readiness: 'lighter' });
    expect(short.plan.map(p => p.exerciseId)).toEqual(['leg-press', 'dumbbell-bench-press', 'dead-bug']);
    expect(short.plan.every(p => p.sets === 1 && p.restSeconds === standard.plan[0].restSeconds)).toBe(true);
    expect(light.plan.every(p => p.sets === 1 && p.restSeconds === standard.plan[0].restSeconds)).toBe(true);
    expect(light.plan[0].target).toBeLessThan(standard.plan[0].target);
  });

  it('keeps the lower volume for younger and unknown-age members and beginners', () => {
    const settings = { experience: 'regular' as const, minutes: 45 };
    expect(workout(settings).plan[0].sets).toBe(2);
    expect(workout({ ...settings, youth: true }).plan[0].sets).toBe(2);
    expect(workout({ ...settings, youth: false }).plan[0].sets).toBe(3);
    expect(workout({ ...settings, experience: 'new', youth: false }).plan[0].sets).toBe(2);
    expect(workout().plan[0].suggestedLoad).toBeNull();
  });

  it('persists private setup preferences without using body weight to select loads or volume', () => {
    const weight = { value: 72.5, unit: 'kg' as const };
    const saved = workout({ experience: 'regular', daysPerWeek: 3, minutes: 45, bodyWeight: weight });
    expect(saved).toMatchObject({ availableMinutes: 45, experience: 'regular', daysPerWeek: 3, bodyWeight: weight });
    expect(saved.plan).toEqual(workout({ experience: 'regular', minutes: 45, bodyWeight: { value: 225, unit: 'lb' } }).plan);
    expect(isMoveSession(JSON.parse(JSON.stringify(saved)))).toBe(true);
    expect(workout().bodyWeight).toBeNull();
    expect(() => workout({ bodyWeight: { value: NaN, unit: 'kg' } })).toThrow();
  });
});

describe('movement and timer checkpoints', () => {
  it('recovers a warmup through suspension, pause and resume without adding time or invented sets', () => {
    const fresh = workout();
    const paused = toggleTimer(fresh, start + 30000);
    expect(paused.timer).toEqual({ state: 'paused', durationMs: 180000, remainingMs: 150000 });
    const resumed = toggleTimer(JSON.parse(JSON.stringify(paused)), start + 2 * day);
    expect(restRemainingMs(resumed.timer!, start + 2 * day)).toBe(150000);
    expect(restRemainingMs(resumed.timer!, start + 3 * day)).toBe(0);
    expect(resumed.phase).toBe('warmup');
    expect(resumed.logs).toHaveLength(0);
    expect(setTimer(resumed, { state: 'paused', durationMs: 10, remainingMs: 10 })).toBe(resumed);
  });

  it('logs a confirmed set, rests and keeps the workout checkpoint immutable', () => {
    const ex = beginSets(workout(), start);
    const rest = logSet(ex, { amount: 7, effort: 'moderate', load: 15.5, method: 'camera' }, start + 500);
    expect(ex.logs).toEqual([]);
    expect(rest.logs[0]).toMatchObject({ planIndex: 0, setNumber: 1, exerciseId: 'leg-press', amount: 7, unit: 'lb', load: 15.5, method: 'camera' });
    expect(rest.phase).toBe('rest');
    expect(logSet(rest, { amount: 9, effort: 'easy' })).toBe(rest);
    const next = nextAfterRest(rest, start + day);
    expect(next.exerciseIndex).toBe(0);
    expect(next.logs).toHaveLength(1);
    const second = logSet(next, { amount: 8, effort: 'easy' }, start + day);
    expect(nextAfterRest(second, start + day).exerciseIndex).toBe(1);
  });

  it('records a substitution mid-exercise without relabeling completed sets or ignoring exclusions', () => {
    const options = { restrictedIds: ['goblet-squat-to-bench'] };
    const first = beginSets(workout(options), start);
    const afterOne = nextAfterRest(logSet(first, { amount: 8, effort: 'easy' }, start), start);
    expect(availableSubstitutions(afterOne)).toEqual(['bodyweight-squat']);
    expect(substitute(afterOne, 'goblet-squat-to-bench')).toBe(afterOne);
    const swapped = substitute(afterOne, 'bodyweight-squat', start);
    const second = logSet(swapped, { amount: 6, effort: 'moderate' }, start);
    expect(second.logs.map(set => [set.exerciseId, set.setNumber])).toEqual([['leg-press', 1], ['bodyweight-squat', 2]]);
    expect(isMoveSession(second)).toBe(true);
  });

  it('gives a timed unilateral movement time for both sides and stores a per-side result', () => {
    let session = beginSets(workout({ routine: 'B', readiness: 'lighter' }), start);
    for (let i = 0; i < 5; i++) {
      session = nextAfterRest(logSet(session, { amount: 4, effort: 'easy' }, start + i), start + i);
    }
    expect(session.plan[session.exerciseIndex].exerciseId).toBe('side-plank');
    expect(session.timer?.durationMs).toBe(20000);
    const complete = logSet(session, { amount: 9, effort: 'moderate' }, start + 60000);
    expect(complete.logs.at(-1)).toMatchObject({ amount: 9, measure: 'seconds', exerciseId: 'side-plank' });
    expect(complete).toMatchObject({ phase: 'summary', status: 'completed', timer: null });
    expect(finishPartial(complete)).toBe(complete);
  });

  it('extends rest after hard effort and preserves a painful set as partial', () => {
    const ex = beginSets(workout(), start);
    const hard = logSet(ex, { amount: 6, effort: 'hard' }, start);
    // Leg press for 8 reps rests 2 min; a hard set adds 30 s.
    expect(hard.timer?.durationMs).toBe(150000);
    const result = logSet(nextAfterRest(hard, start + 120000), { amount: 2, effort: 'hard', pain: true }, start + 150000);
    expect(result.status).toBe('partial');
    expect(result.logs).toHaveLength(2);
    expect(result.timer).toBeNull();
    expect(nextAfterRest(result)).toBe(result);
    expect(isMoveSession(result)).toBe(true);
  });

  it('rejects invalid manual or assisted values and leaves an unstarted partial intact', () => {
    const ex = beginSets(workout(), start);
    for (const amount of [0, -1, 1.5, Infinity, NaN, 101]) expect(() => logSet(ex, { amount, effort: 'easy' })).toThrow();
    expect(() => logSet(ex, { amount: 7, effort: 'hard', load: -3 })).toThrow();
    expect(finishPartial(workout(), start).logs).toEqual([]);
  });

  it('caps optional cardio at the selected duration after a long lock and excludes time spent paused', () => {
    const completed = perform(workout({ minutes: 15 }));
    const cardio = startCardio(completed, 20, start + day);
    const pause = toggleCardio(cardio, start + day + 30000);
    expect(finishCardio(pause, start + 3 * day).cardio?.seconds).toBe(30);
    const resume = toggleCardio(pause, start + 3 * day);
    const finish = finishCardio(resume, start + 4 * day);
    expect(finish.cardio).toEqual({ timer: null, seconds: 1200 });
    expect(isMoveSession(finish)).toBe(true);
    expect(startCardio(finish, 60)).toBe(finish);
    expect(startCardio(finishPartial(workout()), 20).cardio).toBeNull();
  });
});

describe('history-based progression', () => {
  const first = perform(workout({ now: start - 4 * day, id: 'first' }));
  const second = perform(workout({ now: start - 2 * day, id: 'second' }));
  const history = [first, second];

  it('raises the weight after every rep was hit, in real plate steps and the chosen unit', () => {
    const planned = workout({ history }).plan[0];
    expect(planned).toMatchObject({ exerciseId: 'leg-press', target: 8, sets: 2, suggestedLoad: 30 });
    expect(planned.suggestion).toContain('Go up to 30 lb');
    // 20 lb is 9.07 kg: the next real 5 kg plate step is 10 kg, not 15.
    expect(workout({ history, unit: 'kg' }).plan[0].suggestedLoad).toBe(10);
    expect(convertMoveLoad(10, 'kg', 'lb')).toBe(22.05);
    expect(convertMoveLoad(0, 'lb', 'kg')).toBe(0);
  });

  it('applies history to coach-built plans too', () => {
    const custom = [{ exerciseId: 'leg-press', sets: 2, target: 8 }, { exerciseId: 'dead-bug', sets: 2, target: 6 }];
    const plan = workout({ history, custom }).plan;
    expect(plan[0]).toMatchObject({ exerciseId: 'leg-press', suggestedLoad: 30 });
    expect(plan[1]).toMatchObject({ exerciseId: 'dead-bug', target: 7, suggestedLoad: null });
  });

  it('holds or steps down after a missed target and explains a first weight', () => {
    const entry = (records: MoveSession[]) => workout({ history: records }).plan[0];
    const missed = perform(workout({ now: start - day, id: 'missed' }), () => ({ amount: 6 }));
    expect(entry([first, missed])).toMatchObject({ target: 8, suggestedLoad: 10 });
    expect(entry([]).suggestedLoad).toBeNull();
    expect(entry([]).suggestion).toContain('start light');
    expect(workout({ history, experience: 'regular', minutes: 45, youth: false }).plan[0]).toMatchObject({ target: 8, sets: 3, suggestedLoad: 30 });
  });

  it('keeps the next session lighter after a hard session, pain, an early finish or a lighter-day check-in', () => {
    const hard = perform(workout({ now: start - day, id: 'hard' }), () => ({ effort: 'hard' }));
    const pain = perform(workout({ now: start - day, id: 'pain' }), () => ({ pain: true }));
    const unfinished = finishPartial(logSet(beginSets(workout({ now: start - day, id: 'partial' }), start - day), { amount: 8, effort: 'moderate', load: 20 }, start - day + 1), start - day + 2);
    for (const latest of [hard, pain, unfinished]) {
      const planned = workout({ history: [...history, latest] }).plan[0];
      expect(planned).toMatchObject({ target: 6, sets: 1 });
      expect(planned.suggestedLoad ?? 0).toBeLessThanOrEqual(20);
    }
    expect(workout({ history, readiness: 'lighter' }).plan[0]).toMatchObject({ target: 6, suggestedLoad: 20 });
  });

  it('ignores a workout that was opened and closed without logging anything', () => {
    const empty = finishPartial(workout({ now: start - day, id: 'empty' }), start - day);
    expect(workout({ history: [...history, empty] }).plan[0]).toMatchObject({ sets: 2, suggestedLoad: 30 });
  });
});

describe('persisted checkpoint decoding', () => {
  it('restores older checkpoints without preferences and rejects malformed private setup fields', () => {
    const legacy = workout();
    delete legacy.availableMinutes;
    delete legacy.experience;
    delete legacy.daysPerWeek;
    delete legacy.bodyWeight;
    expect(isMoveSession(legacy)).toBe(true);
    for (const fields of [{ availableMinutes: -2 }, { experience: true }, { daysPerWeek: 4 }, { bodyWeight: { value: 20, unit: 'oz' } }]) {
      expect(isMoveSession({ ...legacy, ...fields })).toBe(false);
    }
  });
  it('rejects cursor/phase mismatches, malformed timers, bad exercise ids and extraneous metrics', () => {
    const ex = beginSets(workout(), start);
    const rest = logSet(ex, { amount: 8, effort: 'moderate' }, start);
    const malformed = [
      null, { ...rest, fitnessXp: 900 }, { ...rest, exerciseIndex: -1 }, { ...rest, timer: null },
      { ...rest, status: 'completed', phase: 'summary', timer: null }, { ...ex, phase: 'warmup' },
      { ...rest, timer: { state: 'paused', durationMs: 1000, remainingMs: 1001 } },
      { ...rest, logs: [{ ...rest.logs[0], award: true }] }, { ...rest, logs: [{ ...rest.logs[0], setNumber: 2 }] },
      { ...rest, plan: [{ ...rest.plan[0], exerciseId: 'constructor' }] },
    ];
    for (const value of malformed) expect(isMoveSession(value)).toBe(false);
  });
});

describe('extendRest', () => {
  function resting() {
    const started = beginSets(workout(), start);
    return logSet(started, { amount: started.plan[0].target, effort: 'moderate' }, start + 1000);
  }
  it('adds time to a running rest without moving the remaining countdown backwards', () => {
    const rest = resting();
    expect(rest.phase).toBe('rest');
    const before = restRemainingMs(rest.timer!, start + 5000);
    const longer = extendRest(rest, 15000, start + 5000);
    expect(longer.timer!.durationMs).toBe(rest.timer!.durationMs + 15000);
    expect(restRemainingMs(longer.timer!, start + 5000)).toBe(before + 15000);
    expect(isMoveSession(longer)).toBe(true);
  });
  it('keeps a paused rest paused and adds to its remainder', () => {
    const rest = resting();
    const paused = toggleTimer(rest, start + 3000);
    const longer = extendRest(paused, 15000, start + 60000);
    expect(longer.timer).toMatchObject({ state: 'paused', remainingMs: (paused.timer as {remainingMs:number}).remainingMs + 15000 });
  });
  it('caps rest at ten minutes and ignores finished rests and other phases', () => {
    let rest = resting();
    for (let i = 0; i < 60; i++) rest = extendRest(rest, 15000, start + 2000);
    expect(rest.timer!.durationMs).toBe(MAX_REST_MS);
    const finished = resting();
    expect(extendRest(finished, 15000, finished.timer!.state === 'running' ? finished.timer!.endsAtMs + 1 : start)).toBe(finished);
    const exercising = beginSets(workout(), start);
    expect(extendRest(exercising, 15000, start)).toBe(exercising);
  });
});
