import type { Firestore, Transaction, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { createHash } from 'node:crypto';
import { assertTokenActor, tokenAuthorityId, validatedTokenBoostMultiplier } from './tokenCreditAuthority.js';
import { resolveIdentity } from './profileAudienceAuthority.js';
import { validPostPublication } from './postPublicationProof.js';
import { tokenAccountTransaction, type TokenAccountContext } from './tokenAccountAdmission.js';
import { assertTokenLedgerRecord, tokenLedgerRecordStamp } from './tokenLedgerOwnership.js';

type Row = Record<string, unknown>;
export type ChallengeActor = { authUid: string; profileId: string; account?: TokenAccountContext };
const MAX_ACTIVITY = 200;
const MAX_REWARD_XP = 100_000;
const AUTHORITY = '_challenge_reward_authority';
const aliases = ({ authUid, profileId }: ChallengeActor) => [...new Set([authUid, profileId])];
const review = () => new HttpsError('failed-precondition', 'This reward needs reconciliation. Please contact support.');
/** The challenge period is over and the activity did not meet it (or the challenge can no longer be found). */
export const ENDED_MESSAGE = 'This challenge ended before it was finished, so there is no reward to claim.';
const ended = () => new HttpsError('failed-precondition', ENDED_MESSAGE, { reason: 'challenge_ended' });

/** Rotation used to delete yesterday's challenges. Their ids keep the period and template, so the
 * definition can be rebuilt from the template and the activity checked against that period. */
async function archivedChallenge(tx: Transaction, db: Firestore, challengeId: string): Promise<Row | null> {
  const match = /^(daily|weekly)_(\d{4}-\d{2}-\d{2})_(.+)$/.exec(challengeId);
  if (!match || match[3].includes('/')) return null;
  const template = (await tx.get(db.collection('challenge_templates').doc(match[3]))).data();
  if (!template || template.type !== match[1]) return null;
  return { type: match[1], requirement_type: template.requirement_type, requirement_count: template.requirement_count ?? 1,
    reward_xp: template.reward_xp ?? (match[1] === 'daily' ? 25 : 75), reward_badge_id: template.reward_badge_id ?? null,
    active_date: match[1] === 'daily' ? match[2] : null, active_week_start: match[1] === 'weekly' ? match[2] : null };
}

export const rewardAuthorityId = (authUid: string, challengeId: string) => createHash('sha256').update(JSON.stringify([authUid, challengeId])).digest('hex');

export function rewardDocumentId(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 512 || value.includes('/')) {
    throw new HttpsError('invalid-argument', 'Invalid reward or challenge ID');
  }
  return value;
}

function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw review();
  return value;
}

function day(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw review();
  const ms = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) throw review();
  return ms;
}

