import { useDraftContinuationGuard } from '@/hooks/useDraftContinuationGuard';
import { CommentLoadError } from './CommentLoadError';
import { useState, useRef, useCallback, useEffect, memo, forwardRef, useImperativeHandle } from 'react';
import { motion, AnimatePresence, PanInfo, useDragControls } from 'framer-motion';
import { ArrowUp, AtSign, Smile, X, RotateCcw } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { getCommentSendFailure } from './commentPending';
import { useAuth } from '@/lib/auth';
import { useProfileAccount } from '@/hooks/useProfileAccount';
import { useComments, useCreateComment, useDeleteComment, useLikeComment } from '@/hooks/useComments';
import { GifPicker } from '@/components/chat/GifPicker';
import { MentionInput } from './MentionInput';
import { CommentThread } from './CommentThread';

import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { navVisibility } from '@/lib/navVisibility';

import { AICommentSuggestions } from '@/components/ai/AICommentSuggestions';

interface CommentSheetProps {
  postId: string;
  authorId: string;
  commentCount?: number;
  isOpen: boolean;
  onClose: () => void;
  onOpenChange?: (open: boolean) => void;
}

export interface CommentSheetRef {
  open: () => void;
  close: () => void;
}

type PendingComment = { key: string; text: string; imageUrl: string | null; status: 'posting' | 'failed'; id?: string; replyingTo: { id: string; username: string } | null; error?: string };

/**
 * TikTok-style bottom sheet for comments. Your comment shows straight away with
 * "Posting…" while the server saves it. Drag down or tap outside to close.
 */
