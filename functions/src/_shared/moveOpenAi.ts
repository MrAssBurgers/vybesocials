import { chatCompletion, type ChatMessage } from './geminiAi.js';
import { AI_MODEL_FLASH } from './aiModels.js';

/** Fitness AI runs on OpenAI with its own key; Gemini stays as an automatic fallback. */
export const MOVE_OPENAI_MODEL = 'gpt-5.4-mini';
export const MOVE_AI_SECRETS = ['MOVE_OPENAI_API_KEY', 'GEMINI_API_KEY'];

const moveKey = () => process.env.MOVE_OPENAI_API_KEY?.trim() || '';

/** Chat (optionally with one image) on OpenAI, falling back to Gemini when OpenAI is missing or fails. */
export async function coachCompletion(opts: { messages: ChatMessage[]; maxTokens: number; json?: boolean; timeoutMs?: number }): Promise<{ content: string; provider: 'openai' | 'gemini' }> {
  const key = moveKey();
  if (key) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST', signal: AbortSignal.timeout(opts.timeoutMs ?? 40000),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MOVE_OPENAI_MODEL, messages: opts.messages, reasoning_effort: 'low',
          // Reasoning tokens count toward this cap, so leave headroom above the visible reply.
          max_completion_tokens: opts.maxTokens + 1200,
          ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      if (res.ok) {
        const content = (await res.json())?.choices?.[0]?.message?.content;
        if (typeof content === 'string' && content.trim()) return { content, provider: 'openai' };
      }
      console.warn('[moveOpenAi] OpenAI chat unavailable, using Gemini', res.status);
    } catch (err) {
      console.warn('[moveOpenAi] OpenAI chat failed, using Gemini', (err as Error)?.name);
    }
  }
  const { content } = await chatCompletion({ model: AI_MODEL_FLASH, max_tokens: opts.maxTokens, messages: opts.messages,
    ...(opts.json ? { response_format: { type: 'json_object' } } : {}) });
  return { content, provider: 'gemini' };
}

export type WebSource = { uri: string; title: string };

/** OpenAI web search. Returns null when unavailable so the caller can fall back to Gemini search. */
export async function openAiWebSearch(instructions: string, input: string, timeoutMs = 45000): Promise<{ text: string; sources: WebSource[] } | null> {
  const key = moveKey();
  if (!key) return null;
  try {
    const res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', signal: AbortSignal.timeout(timeoutMs),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MOVE_OPENAI_MODEL, reasoning: { effort: 'low' }, tools: [{ type: 'web_search' }], instructions, input }),
    });
    if (!res.ok) { console.warn('[moveOpenAi] OpenAI search unavailable', res.status); return null; }
    const body = await res.json();
    const parts = (Array.isArray(body?.output) ? body.output : []).filter((o: { type?: string }) => o?.type === 'message')
      .flatMap((m: { content?: unknown[] }) => (Array.isArray(m.content) ? m.content : [])) as Array<{ type?: string; text?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }>;
    const text = parts.filter(p => p.type === 'output_text').map(p => p.text ?? '').join('');
    const seen = new Set<string>();
    const sources = parts.flatMap(p => p.annotations ?? []).filter(a => a.type === 'url_citation' && typeof a.url === 'string' && /^https:\/\//i.test(a.url))
      .map(a => ({ uri: String(a.url).replace(/[?&]utm_source=openai$/, ''), title: String(a.title ?? '').slice(0, 120) }))
      .filter(s => !seen.has(s.uri) && seen.add(s.uri)).slice(0, 6);
    return text.trim() ? { text, sources } : null;
  } catch (err) {
    console.warn('[moveOpenAi] OpenAI search failed', (err as Error)?.name);
    return null;
  }
}
