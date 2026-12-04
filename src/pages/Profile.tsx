import { PostListReadStatus } from '@/components/posts/PostListReadStatus';
import { AvatarImg } from '@/components/ui/avatar';
import { useRemoveSavedPost } from '@/hooks/useSavedPosts';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Grid, Film, Bookmark, Package, Play, Pin } from 'lucide-react';
import { VideoThumbnail } from '@/components/ui/VideoThumbnail';
import { useSignedUrl } from '@/hooks/useSignedUrl';
import { cn } from '@/lib/utils';
import { useProfileByUsername, useUpdateAvatar } from '@/hooks/useProfile';
import { getCachedProfile, getCachedProfileByUsername } from '@/lib/profileCache';
import { usePosts } from '@/hooks/usePosts';
import { useSavedPosts } from '@/hooks/useSavedPosts';
import { useAuth } from '@/lib/auth';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAppBackground } from '@/components/layout/AppBackground';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { ClipsGrid } from '@/components/posts/ClipsGrid';
import { PrivatePostTag } from '@/components/posts/PrivatePostTag';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { useUserRoleById } from '@/hooks/useUserRoleById';
import { GuestJoinBanner } from '@/components/growth/GuestJoinBanner';
import { useIsModOrAdmin, ModeratorDialogs } from '@/components/moderation/ModeratorActionsMenu';
import { PremiumMemeBanDialog } from '@/components/premium/PremiumMemeBanItems';
import { useUserBadges, useUserPrimaryBadge } from '@/hooks/useBadges';
import { ProfileLocker } from '@/components/profile/ProfileLocker';
import { useLockerItems } from '@/hooks/useLockerItems';
import { usePremiumStatus } from '@/hooks/usePremiumStatus';

import { ProfileHeroCard } from '@/components/profile/ProfileHeroCard';
import { ProfileAboutMe } from '@/components/profile/ProfileAboutMe';
import { ProfileAboutDetails } from '@/components/profile/ProfileAboutDetails';
import { ProfileVibeBoard } from '@/components/profile/ProfileVibeBoard';
import { NowPlayingCard } from '@/components/music/NowPlayingCard';
import { useLiveMusicPresence } from '@/hooks/useLiveMusicPresence';
import { MARKETPLACE_EQUIP_MAP } from '@/lib/marketplaceEquip';

import {
  NAME_COLOR_MAP, THEME_GRADIENTS, THEME_IMAGES, THEME_ACCENTS,
  EFFECT_CLASS_MAP_INTENSE as EFFECT_CLASS_MAP,
  FRAME_CLASS_MAP,
} from '@/lib/cosmeticConstants';

