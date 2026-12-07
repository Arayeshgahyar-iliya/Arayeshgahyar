import React, { createContext, useContext, useState } from 'react';
import {
  Appointment,
  DEFAULT_SERVICES,
  IMAGES,
  INITIAL_PRODUCTS,
  Product,
  SALONS,
  Salon,
  ServiceItem,
} from '../data/mockData';

export interface NavigationTarget {
  salon: string;
  address: string;
  lat: number;
  lng: number;
}

export interface PartnerApplication {
  id: string;
  salonName: string;
  ownerName: string;
  phone: string;
  neighborhood: string;
  address: string;
  telegramId: string;
  instagramId: string;
  submittedAt: string;
  docsSummary: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
}

export interface ComplaintRecord {
  id: string;
  trackingCode: string;
  type: 'complaint' | 'review' | 'feedback';
  salonName: string;
  topic: string;
  description: string;
  senderName: string;
  senderPhone: string;
  createdAt: string;
  status: 'new' | 'investigating' | 'resolved';
  adminReply?: string;
}

export interface ContactMessageRecord {
  id: string;
  name: string;
  phone: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface PlatformUserRecord {
  id: string;
  name: string;
  phone: string;
  role: 'customer' | 'barber' | 'admin';
  salonName?: string;
  joinedAt: string;
  active: boolean;
}

export interface SiteSettings {
  platformName: string;
  cityLabel: string;
  supportTelegram: string;
  storeBotHandle: string;
  supportEmail: string;
  instagramHandle: string;
  baleHandle: string;
  eitaaHandle: string;
  rubikaHandle: string;
  freeRegistrationActive: boolean;
  womenSectionNotice: string;
  announcementText: string;
  showAnnouncement: boolean;
  defaultCommissionRate: number;
}

export interface StoreOrderRecord {
  id: string;
  orderCode: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  supplyType: 'warehouse' | 'partner';
  commissionRate: number;
  commissionAmount: number;
  platformNetShare: number;
  sellerPayout: number;
  sellerId: string;
  sellerName: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryMethod: 'پیک شهری شیراز' | 'تحویل حضوری در سالن';
  channel: 'سفارش آنلاین سایت' | 'ربات تلگرام' | 'ثبت دستی مدیریت';
  createdAt: string;
  status: 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'canceled';
  trackingNote?: string;
}

interface AppContextValue {
  salons: Salon[];
  products: Product[];
  customerAppointments: Appointment[];
  barberRequests: Appointment[];
  barberServices: ServiceItem[];
  partnerRequests: PartnerApplication[];
  complaints: ComplaintRecord[];
  contactMessages: ContactMessageRecord[];
  platformUsers: PlatformUserRecord[];
  storeOrders: StoreOrderRecord[];
  siteSettings: SiteSettings;
  navTarget: NavigationTarget | null;
  openNavigation: (target: NavigationTarget) => void;
  closeNavigation: () => void;
  addBooking: (appt: Omit<Appointment, 'id' | 'status'>) => void;
  updateBarberRequestStatus: (id: string, status: 'approved' | 'rejected') => void;
  updateAppointmentStatus: (
    id: string,
    status: 'upcoming' | 'completed' | 'canceled' | 'pending' | 'approved' | 'rejected'
  ) => void;
  markCustomerAppointmentReviewed: (id: string) => void;
  updateBarberService: (id: string, durationMins: number, price: number) => void;
  addBarberProduct: (name: string, price: number, category: string) => void;
  addAdminProduct: (payload: {
    name: string;
    price: number;
    category: string;
    supplyType: 'warehouse' | 'partner';
    sellerId?: string;
    commissionRate?: number;
  }) => void;
  updateProductPrice: (id: string, price: number) => void;
  updateProductCommission: (id: string, commissionRate: number) => void;
  deleteProduct: (id: string) => void;
  addStoreOrder: (payload: {
    productId: string;
    quantity: number;
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    deliveryMethod: 'پیک شهری شیراز' | 'تحویل حضوری در سالن';
    channel?: 'سفارش آنلاین سایت' | 'ربات تلگرام' | 'ثبت دستی مدیریت';
  }) => string;
  updateStoreOrderStatus: (
    id: string,
    status: StoreOrderRecord['status'],
    trackingNote?: string
  ) => void;
  toggleSalonOpen: (id: string) => void;
  updateSalonDetails: (
    id: string,
    updates: Partial<Pick<Salon, 'name' | 'neighborhood' | 'basePrice' | 'hoursLabel' | 'isOpen'>>
  ) => void;
  addSalon: (payload: {
    name: string;
    neighborhood: string;
    address: string;
    basePrice: number;
    hoursLabel: string;
    telegramHandle: string;
  }) => void;
  addPartnerApplication: (app: Omit<PartnerApplication, 'id' | 'submittedAt' | 'status'>) => void;
  approvePartnerRequest: (id: string) => void;
  rejectPartnerRequest: (id: string, note?: string) => void;
  addComplaint: (
    payload: Omit<ComplaintRecord, 'id' | 'trackingCode' | 'createdAt' | 'status'>
  ) => string;
  updateComplaintStatus: (
    id: string,
    status: 'new' | 'investigating' | 'resolved',
    adminReply?: string
  ) => void;
  addContactMessage: (payload: { name: string; phone: string; message: string }) => void;
  markMessageRead: (id: string) => void;
  toggleUserStatus: (id: string) => void;
  updateSiteSettings: (updates: Partial<SiteSettings>) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const INITIAL_CUSTOMER_APPOINTMENTS: Appointment[] = [
  {
    id: 'cust-1',
    salonId: 'aria',
    salonName: 'باربرشاپ آریا • معالی‌آباد',
    neighborhood: 'معالی‌آباد',
    servicesText: 'اصلاح سر و ریش',
    barberName: 'آریا رستگار',
    dateTimeText: 'دوشنبه ۱۴ آذر ساعت ۱۸:۳۰',
    price: 250000,
    status: 'upcoming',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
  },
  {
    id: 'cust-2',
    salonId: 'royal',
    salonName: 'سالن رویال • قصردشت',
    neighborhood: 'قصردشت',
    servicesText: 'اصلاح سر',
    barberName: 'سعید محمدی',
    dateTimeText: '۲۸ آبان ساعت ۱۷:۰۰',
    price: 180000,
    status: 'completed',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
    reviewed: false,
  },
  {
    id: 'cust-3',
    salonId: 'pars',
    salonName: 'پارس مدرن • زرگری',
    neighborhood: 'زرگری',
    servicesText: 'اصلاح ریش',
    barberName: 'پارسا احمدی',
    dateTimeText: '۱۵ آبان ساعت ۱۹:۰۰',
    price: 90000,
    status: 'canceled',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
  },
];

const INITIAL_BARBER_REQUESTS: Appointment[] = [
  {
    id: 'req-1',
    salonId: 'aria',
    salonName: 'باربرشاپ آریا',
    neighborhood: 'معالی‌آباد',
    servicesText: 'اصلاح سر و ریش',
    barberName: 'هر آرایشگر',
    dateTimeText: 'امروز ساعت ۱۸:۳۰',
    price: 250000,
    status: 'pending',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
  },
  {
    id: 'req-2',
    salonId: 'aria',
    salonName: 'باربرشاپ آریا',
    neighborhood: 'معالی‌آباد',
    servicesText: 'پاکسازی پوست',
    barberName: 'پویا کریمی',
    dateTimeText: 'امروز ساعت ۱۹:۱۵',
    price: 450000,
    status: 'pending',
    customerName: 'نیما افشاری',
    customerPhone: '09179876543',
  },
];

const INITIAL_PARTNER_REQUESTS: PartnerApplication[] = [
  {
    id: 'part-1',
    salonName: 'آرایشگاه تاج',
    ownerName: 'شهاب مرادی',
    phone: '09173114422',
    neighborhood: 'عفیف‌آباد',
    address: 'شیراز، خیابان عفیف‌آباد، نبش کوچه ۱۰',
    telegramId: '@TajBarberShiraz',
    instagramId: '@taj.barber.shiraz',
    submittedAt: '۱۴ آذر ۱۴۰۵',
    docsSummary: 'پروانه کسب + اجاره‌نامه + کارت ملی + ۴ تصویر سالن',
    status: 'pending',
  },
  {
    id: 'part-2',
    salonName: 'استودیو مو راد',
    ownerName: 'احسان رادمنش',
    phone: '09178229011',
    neighborhood: 'معالی‌آباد',
    address: 'شیراز، بلوار معالی‌آباد، مجتمع آفتاب، واحد ۴',
    telegramId: '@RadHairStudio',
    instagramId: '@rad.hair.shiraz',
    submittedAt: '۱۳ آذر ۱۴۰۵',
    docsSummary: 'پروانه کسب + سند مالکیت + کارت ملی + ۵ تصویر سالن',
    status: 'pending',
  },
  {
    id: 'part-3',
    salonName: 'کلاسیک ستارخان',
    ownerName: 'بهنام فرهمند',
    phone: '09175001122',
    neighborhood: 'ستارخان',
    address: 'شیراز، بلوار ستارخان، روبه‌روی پارک',
    telegramId: '@ClassicSattarkhan',
    instagramId: '@classic.sattarkhan',
    submittedAt: '۱۰ آذر ۱۴۰۵',
    docsSummary: 'مدارک کامل و بازرسی حضوری انجام‌شده',
    status: 'approved',
    adminNote: 'نشان تأییدشده صادر شد.',
  },
];

const INITIAL_COMPLAINTS: ComplaintRecord[] = [
  {
    id: 'cmp-1',
    trackingCode: 'AY-4829',
    type: 'complaint',
    salonName: 'پارس مدرن (زرگری)',
    topic: 'تأخیر در نوبت',
    description: 'نوبت ساعت ۱۹ رزرو شده بود اما با ۲۰ دقیقه تأخیر پذیرش انجام شد.',
    senderName: 'امیرحسین رضایی',
    senderPhone: '09174445566',
    createdAt: '۱۴ آذر ۱۴۰۵',
    status: 'investigating',
    adminReply: 'در حال استعلام زمان‌بندی از مدیریت سالن پارس مدرن.',
  },
  {
    id: 'cmp-2',
    trackingCode: 'AY-4791',
    type: 'review',
    salonName: 'باربرشاپ آریا (معالی‌آباد)',
    topic: 'نظر تأییدشده مشتری',
    description: 'محیط بسیار تمیز و استریل، شفافیت قیمت دقیقاً مطابق لیست سایت بود.',
    senderName: 'سهراب رضایی',
    senderPhone: '09172223344',
    createdAt: '۱۲ آذر ۱۴۰۵',
    status: 'resolved',
    adminReply: 'تأیید و در صفحه آرایشگاه منتشر شد.',
  },
  {
    id: 'cmp-3',
    trackingCode: 'AY-4750',
    type: 'feedback',
    salonName: 'پیشنهاد کلی پلتفرم',
    topic: 'افزودن فیلتر ساعت شبانه',
    description: 'لطفاً فیلتر آرایشگاه‌های باز تا ساعت ۲۳ در روزهای پنج‌شنبه اضافه شود.',
    senderName: 'کیانوش راد',
    senderPhone: '09179991100',
    createdAt: '۱۰ آذر ۱۴۰۵',
    status: 'new',
  },
];

const INITIAL_CONTACT_MESSAGES: ContactMessageRecord[] = [
  {
    id: 'msg-1',
    name: 'فرهاد شیرازی',
    phone: '09173004567',
    message: 'سلام، برای ثبت شعبه دوم آرایشگاه در بلوار فرهنگ‌شهر چطور اقدام کنیم؟',
    createdAt: '۱۴ آذر ۱۴۰۵',
    read: false,
  },
  {
    id: 'msg-2',
    name: 'مجید حسینی',
    phone: '09176128899',
    message: 'لطفاً محصولات مراقبت ریش برندهای جدید هم در فروشگاه اضافه شود.',
    createdAt: '۱۲ آذر ۱۴۰۵',
    read: true,
  },
];

const INITIAL_USERS: PlatformUserRecord[] = [
  { id: 'u-1', name: 'ایلیا (مدیر کل)', phone: '09170000001', role: 'admin', joinedAt: '۱ آبان ۱۴۰۵', active: true },
  { id: 'u-2', name: 'آریا رستگار', phone: '09171112233', role: 'barber', salonName: 'باربرشاپ آریا', joinedAt: '۵ آبان ۱۴۰۵', active: true },
  { id: 'u-3', name: 'سعید محمدی', phone: '09172223344', role: 'barber', salonName: 'سالن رویال', joinedAt: '۸ آبان ۱۴۰۵', active: true },
  { id: 'u-4', name: 'رضا کریمی', phone: '09171234567', role: 'customer', joinedAt: '۱۲ آبان ۱۴۰۵', active: true },
  { id: 'u-5', name: 'نیما افشاری', phone: '09179876543', role: 'customer', joinedAt: '۲۵ آبان ۱۴۰۵', active: true },
];

const INITIAL_SITE_SETTINGS: SiteSettings = {
  platformName: 'آرایشگاه‌یار (ARAYESHGAHYAR)',
  cityLabel: 'شروع فعالیت از شهر شیراز',
  supportTelegram: 'https://t.me/arayeshgahyar',
  storeBotHandle: 'https://t.me/ArayeshgahyarStoreBot',
  supportEmail: 'arayeshgahyar@gmail.com',
  instagramHandle: 'https://instagram.com/arayeshgahyar',
  baleHandle: 'https://ble.ir/arayeshgahyar',
  eitaaHandle: 'https://eitaa.com/arayeshgahyar',
  rubikaHandle: 'https://rubika.ir/arayeshgahyar',
  freeRegistrationActive: true,
  womenSectionNotice: 'بخش آرایشگاه‌های زنانه به‌زودی فعال می‌شود.',
  announcementText: 'ثبت آرایشگاه در دوره راه‌اندازی شیراز کاملاً رایگان است.',
  showAnnouncement: true,
  defaultCommissionRate: 12,
};

const INITIAL_STORE_ORDERS: StoreOrderRecord[] = [
  {
    id: 'ord-0',
    orderCode: 'ORD-1043',
    productId: 'ay-pro-kit',
    productName: 'ست اختصاصی مراقبت و استایل آرایشگاه‌یار',
    quantity: 1,
    unitPrice: 1480000,
    totalPrice: 1480000,
    supplyType: 'warehouse',
    commissionRate: 0,
    commissionAmount: 0,
    platformNetShare: 1480000,
    sellerPayout: 0,
    sellerId: 'arayeshgahyar',
    sellerName: 'انبار مرکزی آرایشگاه‌یار',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
    deliveryAddress: 'شیراز، بلوار معالی‌آباد، مجتمع نگین، طبقه ۳',
    deliveryMethod: 'پیک شهری شیراز',
    channel: 'سفارش آنلاین سایت',
    createdAt: 'هم‌اکنون',
    status: 'pending',
    trackingNote: 'آماده ارسال مستقیم از انبار مرکزی آرایشگاه‌یار',
  },
  {
    id: 'ord-1',
    orderCode: 'ORD-1042',
    productId: 'matte-wax',
    productName: 'واکس مو مات',
    quantity: 2,
    unitPrice: 350000,
    totalPrice: 700000,
    supplyType: 'partner',
    commissionRate: 12,
    commissionAmount: 84000,
    platformNetShare: 84000,
    sellerPayout: 616000,
    sellerId: 'aria',
    sellerName: 'باربرشاپ آریا',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
    deliveryAddress: 'شیراز، بلوار معالی‌آباد، مجتمع نگین، طبقه ۳',
    deliveryMethod: 'پیک شهری شیراز',
    channel: 'سفارش آنلاین سایت',
    createdAt: 'امروز ساعت ۱۵:۲۰',
    status: 'pending',
    trackingNote: 'در انتظار تأیید موجودی توسط باربرشاپ آریا',
  },
  {
    id: 'ord-2',
    orderCode: 'ORD-1041',
    productId: 'beard-oil',
    productName: 'روغن ریش',
    quantity: 1,
    unitPrice: 420000,
    totalPrice: 420000,
    supplyType: 'partner',
    commissionRate: 12,
    commissionAmount: 50400,
    platformNetShare: 50400,
    sellerPayout: 369600,
    sellerId: 'royal',
    sellerName: 'سالن رویال',
    customerName: 'نیما افشاری',
    customerPhone: '09179876543',
    deliveryAddress: 'شیراز، قصردشت، کوچه ۲۲، پلاک ۹',
    deliveryMethod: 'پیک شهری شیراز',
    channel: 'ربات تلگرام',
    createdAt: 'امروز ساعت ۱۱:۴۰',
    status: 'confirmed',
    trackingNote: 'بسته‌بندی در سالن رویال انجام شد و آماده ارسال است.',
  },
  {
    id: 'ord-3',
    orderCode: 'ORD-1039',
    productId: 'pro-clipper',
    productName: 'ماشین اصلاح حرفه‌ای',
    quantity: 1,
    unitPrice: 2800000,
    totalPrice: 2800000,
    supplyType: 'partner',
    commissionRate: 15,
    commissionAmount: 420000,
    platformNetShare: 420000,
    sellerPayout: 2380000,
    sellerId: 'pars',
    sellerName: 'پارس مدرن',
    customerName: 'امیرحسین رضایی',
    customerPhone: '09174445566',
    deliveryAddress: 'شیراز، زرگری، خیابان شهید دشت‌چمن، پلاک ۱۴',
    deliveryMethod: 'پیک شهری شیراز',
    channel: 'ربات تلگرام',
    createdAt: 'دیروز ساعت ۱۸:۱۰',
    status: 'shipped',
    trackingNote: 'تحویل به پیک سریع شیراز داده شد.',
  },
  {
    id: 'ord-4',
    orderCode: 'ORD-1036',
    productId: 'gift-box',
    productName: 'پکیج هدیه',
    quantity: 1,
    unitPrice: 980000,
    totalPrice: 980000,
    supplyType: 'partner',
    commissionRate: 12,
    commissionAmount: 117600,
    platformNetShare: 117600,
    sellerPayout: 862400,
    sellerId: 'sattarkhan',
    sellerName: 'کلاسیک ستارخان',
    customerName: 'رضا کریمی',
    customerPhone: '09171234567',
    deliveryAddress: 'تحویل حضوری در کلاسیک ستارخان (ستارخان)',
    deliveryMethod: 'تحویل حضوری در سالن',
    channel: 'سفارش آنلاین سایت',
    createdAt: '۱۲ آذر ۱۴۰۵',
    status: 'delivered',
    trackingNote: 'تحویل حضوری به مشتری با موفقیت انجام شد.',
  },
];

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [salons, setSalons] = useState<Salon[]>(SALONS);
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [customerAppointments, setCustomerAppointments] = useState<Appointment[]>(INITIAL_CUSTOMER_APPOINTMENTS);
  const [barberRequests, setBarberRequests] = useState<Appointment[]>(INITIAL_BARBER_REQUESTS);
  const [barberServices, setBarberServices] = useState<ServiceItem[]>(DEFAULT_SERVICES);
  const [partnerRequests, setPartnerRequests] = useState<PartnerApplication[]>(INITIAL_PARTNER_REQUESTS);
  const [complaints, setComplaints] = useState<ComplaintRecord[]>(INITIAL_COMPLAINTS);
  const [contactMessages, setContactMessages] = useState<ContactMessageRecord[]>(INITIAL_CONTACT_MESSAGES);
  const [platformUsers, setPlatformUsers] = useState<PlatformUserRecord[]>(INITIAL_USERS);
  const [storeOrders, setStoreOrders] = useState<StoreOrderRecord[]>(INITIAL_STORE_ORDERS);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(INITIAL_SITE_SETTINGS);
  const [navTarget, setNavTarget] = useState<NavigationTarget | null>(null);

