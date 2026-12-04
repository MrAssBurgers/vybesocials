/**
 * Evidence-based weekly plan builder for VYBE MOVE "My plan".
 *
 * Every number here comes from a cited guideline or meta-analysis listed in
 * `planSources`. The AI coach only explains this plan in friendlier words; it
 * never changes doses. Plans stay conservative: no calorie targets, no loads,
 * and young or unknown-age users get the youth guidance (WHO, NSCA, AASM).
 */
import { rampFor } from './moveProgression';
import { exerciseCatalog, moveRoutines, type MoveCustomExercise, type MoveRoutine, type MoveSession } from './moveWorkout';

export const planGoals = [
  ['lose-fat', 'Lose weight', '🔥'], ['abs', 'Get abs', '🧱'], ['jawline', 'Sharper jawline', '🗿'],
  ['muscle', 'Build muscle', '💪'], ['strength', 'Get stronger', '🏋️'], ['endurance', 'Cardio & stamina', '🫀'],
  ['athletic', 'Athletic & explosive', '⚡'], ['mobility', 'Flexibility', '🧘'], ['posture', 'Better posture', '🧍'], ['health', 'Feel healthier', '🌱'],
] as const;
export type PlanGoal = typeof planGoals[number][0];
export const planLocations = [
  ['gym', 'Gym', 'Machines, benches and dumbbells'], ['home-dumbbells', 'Home + dumbbells', 'A pair of dumbbells'],
  ['home-bodyweight', 'Home, no equipment', 'Just your body'], ['outdoors', 'Park or outdoors', 'Space to walk, run and move'],
] as const;
export type PlanLocation = typeof planLocations[number][0];
export type PlanExperience = 'new' | 'some' | 'experienced';
/** Gym equipment vocabulary (mirrors gymEquipmentIds in functions/src/gymBroCoach.ts). */
export const gymEquipment = [
  ['dumbbells', 'Dumbbells', '🏋️'], ['barbell', 'Barbells & plates', '🏋️‍♂️'], ['bench', 'Benches', '🪑'], ['squat-rack', 'Squat rack', '🏗️'],
  ['smith-machine', 'Smith machine', '🧱'], ['cable-machine', 'Cable machine', '🪢'], ['leg-press', 'Leg press', '🦵'], ['lat-pulldown', 'Lat pulldown', '⬇️'],
  ['pull-up-bar', 'Pull-up bar', '🧗'], ['kettlebells', 'Kettlebells', '🔔'], ['resistance-bands', 'Resistance bands', '➰'], ['treadmill', 'Treadmill', '🏃'],
  ['bike', 'Exercise bike', '🚴'], ['rower', 'Rower', '🚣'], ['elliptical', 'Elliptical', '〰️'], ['stair-climber', 'Stair climber', '🪜'], ['pool', 'Pool', '🏊'], ['turf', 'Turf / open space', '🟩'],
] as const;
export type GymEquipmentId = typeof gymEquipment[number][0];
export const isGymEquipment = (id: unknown): id is GymEquipmentId => gymEquipment.some(([key]) => key === id);
export type PlanInput = { goals: PlanGoal[]; location: PlanLocation; days: number; minutes: 15 | 30 | 45 | 60; experience: PlanExperience; youth: boolean; equipment?: GymEquipmentId[]; gymName?: string };

