import { describe, expect, it } from 'vitest';
import { getCommentSendFailure } from './commentPending';

describe('comment send failures', () => {
  it('hands blocked text back and keeps other failures retryable', () => {
    expect(getCommentSendFailure(new Error('Comment blocked by safety check'))).toBe('blocked');
    expect(getCommentSendFailure(new Error('Missing or insufficient permissions'))).toBe("Couldn't post. Check your connection.");
    expect(getCommentSendFailure(new Error('Comments are turned off for this post.'))).toBe('Comments are turned off for this post.');
    expect(getCommentSendFailure(undefined)).toBe("Couldn't post. Check your connection.");
  });
});
