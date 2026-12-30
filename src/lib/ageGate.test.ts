import { beforeEach, describe, expect, it } from 'vitest';
import { checkSignupAge, clearSignupBirthday, isSignupBlocked, readSignupBirthday, toDateOnly } from './ageGate';

const now = new Date(2026, 11, 30, 12);

describe('signup age gate', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

  it('accepts someone on their 13th birthday and carries the date to onboarding', () => {
    expect(checkSignupAge('2013-12-30', now)).toBe('ok');
    expect(toDateOnly(readSignupBirthday()!)).toBe('2013-12-30');
    clearSignupBirthday();
    expect(readSignupBirthday()).toBeNull();
  });

  it('blocks the day before the 13th birthday and does not store the birthday', () => {
    expect(checkSignupAge('2013-12-31', now)).toBe('blocked');
    expect(readSignupBirthday()).toBeNull();
    expect(JSON.stringify({ ...localStorage })).not.toContain('2013');
  });

  it('keeps blocking when a new date is tried, then expires', () => {
    checkSignupAge('2020-01-01', now);
    expect(checkSignupAge('1990-01-01', now)).toBe('blocked');
    expect(isSignupBlocked(now.getTime() + 25 * 60 * 60 * 1000)).toBe(false);
  });

  it.each(['', '2001-02-30', '2030-01-01', '1800-01-01'])('asks again for %j without blocking', value => {
    expect(checkSignupAge(value, now)).toBe('invalid');
    expect(isSignupBlocked(now.getTime())).toBe(false);
  });
});
