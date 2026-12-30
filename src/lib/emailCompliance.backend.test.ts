import { describe, expect, it } from 'vitest';
import { emailCategory, isSuppressed, isValidUnsubscribeToken, unsubscribeToken, withMarketingFooter } from '../../functions/src/_shared/emailCompliance';

const env = { UNSUBSCRIBE_SECRET: 'test-secret', EMAIL_POSTAL_ADDRESS: '1 Test St <Unit 2>' };
const body = { subject: 'News', html: '<p>Hi</p>', text: 'Hi' };

describe('marketing email rules', () => {
  it('treats unknown and free-form email as marketing', () => {
    expect(emailCategory('generic')).toBe('marketing');
    expect(emailCategory(undefined)).toBe('marketing');
    expect(emailCategory('reset_password')).toBe('transactional');
    expect(emailCategory(undefined, 'transactional')).toBe('transactional');
  });

  it('adds the address, opt-out link and one-click headers', () => {
    const sent = withMarketingFooter(body, 'a+b@example.com', env);
    expect(sent.html).toContain('1 Test St &lt;Unit 2&gt;');
    expect(sent.text).toContain('/api/email-unsubscribe?e=a%2Bb%40example.com&t=');
    expect(sent.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it.each([{}, { ...env, EMAIL_POSTAL_ADDRESS: ' ' }, { ...env, UNSUBSCRIBE_SECRET: 'change-me' }])('refuses incomplete configuration %#', bad => {
    expect(() => withMarketingFooter(body, 'a@example.com', bad)).toThrow('Marketing email is off');
  });

  it('accepts only the matching token and never one from the old default secret', () => {
    const token = unsubscribeToken('A@example.com', env)!;
    expect(isValidUnsubscribeToken('a@example.com', token, env)).toBe(true);
    expect(isValidUnsubscribeToken('b@example.com', token, env)).toBe(false);
    expect(isValidUnsubscribeToken('a@example.com', 'x', env)).toBe(false);
    expect(isValidUnsubscribeToken('a@example.com', token, { UNSUBSCRIBE_SECRET: 'change-me' })).toBe(false);
  });

  it('keeps account email working after a marketing opt-out', () => {
    expect(isSuppressed('unsubscribed', 'transactional')).toBe(false);
    expect(isSuppressed('unsubscribed', 'marketing')).toBe(true);
    expect(isSuppressed('bounce', 'transactional')).toBe(true);
  });
});
