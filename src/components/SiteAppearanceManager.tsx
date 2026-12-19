import React, { useEffect, useState } from 'react';
import { SafeImage } from './SafeImage';
import { DEFAULT_SITE_APPEARANCE, useApp } from '../context/AppContext';
import { IMAGES, toFaDigits } from '../data/mockData';
import {
  apiFetch,
  apiUploadFormData,
  type ButtonThemePreset,
  type SiteAppearanceConfig,
  type SiteSettings,
  type SiteTestimonialItem,
} from '../lib/api';

interface SiteAppearanceManagerProps {
  onSaved?: (msg: string) => void;
}

const PRESET_CARDS: {
  id: ButtonThemePreset;
  title: string;
  desc: string;
  previewClass: string;
}[] = [
  {
    id: 'luxury_gold',
    title: 'طلای شامپاینی (پیشنهادی)',
    desc: 'دکمه‌های اصلی با طیف طلایی گرم و کنتراست تیره لوکس',
    previewClass: 'bg-gradient-to-l from-[#f4da88] to-[#ce9c32] text-[#161003]',
  },
  {
    id: 'modern_cobalt',
    title: 'آبی کبالت مدرن',
    desc: 'دکمه‌های رزرو با رنگ آبی یاقوتی شفاف و مدرن',
    previewClass: 'bg-gradient-to-l from-[#60a5fa] to-[#2563eb] text-white',
  },
  {
    id: 'classic_emerald',
    title: 'زمردی کلاسیک',
    desc: 'دکمه‌های اصلی با طیف سبز زمردی زنده و چشم‌نواز',
    previewClass: 'bg-gradient-to-l from-[#34d399] to-[#059669] text-[#031c12]',
  },
];

function mergeAppearance(raw?: SiteAppearanceConfig): SiteAppearanceConfig {
  const base = DEFAULT_SITE_APPEARANCE;
  if (!raw) {
    return { ...base, testimonials: base.testimonials.map((t) => ({ ...t })) };
  }
  return {
    ...base,
    ...raw,
    testimonials: Array.isArray(raw.testimonials)
      ? raw.testimonials.map((t) => ({ ...t }))
      : base.testimonials.map((t) => ({ ...t })),
  };
}

