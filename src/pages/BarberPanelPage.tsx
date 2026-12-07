import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman, IMAGES, STORE_CATEGORIES, toFaDigits } from '../data/mockData';

type PanelTab =
  | 'appointments'
  | 'services'
  | 'products'
  | 'orders'
  | 'reviews'
  | 'analytics'
  | 'profile'
  | 'verification';

const SIDEBAR_TABS: { id: PanelTab; label: string; mobileLabel: string; icon: string }[] = [
  { id: 'appointments', label: 'نوبت‌های امروز و درخواست‌ها', mobileLabel: 'نوبت‌ها', icon: 'calendar_today' },
  { id: 'services', label: 'مدیریت خدمات و قیمت', mobileLabel: 'خدمات', icon: 'content_cut' },
  { id: 'products', label: 'مدیریت کالاها', mobileLabel: 'کالاها', icon: 'inventory_2' },
  { id: 'orders', label: 'سفارش‌های فروشگاه', mobileLabel: 'سفارشات', icon: 'local_shipping' },
  { id: 'reviews', label: 'نظرات و امتیاز', mobileLabel: 'نظرات', icon: 'star' },
  { id: 'analytics', label: 'آمار و گزارش', mobileLabel: 'آمار', icon: 'bar_chart' },
  { id: 'profile', label: 'پروفایل، گالری و ساعت کاری', mobileLabel: 'پروفایل', icon: 'storefront' },
  { id: 'verification', label: 'وضعیت تأیید مرکز', mobileLabel: 'تأیید', icon: 'verified_user' },
];

