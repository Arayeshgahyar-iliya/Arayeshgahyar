import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { IMAGES, SHIRAZ_NEIGHBORHOODS, formatToman, toFaDigits } from '../data/mockData';

const USER_COORDS: [number, number] = [29.631, 52.505];

function buildPinHtml(shortLabel: string, isActive: boolean): string {
  if (isActive) {
    return `<div style="background:#19e6e6;color:#002020;border:2px solid #f4f6f8;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 14px rgba(25,230,230,0.45);font-family:Vazir,Vazirmatn,sans-serif;">${shortLabel}</div>`;
  }
  return `<div style="background:#0a2530;color:#eaf6f8;border:1px solid #1f4552;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 4px 10px rgba(0,0,0,0.4);font-family:Vazir,Vazirmatn,sans-serif;">${shortLabel}</div>`;
}

export function SalonsPage() {
  const { salons, openNavigation } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [neighborhood, setNeighborhood] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [maxPrice, setMaxPrice] = useState(600000);
  const [minRating, setMinRating] = useState(0);
  const [onlyVerified, setOnlyVerified] = useState(true);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [sortNearestToggle, setSortNearestToggle] = useState(false);
  const [sortBy, setSortBy] = useState<'recommended' | 'rating' | 'price' | 'nearest'>('recommended');

  const [loadingPreview, setLoadingPreview] = useState(false);
  const [forceEmptyPreview, setForceEmptyPreview] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mobileShowMap, setMobileShowMap] = useState(false);

  const [mNeighborhood, setMNeighborhood] = useState('all');
  const [mOnlyOpen, setMOnlyOpen] = useState(false);

  const [selectedPinId, setSelectedPinId] = useState<string>('aria');
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});
  const routeRef = useRef<L.Polyline | null>(null);

  const filteredSalons = useMemo(() => {
    const q = searchQuery.trim();
    const list = salons.filter((salon) => {
      const matchesQ =
        !q ||
        salon.name.includes(q) ||
        salon.neighborhood.includes(q) ||
        salon.address.includes(q);
      const matchesNh = neighborhood === 'all' || salon.neighborhood === neighborhood;
      const matchesSvc =
        serviceFilter === 'all' || salon.services.some((s) => s.name === serviceFilter);
      const matchesPrice = salon.basePrice <= maxPrice;
      const matchesRating = salon.rating >= minRating;
      const matchesOpen = !onlyOpen || salon.isOpen;
      return matchesQ && matchesNh && matchesSvc && matchesPrice && matchesRating && matchesOpen && onlyVerified;
    });

    const effectiveSort = sortNearestToggle ? 'nearest' : sortBy;
    return [...list].sort((a, b) => {
      if (effectiveSort === 'rating') return b.rating - a.rating;
      if (effectiveSort === 'price') return a.basePrice - b.basePrice;
      if (effectiveSort === 'nearest') return a.distanceKm - b.distanceKm;
      return 0;
    });
  }, [salons, searchQuery, neighborhood, serviceFilter, maxPrice, minRating, onlyOpen, onlyVerified, sortBy, sortNearestToggle]);

  const selectedSalon = useMemo(
    () => salons.find((s) => s.id === selectedPinId) || salons[0],
    [salons, selectedPinId]
  );

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [29.642, 52.495],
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

    const initialTarget = salons[0];
    routeRef.current = L.polyline([USER_COORDS, [initialTarget.lat, initialTarget.lng]], {
      color: '#19e6e6',
      weight: 3.5,
      dashArray: '8, 6',
      opacity: 0.9,
    }).addTo(map);

    salons.forEach((s) => {
      const icon = L.divIcon({
        className: 'custom-salon-pin',
        html: buildPinHtml(s.shortLabel, s.id === 'aria'),
        iconSize: [88, 28],
        iconAnchor: [44, 14],
      });
      const marker = L.marker([s.lat, s.lng], { icon }).addTo(map);
      marker.on('click', () => {
        setSelectedPinId(s.id);
      });
      markersRef.current[s.id] = marker;
    });

    mapInstanceRef.current = map;
    const timer = setTimeout(() => map.invalidateSize(), 250);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapInstanceRef.current = null;
      markersRef.current = {};
      routeRef.current = null;
    };
  }, [salons]);

  // Sync active pin on Leaflet map
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedSalon) return;

    map.flyTo([selectedSalon.lat, selectedSalon.lng], 15, { duration: 0.6 });
    if (routeRef.current) {
      routeRef.current.setLatLngs([USER_COORDS, [selectedSalon.lat, selectedSalon.lng]]);
    }

    salons.forEach((s) => {
      const marker = markersRef.current[s.id];
      if (marker) {
        marker.setIcon(
          L.divIcon({
            className: 'custom-salon-pin',
            html: buildPinHtml(s.shortLabel, s.id === selectedSalon.id),
            iconSize: [88, 28],
            iconAnchor: [44, 14],
          })
        );
      }
    });
  }, [selectedSalon, salons]);

  // Invalidate size when mobile map toggles
  useEffect(() => {
    if (mobileShowMap && mapInstanceRef.current) {
      setTimeout(() => mapInstanceRef.current?.invalidateSize(), 80);
    }
  }, [mobileShowMap]);

  const resetFilters = () => {
    setSearchQuery('');
    setNeighborhood('all');
    setServiceFilter('all');
    setMaxPrice(600000);
    setMinRating(0);
    setOnlyVerified(true);
    setOnlyOpen(false);
    setSortNearestToggle(false);
    setForceEmptyPreview(false);
    setLoadingPreview(false);
  };

  return (
    <Layout>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-8 lg:py-10">
        {/* Top Header: Title, Gender Switch, Search Bar */}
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
                  انتخاب، مقایسه قیمت و رزرو آنلاین در مراکز تأییدشده
                </p>
              </div>
            </div>

            {/* Two-state Gender Switch */}
            <div className="inline-flex items-center p-1 rounded-full bg-surface-container border border-outline self-start">
              <button
                type="button"
                className="min-h-[40px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md"
              >
                مردانه
              </button>
              <button
                type="button"
                disabled
                className="min-h-[40px] px-4 rounded-full text-on-surface-variant cursor-not-allowed font-label text-label-md inline-flex items-center gap-1.5"
              >
                <span>زنانه</span>
                <span className="px-2 py-0.5 rounded-full bg-surface-container-low border border-outline-variant text-label-sm text-secondary">
                  به‌زودی
                </span>
              </button>
            </div>
          </div>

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
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setForceEmptyPreview(false);
                }}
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
                className="lg:hidden flex-1 min-h-[48px] px-4 rounded-md bg-surface-container-low border border-outline text-pearl font-label text-label-lg inline-flex items-center justify-center gap-2 hover:border-primary"
              >
                <span className="material-symbols-outlined text-primary" aria-hidden="true">
                  tune
                </span>
                <span>فیلترها</span>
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

          {/* Active Filter Chips + State Preview Controls */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-md">
                <span>فقط تأییدشده‌ها</span>
                <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                  check_circle
                </span>
              </span>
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

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLoadingPreview((v) => !v);
                  setForceEmptyPreview(false);
                }}
                className={`px-3 py-1.5 rounded-full border font-label text-label-sm transition-colors ${
                  loadingPreview
                    ? 'bg-primary/15 border-primary text-primary'
                    : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary'
                }`}
              >
                نمایش حالت Loading
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoadingPreview(false);
                  setForceEmptyPreview((v) => !v);
                }}
                className={`px-3 py-1.5 rounded-full border font-label text-label-sm transition-colors ${
                  forceEmptyPreview
                    ? 'bg-primary/15 border-primary text-primary'
                    : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary'
                }`}
              >
                نمایش حالت نتیجه‌ای پیدا نشد
              </button>
            </div>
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
              onChange={(e) => {
                setNeighborhood(e.target.value);
                setForceEmptyPreview(false);
              }}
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
              onChange={(e) => {
                setServiceFilter(e.target.value);
                setForceEmptyPreview(false);
              }}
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
              onChange={(e) => {
                setMaxPrice(Number(e.target.value));
                setForceEmptyPreview(false);
              }}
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
              onChange={(e) => {
                setMinRating(Number(e.target.value));
                setForceEmptyPreview(false);
              }}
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
                onChange={(e) => {
                  setOnlyOpen(e.target.checked);
                  setForceEmptyPreview(false);
                }}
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

        {/* Main Split Layout: Results Column + Sticky Interactive Map Column */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
          {/* Results List Column */}
          <section className={`${mobileShowMap ? 'hidden lg:flex' : 'flex'} lg:col-span-7 flex-col gap-gutter-md`}>
            {loadingPreview && (
              <div className="flex flex-col gap-gutter-md">
                {[1, 2].map((idx) => (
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
            )}

            {!loadingPreview && (forceEmptyPreview || filteredSalons.length === 0) && (
              <div className="bg-surface-container border border-outline-variant rounded-lg p-10 text-center flex flex-col items-center gap-gutter-md">
                <div className="w-16 h-16 rounded-full bg-surface-container-low border border-outline flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
                    search_off
                  </span>
                </div>
                <h2 className="font-title text-title-lg text-pearl">نتیجه‌ای پیدا نشد</h2>
                <p className="font-body text-body-md text-on-surface-variant max-w-md">
                  با فیلترهای انتخاب‌شده آرایشگاهی یافت نشد. می‌توانید محدوده قیمت یا محله را تغییر دهید.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg"
                >
                  پاک کردن فیلترها
                </button>
              </div>
            )}

            {!loadingPreview && !forceEmptyPreview && filteredSalons.length > 0 && (
              <div className="flex flex-col gap-gutter-md">
                {filteredSalons.map((salon) => (
                  <article
                    key={salon.id}
                    className="bg-surface-container border border-outline-variant rounded-md overflow-hidden flex flex-col sm:flex-row transition-transform duration-card-hover hover:-translate-y-1 hover:border-primary/50"
                  >
                    <div className="sm:w-52 h-44 sm:h-auto relative shrink-0 bg-surface-container-low">
                      <SafeImage
                        src={salon.image}
                        alt={salon.name}
                        className="w-full h-full object-cover opacity-85"
                      />
                      <div className="absolute top-3 right-3">
                        <VerifiedBadge />
                      </div>
                    </div>

                    <div className="flex-1 p-gutter-lg flex flex-col justify-between gap-gutter-md">
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <h2 className="font-title text-title-lg text-pearl">{salon.name}</h2>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container-high border border-outline text-pearl font-label text-label-md tabular-nums">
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
                            از {formatToman(salon.basePrice)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 font-label text-label-md tabular-nums ${
                              salon.isOpen ? 'text-primary' : 'text-error'
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full ${salon.isOpen ? 'bg-primary' : 'bg-error'}`} />
                            {salon.isOpen ? 'باز است' : 'بسته است'} • {salon.hoursLabel}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-gutter-sm pt-2 border-t border-outline-variant">
                        <Link
                          to={`/salon/${salon.id}`}
                          className="flex-1 min-h-[44px] px-4 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label flex items-center justify-center"
                        >
                          <span className="font-label text-label-lg">مشاهده و نوبت</span>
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
                          className="min-h-[44px] px-4 rounded-full bg-surface-container-low border border-outline text-secondary hover:text-primary hover:border-primary inline-flex items-center gap-1 font-label text-label-md"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            near_me
                          </span>
                          <span>مسیریابی</span>
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Interactive Map Column (Sticky on Desktop, Toggleable on Mobile) */}
          <aside className={`${mobileShowMap ? 'block' : 'hidden'} lg:block lg:col-span-5 lg:sticky lg:top-24`}>
            <div className="bg-surface-container-low border border-outline rounded-lg overflow-hidden">
              <div className="p-gutter-md border-b border-outline-variant flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    map
                  </span>
                  <span className="font-title text-title-md text-pearl">نقشه گوگل مپ شیراز</span>
                </div>
                <span className="font-label text-label-sm text-primary">۶ مرکز تأییدشده</span>
              </div>

              {/* Quick Salon Pin Selector Bar */}
              <div className="px-3 py-2.5 bg-surface-container/60 border-b border-outline-variant flex items-center gap-1.5 overflow-x-auto">
                {salons.map((s) => {
                  const active = s.id === selectedSalon.id;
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

              {/* Real Interactive Leaflet Map */}
              <div className="relative h-[480px] bg-surface overflow-hidden">
                <div ref={mapContainerRef} className="w-full h-full z-0" />

                {/* Top Floating ETA Badge */}
                <div className="absolute top-3 right-3 z-[400] px-3 py-1.5 rounded-full bg-surface-container/90 backdrop-blur-md border border-outline flex items-center gap-2 shadow-lg pointer-events-none">
                  <span className="material-symbols-outlined text-label-lg text-primary" aria-hidden="true">
                    directions_car
                  </span>
                  <span className="font-label text-label-sm text-pearl tabular-nums">
                    {selectedSalon.eta}
                  </span>
                </div>

                {/* Real Map Zoom & Recenter Controls */}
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
                    onClick={() => mapInstanceRef.current?.flyTo([29.642, 52.495], 13, { duration: 0.6 })}
                    aria-label="بازگشت به نمای کامل شیراز"
                    className="w-9 h-9 rounded-md bg-surface-container/90 backdrop-blur-md border border-outline text-primary hover:border-primary flex items-center justify-center shadow-lg"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      my_location
                    </span>
                  </button>
                </div>

                {/* Selected Pin Preview & Google Maps Routing Card */}
                <div className="absolute bottom-3 inset-x-3 z-[400] bg-surface-container/95 backdrop-blur-md border border-primary/40 rounded-md p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
                  <div className="min-w-0">
                    <p className="font-title text-title-md text-pearl">{selectedSalon.name}</p>
                    <p className="font-body text-body-md text-on-surface-variant">
                      {selectedSalon.neighborhood} • از {formatToman(selectedSalon.basePrice)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${selectedSalon.lat},${selectedSalon.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3.5 rounded-full bg-surface-container-low border border-primary/50 text-primary font-label text-label-md inline-flex items-center gap-1 hover:bg-primary/15"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        directions
                      </span>
                      <span>گوگل مپ</span>
                    </a>
                    <Link
                      to={`/salon/${selectedSalon.id}`}
                      className="min-h-[40px] px-4 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                    >
                      مشاهده
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Mobile Floating Map/List Toggle Button */}
      <button
        type="button"
        onClick={() => setMobileShowMap((v) => !v)}
        className="lg:hidden fixed bottom-20 left-4 z-30 min-h-[44px] px-5 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label shadow-xl flex items-center gap-2"
      >
        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
          {mobileShowMap ? 'view_list' : 'map'}
        </span>
        <span className="font-label text-label-lg">{mobileShowMap ? 'فهرست' : 'نقشه'}</span>
      </button>

      {/* Mobile Filter Bottom Sheet */}
      {mobileFilterOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="فیلترهای جست‌وجو"
        >
          <div
            onClick={() => setMobileFilterOpen(false)}
            className="absolute inset-0 bg-surface/80 backdrop-blur-sm"
          />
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
                setForceEmptyPreview(false);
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
