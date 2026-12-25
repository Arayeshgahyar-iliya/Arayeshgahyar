import React, { useEffect, useState } from 'react';
import { SafeImage } from './SafeImage';
import { StatusAlert } from './StatusAlert';
import { DEFAULT_SITE_APPEARANCE, useApp } from '../context/AppContext';
import { IMAGES, toFaDigits } from '../data/mockData';
import {
  apiFetch,
  apiUploadFormData,
  type ButtonThemePreset,
  type SiteAppearanceConfig,
  type SiteSettings,
  type SiteTestimonialItem,
  type ThemeColorSet,
} from '../lib/api';
import {
  THEME_COLOR_FIELDS,
  contrastRatio,
  mergeThemeColors,
  mixColors,
  normalizeHexColor,
  readableOn,
  type ThemeColorField,
} from '../lib/themeColors';
import { glowStyle } from '../lib/glow';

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
    return {
      ...base,
      themeColors: mergeThemeColors(undefined),
      testimonials: base.testimonials.map((t) => ({ ...t })),
    };
  }
  return {
    ...base,
    ...raw,
    themeColors: mergeThemeColors(raw.themeColors),
    testimonials: Array.isArray(raw.testimonials)
      ? raw.testimonials.map((t) => ({ ...t }))
      : base.testimonials.map((t) => ({ ...t })),
  };
}

const THEME_COLOR_LABELS: Record<ThemeColorField, string> = {
  primary: 'رنگ اصلی (لینک و تأکید)',
  secondary: 'رنگ فرعی (نشان و طلایی)',
  background: 'پس‌زمینه صفحه',
  card: 'کارت و پنل',
  text: 'متن',
  button: 'دکمه اصلی',
};

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="flex flex-col gap-1">
      <span className="text-label-sm text-on-surface-variant">{label}</span>
      <span className="flex items-center gap-2">
        <input
          type="color"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-11 h-11 shrink-0 rounded-lg border border-outline bg-surface-container-low cursor-pointer p-0.5"
        />
        <input
          type="text"
          dir="ltr"
          aria-label={`${label} (کد رنگ)`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const normalized = normalizeHexColor(e.target.value);
            if (normalized) onChange(normalized);
          }}
          onBlur={() => setText(value)}
          placeholder="#005a8f"
          className="flex-1 min-w-0 min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
        />
      </span>
    </label>
  );
}

