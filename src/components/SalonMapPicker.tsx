import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useApp } from '../context/AppContext';
import { toFaDigits } from '../data/mockData';

export const SHIRAZ_NEIGHBORHOOD_COORDS: Record<string, [number, number]> = {
  معالی‌آباد: [29.6695, 52.4678],
  قصردشت: [29.6442, 52.4955],
  زرگری: [29.6392, 52.5024],
  ستارخان: [29.6278, 52.5038],
  چمران: [29.6548, 52.4875],
  ملاصدرا: [29.6242, 52.5175],
};

export const DEFAULT_SHIRAZ_COORDS: [number, number] = [29.625, 52.515];

export function isValidIranCoords(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 24 &&
    lat <= 40 &&
    lng >= 44 &&
    lng <= 64
  );
}

interface SalonMapPickerProps {
  lat: number;
  lng: number;
  neighborhood?: string;
  heightClass?: string;
  onChange: (coords: { lat: number; lng: number }) => void;
}

export function SalonMapPicker({
  lat,
  lng,
  neighborhood,
  heightClass = 'h-60',
  onChange,
}: SalonMapPickerProps) {
  const { neighborhoodCoords } = useApp();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const safeLat = isValidIranCoords(lat, lng) ? lat : DEFAULT_SHIRAZ_COORDS[0];
  const safeLng = isValidIranCoords(lat, lng) ? lng : DEFAULT_SHIRAZ_COORDS[1];

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    let map: L.Map | null = null;
    try {
      map = L.map(el, {
        center: [safeLat, safeLng],
        zoom: 14,
        zoomControl: true,
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(map);

      const pinIcon = L.divIcon({
        className: 'custom-salon-picker-pin',
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#19e6e6;border:3px solid #f4f6f8;box-shadow:0 4px 16px rgba(25,230,230,0.65);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#002020;"></div></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([safeLat, safeLng], {
        icon: pinIcon,
        draggable: true,
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onChangeRef.current({
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
        });
      });

      map.on('click', (ev: L.LeafletMouseEvent) => {
        const nextLat = Number(ev.latlng.lat.toFixed(6));
        const nextLng = Number(ev.latlng.lng.toFixed(6));
        marker.setLatLng([nextLat, nextLng]);
        onChangeRef.current({ lat: nextLat, lng: nextLng });
      });

      mapRef.current = map;
      markerRef.current = marker;

      const timer = setTimeout(() => {
        try {
          map?.invalidateSize();
        } catch {
          // Ignore layout timing errors
        }
      }, 200);

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => {
          try {
            map?.invalidateSize();
          } catch {
            // Ignore resize errors
          }
        });
        ro.observe(el);
      }

      return () => {
        clearTimeout(timer);
        ro?.disconnect();
        try {
          map?.remove();
        } catch {
          // Ignore teardown errors
        }
        mapRef.current = null;
        markerRef.current = null;
      };
    } catch {
      return undefined;
    }
    // Mount once per modal/editor lifecycle; external coordinate changes sync in the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !isValidIranCoords(lat, lng)) return;

    const current = marker.getLatLng();
    if (Math.abs(current.lat - lat) > 0.00001 || Math.abs(current.lng - lng) > 0.00001) {
      marker.setLatLng([lat, lng]);
      const size = map.getSize();
      if (size && size.x > 0 && size.y > 0) {
        map.panTo([lat, lng]);
      } else {
        map.setView([lat, lng], map.getZoom(), { animate: false });
      }
    }
  }, [lat, lng]);

  const jumpToNeighborhood = (nh: string) => {
    const target = neighborhoodCoords[nh] || SHIRAZ_NEIGHBORHOOD_COORDS[nh] || DEFAULT_SHIRAZ_COORDS;
    onChange({ lat: target[0], lng: target[1] });
  };

  const hasNeighborhoodCoords = Boolean(
    neighborhood && (neighborhoodCoords[neighborhood] || SHIRAZ_NEIGHBORHOOD_COORDS[neighborhood])
  );

  return (
    <div className="flex flex-col gap-2 rounded-lg bg-surface-container-low border border-outline-variant p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-label text-label-sm text-pearl inline-flex items-center gap-1.5">
          <span className="material-symbols-outlined text-title-sm text-primary" aria-hidden="true">
            add_location_alt
          </span>
          <span>انتخاب موقعیت دقیق روی نقشه شیراز (کلیک یا جابه‌جایی نشانگر)</span>
        </span>
        {neighborhood && hasNeighborhoodCoords && (
          <button
            type="button"
            onClick={() => jumpToNeighborhood(neighborhood)}
            className="px-2.5 py-1 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors"
          >
            مرکز محله {neighborhood}
          </button>
        )}
      </div>

      <div className={`relative w-full ${heightClass} rounded-md overflow-hidden border border-outline bg-surface`}>
        <div ref={containerRef} className="w-full h-full z-0" />
      </div>

      <div className="grid grid-cols-2 gap-2 items-center">
        <label className="flex items-center gap-1.5 bg-surface-container border border-outline-variant rounded-md px-2.5 py-1.5">
          <span className="font-label text-label-sm text-on-surface-variant shrink-0">عرض (Lat):</span>
          <input
            type="number"
            step="0.0001"
            dir="ltr"
            value={Number.isFinite(lat) ? lat : safeLat}
            onChange={(e) => {
              const val = Number.parseFloat(e.target.value);
              if (Number.isFinite(val)) onChange({ lat: val, lng: safeLng });
            }}
            className="w-full bg-transparent text-pearl font-label text-label-sm tabular-nums focus:outline-none text-left"
          />
        </label>
        <label className="flex items-center gap-1.5 bg-surface-container border border-outline-variant rounded-md px-2.5 py-1.5">
          <span className="font-label text-label-sm text-on-surface-variant shrink-0">طول (Lng):</span>
          <input
            type="number"
            step="0.0001"
            dir="ltr"
            value={Number.isFinite(lng) ? lng : safeLng}
            onChange={(e) => {
              const val = Number.parseFloat(e.target.value);
              if (Number.isFinite(val)) onChange({ lat: safeLat, lng: val });
            }}
            className="w-full bg-transparent text-pearl font-label text-label-sm tabular-nums focus:outline-none text-left"
          />
        </label>
      </div>

      <p className="font-label text-label-sm text-on-surface-variant">
        مختصات انتخابی: {toFaDigits(safeLat.toFixed(4))}° N • {toFaDigits(safeLng.toFixed(4))}° E — در نشان، بلد و نقشه سایت نمایش داده می‌شود.
      </p>
    </div>
  );
}