export default function BarberPanelPage() {
  const {
    barberRequests,
    updateBarberRequestStatus,
    barberServices,
    updateBarberService,
    products,
    addBarberProduct,
    storeOrders,
    updateStoreOrderStatus,
  } = useApp();

  const [activeTab, setActiveTab] = useState<PanelTab>('appointments');

  // Services editable state
  const [serviceDrafts, setServiceDrafts] = useState<Record<string, { mins: string; price: string }>>(
    () =>
      Object.fromEntries(
        barberServices.map((s) => [s.id, { mins: String(s.durationMins), price: String(s.price) }])
      )
  );
  const [servicesSaved, setServicesSaved] = useState(false);

  // Add Product modal state
  const [addProdOpen, setAddProdOpen] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdCategory, setNewProdCategory] = useState(STORE_CATEGORIES[1].id);

  // Complaint reply state
  const [complaintReply, setComplaintReply] = useState('');
  const [replySubmitted, setReplySubmitted] = useState(false);

  const ariaProducts = useMemo(
    () => products.filter((p) => p.sellerId === 'aria'),
    [products]
  );

  const ariaOrders = useMemo(
    () => storeOrders.filter((o) => o.sellerId === 'aria'),
    [storeOrders]
  );

  const handleSaveService = (id: string) => {
    const draft = serviceDrafts[id];
    if (!draft) return;
    const mins = Math.max(5, parseInt(draft.mins, 10) || 30);
    const price = Math.max(10000, parseInt(draft.price, 10) || 100000);
    updateBarberService(id, mins, price);
    setServicesSaved(true);
    setTimeout(() => setServicesSaved(false), 2000);
  };

  const handleAddProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newProdName.trim();
    const numericPrice = parseInt(newProdPrice.replace(/[^\d]/g, ''), 10) || 350000;
    if (!cleanName) return;
    addBarberProduct(cleanName, numericPrice, newProdCategory);
    setNewProdName('');
    setNewProdPrice('');
    setAddProdOpen(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface pb-20 lg:pb-0">
      {/* Demo Banner */}
      <div className="bg-primary/15 border-b border-primary/40 px-4 py-2 text-center">
        <span className="font-label text-label-md text-primary">
          نسخه نمایشی پنل آرایشگر — تمام داده‌ها و اقدامات به‌صورت نمونه و سمت کاربر هستند
        </span>
      </div>

      {/* Top Bar */}
      <header className="sticky top-0 z-40 w-full bg-surface/80 backdrop-blur-md border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg h-[68px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5 font-title text-title-md text-pearl">
              <SafeImage
                src={IMAGES.logo}
                alt="لوگوی آرایشگاه‌یار"
                className="w-9 h-9 rounded-full object-cover border border-primary/40 shrink-0"
              />
              <span>آرایشگاه‌یار</span>
            </Link>
            <span className="text-outline">|</span>
            <span className="font-label text-label-lg text-primary">پنل باربرشاپ آریا</span>
          </div>
          <div className="flex items-center gap-3">
            <VerifiedBadge className="hidden sm:inline-flex" />
            <Link
              to="/"
              className="min-h-[40px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-md inline-flex items-center hover:border-primary"
            >
              مشاهده سایت
            </Link>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-6 grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-1.5 bg-surface-container-low border border-outline-variant rounded-xl p-3 sticky top-24">
          <div className="px-3 py-2.5 border-b border-outline-variant mb-1 flex items-center gap-2.5">
            <SafeImage
              src={IMAGES.logo}
              alt="لوگوی آرایشگاه‌یار"
              className="w-9 h-9 rounded-full object-cover border border-primary/50 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-title text-title-md text-pearl truncate">آرایشگاه‌یار</p>
              <p className="font-label text-label-sm text-primary truncate">پنل اختصاصی آرایشگر</p>
            </div>
          </div>
          {SIDEBAR_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-3.5 rounded-md font-label text-label-md flex items-center gap-2.5 text-right transition-colors ${
                  active
                    ? 'bg-primary/15 text-primary'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-pearl'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Panel Area */}
        <main className="lg:col-span-9 min-w-0 flex flex-col gap-gutter-lg">
          {/* 1. Today's Appointments & New Requests */}
          {activeTab === 'appointments' && (
            <section className="flex flex-col gap-gutter-md">
              <h1 className="font-headline text-headline-md text-pearl">
                نوبت‌های امروز و درخواست‌های جدید
              </h1>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                {barberRequests.map((req) => (
                  <article
                    key={req.id}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-title text-title-md text-pearl">{req.customerName}</h2>
                      {req.status === 'pending' && (
                        <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                          درخواست جدید
                        </span>
                      )}
                      {req.status === 'approved' && (
                        <span className="px-2.5 py-0.5 rounded-full bg-primary/20 border border-primary/40 text-primary font-label text-label-sm">
                          تأیید شد
                        </span>
                      )}
                      {req.status === 'rejected' && (
                        <span className="px-2.5 py-0.5 rounded-full bg-error/15 text-error font-label text-label-sm">
                          رد شد
                        </span>
                      )}
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                      {req.servicesText} • {req.dateTimeText}
                    </p>
                    <div className="flex items-center justify-between text-label-sm text-on-surface-variant">
                      <span>آرایشگر: {req.barberName}</span>
                      <span className="text-primary tabular-nums">{formatToman(req.price)}</span>
                    </div>
                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => updateBarberRequestStatus(req.id, 'approved')}
                        className="flex-1 min-h-[44px] rounded-full bg-primary text-on-primary font-label text-label-md"
                      >
                        تأیید نوبت
                      </button>
                      <button
                        type="button"
                        onClick={() => updateBarberRequestStatus(req.id, 'rejected')}
                        className="flex-1 min-h-[44px] rounded-full bg-surface-container-low border border-outline text-error font-label text-label-md"
                      >
                        رد درخواست
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 2. Services & Prices Table */}
          {activeTab === 'services' && (
            <section className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="font-headline text-headline-md text-pearl">مدیریت خدمات و قیمت</h2>
                {servicesSaved && (
                  <span className="px-3 py-1 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                    تغییرات ذخیره شد
                  </span>
                )}
              </div>
              <div className="bg-surface-container border border-outline-variant rounded-lg overflow-x-auto">
                <table className="w-full text-right text-body-md">
                  <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-md">
                    <tr>
                      <th className="p-4">نام خدمت</th>
                      <th className="p-4">مدت (دقیقه)</th>
                      <th className="p-4">قیمت (تومان)</th>
                      <th className="p-4">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant tabular-nums">
                    {barberServices.map((svc) => {
                      const draft = serviceDrafts[svc.id] || {
                        mins: String(svc.durationMins),
                        price: String(svc.price),
                      };
                      return (
                        <tr key={svc.id}>
                          <td className="p-4 text-pearl font-medium">{svc.name}</td>
                          <td className="p-4">
                            <input
                              type="number"
                              value={draft.mins}
                              onChange={(e) =>
                                setServiceDrafts((prev) => ({
                                  ...prev,
                                  [svc.id]: { ...draft, mins: e.target.value },
                                }))
                              }
                              className="w-20 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-pearl focus:border-primary focus:outline-none"
                            />
                          </td>
                          <td className="p-4">
                            <input
                              type="number"
                              step={10000}
                              value={draft.price}
                              onChange={(e) =>
                                setServiceDrafts((prev) => ({
                                  ...prev,
                                  [svc.id]: { ...draft, price: e.target.value },
                                }))
                              }
                              className="w-32 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-primary focus:border-primary focus:outline-none"
                            />
                          </td>
                          <td className="p-4">
                            <button
                              type="button"
                              onClick={() => handleSaveService(svc.id)}
                              className="min-h-[38px] px-4 rounded-full bg-primary/15 border border-primary/50 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors"
                            >
                              ذخیره
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 3. Products Management */}
          {activeTab === 'products' && (
            <section className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <h2 className="font-headline text-headline-md text-pearl">مدیریت کالاها</h2>
                <button
                  type="button"
                  onClick={() => setAddProdOpen(true)}
                  className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    add
                  </span>
                  <span>افزودن کالا</span>
                </button>
              </div>
              <div className="bg-surface-container border border-outline-variant rounded-lg divide-y divide-outline-variant">
                {ariaProducts.map((prod) => (
                  <div key={prod.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-title text-title-md text-pearl">{prod.name}</p>
                      <span className="text-label-md text-primary tabular-nums">
                        {formatToman(prod.price)} • {prod.category} • کمیسیون پلتفرم: {toFaDigits(prod.commissionRate)}٪
                      </span>
                    </div>
                    <span className="text-label-sm text-on-surface-variant">موجود</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 3B. Salon Orders Management */}
          {activeTab === 'orders' && (
            <section className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h2 className="font-headline text-headline-md text-pearl">سفارش‌های فروشگاه سالن</h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    سفارش‌های ثبت‌شده برای کالاهای باربرشاپ آریا
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-primary/15 text-primary font-label text-label-sm tabular-nums">
                  {toFaDigits(ariaOrders.length)} سفارش
                </span>
              </div>
              <div className="flex flex-col gap-3">
                {ariaOrders.map((ord) => (
                  <article
                    key={ord.id}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <span dir="ltr" className="font-label text-label-sm text-primary tabular-nums">
                          {ord.orderCode}
                        </span>
                        <h3 className="font-title text-title-md text-pearl">{ord.customerName}</h3>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high font-label text-label-sm text-pearl">
                        {ord.status === 'pending'
                          ? 'در انتظار تأیید'
                          : ord.status === 'confirmed'
                            ? 'در حال آماده‌سازی'
                            : ord.status === 'shipped'
                              ? 'ارسال‌شده با پیک'
                              : ord.status === 'delivered'
                                ? 'تحویل شد'
                                : 'لغوشده'}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">
                      {ord.productName} ({toFaDigits(ord.quantity)} عدد) • مبلغ کل:{' '}
                      <span className="text-pearl tabular-nums">{formatToman(ord.totalPrice)}</span> •{' '}
                      سهم خالص سالن:{' '}
                      <span className="text-primary tabular-nums">{formatToman(ord.sellerPayout)}</span>{' '}
                      (کسر {toFaDigits(ord.commissionRate)}٪ کمیسیون) • {ord.deliveryMethod}
                    </p>
                    <p className="font-label text-label-sm text-on-surface-variant">
                      {ord.deliveryAddress}
                    </p>
                    {ord.status !== 'delivered' && ord.status !== 'canceled' && (
                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        {ord.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => updateStoreOrderStatus(ord.id, 'confirmed', 'تأیید و آماده ارسال توسط سالن')}
                            className="min-h-[38px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm"
                          >
                            تأیید و آماده‌سازی
                          </button>
                        )}
                        {(ord.status === 'pending' || ord.status === 'confirmed') && (
                          <button
                            type="button"
                            onClick={() => updateStoreOrderStatus(ord.id, 'shipped', 'ارسال توسط پیک سالن انجام شد')}
                            className="min-h-[38px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                          >
                            ارسال با پیک
                          </button>
                        )}
                        {ord.status === 'shipped' && (
                          <button
                            type="button"
                            onClick={() => updateStoreOrderStatus(ord.id, 'delivered', 'به مشتری تحویل داده شد')}
                            className="min-h-[38px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                          >
                            ثبت تحویل
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 4. Reviews & Rating */}
          {activeTab === 'reviews' && (
            <section className="flex flex-col gap-gutter-md">
              <h2 className="font-headline text-headline-md text-pearl">نظرات و امتیاز</h2>
              <div className="bg-surface-container border border-outline-variant rounded-lg p-6 flex items-center justify-between">
                <div>
                  <p className="font-display text-display-lg text-pearl tabular-nums">۴٫۸</p>
                  <span className="text-primary font-label text-label-md tabular-nums">
                    {toFaDigits(124)} نظر از مشتریان نوبت‌گرفته
                  </span>
                </div>
                <span className="material-symbols-outlined text-display-lg text-primary" aria-hidden="true">
                  star
                </span>
              </div>
              <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-3">
                <h3 className="font-title text-title-md text-pearl">
                  شکایات و پاسخ به آن‌ها (نمایشی)
                </h3>
                <div className="p-3 rounded-md bg-surface-container-low border border-outline-variant flex flex-col gap-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="font-label text-label-md text-pearl">
                      کد پیگیری: AY-4829 • تأخیر نوبت
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                      {replySubmitted ? 'پاسخ ثبت شد' : 'در حال بررسی'}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-on-surface-variant">
                    لطفاً توضیح خود را برای تیم پشتیبانی آرایشگاه‌یار ثبت نمایید.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={complaintReply}
                      onChange={(e) => setComplaintReply(e.target.value)}
                      placeholder="پاسخ یا توضیح سالن..."
                      className="flex-1 min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (complaintReply.trim()) setReplySubmitted(true);
                      }}
                      className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md shrink-0"
                    >
                      ثبت پاسخ
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 5. Analytics & Reports */}
          {activeTab === 'analytics' && (
            <section className="flex flex-col gap-gutter-md">
              <h2 className="font-headline text-headline-md text-pearl">
                آمار و گزارش هفته جاری (نمونه)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg">
                  <p className="font-label text-label-md text-on-surface-variant mb-1">
                    نوبت‌های ثبت‌شده این هفته
                  </p>
                  <p className="font-display text-headline-lg text-primary tabular-nums">۴۶ نوبت</p>
                  <div className="mt-4 h-24 flex items-end gap-2">
                    <div className="flex-1 bg-primary/40 rounded-t h-[50%]" />
                    <div className="flex-1 bg-primary/60 rounded-t h-[70%]" />
                    <div className="flex-1 bg-primary rounded-t h-[90%]" />
                    <div className="flex-1 bg-primary/70 rounded-t h-[65%]" />
                    <div className="flex-1 bg-primary/80 rounded-t h-[85%]" />
                  </div>
                </div>
                <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg">
                  <p className="font-label text-label-md text-on-surface-variant mb-1">
                    درآمد تخمینی هفته
                  </p>
                  <p className="font-display text-headline-lg text-pearl tabular-nums">
                    ۱۱٬۴۰۰٬۰۰۰ تومان
                  </p>
                  <p className="font-body text-body-md text-primary mt-4">
                    +۱۸٪ نسبت به هفته گذشته
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* 6. Profile, Gallery & Hours */}
          {activeTab === 'profile' && (
            <section className="flex flex-col gap-gutter-md">
              <h2 className="font-headline text-headline-md text-pearl">
                پروفایل، گالری و ساعت کاری
              </h2>
              <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3">
                <p className="font-title text-title-md text-pearl">
                  باربرشاپ آریا — معالی‌آباد، شیراز
                </p>
                <p className="font-body text-body-md text-on-surface-variant">
                  ساعت کاری: شنبه تا چهارشنبه ۱۰:۰۰ تا ۲۲:۰۰ • پنج‌شنبه تا ۲۳:۰۰
                </p>
                <div className="pt-2">
                  <Link
                    to="/salon/aria"
                    className="inline-flex min-h-[42px] px-5 rounded-full bg-surface-container-low border border-outline text-primary font-label text-label-md items-center hover:border-primary"
                  >
                    مشاهده صفحه عمومی سالن
                  </Link>
                </div>
              </div>
            </section>
          )}

          {/* 7. Verification Status */}
          {activeTab === 'verification' && (
            <section className="flex flex-col gap-gutter-md">
              <h2 className="font-headline text-headline-md text-pearl">وضعیت تأیید مرکز</h2>
              <div className="bg-surface-container border border-primary/50 rounded-lg p-gutter-lg flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
                    verified
                  </span>
                  <div>
                    <p className="font-title text-title-lg text-pearl">
                      نشان «آرایشگاه تأییدشده» فعال است
                    </p>
                    <p className="font-body text-body-md text-on-surface-variant">
                      تمام مدارک صنفی و مکانی شما تأیید شده‌اند.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Add Product Modal */}
      {addProdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="افزودن کالا"
        >
          <form
            onSubmit={handleAddProductSubmit}
            className="w-full max-w-md bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-lg text-pearl">افزودن کالای جدید</h3>
              <button
                type="button"
                onClick={() => setAddProdOpen(false)}
                aria-label="بستن"
                className="w-9 h-9 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="np-name" className="font-label text-label-md text-on-surface">
                نام کالا
              </label>
              <input
                id="np-name"
                type="text"
                required
                placeholder="مثلاً اسپری حالت‌دهنده"
                value={newProdName}
                onChange={(e) => setNewProdName(e.target.value)}
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="np-price" className="font-label text-label-md text-on-surface">
                قیمت (تومان)
              </label>
              <input
                id="np-price"
                type="number"
                required
                placeholder="350000"
                value={newProdPrice}
                onChange={(e) => setNewProdPrice(e.target.value)}
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="np-cat" className="font-label text-label-md text-on-surface">
                دسته‌بندی
              </label>
              <select
                id="np-cat"
                value={newProdCategory}
                onChange={(e) => setNewProdCategory(e.target.value)}
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
              >
                {STORE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddProdOpen(false)}
                className="min-h-[44px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md"
              >
                افزودن به فروشگاه
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Bottom Bar for Panel */}
      <nav
        aria-label="منوی پنل موبایل"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/90 backdrop-blur-md border-t border-outline overflow-x-auto"
      >
        <div className="flex items-center justify-around min-w-max px-2 h-16 gap-2">
          {SIDEBAR_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-full font-label text-label-sm ${
                  active ? 'text-primary bg-primary/15' : 'text-on-surface-variant'
                }`}
              >
                {tab.mobileLabel}
              </button>
            );
          })}
        </div>
      </nav>
      <footer className="border-t border-outline-variant bg-surface-container-low py-4 px-gutter-md mt-auto">
        <div className="max-w-7xl mx-auto flex items-center justify-between flex-wrap gap-2 text-on-surface-variant">
          <div className="flex items-center gap-2">
            <SafeImage
              src={IMAGES.logo}
              alt="لوگوی آرایشگاه‌یار"
              className="w-7 h-7 rounded-full object-cover border border-primary/40"
            />
            <span className="font-label text-label-sm text-pearl">آرایشگاه‌یار • پنل آرایشگر</span>
          </div>
          <span className="font-label text-label-sm">پیدا کن • مقایسه کن • نوبت بگیر</span>
        </div>
      </footer>
    </div>
  );
}
