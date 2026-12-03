import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ comments: [] as Array<Record<string, unknown>>, mutateAsync: vi.fn() }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1' }, profile: { id: 'p1', user_id: 'u1', username: 'alice', avatar_url: null } }) }));
vi.mock('@/hooks/useProfileAccount', () => ({ useProfileAccount: () => ({ session: { uid: 'u1', epoch: 1 }, profile: { id: 'p1' } }) }));
vi.mock('@/hooks/useDraftContinuationGuard', () => ({ useDraftContinuationGuard: () => () => () => true }));
vi.mock('@/hooks/useComments', () => ({
  useComments: () => ({ data: state.comments, isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), hasNextPage: false, fetchNextPage: vi.fn(), isFetchingNextPage: false }),
  useCreateComment: () => ({ mutateAsync: state.mutateAsync }),
  useDeleteComment: () => ({ mutate: vi.fn() }),
  useLikeComment: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/components/chat/GifPicker', () => ({ GifPicker: () => null }));
vi.mock('@/components/ai/AICommentSuggestions', () => ({ AICommentSuggestions: () => null }));
vi.mock('./CommentThread', () => ({ CommentThread: ({ comment }: { comment: { text: string } }) => <p>saved: {comment.text}</p> }));
vi.mock('@/lib/firebase', () => ({ db: { from: () => ({ select: () => ({ ilike: () => ({ limit: async () => ({ data: [] }) }) }) }) } }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
import { CommentSheet } from './CommentSheet';

beforeEach(() => { state.comments = []; state.mutateAsync.mockReset(); });
afterEach(cleanup);
const open = () => render(<CommentSheet postId="post1" authorId="author" commentCount={2} isOpen onClose={vi.fn()} />);

describe('comment sheet posting', () => {
  it('shows the comment and clears the box at once, then swaps in the saved one', async () => {
    let finish!: (value: { id: string }) => void;
    state.mutateAsync.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const view = open();
    expect(screen.getByText('2 comments')).toBeTruthy();
    const box = screen.getByRole('textbox', { name: 'Comment' }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'nice one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));
    expect(box.value).toBe('');
    expect(screen.getByText('nice one')).toBeTruthy();
    expect(screen.getByText('Posting…')).toBeTruthy();
    expect(screen.getByText('3 comments')).toBeTruthy();
    await act(async () => { finish({ id: 'c9' }); });
    state.comments = [{ id: 'c9', text: 'nice one', user: { id: 'p1', username: 'alice', avatar_url: null } }];
    view.rerender(<CommentSheet postId="post1" authorId="author" commentCount={2} isOpen onClose={vi.fn()} />);
    expect(screen.queryByText('Posting…')).toBeNull();
    expect(screen.getByText('saved: nice one')).toBeTruthy();
  });
  it('keeps a failed comment with retry, and returns blocked text to the box', async () => {
    state.mutateAsync.mockRejectedValueOnce(new Error('Missing or insufficient permissions'));
    open();
    const box = screen.getByRole('textbox', { name: 'Comment' }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'hello' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Post comment' })); });
    expect(screen.getByText("Couldn't post. Check your connection.")).toBeTruthy();
    state.mutateAsync.mockResolvedValueOnce({ id: 'c1' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
    expect(state.mutateAsync).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Posting…')).toBeTruthy();
    state.mutateAsync.mockRejectedValueOnce(new Error('Comment contains blocked content'));
    fireEvent.change(box, { target: { value: 'bad words' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Post comment' })); });
    expect(box.value).toBe('bad words');
  });
});
