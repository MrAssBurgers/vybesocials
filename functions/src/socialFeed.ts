import { onCall } from 'firebase-functions/v2/https';
import { db, enforceRateLimit, rateLimit, requireAuth } from './_shared/admin.js';
import { closeFriendAuthorityId } from './_shared/profileAudienceAuthority.js';
import { normalizeSocialFeedInput, normalizeSocialPostPreviewsInput, readSocialFeedPage, readSocialPostPreviewsPage } from './_shared/socialFeedAuthority.js';
import { normalizeSocialPostListInput, readSocialPostListPage } from './_shared/socialPostListAuthority.js';

// Feed reads sit on every app open. The global 1/12 vCPU made cold starts and
// ranking take seconds on phones; a full CPU serves many reads per instance.
// Cloud Run requires cpu >= 1 for concurrency > 1. The cap keeps regional quota.
const readOptions = { region: 'us-central1' as const, timeoutSeconds: 60, memory: '512MiB' as const, cpu: 1, concurrency: 40, maxInstances: 20 };

export const readSocialPostList = onCall(readOptions, async request => {
  const uid = requireAuth(request);
  normalizeSocialPostListInput(request.data, uid);
  enforceRateLimit(await rateLimit(`social-post-list:${closeFriendAuthorityId(uid, 'read')}`, 120, 60));
  return readSocialPostListPage(db, uid, request.data);
});

export const readSocialPostPreviews = onCall(readOptions, async request => {
  const uid = requireAuth(request);
  normalizeSocialPostPreviewsInput(request.data, uid);
  enforceRateLimit(await rateLimit(`social-post-previews:${closeFriendAuthorityId(uid, 'read')}`, 30, 60));
  return readSocialPostPreviewsPage(db, uid, request.data);
});

export const readSocialFeed = onCall(readOptions, async request => {
  const uid = requireAuth(request);
  normalizeSocialFeedInput(request.data, uid);
  enforceRateLimit(await rateLimit(`social-feed:${closeFriendAuthorityId(uid, 'read')}`, 30, 60));
  return readSocialFeedPage(db, uid, request.data);
});
