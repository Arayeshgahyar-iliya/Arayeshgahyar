import { useEffect, useState } from 'react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackIcon?: string;
  eager?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
  width?: number;
  height?: number;
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackIcon = 'content_cut',
  eager = false,
  fetchPriority,
  width = 800,
  height = 600,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-surface-container-low via-surface-container to-surface-container-high text-primary/70 ${className}`}
      >
        <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
          {fallbackIcon}
        </span>
        <span className="font-label text-label-sm text-on-surface-variant px-2 text-center line-clamp-1">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      // Explicit dimensions reserve the aspect ratio before load (CLS);
      // callers' fixed-size classes still decide the rendered box.
      width={width ?? 800}
      height={height ?? 600}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
