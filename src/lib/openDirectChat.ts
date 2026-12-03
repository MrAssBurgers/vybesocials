import { createDmChat } from '@/lib/firebase/chats';

/** The 1:1 chat id the chat screen can create and repair on its own. */
export function deterministicDmId(myProfileId: string, otherProfileId: string): string | null {
  if (!myProfileId || !otherProfileId || myProfileId === otherProfileId) return null;
  if ([myProfileId, otherProfileId].some(id => id.includes('_') || id.includes('/'))) return null;
  return [myProfileId, otherProfileId].sort().join('_');
}

const accountChanged = (error: unknown) => (error as { code?: string } | null)?.code === 'account-changed'
  || /account changed/i.test(error instanceof Error ? error.message : '');

/**
 * Finds or creates the direct chat, but never leaves "Message" stuck: when discovery
 * fails or runs past the budget, it opens the deterministic chat id and the chat
 * screen finishes setup (it seeds the conversation and memberships itself).
 */
export async function openDirectChatId(otherProfileId: string, myProfileId: string | null | undefined, guard?: () => void, budgetMs = 4000): Promise<string> {
  const fallback = myProfileId ? deterministicDmId(myProfileId, otherProfileId) : null;
  const discovery = createDmChat(otherProfileId, guard);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const id = await Promise.race([
      discovery,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Opening the chat took too long. Please retry.'), { code: 'timeout' })), budgetMs); }),
    ]);
    if (typeof id === 'string' && id && !id.includes('/')) return id;
    throw new Error('The conversation could not be confirmed. Please retry.');
  } catch (error) {
    if (accountChanged(error)) throw error;
    // Let a slow discovery finish in the background without an unhandled rejection.
    discovery.catch(() => undefined);
    if (!fallback) throw error;
    console.warn('[DM] opening chat directly after slow or failed discovery', (error as { code?: string })?.code ?? (error as Error)?.message);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
