import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StatusAlert } from '../../StatusAlert';
import { EmptyState, LoadingState, SectionHeading } from '../../ui';
import { useApp } from '../../../context/AppContext';
import { formatToman, toFaDigits } from '../../../data/mockData';
import { apiFetch, formatJalaliDateTime } from '../../../lib/api';

/**
 * Discount codes for occasion campaigns (Yalda, Nowruz, Black Friday, ...).
 * The server is the source of truth for status and money: this panel only
 * sends the form and renders what the API returns. Amounts are Toman.
 */

type DiscountKind = 'percent' | 'fixed';
type DiscountStatus = 'active' | 'scheduled' | 'expired' | 'exhausted' | 'inactive' | 'archived';
type DiscountFilter = 'all' | 'active' | 'expired' | 'exhausted' | 'inactive';
type DiscountScope = 'all' | 'category' | 'product';

interface DiscountCodeRow {
  id: string;
  code: string;
  kind: DiscountKind;
  value: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  startsAt: string | null;
  endsAt: string | null;
  maxUses: number | null;
  maxUsesPerUser: number | null;
  usedCount: number;
  isActive: boolean;
  category: string | null;
  productId: string | null;
  productName: string | null;
  occasion: string;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  status: DiscountStatus;
  redemptionCount: number;
  totalDiscountGiven: number;
}

const STATUS_META: Record<DiscountStatus, { label: string; badgeClass: string }> = {
  active: { label: 'فعال', badgeClass: 'ay-badge-success' },
  scheduled: { label: 'زمان‌بندی‌شده', badgeClass: 'ay-badge-primary' },
  expired: { label: 'منقضی', badgeClass: 'ay-badge-error' },
  exhausted: { label: 'تمام‌شده', badgeClass: 'ay-badge-warning' },
  inactive: { label: 'غیرفعال', badgeClass: 'ay-badge-neutral' },
  archived: { label: 'بایگانی', badgeClass: 'ay-badge-neutral' },
};

const FILTERS: { id: DiscountFilter; label: string }[] = [
  { id: 'all', label: 'همه کدها' },
  { id: 'active', label: 'فعال' },
  { id: 'expired', label: 'منقضی' },
  { id: 'exhausted', label: 'تمام‌شده' },
  { id: 'inactive', label: 'غیرفعال' },
];

interface DiscountFormState {
  code: string;
  kind: DiscountKind;
  value: string;
  maxDiscountAmount: string;
  minOrderAmount: string;
  startsAt: string;
  endsAt: string;
  maxUses: string;
  maxUsesPerUser: string;
  isActive: boolean;
  scope: DiscountScope;
  category: string;
  productId: string;
  occasion: string;
}

const EMPTY_FORM: DiscountFormState = {
  code: '',
  kind: 'percent',
  value: '',
  maxDiscountAmount: '',
  minOrderAmount: '',
  startsAt: '',
  endsAt: '',
  maxUses: '',
  maxUsesPerUser: '',
  isActive: true,
  scope: 'all',
  category: '',
  productId: '',
  occasion: '',
};

/** Accepts Persian/Arabic digits and thousand separators from the keyboard. */
function parseFaNumber(raw: string): number | null {
  const normalized = raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[,٬\s]/g, '');
  if (!normalized) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : Number.NaN;
}

function toDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isoToDateTimeLocal(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : toDateTimeLocalValue(date);
}

function persianYearOf(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric' })
      .format(date)
      .replace(/\D/g, '');
  } catch {
    return String(date.getFullYear());
  }
}

interface OccasionTemplate {
  id: string;
  label: string;
  build: (now: Date) => Partial<DiscountFormState>;
}

/** Next occurrence of a month/day window; dates stay editable in the form. */
function nextWindow(
  now: Date,
  startMonth: number,
  startDay: number,
  endMonth: number,
  endDay: number
): { startsAt: string; endsAt: string; startDate: Date } {
  let year = now.getFullYear();
  let start = new Date(year, startMonth, startDay, 0, 0);
  let end = new Date(endMonth < startMonth ? year + 1 : year, endMonth, endDay, 23, 59);
  if (end.getTime() < now.getTime()) {
    year += 1;
    start = new Date(year, startMonth, startDay, 0, 0);
    end = new Date(endMonth < startMonth ? year + 1 : year, endMonth, endDay, 23, 59);
  }
  return { startsAt: toDateTimeLocalValue(start), endsAt: toDateTimeLocalValue(end), startDate: start };
}

