import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusAlert } from './StatusAlert';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits } from '../data/mockData';
import { apiFetch, type BotProtectionPayload, type DeliveryMethod, type UserAddressItem } from '../lib/api';
import { buildTelegramStartUrl, resolveTelegramBotUrl } from '../lib/telegram';
import { BotProtectionWidget } from './BotProtectionWidget';
import { PlatformLogo } from './PlatformLogo';
import { ProductImage } from './ProductImage';
import { useDialogFocus } from './useDialogFocus';
import { IranProvinceCityFields } from './IranProvinceCityFields';
import { ConfirmDialog } from './ConfirmDialog';
import { composeIranAddress, isValidIranProvinceCity, isValidPostalCode, normalizePostalCode, parseIranProvinceCity } from '../../shared/iranAddress';

export function CartDrawer() {
  const {
    cart,
    cartDrawerOpen,
    closeCartDrawer,
    updateCartQty,
    removeFromCart,
    clearCart,
    checkoutCart,
    authUser,
    featureFlags,
    openLegalModal,
    securityConfig,
    siteSettings,
  } = useApp();

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryProvince, setDeliveryProvince] = useState('فارس');
  const [deliveryCity, setDeliveryCity] = useState('شیراز');
  const [deliveryPostalCode, setDeliveryPostalCode] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('city_courier');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [acceptedPaymentTerms, setAcceptedPaymentTerms] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [confirmClearCart, setConfirmClearCart] = useState(false);
  const [clearingCart, setClearingCart] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);
  const [savedAddresses, setSavedAddresses] = useState<UserAddressItem[]>([]);
  const [successInfo, setSuccessInfo] = useState<{
    orderCodes: string[];
    groupCode: string;
    groupId?: string;
    telegramStartPayload?: string | null;
    totalAmount: number;
    discountAmount?: number;
    discountCode?: string | null;
  } | null>(null);
  const [discountInput, setDiscountInput] = useState('');
  // Amounts come only from the server response, never from client math.
  const [appliedDiscount, setAppliedDiscount] = useState<{
    code: string;
    discountAmount: number;
    subtotal: number;
    shippingFee: number;
    totalAmount: number;
    occasion: string;
    cartSignature: string;
  } | null>(null);
  const [discountBusy, setDiscountBusy] = useState(false);
  const [discountError, setDiscountError] = useState<string | null>(null);

  useEffect(() => {
    if (authUser) {
      if (!customerName && authUser.full_name) setCustomerName(authUser.full_name);
      if (!customerPhone && authUser.phone) setCustomerPhone(authUser.phone);
      if (!customerEmail && authUser.email) setCustomerEmail(authUser.email);
    }
  }, [authUser, customerName, customerPhone, customerEmail]);

  useEffect(() => {
    if (!cartDrawerOpen || !authUser) return;
    let active = true;
    void apiFetch<{ addresses: UserAddressItem[] }>('/api/v1/my/addresses')
      .then((res) => {
        if (!active) return;
        const list = res.addresses || [];
        setSavedAddresses(list);
        const def = list.find((a) => a.is_default === 1) || list[0];
        if (def && !deliveryAddress) {
          setCustomerName(def.recipient_name || authUser.full_name || '');
          setCustomerPhone(def.phone || authUser.phone || '');
          setDeliveryAddress(`${def.neighborhood}، ${def.full_address}`);
          setDeliveryPostalCode(def.postal_code || '');
          const parsed = parseIranProvinceCity(def.full_address);
          if (parsed) { setDeliveryProvince(parsed.province); setDeliveryCity(parsed.city); }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cartDrawerOpen, authUser]);

  const cartSignature = `${cart.items.map((i) => `${i.productId}:${i.quantity}`).join('|')}#${cart.subtotal}#${deliveryMethod}`;

  const validateDiscountCode = async (rawCode: string, signature: string) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      setDiscountError('کد تخفیف را وارد کنید.');
      return;
    }
    setDiscountBusy(true);
    setDiscountError(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        code: string;
        discountAmount: number;
        subtotal: number;
        shippingFee: number;
        totalAmount: number;
        occasion: string;
      }>('/api/v1/cart/discount-code', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setAppliedDiscount({
        code: res.code || code,
        discountAmount: res.discountAmount,
        subtotal: res.subtotal,
        shippingFee: res.shippingFee,
        totalAmount: res.totalAmount,
        occasion: res.occasion || '',
        cartSignature: signature,
      });
      setDiscountInput(res.code || code);
    } catch (err) {
      // Exact server reason (expired, exhausted, minimum order, ...).
      setAppliedDiscount(null);
      setDiscountError(err instanceof Error ? err.message : 'اعمال کد تخفیف انجام نشد.');
    } finally {
      setDiscountBusy(false);
    }
  };

  // Any cart change invalidates the quoted discount: re-check with the
  // server so the shown total is never a stale client-side guess.
  useEffect(() => {
    if (!appliedDiscount || discountBusy) return;
    if (cart.items.length === 0) {
      setDiscountInput(appliedDiscount.code);
      setAppliedDiscount(null);
      return;
    }
    if (appliedDiscount.cartSignature !== cartSignature) {
      void validateDiscountCode(appliedDiscount.code, cartSignature);
    }
    // validateDiscountCode is intentionally re-created per render; the
    // signature comparison above is the real guard against loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedDiscount, cartSignature, cart.items.length, discountBusy]);

  const dialogRef = useDialogFocus(cartDrawerOpen, closeCartDrawer);

  useEffect(() => {
    if (!cartDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSuccessInfo(null);
        closeCartDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cartDrawerOpen, closeCartDrawer]);

  if (!cartDrawerOpen) return null;

  const shippingPreview =
    deliveryMethod === 'salon_pickup' || cart.subtotal === 0 || cart.subtotal >= 1_500_000
      ? 0
      : 150_000;
  const totalPreview = appliedDiscount
    ? appliedDiscount.totalAmount
    : cart.subtotal + shippingPreview;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    // Browser autofill may fill fields without React state catching up;
    // submit exactly what the user sees in the form.
    const form = e.currentTarget as HTMLFormElement;
    const get = (n: string) =>
      (form.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)?.value?.trim() ?? '';
    const name = get('name') || customerName;
    const phone = get('tel') || customerPhone;
    const email = get('email') || customerEmail;
    const province = get('state') || deliveryProvince;
    const city = get('city') || deliveryCity;
    const street = get('street-address') || deliveryAddress;
    const postalCode = normalizePostalCode(get('postal-code') || deliveryPostalCode);
    if (deliveryMethod === 'city_courier' && !isValidIranProvinceCity(province, city)) {
      setErrorMsg('استان و شهر تحویل را از فهرست کشویی انتخاب کنید.');
      return;
    }
    if (!isValidPostalCode(postalCode)) {
      setErrorMsg('کد پستی باید ۱۰ رقم باشد.');
      return;
    }
    if (!acceptedPaymentTerms) {
      setErrorMsg('برای ثبت سفارش، قوانین پرداخت و مرجوعی را مطالعه و تأیید کنید.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await checkoutCart({
        customerName: name.trim(),
        customerPhone: phone.trim(),
        customerEmail: email.trim() || undefined,
        deliveryMethod,
        deliveryProvince: deliveryMethod === 'city_courier' ? province : undefined,
        deliveryCity: deliveryMethod === 'city_courier' ? city : undefined,
        deliveryPostalCode: postalCode || undefined,
        deliveryAddress:
          deliveryMethod === 'salon_pickup'
            ? street.trim() || 'تحویل حضوری در سالن'
            : composeIranAddress({ province, city, address: street, postalCode }),
        ...(appliedDiscount ? { discountCode: appliedDiscount.code } : {}),
        ...botPayload,
      });
      setSuccessInfo(res);
      setAppliedDiscount(null);
      setDiscountInput('');
      setDiscountError(null);
      setBotResetKey((k) => k + 1);
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'ثبت سفارش با خطا مواجه شد.');
      // The code may have expired or hit its cap meanwhile; refresh or
      // drop it so the next attempt shows server-true amounts.
      if (appliedDiscount) {
        void validateDiscountCode(appliedDiscount.code, cartSignature);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="سبد خرید"
    >
      <div
        onClick={closeCartDrawer}
        className="absolute inset-0 bg-surface/80 backdrop-blur-sm"
      />
      <aside className="ay-cart-drawer relative w-full max-w-md bg-surface-container-high border-r border-outline h-full flex flex-col z-10">
        <div className="px-gutter-lg py-4 border-b border-outline-variant flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-title-lg" aria-hidden="true">
              shopping_bag
            </span>
            <h2 className="font-title text-title-md text-pearl">
              سبد خرید ({toFaDigits(cart.items.reduce((s, i) => s + i.quantity, 0))})
            </h2>
          </div>
          {cart.items.length > 0 && !successInfo && (
            <button
              type="button"
              disabled={clearingCart}
              onClick={() => setConfirmClearCart(true)}
              aria-label="خالی‌کردن تمام سبد خرید"
              className="btn-press ms-auto min-h-[44px] px-3 sm:px-4 rounded-full border border-error/45 bg-error/10 text-error font-label text-[12.5px] sm:text-label-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-error/18 disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px] shrink-0" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>
              {clearingCart ? 'در حال خالی‌کردن…' : 'خالی‌کردن سبد'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSuccessInfo(null);
              closeCartDrawer();
            }}
            aria-label="بستن سبد خرید"
            className="w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant text-secondary hover:text-primary flex items-center justify-center"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-gutter-lg flex flex-col gap-4">
          {successInfo ? (
            <div className="bg-[#10b981]/12 border border-[#34d399]/45 rounded-xl p-4 sm:p-gutter-lg flex flex-col gap-3 shadow-[0_12px_30px_-16px_rgba(16,185,129,0.45)]">
              <div className="flex items-center gap-2 text-[#34d399]">
                <span className="material-symbols-outlined" aria-hidden="true">
                  check_circle
                </span>
                <h3 className="font-title text-title-md text-[#86efac]">سفارش با موفقیت ثبت شد</h3>
              </div>
              <p className="font-body text-body-md text-pearl">
                کد گروه سفارش: <strong dir="ltr">{successInfo.groupCode}</strong>
              </p>
              <p className="font-body text-body-md text-on-surface-variant">
                کدهای پیگیری: <span dir="ltr">{successInfo.orderCodes.join(' , ')}</span>
              </p>
              {successInfo.discountCode && (successInfo.discountAmount ?? 0) > 0 && (
                <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                  کد تخفیف <strong dir="ltr">{successInfo.discountCode}</strong> اعمال شد و{' '}
                  {formatToman(successInfo.discountAmount ?? 0)} از مبلغ سفارش کم شد.
                </p>
              )}
              <p className="font-label text-label-md text-[#34d399] tabular-nums">
                مبلغ کل: {formatToman(successInfo.totalAmount)} — برای پرداخت کارت‌به‌کارت و ارسال رسید، وارد ربات رسمی فروشگاه شوید. موجودی تا پایان مهلت پرداخت برای شما رزرو است.
              </p>
              <div className="flex flex-col gap-2 pt-2">
                <a
                  href={
                    successInfo.telegramStartPayload
                      ? buildTelegramStartUrl(siteSettings, successInfo.telegramStartPayload)
                      : resolveTelegramBotUrl(
                          siteSettings,
                          `پرداخت سفارش ${successInfo.groupCode} (${successInfo.orderCodes.join('، ')}) - مبلغ ${formatToman(successInfo.totalAmount)}`
                        )
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-cta-telegram ay-cart-checkout-secondary min-h-[50px] py-2.5 px-4 rounded-2xl font-label text-label-md font-bold inline-flex items-center justify-center gap-2 text-center leading-snug"
                >
                  <PlatformLogo platform="telegram" size="xs" />
                  <span>{siteSettings.appearance.storeTelegramPaymentLabel || 'پرداخت محصول در ربات تلگرام'}</span>
                </a>
                <Link
                  to="/account"
                  onClick={() => {
                    setSuccessInfo(null);
                    closeCartDrawer();
                  }}
                  className="btn-cta-glass ay-cart-checkout-secondary min-h-[48px] px-4 rounded-2xl font-label text-label-md inline-flex items-center justify-center"
                >
                  مشاهده سفارش‌های من
                </Link>
              </div>
            </div>
          ) : cart.items.length === 0 ? (
            <div className="py-12 text-center flex flex-col items-center gap-3">
              <span className="material-symbols-outlined text-display-lg text-on-surface-variant" aria-hidden="true">
                shopping_cart
              </span>
              <p className="font-title text-title-md text-pearl">سبد خرید شما خالی است</p>
              <p className="font-body text-body-md text-on-surface-variant">
                محصولات انبار مرکزی یا سالن‌های همکار را به سبد اضافه کنید.
              </p>
              <Link
                to="/store"
                onClick={closeCartDrawer}
                className="ay-cart-checkout-secondary min-h-[48px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center"
              >
                ورود به فروشگاه
              </Link>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3">
                {cart.items.map((item) => (
                  <div
                    key={item.productId}
                    className="bg-surface-container-low border border-outline-variant rounded-lg p-3 flex flex-wrap items-center gap-3"
                  >
                    <ProductImage
                      src={item.image}
                      alt={item.name}
                      compact
                      className="w-16 h-16 rounded-md border border-outline-variant shrink-0"
                    />
                    <div className="flex-1 min-w-[120px]">
                      <h3 className="ay-cart-item-name font-title text-pearl line-clamp-2 break-words">{item.name}</h3>
                      <p className="ay-cart-item-seller font-label text-on-surface-variant truncate">
                        {item.sellerName}
                      </p>
                      <span className="ay-cart-item-price font-title text-primary tabular-nums">
                        {formatToman(item.lineTotal)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 max-[380px]:w-full max-[380px]:justify-end">
                      <button
                        type="button"
                        disabled={busyItemId === item.productId}
                        onClick={async () => {
                          if (busyItemId === item.productId) return;
                          setBusyItemId(item.productId);
                          try {
                            await updateCartQty(item.productId, item.quantity - 1);
                          } finally {
                            setBusyItemId(null);
                          }
                        }}
                        className="ay-cart-qty-btn w-11 h-11 rounded-full bg-surface-container-low border border-outline text-pearl text-label-md flex items-center justify-center disabled:opacity-40"
                        aria-label="کاهش تعداد"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-label text-label-md text-pearl tabular-nums">
                        {toFaDigits(item.quantity)}
                      </span>
                      <button
                        type="button"
                        disabled={item.quantity >= item.stockQty || busyItemId === item.productId}
                        onClick={async () => {
                          if (busyItemId === item.productId) return;
                          setBusyItemId(item.productId);
                          try {
                            await updateCartQty(item.productId, item.quantity + 1);
                          } finally {
                            setBusyItemId(null);
                          }
                        }}
                        className="ay-cart-qty-btn w-11 h-11 rounded-full bg-surface-container-low border border-outline text-pearl text-label-md flex items-center justify-center disabled:opacity-40"
                        aria-label="افزایش تعداد"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        disabled={busyItemId === item.productId}
                        onClick={async () => {
                          if (busyItemId === item.productId) return;
                          setBusyItemId(item.productId);
                          try {
                            await removeFromCart(item.productId);
                          } finally {
                            setBusyItemId(null);
                          }
                        }}
                        className="ay-cart-qty-btn ay-cart-remove-btn w-11 h-11 rounded-full text-error hover:bg-error/10 flex items-center justify-center disabled:opacity-40"
                        aria-label="حذف کالا"
                      >
                        <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    redeem
                  </span>
                  <span className="font-title text-title-sm text-pearl">کد تخفیف</span>
                </div>
                {appliedDiscount ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#34d399]/45 bg-[#10b981]/10 px-3 py-2">
                    <p className="font-label text-label-md text-[#86efac] tabular-nums">
                      کد <strong dir="ltr">{appliedDiscount.code}</strong>
                      {appliedDiscount.occasion ? ` (${appliedDiscount.occasion})` : ''} اعمال شد؛{' '}
                      {formatToman(appliedDiscount.discountAmount)} تخفیف گرفتید.
                    </p>
                    <button
                      type="button"
                      disabled={discountBusy}
                      onClick={() => {
                        setAppliedDiscount(null);
                        setDiscountInput('');
                        setDiscountError(null);
                      }}
                      className="min-h-[44px] px-3 rounded-lg font-label text-label-md text-error hover:bg-error/10 disabled:opacity-50"
                    >
                      حذف کد
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <label htmlFor="cart-discount-code" className="sr-only">
                      کد تخفیف
                    </label>
                    <input
                      id="cart-discount-code"
                      dir="ltr"
                      autoComplete="off"
                      maxLength={64}
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value.replace(/\s/g, '').toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void validateDiscountCode(discountInput, cartSignature);
                        }
                      }}
                      placeholder="YALDA1405"
                      className="flex-1 min-w-0 min-h-[44px] px-3 text-left tracking-wider bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={discountBusy || !discountInput.trim()}
                      onClick={() => void validateDiscountCode(discountInput, cartSignature)}
                      className="ay-btn ay-btn-secondary ay-cart-discount-btn min-h-[48px] shrink-0 disabled:opacity-50"
                    >
                      {discountBusy ? 'در حال بررسی…' : 'اعمال کد'}
                    </button>
                  </div>
                )}
                {discountBusy && appliedDiscount && (
                  <p className="font-label text-label-sm text-on-surface-variant" role="status">
                    سبد تغییر کرد؛ مبلغ تخفیف در حال به‌روزرسانی از سرور است…
                  </p>
                )}
                {discountError && (
                  <StatusAlert
                    variant="error"
                    message={discountError}
                    onDismiss={() => setDiscountError(null)}
                  />
                )}
              </div>

              <div className="ay-cart-summary bg-surface-container-low border border-outline-variant rounded-lg p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span>جمع کالاها</span>
                  <span className="tabular-nums">
                    {formatToman(appliedDiscount ? appliedDiscount.subtotal : cart.subtotal)}
                  </span>
                </div>
                {appliedDiscount && (
                  <div className="flex items-center justify-between text-[#34d399]">
                    <span>
                      تخفیف کد <span dir="ltr">{appliedDiscount.code}</span>
                    </span>
                    <span className="tabular-nums">−{formatToman(appliedDiscount.discountAmount)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span>هزینه ارسال</span>
                  <span className="tabular-nums">
                    {(appliedDiscount ? appliedDiscount.shippingFee : shippingPreview) === 0
                      ? 'رایگان'
                      : formatToman(appliedDiscount ? appliedDiscount.shippingFee : shippingPreview)}
                  </span>
                </div>
                {cart.subtotal > 0 && cart.subtotal < 1_500_000 && deliveryMethod !== 'salon_pickup' && (
                  <div className="grid gap-1.5">
                    <p className="font-label text-label-sm text-on-surface-variant">تا ارسال رایگان: {formatToman(1_500_000 - cart.subtotal)}</p>
                    <div className="h-2 rounded-full bg-surface overflow-hidden"><div className="h-full bg-primary transition-all" style={{ width: `${Math.min(100, cart.subtotal / 15_000)}%` }} /></div>
                  </div>
                )}
                <div className="ay-cart-total flex items-center justify-between pt-2 border-t border-outline-variant font-title text-pearl">
                  <span>مبلغ قابل ثبت</span>
                  <span className="text-primary tabular-nums">{formatToman(totalPreview)}</span>
                </div>
                {appliedDiscount && (
                  <p className="font-label text-label-sm text-on-surface-variant">
                    مبلغ نهایی بالا را سرور با کد تخفیف محاسبه کرده است و همان مبلغ در سفارش ثبت
                    می‌شود.
                  </p>
                )}
              </div>

              {!authUser ? (
                <div className="bg-surface-container-low border border-[#e5c158]/45 rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-start gap-2.5">
                    <span className="material-symbols-outlined text-title-md text-[#f0d680] shrink-0 mt-0.5" aria-hidden="true">
                      account_circle
                    </span>
                    <div className="flex flex-col gap-1">
                      <p className="font-title text-title-sm text-pearl">
                        برای نهایی‌کردن سفارش، وارد شوید یا حساب بسازید
                      </p>
                      <p className="font-body text-body-sm text-on-surface-variant">
                        سبد شما حفظ می‌شود. سفارش، کد رهگیری و نشانی‌ها با حساب کاربری به‌صورت امن ذخیره می‌شوند؛ تا آن موقع می‌توانید به‌عنوان مهمان به گشت‌وگذار ادامه دهید.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to="/register?next=%2Fstore"
                      onClick={closeCartDrawer}
                      className="ay-btn ay-btn-primary ay-btn-sm"
                    >
                      ساخت حساب جدید
                    </Link>
                    <Link
                      to="/login?next=%2Fstore"
                      onClick={closeCartDrawer}
                      className="ay-btn ay-btn-secondary ay-btn-sm"
                    >
                      ورود به حساب
                    </Link>
                  </div>
                  <button
                    type="button"
                    onClick={closeCartDrawer}
                    className="ay-btn ay-btn-ghost ay-btn-sm w-full"
                  >
                    ادامه به‌عنوان مهمان و دیدن محصولات
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCheckout} className="flex flex-col gap-3 pt-2 border-t border-outline-variant">
                  <h3 className="font-title text-title-md text-pearl">تکمیل سفارش</h3>
                  {errorMsg && (
                    <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
                  )}
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cart-name" className="font-label text-label-sm text-on-surface">
                      نام و نام خانوادگی تحویل‌گیرنده
                    </label>
                    <input
                      id="cart-name" name="name"
                      type="text"
                      required
                      value={customerName} autoComplete="shipping name"
                      onChange={(e) => setCustomerName(e.target.value)}
                      onInput={(e) => setCustomerName((e.target as HTMLInputElement).value)}
                      placeholder="مثلاً علی رضایی"
                      className="min-h-[42px] px-3 bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cart-phone" className="font-label text-label-sm text-on-surface">
                      شماره موبایل
                    </label>
                    <input
                      id="cart-phone" name="tel" inputMode="tel"
                      type="tel"
                      required
                      dir="ltr"
                      value={customerPhone} autoComplete="shipping tel"
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      onInput={(e) => setCustomerPhone((e.target as HTMLInputElement).value)}
                      placeholder="09171234567"
                      className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      برای هماهنگی ارسال با ۱۱ رقم و شروع با ۰۹ وارد کنید.
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDeliveryMethod('city_courier')}
                      className={`ay-cart-delivery-btn min-h-[46px] px-2 rounded-xl border font-label text-label-sm font-bold ${
                        deliveryMethod === 'city_courier'
                          ? 'bg-primary/15 border-primary text-primary'
                          : 'bg-surface-container-low border-outline-variant text-pearl'
                      }`}
                    >
                      پیک شهری شیراز
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryMethod('salon_pickup')}
                      className={`ay-cart-delivery-btn min-h-[46px] px-2 rounded-xl border font-label text-label-sm font-bold ${
                        deliveryMethod === 'salon_pickup'
                          ? 'bg-primary/15 border-primary text-primary'
                          : 'bg-surface-container-low border-outline-variant text-pearl'
                      }`}
                    >
                      تحویل حضوری
                    </button>
                  </div>
                  {authUser && savedAddresses.length > 0 && deliveryMethod === 'city_courier' && (
                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-label-sm text-on-surface-variant">انتخاب سریع نشانی ذخیره‌شده:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {savedAddresses.map((addr) => (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => {
                              setCustomerName(addr.recipient_name || customerName);
                              setCustomerPhone(addr.phone || customerPhone);
                              setDeliveryAddress(`${addr.neighborhood}، ${addr.full_address}`);
                              setDeliveryPostalCode(addr.postal_code || '');
                              const parsed = parseIranProvinceCity(addr.full_address);
                              if (parsed) { setDeliveryProvince(parsed.province); setDeliveryCity(parsed.city); }
                            }}
                            className="min-h-[36px] px-3 rounded-lg bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                          >
                            {addr.title} · {addr.neighborhood}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cart-email" className="font-label text-label-sm text-on-surface">
                      ایمیل (اختیاری)
                    </label>
                    <input
                      id="cart-email" name="email" type="email" dir="ltr"
                      value={customerEmail} autoComplete="shipping email"
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      onInput={(e) => setCustomerEmail((e.target as HTMLInputElement).value)}
                      placeholder="name@example.com"
                      className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  {deliveryMethod === 'city_courier' && (
                    <IranProvinceCityFields
                      idPrefix="cart"
                      province={deliveryProvince}
                      city={deliveryCity}
                      onProvinceChange={setDeliveryProvince}
                      onCityChange={setDeliveryCity}
                      selectClassName="w-full min-h-[44px] px-3 bg-surface-container-low border border-outline rounded-md text-on-surface focus:border-primary focus:outline-none"
                    />
                  )}
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cart-address" className="font-label text-label-sm text-on-surface">
                      {deliveryMethod === 'salon_pickup'
                        ? 'توضیحات تحویل حضوری (اختیاری)'
                        : 'آدرس تحویل در شیراز'}
                    </label>
                    <textarea
                      id="cart-address" name="street-address"
                      rows={2}
                      required={deliveryMethod === 'city_courier'}
                      value={deliveryAddress} autoComplete="shipping street-address"
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      onInput={(e) => setDeliveryAddress((e.target as HTMLTextAreaElement).value)}
                      placeholder={
                        deliveryMethod === 'salon_pickup'
                          ? 'مثلاً ساعت مراجعه یا نام تحویل‌گیرنده'
                          : 'خیابان، کوچه، پلاک و واحد'
                      }
                      className="p-3 bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {deliveryMethod === 'salon_pickup'
                        ? 'اگر نکته خاصی برای زمان مراجعه دارید بنویسید.'
                        : 'نشانی دقیق در محدوده شیراز را بنویسید تا پیک راحت‌تر برسد.'}
                    </span>
                  </div>
                  {deliveryMethod === 'city_courier' && (
                    <div className="flex flex-col gap-1">
                      <label htmlFor="cart-postal" className="font-label text-label-sm text-on-surface">
                        کد پستی (اختیاری)
                      </label>
                      <input
                        id="cart-postal" name="postal-code" autoComplete="shipping postal-code" inputMode="numeric"
                        maxLength={10} pattern="[0-9۰-۹٠-٩]{10}" title="کد پستی ۱۰ رقمی" dir="ltr"
                        value={deliveryPostalCode}
                        onChange={(e) => setDeliveryPostalCode(e.target.value)}
                        onInput={(e) => setDeliveryPostalCode((e.target as HTMLInputElement).value)}
                        placeholder="1234567890"
                        className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                  )}
                  <div className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant font-label text-label-sm text-on-surface-variant flex items-center justify-between gap-2">
                    <span>
                      {securityConfig.onlinePaymentEnabled
                        ? 'پرداخت آنلاین از درگاه رسمی'
                        : 'پرداخت کارت‌به‌کارت در ربات رسمی تلگرام فروشگاه پس از ثبت سفارش'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openLegalModal('payment')}
                      className="text-primary hover:underline shrink-0"
                    >
                      قوانین پرداخت
                    </button>
                  </div>
                  <label className="flex items-start gap-2.5 min-h-[44px] cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={acceptedPaymentTerms}
                      onChange={(e) => setAcceptedPaymentTerms(e.target.checked)}
                      className="w-5 h-5 mt-0.5 shrink-0 accent-[#19e6e6]"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant leading-relaxed">
                      مبلغ نهایی، هزینه ارسال و{' '}
                      <button
                        type="button"
                        onClick={() => openLegalModal('payment')}
                        className="text-primary hover:underline"
                      >
                        قوانین پرداخت و مرجوعی
                      </button>{' '}
                      را مطالعه کردم و می‌پذیرم.
                    </span>
                  </label>
                  <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />
                  <button
                    type="submit"
                    disabled={submitting || discountBusy}
                    className="btn-cta-emerald ay-cart-checkout-btn min-h-[54px] rounded-2xl font-label text-label-lg font-extrabold disabled:opacity-60"
                  >
                    {submitting ? 'در حال ثبت سفارش...' : 'ثبت نهایی سفارش'}
                  </button>
                  <a
                    href={resolveTelegramBotUrl(
                      siteSettings,
                      `پرداخت سبد خرید (${cart.items.map((i) => `${i.name} × ${i.quantity}`).join('، ')}) - مبلغ ${formatToman(totalPreview)}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-cta-telegram ay-cart-checkout-secondary min-h-[50px] py-2.5 px-4 rounded-2xl font-label text-label-md font-bold inline-flex items-center justify-center gap-2 text-center leading-snug"
                  >
                    <PlatformLogo platform="telegram" size="xs" />
                    <span>{siteSettings.appearance.storeTelegramPaymentLabel || 'پرداخت محصول در ربات تلگرام'}</span>
                  </a>
                </form>
              )}
            </>
          )}
        </div>
      </aside>
      {confirmClearCart && (
        <ConfirmDialog
          title="همه محصولات سبد خرید حذف شوند؟"
          body="با خالی‌کردن سبد، تمام محصولات و تعدادهای انتخاب‌شده حذف می‌شوند و مبلغ سبد صفر می‌شود. سفارش‌های قبلی شما تغییری نمی‌کنند."
          confirmLabel="بله، تمام سبد را خالی کن"
          cancelLabel="سبد خرید بماند"
          busy={clearingCart}
          onCancel={() => setConfirmClearCart(false)}
          onConfirm={() => {
            void (async () => {
              setClearingCart(true);
              setErrorMsg(null);
              try {
                await clearCart();
                setAppliedDiscount(null);
                setDiscountInput('');
                setConfirmClearCart(false);
              } catch (err) {
                setErrorMsg(err instanceof Error ? err.message : 'خالی‌کردن سبد انجام نشد.');
                setConfirmClearCart(false);
              } finally {
                setClearingCart(false);
              }
            })();
          }}
        />
      )}
    </div>
  );
}
