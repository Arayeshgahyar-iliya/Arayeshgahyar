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
  | 'orders'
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
  { id: 'orders', label: 'مدیریت سفارشات', icon: 'local_shipping' },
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
    storeOrders,
    siteSettings,
    toggleSalonOpen,
    updateSalonDetails,
    addSalon,
    addBooking,
    approvePartnerRequest,
    rejectPartnerRequest,
    updateAppointmentStatus,
    addAdminProduct,
    updateProductPrice,
    updateProductCommission,
    deleteProduct,
    addStoreOrder,
    updateStoreOrderStatus,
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
  const [productSupplyFilter, setProductSupplyFilter] = useState<'all' | 'warehouse' | 'partner'>('all');
  const [addProdOpen, setAddProdOpen] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdCat, setNewProdCat] = useState(STORE_CATEGORIES[0].id);
  const [newProdSupplyType, setNewProdSupplyType] = useState<'warehouse' | 'partner'>('warehouse');
  const [newProdSeller, setNewProdSeller] = useState(salons[0]?.id || 'aria');
  const [newProdCommission, setNewProdCommission] = useState(String(siteSettings.defaultCommissionRate));
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [editProdPrice, setEditProdPrice] = useState('');
  const [editProdCommission, setEditProdCommission] = useState('');

  // Complaints filter & reply
  const [cmpFilter, setCmpFilter] = useState<'all' | 'new' | 'investigating' | 'resolved'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Bookings filter, search & manual creation
  const [bookingFilter, setBookingFilter] = useState<'all' | 'pending' | 'active' | 'completed' | 'closed'>('all');
  const [bookingQuery, setBookingQuery] = useState('');
  const [bookingSalonFilter, setBookingSalonFilter] = useState('all');
  const [addBookingOpen, setAddBookingOpen] = useState(false);
  const [bkCustomerName, setBkCustomerName] = useState('');
  const [bkCustomerPhone, setBkCustomerPhone] = useState('');
  const [bkSalonId, setBkSalonId] = useState(salons[0]?.id || 'aria');
  const [bkServiceName, setBkServiceName] = useState('اصلاح سر و ریش');
  const [bkBarberName, setBkBarberName] = useState('هر آرایشگر');
  const [bkDateTime, setBkDateTime] = useState('فردا ساعت ۱۸:۰۰');
  const [bkPrice, setBkPrice] = useState('250000');

  // Orders filter, search, tracking notes & manual creation
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'confirmed' | 'shipped' | 'closed'>('all');
  const [orderSupplyFilter, setOrderSupplyFilter] = useState<'all' | 'warehouse' | 'partner'>('all');
  const [orderQuery, setOrderQuery] = useState('');
  const [orderSellerFilter, setOrderSellerFilter] = useState('all');
  const [orderNoteDrafts, setOrderNoteDrafts] = useState<Record<string, string>>({});
  const [addOrderOpen, setAddOrderOpen] = useState(false);
  const [ordProductId, setOrdProductId] = useState(products[0]?.id || 'ay-pro-kit');
  const [ordQty, setOrdQty] = useState('1');
  const [ordCustomerName, setOrdCustomerName] = useState('');
  const [ordCustomerPhone, setOrdCustomerPhone] = useState('');
  const [ordDeliveryMethod, setOrdDeliveryMethod] = useState<'پیک شهری شیراز' | 'تحویل حضوری در سالن'>('پیک شهری شیراز');
  const [ordAddress, setOrdAddress] = useState('');

  // Users filter
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'customer' | 'barber' | 'admin'>('all');

  // Settings / content feedback
  const [savedNotice, setSavedNotice] = useState(false);

  const pendingPartnersCount = partnerRequests.filter((p) => p.status === 'pending').length;
  const pendingOrdersCount = storeOrders.filter((o) => o.status === 'pending').length;
  const openComplaintsCount = complaints.filter((c) => c.status !== 'resolved').length;
  const unreadMessagesCount = contactMessages.filter((m) => !m.read).length;

  const unifiedBookings = useMemo(() => {
    const map = new Map<
      string,
      (typeof barberRequests)[number] & { channelLabel: string }
    >();
    for (const req of barberRequests) {
      map.set(req.id, { ...req, channelLabel: 'درخواست مستقیم سالن' });
    }
    for (const appt of customerAppointments) {
      const existing = map.get(appt.id);
      if (existing) {
        map.set(appt.id, {
          ...appt,
          status: existing.status,
          channelLabel: 'رزرو آنلاین مشتری',
        });
      } else {
        map.set(appt.id, { ...appt, channelLabel: 'رزرو آنلاین مشتری' });
      }
    }
    return Array.from(map.values());
  }, [barberRequests, customerAppointments]);

  const bookingCounts = useMemo(() => {
    return {
      all: unifiedBookings.length,
      pending: unifiedBookings.filter((b) => b.status === 'pending').length,
      active: unifiedBookings.filter((b) => b.status === 'approved' || b.status === 'upcoming').length,
      completed: unifiedBookings.filter((b) => b.status === 'completed').length,
      closed: unifiedBookings.filter((b) => b.status === 'canceled' || b.status === 'rejected').length,
    };
  }, [unifiedBookings]);

  const filteredBookings = useMemo(() => {
    const q = bookingQuery.trim();
    return unifiedBookings.filter((item) => {
      const matchesGroup =
        bookingFilter === 'all' ||
        (bookingFilter === 'pending' && item.status === 'pending') ||
        (bookingFilter === 'active' && (item.status === 'approved' || item.status === 'upcoming')) ||
        (bookingFilter === 'completed' && item.status === 'completed') ||
        (bookingFilter === 'closed' && (item.status === 'canceled' || item.status === 'rejected'));
      const matchesSalon = bookingSalonFilter === 'all' || item.salonId === bookingSalonFilter;
      const matchesQuery =
        !q ||
        item.customerName.includes(q) ||
        item.customerPhone.includes(q) ||
        item.salonName.includes(q) ||
        item.servicesText.includes(q) ||
        item.barberName.includes(q);
      return matchesGroup && matchesSalon && matchesQuery;
    });
  }, [unifiedBookings, bookingFilter, bookingSalonFilter, bookingQuery]);

  const filteredSalons = useMemo(() => {
    const q = salonQuery.trim();
    if (!q) return salons;
    return salons.filter(
      (s) => s.name.includes(q) || s.neighborhood.includes(q) || s.address.includes(q)
    );
  }, [salons, salonQuery]);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim();
    return products.filter((p) => {
      const matchesSupply = productSupplyFilter === 'all' || p.supplyType === productSupplyFilter;
      const matchesQuery =
        !q || p.name.includes(q) || p.category.includes(q) || p.sellerName.includes(q);
      return matchesSupply && matchesQuery;
    });
  }, [products, productQuery, productSupplyFilter]);

  const filteredComplaints = useMemo(() => {
    if (cmpFilter === 'all') return complaints;
    return complaints.filter((c) => c.status === cmpFilter);
  }, [complaints, cmpFilter]);

  const filteredUsers = useMemo(() => {
    if (userRoleFilter === 'all') return platformUsers;
    return platformUsers.filter((u) => u.role === userRoleFilter);
  }, [platformUsers, userRoleFilter]);

  const orderCounts = useMemo(() => {
    const activeOrders = storeOrders.filter((o) => o.status !== 'canceled');
    const activeRevenue = activeOrders.reduce((sum, o) => sum + o.totalPrice, 0);
    const warehouseRevenue = activeOrders
      .filter((o) => o.supplyType === 'warehouse')
      .reduce((sum, o) => sum + o.totalPrice, 0);
    const partnerCommissionIncome = activeOrders
      .filter((o) => o.supplyType === 'partner')
      .reduce((sum, o) => sum + o.commissionAmount, 0);
    const platformNetIncome = warehouseRevenue + partnerCommissionIncome;
    const partnerPayoutTotal = activeOrders
      .filter((o) => o.supplyType === 'partner')
      .reduce((sum, o) => sum + o.sellerPayout, 0);

    return {
      all: storeOrders.length,
      pending: storeOrders.filter((o) => o.status === 'pending').length,
      confirmed: storeOrders.filter((o) => o.status === 'confirmed').length,
      shipped: storeOrders.filter((o) => o.status === 'shipped').length,
      closed: storeOrders.filter((o) => o.status === 'delivered' || o.status === 'canceled').length,
      warehouseCount: storeOrders.filter((o) => o.supplyType === 'warehouse').length,
      partnerCount: storeOrders.filter((o) => o.supplyType === 'partner').length,
      activeRevenue,
      warehouseRevenue,
      partnerCommissionIncome,
      platformNetIncome,
      partnerPayoutTotal,
    };
  }, [storeOrders]);

  const filteredOrders = useMemo(() => {
    const q = orderQuery.trim();
    return storeOrders.filter((o) => {
      const matchesGroup =
        orderFilter === 'all' ||
        (orderFilter === 'pending' && o.status === 'pending') ||
        (orderFilter === 'confirmed' && o.status === 'confirmed') ||
        (orderFilter === 'shipped' && o.status === 'shipped') ||
        (orderFilter === 'closed' && (o.status === 'delivered' || o.status === 'canceled'));
      const matchesSupply = orderSupplyFilter === 'all' || o.supplyType === orderSupplyFilter;
      const matchesSeller = orderSellerFilter === 'all' || o.sellerId === orderSellerFilter;
      const matchesQuery =
        !q ||
        o.orderCode.includes(q) ||
        o.customerName.includes(q) ||
        o.customerPhone.includes(q) ||
        o.productName.includes(q) ||
        o.sellerName.includes(q);
      return matchesGroup && matchesSupply && matchesSeller && matchesQuery;
    });
  }, [storeOrders, orderFilter, orderSupplyFilter, orderSellerFilter, orderQuery]);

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
      supplyType: newProdSupplyType,
      sellerId: newProdSupplyType === 'partner' ? newProdSeller : undefined,
      commissionRate:
        newProdSupplyType === 'warehouse'
          ? 0
          : Number(newProdCommission) || siteSettings.defaultCommissionRate,
    });
    setNewProdName('');
    setNewProdPrice('');
    setNewProdCommission(String(siteSettings.defaultCommissionRate));
    setAddProdOpen(false);
  };

  const handleAddBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bkCustomerName.trim()) return;
    const salon = salons.find((s) => s.id === bkSalonId) || salons[0];
    addBooking({
      salonId: salon.id,
      salonName: `${salon.name} • ${salon.neighborhood}`,
      neighborhood: salon.neighborhood,
      servicesText: bkServiceName.trim() || 'اصلاح سر و ریش',
      barberName: bkBarberName.trim() || 'هر آرایشگر',
      dateTimeText: bkDateTime.trim() || 'امروز ساعت ۱۸:۰۰',
      price: Number(bkPrice) || salon.basePrice,
      customerName: bkCustomerName.trim(),
      customerPhone: bkCustomerPhone.trim() || '09170000000',
    });
    setBkCustomerName('');
    setBkCustomerPhone('');
    setAddBookingOpen(false);
  };

  const handleAddOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ordCustomerName.trim()) return;
    addStoreOrder({
      productId: ordProductId,
      quantity: Number(ordQty) || 1,
      customerName: ordCustomerName.trim(),
      customerPhone: ordCustomerPhone.trim() || '09170000000',
      deliveryAddress: ordAddress.trim(),
      deliveryMethod: ordDeliveryMethod,
      channel: 'ثبت دستی مدیریت',
    });
    setOrdCustomerName('');
    setOrdCustomerPhone('');
    setOrdAddress('');
    setOrdQty('1');
    setAddOrderOpen(false);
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
          <div className="px-3 py-2.5 border-b border-outline-variant mb-1 flex items-center gap-2.5">
            <SafeImage
              src={IMAGES.logo}
              alt="لوگوی آرایشگاه‌یار"
              className="w-9 h-9 rounded-full object-cover border border-primary/50 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-title text-title-md text-pearl truncate">آرایشگاه‌یار</p>
              <p className="font-label text-label-sm text-primary truncate">پنل مدیریت کل</p>
            </div>
          </div>
          {ADMIN_NAV.map((item) => {
            const active = activeSection === item.id;
            const countBadge =
              item.id === 'partners' && pendingPartnersCount > 0
                ? pendingPartnersCount
                : item.id === 'orders' && pendingOrdersCount > 0
                  ? pendingOrdersCount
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

              <section className="grid grid-cols-2 md:grid-cols-5 gap-gutter-md">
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
                    {toFaDigits(unifiedBookings.length)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => goSection('orders')}
                  className="text-right bg-surface-container border border-primary/40 hover:border-primary rounded-lg p-gutter-md transition-colors"
                >
                  <span className="font-label text-label-md text-on-surface-variant block">
                    سفارشات فروشگاه
                  </span>
                  <span className="font-display text-headline-lg text-primary tabular-nums mt-1 block">
                    {toFaDigits(storeOrders.length)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => goSection('complaints')}
                  className="text-right bg-surface-container border border-outline-variant hover:border-primary rounded-lg p-gutter-md transition-colors col-span-2 md:col-span-1"
                >
                  <span className="font-label text-label-md text-on-surface-variant block">
                    شکایات و نظرات باز
                  </span>
                  <span className="font-display text-headline-lg text-pearl tabular-nums mt-1 block">
                    {toFaDigits(openComplaintsCount)}
                  </span>
                </button>
              </section>

              {/* Quick Jump to Management Sections */}
              <section className="bg-surface-container-low border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
                <h2 className="font-title text-title-lg text-pearl">
                  دسترسی سریع به بخش‌های مدیریت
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
            <section className="flex flex-col gap-5">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-headline text-headline-md text-pearl">مدیریت نوبت‌ها</h1>
                  <p className="font-body text-body-md text-on-surface-variant">
                    پیگیری وضعیت لحظه‌ای نوبت‌ها، جست‌وجو بر اساس مشتری یا سالن و ثبت نوبت جدید
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setAddBookingOpen((v) => !v)}
                    className="min-h-[42px] px-4 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {addBookingOpen ? 'close' : 'add'}
                    </span>
                    <span>{addBookingOpen ? 'بستن فرم' : 'ثبت نوبت جدید'}</span>
                  </button>
                  <Link
                    to="/booking"
                    className="min-h-[42px] px-4 rounded-full bg-surface-container border border-outline-variant text-secondary font-label text-label-md inline-flex items-center gap-1.5 hover:border-primary hover:text-pearl"
                  >
                    <span>صفحه رزرو سایت</span>
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      open_in_new
                    </span>
                  </Link>
                </div>
              </div>

              {/* Manual Booking Creation Form */}
              {addBookingOpen && (
                <form
                  onSubmit={handleAddBooking}
                  className="bg-surface-container-low border border-primary/40 rounded-xl p-gutter-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
                >
                  <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-between">
                    <h2 className="font-title text-title-md text-pearl">ثبت دستی نوبت برای مشتری</h2>
                    <span className="font-label text-label-sm text-primary">
                      به‌صورت خودکار برای سالن و مشتری ثبت می‌شود
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    value={bkCustomerName}
                    onChange={(e) => setBkCustomerName(e.target.value)}
                    placeholder="نام و نام خانوادگی مشتری"
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />
                  <input
                    type="tel"
                    dir="ltr"
                    value={bkCustomerPhone}
                    onChange={(e) => setBkCustomerPhone(e.target.value)}
                    placeholder="09171234567"
                    className="min-h-[44px] px-3 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface tabular-nums"
                  />
                  <select
                    value={bkSalonId}
                    onChange={(e) => setBkSalonId(e.target.value)}
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  >
                    {salons.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.neighborhood})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={bkServiceName}
                    onChange={(e) => setBkServiceName(e.target.value)}
                    placeholder="نام خدمت (مثلاً اصلاح سر و ریش)"
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />
                  <input
                    type="text"
                    value={bkBarberName}
                    onChange={(e) => setBkBarberName(e.target.value)}
                    placeholder="نام آرایشگر"
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />
                  <input
                    type="text"
                    value={bkDateTime}
                    onChange={(e) => setBkDateTime(e.target.value)}
                    placeholder="روز و ساعت (مثلاً فردا ساعت ۱۸:۰۰)"
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />
                  <input
                    type="number"
                    dir="ltr"
                    value={bkPrice}
                    onChange={(e) => setBkPrice(e.target.value)}
                    placeholder="مبلغ (تومان)"
                    className="min-h-[44px] px-3 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface tabular-nums"
                  />
                  <div className="sm:col-span-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAddBookingOpen(false)}
                      className="min-h-[42px] px-4 rounded-full bg-surface-container border border-outline text-secondary font-label text-label-md"
                    >
                      انصراف
                    </button>
                    <button
                      type="submit"
                      className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md"
                    >
                      ثبت نهایی نوبت
                    </button>
                  </div>
                </form>
              )}

              {/* Clickable KPI Status Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {(
                  [
                    { id: 'all', label: 'کل نوبت‌ها', count: bookingCounts.all, accent: 'text-pearl' },
                    { id: 'pending', label: 'در انتظار تأیید', count: bookingCounts.pending, accent: 'text-amber-300' },
                    { id: 'active', label: 'تأییدشده و پیش‌رو', count: bookingCounts.active, accent: 'text-primary' },
                    { id: 'completed', label: 'انجام‌شده', count: bookingCounts.completed, accent: 'text-emerald-300' },
                    { id: 'closed', label: 'لغو یا ردشده', count: bookingCounts.closed, accent: 'text-error' },
                  ] as const
                ).map((tab) => {
                  const selected = bookingFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setBookingFilter(tab.id)}
                      className={`text-right rounded-lg p-3 border transition-colors ${
                        selected
                          ? 'bg-primary/15 border-primary'
                          : 'bg-surface-container border-outline-variant hover:border-outline'
                      }`}
                    >
                      <span className="font-label text-label-sm text-on-surface-variant block">
                        {tab.label}
                      </span>
                      <span className={`font-display text-headline-md tabular-nums mt-0.5 block ${tab.accent}`}>
                        {toFaDigits(tab.count)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search & Salon Filter Bar */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8 relative flex items-center">
                  <span
                    className="material-symbols-outlined text-primary text-title-md absolute right-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    type="search"
                    value={bookingQuery}
                    onChange={(e) => setBookingQuery(e.target.value)}
                    placeholder="جست‌وجو بر اساس نام مشتری، شماره تماس، آرایشگاه یا نوع خدمت..."
                    className="w-full min-h-[44px] pr-10 pl-4 bg-surface-container border border-outline-variant rounded-lg text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="md:col-span-4">
                  <select
                    value={bookingSalonFilter}
                    onChange={(e) => setBookingSalonFilter(e.target.value)}
                    aria-label="فیلتر بر اساس آرایشگاه"
                    className="w-full min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-lg text-on-surface focus:border-primary focus:outline-none"
                  >
                    <option value="all">همه آرایشگاه‌ها</option>
                    {salons.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Structured Bookings List */}
              {filteredBookings.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-xl p-8 text-center flex flex-col items-center gap-3">
                  <span className="material-symbols-outlined text-headline-lg text-on-surface-variant" aria-hidden="true">
                    event_busy
                  </span>
                  <p className="font-title text-title-md text-pearl">
                    نوبتی با این فیلتر پیدا نشد
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setBookingFilter('all');
                      setBookingQuery('');
                      setBookingSalonFilter('all');
                    }}
                    className="min-h-[38px] px-4 rounded-full bg-surface-container-low border border-outline text-primary font-label text-label-sm"
                  >
                    نمایش همه نوبت‌ها
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {filteredBookings.map((b) => {
                    const statusConfig =
                      b.status === 'pending'
                        ? {
                            label: 'در انتظار تأیید سالن',
                            badge: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
                            border: 'border-amber-400/35',
                            icon: 'schedule',
                          }
                        : b.status === 'upcoming'
                          ? {
                              label: 'نوبت پیش‌رو',
                              badge: 'bg-primary/15 text-primary border-primary/40',
                              border: 'border-primary/35',
                              icon: 'event_available',
                            }
                          : b.status === 'approved'
                            ? {
                                label: 'تأیید نهایی شده',
                                badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40',
                                border: 'border-emerald-400/35',
                                icon: 'check_circle',
                              }
                            : b.status === 'completed'
                              ? {
                                  label: 'انجام‌شده',
                                  badge: 'bg-surface-container-high text-pearl border-outline',
                                  border: 'border-outline-variant',
                                  icon: 'task_alt',
                                }
                              : b.status === 'rejected'
                                ? {
                                    label: 'ردشده توسط سالن',
                                    badge: 'bg-error/15 text-error border-error/40',
                                    border: 'border-error/35',
                                    icon: 'cancel',
                                  }
                                : {
                                    label: 'لغوشده',
                                    badge: 'bg-error/15 text-error border-error/40',
                                    border: 'border-error/35',
                                    icon: 'event_busy',
                                  };

                    return (
                      <article
                        key={b.id}
                        className={`bg-surface-container border ${statusConfig.border} rounded-xl p-gutter-md flex flex-col gap-3`}
                      >
                        {/* Top Header: Customer, Phone & Status */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-outline-variant">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h2 className="font-title text-title-md text-pearl">{b.customerName}</h2>
                            <span
                              dir="ltr"
                              className="px-2.5 py-0.5 rounded-md bg-surface-container-low border border-outline-variant font-label text-label-sm text-on-surface-variant tabular-nums"
                            >
                              {toFaDigits(b.customerPhone)}
                            </span>
                            <span className="font-label text-label-sm text-on-surface-variant">
                              • {b.channelLabel}
                            </span>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full border font-label text-label-sm ${statusConfig.badge}`}
                          >
                            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                              {statusConfig.icon}
                            </span>
                            <span>{statusConfig.label}</span>
                          </span>
                        </div>

                        {/* 4-column Detail Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-body-md">
                          <div className="bg-surface-container-low rounded-lg p-2.5 border border-outline-variant/60">
                            <span className="font-label text-label-sm text-on-surface-variant block">
                              آرایشگاه
                            </span>
                            <span className="font-title text-title-sm text-pearl">{b.salonName}</span>
                          </div>
                          <div className="bg-surface-container-low rounded-lg p-2.5 border border-outline-variant/60">
                            <span className="font-label text-label-sm text-on-surface-variant block">
                              خدمت و هزینه
                            </span>
                            <span className="font-body text-on-surface">
                              {b.servicesText}{' '}
                              <span className="text-primary tabular-nums">({formatToman(b.price)})</span>
                            </span>
                          </div>
                          <div className="bg-surface-container-low rounded-lg p-2.5 border border-outline-variant/60">
                            <span className="font-label text-label-sm text-on-surface-variant block">
                              آرایشگر
                            </span>
                            <span className="font-body text-on-surface">{b.barberName}</span>
                          </div>
                          <div className="bg-surface-container-low rounded-lg p-2.5 border border-outline-variant/60">
                            <span className="font-label text-label-sm text-on-surface-variant block">
                              زمان مراجعه
                            </span>
                            <span className="font-body text-primary tabular-nums">{b.dateTimeText}</span>
                          </div>
                        </div>

                        {/* Contextual Actions */}
                        <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
                          <span className="font-label text-label-sm text-on-surface-variant">
                            شناسه نوبت: <span dir="ltr" className="tabular-nums">{b.id}</span>
                          </span>
                          <div className="flex items-center gap-2 flex-wrap">
                            {(b.status === 'pending' || b.status === 'upcoming') && (
                              <button
                                type="button"
                                onClick={() => updateAppointmentStatus(b.id, 'approved')}
                                className="min-h-[38px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1"
                              >
                                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                                  check
                                </span>
                                <span>تأیید نوبت</span>
                              </button>
                            )}
                            {(b.status === 'pending' || b.status === 'upcoming' || b.status === 'approved') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => updateAppointmentStatus(b.id, 'completed')}
                                  className="min-h-[38px] px-4 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-label text-label-sm inline-flex items-center gap-1"
                                >
                                  <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                                    task_alt
                                  </span>
                                  <span>ثبت انجام‌شده</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateAppointmentStatus(b.id, 'canceled')}
                                  className="min-h-[38px] px-4 rounded-full bg-surface-container-low border border-error/40 text-error font-label text-label-sm inline-flex items-center gap-1"
                                >
                                  <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                                    close
                                  </span>
                                  <span>لغو نوبت</span>
                                </button>
                              </>
                            )}
                            {(b.status === 'completed' || b.status === 'canceled' || b.status === 'rejected') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => updateAppointmentStatus(b.id, 'pending')}
                                  className="min-h-[38px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                                >
                                  بازگردانی به در انتظار
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateAppointmentStatus(b.id, 'approved')}
                                  className="min-h-[38px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                                >
                                  تأیید مجدد
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 5. ORDERS MANAGEMENT */}
          {activeSection === 'orders' && (
            <section className="flex flex-col gap-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-headline text-headline-md text-pearl">مدیریت سفارشات و تسویه فروشگاه</h1>
                  <p className="font-body text-body-md text-on-surface-variant">
                    تفکیک لحظه‌ای سفارش‌های مستقیم انبار آرایشگاه‌یار (۱۰۰٪ درآمد) و فروشندگان همکار (کمیسیونی)
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setAddOrderOpen((v) => !v)}
                    className="min-h-[42px] px-4 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {addOrderOpen ? 'close' : 'add'}
                    </span>
                    <span>{addOrderOpen ? 'بستن فرم' : 'ثبت سفارش جدید'}</span>
                  </button>
                  <Link
                    to="/store"
                    className="min-h-[42px] px-4 rounded-full bg-surface-container border border-outline-variant text-secondary font-label text-label-md inline-flex items-center gap-1.5 hover:border-primary hover:text-pearl"
                  >
                    <span>مشاهده فروشگاه</span>
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      open_in_new
                    </span>
                  </Link>
                </div>
              </div>

              {/* Manual Order Creation Form */}
              {addOrderOpen && (
                <form
                  onSubmit={handleAddOrder}
                  className="bg-surface-container-low border border-primary/40 rounded-xl p-gutter-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
                >
                  <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-between flex-wrap gap-2">
                    <h2 className="font-title text-title-md text-pearl">ثبت دستی سفارش کالا</h2>
                    <span className="font-label text-label-sm text-primary">
                      سهم انبار یا کمیسیون فروشنده به‌صورت خودکار محاسبه می‌شود
                    </span>
                  </div>
                  <select
                    value={ordProductId}
                    onChange={(e) => setOrdProductId(e.target.value)}
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.supplyType === 'warehouse' ? 'انبار ما' : `${p.sellerName} • کمیسیون ${toFaDigits(p.commissionRate)}٪`}) — {formatToman(p.price)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    dir="ltr"
                    value={ordQty}
                    onChange={(e) => setOrdQty(e.target.value)}
                    placeholder="تعداد"
                    className="min-h-[44px] px-3 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface tabular-nums"
                  />
                  <select
                    value={ordDeliveryMethod}
                    onChange={(e) =>
                      setOrdDeliveryMethod(
                        e.target.value as 'پیک شهری شیراز' | 'تحویل حضوری در سالن'
                      )
                    }
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  >
                    <option value="پیک شهری شیراز">پیک شهری شیراز</option>
                    <option value="تحویل حضوری در سالن">تحویل حضوری در سالن / دفتر مرکزی</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={ordCustomerName}
                    onChange={(e) => setOrdCustomerName(e.target.value)}
                    placeholder="نام و نام خانوادگی خریدار"
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />
                  <input
                    type="tel"
                    dir="ltr"
                    value={ordCustomerPhone}
                    onChange={(e) => setOrdCustomerPhone(e.target.value)}
                    placeholder="09171234567"
                    className="min-h-[44px] px-3 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface tabular-nums"
                  />
                  <input
                    type="text"
                    value={ordAddress}
                    onChange={(e) => setOrdAddress(e.target.value)}
                    placeholder="آدرس تحویل در شیراز (یا یادداشت تحویل حضوری)"
                    className="min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />
                  <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAddOrderOpen(false)}
                      className="min-h-[42px] px-4 rounded-full bg-surface-container border border-outline text-secondary font-label text-label-md"
                    >
                      انصراف
                    </button>
                    <button
                      type="submit"
                      className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md"
                    >
                      ثبت سفارش
                    </button>
                  </div>
                </form>
              )}

              {/* Financial Breakdown Strip: Direct Warehouse vs Commission Marketplace */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl p-4 bg-surface-container border border-outline-variant">
                  <span className="font-label text-label-sm text-on-surface-variant block">
                    جمع کل فروش فعال
                  </span>
                  <span className="font-display text-headline-md text-pearl tabular-nums mt-1 block">
                    {formatToman(orderCounts.activeRevenue)}
                  </span>
                  <span className="font-label text-label-sm text-on-surface-variant mt-1 block">
                    مجموع سفارش‌های غیرلغوشده
                  </span>
                </div>
                <div className="rounded-xl p-4 bg-surface-container border border-primary/40">
                  <span className="font-label text-label-sm text-on-surface-variant block">
                    فروش انبار مرکزی ما
                  </span>
                  <span className="font-display text-headline-md text-primary tabular-nums mt-1 block">
                    {formatToman(orderCounts.warehouseRevenue)}
                  </span>
                  <span className="font-label text-label-sm text-primary mt-1 block">
                    ۱۰۰٪ سهم مستقیم آرایشگاه‌یار
                  </span>
                </div>
                <div className="rounded-xl p-4 bg-surface-container border border-outline-variant">
                  <span className="font-label text-label-sm text-on-surface-variant block">
                    کمیسیون از فروشندگان همکار
                  </span>
                  <span className="font-display text-headline-md text-emerald-300 tabular-nums mt-1 block">
                    {formatToman(orderCounts.partnerCommissionIncome)}
                  </span>
                  <span className="font-label text-label-sm text-on-surface-variant mt-1 block">
                    سهم تسویه با فروشندگان: {formatToman(orderCounts.partnerPayoutTotal)}
                  </span>
                </div>
                <div className="rounded-xl p-4 bg-primary/10 border border-primary/50">
                  <span className="font-label text-label-sm text-pearl block">
                    درآمد خالص کل آرایشگاه‌یار
                  </span>
                  <span className="font-display text-headline-md text-primary tabular-nums mt-1 block">
                    {formatToman(orderCounts.platformNetIncome)}
                  </span>
                  <span className="font-label text-label-sm text-primary mt-1 block">
                    انبار خودمان + کمیسیون همکاران
                  </span>
                </div>
              </div>

              {/* Clickable KPI Status Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {(
                  [
                    { id: 'all', label: 'کل سفارشات', count: orderCounts.all, accent: 'text-pearl' },
                    { id: 'pending', label: 'در انتظار تأیید', count: orderCounts.pending, accent: 'text-amber-300' },
                    { id: 'confirmed', label: 'در حال آماده‌سازی', count: orderCounts.confirmed, accent: 'text-primary' },
                    { id: 'shipped', label: 'ارسال‌شده با پیک', count: orderCounts.shipped, accent: 'text-sky-300' },
                    { id: 'closed', label: 'تحویل‌شده / لغو', count: orderCounts.closed, accent: 'text-emerald-300' },
                  ] as const
                ).map((tab) => {
                  const selected = orderFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOrderFilter(tab.id)}
                      className={`text-right rounded-lg p-3 border transition-colors ${
                        selected
                          ? 'bg-primary/15 border-primary'
                          : 'bg-surface-container border-outline-variant hover:border-outline'
                      }`}
                    >
                      <span className="font-label text-label-sm text-on-surface-variant block">
                        {tab.label}
                      </span>
                      <span className={`font-display text-headline-md tabular-nums mt-0.5 block ${tab.accent}`}>
                        {toFaDigits(tab.count)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Supply Type Tabs + Search & Seller Filter Bar */}
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: `همه منابع (${toFaDigits(orderCounts.all)})` },
                    { id: 'warehouse', label: `انبار آرایشگاه‌یار (${toFaDigits(orderCounts.warehouseCount)})` },
                    { id: 'partner', label: `فروشندگان همکار (${toFaDigits(orderCounts.partnerCount)})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderSupplyFilter(tab.id)}
                    className={`min-h-[38px] px-4 rounded-full font-label text-label-sm border transition-colors ${
                      orderSupplyFilter === tab.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8 relative flex items-center">
                  <span
                    className="material-symbols-outlined text-primary text-title-md absolute right-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    type="search"
                    value={orderQuery}
                    onChange={(e) => setOrderQuery(e.target.value)}
                    placeholder="جست‌وجو بر اساس کد سفارش، نام خریدار، شماره تماس یا نام کالا..."
                    className="w-full min-h-[44px] pr-10 pl-4 bg-surface-container border border-outline-variant rounded-lg text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="md:col-span-4">
                  <select
                    value={orderSellerFilter}
                    onChange={(e) => setOrderSellerFilter(e.target.value)}
                    aria-label="فیلتر بر اساس منبع فروش"
                    className="w-full min-h-[44px] px-3 bg-surface-container border border-outline-variant rounded-lg text-on-surface focus:border-primary focus:outline-none"
                  >
                    <option value="all">همه فروشندگان و انبار</option>
                    <option value="arayeshgahyar">انبار مرکزی آرایشگاه‌یار (مستقیم)</option>
                    {salons.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Orders List */}
              {filteredOrders.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-xl p-8 text-center flex flex-col items-center gap-3">
                  <span className="material-symbols-outlined text-headline-lg text-on-surface-variant" aria-hidden="true">
                    local_shipping
                  </span>
                  <p className="font-title text-title-md text-pearl">سفارشی با این فیلتر یافت نشد</p>
                  <button
                    type="button"
                    onClick={() => {
                      setOrderFilter('all');
                      setOrderSupplyFilter('all');
                      setOrderQuery('');
                      setOrderSellerFilter('all');
                    }}
                    className="min-h-[38px] px-4 rounded-full bg-surface-container-low border border-outline text-primary font-label text-label-sm"
                  >
                    نمایش همه سفارشات
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {filteredOrders.map((ord) => {
                    const isWarehouseOrder = ord.supplyType === 'warehouse';
                    const statusStyle =
                      ord.status === 'pending'
                        ? {
                            label: 'در انتظار تأیید',
                            badge: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
                            border: 'border-amber-400/35',
                            icon: 'schedule',
                          }
                        : ord.status === 'confirmed'
                          ? {
                              label: 'تأیید و در حال آماده‌سازی',
                              badge: 'bg-primary/15 text-primary border-primary/40',
                              border: 'border-primary/35',
                              icon: 'inventory_2',
                            }
                          : ord.status === 'shipped'
                            ? {
                                label: 'ارسال‌شده با پیک',
                                badge: 'bg-sky-500/15 text-sky-300 border-sky-400/40',
                                border: 'border-sky-400/35',
                                icon: 'local_shipping',
                              }
                            : ord.status === 'delivered'
                              ? {
                                  label: 'تحویل داده شد',
                                  badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40',
                                  border: 'border-outline-variant',
                                  icon: 'task_alt',
                                }
                              : {
                                  label: 'لغوشده',
                                  badge: 'bg-error/15 text-error border-error/40',
                                  border: 'border-error/35',
                                  icon: 'cancel',
                                };

                    const noteDraft = orderNoteDrafts[ord.id] ?? ord.trackingNote ?? '';

                    return (
                      <article
                        key={ord.id}
                        className={`bg-surface-container border ${statusStyle.border} rounded-xl p-gutter-md flex flex-col gap-3`}
                      >
                        {/* Top Row */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-outline-variant">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span
                              dir="ltr"
                              className="px-2.5 py-0.5 rounded-md bg-primary/15 border border-primary/40 font-label text-label-sm text-primary tabular-nums"
                            >
                              {ord.orderCode}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-label text-label-sm border ${
                                isWarehouseOrder
                                  ? 'bg-primary/15 border-primary/50 text-primary'
                                  : 'bg-surface-container-low border-outline-variant text-secondary'
                              }`}
                            >
                              {isWarehouseOrder
                                ? 'انبار مرکزی ما • ۱۰۰٪ سهم ما'
                                : `فروشنده همکار • کمیسیون ${toFaDigits(ord.commissionRate)}٪`}
                            </span>
                            <h2 className="font-title text-title-md text-pearl">{ord.customerName}</h2>
                            <span
                              dir="ltr"
                              className="px-2.5 py-0.5 rounded-md bg-surface-container-low border border-outline-variant font-label text-label-sm text-on-surface-variant tabular-nums"
                            >
                              {toFaDigits(ord.customerPhone)}
                            </span>
                            <span className="font-label text-label-sm text-on-surface-variant">
                              • {ord.channel} • {ord.createdAt}
                            </span>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full border font-label text-label-sm ${statusStyle.badge}`}
                          >
                            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                              {statusStyle.icon}
                            </span>
                            <span>{statusStyle.label}</span>
                          </span>
                        </div>

                        {/* 4-Column Order Grid with Financial Split */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-body-md">
                          <div className="bg-surface-container-low rounded-lg p-2.5 border border-outline-variant/60">
                            <span className="font-label text-label-sm text-on-surface-variant block">
                              کالا و تعداد
                            </span>
                            <span className="font-title text-title-sm text-pearl">
                              {ord.productName}{' '}
                              <span className="text-primary tabular-nums">
                                ({toFaDigits(ord.quantity)} عدد)
                              </span>
                            </span>
                          </div>
                          <div className="bg-surface-container-low rounded-lg p-2.5 border border-outline-variant/60 flex flex-col gap-0.5">
                            <span className="font-label text-label-sm text-on-surface-variant block">
                              مبلغ کل و سهم خالص ما
                            </span>
                            <span className="font-title text-title-sm text-pearl tabular-nums">
                              {formatToman(ord.totalPrice)}
                            </span>
                            <span className="font-label text-label-sm text-primary tabular-nums">
                              سهم آرایشگاه‌یار: {formatToman(ord.platformNetShare)}
                            </span>
                          </div>
                          <div className="bg-surface-container-low rounded-lg p-2.5 border border-outline-variant/60 flex flex-col gap-0.5">
                            <span className="font-label text-label-sm text-on-surface-variant block">
                              {isWarehouseOrder ? 'منبع ارسال' : 'فروشنده همکار و تسویه'}
                            </span>
                            <span className="font-body text-on-surface">{ord.sellerName}</span>
                            {!isWarehouseOrder && (
                              <span className="font-label text-label-sm text-emerald-300 tabular-nums">
                                سهم فروشنده: {formatToman(ord.sellerPayout)}
                              </span>
                            )}
                          </div>
                          <div className="bg-surface-container-low rounded-lg p-2.5 border border-outline-variant/60">
                            <span className="font-label text-label-sm text-on-surface-variant block">
                              {ord.deliveryMethod}
                            </span>
                            <span className="font-body text-on-surface-variant text-label-md">
                              {ord.deliveryAddress}
                            </span>
                          </div>
                        </div>

                        {/* Tracking Note + Contextual Status Buttons */}
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) =>
                              setOrderNoteDrafts((prev) => ({
                                ...prev,
                                [ord.id]: e.target.value,
                              }))
                            }
                            placeholder="یادداشت ارسال یا کد رهگیری پیک..."
                            className="flex-1 min-h-[38px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface text-body-md focus:border-primary focus:outline-none"
                          />
                          <div className="flex items-center gap-2 flex-wrap">
                            {ord.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateStoreOrderStatus(
                                    ord.id,
                                    'confirmed',
                                    noteDraft || 'تأیید و در حال آماده‌سازی در سالن'
                                  )
                                }
                                className="min-h-[38px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm"
                              >
                                تأیید و آماده‌سازی
                              </button>
                            )}
                            {(ord.status === 'pending' || ord.status === 'confirmed') && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateStoreOrderStatus(
                                    ord.id,
                                    'shipped',
                                    noteDraft || 'تحویل به پیک شهری شیراز داده شد'
                                  )
                                }
                                className="min-h-[38px] px-4 rounded-full bg-sky-500/15 border border-sky-400/40 text-sky-300 font-label text-label-sm"
                              >
                                ارسال با پیک
                              </button>
                            )}
                            {(ord.status === 'confirmed' || ord.status === 'shipped') && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateStoreOrderStatus(
                                    ord.id,
                                    'delivered',
                                    noteDraft || 'به خریدار تحویل داده شد'
                                  )
                                }
                                className="min-h-[38px] px-4 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-label text-label-sm"
                              >
                                ثبت تحویل نهایی
                              </button>
                            )}
                            {ord.status !== 'delivered' && ord.status !== 'canceled' && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateStoreOrderStatus(ord.id, 'canceled', noteDraft || 'سفارش لغو شد')
                                }
                                className="min-h-[38px] px-4 rounded-full bg-surface-container-low border border-error/40 text-error font-label text-label-sm"
                              >
                                لغو سفارش
                              </button>
                            )}
                            {(ord.status === 'delivered' || ord.status === 'canceled') && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateStoreOrderStatus(ord.id, 'pending', noteDraft)
                                }
                                className="min-h-[38px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                              >
                                بازگردانی به در انتظار
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 6. STORE PRODUCTS */}
          {activeSection === 'store' && (
            <section className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-headline text-headline-md text-pearl">مدیریت فروشگاه و انبار</h1>
                  <p className="font-body text-body-md text-on-surface-variant">
                    مدیریت هم‌زمان کالاهای انبار مرکزی آرایشگاه‌یار و محصولات کمیسیونی آرایشگاه‌های همکار
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddProdOpen((v) => !v)}
                  className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md self-start"
                >
                  {addProdOpen ? 'بستن فرم' : 'افزودن محصول جدید'}
                </button>
              </div>

              {addProdOpen && (
                <form
                  onSubmit={handleAddProduct}
                  className="bg-surface-container-low border border-primary/40 rounded-xl p-gutter-lg grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setNewProdSupplyType('warehouse')}
                      className={`min-h-[46px] px-4 rounded-lg border text-right flex items-center justify-between gap-2 transition-colors ${
                        newProdSupplyType === 'warehouse'
                          ? 'bg-primary/15 border-primary text-primary'
                          : 'bg-surface-container border-outline-variant text-pearl'
                      }`}
                    >
                      <span className="font-label text-label-md">انبار مرکزی آرایشگاه‌یار (درآمد ۱۰۰٪)</span>
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        warehouse
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewProdSupplyType('partner')}
                      className={`min-h-[46px] px-4 rounded-lg border text-right flex items-center justify-between gap-2 transition-colors ${
                        newProdSupplyType === 'partner'
                          ? 'bg-primary/15 border-primary text-primary'
                          : 'bg-surface-container border-outline-variant text-pearl'
                      }`}
                    >
                      <span className="font-label text-label-md">آرایشگاه همکار (فروش کمیسیونی)</span>
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        storefront
                      </span>
                    </button>
                  </div>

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

                  {newProdSupplyType === 'warehouse' ? (
                    <div className="min-h-[44px] px-3 rounded-md bg-primary/10 border border-primary/35 flex items-center text-label-sm text-primary">
                      ارسال مستقیم از انبار مرکزی • کمیسیون ۰٪ (تمام مبلغ سهم آرایشگاه‌یار)
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                      <input
                        type="number"
                        min={0}
                        max={50}
                        dir="ltr"
                        value={newProdCommission}
                        onChange={(e) => setNewProdCommission(e.target.value)}
                        placeholder="درصد کمیسیون (٪)"
                        className="min-h-[44px] px-3 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface tabular-nums"
                      />
                    </div>
                  )}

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

              {/* Store Supply Filter Tabs */}
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: `همه کالاها (${toFaDigits(products.length)})` },
                    {
                      id: 'warehouse',
                      label: `انبار مرکزی آرایشگاه‌یار (${toFaDigits(products.filter((p) => p.supplyType === 'warehouse').length)})`,
                    },
                    {
                      id: 'partner',
                      label: `فروشندگان همکار (${toFaDigits(products.filter((p) => p.supplyType === 'partner').length)})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setProductSupplyFilter(tab.id)}
                    className={`min-h-[38px] px-4 rounded-full font-label text-label-sm border transition-colors ${
                      productSupplyFilter === tab.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <input
                type="search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="جست‌وجوی محصول یا فروشنده..."
                className="min-h-[44px] px-4 bg-surface-container border border-outline-variant rounded-lg text-on-surface"
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredProducts.map((prod) => {
                  const isWarehouse = prod.supplyType === 'warehouse';
                  return (
                  <article
                    key={prod.id}
                    className={`bg-surface-container border rounded-lg p-gutter-md flex flex-col gap-3 ${
                      isWarehouse ? 'border-primary/40' : 'border-outline-variant'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-label text-label-sm border ${
                              isWarehouse
                                ? 'bg-primary/15 border-primary/45 text-primary'
                                : 'bg-surface-container-low border-outline-variant text-secondary'
                            }`}
                          >
                            {isWarehouse
                              ? 'انبار آرایشگاه‌یار • ۱۰۰٪ سهم ما'
                              : `فروشنده همکار • کمیسیون ${toFaDigits(prod.commissionRate)}٪`}
                          </span>
                        </div>
                        <h2 className="font-title text-title-md text-pearl">{prod.name}</h2>
                        <p className="font-body text-body-md text-on-surface-variant">
                          {prod.category} • {prod.sellerName}
                        </p>
                      </div>
                      <span className="font-label text-label-md text-primary tabular-nums shrink-0">
                        {formatToman(prod.price)}
                      </span>
                    </div>

                    {editingProdId === prod.id && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="number"
                          value={editProdPrice}
                          onChange={(e) => setEditProdPrice(e.target.value)}
                          dir="ltr"
                          placeholder="قیمت (تومان)"
                          className="min-h-[38px] px-3 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums"
                        />
                        {!isWarehouse && (
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={editProdCommission}
                            onChange={(e) => setEditProdCommission(e.target.value)}
                            dir="ltr"
                            placeholder="کمیسیون (٪)"
                            className="min-h-[38px] px-3 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const val = Number(editProdPrice);
                            if (val > 0) updateProductPrice(prod.id, val);
                            if (!isWarehouse) {
                              const comm = Number(editProdCommission);
                              if (Number.isFinite(comm)) updateProductCommission(prod.id, comm);
                            }
                            setEditingProdId(null);
                          }}
                          className="min-h-[38px] px-4 rounded-md bg-primary text-on-primary font-label text-label-sm"
                        >
                          ثبت تغییرات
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
                            setEditProdCommission(String(prod.commissionRate));
                          }}
                          className="min-h-[36px] px-3 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                        >
                          {isWarehouse ? 'ویرایش قیمت' : 'قیمت و کمیسیون'}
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
                  );
                })}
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
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label className="font-label text-label-md text-on-surface">
                      درصد کمیسیون پیش‌فرض فروشندگان همکار (٪)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      dir="ltr"
                      value={siteSettings.defaultCommissionRate}
                      onChange={(e) =>
                        updateSiteSettings({
                          defaultCommissionRate: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                        })
                      }
                      className="min-h-[44px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums"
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

      <footer className="border-t border-outline-variant bg-surface-container-low py-4 px-gutter-md mt-auto">
        <div className="max-w-7xl mx-auto flex items-center justify-between flex-wrap gap-2 text-on-surface-variant">
          <div className="flex items-center gap-2">
            <SafeImage
              src={IMAGES.logo}
              alt="لوگوی آرایشگاه‌یار"
              className="w-7 h-7 rounded-full object-cover border border-primary/40"
            />
            <span className="font-label text-label-sm text-pearl">آرایشگاه‌یار • پنل مدیریت کل</span>
          </div>
          <span className="font-label text-label-sm">پیدا کن • مقایسه کن • نوبت بگیر</span>
        </div>
      </footer>
    </div>
  );
}
