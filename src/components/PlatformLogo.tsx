import React, { useId } from 'react';
import { EITAA_LOGO, RUBIKA_LOGO } from '../assets/platformLogos';

export type PlatformId =
  | 'telegram'
  | 'instagram'
  | 'email'
  | 'bale'
  | 'eitaa'
  | 'rubika';

interface PlatformLogoProps {
  platform: PlatformId;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlatformLogoProps['size']>, string> = {
  xs: 'w-4 h-4',
  sm: 'w-5 h-5',
  md: 'w-7 h-7',
  lg: 'w-11 h-11',
};

export function PlatformLogo({ platform, size = 'md', className = '' }: PlatformLogoProps) {
  const uid = useId().replace(/:/g, '');
  const sizeClass = SIZE_CLASSES[size];

  if (platform === 'telegram') {
    const gradId = `tg-grad-${uid}`;
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`${sizeClass} shrink-0 ${className}`}
      >
        <defs>
          <linearGradient id={gradId} x1="12" y1="0" x2="12" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2AABEE" />
            <stop offset="100%" stopColor="#229ED9" />
          </linearGradient>
        </defs>
        <circle cx="12" cy="12" r="11.5" fill={`url(#${gradId})`} />
        <path
          d="M17.85 7.12L15.72 17.17C15.56 17.88 15.14 18.06 14.54 17.72L11.29 15.33L9.72 16.84C9.55 17.01 9.4 17.16 9.07 17.16L9.3 13.86L15.32 8.42C15.58 8.19 15.26 8.06 14.92 8.29L7.48 12.97L4.28 11.97C3.58 11.75 3.57 11.27 4.43 10.94L16.92 6.13C17.5 5.91 18.01 6.27 17.85 7.12Z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }

  if (platform === 'instagram') {
    const gradId = `ig-grad-${uid}`;
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`${sizeClass} shrink-0 ${className}`}
      >
        <defs>
          <radialGradient id={gradId} cx="30%" cy="107%" r="150%">
            <stop offset="0%" stopColor="#FDF497" />
            <stop offset="10%" stopColor="#FDF497" />
            <stop offset="45%" stopColor="#FD5949" />
            <stop offset="68%" stopColor="#D6249F" />
            <stop offset="100%" stopColor="#285AEB" />
          </radialGradient>
        </defs>
        <rect x="0.5" y="0.5" width="23" height="23" rx="6" fill={`url(#${gradId})`} />
        <rect
          x="5.2"
          y="5.2"
          width="13.6"
          height="13.6"
          rx="4"
          stroke="#FFFFFF"
          strokeWidth="1.75"
        />
        <circle cx="12" cy="12" r="3.3" stroke="#FFFFFF" strokeWidth="1.75" />
        <circle cx="16.15" cy="7.85" r="0.95" fill="#FFFFFF" />
      </svg>
    );
  }

  if (platform === 'email') {
    // Atomic Mail mark (the site's mailbox is @atomicmail.io, not Gmail):
    // green atom symbol on black, redrawn as inline SVG in the brand colors
    // from Atomic Mail's press kit (#0DF189 on #000000) so it needs no
    // external file or CDN and always loads in Iran.
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`${sizeClass} shrink-0 ${className}`}
      >
        <rect x="0.5" y="0.5" width="23" height="23" rx="6" fill="#000000" />
        <g stroke="#0DF189" strokeWidth="1.45">
          <ellipse cx="12" cy="12" rx="7.6" ry="3.1" />
          <ellipse cx="12" cy="12" rx="7.6" ry="3.1" transform="rotate(60 12 12)" />
          <ellipse cx="12" cy="12" rx="7.6" ry="3.1" transform="rotate(120 12 12)" />
        </g>
        <circle cx="12" cy="12" r="1.9" fill="#0DF189" />
        <circle cx="18.9" cy="9.4" r="1.25" fill="#0DF189" />
      </svg>
    );
  }

  if (platform === 'bale') {
    const gradId = `bale-grad-${uid}`;
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`${sizeClass} shrink-0 ${className}`}
      >
        <defs>
          <linearGradient id={gradId} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#5BE28D" />
            <stop offset="100%" stopColor="#12B76A" />
          </linearGradient>
        </defs>
        <rect x="0.5" y="0.5" width="23" height="23" rx="6" fill={`url(#${gradId})`} />
        <path
          d="M12 4.8C7.85 4.8 4.5 7.86 4.5 11.64C4.5 13.73 5.53 15.6 7.15 16.85L6.52 19.36L9.28 18.06C10.14 18.33 11.05 18.48 12 18.48C16.15 18.48 19.5 15.42 19.5 11.64C19.5 7.86 16.15 4.8 12 4.8Z"
          fill="#FFFFFF"
        />
        <path
          d="M9.1 11.65L11.05 13.6L15.15 9.5"
          stroke="#12B76A"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (platform === 'eitaa') {
    return (
      <span
        className={`${sizeClass} relative shrink-0 inline-flex items-center justify-center overflow-hidden rounded-[24%] ${className}`}
      >
        <span aria-hidden="true" className="absolute inset-[3%] rounded-[24%] bg-white" />
        <img
          src={EITAA_LOGO}
          width={128}
          height={128}
          loading="lazy"
          decoding="async"
          alt="لوگوی رسمی ایتا"
          className="relative z-10 w-full h-full object-contain scale-[2.12]"
        />
      </span>
    );
  }

  // Rubika
  return (
    <span className={`${sizeClass} shrink-0 inline-flex items-center justify-center overflow-hidden rounded-md ${className}`}>
      <img
        src={RUBIKA_LOGO}
          width={128}
          height={128}
          loading="lazy"
          decoding="async"
        alt="لوگوی رسمی روبیکا"
        className="w-full h-full object-contain scale-[1.08]"
      />
    </span>
  );
}
