import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  composeIranAddress,
  isValidIranProvinceCity,
  isValidPostalCode,
  normalizePostalCode,
  parseIranProvinceCity,
} from '../../shared/iranAddress';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits, type Product } from '../data/mockData';
import { apiFetch, type BotProtectionPayload, type DeliveryMethod, type UserAddressItem } from '../lib/api';
import { buildTelegramStartUrl } from '../lib/telegram';
import { BotProtectionWidget } from './BotProtectionWidget';
import { IranProvinceCityFields } from './IranProvinceCityFields';
import { PlatformLogo } from './PlatformLogo';
import { ProductImage } from './ProductImage';
import { StatusAlert } from './StatusAlert';
import { useDialogFocus } from './useDialogFocus';

const FREE_SHIPPING_FROM = 1_500_000;
const SHIPPING_TOMAN = 150_000;

function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[^0-9+]/g, '');
}

function normalizeIranMobile(value: string): string {
  const digits = normalizeDigits(value);
  if (digits.startsWith('+98')) return `0${digits.slice(3)}`;
  if (digits.startsWith('0098')) return `0${digits.slice(4)}`;
  if (digits.startsWith('98') && digits.length === 12) return `0${digits.slice(2)}`;
  return digits;
}

export interface QuickOrderDialogProps {
  product: Product;
  initialQuantity?: number;
  onClose: () => void;
  onQuantityChange?: (quantity: number) => void;
}

/**
 * One quick-order surface for the store and product detail page.
 *
 * It is portalled to <body>: the page wrapper animates with a transform,
 * which otherwise becomes the containing block for position:fixed and can
 * leave this sheet clipped, offset or fighting the page scroll. The sheet
 * itself never scrolls as one block; only its middle does, while the title
 * and the final amount + submit action stay visible on every device.
 */
