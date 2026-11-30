import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const origin = 'https://vybehub.app';
const hashedAsset = /^\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.(js|css)$/;

/** Keep the immediately preceding release's chunks for tabs already running it. */
export async function retainPreviousAssets(outDir = 'dist', fetcher = fetch) {
  async function read(path) {
    const response = await fetcher(origin + path, { redirect: 'error', signal: AbortSignal.timeout(30000), cache: 'no-store' });
    if (!response.ok) throw new Error(`Previous release fetch failed (${response.status}): ${path}`);
    return response;
  }
  const manifest = await (await read('/despia/local.json')).json();
  if (!Array.isArray(manifest.assets) || !manifest.deployed_at || manifest.assets.length > 5000) throw new Error('Invalid previous release manifest');
  const paths = [...new Set(manifest.assets.filter(path => typeof path === 'string' && hashedAsset.test(path)))];
  if (!paths.length) throw new Error('Previous release contains no hashed chunks');
  let kept = 0;
  let totalBytes = 0;
  const queue = paths.slice();
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let path; (path = queue.shift());) {
      const target = join(outDir, path.slice(1));
      try { await access(target); continue; } catch { /* Only add missing immutable files. */ }
      const response = await read(path);
      const type = response.headers.get('content-type') || '';
      if (!(path.endsWith('.js') ? /javascript/.test(type) : /text\/css/.test(type))) throw new Error(`Previous chunk has an unexpected content type: ${path}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      totalBytes += bytes.length;
      if (bytes.length > 20 * 1024 * 1024 || totalBytes > 100 * 1024 * 1024) throw new Error('Previous release chunks exceed the retention limit');
      if (/^\s*</.test(new TextDecoder().decode(bytes.slice(0, 80)))) throw new Error(`Previous chunk is an HTML fallback: ${path}`);
      await mkdir(join(outDir, 'assets'), { recursive: true });
      await writeFile(target, bytes, { flag: 'wx' });
      kept++;
    }
  }));
  const after = await (await read('/despia/local.json')).json();
  if (after.deployed_at !== manifest.deployed_at) throw new Error('Production changed during asset retention; rebuild against the new release');
  return { retainedChunks: kept, retainedBytes: totalBytes, previousRelease: manifest.deployed_at };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await retainPreviousAssets()));
}
