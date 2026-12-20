import React from 'react';
import { Link, useLocation } from 'react-router-dom';

interface AuthRequiredGateProps {
  title: string;
  description: string;
  benefits?: string[];
  nextPath?: string;
}

export function AuthRequiredGate({
  title,
  description,
  benefits = [
    'ذخیره دائمی تمام اطلاعات و جلوگیری از گم‌شدن درخواست‌ها',
    'دریافت فوری پاسخ پشتیبانی، کد پیگیری و وضعیت بررسی در حساب کاربری',
    'دسترسی سریع به تاریخچه کامل نوبت‌ها، سفارش‌ها و پیام‌ها از هر دستگاه',
  ],
  nextPath,
}: AuthRequiredGateProps) {
  const location = useLocation();
  const target = nextPath || `${location.pathname}${location.search}`;
  const encodedNext = encodeURIComponent(target);

  return (
    <section
      className="bg-surface-container border-2 border-[#e5c158]/40 rounded-2xl p-6 sm:p-8 flex flex-col gap-5 max-w-2xl mx-auto w-full shadow-[0_12px_40px_rgba(0,0,0,0.28)]"
      role="region"
      aria-label="نیاز به ورود یا ساخت حساب کاربری"
    >
      <div className="flex items-start gap-4">
        <div
          className="w-12 h-12 rounded-2xl bg-[#e5c158]/15 border border-[#e5c158]/45 text-[#f0d680] flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          <span className="material-symbols-outlined text-headline-sm">account_circle</span>
        </div>
        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="font-label text-label-sm text-[#f0d680]">
            ادامه با حساب کاربری امن
          </span>
          <h2 className="font-headline text-headline-sm sm:text-headline-md text-pearl">
            {title}
          </h2>
          <p className="font-body text-body-md text-on-surface-variant leading-relaxed">
            {description}
          </p>
        </div>
      </div>

      {benefits.length > 0 && (
        <ul className="bg-surface-container-low border border-outline-variant rounded-xl p-4 flex flex-col gap-2.5">
          {benefits.map((item) => (
            <li
              key={item}
              className="flex items-start gap-2.5 font-body text-body-sm text-pearl/90"
            >
              <span
                className="material-symbols-outlined text-title-sm text-[#32c48d] shrink-0 mt-0.5"
                aria-hidden="true"
              >
                check_circle
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Link
          to={`/register?next=${encodedNext}`}
          className="min-h-[48px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center justify-center gap-2 hover:opacity-95 transition-opacity flex-1 sm:flex-initial"
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            person_add
          </span>
          <span>ساخت حساب کاربری جدید</span>
        </Link>
        <Link
          to={`/login?next=${encodedNext}`}
          className="min-h-[48px] px-6 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center gap-2 hover:border-primary transition-colors flex-1 sm:flex-initial"
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            login
          </span>
          <span>ورود به حساب موجود</span>
        </Link>
      </div>
    </section>
  );
}
