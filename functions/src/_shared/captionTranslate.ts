import { createHash } from 'node:crypto';

/** Languages a viewer can pick in Settings → Language (src/lib/i18n.ts). */
export const CAPTION_TARGETS: Record<string, string> = {
  en: 'English', es: 'Spanish', fr: 'French', de: 'German', pt: 'Portuguese', it: 'Italian', nl: 'Dutch',
  pl: 'Polish', sv: 'Swedish', tr: 'Turkish', ru: 'Russian', ar: 'Arabic', hi: 'Hindi', zh: 'Chinese (Simplified)',
  ja: 'Japanese', ko: 'Korean', th: 'Thai', vi: 'Vietnamese', id: 'Indonesian', ms: 'Malay',
};
export const MAX_CAPTIONS_PER_CALL = 12;
export const MAX_CAPTION_CHARS = 1500;

export type Translation = { lang: string | null; text: string | null };

export function captionCacheId(target: string, text: string) {
  return createHash('sha256').update(`${target}\n${text}`).digest('hex');
}

/** Accept a model answer only when it reads like a translation of that caption. */
export function acceptTranslation(original: string, target: string, item: unknown): Translation {
  const row = (item ?? {}) as { lang?: unknown; text?: unknown; skip?: unknown };
  // Nothing to translate (names, emojis, tags): answer like "already in your language" so it is cached.
  if (row.skip === true) return { lang: target, text: null };
  const lang = typeof row.lang === 'string' && /^[a-z]{2,3}$/i.test(row.lang.trim()) ? row.lang.trim().toLowerCase() : null;
  if (lang === target) return { lang, text: null };
  const text = typeof row.text === 'string' ? row.text.trim() : '';
  // An empty, echoed or wildly longer answer is not a translation (it could be a
  // caption steering the model); viewers then simply see the original.
  if (!text || text === original.trim() || text.length > original.length * 3 + 60) return { lang, text: null };
  return { lang, text };
}

export function parseTranslations(content: string, originals: string[], target: string): Translation[] {
  let items: unknown[] = [];
  try {
    const parsed = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { items?: unknown[] };
    items = Array.isArray(parsed.items) ? parsed.items : [];
  } catch { items = []; }
  const byIndex = new Map<number, unknown>();
  for (const item of items) {
    const index = Number((item as { i?: unknown })?.i);
    if (Number.isInteger(index) && index >= 0 && index < originals.length && !byIndex.has(index)) byIndex.set(index, item);
  }
  return originals.map((original, index) => acceptTranslation(original, target, byIndex.get(index)));
}