function ThemePreview({ title, colors }: { title: string; colors: ThemeColorSet }) {
  const muted = mixColors(colors.text, colors.background, 0.36);
  const lowContrast =
    contrastRatio(colors.text, colors.background) < 4.5 ||
    contrastRatio(colors.text, colors.card) < 4.5 ||
    contrastRatio(colors.primary, colors.card) < 3 ||
    contrastRatio(colors.secondary, colors.card) < 3;
  return (
    <div
      className="rounded-2xl border p-3 flex flex-col gap-3"
      style={{ backgroundColor: colors.background, borderColor: mixColors(colors.card, colors.text, 0.25) }}
    >
      <div
        className="rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 border"
        style={{
          backgroundColor: colors.card,
          borderColor: colors.primary,
          color: colors.text,
        }}
      >
        <span className="font-title text-title-sm">آرایشگاه‌یار</span>
        <span className="flex items-center gap-2">
          <span className="font-label text-label-sm" style={{ color: colors.primary }}>
            آرایشگاه‌ها
          </span>
          <span
            className="px-2 py-0.5 rounded-full font-label text-label-sm border"
            style={{ color: colors.secondary, borderColor: colors.secondary }}
          >
            تأییدشده
          </span>
        </span>
      </div>
      <div
        className="rounded-xl p-3.5 flex flex-col gap-2 border"
        style={{
          backgroundColor: colors.card,
          borderColor: mixColors(colors.card, colors.text, 0.2),
          color: colors.text,
        }}
      >
        <span className="font-title text-title-md">پیش‌نمایش {title}</span>
        <span className="font-body text-body-sm" style={{ color: muted }}>
          متن توضیحی کارت و پنل با همین رنگ‌ها نمایش داده می‌شود.
        </span>
        <span className="flex flex-wrap items-center gap-2 pt-1">
          <span
            className="min-h-[40px] px-4 rounded-xl inline-flex items-center font-label text-label-sm"
            style={{ backgroundColor: colors.button, color: readableOn(colors.button) }}
          >
            رزرو نوبت
          </span>
          <span
            className="min-h-[40px] px-4 rounded-xl inline-flex items-center font-label text-label-sm border"
            style={{ color: colors.primary, borderColor: colors.primary }}
          >
            مشاهده سالن‌ها
          </span>
        </span>
      </div>
      {lowContrast && (
        <p className="font-label text-label-sm text-error">
          کنتراست این ترکیب کافی نیست و سرور آن را ذخیره نمی‌کند؛ رنگ متن یا اصلی/فرعی را پررنگ‌تر کنید.
        </p>
      )}
    </div>
  );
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

  const updateThemeColor = (
    theme: 'dark' | 'light',
    field: ThemeColorField,
    value: string
  ) => {
    const normalized = normalizeHexColor(value);
    if (!normalized) return;
    setDraft((prev) => {
      const current = mergeAppearance(prev.appearance);
      return {
        ...prev,
        appearance: {
          ...current,
          themeColors: {
            ...current.themeColors,
            [theme]: { ...current.themeColors[theme], [field]: normalized },
          },
        },
      };
    });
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
        <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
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
                className={`p-4 rounded-xl border text-right flex flex-col gap-3 transition-colors ${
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
        <div className="rounded-2xl border border-outline-variant bg-surface-container-low p-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-title text-title-md text-pearl">نور محو بالای صفحه</h3>
              <p className="text-body-sm text-on-surface-variant">فقط مالک؛ رنگ، شدت و اندازه با پیش‌نمایش زنده در هر دو تم. با ذخیره فوری روی سایت اعمال می‌شود.</p>
            </div>
            <button type="button" className="min-h-[44px] px-4 rounded-xl border border-outline"
              onClick={() => { updateAppearance('glowColor', '#e5c158'); updateAppearance('glowIntensity', 55); updateAppearance('glowSize', 520); updateAppearance('showAmbientGlow', true); }}>
              برگشت به پیش‌فرض
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="flex flex-col gap-2 text-label-sm">رنگ نور
              <span className="flex items-center gap-2">
                <input type="color" value={appearance.glowColor} onChange={(e) => updateAppearance('glowColor', e.target.value)} className="w-14 h-11 rounded-lg bg-transparent cursor-pointer" />
                <input dir="ltr" value={appearance.glowColor} onChange={(e) => updateAppearance('glowColor', e.target.value)} className="min-h-[44px] flex-1 px-3 rounded-xl bg-surface-container border border-outline-variant" />
              </span>
            </label>
            <label className="flex flex-col gap-2 text-label-sm">شدت نور: {toFaDigits(appearance.glowIntensity)}٪
              <input type="range" min={0} max={100} value={appearance.glowIntensity} onChange={(e) => updateAppearance('glowIntensity', Number(e.target.value))} className="min-h-[44px] accent-[#e5c158]" />
            </label>
            <label className="flex flex-col gap-2 text-label-sm">اندازه نور: {toFaDigits(appearance.glowSize)} پیکسل
              <input type="range" min={240} max={900} step={20} value={appearance.glowSize} onChange={(e) => updateAppearance('glowSize', Number(e.target.value))} className="min-h-[44px] accent-[#e5c158]" />
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {([['#06090e','#eef4f6','پیش‌نمایش تم تیره'],['#dfe9f3','#10222f','پیش‌نمایش تم روشن']] as const).map(([bg,fg,label]) => (
              <div key={label} className="relative overflow-hidden rounded-2xl border border-outline-variant h-40" style={{ background: bg, color: fg }}>
                {appearance.showAmbientGlow && <div aria-hidden="true" className="absolute inset-x-0 top-0" style={glowStyle(appearance.glowColor, appearance.glowIntensity, appearance.glowSize)} />}
                <div className="relative p-4"><b>آرایشگاه‌یار</b><p className="text-sm opacity-75 mt-1">{label}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>


      {/* 3. Light & dark theme colors (owner only) */}
      <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-3">
          <div>
            <h2 className="font-title text-title-lg text-pearl">۳. رنگ‌های تم روشن و تیره</h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              فقط مالک می‌تواند این رنگ‌ها را عوض کند؛ مدیر کل و مدیران دیگر دسترسی ندارند. با ذخیره، بلافاصله روی کل سایت اعمال می‌شود.
            </p>
          </div>
          <button
            type="button"
            onClick={() => updateAppearance('themeColors', mergeThemeColors(undefined))}
            className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm shrink-0"
          >
            برگشت رنگ‌ها به پیش‌فرض
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {(
            [
              ['light', 'تم روشن'],
              ['dark', 'تم تیره'],
            ] as const
          ).map(([theme, title]) => (
            <div key={theme} className="flex flex-col gap-3">
              <h3 className="font-title text-title-md text-pearl">{title}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {THEME_COLOR_FIELDS.map((field) => (
                  <ColorField
                    key={field}
                    label={THEME_COLOR_LABELS[field]}
                    value={appearance.themeColors[theme][field]}
                    onChange={(value) => updateThemeColor(theme, field, value)}
                  />
                ))}
              </div>
              <ThemePreview title={title} colors={appearance.themeColors[theme]} />
            </div>
          ))}
        </div>
        <p className="font-body text-body-sm text-on-surface-variant">
          پیش‌فرض تم روشن آبی‌خاکستری با آبی و فیروزه‌ای و طلایی برند است و تم تیره همان ظاهر فعلی سایت را نگه می‌دارد. برای اعمال برگشت به پیش‌فرض، بعد از زدن دکمه بالا ذخیره کنید.
        </p>
      </section>

      {/* 4. Announcement Banner & General Rules */}
      <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-3">
          <h2 className="font-title text-title-lg text-pearl">۴. بنر اطلاعیه و وضعیت ثبت‌نام</h2>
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

        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-2 text-label-sm">رنگ بند بالای سایت
            <span className="flex items-center gap-2 flex-wrap">
              <input type="color" value={appearance.announcementBarColor || '#e5c158'} onChange={(e) => updateAppearance('announcementBarColor', e.target.value)} className="w-14 h-11 rounded-lg bg-transparent cursor-pointer shrink-0" aria-label="انتخاب رنگ بند بالای سایت" />
              <input dir="ltr" value={appearance.announcementBarColor || '#e5c158'} onChange={(e) => updateAppearance('announcementBarColor', e.target.value)} className="min-h-[44px] flex-1 min-w-[120px] px-3 rounded-xl bg-surface-container-low border border-outline-variant" aria-label="کد رنگ بند بالای سایت" />
              <button type="button" className="min-h-[44px] px-4 rounded-xl border border-outline shrink-0" onClick={() => updateAppearance('announcementBarColor', '#e5c158')}>برگشت به پیش‌فرض</button>
            </span>
          </label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="رنگ‌های آماده بند بالای سایت">
            {[
              { name: 'طلایی لوکس', color: '#e5c158' },
              { name: 'فیروزه‌ای سایت', color: '#19e6e6' },
              { name: 'آبی یاقوتی', color: '#0e5aa8' },
              { name: 'آبی عمیق شب', color: '#0b2a52' },
              { name: 'بنفش سلطنتی', color: '#6d28d9' },
              { name: 'سبز زمردی', color: '#047857' },
              { name: 'رز شیک', color: '#be185d' },
              { name: 'مشکی طلایی', color: '#17130a' },
            ].map((preset) => {
              const selected = (appearance.announcementBarColor || '#e5c158').toLowerCase() === preset.color;
              return (
                <button
                  key={preset.color}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => updateAppearance('announcementBarColor', preset.color)}
                  className={`btn-press min-h-[44px] px-2.5 rounded-full border-2 font-label text-label-sm inline-flex items-center gap-1.5 ${selected ? 'border-primary bg-primary/12 text-pearl' : 'border-outline-variant bg-surface-container-low text-pearl hover:border-primary'}`}
                >
                  <span aria-hidden="true" className="w-5 h-5 rounded-full border border-black/20 shrink-0" style={{ background: `linear-gradient(135deg, ${preset.color}, color-mix(in srgb, ${preset.color} 55%, #000))` }} />
                  {preset.name}
                  {selected && <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">check</span>}
                </button>
              );
            })}
          </div>
          <div aria-hidden="true" className="min-h-[40px] rounded-xl flex items-center justify-center px-3 text-center font-label text-label-sm" style={{ background: `linear-gradient(90deg, color-mix(in srgb, ${appearance.announcementBarColor || '#e5c158'} 55%, #000), ${appearance.announcementBarColor || '#e5c158'} 45%, color-mix(in srgb, ${appearance.announcementBarColor || '#e5c158'} 70%, #fff))`, color: readableOn(appearance.announcementBarColor || '#e5c158') }}>
            {draft.announcementText || 'پیش‌نمایش بند بالای سایت'}
          </div>
          <p className="text-body-sm text-on-surface-variant">رنگ متن بند خودکار خوانا می‌شود و با ذخیره روی موبایل و دسکتاپ اعمال می‌شود.</p>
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
          ۵. متون و نمایش بخش‌های صفحه اصلی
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
            ۶. مدیریت دیدگاه‌های صفحه اصلی ({toFaDigits(appearance.testimonials.length)})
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
          ۷. فروشگاه، دکمه ربات تلگرام، فوتر و شبکه‌های ارتباطی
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
              می‌خواهید ظاهر سایت را به پیش‌فرض برگردانید؟ لوگو و تنظیمات ظاهری فعلی حذف می‌شود:
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleResetDefaults()}
              className="min-h-[44px] px-3 rounded-lg bg-error text-on-error font-label text-label-sm"
            >
              برگرداندن ظاهر به پیش‌فرض
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="min-h-[44px] px-3 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-sm"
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
