import React from 'react';
import { formatToman, toFaDigits } from '../../../data/mockData';
import { type BarberDashboardPayload } from '../../../lib/api';
import { ORDER_STATUS_FA } from './shared';

interface BarberOrdersSectionProps {
  data: NonNullable<BarberDashboardPayload | null>;
  trackingDrafts: Record<string, string>;
  setTrackingDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  cancelOrderId: string | null;
  setCancelOrderId: React.Dispatch<React.SetStateAction<string | null>>;
  cancelReason: string;
  setCancelReason: React.Dispatch<React.SetStateAction<string>>;
  busyOrderId: string | null;
  handleOrderStatus: (orderId: string, status: string, trackingNote: string, trackingCodePost?: string, rejectionReason?: string) => Promise<void>;
}

export function BarberOrdersSection({
  data,
  trackingDrafts,
  setTrackingDrafts,
  cancelOrderId,
  setCancelOrderId,
  cancelReason,
  setCancelReason,
  busyOrderId,
  handleOrderStatus,
}: BarberOrdersSectionProps) {
  return (
    <section className="flex flex-col gap-gutter-md">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-headline text-headline-md text-pearl">سفارش‌های فروشگاه سالن</h2>
        <span className="font-label text-label-sm text-primary tabular-nums">
          {toFaDigits(data.orders.length)} سفارش
        </span>
      </div>
      {data.orders.length === 0 ? (
        <div className="bg-surface-container border border-outline-variant rounded-lg p-8 text-center text-on-surface-variant">
          هنوز سفارشی برای کالاهای این سالن ثبت نشده است.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {data.orders.map((ord) => (
            <article
              key={ord.id}
              className="bg-surface-container border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-3"
            >
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span dir="ltr" className="font-label text-label-sm text-primary tabular-nums">
                    {ord.order_code}
                  </span>
                  <span className="text-outline">·</span>
                  <h3 className="font-title text-title-md text-pearl">{ord.customer_name}</h3>
                </div>
                <span className="font-label text-label-sm text-primary">
                  {ORDER_STATUS_FA[ord.status] ?? ord.status}
                </span>
              </div>
              <p className="font-body text-body-md text-on-surface-variant">
                {ord.product_name} ({toFaDigits(ord.quantity)} عدد) · مبلغ کل:{' '}
                <span className="text-pearl tabular-nums">{formatToman(ord.total_price)}</span> · سهم
                خالص سالن:{' '}
                <span className="text-primary tabular-nums">{formatToman(ord.seller_payout)}</span> (کسر{' '}
                {toFaDigits(ord.commission_rate)}٪ کمیسیون) ·{' '}
                {ord.delivery_method === 'salon_pickup' ? 'تحویل حضوری در سالن' : 'پیک شهری شیراز'}
              </p>
              <p className="font-label text-label-sm text-on-surface-variant">
                {ord.delivery_address} · {ord.customer_phone}
                {ord.tracking_code_post ? ` · کد رهگیری: ${ord.tracking_code_post}` : ''}
                {ord.rejection_reason ? ` · دلیل لغو: ${ord.rejection_reason}` : ''}
              </p>

              {ord.status !== 'delivered' && ord.status !== 'canceled' && (
                <div className="flex flex-col gap-2 pt-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {ord.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busyOrderId === ord.id}
                        onClick={() =>
                          void handleOrderStatus(ord.id, 'confirmed', 'سفارش توسط سالن تأیید شد')
                        }
                        className="min-h-[42px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                      >
                        تأیید سفارش
                      </button>
                    )}
                    {(ord.status === 'pending' || ord.status === 'confirmed') && (
                      <button
                        type="button"
                        disabled={busyOrderId === ord.id}
                        onClick={() =>
                          void handleOrderStatus(ord.id, 'preparing', 'بسته‌بندی و آماده‌سازی در حال انجام است')
                        }
                        className="min-h-[42px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm disabled:opacity-60"
                      >
                        در حال آماده‌سازی
                      </button>
                    )}
                    {(ord.status === 'confirmed' || ord.status === 'preparing') && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="text"
                          placeholder="کد رهگیری یا نام پیک (اختیاری)"
                          value={trackingDrafts[ord.id] || ''}
                          onChange={(e) =>
                            setTrackingDrafts((prev) => ({ ...prev, [ord.id]: e.target.value }))
                          }
                          className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-full text-label-sm text-on-surface"
                        />
                        <button
                          type="button"
                          disabled={busyOrderId === ord.id}
                          onClick={() =>
                            void handleOrderStatus(
                              ord.id,
                              'shipped',
                              'ارسال با پیک انجام شد',
                              trackingDrafts[ord.id]?.trim()
                            )
                          }
                          className="min-h-[42px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm disabled:opacity-60"
                        >
                          ارسال با پیک
                        </button>
                      </div>
                    )}
                    {ord.status === 'shipped' && (
                      <button
                        type="button"
                        disabled={busyOrderId === ord.id}
                        onClick={() =>
                          void handleOrderStatus(ord.id, 'delivered', 'به مشتری تحویل داده شد')
                        }
                        className="min-h-[42px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm disabled:opacity-60"
                      >
                        ثبت تحویل
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCancelOrderId(cancelOrderId === ord.id ? null : ord.id);
                        setCancelReason('');
                      }}
                      className="min-h-[42px] px-4 rounded-full bg-surface-container-low border border-outline-variant text-error font-label text-label-sm"
                    >
                      رد / لغو سفارش
                    </button>
                  </div>

                  {cancelOrderId === ord.id && (
                    <div className="flex flex-col sm:flex-row gap-2 p-3 rounded-lg bg-surface-container-low border border-error/40">
                      <input
                        type="text"
                        placeholder="دلیل رد یا لغو سفارش را برای مشتری بنویسید (الزامی)..."
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        className="flex-1 min-h-[42px] px-3 bg-surface border border-outline-variant rounded-md text-on-surface"
                      />
                      <button
                        type="button"
                        disabled={busyOrderId === ord.id || cancelReason.trim().length < 3}
                        onClick={() =>
                          void handleOrderStatus(
                            ord.id,
                            'canceled',
                            'لغو توسط سالن',
                            undefined,
                            cancelReason.trim()
                          )
                        }
                        className="min-h-[42px] px-5 rounded-full bg-error text-white font-label text-label-sm disabled:opacity-50"
                      >
                        تأیید لغو و بازگشت موجودی
                      </button>
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
