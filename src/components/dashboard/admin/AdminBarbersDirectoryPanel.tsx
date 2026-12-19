import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatToman, toFaDigits } from '../../../data/mockData';
import { apiFetch } from '../../../lib/api';
import {
  BARBER_CATEGORIES,
  classifyBarberCategory,
  type BarberCategoryId,
} from '../../../lib/barberCategories';
import { SafeImage } from '../../SafeImage';
import { VerifiedBadge } from '../../VerifiedBadge';

export interface AdminBarberRow {
  id: string;
  salon_id: string;
  user_id: string | null;
  initial: string;
  name: string;
  experience_years: number;
  specialty: string;
  is_active: number;
  avatar_image_key: string;
  created_at: string;
  salon_slug: string;
  salon_name: string;
  salon_neighborhood: string;
  salon_gender_target: string;
  salon_is_verified: number;
  salon_is_archived: number;
  user_full_name: string | null;
  user_phone: string | null;
  user_email: string | null;
  membership_role: 'salon_owner' | 'salon_manager' | 'barber' | null;
  total_appointments: number;
  completed_appointments: number;
  revenue_total: number;
}

type GroupMode = 'salon' | 'category' | 'neighborhood' | 'flat';
type RoleFilter = 'all' | 'manager' | 'barber' | 'linked' | 'manual';
type StatusFilter = 'all' | 'active' | 'inactive';
type GenderFilter = 'all' | 'men' | 'women' | 'both';

const MEMBER_ROLE_FA: Record<string, string> = {
  salon_owner: 'مالک سالن',
  salon_manager: 'مدیر سالن',
  barber: 'آرایشگر متصل',
};

const GENDER_FA: Record<string, string> = {
  men: 'مردانه',
  women: 'زنانه',
  both: 'مشترک',
};

interface AdminBarbersDirectoryPanelProps {
  onOpenSalonDetail: (salonId: string) => void;
}

