import { onCall, HttpsError } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { db, requireAdmin } from './_shared/admin.js';

/**
 * Admin announcements, written on the server.
 *
 * Firestore rules only let a client write announcements with the `admin` custom
 * claim, but the admin panel (and requireAdmin) also accept `admin` / `owner`
 * rows in user_roles. Owners without the claim saw the composer and every post
 * was rejected. Clients also never set `is_active`, so saved posts stayed hidden,
 * and they wrote one notification per user from the phone. This callable checks
 * admin the same way as every other admin callable, publishes active rows and
 * fans out the inbox notifications in server batches.
 */
type Input = { action?: unknown; id?: unknown; title?: unknown; content?: unknown; image_url?: unknown; media_type?: unknown };
const MEDIA = ['image', 'video', 'gif'];

function text(value: unknown, max: number, label: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed || trimmed.length > max) throw new HttpsError('invalid-argument', `${label} must be 1–${max} characters.`);
  return trimmed;
}
function media(input: Input) {
  const url = input.image_url == null || input.image_url === '' ? null : input.image_url;
  if (url !== null && (typeof url !== 'string' || url.length > 2000 || !/^https:\/\/[^\s"'<>]+$/i.test(url))) throw new HttpsError('invalid-argument', 'Use an https media link.');
  const type = input.media_type == null || input.media_type === '' ? 'image' : input.media_type;
  if (typeof type !== 'string' || !MEDIA.includes(type)) throw new HttpsError('invalid-argument', 'Unsupported media type.');
  return { image_url: url as string | null, media_type: type };
}
function announcementId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new HttpsError('invalid-argument', 'Choose an announcement.');
  return value;
}

async function authorProfileId(store: Firestore, uid: string): Promise<string> {
  const rows = await store.collection('profiles').where('user_id', '==', uid).limit(2).get();
  const live = rows.docs.filter(doc => doc.data().is_deleted !== true && !doc.data().deleted_at);
  if (live.length !== 1) throw new HttpsError('failed-precondition', 'Your admin profile could not be confirmed.');
  return live[0].id;
}

/** One inbox row per member, idempotent per announcement, never for the author. */
export async function fanOutAnnouncement(store: Firestore, id: string, authorId: string, title: string): Promise<number> {
  const writer = store.bulkWriter();
  const now = new Date().toISOString();
  let sent = 0;
  let cursor: string | null = null;
  for (;;) {
    let query = store.collection('profiles').orderBy('__name__').limit(500);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    for (const doc of page.docs) {
      const row = doc.data();
      if (doc.id === authorId || row.is_deleted === true || row.deleted_at) continue;
      void writer.set(store.collection('notifications').doc(`announcement_${id}_${doc.id}`), {
        id: `announcement_${id}_${doc.id}`, user_id: doc.id, actor_id: authorId, type: 'announcement',
        announcement_id: id, title: title.slice(0, 140), read: false, created_at: now,
      });
      sent += 1;
    }
    if (page.size < 500) break;
    cursor = page.docs[page.docs.length - 1].id;
  }
  await writer.close();
  return sent;
}

export async function manageAnnouncementAction(store: Firestore, uid: string, input: Input) {
  const action = input.action;
  if (action === 'create') {
    const title = text(input.title, 140, 'Title');
    const content = text(input.content, 5000, 'Message');
    const author = await authorProfileId(store, uid);
    const ref = store.collection('announcements').doc();
    const now = new Date().toISOString();
    await ref.set({ id: ref.id, title, content, ...media(input), author_id: author, is_active: true, expires_at: null, created_at: now, updated_at: now });
    const notified = await fanOutAnnouncement(store, ref.id, author, title);
    return { id: ref.id, notified };
  }
  const id = announcementId(input.id);
  const ref = store.collection('announcements').doc(id);
  if (!(await ref.get()).exists) throw new HttpsError('not-found', 'That announcement no longer exists.');
  if (action === 'update') {
    await ref.update({ title: text(input.title, 140, 'Title'), content: text(input.content, 5000, 'Message'), ...media(input), updated_at: new Date().toISOString() });
    return { id };
  }
  if (action === 'activate') { await ref.update({ is_active: true, updated_at: new Date().toISOString() }); return { id }; }
  if (action === 'delete') {
    const writer = store.bulkWriter();
    for (const name of ['dismissed_announcements', 'notifications'] as const) {
      const rows = await store.collection(name).where('announcement_id', '==', id).get();
      rows.docs.forEach(doc => { void writer.delete(doc.ref); });
    }
    void writer.delete(ref);
    await writer.close();
    return { id };
  }
  throw new HttpsError('invalid-argument', 'Unknown announcement action.');
}

export const manageAnnouncement = onCall({ region: 'us-central1', timeoutSeconds: 300, memory: '512MiB', cpu: 1, concurrency: 4, maxInstances: 5 },
  async request => manageAnnouncementAction(db, await requireAdmin(request), (request.data ?? {}) as Input));