const OCCASION_TEMPLATES: OccasionTemplate[] = [
  {
    id: 'yalda',
    label: 'جشنواره یلدا',
    build: (now) => {
      const win = nextWindow(now, 11, 20, 11, 22);
      return {
        code: `YALDA${persianYearOf(win.startDate)}`,
        kind: 'percent',
        value: '20',
        occasion: 'جشنواره شب یلدا',
        startsAt: win.startsAt,
        endsAt: win.endsAt,
      };
    },
  },
  {
    id: 'nowruz',
    label: 'جشنواره نوروز',
    build: (now) => {
      const win = nextWindow(now, 2, 15, 3, 2);
      return {
        code: `NOWRUZ${persianYearOf(win.startDate)}`,
        kind: 'percent',
        value: '15',
        occasion: 'جشنواره نوروز',
        startsAt: win.startsAt,
        endsAt: win.endsAt,
      };
    },
  },
  {
    id: 'black-friday',
    label: 'جمعه سیاه',
    build: (now) => {
      // Last Friday of November, Thursday 00:00 to Saturday 23:59.
      const lastFriday = (year: number) => {
        const date = new Date(year, 10, 30);
        while (date.getDay() !== 5) date.setDate(date.getDate() - 1);
        return date;
      };
      let friday = lastFriday(now.getFullYear());
      if (new Date(friday.getFullYear(), friday.getMonth(), friday.getDate() + 1, 23, 59).getTime() < now.getTime()) {
        friday = lastFriday(now.getFullYear() + 1);
      }
      const start = new Date(friday.getFullYear(), friday.getMonth(), friday.getDate() - 1, 0, 0);
      const end = new Date(friday.getFullYear(), friday.getMonth(), friday.getDate() + 1, 23, 59);
      return {
        code: `BLACKFRIDAY${persianYearOf(friday)}`,
        kind: 'percent',
        value: '30',
        occasion: 'جمعه سیاه',
        startsAt: toDateTimeLocalValue(start),
        endsAt: toDateTimeLocalValue(end),
      };
    },
  },
  {
    id: 'festival',
    label: 'جشنواره یک‌هفته‌ای',
    build: (now) => {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7, 23, 59);
      return {
        code: '',
        kind: 'percent',
        value: '10',
        occasion: 'جشنواره فروش',
        startsAt: toDateTimeLocalValue(start),
        endsAt: toDateTimeLocalValue(end),
      };
    },
  },
];

function discountValueLabel(row: DiscountCodeRow): string {
  return row.kind === 'percent'
    ? `${toFaDigits(row.value)}٪ تخفیف`
    : `${formatToman(row.value)} تخفیف`;
}

