import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ authReady: true, user: { id: 'u1' }, profile: { id: 'p1' } }) }));
vi.mock('@/lib/postReactions', () => ({ patchReactionInFeedCaches: vi.fn(), savePostReaction: vi.fn(async () => {}), removePostReaction: vi.fn(async () => {}), notifyPostLike: vi.fn() }));
vi.mock('@/lib/challengeProgressClient', () => ({ recordChallengeActivity: vi.fn() }));
vi.mock('@/lib/bugReportClient', () => ({ reportAppCrash: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
import { usePostReaction } from './usePostReaction';

const client = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

describe('post reaction count', () => {
  it('never shows a liked post at 0 or an unliked post below 0', async () => {
    // A feed read that carries an old total: liked by me, count 0.
    const { result } = renderHook(() => usePostReaction({ id: 'post', is_liked: true, like_count: 0, reaction_type: 'wow', author: { id: 'a' } }), { wrapper });
    expect(result.current.likeCount).toBe(1);
    await act(async () => { await result.current.handleReaction(null); });
    expect(result.current.isLiked).toBe(false);
    expect(result.current.likeCount).toBe(0);
    await act(async () => { await result.current.handleReaction('like'); });
    expect(result.current.likeCount).toBe(1);
  });
});
