import { webcrypto } from 'node:crypto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveImport } from './MoveImport';
import { existingImportIds, importAlreadySaved, moveImportExample, moveImportLimit, readMoveImport } from './readMoveImport';
import { beginSets, createSession, finishPartial, isMoveSession, logSet, startCardio } from './moveWorkout';

const start = Date.UTC(2026, 0, 10, 12);
function workout(id = 'history-1') {
  const session = createSession({ id, now: start, routine: 'B', unit: 'kg', readiness: 'ready', minutes: 35, experience: 'new' });
  const logged = logSet(beginSets(session, start + 1000), { amount: 8, load: 12.5, effort: 'moderate' }, start + 3000);
  return finishPartial(logged, start + 4000);
}
function historyFile(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return { name: 'workouts.json', size: bytes.length, arrayBuffer: async () => bytes.buffer };
}
function upload(value: unknown) {
  fireEvent.change(screen.getByLabelText('Workout history JSON'), { target: { files: [historyFile(value)] } });
}

beforeEach(() => vi.stubGlobal('crypto', webcrypto));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('reading MOVE history files', () => {
  it('accepts the exact downloadable example and preserves its recorded kilograms', async () => {
    const example = await readMoveImport(historyFile(moveImportExample));
    expect(example.issues).toEqual([]);
    expect(example.records[0].session.logs[0]).toMatchObject({ load: 20, unit: 'kg' });
  });
  it('retains the actual journal model’s logs, load, units and dates and marks them as private imports', async () => {
    const original = workout();
    const parsed = await readMoveImport(historyFile({ format: 'vybe-move-history', version: 1, sessions: [original] }));
    expect(parsed.issues).toEqual([]);
    const record = parsed.records[0];
    expect(record.session).toEqual({ ...original, id: expect.stringMatching(/^import-[a-f0-9]{64}$/), provenance: 'imported' });
    expect(record.session.logs[0]).toMatchObject({ amount: 8, load: 12.5, unit: 'kg' });
    expect(isMoveSession(record.session)).toBe(true);
    expect(importAlreadySaved(record, new Set([original.id]))).toBe(true);
    expect(importAlreadySaved(record, new Set([record.session.id]))).toBe(true);
  });

  it('recognizes an older plain array and history wrapper when optional setup fields are absent', async () => {
    const old = workout();
    delete old.bodyWeight; delete old.experience; delete old.daysPerWeek; delete old.availableMinutes;
    const plain = await readMoveImport(historyFile([old]));
    expect(plain.records).toHaveLength(1);
    expect((await readMoveImport(historyFile({ history: [old] }))).records).toEqual(plain.records);
    expect(plain.records[0].session).not.toHaveProperty('bodyWeight');
  });

  it('deduplicates reordered keys, different wrappers and files containing a previously imported record', async () => {
    const original = workout();
    const reversed = Object.fromEntries(Object.entries(original).reverse());
    const first = await readMoveImport(historyFile([original, reversed]));
    expect(first.issues).toEqual([]);
    expect(first.repeated).toBe(1);
    const redo = await readMoveImport(historyFile([first.records[0].session, original]));
    expect(redo.records[0].session.id).toEqual(first.records[0].session.id);
    expect(redo.repeated).toBe(1);
    expect(importAlreadySaved(redo.records[0], await existingImportIds(redo, [original]))).toBe(true);
    const changed = await readMoveImport(historyFile([original, { ...original, updatedAt: original.updatedAt + 5 }]));
    expect(changed.issues[0]).toMatch(/shares a workout ID/);
  });

  it('rejects missing units, active sessions, open cardio and attempts to erase imported provenance', async () => {
    const complete = workout();
    const preview = await readMoveImport(historyFile([complete]));
    const imported = preview.records[0].session;
    const withoutTag = { ...imported };
    delete (withoutTag as Partial<{provenance: string}>).provenance;
    expect(isMoveSession(withoutTag)).toBe(false);
    expect(isMoveSession({ ...imported, id: 'native-id' })).toBe(false);
    expect(isMoveSession({ ...imported, status: 'active', phase: 'exercise' })).toBe(false);
    const asCompleted = { ...imported, status: 'completed' as const };
    expect(startCardio(asCompleted, 10)).toBe(asCompleted);
    const invalid = await readMoveImport(historyFile([
      { ...complete, logs: [{ ...complete.logs[0], unit: undefined }] },
      { ...complete, status: 'active', phase: 'exercise', exerciseIndex: 0 },
      { ...complete, competitiveXp: 500 },
      { ...complete, logs: [{ ...complete.logs[0], at: start - 1 }] },
      { ...complete, cardio: { timer: { state: 'paused', remainingMs: 1, durationMs: 10 }, seconds: 0 } },
    ]));
    expect(invalid.issues).toHaveLength(5);
    expect(invalid.records).toHaveLength(0);
  });

  it('bounds file bytes and rows and rejects unreadable UTF-8, malformed JSON and unknown versions', async () => {
    const buffer = vi.fn();
    await expect(readMoveImport({ size: moveImportLimit + 1, arrayBuffer: buffer })).rejects.toThrow('1 MiB');
    expect(buffer).not.toHaveBeenCalled();
    await expect(readMoveImport({ size: 1, arrayBuffer: async () => new Uint8Array([0xff]).buffer })).rejects.toThrow('UTF-8 JSON');
    await expect(readMoveImport({ size: 1, arrayBuffer: async () => new Uint8Array([123]).buffer })).rejects.toThrow('UTF-8 JSON');
    await expect(readMoveImport(historyFile({ sessions: [workout()], version: 99 }))).rejects.toThrow('version');
    await expect(readMoveImport(historyFile(Array(101).fill({})))).rejects.toThrow('1–100');
  });
});

describe('private workout import review', () => {
  it('previews a mixed file and blocks the whole import until all rows are valid', async () => {
    const onSave = vi.fn();
    render(<MoveImport entries={[]} onSave={onSave}/>);
    fireEvent.click(screen.getByText('Import workout history'));
    upload([workout(), { date: '2024-01-01', pounds: 25 }]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Fix 1 record');
    expect(screen.queryByRole('button', { name: 'Import 1 workout' })).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('requires confirmation, preserves durable successes on failure and skips them when retrying or reselecting', async () => {
    const a = workout('a'), b = workout('b'), c = workout('c');
    const onSave = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValue(true);
    render(<MoveImport entries={[a]} onSave={onSave}/>);
    fireEvent.click(screen.getByText('Import workout history'));
    upload([a,b,c,c]);
    const confirm = await screen.findByRole('button', { name: 'Import 2 workouts' });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    expect(await screen.findByRole('alert')).toHaveTextContent('1 workout added');
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 workout' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 workout added to your private journal'));
    expect(onSave).toHaveBeenCalledTimes(3);
    expect(onSave.mock.calls[1][0].id).toBe(onSave.mock.calls[2][0].id);
    upload([a,b,c]);
    expect(await screen.findByText(/0 workouts available/)).toBeInTheDocument();
    expect(onSave).toHaveBeenCalledTimes(3);
  });

  it('abandons the rest of a batch when its owning account view unmounts', async () => {
    let resolve!: (success: boolean) => void;
    const onSave = vi.fn(() => new Promise<boolean>(done => { resolve = done; }));
    const view = render(<MoveImport entries={[]} onSave={onSave}/>);
    fireEvent.click(screen.getByText('Import workout history'));
    upload([workout('a'),workout('b')]);
    fireEvent.click(await screen.findByRole('button', { name: 'Import 2 workouts' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    view.unmount(); resolve(true);
    await Promise.resolve();
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