export function DiscountCodesPanel() {
  const { productCategories, products } = useApp();

  const [codes, setCodes] = useState<DiscountCodeRow[]>([]);
  const [filter, setFilter] = useState<DiscountFilter>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<DiscountFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const categoryOptions = useMemo(
    () => productCategories.filter((c) => c.isActive !== false).map((c) => c.name),
    [productCategories]
  );
  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        id: p.dbId || p.id,
        label: p.category ? `${p.name} — ${p.category}` : p.name,
      })),
    [products]
  );

  const load = useCallback(async (nextFilter: DiscountFilter) => {
    setLoading(true);
    try {
      const data = await apiFetch<{ codes: DiscountCodeRow[] }>(
        `/api/v1/admin/discount-codes?filter=${nextFilter}`
      );
      setCodes(Array.isArray(data.codes) ? data.codes : []);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'دریافت فهرست کدهای تخفیف انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(filter);
  }, [filter, load]);

  const visibleCodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return codes;
    return codes.filter((row) =>
      [row.code, row.occasion, row.category ?? '', row.productName ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [codes, query]);

  const summary = useMemo(
    () => ({
      total: codes.length,
      active: codes.filter((c) => c.status === 'active').length,
      redemptions: codes.reduce((sum, c) => sum + (c.redemptionCount || 0), 0),
      totalGiven: codes.reduce((sum, c) => sum + (c.totalDiscountGiven || 0), 0),
    }),
    [codes]
  );

  const openForm = (next: DiscountFormState, editId: string | null) => {
    setForm(next);
    setEditingId(editId);
    setFormError(null);
    setFormOpen(true);
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const startCreate = () => openForm(EMPTY_FORM, null);

  const startFromTemplate = (template: OccasionTemplate) => {
    openForm({ ...EMPTY_FORM, ...template.build(new Date()) }, null);
    setSuccessMsg(`قالب «${template.label}» در فرم قرار گرفت؛ کد، مقدار و تاریخ‌ها را بررسی و سپس ذخیره کنید.`);
  };

  const startEdit = (row: DiscountCodeRow) => {
    openForm(
      {
        code: row.code,
        kind: row.kind,
        value: String(row.value),
        maxDiscountAmount: row.maxDiscountAmount != null ? String(row.maxDiscountAmount) : '',
        minOrderAmount: row.minOrderAmount ? String(row.minOrderAmount) : '',
        startsAt: isoToDateTimeLocal(row.startsAt),
        endsAt: isoToDateTimeLocal(row.endsAt),
        maxUses: row.maxUses != null ? String(row.maxUses) : '',
        maxUsesPerUser: row.maxUsesPerUser != null ? String(row.maxUsesPerUser) : '',
        isActive: row.isActive,
        scope: row.productId ? 'product' : row.category ? 'category' : 'all',
        category: row.category ?? '',
        productId: row.productId ?? '',
        occasion: row.occasion ?? '',
      },
      row.id
    );
  };

  const validateForm = (): string | null => {
    const code = form.code.trim();
    if (!code) return 'کد تخفیف را وارد کنید.';
    if (/\s/.test(code)) return 'کد تخفیف نباید فاصله داشته باشد.';
    if (code.length < 3) return 'کد تخفیف باید دست‌کم ۳ نویسه باشد.';
    const value = parseFaNumber(form.value);
    if (value == null || Number.isNaN(value) || value <= 0) {
      return form.kind === 'percent'
        ? 'درصد تخفیف را با عددی بزرگ‌تر از صفر وارد کنید.'
        : 'مبلغ تخفیف را به تومان و بزرگ‌تر از صفر وارد کنید.';
    }
    if (form.kind === 'percent' && value > 100) return 'درصد تخفیف نمی‌تواند بیشتر از ۱۰۰ باشد.';
    const maxDiscount = parseFaNumber(form.maxDiscountAmount);
    if (form.kind === 'percent' && form.maxDiscountAmount.trim()) {
      if (maxDiscount == null || Number.isNaN(maxDiscount) || maxDiscount <= 0) {
        return 'سقف تخفیف را به تومان و بزرگ‌تر از صفر وارد کنید، یا آن را خالی بگذارید.';
      }
    }
    const minOrder = parseFaNumber(form.minOrderAmount);
    if (form.minOrderAmount.trim() && (minOrder == null || Number.isNaN(minOrder) || minOrder < 0)) {
      return 'حداقل مبلغ سفارش را به تومان وارد کنید، یا آن را خالی بگذارید.';
    }
    const maxUses = parseFaNumber(form.maxUses);
    if (form.maxUses.trim() && (maxUses == null || Number.isNaN(maxUses) || maxUses < 1)) {
      return 'سقف کل مصرف باید دست‌کم ۱ باشد، یا آن را خالی بگذارید.';
    }
    const maxUsesPerUser = parseFaNumber(form.maxUsesPerUser);
    if (
      form.maxUsesPerUser.trim() &&
      (maxUsesPerUser == null || Number.isNaN(maxUsesPerUser) || maxUsesPerUser < 1)
    ) {
      return 'سقف مصرف هر کاربر باید دست‌کم ۱ باشد، یا آن را خالی بگذارید.';
    }
    if (maxUses != null && maxUsesPerUser != null && maxUsesPerUser > maxUses) {
      return 'سقف مصرف هر کاربر نمی‌تواند از سقف کل مصرف بیشتر باشد.';
    }
    if (form.startsAt && form.endsAt && new Date(form.endsAt).getTime() <= new Date(form.startsAt).getTime()) {
      return 'زمان پایان باید بعد از زمان شروع باشد.';
    }
    if (form.scope === 'category' && !form.category) return 'دسته محدودیت را انتخاب کنید.';
    if (form.scope === 'product' && !form.productId) return 'محصول محدودیت را انتخاب کنید.';
    return null;
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    const isEdit = editingId != null;
    const payload: Record<string, unknown> = {
      code: form.code.trim().toUpperCase(),
      kind: form.kind,
      value: parseFaNumber(form.value),
      minOrderAmount: parseFaNumber(form.minOrderAmount) ?? 0,
      isActive: form.isActive,
      occasion: form.occasion.trim(),
    };
    // Optional limits: on edit send null so a cleared field really clears;
    // on create omit empty fields entirely.
    const optional: Record<string, unknown> = {
      maxDiscountAmount:
        form.kind === 'percent' ? parseFaNumber(form.maxDiscountAmount) : null,
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
      maxUses: parseFaNumber(form.maxUses),
      maxUsesPerUser: parseFaNumber(form.maxUsesPerUser),
      category: form.scope === 'category' ? form.category : null,
      productId: form.scope === 'product' ? form.productId : null,
    };
    for (const [key, val] of Object.entries(optional)) {
      if (isEdit || val != null) payload[key] = val;
    }
    try {
      if (isEdit) {
        await apiFetch(`/api/v1/admin/discount-codes/${encodeURIComponent(editingId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setSuccessMsg(`کد تخفیف «${payload.code as string}» ویرایش شد.`);
      } else {
        await apiFetch('/api/v1/admin/discount-codes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccessMsg(`کد تخفیف «${payload.code as string}» ساخته شد.`);
      }
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      await load(filter);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ذخیره کد تخفیف انجام نشد.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: DiscountCodeRow) => {
    setBusyId(row.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await apiFetch(`/api/v1/admin/discount-codes/${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !row.isActive }),
      });
      setSuccessMsg(
        row.isActive
          ? `کد «${row.code}» غیرفعال شد و دیگر در سبد خرید اعمال نمی‌شود.`
          : `کد «${row.code}» فعال شد.`
      );
      await load(filter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت کد تخفیف انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const archiveCode = async (row: DiscountCodeRow) => {
    setBusyId(row.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await apiFetch(`/api/v1/admin/discount-codes/${encodeURIComponent(row.id)}`, {
        method: 'DELETE',
      });
      setConfirmArchiveId(null);
      setSuccessMsg(`کد «${row.code}» بایگانی شد و دیگر قابل استفاده نیست؛ سوابق مصرف آن حفظ می‌شود.`);
      await load(filter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'بایگانی کد تخفیف انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const copyCode = async (row: DiscountCodeRow) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(row.code);
      setCopiedId(row.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === row.id ? null : prev)), 2500);
    } catch {
      setErrorMsg(`کپی خودکار انجام نشد؛ کد را دستی کپی کنید: ${row.code}`);
    }
  };

  const setField = <K extends keyof DiscountFormState>(key: K, value: DiscountFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="flex flex-col gap-5">
      <SectionHeading
        title="کدهای تخفیف"
        description="کد تخفیف برای جشنواره و مناسبت‌ها بسازید؛ مشتری آن را در سبد خرید سایت و ربات وارد می‌کند و مبلغ نهایی را سرور محاسبه می‌کند."
        action={
          <button type="button" onClick={startCreate} className="ay-btn ay-btn-primary min-h-[44px]">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              add
            </span>
            ساخت کد جدید
          </button>
        }
      />

      {errorMsg && <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />}
      {successMsg && (
        <StatusAlert variant="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />
      )}

      <section className="ay-card flex flex-col gap-3" aria-label="ساخت سریع کد مناسبتی">
        <div>
          <h3 className="ay-card-title">ساخت سریع مناسبت</h3>
          <p className="ay-card-subtitle">
            یک قالب را انتخاب کنید تا فرم با کد، درصد و بازه تاریخ پیشنهادی پر شود؛ همه موارد پیش از
            ذخیره قابل ویرایش است.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {OCCASION_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => startFromTemplate(template)}
              className="ay-btn ay-btn-secondary min-h-[44px]"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                redeem
              </span>
              {template.label}
            </button>
          ))}
        </div>
      </section>

      {formOpen && (
        <form
          ref={formRef}
          onSubmit={submitForm}
          className="ay-card flex flex-col gap-4"
          aria-label={editingId ? 'ویرایش کد تخفیف' : 'ساخت کد تخفیف'}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="ay-card-title">{editingId ? 'ویرایش کد تخفیف' : 'کد تخفیف جدید'}</h3>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
                setFormError(null);
              }}
              className="ay-btn ay-btn-ghost min-h-[44px]"
            >
              بستن فرم
            </button>
          </div>

          {formError && <StatusAlert variant="error" message={formError} />}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="discount-code" className="ay-label">
                کد تخفیف (بدون فاصله)
              </label>
              <input
                id="discount-code"
                dir="ltr"
                autoComplete="off"
                maxLength={64}
                value={form.code}
                onChange={(e) => setField('code', e.target.value.replace(/\s/g, '').toUpperCase())}
                placeholder="YALDA1405"
                className="ay-input text-left tracking-wider"
              />
              <p className="ay-field-hint">مشتری همین کد را در سبد خرید وارد می‌کند.</p>
            </div>
            <div>
              <label htmlFor="discount-occasion" className="ay-label">
                توضیح مناسبت
              </label>
              <input
                id="discount-occasion"
                maxLength={120}
                value={form.occasion}
                onChange={(e) => setField('occasion', e.target.value)}
                placeholder="مثلاً جشنواره شب یلدا"
                className="ay-input"
              />
            </div>
          </div>

          <fieldset>
            <legend className="ay-label">نوع تخفیف</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'percent', label: 'درصدی' },
                  { id: 'fixed', label: 'مبلغ ثابت (تومان)' },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={form.kind === option.id}
                  onClick={() => setField('kind', option.id)}
                  className={`min-h-[44px] px-3 rounded-xl border font-label text-label-md ${
                    form.kind === option.id
                      ? 'bg-primary/15 border-primary text-primary'
                      : 'bg-surface-container border-outline-variant text-pearl'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="discount-value" className="ay-label">
                {form.kind === 'percent' ? 'درصد تخفیف' : 'مبلغ تخفیف (تومان)'}
              </label>
              <input
                id="discount-value"
                inputMode="numeric"
                autoComplete="off"
                value={form.value}
                onChange={(e) => setField('value', e.target.value)}
                placeholder={form.kind === 'percent' ? '۲۰' : '۱۰۰٬۰۰۰'}
                className="ay-input tabular-nums"
              />
            </div>
            {form.kind === 'percent' && (
              <div>
                <label htmlFor="discount-max-amount" className="ay-label">
                  سقف تخفیف (تومان، اختیاری)
                </label>
                <input
                  id="discount-max-amount"
                  inputMode="numeric"
                  autoComplete="off"
                  value={form.maxDiscountAmount}
                  onChange={(e) => setField('maxDiscountAmount', e.target.value)}
                  placeholder="بدون سقف"
                  className="ay-input tabular-nums"
                />
                <p className="ay-field-hint">بیشترین مبلغی که این کد از یک سفارش کم می‌کند.</p>
              </div>
            )}
            <div>
              <label htmlFor="discount-min-order" className="ay-label">
                حداقل مبلغ سفارش (تومان، اختیاری)
              </label>
              <input
                id="discount-min-order"
                inputMode="numeric"
                autoComplete="off"
                value={form.minOrderAmount}
                onChange={(e) => setField('minOrderAmount', e.target.value)}
                placeholder="بدون حداقل"
                className="ay-input tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="discount-starts" className="ay-label">
                شروع (اختیاری)
              </label>
              <input
                id="discount-starts"
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => setField('startsAt', e.target.value)}
                className="ay-input tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="discount-ends" className="ay-label">
                پایان (اختیاری)
              </label>
              <input
                id="discount-ends"
                type="datetime-local"
                value={form.endsAt}
                onChange={(e) => setField('endsAt', e.target.value)}
                className="ay-input tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="discount-max-uses" className="ay-label">
                سقف کل مصرف (اختیاری)
              </label>
              <input
                id="discount-max-uses"
                inputMode="numeric"
                autoComplete="off"
                value={form.maxUses}
                onChange={(e) => setField('maxUses', e.target.value)}
                placeholder="نامحدود"
                className="ay-input tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="discount-max-per-user" className="ay-label">
                سقف مصرف هر کاربر (اختیاری)
              </label>
              <input
                id="discount-max-per-user"
                inputMode="numeric"
                autoComplete="off"
                value={form.maxUsesPerUser}
                onChange={(e) => setField('maxUsesPerUser', e.target.value)}
                placeholder="نامحدود"
                className="ay-input tabular-nums"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="discount-scope" className="ay-label">
                محدودیت اعمال کد
              </label>
              <select
                id="discount-scope"
                value={form.scope}
                onChange={(e) => setField('scope', e.target.value as DiscountScope)}
                className="ay-input"
              >
                <option value="all">همه محصولات فروشگاه</option>
                <option value="category">فقط یک دسته از فروشگاه</option>
                <option value="product">فقط یک محصول خاص</option>
              </select>
            </div>
            {form.scope === 'category' && (
              <div>
                <label htmlFor="discount-category" className="ay-label">
                  دسته فروشگاه
                </label>
                <select
                  id="discount-category"
                  value={form.category}
                  onChange={(e) => setField('category', e.target.value)}
                  className="ay-input"
                >
                  <option value="">انتخاب دسته…</option>
                  {categoryOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {form.scope === 'product' && (
              <div>
                <label htmlFor="discount-product" className="ay-label">
                  محصول
                </label>
                <select
                  id="discount-product"
                  value={form.productId}
                  onChange={(e) => setField('productId', e.target.value)}
                  className="ay-input"
                >
                  <option value="">انتخاب محصول…</option>
                  {productOptions.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.label}
                    </option>
                  ))}
                </select>
                {productOptions.length === 0 && (
                  <p className="ay-field-hint">محصولی در فروشگاه ثبت نشده است.</p>
                )}
              </div>
            )}
          </div>

          <label className="flex items-center gap-3 min-h-[44px] cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setField('isActive', e.target.checked)}
              className="w-5 h-5 accent-[#19e6e6]"
            />
            <span className="font-label text-label-md text-pearl">
              کد فعال باشد (در بازه تاریخ و تا رسیدن به سقف مصرف قابل استفاده است)
            </span>
          </label>

          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className="ay-btn ay-btn-primary min-h-[44px]">
              {saving ? 'در حال ذخیره…' : editingId ? 'ذخیره ویرایش کد' : 'ساخت کد تخفیف'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
                setFormError(null);
              }}
              className="ay-btn ay-btn-secondary min-h-[44px]"
            >
              انصراف
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="خلاصه کدهای تخفیف">
        {[
          { label: 'کدهای این فهرست', value: toFaDigits(summary.total) },
          { label: 'کد فعال', value: toFaDigits(summary.active) },
          { label: 'دفعات استفاده', value: toFaDigits(summary.redemptions) },
          { label: 'جمع تخفیف داده‌شده', value: formatToman(summary.totalGiven) },
        ].map((stat) => (
          <div key={stat.label} className="ay-card p-4 flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant">{stat.label}</span>
            <span className="font-title text-title-md text-pearl tabular-nums">{stat.value}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="فیلتر وضعیت کدهای تخفیف">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={`ay-chip min-h-[44px] ${filter === item.id ? 'ay-chip-active' : ''}`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void load(filter)}
            className="ay-chip min-h-[44px]"
            aria-label="بازخوانی فهرست کدهای تخفیف"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              refresh
            </span>
            بازخوانی
          </button>
        </div>
        <div className="relative">
          <span
            className="material-symbols-outlined text-[20px] text-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جست‌وجو در کد و مناسبت…"
            aria-label="جستجو در کد و مناسبت"
            className="ay-input pr-11"
          />
        </div>
      </div>

      {loading ? (
        <LoadingState label="در حال بارگذاری کدهای تخفیف…" />
      ) : visibleCodes.length === 0 ? (
        <EmptyState
          icon="redeem"
          title={query.trim() ? 'کدی با این جستجو پیدا نشد' : 'هنوز کد تخفیفی در این وضعیت نیست'}
          description="با «ساخت کد جدید» یا یکی از قالب‌های مناسبت، اولین کد جشنواره را بسازید."
          action={
            <button type="button" onClick={startCreate} className="ay-btn ay-btn-primary min-h-[44px]">
              ساخت کد جدید
            </button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {visibleCodes.map((row) => {
            const status = STATUS_META[row.status] ?? STATUS_META.inactive;
            const usagePercent =
              row.maxUses != null && row.maxUses > 0
                ? Math.min(100, Math.round((row.usedCount / row.maxUses) * 100))
                : null;
            return (
              <li key={row.id} className="ay-card flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span dir="ltr" className="font-title text-title-md text-pearl tracking-wider">
                        {row.code}
                      </span>
                      <span className={`ay-badge ${status.badgeClass}`}>{status.label}</span>
                      <span className="ay-badge ay-badge-primary tabular-nums">
                        {discountValueLabel(row)}
                      </span>
                    </div>
                    {row.occasion && (
                      <p className="font-body text-body-md text-on-surface-variant">{row.occasion}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyCode(row)}
                    className="ay-btn ay-btn-secondary min-h-[44px]"
                    aria-label={`کپی کد ${row.code}`}
                  >
                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                      {copiedId === row.id ? 'check' : 'content_copy'}
                    </span>
                    {copiedId === row.id ? 'کپی شد' : 'کپی کد'}
                  </button>
                </div>

                <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-label text-label-md">
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-on-surface-variant">مصرف</dt>
                    <dd className="text-pearl tabular-nums">
                      {toFaDigits(row.usedCount)}
                      {row.maxUses != null ? ` از ${toFaDigits(row.maxUses)}` : ' (بدون سقف کل)'}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-on-surface-variant">دفعات استفاده موفق</dt>
                    <dd className="text-pearl tabular-nums">{toFaDigits(row.redemptionCount)}</dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-on-surface-variant">جمع تخفیف داده‌شده</dt>
                    <dd className="text-pearl tabular-nums">{formatToman(row.totalDiscountGiven)}</dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-on-surface-variant">سقف هر کاربر</dt>
                    <dd className="text-pearl tabular-nums">
                      {row.maxUsesPerUser != null ? toFaDigits(row.maxUsesPerUser) : 'نامحدود'}
                    </dd>
                  </div>
                  {row.kind === 'percent' && row.maxDiscountAmount != null && (
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-on-surface-variant">سقف تخفیف هر سفارش</dt>
                      <dd className="text-pearl tabular-nums">{formatToman(row.maxDiscountAmount)}</dd>
                    </div>
                  )}
                  {row.minOrderAmount > 0 && (
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-on-surface-variant">حداقل مبلغ سفارش</dt>
                      <dd className="text-pearl tabular-nums">{formatToman(row.minOrderAmount)}</dd>
                    </div>
                  )}
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-on-surface-variant">محدودیت</dt>
                    <dd className="text-pearl">
                      {row.productName
                        ? `محصول: ${row.productName}`
                        : row.category
                          ? `دسته: ${row.category}`
                          : 'همه محصولات'}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-on-surface-variant">بازه اعتبار</dt>
                    <dd className="text-pearl tabular-nums">
                      {row.startsAt ? `از ${formatJalaliDateTime(row.startsAt)}` : 'از همین حالا'}
                      {' — '}
                      {row.endsAt ? `تا ${formatJalaliDateTime(row.endsAt)}` : 'بدون پایان'}
                    </dd>
                  </div>
                  {row.createdByName && (
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-on-surface-variant">ساخته‌شده توسط</dt>
                      <dd className="text-pearl">{row.createdByName}</dd>
                    </div>
                  )}
                </dl>

                {usagePercent != null && (
                  <div
                    className="h-2 rounded-full bg-surface-container-low overflow-hidden"
                    role="progressbar"
                    aria-valuenow={usagePercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`مصرف کد ${row.code}`}
                  >
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${usagePercent}%` }}
                    />
                  </div>
                )}

                {row.status !== 'archived' &&
                  (confirmArchiveId === row.id ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-error/40 bg-error/10 p-3">
                      <p className="font-label text-label-md text-pearl flex-1 min-w-[200px]">
                        می‌خواهید کد «{row.code}» را بایگانی کنید؟ دیگر در سبد خرید کار نمی‌کند؛
                        سوابق مصرفش حفظ می‌شود.
                      </p>
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => void archiveCode(row)}
                        className="ay-btn ay-btn-danger min-h-[44px]"
                      >
                        {busyId === row.id ? 'در حال بایگانی‌کردن کد…' : 'بایگانی‌کردن این کد'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => setConfirmArchiveId(null)}
                        className="ay-btn ay-btn-secondary min-h-[44px]"
                      >
                        کد بایگانی نشود
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => startEdit(row)}
                        className="ay-btn ay-btn-secondary min-h-[44px]"
                      >
                        ویرایش
                      </button>
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => void toggleActive(row)}
                        className="ay-btn ay-btn-secondary min-h-[44px]"
                        aria-pressed={row.isActive}
                      >
                        {busyId === row.id
                          ? 'در حال تغییر وضعیت کد…'
                          : row.isActive
                            ? 'غیرفعال‌کردن سریع'
                            : 'فعال‌کردن سریع'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => setConfirmArchiveId(row.id)}
                        className="ay-btn ay-btn-danger min-h-[44px]"
                      >
                        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                          delete
                        </span>
                        بایگانی
                      </button>
                    </div>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
