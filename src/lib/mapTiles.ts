import L from 'leaflet';

export type MapStyleMode = 'persian_osm' | 'dark_fast';

export const FAST_MAP_OPTIONS: Partial<L.MapOptions> = {
  preferCanvas: true,
  fadeAnimation: false,
  markerZoomAnimation: false,
};

export function createFastTileLayer(mode: MapStyleMode): L.TileLayer {
  if (mode === 'dark_fast') {
    return L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri',
        maxZoom: 16,
        updateWhenIdle: true,
        updateWhenZooming: false,
        keepBuffer: 4,
        detectRetina: false,
        crossOrigin: true,
      }
    );
  }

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
