import { applyConfirmedPostView } from '@/lib/postViewService';
import { usePostMutations } from '@/hooks/usePostMutations';
import { MapPinDialogLoader } from '@/components/vybemap/MapPinDialogLoader';
import { useState, useRef, useEffect, useCallback, useMemo, memo } from 'react';
import { Link } from 'react-router-dom';
import { ProfileLink } from '@/components/profile/ProfileLink';
import { Heart, MessageCircle, Send as SendIcon, Bookmark, Play, MoreVertical, Trash2, Flag, Eye, Pencil } from 'lucide-react';
import { ReactionPicker } from '@/components/reactions/ReactionPicker';
import { ReactionType } from '@/lib/reactions';
import { motion, AnimatePresence } from 'framer-motion';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useUserRole } from '@/hooks/useModeration';
import { isModOrAdminRole } from '@/lib/adminAccess';
import { useUserRoleById } from '@/hooks/useUserRoleById';
import { useSignedUrl } from '@/hooks/useSignedUrl';
import { useResolvedMediaUrl } from '@/hooks/useFastSignedUrl';
import { MediaFallback, MediaSkeleton } from '@/components/ui/MediaFallback';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { ModBadge } from '@/components/ui/ModBadge';
import { OwnerBadge, isOwner } from '@/components/ui/OwnerBadge';
import { OwnerWifeRingBadge, isOwnerWife } from '@/components/ui/OwnerWifeRingBadge';
import { useIsModOrAdmin, ModeratorMenuItems, ModeratorDialogs } from '@/components/moderation/ModeratorActionsMenu';
import { PremiumMemeBanMenuItem, PremiumMemeBanDialog } from '@/components/premium/PremiumMemeBanItems';
import { EditPostDialog } from '@/components/posts/EditPostDialog';
import { CommentSheet } from '@/components/comments/CommentSheet';
import { ShareSheet } from '@/components/share/ShareSheet';
import { HoldToShare } from '@/components/share/HoldToShare';
import { FollowPlusButton } from '@/components/clips/FollowPlusButton';
import { isValidMediaUrl } from '@/lib/mediaUrl';
import { playWithAudio, cancelVideoAudioUnlock } from '@/lib/videoPlayback';
import { PausedMuteButton } from '@/components/video/PausedMuteButton';
import { usePostReaction } from '@/hooks/usePostReaction';
import { ReportContentDialog } from '@/components/safety/ReportContentDialog';
import { useSafetyReport } from '@/hooks/useSafetyReport';
import { DeleteContentDialog } from '@/components/posts/DeleteContentDialog';
import { isVideoPostMedia } from '@/lib/isVideoPostMedia';
import { useClipPageVisible } from '@/hooks/useClipPageVisible';
import { useClipNetworkRecovery } from '@/hooks/useClipNetworkRecovery';
import { useClipMediaSource } from '@/hooks/useClipMediaSource';
import { TranslationToggle } from './TranslationToggle';
import { useCaptionTranslation } from '@/hooks/useCaptionTranslation';

interface ShortCardProps {
  post: {
    type?: string;
    publication_revision?: string;
    needs_owner_confirmation?: boolean;
    id: string;
    media_url: string;
    caption: string;
    tags: string[];
    author: {
      id: string;
      username: string;
      avatar_url: string | null;
    } | null;
    like_count: number;
    comment_count: number;
    is_liked: boolean;
    is_bookmarked: boolean;
    reaction_type?: string | null;
    view_count?: number;
  };
  isActive: boolean;
  globalMuted?: boolean;
  onToggleMute?: () => void;
  isHolding?: boolean;
}

