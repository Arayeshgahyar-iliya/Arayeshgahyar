import React, { useCallback, useEffect, useState } from 'react';
import { StatusAlert } from '../../StatusAlert';
import { ConfirmDialog } from '../../ConfirmDialog';
import { SlideOver } from '../../SlideOver';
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

interface BotManager { telegramUserId: string; permissions: string[]; isActive: boolean; createdAt: string; lastActionAt: string | null }
const BOT_MANAGER_PERMISSIONS = [
  { id: 'tickets', label: '💬 تیکت‌های پشتیبانی' },
  { id: 'orders', label: '🚚 سفارش‌های در انتظار ارسال' },
  { id: 'receipts', label: '🧾 بررسی رسیدهای کارت‌به‌کارت' },
] as const;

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
  receipt_type?: string;
  text_tracking?: string | null;
  text_tracking_masked?: string | null;
  text_amount_toman?: number | null;
  text_paid_at?: string | null;
  text_card_last4?: string | null;
  text_risk_score?: number | null;
  text_risk_reasons?: string | null;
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
  const [botManagers, setBotManagers] = useState<BotManager[]>([]);
  const [managerPermissions, setManagerPermissions] = useState<string[]>(['tickets', 'orders']);
  const [managerInvite, setManagerInvite] = useState<string | null>(null);
  const [managerBusy, setManagerBusy] = useState(false);
  const [channelEntryUrl, setChannelEntryUrl] = useState<string | null>(null);
  const [confirmTextApprove, setConfirmTextApprove] = useState<ReceiptRow | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [settingsData, receiptsData] = await Promise.all([
        isOwner ? apiFetch<CardSettings>('/api/v1/admin/card-payment-settings') : Promise.resolve(null),
        apiFetch<{ receipts: ReceiptRow[] }>(`/api/v1/admin/payment-receipts?status=${statusFilter}`),
      ]);
      setSettings(settingsData);
      if (isOwner) {
        const managersData = await apiFetch<{ managers: BotManager[] }>('/api/v1/admin/telegram-managers').catch(() => ({ managers: [] }));
        setBotManagers(managersData.managers ?? []);
      }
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

  const createBotManagerInvite = async () => {
    setManagerBusy(true); setErrorMsg(null); setSuccessMsg(null);
    try {
      const res = await apiFetch<{ instruction: string }>('/api/v1/admin/telegram-managers/invite', {
        method: 'POST', body: JSON.stringify({ permissions: managerPermissions }),
      });
      setManagerInvite(res.instruction);
      setSuccessMsg('کد دعوت مدیر ربات ساخته شد؛ فقط به همان شخص بدهید. کد یک‌بارمصرف و ۱۵ دقیقه معتبر است.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ساخت کد دعوت مدیر ربات انجام نشد.');
    } finally { setManagerBusy(false); }
  };

  const runPiiBackfill = async () => {
    setManagerBusy(true); setErrorMsg(null); setSuccessMsg(null);
    try {
      for (let i = 0; i < 50; i++) {
        const res = await apiFetch<{ done: boolean; users: number; addresses: number }>(
          '/api/v1/owner/pii-backfill', { method: 'POST', body: '{}' });
        if (res.done) break;
      }
      setSuccessMsg('🔐 اطلاعات حساس کاربران و نشانی‌ها رمزنگاری شد و شماره کارت مقصد هم رمزنگاری و متن ساده‌اش پاک شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'رمزنگاری اطلاعات حساس انجام نشد.');
    } finally { setManagerBusy(false); }
  };

  const createChannelEntryLink = async () => {
    setManagerBusy(true); setErrorMsg(null); setSuccessMsg(null);
    try {
      const res = await apiFetch<{ url: string }>('/api/v1/telegram/entry-link', {
        method: 'POST', body: JSON.stringify({ source: 'channel' }),
      });
      setChannelEntryUrl(res.url);
      setSuccessMsg('لینک ورود از کانال ساخته شد؛ همین لینک را در کانال تلگرام بگذارید تا ربات کاربر را مستقیم به فروشگاه و خرید مستقیم ببرد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ساخت لینک کانال انجام نشد.');
    } finally { setManagerBusy(false); }
  };

  const revokeBotManager = async (telegramUserId: string) => {
    setManagerBusy(true); setErrorMsg(null);
    try {
      await apiFetch('/api/v1/admin/telegram-managers/revoke', {
        method: 'POST', body: JSON.stringify({ telegramUserId }),
      });
      setSuccessMsg('دسترسی مدیر ربات لغو شد.');
      await load();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'لغو دسترسی مدیر ربات انجام نشد.');
    } finally { setManagerBusy(false); }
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

      {isOwner && <section className="rounded-2xl border border-outline-variant bg-surface-container-low p-5 flex flex-col gap-4">
        <div>
          <h2 className="font-title text-title-md text-pearl">🛡️ مدیر ربات تلگرام — دسترسی محدود، فقط مالک اضافه می‌کند</h2>
          <p className="font-body text-body-md text-on-surface-variant">
            شما مالک ربات هستید؛ مدیر ربات فقط همان دسترسی‌هایی را دارد که اینجا انتخاب می‌کنید و به تنظیمات کارت، آمار مالک، پیام همگانی، ساخت مدیر و پنل سایت دسترسی ندارد. در ربات هم پنل او با عنوان «پنل مدیر ربات» جدا از «پنل مالک ربات» نمایش داده می‌شود.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {BOT_MANAGER_PERMISSIONS.map((permission) => (
            <label key={permission.id} className="flex items-center gap-2 min-h-[44px] cursor-pointer">
              <input type="checkbox" className="w-5 h-5 accent-[#19e6e6]"
                checked={managerPermissions.includes(permission.id)}
                onChange={(e) => setManagerPermissions((prev) => e.target.checked ? [...prev, permission.id] : prev.filter((id) => id !== permission.id))} />
              <span className={labelClass}>{permission.label}</span>
            </label>
          ))}
        </div>
        <button type="button" disabled={managerBusy || managerPermissions.length === 0}
          onClick={() => void createBotManagerInvite()}
          className="min-h-[46px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-lg disabled:opacity-60 self-start">
          {managerBusy ? 'در حال ساخت…' : 'ساخت کد دعوت مدیر ربات'}
        </button>
        <button type="button" disabled={managerBusy}
          onClick={() => void createChannelEntryLink()}
          className="min-h-[46px] px-6 rounded-xl border border-primary/60 text-primary font-label text-label-lg disabled:opacity-60 self-start">
          📣 ساخت لینک ورود ربات برای کانال تلگرام
        </button>
        <button type="button" disabled={managerBusy}
          onClick={() => void runPiiBackfill()}
          className="min-h-[46px] px-6 rounded-xl border border-emerald-400/60 text-emerald-300 font-label text-label-lg disabled:opacity-60 self-start">
          🔐 رمزنگاری اطلاعات حساس کاربران و نشانی‌ها
        </button>
        {channelEntryUrl && <p className="rounded-xl bg-surface-container border border-outline p-3 font-label text-label-md text-pearl break-all" dir="ltr">{channelEntryUrl}</p>}
        {managerInvite && <p className="rounded-xl bg-surface-container border border-outline p-3 font-label text-label-md text-pearl break-all" dir="ltr">{managerInvite}</p>}
        {botManagers.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">هنوز مدیر ربات اضافه نشده است.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {botManagers.map((manager) => (
              <li key={manager.telegramUserId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-container border border-outline-variant p-3">
                <span className="font-label text-label-md text-pearl">
                  🛡️ مدیر ربات <span dir="ltr">{manager.telegramUserId}</span> — {manager.isActive ? 'فعال' : 'لغوشده'} — {manager.permissions.join('، ')}
                </span>
                {manager.isActive && <button type="button" disabled={managerBusy}
                  onClick={() => void revokeBotManager(manager.telegramUserId)}
                  className="min-h-[40px] px-4 rounded-xl border border-red-400/60 text-red-300 font-label text-label-md disabled:opacity-60">لغو دسترسی مدیر</button>}
              </li>
            ))}
          </ul>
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
                className={`rounded-xl border bg-surface-container p-4 flex flex-col gap-3 ${detailId === receipt.id ? 'border-primary ring-1 ring-primary/50' : 'border-outline-variant'}`}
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
                <button type="button" onClick={() => setDetailId(receipt.id)}
                  className="self-start min-h-[44px] px-4 rounded-xl border border-outline text-pearl font-label text-label-md">
                  مشاهده جزئیات کنار فهرست ‹
                </button>
{receipt.receipt_type === 'text' ? (
                  <div className="rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 grid gap-1.5 font-body text-body-md">
                    <p className="font-bold">✍️ رسید متنی — فقط ادعای پرداخت است، پرداخت را خودکار تأیید نمی‌کند.</p>
                    <p>شماره پیگیری: <b dir="ltr" className="tabular-nums">{receipt.text_tracking ?? receipt.text_tracking_masked ?? '—'}</b></p>
                    <p>مبلغ اعلامی: <b>{receipt.text_amount_toman != null ? formatToman(receipt.text_amount_toman) : '—'}</b>
                      {receipt.text_paid_at ? ` · ساعت واریز اعلامی: ${formatJalaliDateTime(receipt.text_paid_at)}` : ''}
                      {receipt.text_card_last4 ? ` · چهار رقم آخر کارت مشتری: ${toFaDigits(receipt.text_card_last4)}` : ''}</p>
                    <p>امتیاز خطر: <b>{toFaDigits(receipt.text_risk_score ?? 0)} از ۱۰۰</b>
                      {receipt.text_risk_reasons ? ` (${receipt.text_risk_reasons})` : ''}</p>
                    <p className="text-on-surface-variant">قبل از تأیید، شماره پیگیری و مبلغ را با صورت‌حساب بانک خودتان تطبیق دهید.</p>
                  </div>
                ) : (
                  <a
                    href={`/api/v1/admin/payment-receipts/${encodeURIComponent(receipt.id)}/image`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-label text-label-md text-primary underline underline-offset-4 min-h-[44px] inline-flex items-center"
                  >
                    مشاهده تصویر رسید
                  </a>
                )}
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
                        onClick={() => receipt.receipt_type === 'text' ? setConfirmTextApprove(receipt) : void review(receipt, 'approved')}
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
{detailId && (() => {
        const idx = receipts.findIndex((r) => r.id === detailId);
        const receipt = receipts[idx];
        if (!receipt) return null;
        return (
          <SlideOver title={`جزئیات رسید سفارش ${receipt.order_code}`}
            onClose={() => setDetailId(null)}
            onPrev={() => idx > 0 && setDetailId(receipts[idx - 1].id)}
            onNext={() => idx < receipts.length - 1 && setDetailId(receipts[idx + 1].id)}
            hasPrev={idx > 0} hasNext={idx < receipts.length - 1}>
            <div className="ay-settings-group">
              <p className="ay-settings-group-title">سفارش و مشتری</p>
              <p className="ay-settings-row">مبلغ سفارش<span className="ay-settings-value">{formatToman(receipt.total_amount)}</span></p>
              <p className="ay-settings-row">وضعیت<span className="ay-settings-value">{RECEIPT_STATUS_FA[receipt.status]}</span></p>
              <p className="ay-settings-row">مشتری<span className="ay-settings-value">{receipt.customer_name}</span></p>
              <p className="ay-settings-row">ثبت رسید<span className="ay-settings-value">{formatJalaliDateTime(receipt.created_at)}</span></p>
            </div>
            {receipt.receipt_type === 'text' ? (
              <div className="rounded-xl border border-amber-400/50 bg-amber-400/10 p-4 grid gap-2">
                <p className="font-bold">✍️ رسید متنی — فقط ادعای پرداخت</p>
                <p>شماره پیگیری: <b dir="ltr">{receipt.text_tracking ?? receipt.text_tracking_masked ?? '—'}</b></p>
                <p>مبلغ اعلامی: {receipt.text_amount_toman != null ? formatToman(receipt.text_amount_toman) : '—'}</p>
                <p>امتیاز خطر: {toFaDigits(receipt.text_risk_score ?? 0)} از ۱۰۰</p>
                <p className="text-on-surface-variant">قبل از تأیید با صورت‌حساب بانک تطبیق دهید؛ فهرست و جای شما حفظ شده است.</p>
              </div>
            ) : (
              <a href={`/api/v1/admin/payment-receipts/${encodeURIComponent(receipt.id)}/image`}
                target="_blank" rel="noopener noreferrer"
                className="min-h-[48px] px-5 rounded-xl bg-primary text-on-primary font-bold inline-flex items-center justify-center">
                مشاهده تصویر رسید
              </a>
            )}
          </SlideOver>
        );
      })()}
      {confirmTextApprove && (
        <ConfirmDialog
          title={`تأیید پرداخت سفارش ${confirmTextApprove.order_code}؟`}
          body={`رسید متنی فقط ادعای پرداخت است. شماره پیگیری ${confirmTextApprove.text_tracking ?? confirmTextApprove.text_tracking_masked ?? ''} و مبلغ ${confirmTextApprove.text_amount_toman != null ? formatToman(confirmTextApprove.text_amount_toman) : ''} را با صورت‌حساب بانک تطبیق داده‌اید؟ با تأیید، سفارش پرداخت‌شده می‌شود.`}
          confirmLabel="با بانک تطبیق دادم؛ پرداخت را تأیید کن"
          cancelLabel="هنوز بررسی می‌کنم"
          onCancel={() => setConfirmTextApprove(null)}
          onConfirm={() => { const r = confirmTextApprove; setConfirmTextApprove(null); void review(r, 'approved'); }}
        />
      )}
    </div>
  );
}
