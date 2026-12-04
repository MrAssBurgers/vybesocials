import { canUseMove } from './_shared/movePreview.js';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db, requireAuth } from './_shared/admin.js';
import { currentTokenAccount, tokenAccountTransaction } from './_shared/tokenAccountAdmission.js';
import { resolveTokenActorIdentity } from './_shared/tokenCreditAuthority.js';
import { normalizeRewardPlan, rewardSetAt, validRewardAmount } from './_shared/moveRewardPlan.js';
import { entryId, scoreboard } from './moveScores.js';
import { MOVE_ENFORCE_APP_CHECK } from './_shared/moveAccess.js';

const policy = {
  version: 1, workoutXp: 24, maxSetXp: 8, dailyXp: 24, weeklyXp: 72, dailyStarts: 12,
  firstSetDelayMs: 5_000, nextSetDelayMs: 15_000, sessionLifetimeMs: 4 * 60 * 60 * 1000,
} as const;

const localDemo = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.GCLOUD_PROJECT === 'demo-vybe-preview' &&
  process.env.FIREBASE_AUTH_EMULATOR_HOST === '127.0.0.1:9199' &&
  process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8280';

function invalid(message: string): never { throw new HttpsError('invalid-argument', message); }
function unavailable(): never { throw new HttpsError('failed-precondition', 'Your MOVE reward record needs review.'); }

function parseRequest(raw: unknown, uid: string) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid('Choose a workout action.');
  const data = raw as Record<string, unknown>;
  if (data.expectedOwnerUid !== uid) throw new HttpsError('permission-denied', 'Reopen MOVE with the current account.');
  const profileId = data.expectedProfileId;
  if (typeof profileId !== 'string' || !profileId || profileId.length > 512 || profileId.includes('/')) return invalid('Invalid profile.');
  const sessionId = data.sessionId;
  if (typeof sessionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(sessionId)) return invalid('Choose a new native workout.');
  const fields = ['action', 'expectedOwnerUid', 'expectedProfileId', 'sessionId'];
  if (data.action === 'allocate') {
    if (Object.keys(data).some(key => !fields.includes(key) && key !== 'routine' && key !== 'plan')) return invalid('Unexpected allocation detail.');
    const plan = normalizeRewardPlan(data.routine, data.plan);
    return { action: 'allocate' as const, profileId, sessionId, routine: data.routine as 'A' | 'B', plan };
  }
  if(data.action==='skip' && Object.keys(data).every(key=>fields.includes(key)||key==='planIndex'||key==='afterSets') &&
      Number.isInteger(data.planIndex)&&Number.isInteger(data.afterSets)){
    return {action:'skip' as const,profileId,sessionId,planIndex:Number(data.planIndex),afterSets:Number(data.afterSets)};
  }
  if (data.action !== 'awardSet' || Object.keys(data).some(key => !fields.includes(key) &&
      key !== 'ordinal' && key !== 'exerciseId' && key !== 'amount')) return invalid('Unexpected set detail.');
  const { ordinal, exerciseId, amount } = data;
  if (typeof ordinal !== 'number' || !Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal >= 18 ||
      typeof exerciseId !== 'string' || typeof amount !== 'number' || !validRewardAmount(exerciseId, amount)) return invalid('Check the planned set and recorded amount.');
  return { action: 'awardSet' as const, profileId, sessionId, ordinal, exerciseId, amount };
}

function storedCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return unavailable();
  return value;
}

