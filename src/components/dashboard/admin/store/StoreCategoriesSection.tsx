import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { toFaDigits } from '../../../../data/mockData';
import type { ProductCategoryItem } from '../../../../lib/api';

export interface StoreCategoriesSectionProps {
  busyId: string | null;
  newCatName: string;
  setNewCatName: Dispatch<SetStateAction<string>>;
  newCatShortLabel: string;
  setNewCatShortLabel: Dispatch<SetStateAction<string>>;
  newCatOrder: string;
  setNewCatOrder: Dispatch<SetStateAction<string>>;
  editingCatId: string | null;
  setEditingCatId: Dispatch<SetStateAction<string | null>>;
  editCatName: string;
  setEditCatName: Dispatch<SetStateAction<string>>;
  editCatShortLabel: string;
  setEditCatShortLabel: Dispatch<SetStateAction<string>>;
  editCatOrder: string;
  setEditCatOrder: Dispatch<SetStateAction<string>>;
  deletingCatId: string | null;
  setDeletingCatId: Dispatch<SetStateAction<string | null>>;
  reassignCatName: string;
  setReassignCatName: Dispatch<SetStateAction<string>>;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  managedCategories: ProductCategoryItem[];
  handleCreateCategory: (e: FormEvent) => Promise<void>;
  handleSaveCategoryEdit: (cat: ProductCategoryItem) => Promise<void>;
  handleToggleCategoryActive: (cat: ProductCategoryItem) => Promise<void>;
  handleDeleteCategory: (cat: ProductCategoryItem) => Promise<void>;
}

