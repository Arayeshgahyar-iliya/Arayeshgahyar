import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';

/**
 * Minimal settings-list primitives shared by the owner/admin/barber
 * panels, the customer account, login and the mini-app.
 * One pattern everywhere: grouped rows, the current value on the
 * trailing side, a chevron when the row goes somewhere, a clearly
 * filled active row, and danger actions isolated at the bottom in red.
 * Presentation only — callers keep their own permissions and logic.
 */

export function SettingsGroup({
  title,
  children,
  className = '',
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`ay-settings-group ${className}`} aria-label={title}>
      {title && <h2 className="ay-settings-group-title !pt-3 !pb-0.5 text-[13px]">{title}</h2>}
      <div>{children}</div>
    </section>
  );
}

interface SettingsRowProps {
  label: React.ReactNode;
  /** Current value shown before the chevron, e.g. «فعال» or a count. */
  value?: React.ReactNode;
  hint?: string;
  icon?: string;
  /** Internal SVG icon; use when the subset icon font has no glyph. */
  iconNode?: React.ReactNode;
  active?: boolean;
  danger?: boolean;
  onClick?: () => void;
  to?: string;
  ariaCurrent?: boolean;
}

export function SettingsRow({
  label,
  value,
  hint,
  icon,
  iconNode,
  active = false,
  danger = false,
  onClick,
  to,
  ariaCurrent,
}: SettingsRowProps) {
  const interactive = Boolean(onClick || to);
  const className = [
    'ay-settings-row !min-h-[52px] !px-3.5 !py-2.5 gap-2.5 text-[14px] leading-snug',
    interactive ? 'hover:bg-surface-container-low active:bg-primary/10 transition-colors' : '',
    active ? '!bg-primary/12 text-primary font-bold shadow-[inset_3px_0_0_var(--color-primary,#19e6e6)]' : 'text-pearl',
    danger ? '!text-error hover:!bg-error/10' : '',
  ].join(' ');
  const body = (
    <>
      {iconNode ? (
        <span
          className={`shrink-0 inline-flex ${danger ? 'text-error' : active ? 'text-primary' : 'text-on-surface-variant'}`}
          aria-hidden="true"
        >
          {iconNode}
        </span>
      ) : icon ? (
        <span
          className={`material-symbols-outlined text-[20px] shrink-0 ${
            danger ? 'text-error' : active ? 'text-primary' : 'text-on-surface-variant'
          }`}
          aria-hidden="true"
        >
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{label}</span>
        {hint && (
          <span className="block truncate font-label text-[11px] font-normal text-on-surface-variant">
            {hint}
          </span>
        )}
      </span>
      {value !== undefined && value !== null && value !== '' && (
        <span
          className={`ay-settings-value !mr-0 max-w-[42%] truncate text-[12.5px] ${
            active ? '!text-primary' : ''
          } ${danger ? '!text-error' : ''}`}
        >
          {value}
        </span>
      )}
      {active && (
        <span className="material-symbols-outlined text-[18px] shrink-0 text-primary" aria-hidden="true">
          check
        </span>
      )}
      {interactive && !active && (
        <span className="ay-settings-chevron material-symbols-outlined text-[18px]" aria-hidden="true">
          chevron_left
        </span>
      )}
    </>
  );
  if (to) {
    return (
      <Link to={to} className={className} aria-current={ariaCurrent || active ? 'page' : undefined}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={className}
        aria-current={ariaCurrent || active ? 'page' : undefined}
      >
        {body}
      </button>
    );
  }
  return <div className={className}>{body}</div>;
}

export interface MobileMenuItem {
  id: string;
  label: string;
  icon?: string;
  /** Internal SVG icon; use when the subset icon font has no glyph. */
  iconNode?: React.ReactNode;
  active?: boolean;
  value?: React.ReactNode;
  onClick: () => void;
}

export interface MobileMenuGroup {
  title: string;
  items: MobileMenuItem[];
}

/**
 * Full grouped section list for the small-screen panel drawer.
 * Replaces the old two-column chip grid, which truncated labels.
 * Logout sits alone at the very bottom, in red.
 */
export function PanelMobileMenu({
  title,
  groups,
  onClose,
  onLogout,
}: {
  title: string;
  groups: MobileMenuGroup[];
  onClose: () => void;
  onLogout?: () => void;
}) {
  // Lock the page behind the sheet: without this, touch scroll chains
  // into the panel page, the browser chrome shows/hides, the dvh height
  // keeps changing and the menu jumps and repaints while scrolling.
  useEffect(() => {
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
    };
  }, []);
  return (
    <div
      className="ay-panel-mobile-menu w-full min-h-0 h-[86dvh] max-h-full overflow-hidden rounded-t-3xl border-t border-outline bg-surface px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="shrink-0 px-1 py-1 bg-surface flex items-center justify-between">
        <span className="font-title text-title-md text-pearl">{title}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن فهرست بخش‌ها"
          className="w-11 h-11 rounded-full text-on-surface-variant hover:text-pearl inline-flex items-center justify-center"
        >
          <span className="material-symbols-outlined" aria-hidden="true">close</span>
        </button>
      </div>
      <div className="ay-panel-mobile-menu-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3 pb-1">
      {groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <SettingsGroup key={group.title} title={group.title} className="shrink-0">
            {group.items.map((item) => (
              <SettingsRow
                key={item.id}
                label={item.label}
                icon={item.icon}
                iconNode={item.iconNode}
                value={item.active ? 'بخش فعلی' : item.value}
                active={item.active}
                onClick={item.onClick}
              />
            ))}
          </SettingsGroup>
        ))}
      {onLogout && (
        <SettingsGroup className="shrink-0">
          <SettingsRow label="خروج از حساب" icon="logout" danger onClick={onLogout} />
        </SettingsGroup>
      )}
      </div>
    </div>
  );
}

/** Compact page heading: one title, optional current-value pill, one action. */
export function PanelHeading({
  title,
  value,
  action,
}: {
  title: string;
  value?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 min-w-0">
      <h1 className="font-headline text-title-lg sm:text-headline-sm text-pearl truncate">{title}</h1>
      <div className="flex items-center gap-2 shrink-0">
        {value !== undefined && value !== null && (
          <span className="px-2.5 py-1 rounded-full bg-primary/12 border border-primary/35 font-label text-[11.5px] text-primary tabular-nums whitespace-nowrap">
            {value}
          </span>
        )}
        {action}
      </div>
    </div>
  );
}

/** Small stat card that stays readable at 320px: label above, value below. */
export function PanelStat({
  label,
  value,
  tone = 'text-pearl',
}: {
  label: string;
  value: React.ReactNode;
  tone?: string;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-outline-variant bg-surface-container px-3 py-2.5">
      <span className="block truncate font-label text-[11.5px] text-on-surface-variant">{label}</span>
      <p className={`mt-0.5 font-title text-title-md tabular-nums break-words ${tone}`}>{value}</p>
    </div>
  );
}

/** Authenticator-app icon as an internal SVG (phone + key): the subset
 * icon font has no phonelink_lock glyph, so the font name leaked. */
export function AuthenticatorIcon({ className = 'w-[22px] h-[22px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <line x1="10.5" y1="5" x2="13.5" y2="5" />
      <circle cx="12" cy="11" r="2.6" />
      <path d="M12 13.6v3.2M12 15.2h2" />
    </svg>
  );
}
