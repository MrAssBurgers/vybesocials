import { describe, expect, it, vi } from 'vitest';
import { pingReaders, readerUrl, warmedReaders } from '../../functions/src/warmSocialReaders';

describe('warm-up pings for comment and feed readers', () => {
  it('pings every hot reader signed out, and reports failures without throwing', async () => {
    const send = vi.fn(async (url: string) => {
      if (url.endsWith('/readSocialFeed')) throw new TypeError('network');
      return new Response('{}', { status: 401 });
    }) as unknown as typeof fetch;
    const results = await pingReaders('vybe-daaab', send);
    expect((send as unknown as ReturnType<typeof vi.fn>).mock.calls.map(c => c[0])).toEqual(warmedReaders.map(n => readerUrl('vybe-daaab', n)));
    const init = (send as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).has('Authorization')).toBe(false);
    expect(results.find(r => r.name === 'readSocialFeed')).toMatchObject({ status: 0 });
    expect(results.find(r => r.name === 'readPostComments')).toMatchObject({ status: 401 });
    // The profile check gates every app open, so it stays warm too.
    expect(warmedReaders).toContain('ensureAccountProfile');
  });
});