function calendarDay(value: unknown): string | null {
  if (value && typeof value === 'object' && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    const iso = (value as { toDate: () => Date }).toDate().toISOString();
    return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  return null;
}

const REQUIREMENTS = ['post', 'clip', 'story', 'comment', 'like', 'react', 'follow', 'message', 'snap_sent', 'new_conversation', 'daily_login', 'login', 'bookmark', 'invite', 'complete_profile', 'music_share'];

function definition(id: string, row: Row, nowMs: number) {
  const requirement = String(row.requirement_type || '');
  if (!REQUIREMENTS.includes(requirement)) throw review();
  const required = integer(row.requirement_count, 1, MAX_ACTIVITY);
  const xp = integer(row.reward_xp, 0, MAX_REWARD_XP);
  const badge = row.reward_badge_id == null ? null : rewardDocumentId(row.reward_badge_id);
  let start = 0;
  let end = nowMs + 1;
  if (row.type === 'daily' || row.type === 'weekly') {
    const fromId = /^(daily|weekly)_(\d{4}-\d{2}-\d{2})_/.exec(id);
    const raw = calendarDay(row.type === 'daily' ? row.active_date : row.active_week_start)
      || (fromId && fromId[1] === row.type ? fromId[2] : null);
    // An undated row has no period to prove. It stays incomplete instead of
    // blocking every other reward with a reconciliation error.
    if (!raw) { start = 0; end = 0; }
    else {
      start = day(raw);
      end = start + (row.type === 'daily' ? 1 : 7) * 86_400_000;
    }
  } else if (row.type !== 'achievement') throw review();
  if (!(start === 0 && end === 0) && row.ends_at != null) {
    const expires = Date.parse(String(row.ends_at));
    if (!Number.isFinite(expires)) throw review();
    end = Math.min(end, expires);
  }
  if (!(start === 0 && end === 0) && (start >= end || start > nowMs)) throw review();
  return { id, requirement, required, xp, badge, start, end };
}

// Firestore's createTime is server metadata. Editing an old row's created_at
// cannot move it into a new challenge period. Counters never prove activity.
function createdInWindow(doc: QueryDocumentSnapshot, start: number, end: number, now: number): boolean {
  const created = doc.createTime.toMillis();
  return created >= start && created < end && created <= now;
}

async function activityCount(tx: Transaction, db: Firestore, actor: ChallengeActor, challenge: ReturnType<typeof definition>, now: number): Promise<number> {
  const kind = challenge.requirement;
  if (kind === 'login' || kind === 'daily_login') {
    // This authenticated server request proves today's login, not editable
    // login_streak counters. Old login periods require operator reconciliation.
    return now >= challenge.start && now < challenge.end ? 1 : 0;
  }
  if (kind === 'complete_profile') {
    const profile = (await tx.get(db.collection('profiles').doc(actor.profileId))).data();
    const username = typeof profile?.username === 'string' ? profile.username.trim() : '';
    const display = typeof profile?.display_name === 'string' ? profile.display_name.trim() : '';
    const avatar = typeof profile?.avatar_url === 'string' && profile.avatar_url.startsWith('https://');
    const ready = !!profile && aliases(actor).includes(String(profile.user_id)) && profile.onboarding_completed === true
      && username.length >= 2 && !username.startsWith('user_') && (display.length > 0 || avatar);
    return ready && now >= challenge.start && now < challenge.end ? 1 : 0;
  }
  const source = kind === 'story' ? ['stories', 'author_id']
    : kind === 'post' || kind === 'clip' || kind === 'music_share' ? ['posts', 'author_id']
      : kind === 'comment' ? ['comments', 'user_id']
        : kind === 'like' || kind === 'react' ? ['post_reactions', 'user_id']
          : kind === 'bookmark' ? ['bookmarks', 'user_id']
            : kind === 'follow' ? ['follows', 'follower_id']
              : kind === 'new_conversation' ? ['conversations', 'created_by']
                : kind === 'invite' ? null
                  : ['messages', 'sender_id'];
  const ownerIds = aliases(actor);
  const inviteDocs = kind === 'invite' ? (await tx.get(db.collection('invites').where('inviter_id', 'in', ownerIds).limit(20))).docs : [];
  const redemptionDocs = kind === 'invite' ? (await Promise.all(inviteDocs.filter(invite => ownerIds.includes(String(invite.data().inviter_id))).map(invite => tx.get(db.collection('invite_redemptions').where('invite_id', '==', invite.id).limit(MAX_ACTIVITY))))).flatMap(result => result.docs) : [];
  const snapshot = kind === 'invite' ? { docs: redemptionDocs } : await tx.get(db.collection(source![0])
    .where(source![1], 'in', ownerIds)
    .where('created_at', '>=', new Date(challenge.start).toISOString())
    .limit(MAX_ACTIVITY));
  const unique = new Set<string>();
  const publicationOwner = kind === 'post' || kind === 'clip' || kind === 'music_share' ? await resolveIdentity(db, tx, actor.authUid) : null;
  const profileCache = new Map<string, Promise<boolean>>();
  const postCache = new Map<string, Promise<boolean>>();
  const liveRow = (row: Row) => !row.deleted_at && row.is_deleted !== true && row.status !== 'draft';
  const targetProfileExists = (id: string): Promise<boolean> => {
    if (!id || id.length > 512 || id.includes('/') || ownerIds.includes(id)) return Promise.resolve(false);
    let result = profileCache.get(id);
    if (!result) {
      result = (async () => {
        const [direct, byUid] = await Promise.all([
          tx.get(db.collection('profiles').doc(id)), tx.get(db.collection('profiles').where('user_id', '==', id).limit(2)),
        ]);
        if (byUid.size > 1 || (direct.exists && byUid.size && direct.id !== byUid.docs[0].id)) return false;
        const profile = direct.exists ? direct : byUid.docs[0];
        const data = profile?.data();
        return !!data && typeof data.user_id === 'string' && !!data.user_id && !ownerIds.includes(data.user_id) && liveRow(data);
      })();
      profileCache.set(id, result);
    }
    return result;
  };
  const targetPostExists = (id: string): Promise<boolean> => {
    if (!id || id.length > 512 || id.includes('/')) return Promise.resolve(false);
    let result = postCache.get(id);
    if (!result) {
      result = (async () => {
        const target = (await tx.get(db.collection('posts').doc(id))).data();
        if (!target || !liveRow(target) || typeof target.author_id !== 'string' || !await targetProfileExists(target.author_id)) return false;
        const owner = await resolveIdentity(db, tx, target.author_id), proof = (await tx.get(db.collection('_post_publications').doc(id))).data();
        return !!owner && validPostPublication(target, proof, owner, id);
      })();
      postCache.set(id, result);
    }
    return result;
  };
  for (const doc of snapshot.docs) {
    const row = doc.data();
    const ownerField = kind === 'invite' ? 'redeemer_id' : source![1];
    if (kind !== 'invite' && !ownerIds.includes(String(row[ownerField]))) continue;
    if (!createdInWindow(doc, Math.max(challenge.start, actor.account?.createdAtMs ?? 0), challenge.end, now)) continue;
    if (row.deleted_at || row.is_deleted === true || row.status === 'draft') continue;
    if (kind === 'post' || kind === 'clip' || kind === 'music_share') {
      const proof = (await tx.get(db.collection('_post_publications').doc(doc.id))).data();
      if (!publicationOwner || publicationOwner.profileId !== actor.profileId || !validPostPublication(row, proof, publicationOwner, doc.id)) continue;
    }
    if (kind === 'music_share') {
      const caption = String(row.caption || '');
      const tags = Array.isArray(row.tags) ? row.tags.map(tag => String(tag)) : [];
      if (!/#music\b/i.test(caption) && !tags.includes('music')) continue;
    }
    const postType = String(row.post_type || row.type || row.media_type || 'post');
    if (kind === 'clip' && !['short', 'video', 'clip'].includes(postType)) continue;
    if (kind === 'post' && ['short', 'video', 'clip', 'story'].includes(postType)) continue;
    // Same snap rule as the DM relationship engine: photo/video snaps, not text.
    if (kind === 'snap_sent' && !isSnapMessage(row)) continue;
    // Repeated reactions/follows on the same target count once, even when a
    // legacy client was able to create duplicate rows with arbitrary IDs.
    const target = kind === 'follow' ? row.following_id
      : kind === 'like' || kind === 'react' || kind === 'bookmark' || kind === 'comment' ? row.post_id
        : kind === 'invite' ? row.redeemer_id : doc.id;
    if (kind === 'follow' && (typeof target !== 'string' || !await targetProfileExists(target))) continue;
    if (kind === 'invite' && (typeof target !== 'string' || !await targetProfileExists(target))) continue;
    if ((kind === 'like' || kind === 'react' || kind === 'comment' || kind === 'bookmark') && (typeof row.post_id !== 'string' || !await targetPostExists(row.post_id))) continue;
    if (typeof target === 'string' && target && !ownerIds.includes(target)) unique.add(target);
    if (unique.size >= challenge.required) break;
  }
  return Math.min(unique.size, challenge.required);
}

export function isSnapMessage(row: Row): boolean {
  const type = String(row.message_type || '').toLowerCase();
  if (type === 'vybe' || type === 'snap') return true;
  return (type === 'image' || type === 'video' || type === 'media') && row.media_type !== 'text' && typeof row.media_url === 'string' && !!row.media_url;
}

function validateAuthority(row: Row, actor: ChallengeActor, challengeId: string) {
  assertTokenLedgerRecord(row, actor);
  if (row.auth_uid !== actor.authUid || row.profile_id !== actor.profileId || row.challenge_id !== challengeId || row.version !== 1) throw review();
  integer(row.xp_amount, 0, MAX_REWARD_XP);
  integer(row.requirement_count, 1, MAX_ACTIVITY);
  if (row.badge_id != null) rewardDocumentId(row.badge_id);
  if (typeof row.is_claimed !== 'boolean') throw review();
  if (row.awarded_xp != null && (integer(row.awarded_xp, 0, MAX_REWARD_XP * 2) !== Number(row.xp_amount) * Number(row.xp_multiplier)
    || ![1, 2].includes(Number(row.xp_multiplier)) || row.is_claimed !== true)) throw review();
  if (row.awarded_badge_id != null && (rewardDocumentId(row.awarded_badge_id) !== row.badge_id || row.is_claimed !== true)) throw review();
}

function badgeSuppressed(proof: Row | undefined, actor: ChallengeActor, badgeId: unknown, nowMs: number): boolean {
  if (!proof) return false;
  if (proof.active === true) assertTokenLedgerRecord(proof, actor);
  const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
  if (proof.schema_version !== 1 || proof.source !== 'staff' || proof.user_id !== actor.authUid || proof.profile_id !== actor.profileId
    || proof.badge_id !== badgeId || typeof proof.issued_by !== 'string' || !proof.issued_by || !date(proof.issued_at)
    || typeof proof.active !== 'boolean' || !(proof.expires_at === null || date(proof.expires_at))
    || (proof.active ? proof.revoked_at !== null || typeof proof.grant_id !== 'string' || !proof.grant_id : !date(proof.revoked_at))) throw review();
  return !proof.active || (typeof proof.expires_at === 'string' && Date.parse(proof.expires_at) <= nowMs);
}

export interface ProgressChange {
  challenge_id: string;
  previous_count: number;
  current_count: number;
  is_completed: boolean;
  newly_completed: boolean;
  /** The challenge period is over (so an incomplete challenge can never complete). */
  ended?: boolean;
}

/** Issue proof and its public UI mirrors in one transaction. Never reuse an
 * old client-written counter or claimed amount as evidence of completion. */
export async function reconcileChallenge(db: Firestore, actor: ChallengeActor, challengeId: string, nowMs = Date.now()): Promise<ProgressChange> {
  rewardDocumentId(challengeId);
  const id = `${actor.authUid}_${challengeId}`;
  const now = new Date(nowMs).toISOString();
  const grantRef = db.collection(AUTHORITY).doc(rewardAuthorityId(actor.authUid, challengeId));
  const progressRef = db.collection('challenge_progress').doc(`${actor.profileId}_${challengeId}`);
  const rewardRef = db.collection('challenge_rewards').doc(id);
  return tokenAccountTransaction(db, actor, async tx => {
    await assertTokenActor(tx, db, actor);
    const [grantSnap, progressSnap, challengeSnap, rewardSnap] = await Promise.all([
      tx.get(grantRef), tx.get(progressRef), tx.get(db.collection('challenges').doc(challengeId)), tx.get(rewardRef),
    ]);
    const previous = progressSnap.data();
    if (previous && (!aliases(actor).includes(String(previous.user_id)) || previous.challenge_id !== challengeId)) throw review();
    const previousCount = typeof previous?.current_count === 'number' && Number.isFinite(previous.current_count) ? previous.current_count : 0;
    const existingGrant = grantSnap.data();
    if (existingGrant) {
      validateAuthority(existingGrant, actor, challengeId);
      return { challenge_id: challengeId, previous_count: previousCount, current_count: Number(existingGrant.requirement_count), is_completed: true, newly_completed: false };
    }
    const challengeRow = challengeSnap.exists ? challengeSnap.data()! : await archivedChallenge(tx, db, challengeId);
    if (!challengeRow) throw ended();
    const challenge = definition(challengeId, challengeRow, nowMs);
    const legacy = await tx.get(db.collection('challenge_rewards')
      .where('user_id', 'in', aliases(actor)).where('challenge_id', '==', challengeId).limit(10));
    if (legacy.size >= 10) throw review();
    if (rewardSnap.exists && (!aliases(actor).includes(String(rewardSnap.data()?.user_id)) || rewardSnap.data()?.challenge_id !== challengeId)) throw review();
    const previouslyClaimed = legacy.docs.some(doc => doc.data().is_claimed === true);
    const count = await activityCount(tx, db, actor, challenge, nowMs);
    const complete = previouslyClaimed || count >= challenge.required;
    // A claimed legacy receipt suppresses another award; it does not certify
    // or rewrite the account's historic XP. Existing balances remain intact.
    if (complete) {
      tx.create(grantRef, {
        ...tokenLedgerRecordStamp(actor),
        version: 1, auth_uid: actor.authUid, profile_id: actor.profileId, challenge_id: challengeId,
        requirement_count: challenge.required, xp_amount: challenge.xp, badge_id: challenge.badge,
        is_claimed: previouslyClaimed, legacy_claimed: previouslyClaimed,
        earned_at: now, claimed_at: previouslyClaimed ? now : null,
      });
      tx.set(rewardRef, {
        id, user_id: actor.authUid, challenge_id: challengeId,
        xp_amount: challenge.xp, badge_id: challenge.badge,
        is_claimed: previouslyClaimed, claimed_at: previouslyClaimed ? now : null,
        created_at: typeof rewardSnap.data()?.created_at === 'string' ? rewardSnap.data()!.created_at : now,
      });
    }
    tx.set(progressRef, {
      id: progressRef.id, user_id: actor.profileId, challenge_id: challengeId,
      current_count: complete ? challenge.required : count, is_completed: complete,
      completed_at: complete ? now : null, created_at: previous?.created_at || now, updated_at: now,
    });
    return { challenge_id: challengeId, previous_count: previousCount,
      current_count: complete ? challenge.required : count, is_completed: complete,
      newly_completed: complete && !previouslyClaimed, ended: challenge.end > 0 && challenge.end <= nowMs };
  });
}

/** Atomic consume/credit/badge grant. Existing historical XP is preserved; a
 * malformed, ambiguous, or squatted level row fails for operator review. */
export async function consumeChallengeReward(db: Firestore, actor: ChallengeActor, rewardId: string, nowMs = Date.now()) {
  rewardDocumentId(rewardId);
  const rewardRef = db.collection('challenge_rewards').doc(rewardId);
  const initial = await rewardRef.get();
  if (!initial.exists) throw new HttpsError('not-found', 'Reward not found');
  const requested = initial.data()!;
  if (!aliases(actor).includes(String(requested.user_id))) throw new HttpsError('permission-denied', 'Not your reward');
  const challengeId = rewardDocumentId(requested.challenge_id);
  const id = `${actor.authUid}_${challengeId}`;
  const grantRef = db.collection(AUTHORITY).doc(rewardAuthorityId(actor.authUid, challengeId));
  // A legacy consumed receipt must not be revived, including when its old
  // challenge has already been deleted. No new credit is authorized here.
  if (requested.is_claimed === true && !(await grantRef.get()).exists) {
    return tokenAccountTransaction(db, actor, async tx => {
      await assertTokenActor(tx, db, actor);
      const [currentReceipt, currentGrant] = await Promise.all([tx.get(rewardRef), tx.get(grantRef)]);
      const row = currentReceipt.data();
      if (!row || !aliases(actor).includes(String(row.user_id)) || row.challenge_id !== challengeId || row.is_claimed !== true || currentGrant.exists) throw new HttpsError('aborted', 'Reward changed. Please retry.');
      return { success: true, challenge_id: challengeId, xp_gained: 0, already_claimed: true };
    });
  }
  const now = new Date(nowMs).toISOString();
  // A reward row for a challenge that ended unfinished (or no longer exists) can never be claimed.
  // Mark the UI mirror so the app stops offering it; no XP or proof changes.
  const retire = async () => { try { await rewardRef.update({ expired_at: now }); } catch { /* the error still reaches the app */ } return ended(); };
  let change: ProgressChange;
  try { change = await reconcileChallenge(db, actor, challengeId, nowMs); }
  catch (error) { if (error instanceof HttpsError && (error.details as { reason?: string } | undefined)?.reason === 'challenge_ended') throw await retire(); throw error; }
  if (!change.is_completed) {
    if (change.ended) throw await retire();
    throw new HttpsError('failed-precondition', 'Finish this challenge first, then claim it.', { reason: 'not_finished' });
  }
  const verifiedRef = db.collection('_verified_xp_authority').doc(actor.authUid);
  return tokenAccountTransaction(db, actor, async tx => {
    await assertTokenActor(tx, db, actor);
    const [grantSnap, receiptSnap, levels, tiers, boostSnap, verifiedSnap] = await Promise.all([
      tx.get(grantRef), tx.get(rewardRef),
      tx.get(db.collection('user_levels').where('user_id', 'in', aliases(actor)).limit(3)),
      tx.get(db.collection('battle_pass_tiers').orderBy('level', 'asc').limit(500)),
      tx.get(db.collection('token_boosts').doc(tokenAuthorityId([actor.authUid, 'xp_2x']))), tx.get(verifiedRef),
    ]);
    const receipt = receiptSnap.data();
    if (!receipt || !aliases(actor).includes(String(receipt.user_id)) || receipt.challenge_id !== challengeId) throw new HttpsError('permission-denied', 'Reward changed');
    const grant = grantSnap.data();
    if (!grant) throw new HttpsError('failed-precondition', 'Challenge activity could not be verified. This reward needs reconciliation.');
    validateAuthority(grant, actor, challengeId);
    if (grant.is_claimed) {
      // Multiple migrated receipt IDs can point at this one consumed grant.
      // Settle the requested UI mirror without crediting the account again.
      if (receipt.is_claimed !== true) tx.update(rewardRef, {
        is_claimed: true, claimed_at: grant.claimed_at || now, xp_amount: grant.awarded_xp ?? grant.xp_amount,
        badge_id: Object.hasOwn(grant, 'awarded_badge_id') ? grant.awarded_badge_id : grant.badge_id,
      });
      return { success: true, challenge_id: challengeId, xp_gained: 0, already_claimed: true };
    }
    if (levels.size > 1) throw review();
    const levelRef = levels.docs[0]?.ref || db.collection('user_levels').doc(actor.profileId);
    const levelSnap = levels.docs[0] || await tx.get(levelRef);
    const level = levelSnap.data();
    if (level && !aliases(actor).includes(String(level.user_id))) throw review();
    const oldXp = level ? integer(level.total_xp, 0, Number.MAX_SAFE_INTEGER) : 0;
    const oldLevel = level ? integer(level.current_level, 1, Number.MAX_SAFE_INTEGER) : 1;
    const multiplier = validatedTokenBoostMultiplier(boostSnap.data(), actor.authUid, 'xp_2x', nowMs, actor);
    const xp = integer(grant.xp_amount, 0, MAX_REWARD_XP) * multiplier;
    const total = integer(oldXp + xp, 0, Number.MAX_SAFE_INTEGER);
    const verified = verifiedSnap.data();
    assertTokenLedgerRecord(verified, actor);
    if (verified && (verified.schema_version !== 1 || verified.user_id !== actor.authUid || verified.profile_id !== actor.profileId)) throw review();
    // This new private ledger starts at zero; legacy levels and client-written
    // projected fields cannot certify earlier XP or shop eligibility.
    const verifiedTotal = integer((verified ? integer(verified.verified_total_xp, 0, Number.MAX_SAFE_INTEGER) : 0) + xp, 0, Number.MAX_SAFE_INTEGER);
    let newLevel = oldLevel;
    for (const tierDoc of tiers.docs) {
      const tier = tierDoc.data();
      const threshold = integer(tier.xp_required, 0, Number.MAX_SAFE_INTEGER);
      const tierLevel = integer(tier.level, 1, 100_000);
      if (total >= threshold) newLevel = Math.max(newLevel, tierLevel);
    }
    const badgeRef = grant.badge_id ? db.collection('user_badges').doc(`${actor.authUid}_${grant.badge_id}`) : null;
    const [badgeSnap, badgeProofSnap] = badgeRef ? await Promise.all([
      tx.get(badgeRef), tx.get(db.collection('_badge_grant_authority').doc(tokenAuthorityId([actor.authUid, String(grant.badge_id)]))),
    ]) : [undefined, undefined];
    const badge = badgeSnap?.data();
    if (badge && (!aliases(actor).includes(String(badge.user_id)) || badge.badge_id !== grant.badge_id)) throw review();
    const suppressBadge = badgeSuppressed(badgeProofSnap?.data(), actor, grant.badge_id, nowMs);
    const awardedBadge = suppressBadge ? null : grant.badge_id;
    const result = { success: true, challenge_id: challengeId, xp_gained: xp, already_claimed: false,
      awarded_badge_id: awardedBadge, badge_suppressed: suppressBadge,
      level_result: { old_level: oldLevel, new_level: newLevel, total_xp: total, level_up: newLevel > oldLevel, new_rewards: [] } };
    tx.set(levelRef, {
      user_id: actor.authUid, profile_id: actor.profileId, total_xp: total,
      current_level: newLevel, updated_at: now, verified_total_xp: verifiedTotal, verified_xp_version: 1,
      ...(!level ? { id: levelRef.id, unclaimed_rewards: [], created_at: now } : {}),
    }, { merge: true });
    tx.set(verifiedRef, { ...tokenLedgerRecordStamp(actor), schema_version: 1, user_id: actor.authUid, profile_id: actor.profileId, verified_total_xp: verifiedTotal, updated_at: now });
    tx.update(grantRef, { ...tokenLedgerRecordStamp(actor), is_claimed: true, claimed_at: now, awarded_xp: xp, xp_multiplier: multiplier, awarded_badge_id: awardedBadge });
    const consumed = { is_claimed: true, claimed_at: now, xp_amount: xp, badge_id: awardedBadge };
    tx.update(rewardRef, consumed);
    if (rewardRef.id !== id) tx.set(db.collection('challenge_rewards').doc(id), consumed, { merge: true });
    if (badgeRef && !badge && !suppressBadge) tx.create(badgeRef, {
      user_id: actor.authUid, badge_id: grant.badge_id, earned_at: now, is_primary: false,
    });
    return result;
  });
}
