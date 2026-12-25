import React from 'react';
import { toFaDigits } from '../../../data/mockData';
import { type NeighborhoodItem } from '../../../lib/api';
import { SalonMapPicker } from './shared';

interface AdminNeighborhoodsModalProps {
  setNeighborhoodsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  nhSaving: boolean;
  nhModalError: string | null;
  newNhName: string;
  setNewNhName: React.Dispatch<React.SetStateAction<string>>;
  newNhSortOrder: string;
  setNewNhSortOrder: React.Dispatch<React.SetStateAction<string>>;
  newNhLat: number;
  setNewNhLat: React.Dispatch<React.SetStateAction<number>>;
  newNhLng: number;
  setNewNhLng: React.Dispatch<React.SetStateAction<number>>;
  editingNhId: string | null;
  setEditingNhId: React.Dispatch<React.SetStateAction<string | null>>;
  editNhName: string;
  setEditNhName: React.Dispatch<React.SetStateAction<string>>;
  editNhSortOrder: string;
  setEditNhSortOrder: React.Dispatch<React.SetStateAction<string>>;
  editNhLat: number;
  setEditNhLat: React.Dispatch<React.SetStateAction<number>>;
  editNhLng: number;
  setEditNhLng: React.Dispatch<React.SetStateAction<number>>;
  confirmDeleteNhId: string | null;
  setConfirmDeleteNhId: React.Dispatch<React.SetStateAction<string | null>>;
  salons: Record<string, unknown>[];
  adminNeighborhoods: NeighborhoodItem[];
  handleCreateNeighborhood: (e: React.FormEvent) => Promise<void>;
  handleSaveNeighborhoodEdit: (id: string) => Promise<void>;
  handleToggleNeighborhoodActive: (nh: NeighborhoodItem) => Promise<void>;
  handleDeleteNeighborhood: (id: string) => Promise<void>;
}

