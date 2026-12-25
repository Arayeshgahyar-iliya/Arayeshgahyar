import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StatusAlert } from '../../StatusAlert';
import { toFaDigits } from '../../../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  type AdminDashboardPayload,
  type PartnerDocumentMeta,
} from '../../../lib/api';

type PartnerStatusFilter = 'all' | 'pending' | 'approved' | 'rejected';

const DOC_TYPE_LABELS: Record<string, string> = {
  business_license: 'جواز کسب',
  national_id: 'کارت ملی',
  salon_photo: 'تصویر سالن',
  health_card: 'کارت بهداشت',
  identity: 'مدرک هویتی',
  license: 'مجوز فعالیت',
  other: 'سایر مدارک',
};

const STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  pending: { label: 'در انتظار بررسی', badgeClass: 'ay-badge-warning' },
  approved: { label: 'تأییدشده', badgeClass: 'ay-badge-success' },
  rejected: { label: 'ردشده', badgeClass: 'ay-badge-error' },
};

interface PartnerApplicationsPanelProps {
  onChanged?: () => void;
  onOpenSalonDetail?: (salonId: string) => void;
}

export function PartnerApplicationsPanel({
  onChanged,
  onOpenSalonDetail,
}: PartnerApplicationsPanelProps) {
  const [applications, setApplications] = useState<Record<string, unknown>[]>([]);
  const [documents, setDocuments] = useState<PartnerDocumentMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<PartnerStatusFilter>('all');
  const [query, setQuery] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<AdminDashboardPayload>('/api/v1/admin/dashboard');
      const apps = res.partnerApplications ?? [];
      setApplications(apps);
      setDocuments(res.partnerDocuments ?? []);
      setReplyDrafts((prev) => {
        const next = { ...prev };
        for (const req of apps) {
          const id = String(req.id);
          if (next[id] === undefined && req.admin_note) {
            next[id] = String(req.admin_note);
          }
        }
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'دریافت درخواست‌های همکاری ناموفق بود.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of applications) {
      const s = String(r.status || 'pending');
      if (s === 'approved') approved += 1;
      else if (s === 'rejected') rejected += 1;
      else pending += 1;
    }
    return { all: applications.length, pending, approved, rejected };
  }, [applications]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return applications.filter((req) => {
      const status = String(req.status || 'pending');
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        req.salon_name,
        req.owner_name,
        req.phone,
        req.neighborhood,
        req.address,
        req.telegram_id,
        req.instagram_id,
      ]
        .map((v) => String(v ?? '').toLowerCase())
        .join(' ');
      return haystack.includes(q);
    });
  }, [applications, statusFilter, query]);

  async function handleReply(appId: string) {
    const note = (replyDrafts[appId] ?? '').trim();
    if (note.length < 3) {
      setErrorMsg('لطفاً متن پاسخ را با حداقل ۳ نویسه وارد کنید.');
      setNotice(null);
      return;
    }
    setBusyId(appId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string }>(
        `/api/v1/admin/partners/${encodeURIComponent(appId)}/reply`,
        {
          method: 'POST',
          body: JSON.stringify({ note }),
        }
      );
      setNotice(res.message || 'پاسخ با موفقیت ثبت شد.');
      await loadData();
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت پاسخ ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleApprove(appId: string) {
    const note = (replyDrafts[appId] ?? '').trim();
    setBusyId(appId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string; salonId?: string }>(
        `/api/v1/admin/partners/${encodeURIComponent(appId)}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({ note }),
        }
      );
      setNotice(res.message || 'درخواست همکاری تأیید و سالن با موفقیت ساخته شد.');
      setConfirmRejectId(null);
      await loadData();
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تأیید درخواست همکاری ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(appId: string) {
    const note = (replyDrafts[appId] ?? '').trim() || 'نیاز به تکمیل مدارک';
    setBusyId(appId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string }>(
        `/api/v1/admin/partners/${encodeURIComponent(appId)}/reject`,
        {
          method: 'POST',
          body: JSON.stringify({ note }),
        }
      );
      setNotice(res.message || 'درخواست همکاری رد شد و توضیحات ذخیره گردید.');
      setConfirmRejectId(null);
      await loadData();
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'رد درخواست همکاری ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="flex flex-col gap-gutter-md">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-pearl">
            مدیریت درخواست‌های همکاری و مدارک امن
          </h1>
          <p className="font-body text-body-md text-on-surface-variant mt-0.5">
            بررسی درخواست‌های ثبت‌شده، مشاهده امن مدارک، ارسال پاسخ به متقاضی، تأیید و ساخت سالن یا رد درخواست
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="min-h-[42px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm inline-flex items-center gap-1.5 hover:border-primary/50 hover:text-primary transition-colors"
        >
          <span className={`material-symbols-outlined text-[18px] ${loading ? 'animate-spin' : ''}`} aria-hidden="true">
            refresh
          </span>
          به‌روزرسانی فهرست
        </button>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">کل درخواست‌ها</span>
          <span className="font-display text-headline-md text-pearl tabular-nums">{toFaDigits(counts.all)}</span>
        </div>
        <div className="bg-surface-container border border-[#f59e0b]/35 rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-[#fcd34d]">در انتظار بررسی</span>
          <span className="font-display text-headline-md text-[#fde68a] tabular-nums">{toFaDigits(counts.pending)}</span>
        </div>
        <div className="bg-surface-container border border-[#10b981]/35 rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-[#6ee7b7]">تأییدشده</span>
          <span className="font-display text-headline-md text-[#86efac] tabular-nums">{toFaDigits(counts.approved)}</span>
        </div>
        <div className="bg-surface-container border border-[#f43f5e]/35 rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-[#fda4af]">ردشده</span>
          <span className="font-display text-headline-md text-[#fecdd3] tabular-nums">{toFaDigits(counts.rejected)}</span>
        </div>
      </div>

      {notice && (
        <StatusAlert variant="success" message={notice} onDismiss={() => setNotice(null)} />
      )}
      {errorMsg && (
        <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {/* Filter & Search Bar */}
      <div className="bg-surface-container border border-outline-variant rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: `همه (${toFaDigits(counts.all)})` },
              { id: 'pending', label: `در انتظار (${toFaDigits(counts.pending)})` },
              { id: 'approved', label: `تأییدشده (${toFaDigits(counts.approved)})` },
              { id: 'rejected', label: `ردشده (${toFaDigits(counts.rejected)})` },
            ] as { id: PartnerStatusFilter; label: string }[]
          ).map((chip) => {
            const active = statusFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`min-h-[38px] px-4 rounded-xl font-label text-label-sm border transition-colors ${
                  active
                    ? 'bg-primary text-on-primary border-primary font-semibold'
                    : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:text-pearl'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-64">
          <span
            className="material-symbols-outlined text-[18px] text-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جست‌وجوی سالن، نام، موبایل..."
            className="w-full min-h-[40px] pr-10 pl-3 rounded-xl bg-surface-container-low border border-outline text-pearl placeholder:text-on-surface-variant/70 font-body text-body-sm"
          />
        </div>
      </div>

      {/* Applications List */}
      {loading ? (
        <div className="bg-surface-container border border-outline-variant rounded-xl p-10 text-center text-on-surface-variant">
          در حال بارگذاری درخواست‌های همکاری...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-surface-container border border-outline-variant rounded-xl p-10 text-center flex flex-col items-center gap-2">
          <span className="material-symbols-outlined text-[36px] text-on-surface-variant/60" aria-hidden="true">
            inbox
          </span>
          <p className="font-title text-title-md text-pearl">درخواستی در این بخش یافت نشد</p>
          <p className="font-body text-body-sm text-on-surface-variant">
            با تغییر فیلتر وضعیت یا عبارت جست‌وجو دوباره بررسی کنید.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filtered.map((req) => {
            const appId = String(req.id);
            const status = String(req.status || 'pending');
            const statusMeta = STATUS_META[status] ?? STATUS_META.pending;
            const docs = documents.filter((d) => d.application_id === appId);
            const hasAccount = Number(req.has_account ?? 0) === 1;
            const approvedSalonId = req.approved_salon_id ? String(req.approved_salon_id) : '';
            const isBusy = busyId === appId;
            const draft = replyDrafts[appId] ?? '';

            return (
              <article
                key={appId}
                className="bg-surface-container border border-outline-variant rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
              >
                {/* Card Header */}
                <div className="flex items-start justify-between flex-wrap gap-3">
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      <h2 className="font-title text-title-lg text-pearl">
                        {String(req.salon_name || 'بدون نام')}
                      </h2>
                      <span className={`px-3 py-1 rounded-full font-label text-label-sm ${statusMeta.badgeClass}`}>
                        {statusMeta.label}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-label text-label-sm border ${
                          hasAccount
                            ? 'bg-primary/10 border-primary/35 text-primary'
                            : 'bg-surface-container-low border-outline-variant text-on-surface-variant'
                        }`}
                      >
                        {hasAccount ? 'دارای حساب کاربری (دریافت اعلان)' : 'ثبت بدون حساب کاربری'}
                      </span>
                    </div>
                    <p className="font-label text-label-sm text-on-surface-variant">
                      ثبت‌شده در: {req.created_at ? formatJalaliDateTime(String(req.created_at)) : 'نامشخص'}
                      {req.reviewed_at
                        ? ` • آخرین بررسی: ${formatJalaliDateTime(String(req.reviewed_at))}`
                        : ''}
                    </p>
                  </div>

                  {status === 'approved' && approvedSalonId && onOpenSalonDetail && (
                    <button
                      type="button"
                      onClick={() => onOpenSalonDetail(approvedSalonId)}
                      className="min-h-[38px] px-4 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center gap-1.5 hover:bg-primary hover:text-on-primary transition-colors"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        storefront
                      </span>
                      مشاهده پرونده سالن
                    </button>
                  )}
                </div>

                {/* Details Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-body-sm">
                  <div className="bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2">
                    <span className="block font-label text-label-sm text-on-surface-variant">مدیر / مالک سالن</span>
                    <span className="font-medium text-pearl">{String(req.owner_name || '—')}</span>
                  </div>
                  <div className="bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2">
                    <span className="block font-label text-label-sm text-on-surface-variant">شماره تماس</span>
                    <span className="font-medium text-pearl tabular-nums" dir="ltr">
                      {String(req.phone || '—')}
                    </span>
                  </div>
                  <div className="bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2">
                    <span className="block font-label text-label-sm text-on-surface-variant">محله</span>
                    <span className="font-medium text-pearl">{String(req.neighborhood || '—')}</span>
                  </div>
                  <div className="bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2 sm:col-span-2">
                    <span className="block font-label text-label-sm text-on-surface-variant">نشانی دقیق</span>
                    <span className="font-medium text-pearl">{String(req.address || '—')}</span>
                  </div>
                  <div className="bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2">
                    <span className="block font-label text-label-sm text-on-surface-variant">تلگرام / اینستاگرام</span>
                    <span className="font-medium text-pearl" dir="ltr">
                      {String(req.telegram_id || '—')}
                      {req.instagram_id ? ` • @${String(req.instagram_id).replace(/^@/, '')}` : ''}
                    </span>
                  </div>
                </div>

                {Boolean(req.docs_summary) && (
                  <div className="bg-surface-container-low border border-outline-variant rounded-xl px-3.5 py-2.5 text-body-sm text-on-surface-variant">
                    <span className="font-label text-label-sm text-pearl ml-1.5">توضیحات متقاضی:</span>
                    {String(req.docs_summary)}
                  </div>
                )}

                {/* Signed Private Documents */}
                {docs.length > 0 && (
                  <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3 flex flex-col gap-2">
                    <span className="font-label text-label-sm text-primary inline-flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        verified_user
                      </span>
                      مدارک بارگذاری‌شده (لینک امن ۵ دقیقه‌ای):
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {docs.map((doc) => (
                        <a
                          key={doc.id}
                          href={doc.signedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-surface-container border border-primary/40 text-primary font-label text-label-sm inline-flex items-center gap-1.5 hover:bg-primary hover:text-on-primary transition-colors"
                        >
                          <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                            description
                          </span>
                          <span>
                            {DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type}: {doc.original_filename} (
                            {toFaDigits(Math.max(1, Math.round(doc.size_bytes / 1024)))} کیلوبایت)
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Saved Note Display */}
                {Boolean(req.admin_note) && (
                  <div className="bg-surface-container-low border border-outline rounded-xl px-3.5 py-2.5 text-body-sm">
                    <span className="font-label text-label-sm text-gold-bright ml-1.5">آخرین پاسخ ثبت‌شده مدیریت:</span>
                    <span className="text-pearl">{String(req.admin_note)}</span>
                  </div>
                )}

                {/* Reply Box & Actions */}
                <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm text-on-surface-variant">
                      متن پاسخ یا یادداشت بررسی (در صورت داشتن حساب کاربری برای متقاضی اعلان می‌شود)
                    </span>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={draft}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [appId]: e.target.value,
                        }))
                      }
                      placeholder="مثلاً: مدارک بررسی شد، لطفاً تصویر واضح‌تری از جواز کسب ارسال کنید یا تاریخ راه‌اندازی را تأیید نمایید..."
                      className="w-full p-3 rounded-xl bg-surface-container border border-outline text-pearl placeholder:text-on-surface-variant/60 font-body text-body-sm resize-y"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleReply(appId)}
                      className="min-h-[40px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm inline-flex items-center gap-1.5 hover:border-primary/55 hover:text-primary transition-colors disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        send
                      </span>
                      {isBusy ? 'در حال ثبت...' : 'ارسال پاسخ'}
                    </button>

                    {status !== 'approved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApprove(appId)}
                        className="min-h-[40px] px-5 rounded-xl ay-btn-success font-label text-label-sm font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          check_circle
                        </span>
                        {status === 'rejected'
                          ? 'تأیید مجدد و ساخت سالن'
                          : 'تأیید و ساخت سالن'}
                      </button>
                    )}

                    {status === 'pending' && confirmRejectId !== appId && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmRejectId(appId)}
                        className="min-h-[40px] px-4 rounded-xl ay-btn-danger font-label text-label-sm inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          cancel
                        </span>
                        رد درخواست
                      </button>
                    )}
                  </div>

                  {confirmRejectId === appId && (
                    <div className="ay-alert ay-alert-error flex-wrap items-center justify-between gap-3">
                      <span className="font-label text-label-sm">
                        می‌خواهید درخواست سالن «{String(req.salon_name)}» را رد کنید؟ متن بالا به‌عنوان دلیل رد برای متقاضی ثبت می‌شود.
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReject(appId)}
                          className="min-h-[44px] px-4 rounded-xl bg-[#e11d48] text-white font-label text-label-sm font-semibold hover:bg-[#be123c] transition-colors disabled:opacity-50"
                          aria-busy={isBusy}
                        >
                          {isBusy ? 'در حال ردکردن درخواست…' : 'ردکردن درخواست سالن'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmRejectId(null)}
                          className="min-h-[44px] px-3.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm"
                        >
                          درخواست رد نشود
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
