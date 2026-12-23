import type { Dispatch, SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { PlatformLogo } from '../PlatformLogo';
import { formatToman, toFaDigits } from '../../data/mockData';
import type { SiteSettings, StoreOrderRow } from '../../lib/api';
import { resolveTelegramBotUrl } from '../../lib/telegram';
import { ORDER_STATUS_FA } from './shared';

export interface AccountOrdersSectionProps {
  siteSettings: SiteSettings;
  ordersPage: number;
  setOrdersPage: Dispatch<SetStateAction<number>>;
  orderStatusFilter: 'all' | 'active' | 'delivered' | 'canceled';
  setOrderStatusFilter: Dispatch<SetStateAction<'all' | 'active' | 'delivered' | 'canceled'>>;
  orders: StoreOrderRow[];
  filteredOrders: StoreOrderRow[];
  busyOrderId: string | null;
  handleOpenOrderTracking: (ord: StoreOrderRow) => Promise<void>;
  handleCancelOrder: (ordId: string) => Promise<void>;
  handleCopyCode: (code: string, label: string) => Promise<void>;
}

export function AccountOrdersSection({
  siteSettings,
  ordersPage,
  setOrdersPage,
  orderStatusFilter,
  setOrderStatusFilter,
  orders,
  filteredOrders,
  busyOrderId,
  handleOpenOrderTracking,
  handleCancelOrder,
  handleCopyCode,
}: AccountOrdersSectionProps) {
  return (
          <section className="flex flex-col gap-3">
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-md text-on-surface-variant">
              وضعیت آماده‌سازی و ارسال سفارش‌های فروشگاه شما در این بخش دیده می‌شود.
            </div>
            {orders.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    { id: 'all', label: `همه (${toFaDigits(orders.length)})` },
                    {
                      id: 'active',
                      label: `در حال پردازش (${toFaDigits(orders.filter((o) => ['pending', 'confirmed', 'paid', 'preparing', 'shipped'].includes(o.status)).length)})`,
                    },
                    {
                      id: 'delivered',
                      label: `تحویل‌شده (${toFaDigits(orders.filter((o) => o.status === 'delivered').length)})`,
                    },
                    {
                      id: 'canceled',
                      label: `لغوشده (${toFaDigits(orders.filter((o) => ['canceled', 'cancelled'].includes(o.status)).length)})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setOrderStatusFilter(f.id);
                      setOrdersPage(1);
                    }}
                    className={`min-h-[40px] px-3.5 rounded-xl font-label text-label-sm border whitespace-nowrap shrink-0 transition-colors ${
                      orderStatusFilter === f.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            {filteredOrders.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center flex flex-col items-center gap-3">
                <p className="font-title text-title-md text-pearl">
                  {orders.length === 0 ? 'سفارشی ثبت نشده است' : 'سفارشی در این دسته یافت نشد'}
                </p>
                <Link
                  to="/store"
                  className="btn-press min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  مشاهده و خرید از فروشگاه
                </Link>
              </div>
            ) : (
              <>
                {filteredOrders.slice((ordersPage - 1) * 4, ordersPage * 4).map((ord) => (
                  <article
                    key={ord.id}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-label text-label-sm text-primary" dir="ltr">
                          {ord.order_code}
                        </span>
                        <h2 className="font-title text-title-md text-pearl">
                          {ord.product_name} × {toFaDigits(ord.quantity)}
                        </h2>
                      </div>
                      <span className="font-label text-label-lg text-primary tabular-nums">
                        {formatToman(ord.total_price)}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">
                      تأمین‌کننده: {ord.seller_name} ·{' '}
                      {ord.delivery_method === 'salon_pickup' ? 'تحویل حضوری' : 'پیک شهری شیراز'}
                    </p>
                    <p className="font-label text-label-sm text-pearl">
                      وضعیت: {ORDER_STATUS_FA[ord.status] || ord.status}
                      {ord.tracking_code_post ? ` · کد رهگیری پستی: ${ord.tracking_code_post}` : ''}
                      {ord.tracking_note ? ` · ${ord.tracking_note}` : ''}
                    </p>
                    {ord.rejection_reason && (
                      <p className="font-body text-body-sm text-error">
                        علت لغو: {ord.rejection_reason}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant">
                      {ord.payment_status !== 'paid' &&
                        !['canceled', 'cancelled', 'delivered'].includes(ord.status) && (
                          <a
                            href={resolveTelegramBotUrl(
                              siteSettings,
                              `پرداخت سفارش ${ord.order_code} - ${ord.product_name} (${formatToman(ord.total_price)})`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-cta-telegram min-h-[44px] px-4 py-2 rounded-xl font-label text-label-sm inline-flex items-center justify-center gap-1.5 text-center leading-snug"
                          >
                            <PlatformLogo platform="telegram" size="xs" />
                            <span>
                              {siteSettings.appearance.storeTelegramPaymentLabel ||
                                'پرداخت محصول در ربات تلگرام'}
                            </span>
                          </a>
                        )}
                      <button
                        type="button"
                        onClick={() => void handleOpenOrderTracking(ord)}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                      >
                        پیگیری مراحل سفارش
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(ord.order_code, 'کد سفارش')}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-pearl font-label text-label-sm"
                      >
                        کپی کد سفارش
                      </button>
                      {['pending', 'confirmed', 'preparing'].includes(ord.status) && (
                        <button
                          type="button"
                          disabled={busyOrderId === ord.id}
                          onClick={() => void handleCancelOrder(ord.id)}
                          className="btn-press min-h-[44px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-60"
                        >
                          {busyOrderId === ord.id ? 'در حال لغو...' : 'لغو سفارش'}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
                {filteredOrders.length > 4 && (
                  <div className="flex items-center justify-between gap-2 pt-2">
                    <button
                      type="button"
                      disabled={ordersPage <= 1}
                      onClick={() => setOrdersPage((p) => Math.max(1, p - 1))}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
                    >
                      صفحه قبل
                    </button>
                    <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                      صفحه {toFaDigits(ordersPage)} از {toFaDigits(Math.ceil(filteredOrders.length / 4))}
                    </span>
                    <button
                      type="button"
                      disabled={ordersPage >= Math.ceil(filteredOrders.length / 4)}
                      onClick={() => setOrdersPage((p) => Math.min(Math.ceil(filteredOrders.length / 4), p + 1))}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
                    >
                      صفحه بعد
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
  );
}
