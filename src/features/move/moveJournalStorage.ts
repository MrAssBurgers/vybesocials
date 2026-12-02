import { get, update } from 'idb-keyval';
import { collection, doc, getDocsFromServer, runTransaction } from 'firebase/firestore';
import { getFirestoreDb } from '@/lib/firebase/firestoreDb';
import { isMoveSession, type MoveSession } from './moveWorkout';

export interface JournalScope { uid: string; profileId: string; epoch: number }
export interface Checkpoint { session: MoveSession; revision: number; operationId: string }
interface Edit extends Checkpoint { parent: string | null }
export interface JournalRow { confirmed: Checkpoint | null; pending: Edit[] }
export type JournalRows = Map<string, JournalRow>;
type Guard = () => void;

export const journalKey = ({ uid, profileId }: JournalScope) => JSON.stringify(['vybe-move-journal', 1, uid, profileId]);
export const emptyRow = (): JournalRow => ({ confirmed: null, pending: [] });
export const latest = (row: JournalRow) => row.pending[row.pending.length - 1] ?? row.confirmed;
export const inConflict = (row: JournalRow) => !!row.pending.length && !follows(row.pending[0], row.confirmed);

function follows(edit: Edit, base: Checkpoint | null) {
  return edit.parent === (base?.operationId ?? null) && edit.revision === (base?.revision ?? 0) + 1;
}

export function validSegment(value: string) {
  return typeof value === 'string' && !!value && value.length <= 256 && !value.includes('/') &&
    value !== '.' && value !== '..' && !/^__.*__$/.test(value);
}

export function validateWorkout(session: unknown): asserts session is MoveSession {
  if (!isMoveSession(session) || !validSegment(session.id)) throw new Error('This workout checkpoint could not be read.');
}

function validCheckpoint(value: Checkpoint) {
  if (!value || typeof value.operationId !== 'string' || !value.operationId ||
      !Number.isSafeInteger(value.revision) || value.revision < 1) throw new Error('This checkpoint version could not be read.');
  validateWorkout(value.session);
}

function readRows(value: unknown): JournalRows {
  if (value === undefined) return new Map();
  if (!(value instanceof Map)) throw new Error('Your saved workout journal could not be read.');
  for (const [id, row] of value as JournalRows) {
    if (!row || !Array.isArray(row.pending)) throw new Error('Your saved workout journal could not be read.');
    const versions = row.confirmed ? [row.confirmed, ...row.pending] : row.pending;
    for (const version of versions) {
      validCheckpoint(version);
      if (version.session.id !== id) throw new Error('Your saved workout identifier could not be verified.');
    }
  }
  return value;
}

export async function loadRows(scope: JournalScope, guard: Guard) {
  guard();
  const result = await get<unknown>(journalKey(scope));
  guard();
  return readRows(result);
}

/** IndexedDB serializes this read/modify/write across tabs, including offline. */
export async function changeRows(scope: JournalScope, guard: Guard, change: (rows: JournalRows) => void) {
  guard();
  await update<JournalRows>(journalKey(scope), stored => {
    guard();
    const rows = readRows(stored);
    change(rows);
    return rows;
  });
  guard();
}

export function queueCheckpoint(row: JournalRow, session: MoveSession) {
  const base = latest(row);
  row.pending.push({
    session, operationId: crypto.randomUUID(), parent: base?.operationId ?? null, revision: (base?.revision ?? 0) + 1,
  });
}

export function receiveCheckpoint(rows: JournalRows, id: string, remote: Checkpoint | null) {
  const row = rows.get(id) ?? emptyRow();
  row.confirmed = remote;
  // A client can close or lose the reply after the server commits. Its saved
  // operation ID acknowledges the same edit when we next see that record.
  const ack = row.pending.findIndex(item => item.operationId === remote?.operationId && item.revision === remote.revision);
  if (ack >= 0) row.pending.splice(0, ack + 1);
  if (!remote && !row.pending.length) rows.delete(id);
  else rows.set(id, row);
}

function decodeRemote(raw: Record<string, unknown>, id: string, scope: JournalScope): Checkpoint {
  if (raw.schemaVersion !== 1 || raw.ownerUid !== scope.uid || raw.profileId !== scope.profileId) {
    throw new Error('This account checkpoint could not be verified.');
  }
  const result = { revision: raw.revision, operationId: raw.operationId, session: raw.session } as Checkpoint;
  validCheckpoint(result);
  if (result.session.id !== id) throw new Error('This account checkpoint has a different workout identifier.');
  return result;
}

export async function fetchCheckpoints(scope: JournalScope, guard: Guard) {
  guard();
  const snapshot = await getDocsFromServer(collection(getFirestoreDb(), 'profiles', scope.profileId, 'move_sessions'));
  guard();
  return new Map(snapshot.docs.map(item => [item.id, decodeRemote(item.data(), item.id, scope)]));
}

/** Compare both the revision and its issuing operation. A deleted/recreated
 * document with the same revision is a different lineage. */
export async function commitCheckpoint(scope: JournalScope, edit: Edit, guard: Guard): Promise<Checkpoint | null> {
  guard();
  const db = getFirestoreDb();
  const ref = doc(db, 'profiles', scope.profileId, 'move_sessions', edit.session.id);
  return runTransaction(db, async tx => {
    guard();
    const snapshot = await tx.get(ref);
    guard();
    const remote = snapshot.exists() ? decodeRemote(snapshot.data(), snapshot.id, scope) : null;
    if (!follows(edit, remote)) return remote;
    const committed = { session: edit.session, revision: edit.revision, operationId: edit.operationId };
    tx.set(ref, { ...committed, schemaVersion: 1, ownerUid: scope.uid, profileId: scope.profileId });
    return committed;
  });
}
