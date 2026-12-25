import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Layout } from '../components/Layout';
import { PaginationControls } from '../components/PaginationControls';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import {
  BARBER_CATEGORIES,
  classifyBarberAllCategories,
  SERVICE_FILTER_OPTIONS,
  matchesServiceFilter,
  type BarberCategoryId,
} from '../lib/barberCategories';
import { createFastTileLayer, FAST_MAP_OPTIONS, type MapStyleMode } from '../lib/mapTiles';
import { formatToman, toFaDigits } from '../data/mockData';
import { buildSalonDetailUrl } from '../lib/routes';
import { resolveSiteLogo } from '../lib/telegram';
import { matchesSearch } from '../lib/search';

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

function buildPinHtml(name: string, ratingFa: string, isActive: boolean): string {
  const safeName = escapeHtml((name || 'آرایشگاه').trim() || 'آرایشگاه');
  const safeRating = escapeHtml((ratingFa || '').trim());
  return `<div class="ay-pin-wrap${isActive ? ' is-active' : ''}" title="${safeName}">`
    + `<span class="ay-pin-pill"><span class="ay-pin-name">${safeName}</span>`
    + (safeRating ? `<span class="ay-pin-rating">★ ${safeRating}</span>` : '')
    + `</span><span class="ay-pin-drop"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 7.9 20 19M8.1 16.1 20 5"/></svg></span></div>`;
}

function buildClusterHtml(count: number): string {
  return `<div class="ay-cluster" title="${count} آرایشگاه">${count.toLocaleString('fa-IR')}</div>`;
}