export type PlanSourceId = 'who2020' | 'acsm2009' | 'schoenfeld2016' | 'schoenfeld2017' | 'vispute2011' | 'donnelly2009' | 'wewege2017' | 'morton2018' | 'faigenbaum2009' | 'watson2015' | 'paruthi2016';
export const planSources: Record<PlanSourceId, { label: string; citation: string; url: string }> = {
  who2020: { label: 'WHO activity guidelines', citation: 'Bull FC et al. WHO 2020 guidelines on physical activity and sedentary behaviour. Br J Sports Med. 2020;54:1451–1462.', url: 'https://doi.org/10.1136/bjsports-2020-102955' },
  acsm2009: { label: 'ACSM progression models', citation: 'American College of Sports Medicine. Progression models in resistance training for healthy adults. Med Sci Sports Exerc. 2009;41(3):687–708.', url: 'https://doi.org/10.1249/MSS.0b013e3181915670' },
  schoenfeld2016: { label: 'Training frequency meta-analysis', citation: 'Schoenfeld BJ, Ogborn D, Krieger JW. Effects of resistance training frequency on measures of muscle hypertrophy. Sports Med. 2016;46(11):1689–1697.', url: 'https://doi.org/10.1007/s40279-016-0543-8' },
  schoenfeld2017: { label: 'Training volume meta-analysis', citation: 'Schoenfeld BJ, Ogborn D, Krieger JW. Dose-response relationship between weekly resistance training volume and increases in muscle mass. J Sports Sci. 2017;35(11):1073–1082.', url: 'https://doi.org/10.1080/02640414.2016.1210197' },
  vispute2011: { label: 'Spot-reduction trial', citation: 'Vispute SS et al. The effect of abdominal exercise on abdominal fat. J Strength Cond Res. 2011;25(9):2559–2564.', url: 'https://doi.org/10.1519/JSC.0b013e3181fb4a46' },
  donnelly2009: { label: 'ACSM weight-management stand', citation: 'Donnelly JE et al. Appropriate physical activity intervention strategies for weight loss and prevention of weight regain for adults. Med Sci Sports Exerc. 2009;41(2):459–471.', url: 'https://doi.org/10.1249/MSS.0b013e3181949333' },
  wewege2017: { label: 'HIIT vs steady cardio meta-analysis', citation: 'Wewege M et al. The effects of high-intensity interval training vs. moderate-intensity continuous training on body composition in overweight and obese adults. Obes Rev. 2017;18(6):635–646.', url: 'https://doi.org/10.1111/obr.12532' },
  morton2018: { label: 'Protein meta-analysis', citation: 'Morton RW et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength. Br J Sports Med. 2018;52(6):376–384.', url: 'https://doi.org/10.1136/bjsports-2017-097608' },
  faigenbaum2009: { label: 'NSCA youth training statement', citation: 'Faigenbaum AD et al. Youth resistance training: updated position statement paper from the National Strength and Conditioning Association. J Strength Cond Res. 2009;23(5 Suppl):S60–S79.', url: 'https://doi.org/10.1519/JSC.0b013e31819df407' },
  watson2015: { label: 'Adult sleep consensus', citation: 'Watson NF et al. Recommended amount of sleep for a healthy adult. Sleep. 2015;38(6):843–844.', url: 'https://doi.org/10.5665/sleep.4716' },
  paruthi2016: { label: 'Youth sleep consensus', citation: 'Paruthi S et al. Recommended amount of sleep for pediatric populations. J Clin Sleep Med. 2016;12(6):785–786.', url: 'https://doi.org/10.5664/jcsm.5866' },
};

export type PlanDayKind = 'strength' | 'cardio' | 'intervals' | 'mobility' | 'rest';
export type PlanDay = { day: string; kind: PlanDayKind; title: string; detail: string; minutes: number; routine?: MoveRoutine };
export type PlanInsight = { title: string; body: string; sources: PlanSourceId[] };
export type WeeklyPlan = { input: PlanInput; headline: string; equipment: string[]; strengthDays: number; cardioMinutes: number; week: PlanDay[]; insights: PlanInsight[]; sources: PlanSourceId[] };

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const strengthPattern: Record<number, number[]> = { 1: [0], 2: [0, 3], 3: [0, 2, 4] };
// Cardio and mobility days fill the gaps between strength days first, keeping Sunday for rest.
const otherDayPreference = [5, 1, 3, 2, 4, 6];
const equipmentFor: Record<PlanLocation, string[]> = { gym: ['bench', 'dumbbells', 'leg-press', 'lat-pulldown'], 'home-dumbbells': ['dumbbells'], 'home-bodyweight': [], outdoors: [] };

