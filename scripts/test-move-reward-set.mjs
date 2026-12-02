// After building functions, run with the existing demo-vybe-preview Auth/Firestore emulators.
// This process hosts the compiled onCall wrapper on a separate ephemeral loopback port.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const project = 'demo-vybe-preview';
const firestoreHost = '127.0.0.1:8280';
const authHost = '127.0.0.1:9199';
for (const [name, required] of Object.entries({
  GCLOUD_PROJECT: project, GOOGLE_CLOUD_PROJECT: project,
  FIRESTORE_EMULATOR_HOST: firestoreHost, FIREBASE_AUTH_EMULATOR_HOST: authHost,
})) {
  assert.equal(process.env[name] ?? required, required, `Refusing unexpected ${name}`);
  process.env[name] = required;
}
if (process.env.FIREBASE_CONFIG) assert.equal(JSON.parse(process.env.FIREBASE_CONFIG).projectId, project);
assert.notEqual(process.env.FIREBASE_DEBUG_MODE, 'true', 'This regression requires SDK token verification');
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: project });

const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url));
const express = requireFunctions('express');
// Instantiate both policies. All Firebase connections remain pinned to the demo throughout.
delete process.env.FUNCTIONS_EMULATOR;
const { moveWorkoutReward: attestationRequired } = await import('../functions/lib/moveRewards.js?enforce');
process.env.FUNCTIONS_EMULATOR = 'true';
const { moveWorkoutReward } = await import('../functions/lib/moveRewards.js');
const { auth, db } = await import('../functions/lib/_shared/admin.js');
const app = express();
app.use(express.json());
app.post('/moveWorkoutReward', moveWorkoutReward);
app.post('/checked', attestationRequired);
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
const actors = [];
const exerciseIds = ['bodyweight-squat', 'wall-push-up', 'dead-bug'];
const plan = exerciseIds.map(exerciseId => ({ exerciseId, sets: 1 }));

async function actor() {
  const uid = `move-test-${randomUUID()}`;
  const profileId = `profile-${uid}`;
  const email = `${uid}@example.invalid`;
  const password = randomUUID();
  await auth.createUser({ uid, email, password, emailVerified: true });
  const root = db.doc(`_move_reward_accounts/${uid}`);
  const person = { uid, profileId, root, fixtures: [] };
  actors.push(person);
  const signedIn = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(signedIn.status, 200, 'Auth emulator password sign-in');
  const { localId, idToken } = await signedIn.json();
  assert.equal(localId, uid);
  const verified = await auth.verifyIdToken(idToken);
  assert.equal(verified.aud, project);
  assert.equal(verified.uid, uid);
  person.token = idToken;
  const rows = [
    [`profiles/${profileId}`, { id: profileId, user_id: uid, username: uid }],
    [`user_auth_index/${uid}`, { profile_id: profileId }],
    [`user_levels/${profileId}`, { user_id: profileId, total_xp: 33, current_level: 1 }],
    [`vybe_scores/${profileId}`, { user_id: profileId, score: 44 }],
    [`token_wallets/${uid}`, { user_id: uid, balance: 55 }],
  ];
  const batch = db.batch();
  for (const [path, data] of rows) batch.create(db.doc(path), data);
  await batch.commit();
  person.sentinels = rows.map(([path]) => db.doc(path));
  person.fixtures = [...person.sentinels];
  return person;
}

function workout(person, sessionId = randomUUID()) {
  const identity = { expectedOwnerUid: person.uid, expectedProfileId: person.profileId, sessionId };
  return {
    id: sessionId, doc: person.root.collection('sessions').doc(sessionId),
    allocation: { ...identity, action: 'allocate', routine: 'A', plan },
    award: (ordinal = 0) => ({ ...identity, action: 'awardSet', ordinal, exerciseId: exerciseIds[ordinal], amount: 8 }),
  };
}

async function call(person, data, path = '/moveWorkoutReward') {
  const headers = { 'Content-Type': 'application/json' };
  if (person) headers.Authorization = `Bearer ${person.token}`;
  const response = await fetch(base + path, {
    method: 'POST', redirect: 'error', headers, body: JSON.stringify({ data }),
  });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.error?.message ?? 'Callable failed'), { code: body.error?.status });
  assert.ok(body.result, 'Expected a callable result');
  return body.result;
}

