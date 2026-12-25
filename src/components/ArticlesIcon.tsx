import React from 'react';

/** Meaningful articles mark: an open guide book with text lines and a
 * gold spark — reads as "read a guide", not a generic document. Inline
 * SVG so it never depends on the icon-font subset or any CDN. */
export function ArticlesIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path
        d="M12 6.2C10.6 4.9 8.7 4.3 5.6 4.3c-.6 0-1.1.05-1.6.14v13.9c.5-.09 1-.14 1.6-.14 3.1 0 5 .6 6.4 1.9 1.4-1.3 3.3-1.9 6.4-1.9.6 0 1.1.05 1.6.14V4.44c-.5-.09-1-.14-1.6-.14-3.1 0-5 .6-6.4 1.9Z"
        fill="currentColor"
        opacity="0.16"
      />
      <path
        d="M12 6.2C10.6 4.9 8.7 4.3 5.6 4.3c-.6 0-1.1.05-1.6.14v13.9c.5-.09 1-.14 1.6-.14 3.1 0 5 .6 6.4 1.9 1.4-1.3 3.3-1.9 6.4-1.9.6 0 1.1.05 1.6.14V4.44c-.5-.09-1-.14-1.6-.14-3.1 0-5 .6-6.4 1.9Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M12 6.2v13.9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path
        d="M6.6 8.2c1.5-.1 2.7.15 3.7.8M6.6 11.2c1.5-.1 2.7.15 3.7.8M17.4 8.2c-1.5-.1-2.7.15-3.7.8M17.4 11.2c-1.5-.1-2.7.15-3.7.8"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
      <path
        d="m18.7 1.9.55 1.35 1.35.55-1.35.55-.55 1.35-.55-1.35-1.35-.55 1.35-.55.55-1.35Z"
        fill="#e5c158"
      />
    </svg>
  );
}
