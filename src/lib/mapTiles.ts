import L from 'leaflet';

export type MapStyleMode = 'dark_fast' | 'persian_osm';

export const FAST_MAP_OPTIONS: Partial<L.MapOptions> = {
  preferCanvas: true,
  fadeAnimation: false,
  markerZoomAnimation: false,
};

export function createFastTileLayer(mode: MapStyleMode): L.TileLayer {
  if (mode === 'persian_osm') {
    return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 4,
      detectRetina: false,
      className: 'ay-osm-dark-tiles',
    });
  }

  return L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    subdomains: 'abcd',
    maxZoom: 19,
    updateWhenIdle: true,
    updateWhenZooming: false,
    keepBuffer: 4,
    detectRetina: false,
    crossOrigin: true,
  });
}
