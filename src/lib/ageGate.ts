import { calculateAgeFromDateOfBirth } from '@/lib/adPrivacy';

export const MINIMUM_AGE = 13;
export const AGE_BLOCKED_MESSAGE = "You can't create a VYBE account right now.";

const BLOCK_KEY = 'vybe-signup-unavailable-until';
const BIRTHDAY_KEY = 'vybe-signup-birthday';
const BLOCK_MS = 24 * 60 * 60 * 1000;

/** Local calendar date. `toISOString()` shifts the day for zones east of UTC. */
export function toDateOnly(date: Date): string {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

/** Remembers only that signup was declined, never the child's birthday. */
export function blockSignup(now = Date.now()): void {
  try {
    sessionStorage.removeItem(BIRTHDAY_KEY);
    localStorage.setItem(BLOCK_KEY, String(now + BLOCK_MS));
  } catch { /* storage unavailable: the current attempt is still refused */ }
}

export function isSignupBlocked(now = Date.now()): boolean {
  try {
    return Number(localStorage.getItem(BLOCK_KEY)) > now;
  } catch {
    return false;
  }
}

export type SignupAgeResult = 'ok' | 'invalid' | 'blocked';

/** Runs before signup sends anything. A second try with another date stays blocked. */
export function checkSignupAge(birthday: string, now = new Date()): SignupAgeResult {
  if (isSignupBlocked(now.getTime())) return 'blocked';
  const age = calculateAgeFromDateOfBirth(birthday, now);
  if (age === null || age > 120) return 'invalid';
  if (age < MINIMUM_AGE) {
    blockSignup(now.getTime());
    return 'blocked';
  }
  try { sessionStorage.setItem(BIRTHDAY_KEY, birthday); } catch { /* onboarding asks again */ }
  return 'ok';
}

/** Birthday given at signup, so onboarding does not have to ask twice. */
export function readSignupBirthday(): Date | null {
  try {
    const value = sessionStorage.getItem(BIRTHDAY_KEY) || '';
    if (calculateAgeFromDateOfBirth(value) === null) return null;
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  } catch {
    return null;
  }
}

export function clearSignupBirthday(): void {
  try { sessionStorage.removeItem(BIRTHDAY_KEY); } catch { /* ignore */ }
}