export function validPlanInput(value: unknown): value is PlanInput {
  const v = value as PlanInput;
  return !!v && Array.isArray(v.goals) && v.goals.length >= 1 && v.goals.length <= 4 && v.goals.every(g => planGoals.some(([id]) => id === g))
    && planLocations.some(([id]) => id === v.location) && Number.isInteger(v.days) && v.days >= 2 && v.days <= 6
    && [15, 30, 45, 60].includes(v.minutes) && ['new', 'some', 'experienced'].includes(v.experience) && typeof v.youth === 'boolean'
    && (v.equipment === undefined || (Array.isArray(v.equipment) && v.equipment.every(isGymEquipment)))
    && (v.gymName === undefined || (typeof v.gymName === 'string' && v.gymName.length <= 120));
}

export function buildWeeklyPlan(input: PlanInput): WeeklyPlan {
  const goals = new Set(input.goals);
  const has = (...ids: PlanGoal[]) => ids.some(id => goals.has(id));
  const muscleFocus = has('muscle', 'strength');
  // WHO: muscle strengthening on 2+ days (adults) / 3 days (youth). Schoenfeld 2016: 2x/week per muscle beats 1x.
  // The app runs full-body A/B sessions, so 3 strength days covers every muscle 2-3x a week.
  let strengthDays = muscleFocus || input.youth ? 3 : 2;
  if (has('endurance') && !muscleFocus) strengthDays = 2;
  strengthDays = Math.min(strengthDays, input.days, 3);
  if (input.days >= 4 && muscleFocus) strengthDays = 3;
  const intervalsOk = has('lose-fat', 'athletic', 'endurance') && input.experience !== 'new';
  // Full-body strength days never fall back to back (48 h between sessions, ACSM 2009).
  const strengthSlots = strengthPattern[strengthDays];
  const otherSlots = otherDayPreference.filter(d => !strengthSlots.includes(d)).slice(0, input.days - strengthDays).sort((a, b) => a - b);
  const gear = new Set<string>(input.equipment ?? []);
  const machines = ([['treadmill', 'incline treadmill walk'], ['bike', 'bike'], ['rower', 'rower'], ['elliptical', 'elliptical'], ['stair-climber', 'stair climber'], ['pool', 'swim']] as const)
    .filter(([id]) => gear.has(id)).map(([, label]) => label);
  const cardioLabel = machines.length ? machines.slice(0, 4).join(', ')
    : input.location === 'gym' ? 'bike, rower, incline walk or elliptical' : input.location === 'outdoors' ? 'brisk walk, jog, hike or bike ride' : 'brisk walk, stairs, dance or a home circuit';
  const week: PlanDay[] = weekdays.map((day, index) => {
    const s = strengthSlots.indexOf(index);
    if (s >= 0) {
      const routine: MoveRoutine = s % 2 === 0 ? 'A' : 'B';
      return { day, kind: 'strength', routine, minutes: input.minutes, title: `Strength · Workout ${routine}`,
        detail: routine === 'A' ? 'Full body: legs, hinge, push, pull and core' : 'Full body: squat, glutes, shoulders, back and core' };
    }
    const o = otherSlots.indexOf(index);
    if (o >= 0) {
      if (o === 0 && intervalsOk) return { day, kind: 'intervals', minutes: Math.min(input.minutes, 30), title: 'Intervals',
        detail: `Warm up, then 6–10 rounds of hard 30–60 s efforts with easy recovery (${cardioLabel})` };
      if (has('mobility', 'posture') && o === otherSlots.length - 1 && otherSlots.length > 1) return { day, kind: 'mobility', minutes: Math.min(input.minutes, 30), title: 'Mobility & posture',
        detail: 'Hip, hamstring, chest and upper-back stretches, plus planks and bird dogs' };
      return { day, kind: 'cardio', minutes: Math.max(input.minutes, 30), title: 'Cardio', detail: `Steady pace where you can talk but not sing: ${cardioLabel}` };
    }
    return { day, kind: has('mobility', 'posture') ? 'mobility' : 'rest', minutes: has('mobility', 'posture') ? 10 : 0,
      title: has('mobility', 'posture') ? 'Light mobility' : 'Rest & recover', detail: has('mobility', 'posture') ? '10 easy minutes of stretching or a walk' : 'Walk, stretch, sleep well. Muscles grow while you recover' };
  });
  const cardioMinutes = week.filter(d => d.kind === 'cardio' || d.kind === 'intervals').reduce((n, d) => n + d.minutes, 0);
  const insights: PlanInsight[] = [];
  if (input.youth) {
    insights.push({ title: 'Built for a growing body', body: 'Aim for about 60 minutes of movement on most days, with harder play or sport and strength work 3 days a week. Supervised strength training with good form is safe and helps sport, bones and confidence.', sources: ['who2020', 'faigenbaum2009'] });
  } else {
    insights.push({ title: 'Your weekly target', body: `Adults do best with 150–300 minutes of moderate activity (or 75–150 vigorous) plus strength work on 2+ days. This plan gives you ${strengthDays} strength days and about ${cardioMinutes} minutes of planned cardio, and daily walking adds to that.`, sources: ['who2020'] });
  }
  if (muscleFocus) insights.push({ title: 'Why full body, 2–3 times a week', body: 'Training each muscle at least twice a week builds more muscle than once a week. Weekly sets matter too: work up toward about 10 hard sets per muscle group as you get fitter, adding reps or weight when sets feel easy.', sources: ['schoenfeld2016', 'schoenfeld2017', 'acsm2009'] });
  else insights.push({ title: 'Progress a little at a time', body: 'Start with weights or versions you can control for every rep. When the top of your rep range feels easy for two sessions, add a rep, a set or a little weight.', sources: ['acsm2009'] });
  if (has('lose-fat')) insights.push(input.youth
    ? { title: 'About weight', body: 'For teens, the goal is fitness and healthy habits, not dieting. Stay active, eat regular balanced meals and sleep well. If you are worried about your weight, talk to a parent, guardian or doctor first.', sources: ['who2020'] }
    : { title: 'How fat loss works', body: 'Activity helps, but eating habits drive most weight change; around 150–250 minutes of activity a week gives modest loss, and more than 250 minutes helps keep it off. Strength training keeps muscle while you lose fat. VYBE never sets calorie targets; ask a doctor or dietitian for one.', sources: ['donnelly2009', 'who2020'] });
  if (intervalsOk) insights.push({ title: 'Why one interval day', body: 'Interval training cut body fat about as much as longer steady cardio, in less time. One session a week adds variety without overloading recovery.', sources: ['wewege2017'] });
  if (has('abs')) insights.push({ title: 'The truth about abs', body: 'Crunches alone do not burn belly fat: in a 12-week trial, ab exercises did not reduce belly fat. Your plan trains the core in every workout, with dead bugs, planks and reverse crunches, while the cardio and strength days lower overall body fat so the muscle can show.', sources: ['vispute2011', 'who2020'] });
  if (has('jawline')) insights.push({ title: 'The truth about jawlines', body: input.youth
    ? 'Your face and jaw are still growing and are mostly set by genetics. No controlled studies show that jaw exercises, chewing devices or "mewing" reshape the jaw, and hard chewing devices can strain the jaw joint. Good posture and overall fitness are what help.'
    : 'Jaw shape is mostly bone and genetics. No controlled trials show that jaw exercises, chewing devices or "mewing" reshape it, and hard chewing devices can strain the jaw joint. Fat comes off the whole body, face included, as overall body fat drops, and standing tall with your head over your shoulders shows the jawline best.', sources: ['vispute2011'] });
  if (has('muscle', 'strength') && !input.youth) insights.push({ title: 'Fuel the muscle', body: 'Protein helps strength training build muscle. In the research, benefits leveled off around 1.6 g per kg of body weight a day, spread over meals, from normal food. Check with a doctor if you have kidney or other health conditions.', sources: ['morton2018'] });
  if (has('mobility', 'posture')) insights.push({ title: 'Mobility and posture', body: 'Rows, pulldowns and planks strengthen the muscles that hold you upright. Pair them with light stretching on easy days to keep moving well.', sources: ['acsm2009'] });
  insights.push({ title: 'Sleep is training too', body: input.youth ? 'Teens need 8–10 hours of sleep a night to recover and grow.' : 'Adults need 7 or more hours a night. Recovery, appetite and strength all suffer without it.', sources: [input.youth ? 'paruthi2016' : 'watson2015'] });
  insights.push({ title: 'Listen to your body', body: 'Stop if anything hurts sharply, or if you feel dizzy or chest pain, and get help from a qualified person. Check with a doctor before starting if you have a health condition.', sources: ['acsm2009'] });
  const sources = [...new Set(insights.flatMap(i => i.sources))];
  const goalNames = input.goals.map(g => input.youth && g === 'lose-fat' ? 'get fit' : planGoals.find(([id]) => id === g)![1].toLowerCase());
  const headline = `${input.days}-day plan to ${goalNames.length > 1 ? goalNames.slice(0, -1).join(', ') + ' & ' + goalNames.at(-1) : goalNames[0]}`;
  // The guided workouts adapt to these four; the rest shape cardio and the coach's advice.
  const appGear = input.equipment ? ['bench', 'dumbbells', 'leg-press', 'lat-pulldown'].filter(id => gear.has(id)) : equipmentFor[input.location];
  return { input, headline, equipment: appGear, strengthDays, cardioMinutes, week, insights, sources };
}

