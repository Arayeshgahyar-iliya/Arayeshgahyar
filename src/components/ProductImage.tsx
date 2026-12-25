import { useEffect, useState } from 'react';

interface ProductImageProps {
  src: string;
  alt: string;
  /** Frame classes (size/aspect/rounding). The frame keeps a fixed ratio. */
  className?: string;
  eager?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
  /** Compact frames (thumbs, cart) get tighter padding and no caption. */
  compact?: boolean;
  focal?: { x: number; y: number; zoom: number };
  /** Detail page: always show the complete original photo. */
  full?: boolean;
}

/**
 * Product photo frame: fixed aspect ratio, the whole product always visible
 * (object-contain on a soft brand-tinted backdrop, never cropped in half),
 * with a meaningful placeholder when the photo is missing or fails to load.
 * Works in both themes because every color comes from theme tokens.
 */
export function ProductImage({
  src,
  alt,
  className = 'aspect-[4/3] w-full',
  eager = false,
  fetchPriority,
  compact = false,
  focal,
  full = false,
}: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <span
      className={`relative block overflow-hidden bg-gradient-to-br from-surface-container-low via-surface-container to-surface-container-high ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(0,103,163,0.14),transparent_62%)]"
      />
      {failed || !src ? (
        <span
          role="img"
          aria-label={alt}
          className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-primary"
        >
          <span
            className={`material-symbols-outlined ${compact ? 'text-title-md' : 'text-headline-md'}`}
            aria-hidden="true"
          >
            shopping_bag
          </span>
          {!compact && (
            <>
              <span className="px-3 text-center font-label text-label-sm text-on-surface-variant line-clamp-2">
                {alt}
              </span>
              <span className="font-label text-label-sm text-on-surface-variant">
                تصویر محصول به‌زودی
              </span>
            </>
          )}
        </span>
      ) : (
        <img
          src={src}
          alt={alt}
          width={800}
          height={600}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={fetchPriority}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={full ? undefined : {
            objectPosition: `${focal?.x ?? 50}% ${focal?.y ?? 50}%`,
            transform: `scale(${Math.max(0.5, Math.min(2.2, focal?.zoom ?? 1))})`,
            transformOrigin: `${focal?.x ?? 50}% ${focal?.y ?? 50}%`,
          }}
          className={full
            ? 'relative mx-auto block h-auto max-h-[min(72dvh,640px)] w-auto max-w-full object-contain p-0'
            : 'absolute inset-0 h-full w-full object-cover'}
        />
      )}
    </span>
  );
}
