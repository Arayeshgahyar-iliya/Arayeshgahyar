import type { Dispatch, FormEvent, RefObject, SetStateAction } from 'react';
import { toFaDigits } from '../../../../data/mockData';
import type { AdminDashboardPayload } from '../../../../lib/api';
import type { GalleryImageFile } from './shared';

export interface StoreAddProductSectionProps {
  data: AdminDashboardPayload | null;
  loading: boolean;
  setKeywordsModalTarget: Dispatch<SetStateAction<'add' | 'edit' | null>>;
  newName: string;
  setNewName: Dispatch<SetStateAction<string>>;
  newCat: string;
  setNewCat: Dispatch<SetStateAction<string>>;
  newBrand: string;
  setNewBrand: Dispatch<SetStateAction<string>>;
  newDeliveryType: 'physical' | 'digital' | 'service';
  setNewDeliveryType: Dispatch<SetStateAction<'physical' | 'digital' | 'service'>>;
  newSupply: 'warehouse' | 'partner';
  setNewSupply: Dispatch<SetStateAction<'warehouse' | 'partner'>>;
  newSellerId: string;
  setNewSellerId: Dispatch<SetStateAction<string>>;
  newSku: string;
  setNewSku: Dispatch<SetStateAction<string>>;
  newPrice: string;
  setNewPrice: Dispatch<SetStateAction<string>>;
  newDiscountPrice: string;
  setNewDiscountPrice: Dispatch<SetStateAction<string>>;
  newStock: string;
  setNewStock: Dispatch<SetStateAction<string>>;
  newCommission: string;
  setNewCommission: Dispatch<SetStateAction<string>>;
  newDescription: string;
  setNewDescription: Dispatch<SetStateAction<string>>;
  newKeywords: string[];
  creatingProd: boolean;
  createProgressText: string;
  coverPreviewUrl: string;
  galleryFiles: GalleryImageFile[];
  coverDragging: boolean;
  setCoverDragging: Dispatch<SetStateAction<boolean>>;
  galleryDragging: boolean;
  setGalleryDragging: Dispatch<SetStateAction<boolean>>;
  coverInputRef: RefObject<HTMLInputElement | null>;
  galleryInputRef: RefObject<HTMLInputElement | null>;
  pickCoverFile: (files: FileList | null) => void;
  clearCoverFile: () => void;
  addGalleryFiles: (files: FileList | null) => void;
  removeGalleryFile: (id: string) => void;
  salons: Record<string, unknown>[];
  configuredCommissionRate: number;
  productCategories: string[];
  handleCreateProduct: (e: FormEvent) => Promise<void>;
}

function FieldHelp({ children }: { children: string }) {
  return <span className="font-body text-[11px] leading-5 text-on-surface-variant">{children}</span>;
}

