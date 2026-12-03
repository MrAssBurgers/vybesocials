import { describe, expect, it } from 'vitest';
import { releaseFeedOrder, stableFeedOrder } from './useStableFeedOrder';

const posts = (...ids: string[]) => ids.map(id => ({ id, text: id + '!' }));
const ids = (list: Array<{ id: string }>) => list.map(post => post.id);

describe('Home feed stays still between pulls', () => {
  it('ignores new posts on top and reordering from background reads, but updates content', () => {
    const key = 'feed-a';
    expect(ids(stableFeedOrder(key, posts('a', 'b', 'c')))).toEqual(['a', 'b', 'c']);
    const fresh = [{ id: 'new', text: 'new' }, { id: 'c', text: 'edited' }, { id: 'a', text: 'a!' }, { id: 'b', text: 'b!' }];
    const shown = stableFeedOrder(key, fresh);
    expect(ids(shown)).toEqual(['a', 'b', 'c']);
    expect(shown[2].text).toBe('edited');
  });
  it('drops posts that are no longer allowed and still appends the next page', () => {
    const key = 'feed-b';
    stableFeedOrder(key, posts('a', 'b', 'c'));
    expect(ids(stableFeedOrder(key, posts('a', 'c', 'd', 'e')))).toEqual(['a', 'c', 'd', 'e']);
  });
  it('shows fresh order after a pull releases it, and re-holds after a full window change', () => {
    const key = 'feed-c';
    stableFeedOrder(key, posts('a', 'b'));
    releaseFeedOrder(key);
    expect(ids(stableFeedOrder(key, posts('z', 'a', 'b')))).toEqual(['z', 'a', 'b']);
    expect(ids(stableFeedOrder(key, posts('x', 'y')))).toEqual(['x', 'y']);
    expect(ids(stableFeedOrder(key, posts('w', 'x', 'y'), Date.now() + 31 * 60_000))).toEqual(['w', 'x', 'y']);
  });
});
