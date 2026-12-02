import { isMoveSession, type MoveSession } from './moveWorkout';

export const moveImportLimit = 1024 * 1024;
const maxWorkouts = 100;
interface HistoryRecord { sourceId: string; session: MoveSession }
export interface MoveImportPreview { records: HistoryRecord[]; repeated: number; issues: string[] }

// A complete, synthetic example of one archived set, validated by the same reader in tests.
const exampleTime = Date.UTC(2026, 0, 10, 12);
const exampleWorkout: MoveSession = {
  id: 'example-workout-1', startedAt: exampleTime, updatedAt: exampleTime + 60000,
  status: 'completed', routine: 'A', readiness: 'ready', unit: 'kg',
  equipment: ['leg-press'], restrictedIds: [], phase: 'summary', exerciseIndex: 0,
  plan: [{ exerciseId: 'leg-press', sets: 1, target: 8, restSeconds: 60, suggestedLoad: null, suggestion: '' }],
  logs: [{ exerciseId: 'leg-press', planIndex: 0, setNumber: 1, amount: 8, measure: 'reps',
    effort: 'moderate', pain: false, load: 20, unit: 'kg', method: 'manual', at: exampleTime + 60000 }],
  timer: null, cardio: null,
};
export const moveImportExample = { format: 'vybe-move-history', version: 1, sessions: [exampleWorkout] };

function recordsIn(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    const root = value as Record<string, unknown>;
    if (('version' in root && root.version !== 1) || ('format' in root && root.format !== 'vybe-move-history')) {
      throw new Error('This export format or version is unsupported.');
    }
    if (Array.isArray(root.sessions) && !('history' in root)) return root.sessions;
    if (Array.isArray(root.history) && !('sessions' in root)) return root.history;
  }
  throw new Error('Choose a JSON array of MOVE workouts, or an object with a sessions or history array.');
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, item]) => [key, canonical(item)]));
}

async function importId(session: MoveSession) {
  if (session.provenance === 'imported') return session.id;
  const bytes = new TextEncoder().encode(JSON.stringify(['vybe-move-history', 1, session.id]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return 'import-' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function readMoveImport(file: Pick<File, 'size' | 'arrayBuffer'>): Promise<MoveImportPreview> {
  if (!file.size || file.size > moveImportLimit) throw new Error('Choose a nonempty JSON file up to 1 MiB.');
  const bytes = await file.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > moveImportLimit) throw new Error('Choose a nonempty JSON file up to 1 MiB.');
  let value: unknown;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new Error('This file could not be read as UTF-8 JSON.'); }
  const rows = recordsIn(value);
  if (!rows.length || rows.length > maxWorkouts) throw new Error('Choose an export with 1–100 workouts.');

  const preview: MoveImportPreview = { records: [], repeated: 0, issues: [] };
  const seen = new Map<string, string>();
  for (const [index, row] of rows.entries()) {
    const label = 'Workout ' + (index + 1);
    if (!isMoveSession(row)) {
      preview.issues.push(label + ' has an unsupported workout record. Check the exercise IDs, set details and lb/kg units.');
      continue;
    }
    if (row.status === 'active' || row.cardio?.timer) {
      preview.issues.push(label + ' has a workout or cardio timer still in progress. Finish it before importing.');
      continue;
    }
    if (Number.isNaN(new Date(row.updatedAt).getTime()) || row.logs.some(log => log.at < row.startedAt || log.at > row.updatedAt)) {
      preview.issues.push(label + ' has workout dates or set times outside the session.');
      continue;
    }
    const session: MoveSession = { ...row, id: await importId(row), provenance: 'imported' };
    const signature = JSON.stringify(canonical(session));
    const previous = seen.get(session.id);
    if (previous === signature) preview.repeated += 1;
    else if (previous !== undefined) preview.issues.push(label + ' shares a workout ID with a different record in this file.');
    else {
      seen.set(session.id, signature);
      preview.records.push({ sourceId: row.id, session });
    }
  }
  return preview;
}

export function importAlreadySaved(record: HistoryRecord, savedIds: ReadonlySet<string>) {
  return savedIds.has(record.sourceId) || savedIds.has(record.session.id);
}

/** A re-export may have only its import ID. Match it to a native workout in
 * this account using the same deterministic ID without persisting its source ID. */
export async function existingImportIds(preview: MoveImportPreview, entries: MoveSession[]) {
  const ids = new Set(entries.map(entry => entry.id));
  if (preview.records.some(record => record.sourceId === record.session.id)) {
    for (const id of await Promise.all(entries.map(importId))) ids.add(id);
  }
  return ids;
}
