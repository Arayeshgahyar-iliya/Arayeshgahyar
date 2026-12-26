import React, { useEffect, useRef, useState } from 'react';
import { StatusAlert } from './StatusAlert';
import { ConfirmDialog } from './ConfirmDialog';
import { apiFetch, apiUploadFormData } from '../lib/api';

export type MediaEntityType =
  | 'salon_logo'
  | 'salon_cover'
  | 'salon_gallery'
  | 'barber_avatar'
  | 'product_cover'
  | 'product_gallery'
  | 'service_image'
  | 'user_avatar';

export interface MediaAssetItem {
  id: string;
  url: string;
  entityType: string;
  entityId: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  altText: string;
  sortOrder: number;
  createdAt: string;
}

interface MediaUploaderProps {
  entityType: MediaEntityType;
  entityId: string;
  label: string;
  helperText?: string;
  multiple?: boolean;
  currentUrl?: string;
  onUploaded?: (item: MediaAssetItem, allItems: MediaAssetItem[]) => void;
  onDeleted?: (deletedId: string, remaining: MediaAssetItem[]) => void;
}

export function MediaUploader({
  entityType,
  entityId,
  label,
  helperText,
  multiple = false,
  currentUrl,
  onUploaded,
  onDeleted,
}: MediaUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<MediaAssetItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const isAvatar = entityType === 'user_avatar' || entityType === 'barber_avatar';

  async function refreshList() {
    if (!entityId) return;
    setLoadingList(true);
    try {
      const res = await apiFetch<{ items: MediaAssetItem[] }>(`/api/v1/media/entity/${entityType}/${entityId}`);
      setItems(res.items || []);
    } catch {
      // Keep quiet on initial empty state
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    refreshList();
  }, [entityType, entityId]);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0 || !entityId) return;
    setErrorMsg('');
    setStatusMsg('');
    setUploading(true);

    const fileArray = multiple ? Array.from(files).slice(0, 6) : [files[0]];
    const uploadedList: MediaAssetItem[] = [];

    try {
      for (let i = 0; i < fileArray.length; i++) {
        const file = fileArray[i];
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          throw new Error(`فایل «${file.name}» مجاز نیست. فقط JPG، PNG و WebP پذیرفته می‌شوند.`);
        }
        const maxBytes = isAvatar ? 2 * 1024 * 1024 : 5 * 1024 * 1024;
        if (file.size > maxBytes) {
          throw new Error(`حجم فایل «${file.name}» بیشتر از ${isAvatar ? '۲' : '۵'} مگابایت است.`);
        }

        const fd = new FormData();
        fd.append('file', file);
        fd.append('entityType', entityType);
        fd.append('entityId', entityId);
        fd.append('altText', label);
        fd.append('sortOrder', String(items.length + i));

        const uploaded = await apiUploadFormData<MediaAssetItem>('/api/v1/media/upload', fd);
        uploadedList.push(uploaded);
      }

      const fresh = await apiFetch<{ items: MediaAssetItem[] }>(`/api/v1/media/entity/${entityType}/${entityId}`);
      const nextItems = fresh.items || uploadedList;
      setItems(nextItems);
      setStatusMsg(uploadedList.length > 1 ? 'تصاویر با موفقیت بارگذاری شدند.' : 'تصویر با موفقیت بارگذاری شد.');
      if (uploadedList[0] && onUploaded) {
        onUploaded(uploadedList[0], nextItems);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در بارگذاری تصویر');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function handleDelete(mediaId: string) {
    if (deleting) return;
    setDeleting(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiFetch(`/api/v1/media/${mediaId}`, { method: 'DELETE' });
      const remaining = items.filter((item) => item.id !== mediaId);
      setItems(remaining);
      setStatusMsg('تصویر حذف شد.');
      if (onDeleted) onDeleted(mediaId, remaining);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف تصویر انجام نشد.');
    } finally { setDeleting(false); setDeleteTarget(null); }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    setItems(copy);
    try {
      await apiFetch('/api/v1/media/reorder', {
        method: 'PATCH',
        body: JSON.stringify({
          entityType,
          entityId,
          orderedIds: copy.map((i) => i.id),
        }),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در تغییر ترتیب تصاویر');
      refreshList();
    }
  }

  const singlePreviewUrl = !multiple ? items[0]?.url || currentUrl : '';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[#F2F7F8]">{label}</span>
        <span className="text-xs text-[#9EB0B8]">{helperText ?? (isAvatar ? 'عکس واقعی JPG، PNG یا WebP • حداکثر ۲ مگابایت • فراداده مکان حذف می‌شود' : 'فرمت‌های مجاز: JPG، PNG، WebP • حداکثر ۵ مگابایت')}</span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`rounded-2xl border border-dashed p-3 sm:p-4 transition-colors ${
          dragging
            ? 'border-[#19D6D2] bg-[#19D6D2]/10'
            : 'border-outline bg-[#0D1B22] hover:border-[#19D6D2]/60'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple={multiple}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />

        <div className="flex flex-col sm:flex-row items-center gap-4">
          {!multiple && singlePreviewUrl ? (
            <div className="w-20 h-20 rounded-xl overflow-hidden border border-outline shrink-0 bg-[#142832]">
              <img src={singlePreviewUrl} alt={label} width={320} height={320} loading="lazy" decoding="async" className="w-full h-full object-cover" />
            </div>
          ) : (
            <div className="w-12 h-12 rounded-xl bg-[#142832] border border-outline flex items-center justify-center shrink-0 text-[#19D6D2]">
              <span className="material-symbols-outlined">add_photo_alternate</span>
            </div>
          )}

          <div className="flex-1 min-w-0 text-center sm:text-right">
            <p className="text-sm text-[#F2F7F8]">
              {uploading ? 'در حال آپلود و بررسی تصویر…' : 'فایل را اینجا بکشید و رها کنید یا از دستگاه انتخاب کنید'}
            </p>
            <p className="text-xs text-[#9EB0B8] mt-1">
              {multiple ? 'امکان بارگذاری چند تصویر و تغییر ترتیب نمایش وجود دارد.' : 'با بارگذاری جدید، تصویر قبلی جایگزین می‌شود.'}
            </p>
          </div>

          <button
            type="button"
            aria-busy={uploading}
            disabled={uploading || !entityId}
            onClick={() => inputRef.current?.click()}
            className="min-h-[44px] w-full sm:w-auto px-4 rounded-xl bg-[#1e2a44] text-white border border-[#f4da88]/40 font-semibold text-sm inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
          >
            {uploading
              ? <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" aria-hidden="true" />
              : <span className="material-symbols-outlined text-[18px]" aria-hidden="true">upload</span>}
            <span>{uploading ? 'در حال آپلود…' : singlePreviewUrl ? 'تغییر تصویر' : 'انتخاب تصویر'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg('')} />
      )}
      {statusMsg && (
        <StatusAlert variant="success" message={statusMsg} onDismiss={() => setStatusMsg('')} />
      )}

      {loadingList && <p className="text-xs text-[#9EB0B8]">در حال بارگذاری فهرست تصاویر...</p>}

      {items.length > 0 && (
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="rounded-xl overflow-hidden border border-outline bg-[#142832] flex flex-col"
            >
              <div className="aspect-[4/3] bg-[#071116] overflow-hidden">
                <img src={item.url} alt={item.altText || label} width={item.width || 800} height={item.height || 600} loading="lazy" decoding="async" className="w-full h-full object-cover" />
              </div>
              <div className="p-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#9EB0B8]">
                <span className="tabular-nums">
                  {item.width}×{item.height}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {multiple && idx > 0 && (
                    <button
                      type="button"
                      onClick={() => handleMove(idx, -1)}
                      title="انتقال به جلو"
                      aria-label="انتقال تصویر به جلو"
                      className="min-w-[40px] min-h-[40px] rounded-lg bg-[#0D1B22] hover:text-[#19D6D2] flex items-center justify-center"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
                    </button>
                  )}
                  {multiple && idx < items.length - 1 && (
                    <button
                      type="button"
                      onClick={() => handleMove(idx, 1)}
                      title="انتقال به عقب"
                      aria-label="انتقال تصویر به عقب"
                      className="min-w-[40px] min-h-[40px] rounded-lg bg-[#0D1B22] hover:text-[#19D6D2] flex items-center justify-center"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item.id)}
                    title="حذف تصویر"
                    aria-label="حذف تصویر"
                    className="min-w-[44px] min-h-[44px] rounded-lg bg-[#0D1B22] text-[#EF6A75] hover:bg-[#EF6A75]/15 flex items-center justify-center"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">delete</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {deleteTarget && (
        <ConfirmDialog
          title={isAvatar ? 'حذف عکس پروفایل؟' : 'حذف این تصویر؟'}
          body={isAvatar ? 'عکس پروفایل شما حذف می‌شود و دیگر نمایش داده نمی‌شود. بعداً می‌توانید عکس تازه بگذارید.' : 'این تصویر حذف می‌شود و دیگر در سایت نمایش داده نمی‌شود.'}
          confirmLabel="بله، حذف شود"
          cancelLabel="نه، بماند"
          busy={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleDelete(deleteTarget)}
        />
      )}
    </div>
  );
}

export default MediaUploader;
