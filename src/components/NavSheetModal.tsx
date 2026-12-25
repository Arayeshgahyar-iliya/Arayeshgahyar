import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { toFaDigits } from '../data/mockData';
import { useDialogFocus } from './useDialogFocus';

function isValidIranCoords(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 24 &&
    lat <= 41 &&
    lng >= 43 &&
    lng <= 65 &&
    lat !== 0 &&
    lng !== 0
  );
}

export function NavSheetModal() {
  const { navTarget, closeNavigation } = useApp();
  const [copied, setCopied] = useState(false);
  const [userOrigin, setUserOrigin] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const dialogRef = useDialogFocus(Boolean(navTarget), closeNavigation);

  useEffect(() => {
    setCopied(false);
    setGeoError(null);
    if (!navTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNavigation();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navTarget, closeNavigation]);

  if (!navTarget) return null;

  const { salon, address, lat, lng } = navTarget;
  const hasValidCoords = isValidIranCoords(lat, lng) && isValidIranCoords(lng ? lat : lat, lng);
  const destLat = hasValidCoords ? (lat as number) : null;
  const destLng = hasValidCoords ? (lng as number) : null;

  const neshanHref =
    destLat !== null && destLng !== null
      ? userOrigin
        ? `https://nshn.ir/maps?origin=${userOrigin.lat},${userOrigin.lng}&destination=${destLat},${destLng}&type=drive`
        : `https://nshn.ir/?lat=${destLat}&lng=${destLng}`
      : '';
  const baladHref =
    destLat !== null && destLng !== null
      ? `https://balad.ir/location?latitude=${destLat}&longitude=${destLng}&zoom=16`
      : '';
  const googleHref =
    destLat !== null && destLng !== null
      ? userOrigin
        ? `https://www.google.com/maps/dir/?api=1&origin=${userOrigin.lat},${userOrigin.lng}&destination=${destLat},${destLng}`
        : `https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLng}`
      : '';
  const wazeHref =
    destLat !== null && destLng !== null
      ? `https://waze.com/ul?ll=${destLat},${destLng}&navigate=yes`
      : '';

  const handleRequestLocation = () => {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('مرورگر شما از دریافت موقعیت مکانی پشتیبانی نمی‌کند.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setGeoError('دسترسی به موقعیت فعلی شما دریافت نشد؛ مسیریابی بدون مبدأ باز می‌شود.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleCopy = () => {
    if (navigator.clipboard && address) {
      navigator.clipboard.writeText(address).catch(() => {});
    }
    setCopied(true);
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nav-sheet-title"
    >
      <div
        onClick={closeNavigation}
        className="absolute inset-0 bg-surface/75 backdrop-blur-sm"
      />
      <div className="relative w-full sm:max-w-lg bg-surface-container/95 backdrop-blur-md border border-outline rounded-t-2xl sm:rounded-2xl p-gutter-lg shadow-2xl max-h-[90dvh] overflow-y-auto">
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
            className="w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary shrink-0"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {destLat === null || destLng === null ? (
          <div className="p-4 rounded-xl bg-error/15 border border-error/40 text-error font-body text-body-md mb-4">
            مختصات جغرافیایی این آرایشگاه ثبت نشده است؛ می‌توانید نشانی متنی را کپی کنید.
          </div>
        ) : (
          <>
            {/* Route Preview Graphic */}
            <div className="relative h-36 rounded-xl overflow-hidden border border-outline-variant mb-4 bg-surface p-4 flex flex-col justify-between">
              <svg viewBox="0 0 420 140" className="absolute inset-0 w-full h-full opacity-55" fill="none" aria-hidden="true">
                <rect width="420" height="140" fill="#071116" />
                <path d="M0 45 H420 M0 95 H420 M90 0 V140 M210 0 V140 M330 0 V140" stroke="#0f2c38" strokeWidth="3" />
                <path d="M25 110 C120 95, 220 55, 395 30" stroke="#184252" strokeWidth="8" strokeLinecap="round" />
                <path d="M72 104 C150 92, 230 58, 345 40" stroke="#19e6e6" strokeWidth="4" strokeDasharray="7 5" strokeLinecap="round" />
                <circle cx="72" cy="104" r="6" fill="#19e6e6" stroke="#f4f6f8" strokeWidth="2" />
                <circle cx="345" cy="40" r="7" fill="#19e6e6" />
              </svg>
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-pearl tabular-nums">
                  {toFaDigits(destLat.toFixed(4))}° N · {toFaDigits(destLng.toFixed(4))}° E
                </span>
                <button
                  type="button"
                  disabled={locating}
                  onClick={handleRequestLocation}
                  className="min-h-[44px] px-3 rounded-lg bg-surface-container/90 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    my_location
                  </span>
                  <span>
                    {locating
                      ? 'در حال مکان‌یابی...'
                      : userOrigin
                        ? 'مبدأ ثبت شد'
                        : 'تنظیم مبدأ فعلی من'}
                  </span>
                </button>
              </div>
              <div className="relative z-10 flex items-center justify-between text-label-md text-pearl font-label bg-surface-container/85 backdrop-blur-sm border border-outline-variant rounded-lg px-3 py-2">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-primary" />
                  {userOrigin ? 'موقعیت شما ثبت شده' : 'مبدأ از روی نقشه'}
                </span>
                <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                  arrow_back
                </span>
                <span className="text-primary truncate max-w-[160px]">{salon}</span>
              </div>
            </div>

            {geoError && (
              <p className="font-label text-label-sm text-[#F4B860] mb-3">{geoError}</p>
            )}

            <div className="grid grid-cols-2 gap-gutter-sm mb-4">
              <a
                href={neshanHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 py-3 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary flex items-center justify-center gap-2 font-label"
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
                className="min-h-[48px] px-4 py-3 rounded-xl bg-primary/15 border border-primary/50 hover:bg-primary/25 flex items-center justify-center gap-2 text-primary transition-colors font-label"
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
                className="min-h-[48px] px-4 py-3 rounded-xl bg-surface-container-low border border-outline hover:border-primary flex items-center justify-center gap-2 text-pearl transition-colors"
              >
                <span className="material-symbols-outlined text-primary" aria-hidden="true">
                  pin_drop
                </span>
                <span className="font-label text-label-lg">نقشه گوگل</span>
              </a>
              <a
                href={wazeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 py-3 rounded-xl bg-surface-container-low border border-outline hover:border-primary flex items-center justify-center gap-2 text-pearl transition-colors"
              >
                <span className="material-symbols-outlined text-primary" aria-hidden="true">
                  directions_car
                </span>
                <span className="font-label text-label-lg">مسیریاب ویز</span>
              </a>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={handleCopy}
          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-primary/15 border border-primary/50 text-primary font-label flex items-center justify-center gap-2 hover:bg-primary/25 transition-colors"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            content_copy
          </span>
          <span className="font-label text-label-lg">{copied ? 'آدرس کپی شد' : 'کپی نشانی متنی'}</span>
        </button>
      </div>
    </div>
  );
}
