import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  delete (window as Window & { __VYBE_BOOT_OWNER__?: boolean }).__VYBE_BOOT_OWNER__;
  vi.useRealTimers();
});

it('admits only one startup even when the entry is evaluated as separate modules', async () => {
  const first = await import('./appBootOwner');
  expect(first.claimAppBoot()).toBe(true);
  vi.resetModules();
  const recovery = await import('./appBootOwner');
  expect(recovery.claimAppBoot()).toBe(false);
  expect(first.claimAppBoot()).toBe(false);
});

const html = readFileSync('index.html', 'utf8');
const fallback = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(match => match[1]).find(script => script.includes('function loadStableEntry'))!;

it.each(['__VYBE_BOOT_OWNER__', '__VYBE_MAIN_EVAL__'])('does not inject a second entry after %s, even on a lazy import error', async marker => {
  vi.useFakeTimers();
  const doc = document.implementation.createHTMLDocument();
  const handlers: Record<string, (event: unknown) => void> = {};
  const page = { [marker]: true, addEventListener: (name: string, fn: (event: unknown) => void) => { handlers[name] = fn; } };
  runInNewContext(fallback, { window: page, document: doc, location: { hostname: 'vybehub.app' }, setTimeout, Date, Error, String });
  handlers.unhandledrejection({ reason: new Error('Failed to fetch dynamically imported module') });
  await vi.advanceTimersByTimeAsync(3000);
  expect(doc.querySelectorAll('script')).toHaveLength(0);
});

it('still offers one recovery entry when the normal entry never evaluates', async () => {
  vi.useFakeTimers();
  const doc = document.implementation.createHTMLDocument();
  runInNewContext(fallback, { window: { addEventListener: vi.fn() }, document: doc, location: { hostname: 'vybehub.app' }, setTimeout, Date, Error, String });
  await vi.advanceTimersByTimeAsync(2000);
  expect(doc.querySelectorAll('script')).toHaveLength(1);
  expect(doc.querySelector('script')?.getAttribute('src')).toMatch(/^\/assets\/app\.js\?vybe=/);
});
