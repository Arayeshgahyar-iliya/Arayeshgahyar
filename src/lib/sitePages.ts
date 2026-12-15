import type { SitePageKey } from './api';

export interface SitePageMeta {
  key: SitePageKey;
  label: string;
  routeLabel: string;
  icon: string;
  description: string;
}

export const SITE_PAGES_META: SitePageMeta[] = [
  {
    key: 'home',
    label: 'صفحه اصلی سایت',
    routeLabel: '/',
    icon: 'home',
    description: 'صفحه اول، جست‌وجوی سریع و ویترین آرایشگاه‌ها و فروشگاه',
  },
  {
    key: 'salons',
    label: 'فهرست و نقشه آرایشگاه‌ها',
    routeLabel: '/salons و /salon/*',
    icon: 'map',
    description: 'لیست کامل سالن‌ها، نقشه شیراز و صفحه جزئیات هر آرایشگاه',
  },
  {
    key: 'booking',
    label: 'رزرو آنلاین نوبت',
    routeLabel: '/booking',
    icon: 'calendar_month',
    description: 'انتخاب خدمت، آرایشگر و ساعت خالی و ثبت نهایی نوبت',
  },
  {
    key: 'store',
    label: 'فروشگاه تخصصی و محصولات',
    routeLabel: '/store و /product/*',
    icon: 'shopping_bag',
    description: 'مشاهده محصولات، افزودن به سبد خرید و ثبت سفارش آنلاین',
  },
  {
    key: 'partner_register',
    label: 'ثبت آرایشگاه و همکاری',
    routeLabel: '/partner-register',
    icon: 'add_business',
    description: 'فرم ثبت‌نام سالن‌های جدید و بارگذاری مدارک صنفی',
  },
  {
    key: 'verified',
    label: 'استاندارد اعتماد و نشان تأییدشده',
    routeLabel: '/verified',
    icon: 'verified',
    description: 'توضیحات بررسی مدارک، نظرات واقعی و نشان اعتماد آرایشگاه‌یار',
  },
  {
    key: 'complaints',
    label: 'ثبت و پیگیری شکایت',
    routeLabel: '/complaints',
    icon: 'gavel',
    description: 'ارسال گزارش، شکایت و پیگیری وضعیت با کد رهگیری',
  },
  {
    key: 'contact',
    label: 'تماس با ما و پشتیبانی',
    routeLabel: '/contact',
    icon: 'support_agent',
    description: 'ارسال پیام به پشتیبانی و مشاهده کانال‌های ارتباطی رسمی',
  },
  {
    key: 'about',
    label: 'درباره آرایشگاه‌یار',
    routeLabel: '/about',
    icon: 'info',
    description: 'معرفی پلتفرم، مأموریت و رویکرد شفافیت خدمات در شیراز',
  },
  {
    key: 'legal',
    label: 'قوانین، حریم خصوصی و کوکی‌ها',
    routeLabel: '/legal • /terms • /privacy',
    icon: 'policy',
    description: 'صفحه قوانین استفاده، سیاست پرداخت و حفاظت از داده‌ها',
  },
  {
    key: 'account',
    label: 'حساب کاربری مشتریان',
    routeLabel: '/account',
    icon: 'person',
    description: 'پروفایل کاربر، لیست نوبت‌ها، سفارش‌ها و تنظیمات امنیتی',
  },
  {
    key: 'barber_panel',
    label: 'پنل آرایشگاه‌ها و فروشندگان',
    routeLabel: 'مسیر اختصاصی همکاران',
    icon: 'content_cut',
    description: 'مدیریت نوبت‌های دریافتی، زمان‌های آزاد و سفارش‌های همکار',
  },
];
