import { useState } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeToolsHeader } from '@/components/home/HomeToolsHeader';
import { AreaSwitch } from '@/components/home/VybeAreas';
import { createSession, finishPartial, isMoveSession, type MoveSession } from '@/features/move/moveWorkout';
import { useMoveJournal } from '@/features/move/useMoveJournal';
import WorkoutPage from './Workout';

type Journal = ReturnType<typeof useMoveJournal>;
type User = ReturnType<typeof userEvent.setup>;
vi.mock('@/features/move/movePreview',()=>({canUseMove:(uid:string)=>uid==='alice',MOVE_OWNER_PREVIEW:true}));
const { auth, journal, docs } = vi.hoisted(() => ({ auth: vi.fn(), journal: vi.fn(), docs: new Map<string, unknown>() }));
vi.mock('@/lib/auth', () => ({ useAuth: auth }));
vi.mock('@/features/move/useMoveJournal', () => ({ useMoveJournal: journal }));
vi.mock('@/lib/firebase/firestoreDb', () => ({ getDocument: async (_path: string, id: string) => docs.get(id) ?? null }));
vi.mock('@/features/move/moveService', async importOriginal => ({
  ...await importOriginal<typeof import('@/features/move/moveService')>(),
  moveCall: async (name:string, _owner:unknown, input:{action:string}) => name==='moveWorkoutReward' ? {fitnessXp:4,totalFitnessXp:4} :
    input.action==='receipts' ? {enrolled:true,next:0,fitnessXp:0,completionXp:0,globalXp:0,level:1,limit:null} : input.action==='summary' ? {visible:true,points:0,level:1} : {rows:[],cursor:null},
}));

const saved = new Map<string, MoveSession[]>();
const retry = vi.fn();
let deniedSave = false;
let cloudError: string | null = null;

