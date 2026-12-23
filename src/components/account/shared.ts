import { toFaDigits } from '../../data/mockData';
import type { UserRole } from '../../lib/api';

export type AccountTab =
  | 'profile'
  | 'bookings'
  | 'orders'
  | 'activity'
  | 'saved'
  | 'addresses'
  | 'notifications'
  | 'security';

// Synonyms so customers find a tool with their own words.
export const ACCOUNT_TOOLS: { id: AccountTab; label: string; group: string; keywords: string }[] = [
  { id: 'bookings', label: '📅 نوبت‌های من', group: 'نوبت و سفارش', keywords: 'نوبت رزرو قرار آرایشگاه لغو' },
  { id: 'orders', label: '📦 سفارش‌ها', group: 'نوبت و سفارش', keywords: 'سفارش خرید پرداخت رسید پیگیری ارسال کارت به کارت' },
  { id: 'notifications', label: '🔔 اعلان‌ها', group: 'پیام‌ها', keywords: 'اعلان پیام اطلاع رسانی خبر' },
  { id: 'saved', label: '❤️ ذخیره‌شده‌ها', group: 'پیام‌ها', keywords: 'ذخیره علاقه مندی سالن نشان شده' },
  { id: 'activity', label: '⭐ نظرات و شکایات', group: 'پیام‌ها', keywords: 'نظر شکایت امتیاز اعتراض' },
  { id: 'profile', label: '👤 مشخصات من', group: 'حساب من', keywords: 'مشخصات نام موبایل ایمیل عکس پروفایل' },
  { id: 'addresses', label: '📍 نشانی‌ها', group: 'حساب من', keywords: 'نشانی آدرس پستی کد پستی تحویل' },
  { id: 'security', label: '🔐 رمز و امنیت', group: 'حساب من', keywords: 'رمز امنیت ورود دو مرحله ای تایید ایمیل نشست بازیابی رمز عبور تلگرام ربات اتصال' },
];

export const ROLE_LABEL_FA: Record<UserRole, string> = {
  owner: 'مالک پلتفرم',
  admin: 'مدیر سامانه',
  barber: 'آرایشگر و مدیر سالن',
  customer: 'مشتری',
};

export const ORDER_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  paid: 'پرداخت تأییدشده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده با پیک',
  delivered: 'تحویل‌داده‌شده',
  canceled: 'لغوشده',
  cancelled: 'لغوشده',
};

export const normalizeOtpDigits = (raw: string): string =>
  raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\D/g, '')
    .slice(0, 6);

export const formatCountdownFa = (msLeft: number): string => {
  const totalSec = Math.max(0, Math.ceil(msLeft / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return toFaDigits(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
};
