import React from 'react';

export type HeaderIconName =
  | 'cart' | 'search' | 'menu' | 'person' | 'support'
  | 'home' | 'store' | 'bag' | 'calendar' | 'close' | 'send' | 'review' | 'info' | 'partner'
  | 'chevron' | 'bell' | 'shield' | 'settings' | 'logout' | 'doc' | 'bolt';

const PATHS: Record<HeaderIconName, React.ReactNode> = {
  cart: (<>
    <path d="M6.1 8h13.2l-1.25 7.15a2.05 2.05 0 0 1-2.02 1.7H9.15a2.05 2.05 0 0 1-2.01-1.6L5.05 5.05A1.55 1.55 0 0 0 3.53 3.8H2.8" fill="currentColor" fillOpacity="0.14" />
    <path d="M9.45 10.1v4.45M12.85 10.1v4.45M16.25 10.1v4.45" strokeWidth="1.35" opacity="0.72" />
    <circle cx="9.35" cy="20.15" r="1.45" fill="currentColor" stroke="none" />
    <circle cx="17.15" cy="20.15" r="1.45" fill="currentColor" stroke="none" />
  </>),
  search: (<>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </>),
  menu: (<>
    <path d="M4.5 7h15M4.5 12h15M4.5 17h15" />
  </>),
  person: (<>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M5 20c1.2-3.2 3.8-4.8 7-4.8s5.8 1.6 7 4.8" />
  </>),
  // Support headset: headband, two ear pads and a microphone boom —
  // detailed enough to read at a glance, still one minimal line icon.
  support: (<>
    <path d="M5.2 13.6v-1.8a6.8 6.8 0 0 1 13.6 0v1.8" />
    <rect x="3.7" y="12.7" width="3.1" height="5.2" rx="1.55" fill="currentColor" fillOpacity="0.2" />
    <rect x="17.2" y="12.7" width="3.1" height="5.2" rx="1.55" fill="currentColor" fillOpacity="0.2" />
    <path d="M18.8 17.9v.6a2.6 2.6 0 0 1-2.6 2.6h-2.4" />
    <path d="M11.2 20.2v1.8" strokeWidth="2.3" />
  </>),
  home: (<>
    <path d="m4.5 11 7.5-6.5L19.5 11" />
    <path d="M6.5 9.5V20h11V9.5" />
    <path d="M10 20v-5h4v5" />
  </>),
  store: (<>
    <path d="M4.5 9.5 5.7 4.8h12.6l1.2 4.7a2.9 2.9 0 0 1-5.7.9 2.9 2.9 0 0 1-5.6 0 2.9 2.9 0 0 1-5.7-.9Z" />
    <path d="M5.8 12.6V20h12.4v-7.4" />
    <path d="M9.6 20v-4.6h4.8V20" />
  </>),
  bag: (<>
    <path d="M5.5 8h13l-1 12h-11l-1-12Z" />
    <path d="M9 10.5V6.8a3 3 0 0 1 6 0v3.7" />
  </>),
  calendar: (<>
    <rect x="4" y="5.5" width="16" height="15" rx="2.4" />
    <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
  </>),
  send: (<>
    <path d="M20.5 3.5 10.8 13.2" />
    <path d="M20.5 3.5 14 20.5l-3.2-7.3L3.5 10 20.5 3.5Z" />
  </>),
  review: (<>
    <path d="M5 4.5h14v11H9l-4 3.5v-14.5Z" />
    <path d="m12 7 .9 1.9 2.1.3-1.5 1.5.35 2.1L12 11.8l-1.85 1 .35-2.1L9 9.2l2.1-.3L12 7Z" />
  </>),
  info: (<>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5" />
    <circle cx="12" cy="7.8" r="1.15" fill="currentColor" stroke="none" />
  </>),
  partner: (<>
    <path d="M4.5 20.5v-11l7.5-5 7.5 5v11" />
    <path d="M12 20.5v-5M9.5 18h5" />
  </>),
  chevron: (<>
    <path d="m14.5 5.5-6 6.5 6 6.5" />
  </>),
  bell: (<>
    <path d="M6 16.5v-5a6 6 0 0 1 12 0v5l1.4 2.8H4.6L6 16.5Z" />
    <path d="M10 21a2.2 2.2 0 0 0 4 0" />
  </>),
  shield: (<>
    <path d="M12 3.5 5 6v5.5c0 4.4 2.9 7.4 7 9 4.1-1.6 7-4.6 7-9V6l-7-2.5Z" />
    <path d="m9 11.8 2.1 2.1 4-4.2" />
  </>),
  settings: (<>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9 18 18M18 6l-2.1 2.1M8.1 15.9 6 18" />
  </>),
  logout: (<>
    <path d="M14 5H7.5A1.5 1.5 0 0 0 6 6.5v11A1.5 1.5 0 0 0 7.5 19H14" />
    <path d="M10.5 12h9M16.5 8.5 20 12l-3.5 3.5" />
  </>),
  doc: (<>
    <path d="M7 3.5h6.5L18 8v12.5H7v-17Z" />
    <path d="M13.5 3.5V8H18M9.8 12.5h4.8M9.8 16h4.8" />
  </>),
  bolt: (<>
    <path d="M13.2 2.8 5.4 13.1h5l-1.1 8.1 7.8-10.3h-5l1.1-8.1Z" fill="currentColor" fillOpacity="0.22" />
  </>),
  close: (<>
    <path d="m6 6 12 12M18 6 6 18" />
  </>),
};

/** Critical mobile/header icons as inline SVG: always complete, same
 * size and alignment, never dependent on the icon-font subset loading
 * and never leaking raw English icon names. */
export function HeaderIcon({ name, className = 'w-6 h-6' }: { name: HeaderIconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'cart' ? 1.95 : name === 'bolt' ? 1.9 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {PATHS[name]}
    </svg>
  );
}