async function globalSnapshot(person) {
  const { profileId, uid } = person;
  // Check direct document aliases as well as account-scoped event collections.
  const refs = [...person.sentinels, db.doc(`user_levels/${uid}`), db.doc(`vybe_scores/${uid}`), db.doc(`token_wallets/${profileId}`)];
  const snapshots = await db.getAll(...refs);
  for (const collection of ['user_badges', 'challenge_rewards', 'token_events', 'vybe_score_events']) {
    snapshots.push(...(await db.collection(collection).where('user_id', 'in', [profileId, uid]).get()).docs);
  }
  return snapshots.map(s => [s.ref.path, s.data(), s.updateTime?.toDate().toISOString()]).sort(([a], [b]) => a.localeCompare(b));
}

async function directWriteDenied(person, path) {
  const response = await fetch(`http://${firestoreHost}/v1/projects/${project}/databases/(default)/documents/${path}?updateMask.fieldPaths=fitnessXp`, {
    method: 'PATCH', redirect: 'error', headers: { Authorization: `Bearer ${person.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { fitnessXp: { integerValue: '99' } } }),
  });
  assert.equal(response.status, 403, `Direct client write to ${path}`);
  assert.equal((await response.json()).error.status, 'PERMISSION_DENIED');
}

async function cleanup(person) {
  // Each UID was freshly created by this process. Never clear the shared preview.
  await db.recursiveDelete(person.root);
  const batch = db.batch();
  for (const ref of person.fixtures) batch.delete(ref);
  await batch.commit();
  assert.ok((await db.getAll(person.root, ...person.fixtures)).every(s => !s.exists));
  assert.equal((await person.root.listCollections()).length, 0);
  await auth.deleteUser(person.uid);
  await assert.rejects(auth.getUser(person.uid), { code: 'auth/user-not-found' });
}

try {
  const owner = await actor();
  const second = await actor();
  const baseline = await Promise.all([globalSnapshot(owner), globalSnapshot(second)]);
  const session = workout(owner);
  const start = session.allocation;
  const award = session.award();
  await assert.rejects(call(owner, start, '/checked'), { code: 'UNAUTHENTICATED' });
  await assert.rejects(call(null, start), { code: 'UNAUTHENTICATED' });
  await assert.rejects(call(owner, award), { code: 'FAILED_PRECONDITION' });
  await assert.rejects(call(second, start), { code: 'PERMISSION_DENIED' });
  assert.equal((await owner.root.get()).exists, false);
  const imported = workout(owner);
  const journal = db.doc(`profiles/${owner.profileId}/move_sessions/${imported.id}`);
  await journal.create({ session: { id: imported.id, status: 'completed', provenance: 'imported', logs: [{}] } });
  owner.fixtures.push(journal);
  await assert.rejects(call(owner, imported.allocation), { code: 'FAILED_PRECONDITION' });
  assert.equal((await imported.doc.get()).exists, false);
  console.log('PASS App Check required outside emulator mode, authenticated account required, allocation required, imported history ineligible');

  const allocation = await call(owner, start);
  assert.equal(allocation.sessionId, session.id);
  assert.equal(allocation.budgetXp, 24);
  assert.equal(allocation.plannedSets, 3);
  assert.ok(Number.isSafeInteger(allocation.openedAt));
  const opened = (await session.doc.get()).data();
  assert.equal(opened.readyAt, allocation.openedAt + 5_000);
  assert.equal(opened.expiresAt, allocation.openedAt + 4 * 60 * 60 * 1000);
  await assert.rejects(call(owner, award), { code: 'FAILED_PRECONDITION' });
  await assert.rejects(call(owner, { ...start, plan: plan.slice(0, 2) }), { code: 'ALREADY_EXISTS' });
  await assert.rejects(call(second, award), { code: 'PERMISSION_DENIED' });
  await assert.rejects(call(second, workout(second, session.id).award()), { code: 'FAILED_PRECONDITION' });
  await assert.rejects(call(owner, { ...award, expectedProfileId: second.profileId }), { code: 'FAILED_PRECONDITION' });
  const receiptRef = session.doc.collection('awards').doc('0');
  await directWriteDenied(owner, owner.root.path);
  await directWriteDenied(owner, session.doc.path);
  await directWriteDenied(owner, receiptRef.path);
  await directWriteDenied(second, owner.root.path);
  await sleep(Math.max(0, opened.readyAt + 20 - Date.now()));
  await assert.rejects(call(owner, session.award(1)), { code: 'FAILED_PRECONDITION' });
  const concurrent = await Promise.all([call(owner, award), call(owner, award)]);
  const replay = await call(owner, award);
  assert.deepEqual(concurrent.map(row => row.replayed).sort(), [false, true]);
  assert.ok(replay.replayed);
  const persisted = (await receiptRef.get()).data();
  for (const { replayed, ...row } of [...concurrent, replay]) assert.deepEqual(row, persisted);
  assert.equal(persisted.sessionId, session.id);
  assert.equal(persisted.ordinal, 0);
  assert.equal(persisted.fitnessXp, 8);
  assert.equal(persisted.totalFitnessXp, 8);
  await assert.rejects(call(owner, { ...award, amount: 9 }), { code: 'ALREADY_EXISTS' });
  const afterAward = (await session.doc.get()).data();
  assert.equal(afterAward.nextOrdinal, 1);
  assert.equal(afterAward.readyAt, persisted.awardedAt + 15_000);
  assert.deepEqual(await call(owner, start), allocation);
  assert.deepEqual((await session.doc.get()).data(), afterAward);
  assert.equal((await owner.root.get()).data().fitnessXp, 8);
  assert.equal((await session.doc.collection('awards').get()).size, 1);
  console.log(`PASS ${receiptRef.path} — 2 concurrent requests + later replay, 1 receipt, 8 MOVE XP, account total 8`);
  await session.doc.update({ readyAt: Date.now() - 10_000, expiresAt: Date.now() - 1 });
  await assert.rejects(call(owner, session.award(1)), { code: 'FAILED_PRECONDITION' });
  assert.deepEqual(await call(owner, award), replay);
  console.log('PASS identity, direct ledger writes, server clock, expiry, ordering, altered replay and stable allocation');

  // Four separate, normally allocated workouts prove caps are shared across sessions.
  // Seed only this second synthetic account with historical totals near each threshold.
  const capSessions = Array.from({ length: 4 }, () => workout(second));
  const shortWorkout = capSessions[0];
  const shortPlan = plan.slice(0, 1);
  const warmup = db.doc(`profiles/${second.profileId}/move_sessions/${shortWorkout.id}`);
  await warmup.create({ session: { id: shortWorkout.id, phase: 'warmup', status: 'active', routine: 'A', plan: shortPlan, logs: [] } });
  second.fixtures.push(warmup);
  await assert.rejects(call(second, shortWorkout.allocation), { code: 'FAILED_PRECONDITION' });
  shortWorkout.allocation.plan = shortPlan;
  const starts = [];
  for (const entry of capSessions) starts.push(await call(second, entry.allocation));
  assert.equal(starts[0].budgetXp, 8);
  assert.equal(starts[0].plannedSets, 1);
  await sleep(Math.max(0, Math.max(...starts.map(s => s.openedAt)) + 5_025 - Date.now()));
  const utc = new Date();
  const dayKey = utc.toISOString().slice(0, 10);
  utc.setUTCDate(utc.getUTCDate() - (utc.getUTCDay() + 6) % 7);
  const dayRef = second.root.collection('days').doc(dayKey);
  const weekRef = second.root.collection('weeks').doc(utc.toISOString().slice(0, 10));
  async function historicalCounters(day, week) {
    const batch = db.batch();
    batch.set(dayRef, { fitnessXp: day }, { merge: true });
    batch.set(weekRef, { fitnessXp: week }, { merge: true });
    batch.update(second.root, { fitnessXp: week });
    await batch.commit();
  }
  async function capResult(session, limit, fitnessXp, total) {
    const result = await call(second, session.award());
    assert.deepEqual([result.limit, result.fitnessXp, result.totalFitnessXp, result.replayed], [limit, fitnessXp, total, false]);
    assert.equal((await session.doc.collection('awards').doc('0').get()).data().fitnessXp, fitnessXp);
  }
  await historicalCounters(20, 60);
  await capResult(capSessions[0], 'daily', 4, 64);
  await capResult(capSessions[1], 'daily', 0, 64);
  assert.equal((await dayRef.get()).data().fitnessXp, 24);
  await historicalCounters(0, 70);
  await capResult(capSessions[2], 'weekly', 2, 72);
  await capResult(capSessions[3], 'weekly', 0, 72);
  assert.equal((await weekRef.get()).data().fitnessXp, 72);
  assert.equal((await second.root.get()).data().fitnessXp, 72);
  console.log('PASS partial and zero awards at 24 daily and 72 weekly XP across separate workouts (seeded cap fixture)');
  const after = await Promise.all([globalSnapshot(owner), globalSnapshot(second)]);
  assert.deepEqual(after, baseline);
  console.log('PASS sentinel profiles, global XP/levels, VYBE Score, token wallets and account-scoped event rows unchanged');
} finally {
  try {
    const results = await Promise.allSettled(actors.map(cleanup));
    const failures = results.filter(row => row.status === 'rejected');
    if (failures.length) throw new AggregateError(failures.map(row => row.reason), 'Synthetic fixture cleanup failed');
    console.log(`CLEAN ${actors.length} synthetic Auth users and their fixture documents removed`);
  } finally {
    await Promise.all([db.terminate(), new Promise(resolve => server.close(resolve))]);
  }
}
