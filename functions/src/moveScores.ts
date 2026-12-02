import { MOVE_OWNER_PREVIEW } from './_shared/movePreview.js';
import { onCall } from 'firebase-functions/v2/https';
import { FieldPath } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { db } from './_shared/admin.js';
import { actor, actorUid, bad, denied, moveCallOptions, pair, publicMember,uuid } from './_shared/moveAccess.js';
import { resolveIdentity, validAudienceId, type AudienceIdentity } from './_shared/profileAudienceAuthority.js';
import type { Transaction } from 'firebase-admin/firestore';

const prefs = db.collection('_move_preferences');
export const scoreboard = (period: string) => db.collection('_move_boards').doc(period).collection('entries');
export const entryId = (uid: string) => createHash('sha256').update(uid).digest('hex');
export function moveWeekKey(now: number) {
  const day = new Date(now);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay()+6)%7);
  return day.toISOString().slice(0,10);
}
function adult(dob: unknown) {
  if (typeof dob !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return false;
  const cutoff = new Date(); cutoff.setUTCFullYear(cutoff.getUTCFullYear()-18);
  return dob <= cutoff.toISOString().slice(0,10) && dob > '1900-01-01';
}
async function publicAllowed(tx: Transaction, target: AudienceIdentity) {
  const row = (await tx.get(db.collection('profile_private').doc(target.profileId))).data();
  return row?.user_id === target.uid && adult(row.date_of_birth) && target.row.is_private === false;
}
async function visible(tx: Transaction, me: AudienceIdentity, other: AudienceIdentity, scope: string, friendsOnly: boolean) {
  if (me.uid === other.uid) return true;
  if (scope !== 'community' && scope !== 'friends') return false;
  const relation = await pair(tx,me,other);
  return !relation.blocked && (relation.friends || (!friendsOnly && scope === 'community' && await publicAllowed(tx,other)));
}
export const moveFitness = onCall(moveCallOptions, async request => {
  const uid = actorUid(request);
  const input = request.data;
  return db.runTransaction(async tx => {
    const me = await actor(tx,uid,input.expectedProfileId);
    const pref = prefs.doc(uid);
    const stored = (await tx.get(pref)).data() ?? {};
    const week = moveWeekKey(Date.now());
    if (MOVE_OWNER_PREVIEW) {
      if (input.target && input.target!==me.profileId) return {visible:false};
      if (input.action==='settings' && input.visibility!=='private') return denied();
      if (input.action==='board') return {rows:[],cursor:null,week};
    }
    if(input.action==='receipts'){
      if(!uuid(input.sessionId))return bad('Choose a native workout.');
      const root=db.collection('_move_reward_accounts').doc(uid);
      const session=root.collection('sessions').doc(input.sessionId);
      const [account,allocation]=await tx.getAll(root,session);
      if(account.exists&&account.data()?.profileId!==me.profileId)return denied();
      const list=await tx.get(session.collection('awards').orderBy('ordinal').limit(18));
      return {enrolled:allocation.exists, next:allocation.data()?.nextOrdinal??0,fitnessXp:list.docs.reduce((n,r)=>n+r.data().fitnessXp,0),
        completionXp:list.docs.reduce((n,r)=>n+(r.data().completionXp??0),0),globalXp:0,
        level:1+Math.floor((account.data()?.fitnessXp??0)/72),limit:list.docs.map(d=>d.data().limit).filter(Boolean).at(-1)??null};
    }
    if (input.action === 'settings') {
      if (!['private','friends','community'].includes(input.visibility) || typeof input.sounds !== 'boolean' ||
          typeof input.celebrations !== 'boolean' || !['calm','energetic','direct'].includes(input.style)) return bad('Check your fitness settings.');
      if (input.visibility === 'community' && !await publicAllowed(tx,me)) return denied();
      const ids = ['all',week];
      const root = db.collection('_move_reward_accounts').doc(uid);
      const [account,weekly] = await tx.getAll(root,root.collection('weeks').doc(week));
      const settings = {visibility:input.visibility,sounds:input.sounds,celebrations:input.celebrations,style:input.style};
      tx.set(pref,{...settings,profileId:me.profileId},{merge:true});
      ids.forEach((period,i) => {
        const ref = scoreboard(period).doc(entryId(uid));
        if (settings.visibility === 'private') tx.delete(ref);
        else tx.set(ref,{uid,profileId:me.profileId,points:(i===0?account:weekly).data()?.fitnessXp ?? 0});
      });
      return settings;
    }
    if (input.action === 'board') {
      if (!['week','all'].includes(input.period) || !['friends','community'].includes(input.audience)) return bad('Choose a leaderboard.');
      const collection = scoreboard(input.period === 'week' ? week : 'all');
      let query = collection.orderBy('points','desc').orderBy(FieldPath.documentId(),'desc');
      let offset=0;const scopeKey=[input.period,input.audience,week].join('-');
      const cursors=pref.collection('ranking_pages');
      if (input.cursor != null) {
        if (typeof input.cursor !== 'string' || !/^[a-f0-9]{64}$/.test(input.cursor)) return bad('Invalid page.');
        const saved=(await tx.get(cursors.doc(input.cursor))).data();
        if(!saved||saved.scope!==scopeKey||saved.expires<Date.now())return bad('Refresh the leaderboard.');
        offset=saved.offset;
        query=query.startAfter(saved.points,saved.entry);
      }
      const snap = await tx.get(query.limit(12));
      const rows = await Promise.all(snap.docs.map(async doc => {
        const entry = doc.data();
        const target = await resolveIdentity(db,tx,entry.profileId);
        if (!target || target.uid !== entry.uid) return null;
        const [p,r] = await tx.getAll(prefs.doc(target.uid),db.collection('_move_reward_accounts').doc(target.uid));
        const scope = p.data()?.visibility;
        if (!scope || scope === 'private' || p.data()?.profileId !== target.profileId ||
           (input.audience === 'community' && (scope !== 'community' || !await publicAllowed(tx,target))) ||
           !await visible(tx,me,target,scope,input.audience === 'friends')) return null;
        return {...publicMember(target),points:entry.points,level:1+Math.floor((r.data()?.fitnessXp ?? 0)/72)};
      }));
      const ranked=rows.filter((r):r is NonNullable<typeof r>=>r!=null).map((row,i)=>({...row,rank:offset+i+1}));
      const last=snap.docs.at(-1);
      let cursor:string|null=null;
      if(snap.size===12&&last){
        cursor=entryId(scopeKey+':'+last.id);
        tx.set(cursors.doc(cursor),{scope:scopeKey,entry:last.id,points:last.data().points,offset:offset+ranked.length,expires:Date.now()+600000});
      }
      return {rows:input.findMe?ranked.filter(row=>row.id===me.profileId):ranked,cursor,week};
    }
    if (input.action !== 'summary') return bad('Unknown score action.');
    const target = input.target && input.target !== me.profileId ? (validAudienceId(input.target) ? await resolveIdentity(db,tx,input.target) : null) : me;
    if (!target) return {visible:false};
    const own = me.uid === target.uid;
    const otherPrefs = own ? stored : (await tx.get(prefs.doc(target.uid))).data() ?? {};
    if ((!own && otherPrefs.profileId!==target.profileId) || !await visible(tx,me,target,otherPrefs.visibility,false)) return {visible:false};
    const ref = db.collection('_move_reward_accounts').doc(target.uid);
    const score = (await tx.get(ref)).data();
    if (score && score.profileId !== target.profileId) return {visible:false};
    const points = score?.fitnessXp ?? 0;
    return {visible:true,points,level:1+Math.floor(points/72),...(own ? {settings:{visibility:stored.visibility ?? 'private',sounds:stored.sounds === true,celebrations:stored.celebrations !== false,style:stored.style ?? 'calm'}} : {})};
  });
});
