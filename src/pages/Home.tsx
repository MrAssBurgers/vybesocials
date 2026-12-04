import { canUseMove } from '@/features/move/movePreview';
import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { shouldOpenFitnessFirst } from '@/components/home/VybeAreas';
import { useQueryClient } from '@tanstack/react-query';
import { useInfiniteFollowingPosts, usePersonalizedFeed } from '@/hooks/useInfinitePosts';
import { useSocialFeed } from '@/hooks/useSocialFeed';
import { FeedWindowControl } from '@/components/feed/FeedWindowControl';
import { mergeFeedWindowPosts } from '@/lib/mergeFeedWindowPosts';
import { LocalLocationControl } from '@/components/home/LocalLocationControl';
import { useLocalFeed } from '@/hooks/useLocalFeed';
import type { Post } from '@/hooks/useInfinitePosts';
import { useDNAPreferences } from '@/hooks/useDNAPreferences';
import { useNewPostsBanner } from '@/hooks/usePostsRealtime';
import { releaseFeedOrder, useStableFeedOrder } from '@/hooks/useStableFeedOrder';
import { useShowAds } from '@/hooks/useShowAds';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/lib/auth';
import { getEffectiveProfileId } from '@/lib/profileCache';
import { mergedFeedPending, shouldShowFeedRefreshing, shouldShowFeedSkeleton } from '@/lib/cacheFirstLoading';
import { hasActiveReferral, isInviteEntryMode } from '@/lib/referral';
import { GlobalEventBanner } from '@/components/events/GlobalEventBanner';
import { HomeEditModeProvider } from '@/components/home/HomeEditMode';
import { HomeWidgetRenderer } from '@/components/home/HomeWidgetRenderer';
import { scrollAppTo } from '@/lib/appScrollContainer';
import { usePageMeta } from '@/hooks/usePageMeta';

// Lazy load heavy components that aren't needed for initial render
const AnnouncementModal = lazy(() => import('@/components/announcements/AnnouncementModal').then(m => ({ default: m.AnnouncementModal })));
const WeeklyRecapModal = lazy(() => import('@/components/recap/WeeklyRecapModal').then(m => ({ default: m.WeeklyRecapModal })));

// DNA preference scoring - boost/reduce based on tag matching
function getDNAScore(post: Post, boostSet: Set<string>, reduceSet: Set<string>): number {
  let score = 0;
  const tags = (post.tags || []).map(t => t.toLowerCase());
  const caption = (post.caption || '').toLowerCase();
  for (const tag of tags) {
    if (boostSet.has(tag)) score += 2;
    if (reduceSet.has(tag)) score -= 2;
  }
  // Also check caption for topic keywords
  for (const topic of boostSet) if (caption.includes(topic)) score += 1;
  for (const topic of reduceSet) if (caption.includes(topic)) score -= 1;
  return score;
}

interface HomePageProps {
  isInviteMode?: boolean;
}

function useHomePageMeta() {
  usePageMeta({
    title: 'VYBE — The Next Generation Social Platform',
    description: 'Your VYBE home feed: fresh clips, stories, and posts from friends and creators, personalized by VYBE DNA. Real people, real vibes, no algorithm chaos.',
    canonicalPath: '/home',
  });
}

