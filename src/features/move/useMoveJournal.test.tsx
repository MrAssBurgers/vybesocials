import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginSets, createSession, finishPartial, type MoveSession } from './moveWorkout';
import { useMoveJournal } from './useMoveJournal';
import { type JournalRows } from './moveJournalStorage';

const state = vi.hoisted(() => ({
  actor: { uid: 'alice', profileId: 'profile-a', owner: 'alice', epoch: 1 },
  disk: new Map<string, JournalRows>(),
  cloud: new Map<string, Record<string, unknown>>(),
  denyDisk: false, dropReply: false, beforeGet: null as null | (() => Promise<void>),
  writes: 0, queries: [] as string[],
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({
  user: { id: state.actor.uid }, profile: { id: state.actor.profileId, user_id: state.actor.owner },
}) }));
vi.mock('@/hooks/useReportAccountSession', () => ({ useReportAccountSession: () => state.actor }));
vi.mock('@/lib/reportModerationService', () => ({ reportAccountSnapshot: () => state.actor }));
vi.mock('@/lib/firebase/firestoreDb', () => ({ getFirestoreDb: () => ({}) }));
vi.mock('idb-keyval', () => {
  const copy = (value: JournalRows) => new Map([...value].map(([id, row]) => [id, structuredClone(row)] as const));
  return {
    get: async (key: string) => state.disk.has(key) ? copy(state.disk.get(key)!) : undefined,
    update: async (key: string, change: (rows?: JournalRows) => JournalRows) => {
      if (state.denyDisk) throw new Error('Device storage is unavailable.');
      const before = state.disk.get(key);
      state.disk.set(key, copy(change(before && copy(before))));
    },
  };
});
vi.mock('firebase/firestore', () => {
  const path = (_db: unknown, ...segments: string[]) => segments.join('/');
  const snap = (key: string) => ({
    id: key.split('/').pop(), exists: () => state.cloud.has(key), data: () => structuredClone(state.cloud.get(key)),
  });
  return {
    collection: path, doc: path,
    getDocsFromServer: async (prefix: string) => {
      state.queries.push(prefix);
      return { docs: [...state.cloud.keys()].filter(key => key.startsWith(prefix + '/')).map(snap) };
    },
    runTransaction: async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) => {
      const result = await callback({
        get: async (key: string) => { await state.beforeGet?.(); return snap(key); },
        set: (key: string, data: Record<string, unknown>) => {
          state.cloud.set(key, structuredClone(data));
          state.writes++;
        },
      });
      if (state.dropReply) { state.dropReply = false; throw Object.assign(new Error('Connection lost.'), {code: 'unavailable'}); }
      return result;
    },
  };
});

function network(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
}
function start(id = 'workout-a') {
  return createSession({ routine: 'A', unit: 'lb', readiness: 'ready', experience: 'new', minutes: 30, id, now: 1000 });
}
function mount() {
  return renderHook(() => useMoveJournal(state.actor.uid, state.actor.profileId));
}
function seed(session: MoveSession, revision = 1, operationId = 'phone-1') {
  state.cloud.set('profiles/profile-a/move_sessions/' + session.id, {
    schemaVersion: 1, ownerUid: 'alice', profileId: 'profile-a', session, revision, operationId,
  });
}
function saved(id = 'workout-a') { return state.cloud.get('profiles/profile-a/move_sessions/' + id); }
function setActor(uid: string, profileId: string, owner = uid) {
  state.actor = { uid, profileId, owner, epoch: state.actor.epoch + 1 };
}
beforeEach(() => {
  setActor('alice', 'profile-a'); state.cloud.clear(); state.disk.clear(); state.writes = 0; state.queries = [];
  state.denyDisk = false; state.dropReply = false; state.beforeGet = null; network(true);
});
afterEach(() => { cleanup(); network(true); });

