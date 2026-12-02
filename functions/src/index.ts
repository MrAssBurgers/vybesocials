/**
 * VYBE Cloud Functions — Phase 5 entry point.
 *
 * Real implementations live in domain modules (ai, auth, push, realtime,
 * social). Functions still pending a full port are exported from ./stubs.js
 * with a `not_yet_ported` response so the client never hits "function not
 * found" during cutover.
 *
 * Function NAMES match the previous Supabase edge function names so client
 * call sites (`functions.invoke('ai-chat', ...)` etc.) only need their
 * transport swapped to `httpsCallable(functions, 'aiChat')` in Phase 6 —
 * names are exported in camelCase to match Firebase conventions, plus the
 * `setAdminClaim` administration helper.
 */
import { setGlobalOptions } from 'firebase-functions/v2';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { db, auth, requireAdmin } from './_shared/admin.js';

// Gen2 defaults to 1 CPU each; mass deploys blow Cloud Run regional CPU quota.
// Fractional CPU requires concurrency: 1. Do NOT set global memory — functions
// with >512MiB need >=0.5 CPU and must set that themselves.
setGlobalOptions({
  region: 'us-central1',
  cpu: 0.083,
  concurrency: 1,
});

export * from './vybeCheck.js';
export * from './ai.js';
export * from './aiExtras.js';
export * from './aiKeys.js';
export * from './aiDetectText.js';
export * from './auth.js';
export * from './phoneVerification.js';
export { readMusicCatalog } from './musicCatalog.js';
export { readPostComments, readPostCommentCounts, readCommentContext, managePostComment } from './comments.js';
export { uploadSound, readSoundLibrary } from './soundUpload.js';
export * from './briefs.js';
export * from './email.js';
export * from './reportNotify.js';
export * from './passkeys.js';
export * from './push.js';
export * from './pushTriggers.js';
export * from './purgeExpired.js';
export * from './realtime.js';
export * from './social.js';
export * from './dmSend.js';
export * from './calls.js';
export * from './spotify.js';
export * from './stripe.js';
export * from './stubs.js';
export * from './vybemap.js';
export * from './parental.js';
export * from './mcp.js';
export * from './scheduledMessages.js';
export * from './messageViews.js';
export * from './transcribeVoice.js';
export * from './captureEvents.js';
export * from './gameIntegration.js';
export * from './gamePartnerAuth.js';
export { gamePartnerApi } from './gamePartnerApi.js';
export * from './challenges.js';
export { moveWorkoutReward } from './moveRewards.js';
export { moveFitness } from './moveScores.js';
export { gymBroSession } from './gymBro.js';
export { gymBroCoach } from './gymBroCoach.js';
export * from './challengeProgress.js';
export * from './relationshipEngine.js';
export * from './vybeScore.js';
export * from './friendProfile.js';
export * from './locationSharing.js';
export * from './dmInboxProjection.js';
export * from './contactMatch.js';
export * from './purgeUnsavedOnLeave.js';
export * from './profilePrivacy.js';
export * from './premiumGifts.js';
export * from './community.js';
export { communityAttachment, communityAttachmentBytes } from './communityAttachment.js';
export * from './badgeAuthority.js';
export * from './tokenMarketplace.js';
export * from './reportModeration.js';
export { publishStory, listVisibleStories, manageCloseFriends } from './storyPublish.js';
export { readSocialFeed, readSocialPostPreviews, readSocialPostList } from './socialFeed.js';
export { manageSavedSounds } from './soundSaved.js';
export { manageSignInPreferences } from './securitySettings.js';
export { manageNotificationPreferences } from './notificationPreferences.js';
export { manageFollow } from './follow.js';


/**
 * Promote a user to admin via custom claim. Bootstrap the first admin
 * manually in Firebase Console → Authentication → User → Custom Claims:
 * `{ "admin": true }`. After that, this callable can manage further admins.
 */
export const setAdminClaim = onCall(async (request) => {
  await requireAdmin(request);
  const { userId, admin: makeAdmin } = (request.data || {}) as { userId?: string; admin?: boolean };
  if (!userId) throw new HttpsError('invalid-argument', 'userId required');
  const user = await auth.getUser(userId);
  await auth.setCustomUserClaims(userId, { ...(user.customClaims || {}), admin: !!makeAdmin });
  await db.collection('user_roles').doc(`${userId}_admin`).set({
    user_id: userId, role: 'admin', enabled: !!makeAdmin, updated_at: new Date().toISOString(),
  }, { merge: true });
  return { ok: true };
});

export { managePostLocalArea } from './postLocalArea.js';
export { managePost } from './postPublication.js';
export { recordPostView } from './postViews.js';
export { publishMiniApp } from './miniAppPublish.js';
export { saveMiniAppDraft, deleteMiniAppDraft } from './miniAppDrafts.js';
export { listMiniApps } from './miniAppList.js';
export { clearDnaAdaptationData } from './dnaAdaptation.js';

export { getFriendsNotes, manageUserNote } from './userNotes.js';
export { manageSharedTheme, generateThemeCode, useThemeCode } from './sharedThemes.js';
export { manageLoginStreak } from './loginStreak.js';
export { manageMapSocial } from './mapSocial.js';
export { manageMapSquad } from './mapSquads.js';
export { manageMapWave } from './mapWaves.js';
export { manageMapPin } from './mapPins.js';

export { manageSpaces, processSpaceAudioEffect } from './spaces.js';
export { findRouletteMatch } from './roulette.js';
