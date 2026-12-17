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