export const CommentSheet = memo(forwardRef<CommentSheetRef, CommentSheetProps>(function CommentSheet(props, ref) {
  const account = useProfileAccount();
  return <CommentSheetSession key={`${account.session.uid}:${account.session.epoch}:${account.profile?.id}:${props.postId}`} {...props} ref={ref} />;
}));
const CommentSheetSession = memo(forwardRef<CommentSheetRef, CommentSheetProps>(function CommentSheetSession({
  postId,
  authorId,
  commentCount = 0,
  isOpen,
  onClose,
  onOpenChange,
}, ref) {
  const { profile } = useAuth();
  const { data: comments, isLoading, isError, isFetching, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useComments(isOpen ? postId : '');
  const createComment = useCreateComment();
  const deleteComment = useDeleteComment();
  const likeComment = useLikeComment();
  const dragControls = useDragControls();

  const [text, setText] = useState('');
  const [replyingTo, setReplyingTo] = useState<{ id: string; username: string } | null>(null);
  const [gifUrl, setGifUrl] = useState<string | null>(null);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [pending, setPending] = useState<PendingComment[]>([]);
  const captureSend = useDraftContinuationGuard(JSON.stringify([postId]));
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // A posted comment stays as "Posting…" until the server list includes it.
  const serverIds = new Set((comments ?? []).map(row => row.id));
  const visiblePending = pending.filter(item => !(item.id && serverIds.has(item.id)));
  useEffect(() => {
    if (!pending.some(item => item.id && serverIds.has(item.id))) return;
    setPending(list => list.filter(item => !(item.id && serverIds.has(item.id))));
  }, [comments]);

  const handleLikeComment = useCallback((commentId: string) => {
    const comment = comments?.find(row => row.id === commentId);
    if (!comment || likeComment.isPending || comment.needs_owner_confirmation) return;
    likeComment.mutate({ postId, commentId, liked: !comment.is_liked });
  }, [comments, likeComment, postId]);
  const handleDeleteComment = useCallback(async (commentId: string) => {
    deleteComment.mutate({ commentId, postId, expectedRevision: comments?.find(row => row.id === commentId)?.revision ?? null });
  }, [deleteComment, postId, comments]);

  const sheetRef = useRef<HTMLDivElement>(null);

  // Hide bottom nav when sheet is open
  useEffect(() => {
    if (isOpen) {
      navVisibility.setInCommunityChat(true);
    }
    return () => {
      if (isOpen) {
        navVisibility.setInCommunityChat(false);
      }
    };
  }, [isOpen]);

  useImperativeHandle(ref, () => ({
    open: () => onOpenChange?.(true),
    close: () => onClose(),
  }));

  const handleDragEnd = useCallback((event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.velocity.y > 500 || info.offset.y > 150) {
      onClose();
    }
  }, [onClose]);

  const handleGifSelect = useCallback((url: string) => {
    setGifUrl(url);
    setShowGifPicker(false);
  }, []);

  const clearGif = useCallback(() => {
    setGifUrl(null);
  }, []);

  const send = useCallback((item: PendingComment) => {
    const current = captureSend();
    if (!current()) return;
    setPending(list => [item, ...list.filter(row => row.key !== item.key)]);
    if (listRef.current) listRef.current.scrollTop = 0;
    createComment.mutateAsync({ postId, text: item.text, authorId, imageUrl: item.imageUrl || undefined })
      .then(saved => {
        if (!current()) return;
        setPending(list => list.map(row => row.key === item.key ? { ...row, id: saved.id } : row));
        // If the refreshed list never shows it (e.g. held for review), stop showing "Posting…".
        window.setTimeout(() => { if (current()) setPending(list => list.filter(row => row.key !== item.key)); }, 15_000);
      })
      .catch(error => {
        if (!current()) return;
        const failure = getCommentSendFailure(error);
        if (failure === 'blocked') {
          // Content was refused: hand the text back so it can be edited.
          setPending(list => list.filter(row => row.key !== item.key));
          setText(value => value || item.text);
          setGifUrl(value => value || item.imageUrl);
          return;
        }
        setPending(list => list.map(row => row.key === item.key ? { ...row, status: 'failed', error: failure } : row));
      });
  }, [captureSend, createComment, postId, authorId]);

  const handleSubmit = useCallback(() => {
    if (!profile) {
      toast.error('Please sign in to comment');
      return;
    }
    const body = text.trim();
    if (!body && !gifUrl) return;
    send({ key: `${Date.now()}-${Math.random().toString(36).slice(2)}`, text: body, imageUrl: gifUrl, status: 'posting', replyingTo });
    setText('');
    setGifUrl(null);
    setReplyingTo(null);
    setShowGifPicker(false);
  }, [profile, text, gifUrl, replyingTo, send]);

  const handleReply = useCallback((commentId: string, username: string) => {
    setReplyingTo({ id: commentId, username });
    setText(`@${username} `);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  const cancelReply = useCallback(() => {
    setReplyingTo(null);
    setText('');
  }, []);

  const insertAt = useCallback(() => {
    setText(value => (value && !/\s$/.test(value) ? `${value} @` : `${value}@`));
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  const canSubmit = !!(text.trim() || gifUrl);
  const total = Math.max(comments?.length ?? 0, commentCount) + visiblePending.filter(item => item.status === 'posting').length;
  const countLabel = `${total.toLocaleString()} ${total === 1 ? 'comment' : 'comments'}`;

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-black/50 z-[90]"
            onClick={onClose}
          />

          {/* Sheet */}
          <motion.div
            ref={sheetRef}
            role="dialog"
            aria-label="Comments"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={handleDragEnd}
            className="fixed bottom-0 left-0 right-0 z-[91] mx-auto flex h-[72vh] max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[22px] bg-background shadow-2xl shadow-black/40"
          >
            {/* Header: drag anywhere here to close */}
            <div
              className="relative flex h-12 flex-shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
              onPointerDown={(e) => dragControls.start(e)}
            >
              <div className="absolute left-1/2 top-1.5 h-1 w-9 -translate-x-1/2 rounded-full bg-muted-foreground/25" />
              <h3 className="text-[13px] font-semibold tracking-tight">{countLabel}</h3>
              <button
                type="button"
                aria-label="Close comments"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onClose}
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-foreground/80 hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Comments list */}
            <div ref={listRef} className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pb-4 pt-1">
              {visiblePending.map(item => (
                <PendingRow
                  key={item.key}
                  item={item}
                  avatarUrl={profile?.avatar_url ?? null}
                  username={profile?.username ?? 'you'}
                  onRetry={() => send({ ...item, status: 'posting', error: undefined })}
                  onDiscard={() => setPending(list => list.filter(row => row.key !== item.key))}
                />
              ))}
              {isError ? (
                <CommentLoadError retry={() => void refetch()} pending={isFetching} />
              ) : isLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex gap-3">
                    <Skeleton className="h-9 w-9 flex-shrink-0 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-3 w-24" />
                      <Skeleton className="h-4 w-full" />
                    </div>
                  </div>
                ))
              ) : comments && comments.length > 0 ? (
                comments.map(comment => (
                  <CommentThread
                    key={comment.id}
                    comment={comment}
                    postId={postId}
                    onReply={handleReply}
                    onLike={handleLikeComment}
                    onDelete={handleDeleteComment}
                  />
                ))
              ) : visiblePending.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <p className="text-[15px] font-semibold">{hasNextPage ? 'More comments available' : 'No comments yet'}</p>
                  <p className="mt-1 text-sm text-muted-foreground">Start the conversation.</p>
                </div>
              ) : null}
              {hasNextPage && !isError && (
                <button
                  type="button"
                  disabled={isFetchingNextPage}
                  onClick={() => void fetchNextPage()}
                  className="mx-auto block min-h-[44px] px-4 text-[13px] font-medium text-muted-foreground disabled:opacity-60"
                >
                  {isFetchingNextPage ? 'Loading comments…' : 'View more comments'}
                </button>
              )}
            </div>

            {/* Composer */}
            {profile && (
              <div className="flex-shrink-0 border-t border-border/60 bg-background px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                <AnimatePresence initial={false}>
                  {replyingTo && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="flex items-center justify-between px-1 pb-1.5 text-[13px] text-muted-foreground"
                    >
                      <span>Replying to <span className="font-medium text-foreground">@{replyingTo.username}</span></span>
                      <button type="button" aria-label="Cancel reply" onClick={cancelReply} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted">
                        <X className="h-4 w-4" />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence initial={false}>
                  {gifUrl && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="pb-2 pl-12"
                    >
                      <div className="relative inline-block max-w-[120px] overflow-hidden rounded-xl">
                        <img src={gifUrl} alt="GIF preview" className="h-auto max-h-24 w-full object-cover" />
                        <button
                          type="button"
                          aria-label="Remove GIF"
                          onClick={clearGif}
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {!text && !gifUrl && !replyingTo && (
                  <div className="pb-2 pl-1">
                    <AICommentSuggestions onSelectComment={(comment) => setText(comment)} />
                  </div>
                )}

                <div className="flex items-end gap-2.5">
                  <Avatar className="mb-0.5 h-9 w-9 flex-shrink-0">
                    <AvatarImage src={profile.avatar_url || undefined} />
                    <AvatarFallback>{profile.username?.[0]?.toUpperCase()}</AvatarFallback>
                  </Avatar>

                  <div className="flex min-h-[44px] flex-1 items-end gap-1 rounded-[22px] bg-muted/80 py-1.5 pl-4 pr-1.5 focus-within:ring-1 focus-within:ring-foreground/15">
                    <div className="min-w-0 flex-1 py-[5px]">
                      <MentionInput
                        bare
                        dropUp
                        maxHeight={120}
                        inputRef={inputRef}
                        value={text}
                        onChange={setText}
                        placeholder={replyingTo ? `Reply to @${replyingTo.username}…` : 'Add comment…'}
                        ariaLabel="Comment"
                        onSubmit={handleSubmit}
                      />
                    </div>

                    <button
                      type="button"
                      aria-label="Mention someone"
                      onClick={insertAt}
                      className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-foreground/70 hover:bg-background/60"
                    >
                      <AtSign className="h-[18px] w-[18px]" />
                    </button>
                    <div className="relative">
                      <button
                        type="button"
                        aria-label="Insert GIF"
                        onClick={() => setShowGifPicker(value => !value)}
                        disabled={!!gifUrl}
                        className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-foreground/70 hover:bg-background/60 disabled:opacity-40"
                      >
                        <Smile className="h-[18px] w-[18px]" />
                      </button>
                      <AnimatePresence>
                        {showGifPicker && (
                          <div className="absolute bottom-full right-0 z-50 mb-3">
                            <GifPicker onSelect={handleGifSelect} onClose={() => setShowGifPicker(false)} />
                          </div>
                        )}
                      </AnimatePresence>
                    </div>
                    <AnimatePresence initial={false}>
                      {canSubmit && (
                        <motion.button
                          type="button"
                          aria-label="Post comment"
                          onClick={handleSubmit}
                          initial={{ scale: 0.6, opacity: 0, width: 0 }}
                          animate={{ scale: 1, opacity: 1, width: 32 }}
                          exit={{ scale: 0.6, opacity: 0, width: 0 }}
                          transition={{ duration: 0.15 }}
                          className="flex h-8 flex-shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
                        >
                          <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2.5} />
                        </motion.button>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}));

function PendingRow({ item, avatarUrl, username, onRetry, onDiscard }: {
  item: PendingComment; avatarUrl: string | null; username: string; onRetry: () => void; onDiscard: () => void;
}) {
  const failed = item.status === 'failed';
  return (
    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="flex gap-3" aria-live="polite">
      <Avatar className="h-9 w-9 flex-shrink-0">
        <AvatarImage src={avatarUrl || undefined} />
        <AvatarFallback className="text-xs">{username[0]?.toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className={cn('min-w-0 flex-1', !failed && 'opacity-80')}>
        <p className="text-[13px] font-semibold text-muted-foreground">{username}</p>
        {item.text && <p className="break-words text-[14px] leading-snug text-foreground/90">{item.text}</p>}
        {item.imageUrl && <img src={item.imageUrl} alt="GIF" className="mt-2 max-h-40 max-w-[160px] rounded-xl object-cover" />}
        {failed ? (
          <div className="mt-1 flex items-center gap-3 text-[12px]">
            <span className="text-destructive">{item.error || "Couldn't post."}</span>
            <button type="button" onClick={onRetry} className="flex min-h-[32px] items-center gap-1 font-semibold text-foreground"><RotateCcw className="h-3.5 w-3.5" />Retry</button>
            <button type="button" onClick={onDiscard} className="min-h-[32px] text-muted-foreground">Discard</button>
          </div>
        ) : (
          <p className="mt-1 text-[12px] text-muted-foreground">Posting…</p>
        )}
      </div>
    </motion.div>
  );
}