function weekStart(day: string) {
  const monday = new Date(day + 'T00:00:00.000Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return monday.toISOString().slice(0, 10);
}

function samePlan(stored: unknown, proposal: ReturnType<typeof normalizeRewardPlan>) {
  return Array.isArray(stored) && stored.length === proposal.length && stored.every((step, index) =>
    step?.exerciseId === proposal[index].exerciseId && step.sets === proposal[index].sets);
}

/** Personal exercise results are self-reported. Award eligibility comes from the
 * live server-issued plan, server clock and protected receipts, never the editable journal. */
export const moveWorkoutReward = onCall({ enforceAppCheck: MOVE_ENFORCE_APP_CHECK && !localDemo }, async request => {
  const uid = requireAuth(request);
  if (!canUseMove(uid)) throw new HttpsError('permission-denied','Unavailable.');
  if (request.auth!.token.firebase?.sign_in_provider === 'anonymous') throw new HttpsError('permission-denied', 'Use your VYBE account to earn MOVE XP.');
  const input = parseRequest(request.data, uid);
  const account = await currentTokenAccount(uid, request.auth!.token);
  const root = db.collection('_move_reward_accounts').doc(uid);
  const sessionRef = root.collection('sessions').doc(input.sessionId);

  return tokenAccountTransaction(db, { authUid: uid, account }, async tx => {
    await resolveTokenActorIdentity(tx, db, uid, input.profileId);
    const activityRef=db.collection('_move_reward_activities').doc(input.sessionId);
    const [rootSnap, sessionSnap,activity] = await tx.getAll(root, sessionRef,activityRef);
    if(activity.exists && activity.data()?.owner!==entryId(uid))throw new HttpsError('permission-denied','This workout belongs to a different account.');
    const owner = rootSnap.data();
    if (owner && (owner.createdAtMs !== account.createdAtMs || owner.profileId !== input.profileId)) return unavailable();
    const total = owner ? storedCount(owner.fitnessXp) : 0;
    const now = Date.now();
    const day = new Date(now).toISOString().slice(0, 10);
    const dayRef = root.collection('days').doc(day);
    const session = sessionSnap.data();
    if (session && (!owner || session.policyVersion !== policy.version)) return unavailable();

    if (input.action === 'allocate') {
      if (session) {
        if (session.routine !== input.routine || !samePlan(session.plan, input.plan)) {
          throw new HttpsError('already-exists', 'This workout already has a different reward plan.');
        }
        if(!activity.exists)tx.create(activityRef,{owner:entryId(uid)});
        return { sessionId: input.sessionId, budgetXp: session.budgetXp, plannedSets: session.plannedSets, openedAt: session.openedAt };
      }
      const journalRef = db.collection('profiles').doc(input.profileId).collection('move_sessions').doc(input.sessionId);
      const [daySnap, journalSnap] = await tx.getAll(dayRef, journalRef);
      // Local logs can rule out a retroactive enrollment, but can never earn an award.
      if (journalSnap.exists) {
        const workout = journalSnap.data()?.session;
        if (workout?.id !== input.sessionId || workout.status !== 'active' || workout.provenance === 'imported' ||
            workout.phase !== 'warmup' || !Array.isArray(workout.logs) || workout.logs.length !== 0 ||
            workout.routine !== input.routine || !samePlan(workout.plan, input.plan)) {
          throw new HttpsError('failed-precondition', 'Start rewards during a new workout warmup.');
        }
      }
      const starts = storedCount(daySnap.data()?.starts ?? 0);
      if (starts >= policy.dailyStarts) throw new HttpsError('resource-exhausted', 'Daily workout start limit reached.');
      const plannedSets = input.plan.reduce((n, row) => n + row.sets, 0);
      const allocation = { sessionId: input.sessionId, plannedSets,
        budgetXp: Math.min(policy.workoutXp, policy.maxSetXp * plannedSets), openedAt: now };
      if(!activity.exists)tx.create(activityRef,{owner:entryId(uid)});
      tx.create(sessionRef, { ...allocation, policyVersion: policy.version, routine: input.routine, plan: input.plan,
        nextOrdinal: 0, readyAt: now + policy.firstSetDelayMs, expiresAt: now + policy.sessionLifetimeMs });
      tx.set(dayRef, { starts: starts + 1 }, { merge: true });
      if (!owner) tx.create(root, { profileId: input.profileId, createdAtMs: account.createdAtMs, fitnessXp: 0 });
      return allocation;
    }

    if (!session || !owner) throw new HttpsError('failed-precondition', 'Start rewards with a new workout first.');
    if(input.action==='skip'){
      const plan=session.plan as {exerciseId:string;sets:number}[];
      const step=plan[input.planIndex];
      if(!step||input.afterSets<0||input.afterSets>=step.sets)return invalid('Unknown remaining movement.');
      const first=plan.slice(0,input.planIndex).reduce((sum,s)=>sum+s.sets,0);
      const skipRef=sessionRef.collection('skips').doc(String(input.planIndex));
      if((await tx.get(skipRef)).exists)return {skipped:true};
      if(now>=session.expiresAt||session.nextOrdinal!==first+input.afterSets)throw new HttpsError('failed-precondition','Check earlier sets first.');
      tx.create(skipRef,{afterSets:input.afterSets,at:now});
      tx.update(sessionRef,{nextOrdinal:first+step.sets,skipped:true});
      return {skipped:true};
    }
    const receiptRef = sessionRef.collection('awards').doc(String(input.ordinal));
    const prior = (await tx.get(receiptRef)).data();
    if (prior) {
      if (prior.exerciseId !== input.exerciseId || prior.amount !== input.amount) throw new HttpsError('already-exists', 'This planned set already has a different result.');
      return { ...prior, replayed: true };
    }
    if (input.ordinal !== session.nextOrdinal || now < session.readyAt || now >= session.expiresAt) {
      throw new HttpsError('failed-precondition', 'This planned set is out of order, too early or expired.');
    }
    const slot = rewardSetAt(session.plan, input.ordinal);
    if (!slot || (slot.exerciseId !== input.exerciseId && !slot.alternatives.includes(input.exerciseId))) return invalid('This exercise is outside the allocated plan.');
    const weekRef = root.collection('weeks').doc(weekStart(day));
    const [daySnap, weekSnap, preference] = await tx.getAll(dayRef, weekRef, db.collection('_move_preferences').doc(uid));
    const daily = storedCount(daySnap.data()?.fitnessXp ?? 0);
    const weekly = storedCount(weekSnap.data()?.fitnessXp ?? 0);
    // Integer shares sum to exactly the allocated budget, including short or adapted plans.
    const share = Math.floor(session.budgetXp / session.plannedSets) + (input.ordinal < session.budgetXp % session.plannedSets ? 1 : 0);
    const fitnessXp = Math.max(0, Math.min(share, policy.dailyXp - daily, policy.weeklyXp - weekly));
    const limit = fitnessXp === share ? null : policy.weeklyXp - weekly <= policy.dailyXp - daily ? 'weekly' : 'daily';
    const receipt = { sessionId: input.sessionId, ordinal: input.ordinal, exerciseId: input.exerciseId,
      amount: input.amount, fitnessXp, totalFitnessXp: total + fitnessXp, awardedAt: now, limit,
      completionXp: !session.skipped && input.ordinal + 1 === session.plannedSets ? Math.min(2,fitnessXp) : 0 };
    if(!activity.exists)tx.create(activityRef,{owner:entryId(uid)});
    tx.create(receiptRef, receipt);
    tx.update(sessionRef, { nextOrdinal: input.ordinal + 1, readyAt: now + policy.nextSetDelayMs });
    tx.update(root, { fitnessXp: receipt.totalFitnessXp });
    tx.set(dayRef, { fitnessXp: daily + fitnessXp }, { merge: true });
    tx.set(weekRef, { fitnessXp: weekly + fitnessXp }, { merge: true });
    if (['friends','community'].includes(preference.data()?.visibility) && preference.data()?.profileId === input.profileId) {
      const identity = {uid,profileId:input.profileId};
      tx.set(scoreboard('all').doc(entryId(uid)),{...identity,points:receipt.totalFitnessXp});
      tx.set(scoreboard(weekStart(day)).doc(entryId(uid)),{...identity,points:weekly+fitnessXp});
    }
    return { ...receipt, replayed: false };
  });
});
