import { useState, type Dispatch, type SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { PlatformLogo } from '../PlatformLogo';
import { formatToman, toFaDigits } from '../../data/mockData';
import type { SiteSettings, StoreOrderRow } from '../../lib/api';
import { buildTelegramStartUrl } from '../../lib/telegram';
import { ORDER_STATUS_FA } from './shared';

/** Order status pill colours: one clear colour per state so the status
 *  catches the eye beside the action buttons, compact on phones. */
const ORDER_STATUS_STYLE: Record<string, string> = {
  pending: 'bg-amber-400/20 text-amber-300 border-amber-400/60',
  confirmed: 'bg-cyan-400/20 text-cyan-300 border-cyan-400/60',
  paid: 'bg-cyan-400/20 text-cyan-300 border-cyan-400/60',
  preparing: 'bg-violet-400/20 text-violet-300 border-violet-400/60',
  shipped: 'bg-blue-400/20 text-blue-300 border-blue-400/60',
  delivered: 'bg-emerald-400/20 text-emerald-300 border-emerald-400/60',
  canceled: 'bg-rose-400/20 text-rose-300 border-rose-400/60',
  cancelled: 'bg-rose-400/20 text-rose-300 border-rose-400/60',
};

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
  const [filterOpen, setFilterOpen] = useState(false);
  const filterOptions = [
    { id: 'all', label: `همه (${toFaDigits(orders.length)})` },
    { id: 'active', label: `در حال پردازش (${toFaDigits(orders.filter((o) => ['pending', 'confirmed', 'paid', 'preparing', 'shipped'].includes(o.status)).length)})` },
    { id: 'delivered', label: `تحویل‌شده (${toFaDigits(orders.filter((o) => o.status === 'delivered').length)})` },
    { id: 'canceled', label: `لغوشده (${toFaDigits(orders.filter((o) => ['canceled', 'cancelled'].includes(o.status)).length)})` },
  ] as const;
  const selectedFilter = filterOptions.find((f) => f.id === orderStatusFilter) ?? filterOptions[0];
  return (
          <section className="flex flex-col gap-3">
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-md text-on-surface-variant">
              وضعیت آماده‌سازی و ارسال سفارش‌های فروشگاه شما در این بخش دیده می‌شود.
            </div>
            {orders.length > 0 && (
              <div className="relative w-full sm:max-w-xs">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={filterOpen}
                  aria-label="نمایش سفارش‌ها بر اساس وضعیت"
                  onClick={() => setFilterOpen((v) => !v)}
                  className={`btn-press w-full min-h-[44px] px-3 rounded-xl border font-label text-label-md flex items-center justify-between gap-2 transition-colors ${filterOpen ? 'bg-surface-container border-primary ring-1 ring-primary' : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'}`}
                >
                  <span className="truncate">نمایش سفارش‌ها: {selectedFilter.label}</span>
                  <span className={`material-symbols-outlined text-[20px] shrink-0 transition-transform ${filterOpen ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
                </button>
                {filterOpen && (
                  <>
                    <button type="button" aria-label="بستن منوی وضعیت سفارش‌ها" className="fixed inset-0 z-40 cursor-default" onClick={() => setFilterOpen(false)} />
                    <div role="listbox" aria-label="وضعیت سفارش‌ها" className="absolute inset-x-0 top-[calc(100%+0.4rem)] z-50 rounded-2xl border border-outline bg-surface-container-low shadow-2xl p-1.5">
                      {filterOptions.map((f) => {
                        const active = orderStatusFilter === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => { setOrderStatusFilter(f.id); setOrdersPage(1); setFilterOpen(false); }}
                            className={`w-full min-h-[44px] px-2.5 rounded-xl font-label text-label-md flex items-center justify-between gap-2 text-right ${active ? 'bg-primary text-on-primary' : 'text-pearl hover:bg-surface-container'}`}
                          >
                            <span className="truncate">{f.label}</span>
                            {active && <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">check</span>}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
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
                    className="bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-2"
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
                    {(ord.tracking_code_post || ord.tracking_note) && (
                      <p className="font-label text-label-sm text-on-surface-variant">
                        {ord.tracking_code_post ? `کد رهگیری پستی: ${ord.tracking_code_post}` : ''}
                        {ord.tracking_code_post && ord.tracking_note ? ' · ' : ''}
                        {ord.tracking_note || ''}
                      </p>
                    )}
                    {ord.rejection_reason && (
                      <p className="font-body text-body-sm text-error">
                        علت لغو: {ord.rejection_reason}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-2 border-t border-outline-variant">
                      <span
                        role="status"
                        aria-label={`وضعیت سفارش: ${ORDER_STATUS_FA[ord.status] || ord.status}`}
                        className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 sm:px-3.5 rounded-full border font-label text-[12.5px] sm:text-label-sm font-bold whitespace-nowrap ${ORDER_STATUS_STYLE[ord.status] || 'bg-primary/20 text-primary border-primary/60'}`}
                      >
                        <span className="w-2 h-2 rounded-full bg-current shrink-0" aria-hidden="true" />
                        {ORDER_STATUS_FA[ord.status] || ord.status}
                      </span>
                      {ord.payment_status !== 'paid' &&
                        !['canceled', 'cancelled', 'delivered'].includes(ord.status) && (
                          <a
                            href={ord.telegramStartPayload ? buildTelegramStartUrl(siteSettings, ord.telegramStartPayload) : '/account?tab=orders'}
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
                        className="btn-press min-h-[44px] px-3 sm:px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-[12.5px] sm:text-label-sm hover:border-primary"
                      >
                        پیگیری مراحل سفارش
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(ord.order_code, 'کد سفارش')}
                        className="btn-press min-h-[44px] px-3 sm:px-4 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-pearl font-label text-[12.5px] sm:text-label-sm"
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
