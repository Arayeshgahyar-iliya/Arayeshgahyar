import { useState } from 'react';
import { formatJalaliDateTime } from '../../../lib/api';

export interface ClaimInviteData {
  id: string;
  salonId: string;
  code: string;
  codeHint: string;
  invitePath: string;
  targetPhone?: string;
  recipientNote?: string;
  expiresAt: string;
  status: 'active';
}

interface AdminSalonClaimInviteCardProps {
  salonName: string;
  invite: ClaimInviteData;
  onClose?: () => void;
}

export function AdminSalonClaimInviteCard({
  salonName,
  invite,
  onClose,
}: AdminSalonClaimInviteCardProps) {
  const [copiedKey, setCopiedKey] = useState<'code' | 'link' | 'message' | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://arayeshgahyar.ir';
  const fullUrl = `${origin}${invite.invitePath}`;
  const readyMessage = [
    `سلام و احترام؛`,
    `صفحه آرایشگاه «${salonName}» در آرایشگاه‌یار ساخته شده است.`,
    `برای ورود به پنل اختصاصی و تکمیل اطلاعات سالن، آرایشگران، خدمات و تصاویر:`,
    ``,
    `کد اختصاصی یک‌بارمصرف: ${invite.code}`,
    `لینک مستقیم فعال‌سازی: ${fullUrl}`,
    ``,
    `کافی است با لینک بالا وارد شوید (یا در سایت ثبت‌نام کنید) و پنل آرایشگاه خودتان را تحویل بگیرید.`,
  ].join('\n');

  const copyText = async (value: string, key: 'code' | 'link' | 'message') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      // Fallback ignored gracefully
    }
  };

  const telegramShareUrl = `https://t.me/share/url?url=${encodeURIComponent(fullUrl)}&text=${encodeURIComponent(
    `کد اختصاصی تحویل پنل آرایشگاه «${salonName}» در آرایشگاه‌یار: ${invite.code}`
  )}`;

  return (
    <div className="bg-surface-container border border-primary/45 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="font-title text-title-md text-pearl">
            کد اختصاصی تحویل «{salonName}» آماده است
          </h3>
          <p className="font-body text-body-sm text-on-surface-variant">
            این کد یک‌بارمصرف است و فقط همین یک بار به‌صورت کامل نمایش داده می‌شود. آن را کپی کنید و برای صاحب آرایشگاه بفرستید.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-pearl font-label text-label-sm shrink-0"
          >
            بستن
          </button>
        )}
      </div>

      <div className="rounded-xl bg-surface-container-low border border-outline p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="font-label text-label-sm text-on-surface-variant">کد اختصاصی یک‌بارمصرف</span>
          <strong
            dir="ltr"
            className="font-display text-headline-sm sm:text-headline-md text-primary tracking-widest tabular-nums text-right select-all"
          >
            {invite.code}
          </strong>
        </div>
        <button
          type="button"
          onClick={() => void copyText(invite.code, 'code')}
          className="min-h-[42px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm shrink-0"
        >
          {copiedKey === 'code' ? 'کپی شد' : 'کپی کد'}
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="font-label text-label-sm text-on-surface-variant">لینک مستقیم فعال‌سازی</span>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            readOnly
            dir="ltr"
            value={fullUrl}
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-pearl font-body text-body-sm text-left"
          />
          <button
            type="button"
            onClick={() => void copyText(fullUrl, 'link')}
            className="min-h-[42px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary shrink-0"
          >
            {copiedKey === 'link' ? 'لینک کپی شد' : 'کپی لینک'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void copyText(readyMessage, 'message')}
          className="min-h-[42px] px-4 rounded-xl bg-primary/15 border border-primary/45 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors"
        >
          {copiedKey === 'message' ? 'متن پیام کپی شد' : 'کپی متن آماده برای ارسال'}
        </button>
        <a
          href={telegramShareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[42px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm inline-flex items-center hover:border-primary"
        >
          اشتراک‌گذاری در تلگرام
        </a>
      </div>

      <p className="font-label text-label-sm text-on-surface-variant tabular-nums">
        اعتبار تا: {formatJalaliDateTime(invite.expiresAt)}
        {invite.targetPhone
          ? ` · قفل امنیتی روی شماره: ${invite.targetPhone}`
          : ' · بدون قفل شماره (توصیه می‌شود برای امنیت بیشتر شماره مالک ثبت شود)'}
        {invite.recipientNote ? ` · یادداشت: ${invite.recipientNote}` : ''}
      </p>
    </div>
  );
}
