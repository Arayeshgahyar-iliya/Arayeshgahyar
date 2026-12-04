import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import {
  IMAGES,
  SHIRAZ_NEIGHBORHOODS,
  STORE_CATEGORIES,
  formatToman,
  toFaDigits,
} from '../data/mockData';

export type AdminSectionId =
  | 'overview'
  | 'salons'
  | 'partners'
  | 'bookings'
  | 'store'
  | 'complaints'
  | 'messages'
  | 'users'
  | 'reports'
  | 'content'
  | 'settings';

const ADMIN_NAV: { id: AdminSectionId; label: string; icon: string }[] = [
  { id: 'overview', label: 'داشبورد کل', icon: 'dashboard' },
  { id: 'salons', label: 'مدیریت آرایشگاه‌ها', icon: 'storefront' },
  { id: 'partners', label: 'درخواست‌های همکاری', icon: 'verified_user' },
  { id: 'bookings', label: 'مدیریت نوبت‌ها', icon: 'calendar_month' },
  { id: 'store', label: 'مدیریت فروشگاه', icon: 'shopping_bag' },
  { id: 'complaints', label: 'شکایات و نظرات', icon: 'gavel' },
  { id: 'messages', label: 'پیام‌های تماس', icon: 'mail' },
  { id: 'users', label: 'کاربران و آرایشگران', icon: 'group' },
  { id: 'reports', label: 'آمار و محله‌ها', icon: 'bar_chart' },
  { id: 'content', label: 'محتوا و اطلاعیه‌ها', icon: 'campaign' },
  { id: 'settings', label: 'تنظیمات و لینک‌ها', icon: 'settings' },
];

const PUBLIC_SITE_PAGES = [
  { to: '/', label: 'صفحه اصلی', icon: 'home' },
  { to: '/salons', label: 'فهرست و نقشه آرایشگاه‌ها', icon: 'map' },
  { to: '/salon/aria', label: 'پروفایل نمونه آرایشگاه', icon: 'storefront' },
  { to: '/booking', label: 'رزرو آنلاین نوبت', icon: 'calendar_month' },
  { to: '/store', label: 'فروشگاه تخصصی', icon: 'shopping_bag' },
  { to: '/product/matte-wax', label: 'صفحه نمونه محصول', icon: 'inventory_2' },
  { to: '/verified', label: 'فرآیند نشان تأییدشده', icon: 'verified' },
  { to: '/about', label: 'درباره آرایشگاه‌یار', icon: 'info' },
  { to: '/contact', label: 'تماس با ما و سؤالات', icon: 'support_agent' },
  { to: '/complaints', label: 'ثبت و پیگیری شکایت', icon: 'report_problem' },
  { to: '/partner-register', label: 'ثبت آرایشگاه جدید', icon: 'add_business' },
  { to: '/login', label: 'ورود مشتری / آرایشگر / مدیر', icon: 'login' },
  { to: '/barber-panel', label: 'پنل اختصاصی آرایشگر', icon: 'content_cut' },
];

