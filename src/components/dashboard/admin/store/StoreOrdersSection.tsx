import type { Dispatch, SetStateAction } from 'react';
import { formatToman, toFaDigits } from '../../../../data/mockData';
import { formatJalaliDateTime, type StoreOrderRow } from '../../../../lib/api';
import { DELIVERY_METHOD_FA, ORDER_STATUS_FA, ORDER_STATUS_STYLE, type OrderStatusFilter, type StoreMetrics } from './shared';

export interface StoreOrdersSectionProps {
  busyId: string | null;
  copiedCodeKey: string | null;
  orderQuery: string;
  setOrderQuery: Dispatch<SetStateAction<string>>;
  orderStatusFilter: OrderStatusFilter;
  setOrderStatusFilter: Dispatch<SetStateAction<OrderStatusFilter>>;
  orderSupplyFilter: 'all' | 'warehouse' | 'partner';
  setOrderSupplyFilter: Dispatch<SetStateAction<'all' | 'warehouse' | 'partner'>>;
  orderNoteDrafts: Record<string, string>;
  setOrderNoteDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  orderPostCodeDrafts: Record<string, string>;
  setOrderPostCodeDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  orderCancelDrafts: Record<string, string>;
  setOrderCancelDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  confirmCancelOrderId: string | null;
  setConfirmCancelOrderId: Dispatch<SetStateAction<string | null>>;
  canManageOrders: boolean;
  copyTrackingText: (key: string, text: string) => void;
  orders: StoreOrderRow[];
  metrics: StoreMetrics;
  filteredOrders: StoreOrderRow[];
  handleOrderStatus: (ord: StoreOrderRow, status: Exclude<OrderStatusFilter, 'all'>) => Promise<void>;
}

