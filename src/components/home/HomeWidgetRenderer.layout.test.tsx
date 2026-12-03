import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Post } from '@/hooks/useInfinitePosts';
const state = vi.hoisted(() => ({ widgets: [] as any[], retry: vi.fn(), next: vi.fn(), error: false, posts: [] as Post[] }));
vi.mock('@/hooks/useGridLayout', () => ({ useGridLayout: () => ({ config: { widgets: state.widgets } }) }));
vi.mock('@/components/home/HomeEditMode', () => ({ useEditMode: () => ({ isEditing: false, localWidgets: [], orderedEnabledIds: [] }), WidgetGrid: ({ children }: any) => <div>{children}</div> }));
vi.mock('@/components/posts/PostCard', () => ({ PostCard: ({ post }: any) => <article>{post.caption}</article> }));
vi.mock('@/components/stories/StoriesBar', () => ({ StoriesBar: ({ compact }: any) => <div>{compact ? 'Compact stories' : 'Tall stories'}</div> }));
vi.mock('@/components/home/GreetingWidget', () => ({ GreetingWidget: () => <p>Saved greeting</p> }));
vi.mock('@/components/home/WeeklyRhythmBanner', () => ({ WeeklyRhythmBanner: () => null }));
vi.mock('@/components/home/XPStreakWidget', () => ({ XPStreakWidget: () => null }));
vi.mock('@/components/home/DailyBriefWidget', () => ({ DailyBriefWidget: () => null }));
vi.mock('@/components/home/FeedRewardCard', () => ({ FeedRewardCard: () => null }));
vi.mock('@/components/home/CaughtUpScreen', () => ({ CaughtUpScreen: () => null }));
vi.mock('@/components/analytics/CreatorAnalytics', () => ({ CreatorAnalytics: () => null }));
vi.mock('@/components/gamification/BattlePassWidget', () => ({ BattlePassWidget: () => null }));
vi.mock('@/hooks/useDNAPreferences', () => ({ useDNAPreferences: () => ({ data: null }) }));
vi.mock('@/hooks/useShowAds', () => ({ useShowAds: () => ({ showAds: false }) }));
vi.mock('@/hooks/useAheadMediaPreload', () => ({ useAheadMediaPreload: () => undefined }));
vi.mock('@/hooks/useVirtualScrollSlice', () => ({ useVirtualScrollSlice: () => ({ visible: [], visibleStart: 0, paddingTop: 0, paddingBottom: 0, virtualized: false }) }));
vi.mock('@/hooks/useFeedOfflineState', () => ({ useFeedOfflineState: () => ({ isOfflineNoCache: false, showCachedBanner: false }) }));
vi.mock('@/components/ads/FeedAdCard', () => ({ getAdInterval: () => 10 }));
vi.mock('@/lib/appScrollContainer', () => ({ scrollAppTo: vi.fn() }));
vi.mock('@/lib/haptics', () => ({ triggerHaptic: vi.fn() }));
import { HomeWidgetRenderer } from './HomeWidgetRenderer';
function Fixture({ showAreaSwitch = true }: { showAreaSwitch?: boolean }) {
 const [activeTab, setActiveTab] = useState('foryou');
 const common = { customizerOpen: false, activeTab, setActiveTab, showAds: false, navigate: vi.fn(), hasNewPosts: false, clearNewPosts: vi.fn(), handleRefresh: async () => {}, loadMoreRef: vi.fn() };
 const props: any = { ...common };
 for (const prefix of ['forYou', 'global', 'local']) {
   Object.assign(props, { [prefix + 'Posts']: state.posts, [prefix + 'Loading']: false, [prefix + 'Fetching']: false, [prefix + 'Error']: state.error });
 }
 return <MemoryRouter initialEntries={['/home']}><HomeWidgetRenderer {...props} showAreaSwitch={showAreaSwitch} onRetryForYou={state.retry} hasNextForYou onLoadMoreForYou={state.next} /></MemoryRouter>;
}
beforeEach(() => {
 vi.clearAllMocks(); state.error = false;
 state.widgets = ['wallet', 'greeting', 'shop', 'vybe_dna', 'feed', 'stories'].map((id, order) => ({ id, enabled: true, order, colSpan: 2, rowSpan: 2 }));
 state.posts = [{ id: 'post-one', caption: 'The first conversation', type: 'post', media_url: '', author: { id: 'friend' } } as Post];
 vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('keeps stories and feed adjacent ahead of saved promotional widgets without mutating preferences', () => {
 const before = JSON.stringify(state.widgets); render(<Fixture />);
 const stories = document.querySelector('[data-home-section="stories"]')!;
 expect(screen.getByRole('link', { name: 'Social' })).toHaveAttribute('aria-current', 'page');
 expect(stories.previousElementSibling).toContainElement(screen.getByRole('link', { name: /^Fitness ?\(beta\)$/ }));
 expect(stories.nextElementSibling).toHaveAttribute('data-home-section', 'feed');
 expect(screen.getByText('Compact stories')).toBeVisible();
 expect(screen.getAllByRole('article').filter(article => !article.closest('[style*="display: none"]'))).toHaveLength(1);
 expect(screen.queryByRole('link', { name: 'Wallet' })).toBeNull();
 expect(screen.queryByText('Saved greeting')).toBeNull();
 expect(screen.queryByText('Try Friend Link')).toBeNull();
 expect(JSON.stringify(state.widgets)).toBe(before);
 fireEvent.click(screen.getByRole('button', { name: 'Load more' })); expect(state.next).toHaveBeenCalledOnce();
});
it('keeps the area switch out of the invite Home', () => {
 render(<Fixture showAreaSwitch={false} />);
 expect(screen.queryByRole('navigation', { name: 'VYBE areas' })).toBeNull();
});
it('keeps feed tabs working and exposes retry for failed reads rather than a promotional empty state', () => {
 state.posts = []; state.error = true; render(<Fixture />);
 fireEvent.click(screen.getByRole('button', { name: 'Retry' })); expect(state.retry).toHaveBeenCalledOnce();
 expect(screen.queryByText('Find your friends')).toBeNull();
 fireEvent.mouseDown(screen.getByRole('tab', { name: 'Show Global feed' }), { button: 0, ctrlKey: false });
 fireEvent.click(screen.getByRole('tab', { name: 'Show Global feed' }));
 expect(screen.getByRole('tab', { name: 'Show Global feed' })).toHaveAttribute('aria-selected', 'true');
});
