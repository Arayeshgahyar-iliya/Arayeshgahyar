import { formatToman, toFaDigits } from '../../../data/mockData';
import { ADMIN_ROLE_PRESETS, type AdminRolePreset } from '../../../lib/adminRoles';
import { type OwnerDashboardPayload } from '../../../lib/api';
import { PORTAL_ROUTES } from '../../../lib/routes';
import { ROLE_LABELS_FA, SALON_STATUS_FA, APPT_STATUS_FA } from './shared';
import { Link } from 'react-router-dom';

interface OwnerOverviewSectionProps {
  navigate: import('react-router').NavigateFunction;
  data: NonNullable<OwnerDashboardPayload | null>;
  loadDashboard: () => Promise<void>;
  openCreateModalWithPreset: (presetId?: AdminRolePreset['id']) => void;
  handleToggleFlag: (key: string, currentEnabled: boolean) => Promise<void>;
  totalUsers: number;
  womenSectionEnabled: boolean;
}

export function OwnerOverviewSection({
  navigate,
  data,
  loadDashboard,
  openCreateModalWithPreset,
  handleToggleFlag,
  totalUsers,
  womenSectionEnabled,
}: OwnerOverviewSectionProps) {
  return (
    <section className="flex flex-col gap-gutter-md">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-pearl">
            وضعیت سلامت سیستم و مدیریت کلی
          </h1>
          <p className="font-body text-body-md text-on-surface-variant mt-0.5">
            گزارش لحظه‌ای وضعیت سرور، فروش، مدیران و تنظیمات اصلی سایت
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openCreateModalWithPreset('store_manager')}
            className="min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm inline-flex items-center"
          >
            افزودن مدیر جدید
          </button>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="min-h-[40px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary inline-flex items-center"
          >
            به‌روزرسانی
          </button>
        </div>
      </div>

      {/* Health Status Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'دیتابیس اصلی', ok: data.health.dbOk },
          {
            label: `ذخیره مدارک (${data.health.storageProvider === 'r2' ? 'ابری' : 'داخلی'})`,
            ok: data.health.storageReady ?? (data.health.dbOk || data.health.r2Bound),
          },
          { label: 'حافظه سریع', ok: data.health.kvBound },
          {
            label: `محیط: ${data.health.environment === 'production' ? 'اصلی' : data.health.environment}`,
            ok: true,
          },
        ].map((h) => (
          <div
            key={h.label}
            className="bg-surface-container border border-outline-variant rounded-xl p-3.5 flex items-center justify-between gap-2"
          >
            <span className="font-label text-label-sm text-pearl">{h.label}</span>
            <span className={`font-label text-label-sm ${h.ok ? 'text-primary' : 'text-error'}`}>
              {h.ok ? 'متصل' : 'غیرمتصل'}
            </span>
          </div>
        ))}
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">کل کاربران فعال</span>
          <p className="font-display text-headline-md text-pearl tabular-nums">
            {toFaDigits(totalUsers)}
          </p>
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">مدیران ثبت‌شده</span>
          <p className="font-display text-headline-md text-primary tabular-nums">
            {toFaDigits(data.admins.length)}
          </p>
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">فروش کل سفارش‌ها</span>
          <p className="font-title text-title-lg text-pearl tabular-nums">
            {formatToman(Number(data.stats.orders?.gross ?? 0))}
          </p>
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">سهم خالص سایت</span>
          <p className="font-title text-title-lg text-primary tabular-nums">
            {formatToman(Number(data.stats.orders?.net_platform ?? 0))}
          </p>
        </div>
      </div>

      {/* Quick Section Presets for Adding Managers */}
      <div className="bg-surface-container border border-outline-variant rounded-2xl p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="font-title text-title-md text-pearl">
              انتصاب سریع مدیر برای بخش‌های مختلف
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              روی هر بخش بزنید تا فرم ساخت مدیر با مجوزهای همان بخش باز شود؛ سپس می‌توانید مجوزها را کم یا زیاد کنید.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(`${PORTAL_ROUTES.owner}/admins`)}
            className="font-label text-label-sm text-primary hover:underline"
          >
            مشاهده همه مدیران
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {ADMIN_ROLE_PRESETS.filter((p) => p.id !== 'custom' && p.id !== 'executive_manager').map(
            (preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => openCreateModalWithPreset(preset.id)}
                className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant hover:border-primary text-right flex flex-col gap-1.5 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-pearl">
                    {preset.shortLabel}
                  </span>
                  <span className="font-label text-label-sm text-primary">+ ایجاد</span>
                </div>
                <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                  {toFaDigits(preset.permissions.length)} مجوز پیش‌فرض
                </span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Quick Gender Section Control */}
      <div className="bg-surface-container border border-primary/35 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-title text-title-md text-pearl">
              کنترل نمایش بخش آرایشگاه‌های زنانه
            </h2>
            <span className="font-label text-label-sm text-primary">
              · {womenSectionEnabled ? 'فعال' : 'فقط نسخه مردانه فعال است'}
            </span>
          </div>
          <p className="font-body text-body-md text-on-surface-variant">
            {womenSectionEnabled
              ? 'هم‌اکنون هر دو بخش آرایشگاه‌های مردانه و زنانه در فهرست سالن‌ها، نوبت‌دهی و فرم ثبت همکاری فعال هستند.'
              : 'در حال حاضر بخش آرایشگاه‌های زنانه غیرفعال است و کاربران فقط آرایشگاه‌های مردانه را می‌بینند.'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => void handleToggleFlag('women_section', womenSectionEnabled)}
            className={`min-h-[44px] px-5 rounded-xl font-label text-label-md inline-flex items-center whitespace-nowrap transition-colors ${
              womenSectionEnabled
                ? 'bg-surface-container-low border border-error/50 text-error hover:bg-error/10'
                : 'bg-primary text-on-primary shadow-[0_6px_18px_rgba(25,230,230,0.2)]'
            }`}
          >
            {womenSectionEnabled
              ? 'غیرفعال‌سازی بخش زنانه'
              : 'فعال‌سازی بخش زنانه'}
          </button>
          <button
            type="button"
            onClick={() => navigate(`${PORTAL_ROUTES.owner}/pages`)}
            className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary whitespace-nowrap"
          >
            مدیریت وضعیت صفحات
          </button>
          <Link
            to={`${PORTAL_ROUTES.admin}/salons`}
            className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm inline-flex items-center hover:border-primary transition-colors whitespace-nowrap"
          >
            افزودن سالن روی نقشه
          </Link>
          <Link
            to={`${PORTAL_ROUTES.admin}/salons?open=neighborhoods`}
            className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm inline-flex items-center hover:border-primary transition-colors whitespace-nowrap"
          >
            مدیریت محله‌های شیراز
          </Link>
        </div>
      </div>

      {/* Role / Status breakdowns & Top Salons + Revenue Trend */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-2">
          <h2 className="font-title text-title-md text-pearl">کاربران به تفکیک نقش</h2>
          {data.stats.usersByRole.map((r) => (
            <div key={r.role} className="flex justify-between text-label-md">
              <span className="text-on-surface-variant">
                {ROLE_LABELS_FA[r.role] || r.role}
              </span>
              <span className="text-primary tabular-nums">{toFaDigits(r.cnt)}</span>
            </div>
          ))}
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-2">
          <h2 className="font-title text-title-md text-pearl">وضعیت آرایشگاه‌ها</h2>
          {data.stats.salonsByStatus.map((s) => (
            <div key={s.status} className="flex justify-between text-label-md">
              <span className="text-on-surface-variant">
                {SALON_STATUS_FA[s.status] || s.status}
              </span>
              <span className="text-primary tabular-nums">{toFaDigits(s.cnt)}</span>
            </div>
          ))}
          {(data.stats.archivedSalonsCount ?? 0) > 0 && (
            <div className="flex justify-between text-label-md pt-1 border-t border-outline-variant/60">
              <span className="text-on-surface-variant">بایگانی‌شده</span>
              <span className="text-[#F4B860] tabular-nums">
                {toFaDigits(data.stats.archivedSalonsCount ?? 0)}
              </span>
            </div>
          )}
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-2">
          <h2 className="font-title text-title-md text-pearl">وضعیت نوبت‌ها</h2>
          {data.stats.appointmentsByStatus.map((a) => (
            <div key={a.status} className="flex justify-between text-label-md">
              <span className="text-on-surface-variant">
                {APPT_STATUS_FA[a.status] || a.status}
              </span>
              <span className="text-primary tabular-nums">{toFaDigits(a.cnt)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Top Salons & Revenue Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-title-md text-pearl">پرمراجعه‌ترین آرایشگاه‌ها</h2>
            <button
              type="button"
              onClick={() => navigate(`${PORTAL_ROUTES.owner}/supervision`)}
              className="font-label text-label-sm text-primary hover:underline"
            >
              مشاهده همه
            </button>
          </div>
          {!data.topSalons?.length ? (
            <p className="text-body-sm text-on-surface-variant">اطلاعاتی ثبت نشده است.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {data.topSalons.slice(0, 5).map((s) => (
                <div
                  key={s.id}
                  className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/60 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-label text-label-md text-pearl truncate">
                      {s.name} {s.is_archived === 1 ? '· بایگانی‌شده' : ''}
                    </p>
                    <p className="font-label text-label-sm text-on-surface-variant">
                      {s.neighborhood} · امتیاز {toFaDigits(s.rating)}
                    </p>
                  </div>
                  <span className="font-label text-label-sm text-primary tabular-nums shrink-0">
                    {toFaDigits(s.appointment_count)} نوبت
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-pearl">روند فروش روزانه</h2>
          {!data.revenueTrend?.length ? (
            <p className="text-body-sm text-on-surface-variant">هنوز سفارشی برای نمایش روند فروش ثبت نشده است.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {(() => {
                const maxGross = Math.max(
                  1,
                  ...data.revenueTrend.map((d) => Number(d.gross || 0))
                );
                return data.revenueTrend.slice(0, 6).map((row) => {
                  const pct = Math.max(6, Math.round((Number(row.gross || 0) / maxGross) * 100));
                  return (
                    <div key={row.day} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-label-sm tabular-nums">
                        <span className="text-on-surface-variant" dir="ltr">
                          {row.day}
                        </span>
                        <span className="text-pearl">
                          {toFaDigits(row.order_count)} سفارش · {formatToman(row.gross)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-container-low overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