export function StoreOrdersSection({
  busyId,
  copiedCodeKey,
  orderQuery,
  setOrderQuery,
  orderStatusFilter,
  setOrderStatusFilter,
  orderSupplyFilter,
  setOrderSupplyFilter,
  orderNoteDrafts,
  setOrderNoteDrafts,
  orderPostCodeDrafts,
  setOrderPostCodeDrafts,
  orderCancelDrafts,
  setOrderCancelDrafts,
  confirmCancelOrderId,
  setConfirmCancelOrderId,
  canManageOrders,
  copyTrackingText,
  orders,
  metrics,
  filteredOrders,
  handleOrderStatus,
}: StoreOrdersSectionProps) {
  return (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="search"
                  placeholder="جست‌وجوی کد سفارش، نام خریدار، شماره تماس یا نام کالا..."
                  value={orderQuery}
                  onChange={(e) => setOrderQuery(e.target.value)}
                  className="flex-1 min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <div className="flex gap-2">
                  {(
                    [
                      { id: 'all', label: 'همه' },
                      { id: 'warehouse', label: 'انبار مرکزی' },
                      { id: 'partner', label: 'همکار' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setOrderSupplyFilter(s.id)}
                      className={`min-h-[44px] px-3.5 rounded-xl border font-label text-label-sm whitespace-nowrap ${
                        orderSupplyFilter === s.id
                          ? 'bg-primary text-on-primary border-primary'
                          : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: `همه (${toFaDigits(orders.length)})` },
                    { id: 'pending', label: `در انتظار (${toFaDigits(metrics.pendingOrders)})` },
                    { id: 'confirmed', label: 'تأییدشده' },
                    { id: 'preparing', label: 'آماده‌سازی' },
                    { id: 'shipped', label: 'ارسال‌شده' },
                    { id: 'delivered', label: `تحویل‌شده (${toFaDigits(metrics.deliveredOrders)})` },
                    { id: 'canceled', label: `لغوشده (${toFaDigits(metrics.canceledOrders)})` },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setOrderStatusFilter(st.id)}
                    className={`min-h-[34px] px-3.5 rounded-xl border font-label text-label-sm ${
                      orderStatusFilter === st.id
                        ? 'bg-primary/20 text-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-on-surface-variant hover:border-primary'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {filteredOrders.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
                  سفارشی مطابق فیلتر انتخاب‌شده یافت نشد.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {filteredOrders.map((ord) => {
                    const isTerminal = ord.status === 'delivered' || ord.status === 'canceled';
                    const isConfirmingCancel = confirmCancelOrderId === ord.id;
                    return (
                      <article
                        key={ord.id}
                        className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-3"
                      >
                        <div className="flex items-start justify-between flex-wrap gap-2">
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => copyTrackingText(`ord-${ord.id}`, ord.order_code)}
                                title="کپی کد سفارش"
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border font-label text-label-sm transition-colors ${
                                  copiedCodeKey === `ord-${ord.id}`
                                    ? 'ay-badge-success'
                                    : 'bg-primary/10 border-primary/35 text-primary hover:bg-primary/20'
                                }`}
                              >
                                <span dir="ltr">{ord.order_code}</span>
                                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                  {copiedCodeKey === `ord-${ord.id}` ? 'check' : 'content_copy'}
                                </span>
                              </button>
                              <span className="font-title text-title-md text-pearl">
                                {ord.product_name} ({toFaDigits(ord.quantity)} عدد)
                              </span>
                            </div>
                            <span className="font-label text-label-sm text-on-surface-variant">
                              {formatJalaliDateTime(ord.created_at)} ·{' '}
                              {ord.supply_type === 'partner' ? ord.seller_name : 'انبار مرکزی'}
                              {ord.delivery_method
                                ? ` · ${DELIVERY_METHOD_FA[ord.delivery_method] || ord.delivery_method}`
                                : ''}
                            </span>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-lg border font-label text-label-sm shrink-0 ${
                              ORDER_STATUS_STYLE[ord.status] ||
                              'bg-surface-container-low border-outline-variant text-pearl'
                            }`}
                          >
                            {ORDER_STATUS_FA[ord.status] || ord.status}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 p-3 rounded-xl bg-surface-container-low border border-outline-variant text-body-sm">
                          <div className="text-on-surface-variant">
                            خریدار: <span className="text-pearl">{ord.customer_name}</span> ·{' '}
                            <span dir="ltr" className="tabular-nums text-pearl">
                              {ord.customer_phone}
                            </span>
                            {ord.delivery_address && (
                              <p className="mt-1 text-on-surface-variant">
                                نشانی ارسال: <span className="text-pearl">{ord.delivery_address}</span>
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 md:justify-end tabular-nums">
                            <span className="text-on-surface-variant">
                              کل: <strong className="text-pearl">{formatToman(ord.total_price)}</strong>
                            </span>
                            <span className="text-on-surface-variant">
                              پلتفرم:{' '}
                              <strong className="text-primary">
                                {formatToman(ord.platform_net_share)}
                              </strong>
                            </span>
                            <span className="text-on-surface-variant">
                              فروشنده:{' '}
                              <strong className="text-pearl">{formatToman(ord.seller_payout)}</strong>
                            </span>
                          </div>
                        </div>

                        {(ord.tracking_code_post || ord.tracking_note || ord.rejection_reason) && (
                          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1.5 text-body-sm">
                            {ord.tracking_code_post && (
                              <div className="flex items-center justify-between flex-wrap gap-2">
                                <span className="text-on-surface-variant">
                                  کد رهگیری مرسوله:{' '}
                                  <strong dir="ltr" className="text-pearl tabular-nums">
                                    {ord.tracking_code_post}
                                  </strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyTrackingText(`post-${ord.id}`, ord.tracking_code_post || '')}
                                  className={`min-h-[28px] px-2.5 rounded-lg border font-label text-label-sm inline-flex items-center gap-1 ${
                                    copiedCodeKey === `post-${ord.id}`
                                      ? 'ay-badge-success'
                                      : 'bg-surface-container border-outline text-pearl hover:border-primary'
                                  }`}
                                >
                                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                    {copiedCodeKey === `post-${ord.id}` ? 'check' : 'content_copy'}
                                  </span>
                                  {copiedCodeKey === `post-${ord.id}` ? 'کپی شد' : 'کپی کد'}
                                </button>
                              </div>
                            )}
                            {ord.tracking_note && (
                              <p className="text-on-surface-variant">
                                یادداشت پیگیری: <span className="text-pearl">{ord.tracking_note}</span>
                              </p>
                            )}
                            {ord.rejection_reason && (
                              <p className="text-[#fda4af]">
                                دلیل لغو: <span>{ord.rejection_reason}</span>
                              </p>
                            )}
                          </div>
                        )}

                        {(() => {
                          let history: { from?: string; to?: string; at?: string; note?: string }[] = [];
                          try {
                            const parsed = JSON.parse(ord.status_history_json || '[]');
                            if (Array.isArray(parsed)) history = parsed;
                          } catch {
                            history = [];
                          }
                          if (history.length === 0) return null;
                          return (
                            <details className="bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2">
                              <summary className="cursor-pointer font-label text-label-sm text-primary select-none">
                                تاریخچه و مراحل پیگیری سفارش ({toFaDigits(history.length)} رویداد)
                              </summary>
                              <div className="mt-2.5 pt-2 border-t border-outline-variant flex flex-col gap-1.5 text-label-sm">
                                {history.map((ev, idx) => (
                                  <div key={`${ord.id}-hist-${idx}`} className="flex items-start justify-between gap-2 text-on-surface-variant">
                                    <span className="text-pearl">
                                      • {ORDER_STATUS_FA[String(ev.to || '')] || String(ev.to || 'به‌روزرسانی')}
                                      {ev.note ? ` — ${ev.note}` : ''}
                                    </span>
                                    {ev.at && (
                                      <span className="tabular-nums shrink-0">{formatJalaliDateTime(ev.at)}</span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </details>
                          );
                        })()}

                        {canManageOrders && !isTerminal && (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                placeholder="یادداشت پیگیری سفارش..."
                                value={orderNoteDrafts[ord.id] ?? ord.tracking_note ?? ''}
                                onChange={(e) =>
                                  setOrderNoteDrafts((prev) => ({
                                    ...prev,
                                    [ord.id]: e.target.value,
                                  }))
                                }
                                className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface text-body-sm"
                              />
                              <input
                                type="text"
                                dir="ltr"
                                placeholder="کد رهگیری مرسوله پستی یا پیک"
                                value={orderPostCodeDrafts[ord.id] ?? ord.tracking_code_post ?? ''}
                                onChange={(e) =>
                                  setOrderPostCodeDrafts((prev) => ({
                                    ...prev,
                                    [ord.id]: e.target.value,
                                  }))
                                }
                                className="min-h-[40px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-xl text-on-surface text-body-sm tabular-nums"
                              />
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === `ord-${ord.id}`}
                                onClick={() =>
                                  void handleOrderStatus(
                                    ord,
                                    (ord.status as Exclude<OrderStatusFilter, 'all'>) || 'pending'
                                  )
                                }
                                className="min-h-[38px] px-3.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm inline-flex items-center gap-1 hover:border-primary hover:text-primary disabled:opacity-60"
                              >
                                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                  save
                                </span>
                                ذخیره یادداشت و کد رهگیری
                              </button>
                              {(['confirmed', 'preparing', 'shipped', 'delivered'] as const).map(
                                (st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    disabled={busyId === `ord-${ord.id}`}
                                    onClick={() => void handleOrderStatus(ord, st)}
                                    className={`min-h-[38px] px-3.5 rounded-xl border font-label text-label-sm disabled:opacity-60 ${
                                      st === 'delivered'
                                        ? ord.status === st
                                          ? 'ay-btn-success font-semibold'
                                          : 'bg-[#10b981]/12 border-[#34d399]/40 text-[#6ee7b7] hover:bg-[#10b981]/25'
                                        : ord.status === st
                                          ? 'bg-primary text-on-primary border-primary'
                                          : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
                                    }`}
                                  >
                                    {ORDER_STATUS_FA[st]}
                                  </button>
                                )
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmCancelOrderId(isConfirmingCancel ? null : ord.id)
                                }
                                className="min-h-[38px] px-3.5 rounded-xl ay-btn-danger font-label text-label-sm"
                              >
                                لغو و بازگشت موجودی
                              </button>
                            </div>

                            {isConfirmingCancel && (
                              <div className="ay-alert ay-alert-error flex-col gap-2" role="alert">
                                <p className="font-label text-label-sm">
                                  می‌خواهید این سفارش را لغو کنید؟ موجودی کالاهایش به فروشگاه برمی‌گردد.
                                </p>
                                <input
                                  type="text"
                                  placeholder="دلیل لغو این سفارش (اختیاری)" aria-label="دلیل لغو سفارش"
                                  value={orderCancelDrafts[ord.id] ?? ''}
                                  onChange={(e) =>
                                    setOrderCancelDrafts((prev) => ({
                                      ...prev,
                                      [ord.id]: e.target.value,
                                    }))
                                  }
                                  className="min-h-[44px] w-full px-3 bg-surface-container border border-outline-variant rounded-xl text-on-surface text-body-sm"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelOrderId(null)}
                                    className="min-h-[44px] px-3.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm"
                                  >
                                    سفارش لغو نشود
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === `ord-${ord.id}`}
                                    onClick={() => void handleOrderStatus(ord, 'canceled')}
                                    className="min-h-[44px] px-3.5 rounded-xl bg-[#e11d48] text-white font-label text-label-sm font-semibold hover:bg-[#be123c] disabled:opacity-60"
                                    aria-busy={busyId === `ord-${ord.id}`}
                                  >
                                    {busyId === `ord-${ord.id}` ? 'در حال لغو سفارش…' : 'لغو سفارش و بازگرداندن موجودی'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
  );
}
