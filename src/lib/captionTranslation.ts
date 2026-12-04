import { invokeFunction } from '@/lib/firebase/functionsService';
import { filterBlockedContent } from '@/lib/contentModeration';

export const CAPTION_LANGUAGES = ['en', 'es', 'fr', 'de', 'pt', 'it', 'nl', 'pl', 'sv', 'tr', 'ru', 'ar', 'hi', 'zh', 'ja', 'ko', 'th', 'vi', 'id', 'ms'] as const;
export type CaptionTranslation = { lang: string | null; text: string | null };

const MAX_BATCH = 12;
const MAX_CHARS = 1500;
const STORE_KEY = 'vybe.captionTranslations.v1';
const STORE_LIMIT = 400;

/** The viewer's app language as a supported code, or null. */
export function viewerCaptionLanguage(language: string | undefined | null): string | null {
  const base = (language || '').toLowerCase().split(/[-_]/)[0];
  return (CAPTION_LANGUAGES as readonly string[]).includes(base) ? base : null;
}

/** Skip captions with nothing to translate: only emojis, @mentions, #tags, links or numbers. */
export function captionNeedsTranslation(text: string): boolean {
  if (!text || text.length > MAX_CHARS) return false;
  const words = text
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/[@#][\p{L}\p{N}_.]+/gu, ' ')
    .replace(/[^\p{L}]+/gu, '');
  return words.length >= 3;
}

const memory = new Map<string, CaptionTranslation>();
let loaded = false;
const cacheKey = (target: string, text: string) => `${target}\u0000${text}`;
/** A usable answer: a translation, or confirmation the caption is already in `target`. Anything else is retried. */
const usable = (target: string, value: CaptionTranslation | null | undefined): value is CaptionTranslation =>
  !!value && (!!value.text || value.lang === target);
function load() {
  if (loaded) return; loaded = true;
  try {
    const rows = JSON.parse(localStorage.getItem(STORE_KEY) || '[]') as Array<[string, CaptionTranslation]>;
    for (const [key, value] of rows) if (usable(key.split('\u0000')[0], value)) memory.set(key, value);
  } catch { /* Corrupt or unavailable storage only costs a re-translate. */ }
}
let saveTimer: ReturnType<typeof setTimeout> | undefined;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify([...memory.entries()].slice(-STORE_LIMIT))); } catch { /* Quota: keep memory only. */ }
  }, 500);
}

export function cachedCaptionTranslation(text: string, target: string): CaptionTranslation | undefined {
  load();
  return memory.get(cacheKey(target, text));
}

type Waiter = { text: string; resolve: (value: CaptionTranslation | null) => void };
const queues = new Map<string, { waiters: Waiter[]; timer: ReturnType<typeof setTimeout> | null }>();

async function flush(target: string) {
  const queue = queues.get(target);
  if (!queue) return;
  queues.delete(target);
  if (queue.timer) clearTimeout(queue.timer);
  const texts = [...new Set(queue.waiters.map(waiter => waiter.text))];
  for (let start = 0; start < texts.length; start += MAX_BATCH) {
    const chunk = texts.slice(start, start + MAX_BATCH);
    let data: { target: string; results: CaptionTranslation[] } | null = null;
    let error: unknown = null;
    try { ({ data, error } = await invokeFunction<{ target: string; results: CaptionTranslation[] }>('translateCaptions', { texts: chunk, target })); }
    catch (thrown) { error = thrown; }
    const results = !error && data?.target === target && Array.isArray(data.results) && data.results.length === chunk.length ? data.results : null;
    chunk.forEach((text, index) => {
      const raw = results?.[index];
      const value: CaptionTranslation | null = raw && raw.lang
        ? { lang: raw.lang, text: typeof raw.text === 'string' && raw.text.trim() ? filterBlockedContent(raw.text) : null }
        : null;
      if (usable(target, value)) { memory.set(cacheKey(target, text), value); save(); }
      for (const waiter of queue.waiters) if (waiter.text === text) waiter.resolve(value);
    });
  }
}

/**
 * Translates a caption into `target`, batching captions that render together
 * into one request. Resolves null when translation is unavailable (the caption
 * then just shows as written), and { text: null } when it is already in `target`.
 */
export function translateCaption(text: string, target: string): Promise<CaptionTranslation | null> {
  const hit = cachedCaptionTranslation(text, target);
  if (hit) return Promise.resolve(hit);
  return new Promise(resolve => {
    const queue = queues.get(target) ?? { waiters: [], timer: null };
    queue.waiters.push({ text, resolve });
    queues.set(target, queue);
    if (new Set(queue.waiters.map(waiter => waiter.text)).size >= MAX_BATCH) void flush(target);
    else if (!queue.timer) queue.timer = setTimeout(() => void flush(target), 80);
  });
}

const AUTO_KEY = 'vybe.autoTranslateCaptions';
/** Viewers can turn auto-translate off in Settings → Language. On by default. */
export function autoTranslateCaptionsEnabled(): boolean {
  try { return localStorage.getItem(AUTO_KEY) !== 'off'; } catch { return true; }
}
export function setAutoTranslateCaptions(on: boolean) {
  try { localStorage.setItem(AUTO_KEY, on ? 'on' : 'off'); } catch { /* Storage unavailable. */ }
  window.dispatchEvent(new Event('vybe:auto-translate'));
}

/** Test hook. */
export function resetCaptionTranslations() {
  memory.clear(); loaded = true; queues.clear();
}