export default function ProfilePage() {
  const { username, usernameOrId } = useParams<{ username?: string; usernameOrId?: string }>();
  const [searchParams] = useSearchParams();
  const linkedProfileId = searchParams.get('p') || undefined;
  const navigate = useNavigate();
  const { profile: currentProfile, user, authReady } = useAuth();
  const resolvedUsername = username || usernameOrId || currentProfile?.username;
  const {
    data: profileData,
    isLoading: profilePending,
    isError: profileError,
    refetch: refetchProfile,
  } = useProfileByUsername(resolvedUsername || '', linkedProfileId);
  // Own /profile: never block forever when username query is disabled/empty.
  const profile =
    profileData ??
    (!username && !usernameOrId && currentProfile
      ? ({
          ...currentProfile,
          follower_count: 0,
          follower_count_label: '—',
          following_count: 0,
          following_count_label: '—',
          post_count: 0,
          is_following: false,
        } as NonNullable<typeof profileData>)
      : undefined);
  const [activeTab, setActiveTab] = useState('posts');
  const postQuery = usePosts(activeTab === 'shorts' ? 'short' : undefined, profile?.id, { enabled: !!profile?.id && (activeTab === 'posts' || activeTab === 'shorts') });
  const { data: posts } = postQuery;
  const savedQuery = useSavedPosts(activeTab === 'saved' && profile?.id === currentProfile?.id);
  const { data: savedPosts } = savedQuery;
  const removeSavedPost = useRemoveSavedPost();
  const updateAvatar = useUpdateAvatar();
  const { data: profileRole } = useUserRoleById(profile?.id);
  const isModOrAdmin = useIsModOrAdmin();
  const [warnDialogOpen, setWarnDialogOpen] = useState(false);
  const [banDialogOpen, setBanDialogOpen] = useState(false);
  const [memeBanDialogOpen, setMemeBanDialogOpen] = useState(false);
  const [premiumMemeBanOpen, setPremiumMemeBanOpen] = useState(false);
  const { isPremium } = usePremiumStatus();

  const followCountsExact = profile?.follower_count_label !== undefined && profile.follower_count_label !== '—'
    && profile.following_count_label !== undefined && profile.following_count_label !== '—';
  const liveFollowerCount = followCountsExact ? profile?.follower_count : undefined;
  const { data: userBadges } = useUserBadges(profile?.id);
  const { data: primaryBadge } = useUserPrimaryBadge(profile?.id);
  const { data: lockerData } = useLockerItems(profile?.id);

  const equippedTheme = lockerData?.equippedProfileTheme;
  const { setBackgroundImage, refreshBackground, hasUserWallpaper } = useAppBackground();

  // Apply the VIEWED profile's custom background while on this page.
  // For the OWN profile, AppBackgroundProvider already applies it globally,
  // so we skip here. When viewing another user, override and then restore the
  // logged-in user's own background on unmount.
  useEffect(() => {
    if (!profile?.id) return;
    const isOwn = !!currentProfile && currentProfile.id === profile.id;
    if (isOwn) return; // provider handles it globally

    let cancelled = false;
    const apply = async () => {
      const themeImg = equippedTheme ? THEME_IMAGES[equippedTheme] : null;
      if (themeImg) {
        const img = new Image();
        img.onload = () => { if (!cancelled) setBackgroundImage(themeImg); };
        img.src = themeImg;
        return;
      }
      try {
        const { db } = await import('@/lib/firebase');
        const { data } = await db
          .from('user_backgrounds')
          .select('image_url')
          .eq('user_id', profile.id)
          .eq('is_active', true)
          .maybeSingle();
        if (!cancelled) setBackgroundImage(data?.image_url ?? null);
      } catch {
        if (!cancelled) setBackgroundImage(null);
      }
    };
    apply();
    return () => {
      cancelled = true;
      // Restore the logged-in user's own background
      refreshBackground();
    };
  }, [profile?.id, currentProfile?.id, equippedTheme, setBackgroundImage, refreshBackground]);

  const isOwnProfile = !!currentProfile && !!profile && currentProfile.id === profile.id;

  const badgeSettings = (profile as any)?.badge_settings || {};

  const equippedBadge = lockerData?.equippedBadgeId
    ? userBadges?.find(ub => ub.badge_id === lockerData.equippedBadgeId)
    : null;

  const displayBadges = equippedBadge ? [{
    id: equippedBadge.badge.id,
    icon: equippedBadge.badge.icon,
    name: equippedBadge.badge.name,
    description: equippedBadge.badge.description,
    gradient_from: equippedBadge.badge.gradient_from,
    gradient_to: equippedBadge.badge.gradient_to,
    effect: equippedBadge.badge.effect,
    is_animated: equippedBadge.badge.is_animated,
  }] : [];

  const nameColor = lockerData?.equippedNameColor ? NAME_COLOR_MAP[lockerData.equippedNameColor] : undefined;
  const effectClass = lockerData?.equippedEffect ? EFFECT_CLASS_MAP[lockerData.equippedEffect] : undefined;
  const frameClass = lockerData?.equippedFrame ? FRAME_CLASS_MAP[lockerData.equippedFrame] : undefined;
  const themeGradient = lockerData?.equippedProfileTheme ? THEME_GRADIENTS[lockerData.equippedProfileTheme] : undefined;
  const themeImage = lockerData?.equippedProfileTheme ? THEME_IMAGES[lockerData.equippedProfileTheme] : undefined;
  const paidProfileEffect = equippedTheme && MARKETPLACE_EQUIP_MAP[equippedTheme]?.type === 'profile_theme';

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await updateAvatar.mutateAsync(file);
      toast.success('Avatar updated!');
    } catch { toast.error('Failed to update avatar'); }
  };

  const gridPosts = posts?.filter((p) => p.type === 'post' || p.type === 'video') || [];
  const confirmedPostCount = !!profile?.post_count_label && profile.post_count_label !== '—';
  // A bounded page proves only what it contains. Clips are a filtered subset
  // and older windows omit newer posts, so neither is an exact profile total.
  const postCountLabel = confirmedPostCount ? profile.post_count_label : activeTab === 'posts' && posts
    ? `${posts.length}${postQuery.hasNextPage || postQuery.hasMoreWindow || postQuery.hasPreviousWindow ? '+' : ''}` : '—';
  const shortPosts = posts?.filter((p) => p.type === 'short') || [];
  const clipsForGrid = shortPosts.map(post => ({
    id: post.id,
    media_url: post.media_url,
    thumbnail_url: (post as any).thumbnail_url ?? null,
    caption: post.caption || '',
    tags: post.tags || [],
    author: post.author,
    like_count: post.like_count,
    comment_count: post.comment_count,
    is_liked: post.is_liked,
    is_bookmarked: post.is_bookmarked,
    view_count: post.view_count || 0,
    owner_private: isOwnProfile && post.owner_private === true,
  }));

  const waitingForViewer = !!user && !currentProfile;
  const preview = (linkedProfileId ? getCachedProfile(linkedProfileId) : null) ?? (resolvedUsername ? getCachedProfileByUsername(resolvedUsername) : null);
  if ((!authReady || waitingForViewer || (profilePending && !!resolvedUsername)) && !profile) {
    return (
      <AppLayout>
        <div className="max-w-lg mx-auto px-4 py-6 space-y-4">
          {/* A profile seen in the feed paints its photo and name at once while the rest loads. */}
          {preview ? <div className="flex flex-col items-center gap-2 rounded-3xl bg-muted/40 px-4 py-6 text-center" aria-busy="true">
            {preview.avatar_url ? <AvatarImg src={preview.avatar_url} alt="" className="h-24 w-24 rounded-full object-cover" /> : <div className="grid h-24 w-24 place-items-center rounded-full bg-primary/15 text-3xl font-bold text-primary">{(preview.display_name || preview.username).slice(0, 1).toUpperCase()}</div>}
            <p className="text-lg font-bold leading-tight">{preview.display_name || preview.username}</p>
            <p className="text-sm text-muted-foreground">@{preview.username}</p>
          </div> : <Skeleton className="h-44 w-full rounded-3xl" />}
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      </AppLayout>
    );
  }

  if (profileError && !profile) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-96 space-y-4">
          <p className="text-muted-foreground">Couldn&apos;t load this profile</p>
          <Button variant="outline" onClick={() => refetchProfile()}>Retry</Button>
        </div>
      </AppLayout>
    );
  }

  if (!profile) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-96 space-y-4">
          <p className="text-6xl mb-2">😕</p>
          <h2 className="text-xl font-semibold">Profile not found</h2>
          <p className="text-muted-foreground text-center max-w-sm">
            This user doesn't exist or their profile is unavailable.
          </p>
          <div className="flex gap-3 mt-4">
            <Button variant="outline" onClick={() => navigate(-1)}>Go Back</Button>
            <Button onClick={() => navigate('/home')}>Go Home</Button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const tabs = [
    { id: 'posts', label: 'Posts', icon: Grid },
    { id: 'shorts', label: 'Clips', icon: Film },
    ...(isOwnProfile ? [
      { id: 'locker', label: 'Locker', icon: Package },
      { id: 'saved', label: 'Saved', icon: Bookmark },
    ] : []),
  ];

  return (
    <AppLayout contentOwnsBottomPadding>
      <div className="relative isolate min-h-screen min-h-[100dvh] profile-effect-surface">
      {(themeImage || themeGradient) && (
        // AppLayout promotes its scroller with a transform. A fixed child would
        // cover only that scroller's initial viewport and scroll off the page.
        // Size this layer to the content instead so every tab stays covered.
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none" style={{ zIndex: 0 }}>
          {!themeImage && themeGradient && (
            <div className="absolute inset-0" style={{ background: themeGradient, opacity: paidProfileEffect && hasUserWallpaper ? 0.35 : undefined }} />
          )}
          {/* Soft scrim only — keep theme/wallpaper readable; avoid hard black cliff above nav */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/25 to-black/35" />
        </div>
      )}

      <div className="max-w-lg mx-auto px-3 sm:px-4 py-4 relative min-h-screen min-h-[100dvh] space-y-4 profile-page-shell" style={{ zIndex: 1,
        // Keep navigation/safe-area clearance inside the colored surface.
        // Padding on AppLayout would leave an unpainted strip after any tab.
        paddingBottom: 'calc(7rem + var(--sab, env(safe-area-inset-bottom, 0px)))',
      }}>
        {/* Hero Identity Card */}
        <ProfileHeroCard
          profile={{
            ...profile,
            post_count: confirmedPostCount ? profile.post_count : activeTab === 'posts' ? posts?.length ?? 0 : 0,
            post_count_label: postCountLabel,
          }}
          isOwnProfile={isOwnProfile}
          isPremium={isPremium}
          profileRole={profileRole}
          isModOrAdmin={isModOrAdmin}
          liveFollowerCount={liveFollowerCount}
          displayBadges={displayBadges}
          nameColor={nameColor}
          effectClass={effectClass}
          frameClass={frameClass}
          lockerData={lockerData}
          badgeSettings={badgeSettings}
          onAvatarChange={handleAvatarChange}
          onWarnClick={() => setWarnDialogOpen(true)}
          onBanClick={() => setBanDialogOpen(true)}
          onMemeBanClick={() => setMemeBanDialogOpen(true)}
          onPremiumMemeBanClick={() => setPremiumMemeBanOpen(true)}
        />

        {/* About Me */}
        <ProfileAboutMe
          bio={profile.bio}
          profile={profile}
          isOwnProfile={isOwnProfile}
        />

        {/* Now Playing (Spotify) */}
        <NowPlayingCardWrapper authUserId={(profile as any).user_id} />

        {/* About Details (MBTI, height, music, etc.) */}
        <ProfileAboutDetails
          profileId={profile.id}
          birthday={(profile as any).date_of_birth || (profile as any).birthday}
        />

        {/* Vibe Board */}
        <ProfileVibeBoard
          userId={profile.id}
          isOwnProfile={isOwnProfile}
          postCount={profile.post_count || 0}
          postCountExact={profile.post_count_exact === true}
          followCountsExact={followCountsExact}
          followerCount={liveFollowerCount || 0}
          followingCount={profile.following_count || 0}
        />

        {/* Pill Tab Selector */}
        <div className="flex gap-1.5 p-1 rounded-2xl bg-card/60 border border-border/20 backdrop-blur-sm relative">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <motion.button
                key={tab.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveTab(tab.id)}
                whileTap={{ scale: 0.95 }}
                className={cn(
                  "flex-1 min-h-11 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-colors duration-200 relative",
                  isActive
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-foreground/5"
                )}
              >
                {isActive && (
                  <motion.div
                    layoutId="profile-tab-indicator"
                    className="absolute inset-0 rounded-xl bg-primary/15 border border-primary/25 shadow-[0_0_12px_hsl(var(--primary)/0.15)]"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  />
                )}
                <Icon className="h-3.5 w-3.5 relative z-10" />
                <span className="relative z-10">{tab.label}</span>
              </motion.button>
            );
          })}
        </div>

        {/* Tab Content */}
        <div className="min-h-[200px]">
          {activeTab === 'posts' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
              {gridPosts.length > 0 ? (
                <div className="grid grid-cols-3 gap-1.5">
                  {gridPosts.map((post, idx) => (
                    <Link key={post.id} to={`/p/${post.id}`} className="relative group">
                      <motion.div
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: idx * 0.04, duration: 0.3 }}
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        className="aspect-square overflow-hidden bg-muted rounded-2xl ring-1 ring-border/10"
                      >
                        {!post.media_url && post.caption ? (
                          <CaptionOnlyPostTile caption={post.caption} />
                        ) : post.type === 'video' ? (
                          <>
                            <VideoThumbnail
                              videoUrl={post.media_url}
                              thumbnailUrl={post.thumbnail_url}
                              alt={post.caption || 'Video'}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute top-2 left-2 p-1.5 rounded-full bg-black/50">
                              <Play className="h-3 w-3 text-foreground" fill="currentColor" />
                            </div>
                          </>
                        ) : (
                          <ProfileGridImage url={post.media_url} alt={post.caption || ''} />
                        )}
                        {post.is_pinned && (
                          <div className="absolute top-2 right-2 p-1.5 rounded-full bg-black/55 backdrop-blur-sm ring-1 ring-foreground/10">
                            <Pin className="h-3 w-3 text-foreground" fill="currentColor" />
                          </div>
                        )}
                        {isOwnProfile && post.owner_private && <PrivatePostTag />}
                      </motion.div>
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 rounded-2xl">
                        <span className="font-semibold text-foreground text-sm">❤️ {post.like_count}</span>
                        <span className="font-semibold text-foreground text-sm">💬 {post.comment_count}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                !postQuery.isLoading && !postQuery.isError && !postQuery.hasNextPage && !postQuery.hasMoreWindow && <EmptyState emoji="📷" title="No posts yet" />
              )}
            </motion.div>
          )}

          {activeTab === 'shorts' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
              {(clipsForGrid.length > 0 || (!postQuery.isLoading && !postQuery.isError && !postQuery.hasNextPage && !postQuery.hasMoreWindow)) && <ClipsGrid clips={clipsForGrid} />}
            </motion.div>
          )}

          {activeTab === 'locker' && isOwnProfile && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
              <ProfileLocker />
            </motion.div>
          )}

          {activeTab === 'saved' && isOwnProfile && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
              {savedPosts && savedPosts.length > 0 ? (
                <div className="grid grid-cols-3 gap-1.5">
                  {savedPosts.map((post, idx) => (
                    <Link key={post.id} to={`/p/${post.id}`} className="relative group">
                      <motion.div
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: idx * 0.04, duration: 0.3 }}
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        className="aspect-square overflow-hidden bg-muted rounded-2xl ring-1 ring-border/10"
                      >
                        {!post.media_url && post.caption ? (
                          <CaptionOnlyPostTile caption={post.caption} />
                        ) : post.type === 'video' || post.type === 'short' ? (
                          <>
                            <VideoThumbnail
                              videoUrl={post.media_url}
                              thumbnailUrl={post.thumbnail_url}
                              alt={post.caption || 'Video'}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute top-2 left-2 p-1.5 rounded-full bg-black/50">
                              <Play className="h-3 w-3 text-foreground" fill="currentColor" />
                            </div>
                          </>
                        ) : (
                          <ProfileGridImage url={post.media_url} alt={post.caption || ''} />
                        )}
                      </motion.div>
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 rounded-2xl">
                        <span className="font-semibold text-foreground text-sm">❤️ {post.like_count}</span>
                        <span className="font-semibold text-foreground text-sm">💬 {post.comment_count}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                !savedQuery.isLoading && !savedQuery.isError && !savedQuery.hasNextPage && !savedQuery.hasMoreWindow && !savedQuery.unavailableSavedPostIds.length && <EmptyState emoji="🔖" title="No saved posts yet" description="Posts you save will appear here" />
              )}
            </motion.div>
          )}
          {(activeTab === 'posts' || activeTab === 'shorts') && <PostListReadStatus query={postQuery} />}
          {activeTab === 'saved' && isOwnProfile && <>
            {savedQuery.unavailableSavedPostIds.map(id => <div key={id} className="my-2 flex items-center justify-between rounded-xl border p-3 text-sm">
              <span>Saved post is unavailable</span><Button variant="ghost" disabled={removeSavedPost.isPending} onClick={() => removeSavedPost.mutate(id)}>Remove saved post</Button>
            </div>)}
            {removeSavedPost.isError && <p role="alert" className="text-sm text-destructive">Could not remove this saved post. Retry.</p>}
            <PostListReadStatus query={savedQuery} />
          </>}

        </div>

        {/* Moderator dialogs */}
        {profile && (
          <ModeratorDialogs
            userId={profile.id}
            username={profile.username}
            warnDialogOpen={warnDialogOpen}
            setWarnDialogOpen={setWarnDialogOpen}
            banDialogOpen={banDialogOpen}
            setBanDialogOpen={setBanDialogOpen}
            memeBanDialogOpen={memeBanDialogOpen}
            setMemeBanDialogOpen={setMemeBanDialogOpen}
          />
        )}
        {profile && (
          <PremiumMemeBanDialog
            userId={profile.id}
            username={profile.username}
            open={premiumMemeBanOpen}
            onOpenChange={setPremiumMemeBanOpen}
          />
        )}
      </div>
      </div>
      <GuestJoinBanner context="profile" username={profile?.username} />
    </AppLayout>
  );
}

function ProfileGridImage({ url, alt }: { url: string; alt: string }) {
  const signedUrl = useSignedUrl(url);
  return <img src={signedUrl || url} alt={alt} className="w-full h-full object-cover" />;
}

function CaptionOnlyPostTile({ caption }: { caption: string }) {
  return (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/35 via-background to-accent/30 p-4">
      <p className="line-clamp-6 text-center text-sm font-semibold leading-relaxed text-foreground">
        {caption}
      </p>
    </div>
  );
}

function NowPlayingCardWrapper({ authUserId }: { authUserId: string | null | undefined }) {
  const presence = useLiveMusicPresence(authUserId);
  if (!presence?.is_playing) return null;
  return <NowPlayingCard presence={presence} />;
}
