import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import type { ReactionType } from '@/lib/reactions';
import {
  patchReactionInFeedCaches,
  removePostReaction,
  savePostReaction,
  notifyPostLike,
} from '@/lib/postReactions';
import { recordChallengeActivity } from '@/lib/challengeProgressClient';
import { toast } from 'sonner';
import { reportAppCrash } from '@/lib/bugReportClient';

interface PostReactionSource {
  id: string;
  is_liked: boolean;
  like_count: number;
  reaction_type?: string | null;
  author: { id: string };
}

export function usePostReaction(post: PostReactionSource) {
  const { profile, user, authReady } = useAuth();
  const queryClient = useQueryClient();
  const [isLiked, setIsLiked] = useState(post.is_liked);
  const [currentReaction, setCurrentReaction] = useState<ReactionType | null>(
    post.is_liked ? ((post.reaction_type as ReactionType) || 'like') : null,
  );
  const [likeCount, setLikeCount] = useState(post.like_count);

  useEffect(() => {
    setIsLiked(post.is_liked);
    setCurrentReaction(
      post.is_liked ? ((post.reaction_type as ReactionType) || 'like') : null,
    );
    setLikeCount(post.like_count);
  }, [post.id, post.is_liked, post.reaction_type, post.like_count]);

  const handleReaction = useCallback(
    async (reactionType: ReactionType | null) => {
      if (!authReady || !user?.id || !profile?.id || !post.id) return;

      const wasLiked = currentReaction !== null;
      const newIsLiked = reactionType !== null;
      const prevReaction = currentReaction;
      const prevIsLiked = isLiked;
      const prevLikeCount = likeCount;

      setCurrentReaction(reactionType);
      setIsLiked(newIsLiked);
      setLikeCount((prev) => {
        if (wasLiked && !newIsLiked) return Math.max(0, prev - 1);
        if (!wasLiked && newIsLiked) return prev + 1;
        return prev;
      });
      patchReactionInFeedCaches(queryClient, post.id, reactionType);

      try {
        if (newIsLiked && reactionType) {
          await savePostReaction({
            userId: profile.id,
            authUid: user?.id,
            postId: post.id,
            reactionType,
          });

          if (!wasLiked && post.author.id && post.author.id !== profile.id) {
            void notifyPostLike({
              recipientId: post.author.id,
              actorId: profile.id,
              postId: post.id,
            });
          }
          recordChallengeActivity(profile.id, 'react');
        } else {
          await removePostReaction(profile.id, post.id, user?.id);
        }
        queryClient.invalidateQueries({ queryKey: ['post-top-reactions', post.id] });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error || '');
        // Auth race / unsigned preview — soft-log; toast only for real failures after auth ready.
        if (/insufficient permissions|permission-denied|Missing or insufficient/i.test(msg)) {
          console.warn('[usePostReaction] permission skipped (auth race?):', msg);
        } else {
          console.error('[usePostReaction] failed:', error);
        }
        void reportAppCrash({
          error,
          source: 'post_reaction',
          reason: 'Could not save or change a reaction',
        });
        setCurrentReaction(prevReaction);
        setIsLiked(prevIsLiked);
        setLikeCount(prevLikeCount);
        patchReactionInFeedCaches(queryClient, post.id, prevReaction);
        toast.error("Couldn't save reaction — try again");
      }
    },
    [
      authReady,
      profile?.id,
      user?.id,
      currentReaction,
      isLiked,
      likeCount,
      post.id,
      post.author.id,
      queryClient,
    ],
  );

  return {
    isLiked,
    currentReaction,
    // A liked post always counts the viewer's own like, and counts never go negative,
    // even when a feed read carries an older total.
    likeCount: Math.max(likeCount || 0, isLiked ? 1 : 0),
    setLikeCount,
    handleReaction,
  };
}