export function AdminBarbersDirectoryPanel({
  onOpenSalonDetail,
}: AdminBarbersDirectoryPanelProps) {
  const [barbers, setBarbers] = useState<AdminBarberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [searchQ, setSearchQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | BarberCategoryId>('all');
  const [groupMode, setGroupMode] = useState<GroupMode>('salon');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all');

  const loadBarbers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ barbers: AdminBarberRow[] }>('/api/v1/admin/barbers');
      setBarbers(res.barbers || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'دریافت فهرست آرایشگران ناموفق بود.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBarbers();
  }, [loadBarbers]);

  const enriched = useMemo(() => {
    return barbers.map((b) => ({
      ...b,
      category: classifyBarberCategory(b.specialty),
    }));
  }, [barbers]);

  const categoryCounts = useMemo(() => {
    const map = new Map<BarberCategoryId, number>();
    for (const b of enriched) {
      map.set(b.category.id, (map.get(b.category.id) || 0) + 1);
    }
    return map;
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return enriched.filter((b) => {
      if (categoryFilter !== 'all' && b.category.id !== categoryFilter) return false;
      if (statusFilter === 'active' && Number(b.is_active) !== 1) return false;
      if (statusFilter === 'inactive' && Number(b.is_active) === 1) return false;
      if (genderFilter !== 'all' && (b.salon_gender_target || 'men') !== genderFilter) return false;

      if (roleFilter === 'manager') {
        if (b.membership_role !== 'salon_owner' && b.membership_role !== 'salon_manager') return false;
      } else if (roleFilter === 'barber') {
        if (b.membership_role === 'salon_owner' || b.membership_role === 'salon_manager') return false;
      } else if (roleFilter === 'linked') {
        if (!b.user_id) return false;
      } else if (roleFilter === 'manual') {
        if (b.user_id) return false;
      }

      if (q) {
        const hay = [
          b.name,
          b.specialty,
          b.category.label,
          b.salon_name,
          b.salon_neighborhood,
          b.user_phone || '',
          b.user_email || '',
          b.user_full_name || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enriched, searchQ, categoryFilter, statusFilter, genderFilter, roleFilter]);

  const stats = useMemo(() => {
    const activeCount = enriched.filter((b) => Number(b.is_active) === 1).length;
    const linkedCount = enriched.filter((b) => Boolean(b.user_id)).length;
    const managersCount = enriched.filter(
      (b) => b.membership_role === 'salon_owner' || b.membership_role === 'salon_manager'
    ).length;
    const salonCount = new Set(enriched.map((b) => b.salon_id)).size;
    return {
      total: enriched.length,
      activeCount,
      linkedCount,
      managersCount,
      salonCount,
    };
  }, [enriched]);

  const groups = useMemo(() => {
    if (groupMode === 'flat') {
      return [
        {
          key: 'all',
          title: `همه آرایشگران (${toFaDigits(filtered.length)})`,
          subtitle: 'نمایش شبکه‌ای یکپارچه',
          icon: 'grid_view',
          salonId: null as string | null,
          salonVerified: false,
          salonArchived: false,
          items: filtered,
        },
      ];
    }

    const bucketMap = new Map<
      string,
      {
        key: string;
        title: string;
        subtitle: string;
        icon: string;
        salonId: string | null;
        salonVerified: boolean;
        salonArchived: boolean;
        items: typeof filtered;
      }
    >();

    for (const b of filtered) {
      let key = '';
      let title = '';
      let subtitle = '';
      let icon = 'group';
      let salonId: string | null = null;
      let salonVerified = false;
      let salonArchived = false;

      if (groupMode === 'salon') {
        key = b.salon_id;
        title = b.salon_name;
        subtitle = `${b.salon_neighborhood} · ${GENDER_FA[b.salon_gender_target] || 'مردانه'}`;
        icon = 'storefront';
        salonId = b.salon_id;
        salonVerified = Number(b.salon_is_verified) === 1;
        salonArchived = Number(b.salon_is_archived) === 1;
      } else if (groupMode === 'category') {
        key = b.category.id;
        title = b.category.label;
        subtitle = 'دسته‌بندی تخصصی آرایشگران';
        icon = b.category.icon;
      } else {
        key = b.salon_neighborhood || 'نامشخص';
        title = b.salon_neighborhood || 'نامشخص';
        subtitle = 'محله فعالیت در شیراز';
        icon = 'location_on';
      }

      if (!bucketMap.has(key)) {
        bucketMap.set(key, {
          key,
          title,
          subtitle,
          icon,
          salonId,
          salonVerified,
          salonArchived,
          items: [],
        });
      }
      bucketMap.get(key)!.items.push(b);
    }

    return Array.from(bucketMap.values()).sort((a, b) => b.items.length - a.items.length);
  }, [filtered, groupMode]);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-headline text-headline-md text-pearl">
            بانک دسته‌بندی‌شده آرایشگران و کادر سالن‌ها
          </h2>
          <p className="font-body text-body-sm text-on-surface-variant">
            مشاهده گروهی، فیلتر تخصصی و پیگیری عملکرد آرایشگران در تمام سالن‌های فعال و بایگانی
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadBarbers()}
          disabled={loading}
          className="min-h-[40px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            refresh
          </span>
          <span>بروزرسانی</span>
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-surface-container border border-outline-variant rounded-xl p-3.5">
          <span className="font-label text-[11px] text-on-surface-variant block">کل آرایشگران</span>
          <strong className="font-headline text-headline-sm text-pearl tabular-nums">
            {toFaDigits(stats.total)}
          </strong>
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-xl p-3.5">
          <span className="font-label text-[11px] text-on-surface-variant block">فعال و آماده رزرو</span>
          <strong className="font-headline text-headline-sm text-primary tabular-nums">
            {toFaDigits(stats.activeCount)}
          </strong>
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-xl p-3.5">
          <span className="font-label text-[11px] text-on-surface-variant block">متصل به حساب</span>
          <strong className="font-headline text-headline-sm text-[#32c48d] tabular-nums">
            {toFaDigits(stats.linkedCount)}
          </strong>
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-xl p-3.5">
          <span className="font-label text-[11px] text-on-surface-variant block">مالک و مدیر سالن</span>
          <strong className="font-headline text-headline-sm text-[#e5c158] tabular-nums">
            {toFaDigits(stats.managersCount)}
          </strong>
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-xl p-3.5 col-span-2 sm:col-span-1">
          <span className="font-label text-[11px] text-on-surface-variant block">سالن‌های دارای کادر</span>
          <strong className="font-headline text-headline-sm text-pearl tabular-nums">
            {toFaDigits(stats.salonCount)}
          </strong>
        </div>
      </div>

      {/* Search + Grouping + Filters */}
      <div className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-3.5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <input
            type="search"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="جست‌وجوی نام آرایشگر، تخصص، سالن، محله یا شماره تماس..."
            className="md:col-span-5 min-h-[42px] px-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-pearl"
          />
          <select
            value={groupMode}
            onChange={(e) => setGroupMode(e.target.value as GroupMode)}
            aria-label="گروه‌بندی بر اساس"
            className="md:col-span-2 min-h-[42px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-pearl"
          >
            <option value="salon">گروه‌بندی: سالن</option>
            <option value="category">گروه‌بندی: تخصص</option>
            <option value="neighborhood">گروه‌بندی: محله</option>
            <option value="flat">نمایش شبکه‌ای</option>
          </select>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            aria-label="فیلتر نقش"
            className="md:col-span-2 min-h-[42px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-pearl"
          >
            <option value="all">همه نقش‌ها</option>
            <option value="manager">مالک و مدیر سالن</option>
            <option value="barber">آرایشگران کادر</option>
            <option value="linked">متصل به حساب</option>
            <option value="manual">پروفایل دستی</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="فیلتر وضعیت"
            className="md:col-span-1 min-h-[42px] px-2 rounded-xl bg-surface-container-low border border-outline-variant text-pearl"
          >
            <option value="all">همه</option>
            <option value="active">فعال</option>
            <option value="inactive">غیرفعال</option>
          </select>
          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as GenderFilter)}
            aria-label="فیلتر بخش"
            className="md:col-span-2 min-h-[42px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-pearl"
          >
            <option value="all">همه بخش‌ها</option>
            <option value="men">مردانه</option>
            <option value="women">زنانه</option>
            <option value="both">مردانه و زنانه</option>
          </select>
        </div>

        {/* Specialty category chips */}
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-outline-variant/60">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[34px] px-3 rounded-full font-label text-[11px] border transition-colors ${
              categoryFilter === 'all'
                ? 'bg-primary text-on-primary border-primary'
                : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
            }`}
          >
            همه دسته‌ها ({toFaDigits(stats.total)})
          </button>
          {BARBER_CATEGORIES.map((cat) => {
            const count = categoryCounts.get(cat.id) || 0;
            if (count === 0 && categoryFilter !== cat.id) return null;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`min-h-[34px] px-3 rounded-full font-label text-[11px] border inline-flex items-center gap-1 transition-colors ${
                  categoryFilter === cat.id
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  {cat.icon}
                </span>
                <span>{cat.label}</span>
                <span className="opacity-80 tabular-nums">({toFaDigits(count)})</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-error/15 border border-error/40 text-error font-body text-body-sm">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-36 rounded-2xl bg-surface-container animate-pulse border border-outline-variant" />
          ))}
        </div>
      ) : groups.length === 0 || filtered.length === 0 ? (
        <div className="bg-surface-container border border-outline-variant rounded-2xl p-10 text-center text-on-surface-variant font-body text-body-md">
          آرایشگری مطابق جست‌وجو یا فیلترهای انتخاب‌شده یافت نشد.
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((grp) => (
            <div
              key={grp.key}
              className="bg-surface-container border border-outline-variant rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-outline-variant/70">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-primary/15 border border-primary/35 text-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      {grp.icon}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-title text-title-md text-pearl truncate">{grp.title}</h3>
                      {grp.salonVerified && <VerifiedBadge compact />}
                      {grp.salonArchived && (
                        <span className="font-label text-[11px] text-[#f4b860]">· بایگانی‌شده</span>
                      )}
                    </div>
                    <p className="font-label text-[11px] text-on-surface-variant">
                      {grp.subtitle} · {toFaDigits(grp.items.length)} آرایشگر
                    </p>
                  </div>
                </div>
                {grp.salonId && (
                  <button
                    type="button"
                    onClick={() => onOpenSalonDetail(grp.salonId!)}
                    className="min-h-[36px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors self-start sm:self-auto shrink-0"
                  >
                    پرونده سالن
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {grp.items.map((b) => {
                  const isActive = Number(b.is_active) === 1;
                  const roleLabel = b.membership_role
                    ? MEMBER_ROLE_FA[b.membership_role] || 'آرایشگر متصل'
                    : b.user_id
                      ? 'متصل به حساب'
                      : 'پروفایل دستی';
                  return (
                    <article
                      key={b.id}
                      className={`rounded-xl bg-surface-container-low border p-3.5 flex flex-col gap-3 ${
                        isActive ? 'border-outline-variant' : 'border-[#f4b860]/35 opacity-80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {b.avatar_image_key ? (
                            <SafeImage
                              src={b.avatar_image_key}
                              alt={b.name}
                              className="w-11 h-11 rounded-full object-cover border border-primary/35 shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-full bg-primary/15 text-primary flex items-center justify-center font-title shrink-0">
                              {b.initial || b.name.charAt(0) || 'آ'}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h4 className="font-title text-label-lg text-pearl truncate">{b.name}</h4>
                            <p className="font-label text-[11px] text-on-surface-variant truncate">
                              {b.specialty || 'خدمات آرایشگری'} · {toFaDigits(b.experience_years)} سال
                            </p>
                          </div>
                        </div>
                        <span
                          className={`font-label text-[11px] px-2 py-0.5 rounded-full shrink-0 ${
                            isActive
                              ? 'bg-[#32c48d]/15 text-[#32c48d]'
                              : 'bg-[#f4b860]/15 text-[#f4b860]'
                          }`}
                        >
                          {isActive ? 'فعال' : 'غیرفعال'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-label">
                        <span className="px-2 py-0.5 rounded-lg bg-surface-container border border-outline-variant text-primary inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                            {b.category.icon}
                          </span>
                          {b.category.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-surface-container border border-outline-variant text-[#e5c158]">
                          {roleLabel}
                        </span>
                        {groupMode !== 'salon' && (
                          <button
                            type="button"
                            onClick={() => onOpenSalonDetail(b.salon_id)}
                            className="px-2 py-0.5 rounded-lg bg-surface-container border border-outline-variant text-pearl hover:border-primary"
                          >
                            {b.salon_name}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-center rounded-lg bg-surface-container/70 border border-outline-variant/60 p-2 text-[11px]">
                        <div>
                          <span className="text-on-surface-variant block">کل نوبت</span>
                          <strong className="text-pearl tabular-nums">
                            {toFaDigits(b.total_appointments || 0)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-on-surface-variant block">تکمیل‌شده</span>
                          <strong className="text-[#32c48d] tabular-nums">
                            {toFaDigits(b.completed_appointments || 0)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-on-surface-variant block">درآمد</span>
                          <strong className="text-primary tabular-nums truncate block">
                            {b.revenue_total > 0 ? formatToman(b.revenue_total) : '۰'}
                          </strong>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-variant">
                        {b.user_phone ? (
                          <a
                            href={`tel:${b.user_phone}`}
                            dir="ltr"
                            className="text-pearl hover:text-primary tabular-nums"
                          >
                            {b.user_phone}
                          </a>
                        ) : (
                          <span>بدون شماره متصل</span>
                        )}
                        <span className="truncate">{b.salon_neighborhood}</span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