describe('account workout journal', () => {
  it('reopens a durable offline workout and catches up in order when the network returns', async () => {
    network(false);
    let view = mount();
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    const session = start();
    await act(async () => { expect(await view.result.current.save(session)).toBe(true); });
    await act(async () => { expect(await view.result.current.save(beginSets(session, 1001))).toBe(true); });
    expect(state.writes).toBe(0);
    view.unmount(); view = mount();
    await waitFor(() => expect(view.result.current.entries[0]?.phase).toBe('exercise'));
    expect(view.result.current.syncState).toBe('offline');
    network(true); act(() => window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(view.result.current.syncState).toBe('synced'));
    expect(saved()).toMatchObject({ schemaVersion: 1, ownerUid: 'alice', profileId: 'profile-a', revision: 2, session: { phase: 'exercise' } });
    expect(state.writes).toBe(2);
  });

  it('recognizes a committed operation after a lost reply and process restart', async () => {
    const view = mount();
    await waitFor(() => expect(view.result.current.syncState).toBe('synced'));
    state.dropReply = true;
    await act(async () => { expect(await view.result.current.save(start())).toBe(true); });
    await waitFor(() => expect(view.result.current.syncState).toBe('offline'));
    const originalId = saved()!.operationId;
    view.unmount();
    const next = mount();
    await waitFor(() => expect(next.result.current.syncState).toBe('synced'));
    expect(next.result.current.entries[0].id).toBe('workout-a');
    expect(saved()!.operationId).toBe(originalId);
    expect(state.writes).toBe(1);
  });

  it.each(['local', 'remote'] as const)('requires an explicit %s choice on a divergent device edit', async choice => {
    const starting = start();
    seed(starting);
    const view = mount();
    await waitFor(() => expect(view.result.current.syncState).toBe('synced'));
    const local = beginSets(starting, 1010);
    const other = finishPartial(starting, 1020);
    seed(other, 2, 'phone-2');
    await act(async () => { expect(await view.result.current.save(local)).toBe(true); });
    await waitFor(() => expect(view.result.current.syncState).toBe('conflict'));
    expect(view.result.current.conflicts).toEqual([{ id: starting.id, local, remote: other }]);
    expect(state.writes).toBe(0);
    await act(async () => { expect(await view.result.current.resolveConflict(starting.id, choice)).toBe(true); });
    await waitFor(() => expect(view.result.current.syncState).toBe('synced'));
    expect(saved()).toMatchObject({revision: choice === 'local' ? 3 : 2, session: choice === 'local' ? local : other});
  });

  it('retains a local edit when a remote checkpoint is deleted and honors a remote choice', async () => {
    const starting = start(); seed(starting);
    const view = mount();
    await waitFor(() => expect(view.result.current.syncState).toBe('synced'));
    state.cloud.clear();
    await act(async () => { expect(await view.result.current.save(beginSets(starting, 1050))).toBe(true); });
    await waitFor(() => expect(view.result.current.conflicts[0]?.remote).toBe(null));
    await act(async () => { expect(await view.result.current.resolveConflict(starting.id, 'remote')).toBe(true); });
    expect(view.result.current.entries).toEqual([]);
    expect(state.writes).toBe(0);
  });

  it('refuses competing stale local actions against the same checkpoint', async () => {
    network(false);
    const view = mount();
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    const save = view.result.current.save;
    const session = start(); let results: boolean[] = [];
    await act(async () => { results = await Promise.all([save(session), save(beginSets(session, 1030))]); });
    expect(results).toEqual([true, false]);
    expect(view.result.current.entries[0].phase).toBe('warmup');
  });

  it('retires in-flight transactions after account switches, including back to the original UID', async () => {
    const view = mount();
    await waitFor(() => expect(view.result.current.syncState).toBe('synced'));
    let release!: () => void;
    state.beforeGet = () => new Promise(resolve => { release = resolve; });
    const oldSave = view.result.current.save;
    await act(async () => { expect(await oldSave(start())).toBe(true); });
    await waitFor(() => expect(release).toBeTypeOf('function'));
    setActor('bob', 'profile-b'); view.rerender();
    expect(view.result.current.entries).toEqual([]);
    await waitFor(() => expect(view.result.current.syncState).toBe('synced'));
    expect(view.result.current.entries).toEqual([]);
    network(false); setActor('alice', 'profile-a'); view.rerender();
    await waitFor(() => expect(view.result.current.entries[0]?.id).toBe('workout-a'));
    await act(async () => { release(); expect(await oldSave(start('retired'))).toBe(false); });
    expect(state.writes).toBe(0);
  });

  it('does not read an unowned profile, even with an active Firebase UID', async () => {
    setActor('bob', 'profile-a', 'alice');
    const view = mount();
    expect(view.result.current.ready).toBe(false);
    expect(await view.result.current.save(start())).toBe(false);
    expect(state.queries).toEqual([]);
    expect(state.disk.size).toBe(0);
  });

  it('reports a device write failure and refuses reward or path fields in a workout', async () => {
    const view = mount();
    await waitFor(() => expect(view.result.current.syncState).toBe('synced'));
    state.denyDisk = true;
    await act(async () => { expect(await view.result.current.save(start())).toBe(false); });
    expect(view.result.current.error).toMatch(/storage/i);
    state.denyDisk = false;
    for (const bad of [{ ...start(), xp: 200 }, { ...start(), id: 'wrong/path' }]) {
      await act(async () => { expect(await view.result.current.save(bad)).toBe(false); });
    }
    expect(view.result.current.entries).toEqual([]);
    expect(state.writes).toBe(0);
  });
});
