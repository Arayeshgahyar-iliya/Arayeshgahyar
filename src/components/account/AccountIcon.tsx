type AccountIconName =
  | 'expand' | 'check' | 'close' | 'key' | 'copy' | 'mail'
  | 'chevron-left' | 'logout' | 'warning';

const PATHS: Record<AccountIconName, React.ReactNode> = {
  expand: <path d="m6 9.5 6 6 6-6" />,
  check: <path d="m4.5 12.5 5 5L19.5 7" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  key: (<>
    <circle cx="8" cy="15.5" r="4.5" />
    <path d="m11.2 12.3 8.3-8.3M16.5 7.5l3 3M13.8 10.2l2.4 2.4" />
  </>),
  copy: (<>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </>),
  mail: (<>
    <rect x="3" y="5.5" width="18" height="13" rx="2" />
    <path d="m3.5 7 8.5 6 8.5-6" />
  </>),
  'chevron-left': <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />,
  logout: (<>
    <path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3" />
    <path d="m16 17 5-5-5-5M21 12H9" />
  </>),
  warning: (<>
    <path d="M12 4 2.8 20h18.4L12 4Z" />
    <path d="M12 10v4.5" />
    <circle cx="12" cy="17.2" r="0.6" fill="currentColor" />
  </>),
};

/** Internal SVG icons for the account page: always render, never depend
 *  on the subset icon font (which can show raw English or blank). */
export function AccountIcon({ name, size = 20, className = '' }: { name: AccountIconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
