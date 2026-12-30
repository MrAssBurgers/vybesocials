import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FONT_PAIRINGS, fontStylesheet, loadThemeFonts } from './useApplyThemeFonts';

const root = process.cwd();
const families = [...new Set([...Object.values(FONT_PAIRINGS).flatMap(p => [p.body, p.display]), 'Permanent Marker'])];

describe('self-hosted fonts', () => {
  afterEach(() => document.head.querySelectorAll('link').forEach(link => link.remove()));

  it.each(families)('%s has a stylesheet, its files and its license', family => {
    const css = readFileSync(join(root, 'public', fontStylesheet(family)), 'utf8');
    expect(css).toContain(`font-family: '${family}'`);
    const urls = [...css.matchAll(/url\('([^']+)'\)/g)].map(match => match[1]);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url).toMatch(/^\/fonts\//);
      expect(existsSync(join(root, 'public', url))).toBe(true);
    }
    expect(existsSync(join(root, 'public', fontStylesheet(family).replace('.css', '.LICENSE.txt')))).toBe(true);
  });

  it('loads each family once, from this site', async () => {
    const loading = loadThemeFonts(['Exo 2', 'Exo 2']);
    const links = document.head.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]');
    expect([...links].map(link => link.getAttribute('href'))).toEqual(['/fonts/exo-2.css']);
    links[0].onload?.(new Event('load'));
    await loading;
  });

  it.each(['index.html', 'public/sw.js', 'src/hooks/useApplyThemeFonts.ts'])('%s never names the Google font servers', file => {
    expect(readFileSync(join(root, file), 'utf8')).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });

  it('session replay stays off', () => {
    expect(readFileSync(join(root, 'src/lib/sentry.ts'), 'utf8')).not.toMatch(/replayIntegration|replays\w+SampleRate/);
  });
});
