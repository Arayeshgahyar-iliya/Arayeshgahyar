import React, { useEffect, useRef, useState } from 'react';
import { apiFetch, apiUploadFormData } from '../lib/api';
import type { ImageFocal } from '../data/mockData';

export async function cropCardImage(src: string, focal: ImageFocal): Promise<Blob | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('image')); img.src = src; });
    const aspect = 4 / 3;
    // Zoom-out goes further (0.5) so the whole product fits the card;
    // zoom-in is capped lower (2.2) so the top is never cut off.
    const zoom = Math.max(0.5, Math.min(2.2, focal.zoom || 1));
    let cropW = Math.min(img.naturalWidth, img.naturalHeight * aspect) / zoom;
    let cropH = cropW / aspect;
    if (cropH > img.naturalHeight) { cropH = img.naturalHeight / zoom; cropW = cropH * aspect; }
    const cx = (focal.x / 100) * img.naturalWidth;
    const cy = (focal.y / 100) * img.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = 800; canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // Soft backdrop fills the margin when zoomed out, so no empty
    // border is baked into the card and the product top stays visible.
    const grad = ctx.createRadialGradient(400, 228, 60, 400, 300, 560);
    grad.addColorStop(0, '#16283d'); grad.addColorStop(1, '#0a1420');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 800, 600);
    if (cropW <= img.naturalWidth && cropH <= img.naturalHeight) {
      const sx = Math.max(0, Math.min(img.naturalWidth - cropW, cx - cropW / 2));
      const sy = Math.max(0, Math.min(img.naturalHeight - cropH, cy - cropH / 2));
      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, 800, 600);
    } else {
      // Zoomed out beyond the frame: fit the whole photo inside.
      const scale = Math.min(800 / img.naturalWidth, 600 / img.naturalHeight) * zoom / 0.5 * 0.5;
      const w = img.naturalWidth * Math.min(scale, 800 / img.naturalWidth);
      const h = img.naturalHeight * Math.min(scale, 600 / img.naturalHeight);
      const dw = Math.min(800, w), dh = Math.min(600, h);
      ctx.drawImage(img, (800 - dw) / 2, (600 - dh) / 2, dw, dh);
    }
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  } catch { return null; }
}

export async function uploadCardImage(productId: string, src: string, focal: ImageFocal): Promise<boolean> {
  const blob = await cropCardImage(src, focal);
  if (!blob) return false;
  const fd = new FormData();
  fd.append('file', new File([blob], 'product-card.jpg', { type: 'image/jpeg' }));
  fd.append('entityType', 'product_cover_card');
  fd.append('entityId', productId);
  fd.append('altText', 'عکس کارت محصول');
  fd.append('sortOrder', '0');
  await apiUploadFormData('/api/v1/media/upload', fd);
  return true;
}

export const DEFAULT_FOCAL: ImageFocal = { x: 50, y: 50, zoom: 1 };