  const openNavigation = (target: NavigationTarget) => setNavTarget(target);
  const closeNavigation = () => setNavTarget(null);

  const addBooking = (appt: Omit<Appointment, 'id' | 'status'>) => {
    const id = `appt-${Date.now()}`;
    setCustomerAppointments((prev) => [{ ...appt, id, status: 'upcoming' }, ...prev]);
    setBarberRequests((prev) => [{ ...appt, id, status: 'pending' }, ...prev]);
  };

  const updateBarberRequestStatus = (id: string, status: 'approved' | 'rejected') => {
    setBarberRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    setCustomerAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));
  };

  const updateAppointmentStatus = (
    id: string,
    status: 'upcoming' | 'completed' | 'canceled' | 'pending' | 'approved' | 'rejected'
  ) => {
    setCustomerAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));
    setBarberRequests((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
  };

  const markCustomerAppointmentReviewed = (id: string) => {
    setCustomerAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, reviewed: true } : a)));
  };

  const updateBarberService = (id: string, durationMins: number, price: number) => {
    setBarberServices((prev) =>
      prev.map((s) => (s.id === id ? { ...s, durationMins, price } : s))
    );
  };

  const addBarberProduct = (name: string, price: number, category: string) => {
    const newProduct: Product = {
      id: `custom-${Date.now()}`,
      name,
      category,
      price,
      supplyType: 'partner',
      commissionRate: siteSettings.defaultCommissionRate,
      sellerId: 'aria',
      sellerName: 'باربرشاپ آریا',
      sellerRatingFa: '۴٫۸',
      sellerLocation: 'شیراز، معالی‌آباد',
      image: INITIAL_PRODUCTS[1].image,
      gallery: INITIAL_PRODUCTS[1].gallery,
      description: 'کالای اضافه‌شده توسط باربرشاپ آریا (تأییدشده).',
      specs: [
        { label: 'عرضه‌کننده', value: 'باربرشاپ آریا' },
        { label: 'وضعیت', value: 'موجود در انبار آرایشگاه' },
      ],
      popularity: 65,
    };
    setProducts((prev) => [newProduct, ...prev]);
  };

  const addAdminProduct = ({
    name,
    price,
    category,
    supplyType,
    sellerId,
    commissionRate,
  }: {
    name: string;
    price: number;
    category: string;
    supplyType: 'warehouse' | 'partner';
    sellerId?: string;
    commissionRate?: number;
  }) => {
    const isWarehouse = supplyType === 'warehouse';
    const seller = salons.find((s) => s.id === sellerId) || salons[0];
    const effectiveCommission = isWarehouse
      ? 0
      : Math.max(0, Math.min(50, commissionRate ?? siteSettings.defaultCommissionRate));
    const newProduct: Product = {
      id: `admin-prod-${Date.now()}`,
      name,
      category,
      price,
      supplyType,
      commissionRate: effectiveCommission,
      sellerId: isWarehouse ? 'arayeshgahyar' : seller.id,
      sellerName: isWarehouse ? 'انبار مرکزی آرایشگاه‌یار' : seller.name,
      sellerRatingFa: isWarehouse ? '۵٫۰' : seller.ratingFa,
      sellerLocation: isWarehouse ? 'شیراز • ارسال مستقیم انبار مرکزی' : `شیراز، ${seller.neighborhood}`,
      image: INITIAL_PRODUCTS[0].image,
      gallery: INITIAL_PRODUCTS[0].gallery,
      description: isWarehouse
        ? 'محصول اختصاصی انبار مرکزی آرایشگاه‌یار با ارسال مستقیم و ضمانت اصالت پلتفرم.'
        : `محصول ثبت‌شده و تأییدشده توسط مدیریت برای عرضه در ${seller.name}.`,
      specs: [
        {
          label: 'منبع تأمین',
          value: isWarehouse ? 'انبار رسمی آرایشگاه‌یار (ارسال مستقیم)' : seller.name,
        },
        { label: 'وضعیت', value: isWarehouse ? 'موجود در انبار مرکزی' : 'تأیید و موجود' },
      ],
      popularity: isWarehouse ? 90 : 80,
    };
    setProducts((prev) => [newProduct, ...prev]);
  };

  const updateProductPrice = (id: string, price: number) => {
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, price } : p)));
  };

  const updateProductCommission = (id: string, commissionRate: number) => {
    const safeRate = Math.max(0, Math.min(50, commissionRate));
    setProducts((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, commissionRate: p.supplyType === 'warehouse' ? 0 : safeRate } : p
      )
    );
  };

  const deleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const addStoreOrder = ({
    productId,
    quantity,
    customerName,
    customerPhone,
    deliveryAddress,
    deliveryMethod,
    channel = 'سفارش آنلاین سایت',
  }: {
    productId: string;
    quantity: number;
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    deliveryMethod: 'پیک شهری شیراز' | 'تحویل حضوری در سالن';
    channel?: 'سفارش آنلاین سایت' | 'ربات تلگرام' | 'ثبت دستی مدیریت';
  }) => {
    const product = products.find((p) => p.id === productId) || products[0];
    const safeQty = Math.max(1, quantity);
    const totalPrice = product.price * safeQty;
    const isWarehouse = product.supplyType === 'warehouse';
    const commissionRate = isWarehouse ? 0 : product.commissionRate;
    const commissionAmount = isWarehouse ? 0 : Math.round((totalPrice * commissionRate) / 100);
    const platformNetShare = isWarehouse ? totalPrice : commissionAmount;
    const sellerPayout = isWarehouse ? 0 : totalPrice - commissionAmount;
    const code = `ORD-${Math.floor(1050 + Math.random() * 8900)}`;
    const record: StoreOrderRecord = {
      id: `ord-${Date.now()}`,
      orderCode: code,
      productId: product.id,
      productName: product.name,
      quantity: safeQty,
      unitPrice: product.price,
      totalPrice,
      supplyType: product.supplyType,
      commissionRate,
      commissionAmount,
      platformNetShare,
      sellerPayout,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      customerName: customerName.trim() || 'مشتری گرامی',
      customerPhone: customerPhone.trim() || '09170000000',
      deliveryAddress:
        deliveryMethod === 'تحویل حضوری در سالن'
          ? deliveryAddress.trim() || `تحویل حضوری در ${product.sellerName}`
          : deliveryAddress.trim() || 'شیراز',
      deliveryMethod,
      channel,
      createdAt: 'هم‌اکنون',
      status: 'pending',
      trackingNote: isWarehouse
        ? 'ثبت شد و در صف ارسال مستقیم از انبار مرکزی آرایشگاه‌یار است.'
        : 'ثبت شد و در انتظار تأیید فروشگاه همکار است.',
    };
    setStoreOrders((prev) => [record, ...prev]);
    return code;
  };

  const updateStoreOrderStatus = (
    id: string,
    status: StoreOrderRecord['status'],
    trackingNote?: string
  ) => {
    setStoreOrders((prev) =>
      prev.map((order) =>
        order.id === id
          ? {
              ...order,
              status,
              trackingNote: trackingNote !== undefined ? trackingNote : order.trackingNote,
            }
          : order
      )
    );
  };

  const toggleSalonOpen = (id: string) => {
    setSalons((prev) => prev.map((s) => (s.id === id ? { ...s, isOpen: !s.isOpen } : s)));
  };

  const updateSalonDetails = (
    id: string,
    updates: Partial<Pick<Salon, 'name' | 'neighborhood' | 'basePrice' | 'hoursLabel' | 'isOpen'>>
  ) => {
    setSalons((prev) => prev.map((s) => (s.id === id ? { ...s, ...updates } : s)));
  };

  const addSalon = ({
    name,
    neighborhood,
    address,
    basePrice,
    hoursLabel,
    telegramHandle,
  }: {
    name: string;
    neighborhood: string;
    address: string;
    basePrice: number;
    hoursLabel: string;
    telegramHandle: string;
  }) => {
    const newSalon: Salon = {
      id: `salon-${Date.now()}`,
      name,
      shortLabel: `${name.split(' ')[0]} ۵٫۰`,
      neighborhood,
      address,
      lat: 29.635 + (Math.random() - 0.5) * 0.02,
      lng: 52.502 + (Math.random() - 0.5) * 0.02,
      rating: 5.0,
      ratingFa: '۵٫۰',
      reviewCount: 1,
      basePrice,
      isOpen: true,
      hoursLabel,
      eta: '۱۰ دقیقه • ۲٫۵ کیلومتر',
      distanceKm: 2.5,
      telegramHandle: telegramHandle.replace(/^@/, '') || 'arayeshgahyar',
      image: IMAGES.salonAbstract,
      gallery: [
        { src: IMAGES.salonInterior, alt: `فضای داخلی ${name}` },
        { src: IMAGES.salonTools, alt: `تجهیزات ${name}` },
        { src: IMAGES.salonAbstract, alt: `هویت بصری ${name}` },
      ],
      services: DEFAULT_SERVICES,
      barbers: [
        {
          id: `b-${Date.now()}`,
          initial: name.trim().charAt(0) || 'آ',
          name: `استادکار ${name}`,
          experienceYears: 6,
          specialty: 'اصلاح تخصصی سر و ریش',
        },
      ],
      reviews: [
        {
          id: `rev-${Date.now()}`,
          author: 'مدیریت آرایشگاه‌یار',
          rating: 5.0,
          comment: '«مرکز جدید تأییدشده پس از بررسی مدارک صنفی و بهداشتی.»',
        },
      ],
    };
    setSalons((prev) => [newSalon, ...prev]);
  };

  const addPartnerApplication = (app: Omit<PartnerApplication, 'id' | 'submittedAt' | 'status'>) => {
    const record: PartnerApplication = {
      ...app,
      id: `part-${Date.now()}`,
      submittedAt: 'هم‌اکنون',
      status: 'pending',
    };
    setPartnerRequests((prev) => [record, ...prev]);
  };

  const approvePartnerRequest = (id: string) => {
    const target = partnerRequests.find((p) => p.id === id);
    setPartnerRequests((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, status: 'approved', adminNote: 'تأیید و به فهرست سایت اضافه شد.' } : p
      )
    );
    if (target && !salons.some((s) => s.name === target.salonName)) {
      addSalon({
        name: target.salonName,
        neighborhood: target.neighborhood,
        address: target.address || `شیراز، ${target.neighborhood}`,
        basePrice: 180000,
        hoursLabel: '۱۰:۰۰ تا ۲۲:۰۰',
        telegramHandle: target.telegramId || 'arayeshgahyar',
      });
    }
  };

  const rejectPartnerRequest = (id: string, note = 'نیاز به تکمیل مدارک') => {
    setPartnerRequests((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: 'rejected', adminNote: note } : p))
    );
  };

  const addComplaint = (
    payload: Omit<ComplaintRecord, 'id' | 'trackingCode' | 'createdAt' | 'status'>
  ) => {
    const code = `AY-${Math.floor(4900 + Math.random() * 4999)}`;
    const record: ComplaintRecord = {
      ...payload,
      id: `cmp-${Date.now()}`,
      trackingCode: code,
      createdAt: 'هم‌اکنون',
      status: 'new',
    };
    setComplaints((prev) => [record, ...prev]);
    return code;
  };

  const updateComplaintStatus = (
    id: string,
    status: 'new' | 'investigating' | 'resolved',
    adminReply?: string
  ) => {
    setComplaints((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status, adminReply: adminReply ?? c.adminReply } : c))
    );
  };

  const addContactMessage = (payload: { name: string; phone: string; message: string }) => {
    const msg: ContactMessageRecord = {
      id: `msg-${Date.now()}`,
      name: payload.name,
      phone: payload.phone,
      message: payload.message,
      createdAt: 'هم‌اکنون',
      read: false,
    };
    setContactMessages((prev) => [msg, ...prev]);
  };

  const markMessageRead = (id: string) => {
    setContactMessages((prev) => prev.map((m) => (m.id === id ? { ...m, read: true } : m)));
  };

  const toggleUserStatus = (id: string) => {
    setPlatformUsers((prev) => prev.map((u) => (u.id === id ? { ...u, active: !u.active } : u)));
  };

  const updateSiteSettings = (updates: Partial<SiteSettings>) => {
    setSiteSettings((prev) => ({ ...prev, ...updates }));
  };

  return (
    <AppContext.Provider
      value={{
        salons,
        products,
        customerAppointments,
        barberRequests,
        barberServices,
        partnerRequests,
        complaints,
        contactMessages,
        platformUsers,
        storeOrders,
        siteSettings,
        navTarget,
        openNavigation,
        closeNavigation,
        addBooking,
        updateBarberRequestStatus,
        updateAppointmentStatus,
        markCustomerAppointmentReviewed,
        updateBarberService,
        addBarberProduct,
        addAdminProduct,
        updateProductPrice,
        updateProductCommission,
        deleteProduct,
        addStoreOrder,
        updateStoreOrderStatus,
        toggleSalonOpen,
        updateSalonDetails,
        addSalon,
        addPartnerApplication,
        approvePartnerRequest,
        rejectPartnerRequest,
        addComplaint,
        updateComplaintStatus,
        addContactMessage,
        markMessageRead,
        toggleUserStatus,
        updateSiteSettings,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
