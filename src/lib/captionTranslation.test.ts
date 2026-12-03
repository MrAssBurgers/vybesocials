import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/lib/firebase/functionsService', () => ({ invokeFunction: invoke }));
import { captionNeedsTranslation, resetCaptionTranslations, translateCaption, viewerCaptionLanguage } from './captionTranslation';
import { acceptTranslation, parseTranslations } from '../../functions/src/_shared/captionTranslate';

beforeEach(() => { resetCaptionTranslations(); invoke.mockReset(); });
afterEach(() => vi.useRealTimers());

describe('caption auto-translate', () => {
  it('only translates captions with words, into a supported viewer language', () => {
    expect(captionNeedsTranslation('🔥🔥 #gym @bob https://x.com/a')).toBe(false);
    expect(captionNeedsTranslation('hola amigos')).toBe(true);
    expect(viewerCaptionLanguage('es-MX')).toBe('es');
    expect(viewerCaptionLanguage('xx')).toBeNull();
  });
  it('batches captions shown together into one request and caches the answers', async () => {
    invoke.mockResolvedValue({ data: { target: 'en', results: [{ lang: 'es', text: 'hello friends' }, { lang: 'en', text: null }] }, error: null });
    const [a, b] = await Promise.all([translateCaption('hola amigos', 'en'), translateCaption('already english', 'en')]);
    expect(invoke).toHaveBeenCalledExactlyOnceWith('translateCaptions', { texts: ['hola amigos', 'already english'], target: 'en' });
    expect(a).toEqual({ lang: 'es', text: 'hello friends' });
    expect(b).toEqual({ lang: 'en', text: null });
    await translateCaption('hola amigos', 'en');
    expect(invoke).toHaveBeenCalledTimes(1);
  });
  it('shows the original when the service fails, without caching the failure', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: new Error('unavailable') });
    await expect(translateCaption('bonjour tout le monde', 'en')).resolves.toBeNull();
    invoke.mockResolvedValueOnce({ data: { target: 'en', results: [{ lang: 'fr', text: 'hello everyone' }] }, error: null });
    await expect(translateCaption('bonjour tout le monde', 'en')).resolves.toEqual({ lang: 'fr', text: 'hello everyone' });
  });
  it('server keeps only answers that read like translations', () => {
    expect(acceptTranslation('hola', 'en', { lang: 'es', text: 'hi' })).toEqual({ lang: 'es', text: 'hi' });
    expect(acceptTranslation('hello there', 'en', { lang: 'EN', text: 'hello there' })).toEqual({ lang: 'en', text: null });
    expect(acceptTranslation('hola', 'en', { lang: 'es', text: 'x'.repeat(200) })).toEqual({ lang: 'es', text: null });
    expect(parseTranslations('```json\n{"items":[{"i":1,"lang":"fr","text":"hi"},{"i":7,"lang":"de","text":"no"}]}\n```', ['a', 'salut'], 'en'))
      .toEqual([{ lang: null, text: null }, { lang: 'fr', text: 'hi' }]);
  });
});