export function StoreCategoriesSection({
  busyId,
  newCatName,
  setNewCatName,
  newCatShortLabel,
  setNewCatShortLabel,
  newCatOrder,
  setNewCatOrder,
  editingCatId,
  setEditingCatId,
  editCatName,
  setEditCatName,
  editCatShortLabel,
  setEditCatShortLabel,
  editCatOrder,
  setEditCatOrder,
  deletingCatId,
  setDeletingCatId,
  reassignCatName,
  setReassignCatName,
  canCreate,
  canEdit,
  canDelete,
  managedCategories,
  handleCreateCategory,
  handleSaveCategoryEdit,
  handleToggleCategoryActive,
  handleDeleteCategory,
}: StoreCategoriesSectionProps) {
  return (
            <div className="flex flex-col gap-4">
              {canCreate && (
                <form
                  onSubmit={handleCreateCategory}
                  className="bg-surface-container border border-outline-variant rounded-2xl p-5 flex flex-col gap-3.5"
                >
                  <div>
                    <h2 className="font-title text-title-md text-pearl">افزودن دسته‌بندی جدید فروشگاه</h2>
                    <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                      هر دسته‌ای که اضافه، ویرایش یا پنهان کنید بلافاصله در فیلترهای فروشگاه مشتریان و فرم محصولات اعمال می‌شود.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-5 flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface">
                        نام کامل دسته‌بندی <span className="text-error">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        placeholder="مثلاً ماشین اصلاح حرفه‌ای"
                        className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                      />
                    </div>
                    <div className="sm:col-span-3 flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface-variant">
                        نام کوتاه (اختیاری)
                      </label>
                      <input
                        type="text"
                        value={newCatShortLabel}
                        onChange={(e) => setNewCatShortLabel(e.target.value)}
                        placeholder="نمایش روی فیلتر"
                        className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                      />
                    </div>
                    <div className="sm:col-span-2 flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface-variant">
                        ترتیب نمایش
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={9999}
                        value={newCatOrder}
                        onChange={(e) => setNewCatOrder(e.target.value)}
                        className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={busyId === 'cat-create'}
                        className="w-full min-h-[42px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                      >
                        {busyId === 'cat-create' ? 'در حال ثبت...' : 'افزودن دسته'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 gap-2.5">
                {managedCategories.map((cat) => {
                  const isEditing = editingCatId === cat.id;
                  const isDeleting = deletingCatId === cat.id;
                  const otherCategoryNames = managedCategories
                    .filter((c) => c.id !== cat.id)
                    .map((c) => c.name);

                  return (
                    <article
                      key={cat.id}
                      className={`rounded-2xl bg-surface-container border p-4 flex flex-col gap-3 ${
                        cat.isActive ? 'border-outline-variant' : 'border-outline opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-primary/12 border border-primary/30 text-primary flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              category
                            </span>
                          </div>
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-title text-title-sm text-pearl">{cat.name}</span>
                              {!cat.isActive && (
                                <span className="px-2 py-0.5 rounded-md bg-surface-container-low border border-outline text-on-surface-variant font-label text-[11px]">
                                  مخفی در فروشگاه
                                </span>
                              )}
                            </div>
                            <span className="font-body text-[12px] text-on-surface-variant tabular-nums">
                              نام کوتاه: {cat.shortLabel} · ترتیب: {toFaDigits(cat.sortOrder)} ·{' '}
                              {toFaDigits(cat.productCount)} محصول
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === `cat-act-${cat.id}`}
                                onClick={() => void handleToggleCategoryActive(cat)}
                                className="min-h-[36px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                              >
                                {cat.isActive ? 'مخفی کردن' : 'نمایش'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingCatId(null);
                                  } else {
                                    setEditingCatId(cat.id);
                                    setEditCatName(cat.name);
                                    setEditCatShortLabel(cat.shortLabel);
                                    setEditCatOrder(String(cat.sortOrder));
                                  }
                                }}
                                className="min-h-[36px] px-3 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                              >
                                {isEditing ? 'بستن' : 'ویرایش'}
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isDeleting) {
                                  setDeletingCatId(null);
                                  setReassignCatName('');
                                } else {
                                  setDeletingCatId(cat.id);
                                  setReassignCatName(otherCategoryNames[0] || '');
                                }
                              }}
                              className="min-h-[36px] px-3 rounded-xl bg-surface-container-low border border-error/40 text-error font-label text-label-sm"
                            >
                              حذف
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-3 border-t border-outline-variant items-end">
                          <div className="sm:col-span-5 flex flex-col gap-1">
                            <label className="font-label text-label-sm text-on-surface-variant">
                              نام جدید
                            </label>
                            <input
                              type="text"
                              value={editCatName}
                              onChange={(e) => setEditCatName(e.target.value)}
                              className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                            />
                          </div>
                          <div className="sm:col-span-3 flex flex-col gap-1">
                            <label className="font-label text-label-sm text-on-surface-variant">
                              نام کوتاه
                            </label>
                            <input
                              type="text"
                              value={editCatShortLabel}
                              onChange={(e) => setEditCatShortLabel(e.target.value)}
                              className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                            />
                          </div>
                          <div className="sm:col-span-2 flex flex-col gap-1">
                            <label className="font-label text-label-sm text-on-surface-variant">
                              ترتیب
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={9999}
                              value={editCatOrder}
                              onChange={(e) => setEditCatOrder(e.target.value)}
                              className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <button
                              type="button"
                              disabled={busyId === `cat-${cat.id}`}
                              onClick={() => void handleSaveCategoryEdit(cat)}
                              className="w-full min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                            >
                              ذخیره
                            </button>
                          </div>
                        </div>
                      )}

                      {isDeleting && (
                        <div className="p-3 rounded-xl bg-error/10 border border-error/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex flex-col gap-1">
                            <span className="font-body text-body-sm text-pearl">
                              {cat.productCount > 0
                                ? `می‌خواهید دسته «${cat.name}» را حذف کنید؟ ${toFaDigits(cat.productCount)} محصولش اول به دسته‌ای که انتخاب می‌کنید منتقل می‌شود:`
                                : `می‌خواهید دسته «${cat.name}» را حذف کنید؟ از فروشگاه برداشته می‌شود.`}
                            </span>
                            {cat.productCount > 0 && (
                              <select
                                value={reassignCatName}
                                onChange={(e) => setReassignCatName(e.target.value)}
                                className="min-h-[44px] w-full sm:max-w-xs px-3 rounded-xl bg-surface-container border border-outline text-pearl"
                              >
                                {otherCategoryNames.map((name) => (
                                  <option key={name} value={name}>
                                    انتقال به: {name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setDeletingCatId(null);
                                setReassignCatName('');
                              }}
                              className="min-h-[44px] px-3.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm"
                            >
                              دسته حذف نشود
                            </button>
                            <button
                              type="button"
                              disabled={
                                busyId === `cat-del-${cat.id}` ||
                                (cat.productCount > 0 && !reassignCatName)
                              }
                              onClick={() => void handleDeleteCategory(cat)}
                              className="min-h-[44px] px-3.5 rounded-xl bg-error text-white font-label text-label-sm disabled:opacity-50"
                              aria-busy={busyId === `cat-del-${cat.id}`}
                            >
                              {busyId === `cat-del-${cat.id}` ? 'در حال حذف دسته…' : 'حذف دسته‌بندی'}
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
  );
}