export function AdminNeighborhoodsModal({
  setNeighborhoodsOpen,
  nhSaving,
  nhModalError,
  newNhName,
  setNewNhName,
  newNhSortOrder,
  setNewNhSortOrder,
  newNhLat,
  setNewNhLat,
  newNhLng,
  setNewNhLng,
  editingNhId,
  setEditingNhId,
  editNhName,
  setEditNhName,
  editNhSortOrder,
  setEditNhSortOrder,
  editNhLat,
  setEditNhLat,
  editNhLng,
  setEditNhLng,
  confirmDeleteNhId,
  setConfirmDeleteNhId,
  salons,
  adminNeighborhoods,
  handleCreateNeighborhood,
  handleSaveNeighborhoodEdit,
  handleToggleNeighborhoodActive,
  handleDeleteNeighborhood,
}: AdminNeighborhoodsModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="مدیریت محله‌های شیراز"
    >
      <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4 my-auto">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant">
          <div>
            <h2 className="font-title text-title-lg text-pearl">مدیریت محله‌های شیراز</h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              محله‌های جدید را با مختصات روی نقشه اضافه کنید تا در صفحه اصلی، جست‌وجو، فرم ثبت سالن و پنل‌ها نمایش داده شوند.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNeighborhoodsOpen(false)}
            aria-label="بستن پنجره"
            className="w-11 h-11 rounded-full bg-surface-container-low border border-outline text-secondary hover:text-primary flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {nhModalError && (
          <div className="p-3 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-sm">
            {nhModalError}
          </div>
        )}

        {/* Add New Neighborhood Form */}
        <form
          onSubmit={handleCreateNeighborhood}
          className="bg-surface-container-low border border-primary/35 rounded-xl p-4 flex flex-col gap-3"
        >
          <h3 className="font-title text-title-md text-pearl">افزودن محله جدید</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              required
              placeholder="نام محله (مثلاً قدوسی غربی، صدرا، عفیف‌آباد)"
              value={newNhName}
              onChange={(e) => setNewNhName(e.target.value)}
              className="sm:col-span-2 min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
            />
            <input
              type="number"
              min={0}
              max={9999}
              placeholder="ترتیب نمایش (مثلاً ۷۰)"
              value={newNhSortOrder}
              onChange={(e) => setNewNhSortOrder(e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
            />
          </div>

          <SalonMapPicker
            lat={newNhLat}
            lng={newNhLng}
            heightClass="h-48"
            onChange={({ lat, lng }) => {
              setNewNhLat(lat);
              setNewNhLng(lng);
            }}
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={nhSaving}
              className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
            >
              {nhSaving ? 'در حال ثبت...' : 'افزودن محله به شیراز'}
            </button>
          </div>
        </form>

        {/* Existing Neighborhoods List */}
        <div className="flex flex-col gap-2.5">
          <h3 className="font-title text-title-md text-pearl">
            محله‌های ثبت‌شده ({toFaDigits(adminNeighborhoods.length)})
          </h3>
          {adminNeighborhoods.map((nh) => {
            const isEditing = editingNhId === nh.id;
            const isConfirmDelete = confirmDeleteNhId === nh.id;
            const salonCount = salons.filter((s) => String(s.neighborhood) === nh.name).length;

            return (
              <article
                key={nh.id}
                className="bg-surface-container-low border border-outline-variant rounded-lg p-3.5 flex flex-col gap-3"
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-title text-title-md text-pearl">{nh.name}</span>
                      <span className="font-label text-label-sm text-primary tabular-nums">
                        · {toFaDigits(salonCount)} سالن
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                          nh.isActive
                            ? 'bg-primary/15 text-primary'
                            : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {nh.isActive ? 'فعال' : 'غیرفعال'}
                      </span>
                    </div>
                    <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                      مرکز محله: {toFaDigits(Number(nh.lat).toFixed(4))}°, {toFaDigits(Number(nh.lng).toFixed(4))}°
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={nhSaving}
                      onClick={() => void handleToggleNeighborhoodActive(nh)}
                      className="min-h-[34px] px-3 rounded-full bg-surface-container border border-outline-variant text-pearl font-label text-label-sm hover:border-primary"
                    >
                      {nh.isActive ? 'غیرفعال کردن' : 'فعال کردن'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditing) {
                          setEditingNhId(null);
                        } else {
                          setEditingNhId(nh.id);
                          setEditNhName(nh.name);
                          setEditNhSortOrder(String(nh.sortOrder ?? 100));
                          setEditNhLat(nh.lat);
                          setEditNhLng(nh.lng);
                        }
                      }}
                      className="min-h-[34px] px-3 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary"
                    >
                      {isEditing ? 'بستن' : 'ویرایش'}
                    </button>

                    {isConfirmDelete ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={nhSaving}
                          onClick={() => void handleDeleteNeighborhood(nh.id)}
                          className="min-h-[34px] px-3 rounded-full bg-error text-on-primary font-label text-label-sm"
                        >
                          تأیید حذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteNhId(null)}
                          className="min-h-[34px] px-3 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm"
                        >
                          لغو
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={nhSaving || salonCount > 0}
                        title={
                          salonCount > 0
                            ? 'ابتدا محله آرایشگاه‌های متصل را تغییر دهید'
                            : 'حذف محله'
                        }
                        onClick={() => setConfirmDeleteNhId(nh.id)}
                        className="min-h-[34px] px-3 rounded-full bg-surface-container border border-error/40 text-error font-label text-label-sm disabled:opacity-40"
                      >
                        حذف
                      </button>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <div className="flex flex-col gap-2.5 pt-2.5 border-t border-outline-variant">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={editNhName}
                        onChange={(e) => setEditNhName(e.target.value)}
                        placeholder="نام محله"
                        className="sm:col-span-2 min-h-[40px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                      />
                      <input
                        type="number"
                        value={editNhSortOrder}
                        onChange={(e) => setEditNhSortOrder(e.target.value)}
                        placeholder="ترتیب نمایش"
                        className="min-h-[40px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface tabular-nums"
                      />
                    </div>
                    <SalonMapPicker
                      lat={editNhLat}
                      lng={editNhLng}
                      heightClass="h-44"
                      onChange={({ lat, lng }) => {
                        setEditNhLat(lat);
                        setEditNhLng(lng);
                      }}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingNhId(null)}
                        className="min-h-[38px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm"
                      >
                        انصراف
                      </button>
                      <button
                        type="button"
                        disabled={nhSaving}
                        onClick={() => void handleSaveNeighborhoodEdit(nh.id)}
                        className="min-h-[38px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm"
                      >
                        ذخیره تغییرات محله
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
