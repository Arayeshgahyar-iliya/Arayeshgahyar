import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusAlert } from './StatusAlert';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits } from '../data/mockData';
import { apiFetch, type BotProtectionPayload, type DeliveryMethod, type UserAddressItem } from '../lib/api';
import { resolveTelegramBotUrl } from '../lib/telegram';
import { BotProtectionWidget } from './BotProtectionWidget';
import { PlatformLogo } from './PlatformLogo';
import { SafeImage } from './SafeImage';

export function CartDrawer() {
  const {
    cart,
    cartDrawerOpen,
    closeCartDrawer,
    updateCartQty,
    removeFromCart,
    checkoutCart,
    authUser,
    featureFlags,
    openLegalModal,
    securityConfig,
    siteSettings,
  } = useApp();

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('city_courier');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);
  const [savedAddresses, setSavedAddresses] = useState<UserAddressItem[]>([]);
  const [successInfo, setSuccessInfo] = useState<{
    orderCodes: string[];
    groupCode: string;
    totalAmount: number;
  } | null>(null);

  useEffect(() => {
    if (authUser) {
      if (!customerName && authUser.full_name) setCustomerName(authUser.full_name);
      if (!customerPhone && authUser.phone) setCustomerPhone(authUser.phone);
    }
  }, [authUser, customerName, customerPhone]);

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
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cartDrawerOpen, authUser]);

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
      : 65_000;
  const totalPreview = cart.subtotal + shippingPreview;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await checkoutCart({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryMethod,
        deliveryAddress:
          deliveryMethod === 'salon_pickup'
            ? deliveryAddress.trim() || 'تحویل حضوری در سالن'
            : deliveryAddress.trim(),
        ...botPayload,
      });
      setSuccessInfo(res);
      setBotResetKey((k) => k + 1);
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'ثبت سفارش با خطا مواجه شد.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="سبد خرید"
    >
      <div
        onClick={closeCartDrawer}
        className="absolute inset-0 bg-surface/80 backdrop-blur-sm"
      />
      <aside className="relative w-full max-w-md bg-surface-container-low border-r border-outline h-full flex flex-col z-10">
        <div className="px-gutter-lg py-4 border-b border-outline-variant flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-title-lg" aria-hidden="true">
              shopping_bag
            </span>
            <h2 className="font-title text-title-md text-pearl">
              سبد خرید ({toFaDigits(cart.items.reduce((s, i) => s + i.quantity, 0))})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setSuccessInfo(null);
              closeCartDrawer();
            }}
            aria-label="بستن سبد خرید"
            className="w-10 h-10 rounded-full bg-surface-container border border-outline-variant text-secondary hover:text-primary flex items-center justify-center"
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
              <p className="font-label text-label-md text-[#34d399] tabular-nums">
                مبلغ کل: {formatToman(successInfo.totalAmount)} (قابل پرداخت در ربات تلگرام یا هنگام تحویل)
              </p>
              <div className="flex flex-col gap-2 pt-2">
                <a
                  href={resolveTelegramBotUrl(
                    siteSettings,
                    `پرداخت سفارش ${successInfo.groupCode} (${successInfo.orderCodes.join('، ')}) - مبلغ ${formatToman(successInfo.totalAmount)}`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-cta-telegram min-h-[44px] py-2.5 px-4 rounded-xl font-label text-label-md inline-flex items-center justify-center gap-2 text-center leading-snug"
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
                  className="btn-cta-glass min-h-[40px] px-4 rounded-xl font-label text-label-md inline-flex items-center justify-center"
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
                className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center"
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
                    className="bg-surface-container border border-outline-variant rounded-lg p-3 flex items-center gap-3"
                  >
                    <SafeImage
                      src={item.image}
                      alt={item.name}
                      className="w-16 h-16 rounded-md object-cover border border-outline-variant shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <h3 className="font-title text-label-lg text-pearl truncate">{item.name}</h3>
                      <p className="font-label text-label-sm text-on-surface-variant truncate">
                        {item.sellerName}
                      </p>
                      <span className="font-label text-label-md text-primary tabular-nums">
                        {formatToman(item.lineTotal)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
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
                        className="w-9 h-9 rounded-full bg-surface-container-low border border-outline text-pearl text-label-md flex items-center justify-center disabled:opacity-40"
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
                        className="w-9 h-9 rounded-full bg-surface-container-low border border-outline text-pearl text-label-md flex items-center justify-center disabled:opacity-40"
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
                        className="w-9 h-9 rounded-full text-error hover:bg-error/10 flex items-center justify-center disabled:opacity-40"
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

              <div className="bg-surface-container border border-outline-variant rounded-lg p-3 flex flex-col gap-2 text-body-md">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span>جمع کالاها</span>
                  <span className="tabular-nums">{formatToman(cart.subtotal)}</span>
                </div>
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span>هزینه ارسال</span>
                  <span className="tabular-nums">
                    {shippingPreview === 0 ? 'رایگان' : formatToman(shippingPreview)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-outline-variant font-title text-pearl">
                  <span>مبلغ قابل ثبت</span>
                  <span className="text-primary tabular-nums">{formatToman(totalPreview)}</span>
                </div>
              </div>

              {!authUser ? (
                <div className="bg-surface-container border border-[#e5c158]/45 rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-start gap-2.5">
                    <span className="material-symbols-outlined text-title-md text-[#f0d680] shrink-0 mt-0.5" aria-hidden="true">
                      account_circle
                    </span>
                    <div className="flex flex-col gap-1">
                      <p className="font-title text-title-sm text-pearl">
                        برای نهایی‌کردن سفارش ابتدا وارد حساب شوید
                      </p>
                      <p className="font-body text-body-sm text-on-surface-variant">
                        سفارش شما، کد رهگیری ارسال و نشانی‌ها فقط با حساب کاربری به‌صورت امن ذخیره می‌شوند.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to="/register?next=%2Fstore"
                      onClick={closeCartDrawer}
                      className="min-h-[42px] px-3 rounded-xl bg-primary text-on-primary font-label text-label-sm inline-flex items-center justify-center"
                    >
                      ساخت حساب جدید
                    </Link>
                    <Link
                      to="/login?next=%2Fstore"
                      onClick={closeCartDrawer}
                      className="min-h-[42px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm inline-flex items-center justify-center hover:border-primary"
                    >
                      ورود به حساب
                    </Link>
                  </div>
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
                      id="cart-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="مثلاً علی رضایی"
                      className="min-h-[42px] px-3 bg-surface-container border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cart-phone" className="font-label text-label-sm text-on-surface">
                      شماره موبایل
                    </label>
                    <input
                      id="cart-phone"
                      type="tel"
                      required
                      dir="ltr"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="09171234567"
                      className="min-h-[42px] px-3 text-right bg-surface-container border border-outline rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      برای هماهنگی ارسال با ۱۱ رقم و شروع با ۰۹ وارد کنید.
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDeliveryMethod('city_courier')}
                      className={`min-h-[40px] px-2 rounded-lg border font-label text-label-sm ${
                        deliveryMethod === 'city_courier'
                          ? 'bg-primary/15 border-primary text-primary'
                          : 'bg-surface-container border-outline-variant text-pearl'
                      }`}
                    >
                      پیک شهری شیراز
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryMethod('salon_pickup')}
                      className={`min-h-[40px] px-2 rounded-lg border font-label text-label-sm ${
                        deliveryMethod === 'salon_pickup'
                          ? 'bg-primary/15 border-primary text-primary'
                          : 'bg-surface-container border-outline-variant text-pearl'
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
                            }}
                            className="min-h-[36px] px-3 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary"
                          >
                            {addr.title} · {addr.neighborhood}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cart-address" className="font-label text-label-sm text-on-surface">
                      {deliveryMethod === 'salon_pickup'
                        ? 'توضیحات تحویل حضوری (اختیاری)'
                        : 'آدرس تحویل در شیراز'}
                    </label>
                    <textarea
                      id="cart-address"
                      rows={2}
                      required={deliveryMethod === 'city_courier'}
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder={
                        deliveryMethod === 'salon_pickup'
                          ? 'مثلاً ساعت مراجعه یا نام تحویل‌گیرنده'
                          : 'خیابان، کوچه، پلاک و واحد'
                      }
                      className="p-3 bg-surface-container border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {deliveryMethod === 'salon_pickup'
                        ? 'اگر نکته خاصی برای زمان مراجعه دارید بنویسید.'
                        : 'نشانی دقیق در محدوده شیراز را بنویسید تا پیک راحت‌تر برسد.'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container border border-outline-variant font-label text-label-sm text-on-surface-variant flex items-center justify-between gap-2">
                    <span>
                      {securityConfig.onlinePaymentEnabled
                        ? 'پرداخت آنلاین از درگاه رسمی'
                        : 'تسویه هنگام تحویل یا پس از هماهنگی ارسال'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openLegalModal('payment')}
                      className="text-primary hover:underline shrink-0"
                    >
                      قوانین پرداخت
                    </button>
                  </div>
                  <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-cta-emerald min-h-[46px] rounded-xl font-label text-label-lg disabled:opacity-60"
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
                    className="btn-cta-telegram min-h-[44px] py-2.5 px-4 rounded-xl font-label text-label-md inline-flex items-center justify-center gap-2 text-center leading-snug"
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
    </div>
  );
}
