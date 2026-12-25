import React from 'react';
import { STORE_CATEGORIES } from '../../../data/mockData';

interface AdminAddProductModalProps {
  setAddProdOpen: React.Dispatch<React.SetStateAction<boolean>>;
  newProdName: string;
  setNewProdName: React.Dispatch<React.SetStateAction<string>>;
  newProdSku: string;
  setNewProdSku: React.Dispatch<React.SetStateAction<string>>;
  newProdPrice: string;
  setNewProdPrice: React.Dispatch<React.SetStateAction<string>>;
  newProdDiscountPrice: string;
  setNewProdDiscountPrice: React.Dispatch<React.SetStateAction<string>>;
  newProdStock: string;
  setNewProdStock: React.Dispatch<React.SetStateAction<string>>;
  newProdCat: string;
  setNewProdCat: React.Dispatch<React.SetStateAction<string>>;
  newProdSupplyType: 'partner' | 'warehouse';
  setNewProdSupplyType: React.Dispatch<React.SetStateAction<'partner' | 'warehouse'>>;
  newProdSeller: string;
  setNewProdSeller: React.Dispatch<React.SetStateAction<string>>;
  newProdCommission: string;
  setNewProdCommission: React.Dispatch<React.SetStateAction<string>>;
  salons: Record<string, unknown>[];
  handleCreateProduct: (e: React.FormEvent) => Promise<void>;
}

export function AdminAddProductModal({
  setAddProdOpen,
  newProdName,
  setNewProdName,
  newProdSku,
  setNewProdSku,
  newProdPrice,
  setNewProdPrice,
  newProdDiscountPrice,
  setNewProdDiscountPrice,
  newProdStock,
  setNewProdStock,
  newProdCat,
  setNewProdCat,
  newProdSupplyType,
  setNewProdSupplyType,
  newProdSeller,
  setNewProdSeller,
  newProdCommission,
  setNewProdCommission,
  salons,
  handleCreateProduct,
}: AdminAddProductModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleCreateProduct}
        className="w-full max-w-md bg-surface-container border border-outline rounded-xl p-4 sm:p-gutter-lg flex flex-col gap-3 max-h-[90dvh] overflow-y-auto"
      >
        <h2 className="font-title text-title-lg text-pearl">افزودن کالای جدید</h2>
        <input
          type="text"
          required
          minLength={2}
          maxLength={60}
          placeholder="نام کوتاه کالا (حداکثر ۶۰ نویسه)"
          value={newProdName}
          onChange={(e) => setNewProdName(e.target.value)}
          className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
        />
        <p className="font-body text-[11px] leading-5 text-on-surface-variant">نام کوتاه و روشن بنویسید تا در سایت و ربات خوانا بماند؛ جزئیات بیشتر در توضیحات.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="number"
            required
            min={10000}
            placeholder="قیمت اصلی (تومان)"
            value={newProdPrice}
            onChange={(e) => setNewProdPrice(e.target.value)}
            className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
          />
          <input
            type="number"
            min={0}
            placeholder="قیمت با تخفیف (اختیاری)"
            value={newProdDiscountPrice}
            onChange={(e) => setNewProdDiscountPrice(e.target.value)}
            className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
          />
          <input
            type="number"
            required
            min={0}
            placeholder="موجودی"
            value={newProdStock}
            onChange={(e) => setNewProdStock(e.target.value)}
            className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
          />
          <input
            type="text"
            placeholder="کد اختصاصی کالا (اختیاری)"
            value={newProdSku}
            onChange={(e) => setNewProdSku(e.target.value)}
            className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
          />
        </div>
        <select
          value={newProdCat}
          onChange={(e) => setNewProdCat(e.target.value)}
          className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
        >
          {STORE_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.shortLabel}
            </option>
          ))}
        </select>
        <select
          value={newProdSupplyType}
          onChange={(e) => setNewProdSupplyType(e.target.value as 'warehouse' | 'partner')}
          className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
        >
          <option value="warehouse">انبار مرکزی آرایشگاه‌یار (۰٪ کمیسیون)</option>
          <option value="partner">فروشنده همکار (دارای کمیسیون)</option>
        </select>
        {newProdSupplyType === 'partner' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={newProdSeller}
              onChange={(e) => setNewProdSeller(e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            >
              {salons.map((s) => (
                <option key={String(s.id)} value={String(s.id)}>
                  {String(s.name)}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              max={50}
              value={newProdCommission}
              onChange={(e) => setNewProdCommission(e.target.value)}
              placeholder="کمیسیون ٪"
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
            />
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setAddProdOpen(false)}
            className="min-h-[40px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
          >
            انصراف
          </button>
          <button
            type="submit"
            className="min-h-[40px] px-5 rounded-full bg-primary text-on-primary font-label text-label-sm"
          >
            ثبت کالا
          </button>
        </div>
      </form>
    </div>
  );
}