export default function AdminPanelPage() {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();

  const activeSection: AdminSectionId = ADMIN_NAV.some((item) => item.id === section)
    ? (section as AdminSectionId)
    : 'overview';

  const {
    salons,
    products,
    customerAppointments,
    barberRequests,
    partnerRequests,
    complaints,
    contactMessages,
    platformUsers,
    siteSettings,
    toggleSalonOpen,
    updateSalonDetails,
    addSalon,
    approvePartnerRequest,
    rejectPartnerRequest,
    updateAppointmentStatus,
    addAdminProduct,
    updateProductPrice,
    deleteProduct,
    updateComplaintStatus,
    markMessageRead,
    toggleUserStatus,
    updateSiteSettings,
  } = useApp();

  // Salons search & add modal
  const [salonQuery, setSalonQuery] = useState('');
  const [editingSalonId, setEditingSalonId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editHours, setEditHours] = useState('');
  const [addSalonOpen, setAddSalonOpen] = useState(false);
  const [newSalonName, setNewSalonName] = useState('');
  const [newSalonNh, setNewSalonNh] = useState(SHIRAZ_NEIGHBORHOODS[0]);
  const [newSalonAddr, setNewSalonAddr] = useState('');
  const [newSalonPrice, setNewSalonPrice] = useState('180000');
  const [newSalonHours, setNewSalonHours] = useState('۱۰:۰۰ تا ۲۲:۰۰');
  const [newSalonTg, setNewSalonTg] = useState('');

  // Store filters & add modal
  const [productQuery, setProductQuery] = useState('');
  const [addProdOpen, setAddProdOpen] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdCat, setNewProdCat] = useState(STORE_CATEGORIES[0].id);
  const [newProdSeller, setNewProdSeller] = useState(salons[0]?.id || 'aria');
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [editProdPrice, setEditProdPrice] = useState('');

  // Complaints filter & reply
  const [cmpFilter, setCmpFilter] = useState<'all' | 'new' | 'investigating' | 'resolved'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Bookings filter
  const [bookingFilter, setBookingFilter] = useState<'all' | 'pending' | 'upcoming' | 'approved' | 'completed' | 'canceled' | 'rejected'>('all');

  // Users filter
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'customer' | 'barber' | 'admin'>('all');

  // Settings / content feedback
  const [savedNotice, setSavedNotice] = useState(false);

  const pendingPartnersCount = partnerRequests.filter((p) => p.status === 'pending').length;
  const openComplaintsCount = complaints.filter((c) => c.status !== 'resolved').length;
  const unreadMessagesCount = contactMessages.filter((m) => !m.read).length;

  const allBookings = useMemo(() => {
    const combined = [
      ...barberRequests.map((r) => ({ ...r, source: 'درخواست جدید سالن' })),
      ...customerAppointments.map((a) => ({ ...a, source: 'رزرو مشتری' })),
    ];
    if (bookingFilter === 'all') return combined;
    return combined.filter((item) => item.status === bookingFilter);
  }, [barberRequests, customerAppointments, bookingFilter]);

  const filteredSalons = useMemo(() => {
    const q = salonQuery.trim();
    if (!q) return salons;
    return salons.filter(
      (s) => s.name.includes(q) || s.neighborhood.includes(q) || s.address.includes(q)
    );
  }, [salons, salonQuery]);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim();
    if (!q) return products;
    return products.filter(
      (p) => p.name.includes(q) || p.category.includes(q) || p.sellerName.includes(q)
    );
  }, [products, productQuery]);

  const filteredComplaints = useMemo(() => {
    if (cmpFilter === 'all') return complaints;
    return complaints.filter((c) => c.status === cmpFilter);
  }, [complaints, cmpFilter]);

  const filteredUsers = useMemo(() => {
    if (userRoleFilter === 'all') return platformUsers;
    return platformUsers.filter((u) => u.role === userRoleFilter);
  }, [platformUsers, userRoleFilter]);

  const goSection = (id: AdminSectionId) => {
    navigate(id === 'overview' ? '/admin' : `/admin/${id}`);
  };

  const handleSaveSalonEdit = (id: string) => {
    const numPrice = Number(editPrice);
    updateSalonDetails(id, {
      basePrice: Number.isFinite(numPrice) && numPrice > 0 ? numPrice : undefined,
      hoursLabel: editHours.trim() || undefined,
    });
    setEditingSalonId(null);
  };

  const handleAddSalon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSalonName.trim()) return;
    addSalon({
      name: newSalonName.trim(),
      neighborhood: newSalonNh,
      address: newSalonAddr.trim() || `شیراز، ${newSalonNh}`,
      basePrice: Number(newSalonPrice) || 180000,
      hoursLabel: newSalonHours.trim() || '۱۰:۰۰ تا ۲۲:۰۰',
      telegramHandle: newSalonTg.trim() || 'arayeshgahyar',
    });
    setNewSalonName('');
    setNewSalonAddr('');
    setNewSalonTg('');
    setAddSalonOpen(false);
  };

  const handleAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProdName.trim()) return;
    addAdminProduct({
      name: newProdName.trim(),
      price: Number(newProdPrice) || 350000,
      category: newProdCat,
      sellerId: newProdSeller,
    });
    setNewProdName('');
    setNewProdPrice('');
    setAddProdOpen(false);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface pb-20 lg:pb-0">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 w-full bg-surface/85 backdrop-blur-md border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg h-[68px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5 font-title text-title-md text-pearl">
              <SafeImage
                src={IMAGES.logo}
                alt="لوگوی آرایشگاه‌یار"
                className="w-10 h-10 rounded-full object-cover border border-primary/50 shrink-0"
              />
              <span>آرایشگاه‌یار</span>
            </Link>
            <span className="text-outline hidden sm:inline">|</span>
            <span className="font-label text-label-lg text-primary hidden sm:inline">
              پنل مدیریت کل پلتفرم
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              to="/barber-panel"
              className="min-h-[40px] px-4 rounded-full bg-surface-container border border-outline-variant text-secondary font-label text-label-md hidden sm:inline-flex items-center hover:border-primary hover:text-pearl"
            >
              پنل آرایشگر
            </Link>
            <Link
              to="/"
              className="min-h-[40px] px-4 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
            >
              <span>مشاهده سایت اصلی</span>
              <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                open_in_new
              </span>
            </Link>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-6 grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-2 bg-surface-container-low border border-outline-variant rounded-xl p-3 sticky top-24">
          <div className="px-3 py-2 border-b border-outline-variant mb-1">
            <p className="font-title text-title-md text-pearl">مدیریت ۱۱ بخشی</p>
            <p className="font-label text-label-sm text-on-surface-variant">
              همگام‌سازی زنده با صفحات سایت
            </p>
          </div>
          {ADMIN_NAV.map((item) => {
            const active = activeSection === item.id;
            const countBadge =
              item.id === 'partners' && pendingPartnersCount > 0
                ? pendingPartnersCount
                : item.id === 'complaints' && openComplaintsCount > 0
                  ? openComplaintsCount
                  : item.id === 'messages' && unreadMessagesCount > 0
                    ? unreadMessagesCount
                    : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => goSection(item.id)}
                className={`min-h-[44px] px-3.5 rounded-md flex items-center justify-between gap-2 font-label text-label-md transition-colors ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-pearl'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </span>
                {countBadge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-label-sm tabular-nums ${
                      active ? 'bg-surface text-primary' : 'bg-primary/20 text-primary'
                    }`}
                  >
                    {toFaDigits(countBadge)}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Mobile Section Switcher */}
        <div className="lg:hidden flex gap-2 overflow-x-auto pb-2">
          {ADMIN_NAV.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => goSection(item.id)}
                className={`min-h-[40px] px-3.5 rounded-full font-label text-label-md whitespace-nowrap shrink-0 border flex items-center gap-1.5 ${
                  active
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-container border-outline-variant text-on-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Panel Area */}
        <main className="lg:col-span-9 flex flex-col gap-6">
          {/* 1. OVERVIEW */}
          {activeSection === 'overview' && (
            <>
              <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-headline text-headline-md text-pearl">داشبورد مدیریت کل</h1>
                  <p className="font-body text-body-md text-on-surface-variant">
                    نمای یکپارچه وضعیت پلتفرم آرایشگاه‌یار و دسترسی سریع به همه بخش‌ها
                  </p>
                </div>
                <VerifiedBadge />
              </section>

              <section className="grid grid-cols-2 md:grid-cols-4 gap-gutter-md">
                <button
                  type="button"
                  onClick={() => goSection('salons')}
                  className="text-right bg-surface-container border border-outline-variant hover:border-primary rounded-lg p-gutter-md transition-colors"
                >
                  <span className="font-label text-label-md text-on-surface-variant block">
                    آرایشگاه‌های فعال
                  </span>
                  <span className="font-display text-headline-lg text-pearl tabular-nums mt-1 block">
                    {toFaDigits(salons.length)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => goSection('partners')}
                  className="text-right bg-surface-container border border-primary/40 hover:border-primary rounded-lg p-gutter-md transition-colors"
                >
                  <span className="font-label text-label-md text-on-surface-variant block">
                    درخواست همکاری منتظر
                  </span>
                  <span className="font-display text-headline-lg text-primary tabular-nums mt-1 block">
                    {toFaDigits(pendingPartnersCount)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => goSection('bookings')}
                  className="text-right bg-surface-container border border-outline-variant hover:border-primary rounded-lg p-gutter-md transition-colors"
                >
                  <span className="font-label text-label-md text-on-surface-variant block">
                    نوبت‌های ثبت‌شده
                  </span>
                  <span className="font-display text-headline-lg text-pearl tabular-nums mt-1 block">
                    {toFaDigits(customerAppointments.length + barberRequests.length)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => goSection('complaints')}
                  className="text-right bg-surface-container border border-outline-variant hover:border-primary rounded-lg p-gutter-md transition-colors"
                >
                  <span className="font-label text-label-md text-on-surface-variant block">
                    شکایات و نظرات باز
                  </span>
                  <span className="font-display text-headline-lg text-pearl tabular-nums mt-1 block">
                    {toFaDigits(openComplaintsCount)}
                  </span>
                </button>
              </section>

              {/* Quick Jump to All 11 Management Sections */}
              <section className="bg-surface-container-low border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
                <h2 className="font-title text-title-lg text-pearl">
                  دسترسی مستقیم به ۱۱ بخش مدیریت
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {ADMIN_NAV.slice(1).map((nav) => (
                    <button
                      key={nav.id}
                      type="button"
                      onClick={() => goSection(nav.id)}
                      className="min-h-[48px] px-4 py-3 rounded-lg bg-surface-container border border-outline-variant hover:border-primary text-right flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="flex items-center gap-2.5 text-pearl font-label text-label-md">
                        <span className="material-symbols-outlined text-primary" aria-hidden="true">
                          {nav.icon}
                        </span>
                        <span>{nav.label}</span>
                      </span>
                      <span className="material-symbols-outlined text-on-surface-variant text-label-lg" aria-hidden="true">
                        arrow_back
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              {/* All Public Pages Navigator */}
              <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h2 className="font-title text-title-lg text-pearl">
                    دسترسی سریع به تمام صفحات سایت
                  </h2>
                  <span className="font-label text-label-sm text-primary">
                    تمام لینک‌ها بررسی و متصل شده‌اند
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {PUBLIC_SITE_PAGES.map((page) => (
                    <Link
                      key={page.to}
                      to={page.to}
                      className="min-h-[44px] px-3.5 py-2.5 rounded-md bg-surface-container-low border border-outline-variant hover:border-primary flex items-center justify-between gap-2 text-on-surface hover:text-primary transition-colors"
                    >
                      <span className="flex items-center gap-2 font-label text-label-md">
                        <span className="material-symbols-outlined text-primary text-label-lg" aria-hidden="true">
                          {page.icon}
                        </span>
                        <span>{page.label}</span>
                      </span>
                      <span className="material-symbols-outlined text-label-md opacity-70" aria-hidden="true">
                        chevron_left
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            </>
          )}

          {/* 2. SALONS MANAGEMENT */}
          {activeSection === 'salons' && (
            <section className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-headline text-headline-md text-pearl">مدیریت آرایشگاه‌ها</h1>
                  <p className="font-body text-body-md text-on-surface-variant">
                    ویرایش قیمت پایه، ساعت کاری، باز/بسته کردن و افزودن آرایشگاه جدید
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddSalonOpen((v) => !v)}
                  className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5 self-start"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    add_business
                  </span>
                  <span>افزودن آرایشگاه</span>
                </button>
              </div>

              {addSalonOpen && (
                <form
                  onSubmit={handleAddSalon}
                  className="bg-surface-container-low border border-primary/40 rounded-xl p-gutter-lg grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  <input
                    type="text"
                    required
                    value={newSalonName}
                    onChange={(e) => setNewSalonName(e.target.value)}
                    placeholder="نام آرایشگاه (مثلاً باربرشاپ پارس)"
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />
                  <select
                    value={newSalonNh}
                    onChange={(e) => setNewSalonNh(e.target.value)}
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  >
                    {SHIRAZ_NEIGHBORHOODS.map((nh) => (
                      <option key={nh} value={nh}>
                        {nh}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newSalonAddr}
                    onChange={(e) => setNewSalonAddr(e.target.value)}
                    placeholder="آدرس کامل در شیراز"
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface sm:col-span-2"
                  />
                  <input
                    type="number"
                    value={newSalonPrice}
                    onChange={(e) => setNewSalonPrice(e.target.value)}
                    placeholder="شروع قیمت (تومان)"
                    dir="ltr"
                    className="min-h-[44px] px-3 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface tabular-nums"
                  />
                  <input
                    type="text"
                    value={newSalonHours}
                    onChange={(e) => setNewSalonHours(e.target.value)}
                    placeholder="ساعت کاری (مثلاً ۱۰:۰۰ تا ۲۲:۰۰)"
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />
                  <div className="sm:col-span-2 flex gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => setAddSalonOpen(false)}
                      className="min-h-[40px] px-4 rounded-full bg-surface-container border border-outline text-secondary font-label text-label-md"
                    >
                      انصراف
                    </button>
                    <button
                      type="submit"
                      className="min-h-[40px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md"
                    >
                      ثبت در سایت
                    </button>
                  </div>
                </form>
              )}

              <input
                type="search"
                value={salonQuery}
                onChange={(e) => setSalonQuery(e.target.value)}
                placeholder="جست‌وجوی نام آرایشگاه یا محله..."
                className="min-h-[44px] px-4 bg-surface-container border border-outline-variant rounded-lg text-on-surface focus:border-primary focus:outline-none"
              />

              <div className="flex flex-col gap-3">
                {filteredSalons.map((salon) => {
                  const isEditing = editingSalonId === salon.id;
                  return (
                    <article
                      key={salon.id}
                      className="bg-surface-container border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="font-title text-title-md text-pearl">{salon.name}</h2>
                            <VerifiedBadge compact />
                            <span
                              className={`text-label-sm font-label ${
                                salon.isOpen ? 'text-primary' : 'text-error'
                              }`}
                            >
                              {salon.isOpen ? 'باز' : 'بسته'}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface-variant">
                            شیراز، {salon.neighborhood} • از {formatToman(salon.basePrice)} • {salon.hoursLabel}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => toggleSalonOpen(salon.id)}
                            className="min-h-[38px] px-3.5 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                          >
                            {salon.isOpen ? 'بستن موقت' : 'باز کردن'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSalonId(isEditing ? null : salon.id);
                              setEditPrice(String(salon.basePrice));
                              setEditHours(salon.hoursLabel);
                            }}
                            className="min-h-[38px] px-3.5 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                          >
                            {isEditing ? 'بستن ویرایش' : 'ویرایش تعرفه'}
                          </button>
                          <Link
                            to={`/salon/${salon.id}`}
                            className="min-h-[38px] px-3.5 rounded-full bg-surface-container-low border border-outline-variant text-secondary font-label text-label-sm inline-flex items-center hover:text-primary"
                          >
                            صفحه سالن
                          </Link>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="pt-3 border-t border-outline-variant grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="number"
                            value={editPrice}
                            onChange={(e) => setEditPrice(e.target.value)}
                            dir="ltr"
                            className="min-h-[40px] px-3 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums"
                          />
                          <input
                            type="text"
                            value={editHours}
                            onChange={(e) => setEditHours(e.target.value)}
                            className="min-h-[40px] px-3 bg-surface-container-low border border-outline rounded-md text-on-surface"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveSalonEdit(salon.id)}
                            className="min-h-[40px] px-4 rounded-md bg-primary text-on-primary font-label text-label-md"
                          >
                            ذخیره تغییرات
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* 3. PARTNER REQUESTS */}
          {activeSection === 'partners' && (
            <section className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h1 className="font-headline text-headline-md text-pearl">
                    درخواست‌های همکاری و نشان تأیید
                  </h1>
                  <p className="font-body text-body-md text-on-surface-variant">
                    با تأیید هر درخواست، مرکز به‌صورت خودکار در فهرست آرایشگاه‌های سایت منتشر می‌شود
                  </p>
                </div>
                <Link
                  to="/partner-register"
                  className="text-label-md text-primary hover:underline self-start"
                >
                  مشاهده فرم ثبت آرایشگاه
                </Link>
              </div>

              <div className="flex flex-col gap-3">
                {partnerRequests.map((req) => (
                  <article
                    key={req.id}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h2 className="font-title text-title-lg text-pearl">{req.salonName}</h2>
                        <p className="font-body text-body-md text-on-surface-variant">
                          مدیریت: {req.ownerName} • محله: {req.neighborhood} • تماس: {toFaDigits(req.phone)}
                        </p>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full font-label text-label-sm self-start ${
                          req.status === 'approved'
                            ? 'bg-primary/15 text-primary'
                            : req.status === 'rejected'
                              ? 'bg-error/15 text-error'
                              : 'bg-surface-container-high text-pearl'
                        }`}
                      >
                        {req.status === 'approved'
                          ? 'تأیید و منتشر شده'
                          : req.status === 'rejected'
                            ? 'رد شده'
                            : 'در انتظار بررسی'}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface">
                      آدرس: {req.address} — مدارک: {req.docsSummary}
                    </p>
                    <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-outline-variant">
                      <span className="font-label text-label-sm text-on-surface-variant">
                        زمان ثبت: {req.submittedAt} {req.adminNote ? `• ${req.adminNote}` : ''}
                      </span>
                      {req.status === 'pending' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => approvePartnerRequest(req.id)}
                            className="min-h-[40px] px-4 rounded-full bg-primary text-on-primary font-label text-label-md"
                          >
                            تأیید و اعطای نشان
                          </button>
                          <button
                            type="button"
                            onClick={() => rejectPartnerRequest(req.id)}
                            className="min-h-[40px] px-4 rounded-full bg-surface-container-low border border-error/50 text-error font-label text-label-md"
                          >
                            رد درخواست
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 4. BOOKINGS */}
          {activeSection === 'bookings' && (
            <section className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="font-headline text-headline-md text-pearl">مدیریت نوبت‌ها</h1>
                <Link to="/booking" className="text-label-md text-primary hover:underline">
                  باز کردن صفحه رزرو نوبت
                </Link>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'all', label: 'همه' },
                  { id: 'pending', label: 'در انتظار' },
                  { id: 'upcoming', label: 'پیش‌رو' },
                  { id: 'approved', label: 'تأییدشده' },
                  { id: 'completed', label: 'انجام‌شده' },
                  { id: 'canceled', label: 'لغوشده' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setBookingFilter(f.id as typeof bookingFilter)}
                    className={`px-3.5 py-1.5 rounded-full font-label text-label-md border ${
                      bookingFilter === f.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-on-surface-variant'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-3">
                {allBookings.map((b, index) => (
                  <article
                    key={`${b.id}-${index}`}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-title text-title-md text-pearl">{b.customerName}</h2>
                        <span className="font-label text-label-sm text-primary">• {b.source}</span>
                      </div>
                      <p className="font-body text-body-md text-on-surface-variant">
                        {b.salonName} • {b.servicesText} • {b.dateTimeText} • {formatToman(b.price)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => updateAppointmentStatus(b.id, 'approved')}
                        className="min-h-[36px] px-3 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                      >
                        تأیید
                      </button>
                      <button
                        type="button"
                        onClick={() => updateAppointmentStatus(b.id, 'completed')}
                        className="min-h-[36px] px-3 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                      >
                        تکمیل
                      </button>
                      <button
                        type="button"
                        onClick={() => updateAppointmentStatus(b.id, 'canceled')}
                        className="min-h-[36px] px-3 rounded-full bg-surface-container-low border border-error/40 text-error font-label text-label-sm"
                      >
                        لغو
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 5. STORE PRODUCTS */}
          {activeSection === 'store' && (
            <section className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-headline text-headline-md text-pearl">مدیریت فروشگاه</h1>
                  <p className="font-body text-body-md text-on-surface-variant">
                    ویرایش قیمت، حذف یا افزودن محصول به فروشگاه سایت
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddProdOpen((v) => !v)}
                  className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md self-start"
                >
                  افزودن محصول جدید
                </button>
              </div>

              {addProdOpen && (
                <form
                  onSubmit={handleAddProduct}
                  className="bg-surface-container-low border border-primary/40 rounded-xl p-gutter-lg grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  <input
                    type="text"
                    required
                    value={newProdName}
                    onChange={(e) => setNewProdName(e.target.value)}
                    placeholder="نام محصول"
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />
                  <input
                    type="number"
                    required
                    value={newProdPrice}
                    onChange={(e) => setNewProdPrice(e.target.value)}
                    placeholder="قیمت (تومان)"
                    dir="ltr"
                    className="min-h-[44px] px-3 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface tabular-nums"
                  />
                  <select
                    value={newProdCat}
                    onChange={(e) => setNewProdCat(e.target.value)}
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  >
                    {STORE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortLabel}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newProdSeller}
                    onChange={(e) => setNewProdSeller(e.target.value)}
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  >
                    {salons.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <div className="sm:col-span-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAddProdOpen(false)}
                      className="min-h-[40px] px-4 rounded-full bg-surface-container border border-outline text-secondary"
                    >
                      انصراف
                    </button>
                    <button
                      type="submit"
                      className="min-h-[40px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md"
                    >
                      انتشار محصول
                    </button>
                  </div>
                </form>
              )}

              <input
                type="search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="جست‌وجوی محصول یا فروشنده..."
                className="min-h-[44px] px-4 bg-surface-container border border-outline-variant rounded-lg text-on-surface"
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredProducts.map((prod) => (
                  <article
                    key={prod.id}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-title text-title-md text-pearl">{prod.name}</h2>
                        <p className="font-body text-body-md text-on-surface-variant">
                          {prod.category} • {prod.sellerName}
                        </p>
                      </div>
                      <span className="font-label text-label-md text-primary tabular-nums">
                        {formatToman(prod.price)}
                      </span>
                    </div>

                    {editingProdId === prod.id && (
                      <div className="flex gap-2">
                        <input
                          type="number"
                          value={editProdPrice}
                          onChange={(e) => setEditProdPrice(e.target.value)}
                          dir="ltr"
                          className="flex-1 min-h-[38px] px-3 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = Number(editProdPrice);
                            if (val > 0) updateProductPrice(prod.id, val);
                            setEditingProdId(null);
                          }}
                          className="min-h-[38px] px-4 rounded-md bg-primary text-on-primary font-label text-label-sm"
                        >
                          ثبت
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant">
                      <Link
                        to={`/product/${prod.id}`}
                        className="font-label text-label-sm text-primary hover:underline"
                      >
                        مشاهده محصول
                      </Link>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProdId(editingProdId === prod.id ? null : prod.id);
                            setEditProdPrice(String(prod.price));
                          }}
                          className="min-h-[36px] px-3 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                        >
                          تغییر قیمت
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteProduct(prod.id)}
                          className="min-h-[36px] px-3 rounded-full bg-surface-container-low border border-error/40 text-error font-label text-label-sm"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 6. COMPLAINTS & REVIEWS */}
          {activeSection === 'complaints' && (
            <section className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h1 className="font-headline text-headline-md text-pearl">مدیریت شکایات و نظرات</h1>
                <Link to="/complaints" className="text-label-md text-primary hover:underline">
                  صفحه ثبت شکایت
                </Link>
              </div>

              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'all', label: 'همه' },
                  { id: 'new', label: 'جدید' },
                  { id: 'investigating', label: 'در حال بررسی' },
                  { id: 'resolved', label: 'رسیدگی‌شده' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCmpFilter(tab.id as typeof cmpFilter)}
                    className={`px-3.5 py-1.5 rounded-full font-label text-label-md border ${
                      cmpFilter === tab.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-on-surface-variant'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-3">
                {filteredComplaints.map((c) => (
                  <article
                    key={c.id}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <span className="font-label text-label-sm text-primary tabular-nums" dir="ltr">
                          {c.trackingCode}
                        </span>
                        <h2 className="font-title text-title-md text-pearl mt-0.5">
                          {c.topic} — {c.salonName}
                        </h2>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-surface-container-high font-label text-label-sm text-pearl">
                        {c.status === 'new'
                          ? 'جدید'
                          : c.status === 'investigating'
                            ? 'در حال بررسی'
                            : 'رسیدگی‌شده'}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">{c.description}</p>
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-outline-variant">
                      <input
                        type="text"
                        value={replyDrafts[c.id] ?? c.adminReply ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        placeholder="پاسخ یا یادداشت کارشناس..."
                        className="flex-1 min-h-[40px] px-3 bg-surface-container-low border border-outline rounded-md text-on-surface"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateComplaintStatus(
                              c.id,
                              'investigating',
                              replyDrafts[c.id] ?? c.adminReply
                            )
                          }
                          className="min-h-[40px] px-3.5 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                        >
                          در حال بررسی
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateComplaintStatus(
                              c.id,
                              'resolved',
                              replyDrafts[c.id] ?? c.adminReply ?? 'رسیدگی و بسته شد.'
                            )
                          }
                          className="min-h-[40px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm"
                        >
                          ثبت نتیجه
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 7. CONTACT MESSAGES */}
          {activeSection === 'messages' && (
            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h1 className="font-headline text-headline-md text-pearl">پیام‌های تماس با ما</h1>
                <Link to="/contact" className="text-label-md text-primary hover:underline">
                  صفحه تماس با ما
                </Link>
              </div>
              <div className="flex flex-col gap-3">
                {contactMessages.map((msg) => (
                  <article
                    key={msg.id}
                    className={`bg-surface-container border rounded-lg p-gutter-lg flex flex-col gap-2 ${
                      msg.read ? 'border-outline-variant' : 'border-primary/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-title text-title-md text-pearl">
                        {msg.name} • {toFaDigits(msg.phone)}
                      </h2>
                      {!msg.read ? (
                        <button
                          type="button"
                          onClick={() => markMessageRead(msg.id)}
                          className="px-3 py-1 rounded-full bg-primary text-on-primary font-label text-label-sm"
                        >
                          علامت خوانده‌شده
                        </button>
                      ) : (
                        <span className="font-label text-label-sm text-on-surface-variant">خوانده‌شده</span>
                      )}
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">{msg.message}</p>
                    <span className="font-label text-label-sm text-on-surface-variant">{msg.createdAt}</span>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 8. USERS & BARBERS */}
          {activeSection === 'users' && (
            <section className="flex flex-col gap-4">
              <h1 className="font-headline text-headline-md text-pearl">مدیریت کاربران و آرایشگران</h1>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'all', label: 'همه' },
                  { id: 'customer', label: 'مشتریان' },
                  { id: 'barber', label: 'آرایشگران' },
                  { id: 'admin', label: 'مدیران' },
                ].map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setUserRoleFilter(r.id as typeof userRoleFilter)}
                    className={`px-3.5 py-1.5 rounded-full font-label text-label-md border ${
                      userRoleFilter === r.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-on-surface-variant'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div className="bg-surface-container border border-outline-variant rounded-xl divide-y divide-outline-variant">
                {filteredUsers.map((u) => (
                  <div
                    key={u.id}
                    className="p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <h2 className="font-title text-title-md text-pearl">{u.name}</h2>
                      <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                        {toFaDigits(u.phone)} •{' '}
                        {u.role === 'admin' ? 'مدیر کل' : u.role === 'barber' ? `آرایشگر (${u.salonName || 'تأییدشده'})` : 'مشتری'}{' '}
                        • عضویت: {u.joinedAt}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleUserStatus(u.id)}
                      className={`min-h-[38px] px-4 rounded-full font-label text-label-sm border ${
                        u.active
                          ? 'bg-primary/15 border-primary/40 text-primary'
                          : 'bg-error/15 border-error/40 text-error'
                      }`}
                    >
                      {u.active ? 'حساب فعال' : 'مسدود شده'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 9. REPORTS & NEIGHBORHOOD ANALYTICS */}
          {activeSection === 'reports' && (
            <section className="flex flex-col gap-4">
              <h1 className="font-headline text-headline-md text-pearl">آمار محله‌های شیراز و عملکرد</h1>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                {SHIRAZ_NEIGHBORHOODS.map((nh) => {
                  const count = salons.filter((s) => s.neighborhood === nh).length;
                  const pct = salons.length ? Math.round((count / salons.length) * 100) : 0;
                  return (
                    <div
                      key={nh}
                      className="bg-surface-container border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-title text-title-md text-pearl">{nh}</span>
                        <span className="font-label text-label-md text-primary tabular-nums">
                          {toFaDigits(count)} مرکز ({toFaDigits(pct)}٪)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-container-low overflow-hidden">
                        <div
                          style={{ width: `${Math.max(10, pct)}%` }}
                          className="h-full bg-gradient-to-l from-primary to-primary-deep rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 10. SITE CONTENT & ANNOUNCEMENTS */}
          {activeSection === 'content' && (
            <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
              <h1 className="font-headline text-headline-md text-pearl">مدیریت محتوا و اطلاعیه‌ها</h1>
              <form onSubmit={handleSaveSettings} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="font-label text-label-md text-on-surface">
                    عنوان فعالیت شهر
                  </label>
                  <input
                    type="text"
                    value={siteSettings.cityLabel}
                    onChange={(e) => updateSiteSettings({ cityLabel: e.target.value })}
                    className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="font-label text-label-md text-on-surface">
                    متن اطلاعیه بخش زنانه
                  </label>
                  <input
                    type="text"
                    value={siteSettings.womenSectionNotice}
                    onChange={(e) => updateSiteSettings({ womenSectionNotice: e.target.value })}
                    className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="font-label text-label-md text-on-surface">
                    اعلان عمومی پلتفرم
                  </label>
                  <textarea
                    rows={3}
                    value={siteSettings.announcementText}
                    onChange={(e) => updateSiteSettings({ announcementText: e.target.value })}
                    className="p-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface"
                  />
                </div>
                <label className="flex items-center gap-2 font-body text-body-md text-pearl">
                  <input
                    type="checkbox"
                    checked={siteSettings.freeRegistrationActive}
                    onChange={(e) =>
                      updateSiteSettings({ freeRegistrationActive: e.target.checked })
                    }
                    className="accent-primary"
                  />
                  <span>ثبت رایگان آرایشگاه‌ها در دوره اولیه فعال باشد</span>
                </label>
                <button
                  type="submit"
                  className="self-start min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg"
                >
                  {savedNotice ? 'ذخیره شد' : 'ذخیره محتوا'}
                </button>
              </form>
            </section>
          )}

          {/* 11. PLATFORM SETTINGS & OFFICIAL CHANNELS */}
          {activeSection === 'settings' && (
            <section className="flex flex-col gap-6">
              <div className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
                <h1 className="font-headline text-headline-md text-pearl">تنظیمات و راه‌های ارتباطی رسمی</h1>
                <form onSubmit={handleSaveSettings} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="font-label text-label-md text-on-surface flex items-center gap-2">
                      <PlatformLogo platform="telegram" size="xs" />
                      <span>کانال تلگرام</span>
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={siteSettings.supportTelegram}
                      onChange={(e) => updateSiteSettings({ supportTelegram: e.target.value })}
                      className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="font-label text-label-md text-on-surface flex items-center gap-2">
                      <PlatformLogo platform="email" size="xs" />
                      <span>ایمیل رسمی</span>
                    </label>
                    <input
                      type="email"
                      dir="ltr"
                      value={siteSettings.supportEmail}
                      onChange={(e) => updateSiteSettings({ supportEmail: e.target.value })}
                      className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="font-label text-label-md text-on-surface flex items-center gap-2">
                      <PlatformLogo platform="eitaa" size="xs" />
                      <span>لینک ایتا</span>
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={siteSettings.eitaaHandle}
                      onChange={(e) => updateSiteSettings({ eitaaHandle: e.target.value })}
                      className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="font-label text-label-md text-on-surface flex items-center gap-2">
                      <PlatformLogo platform="rubika" size="xs" />
                      <span>لینک روبیکا</span>
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={siteSettings.rubikaHandle}
                      onChange={(e) => updateSiteSettings({ rubikaHandle: e.target.value })}
                      className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg"
                    >
                      {savedNotice ? 'تنظیمات ذخیره شد' : 'ذخیره تنظیمات'}
                    </button>
                  </div>
                </form>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
