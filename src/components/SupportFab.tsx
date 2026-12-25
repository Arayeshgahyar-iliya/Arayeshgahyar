import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { fetchBotEntryUrl, resolveTelegramBotUrl } from '../lib/telegram';

/**
 * Floating support button (frozen on every page, Digikala-style logic):
 * one compact pill above the mobile bottom bar that expands to the site's
 * real support routes — contact page and the Telegram store bot.
 */
export function SupportFab() {
  const { siteSettings, consentGateOpen } = useApp();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const botUrl = resolveTelegramBotUrl(siteSettings);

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
      className={`fixed z-40 left-3 sm:left-5 flex flex-col items-start gap-2 transition-[bottom] duration-300 ${
        consentGateOpen
          ? 'bottom-[calc(17.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-40'
          : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-6'
      }`}
    >
      {open && (
        <div
          role="menu"
          aria-label="راه‌های پشتیبانی"
          className="w-56 max-w-[calc(100vw-24px)] rounded-2xl border border-outline bg-surface-container-low shadow-2xl p-1.5"
        >
          <Link
            to="/contact"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex min-h-[44px] items-center gap-2.5 px-3 rounded-xl font-label text-label-md text-pearl hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-primary" aria-hidden="true">
              support_agent
            </span>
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
              <span className="material-symbols-outlined text-primary" aria-hidden="true">
                send
              </span>
              پشتیبانی در ربات تلگرام
            </a>
          )}
          <Link
            to="/complaints"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex min-h-[44px] items-center gap-2.5 px-3 rounded-xl font-label text-label-md text-pearl hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-primary" aria-hidden="true">
              rate_review
            </span>
            ثبت نظر یا شکایت
          </Link>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="پشتیبانی"
        className="btn-cta-primary inline-flex h-11 items-center gap-1.5 rounded-full px-4 font-label text-label-md shadow-xl"
      >
        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
          support_agent
        </span>
        پشتیبانی
      </button>
    </div>
  );
}
