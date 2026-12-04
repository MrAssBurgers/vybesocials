import { canUseMove } from './movePreview.js';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import type { Transaction } from 'firebase-admin/firestore';
import { db, requireAuth } from './admin.js';
import { resolveIdentity, type AudienceIdentity } from './profileAudienceAuthority.js';

/**
 * Owner decision (December 3, 2026): App Check is not required for Fitness.
 * Production has no App Check provider configured (empty reCAPTCHA Enterprise site key,
 * no native attestation in the Despia shells), so no client sends a token and enforcing
 * it refused every Fitness request (gym lookup, coach, plan, settings, rewards).
 * Like VYBE's other callables, Fitness relies on Firebase Auth, the owner/profile binding
 * checks below, rate limits and AI quotas. Set this back to true once App Check tokens
 * are verified on web, iOS and Android.
 */
export const MOVE_ENFORCE_APP_CHECK = false;
export const moveCallOptions = { enforceAppCheck: MOVE_ENFORCE_APP_CHECK };
export function bad(message: string): never { throw new HttpsError('invalid-argument', message); }
export function denied(): never { throw new HttpsError('permission-denied', 'This workout is private or no longer available.'); }
export function actorUid(request: CallableRequest) {
  const uid = requireAuth(request);
  if (!canUseMove(uid) || request.data?.expectedOwnerUid !== uid || request.auth?.token.firebase?.sign_in_provider === 'anonymous') denied();
  return uid;
}
export async function actor(tx: Transaction, uid: string, expected: unknown) {
  const identity = await resolveIdentity(db, tx, uid);
  if (!identity || identity.uid !== uid || identity.profileId !== expected) return denied();
  return identity;
}
export async function pair(tx: Transaction, a: AudienceIdentity, b: AudienceIdentity) {
  const relation = (table: string, from: string, to: string, x: string[], y: string[], accepted: boolean) => {
    let query = db.collection(table).where(from,'in',x).where(to,'in',y);
    if (accepted) query = query.where('status','==','accepted');
    return tx.get(query.limit(1));
  };
  const [out, incoming, block, inverse] = await Promise.all([
    relation('friend_requests','sender_id','receiver_id',a.aliases,b.aliases,true),
    relation('friend_requests','sender_id','receiver_id',b.aliases,a.aliases,true),
    relation('blocked_users','blocker_id','blocked_id',a.aliases,b.aliases,false),
    relation('blocked_users','blocker_id','blocked_id',b.aliases,a.aliases,false),
  ]);
  return { blocked: !block.empty || !inverse.empty, friends: !out.empty || !incoming.empty };
}
export const publicMember = (i: AudienceIdentity) => ({ id:i.profileId, name:String(i.row.display_name || i.row.username || 'VYBE member').slice(0,80), avatar:typeof i.row.avatar_url === 'string' ? i.row.avatar_url : null });
export const uuid = (v: unknown): v is string => typeof v === 'string' && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(v);
