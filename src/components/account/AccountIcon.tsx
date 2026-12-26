export type AccountIconName =
  | 'expand' | 'check' | 'close' | 'key' | 'copy' | 'mail'
  | 'chevron-left' | 'logout' | 'warning'
  | 'calendar' | 'package' | 'bell' | 'heart' | 'person' | 'pin'
  | 'star' | 'lock' | 'shield' | 'send' | 'devices' | 'login'
  | 'phone' | 'trash' | 'edit' | 'plus';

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
  calendar: (<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M7.5 14h3M7.5 17h3M13.5 14h3" /></>),
  package: (<><path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z" /><path d="m4 7 8 4 8-4M12 11v10" /></>),
  bell: (<><path d="M18 9a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7" /><path d="M10 20a2 2 0 0 0 4 0" /></>),
  heart: <path d="M12 20.5S4 15.5 4 9.8A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8c0 5.7-8 10.7-8 10.7Z" />,
  person: (<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" /></>),
  pin: (<><path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z" /><circle cx="12" cy="10" r="2.5" /></>),
  star: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1L3.2 9.4l6.1-.8L12 3Z" />,
  lock: (<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4M12 15v2" /></>),
  shield: (<><path d="M12 3 5 5.8v5.4c0 4.6 3 7.8 7 9.8 4-2 7-5.2 7-9.8V5.8L12 3Z" /><path d="m9 11.8 2.2 2.2L15.4 9.8" /></>),
  send: (<><path d="M21 3 10.2 13.8M21 3l-6.8 18-3.4-7.2L3.6 10.4 21 3Z" /></>),
  devices: (<><rect x="3" y="4.5" width="13" height="10" rx="2" /><path d="M7 20h6M10 14.5V20" /><rect x="16.5" y="10" width="5" height="10" rx="1.5" /></>),
  login: (<><path d="M15 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3" /><path d="m10 17 5-5-5-5M15 12H3" /></>),
  phone: (<><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M10.5 5h3M11 18.5h2" /></>),
  trash: (<><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6" /></>),
  edit: (<><path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1 1-4L16.5 4.5Z" /></>),
  plus: <path d="M12 5v14M5 12h14" />,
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
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

/** One quiet glass-green icon chip used at the head of every account
 *  section, so each section is recognised by the same visual language. */
export function AccountSectionIcon({ name }: { name: AccountIconName }) {
  return (
    <span className="ay-account-section-icon" aria-hidden="true">
      <AccountIcon name={name} size={19} />
    </span>
  );
}