export function ProductImageEditor({ src, alt, value, onChange, label }: {
  src: string; alt: string; value: ImageFocal;
  onChange: (v: ImageFocal) => void; label: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);
  const setFromPointer = (e: React.PointerEvent) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    onChange({ ...value,
      x: Math.round(Math.max(0, Math.min(100, ((e.clientX - box.left) / box.width) * 100))),
      y: Math.round(Math.max(0, Math.min(100, ((e.clientY - box.top) / box.height) * 100))) });
  };
  if (!src) return null;
  return (
    <div className="rounded-2xl border border-outline-variant bg-surface-container-low p-3 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <b className="text-sm">{label}</b>
        <button type="button" onClick={() => onChange({ ...DEFAULT_FOCAL })}
          className="min-h-[40px] px-3 rounded-full border border-outline text-sm">برگشت به پیش‌فرض</button>
      </div>
      <p className="text-xs text-on-surface-variant">هدف حذف حاشیه‌های اضافه است: کادر را روی بخش مهم محصول بگذارید و با کوچکنمایی بیشتر، بالای محصول را داخل کادر نگه دارید تا در کارت کوچک فروشگاه بریده نشود. پیش‌نمایش دقیقاً همان کارت کوچک است.</p>
      <div ref={ref} role="slider" aria-label={`نقطه تمرکز ${label}`} tabIndex={0}
        className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-surface cursor-move touch-none select-none"
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); setFromPointer(e); }}
        onPointerMove={(e) => { if (dragging.current) setFromPointer(e); }}
        onPointerUp={() => { dragging.current = false; }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 2;
          if (e.key.startsWith('Arrow')) { e.preventDefault();
            onChange({ ...value,
              x: Math.max(0, Math.min(100, value.x + (e.key === 'ArrowLeft' ? step : e.key === 'ArrowRight' ? -step : 0))),
              y: Math.max(0, Math.min(100, value.y + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0))) }); }
        }}>
        <img src={src} alt={alt} draggable={false} className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          style={{ objectPosition: `${value.x}% ${value.y}%`, transform: `scale(${value.zoom})`, transformOrigin: `${value.x}% ${value.y}%` }} />
        <span aria-hidden="true" className="absolute w-8 h-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_2px_rgba(0,0,0,.45)]"
          style={{ left: `${value.x}%`, top: `${value.y}%` }} />
        <span aria-hidden="true" className="absolute inset-[6%] rounded-xl border border-dashed border-white/70 pointer-events-none" />
        <span aria-hidden="true" className="absolute top-[6%] inset-x-[6%] text-center text-[10px] text-white drop-shadow pointer-events-none">بالای محصول داخل این کادر بماند</span>
      </div>
      <div className="flex items-center gap-3">
        <div className="relative w-28 aspect-[4/3] overflow-hidden rounded-xl bg-surface shrink-0">
          <img src={src} alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            style={{ objectPosition: `${value.x}% ${value.y}%`, transform: `scale(${value.zoom})`, transformOrigin: `${value.x}% ${value.y}%` }} />
        </div>
        <p className="text-xs text-on-surface-variant">این دقیقاً نمای کارت کوچک فروشگاه است؛ اگر بالای محصول این‌جا دیده می‌شود، در فهرست هم بریده نمی‌شود. در صفحه جزئیات، عکس کامل نمایش داده می‌شود.</p>
      </div>
      <label className="flex items-center gap-3 text-sm">کوچک‌نمایی
        <input type="range" min={0.5} max={2.2} step={0.05} value={value.zoom}
          onChange={(e) => onChange({ ...value, zoom: Number(e.target.value) })}
          className="flex-1 min-h-[44px] accent-[#19e6e6]" aria-label={`بزرگنمایی ${label}`} />
        بزرگنمایی
      </label>
    </div>
  );
}

type GalleryItem = { id: string; src: string; alt: string; focal: ImageFocal };

/** Existing product: load cover+gallery focal settings, edit and save. */
export function ProductImageSettingsPanel({ productId }: { productId: string }) {
  const [cover, setCover] = useState<{ src: string; focal: ImageFocal } | null>(null);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { let alive = true;
    void apiFetch<{ cover: { src: string; focal: ImageFocal }; gallery: GalleryItem[] }>(
      `/api/v1/media/product-images/${encodeURIComponent(productId)}`)
      .then((r) => { if (alive) { setCover(r.cover); setGallery(r.gallery); } })
      .catch(() => { if (alive) setMsg('تنظیم عکس‌ها بارگذاری نشد.'); });
    return () => { alive = false; };
  }, [productId]);
  if (!cover && !msg) return <p className="text-sm text-on-surface-variant">در حال بارگذاری تنظیم عکس‌ها…</p>;
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-bold">تنظیم نمایش عکس‌ها در کارت فروشگاه و ربات</h3>
      {cover?.src && <ProductImageEditor src={cover.src} alt="عکس اصلی محصول" label="عکس اصلی"
        value={cover.focal} onChange={(focal) => setCover({ ...cover, focal })} />}
      {gallery.map((g, i) => <ProductImageEditor key={g.id} src={g.src} alt={g.alt}
        label={`عکس گالری ${(i + 1).toLocaleString('fa-IR')}`} value={g.focal}
        onChange={(focal) => setGallery((prev) => prev.map((x) => x.id === g.id ? { ...x, focal } : x))} />)}
      {msg && <p className="text-sm">{msg}</p>}
      <button type="button" disabled={busy || !cover} className="min-h-[48px] rounded-full bg-primary text-on-primary font-bold disabled:opacity-50"
        onClick={async () => { setBusy(true); setMsg('');
          try {
            await apiFetch(`/api/v1/media/product-images/${encodeURIComponent(productId)}`, {
              method: 'PATCH', body: JSON.stringify({ cover: cover?.focal,
                gallery: gallery.map((g) => ({ id: g.id, ...g.focal })) }) });
            if (cover?.src) await uploadCardImage(productId, cover.src, cover.focal).catch(() => false);
            setMsg('تنظیم عکس‌ها ذخیره شد و در فروشگاه و ربات اعمال می‌شود.');
          } catch (e) { setMsg(e instanceof Error ? e.message : 'ذخیره انجام نشد.'); }
          finally { setBusy(false); } }}>
        {busy ? 'در حال آپلود و ذخیره…' : 'ذخیره تنظیم عکس‌ها'}
      </button>
    </div>
  );
}
