import { expect, it } from 'vitest';
import { accountDeletionError } from './accountDeletionErrors';

it.each(['internal', 'not-found', 'unavailable', 'deadline-exceeded'])('explains a %s service failure without raw infrastructure details', name => {
  expect(accountDeletionError({ name, message: 'internal [0]' })).toContain('No change has been confirmed');
  expect(accountDeletionError({ name, message: 'internal [0]' })).not.toContain('[0]');
});
it('recognizes an older transport error that has no code', () => {
  expect(accountDeletionError({ message: 'internal [0]' })).toContain('contact support');
});
it('preserves a specific revision conflict rather than calling it an outage', () => {
  expect(accountDeletionError({ name: 'aborted', message: 'The request changed. Refresh its status.' })).toBe('The request changed. Refresh its status.');
});
it('directs an expired session back to sign-in', () => {
  expect(accountDeletionError({ code: 'functions/unauthenticated' })).toContain('Sign in again');
});
