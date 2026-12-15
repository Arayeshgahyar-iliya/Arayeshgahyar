import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import { Layout } from '../components/Layout';
import { PaginationControls } from '../components/PaginationControls';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { IMAGES, SHIRAZ_NEIGHBORHOODS, formatToman, toFaDigits } from '../data/mockData';

const SALONS_PER_PAGE = 6;
const USER_COORDS: [number, number] = [29.631, 52.505];
const SHIRAZ_CENTER: [number, number] = [29.642, 52.495];

function isValidCoords(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    (lat !== 0 || lng !== 0)
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPinHtml(shortLabel: string, isActive: boolean): string {
  const safeLabel = escapeHtml(shortLabel || 'آرایشگاه');
  if (isActive) {
    return `<div style="background:#19e6e6;color:#002020;border:2px solid #f4f6f8;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 14px rgba(25,230,230,0.45);font-family:Vazir,Vazirmatn,sans-serif;">${safeLabel}</div>`;
  }
  return `<div style="background:#0a2530;color:#eaf6f8;border:1px solid #1f4552;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 4px 10px rgba(0,0,0,0.4);font-family:Vazir,Vazirmatn,sans-serif;">${safeLabel}</div>`;
}

export function SalonsPage() {
  const [searchParams] = useSearchParams();
  const {
    salons,
    siteSettings,
    bootstrapLoading,
    bootstrapError,
    refreshBootstrap,
    featureFlags,
    openNavigation,
  } = useApp();

  const initialNeighborhood = searchParams.get('neighborhood') || 'all';
  const initialService = searchParams.get('service') || 'all';

  const womenEnabled = featureFlags.women_section === true;
  const [genderTab, setGenderTab] = useState<'men' | 'women'>('men');

  useEffect(() => {
    if (!womenEnabled && genderTab === 'women') {
      setGenderTab('men');
    }
  }, [womenEnabled, genderTab]);
  const [searchQuery, setSearchQuery] = useState('');
  const [neighborhood, setNeighborhood] = useState(initialNeighborhood);
  const [serviceFilter, setServiceFilter] = useState(initialService);
  const [maxPrice, setMaxPrice] = useState(600000);

  useEffect(() => {
    setNeighborhood(searchParams.get('neighborhood') || 'all');
    setServiceFilter(searchParams.get('service') || 'all');
  }, [searchParams]);
  const [minRating, setMinRating] = useState(0);
  const [onlyVerified, setOnlyVerified] = useState(true);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [sortNearestToggle, setSortNearestToggle] = useState(false);
  const [sortBy, setSortBy] = useState<'recommended' | 'rating' | 'price' | 'nearest'>('recommended');

  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mobileShowMap, setMobileShowMap] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const [mNeighborhood, setMNeighborhood] = useState(initialNeighborhood);
  const [mOnlyOpen, setMOnlyOpen] = useState(false);

  const [selectedPinId, setSelectedPinId] = useState<string>('aria');
  const listTopRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});
  const routeRef = useRef<L.Polyline | null>(null);

  const filteredSalons = useMemo(() => {
    const q = searchQuery.trim();
    const list = salons.filter((salon) => {
      const target = salon.genderTarget || 'men';
      if (!womenEnabled && target === 'women') return false;
      const effectiveTab = womenEnabled ? genderTab : 'men';
      const matchesGender =
        effectiveTab === 'women'
          ? target === 'women' || target === 'both'
          : target === 'men' || target === 'both';
      const matchesQ =
        !q ||
        (salon.name || '').includes(q) ||
        (salon.neighborhood || '').includes(q) ||
        (salon.address || '').includes(q);
      const matchesNh = neighborhood === 'all' || salon.neighborhood === neighborhood;
      const matchesSvc =
        serviceFilter === 'all' || (salon.services || []).some((s) => s.name === serviceFilter);
      const matchesPrice = (salon.basePrice ?? 0) <= maxPrice;
      const matchesRating = (salon.rating ?? 0) >= minRating;
      const matchesOpen = !onlyOpen || salon.isOpen;
      const matchesVerified = !onlyVerified || salon.isVerified !== false;
      return (
        matchesGender &&
        matchesQ &&
        matchesNh &&
        matchesSvc &&
        matchesPrice &&
        matchesRating &&
        matchesOpen &&
        matchesVerified
      );
    });

    const effectiveSort = sortNearestToggle ? 'nearest' : sortBy;
    return [...list].sort((a, b) => {
      if (effectiveSort === 'rating') return (b.rating ?? 0) - (a.rating ?? 0);
      if (effectiveSort === 'price') return (a.basePrice ?? 0) - (b.basePrice ?? 0);
      if (effectiveSort === 'nearest') return (a.distanceKm ?? 0) - (b.distanceKm ?? 0);
      return 0;
    });
  }, [
    salons,
    womenEnabled,
    genderTab,
    searchQuery,
    neighborhood,
    serviceFilter,
    maxPrice,
    minRating,
    onlyOpen,
    onlyVerified,
    sortBy,
    sortNearestToggle,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredSalons.length / SALONS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedSalons = useMemo(
    () => filteredSalons.slice((safePage - 1) * SALONS_PER_PAGE, safePage * SALONS_PER_PAGE),
    [filteredSalons, safePage]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [
    genderTab,
    searchQuery,
    neighborhood,
    serviceFilter,
    maxPrice,
    minRating,
    onlyOpen,
    onlyVerified,
    sortBy,
    sortNearestToggle,
  ]);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const selectedSalon = useMemo(
    () => salons.find((s) => s.id === selectedPinId) || filteredSalons[0] || salons[0] || null,
    [salons, filteredSalons, selectedPinId]
  );

  // Initialize Leaflet Map safely when salons are available
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current || salons.length === 0) return;

    let map: L.Map | null = null;
    try {
      const validSalons = salons.filter((s) => isValidCoords(s.lat, s.lng));
      const initialTarget = validSalons[0];
      const initialCoords: [number, number] = initialTarget
        ? [initialTarget.lat, initialTarget.lng]
        : SHIRAZ_CENTER;

      map = L.map(mapContainerRef.current, {
        center: initialCoords,
        zoom: 13,
        zoomControl: false,
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(map);

      L.circleMarker(USER_COORDS, {
        radius: 7,
        fillColor: '#19e6e6',
        color: '#f4f6f8',
        weight: 2,
        opacity: 1,
        fillOpacity: 1,
      })
        .addTo(map)
        .bindTooltip('موقعیت شما (شیراز)', { direction: 'top' });

      if (initialTarget) {
        routeRef.current = L.polyline([USER_COORDS, [initialTarget.lat, initialTarget.lng]], {
          color: '#19e6e6',
          weight: 3.5,
          dashArray: '8, 6',
          opacity: 0.9,
        }).addTo(map);
      }

      validSalons.forEach((s) => {
        const icon = L.divIcon({
          className: 'custom-salon-pin',
          html: buildPinHtml(s.shortLabel || s.name, s.id === initialTarget?.id),
          iconSize: [88, 28],
          iconAnchor: [44, 14],
        });
        const marker = L.marker([s.lat, s.lng], { icon }).addTo(map!);
        marker.on('click', () => {
          setSelectedPinId(s.id);
        });
        markersRef.current[s.id] = marker;
      });

      mapInstanceRef.current = map;
      const timer = setTimeout(() => {
        try {
          map?.invalidateSize();
        } catch {
          // Ignore resize errors when hidden
        }
      }, 250);

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
        ro = new ResizeObserver(() => {
          try {
            map?.invalidateSize();
          } catch {
            // Ignore resize errors
          }
        });
        ro.observe(mapContainerRef.current);
      }

      return () => {
        clearTimeout(timer);
        ro?.disconnect();
        try {
          map?.remove();
        } catch {
          // Ignore teardown errors
        }
        mapInstanceRef.current = null;
        markersRef.current = {};
        routeRef.current = null;
      };
    } catch (err) {
      console.error('Map initialization warning:', err);
      return undefined;
    }
  }, [salons]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedSalon || !isValidCoords(selectedSalon.lat, selectedSalon.lng)) return;

    try {
      const size = map.getSize();
      if (size && size.x > 0 && size.y > 0) {
        map.flyTo([selectedSalon.lat, selectedSalon.lng], 15, { duration: 0.6 });
      } else {
        // Avoid Leaflet flyTo division-by-zero NaN crash when map container is hidden (mobile/narrow screens)
        map.setView([selectedSalon.lat, selectedSalon.lng], 15, { animate: false });
      }
      if (routeRef.current) {
        routeRef.current.setLatLngs([USER_COORDS, [selectedSalon.lat, selectedSalon.lng]]);
      }

      salons.forEach((s) => {
        const marker = markersRef.current[s.id];
        if (marker) {
          marker.setIcon(
            L.divIcon({
              className: 'custom-salon-pin',
              html: buildPinHtml(s.shortLabel || s.name, s.id === selectedSalon.id),
              iconSize: [88, 28],
              iconAnchor: [44, 14],
            })
          );
        }
      });
    } catch (err) {
      console.error('Map update warning:', err);
    }
  }, [selectedSalon, salons]);

  useEffect(() => {
    if (mobileShowMap && mapInstanceRef.current) {
      const timer = setTimeout(() => {
        try {
          const map = mapInstanceRef.current;
          if (!map) return;
          map.invalidateSize();
          if (selectedSalon && isValidCoords(selectedSalon.lat, selectedSalon.lng)) {
            map.setView([selectedSalon.lat, selectedSalon.lng], 15, { animate: false });
          }
        } catch {
          // Ignore resize errors
        }
      }, 100);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [mobileShowMap, selectedSalon]);

  const resetFilters = () => {
    setSearchQuery('');
    setNeighborhood('all');
    setServiceFilter('all');
    setMaxPrice(600000);
    setMinRating(0);
    setOnlyVerified(true);
    setOnlyOpen(false);
    setSortNearestToggle(false);
    setGenderTab('men');
    setCurrentPage(1);
  };

  return (
    <Layout>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-8 lg:py-10">
        {/* Top Header */}
        <section className="flex flex-col gap-gutter-md mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-3">
              <SafeImage
                src={IMAGES.logo}
                alt="لوگوی آرایشگاه‌یار"
                className="w-12 h-12 rounded-full object-cover border border-primary/50 shadow-[0_0_16px_rgba(25,230,230,0.18)] shrink-0"
              />
              <div>
                <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                  آرایشگاه‌های شیراز
                </h1>
                <p className="font-body text-body-md text-on-surface-variant">
                  جست‌وجو بر اساس محله، مقایسه تعرفه‌ها و رزرو مستقیم نوبت در سالن‌های تأییدشده
                </p>
              </div>
            </div>

            {/* Gender Switch driven by featureFlags.women_section */}
            <div className="inline-flex items-center p-1 rounded-full bg-surface-container border border-outline self-start">
              <button
                type="button"
                onClick={() => setGenderTab('men')}
                className={`min-h-[40px] px-5 rounded-full font-label text-label-md transition-colors ${
                  genderTab === 'men' || !womenEnabled
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-pearl'
                }`}
              >
                مردانه (فعال)
              </button>
              <button
                type="button"
                disabled={!womenEnabled}
                title={!womenEnabled ? siteSettings.womenSectionNotice || 'بخش آرایشگاه‌های زنانه به‌زودی فعال می‌شود.' : undefined}
                onClick={() => womenEnabled && setGenderTab('women')}
                className={`min-h-[40px] px-4 rounded-full font-label text-label-md inline-flex items-center gap-1.5 transition-colors ${
                  !womenEnabled
                    ? 'text-on-surface-variant/75 cursor-not-allowed'
                    : genderTab === 'women'
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:text-pearl'
                }`}
              >
                {!womenEnabled && (
                  <span className="material-symbols-outlined text-label-md text-secondary" aria-hidden="true">
                    lock
                  </span>
                )}
                <span>زنانه</span>
                {!womenEnabled && (
                  <span className="px-2 py-0.5 rounded-full bg-surface-container-low border border-outline-variant text-label-sm text-secondary">
                    غیرفعال • به‌زودی
                  </span>
                )}
              </button>
            </div>
          </div>

          {!womenEnabled && (
            <div className="rounded-lg bg-surface-container-low border border-outline-variant px-4 py-2.5 flex items-center gap-2 text-on-surface-variant font-label text-label-sm">
              <span className="material-symbols-outlined text-primary text-title-sm shrink-0" aria-hidden="true">
                info
              </span>
              <span>
                {siteSettings.womenSectionNotice ||
                  'در نسخه اول، خدمات و نوبت‌دهی برای آرایشگاه‌های مردانه فعال است؛ بخش آرایشگاه‌های زنانه به‌زودی فعال می‌شود.'}
              </span>
            </div>
          )}

          {/* Search & Mobile Filter Trigger */}
          <div className="bg-surface-container/75 backdrop-blur-md border border-outline rounded-lg p-3 flex flex-col md:flex-row items-stretch md:items-center gap-gutter-sm">
            <div className="flex-1 relative flex items-center">
              <span
                className="material-symbols-outlined text-primary text-title-md absolute right-3 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جست‌وجوی نام آرایشگاه یا محله (مثلاً آریا، معالی‌آباد)..."
                className="w-full min-h-[48px] pr-10 pl-4 bg-surface-container-low border border-outline-variant rounded-md text-on-surface placeholder:text-on-surface-variant font-body text-body-md focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </div>
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => {
                  setMNeighborhood(neighborhood);
                  setMOnlyOpen(onlyOpen);
                  setMobileFilterOpen(true);
                }}
                className="lg:hidden flex-1 min-h-[48px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center gap-2 hover:border-primary whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-primary" aria-hidden="true">
                  tune
                </span>
                <span>تنظیم فیلتر و محله</span>
              </button>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="مرتب‌سازی نتایج"
                className="min-h-[48px] px-4 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-label text-label-md focus:border-primary focus:ring-1 focus:ring-primary"
              >
                <option value="recommended">مرتب‌سازی: پیشنهادی</option>
                <option value="rating">بالاترین امتیاز</option>
                <option value="price">ارزان‌ترین</option>
                <option value="nearest">نزدیک‌ترین</option>
              </select>
            </div>
          </div>

          {/* Active Filter Chips */}
          <div className="flex flex-wrap items-center gap-2">
            {onlyVerified && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-md">
                <span>فقط تأییدشده‌ها</span>
                <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                  check_circle
                </span>
              </span>
            )}
            {neighborhood !== 'all' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-md">
                <span>محله: {neighborhood}</span>
                <button
                  type="button"
                  onClick={() => setNeighborhood('all')}
                  aria-label="حذف فیلتر محله"
                  className="text-on-surface-variant hover:text-primary"
                >
                  <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                    close
                  </span>
                </button>
              </span>
            )}
          </div>
        </section>

        {/* Desktop Filter Bar */}
        <section className="hidden lg:grid grid-cols-12 gap-gutter-md bg-surface-container-low border border-outline-variant rounded-lg p-gutter-md mb-8 items-end">
          <div className="col-span-2 flex flex-col gap-1.5">
            <label htmlFor="filter-neighborhood" className="font-label text-label-md text-on-surface-variant">
              محله
            </label>
            <select
              id="filter-neighborhood"
              value={neighborhood}
              onChange={(e) => setNeighborhood(e.target.value)}
              className="min-h-[44px] bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary"
            >
              <option value="all">همه محله‌ها</option>
              {SHIRAZ_NEIGHBORHOODS.map((nh) => (
                <option key={nh} value={nh}>
                  {nh}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-2 flex flex-col gap-1.5">
            <label htmlFor="filter-service" className="font-label text-label-md text-on-surface-variant">
              نوع خدمت
            </label>
            <select
              id="filter-service"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="min-h-[44px] bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary"
            >
              <option value="all">همه خدمات</option>
              <option value="اصلاح سر">اصلاح سر</option>
              <option value="اصلاح ریش">اصلاح ریش</option>
              <option value="پاکسازی پوست">پاکسازی پوست</option>
              <option value="رنگ مو">رنگ مو</option>
            </select>
          </div>

          <div className="col-span-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="filter-price" className="font-label text-label-md text-on-surface-variant">
                حداکثر قیمت پایه
              </label>
              <span className="font-label text-label-md text-primary tabular-nums">
                {formatToman(maxPrice)}
              </span>
            </div>
            <input
              id="filter-price"
              type="range"
              min={150000}
              max={600000}
              step={50000}
              value={maxPrice}
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              className="w-full accent-primary cursor-pointer"
            />
          </div>

          <div className="col-span-2 flex flex-col gap-1.5">
            <label htmlFor="filter-rating" className="font-label text-label-md text-on-surface-variant">
              امتیاز مشتریان
            </label>
            <select
              id="filter-rating"
              value={minRating}
              onChange={(e) => setMinRating(Number(e.target.value))}
              className="min-h-[44px] bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary"
            >
              <option value={0}>همه امتیازها</option>
              <option value={4.5}>۴٫۵ به بالا</option>
              <option value={4.7}>۴٫۷ به بالا</option>
            </select>
          </div>

          <div className="col-span-3 flex flex-wrap items-center gap-3 pb-1">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyVerified}
                onChange={(e) => setOnlyVerified(e.target.checked)}
                className="rounded border-outline bg-surface-container text-primary focus:ring-primary"
              />
              <span className="font-label text-label-md text-on-surface">تأییدشده</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyOpen}
                onChange={(e) => setOnlyOpen(e.target.checked)}
                className="rounded border-outline bg-surface-container text-primary focus:ring-primary"
              />
              <span className="font-label text-label-md text-on-surface">باز الان</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={sortNearestToggle}
                onChange={(e) => setSortNearestToggle(e.target.checked)}
                className="rounded border-outline bg-surface-container text-primary focus:ring-primary"
              />
              <span className="font-label text-label-md text-on-surface">نزدیک‌ترین</span>
            </label>
          </div>
        </section>

        {/* Main Split Layout */}
        <div ref={listTopRef} className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start scroll-mt-24">
          {/* Results List Column */}
          <section className={`${mobileShowMap ? 'hidden lg:flex' : 'flex'} lg:col-span-7 flex-col gap-gutter-md`}>
            {!bootstrapLoading && filteredSalons.length > 0 && (
              <div className="bg-surface-container-low border border-primary/25 rounded-xl px-4 py-3 flex items-start gap-2.5">
                <span className="material-symbols-outlined text-primary text-title-md shrink-0 mt-0.5" aria-hidden="true">
                  info
                </span>
                <p className="font-body text-body-sm text-on-surface-variant">
                  <strong className="text-pearl font-label">راهنما: </strong>
                  برای دیدن فهرست کامل خدمات، استادکاران و نظرات هر سالن روی «مشاهده خدمات و رزرو نوبت» بزنید یا با «مسیریابی تا مغازه» مسیر را روی نقشه باز کنید.
                </p>
              </div>
            )}

            {bootstrapLoading ? (
              <div className="flex flex-col gap-gutter-md">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="bg-surface-container border border-outline-variant rounded-md p-gutter-md animate-pulse flex flex-col sm:flex-row gap-gutter-md"
                  >
                    <div className="w-full sm:w-44 h-36 rounded-sm bg-surface-container-high" />
                    <div className="flex-1 flex flex-col justify-between gap-3">
                      <div className="h-5 w-40 rounded bg-surface-container-high" />
                      <div className="h-4 w-28 rounded bg-surface-container-high" />
                      <div className="h-10 w-full rounded-full bg-surface-container-high" />
                    </div>
                  </div>
                ))}
              </div>
            ) : bootstrapError && salons.length === 0 ? (
              <div className="bg-surface-container border border-error/40 rounded-xl p-10 text-center flex flex-col items-center gap-gutter-md">
                <div className="w-16 h-16 rounded-full bg-surface-container-low border border-error/40 flex items-center justify-center text-error">
                  <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
                    cloud_off
                  </span>
                </div>
                <h2 className="font-title text-title-lg text-pearl">خطا در ارتباط با سرور</h2>
                <p className="font-body text-body-md text-on-surface-variant max-w-md">
                  {bootstrapError}
                </p>
                <button
                  type="button"
                  onClick={() => void refreshBootstrap()}
                  className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-lg"
                >
                  تلاش مجدد برای دریافت سالن‌ها
                </button>
              </div>
            ) : filteredSalons.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-xl p-10 text-center flex flex-col items-center gap-gutter-md">
                <div className="w-16 h-16 rounded-full bg-surface-container-low border border-outline flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
                    search_off
                  </span>
                </div>
                <h2 className="font-title text-title-lg text-pearl">نتیجه‌ای پیدا نشد</h2>
                <p className="font-body text-body-md text-on-surface-variant max-w-md">
                  {salons.length === 0
                    ? 'هنوز آرایشگاهی در این بخش ثبت یا فعال نشده است.'
                    : 'با فیلترهای انتخاب‌شده آرایشگاهی یافت نشد. می‌توانید محدوده قیمت یا محله را تغییر دهید.'}
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-lg"
                >
                  پاک کردن فیلترها و نمایش همه سالن‌ها
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-gutter-md">
                  {pagedSalons.map((salon) => (
                    <article
                      key={salon.id}
                      className="bg-surface-container border border-outline-variant rounded-xl overflow-hidden flex flex-col sm:flex-row transition-transform duration-card-hover hover:-translate-y-0.5 hover:border-primary/50"
                    >
                      <div className="sm:w-52 h-44 sm:h-auto relative shrink-0 bg-surface-container-low">
                        <SafeImage
                          src={salon.image}
                          alt={salon.name}
                          className="w-full h-full object-cover opacity-90"
                        />
                        <div className="absolute top-3 right-3">
                          <VerifiedBadge />
                        </div>
                      </div>

                      <div className="flex-1 p-gutter-lg flex flex-col justify-between gap-gutter-md">
                        <div>
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <h2 className="font-title text-title-lg text-pearl">{salon.name}</h2>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-surface-container-high border border-outline text-pearl font-label text-label-md tabular-nums shrink-0">
                              <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                                star
                              </span>
                              {salon.ratingFa} ({toFaDigits(salon.reviewCount)} نظر)
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface-variant mb-3">
                            شیراز، {salon.neighborhood}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-body-md">
                            <span className="font-label text-label-lg text-pearl tabular-nums">
                              شروع قیمت از {formatToman(salon.basePrice)}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 font-label text-label-md tabular-nums ${
                                salon.isOpen ? 'text-primary' : 'text-error'
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full ${salon.isOpen ? 'bg-primary' : 'bg-error'}`} />
                              {salon.isOpen ? 'اکنون باز است' : 'اکنون بسته است'} • {salon.hoursLabel}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 pt-3 border-t border-outline-variant">
                          <Link
                            to={`/salon/${salon.id}`}
                            className="flex-1 min-h-[44px] px-4 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-[0_6px_18px_rgba(25,230,230,0.2)]"
                          >
                            <span>مشاهده خدمات و رزرو نوبت</span>
                            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                              arrow_back
                            </span>
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              openNavigation({
                                salon: salon.name,
                                address: salon.address,
                                lat: salon.lat,
                                lng: salon.lng,
                              })
                            }
                            className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-secondary hover:text-primary hover:border-primary inline-flex items-center justify-center gap-1.5 font-label text-label-md whitespace-nowrap"
                          >
                            <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                              near_me
                            </span>
                            <span>مسیریابی</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>

                <PaginationControls
                  currentPage={safePage}
                  totalPages={totalPages}
                  totalItems={filteredSalons.length}
                  itemLabel="آرایشگاه"
                  onPageChange={handlePageChange}
                />
              </>
            )}
          </section>

          {/* Interactive Map Column */}
          <aside className={`${mobileShowMap ? 'block' : 'hidden'} lg:block lg:col-span-5 lg:sticky lg:top-24`}>
            <div className="bg-surface-container-low border border-outline rounded-lg overflow-hidden">
              <div className="p-gutter-md border-b border-outline-variant flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    map
                  </span>
                  <span className="font-title text-title-md text-pearl">نقشه شیراز</span>
                </div>
                <span className="font-label text-label-sm text-primary">
                  {toFaDigits(salons.length)} مرکز تأییدشده
                </span>
              </div>

              <div className="px-3 py-2.5 bg-surface-container/60 border-b border-outline-variant flex items-center gap-1.5 overflow-x-auto">
                {salons.map((s) => {
                  const active = selectedSalon ? s.id === selectedSalon.id : false;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedPinId(s.id)}
                      className={`shrink-0 px-3 py-1.5 rounded-full font-label text-label-sm flex items-center gap-1 transition-colors duration-state-change ${
                        active
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface-container border border-outline text-pearl hover:border-primary'
                      }`}
                    >
                      <span>{s.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative h-[480px] bg-surface overflow-hidden">
                <div ref={mapContainerRef} className="w-full h-full z-0" />

                {selectedSalon && (
                  <>
                    <div className="absolute top-3 right-3 z-[400] px-3 py-1.5 rounded-full bg-surface-container/90 backdrop-blur-md border border-outline flex items-center gap-2 shadow-lg pointer-events-none">
                      <span className="material-symbols-outlined text-label-lg text-primary" aria-hidden="true">
                        directions_car
                      </span>
                      <span className="font-label text-label-sm text-pearl tabular-nums">
                        {selectedSalon.eta}
                      </span>
                    </div>

                    <div className="absolute top-3 left-3 z-[400] flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => mapInstanceRef.current?.zoomIn()}
                        aria-label="بزرگ‌نمایی نقشه"
                        className="w-9 h-9 rounded-md bg-surface-container/90 backdrop-blur-md border border-outline text-pearl hover:border-primary flex items-center justify-center shadow-lg"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          add
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => mapInstanceRef.current?.zoomOut()}
                        aria-label="کوچک‌نمایی نقشه"
                        className="w-9 h-9 rounded-md bg-surface-container/90 backdrop-blur-md border border-outline text-pearl hover:border-primary flex items-center justify-center shadow-lg"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          remove
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            const map = mapInstanceRef.current;
                            if (!map) return;
                            const size = map.getSize();
                            if (size && size.x > 0 && size.y > 0) {
                              map.flyTo(SHIRAZ_CENTER, 13, { duration: 0.6 });
                            } else {
                              map.setView(SHIRAZ_CENTER, 13, { animate: false });
                            }
                          } catch {
                            // Ignore map recenter errors
                          }
                        }}
                        aria-label="بازگشت به نمای کامل شیراز"
                        className="w-9 h-9 rounded-md bg-surface-container/90 backdrop-blur-md border border-outline text-primary hover:border-primary flex items-center justify-center shadow-lg"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          my_location
                        </span>
                      </button>
                    </div>

                    <div className="absolute bottom-3 inset-x-3 z-[400] bg-surface-container/95 backdrop-blur-md border border-primary/40 rounded-md p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-pearl">{selectedSalon.name}</p>
                        <p className="font-body text-body-md text-on-surface-variant">
                          {selectedSalon.neighborhood} • از {formatToman(selectedSalon.basePrice)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            openNavigation({
                              salon: selectedSalon.name,
                              address: selectedSalon.address,
                              lat: selectedSalon.lat,
                              lng: selectedSalon.lng,
                            })
                          }
                          className="min-h-[40px] px-3.5 rounded-full bg-surface-container-low border border-primary/50 text-primary font-label text-label-md inline-flex items-center gap-1 hover:bg-primary/15"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            near_me
                          </span>
                          <span>مسیریابی (نشان / بلد)</span>
                        </button>
                        <Link
                          to={`/salon/${selectedSalon.id}`}
                          className="min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center whitespace-nowrap"
                        >
                          صفحه سالن و نوبت
                        </Link>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </aside>
        </div>
      </main>

      <button
        type="button"
        onClick={() => setMobileShowMap((v) => !v)}
        className="lg:hidden fixed bottom-20 left-4 z-30 min-h-[44px] px-5 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label shadow-xl flex items-center gap-2 whitespace-nowrap"
      >
        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
          {mobileShowMap ? 'view_list' : 'map'}
        </span>
        <span className="font-label text-label-md">{mobileShowMap ? 'بازگشت به فهرست' : 'نمایش روی نقشه'}</span>
      </button>

      {mobileFilterOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="فیلترهای جست‌وجو"
        >
          <div onClick={() => setMobileFilterOpen(false)} className="absolute inset-0 bg-surface/80 backdrop-blur-sm" />
          <div className="relative w-full bg-surface-container/95 backdrop-blur-md border-t border-outline rounded-t-xl p-gutter-lg flex flex-col gap-gutter-md max-h-[85vh] overflow-y-auto">
            <div className="w-12 h-1 rounded-full bg-outline mx-auto" />
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-lg text-pearl">فیلترها</h3>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                aria-label="بستن فیلترها"
                className="w-10 h-10 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <div className="flex flex-col gap-3">
              <label htmlFor="m-filter-nh" className="font-label text-label-md text-on-surface-variant">
                محله
              </label>
              <select
                id="m-filter-nh"
                value={mNeighborhood}
                onChange={(e) => setMNeighborhood(e.target.value)}
                className="min-h-[44px] bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md"
              >
                <option value="all">همه محله‌ها</option>
                {SHIRAZ_NEIGHBORHOODS.map((nh) => (
                  <option key={nh} value={nh}>
                    {nh}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-2 min-h-[44px]">
                <input
                  type="checkbox"
                  checked={mOnlyOpen}
                  onChange={(e) => setMOnlyOpen(e.target.checked)}
                  className="rounded border-outline bg-surface-container-low text-primary"
                />
                <span className="font-label text-label-lg text-on-surface">فقط مراکز باز در این لحظه</span>
              </label>
            </div>
            <button
              type="button"
              onClick={() => {
                setNeighborhood(mNeighborhood);
                setOnlyOpen(mOnlyOpen);
                setMobileFilterOpen(false);
              }}
              className="w-full min-h-[48px] rounded-full bg-primary text-on-primary font-label text-label-lg"
            >
              اعمال فیلترها
            </button>
          </div>
        </div>
      )}
    </Layout>
  );
}
