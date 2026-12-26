import type { Dispatch, SetStateAction } from 'react';
import { AccountIcon } from './AccountIcon';
import { formatJalaliDateTime, type OrderStatusEvent, type StoreOrderRow } from '../../lib/api';
import { ORDER_STATUS_FA } from './shared';

export interface AccountOrderTrackingModalProps {
  trackingOrder: StoreOrderRow;
  setTrackingOrder: Dispatch<SetStateAction<StoreOrderRow | null>>;
  trackingEvents: OrderStatusEvent[];
  loadingTracking: boolean;
  trackingError: string | null;
  busyOrderId: string | null;
  handleOpenOrderTracking: (ord: StoreOrderRow) => Promise<void>;
  handleCancelOrder: (ordId: string) => Promise<void>;
}

export function AccountOrderTrackingModal({
  trackingOrder,
  setTrackingOrder,
  trackingEvents,
  loadingTracking,
  trackingError,
  busyOrderId,
  handleOpenOrderTracking,
  handleCancelOrder,
}: AccountOrderTrackingModalProps) {
  return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="پیگیری مراحل سفارش"
          >
            <div className="w-full max-w-lg bg-surface-container border border-outline rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-4 max-h-[88dvh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-label text-label-sm text-primary" dir="ltr">
                    {trackingOrder.order_code}
                  </span>
                  <h2 className="font-title text-title-md text-pearl">{trackingOrder.product_name}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setTrackingOrder(null)}
                  aria-label="بستن"
                  className="w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant text-secondary hover:text-primary flex items-center justify-center"
                >
                  <AccountIcon name="close" size={22} />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1.5 text-body-md">
                <p className="text-pearl">
                  وضعیت فعلی: <strong className="text-primary">{ORDER_STATUS_FA[trackingOrder.status] || trackingOrder.status}</strong>
                </p>
                {trackingOrder.tracking_code_post && (
                  <p className="text-pearl tabular-nums">
                    کد رهگیری مرسوله: <strong dir="ltr">{trackingOrder.tracking_code_post}</strong>
                  </p>
                )}
                {trackingOrder.rejection_reason && (
                  <p className="text-error">علت لغو: {trackingOrder.rejection_reason}</p>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="font-title text-title-sm text-pearl">روند ثبت و آماده‌سازی</h3>
                {loadingTracking ? (
                  <p className="font-body text-body-sm text-on-surface-variant">در حال دریافت مراحل...</p>
                ) : trackingError ? (
                  <div className="flex flex-col items-start gap-2">
                    <p className="font-body text-body-sm text-error">
                      گرفتن مراحل سفارش انجام نشد: {trackingError}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleOpenOrderTracking(trackingOrder)}
                      className="min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm"
                    >
                      دوباره مراحل سفارش را بگیر
                    </button>
                  </div>
                ) : trackingEvents.length === 0 ? (
                  <p className="font-body text-body-sm text-on-surface-variant">
                    رویدادی ثبت نشده است؛ وضعیت فعلی: {ORDER_STATUS_FA[trackingOrder.status] || trackingOrder.status}.
                  </p>
                ) : (
                  <ol className="flex flex-col gap-2 border-r-2 border-primary/40 pr-3">
                    {trackingEvents.map((ev) => (
                      <li key={ev.id} className="flex flex-col gap-0.5">
                        <span className="font-label text-label-md text-pearl">
                          {ORDER_STATUS_FA[ev.to_status] || ev.to_status}
                        </span>
                        {ev.note && (
                          <span className="font-body text-body-sm text-on-surface-variant">{ev.note}</span>
                        )}
                        <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                          {formatJalaliDateTime(ev.created_at)}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                {['pending', 'confirmed', 'preparing'].includes(trackingOrder.status) && (
                  <button
                    type="button"
                    disabled={busyOrderId === trackingOrder.id}
                    onClick={() => void handleCancelOrder(trackingOrder.id)}
                    className="min-h-[44px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-50"
                  >
                    لغو سفارش پیش از ارسال
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTrackingOrder(null)}
                  className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md"
                >
                  بستن پیگیری سفارش
                </button>
              </div>
            </div>
          </div>
  );
}