export function StoreAddProductSection({
  data,
  loading,
  setKeywordsModalTarget,
  newName,
  setNewName,
  newCat,
  setNewCat,
  newBrand,
  setNewBrand,
  newDeliveryType,
  setNewDeliveryType,
  newSupply,
  setNewSupply,
  newSellerId,
  setNewSellerId,
  newSku,
  setNewSku,
  newPrice,
  setNewPrice,
  newDiscountPrice,
  setNewDiscountPrice,
  newStock,
  setNewStock,
  newCommission,
  setNewCommission,
  newDescription,
  setNewDescription,
  newKeywords,
  creatingProd,
  createProgressText,
  coverPreviewUrl,
  galleryFiles,
  coverDragging,
  setCoverDragging,
  galleryDragging,
  setGalleryDragging,
  coverInputRef,
  galleryInputRef,
  pickCoverFile,
  clearCoverFile,
  addGalleryFiles,
  removeGalleryFile,
  salons,
  configuredCommissionRate,
  productCategories,
  handleCreateProduct,
}: StoreAddProductSectionProps) {
  return (
            <form
              onSubmit={handleCreateProduct}
              className="bg-surface-container border border-outline-variant rounded-2xl p-5 flex flex-col gap-5"
            >
              <div className="flex items-start justify-between flex-wrap gap-2">
                <div>
                  <h2 className="font-title text-title-lg text-pearl">ثبت سریع و یک‌مرحله‌ای محصول جدید</h2>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    اطلاعات محصول و تصاویر آن را همین‌جا در یک مرحله وارد کنید تا بلافاصله در فروشگاه منتشر شود.
                  </p>
                </div>
              </div>

              {/* Essential Fields + Cover Image */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="font-label text-label-sm text-on-surface">
                      نام محصول <span className="text-error">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="مثلاً روغن آرگان مراقبت ریش"
                      className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface focus:border-primary focus:outline-none"
                    />
                    <FieldHelp>نام کامل و دقیق محصول را بنویسید؛ همین نام در سایت و ربات تلگرام به مشتری نمایش داده می‌شود.</FieldHelp>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className="font-label text-label-sm text-on-surface-variant">برند محصول</label>
                      <input
                        type="text"
                        maxLength={80}
                        value={newBrand}
                        onChange={(e) => setNewBrand(e.target.value)}
                        placeholder="مثلاً آردن، سینره یا نام برند خارجی"
                        className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface focus:border-primary focus:outline-none"
                      />
                      <FieldHelp>برند در جستجوی سایت و ربات استفاده می‌شود؛ اگر محصول برند مشخصی ندارد خالی بگذارید.</FieldHelp>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="font-label text-label-sm text-on-surface-variant">نوع محصول</label>
                      <select
                        value={newDeliveryType}
                        onChange={(e) => setNewDeliveryType(e.target.value as 'physical' | 'digital' | 'service')}
                        className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface focus:border-primary focus:outline-none"
                      >
                        <option value="physical">کالای فیزیکی (ارسال با پست)</option>
                        <option value="digital">محصول دیجیتال (تحویل فایل)</option>
                        <option value="service">خدمت (بدون ارسال کالا)</option>
                      </select>
                      <FieldHelp>نوع محصول مشخص می‌کند مشتری آدرس پستی بدهد یا محصول به‌صورت دیجیتال/خدمتی تحویل شود.</FieldHelp>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className="font-label text-label-sm text-on-surface">
                        دسته‌بندی <span className="text-error">*</span>
                      </label>
                      <select
                        value={newCat}
                        onChange={(e) => setNewCat(e.target.value)}
                        className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface focus:border-primary focus:outline-none"
                      >
                        {productCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <FieldHelp>دسته‌ای را انتخاب کنید که مشتری در آن دنبال این محصول می‌گردد.</FieldHelp>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="font-label text-label-sm text-on-surface">
                        موجودی اولیه (عدد) <span className="text-error">*</span>
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        value={newStock}
                        onChange={(e) => setNewStock(e.target.value)}
                        placeholder="۱۰"
                        className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                      <FieldHelp>تعداد موجود فعلی انبار؛ با هر سفارش پرداخت‌شده خودکار کم می‌شود و صفر یعنی ناموجود.</FieldHelp>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className="font-label text-label-sm text-on-surface">
                        قیمت فروش (تومان) <span className="text-error">*</span>
                      </label>
                      <input
                        type="number"
                        required
                        min={10000}
                        value={newPrice}
                        onChange={(e) => setNewPrice(e.target.value)}
                        placeholder="مثلاً ۲۵۰۰۰۰"
                        className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                      <FieldHelp>قیمت نهایی فروش به تومان، بدون هزینه ارسال؛ حداقل ۱۰٬۰۰۰ تومان.</FieldHelp>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="font-label text-label-sm text-on-surface-variant">
                        قیمت با تخفیف (اختیاری)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newDiscountPrice}
                        onChange={(e) => setNewDiscountPrice(e.target.value)}
                        placeholder="کمتر از قیمت اصلی"
                        className="min-h-[44px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                      <FieldHelp>فقط اگر جشنواره یا تخفیف واقعی دارید پر کنید؛ درصد تخفیف خودکار محاسبه و نمایش داده می‌شود.</FieldHelp>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-label text-label-sm text-on-surface-variant">
                      توضیحات محصول (اختیاری)
                    </label>
                    <textarea
                      rows={3}
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      placeholder="ویژگی‌های اصلی، حجم، برند و نحوه مصرف محصول..."
                      className="p-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <FieldHelp>حجم یا وزن، کاربرد، نحوه مصرف و نکته‌های مهم را بنویسید تا مشتری بدون سؤال تصمیم بگیرد.</FieldHelp>
                  </div>

                  {/* Dedicated search keywords launcher */}
                  <div className="rounded-xl bg-surface-container-low border border-primary/35 p-3.5 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-label text-label-sm text-pearl flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-primary text-title-sm" aria-hidden="true">
                            manage_search
                          </span>
                          <span>کلمات کلیدی و حالت‌های مختلف جستجو</span>
                        </span>
                        <span className="font-body text-[12px] text-on-surface-variant">
                          نام‌های جایگزین، غلط‌های رایج و مدل‌های انگلیسی را وارد کنید تا مشتری سریع‌تر پیدایش کند.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setKeywordsModalTarget('add')}
                        className="min-h-[38px] px-4 rounded-xl bg-primary/15 border border-primary/45 text-primary font-label text-label-sm inline-flex items-center gap-1.5 shrink-0 hover:bg-primary/25"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          open_in_new
                        </span>
                        <span>
                          {newKeywords.length > 0
                            ? `ویرایش عبارت‌ها (${toFaDigits(newKeywords.length)})`
                            : 'باز کردن صفحه کلمات جستجو'}
                        </span>
                      </button>
                    </div>
                    {newKeywords.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {newKeywords.slice(0, 10).map((kw) => (
                          <span
                            key={kw}
                            className="px-2.5 py-1 rounded-lg bg-surface-container border border-outline-variant text-pearl font-body text-[11px]"
                          >
                            {kw}
                          </span>
                        ))}
                        {newKeywords.length > 10 && (
                          <span className="px-2.5 py-1 rounded-lg bg-surface-container border border-outline-variant text-on-surface-variant font-body text-[11px]">
                            + {toFaDigits(newKeywords.length - 10)} مورد دیگر
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Cover Image Dropzone */}
                <div className="lg:col-span-5 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-label text-label-sm text-on-surface">
                      تصویر اصلی محصول
                    </label>
                    <span className="font-body text-[11px] text-on-surface-variant">
                      حداکثر ۵ مگابایت
                    </span>
                  </div>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => pickCoverFile(e.target.files)}
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setCoverDragging(true);
                    }}
                    onDragLeave={() => setCoverDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setCoverDragging(false);
                      pickCoverFile(e.dataTransfer.files);
                    }}
                    className={`flex-1 min-h-[220px] rounded-2xl border-2 border-dashed p-4 flex flex-col items-center justify-center gap-3 transition-colors ${
                      coverDragging
                        ? 'border-primary bg-primary/10'
                        : 'border-outline bg-surface-container-low hover:border-primary/60'
                    }`}
                  >
                    {coverPreviewUrl ? (
                      <div className="w-full flex flex-col items-center gap-3">
                        <div className="w-full max-w-[240px] aspect-square rounded-xl overflow-hidden border border-outline bg-surface-container">
                          <img
                            src={coverPreviewUrl}
                            alt={newName.trim() ? `عکس اصلی ${newName.trim()}` : 'عکس اصلی محصول'}
                            width={800}
                            height={800}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => coverInputRef.current?.click()}
                            className="min-h-[36px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                          >
                            تعویض تصویر
                          </button>
                          <button
                            type="button"
                            onClick={clearCoverFile}
                            className="min-h-[36px] px-3.5 rounded-xl bg-error/10 border border-error/40 text-error font-label text-label-sm"
                          >
                            حذف
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="w-12 h-12 rounded-2xl bg-surface-container border border-outline flex items-center justify-center text-primary">
                          <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                            add_photo_alternate
                          </span>
                        </div>
                        <div className="text-center">
                          <p className="font-body text-body-sm text-pearl">اینجا جای عکس اصلی محصول است</p>
                          <p className="font-body text-[12px] leading-5 text-on-surface-variant mt-0.5">
                            این عکس در فهرست فروشگاه و ربات دیده می‌شود. عکس مربعی و واضح با پس‌زمینه ساده بهترین است؛
                            فرمت JPG، PNG یا WebP و حداکثر ۵ مگابایت. بکشید و رها کنید یا از دستگاه انتخاب کنید.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => coverInputRef.current?.click()}
                          className="min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5"
                        >
                          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                            upload
                          </span>
                          <span>انتخاب تصویر اصلی</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Optional Gallery + Supply / SKU */}
              <div className="pt-4 border-t border-outline-variant flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="font-label text-label-sm text-on-surface-variant">
                      منبع تأمین کالا
                    </label>
                    <select
                      value={newSupply}
                      onChange={(e) => {
                        const val = e.target.value as 'warehouse' | 'partner';
                        setNewSupply(val);
                        setNewCommission(val === 'partner' ? String(configuredCommissionRate) : '0');
                      }}
                      className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                    >
                      <option value="warehouse">انبار مرکزی آرایشگاه‌یار (کمیسیون صفر)</option>
                      <option value="partner">
                        عرضه‌شده توسط سالن همکار (کمیسیون خودکار {toFaDigits(configuredCommissionRate)}٪)
                      </option>
                    </select>
                  </div>

                  {newSupply === 'partner' && (
                    <>
                      <div className="flex flex-col gap-1.5">
                        <label className="font-label text-label-sm text-on-surface-variant">
                          سالن فروشنده
                        </label>
                        <select
                          required
                          value={newSellerId}
                          onChange={(e) => setNewSellerId(e.target.value)}
                          className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                        >
                          {salons.map((s) => (
                            <option key={String(s.id)} value={String(s.id)}>
                              {String(s.name)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="font-label text-label-sm text-on-surface-variant">
                            درصد کمیسیون پلتفرم
                          </label>
                          <button
                            type="button"
                            onClick={() => setNewCommission(String(configuredCommissionRate))}
                            className="font-label text-[11px] text-primary hover:underline"
                          >
                            اعمال نرخ تنظیمات ({toFaDigits(configuredCommissionRate)}٪)
                          </button>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={newCommission}
                          onChange={(e) => setNewCommission(e.target.value)}
                          className="min-h-[42px] px-3.5 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface tabular-nums"
                        />
                        <span className="font-body text-[11px] text-on-surface-variant">
                          به‌طور خودکار از نرخ کمیسیون پیش‌فرض تنظیمات شما خوانده شده است.
                        </span>
                      </div>
                    </>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-label text-label-sm text-on-surface-variant">
                        کد کالا (تولید خودکار)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (data?.nextProductSku && newSku !== data.nextProductSku) {
                            setNewSku(data.nextProductSku);
                          } else {
                            setNewSku(`AY-${Math.floor(1000 + Math.random() * 9000)}`);
                          }
                        }}
                        className="font-label text-[11px] text-primary hover:underline"
                      >
                        تولید کد جدید
                      </button>
                    </div>
                    <input
                      type="text"
                      dir="ltr"
                      value={newSku}
                      onChange={(e) => setNewSku(e.target.value)}
                      placeholder={data?.nextProductSku || 'AY-1001'}
                      className="min-h-[42px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-xl text-on-surface font-mono"
                    />
                    <span className="font-body text-[11px] text-on-surface-variant">
                      اگر خالی بگذارید، سرور به‌صورت خودکار کد یکتا می‌سازد.
                    </span>
                  </div>
                </div>

                {/* Gallery Dropzone */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="font-label text-label-sm text-on-surface-variant">
                      تصاویر گالری بیشتر (اختیاری · حداکثر ۶ تصویر)
                    </label>
                    <button
                      type="button"
                      disabled={galleryFiles.length >= 6}
                      onClick={() => galleryInputRef.current?.click()}
                      className="min-h-[34px] px-3 rounded-lg bg-surface-container-low border border-outline-variant text-primary font-label text-label-sm hover:border-primary disabled:opacity-40"
                    >
                      افزودن عکس به گالری ({toFaDigits(galleryFiles.length)} از ۶)
                    </button>
                  </div>
                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="hidden"
                    onChange={(e) => addGalleryFiles(e.target.files)}
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setGalleryDragging(true);
                    }}
                    onDragLeave={() => setGalleryDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setGalleryDragging(false);
                      addGalleryFiles(e.dataTransfer.files);
                    }}
                    className={`rounded-xl border border-dashed p-3 transition-colors ${
                      galleryDragging
                        ? 'border-primary bg-primary/10'
                        : 'border-outline-variant bg-surface-container-low'
                    }`}
                  >
                    {galleryFiles.length === 0 ? (
                      <div className="flex flex-col gap-2.5">
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5" aria-hidden="true">
                          {['نمای روبه‌رو', 'نمای پشت', 'بسته‌بندی', 'جزئیات و بافت', 'حجم و اندازه', 'نحوه استفاده'].map(
                            (label) => (
                              <div
                                key={label}
                                className="aspect-square rounded-xl border border-dashed border-outline-variant bg-surface-container flex flex-col items-center justify-center gap-1 p-1 text-center"
                              >
                                <span className="material-symbols-outlined text-on-surface-variant" aria-hidden="true">
                                  add_photo_alternate
                                </span>
                                <span className="font-body text-[10px] leading-4 text-on-surface-variant">{label}</span>
                              </div>
                            )
                          )}
                        </div>
                        <p className="text-center font-body text-body-sm text-on-surface-variant">
                          این قاب‌ها جای عکس‌های گالری محصول‌اند؛ هر عکس را اینجا بکشید و رها کنید یا از دکمه بالا انتخاب کنید.
                          فرمت JPG، PNG یا WebP، هر عکس حداکثر ۵ مگابایت.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                        {galleryFiles.map((item) => (
                          <div
                            key={item.id}
                            className="relative rounded-xl overflow-hidden border border-outline bg-surface-container aspect-square group"
                          >
                            <img
                              src={item.previewUrl}
                              alt={newName.trim() ? `عکس گالری ${newName.trim()}` : 'عکس گالری محصول'}
                              width={800}
                              height={800}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => removeGalleryFile(item.id)}
                              aria-label="حذف تصویر"
                              className="absolute top-1 left-1 w-11 h-11 rounded-lg bg-surface/90 border border-error/50 text-error flex items-center justify-center"
                            >
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                close
                              </span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between flex-wrap gap-3 pt-2">
                <span className="font-body text-body-sm text-on-surface-variant">
                  {createProgressText || 'تمام اطلاعات و تصاویر انتخاب‌شده به‌صورت یکجا ذخیره می‌شوند.'}
                </span>
                <button
                  type="submit"
                  disabled={creatingProd}
                  className="min-h-[46px] px-7 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-2 disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    {creatingProd ? 'hourglass_top' : 'check_circle'}
                  </span>
                  <span>
                    {creatingProd ? createProgressText || 'در حال ذخیره...' : 'ذخیره و انتشار محصول'}
                  </span>
                </button>
              </div>
            </form>
  );
}
