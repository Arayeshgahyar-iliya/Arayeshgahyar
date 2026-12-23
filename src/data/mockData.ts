import { SITE_LOGO_128 } from '../assets/platformLogos';

export const IMAGES = {
  // 128px variant for header/footer/panels (displayed <=44px); the 512px
  // original stays for og:image/favicon and the About page.
  logo: SITE_LOGO_128,
  logoLarge: `${import.meta.env.BASE_URL}assets/aistudio/logo_283464ab.webp`,
  salonAbstract:
    `${import.meta.env.BASE_URL}assets/fallback/salon.svg`,
  salonInterior:
    `${import.meta.env.BASE_URL}assets/fallback/salon.svg`,
  salonTools:
    `${import.meta.env.BASE_URL}assets/fallback/salon.svg`,
  productWax:
    `${import.meta.env.BASE_URL}assets/fallback/product.svg`,
  productBeardOil:
    `${import.meta.env.BASE_URL}assets/fallback/product.svg`,
  productClipper:
    `${import.meta.env.BASE_URL}assets/fallback/product.svg`,
  productGiftBox:
    `${import.meta.env.BASE_URL}assets/fallback/product.svg`,
  productPerfume:
    `${import.meta.env.BASE_URL}assets/fallback/product.svg`,
  productSkincare:
    `${import.meta.env.BASE_URL}assets/fallback/product.svg`,
} as const;

export interface ServiceItem {
  id: string;
  code?: string;
  name: string;
  durationMins: number;
  price: number;
}

export interface BarberItem {
  id: string;
  initial: string;
  name: string;
  experienceYears: number;
  specialty: string;
  avatarImageKey?: string;
}

export interface SalonReview {
  id: string;
  author: string;
  rating: number;
  comment: string;
  salonReply?: string | null;
  createdAt?: string;
}

export interface WorkingHourItem {
  weekday: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

export interface Salon {
  id: string;
  dbId?: string;
  slug?: string;
  name: string;
  shortLabel: string;
  neighborhood: string;
  address: string;
  lat: number;
  lng: number;
  genderTarget?: 'men' | 'women' | 'both' | string;
  phone?: string;
  description?: string;
  instagramHandle?: string;
  rating: number;
  ratingFa: string;
  reviewCount: number;
  basePrice: number;
  isOpen: boolean;
  isVerified?: boolean;
  hoursLabel: string;
  eta: string;
  distanceKm: number;
  telegramHandle: string;
  image: string;
  logoImageKey?: string;
  gallery: { src: string; alt: string }[];
  services: ServiceItem[];
  barbers: BarberItem[];
  reviews: SalonReview[];
  workingHours?: WorkingHourItem[];
}

export interface ImageFocal { x: number; y: number; zoom: number }
export interface Product {
  id: string;
  dbId?: string;
  slug?: string;
  sku?: string;
  name: string;
  category: string;
  price: number;
  originalPrice?: number;
  discountPrice?: number | null;
  discountPercent?: number;
  supplyType: 'warehouse' | 'partner';
  commissionRate?: number;
  sellerId: string;
  sellerName: string;
  sellerRatingFa: string;
  sellerLocation: string;
  image: string;
  imageFocal?: ImageFocal;
  cardImage?: string;
  gallery: { src: string; alt: string; focal?: ImageFocal }[];
  description: string;
  searchKeywords?: string;
  specs: { label: string; value: string }[];
  stockQty?: number;
  popularity: number;
}

export interface Appointment {
  id: string;
  bookingCode?: string;
  salonId: string;
  salonName: string;
  neighborhood: string;
  servicesText: string;
  barberName: string;
  dateTimeText: string;
  startAt?: string;
  price: number;
  status: 'upcoming' | 'completed' | 'canceled' | 'pending' | 'approved' | 'rejected';
  customerName: string;
  customerPhone: string;
  reviewed?: boolean;
}

export const STORE_CATEGORIES = [
  { id: 'ابزار آرایشگری', label: 'ابزار آرایشگری (ماشین، قیچی، سشوار)', shortLabel: 'ابزار آرایشگری', icon: 'content_cut' },
  { id: 'مراقبت مو و ریش', label: 'مراقبت مو و ریش', shortLabel: 'مراقبت مو و ریش', icon: 'face_retouching_natural' },
  { id: 'مراقبت پوست', label: 'مراقبت پوست', shortLabel: 'مراقبت پوست', icon: 'spa' },
  { id: 'لوازم بهداشتی', label: 'لوازم بهداشتی و یکبار مصرف', shortLabel: 'لوازم بهداشتی و یکبار مصرف', icon: 'sanitizer' },
  { id: 'عطر و ادکلن', label: 'عطر و ادکلن', shortLabel: 'عطر و ادکلن', icon: 'water_drop' },
  { id: 'پکیج و هدیه', label: 'پکیج و هدیه', shortLabel: 'پکیج و هدیه', icon: 'redeem' },
];

export const SHIRAZ_NEIGHBORHOODS = [
  'معالی‌آباد',
  'قصردشت',
  'زرگری',
  'ستارخان',
  'چمران',
  'ملاصدرا',
];

export function formatToman(amount: number): string {
  return `${Math.max(0, Math.round(amount)).toLocaleString('fa-IR')} تومان`;
}

export function toFaDigits(value: number | string): string {
  const map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(value).replace(/\d/g, (d) => map[Number(d)]);
}