export default function HomePage({ isInviteMode = false }: HomePageProps) {
  useHomePageMeta();
  const navigate = useNavigate();
  const { user, profile, loading: authLoading, refreshProfile } = useAuth();
  const profileId = getEffectiveProfileId(profile?.id);
  const [activeTab, setActiveTab] = useState('foryou');
  // People who chose Fitness as their start area land there when the app opens.
  useEffect(() => {
    if (!isInviteMode && user?.id && canUseMove(user.id) && shouldOpenFitnessFirst(user.id)) navigate('/workout', { replace: true });
  }, [user?.id, isInviteMode, navigate]);
  const { showAds } = useShowAds();
  const { hasNewPosts, clearNewPosts } = useNewPostsBanner();
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const { data: dnaPrefs } = useDNAPreferences();
  
  // Only fetch feeds for the active tab to reduce concurrent DB load
  const isForYouTab = activeTab === 'foryou';
  const isGlobalTab = activeTab === 'global';
  const isLocalTab = activeTab === 'local';

  // Personalized feed — only while For You tab is active
  const {
    data: forYouData,
    isPending: forYouPending,
    isError: forYouError,
    isFetching: forYouFetching,
    fetchNextPage: fetchNextForYou,
    hasNextPage: hasNextForYou,
    isFetchingNextPage: isFetchingNextForYou,
    refetch: refetchForYou,
    hasMoreWindow: moreForYouWindow, advanceWindow: advanceForYouWindow,
    hasPreviousWindow: previousForYou, previousWindow: backForYou, restartWindow: restartForYou,
    windowIndex: forYouWindowIndex,
  } = usePersonalizedFeed(undefined, { enabled: isForYouTab });

  // Following feed — merged into For You only when that tab is active
  const {
    data: followingData,
    isError: followingError,
    isPending: followingPending,
    isFetching: followingFetching,
    fetchNextPage: fetchNextFollowing,
    hasNextPage: hasNextFollowing,
    isFetchingNextPage: isFetchingNextFollowing,
    refetch: refetchFollowing,
    hasMoreWindow: moreFollowingWindow, advanceWindow: advanceFollowingWindow,
    hasPreviousWindow: previousFollowing, previousWindow: backFollowing, restartWindow: restartFollowing,
    windowIndex: followingWindowIndex,
  } = useInfiniteFollowingPosts(undefined, { enabled: isForYouTab && !!profileId });

  const {
    data: globalData,
    isPending: globalPending,
    isError: globalError,
    isFetching: globalFetching,
    fetchNextPage: fetchNextGlobal,
    hasNextPage: hasNextGlobal,
    isFetchingNextPage: isFetchingNextGlobal,
    refetch: refetchGlobal,
    hasMoreWindow: moreGlobalWindow, advanceWindow: advanceGlobalWindow,
    hasPreviousWindow: previousGlobal, previousWindow: backGlobal, restartWindow: restartGlobal,
  } = useSocialFeed('post', isGlobalTab);

  const {
    localLocation,
    data: localData,
    isPending: localPending,
    isError: localError,
    isFetching: localFetching,
    fetchNextPage: fetchNextLocal,
    hasNextPage: hasNextLocal,
    isFetchingNextPage: isFetchingNextLocal,
    refetch: refetchLocal,
    hasMoreWindow: moreLocalWindow, advanceWindow: advanceLocalWindow,
    hasPreviousWindow: previousLocal, previousWindow: backLocal, restartWindow: restartLocal,
  } = useLocalFeed({ enabled: isLocalTab });

  const queryClient = useQueryClient();
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [orderVersion, setOrderVersion] = useState(0);
  const orderKey = (tab: string) => JSON.stringify(['home-feed-order', profileId, tab]);
  const freshForYouPosts = useMemo(() => {
    const merged = mergeFeedWindowPosts([
      { windowIndex: followingWindowIndex, pages: followingData?.pages },
      { windowIndex: forYouWindowIndex, pages: forYouData?.pages },
    ]);

    // Apply DNA content preferences (client-side boost/reduce)
    if (dnaPrefs) {
      const boostSet = new Set((dnaPrefs.boost_topics || []).map(t => t.toLowerCase()));
      const reduceSet = new Set((dnaPrefs.reduce_topics || []).map(t => t.toLowerCase()));

      // Score posts: boost matching tags higher, reduce matching tags lower
      merged.sort((a, b) => {
        const aScore = getDNAScore(a, boostSet, reduceSet);
        const bScore = getDNAScore(b, boostSet, reduceSet);
        if (aScore !== bScore) return bScore - aScore;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    } else {
      // Default: sort by date descending
      merged.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }

    return merged;
  }, [forYouData, followingData, forYouWindowIndex, followingWindowIndex, dnaPrefs]);

  const freshLocalPosts = useMemo(() =>
    localData?.pages.flatMap(page => page.posts) || [],
    [localData]
  );

  const freshGlobalPosts = useMemo(() =>
    globalData?.pages.flatMap(page => page.posts) || [],
    [globalData]
  );
  // The feed stays still between pulls: background reads never add or reorder posts.
  const forYouPosts = useStableFeedOrder(orderKey('for-you'), freshForYouPosts, orderVersion);
  const localPosts = useStableFeedOrder(orderKey('local'), freshLocalPosts, orderVersion);
  const globalPosts = useStableFeedOrder(orderKey('global'), freshGlobalPosts, orderVersion);

  const forYouFeedLoading = shouldShowFeedSkeleton(
    forYouPosts.length,
    mergedFeedPending(forYouPosts.length, [forYouPending, followingPending]),
  );
  const forYouFeedRefreshing = shouldShowFeedRefreshing(
    forYouPosts.length,
    forYouFetching || followingFetching,
    mergedFeedPending(forYouPosts.length, [forYouPending, followingPending]),
  );
  const globalFeedLoading = shouldShowFeedSkeleton(globalPosts.length, globalPending);
  const globalFeedRefreshing = shouldShowFeedRefreshing(globalPosts.length, globalFetching, globalPending);
  const localFeedLoading = shouldShowFeedSkeleton(localPosts.length, localPending);
  const localFeedRefreshing = shouldShowFeedRefreshing(localPosts.length, localFetching, localPending);

  // Escape hatch: stop infinite skeleton if fetch hangs >8s.
  // Do not refetch on the first paint — that restarts the request already in flight.
  useEffect(() => {
    if (!isForYouTab || forYouPosts.length > 0) return;
    if (!forYouPending && !followingPending) return;
    const t = window.setTimeout(() => {
      void refetchForYou();
      if (profileId) void refetchFollowing();
    }, 8000);
    return () => window.clearTimeout(t);
  }, [
    isForYouTab,
    forYouPosts.length,
    forYouPending,
    followingPending,
    profileId,
    refetchForYou,
    refetchFollowing,
  ]);

  // Pull to refresh
  const handleRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await refreshFeed();
      // Release only after the fresh posts are in, then show them in their new order.
      releaseFeedOrder(orderKey(activeTab === 'global' ? 'global' : activeTab === 'local' ? 'local' : 'for-you'));
      setOrderVersion(version => version + 1);
    } finally { setPullRefreshing(false); }
   
  }, [activeTab, profileId, queryClient, refetchForYou, refetchGlobal, refetchFollowing, refetchLocal, clearNewPosts, localLocation.location]);
  const refreshFeed = async () => {
    clearNewPosts();
    if (activeTab === 'global') {
      queryClient.invalidateQueries({ queryKey: ['social-feed'] });
      await refetchGlobal();
    } else if (activeTab === 'local') {
      queryClient.invalidateQueries({ queryKey: ['social-feed'] });
      if (localLocation.location) await refetchLocal();
    } else {
      queryClient.invalidateQueries({ queryKey: ['personalized-feed-v2'] });
      queryClient.invalidateQueries({ queryKey: ['infinite-following-posts'] });
      await Promise.all([refetchForYou(), refetchFollowing()]);
    }
  };

  // Infinite scroll observer - use refs for current values to avoid recreating callback
  const observerRef = useRef<IntersectionObserver | null>(null);
  const loadMoreNodeRef = useRef<HTMLDivElement | null>(null);
  
  // Store current fetch state in refs to avoid stale closures
  const fetchStateRef = useRef({
    activeTab,
    hasNextForYou,
    hasNextFollowing,
    hasNextGlobal,
    hasNextLocal,
    isFetchingNextForYou,
    isFetchingNextFollowing,
    isFetchingNextGlobal,
    isFetchingNextLocal,
  });
  
  useEffect(() => {
    fetchStateRef.current = {
      activeTab,
      hasNextForYou,
      hasNextFollowing,
      hasNextGlobal,
      hasNextLocal,
      isFetchingNextForYou,
      isFetchingNextFollowing,
      isFetchingNextGlobal,
      isFetchingNextLocal,
    };
  }, [activeTab, hasNextForYou, hasNextFollowing, hasNextGlobal, hasNextLocal, isFetchingNextForYou, isFetchingNextFollowing, isFetchingNextGlobal, isFetchingNextLocal]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
           const state = fetchStateRef.current;
          if (state.activeTab === 'foryou') {
            if (state.hasNextForYou && !state.isFetchingNextForYou) fetchNextForYou();
            if (state.hasNextFollowing && !state.isFetchingNextFollowing) fetchNextFollowing();
          } else if (state.activeTab === 'global' && state.hasNextGlobal && !state.isFetchingNextGlobal) {
            fetchNextGlobal();
          } else if (state.activeTab === 'local' && state.hasNextLocal && !state.isFetchingNextLocal) {
            fetchNextLocal();
          }
        }
      },
      { rootMargin: '400px', threshold: 0 }
    );

    observerRef.current = observer;
    if (loadMoreNodeRef.current) observer.observe(loadMoreNodeRef.current);

    return () => {
      observer.disconnect();
      observerRef.current = null;
    };
  }, [fetchNextForYou, fetchNextFollowing, fetchNextGlobal, fetchNextLocal]);

  const loadMoreRef = useCallback((node: HTMLDivElement | null) => {
    // Disconnect from previous node
    if (loadMoreNodeRef.current && observerRef.current) {
      observerRef.current.unobserve(loadMoreNodeRef.current);
    }
    
    loadMoreNodeRef.current = node;
    
    // Observe new node
    if (node && observerRef.current) {
      observerRef.current.observe(node);
    }
  }, []);

  // Only redirect authenticated users to onboarding if DB says incomplete (not stale disk cache).
  const onboardingCheckedRef = useRef(false);
  useEffect(() => {
    if (authLoading || !user || isInviteMode) return;
    // One fresh-profile check per session — not on every Home visit.
    if (onboardingCheckedRef.current) return;
    onboardingCheckedRef.current = true;

    let cancelled = false;
    void (async () => {
      // Joins the startup profile check when it is still running (one request per open).
      const fresh = await refreshProfile({ reuseStartupCheck: true });
      if (cancelled || !fresh) return;

      if (fresh.onboarding_completed !== false) return;

      if (hasActiveReferral() || isInviteEntryMode()) {
        console.log('[Home] Skipping profile redirect - active referral/invite in progress');
        return;
      }
      if (document.body.hasAttribute('data-story-upload-active')) {        return;
      }      console.log('[Home] Profile explicitly has onboarding_completed=false, redirecting...');
      navigate('/onboarding');
    })();

    return () => { cancelled = true; };
  }, [authLoading, user?.id, navigate, isInviteMode, refreshProfile]);

  return (
    <AppLayout>
      <HomeEditModeProvider toolsOnly editing={customizerOpen} onEditingChange={setCustomizerOpen}>
        <div
          className="home-shell max-w-xl mx-auto min-h-full min-h-[100dvh]"
          data-tutorial="tutorial-welcome-center"
        >
          {/* Announcement Modal */}
          <Suspense fallback={null}>
            <AnnouncementModal />
          </Suspense>
          {/* Global Events Banner */}
          <GlobalEventBanner />


          {/* Dynamic ordered widget list */}
          <HomeWidgetRenderer
            showAreaSwitch={canUseMove(user?.id) && !isInviteMode}
            customizerOpen={customizerOpen}
            onCustomize={() => setCustomizerOpen(true)}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            showAds={showAds}
            navigate={navigate}
            hasNewPosts={hasNewPosts}
            clearNewPosts={clearNewPosts}
            handleRefresh={handleRefresh}
            forYouPosts={forYouPosts}
            forYouLoading={forYouFeedLoading}
            forYouRefreshing={pullRefreshing && forYouFeedRefreshing}
            forYouError={forYouError || followingError}
            onRetryForYou={() => { refetchForYou(); refetchFollowing(); }}
            forYouFetching={forYouFetching || followingFetching}
            isFetchingNextForYou={isFetchingNextForYou || isFetchingNextFollowing}
            hasNextForYou={hasNextForYou || hasNextFollowing}
            forYouWindowControls={(!hasNextForYou && !hasNextFollowing && (moreForYouWindow || moreFollowingWindow)) || previousForYou || previousFollowing ? <FeedWindowControl disabled={forYouFetching || followingFetching}
              onContinue={!hasNextForYou && !hasNextFollowing && (moreForYouWindow || moreFollowingWindow) ? () => { if (moreForYouWindow) void advanceForYouWindow().catch(() => {}); if (moreFollowingWindow) void advanceFollowingWindow().catch(() => {}); scrollAppTo(0, 'auto'); } : undefined}
              onNewer={previousForYou || previousFollowing ? () => { if (previousForYou) backForYou(); if (previousFollowing) backFollowing(); scrollAppTo(0, 'auto'); } : undefined}
              onRestart={previousForYou || previousFollowing ? () => { restartForYou(); restartFollowing(); scrollAppTo(0, 'auto'); } : undefined} /> : undefined}
            onLoadMoreForYou={() => {
              if (hasNextForYou && !isFetchingNextForYou) void fetchNextForYou();
              if (hasNextFollowing && !isFetchingNextFollowing) void fetchNextFollowing();
            }}
            globalPosts={globalPosts}
            globalLoading={globalFeedLoading}
            globalRefreshing={pullRefreshing && globalFeedRefreshing}
            globalError={globalError}
            onRetryGlobal={() => refetchGlobal()}
            globalFetching={globalFetching}
            isFetchingNextGlobal={isFetchingNextGlobal}
            hasNextGlobal={hasNextGlobal}
            globalWindowControls={moreGlobalWindow || previousGlobal ? <FeedWindowControl disabled={globalFetching} onContinue={moreGlobalWindow ? () => { void advanceGlobalWindow().catch(() => {}); scrollAppTo(0, 'auto'); } : undefined} onNewer={previousGlobal ? () => { backGlobal(); scrollAppTo(0, 'auto'); } : undefined} onRestart={previousGlobal ? () => { restartGlobal(); scrollAppTo(0, 'auto'); } : undefined} /> : undefined}
            onLoadMoreGlobal={() => { if (hasNextGlobal && !isFetchingNextGlobal) void fetchNextGlobal(); }}
            localControls={<LocalLocationControl location={localLocation} />}
            localReady={!!localLocation.location}
            localPosts={localPosts}
            localLoading={localFeedLoading}
            localRefreshing={pullRefreshing && localFeedRefreshing}
            localError={localError}
            onRetryLocal={() => refetchLocal()}
            localFetching={localFetching}
            isFetchingNextLocal={isFetchingNextLocal}
            hasNextLocal={hasNextLocal}
            localWindowControls={moreLocalWindow || previousLocal ? <FeedWindowControl disabled={localFetching} onContinue={moreLocalWindow ? () => { void advanceLocalWindow().catch(() => {}); scrollAppTo(0, 'auto'); } : undefined} onNewer={previousLocal ? () => { backLocal(); scrollAppTo(0, 'auto'); } : undefined} onRestart={previousLocal ? () => { restartLocal(); scrollAppTo(0, 'auto'); } : undefined} /> : undefined}
            onLoadMoreLocal={() => { if (hasNextLocal && !isFetchingNextLocal) void fetchNextLocal(); }}
            loadMoreRef={loadMoreRef}
          />


        </div>
      </HomeEditModeProvider>

      {/* Weekly Recap */}
      <Suspense fallback={null}>
        <WeeklyRecapModal />
      </Suspense>
    </AppLayout>
  );
}
