import * as React from "react";
import * as AvatarPrimitive from "@radix-ui/react-avatar";

import { cn } from "@/lib/utils";
import { transformedImage } from "@/lib/imageTransform";
import { resolveProfileAvatarUrl } from "@/lib/profileAvatarCache";
import { useFastSignedUrl } from "@/hooks/useFastSignedUrl";
import { getCachedSignedUrl, needsSigning } from "@/lib/signedUrlCache";
import { normalizeMediaUrl } from "@/lib/mediaUrl";

/**
 * Resolves a stored avatar link the same way as ProfileAvatarImage: legacy Supabase links,
 * bare storage paths and unsigned Firebase links all become loadable URLs.
 * Local previews (blob:/data:) are returned as they are.
 */
export function useAvatarSrc(src: string | null | undefined): string | undefined {
  const local = typeof src === 'string' && /^(blob:|data:)/i.test(src);
  const signed = useFastSignedUrl(local ? null : src);
  const normalized = local ? null : normalizeMediaUrl(src);
  if (local) return src as string;
  return signed || (normalized && !needsSigning(normalized) ? normalized : getCachedSignedUrl(normalized) || normalized) || undefined;
}

/** A plain <img> for avatars drawn outside the Avatar component. Renders nothing when there is no usable link. */
export function AvatarImg({ src, ...props }: Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src?: string | null }) {
  const display = useAvatarSrc(src);
  const [failed, setFailed] = React.useState<string | null>(null);
  if (!display || failed === display) return null;
  return <img {...props} src={display} onError={(e) => { setFailed(display); props.onError?.(e); }} />;
}

// Avatar with properly sized ring that matches the avatar container
const Avatar = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Root>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Root
    ref={ref}
    className={cn(
      "relative flex shrink-0 overflow-hidden rounded-full",
      "h-10 w-10", // Default size - can be overridden
      className
    )}
    {...props}
  />
));
Avatar.displayName = AvatarPrimitive.Root.displayName;

const AvatarImage = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Image>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Image>
>(({ className, src, ...props }, ref) => {
  const display = useAvatarSrc(src);
  return (
    <AvatarPrimitive.Image
      ref={ref}
      src={display}
      className={cn("aspect-square h-full w-full object-cover", className)}
      {...props}
    />
  );
});
AvatarImage.displayName = AvatarPrimitive.Image.displayName;

const AvatarFallback = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Fallback>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Fallback>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Fallback
    ref={ref}
    className={cn(
      "flex h-full w-full items-center justify-center rounded-full",
      "bg-secondary/80 text-secondary-foreground font-medium",
      className
    )}
    {...props}
  />
));
AvatarFallback.displayName = AvatarPrimitive.Fallback.displayName;

/** Avatar image — resolves cached URL, signs storage URLs, optimizes size. */
const ProfileAvatarImage = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Image>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Image> & {
    profileId?: string | null;
    /** Optional explicit size for storage transforms (default 128). */
    transformSize?: number;
    /** Above-fold avatars — eager decode, no lazy delay */
    priority?: boolean;
  }
>(({ profileId, src, className, transformSize = 128, priority = false, ...props }, ref) => {
  const resolved = React.useMemo(
    () => resolveProfileAvatarUrl(profileId, src),
    [profileId, src],
  );
  const signed = useFastSignedUrl(resolved);
  const normalized = normalizeMediaUrl(resolved);
  const displayRaw =
    signed ||
    (normalized && !needsSigning(normalized) ? normalized : getCachedSignedUrl(normalized) || normalized);
  const optimized = React.useMemo(
    () =>
      displayRaw
        ? transformedImage(displayRaw, { width: transformSize, height: transformSize, quality: 82 })
        : undefined,
    [displayRaw, transformSize],
  );

  const imgRef = React.useRef<React.ElementRef<typeof AvatarPrimitive.Image>>(null);
  React.useEffect(() => {
    if (!priority || !imgRef.current) return;
    if ('fetchPriority' in imgRef.current) {
      (imgRef.current as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
    }
  }, [priority, optimized]);

  const setImgRef = React.useCallback(
    (node: React.ElementRef<typeof AvatarPrimitive.Image> | null) => {
      imgRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  return (
    <AvatarPrimitive.Image
      ref={setImgRef}
      src={optimized}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      // @ts-expect-error fetchpriority is valid HTML; React types still prefer camelCase
      fetchpriority={priority ? 'high' : 'auto'}
      className={cn("aspect-square h-full w-full object-cover", className)}
      {...props}
    />
  );
});
ProfileAvatarImage.displayName = "ProfileAvatarImage";

export { Avatar, AvatarImage, AvatarFallback, ProfileAvatarImage };