export function SalonsPage() {
  const [searchParams] = useSearchParams();
  const {
    salons,
    neighborhoods,
    neighborhoodOptions,
    siteSettings,
    bootstrapLoading,
    bootstrapError,
    refreshBootstrap,
    featureFlags,
    openNavigation,
  } = useApp();

  const neighborhoodLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of neighborhoods) {
      if (n.name) {
        map.set(n.name, n.cityType === 'nearby_city' ? `${n.name} (شهر جدید)` : n.name);
      }
    }
    return map;
  }, [neighborhoods]);

  const initialNeighborhood = searchParams.get('neighborhood') || 'all';
  const initialService = searchParams.get('service') || 'all';

  const womenEnabled = featureFlags.women_section === true;
  const [genderTab, setGenderTab] = useState<'men' | 'women'>('men');

  useEffect(() => {
    if (!womenEnabled && genderTab === 'women') {
      setGenderTab('men');
    }
  }, [womenEnabled, genderTab]);
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [neighborhood, setNeighborhood] = useState(initialNeighborhood);
  const [serviceFilter, setServiceFilter] = useState(initialService);
  const [barberCategory, setBarberCategory] = useState<'all' | BarberCategoryId>('all');
  const [maxPrice, setMaxPrice] = useState(600000);

  useEffect(() => {
    setSearchQuery(searchParams.get('q') || '');
    setNeighborhood(searchParams.get('neighborhood') || 'all');
    setServiceFilter(searchParams.get('service') || 'all');
  }, [searchParams]);
  const [minRating, setMinRating] = useState(0);
  const [onlyVerified, setOnlyVerified] = useState(true);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [sortNearestToggle, setSortNearestToggle] = useState(false);
  const [sortBy, setSortBy] = useState<'recommended' | 'rating' | 'price' | 'nearest'>('recommended');

  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [specialtyOpen, setSpecialtyOpen] = useState(false);
  const [mapSalonQuery, setMapSalonQuery] = useState('');
  const [isDesktopMap, setIsDesktopMap] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches);
  const specialtyRef = useRef<HTMLDivElement | null>(null);
  const [mobileShowMap, setMobileShowMap] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const [mNeighborhood, setMNeighborhood] = useState(initialNeighborhood);
  const [mOnlyOpen, setMOnlyOpen] = useState(false);
  const [mService, setMService] = useState(initialService);
  const [mOnlyVerified, setMOnlyVerified] = useState(true);

  useEffect(() => {
    if (!mobileFilterOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileFilterOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileFilterOpen]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktopMap(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!specialtyOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (specialtyRef.current && !specialtyRef.current.contains(e.target as Node)) setSpecialtyOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setSpecialtyOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [specialtyOpen]);

  const [selectedPinId, setSelectedPinId] = useState<string>('');
  const [mapStyle, setMapStyle] = useState<MapStyleMode>('persian_osm');
  const [tilesLoading, setTilesLoading] = useState(true);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const tileErrorsRef = useRef(0);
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
        matchesSearch(q, [salon.name, salon.neighborhood, salon.address]) ||
        (salon.barbers || []).some(
          (b) => matchesSearch(q, [b.name, b.specialty])
        );
      const matchesBarberCat =
        barberCategory === 'all' ||
        (salon.barbers || []).some((b) =>
          classifyBarberAllCategories(b.specialty).includes(barberCategory)
        );
      const matchesNh = neighborhood === 'all' || salon.neighborhood === neighborhood;
      const matchesSvc =
        serviceFilter === 'all' || (salon.services || []).some((s) => matchesServiceFilter(s.name, serviceFilter));
      const matchesPrice = (salon.basePrice ?? 0) <= maxPrice;
      const matchesRating = (salon.rating ?? 0) >= minRating;
      const matchesOpen = !onlyOpen || salon.isOpen;
      const matchesVerified = !onlyVerified || salon.isVerified !== false;
      return (
        matchesGender &&
        matchesQ &&
        matchesBarberCat &&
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
    barberCategory,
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
    barberCategory,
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

  const mapSalonOptions = useMemo(() => {
    const q = mapSalonQuery.trim();
    return filteredSalons.filter((salon) => !q || matchesSearch(q, [salon.name, salon.neighborhood, salon.address]));
  }, [filteredSalons, mapSalonQuery]);

  // Initialize Leaflet Map safely when salons are available
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current || salons.length === 0 || !(mobileShowMap || isDesktopMap)) return;

    let map: L.Map | null = null;
    try {
      const validSalons = salons.filter((s) => isValidCoords(s.lat, s.lng));
      const initialTarget = validSalons[0];
      const initialCoords: [number, number] = initialTarget
        ? [initialTarget.lat, initialTarget.lng]
        : SHIRAZ_CENTER;

      map = L.map(mapContainerRef.current, {
        ...FAST_MAP_OPTIONS,
        center: initialCoords,
        zoom: 13,
        zoomControl: false,
      });

      const layer = createFastTileLayer('persian_osm');
      layer.on('loading', () => setTilesLoading(true));
      layer.on('load', () => setTilesLoading(false));
      layer.on('tileerror', () => {
        tileErrorsRef.current += 1;
        if (tileErrorsRef.current >= 4) {
          tileErrorsRef.current = 0;
          setMapStyle('dark_fast');
        }
      });
      layer.addTo(map);
      tileLayerRef.current = layer;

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

      // Cluster nearby salons into one bubble when zoomed out / crowded;
      // clicking a cluster zooms in until individual pins appear.
      const clusterLayer = L.layerGroup().addTo(map);
      const renderMarkers = () => {
        clusterLayer.clearLayers();
        markersRef.current = {};
        const zoom = map!.getZoom();
        const cell = zoom >= 15 ? 0 : zoom >= 14 ? 70 : 110;
        const groups = new Map<string, typeof validSalons>();
        for (const s of validSalons) {
          let key = s.id;
          if (cell > 0) {
            const pt = map!.latLngToContainerPoint([s.lat, s.lng]);
            key = `${Math.round(pt.x / cell)}:${Math.round(pt.y / cell)}`;
          }
          groups.set(key, [...(groups.get(key) ?? []), s]);
        }
        for (const group of groups.values()) {
          if (group.length > 1) {
            const lat = group.reduce((n, s) => n + s.lat, 0) / group.length;
            const lng = group.reduce((n, s) => n + s.lng, 0) / group.length;
            const cluster = L.marker([lat, lng], {
              icon: L.divIcon({ className: 'ay-salon-pin', html: buildClusterHtml(group.length), iconSize: [0, 0], iconAnchor: [0, 0] }),
            }).addTo(clusterLayer);
            cluster.on('click', () => map!.flyTo([lat, lng], Math.min(16, zoom + 2), { duration: 0.5 }));
            continue;
          }
          const s = group[0];
          const isActive = s.id === initialTarget?.id;
          const marker = L.marker([s.lat, s.lng], {
            icon: L.divIcon({
              className: 'ay-salon-pin',
              html: buildPinHtml(s.name, s.ratingFa, isActive),
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            }),
            zIndexOffset: isActive ? 1000 : 0,
          }).addTo(clusterLayer);
          marker.on('click', () => setSelectedPinId(s.id));
          markersRef.current[s.id] = marker;
        }
      };
      renderMarkers();
      map.on('zoomend moveend', renderMarkers);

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
        tileLayerRef.current = null;
        markersRef.current = {};
        routeRef.current = null;
      };
    } catch (err) {
      console.warn('Map initialization warning:', err);
      return undefined;
    }
  }, [salons.length > 0, mobileShowMap, isDesktopMap]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    setTilesLoading(true);
    const nextLayer = createFastTileLayer(mapStyle);
    nextLayer.on('loading', () => setTilesLoading(true));
    nextLayer.on('load', () => setTilesLoading(false));
    nextLayer.addTo(map);
    tileLayerRef.current = nextLayer;
  }, [mapStyle]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedPinId || !selectedSalon || selectedSalon.id !== selectedPinId || !isValidCoords(selectedSalon.lat, selectedSalon.lng)) return;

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
          const isActive = s.id === selectedSalon.id;
          marker.setZIndexOffset(isActive ? 1000 : 0);
          marker.setIcon(
            L.divIcon({
              className: 'ay-salon-pin',
              html: buildPinHtml(s.name, s.ratingFa, isActive),
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            })
          );
        }
      });
    } catch (err) {
      console.warn('Map update warning:', err);
    }
  }, [selectedPinId, selectedSalon, salons]);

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
    setGenderTab('men');
    setBarberCategory('all');
    setCurrentPage(1);
  };

  return (
    <Layout>
      <main id="main-content" className="ay-salons-main flex-1 max-w-7xl w-full mx-auto px-2 sm:px-gutter-md md:px-gutter-lg py-4 sm:py-8 lg:py-10">
        {/* Top Header */}
        <section className="flex flex-col gap-3 mb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-3">
              {!siteSettings.appearance.hideSiteLogo && (
                <SafeImage
                  src={resolveSiteLogo(siteSettings)}
                  alt="لوگوی آرایشگاه‌یار"
                  className="hidden sm:block w-12 h-12 rounded-full object-cover border border-gold-verified/50 shadow-[0_0_16px_rgba(229,193,88,0.16)] shrink-0"
                />
              )}
              <div>
                <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                  آرایشگاه‌های شیراز
                </h1>
                <p className="font-body text-body-sm sm:text-body-md text-on-surface-variant tabular-nums" aria-live="polite">
                  {bootstrapLoading
                    ? 'در حال دریافت فهرست…'
                    : `${toFaDigits(filteredSalons.length)} آرایشگاه · قیمت و ساعت کاری شفاف`}
                </p>
              </div>
            </div>

            {/* Gender Switch driven by featureFlags.women_section */}
            {womenEnabled && (
            <div className="inline-flex items-center p-1 rounded-full bg-surface-container border border-outline self-start">
              <button
                type="button"
                onClick={() => setGenderTab('men')}
                className={`min-h-[44px] px-5 rounded-full font-label text-label-md transition-colors ${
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
                className={`min-h-[44px] px-4 rounded-full font-label text-label-md inline-flex items-center gap-1.5 transition-colors ${
                  !womenEnabled
                    ? 'text-on-surface-variant/75 cursor-not-allowed'
                    : genderTab === 'women'
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:text-pearl'
                }`}
              >
                <span>زنانه</span>
              </button>
            </div>
            )}
          </div>

          {/* Search & Mobile Filter Trigger */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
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
                placeholder="نام آرایشگاه، آرایشگر یا محله…"
                className="w-full min-h-[48px] pr-10 pl-3 bg-surface-container border border-outline rounded-2xl text-on-surface placeholder:text-on-surface-variant font-body text-body-md focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] md:flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMNeighborhood(neighborhood);
                  setMOnlyOpen(onlyOpen);
                  setMService(serviceFilter);
                  setMOnlyVerified(onlyVerified);
                  setMobileFilterOpen(true);
                }}
                className="lg:hidden min-h-[48px] px-3 rounded-2xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center gap-1.5 hover:border-primary whitespace-nowrap active:scale-[0.98] transition-transform"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">tune</span>
                فیلترها
              </button>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="مرتب‌سازی نتایج"
                className="min-h-[48px] w-full px-3 min-w-0 bg-surface-container-low border border-outline-variant rounded-2xl text-on-surface font-label text-label-md whitespace-nowrap focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="recommended">مرتب‌سازی: پیشنهادی</option>
                <option value="rating">بالاترین امتیاز</option>
                <option value="price">ارزان‌ترین</option>
                <option value="nearest">نزدیک‌ترین</option>
              </select>
            </div>
          </div>

          {/* Barber specialty: one beautiful in-site dropdown, no chip rail. */}
          <div ref={specialtyRef} className="relative">
            <button
              type="button"
              onClick={() => setSpecialtyOpen((v) => !v)}
              aria-haspopup="listbox"
              aria-expanded={specialtyOpen}
              aria-label="انتخاب تخصص آرایشگر"
              className="w-full min-h-[48px] px-3.5 rounded-2xl bg-surface-container border border-outline text-pearl font-label text-label-md flex items-center justify-between gap-2 hover:border-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary active:scale-[0.99] transition-transform"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[19px] text-primary shrink-0" aria-hidden="true">content_cut</span>
                <span className="truncate">تخصص: {barberCategory === 'all' ? 'همه تخصص‌ها' : BARBER_CATEGORIES.find((c) => c.id === barberCategory)?.label}</span>
              </span>
              <span className={`material-symbols-outlined text-[20px] shrink-0 transition-transform ${specialtyOpen ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
            </button>
            {specialtyOpen && (
              <div role="listbox" aria-label="تخصص آرایشگر" className="absolute inset-x-0 top-[calc(100%+0.4rem)] z-40 max-h-[min(22rem,60dvh)] overflow-y-auto rounded-2xl border border-outline bg-surface-container-low shadow-2xl p-1.5">
                {[{ id: 'all' as const, label: 'همه تخصص‌ها', icon: 'grid_view' }, ...BARBER_CATEGORIES.filter((c) => c.id !== 'general')].map((cat) => {
                  const active = barberCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => { setBarberCategory(cat.id as typeof barberCategory); setSpecialtyOpen(false); }}
                      className={`w-full min-h-[48px] px-3 rounded-xl font-label text-label-md flex items-center justify-between gap-2 text-right ${active ? 'bg-primary text-on-primary' : 'text-pearl hover:bg-surface-container'}`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">{cat.icon}</span>
                        <span className="truncate">{cat.label}</span>
                      </span>
                      {active && <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">check</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* List / map switch in flow — never floats over salon photos. */}
          <div className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-2xl bg-surface-container border border-outline" role="group" aria-label="نمایش فهرست یا نقشه">
            <button type="button" aria-pressed={!mobileShowMap} onClick={() => setMobileShowMap(false)} className={`min-h-[44px] rounded-xl font-label text-label-md inline-flex items-center justify-center gap-1.5 ${!mobileShowMap ? 'bg-primary text-on-primary' : 'text-pearl'}`}>
              <span className="material-symbols-outlined text-[19px]" aria-hidden="true">view_list</span>فهرست آرایشگاه‌ها
            </button>
            <button type="button" aria-pressed={mobileShowMap} onClick={() => setMobileShowMap(true)} className={`min-h-[44px] rounded-xl font-label text-label-md inline-flex items-center justify-center gap-1.5 ${mobileShowMap ? 'bg-primary text-on-primary' : 'text-pearl'}`}>
              <span className="material-symbols-outlined text-[19px]" aria-hidden="true">map</span>نقشه و انتخاب سالن
            </button>
          </div>

          {/* Active Filter Chips */}
          {(onlyVerified || neighborhood !== 'all' || serviceFilter !== 'all' || onlyOpen || searchQuery.trim()) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {onlyVerified && (
              <button
                type="button"
                onClick={() => setOnlyVerified(false)}
                aria-label="حذف فیلتر تأییدشده‌ها"
                className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
              >
                فقط تأییدشده‌ها
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>
              </button>
            )}
            {serviceFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setServiceFilter('all')}
                aria-label="حذف فیلتر خدمت"
                className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm"
              >
                {serviceFilter}
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>
              </button>
            )}
            {onlyOpen && (
              <button
                type="button"
                onClick={() => setOnlyOpen(false)}
                aria-label="حذف فیلتر باز الان"
                className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm"
              >
                باز الان
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>
              </button>
            )}
            {neighborhood !== 'all' && (
              <span className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm">
                <span>{neighborhood}</span>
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
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[44px] px-2 font-label text-label-sm text-error hover:underline underline-offset-4"
            >
              حذف همه فیلترها
            </button>
          </div>
          )}
        </section>

        {/* Desktop Filter Bar */}
        <section className="hidden lg:grid grid-cols-12 gap-gutter-md bg-surface-container-low/75 border border-outline-variant/65 rounded-xl p-gutter-md mb-8 items-end">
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
              {neighborhoodOptions.map((nh) => (
                <option key={nh} value={nh}>
                  {neighborhoodLabelMap.get(nh) || nh}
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
              {SERVICE_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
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
            {bootstrapLoading ? (
              <div className="flex flex-col gap-gutter-md">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-3 sm:p-gutter-md animate-pulse flex flex-col sm:flex-row gap-3 sm:gap-gutter-md min-h-[340px] sm:min-h-0"
                  >
                    <div className="w-full h-44 sm:w-44 sm:h-auto shrink-0 rounded-lg bg-surface-container-high" />
                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                      <div className="h-5 w-40 rounded bg-surface-container-high" />
                      <div className="h-4 w-28 rounded bg-surface-container-high" />
                      <div className="h-10 w-full rounded-full bg-surface-container-high" />
                    </div>
                  </div>
                ))}
              </div>
            ) : bootstrapError && salons.length === 0 ? (
              <div className="bg-surface-container border border-error/40 rounded-xl p-10 text-center flex flex-col items-center gap-gutter-md">
                <h2 className="font-title text-title-lg text-pearl">دریافت فهرست آرایشگاه‌ها ناموفق بود</h2>
                <p className="font-body text-body-md text-on-surface-variant max-w-md">
                  {bootstrapError}
                </p>
                <button
                  type="button"
                  onClick={() => void refreshBootstrap()}
                  className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-lg"
                >
                  دریافت دوباره فهرست آرایشگاه‌ها
                </button>
              </div>
            ) : filteredSalons.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-xl p-10 text-center flex flex-col items-center gap-gutter-md">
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
                      className="ay-salon-card sm:h-[216px] lg:h-[224px] bg-surface-container border border-outline-variant rounded-2xl overflow-hidden flex flex-col sm:flex-row transition-transform duration-card-hover hover:-translate-y-0.5 hover:border-primary/50"
                    >
                      <Link to={buildSalonDetailUrl(salon.id)} aria-label={`مشاهده ${salon.name}`} className="w-full h-44 min-[400px]:h-52 sm:w-56 lg:w-64 sm:h-full shrink-0 relative block bg-surface-container-low">
                        <SafeImage
                          src={salon.image}
                          alt={salon.name}
                          className="w-full h-full object-cover opacity-90"
                        />
                        {salon.isVerified && (
                          <div className="absolute top-2 right-2">
                            <VerifiedBadge compact />
                          </div>
                        )}
                      </Link>

                      <div className="flex-1 min-w-0 p-4 sm:p-gutter-lg flex flex-col justify-between gap-3">
                        <div>
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <h2 className="font-title text-[18px] sm:text-title-lg text-pearl leading-7 line-clamp-2 min-w-0 sm:min-h-[56px]"><Link to={buildSalonDetailUrl(salon.id)} className="hover:text-primary">{salon.name}</Link></h2>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-surface-container-high border border-outline text-pearl font-label text-label-sm sm:text-label-md tabular-nums shrink-0">
                              <span className="material-symbols-outlined text-label-md text-gold-verified" aria-hidden="true">
                                star
                              </span>
                              {salon.ratingFa}<span className="hidden sm:inline"> ({toFaDigits(salon.reviewCount)} نظر)</span>
                            </span>
                          </div>
                          <p className="font-body text-body-sm sm:text-body-md text-on-surface-variant mb-2 truncate">
                            {salon.neighborhood}، شیراز
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-body-md">
                            <span className="font-label text-label-lg text-gold-verified tabular-nums whitespace-nowrap">
                              از {formatToman(salon.basePrice)}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 font-label text-label-md tabular-nums ${
                                salon.isOpen ? 'text-[#34d399]' : 'text-error'
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full ${salon.isOpen ? 'bg-[#34d399]' : 'bg-error'}`} />
                              {salon.isOpen ? 'باز است' : 'بسته است'}<span className="hidden min-[400px]:inline"> · {salon.hoursLabel}</span>
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-outline-variant">
                          <Link
                            to={buildSalonDetailUrl(salon.id)}
                            aria-label={`مشاهده خدمات و رزرو نوبت ${salon.name}`}
                            className="btn-cta-gold flex-1 min-w-0 min-h-[48px] px-2 rounded-xl font-label text-label-md inline-flex items-center justify-center text-center whitespace-nowrap active:scale-[0.98] transition-transform"
                          >
                            رزرو نوبت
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
                            className="shrink-0 min-h-[48px] px-3.5 rounded-xl bg-surface-container-low border border-outline text-secondary hover:text-primary hover:border-primary inline-flex items-center justify-center gap-1 font-label text-label-md whitespace-nowrap"
                          >
                            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">near_me</span>
                            مسیریابی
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
                <span className="font-title text-title-md text-pearl">نقشه شیراز</span>
                <span className="font-label text-label-sm text-primary">
                  {toFaDigits(salons.length)} مرکز تأییدشده
                </span>
              </div>

              <div className="p-3 bg-surface-container/60 border-b border-outline-variant flex flex-col gap-2">
                <label className="font-label text-label-sm text-on-surface-variant" htmlFor="map-salon-search">جستجو و انتخاب آرایشگاه روی نقشه</label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined text-primary text-[20px] absolute right-3 pointer-events-none" aria-hidden="true">search</span>
                  <input id="map-salon-search" type="search" value={mapSalonQuery} onChange={(e) => setMapSalonQuery(e.target.value)} placeholder="نام آرایشگاه یا محله…" className="w-full min-h-[48px] pr-10 pl-3 rounded-2xl bg-surface-container-low border border-outline text-on-surface placeholder:text-on-surface-variant font-body text-body-md focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
                </div>
                <select aria-label="انتخاب آرایشگاه روی نقشه" value={selectedPinId} onChange={(e) => setSelectedPinId(e.target.value)} className="w-full min-h-[48px] px-3 rounded-2xl bg-surface-container-low border border-outline text-on-surface font-label text-label-md focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary">
                  <option value="">یک آرایشگاه انتخاب کنید</option>
                  {mapSalonOptions.map((salon) => <option key={salon.id} value={salon.id}>{salon.name} · {salon.neighborhood}</option>)}
                </select>
                {mapSalonOptions.length === 0 ? (
                  <p className="font-body text-body-sm text-on-surface-variant">آرایشگاهی با این جستجو پیدا نشد.</p>
                ) : (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5" aria-label="آرایشگاه‌های روی نقشه">
                    {mapSalonOptions.map((salon) => {
                      const active = selectedPinId === salon.id;
                      return (
                        <button key={salon.id} type="button" aria-pressed={active} onClick={() => setSelectedPinId(salon.id)} className={`shrink-0 min-h-[44px] px-3 rounded-full font-label text-label-sm border ${active ? 'bg-primary text-on-primary border-primary' : 'bg-surface-container border-outline text-pearl hover:border-primary'}`}>
                          {salon.shortLabel || salon.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="relative h-[480px] bg-surface overflow-hidden">
                <div ref={mapContainerRef} className="w-full h-full z-0" />

                {tilesLoading && (
                  <div className="absolute bottom-3 right-3 z-[400] px-3 py-1.5 rounded-full bg-surface-container/90 backdrop-blur-md border border-outline text-on-surface-variant font-label text-[11px] flex items-center gap-1.5 pointer-events-none">
                    <span className="w-3 h-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                    <span>در حال بارگذاری نقشه…</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setMapStyle((prev) => (prev === 'persian_osm' ? 'dark_fast' : 'persian_osm'))}
                  className="absolute bottom-3 left-3 z-[400] min-h-[44px] px-3.5 rounded-full bg-surface-container/92 backdrop-blur-md border border-outline text-pearl font-label text-[11px] hover:border-primary shadow-lg transition-colors"
                >
                  {mapStyle === 'persian_osm' ? 'پس‌زمینه تاریک ساده' : 'نام فارسی معابر'}
                </button>

                {selectedSalon && (
                  <>
                    <div className="absolute top-3 right-3 z-[400] px-3 py-1.5 rounded-full bg-surface-container/90 backdrop-blur-md border border-outline shadow-lg pointer-events-none">
                      <span className="font-label text-label-sm text-pearl tabular-nums">
                        {selectedSalon.eta}
                      </span>
                    </div>

                    <div className="absolute top-3 left-3 z-[400] flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => mapInstanceRef.current?.zoomIn()}
                        aria-label="بزرگ‌نمایی نقشه"
                        className="w-11 h-11 rounded-md bg-surface-container/90 backdrop-blur-md border border-outline text-pearl hover:border-primary flex items-center justify-center shadow-lg"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          add
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => mapInstanceRef.current?.zoomOut()}
                        aria-label="کوچک‌نمایی نقشه"
                        className="w-11 h-11 rounded-md bg-surface-container/90 backdrop-blur-md border border-outline text-pearl hover:border-primary flex items-center justify-center shadow-lg"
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
                        className="w-11 h-11 rounded-md bg-surface-container/90 backdrop-blur-md border border-outline text-primary hover:border-primary flex items-center justify-center shadow-lg"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          my_location
                        </span>
                      </button>
                    </div>

                  </>
                )}
              </div>
              {selectedPinId && selectedSalon && (
                    <div className="m-3 bg-surface-container border border-primary/40 rounded-3xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <Link to={buildSalonDetailUrl(selectedSalon.id)} className="flex items-center gap-3 min-w-0">
                        <SafeImage src={selectedSalon.image} alt={selectedSalon.name} width={64} height={64}
                          className="w-16 h-16 rounded-2xl object-cover shrink-0 border border-outline" />
                        <span className="min-w-0">
                          <span className="block font-title text-title-md text-pearl truncate">{selectedSalon.name}</span>
                          <span className="block font-body text-body-md text-on-surface-variant">
                            <span className="inline-flex items-center gap-1"><span className="material-symbols-outlined text-[17px] text-gold-verified" aria-hidden="true">star</span>{selectedSalon.ratingFa}</span>
                            {' · '}
                            <span className="inline-flex items-center gap-1"><span className="material-symbols-outlined text-[17px] text-primary" aria-hidden="true">location_on</span>{selectedSalon.neighborhood}</span>
                            {' • از '}{formatToman(selectedSalon.basePrice)}
                          </span>
                        </span>
                      </Link>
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
                          className="min-h-[44px] px-3.5 rounded-full bg-surface-container-low border border-primary/50 text-primary font-label text-label-md inline-flex items-center gap-1 hover:bg-primary/15"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            near_me
                          </span>
                          <span>مسیریابی</span>
                        </button>
                        <Link
                          to={buildSalonDetailUrl(selectedSalon.id)}
                          className="min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center whitespace-nowrap"
                        >
                          <span className="material-symbols-outlined text-[19px]" aria-hidden="true">calendar_month</span>
                          رزرو نوبت
                        </Link>
                      </div>
                    </div>
              )}
            </div>
          </aside>
        </div>
      </main>


      {mobileFilterOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="فیلترهای جست‌وجو"
        >
          <div onClick={() => setMobileFilterOpen(false)} className="absolute inset-0 bg-surface/80 backdrop-blur-sm" />
          <div className="relative w-full bg-surface-container/95 backdrop-blur-md border-t border-outline rounded-t-xl p-gutter-lg flex flex-col gap-gutter-md max-h-[85dvh] overflow-y-auto">
            <div className="w-12 h-1 rounded-full bg-outline mx-auto" />
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-lg text-pearl">فیلترها</h3>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                aria-label="بستن فیلترها"
                className="w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary"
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
                className="min-h-[48px] bg-surface-container-low border border-outline-variant rounded-xl text-on-surface font-body text-body-md"
              >
                <option value="all">همه محله‌ها</option>
                {neighborhoodOptions.map((nh) => (
                  <option key={nh} value={nh}>
                    {neighborhoodLabelMap.get(nh) || nh}
                  </option>
                ))}
              </select>
              <label htmlFor="m-filter-svc" className="font-label text-label-md text-on-surface-variant">
                نوع خدمت
              </label>
              <select
                id="m-filter-svc"
                value={mService}
                onChange={(e) => setMService(e.target.value)}
                className="min-h-[48px] bg-surface-container-low border border-outline-variant rounded-xl text-on-surface font-body text-body-md"
              >
                <option value="all">همه خدمات</option>
                {SERVICE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              <label className="inline-flex items-center gap-2 min-h-[48px]">
                <input
                  type="checkbox"
                  checked={mOnlyOpen}
                  onChange={(e) => setMOnlyOpen(e.target.checked)}
                  className="w-5 h-5 rounded border-outline bg-surface-container-low text-primary"
                />
                <span className="font-label text-label-lg text-on-surface">فقط مراکز باز الان</span>
              </label>
              <label className="inline-flex items-center gap-2 min-h-[48px]">
                <input
                  type="checkbox"
                  checked={mOnlyVerified}
                  onChange={(e) => setMOnlyVerified(e.target.checked)}
                  className="w-5 h-5 rounded border-outline bg-surface-container-low text-primary"
                />
                <span className="font-label text-label-lg text-on-surface">فقط تأییدشده‌ها</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  resetFilters();
                  setMNeighborhood('all');
                  setMService('all');
                  setMOnlyOpen(false);
                  setMOnlyVerified(true);
                  setMobileFilterOpen(false);
                }}
                className="min-h-[52px] px-3.5 rounded-2xl border border-outline text-pearl font-label text-label-md whitespace-nowrap active:scale-[0.98] transition-transform"
              >
                حذف فیلترها
              </button>
              <button
                type="button"
                onClick={() => {
                  setNeighborhood(mNeighborhood);
                  setServiceFilter(mService);
                  setOnlyOpen(mOnlyOpen);
                  setOnlyVerified(mOnlyVerified);
                  setMobileFilterOpen(false);
                }}
                className="flex-1 min-h-[52px] rounded-2xl bg-primary text-on-primary font-label text-label-lg active:scale-[0.98] transition-transform"
              >
                نمایش نتایج
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
