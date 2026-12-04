import { describe, expect, it } from 'vitest';
import { getNextMidnight, getNextMonday } from './useChallengeCountdown';

describe('challenge reset countdown', () => {
  it('counts to the UTC day and UTC Monday the server rotates on', () => {
    const now = new Date('2026-12-04T04:53:00Z'); // Thursday 10:53 PM in Texas, already Friday in UTC
    expect(getNextMidnight(now).toISOString()).toBe('2026-12-05T00:00:00.000Z');
    expect(getNextMonday(now).toISOString()).toBe('2026-12-07T00:00:00.000Z');
    expect(getNextMonday(new Date('2026-12-07T01:00:00Z')).toISOString()).toBe('2026-12-14T00:00:00.000Z');
  });
});
