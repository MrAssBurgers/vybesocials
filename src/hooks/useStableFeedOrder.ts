import { useMemo } from 'react';

type Frozen = { ids: string[]; savedAt: number };
// Module scope so the order survives leaving Home for another tab and coming back.
const frozenOrders = new Map<string, Frozen>();
const MAX_AGE_MS = 30 * 60_000;

/** Forget a feed's held order so the next data (a pull to refresh) shows fresh. */
export function releaseFeedOrder(key: string) {
  frozenOrders.delete(key);
}

/**
 * Keeps a feed visually still between pulls, like X: background reads (lease
 * renewals, returning to Home) update the posts already on screen and drop ones
 * that are no longer allowed, but never add posts above or reorder them. Posts
 * after the last one shown (infinite scroll) still append at the bottom.
 */
export function stableFeedOrder<T extends { id: string }>(key: string, posts: T[], now = Date.now()): T[] {
  if (!posts.length) return posts;
  const held = frozenOrders.get(key);
  const byId = new Map(posts.map(post => [post.id, post]));
  if (!held || now - held.savedAt > MAX_AGE_MS || !held.ids.some(id => byId.has(id))) {
    frozenOrders.set(key, { ids: posts.map(post => post.id), savedAt: now });
    return posts;
  }
  const kept = held.ids.filter(id => byId.has(id));
  const keptSet = new Set(kept);
  // Only posts that arrive after the last held post still present are "more" (pagination).
  const lastIndex = posts.reduce((last, post, index) => (keptSet.has(post.id) ? index : last), -1);
  const appended = posts.slice(lastIndex + 1).filter(post => !keptSet.has(post.id));
  const ids = [...kept, ...appended.map(post => post.id)];
  frozenOrders.set(key, { ids, savedAt: held.savedAt });
  return ids.map(id => byId.get(id)!);
}

/** `version` changes after a pull to refresh so the released order is rebuilt from fresh posts. */
export function useStableFeedOrder<T extends { id: string }>(key: string, posts: T[], version = 0): T[] {
   
  return useMemo(() => stableFeedOrder(key, posts), [key, posts, version]);
}
