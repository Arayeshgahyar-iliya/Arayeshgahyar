import type { Dispatch, SetStateAction } from 'react';
import { MediaUploader } from '../../../MediaUploader';
import { SafeImage } from '../../../SafeImage';
import { formatToman, IMAGES, toFaDigits } from '../../../../data/mockData';
import type { ProductFilter, StoreMetrics } from './shared';

export interface StoreProductsSectionProps {
  busyId: string | null;
  productQuery: string;
  setProductQuery: Dispatch<SetStateAction<string>>;
  productFilter: ProductFilter;
  setProductFilter: Dispatch<SetStateAction<ProductFilter>>;
  productCategoryFilter: string;
  setProductCategoryFilter: Dispatch<SetStateAction<string>>;
  editingProdId: string | null;
  confirmDeleteProdId: string | null;
  setConfirmDeleteProdId: Dispatch<SetStateAction<string | null>>;
  editName: string;
  setEditName: Dispatch<SetStateAction<string>>;
  editCategory: string;
  setEditCategory: Dispatch<SetStateAction<string>>;
  editDescription: string;
  setEditDescription: Dispatch<SetStateAction<string>>;
  editSku: string;
  setEditSku: Dispatch<SetStateAction<string>>;
  editPrice: string;
  setEditPrice: Dispatch<SetStateAction<string>>;
  editDiscountPrice: string;
  setEditDiscountPrice: Dispatch<SetStateAction<string>>;
  editStock: string;
  setEditStock: Dispatch<SetStateAction<string>>;
  editCommission: string;
  setEditCommission: Dispatch<SetStateAction<string>>;
  editKeywords: string[];
  setKeywordsModalTarget: Dispatch<SetStateAction<'add' | 'edit' | null>>;
  canEdit: boolean;
  canDelete: boolean;
  loadStoreData: () => Promise<void>;
  products: Record<string, unknown>[];
  metrics: StoreMetrics;
  productCategories: string[];
  filteredProducts: Record<string, unknown>[];
  openEditProduct: (p: Record<string, unknown>) => void;
  handleSaveProductEdit: (pid: string, supplyType: string) => Promise<void>;
  handleQuickAdjustStock: (p: Record<string, unknown>, delta: number) => Promise<void>;
  handleToggleProductActive: (p: Record<string, unknown>) => Promise<void>;
  handleDeleteProduct: (pid: string) => Promise<void>;
}

