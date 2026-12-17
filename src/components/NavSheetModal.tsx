import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { toFaDigits } from '../data/mockData';

export function NavSheetModal() {
  const { navTarget, closeNavigation } = useApp();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
    if (!navTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNavigation();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navTarget, closeNavigation]);

  if (!navTarget) return null;

  const { salon, address, lat, lng } = navTarget;
  const safeLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : 29.625;
  const safeLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : 52.515;
  const neshanHref = `https://neshan.org/maps/@${safeLat},${safeLng},16z`;
  const baladHref = `https://balad.ir/location?latitude=${safeLat}&longitude=${safeLng}&zoom=16`;
  const googleHref = `https://www.google.com/maps/dir/?api=1&destination=${safeLat},${safeLng}`;
  const wazeHref = `https://waze.com/ul?ll=${safeLat},${safeLng}&navigate=yes`;

  const handleCopy = () => {
    if (navigator.clipboard && address) {
      navigator.clipboard.writeText(address).catch(() => {});
    }
    setCopied(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nav-sheet-title"
    >
      <div
        onClick={closeNavigation}
        className="absolute inset-0 bg-surface/75 backdrop-blur-sm"
      />
      <div className="relative w-full sm:max-w-lg bg-surface-container/95 backdrop-blur-md border border-outline rounded-t-xl sm:rounded-xl p-gutter-lg shadow-2xl">
        <div className="w-12 h-1 rounded-full bg-outline mx-auto mb-4 sm:hidden" />
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <h3 id="nav-sheet-title" className="font-title text-title-lg text-pearl">
              مسیریابی تا {salon}
            </h3>
            <p className="font-body text-body-md text-on-surface-variant mt-1">{address}</p>
          </div>
          <button
            type="button"
            onClick={closeNavigation}
            aria-label="بستن پنجره مسیریابی"
            className="w-10 h-10 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary shrink-0"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {/* Route Preview Graphic */}
        <div className="relative h-40 rounded-md overflow-hidden border border-outline-variant mb-4 bg-surface p-4 flex flex-col justify-between">
          <svg viewBox="0 0 420 140" className="absolute inset-0 w-full h-full opacity-55" fill="none" aria-hidden="true">
            <rect width="420" height="140" fill="#051218" />
            <path d="M0 45 H420 M0 95 H420 M90 0 V140 M210 0 V140 M330 0 V140" stroke="#0f2c38" strokeWidth="3" />
            <path d="M25 110 C120 95, 220 55, 395 30" stroke="#184252" strokeWidth="8" strokeLinecap="round" />
            <path d="M72 104 C150 92, 230 58, 345 40" stroke="#19e6e6" strokeWidth="4" strokeDasharray="7 5" strokeLinecap="round" />
            <circle cx="72" cy="104" r="6" fill="#19e6e6" stroke="#f4f6f8" strokeWidth="2" />
            <circle cx="345" cy="40" r="7" fill="#19e6e6" />
          </svg>
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="px-2.5 py-1 rounded-full bg-surface-container/90 border border-outline text-label-sm text-pearl font-label tabular-nums">
              {toFaDigits(safeLat.toFixed(4))}° N • {toFaDigits(safeLng.toFixed(4))}° E
            </span>
            <span className="px-2.5 py-1 rounded-full bg-primary/15 border border-primary/40 text-label-sm text-primary font-label">
              مسیر پیشنهادی
            </span>
          </div>
          <div className="relative z-10 flex items-center justify-between text-label-md text-pearl font-label bg-surface-container/85 backdrop-blur-sm border border-outline-variant rounded-md px-3 py-2">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-primary" />
              موقعیت شما (شیراز)
            </span>
            <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
              arrow_back
            </span>
            <span className="text-primary">{salon}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-gutter-sm mb-4">
          <a
            href={neshanHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] px-4 py-3 rounded-md bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary flex items-center justify-center gap-2 font-label"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              navigation
            </span>
            <span className="font-label text-label-lg">مسیریابی با نشان</span>
          </a>
          <a
            href={baladHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] px-4 py-3 rounded-md bg-primary/15 border border-primary/50 hover:bg-primary/25 flex items-center justify-center gap-2 text-primary transition-colors font-label"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              map
            </span>
            <span className="font-label text-label-lg">مسیریابی با بلد</span>
          </a>
          <a
            href={googleHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] px-4 py-3 rounded-md bg-surface-container-low border border-outline hover:border-primary flex items-center justify-center gap-2 text-pearl transition-colors"
          >
            <span className="material-symbols-outlined text-primary" aria-hidden="true">
              pin_drop
            </span>
            <span className="font-label text-label-lg">گوگل مپ</span>
          </a>
          <a
            href={wazeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] px-4 py-3 rounded-md bg-surface-container-low border border-outline hover:border-primary flex items-center justify-center gap-2 text-pearl transition-colors"
          >
            <span className="material-symbols-outlined text-primary" aria-hidden="true">
              directions_car
            </span>
            <span className="font-label text-label-lg">ویز</span>
          </a>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="w-full min-h-[48px] px-4 py-3 rounded-full bg-primary/15 border border-primary/50 text-primary font-label flex items-center justify-center gap-2 hover:bg-primary/25 transition-colors"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            content_copy
          </span>
          <span className="font-label text-label-lg">{copied ? 'آدرس کپی شد' : 'کپی آدرس'}</span>
        </button>
      </div>
    </div>
  );
}
