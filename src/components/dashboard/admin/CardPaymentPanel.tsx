import React, { useCallback, useEffect, useState } from 'react';
import { StatusAlert } from '../../StatusAlert';
import { useApp } from '../../../context/AppContext';
import { formatToman, toFaDigits } from '../../../data/mockData';
import { apiFetch, formatJalaliDateTime } from '../../../lib/api';

interface CardSettings {
  enabled: boolean;
  cardNumber: string;
  cardHolderName: string;
  cardBankName: string;
  expiryMinutes: number;
  telegramAdminChatId: string;
}

interface ReceiptRow {
  id: string;
  order_group_id: string;
  telegram_user_id: string;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string;
  created_at: string;
  group_code: string;
  total_amount: number;
  customer_name: string;
  customer_phone: string;
  order_code: string;
}

const RECEIPT_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار بررسی',
  approved: 'تأییدشده',
  rejected: 'ردشده',
};

/**
 * Card-to-card payment administration: card details shown in the Telegram
 * bot (admin-configured, never hard-coded) and receipt review queue.
 */
export function CardPaymentPanel() {
  const { authUser, hasPermission } = useApp();
  const isOwner = authUser?.role === 'owner';
  const canManageSettings = isOwner;
  const canReview = hasPermission('orders.manage');

  const [settings, setSettings] = useState<CardSettings | null>(null);
  const [receipts, setReceipts] = useState<ReceiptRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'all'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [settingsData, receiptsData] = await Promise.all([
        isOwner ? apiFetch<CardSettings>('/api/v1/admin/card-payment-settings') : Promise.resolve(null),
        apiFetch<{ receipts: ReceiptRow[] }>(`/api/v1/admin/payment-receipts?status=${statusFilter}`),
      ]);
      setSettings(settingsData);
      setReceipts(receiptsData.receipts ?? []);
    } catch {
      setErrorMsg('بارگذاری تنظیمات پرداخت کارت‌به‌کارت انجام نشد.');
    }
  }, [statusFilter, isOwner]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await apiFetch('/api/v1/admin/card-payment-settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSuccessMsg('تنظیمات پرداخت کارت‌به‌کارت ذخیره شد.');
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره تنظیمات انجام نشد.');
    } finally {
      setSaving(false);
    }
  };

  const review = async (receipt: ReceiptRow, decision: 'approved' | 'rejected') => {
    setBusyId(receipt.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await apiFetch(`/api/v1/admin/payment-receipts/${encodeURIComponent(receipt.id)}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: notes[receipt.id] ?? '' }),
      });
      setSuccessMsg(
        decision === 'approved'
          ? `پرداخت سفارش ${receipt.order_code} تأیید شد و به مشتری در تلگرام اطلاع داده می‌شود.`
          : `رسید سفارش ${receipt.order_code} رد شد؛ مشتری می‌تواند رسید جدید ارسال کند.`
      );
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'بررسی رسید انجام نشد.');
    } finally {
      setBusyId(null);
    }
  };

  const inputClass =
    'w-full min-h-[44px] rounded-xl bg-surface-container border border-outline px-3 py-2 font-body text-body-md text-pearl';
  const labelClass = 'font-label text-label-md text-on-surface-variant';

  return (
    <div className="flex flex-col gap-6">
      {errorMsg && <StatusAlert variant="error" message={errorMsg} />}
      {successMsg && <StatusAlert variant="success" message={successMsg} />}

      {isOwner && <section className="rounded-2xl border border-outline-variant bg-surface-container-low p-5 flex flex-col gap-4">
        <div>
          <h2 className="font-title text-title-md text-pearl">👑 پرداخت کارت‌به‌کارت در ربات تلگرام — فقط مالک</h2>
          <p className="font-body text-body-md text-on-surface-variant">
            شماره کارت زیر در ربات فروشگاه به مشتری نمایش داده می‌شود. تا وقتی این بخش فعال و شماره
            کارت ثبت نشده باشد، ربات اطلاعات کارت نشان نمی‌دهد.
          </p>
        </div>
        {settings ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex items-center gap-3 min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enabled}
                disabled={!canManageSettings}
                onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                className="w-5 h-5 accent-[#19e6e6]"
              />
              <span className={labelClass}>فعال‌سازی پرداخت کارت‌به‌کارت در ربات</span>
            </label>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="card-number" className={labelClass}>شماره کارت (۱۶ رقم)</label>
              <input
                id="card-number"
                dir="ltr"
                inputMode="numeric"
                autoComplete="off"
                value={settings.cardNumber}
                disabled={!canManageSettings}
                onChange={(e) => setSettings({ ...settings, cardNumber: e.target.value.replace(/\D/g, '').slice(0, 16) })}
                className={`${inputClass} text-left tracking-widest`}
                placeholder="6037-xxxx-xxxx-xxxx"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="card-holder" className={labelClass}>نام صاحب کارت</label>
              <input
                id="card-holder"
                value={settings.cardHolderName}
                disabled={!canManageSettings}
                onChange={(e) => setSettings({ ...settings, cardHolderName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="card-bank" className={labelClass}>نام بانک</label>
              <input
                id="card-bank"
                value={settings.cardBankName}
                disabled={!canManageSettings}
                onChange={(e) => setSettings({ ...settings, cardBankName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="card-expiry" className={labelClass}>مهلت پرداخت و رزرو موجودی (دقیقه)</label>
              <input
                id="card-expiry"
                type="number"
                min={5}
                max={10080}
                value={settings.expiryMinutes}
                disabled={!canManageSettings}
                onChange={(e) => setSettings({ ...settings, expiryMinutes: Number(e.target.value) || 120 })}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tg-admin-chat" className={labelClass}>
                شناسه عددی تلگرام مالک ربات (فقط مالک)
              </label>
              <input
                id="tg-admin-chat"
                dir="ltr"
                inputMode="numeric"
                value={settings.telegramAdminChatId}
                disabled={!canManageSettings}
                onChange={(e) => setSettings({ ...settings, telegramAdminChatId: e.target.value.replace(/[^\d-]/g, '') })}
                className={`${inputClass} text-left`}
              />
            </div>
            {canManageSettings && (
              <button
                type="button"
                onClick={() => void saveSettings()}
                disabled={saving}
                className="min-h-[46px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-lg disabled:opacity-60 sm:col-span-2"
              >
                {saving ? 'در حال ذخیره…' : 'ذخیره تنظیمات پرداخت'}
              </button>
            )}
          </div>
        ) : (
          <p className="font-body text-body-md text-on-surface-variant">در حال بارگذاری تنظیمات…</p>
        )}
      </section>}

      <section className="rounded-2xl border border-outline-variant bg-surface-container-low p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-title text-title-md text-pearl">رسیدهای کارت‌به‌کارت</h2>
          <div className="flex gap-2" role="tablist" aria-label="فیلتر وضعیت رسید">
            {(
              [
                { id: 'pending', label: 'در انتظار بررسی' },
                { id: 'all', label: 'همه' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[40px] px-4 rounded-xl font-label text-label-md border ${
                  statusFilter === tab.id
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-container text-on-surface border-outline'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {receipts.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">
            رسیدی در این وضعیت وجود ندارد.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {receipts.map((receipt) => (
              <li
                key={receipt.id}
                className="rounded-xl border border-outline-variant bg-surface-container p-4 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-label text-label-lg text-pearl">
                    سفارش {receipt.order_code} — {formatToman(receipt.total_amount)}
                  </p>
                  <span className="font-label text-label-sm text-on-surface-variant">
                    {RECEIPT_STATUS_FA[receipt.status]} • {formatJalaliDateTime(receipt.created_at)}
                  </span>
                </div>
                <p className="font-body text-body-md text-on-surface-variant">
                  مشتری: {receipt.customer_name} — {toFaDigits(receipt.customer_phone)}
                </p>
                <a
                  href={`/api/v1/admin/payment-receipts/${encodeURIComponent(receipt.id)}/image`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-label text-label-md text-primary underline underline-offset-4"
                >
                  مشاهده تصویر رسید
                </a>
                {receipt.status === 'pending' && canReview && (
                  <div className="flex flex-col gap-3">
                    <label className="flex flex-col gap-1.5">
                      <span className={labelClass}>یادداشت بررسی (در صورت رد، برای مشتری ارسال می‌شود)</span>
                      <input
                        value={notes[receipt.id] ?? ''}
                        onChange={(e) => setNotes({ ...notes, [receipt.id]: e.target.value })}
                        className={inputClass}
                        placeholder="مثلاً: مبلغ واریزی با سفارش مطابقت ندارد"
                      />
                    </label>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={busyId === receipt.id}
                        onClick={() => void review(receipt, 'approved')}
                        className="min-h-[46px] px-6 rounded-xl bg-emerald-500 text-white font-label text-label-lg disabled:opacity-60"
                      >
                        تأیید پرداخت
                      </button>
                      <button
                        type="button"
                        disabled={busyId === receipt.id}
                        onClick={() => void review(receipt, 'rejected')}
                        className="min-h-[46px] px-6 rounded-xl border border-red-400/60 text-red-300 font-label text-label-lg disabled:opacity-60"
                      >
                        رد رسید
                      </button>
                    </div>
                  </div>
                )}
                {receipt.review_note && (
                  <p className="font-body text-body-sm text-on-surface-variant">
                    یادداشت بررسی: {receipt.review_note}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
