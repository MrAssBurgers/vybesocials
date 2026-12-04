import { onSchedule } from 'firebase-functions/v2/scheduler';

/**
 * Owner decision (December 3, 2026): keep the hot social readers awake instead of paying
 * for minInstances. Cloud Run shuts an idle instance down after ~15 minutes, and the next
 * comment or feed open waited ~3 s for a cold start. A signed-out ping every 5 minutes boots
 * (or keeps) one instance; each function checks auth first, so the ping reads no data and calls no AI.
 * One warm instance serves up to 40 people at once (concurrency 40).
 */
// gymBroCoach added December 3, 2026 (owner decision): a cold coach made the first web lookup take ~28 s.
// resolveProfileVisibility and getFriendshipState added December 4, 2026: every profile open
// waits on both, one after the other, so a cold pair made opening a profile lag by seconds.
export const warmedReaders = ['readPostComments', 'readPostCommentCounts', 'readSocialFeed', 'readSocialPostList', 'gymBroCoach',
  'resolveProfileVisibility', 'getFriendshipState'] as const;

export function readerUrl(project: string, name: string) {
  return `https://us-central1-${project}.cloudfunctions.net/${name}`;
}

/** Pings each reader once. Never throws: a failed ping only means the next real open is cold. */
export async function pingReaders(project: string, send: typeof fetch = fetch) {
  return Promise.all(warmedReaders.map(async name => {
    try {
      const res = await send(readerUrl(project, name), {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Vybe-Warmup': '1' },
        body: JSON.stringify({ data: null }), signal: AbortSignal.timeout(20000),
      });
      return { name, status: res.status };
    } catch (err) {
      return { name, status: 0, error: (err as Error)?.name ?? 'Error' };
    }
  }));
}

export const warmSocialReaders = onSchedule({ schedule: 'every 5 minutes', region: 'us-central1', timeoutSeconds: 60, retryCount: 0 }, async () => {
  const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'vybe-daaab';
  const results = await pingReaders(project);
  // Signed-out pings answer 401 (unauthenticated): that still means the instance is up.
  const down = results.filter(r => r.status === 0 || r.status >= 500);
  if (down.length) console.warn('[warmSocialReaders] some readers did not answer', down);
});
