import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { retainPreviousAssets } from './retain-previous-assets.mjs';

test('keeps missing old chunks without replacing current files or following untrusted paths', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vybe-assets-'));
  try {
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'assets/app-12345678.js'), 'current');
    const visited = [];
    const fetcher = async url => {
      visited.push(url);
      if (url.endsWith('local.json')) return Response.json({ deployed_at: '1', assets: ['/assets/app-12345678.js', '/assets/old-abcdefgh.js', '/assets/app.js', '/assets/../../secret.js', 'https://elsewhere.test/x.js'] });
      return new Response('export const old = true;', { headers: { 'content-type': 'application/javascript' } });
    };
    assert.equal((await retainPreviousAssets(dir, fetcher)).retainedChunks, 1);
    assert.equal(await readFile(join(dir, 'assets/app-12345678.js'), 'utf8'), 'current');
    assert.equal(visited.filter(url => !url.endsWith('local.json')).length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('refuses a server HTML fallback instead of deploying it as a script', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vybe-assets-'));
  try {
    const fetcher = async url => url.endsWith('local.json')
      ? Response.json({ deployed_at: '1', assets: ['/assets/old-abcdefgh.js'] })
      : new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
    await assert.rejects(retainPreviousAssets(dir, fetcher), /content type/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
