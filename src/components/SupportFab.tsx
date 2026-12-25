import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { fetchBotEntryUrl, resolveTelegramBotUrl } from '../lib/telegram';
import { HeaderIcon } from './HeaderIcon';

/**
 * Floating support button (frozen on every page, Digikala-style logic):
 * on mobile it is an icon-only circle beside the compact bottom dock;
 * on desktop it keeps its label. It expands to the site's real support
 * routes — contact page and the Telegram store bot.
 */
export function SupportFab({ docked = true, hidden = false }: { docked?: boolean; hidden?: boolean }) {
  const { siteSettings, consentGateOpen, authUser, authLoading } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const botUrl = resolveTelegramBotUrl(siteSettings);

  // Returning from login with ?support=open opens the panel bottom-left,
  // then the marker is removed so a refresh does not reopen it.
  useEffect(() => {
    if (authLoading || !authUser) return;
    const params = new URLSearchParams(location.search);
    if (params.get('support') !== 'open') return;
    setOpen(true);
    params.delete('support');
    const search = params.toString();
    navigate({ pathname: location.pathname, ...(search ? { search: `?${search}` } : {}), hash: location.hash }, { replace: true });
  }, [authLoading, authUser, location.hash, location.pathname, location.search, navigate]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={`ay-support-fab fixed z-40 flex flex-col items-start gap-2 transition-all duration-[460ms] ease-[cubic-bezier(.22,1,.36,1)] ${hidden && !open ? 'max-lg:translate-y-[140%] max-lg:opacity-0 max-lg:pointer-events-none' : ''} ${
        consentGateOpen
          ? 'bottom-[calc(17.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-40'
          : docked
            ? 'ay-support-fab-docked bottom-[calc(0.375rem+env(safe-area-inset-bottom,0px))] lg:bottom-6'
            : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-6'
      }`}
    >
      {open && (
        <div
          role="menu"
          aria-label="راه‌های پشتیبانی"
          className="ay-support-menu w-64 max-w-[calc(100dvw-24px)] p-1.5"
        >
          <Link
            to="/contact"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex min-h-[44px] items-center gap-2.5 px-3 rounded-xl font-label text-label-md text-pearl hover:bg-surface-container"
          >
            <HeaderIcon name="support" className="w-6 h-6" />
            پشتیبانی و تماس با ما
          </Link>
          {botUrl && (
            <a
              href={botUrl}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              onClick={async (e) => { e.preventDefault(); setOpen(false); window.open(await fetchBotEntryUrl(siteSettings, 'direct'), '_blank', 'noopener,noreferrer'); }}
              className="flex min-h-[44px] items-center gap-2.5 px-3 rounded-xl font-label text-label-md text-pearl hover:bg-surface-container"
            >
<HeaderIcon name="send" className="w-6 h-6 text-primary" />
              پشتیبانی در ربات تلگرام
            </a>
          )}
          <Link
            to="/complaints"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex min-h-[44px] items-center gap-2.5 px-3 rounded-xl font-label text-label-md text-pearl hover:bg-surface-container"
          >
<HeaderIcon name="review" className="w-6 h-6 text-primary" />
            ثبت نظر یا شکایت
          </Link>
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          if (!authLoading && !authUser) {
            const params = new URLSearchParams(location.search);
            params.set('support', 'open');
            const back = `${location.pathname}?${params.toString()}${location.hash}`;
            navigate(`/login?next=${encodeURIComponent(back)}`);
            return;
          }
          setOpen((value) => !value);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={authUser ? "پشتیبانی" : "ورود برای پشتیبانی"}
        className="ay-support-btn inline-flex h-[48px] w-[48px] min-h-[48px] items-center justify-center gap-2 rounded-full p-0 font-label text-label-md font-bold lg:h-12 lg:w-auto lg:min-h-[48px] lg:justify-start lg:ps-2 lg:pe-4"
      >
        <span className="relative w-8 h-8 rounded-full border border-white/45 bg-gradient-to-br from-white/40 via-white/18 to-fuchsia-300/25 shadow-[inset_0_1px_0_rgba(255,255,255,.65),0_5px_14px_-6px_rgba(124,93,191,.55)] flex items-center justify-center shrink-0">
          <HeaderIcon name="support" className="w-6 h-6 lg:w-5 lg:h-5 drop-shadow-[0_1px_3px_rgba(124,93,191,.45)]" />
          <span className="absolute -bottom-0.5 -left-0.5 w-2.5 h-2.5 rounded-full bg-emerald-300 border-2 border-[#b794e6] shadow-[0_0_8px_rgba(110,231,183,.95)]" aria-hidden="true" />
        </span>
        <span className="hidden lg:inline">پشتیبانی</span>
      </button>
    </div>
  );
}