export type PlanWorkout = { routine: MoveRoutine; title: string; dose: string; focus: string; exercises: MoveCustomExercise[] };
export type PlanStyle = 'strength' | 'power' | 'muscle' | 'endurance' | 'core' | 'posture' | 'base';
type MoveGroup = 'squat' | 'hinge' | 'push' | 'pull' | 'core' | 'plank';
const groupOf: Record<string, MoveGroup> = { squat: 'squat', hinge: 'hinge', bridge: 'hinge', press: 'push', overhead: 'push', row: 'pull', pulldown: 'pull', core: 'core', plank: 'plank' };

/** The goal that sets the workout's shape, strongest first when several are picked. */
export function planStyle(goals: readonly PlanGoal[]): PlanStyle {
  const has = (...ids: PlanGoal[]) => ids.some(id => goals.includes(id));
  return has('strength') ? 'strength' : has('athletic') ? 'power' : has('muscle') ? 'muscle' : has('endurance', 'lose-fat') ? 'endurance'
    : has('abs') ? 'core' : has('posture', 'mobility') ? 'posture' : 'base';
}

/**
 * How each goal shapes the guided strength days:
 * - Order: big multi-joint moves first and core last (ACSM 2009). Posture trains pulls first, because moves
 *   done first get the most effort and progress (priority principle; Simão et al. 2012). Stamina and fat loss
 *   alternate lower and upper body so short rests stay doable.
 * - Moves: strength, power and muscle pick loaded versions when you have the equipment; posture adds bird dogs.
 *   Short sessions keep the moves that matter most for the goal (core for abs, pulls for posture).
 * - Dose: muscle about 10 hard sets per muscle a week at 6–12 reps (Schoenfeld 2017) -> 3 x 10; strength 4–6 reps
 *   once technique is solid (ACSM 2009) -> 3 x 6; power 3 x 5 moved fast; stamina 10–15+ reps -> 2 x 15.
 *   New lifters and under-18s stay at 1–3 sets of 8–15 controlled reps (ACSM 2009, NSCA youth 2009).
 * - Weighted moves use 3 light-to-heavy sets (ascending pyramid): 12 reps at about half the top weight, then
 *   about three quarters, then the top set: 12 / 8 / 4 for strength, 12 / 9 / 6 for new lifters and under-18s
 *   (NSCA youth: 6+ reps), 12 / 10 / 8 for muscle, 15 / 12 / 10 for stamina. The light sets warm up and let
 *   each session relearn the top weight (`learnTopSet`).
 * - Rest follows reps: about 3 min for sets of 6 or fewer, 90 s for 8–12, 60 s for 15.
 * Every move keeps its own routine slot so rewards still validate, and only owned equipment is used.
 */
