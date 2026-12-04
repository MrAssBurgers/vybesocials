import { createDmChat } from '@/lib/firebase/chats';
import { findExistingDmBetweenProfiles, getConversationDoc } from '@/lib/dmMembershipRepair';
import { syncUserAuthIndex } from '@/lib/firebase/profileResolve';

/** The 1:1 chat id the chat screen can create and repair on its own. */
export function deterministicDmId(myProfileId: string, otherProfileId: string): string | null {
  if (!myProfileId || !otherProfileId || myProfileId === otherProfileId) return null;
  if ([myProfileId, otherProfileId].some(id => id.includes('_') || id.includes('/'))) return null;
  return [myProfileId, otherProfileId].sort().join('_');
}

const accountChanged = (error: unknown) => (error as { code?: string } | null)?.code === 'account-changed'
  || /account changed/i.test(error instanceof Error ? error.message : '');

/**
 * Read-only lookup of the chat a profile's "Message" button should open, run ahead
 * of the tap. Resolves the existing chat id (deterministic or legacy), or the
 * deterministic id when no chat exists yet: the chat screen seeds that one itself,
 * so nothing is written just for viewing a profile.
 */
export async function findDirectChatId(otherProfileId: string, myProfileId: string, authUid: string, guard?: () => void): Promise<string | null> {
  const fallback = deterministicDmId(myProfileId, otherProfileId);
  if (fallback && await getConversationDoc(fallback)) return fallback;
  guard?.();
  // Same precondition createDmChat has before it scans memberships, so a "none"
  // answer here is as trustworthy as the one the tap would have produced.
  await syncUserAuthIndex(authUid, myProfileId, guard);
  guard?.();
  return (await findExistingDmBetweenProfiles(myProfileId, otherProfileId)) ?? fallback;
}

/**
 * Finds or creates the direct chat, but never leaves "Message" stuck: when discovery
 * fails or runs past the budget, it opens the deterministic chat id and the chat
 * screen finishes setup (it seeds the conversation and memberships itself). When the
 * deterministic chat already exists it is opened as soon as one read confirms it,
 * while discovery finishes the membership repair in the background.
 */
export async function openDirectChatId(otherProfileId: string, myProfileId: string | null | undefined, guard?: () => void, budgetMs = 2500): Promise<string> {
  const fallback = myProfileId ? deterministicDmId(myProfileId, otherProfileId) : null;
  const discovery = createDmChat(otherProfileId, guard);
  const never = new Promise<never>(() => {});
  const quick: Promise<string> = fallback
    ? getConversationDoc(fallback).then(doc => (doc ? fallback : never), () => never)
    : never;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const id = await Promise.race([
      discovery,
      quick,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Opening the chat took too long. Please retry.'), { code: 'timeout' })), budgetMs); }),
    ]);
    guard?.();
    if (typeof id === 'string' && id && !id.includes('/')) return id;
    throw new Error('The conversation could not be confirmed. Please retry.');
  } catch (error) {
    if (accountChanged(error)) throw error;
    if (!fallback) throw error;
    console.warn('[DM] opening chat directly after slow or failed discovery', (error as { code?: string })?.code ?? (error as Error)?.message);
    return fallback;
  } finally {
    clearTimeout(timer);
    // Let a slow discovery finish in the background without an unhandled rejection.
    discovery.catch(() => undefined);
  }
}
