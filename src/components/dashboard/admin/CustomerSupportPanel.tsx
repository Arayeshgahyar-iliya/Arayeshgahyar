import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StatusAlert } from '../../StatusAlert';
import { toFaDigits } from '../../../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  type AdminDashboardPayload,
} from '../../../lib/api';

interface CustomerSupportPanelProps {
  initialTab?: 'complaints' | 'messages' | 'reviews';
  onChanged?: () => void;
  showReviewsTab?: boolean;
}

const COMPLAINT_STATUS_FA: Record<string, string> = {
  new: 'جدید',
  investigating: 'در حال بررسی',
  resolved: 'حل‌شده',
};

const COMPLAINT_TYPE_FA: Record<string, string> = {
  complaint: 'شکایت',
  review: 'نظر و امتیاز',
  feedback: 'پیشنهاد یا انتقاد',
};

const REVIEW_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  approved: 'تأییدشده',
  rejected: 'ردشده',
};

export function CustomerSupportPanel({
  initialTab = 'complaints',
  onChanged,
  showReviewsTab = true,
}: CustomerSupportPanelProps) {
  const [activeTab, setActiveTab] = useState<'complaints' | 'messages' | 'reviews'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [complaints, setComplaints] = useState<Record<string, unknown>[]>([]);
  const [messages, setMessages] = useState<Record<string, unknown>[]>([]);
  const [reviews, setReviews] = useState<Record<string, unknown>[]>([]);

  const [cmpFilter, setCmpFilter] = useState<'all' | 'new' | 'investigating' | 'resolved'>('all');
  const [msgFilter, setMsgFilter] = useState<'all' | 'unread' | 'replied'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [complaintReplies, setComplaintReplies] = useState<Record<string, string>>({});
  const [messageReplies, setMessageReplies] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<AdminDashboardPayload>('/api/v1/admin/dashboard');
      setComplaints(res.complaints ?? []);
      setMessages(res.contactMessages ?? []);
      setReviews(res.reviews ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'دریافت پیام‌ها و شکایات ناموفق بود.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openComplaintsCount = useMemo(
    () => complaints.filter((c) => c.status === 'new' || c.status === 'investigating').length,
    [complaints]
  );

  const unreadMessagesCount = useMemo(
    () => messages.filter((m) => Number(m.is_read) !== 1).length,
    [messages]
  );

  const pendingReviewsCount = useMemo(
    () => reviews.filter((r) => String(r.moderation_status || 'pending') === 'pending').length,
    [reviews]
  );

  const filteredComplaints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return complaints.filter((c) => {
      if (cmpFilter !== 'all' && String(c.status) !== cmpFilter) return false;
      if (!q) return true;
      return (
        String(c.tracking_code ?? '').toLowerCase().includes(q) ||
        String(c.salon_name ?? '').toLowerCase().includes(q) ||
        String(c.topic ?? '').toLowerCase().includes(q) ||
        String(c.sender_name ?? '').toLowerCase().includes(q) ||
        String(c.sender_phone ?? '').includes(q) ||
        String(c.sender_email ?? '').toLowerCase().includes(q) ||
        String(c.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [complaints, cmpFilter, searchQuery]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      const isRead = Number(m.is_read) === 1;
      const hasReply = Boolean(String(m.admin_reply ?? '').trim());
      if (msgFilter === 'unread' && isRead) return false;
      if (msgFilter === 'replied' && !hasReply) return false;
      if (!q) return true;
      return (
        String(m.name ?? '').toLowerCase().includes(q) ||
        String(m.phone ?? '').includes(q) ||
        String(m.message ?? '').toLowerCase().includes(q)
      );
    });
  }, [messages, msgFilter, searchQuery]);

  const handleUpdateComplaint = async (id: string, status: 'investigating' | 'resolved') => {
    setBusyId(id);
    setErrorMsg(null);
    setSuccessMsg(null);
    const reply = (complaintReplies[id] ?? '').trim();
    try {
      await apiFetch(`/api/v1/admin/complaints/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, adminReply: reply || undefined }),
      });
      setSuccessMsg(
        status === 'resolved'
          ? 'پاسخ ثبت شد و وضعیت پرونده به «حل‌شده» تغییر یافت.'
          : 'پاسخ ذخیره شد و پرونده در وضعیت «در حال بررسی» قرار گرفت.'
      );
      await loadData();
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت پاسخ پرونده ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkMessageRead = async (id: string) => {
    setBusyId(id);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/admin/messages/${encodeURIComponent(id)}/read`, { method: 'POST' });
      setSuccessMsg('پیام به‌عنوان خوانده‌شده علامت‌گذاری شد.');
      await loadData();
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'به‌روزرسانی پیام ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReplyMessage = async (id: string) => {
    const reply = (messageReplies[id] ?? '').trim();
    if (reply.length < 2) {
      setErrorMsg('لطفاً متن پاسخ را با حداقل ۲ نویسه وارد کنید.');
      return;
    }
    setBusyId(id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<{ ok: boolean; notifiedUser?: boolean }>(
        `/api/v1/admin/messages/${encodeURIComponent(id)}/reply`,
        {
          method: 'POST',
          body: JSON.stringify({ reply }),
        }
      );
      setSuccessMsg(
        res.notifiedUser
          ? 'پاسخ با موفقیت ثبت شد و به صندوق اعلان‌های حساب کاربری مشتری ارسال گردید.'
          : 'پاسخ با موفقیت ثبت شد. (برای ارسال مستقیم به مشتری می‌توانید با شماره تماس ثبت‌شده در ارتباط باشید.)'
      );
      setMessageReplies((prev) => ({ ...prev, [id]: '' }));
      await loadData();
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ارسال پاسخ ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  };

  const handleModerateReview = async (id: string, status: 'approved' | 'rejected') => {
    setBusyId(id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await apiFetch(`/api/v1/admin/reviews/${encodeURIComponent(id)}/moderate`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      setSuccessMsg(status === 'approved' ? 'نظر مشتری تأیید و منتشر شد.' : 'نظر مشتری رد شد.');
      await loadData();
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت نظر ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-pearl">
            پیام‌ها، شکایات و پشتیبانی مشتریان
          </h1>
          <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
            مشاهده و پاسخ‌گویی رسمی به شکایات، پیام‌های تماس و نظرات مشتریان در همین پنل
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="min-h-[40px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary inline-flex items-center gap-1.5"
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">refresh</span>
          <span>به‌روزرسانی</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('complaints')}
          className={`min-h-[42px] px-4 rounded-xl border font-label text-label-md inline-flex items-center gap-2 transition-colors ${
            activeTab === 'complaints'
              ? 'bg-primary text-on-primary border-primary'
              : 'bg-surface-container border-outline-variant text-pearl hover:border-primary/60'
          }`}
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">gavel</span>
          <span>شکایات و درخواست‌ها</span>
          {openComplaintsCount > 0 && (
            <span
              className={`px-2 py-0.5 rounded-lg text-[12px] tabular-nums ${
                activeTab === 'complaints' ? 'bg-black/20 text-on-primary' : 'bg-[#e5596a]/20 text-[#f59ea8]'
              }`}
            >
              {toFaDigits(openComplaintsCount)}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('messages')}
          className={`min-h-[42px] px-4 rounded-xl border font-label text-label-md inline-flex items-center gap-2 transition-colors ${
            activeTab === 'messages'
              ? 'bg-primary text-on-primary border-primary'
              : 'bg-surface-container border-outline-variant text-pearl hover:border-primary/60'
          }`}
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">mail</span>
          <span>پیام‌های تماس مشتریان</span>
          {unreadMessagesCount > 0 && (
            <span
              className={`px-2 py-0.5 rounded-lg text-[12px] tabular-nums ${
                activeTab === 'messages' ? 'bg-black/20 text-on-primary' : 'bg-[#e5c158]/20 text-[#f0d680]'
              }`}
            >
              {toFaDigits(unreadMessagesCount)}
            </span>
          )}
        </button>

        {showReviewsTab && (
          <button
            type="button"
            onClick={() => setActiveTab('reviews')}
            className={`min-h-[42px] px-4 rounded-xl border font-label text-label-md inline-flex items-center gap-2 transition-colors ${
              activeTab === 'reviews'
                ? 'bg-primary text-on-primary border-primary'
                : 'bg-surface-container border-outline-variant text-pearl hover:border-primary/60'
            }`}
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">rate_review</span>
            <span>تأیید نظرات سالن‌ها</span>
            {pendingReviewsCount > 0 && (
              <span
                className={`px-2 py-0.5 rounded-lg text-[12px] tabular-nums ${
                  activeTab === 'reviews' ? 'bg-black/20 text-on-primary' : 'bg-primary/20 text-primary'
                }`}
              >
                {toFaDigits(pendingReviewsCount)}
              </span>
            )}
          </button>
        )}
      </div>

      {successMsg && (
        <StatusAlert variant="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />
      )}
      {errorMsg && (
        <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {/* Search bar for complaints & messages */}
      {activeTab !== 'reviews' && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جست‌وجو بر اساس نام، شماره تماس، ایمیل، کد پیگیری یا متن..."
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
          />
          {activeTab === 'complaints' ? (
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'new', 'investigating', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCmpFilter(st)}
                  className={`min-h-[40px] px-3.5 rounded-xl border font-label text-label-sm ${
                    cmpFilter === st
                      ? 'bg-primary/15 border-primary text-primary'
                      : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-pearl'
                  }`}
                >
                  {st === 'all' ? 'همه' : COMPLAINT_STATUS_FA[st]}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'all', label: 'همه' },
                { id: 'unread', label: 'خوانده‌نشده' },
                { id: 'replied', label: 'پاسخ‌داده‌شده' },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMsgFilter(f.id)}
                  className={`min-h-[40px] px-3.5 rounded-xl border font-label text-label-sm ${
                    msgFilter === f.id
                      ? 'bg-primary/15 border-primary text-primary'
                      : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-pearl'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
          در حال دریافت پیام‌ها...
        </div>
      ) : activeTab === 'complaints' ? (
        filteredComplaints.length === 0 ? (
          <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
            پرونده‌ای با این فیلتر یافت نشد.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredComplaints.map((c) => {
              const cid = String(c.id);
              const status = String(c.status || 'new');
              const existingReply = String(c.admin_reply ?? '').trim();
              const draftValue = complaintReplies[cid] ?? existingReply;
              return (
                <article
                  key={cid}
                  className="bg-surface-container border border-outline-variant rounded-2xl p-4 sm:p-5 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span dir="ltr" className="font-label text-label-sm text-primary tabular-nums">
                        {String(c.tracking_code)}
                      </span>
                      <span className="font-label text-[11px] px-2 py-0.5 rounded-md bg-surface-container-low border border-outline-variant text-on-surface-variant">
                        {COMPLAINT_TYPE_FA[String(c.type)] || 'درخواست'}
                      </span>
                      <span className="font-title text-title-md text-pearl">
                        {String(c.salon_name)} • {String(c.topic)}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-lg font-label text-label-sm ${
                        status === 'resolved'
                          ? 'ay-badge-success'
                          : status === 'investigating'
                            ? 'ay-badge-warning'
                            : 'ay-badge-error'
                      }`}
                    >
                      {COMPLAINT_STATUS_FA[status] || status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-label text-label-sm text-on-surface-variant">
                    <span>فرستنده: {String(c.sender_name || 'کاربر سایت')}</span>
                    {Boolean(c.sender_phone) && (
                      <span dir="ltr" className="tabular-nums text-pearl/90">
                        {String(c.sender_phone)}
                      </span>
                    )}
                    {Boolean(c.sender_email) && (
                      <a
                        href={`mailto:${String(c.sender_email)}`}
                        dir="ltr"
                        className="text-primary hover:underline"
                      >
                        {String(c.sender_email)}
                      </a>
                    )}
                    <span className="text-[12px]">
                      {formatJalaliDateTime(String(c.created_at || ''))}
                    </span>
                    {Boolean(c.sender_user_id) && (
                      <span className="px-2 py-0.5 rounded-md bg-[#32c48d]/15 text-[#6ee7b7] text-[11px]">
                        متصل به حساب کاربری
                      </span>
                    )}
                  </div>

                  <p className="font-body text-body-md text-pearl/90 bg-surface-container-low border border-outline-variant/70 rounded-xl p-3 leading-relaxed">
                    {String(c.description)}
                  </p>

                  <div className="flex flex-col gap-2 pt-1">
                    <textarea
                      rows={2}
                      placeholder="پاسخ رسمی مدیریت یا مالک سامانه را بنویسید (برای کاربر نمایش داده و اعلان ارسال می‌شود)..."
                      value={draftValue}
                      onChange={(e) =>
                        setComplaintReplies((prev) => ({ ...prev, [cid]: e.target.value }))
                      }
                      className="w-full p-3 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-sm focus:border-primary focus:outline-none"
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyId === cid}
                        onClick={() => void handleUpdateComplaint(cid, 'investigating')}
                        className="min-h-[38px] px-4 rounded-xl bg-surface-container-low border border-[#e5c158]/50 text-[#f0d680] font-label text-label-sm hover:bg-[#e5c158]/15 disabled:opacity-60"
                      >
                        ثبت در حال بررسی
                      </button>
                      <button
                        type="button"
                        disabled={busyId === cid}
                        onClick={() => void handleUpdateComplaint(cid, 'resolved')}
                        className="ay-btn-success min-h-[38px] px-4 rounded-xl font-label text-label-sm disabled:opacity-60"
                      >
                        ثبت پاسخ و بستن پرونده
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : activeTab === 'messages' ? (
        filteredMessages.length === 0 ? (
          <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
            پیام تماسی با این فیلتر یافت نشد.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredMessages.map((m) => {
              const mid = String(m.id);
              const isRead = Number(m.is_read) === 1;
              const existingReply = String(m.admin_reply ?? '').trim();
              return (
                <article
                  key={mid}
                  className={`bg-surface-container border rounded-2xl p-4 sm:p-5 flex flex-col gap-3 ${
                    isRead ? 'border-outline-variant' : 'border-[#e5c158]/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                      <span className="font-title text-title-md text-pearl">{String(m.name)}</span>
                      <span dir="ltr" className="font-label text-label-sm text-primary tabular-nums">
                        {String(m.phone)}
                      </span>
                      <span className="font-label text-[12px] text-on-surface-variant">
                        {formatJalaliDateTime(String(m.created_at || ''))}
                      </span>
                      {Boolean(m.sender_user_id) && (
                        <span className="px-2 py-0.5 rounded-md bg-[#32c48d]/15 text-[#6ee7b7] font-label text-[11px]">
                          دارای حساب کاربری (دریافت اعلان پاسخ)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {existingReply ? (
                        <span className="ay-badge-success px-2.5 py-0.5 rounded-lg font-label text-label-sm">
                          پاسخ‌داده‌شده
                        </span>
                      ) : !isRead ? (
                        <span className="ay-badge-warning px-2.5 py-0.5 rounded-lg font-label text-label-sm">
                          جدید / خوانده‌نشده
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface-variant font-label text-label-sm">
                          خوانده‌شده
                        </span>
                      )}
                      {!isRead && (
                        <button
                          type="button"
                          disabled={busyId === mid}
                          onClick={() => void handleMarkMessageRead(mid)}
                          className="min-h-[34px] px-3 rounded-lg bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary disabled:opacity-60"
                        >
                          خوانده شد
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="font-body text-body-md text-pearl/90 bg-surface-container-low border border-outline-variant/70 rounded-xl p-3 leading-relaxed">
                    {String(m.message)}
                  </p>

                  {existingReply && (
                    <div className="rounded-xl border border-[#32c48d]/40 bg-[#32c48d]/10 p-3 flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2 text-[12px] font-label text-[#6ee7b7]">
                        <span>پاسخ ثبت‌شده مدیریت:</span>
                        {Boolean(m.replied_at) && (
                          <span>{formatJalaliDateTime(String(m.replied_at))}</span>
                        )}
                      </div>
                      <p className="font-body text-body-sm text-pearl">{existingReply}</p>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <textarea
                      rows={2}
                      placeholder={
                        existingReply
                          ? 'ویرایش یا ارسال پاسخ جدید به این پیام...'
                          : 'پاسخ خود را برای این مشتری بنویسید...'
                      }
                      value={messageReplies[mid] ?? ''}
                      onChange={(e) =>
                        setMessageReplies((prev) => ({ ...prev, [mid]: e.target.value }))
                      }
                      className="flex-1 p-3 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-sm focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busyId === mid}
                      onClick={() => void handleReplyMessage(mid)}
                      className="ay-btn-success min-h-[42px] px-5 rounded-xl font-label text-label-sm self-end sm:self-stretch inline-flex items-center justify-center gap-1.5 disabled:opacity-60 shrink-0"
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">send</span>
                      <span>ارسال پاسخ</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : reviews.length === 0 ? (
        <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
          نظری برای بررسی ثبت نشده است.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {reviews.map((rev) => {
            const rid = String(rev.id);
            const modStatus = String(rev.moderation_status || 'pending');
            return (
              <article
                key={rid}
                className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-title text-title-md text-pearl">
                    {String(rev.author_name)} — {String(rev.salon_name)} ({toFaDigits(Number(rev.rating))} از ۵)
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-lg font-label text-label-sm ${
                      modStatus === 'approved'
                        ? 'ay-badge-success'
                        : modStatus === 'rejected'
                          ? 'ay-badge-error'
                          : 'ay-badge-warning'
                    }`}
                  >
                    {REVIEW_STATUS_FA[modStatus] || modStatus}
                  </span>
                </div>
                <p className="text-body-md text-on-surface-variant">{String(rev.comment)}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === rid}
                    onClick={() => void handleModerateReview(rid, 'approved')}
                    className="ay-btn-success min-h-[38px] px-4 rounded-xl font-label text-label-sm disabled:opacity-60"
                  >
                    تأیید و انتشار
                  </button>
                  <button
                    type="button"
                    disabled={busyId === rid}
                    onClick={() => void handleModerateReview(rid, 'rejected')}
                    className="ay-btn-danger min-h-[38px] px-4 rounded-xl font-label text-label-sm disabled:opacity-60"
                  >
                    رد نظر
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
