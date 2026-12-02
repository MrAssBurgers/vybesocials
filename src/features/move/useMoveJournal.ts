import { useLayoutEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { useReportAccountSession } from '@/hooks/useReportAccountSession';
import { reportAccountSnapshot } from '@/lib/reportModerationService';
import {
  changeRows, commitCheckpoint, emptyRow, fetchCheckpoints, inConflict, journalKey, latest,
  loadRows, queueCheckpoint, receiveCheckpoint, validSegment, validateWorkout,
  type JournalRows, type JournalScope,
} from './moveJournalStorage';
import type { MoveSession } from './moveWorkout';

type SyncState = 'loading' | 'synced' | 'pending' | 'syncing' | 'offline' | 'conflict' | 'error';
type ConflictChoice = 'local' | 'remote';
interface Journal {
  entries: MoveSession[];
  ready: boolean;
  syncState: SyncState;
  conflicts: Array<{ id: string; local: MoveSession; remote: MoveSession | null }>;
  error: string | null;
  save: (session: MoveSession) => Promise<boolean>;
  resolveConflict: (id: string, choice: ConflictChoice) => Promise<boolean>;
  retry: () => void;
}

const closed: Journal = {
  entries: [], ready: false, syncState: 'loading', conflicts: [], error: null,
  save: async () => false, resolveConflict: async () => false, retry: () => {},
};

function reason(error: unknown) {
  return error instanceof Error ? error.message : 'Your workout could not sync. Try again.';
}

function openJournal(scope: JournalScope, emit: (journal: Journal) => void) {
  let alive = true;
  let rows: JournalRows = new Map();
  let loaded = false;
  let busy = false;
  let readNumber = 0;
  let refreshRequested = false;
  let workRequested = false;
  let localError: string | null = null;
  let syncError: string | null = null;
  let unavailable = false;
  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel === 'function') channel = new BroadcastChannel(journalKey(scope));
  } catch { /* A restricted webview can still synchronize on foreground return. */ }

  function notifyOtherTabs() {
    try { channel?.postMessage('changed'); } catch { /* The IndexedDB commit is already durable. */ }
  }

  function current() {
    const account = reportAccountSnapshot();
    return alive && account.uid === scope.uid && account.epoch === scope.epoch;
  }
  function guard() {
    if (!current()) throw new Error('Reopen your workout with the current account.');
  }

  async function read() {
    const ticket = ++readNumber;
    const disk = await loadRows(scope, guard);
    if (ticket === readNumber) {
      rows = disk;
      loaded = true;
      publish();
    }
    return disk;
  }

  async function editLocal(change: (stored: JournalRows) => void) {
    try {
      guard();
      await changeRows(scope, guard, change);
      await read();
      guard();
      localError = null;
      notifyOtherTabs();
      void sync(false);
      publish();
      return true;
    } catch (error) {
      if (current()) {
        localError = reason(error);
        try { await read(); } catch { /* keep the local failure visible */ }
        publish();
      }
      return false;
    }
  }

  function publish() {
    if (!current()) return;
    const displayed = rows;
    const entries = Array.from(rows.values()).map(row => latest(row)?.session).filter((s): s is MoveSession => !!s);
    entries.sort((a, b) => b.startedAt - a.startedAt || a.id.localeCompare(b.id));
    const conflicts = Array.from(rows.entries()).filter(([, row]) => inConflict(row)).map(([id, row]) => ({
      id, local: latest(row)!.session, remote: row.confirmed?.session ?? null,
    }));
    const hasPending = Array.from(rows.values()).some(row => row.pending.length > 0);
    let syncState: SyncState = 'synced';
    if (conflicts.length) syncState = 'conflict';
    else if (localError) syncState = 'error';
    else if (!navigator.onLine || unavailable) syncState = 'offline';
    else if (syncError) syncState = 'error';
    else if (!loaded) syncState = 'loading';
    else if (busy) syncState = 'syncing';
    else if (hasPending) syncState = 'pending';

    emit({
      entries, ready: loaded, syncState, conflicts, error: localError ?? syncError,
      save: session => {
        if (!loaded || !current()) return Promise.resolve(false);
        return editLocal(stored => {
          validateWorkout(session);
          const row = stored.get(session.id) ?? emptyRow();
          const seen = latest(displayed.get(session.id) ?? emptyRow());
          if (inConflict(row)) throw new Error('Choose a checkpoint before updating this workout.');
          if (latest(row)?.operationId !== seen?.operationId) {
            throw new Error('This workout changed. Review the latest checkpoint and try again.');
          }
          queueCheckpoint(row, session);
          stored.set(session.id, row);
        });
      },
      resolveConflict: (id, choice) => editLocal(stored => {
        const row = stored.get(id);
        const seen = displayed.get(id);
        if (!row || !seen || !inConflict(row) || row.confirmed?.operationId !== seen.confirmed?.operationId ||
            latest(row)?.operationId !== latest(seen)?.operationId) {
          throw new Error('The available checkpoints changed. Review both before choosing.');
        }
        const local = latest(row)!.session;
        row.pending = [];
        if (choice === 'local') queueCheckpoint(row, local);
        else if (!row.confirmed) stored.delete(id);
      }),
      retry,
    });
  }

  async function refresh() {
    const previous = await read();
    const remote = await fetchCheckpoints(scope, guard);
    await changeRows(scope, guard, stored => {
      for (const id of new Set([...previous.keys(), ...remote.keys()])) {
        const confirmed = stored.get(id)?.confirmed;
        // A different tab may have recorded a newer server reply during the fetch.
        if (confirmed?.operationId === previous.get(id)?.confirmed?.operationId) {
          receiveCheckpoint(stored, id, remote.get(id) ?? null);
        }
      }
    });
  }

  async function sync(refreshCloud: boolean) {
    if (!current()) return;
    refreshRequested ||= refreshCloud;
    workRequested = true;
    if (busy) return;
    busy = true;
    syncError = null;
    unavailable = false;
    publish();
    try {
      do {
        workRequested = false;
        if (!loaded) await read();
        if (!navigator.onLine) break;
        if (refreshRequested) {
          refreshRequested = false;
          await refresh();
        }
        const disk = await read();
        const row = Array.from(disk.values()).find(item => item.pending.length && !inConflict(item));
        if (row) {
          const edit = row.pending[0];
          const remote = await commitCheckpoint(scope, edit, guard);
          await changeRows(scope, guard, stored => {
            const active = stored.get(edit.session.id);
            if (active?.pending[0]?.operationId === edit.operationId &&
                active.confirmed?.operationId === row.confirmed?.operationId) {
              receiveCheckpoint(stored, edit.session.id, remote);
            }
          });
          notifyOtherTabs();
          workRequested = true;
        }
      } while (current() && workRequested);
    } catch (error) {
      if (current()) {
        syncError = reason(error);
        unavailable = (error as { code?: string })?.code === 'unavailable';
      }
    } finally {
      busy = false;
      publish();
    }
  }

  function retry() {
    localError = null;
    void sync(true);
  }
  function onVisible() {
    if (document.visibilityState === 'visible') retry();
  }
  async function onChanged() {
    try {
      const disk = await read();
      if (Array.from(disk.values()).some(row => row.pending.length && !inConflict(row))) void sync(false);
    } catch (error) {
      if (current()) { localError = reason(error); publish(); }
    }
  }
  if (channel) channel.onmessage = onChanged;
  window.addEventListener('online', retry);
  window.addEventListener('offline', publish);
  document.addEventListener('visibilitychange', onVisible);
  void sync(true);
  return () => {
    alive = false;
    channel?.close();
    window.removeEventListener('online', retry);
    window.removeEventListener('offline', publish);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** A successful save means IndexedDB committed. syncState reports the separate account sync. */
export function useMoveJournal(uid: string, profileId: string): Journal {
  const { user, profile } = useAuth();
  const account = useReportAccountSession();
  const owned = validSegment(uid) && validSegment(profileId) && account.uid === uid &&
    user?.id === uid && profile?.id === profileId && profile.user_id === uid;
  const key = owned ? JSON.stringify([uid, profileId, account.epoch]) : '';
  const [view, setView] = useState<{ key: string; journal: Journal } | null>(null);
  useLayoutEffect(() => {
    if (!owned) return;
    return openJournal({ uid, profileId, epoch: account.epoch }, journal => setView({ key, journal }));
  }, [uid, profileId, key, owned, account.epoch]);
  return owned && view?.key === key ? view.journal : closed;
}