function useJournalFixture(uid: string, profileId: string): Journal {
  const key = JSON.stringify([uid, profileId]);
  const [entries, setEntries] = useState<MoveSession[]>(() => saved.get(key) ?? []);
  return {
    ready: true, entries, syncState: cloudError ? 'error' : 'synced', conflicts: [], error: cloudError,
    retry, resolveConflict: async () => false,
    save: async updated => {
      if (deniedSave) return false;
      // Exercise the same persisted model contract as the actual journal.
      expect(isMoveSession(updated)).toBe(true);
      const next = [updated, ...entries.filter(session => session.id !== updated.id)];
      saved.set(key, next);
      setEntries(next);
      return true;
    },
  };
}
function signedIn(uid: string, owner = uid) {
  auth.mockReturnValue({ user: { id: uid }, profile: { id: 'profile-' + owner, user_id: owner } });
}
function currentWorkout() { return saved.get(JSON.stringify(['alice', 'profile-alice']))?.[0]; }
function router(path = '/workout') {
  return <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Routes>
      <Route path="/home" element={<><HomeToolsHeader showFitness={auth()?.user?.id==='alice'}/>{auth()?.user?.id==='alice'&&<AreaSwitch/>}</>}/>
      <Route path="/workout" element={<WorkoutPage/>}/>
    </Routes>
  </MemoryRouter>;
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const heading = (name: string) => screen.getByRole('heading', { name });
const click = (user: User, name: string | RegExp) => user.click(button(name));
const select = (user: User, name: RegExp, value: string) =>
  user.selectOptions(screen.getByRole('combobox', { name }), value);

async function openSetup(user: User) {
  await click(user, 'Start a workout');
  expect(heading('Get ready')).toBeVisible();
}
async function logReps(user: User, amount: number) {
  await user.type(screen.getByRole('spinbutton', {name: /reps completed/i}), String(amount));
  await click(user, 'Log set');
}
beforeEach(() => {
  saved.clear();
  docs.clear();
  deniedSave = false;
  cloudError = null;
  vi.clearAllMocks();
  signedIn('alice');
  journal.mockImplementation(useJournalFixture);
});
afterEach(cleanup);

describe('manual workout route', { timeout: 20000 }, () => {
  it('switches between Social and Fitness and keeps the switch off the workout setup screen', async () => {
    const user = userEvent.setup();
    render(router('/home'));
    const area = (name: string | RegExp) => within(screen.getByRole('navigation', { name: 'VYBE areas' })).getByRole('link', { name });
    expect(area('Social')).toHaveAttribute('aria-current', 'page');
    await user.click(area(/^Fitness ?\(beta\)$/));
    expect(area(/^Fitness ?\(beta\)$/)).toHaveAttribute('aria-current', 'page');
    expect(heading('VYBE MOVE')).toBeVisible();
    await openSetup(user);
    expect(screen.queryByRole('navigation', { name: 'VYBE areas' })).toBeNull();
    await click(user, 'Workout dashboard');
    await user.click(area('Social'));
    expect(area('Social')).toHaveAttribute('aria-current', 'page');
  });
  it('enters from Home tools, completes a lighter workout and reopens its saved recap', async () => {
    const user = userEvent.setup();
    render(router('/home'));
    await click(user, 'Explore tools');
    await user.click(screen.getByRole('link', {name: /^VYBE MOVE ?\(beta\)$/}));
    expect(heading('VYBE MOVE')).toBeVisible();
    await openSetup(user);
    await user.click(screen.getByRole('radio', {name: /lighter day/i}));
    await user.click(within(screen.getByRole('radiogroup', {name: 'Available time'})).getByRole('radio', {name: '15 min'}));
    await click(user, 'Start warmup');
    expect(heading('Warmup')).toBeVisible();
    expect(currentWorkout()).toMatchObject({ phase: 'warmup', readiness: 'lighter', availableMinutes: 15 });
    expect(currentWorkout()!.plan.map(s => s.sets)).toEqual([1, 1, 1]);
    await click(user, 'Pause warmup');
    expect(screen.getByText('Warmup paused')).toBeVisible();
    await click(user, 'Resume warmup');
    await click(user, 'Begin exercises');

    expect(heading('Bodyweight squat')).toBeVisible();
    await logReps(user, 5);
    expect(heading('Rest before your next set')).toBeVisible();
    expect(screen.getByRole('progressbar', {name: 'Planned sets logged'})).toHaveAttribute('aria-valuenow', '1');
    await click(user, 'Pause rest');
    await click(user, 'Workout dashboard');
    await click(user, 'Resume workout');
    expect(screen.getByText('Rest paused')).toBeVisible();
    await click(user, 'Next set');
    expect(heading('Wall push-up')).toBeVisible();
    await logReps(user, 6);
    await click(user, 'Next set');
    expect(heading('Dead bug')).toBeVisible();
    await logReps(user, 7);

    expect(heading('Session recap')).toBeVisible();
    expect(screen.getByText(/^Workout [AB] complete$/)).toBeVisible();
    expect(currentWorkout()?.logs.map(log => [log.amount, log.method])).toEqual([[5, 'manual'], [6, 'manual'], [7, 'manual']]);
    await click(user, 'Workout dashboard');
    expect(screen.getByText('3 sets logged')).toBeVisible();
    await click(user, /Workout A.*3 sets.*Completed/i);
    expect(screen.getByText('7 each side')).toBeVisible();
    expect(heading('Optional cardio')).toBeVisible();
  });

  it('keeps a weighted set and its units in partial workout history', async () => {
    const user = userEvent.setup();
    render(router());
    await openSetup(user);
    await select(user, /load units/i, 'kg');
    const equipment = within(screen.getByRole('group', {name: 'Equipment you have'}));
    await user.click(equipment.getByRole('checkbox', {name: 'Leg press'}));
    await click(user, 'Start warmup');
    await click(user, 'Begin exercises');
    expect(heading('Leg press')).toBeVisible();
    await user.type(screen.getByRole('spinbutton', {name: /load.*kg/i}), '15');
    await user.click(within(screen.getByRole('group', {name: 'Effort'})).getByRole('radio', {name: /hard/i}));
    await logReps(user, 8);
    expect(currentWorkout()?.logs[0]).toMatchObject({ amount: 8, load: 15, unit: 'kg', effort: 'hard' });
    // Leg press for 8 reps rests 2 min; a hard set adds 30 s.
    expect(currentWorkout()?.timer?.durationMs).toBe(150000);
    await click(user, 'Finish early');
    await click(user, 'Keep training');
    expect(heading('Rest before your next set')).toBeVisible();
    await click(user, 'Finish early');
    await click(user, 'Save partial workout');
    expect(screen.getByText('Partial workout')).toBeVisible();
    await click(user, 'Workout dashboard');
    await click(user, /Workout A.*1 sets?.*Partial/i);
    expect(screen.getByText('15 kg × 8')).toBeVisible();
    expect(screen.queryByText(/^Workout [AB] complete$/)).toBeNull();
  });

  it('keeps a failed local save on its form and provides a retry for cloud errors', async () => {
    const user = userEvent.setup();
    const view = render(router());
    await openSetup(user);
    deniedSave = true;
    await click(user, 'Start warmup');
    expect(heading('Get ready')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be saved/i);
    expect(currentWorkout()).toBeUndefined();
    deniedSave = false;
    await click(user, 'Start warmup');
    expect(heading('Warmup')).toBeVisible();
    cloudError = 'Account sync is unavailable.';
    view.rerender(router());
    const alert = within(screen.getByRole('alert'));
    expect(alert.getByText('Account sync is unavailable.')).toBeVisible();
    await user.click(alert.getByRole('button', {name: 'Retry sync'}));
    expect(retry).toHaveBeenCalledOnce();
    expect(heading('Warmup')).toBeVisible();
  });

  it('hides the workout on an account change and restores it only for its signed-in profile', async () => {
    const user = userEvent.setup();
    const view = render(router());
    await openSetup(user);
    await click(user, 'Start warmup');
    await click(user, 'Pause warmup');
    signedIn('bob', 'alice');
    view.rerender(router());
    expect(screen.queryByRole('link',{name:/^Fitness ?\(beta\)$/})).toBeNull();
    expect(screen.queryByText('Warmup paused')).toBeNull();
    expect(journal).not.toHaveBeenCalledWith('bob', 'profile-alice');
    signedIn('bob');
    view.rerender(router());
    expect(screen.queryByRole('button',{name:'Start a workout'})).toBeNull();
    expect(journal).not.toHaveBeenCalledWith('bob','profile-bob');
    signedIn('alice');
    view.rerender(router());
    await user.click(screen.getByRole('link',{name:/^Fitness ?\(beta\)$/}));
    await click(user, 'Resume workout');
    expect(screen.getByText('Warmup paused')).toBeVisible();
  });
  it('replaces an untouched workout from an earlier day instead of reopening it', async () => {
    const user = userEvent.setup();
    const yesterday = Date.now() - 86400000;
    const old = createSession({ id: 'untouched', now: yesterday, routine: 'A', readiness: 'ready', minutes: 30, experience: 'new', unit: 'lb' });
    saved.set(JSON.stringify(['alice', 'profile-alice']), [old]);
    render(router());
    expect(heading('Your next workout.')).toBeVisible();
    await openSetup(user);
    const closed = saved.get(JSON.stringify(['alice', 'profile-alice']))!.find(s => s.id === 'untouched')!;
    expect(closed).toMatchObject({ status: 'partial', logs: [] });
    await click(user, 'Workout dashboard');
    expect(screen.queryByText(/Workout A · .* · Partial/)).toBeNull();
  });
  it("starts the saved plan's own moves even when an earlier workout had no equipment", async () => {
    const user = userEvent.setup();
    const bodyweight = finishPartial(createSession({ id: 'bodyweight', now: Date.now() - 3 * 86400000, routine: 'B', readiness: 'ready', minutes: 30, experience: 'new', unit: 'lb', equipment: [] }), Date.now() - 3 * 86400000);
    saved.set(JSON.stringify(['alice', 'profile-alice']), [bodyweight]);
    docs.set('saved-plan', { source: 'ai-plan', minutes: 45, equipment: [], updatedAt: Date.now(),
      workouts: { A: { title: 'Gym day A', custom: [{ exerciseId: 'leg-press', sets: 2, target: 10 }, { exerciseId: 'dumbbell-bench-press', sets: 2, target: 10 }] },
        B: { title: 'Gym day B', custom: [{ exerciseId: 'goblet-squat-to-bench', sets: 2, target: 10 }] } } });
    render(router());
    expect(await screen.findByText(/Gym day/)).toBeVisible();
    await click(user, 'Start a workout');
    const moves = screen.getByRole('region', { name: 'Your session' });
    expect(within(moves).getByText('Leg press')).toBeVisible();
    expect(within(moves).queryByText('Bodyweight squat')).toBeNull();
    await click(user, 'Start warmup');
    expect(currentWorkout()!.plan.map(p => p.exerciseId)).toEqual(['leg-press', 'dumbbell-bench-press']);
  });
});
