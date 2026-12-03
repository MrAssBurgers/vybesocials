import { onCall } from 'firebase-functions/v2/https';
import { db, enforceRateLimit, rateLimit, requireAuth } from './_shared/admin.js';
import { closeFriendAuthorityId } from './_shared/profileAudienceAuthority.js';
import { readPostCommentsPage, readPostCommentCountsPage, readCommentContextPage, runManagePostComment } from './_shared/commentAuthority.js';
// Comments open from every post. The global 1/12 vCPU made each read and post take
// seconds; a full CPU serves many requests per instance (Cloud Run needs cpu >= 1
// for concurrency > 1). The instance cap keeps regional quota.
const options = { region: 'us-central1' as const, timeoutSeconds: 60, memory: '512MiB' as const, cpu: 1, concurrency: 40, maxInstances: 20 };
const callable = (name: string, run: (database: typeof db, uid: string, data: unknown) => Promise<unknown>, limit = 90) => onCall(options, async request => {
  const uid = requireAuth(request);
  enforceRateLimit(await rateLimit(`comments:${name}:${closeFriendAuthorityId(uid, name)}`, limit, 60));
  return run(db, uid, request.data);
});
export const readPostComments = callable('read', readPostCommentsPage);
export const readPostCommentCounts = callable('counts', readPostCommentCountsPage);
export const readCommentContext = callable('context', readCommentContextPage);
export const managePostComment = callable('change', runManagePostComment, 60);