// Memoized to prevent re-renders during scroll
export const ShortCard = memo(function ShortCard({ post, isActive, globalMuted = false, onToggleMute, isHolding: externalIsHolding = false }: ShortCardProps) {
  const { profile } = useAuth();
  const submitSafetyReport = useSafetyReport();
  const queryClient = useQueryClient();
  const postActions = usePostMutations(post.id);
  const { data: userRole } = useUserRole();
  const { data: authorRole } = useUserRoleById(post.author?.id);
  const isModOrAdmin = useIsModOrAdmin();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const caption = useCaptionTranslation(post.caption);
  const [pausedByTap, setPausedByTap] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [isMuted, setIsMuted] = useState(globalMuted);
  const reactionPost = post.author
    ? { ...post, author: post.author }
    : {
        id: post.id,
        is_liked: false,
        like_count: 0,
        reaction_type: null,
        author: { id: '' },
      };
  const {
    isLiked,
    currentReaction,
    likeCount,
    handleReaction: persistReaction,
  } = usePostReaction(reactionPost);
  const [isBookmarked, setIsBookmarked] = useState(post.is_bookmarked);
  const [showHeart, setShowHeart] = useState(false);
  const [showLikeParticles, setShowLikeParticles] = useState(false);
  const [viewCount, setViewCount] = useState(post.view_count || 0);
  const [warnDialogOpen, setWarnDialogOpen] = useState(false);
  const [banDialogOpen, setBanDialogOpen] = useState(false);
  const [memeBanDialogOpen, setMemeBanDialogOpen] = useState(false);
  const [premiumMemeBanOpen, setPremiumMemeBanOpen] = useState(false);
  const [deleteContentDialog, setDeleteContentDialog] = useState<{ type: 'post' | 'comment' | 'listing'; id: string } | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [showCommentSheet, setShowCommentSheet] = useState(false);
  const [isHidden, setIsHidden] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [mapPinOpen, setMapPinOpen] = useState(false);
  const [deleteRevision, setDeleteRevision] = useState<string | undefined>();
  const [isDeleting, setIsDeleting] = useState(false);
  useEffect(() => { setDeleteDialogOpen(false); setIsDeleting(false); setDeleteRevision(undefined); setMapPinOpen(false); }, [postActions.contextKey]);

  const [showShareSheet, setShowShareSheet] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const hasCountedInitialView = useRef(false);
  const lastTapTime = useRef(0);
  const holdTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const wasHoldingRef = useRef(false);
  const holdStartedRef = useRef(false);
  const userPausedRef = useRef(false);
  
  const pageVisible = useClipPageVisible();
  const media = useResolvedMediaUrl(post.media_url, isActive && pageVisible);
  const signedMediaUrl = media.url;
  const signedAvatarUrl = useSignedUrl(post.author?.avatar_url || null);
  const isVideo = isVideoPostMedia(post);
  const hasRenderableMedia = isValidMediaUrl(post.media_url);
  const videoSource = useClipMediaSource(videoRef, signedMediaUrl, hasRenderableMedia && isVideo && isActive && pageVisible);
  useEffect(() => { if (videoSource) { setIsLoading(true); setHasError(false); } }, [videoSource]);
  
  const effectiveIsHolding = externalIsHolding || isHolding;
  const resetPlaybackError = useCallback(() => { setHasError(false); setIsLoading(true); }, []);
  const playbackActive = isActive && pageVisible && !effectiveIsHolding && !showCommentSheet;
  const recovery = useClipNetworkRecovery(videoRef, playbackActive && isVideo, signedMediaUrl, postActions.contextKey, userPausedRef, resetPlaybackError);
  const playbackFailed = hasError || recovery.stalled || media.error;
  const playbackContext = useMemo(() => ({ active: playbackActive }), [playbackActive, signedMediaUrl, globalMuted, postActions.contextKey]);
  useEffect(() => {
    playbackContext.active = playbackActive;
    const video = videoRef.current;
    return () => {
      playbackContext.active = false;
      if (video) { cancelVideoAudioUnlock(video); video.pause(); }
    };
  }, [playbackContext]);

  const { isSlowConnection } = useNetworkStatus();

  // Sync view count from props (no realtime subscription needed)
  useEffect(() => {
    setViewCount(post.view_count || 0);
  }, [post.view_count]);

  // Sync with global mute state
  useEffect(() => {
    setIsMuted(globalMuted);
    if (videoRef.current) {
      videoRef.current.muted = globalMuted;
    }
  }, [globalMuted]);

  // Track if initial autoplay happened
  const hasInitializedRef = useRef(false);

  // Handle hold pause - DO NOT touch mute state here
  useEffect(() => {
    if (videoRef.current) {
      if (effectiveIsHolding) {
        videoRef.current.pause();
        setIsPlaying(false);
      }
    }
  }, [effectiveIsHolding, isActive]);

  // Auto-play when active - mute state only changes via tap
  useEffect(() => {
    let current = true;
    const video = videoRef.current;
    if (!pageVisible || showCommentSheet) {
      if (video) video.pause();
      setIsPlaying(false);
      return;
    }
    if (videoRef.current && signedMediaUrl) {
      if (effectiveIsHolding) return;

      if (isActive) {
        if (userPausedRef.current) {
          videoRef.current.muted = globalMuted;
          setIsMuted(globalMuted);
          return;
        }
        hasInitializedRef.current = true;
        const video = videoRef.current;
        void playWithAudio(video, globalMuted, () => setIsMuted(false), () => current && !userPausedRef.current).then((result) => {
          if (!current || result === 'blocked' || userPausedRef.current) return;
          setIsMuted(result !== 'sound');
          setIsPlaying(true);
          if (!hasCountedInitialView.current && profile) {
            hasCountedInitialView.current = true;
            incrementViewCount();
          }
        });
      } else {
        videoRef.current.pause();
        videoRef.current.currentTime = 0;
        hasCountedInitialView.current = false;
        hasInitializedRef.current = false;
        userPausedRef.current = false;
        setPausedByTap(false);
        setIsPlaying(false);
      }
    }
    return () => {
      current = false;
      if (video) { cancelVideoAudioUnlock(video); video.pause(); }
    };
  }, [isActive, pageVisible, showCommentSheet, signedMediaUrl, globalMuted, profile?.id, postActions.contextKey, effectiveIsHolding, recovery.revision]);

  const incrementViewCount = async () => {
    await applyConfirmedPostView(postActions.actor, post.id, postActions.guard, setViewCount);
  };

  const handleVideoEnded = useCallback(() => {
    if (profile && isActive) {
      incrementViewCount();
    }
  }, [profile, isActive]);

  const handleTouchStart = useCallback(() => {
    holdStartedRef.current = false;
    holdTimeoutRef.current = setTimeout(() => {
      holdStartedRef.current = true;
      setIsHolding(true);
    }, 150);
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (holdTimeoutRef.current) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (isHolding) {
      wasHoldingRef.current = true;
      setIsHolding(false);
      setTimeout(() => {
        wasHoldingRef.current = false;
      }, 50);
    }
  }, [isHolding]);

  const singleTapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleTap = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (wasHoldingRef.current || isHolding || holdStartedRef.current) {
      return;
    }
    
    const now = Date.now();
    const timeSinceLastTap = now - lastTapTime.current;
    lastTapTime.current = now;

    if (timeSinceLastTap < 300) {
      if (singleTapTimer.current) {
        clearTimeout(singleTapTimer.current);
        singleTapTimer.current = null;
      }
      handleDoubleTap();
      return;
    }

    singleTapTimer.current = setTimeout(() => {
      singleTapTimer.current = null;
      const video = videoRef.current;
      if (!video || !playbackContext.active) return;
      if (video.paused) {
        userPausedRef.current = false;
        setPausedByTap(false);
        void playWithAudio(video, video.muted, () => setIsMuted(false), () => playbackContext.active && !userPausedRef.current).then((result) => {
          if (!playbackContext.active || result === 'blocked') return;
          setIsMuted(result !== 'sound');
          setIsPlaying(true);
        });
      } else {
        userPausedRef.current = true;
        video.pause();
        setIsPlaying(false);
        setPausedByTap(true);
      }
    }, 300);
  }, [isHolding, playbackContext]);
  
  if (!post.author) {
    return (
      <div className="relative h-full w-full bg-black flex items-center justify-center">
        <p className="text-white/50">Post unavailable</p>
      </div>
    );
  }

  if (isHidden) return null;

  const isOwnPost = profile?.id === post.author.id;
  const isAdmin = isModOrAdminRole(userRole);
  // Only the author sees the personal "Delete" item. Mods use Mod Actions →
  // "Delete Post (Mod)" so they never see two delete buttons on the same clip.
  const canDelete = isOwnPost;

  const handleReaction = async (reactionType: ReactionType | null) => {
    if (!profile || !post.author) return;

    const wasLiked = currentReaction !== null;
    const newIsLiked = reactionType !== null;

    if (newIsLiked && !wasLiked) {
      setShowLikeParticles(true);
      setTimeout(() => setShowLikeParticles(false), 700);
    }

    await persistReaction(reactionType);
  };

  const handleBookmark = async () => {
    if (!profile) return;

    const previous = isBookmarked;
    const newIsBookmarked = !isBookmarked;
    setIsBookmarked(newIsBookmarked);

    try {
      const result = newIsBookmarked
        ? await db.from('bookmarks').insert({ user_id: profile.id, post_id: post.id })
        : await db.from('bookmarks').delete().match({ user_id: profile.id, post_id: post.id });
      if (result.error) throw result.error;
    } catch (error) {
      console.error('[ShortCard] bookmark failed:', error);
      setIsBookmarked(previous);
      toast.error("Couldn't save clip — try again");
    }
  };

  const handleDoubleTap = () => {
    if (!currentReaction) {
      handleReaction('like');
    }
    setShowHeart(true);
    setTimeout(() => setShowHeart(false), 800);
  };


  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await postActions.remove(post.id, deleteRevision);
      postActions.guard();

      toast.success('Clip deleted');
      setDeleteDialogOpen(false);
      setIsHidden(true);
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      void queryClient.invalidateQueries({ queryKey: ['social-post-list'] });
      void queryClient.invalidateQueries({ queryKey: ['profile-visible-post-count'] });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['profile-by-id'] });
    } catch (error) {
      try { postActions.guard(); } catch { return; }
      console.error('Failed to delete clip:', error);
      toast.error('Failed to delete clip');
    } finally {
      try { postActions.guard(); setIsDeleting(false); } catch { /* Retired view. */ }
    }
  };

  const handleReport = () => {
    if (!profile) return;
    setReportOpen(true);
  };

  const submitClipReport = async (reason: string) => {
    await submitSafetyReport({ targetType: 'post', targetId: post.id, reason });
    toast.success('Clip report submitted.');
  };

  const handleShare = () => setShowShareSheet(true);
  
  const handleOpenComments = () => {
    if (videoRef.current) { videoRef.current.pause(); setIsPlaying(false); }
    setShowCommentSheet(true);
  };
  
  const handleCloseComments = () => {
    setShowCommentSheet(false);
  };

  const formatViewCount = (count: number) => {
    if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return count.toString();
  };

  return (
    <div className="relative h-full w-full bg-black flex items-center justify-center overflow-hidden">
      {/* Media */}
      <div 
        className="absolute inset-0 flex items-center justify-center touch-pan-y"
        onClick={handleTap}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onMouseDown={handleTouchStart}
        onMouseUp={handleTouchEnd}
        onMouseLeave={handleTouchEnd}
      >
        {/* Loading skeleton */}
        {hasRenderableMedia && isLoading && !playbackFailed && (
          <MediaSkeleton className="absolute inset-0" />
        )}

        {/* Error / blocked media fallback */}
        {(playbackFailed || !hasRenderableMedia) && (
          <MediaFallback type={isVideo ? 'video' : 'image'} caption={post.caption} className="absolute inset-0" />
        )}
        {playbackFailed && isVideo && isActive && <button className="absolute bottom-20 left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/60 px-5 py-3 text-sm font-semibold text-white" onClick={e => { e.stopPropagation(); if (media.error) { resetPlaybackError(); media.retry(); } else recovery.retry(); }}>Retry clip</button>}

        {hasRenderableMedia && isVideo ? (
          <video
            ref={videoRef}
            src={videoSource}
            className={cn("h-full w-full object-contain", isLoading && "opacity-0")}
            loop
            playsInline
            webkit-playsinline="true"
            muted={isMuted}
            preload="none"
            onLoadedData={() => { setIsLoading(false); setHasError(false); }}
            onEnded={handleVideoEnded}
            onError={() => {
              if (!videoSource) return;
              setIsLoading(false);
              setHasError(true);
            }}
          />
        ) : signedMediaUrl ? (
          <img
            src={signedMediaUrl}
            alt={post.caption}
            className={cn("h-full w-full object-contain", isLoading && "opacity-0")}
            loading="eager"
            onLoad={() => setIsLoading(false)}
            onError={() => {
              setIsLoading(false);
              setHasError(true);
            }}
          />
        ) : null}

        <AnimatePresence>
          {isVideo && pausedByTap && !isPlaying && !isLoading && !playbackFailed && !effectiveIsHolding && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex items-center justify-center bg-black/20"
            >
              <motion.div
                whileTap={{ scale: 0.9 }}
                className="w-20 h-20 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center"
              >
                <Play className="h-10 w-10 text-white ml-1" fill="white" />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Double tap heart */}
        <AnimatePresence>
          {showHeart && (
            <motion.div
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ duration: 0.4, type: 'spring', stiffness: 400, damping: 15 }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
            >
              <motion.div
                animate={{ 
                  scale: [0, 1.5, 0.85, 1.15, 1],
                  rotate: [0, -20, 20, -8, 0]
                }}
                transition={{ duration: 0.6, type: 'spring', stiffness: 300 }}
              >
                <Heart className="h-36 w-36 text-rose-500 fill-rose-500 drop-shadow-2xl" />
              </motion.div>
              
              {[...Array(14)].map((_, i) => (
                <motion.div
                  key={i}
                  className="absolute w-4 h-4 rounded-full"
                  style={{ background: i % 2 === 0 ? '#f43f5e' : '#fb7185' }}
                  initial={{ scale: 0, x: 0, y: 0, opacity: 1 }}
                  animate={{ 
                    scale: [0, 1.5, 0],
                    x: Math.cos(i * (360/14) * Math.PI / 180) * 100,
                    y: Math.sin(i * (360/14) * Math.PI / 180) * 100,
                    opacity: [1, 1, 0],
                  }}
                  transition={{ duration: 0.6, delay: 0.05 }}
                />
              ))}
              
              {[...Array(8)].map((_, i) => (
                <motion.div
                  key={`heart-${i}`}
                  className="absolute"
                  initial={{ scale: 0, x: 0, y: 0, opacity: 1, rotate: 0 }}
                  animate={{ 
                    scale: [0, 1.2, 0.6],
                    x: Math.cos((i * 45 + 22) * Math.PI / 180) * 75,
                    y: Math.sin((i * 45 + 22) * Math.PI / 180) * 75,
                    opacity: [1, 1, 0],
                    rotate: i % 2 === 0 ? 30 : -30,
                  }}
                  transition={{ duration: 0.7, delay: 0.1 }}
                >
                  <Heart className="h-8 w-8 text-pink-400 fill-pink-400" />
                </motion.div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom gradient */}
      <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/80 via-black/40 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/40 to-transparent pointer-events-none" />

      {/* Right side actions */}
      <div className="absolute right-3 bottom-24 flex flex-col items-center gap-5 z-10">
        {/* Author avatar with follow + badge */}
        <div className="relative">
          <ProfileLink userId={post.author.id} username={post.author.username}>
            <Avatar className="h-12 w-12 border-2 border-white shadow-lg">
              <AvatarImage src={signedAvatarUrl || undefined} />
              <AvatarFallback className="bg-primary text-primary-foreground font-bold">
                {post.author.username[0]?.toUpperCase()}
              </AvatarFallback>
            </Avatar>
          </ProfileLink>
          {post.author?.id && <FollowPlusButton authorId={post.author.id} />}
        </div>

        {/* Like - Reaction Picker */}
        <div className="flex flex-col items-center gap-1">
          <ReactionPicker
            currentReaction={currentReaction}
            onReact={handleReaction}
            likeCount={likeCount}
            compact
          />
          <span className="text-xs font-semibold text-white drop-shadow-lg">{likeCount}</span>
        </div>

        {/* Comment */}
        <button
          type="button"
          aria-label={`Open comments (${post.comment_count})`}
          onClick={handleOpenComments}
          className="flex flex-col items-center gap-1"
        >
          <MessageCircle className="h-8 w-8 text-white drop-shadow-lg" />
          <span className="text-xs font-semibold text-white drop-shadow-lg">{post.comment_count}</span>
        </button>

        {/* Share */}
        <HoldToShare postId={post.id} postType="short" mediaUrl={post.media_url}>
          <button type="button" aria-label="Share clip" onClick={handleShare} className="flex flex-col items-center gap-1">
            <SendIcon className="h-7 w-7 text-white drop-shadow-lg" />
          </button>
        </HoldToShare>

        {/* Bookmark */}
        <button
          type="button"
          aria-label={isBookmarked ? 'Remove saved clip' : 'Save clip'}
          aria-pressed={isBookmarked}
          onClick={handleBookmark}
          className="flex flex-col items-center gap-1"
        >
          <Bookmark
            className={cn(
              "h-7 w-7 drop-shadow-lg",
              isBookmarked ? "fill-white text-white" : "text-white"
            )}
          />
        </button>

        {/* More options */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Clip options" className="flex flex-col items-center">
              <MoreVertical className="h-7 w-7 text-white drop-shadow-lg" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {isOwnPost && <DropdownMenuItem onSelect={() => setMapPinOpen(true)}>Map sharing</DropdownMenuItem>}
            {isOwnPost && (
              <DropdownMenuItem onClick={() => setEditDialogOpen(true)}>
                <Pencil className="mr-2 h-4 w-4" />
                Edit
              </DropdownMenuItem>
            )}
            {canDelete && (
              <DropdownMenuItem onClick={() => { setDeleteRevision(post.publication_revision); setDeleteDialogOpen(true); }} className="text-destructive">
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </DropdownMenuItem>
            )}
            {!isOwnPost && (
              <DropdownMenuItem onClick={handleReport}>
                <Flag className="mr-2 h-4 w-4" />
                Report
              </DropdownMenuItem>
            )}
            {isModOrAdmin && !isOwnPost && post.author && (
              <ModeratorMenuItems
                userId={post.author.id}
                username={post.author.username}
                postId={post.id}
                onWarnClick={() => setWarnDialogOpen(true)}
                onBanClick={() => setBanDialogOpen(true)}
                onMemeBanClick={() => setMemeBanDialogOpen(true)}
                onDeleteContentClick={(type, id) => setDeleteContentDialog({ type, id })}
                onPostDelete={() => setIsHidden(true)}
              />
            )}
            {!isOwnPost && post.author && (
              <PremiumMemeBanMenuItem
                userId={post.author.id}
                username={post.author.username}
                onOpen={() => setPremiumMemeBanOpen(true)}
              />
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Bottom info */}
      <div className="absolute bottom-6 left-4 right-16 z-10">
        <ProfileLink userId={post.author.id} username={post.author.username} className="flex items-center gap-2 mb-2">
          <span className="font-bold text-white text-sm drop-shadow-lg flex items-center gap-1">
            @{post.author.username}
            {isOwner(post.author.id) && <OwnerBadge />}
            {isOwnerWife(post.author.id) && <OwnerWifeRingBadge />}
            {authorRole === 'moderator' && <ModBadge role="moderator" />}
          </span>
        </ProfileLink>
        {post.caption && (
          <p className="text-white/90 text-sm line-clamp-2 drop-shadow-lg">{caption.text}</p>
        )}
        {post.caption && <TranslationToggle state={caption} className="text-white/70 hover:text-white drop-shadow" />}
        {post.tags?.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1">
            {post.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="text-xs text-white/70 drop-shadow-lg">#{tag}</span>
            ))}
          </div>
        )}
        {/* View count */}
        <div className="flex items-center gap-1 mt-1">
          <Eye className="h-3.5 w-3.5 text-white/60" />
          <span className="text-xs text-white/60">{formatViewCount(viewCount)} views</span>
        </div>
      </div>

      {isVideo && pausedByTap && !isPlaying && !effectiveIsHolding && (
        <PausedMuteButton
          muted={isMuted}
          onToggle={() => {
            const next = !(videoRef.current?.muted ?? isMuted);
            if (videoRef.current) videoRef.current.muted = next;
            setIsMuted(next);
            if (onToggleMute && next !== globalMuted) onToggleMute();
          }}
          className="right-3 top-[calc(var(--app-header-safe,env(safe-area-inset-top,0px))+4.5rem)] z-50"
        />
      )}

      {/* Comment Sheet */}
      <CommentSheet
        postId={post.id}
        authorId={post.author.id}
        isOpen={showCommentSheet}
        onClose={handleCloseComments}
      />

      {/* Share Sheet */}
      <ShareSheet
        isOpen={showShareSheet}
        onClose={() => setShowShareSheet(false)}
        postId={post.id}
        postType="short"
        caption={post.caption}
        mediaUrl={post.media_url}
      />

      {/* Edit Dialog */}
      {mapPinOpen && isOwnPost && <MapPinDialogLoader sourceId={post.id} kind="clip" onClose={() => setMapPinOpen(false)} />}
      {isOwnPost && post.needs_owner_confirmation && <div className="absolute bottom-24 left-4 right-20 z-20 rounded-2xl bg-background/90 p-3 text-sm"><p>Only you can see this older clip.</p><Button variant="link" className="h-auto p-0" onClick={() => setEditDialogOpen(true)}>Review and share</Button></div>}
      {isOwnPost && (
        <EditPostDialog
          post={post}
          open={editDialogOpen}
          onOpenChange={setEditDialogOpen}
        />
      )}

      {/* Moderator Dialogs */}
      {isModOrAdmin && post.author && (
        <ModeratorDialogs
          userId={post.author.id}
          username={post.author.username}
          warnDialogOpen={warnDialogOpen}
          setWarnDialogOpen={setWarnDialogOpen}
          banDialogOpen={banDialogOpen}
          setBanDialogOpen={setBanDialogOpen}
          memeBanDialogOpen={memeBanDialogOpen}
          setMemeBanDialogOpen={setMemeBanDialogOpen}
          deleteContentDialog={deleteContentDialog}
          setDeleteContentDialog={setDeleteContentDialog}
          onPostDelete={() => setIsHidden(true)}
        />
      )}
      {post.author && (
        <PremiumMemeBanDialog
          userId={post.author.id}
          username={post.author.username}
          open={premiumMemeBanOpen}
          onOpenChange={setPremiumMemeBanOpen}
        />
      )}

      <ReportContentDialog
        key={submitSafetyReport.sessionKey + ':' + post.id}
        open={reportOpen}
        onOpenChange={setReportOpen}
        title="Report clip"
        description="Why are you reporting this clip?"
        onSubmit={submitClipReport}
      />
      <DeleteContentDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
        kind="clip"
      />
    </div>
  );
});
