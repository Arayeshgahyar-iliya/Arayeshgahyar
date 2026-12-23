import React, { useEffect, useMemo, useState } from 'react';
import { toFaDigits } from '../../../data/mockData';
import {
  matchesProductSearch,
  parseKeywordList,
  suggestSearchKeywords,
} from '../../../lib/search';

interface ProductKeywordsModalProps {
  open: boolean;
  productName: string;
  productCategory?: string;
  productSku?: string;
  value: string[];
  onClose: () => void;
  onSave: (keywords: string[]) => void;
}

const MAX_KEYWORDS = 40;

export function ProductKeywordsModal({
  open,
  productName,
  productCategory,
  productSku,
  value,
  onClose,
  onSave,
}: ProductKeywordsModalProps) {
  const [draft, setDraft] = useState<string[]>(value);
  const [singleInput, setSingleInput] = useState('');
  const [batchInput, setBatchInput] = useState('');
  const [showBatch, setShowBatch] = useState(false);
  const [testQuery, setTestQuery] = useState('');

  useEffect(() => {
    if (open) {
      setDraft(value);
      setSingleInput('');
      setBatchInput('');
      setShowBatch(false);
      setTestQuery('');
    }
  }, [open, value]);

  const suggestions = useMemo(() => {
    const raw = suggestSearchKeywords(productName, productCategory);
    const existingSet = new Set(draft.map((k) => k.trim().toLowerCase()));
    return raw.filter((s) => !existingSet.has(s.trim().toLowerCase())).slice(0, 14);
  }, [productName, productCategory, draft]);

  const testMatches = useMemo(() => {
    if (!testQuery.trim()) return null;
    return matchesProductSearch(testQuery, [
      productName,
      productCategory,
      productSku,
      draft.join(' '),
    ]);
  }, [testQuery, productName, productCategory, productSku, draft]);

  if (!open) return null;

  const mergeTerms = (incoming: string[]) => {
    if (incoming.length === 0) return;
    setDraft((prev) => parseKeywordList([...prev, ...incoming]).slice(0, MAX_KEYWORDS));
  };

  const handleAddSingle = () => {
    const parts = parseKeywordList(singleInput);
    if (parts.length > 0) {
      mergeTerms(parts);
      setSingleInput('');
    }
  };

  const handleAddBatch = () => {
    const parts = parseKeywordList(batchInput);
    if (parts.length > 0) {
      mergeTerms(parts);
      setBatchInput('');
      setShowBatch(false);
    }
  };

  const handleRemove = (target: string) => {
    setDraft((prev) => prev.filter((item) => item !== target));
  };

  const handleSave = () => {
    onSave(parseKeywordList(draft).slice(0, MAX_KEYWORDS));
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="keywords-modal-title"
      className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-surface-container border border-outline shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-surface-container/95 backdrop-blur border-b border-outline-variant px-5 py-4 flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3
              id="keywords-modal-title"
              className="font-title text-title-lg text-pearl flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-primary" aria-hidden="true">
                manage_search
              </span>
              <span>حالت‌های جستجو و کلمات کلیدی محصول</span>
            </h3>
            <p className="font-body text-body-sm text-on-surface-variant">
              تمام اسم‌ها، مدل‌های انگلیسی، غلط‌های رایج و واژه‌هایی که خریدار ممکن است جستجو کند را اینجا بنویسید.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره"
            className="w-11 h-11 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-pearl hover:border-primary flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-4">
          {/* Active product preview */}
          <div className="rounded-xl bg-surface-container-low border border-outline-variant px-3.5 py-2.5 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-gold-verified text-title-sm shrink-0" aria-hidden="true">
                inventory_2
              </span>
              <span className="font-label text-label-md text-pearl truncate">
                {productName.trim() || 'محصول جدید'}
              </span>
            </div>
            <span className="font-body text-[12px] text-on-surface-variant tabular-nums">
              {toFaDigits(draft.length)} از {toFaDigits(MAX_KEYWORDS)} عبارت ثبت‌شده
            </span>
          </div>

          {/* Single add input */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label className="font-label text-label-sm text-on-surface">
                افزودن عبارت یا نام جایگزین
              </label>
              <button
                type="button"
                onClick={() => setShowBatch((v) => !v)}
                className="font-label text-label-sm text-primary hover:underline"
              >
                {showBatch ? 'بستن افزودن دسته‌ای' : 'افزودن دسته‌ای چند خطی'}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={singleInput}
                onChange={(e) => setSingleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',' || e.key === '،') {
                    e.preventDefault();
                    handleAddSingle();
                  }
                }}
                placeholder="مثلاً ریش تراش، موزن، خط زن، برند یا مدل انگلیسی..."
                className="flex-1 min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
              />
              <button
                type="button"
                disabled={draft.length >= MAX_KEYWORDS || !singleInput.trim()}
                onClick={handleAddSingle}
                className="min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm shrink-0 disabled:opacity-50"
              >
                افزودن
              </button>
            </div>
            <p className="font-body text-[11px] text-on-surface-variant">
              نکته: سیستم خودکار نیم‌فاصله، حروف عربی و فارسی، و بزرگ/کوچک بودن حروف انگلیسی را یکسان می‌کند.
            </p>
          </div>

          {/* Batch paste box */}
          {showBatch && (
            <div className="rounded-xl bg-surface-container-low border border-primary/35 p-3.5 flex flex-col gap-2.5">
              <label className="font-label text-label-sm text-pearl">
                چند عبارت را یکجا بچسبانید (با کاما یا هر کدام در یک خط)
              </label>
              <textarea
                rows={4}
                value={batchInput}
                onChange={(e) => setBatchInput(e.target.value)}
                placeholder={'ریش تراش\nماشین اصلاح خط زن\nموزر حرفه‌ای'}
                className="p-3 bg-surface-container border border-outline rounded-xl text-on-surface font-body text-body-sm focus:border-primary focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBatch(false)}
                  className="min-h-[36px] px-3.5 rounded-xl border border-outline text-on-surface-variant font-label text-label-sm"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  disabled={!batchInput.trim()}
                  onClick={handleAddBatch}
                  className="min-h-[36px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
                >
                  افزودن همه
                </button>
              </div>
            </div>
          )}

          {/* Smart Suggestions */}
          {suggestions.length > 0 && draft.length < MAX_KEYWORDS && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-gold-verified">
                  پیشنهادهای هوشمند برای این محصول (برای افزودن کلیک کنید)
                </span>
                <button
                  type="button"
                  onClick={() => mergeTerms(suggestions)}
                  className="font-label text-[11px] text-primary hover:underline"
                >
                  افزودن همه پیشنهادها
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => mergeTerms([sug])}
                    className="min-h-[32px] px-3 rounded-lg bg-gold-verified/10 border border-gold-verified/35 text-gold-verified hover:bg-gold-verified/20 font-body text-[12px] inline-flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      add
                    </span>
                    <span>{sug}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Active Chips */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-on-surface">
                عبارت‌های فعال جستجو
              </span>
              {draft.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraft([])}
                  className="font-label text-[11px] text-error hover:underline"
                >
                  پاک کردن همه
                </button>
              )}
            </div>
            {draft.length === 0 ? (
              <div className="rounded-xl border border-dashed border-outline-variant p-4 text-center font-body text-body-sm text-on-surface-variant">
                هنوز هیچ عبارت اضافه‌ای ثبت نشده است. با افزودن نام‌های جایگزین، فروش و پیدا شدن محصول در جستجو خیلی راحت‌تر می‌شود.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5 rounded-xl bg-surface-container-low border border-outline-variant p-3 max-h-48 overflow-y-auto">
                {draft.map((term) => (
                  <span
                    key={term}
                    className="min-h-[32px] pl-1.5 pr-3 rounded-lg bg-primary/12 border border-primary/35 text-pearl font-body text-[12px] inline-flex items-center gap-1.5"
                  >
                    <span>{term}</span>
                    <button
                      type="button"
                      onClick={() => handleRemove(term)}
                      aria-label={`حذف ${term}`}
                      className="w-5 h-5 rounded-md hover:bg-error/20 text-on-surface-variant hover:text-error flex items-center justify-center"
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        close
                      </span>
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Live Search Tester */}
          <div className="rounded-xl bg-surface-container-low border border-outline-variant p-3.5 flex flex-col gap-2">
            <label className="font-label text-label-sm text-pearl flex items-center gap-1.5">
              <span className="material-symbols-outlined text-title-sm text-primary" aria-hidden="true">
                science
              </span>
              <span>آزمایش زنده جستجوی مشتری</span>
            </label>
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <input
                type="search"
                value={testQuery}
                onChange={(e) => setTestQuery(e.target.value)}
                placeholder="مثلاً یک عبارت که مشتری می‌نویسد را امتحان کنید..."
                className="flex-1 min-h-[40px] px-3 bg-surface-container border border-outline rounded-xl text-on-surface font-body text-body-sm focus:border-primary focus:outline-none"
              />
              {testMatches !== null && (
                <span
                  className={`min-h-[40px] px-3.5 rounded-xl font-label text-label-sm inline-flex items-center gap-1.5 shrink-0 ${
                    testMatches
                      ? 'ay-badge-success'
                      : 'ay-badge-error'
                  }`}
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    {testMatches ? 'check_circle' : 'cancel'}
                  </span>
                  <span>{testMatches ? 'پیدا می‌شود' : 'پیدا نمی‌شود'}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-surface-container/95 backdrop-blur border-t border-outline-variant px-5 py-3.5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
          >
            انصراف
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[42px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              check
            </span>
            <span>تأیید و اعمال ({toFaDigits(draft.length)})</span>
          </button>
        </div>
      </div>
    </div>
  );
}
