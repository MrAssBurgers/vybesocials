import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { db } from './_shared/admin.js';

/** Post ids a like write touched (a moved like touches both). */
export function likedPostIds(before: { post_id?: unknown } | undefined, after: { post_id?: unknown } | undefined): string[] {
  const ids = [before?.post_id, after?.post_id].filter((id): id is string => typeof id === 'string' && !!id && !id.includes('/'));
  return [...new Set(ids)];
}

/**
 * Keeps posts.like_count true. Nothing updated it before, so feeds showed
 * "liked, 0" and undoing went to -1. Recounting (instead of +1/-1) is
 * idempotent under trigger retries and heals any post on its next like.
 */
export const syncPostLikeCount = onDocumentWritten(
  { document: 'likes/{likeId}', region: 'us-central1', memory: '256MiB', cpu: 0.083, maxInstances: 20 },
  async (event) => {
    const ids = likedPostIds(event.data?.before.data(), event.data?.after.data());
    await Promise.all(ids.map(async (postId) => {
      const post = db.collection('posts').doc(postId);
      const [snap, count] = await Promise.all([post.get(), db.collection('likes').where('post_id', '==', postId).count().get()]);
      if (!snap.exists) return;
      const likeCount = count.data().count;
      if (snap.get('like_count') === likeCount) return;
      await post.update({ like_count: likeCount });
    }));
  },
);
