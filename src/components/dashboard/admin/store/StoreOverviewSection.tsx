import type { Dispatch, SetStateAction } from 'react';
import { formatToman, toFaDigits } from '../../../../data/mockData';
import type { StoreOrderRow } from '../../../../lib/api';
import { ORDER_STATUS_FA, ORDER_STATUS_STYLE, type OrderStatusFilter, type ProductFilter, type StoreMetrics, type StoreTab } from './shared';

export interface StoreOverviewSectionProps {
  setActiveTab: Dispatch<SetStateAction<StoreTab>>;
  busyId: string | null;
  setProductFilter: Dispatch<SetStateAction<ProductFilter>>;
  setOrderStatusFilter: Dispatch<SetStateAction<OrderStatusFilter>>;
  canCreate: boolean;
  canEdit: boolean;
  canViewProducts: boolean;
  canOrders: boolean;
  products: Record<string, unknown>[];
  orders: StoreOrderRow[];
  metrics: StoreMetrics;
  handleQuickAdjustStock: (p: Record<string, unknown>, delta: number) => Promise<void>;
}

export function StoreOverviewSection({
  setActiveTab,
  busyId,
  setProductFilter,
  setOrderStatusFilter,
  canCreate,
  canEdit,
  canViewProducts,
  canOrders,
  products,
  orders,
  metrics,
  handleQuickAdjustStock,
}: StoreOverviewSectionProps) {
  return (
            <div className="flex flex-col gap-gutter-md">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-surface-container border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">محصولات فعال</span>
                  <span className="font-headline text-headline-sm text-pearl tabular-nums">
                    {toFaDigits(metrics.activeProducts)}{' '}
                    <span className="font-body text-body-sm text-on-surface-variant">
                      از {toFaDigits(metrics.totalProducts)}
                    </span>
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-surface-container border border-[#F4B860]/35 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-[#F4B860]">سفارش در انتظار</span>
                  <span className="font-headline text-headline-sm text-pearl tabular-nums">
                    {toFaDigits(metrics.pendingOrders)}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-surface-container border border-primary/35 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-primary">فروش کل (غیرلغوشده)</span>
                  <span className="font-title text-title-lg text-pearl tabular-nums">
                    {formatToman(metrics.grossRevenue)}
                  </span>
                </div>
                <div className="p-4 rounded-2xl bg-surface-container border border-[#32C48D]/35 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-[#32C48D]">سهم خالص پلتفرم</span>
                  <span className="font-title text-title-lg text-pearl tabular-nums">
                    {formatToman(metrics.platformShare)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-on-surface-variant">کل سفارش‌ها</span>
                  <span className="font-title text-title-md text-pearl tabular-nums">
                    {toFaDigits(metrics.totalOrders)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-on-surface-variant">تحویل‌شده</span>
                  <span className="font-title text-title-md text-[#32C48D] tabular-nums">
                    {toFaDigits(metrics.deliveredOrders)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-on-surface-variant">سهم همکاران</span>
                  <span className="font-title text-title-md text-pearl tabular-nums">
                    {formatToman(metrics.sellerPayout)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-on-surface-variant">کالاهای کم‌موجود</span>
                  <span
                    className={`font-title text-title-md tabular-nums ${
                      metrics.lowStockProducts.length > 0 ? 'text-[#F4B860]' : 'text-pearl'
                    }`}
                  >
                    {toFaDigits(metrics.lowStockProducts.length)}
                  </span>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="flex flex-wrap gap-2.5">
                {canCreate && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('add')}
                    className="min-h-[42px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      add
                    </span>
                    <span>افزودن محصول جدید</span>
                  </button>
                )}
                {canOrders && (
                  <button
                    type="button"
                    onClick={() => {
                      setOrderStatusFilter('pending');
                      setActiveTab('orders');
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-surface-container border border-outline-variant text-pearl font-label text-label-sm hover:border-primary"
                  >
                    بررسی سفارش‌های منتظر تأیید ({toFaDigits(metrics.pendingOrders)})
                  </button>
                )}
                {canViewProducts && metrics.lowStockProducts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setProductFilter('low_stock');
                      setActiveTab('products');
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-[#F4B860]/10 border border-[#F4B860]/40 text-[#F4B860] font-label text-label-sm"
                  >
                    مدیریت کالاهای کم‌موجود ({toFaDigits(metrics.lowStockProducts.length)})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Low Stock Alerts */}
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-title text-title-md text-pearl">هشدار کمبود موجودی</h2>
                    {canViewProducts && (
                      <button
                        type="button"
                        onClick={() => {
                          setProductFilter('low_stock');
                          setActiveTab('products');
                        }}
                        className="font-label text-label-sm text-primary hover:underline"
                      >
                        مشاهده همه
                      </button>
                    )}
                  </div>
                  {metrics.lowStockProducts.length === 0 ? (
                    <p className="font-body text-body-sm text-[#32C48D]">
                      موجودی تمامی محصولات فعال در سطح مناسب است.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {metrics.lowStockProducts.slice(0, 5).map((p) => (
                        <div
                          key={String(p.id)}
                          className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-body text-body-md text-pearl truncate">
                              {String(p.name)}
                            </p>
                            <p className="font-label text-label-sm text-on-surface-variant truncate">
                              {String(p.seller_name)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-label text-label-sm text-[#F4B860] tabular-nums">
                              موجودی: {toFaDigits(Number(p.stock_qty))}
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                disabled={busyId === `stock-${String(p.id)}`}
                                onClick={() => void handleQuickAdjustStock(p, 5)}
                                className="min-h-[32px] px-2.5 rounded-lg bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                              >
                                +۵
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Orders */}
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-title text-title-md text-pearl">آخرین سفارش‌های فروشگاه</h2>
                    {canOrders && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('orders')}
                        className="font-label text-label-sm text-primary hover:underline"
                      >
                        مدیریت سفارش‌ها
                      </button>
                    )}
                  </div>
                  {orders.length === 0 ? (
                    <p className="font-body text-body-sm text-on-surface-variant">
                      هنوز سفارشی در فروشگاه ثبت نشده است.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {orders.slice(0, 5).map((ord) => (
                        <div
                          key={ord.id}
                          className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-body text-body-md text-pearl truncate">
                              {ord.product_name} ({toFaDigits(ord.quantity)})
                            </p>
                            <p className="font-label text-label-sm text-on-surface-variant tabular-nums">
                              {ord.customer_name} · {formatToman(ord.total_price)}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md border font-label text-label-sm shrink-0 ${
                              ORDER_STATUS_STYLE[ord.status] ||
                              'bg-surface-container border-outline-variant text-on-surface-variant'
                            }`}
                          >
                            {ORDER_STATUS_FA[ord.status] || ord.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
  );
}