export function planWorkouts(plan: WeeklyPlan): PlanWorkout[] {
  const { input } = plan;
  const goals = input.goals;
  const style = planStyle(goals);
  const careful = input.experience === 'new' || input.youth;
  const doses: Record<PlanStyle, { sets: number; reps: number; note: string }> = {
    strength: careful ? { sets: 2, reps: 8, note: input.youth ? '2 x 8, heavier but every rep clean (NSCA youth guidance)' : '2 x 8, learn the lifts before going heavier (ACSM)' }
      : { sets: 3, reps: 6, note: '3 x 6, heavy with long rests: strength range (ACSM)' },
    power: careful ? { sets: 2, reps: 8, note: '2 x 8, push up fast and lower slowly' } : { sets: 3, reps: 5, note: '3 x 5, push up fast, lower slowly, full rest (ACSM)' },
    muscle: careful ? { sets: 2, reps: 10, note: '2 x 10, last reps challenging (Schoenfeld 2017)' } : { sets: 3, reps: 10, note: '3 x 10, last reps hard: muscle-building range (Schoenfeld 2017)' },
    endurance: { sets: 2, reps: 15, note: '2 x 15, short rests: stamina range (ACSM)' },
    core: { sets: 2, reps: input.youth ? 12 : 10, note: (input.youth ? '2 x 12' : '2 x 10') + ', with extra core sets' },
    posture: { sets: 2, reps: input.youth ? 12 : 10, note: (input.youth ? '2 x 12' : '2 x 10') + ', with extra back sets' },
    base: { sets: 2, reps: input.youth ? 12 : 10, note: input.youth ? '2 x 12, smooth and controlled (NSCA youth guidance)' : '2 x 10, stop 2 reps before failure (ACSM)' },
  };
  const dose = doses[style];
  const order: Record<PlanStyle, MoveGroup[]> = {
    strength: ['squat', 'hinge', 'push', 'pull', 'core', 'plank'], power: ['squat', 'hinge', 'push', 'pull', 'core', 'plank'],
    muscle: ['squat', 'push', 'hinge', 'pull', 'core', 'plank'], endurance: ['squat', 'push', 'hinge', 'pull', 'core', 'plank'],
    core: ['squat', 'hinge', 'push', 'pull', 'core', 'plank'], posture: ['pull', 'hinge', 'squat', 'push', 'core', 'plank'],
    base: ['squat', 'hinge', 'push', 'pull', 'core', 'plank'],
  };
  // Which moves stay when the session is short.
  const keep: Record<PlanStyle, MoveGroup[]> = {
    strength: ['squat', 'push', 'pull', 'hinge', 'plank', 'core'], power: ['squat', 'hinge', 'push', 'pull', 'plank', 'core'],
    muscle: ['squat', 'push', 'pull', 'hinge', 'plank', 'core'], endurance: ['squat', 'push', 'pull', 'hinge', 'plank', 'core'],
    core: ['squat', 'core', 'plank', 'push', 'pull', 'hinge'], posture: ['pull', 'hinge', 'plank', 'core', 'push', 'squat'],
    base: ['squat', 'hinge', 'plank', 'push', 'pull', 'core'],
  };
  const focus: Record<PlanStyle, string> = {
    strength: 'Heaviest lifts first while you are fresh, core last.', power: 'Lower-body lifts first, moved fast, with full rest.',
    muscle: 'Big lifts first, alternating legs and upper body so each muscle gets your best sets.',
    endurance: 'Legs and upper body alternate so short rests stay doable.', core: 'Extra core sets, after the big lifts so your trunk stays strong for them.',
    posture: 'Back and pulling moves first, plus bird dogs, to strengthen what holds you upright.',
    base: 'Big moves first, core last.',
  };
  const coreFocus = style === 'core' || goals.includes('abs');
  const backFocus = style === 'posture' || goals.includes('posture') || goals.includes('mobility');
  const loaded = style === 'strength' || style === 'power' || style === 'muscle';
  const hold = input.experience === 'new' ? 20 : input.experience === 'some' ? 30 : 45;
  const moves = input.minutes === 15 ? 3 : input.minutes === 30 ? 5 : 6;
  const gear = plan.equipment;
  const fits = (id: string) => exerciseCatalog[id]?.equipment.every(item => gear.includes(item));
  const routines = [...new Set(plan.week.flatMap(day => day.routine ? [day.routine] : []))];
  return routines.map(routine => {
    const used = new Set<string>();
    const picked: { id: string; group: MoveGroup }[] = [];
    for (const slot of moveRoutines[routine]) {
      let choices = [slot, ...exerciseCatalog[slot].alternatives].filter(id => fits(id) && !used.has(id));
      if (loaded) choices = [...choices.filter(id => exerciseCatalog[id].usesLoad), ...choices.filter(id => !exerciseCatalog[id].usesLoad)];
      if (backFocus && choices.includes('bird-dog') && groupOf[exerciseCatalog[slot].movement] === 'core') choices = ['bird-dog', ...choices.filter(id => id !== 'bird-dog')];
      const id = choices[0];
      if (!id) continue;
      used.add(id);
      picked.push({ id, group: groupOf[exerciseCatalog[slot].movement] });
    }
    const rank = (list: MoveGroup[], group: MoveGroup) => list.indexOf(group);
    const kept = picked.length > moves ? [...picked].sort((a, b) => rank(keep[style], a.group) - rank(keep[style], b.group)).slice(0, moves) : picked;
    const ordered = [...kept].sort((a, b) => rank(order[style], a.group) - rank(order[style], b.group));
    const exercises = ordered.map(({ id, group }) => {
      const ex = exerciseCatalog[id];
      const trunk = group === 'core' || group === 'plank';
      const sets = Math.min(3, trunk ? (coreFocus ? 3 : Math.min(dose.sets, 2)) : group === 'pull' && backFocus ? 3 : dose.sets);
      if (ex.measure === 'seconds') {
        const target = Math.min(60, hold + (style === 'endurance' || coreFocus ? 15 : 0));
        return { exerciseId: id, sets, target, note: `${sets} x ${target} s hold, brace and breathe` };
      }
      // Weighted moves build light to heavy over 3 sets to a top set set by the goal (12 / 8 / 4 for strength).
      if (ex.usesLoad && !trunk) {
        const top = style === 'muscle' ? 8 : style === 'endurance' ? 10 : careful ? 6 : 4;
        const ramp = rampFor(id, 3, top)!;
        return { exerciseId: id, sets: 3, target: top, note: ramp.reps.join(' / ') + ' reps, light to heavy. Easy, easy, then your top set' };
      }
      const target = trunk ? (style === 'endurance' ? 15 : input.youth ? 12 : 10) : dose.reps;
      const note = trunk ? `${sets} x ${target}${ex.perSide ? ' per side' : ''}, slow and controlled` : group === 'pull' && backFocus && sets !== dose.sets ? `${sets} x ${target}, squeeze your shoulder blades` : dose.note;
      return { exerciseId: id, sets, target, note };
    });
    return { routine, title: `${plan.headline} · Workout ${routine}`.slice(0, 60), dose: dose.note, focus: focus[style], exercises };
  });
}