export function SiteAppearanceManager({ onSaved }: SiteAppearanceManagerProps) {
  const { siteSettings, refreshBootstrap } = useApp();
  const [draft, setDraft] = useState<SiteSettings>(() => ({
    ...siteSettings,
    appearance: mergeAppearance(siteSettings.appearance),
  }));
  const [logoUploading, setLogoUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [newTestimonial, setNewTestimonial] = useState({
    author: '',
    neighborhood: 'معالی‌آباد',
    text: '',
  });

  useEffect(() => {
    setDraft({
      ...siteSettings,
      appearance: mergeAppearance(siteSettings.appearance),
    });
  }, [siteSettings]);

  const appearance = draft.appearance ?? DEFAULT_SITE_APPEARANCE;

  const updateAppearance = <K extends keyof SiteAppearanceConfig>(
    key: K,
    value: SiteAppearanceConfig[K]
  ) => {
    setDraft((prev) => ({
      ...prev,
      appearance: {
        ...mergeAppearance(prev.appearance),
        [key]: value,
      },
    }));
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiUploadFormData<{ siteLogoUrl: string }>(
        '/api/v1/media/branding/logo',
        fd
      );
      setDraft((prev) => ({ ...prev, siteLogoUrl: res.siteLogoUrl }));
      await refreshBootstrap();
      onSaved?.('لوگوی جدید سایت با موفقیت بارگذاری و اعمال شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'بارگذاری لوگو انجام نشد.');
    } finally {
      setLogoUploading(false);
    }
  };

  const handleRemoveLogo = async () => {
    setLogoUploading(true);
    setErrorMsg(null);
    try {
      await apiFetch('/api/v1/media/branding/logo', { method: 'DELETE' });
      setDraft((prev) => ({ ...prev, siteLogoUrl: '' }));
      await refreshBootstrap();
      onSaved?.('لوگوی سفارشی حذف شد و به لوگوی پیش‌فرض بازگشت.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف لوگوی سایت ناموفق بود.');
    } finally {
      setLogoUploading(false);
    }
  };

  const handleAddTestimonial = () => {
    const author = newTestimonial.author.trim();
    const text = newTestimonial.text.trim();
    if (!author || !text) {
      setErrorMsg('نام مشتری و متن دیدگاه برای افزودن الزامی است.');
      return;
    }
    setErrorMsg(null);
    const nextItem: SiteTestimonialItem = {
      id: `t-${Date.now()}`,
      author: author.slice(0, 60),
      neighborhood: newTestimonial.neighborhood.trim().slice(0, 60) || 'شیراز',
      text: text.slice(0, 320),
    };
    updateAppearance('testimonials', [...appearance.testimonials, nextItem].slice(0, 12));
    setNewTestimonial({ author: '', neighborhood: 'معالی‌آباد', text: '' });
  };

  const handleUpdateTestimonial = (
    idx: number,
    field: keyof SiteTestimonialItem,
    val: string
  ) => {
    const next = appearance.testimonials.map((t, i) =>
      i === idx ? { ...t, [field]: val } : t
    );
    updateAppearance('testimonials', next);
  };

  const handleDeleteTestimonial = (idx: number) => {
    updateAppearance(
      'testimonials',
      appearance.testimonials.filter((_, i) => i !== idx)
    );
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiFetch('/api/v1/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          platformName: draft.platformName,
          cityLabel: draft.cityLabel,
          supportTelegram: draft.supportTelegram,
          storeBotHandle: draft.storeBotHandle,
          instagramHandle: draft.instagramHandle,
          baleHandle: draft.baleHandle,
          eitaaHandle: draft.eitaaHandle,
          rubikaHandle: draft.rubikaHandle,
          freeRegistrationActive: draft.freeRegistrationActive,
          womenSectionNotice: draft.womenSectionNotice,
          announcementText: draft.announcementText,
          showAnnouncement: draft.showAnnouncement,
          defaultCommissionRate: draft.defaultCommissionRate,
          appearance,
        }),
      });
      await refreshBootstrap();
      onSaved?.('تمام تنظیمات ظاهری، متون، لینک‌ها و تم دکمه‌ها با موفقیت ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره تنظیمات ظاهری ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiFetch('/api/v1/admin/settings/appearance', { method: 'DELETE' });
      setConfirmReset(false);
      await refreshBootstrap();
      onSaved?.('ظاهر سایت و لوگو به تنظیمات پیش‌فرض بازنشانی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'بازنشانی تنظیمات ظاهری ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  const effectiveLogo = (draft.siteLogoUrl || '').trim() || IMAGES.logo;

  return (
    <form onSubmit={handleSaveAll} className="flex flex-col gap-gutter-lg">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-pearl">
            مدیریت کامل ظاهر، لوگو، تم و لینک‌های سایت
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">
            تمامی اجزای ظاهری، لوگو، رنگ دکمه‌ها، بخش‌های صفحه اصلی، دیدگاه‌ها، فوتر و لینک ربات تلگرام از این بخش قابل ویرایش، نمایش/مخفی‌سازی یا حذف است.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="btn-cta-gold min-h-[44px] px-6 rounded-xl font-label text-label-md inline-flex items-center justify-center shrink-0 disabled:opacity-50"
        >
          {saving ? 'در حال ذخیره...' : 'ذخیره تمام تغییرات ظاهری'}
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-error/15 border border-error/40 text-error font-body text-body-md">
          {errorMsg}
        </div>
      )}

      {/* 1. Logo & Brand Identity */}
      <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-3">
          <h2 className="font-title text-title-lg text-pearl">۱. لوگو و هویت بصری برند</h2>
          <label className="inline-flex items-center gap-2 cursor-pointer font-label text-label-sm text-pearl">
            <input
              type="checkbox"
              checked={appearance.hideSiteLogo}
              onChange={(e) => updateAppearance('hideSiteLogo', e.target.checked)}
              className="w-4 h-4 accent-[#e5c158] rounded"
            />
            <span>مخفی‌سازی تصویر لوگو در سربرگ و فوتر</span>
          </label>
        </div>

        <div className="flex flex-col md:flex-row md:items-center gap-4">
          <div className="flex items-center gap-4">
            <SafeImage
              src={effectiveLogo}
              alt="پیش‌نمایش لوگوی سایت"
              className={`w-20 h-20 rounded-2xl object-cover border border-gold-verified/50 shrink-0 ${
                appearance.hideSiteLogo ? 'opacity-35 grayscale' : ''
              }`}
            />
            <div className="flex flex-col gap-2">
              <span className="font-label text-label-sm text-on-surface-variant">
                {draft.siteLogoUrl ? 'لوگوی سفارشی فعال است' : 'در حال نمایش لوگوی پیش‌فرض'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[40px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl hover:border-gold-verified font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer">
                  <span className="material-symbols-outlined text-title-sm text-gold-verified" aria-hidden="true">
                    upload
                  </span>
                  <span>{logoUploading ? 'در حال بارگذاری...' : 'آپلود لوگوی جدید'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={logoUploading}
                    onChange={handleUploadLogo}
                    className="sr-only"
                  />
                </label>
                {draft.siteLogoUrl && (
                  <button
                    type="button"
                    disabled={logoUploading}
                    onClick={() => void handleRemoveLogo()}
                    className="min-h-[40px] px-3.5 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm hover:bg-error/25 disabled:opacity-50"
                  >
                    حذف لوگوی آپلودشده
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">نام پلتفرم</label>
            <input
              type="text"
              value={draft.platformName}
              onChange={(e) => setDraft((s) => ({ ...s, platformName: e.target.value }))}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">برچسب زیرلوگو</label>
            <input
              type="text"
              value={appearance.brandTagline}
              onChange={(e) => updateAppearance('brandTagline', e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">عنوان شهر فعالیت</label>
            <input
              type="text"
              value={draft.cityLabel}
              onChange={(e) => setDraft((s) => ({ ...s, cityLabel: e.target.value }))}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
        </div>
      </section>

      {/* 2. Button Theme Preset & Ambient Mood */}
      <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-3">
          <h2 className="font-title text-title-lg text-pearl">۲. تم رنگی دکمه‌های اصلی و فضای پس‌زمینه</h2>
          <label className="inline-flex items-center gap-2 cursor-pointer font-label text-label-sm text-pearl">
            <input
              type="checkbox"
              checked={appearance.showAmbientGlow}
              onChange={(e) => updateAppearance('showAmbientGlow', e.target.checked)}
              className="w-4 h-4 accent-[#e5c158] rounded"
            />
            <span>نمایش هاله نوری ظریف پس‌زمینه</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {PRESET_CARDS.map((preset) => {
            const active = appearance.buttonThemePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => updateAppearance('buttonThemePreset', preset.id)}
                className={`p-4 rounded-xl border text-right flex flex-col gap-3 transition-all ${
                  active
                    ? 'bg-surface-container-high border-gold-verified shadow-lg'
                    : 'bg-surface-container-low border-outline-variant hover:border-outline'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-title text-title-md text-pearl">{preset.title}</span>
                  {active && (
                    <span className="font-label text-label-sm text-gold-verified">فعال</span>
                  )}
                </div>
                <p className="font-body text-body-sm text-on-surface-variant">{preset.desc}</p>
                <span
                  className={`inline-flex items-center justify-center min-h-[36px] px-4 rounded-lg font-label text-label-sm ${preset.previewClass}`}
                >
                  نمونه دکمه رزرو نوبت
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Announcement Banner & General Rules */}
      <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-3">
          <h2 className="font-title text-title-lg text-pearl">۳. بنر اطلاعیه و وضعیت ثبت‌نام</h2>
          <label className="inline-flex items-center gap-2 cursor-pointer font-label text-label-sm text-pearl">
            <input
              type="checkbox"
              checked={draft.showAnnouncement}
              onChange={(e) => setDraft((s) => ({ ...s, showAnnouncement: e.target.checked }))}
              className="w-4 h-4 accent-[#e5c158] rounded"
            />
            <span>نمایش بنر اطلاعیه در بالای صفحات سایت</span>
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={draft.announcementText}
            onChange={(e) => setDraft((s) => ({ ...s, announcementText: e.target.value }))}
            placeholder="متن بنر اطلاعیه بالای سایت..."
            className="flex-1 min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
          />
          <button
            type="button"
            onClick={() =>
              setDraft((s) => ({ ...s, announcementText: '', showAnnouncement: false }))
            }
            className="min-h-[42px] px-4 rounded-xl bg-surface-container-low border border-outline-variant text-error font-label text-label-sm shrink-0"
          >
            پاک کردن و بستن بنر
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">پیام بخش آرایشگاه‌های زنانه</label>
            <input
              type="text"
              value={draft.womenSectionNotice}
              onChange={(e) => setDraft((s) => ({ ...s, womenSectionNotice: e.target.value }))}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">درصد کمیسیون پیش‌فرض فروشگاه (۰ تا ۵۰)</label>
            <input
              type="number"
              min={0}
              max={50}
              value={draft.defaultCommissionRate}
              onChange={(e) =>
                setDraft((s) => ({
                  ...s,
                  defaultCommissionRate: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                }))
              }
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* 4. Homepage Hero & Section Visibility */}
      <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
        <h2 className="font-title text-title-lg text-pearl border-b border-outline-variant pb-3">
          ۴. متون و نمایش بخش‌های صفحه اصلی
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">متن کوتاه بالای تیتر اصلی</label>
            <input
              type="text"
              value={appearance.heroEyebrow}
              onChange={(e) => updateAppearance('heroEyebrow', e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">تیتر بزرگ صفحه اصلی</label>
            <input
              type="text"
              value={appearance.heroTitle}
              onChange={(e) => updateAppearance('heroTitle', e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1 md:col-span-2">
            <label className="text-label-sm text-on-surface-variant">توضیح زیر تیتر اصلی</label>
            <textarea
              rows={2}
              value={appearance.heroSubtitle}
              onChange={(e) => updateAppearance('heroSubtitle', e.target.value)}
              className="p-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">متن دکمه اول (رزرو)</label>
            <input
              type="text"
              value={appearance.heroPrimaryCtaLabel}
              onChange={(e) => updateAppearance('heroPrimaryCtaLabel', e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">متن دکمه دوم (سالن‌ها)</label>
            <input
              type="text"
              value={appearance.heroSecondaryCtaLabel}
              onChange={(e) => updateAppearance('heroSecondaryCtaLabel', e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
          {(
            [
              ['showHeroQuickSearch', 'نمایش باکس جست‌وجوی سریع در هیرو'],
              ['showHeroFeaturedCard', 'نمایش کارت آرایشگاه برگزیده در هیرو'],
              ['showQuickLaunchers', 'نمایش بخش دسترسی سریع خدمات'],
              ['showShowcaseTabs', 'نمایش ویترین سالن‌ها و محصولات'],
              ['showTestimonials', 'نمایش بخش دیدگاه‌های مشتریان'],
            ] as const
          ).map(([field, label]) => (
            <label
              key={field}
              className="p-3 rounded-xl bg-surface-container-low border border-outline-variant inline-flex items-center gap-2.5 cursor-pointer font-label text-label-sm text-pearl"
            >
              <input
                type="checkbox"
                checked={appearance[field]}
                onChange={(e) => updateAppearance(field, e.target.checked)}
                className="w-4 h-4 accent-[#e5c158] rounded shrink-0"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </section>

      {/* 5. Testimonials CRUD */}
      <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-3">
          <h2 className="font-title text-title-lg text-pearl">
            ۵. مدیریت دیدگاه‌های صفحه اصلی ({toFaDigits(appearance.testimonials.length)})
          </h2>
        </div>

        <div className="flex flex-col gap-3">
          {appearance.testimonials.map((item, idx) => (
            <div
              key={item.id}
              className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                <input
                  type="text"
                  value={item.author}
                  onChange={(e) => handleUpdateTestimonial(idx, 'author', e.target.value)}
                  placeholder="نام مشتری"
                  className="min-h-[38px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                />
                <input
                  type="text"
                  value={item.neighborhood}
                  onChange={(e) => handleUpdateTestimonial(idx, 'neighborhood', e.target.value)}
                  placeholder="محله"
                  className="min-h-[38px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                />
                <button
                  type="button"
                  onClick={() => handleDeleteTestimonial(idx)}
                  className="min-h-[38px] px-3 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-sm justify-self-start sm:justify-self-end"
                >
                  حذف دیدگاه
                </button>
              </div>
              <textarea
                rows={2}
                value={item.text}
                onChange={(e) => handleUpdateTestimonial(idx, 'text', e.target.value)}
                placeholder="متن نظر مشتری..."
                className="p-2.5 bg-surface-container border border-outline-variant rounded-md text-on-surface"
              />
            </div>
          ))}
        </div>

        <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-dashed border-outline flex flex-col gap-2">
          <span className="font-label text-label-md text-gold-verified">افزودن دیدگاه جدید</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newTestimonial.author}
              onChange={(e) => setNewTestimonial((s) => ({ ...s, author: e.target.value }))}
              placeholder="نام مشتری"
              className="min-h-[40px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
            />
            <input
              type="text"
              value={newTestimonial.neighborhood}
              onChange={(e) => setNewTestimonial((s) => ({ ...s, neighborhood: e.target.value }))}
              placeholder="محله (مثلاً معالی‌آباد)"
              className="min-h-[40px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newTestimonial.text}
              onChange={(e) => setNewTestimonial((s) => ({ ...s, text: e.target.value }))}
              placeholder="متن تجربه مشتری..."
              className="flex-1 min-h-[40px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
            />
            <button
              type="button"
              onClick={handleAddTestimonial}
              className="min-h-[40px] px-4 rounded-xl bg-surface-container border border-gold-verified/60 text-gold-bright font-label text-label-sm shrink-0"
            >
              افزودن به فهرست
            </button>
          </div>
        </div>
      </section>

      {/* 6. Storefront & Telegram Bot Payment + Footer & Social Channels */}
      <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
        <h2 className="font-title text-title-lg text-pearl border-b border-outline-variant pb-3">
          ۶. فروشگاه، دکمه ربات تلگرام، فوتر و شبکه‌های ارتباطی
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">عنوان بالای صفحه فروشگاه</label>
            <input
              type="text"
              value={appearance.storeHeroTitle}
              onChange={(e) => updateAppearance('storeHeroTitle', e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">متن دکمه پرداخت تلگرامی</label>
            <input
              type="text"
              value={appearance.storeTelegramPaymentLabel}
              onChange={(e) => updateAppearance('storeTelegramPaymentLabel', e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1 md:col-span-2">
            <label className="text-label-sm text-on-surface-variant">توضیح بالای صفحه فروشگاه</label>
            <input
              type="text"
              value={appearance.storeHeroSubtitle}
              onChange={(e) => updateAppearance('storeHeroSubtitle', e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">توضیح کوتاه فوتر</label>
            <input
              type="text"
              value={appearance.footerDescription}
              onChange={(e) => updateAppearance('footerDescription', e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-on-surface-variant">متن کپی‌رایت فوتر</label>
            <input
              type="text"
              value={appearance.footerCopyright}
              onChange={(e) => updateAppearance('footerCopyright', e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
          {(
            [
              {
                label: 'ربات تلگرام فروشگاه (پرداخت محصول)',
                field: 'storeBotHandle',
                showField: 'showStoreBot',
                canClear: false,
              },
              {
                label: 'تلگرام پشتیبانی',
                field: 'supportTelegram',
                showField: 'showSupportTelegram',
                canClear: true,
              },
              {
                label: 'اینستاگرام',
                field: 'instagramHandle',
                showField: 'showInstagram',
                canClear: true,
              },
              {
                label: 'پیام‌رسان بله',
                field: 'baleHandle',
                showField: 'showBale',
                canClear: true,
              },
              {
                label: 'پیام‌رسان ایتا',
                field: 'eitaaHandle',
                showField: 'showEitaa',
                canClear: true,
              },
              {
                label: 'پیام‌رسان روبیکا',
                field: 'rubikaHandle',
                showField: 'showRubika',
                canClear: true,
              },
            ] as const
          ).map((ch) => (
            <div
              key={ch.field}
              className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-pearl">{ch.label}</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-label-sm text-on-surface-variant">
                  <input
                    type="checkbox"
                    checked={appearance[ch.showField]}
                    onChange={(e) => updateAppearance(ch.showField, e.target.checked)}
                    className="w-4 h-4 accent-[#e5c158] rounded"
                  />
                  <span>نمایش</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={draft[ch.field]}
                  onChange={(e) => setDraft((s) => ({ ...s, [ch.field]: e.target.value }))}
                  placeholder="https://... یا @id"
                  className="flex-1 min-h-[38px] px-3 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface"
                />
                {ch.canClear && draft[ch.field] && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((s) => ({ ...s, [ch.field]: '' }));
                      updateAppearance(ch.showField, false);
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg bg-error/10 border border-error/30 text-error font-label text-label-sm shrink-0"
                  >
                    حذف
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom Save & Reset Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-error/40 text-error font-label text-label-sm hover:bg-error/10"
          >
            بازنشانی کامل ظاهر به پیش‌فرض
          </button>
        ) : (
          <div className="flex items-center gap-2 flex-wrap p-2 rounded-xl bg-error/10 border border-error/40">
            <span className="font-label text-label-sm text-error">
              مطمئن هستید؟ لوگو و تنظیمات ظاهری به حالت کارخانه برمی‌گردد:
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleResetDefaults()}
              className="min-h-[36px] px-3 rounded-lg bg-error text-on-error font-label text-label-sm"
            >
              تأیید بازنشانی
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="min-h-[36px] px-3 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-sm"
            >
              انصراف
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="btn-cta-gold min-h-[46px] px-7 rounded-xl font-label text-label-md inline-flex items-center justify-center disabled:opacity-50"
        >
          {saving ? 'در حال ذخیره...' : 'ذخیره و انتشار تغییرات در سایت'}
        </button>
      </div>
    </form>
  );
}
