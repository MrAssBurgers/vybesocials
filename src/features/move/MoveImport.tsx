import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { existingImportIds, importAlreadySaved, moveImportExample, readMoveImport, type MoveImportPreview } from './readMoveImport';
import type { MoveSession } from './moveWorkout';

interface Props { entries: MoveSession[]; onSave: (session: MoveSession) => Promise<boolean> }
const countWorkouts = (count: number) => count + (count === 1 ? ' workout' : ' workouts');

export function MoveImport({ entries, onSave }: Props) {
  const [preview, setPreview] = useState<MoveImportPreview | null>(null);
  const [idsAtReview, setIdsAtReview] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const reading = useRef(0);
  const writing = useRef(false);
  // The journal may publish new entries or retire its operation during a batch.
  const journal = useRef({ entries, onSave });
  const accepted = useRef(new Set<string>());
  useLayoutEffect(() => { journal.current = { entries, onSave }; }, [entries, onSave]);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; reading.current++; };
  }, []);

  async function choose(file?: File) {
    if (writing.current) return;
    const request = ++reading.current;
    setPreview(null);
    setError('');
    setNotice(file ? 'Reading workout history…' : '');
    if (!file) return;
    try {
      const result = await readMoveImport(file);
      const existing = await existingImportIds(result, journal.current.entries);
      if (mounted.current && reading.current === request) { setIdsAtReview(existing); setPreview(result); setNotice(''); }
    } catch (cause) {
      if (mounted.current && reading.current === request) {
        setError(cause instanceof Error ? cause.message : 'This file could not be read.');
        setNotice('');
      }
    }
  }

  const savedIds = new Set([...entries.map(entry => entry.id), ...idsAtReview, ...accepted.current]);
  const remaining = preview?.records.filter(record => !importAlreadySaved(record, savedIds)) ?? [];
  const skipped = preview ? preview.repeated + preview.records.length - remaining.length : 0;

  async function save() {
    if (!preview || preview.issues.length || writing.current || !remaining.length) return;
    writing.current = true;
    setBusy(true);
    setError('');
    setNotice('Saving private workout history…');
    let added = 0;
    try {
      const existing = await existingImportIds(preview, journal.current.entries);
      if (!mounted.current) return;
      setIdsAtReview(existing);
      for (const record of remaining) {
        if (!mounted.current) return;
        const current = new Set([...existing, ...journal.current.entries.map(entry => entry.id), ...accepted.current]);
        if (importAlreadySaved(record, current)) continue;
        if (!await journal.current.onSave(record.session)) throw new Error('Save failed');
        accepted.current.add(record.session.id);
        added++;
      }
      if (mounted.current) setNotice(countWorkouts(added) + ' added to your private journal.');
    } catch {
      if (mounted.current) {
        setNotice('');
        setError(countWorkouts(added) + ' added in this attempt. Retry to save the remaining workouts.');
      }
    } finally {
      writing.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return <details className="mv-panel mv-details">
    <summary>Import workout history</summary>
    <div className="mv-flow">
      <p>Imported workouts stay in your private journal. They earn no XP or leaderboard score.</p>
      <label>Workout history JSON
        <input type="file" accept=".json,application/json" disabled={busy} className="block w-full min-w-0 py-2"
          onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void choose(file); }}/>
      </label>
      <details className="mv-details"><summary>Supported files</summary>
        <p>Choose up to 100 completed or partial MOVE journal records, up to 1 MiB. Supply a JSON array, or a sessions or history array inside an object. Versioned MOVE history files use version 1. Only workout records are imported.</p>
        <p>Each record needs its original ID, dates, plan, set logs and recorded units (lb or kg). Older tracker files missing these details cannot be converted reliably.</p>
        <a className="inline-block py-3 underline" download="move-history-example.json"
          href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(moveImportExample, null, 2))}>Download an example JSON file</a>
      </details>
      {preview && <section aria-label="Import preview" className="mv-flow">
        <h3>Import preview</h3>
        <p>{countWorkouts(remaining.length)} available · {skipped} already present or repeated</p>
        {remaining.length > 0 && <ul className="mv-log">{remaining.slice(0, 5).map(({session}) =>
          <li key={session.id}><span>Workout {session.routine} · {new Date(session.startedAt).toLocaleDateString()}</span>
            <strong>{session.logs.length} {session.logs.length === 1 ? 'set' : 'sets'} · {session.status}</strong></li>)}</ul>}
        {remaining.length > 5 && <p>Plus {countWorkouts(remaining.length - 5)}.</p>}
        {preview.issues.length > 0 && <div role="alert"><p>Fix {preview.issues.length} {preview.issues.length === 1 ? 'record' : 'records'} before importing this file.</p>
          <ul>{preview.issues.slice(0, 5).map(issue => <li key={issue}>{issue}</li>)}</ul></div>}
        {!preview.issues.length && remaining.length > 0 && <Button type="button" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Import ' + countWorkouts(remaining.length)}</Button>}
      </section>}
      <span role="status">{notice}</span>
      {error && <p role="alert">{error}</p>}
    </div>
  </details>;
}
