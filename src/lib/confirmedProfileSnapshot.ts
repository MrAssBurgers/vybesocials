/**
 * Last server-confirmed profile for a returning account, so the app can open
 * at once while `ensureAccountProfile` re-checks ownership in the background.
 *
 * It is written only after a checked setup receipt and is bound to the exact
 * Firebase UID and Auth account creation time (the account incarnation). A
 * reused UID, another account, an unfinished onboarding or an old snapshot is
 * never used. It grants nothing server-side: Firestore rules and callables
 * still check the real binding, and a definitive rejection clears it.
 */
const KEY = 'vybe-confirmed-profile-v1';
export const CONFIRMED_PROFILE_SNAPSHOT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Private details stay off disk; the confirmed reply restores them seconds later. */
const PRIVATE_FIELDS = ['date_of_birth', 'birthday', 'email', 'phone', 'phone_number'];

type Snapshot = { v: 1; uid: string; auth_created_at_ms: number; saved_at_ms: number; profile: Record<string, unknown> };

/** Auth account creation time in ms, or null when the SDK has not reported it. */
export function authCreatedAtMs(user: { uid?: string; metadata?: { creationTime?: string } } | null | undefined, uid: string): number | null {
  if (!user || user.uid !== uid) return null;
  const ms = Date.parse(user.metadata?.creationTime || '');
  return Number.isSafeInteger(ms) && ms > 0 ? ms : null;
}

export function saveConfirmedProfileSnapshot(confirmed: object, uid: string, createdAtMs: number | null, now = Date.now()): void {
  const profile = confirmed as { id?: unknown; user_id?: unknown; onboarding_completed?: unknown } & Record<string, unknown>;
  try {
    // Only a finished, owned profile can open the app before the server answers.
    if (!createdAtMs || profile.user_id !== uid || typeof profile.id !== 'string' || !profile.id || profile.onboarding_completed !== true) {
      localStorage.removeItem(KEY);
      return;
    }
    const stored: Record<string, unknown> = { ...profile };
    for (const field of PRIVATE_FIELDS) delete stored[field];
    const snapshot: Snapshot = { v: 1, uid, auth_created_at_ms: createdAtMs, saved_at_ms: now, profile: stored };
    localStorage.setItem(KEY, JSON.stringify(snapshot));
  } catch { /* Storage is optional; startup then waits for the server as before. */ }
}

export function readConfirmedProfileSnapshot<T>(uid: string, createdAtMs: number | null, now = Date.now()): T | null {
  if (!uid || !createdAtMs) return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Snapshot> | null;
    const profile = parsed?.profile;
    if (!parsed || parsed.v !== 1 || parsed.uid !== uid || parsed.auth_created_at_ms !== createdAtMs) return null;
    if (typeof parsed.saved_at_ms !== 'number' || now - parsed.saved_at_ms > CONFIRMED_PROFILE_SNAPSHOT_MAX_AGE_MS || parsed.saved_at_ms > now + 60_000) return null;
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return null;
    if (profile.user_id !== uid || typeof profile.id !== 'string' || !profile.id || profile.onboarding_completed !== true) return null;
    if (typeof profile.username !== 'string' || !profile.username) return null;
    return profile as T;
  } catch {
    return null;
  }
}

export function clearConfirmedProfileSnapshot(): void {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
