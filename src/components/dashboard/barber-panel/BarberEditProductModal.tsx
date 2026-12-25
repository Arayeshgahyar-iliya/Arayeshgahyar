import React from 'react';
import { STORE_CATEGORIES } from '../../../data/mockData';
import { MediaUploader } from '../../MediaUploader';
import { ProductImageSettingsPanel } from '../../ProductImageEditor';
import { type EditableProductDraft } from './shared';

interface BarberEditProductModalProps {
  refreshBootstrap: () => Promise<void>;
  editProd: NonNullable<EditableProductDraft | null>;
  setEditProd: React.Dispatch<React.SetStateAction<EditableProductDraft | null>>;
  savingProduct: boolean;
  loadDashboard: () => Promise<void>;
  handleUpdateProduct: (e: React.FormEvent) => Promise<void>;
}

export function BarberEditProductModal({
  refreshBootstrap,
  editProd,
  setEditProd,
  savingProduct,
  loadDashboard,
  handleUpdateProduct,
}: BarberEditProductModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ویرایش کالا و تصاویر"
    >
      <form
        onSubmit={handleUpdateProduct}
        className="w-full max-w-lg bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-title text-title-lg text-pearl">ویرایش کالا و تصاویر</h3>
          <button
            type="button"
            onClick={() => setEditProd(null)}
            aria-label="بستن"
            className="w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <MediaUploader
          entityType="product_cover"
          entityId={editProd.id}
          label="تصویر اصلی کالا"
          currentUrl={editProd.coverUrl}
          onUploaded={(item) => {
            setEditProd((prev) => (prev ? { ...prev, coverUrl: item.url } : null));
            void loadDashboard();
          }}
          onDeleted={() => void loadDashboard()}
        />
        <ProductImageSettingsPanel productId={editProd.id} />
        <MediaUploader
          entityType="product_gallery"
          entityId={editProd.id}
          label="گالری تصاویر کالا"
          multiple
          onUploaded={() => void refreshBootstrap()}
          onDeleted={() => void refreshBootstrap()}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            required
            minLength={2}
            maxLength={60}
            value={editProd.name}
            onChange={(e) => setEditProd({ ...editProd, name: e.target.value })}
            placeholder="نام کوتاه کالا (حداکثر ۶۰ نویسه)"
            className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
          />
          <input
            type="text"
            value={editProd.sku}
            onChange={(e) => setEditProd({ ...editProd, sku: e.target.value })}
            placeholder="کد کالا"
            className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
          />
          <input
            type="number"
            required
            min={10000}
            value={editProd.price}
            onChange={(e) => setEditProd({ ...editProd, price: e.target.value })}
            placeholder="قیمت (تومان)"
            className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
          />
          <input
            type="number"
            min={0}
            value={editProd.discountPrice}
            onChange={(e) => setEditProd({ ...editProd, discountPrice: e.target.value })}
            placeholder="قیمت با تخفیف (اختیاری)"
            className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
          />
          <input
            type="number"
            required
            min={0}
            value={editProd.stockQty}
            onChange={(e) => setEditProd({ ...editProd, stockQty: e.target.value })}
            placeholder="موجودی"
            className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
          />
          <select
            value={editProd.category}
            onChange={(e) => setEditProd({ ...editProd, category: e.target.value })}
            className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
          >
            {STORE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.shortLabel}
              </option>
            ))}
          </select>
        </div>
        <textarea
          rows={2}
          value={editProd.description}
          onChange={(e) => setEditProd({ ...editProd, description: e.target.value })}
          className="p-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
        />
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={editProd.isActive}
            onChange={(e) => setEditProd({ ...editProd, isActive: e.target.checked })}
            className="accent-[#19e6e6]"
          />
          <span className="font-label text-label-sm text-pearl">کالا در فروشگاه فعال باشد</span>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setEditProd(null)}
            className="min-h-[44px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md"
          >
            بستن
          </button>
          <button
            type="submit"
            disabled={savingProduct}
            className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
          >
            {savingProduct ? 'در حال ذخیره...' : 'ذخیره تغییرات کالا'}
          </button>
        </div>
      </form>
    </div>
  );
}
