import { canUseMove } from './movePreview.js';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import type { Transaction } from 'firebase-admin/firestore';
import { db, requireAuth } from './admin.js';
import { resolveIdentity, type AudienceIdentity } from './profileAudienceAuthority.js';

export const moveCallOptions = { enforceAppCheck: !(process.env.FUNCTIONS_EMULATOR === 'true' && process.env.GCLOUD_PROJECT === 'demo-vybe-preview') };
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