export function QuickOrderDialog({
  product,
  initialQuantity = 1,
  onClose,
  onQuantityChange,
}: QuickOrderDialogProps) {
  const { authUser, checkoutCart, openLegalModal, securityConfig, siteSettings } = useApp();
  const maxQuantity = Math.max(1, Math.min(99, product.stockQty || 1));
  const [quantity, setQuantity] = useState(() =>
    Math.max(1, Math.min(maxQuantity, Math.trunc(initialQuantity) || 1)),
  );
  const [name, setName] = useState(authUser?.full_name || '');
  const [phone, setPhone] = useState(authUser?.phone || '');
  const [email, setEmail] = useState(authUser?.email || '');
  const [method, setMethod] = useState<DeliveryMethod>('city_courier');
  const [province, setProvince] = useState('فارس');
  const [city, setCity] = useState('شیراز');
  const [address, setAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [savedAddresses, setSavedAddresses] = useState<UserAddressItem[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orderCode, setOrderCode] = useState<string | null>(null);
  const [telegramPayload, setTelegramPayload] = useState<string | null>(null);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const requestClose = useCallback(() => {
    if (!loading) closeRef.current();
  }, [loading]);
  const dialogRef = useDialogFocus<HTMLDivElement>(true, requestClose);

  useEffect(() => {
    onQuantityChange?.(quantity);
  }, [onQuantityChange, quantity]);

  useEffect(() => {
    if (!authUser) return;
    setName((previous) => previous || authUser.full_name || '');
    setPhone((previous) => previous || authUser.phone || '');
    setEmail((previous) => previous || authUser.email || '');
  }, [authUser]);

  useEffect(() => {
    if (!authUser) return;
    let active = true;
    void apiFetch<{ addresses: UserAddressItem[] }>('/api/v1/my/addresses')
      .then((response) => {
        if (!active) return;
        const list = response.addresses || [];
        setSavedAddresses(list);
        const preferred = list.find((item) => item.is_default === 1) || list[0];
        if (!preferred) return;
        setSelectedAddressId(preferred.id);
        setName(preferred.recipient_name || authUser.full_name || '');
        setPhone(preferred.phone || authUser.phone || '');
        setAddress(`${preferred.neighborhood}، ${preferred.full_address}`);
        setPostalCode(preferred.postal_code || '');
        const parsed = parseIranProvinceCity(preferred.full_address);
        if (parsed) {
          setProvince(parsed.province);
          setCity(parsed.city);
        }
      })
      .catch(() => {
        // A saved-address lookup must never block a direct order.
      });
    return () => {
      active = false;
    };
  }, [authUser]);

  const subtotal = product.price * quantity;
  const shipping = method === 'salon_pickup' || subtotal >= FREE_SHIPPING_FROM ? 0 : SHIPPING_TOMAN;
  const total = subtotal + shipping;
  const freeShippingRemaining = Math.max(0, FREE_SHIPPING_FROM - subtotal);
  const freeShippingProgress = Math.min(100, (subtotal / FREE_SHIPPING_FROM) * 100);
  const pickupLabel = product.supplyType === 'warehouse' ? 'تحویل حضوری از دفتر مرکزی' : 'تحویل حضوری در سالن';
  const titleId = useMemo(() => `quick-order-title-${product.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`, [product.id]);

  const chooseSavedAddress = (saved: UserAddressItem) => {
    setSelectedAddressId(saved.id);
    setName(saved.recipient_name || name);
    setPhone(saved.phone || phone);
    setAddress(`${saved.neighborhood}، ${saved.full_address}`);
    setPostalCode(saved.postal_code || '');
    const parsed = parseIranProvinceCity(saved.full_address);
    if (parsed) {
      setProvince(parsed.province);
      setCity(parsed.city);
    }
    setError(null);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || orderCode) return;

    // Read the live form too: browser address autofill does not always fire
    // the React change path, and the filled value is what must be ordered.
    const form = event.currentTarget;
    const field = (fieldName: string) =>
      (form.elements.namedItem(fieldName) as HTMLInputElement | HTMLSelectElement | null)?.value?.trim() ?? '';
    const finalName = field('name') || name.trim();
    const finalPhone = normalizeIranMobile(field('tel') || phone);
    const finalEmail = field('email') || email.trim();
    const finalProvince = field('state') || province;
    const finalCity = field('city') || city;
    const finalAddress = field('street-address') || address.trim();
    const finalPostalCode = normalizePostalCode(field('postal-code') || postalCode);

    if (finalName.length < 3) {
      setError('نام و نام خانوادگی گیرنده را کامل بنویسید.');
      return;
    }
    if (!/^09\d{9}$/.test(finalPhone)) {
      setError('شماره موبایل را ۱۱ رقمی و با شروع ۰۹ وارد کنید.');
      return;
    }
    if (finalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(finalEmail)) {
      setError('نشانی ایمیل درست نیست؛ آن را اصلاح کنید یا خالی بگذارید.');
      return;
    }
    if (method === 'city_courier' && !isValidIranProvinceCity(finalProvince, finalCity)) {
      setError('استان و شهر تحویل را از فهرست کشویی انتخاب کنید.');
      return;
    }
    if (method === 'city_courier' && finalAddress.length < 8) {
      setError('نشانی کامل تحویل را بنویسید؛ خیابان، کوچه، پلاک و واحد.');
      return;
    }
    if (!isValidPostalCode(finalPostalCode)) {
      setError('کد پستی باید ۱۰ رقم باشد؛ یا آن را خالی بگذارید.');
      return;
    }

    setName(finalName);
    setPhone(finalPhone);
    setEmail(finalEmail);
    setProvince(finalProvince);
    setCity(finalCity);
    setAddress(finalAddress);
    setPostalCode(finalPostalCode);
    setError(null);
    setLoading(true);
    try {
      const result = await checkoutCart({
        productId: product.dbId || product.id,
        quantity,
        customerName: finalName,
        customerPhone: finalPhone,
        customerEmail: finalEmail || undefined,
        deliveryMethod: method,
        deliveryProvince: method === 'city_courier' ? finalProvince : undefined,
        deliveryCity: method === 'city_courier' ? finalCity : undefined,
        deliveryPostalCode: finalPostalCode || undefined,
        deliveryAddress:
          method === 'salon_pickup'
            ? finalAddress || 'تحویل حضوری در محل'
            : composeIranAddress({
                province: finalProvince,
                city: finalCity,
                address: finalAddress,
                postalCode: finalPostalCode,
              }),
        ...botPayload,
      });
      setOrderCode(result.orderCode);
      setTelegramPayload(result.telegramStartPayload ?? null);
      setBotResetKey((key) => key + 1);
    } catch (submitError) {
      setBotResetKey((key) => key + 1);
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'ثبت سفارش انجام نشد؛ اطلاعات را بررسی کنید و دوباره «ثبت سفارش» را بزنید.',
      );
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full min-w-0 min-h-[48px] rounded-xl border border-outline-variant bg-surface-container-low px-3 text-on-surface outline-none transition-colors placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-2 focus:ring-primary/20';
  const labelClass = 'font-label text-label-sm font-bold text-on-surface';

  return createPortal(
    <div
      className="ay-quick-order-backdrop fixed inset-0 z-[80] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="ay-quick-order-sheet flex max-h-[100dvh] w-full max-w-[680px] flex-col overflow-hidden rounded-t-[28px] border border-outline bg-surface-container shadow-2xl outline-none sm:max-h-[min(92dvh,880px)] sm:rounded-[28px]"
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-outline-variant px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0 flex-1">
            <p className="font-label text-[12px] font-bold text-primary">بدون سبد خرید</p>
            <h2 id={titleId} className="font-title text-[19px] font-extrabold leading-7 text-pearl sm:text-[22px]">
              {orderCode ? 'سفارش شما ثبت شد' : 'سفارش سریع این کالا'}
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={loading}
            aria-label="بستن پنجره سفارش سریع"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-outline-variant bg-surface-container-low text-on-surface-variant transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">close</span>
          </button>
        </header>

        {orderCode ? (
          <div className="overflow-y-auto px-4 py-6 sm:px-6" aria-live="polite">
            <div className="mx-auto flex max-w-md flex-col items-center gap-3 text-center">
              <span className="grid h-16 w-16 place-items-center rounded-full border border-emerald-400/50 bg-emerald-400/15 text-emerald-400">
                <span className="material-symbols-outlined text-[34px]" aria-hidden="true">check</span>
              </span>
              <p className="font-body text-body-md text-on-surface">کد پیگیری سفارش شما</p>
              <span dir="ltr" className="rounded-full border border-emerald-400/50 bg-emerald-400/10 px-4 py-1.5 font-title text-title-lg font-extrabold tabular-nums text-emerald-400">
                {orderCode}
              </span>
              <p className="font-label text-label-sm leading-6 text-on-surface-variant">
                سفارش برای {product.sellerName} ثبت شد. پرداخت و پیگیری از ربات تلگرام یا حساب کاربری انجام می‌شود.
              </p>
              <a
                href={telegramPayload ? buildTelegramStartUrl(siteSettings, telegramPayload) : '/account?tab=orders'}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-cta-telegram flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl px-4 font-label text-label-md font-bold"
              >
                <PlatformLogo platform="telegram" size="xs" />
                <span>پرداخت در تلگرام</span>
              </a>
              <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
                <Link
                  to="/account?tab=orders"
                  onClick={onClose}
                  className="btn-cta-glass flex min-h-[48px] items-center justify-center rounded-2xl px-4 font-label text-label-md font-bold"
                >
                  پیگیری در حساب من
                </Link>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[48px] rounded-2xl border border-outline bg-surface-container-low px-4 font-label text-label-md font-bold text-pearl"
                >
                  بستن و ادامه خرید
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate={false}>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
              <div className="grid gap-4">
                <section className="flex items-center gap-3 rounded-2xl border border-outline-variant bg-surface-container-low p-3" aria-label="کالای انتخاب‌شده">
                  <ProductImage
                    src={product.cardImage || product.image}
                    alt={product.name}
                    focal={product.imageFocal}
                    compact
                    className="h-[72px] w-[72px] shrink-0 rounded-2xl border border-outline-variant sm:h-20 sm:w-20"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 break-words font-title text-[15px] font-extrabold leading-6 text-pearl sm:text-[17px]">
                      {product.name}
                    </p>
                    <p className="mt-1 font-label text-label-sm text-on-surface-variant">
                      قیمت هر عدد: <b className="tabular-nums text-primary">{formatToman(product.price)}</b>
                    </p>
                    <p className="font-label text-[12px] text-on-surface-variant">
                      {product.supplyType === 'warehouse' ? 'ارسال مستقیم از انبار مرکزی' : `تحویل در ${product.sellerName}`}
                    </p>
                  </div>
                </section>

                {error && <StatusAlert variant="error" message={error} onDismiss={() => setError(null)} />}

                <section className="grid gap-3" aria-labelledby={`${titleId}-receiver`}>
                  <h3 id={`${titleId}-receiver`} className="font-title text-title-sm font-extrabold text-pearl">۱. مشخصات گیرنده</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <label htmlFor={`${titleId}-name`} className={labelClass}>نام و نام خانوادگی</label>
                      <input
                        id={`${titleId}-name`}
                        name="name"
                        type="text"
                        required
                        autoComplete="shipping name"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        onInput={(event) => setName((event.target as HTMLInputElement).value)}
                        placeholder="مثلاً علی رضایی"
                        className={inputClass}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <label htmlFor={`${titleId}-phone`} className={labelClass}>شماره موبایل</label>
                      <input
                        id={`${titleId}-phone`}
                        name="tel"
                        type="tel"
                        required
                        dir="ltr"
                        inputMode="tel"
                        autoComplete="shipping tel"
                        value={phone}
                        onChange={(event) => setPhone(event.target.value)}
                        onInput={(event) => setPhone((event.target as HTMLInputElement).value)}
                        placeholder="09171234567"
                        className={`${inputClass} text-right tabular-nums`}
                      />
                    </div>
                  </div>
                  <div className="grid gap-1.5">
                    <label htmlFor={`${titleId}-email`} className={labelClass}>ایمیل <span className="font-normal text-on-surface-variant">(اختیاری)</span></label>
                    <input
                      id={`${titleId}-email`}
                      name="email"
                      type="email"
                      dir="ltr"
                      autoComplete="shipping email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      onInput={(event) => setEmail((event.target as HTMLInputElement).value)}
                      placeholder="name@example.com"
                      className={`${inputClass} text-right`}
                    />
                  </div>
                </section>

                <section className="grid gap-3" aria-labelledby={`${titleId}-delivery`}>
                  <h3 id={`${titleId}-delivery`} className="font-title text-title-sm font-extrabold text-pearl">۲. تعداد و روش تحویل</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]">
                    <div className="grid gap-1.5">
                      <span className={labelClass}>تعداد</span>
                      <div className="flex min-h-[48px] items-center overflow-hidden rounded-xl border border-outline-variant bg-surface-container-low">
                        <button
                          type="button"
                          aria-label="افزایش تعداد"
                          disabled={quantity >= maxQuantity}
                          onClick={() => setQuantity((value) => Math.min(maxQuantity, value + 1))}
                          className="grid h-12 w-11 shrink-0 place-items-center text-[22px] font-bold text-primary disabled:opacity-35"
                        >+</button>
                        <span className="min-w-0 flex-1 text-center font-label text-label-lg font-extrabold tabular-nums text-pearl" aria-live="polite">
                          {toFaDigits(quantity)}
                        </span>
                        <button
                          type="button"
                          aria-label="کاهش تعداد"
                          disabled={quantity <= 1}
                          onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                          className="grid h-12 w-11 shrink-0 place-items-center text-[22px] font-bold text-primary disabled:opacity-35"
                        >−</button>
                      </div>
                    </div>
                    <div className="grid gap-1.5">
                      <span className={labelClass}>روش تحویل</span>
                      <div className="grid grid-cols-2 gap-2" role="group" aria-label="روش تحویل">
                        {([
                          ['city_courier', 'ارسال با پیک'],
                          ['salon_pickup', 'تحویل حضوری'],
                        ] as const).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={method === value}
                            onClick={() => setMethod(value)}
                            className={`min-h-[48px] rounded-xl border px-2 font-label text-label-sm font-bold transition-colors ${
                              method === value
                                ? 'border-primary bg-primary/15 text-primary'
                                : 'border-outline-variant bg-surface-container-low text-on-surface-variant hover:border-outline hover:text-pearl'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {method === 'city_courier' ? (
                    <>
                      {authUser && savedAddresses.length > 0 && (
                        <div className="grid gap-1.5">
                          <span className="font-label text-label-sm text-on-surface-variant">نشانی ذخیره‌شده</span>
                          <div className="flex flex-wrap gap-2">
                            {savedAddresses.map((saved) => (
                              <button
                                key={saved.id}
                                type="button"
                                aria-pressed={selectedAddressId === saved.id}
                                onClick={() => chooseSavedAddress(saved)}
                                className={`min-h-[44px] rounded-xl border px-3 font-label text-label-sm font-bold ${
                                  selectedAddressId === saved.id
                                    ? 'border-primary bg-primary/15 text-primary'
                                    : 'border-outline-variant bg-surface-container-low text-pearl'
                                }`}
                              >
                                {saved.title} · {saved.neighborhood}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <IranProvinceCityFields
                        idPrefix={titleId}
                        province={province}
                        city={city}
                        onProvinceChange={(value) => { setProvince(value); setSelectedAddressId(null); }}
                        onCityChange={(value) => { setCity(value); setSelectedAddressId(null); }}
                        selectClassName={`${inputClass} appearance-none`}
                        labelClassName={labelClass}
                        wrapperClassName="grid grid-cols-1 gap-3 sm:grid-cols-2"
                      />
                      <div className="grid gap-1.5">
                        <label htmlFor={`${titleId}-address`} className={labelClass}>نشانی کامل تحویل</label>
                        <input
                          id={`${titleId}-address`}
                          name="street-address"
                          type="text"
                          required
                          autoComplete="shipping street-address"
                          value={address}
                          onChange={(event) => { setAddress(event.target.value); setSelectedAddressId(null); }}
                          onInput={(event) => setAddress((event.target as HTMLInputElement).value)}
                          placeholder="خیابان، کوچه، پلاک و واحد"
                          className={inputClass}
                        />
                      </div>
                      <div className="grid gap-1.5 sm:max-w-[240px]">
                        <label htmlFor={`${titleId}-postal`} className={labelClass}>کد پستی <span className="font-normal text-on-surface-variant">(اختیاری)</span></label>
                        <input
                          id={`${titleId}-postal`}
                          name="postal-code"
                          dir="ltr"
                          inputMode="numeric"
                          autoComplete="shipping postal-code"
                          maxLength={14}
                          pattern="[0-9۰-۹٠-٩]{10}"
                          title="کد پستی ۱۰ رقمی"
                          value={postalCode}
                          onChange={(event) => setPostalCode(event.target.value)}
                          onInput={(event) => setPostalCode((event.target as HTMLInputElement).value)}
                          placeholder="1234567890"
                          className={`${inputClass} text-right tabular-nums`}
                        />
                      </div>
                    </>
                  ) : (
                    <div className="rounded-2xl border border-outline-variant bg-surface-container-low p-3">
                      <p className="font-label text-label-md font-bold text-pearl">{pickupLabel}</p>
                      <p className="mt-1 font-label text-label-sm leading-6 text-on-surface-variant">
                        هزینه ارسال ندارد؛ زمان و محل تحویل پس از ثبت سفارش هماهنگ می‌شود.
                      </p>
                      <div className="mt-3 grid gap-1.5">
                        <label htmlFor={`${titleId}-pickup-note`} className={labelClass}>توضیح تحویل <span className="font-normal text-on-surface-variant">(اختیاری)</span></label>
                        <input
                          id={`${titleId}-pickup-note`}
                          name="street-address"
                          type="text"
                          autoComplete="off"
                          value={address}
                          onChange={(event) => setAddress(event.target.value)}
                          placeholder="مثلاً ساعت مراجعه"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  )}
                </section>

                <section className="grid gap-2 rounded-2xl border border-outline-variant bg-surface-container-low p-3.5" aria-label="خلاصه مبلغ سفارش" aria-live="polite">
                  <p className="flex items-center justify-between gap-3 font-label text-label-md text-on-surface-variant">
                    <span>جمع {toFaDigits(quantity)} عدد</span>
                    <b className="tabular-nums text-pearl">{formatToman(subtotal)}</b>
                  </p>
                  <p className="flex items-center justify-between gap-3 font-label text-label-md text-on-surface-variant">
                    <span>هزینه ارسال</span>
                    <b className={shipping === 0 ? 'text-emerald-400' : 'tabular-nums text-pearl'}>
                      {shipping === 0 ? 'رایگان' : formatToman(shipping)}
                    </b>
                  </p>
                  {method === 'city_courier' && freeShippingRemaining > 0 && (
                    <div className="grid gap-1.5">
                      <p className="font-label text-[12px] leading-5 text-on-surface-variant">
                        تا ارسال رایگان: <b className="tabular-nums text-primary">{formatToman(freeShippingRemaining)}</b>
                      </p>
                      <div className="h-2 overflow-hidden rounded-full bg-surface" aria-hidden="true">
                        <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${freeShippingProgress}%` }} />
                      </div>
                    </div>
                  )}
                </section>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-outline-variant bg-surface-container-low px-3.5 py-2.5">
                  <span className="font-label text-label-sm text-on-surface-variant">
                    {securityConfig.onlinePaymentEnabled ? 'پرداخت از درگاه آنلاین انجام می‌شود.' : 'تسویه پس از هماهنگی انجام می‌شود.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => openLegalModal('payment')}
                    className="min-h-[44px] px-2 font-label text-label-sm font-bold text-primary hover:underline"
                  >
                    قوانین پرداخت
                  </button>
                </div>

                <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />
              </div>
            </div>

            <footer className="shrink-0 border-t border-outline-variant bg-surface-container px-4 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] pt-3 sm:px-6 sm:pb-4">
              <div className="mb-2.5 flex items-end justify-between gap-3" aria-live="polite">
                <span className="font-label text-label-sm font-bold text-on-surface-variant">مبلغ نهایی</span>
                <b className="font-title text-[19px] font-extrabold tabular-nums text-primary sm:text-[21px]">{formatToman(total)}</b>
              </div>
              <button
                type="submit"
                disabled={loading}
                aria-busy={loading}
                className="btn-cta-emerald flex min-h-[54px] w-full items-center justify-center rounded-2xl px-4 font-label text-label-lg font-extrabold transition-transform active:scale-[0.99] disabled:opacity-55"
              >
                {loading ? 'در حال ثبت سفارش…' : `ثبت سفارش سریع · ${formatToman(total)}`}
              </button>
            </footer>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
