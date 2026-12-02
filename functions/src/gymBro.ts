import { MOVE_OWNER_PREVIEW } from './_shared/movePreview.js';
import { createHash } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { db, enforceRateLimit, rateLimit } from './_shared/admin.js';
import { resolveIdentity, validAudienceId } from './_shared/profileAudienceAuthority.js';
import { actor, actorUid, bad, denied, moveCallOptions, pair, publicMember, uuid } from './_shared/moveAccess.js';
import { alternativesForGymBro } from './_shared/moveRewardPlan.js';

const rooms = db.collection('_move_buddy_rooms');
const day = 86400000;
function weeklyPairKey(members:string[],now:number) {
  const monday=new Date(now);
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  const pairId=createHash('sha256').update(JSON.stringify([...members].sort())).digest('hex');
  return pairId+'_'+monday.toISOString().slice(0,10);
}
export const gymBroSession = onCall(moveCallOptions, async request => {
  const uid = actorUid(request);
  const data = request.data;
  const action = data.action;
  if (MOVE_OWNER_PREVIEW) {
    if (action === 'list') return {rooms:[]};
    return denied();
  }
  if (action === 'invite') enforceRateLimit(await rateLimit('move-invite-' + uid,24,86400));
  return db.runTransaction(async tx => {
    const me = await actor(tx,uid,data.expectedProfileId);
    const now = Date.now();
    if (action === 'list') {
      const result = await tx.get(rooms.where('members','array-contains',me.profileId).orderBy('created','desc').limit(30));
      const rows = await Promise.all(result.docs.map(async snap => {
        const room = snap.data();
        const other = await resolveIdentity(db,tx,room.members.find((id:string) => id !== me.profileId));
        if (!other) return null;
        const access = await pair(tx,me,other);
        if (access.blocked || !access.friends) return null;
        const personal = (await tx.get(snap.ref.collection('private').doc(uid))).data();
        const week=room.goal?(await tx.get(db.collection('_move_buddy_weeks').doc(weeklyPairKey(room.members,now)))).data():null;
        return { ...room, weeklyCount:week?.count??0, id:snap.id, sessionId:personal?.sessionId ?? null, state:room.state === 'pending' && room.expires <= now ? 'expired' : room.state,
          people:[publicMember(me),publicMember(other)] };
      }));
      return {rooms:rows.filter(Boolean)};
    }
    if (!uuid(data.roomId)) return bad('A valid invitation is required.');
    const ref = rooms.doc(data.roomId);
    const room = (await tx.get(ref)).data();
    if (action === 'invite') {
      if (!validAudienceId(data.target) || data.target === me.profileId) return bad('Choose a friend.');
      const other = await resolveIdentity(db,tx,data.target);
      if (!other || other.profileId !== data.target || me.uid === other.uid) return denied();
      const access = await pair(tx,me,other);
      if (!access.friends || access.blocked) return denied();
      if (room) { if (room.host !== me.profileId || room.guest !== other.profileId) return denied(); return {ok:true}; }
      const starts = data.starts ?? now;
      if (!Number.isSafeInteger(starts) || starts < now-60000 || starts > now+30*day ||
        !['A','B'].includes(data.routine) || ![15,30,45,60].includes(data.minutes) ||
        (data.goal!=null && ![1,2,3].includes(data.goal)) ||
        (data.swap!=null && !alternativesForGymBro(data.swap)) ||
        (data.days!=null && ![1,2,3].includes(data.days)) ||
        !['together','individual'].includes(data.pace)) return bad('Check the workout and scheduled time.');
      tx.create(ref,{host:me.profileId,guest:other.profileId,members:[me.profileId,other.profileId],created:now,
        starts,expires:Math.max(now,starts)+day,state:'pending',routine:data.routine,minutes:data.minutes,
        pace:data.pace,goal:data.goal??null,...(data.swap?{swap:data.swap}:{}),...(data.days?{days:data.days}:{}),ready:{},progress:{},messages:[]});
      tx.create(db.collection('notifications').doc('gymbro_'+ref.id),{user_id:other.profileId,actor_id:me.profileId,
        type:'gymbro_invitation',title:'GymBro invitation',body:'A friend invited you to train together.',
        deep_link:'/workout?lobby=1',read:false,created_at:new Date(now).toISOString()});
      return {ok:true};
    }
    if (!room || !room.members.includes(me.profileId)) return denied();
    const other = await resolveIdentity(db,tx,me.profileId === room.host ? room.guest : room.host);
    if (!other) return denied();
    const access = await pair(tx,me,other);
    if (!access.friends || access.blocked) return denied();
    const duplicateTransition = (action==='accept' && me.profileId===room.guest && room.state==='accepted')
      || (action==='decline' && me.profileId===room.guest && room.state==='declined')
      || (action==='cancel' && me.profileId===room.host && room.state==='cancelled')
      || (action==='start' && me.profileId===room.host && room.state==='live')
      || (action==='leave' && room.state==='ended');
    if (duplicateTransition) return {ok:true};
    if (room.state==='live' && action==='heartbeat') {
      const presence=room.presence??{};
      if(now-(presence[me.profileId]??0)>20000)tx.update(ref,{presence:{...presence,[me.profileId]:now}});
      return {ok:true};
    }
    if (action === 'leave' && ['accepted','live'].includes(room.state)) {tx.update(ref,{state:'ended'}); return {ok:true};}
    if (room.state === 'pending' && now < room.expires) {
      const next = me.profileId === room.guest ? ({accept:'accepted',decline:'declined'} as Record<string,string>)[action] :
        action === 'cancel' ? 'cancelled' : undefined;
      if (next) {tx.update(ref,{state:next});return {ok:true};}
    }
    if (room.state === 'accepted' && action === 'ready') {tx.update(ref,{ready:{...room.ready,[me.profileId]:true}});return {ok:true};}
    if (room.state === 'accepted' && action === 'start' && room.host === me.profileId && room.ready[room.host] && room.ready[room.guest]) {
      tx.update(ref,{state:'live'});return {ok:true};
    }
    if (['accepted','live'].includes(room.state) && action === 'chat') {
      if (!uuid(data.eventId) || typeof data.text !== 'string' || !data.text.trim() || data.text.length > 280) return bad('Use a short message.');
      const seen = ref.collection('events').doc(data.eventId);
      if ((await tx.get(seen)).exists) return {ok:true};
      if ((room.messages.at(-1)?.at ?? 0) > now-500) throw new HttpsError('resource-exhausted','Try again in a moment.');
      tx.create(seen,{at:now});tx.update(ref,{messages:[...room.messages.slice(-39),{id:data.eventId,by:me.profileId,text:data.text.trim(),at:now}]});return {ok:true};
    }
    if (['live','completed'].includes(room.state) && action === 'progress') {
      const personal = ref.collection('private').doc(uid);
      const link = (await tx.get(personal)).data();
      if (!uuid(data.sessionId) || (link && link.sessionId !== data.sessionId)) return denied();
      if (!['training','resting','paused','finished','finished early'].includes(data.status) || !Number.isInteger(data.sets) || data.sets<0 || data.sets>18 ||
        !alternativesForGymBro(data.exercise)) return bad('Check the workout update.');
      const previous=room.progress[me.profileId];
      if (room.state==='completed' || ['finished','finished early'].includes(previous?.status) || (previous && data.sets<previous.sets)) return {ok:true};
      const progress={...room.progress,[me.profileId]:{status:data.status,sets:data.sets,exercise:data.exercise,at:now}};
      const completed=room.members.every((id:string)=>progress[id]?.status==='finished');
      const ended=room.members.every((id:string)=>['finished','finished early'].includes(progress[id]?.status));
      if(completed && room.goal){
        const week=db.collection('_move_buddy_weeks').doc(weeklyPairKey(room.members,now));
        const total=(await tx.get(week)).data()?.count??0;
        tx.set(week,{count:total+1});
      }
      if (!link) tx.create(personal,{sessionId:data.sessionId});
      tx.update(ref,{progress,...(completed?{state:'completed',completedAt:now}:ended?{state:'ended'}:{})});
      return {ok:true};
    }
    throw new HttpsError('failed-precondition','The session changed. Refresh your lobby.');
  });
});
