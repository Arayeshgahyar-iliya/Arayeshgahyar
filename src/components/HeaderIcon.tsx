import React from 'react';

export type HeaderIconName =
  | 'cart' | 'search' | 'menu' | 'person' | 'support'
  | 'home' | 'store' | 'bag' | 'calendar' | 'close' | 'send' | 'review' | 'info' | 'partner';

const PATHS: Record<HeaderIconName, React.ReactNode> = {
  cart: (<>
    <path d="M3 4h2.2l2.1 11.2a1.8 1.8 0 0 0 1.77 1.45h7.9a1.8 1.8 0 0 0 1.76-1.38L20.2 8H6" />
    <circle cx="9.6" cy="20" r="1.35" fill="currentColor" stroke="none" />
    <circle cx="17.4" cy="20" r="1.35" fill="currentColor" stroke="none" />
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
  support: (<>
    <path d="M5 13a7 7 0 0 1 14 0" />
    <rect x="3.6" y="12.6" width="3.4" height="6" rx="1.6" />
    <rect x="17" y="12.6" width="3.4" height="6" rx="1.6" />
    <path d="M19.4 18.6c-.4 1.5-1.8 2.4-4 2.4h-2.2" />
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
      strokeWidth={name === 'cart' ? 2.15 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {PATHS[name]}
    </svg>
  );
}