export type SavedPlanDay = { kind: PlanDayKind; title: string; minutes: number; routine?: MoveRoutine };
export type SavedPlanWorkouts = { minutes: 15 | 30 | 45 | 60; equipment: string[]; workouts: Partial<Record<MoveRoutine, { title: string; custom: MoveCustomExercise[] }>>; schedule?: SavedPlanDay[]; updatedAt?: number };
const dayKinds: PlanDayKind[] = ['strength', 'cardio', 'intervals', 'mobility', 'rest'];

/** Reads the plan generator's saved workouts from `move_preferences/saved-plan`; anything malformed is dropped. */
export function cleanSavedWorkouts(value: unknown): SavedPlanWorkouts | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== 'object' || v.source !== 'ai-plan' || !v.workouts || typeof v.workouts !== 'object') return null;
  const minutes = [15, 30, 45, 60].includes(Number(v.minutes)) ? Number(v.minutes) as SavedPlanWorkouts['minutes'] : 30;
  const workouts: SavedPlanWorkouts['workouts'] = {};
  for (const routine of ['A', 'B'] as const) {
    const w = (v.workouts as Record<string, unknown>)[routine] as Record<string, unknown> | undefined;
    const custom = (Array.isArray(w?.custom) ? w!.custom : []).filter((e): e is MoveCustomExercise => !!e && typeof e === 'object'
      && typeof (e as MoveCustomExercise).exerciseId === 'string' && Object.prototype.hasOwnProperty.call(exerciseCatalog, (e as MoveCustomExercise).exerciseId)
      && Number.isFinite((e as MoveCustomExercise).sets) && Number.isFinite((e as MoveCustomExercise).target)).slice(0, 6);
    if (custom.length) workouts[routine] = { title: typeof w?.title === 'string' ? w.title.slice(0, 60) : `Workout ${routine}`, custom };
  }
  if (!workouts.A && !workouts.B) return null;
  const equipment = Array.isArray(v.equipment) ? v.equipment.filter((id): id is string => typeof id === 'string').slice(0, 20) : [];
  // Monday-first week from the generator. Older saved plans have none.
  const raw = Array.isArray(v.schedule) ? v.schedule : [];
  const schedule = raw.length === 7 ? raw.map(d => {
    const day = (d ?? {}) as Record<string, unknown>;
    const kind = dayKinds.includes(day.kind as PlanDayKind) ? day.kind as PlanDayKind : 'rest';
    return { kind, title: typeof day.title === 'string' ? day.title.slice(0, 60) : 'Rest', minutes: Number.isFinite(day.minutes) ? Math.max(0, Math.min(180, Number(day.minutes))) : 0,
      ...(day.routine === 'A' || day.routine === 'B' ? { routine: day.routine as MoveRoutine } : {}) };
  }) : undefined;
  const updatedAt = typeof v.updatedAt === 'number' && Number.isFinite(v.updatedAt) && v.updatedAt > 0 ? v.updatedAt : undefined;
  return { minutes, equipment, workouts, ...(schedule ? { schedule } : {}), ...(updatedAt ? { updatedAt } : {}) };
}

const sameDay = (a: number, b: Date) => new Date(a).toDateString() === b.toDateString();

/**
 * Which workout comes next: today's strength day from the saved week, or the next strength day
 * if today is done or a rest day. Without a schedule, alternate from the last logged workout.
 */
export function plannedRoutine(plan: SavedPlanWorkouts | null, entries: MoveSession[], now = new Date()): MoveRoutine {
  const logged = entries.filter(s => s.status !== 'active' && s.logs.length > 0).sort((a, b) => b.updatedAt - a.updatedAt);
  const alternate: MoveRoutine = logged[0]?.routine === 'A' ? 'B' : 'A';
  const week = plan?.schedule;
  if (!week || week.length !== 7) return plan && !plan.workouts[alternate] ? (alternate === 'A' ? 'B' : 'A') : alternate;
  const today = (now.getDay() + 6) % 7;
  const doneToday = logged.some(s => s.logs.some(l => sameDay(l.at, now)));
  for (let i = doneToday ? 1 : 0; i < 7; i++) {
    const day = week[(today + i) % 7];
    if (day.kind === 'strength' && day.routine && plan.workouts[day.routine]) return day.routine;
  }
  return plan.workouts[alternate] ? alternate : alternate === 'A' ? 'B' : 'A';
}