export function StoreProductsSection({
  busyId,
  productQuery,
  setProductQuery,
  productFilter,
  setProductFilter,
  productCategoryFilter,
  setProductCategoryFilter,
  editingProdId,
  confirmDeleteProdId,
  setConfirmDeleteProdId,
  editName,
  setEditName,
  editCategory,
  setEditCategory,
  editDescription,
  setEditDescription,
  editSku,
  setEditSku,
  editPrice,
  setEditPrice,
  editDiscountPrice,
  setEditDiscountPrice,
  editStock,
  setEditStock,
  editCommission,
  setEditCommission,
  editKeywords,
  setKeywordsModalTarget,
  canEdit,
  canDelete,
  loadStoreData,
  products,
  metrics,
  productCategories,
  filteredProducts,
  openEditProduct,
  handleSaveProductEdit,
  handleQuickAdjustStock,
  handleToggleProductActive,
  handleDeleteProduct,
}: StoreProductsSectionProps) {
  return (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="search"
                  placeholder="جست‌وجو در نام کالا، کد کالا، فروشنده یا دسته‌بندی..."
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  className="flex-1 min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <select
                  value={productCategoryFilter}
                  onChange={(e) => setProductCategoryFilter(e.target.value)}
                  className="min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                >
                  <option value="all">همه دسته‌بندی‌ها</option>
                  {productCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: `همه (${toFaDigits(products.length)})` },
                    { id: 'warehouse', label: 'انبار مرکزی' },
                    { id: 'partner', label: 'فروشندگان همکار' },
                    {
                      id: 'low_stock',
                      label: `کم‌موجود (${toFaDigits(metrics.lowStockProducts.length)})`,
                    },
                    {
                      id: 'inactive',
                      label: `غیرفعال (${toFaDigits(metrics.inactiveProducts)})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setProductFilter(f.id)}
                    className={`min-h-[36px] px-3.5 rounded-xl border font-label text-label-sm ${
                      productFilter === f.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredProducts.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
                  محصولی مطابق فیلتر انتخاب‌شده یافت نشد.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {filteredProducts.map((p) => {
                    const pid = String(p.id);
                    const editing = editingProdId === pid;
                    const confirmingDel = confirmDeleteProdId === pid;
                    const isActive = Number(p.is_active) === 1;
                    const stockQty = Number(p.stock_qty || 0);
                    const supplyType = String(p.supply_type || 'warehouse');

                    return (
                      <article
                        key={pid}
                        className={`bg-surface-container border rounded-2xl p-4 flex flex-col gap-3 ${
                          !isActive ? 'border-outline-variant opacity-80' : 'border-outline-variant'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <SafeImage
                              src={String(p.cover_image_key || IMAGES.productSkincare)}
                              alt={String(p.name)}
                              className="w-16 h-16 rounded-xl object-cover border border-outline-variant shrink-0 bg-surface-container-low"
                            />
                            <div className="min-w-0 flex flex-col gap-1">
                              <div className="flex items-center flex-wrap gap-2">
                                <h2 className="font-title text-title-md text-pearl truncate">
                                  {String(p.name)}
                                </h2>
                                <span
                                  className={`font-label text-label-sm px-2 py-0.5 rounded-md border ${
                                    isActive
                                      ? 'bg-[#32C48D]/15 border-[#32C48D]/40 text-[#32C48D]'
                                      : 'bg-surface-container-low border-outline-variant text-on-surface-variant'
                                  }`}
                                >
                                  {isActive ? 'فعال' : 'پنهان'}
                                </span>
                                {stockQty <= 5 && (
                                  <span className="font-label text-label-sm px-2 py-0.5 rounded-md bg-[#F4B860]/15 border border-[#F4B860]/40 text-[#F4B860]">
                                    کم‌موجود
                                  </span>
                                )}
                              </div>
                              <p className="font-label text-label-sm text-on-surface-variant tabular-nums flex flex-wrap gap-x-2 gap-y-0.5">
                                <span>{String(p.category || 'عمومی')}</span>
                                <span>· {String(p.seller_name)}</span>
                                <span>· قیمت: {formatToman(Number(p.price))}</span>
                                {p.discount_price ? (
                                  <span className="text-primary">
                                    · با تخفیف: {formatToman(Number(p.discount_price))}
                                  </span>
                                ) : null}
                                <span>· کمیسیون: {toFaDigits(Number(p.commission_rate || 0))}٪</span>
                                {p.sku ? <span dir="ltr">· {String(p.sku)}</span> : null}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center flex-wrap gap-2 shrink-0">
                            {canEdit && (
                              <div className="inline-flex items-center rounded-xl bg-surface-container-low border border-outline-variant overflow-hidden">
                                <button
                                  type="button"
                                  disabled={busyId === `stock-${pid}` || stockQty <= 0}
                                  onClick={() => void handleQuickAdjustStock(p, -1)}
                                  className="min-h-[36px] px-2.5 text-pearl hover:bg-surface-container disabled:opacity-40"
                                  aria-label="کاهش موجودی"
                                >
                                  −
                                </button>
                                <span className="px-2.5 font-label text-label-sm text-pearl tabular-nums">
                                  {toFaDigits(stockQty)} عدد
                                </span>
                                <button
                                  type="button"
                                  disabled={busyId === `stock-${pid}`}
                                  onClick={() => void handleQuickAdjustStock(p, 1)}
                                  className="min-h-[36px] px-2.5 text-primary hover:bg-surface-container disabled:opacity-40"
                                  aria-label="افزایش موجودی"
                                >
                                  +
                                </button>
                              </div>
                            )}

                            {canEdit && (
                              <button
                                type="button"
                                disabled={busyId === `active-${pid}`}
                                onClick={() => void handleToggleProductActive(p)}
                                className="min-h-[36px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                              >
                                {isActive ? 'پنهان کردن' : 'نمایش'}
                              </button>
                            )}

                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditProduct(p)}
                                className="min-h-[36px] px-3 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                              >
                                {editing ? 'بستن' : 'ویرایش و تصاویر'}
                              </button>
                            )}

                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteProdId(confirmingDel ? null : pid)
                                }
                                className="min-h-[36px] px-3 rounded-xl bg-surface-container-low border border-error/40 text-error font-label text-label-sm"
                              >
                                حذف
                              </button>
                            )}
                          </div>
                        </div>

                        {confirmingDel && (
                          <div className="p-3 rounded-xl bg-error/10 border border-error/35 flex items-center justify-between flex-wrap gap-2">
                            <span className="font-body text-body-sm text-pearl">
                              آیا از حذف «{String(p.name)}» از فروشگاه مطمئن هستید؟
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProdId(null)}
                                className="min-h-[34px] px-3 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-sm"
                              >
                                انصراف
                              </button>
                              <button
                                type="button"
                                disabled={busyId === `del-${pid}`}
                                onClick={() => void handleDeleteProduct(pid)}
                                className="min-h-[34px] px-3 rounded-lg bg-error text-on-primary font-label text-label-sm"
                              >
                                تأیید حذف
                              </button>
                            </div>
                          </div>
                        )}

                        {editing && (
                          <div className="flex flex-col gap-3 pt-3 border-t border-outline-variant">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  نام محصول
                                </label>
                                <input
                                  type="text"
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  دسته‌بندی
                                </label>
                                <select
                                  value={editCategory}
                                  onChange={(e) => setEditCategory(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                                >
                                  {productCategories.map((cat) => (
                                    <option key={cat} value={cat}>
                                      {cat}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  کد کالا
                                </label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={editSku}
                                  onChange={(e) => setEditSku(e.target.value)}
                                  className="min-h-[40px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  موجودی
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={editStock}
                                  onChange={(e) => setEditStock(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  قیمت اصلی (تومان)
                                </label>
                                <input
                                  type="number"
                                  min={1000}
                                  value={editPrice}
                                  onChange={(e) => setEditPrice(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  قیمت با تخفیف (اختیاری)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={editDiscountPrice}
                                  onChange={(e) => setEditDiscountPrice(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-label-sm text-on-surface-variant">
                                  درصد کمیسیون پلتفرم
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={50}
                                  disabled={supplyType === 'warehouse'}
                                  value={editCommission}
                                  onChange={(e) => setEditCommission(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums disabled:opacity-50"
                                />
                              </div>
                              <div className="flex items-end">
                                <button
                                  type="button"
                                  disabled={busyId === pid}
                                  onClick={() => void handleSaveProductEdit(pid, supplyType)}
                                  className="w-full min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
                                >
                                  {busyId === pid ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-col gap-1">
                              <label className="font-label text-label-sm text-on-surface-variant">
                                توضیحات محصول
                              </label>
                              <textarea
                                rows={2}
                                value={editDescription}
                                onChange={(e) => setEditDescription(e.target.value)}
                                className="p-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface font-body text-body-sm"
                              />
                            </div>

                            {/* Search keywords trigger for edit */}
                            <div className="rounded-xl bg-surface-container-low border border-outline-variant p-3 flex items-center justify-between flex-wrap gap-2">
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <span className="font-label text-label-sm text-pearl">
                                  کلمات کلیدی و حالت‌های جستجو ({toFaDigits(editKeywords.length)})
                                </span>
                                <span className="font-body text-[12px] text-on-surface-variant truncate">
                                  {editKeywords.length > 0
                                    ? editKeywords.slice(0, 6).join('، ')
                                    : 'هنوز واژه جایگزینی برای راحت‌تر پیدا شدن محصول ثبت نشده است.'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setKeywordsModalTarget('edit')}
                                className="min-h-[38px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center gap-1.5 shrink-0"
                              >
                                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                                  manage_search
                                </span>
                                <span>تنظیم حالت‌های جستجو</span>
                              </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <MediaUploader
                                entityType="product_cover"
                                entityId={pid}
                                currentUrl={p.cover_image_key ? String(p.cover_image_key) : undefined}
                                label="تصویر اصلی محصول"
                                onUploaded={() => void loadStoreData()}
                              />
                              <MediaUploader
                                entityType="product_gallery"
                                entityId={pid}
                                label="گالری تصاویر محصول"
                                multiple
                                onUploaded={() => void loadStoreData()}
                              />
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
  );
}
