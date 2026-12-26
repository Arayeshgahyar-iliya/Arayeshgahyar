import { AccountSectionIcon } from './AccountIcon';
import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { toFaDigits } from '../../data/mockData';
import type { NeighborhoodItem, UserAddressItem } from '../../lib/api';
import { IranProvinceCityFields } from '../IranProvinceCityFields';
import { SearchableSelect } from '../SearchableSelect';

export interface AccountAddressesSectionProps {
  neighborhoods: NeighborhoodItem[];
  addresses: UserAddressItem[];
  savingAction: boolean;
  busyAddressId: string | null;
  editingAddressId: string | null;
  setEditingAddressId: Dispatch<SetStateAction<string | null>>;
  addrTitle: string;
  setAddrTitle: Dispatch<SetStateAction<string>>;
  addrRecipient: string;
  setAddrRecipient: Dispatch<SetStateAction<string>>;
  addrPhone: string;
  setAddrPhone: Dispatch<SetStateAction<string>>;
  addrNeighborhood: string;
  setAddrNeighborhood: Dispatch<SetStateAction<string>>;
  addrProvince: string;
  setAddrProvince: Dispatch<SetStateAction<string>>;
  addrCity: string;
  setAddrCity: Dispatch<SetStateAction<string>>;
  addrLegacyProvince: string;
  addrLegacyCity: string;
  onEditAddress: (addr: UserAddressItem) => void;
  addrFull: string;
  setAddrFull: Dispatch<SetStateAction<string>>;
  addrPostalCode: string;
  setAddrPostalCode: Dispatch<SetStateAction<string>>;
  addrDefault: boolean;
  setAddrDefault: Dispatch<SetStateAction<boolean>>;
  resetAddressForm: () => void;
  handleSaveAddress: (e: FormEvent) => Promise<void>;
  handleDeleteAddress: (id: string) => Promise<void>;
}

export function AccountAddressesSection({
  neighborhoods,
  addresses,
  savingAction,
  busyAddressId,
  editingAddressId,
  setEditingAddressId,
  addrTitle,
  setAddrTitle,
  addrRecipient,
  setAddrRecipient,
  addrPhone,
  setAddrPhone,
  addrNeighborhood,
  setAddrNeighborhood,
  addrProvince,
  setAddrProvince,
  addrCity,
  setAddrCity,
  addrLegacyProvince,
  addrLegacyCity,
  onEditAddress,
  addrFull,
  setAddrFull,
  addrPostalCode,
  setAddrPostalCode,
  addrDefault,
  setAddrDefault,
  resetAddressForm,
  handleSaveAddress,
  handleDeleteAddress,
}: AccountAddressesSectionProps) {
  return (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form
              onSubmit={handleSaveAddress}
              className="lg:col-span-5 bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="ay-account-heading"><AccountSectionIcon name="pin" />
                  {editingAddressId ? 'ویرایش نشانی' : 'افزودن نشانی جدید'}
                </h2>
                {editingAddressId && (
                  <button
                    type="button"
                    onClick={resetAddressForm}
                    className="font-label text-label-sm text-primary hover:underline"
                  >
                    انصراف از ویرایش
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor="addr-title" className="font-label text-label-sm text-on-surface">
                    عنوان نشانی
                  </label>
                  <input
                    id="addr-title"
                    type="text"
                    required
                    value={addrTitle}
                    onChange={(e) => setAddrTitle(e.target.value)}
                    placeholder="منزل یا محل کار"
                    className="min-h-[44px] px-3 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="addr-nh" className="font-label text-label-sm text-on-surface">
                    محله (شیراز)
                  </label>
                  <SearchableSelect
                    id="addr-nh"
                    ariaLabel="محله شیراز"
                    value={addrNeighborhood}
                    onChange={setAddrNeighborhood}
                    placeholder="محله را انتخاب کنید"
                    searchPlaceholder="جست‌وجوی محله…"
                    options={neighborhoods
                      .filter((n) => n.isActive !== false)
                      .map((nh) => ({
                        value: nh.name,
                        label: nh.cityType === 'nearby_city' ? `${nh.name} (شهر جدید)` : nh.name,
                      }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor="addr-rec" className="font-label text-label-sm text-on-surface">
                    نام تحویل‌گیرنده
                  </label>
                  <input
                    id="addr-rec" name="name" autoComplete="shipping name"
                    type="text"
                    required
                    minLength={2}
                    value={addrRecipient}
                    onChange={(e) => setAddrRecipient(e.target.value)}
                    onInput={(e) => setAddrRecipient((e.target as HTMLInputElement).value)}
                    className="min-h-[44px] px-3 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="addr-phone" className="font-label text-label-sm text-on-surface">
                    موبایل هماهنگی
                  </label>
                  <input
                    id="addr-phone" name="tel" autoComplete="shipping tel" inputMode="tel"
                    type="tel"
                    required
                    dir="ltr"
                    value={addrPhone}
                    onChange={(e) => setAddrPhone(e.target.value)}
                    onInput={(e) => setAddrPhone((e.target as HTMLInputElement).value)}
                    placeholder="09171234567"
                    className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums"
                  />
                </div>
              </div>
              <IranProvinceCityFields
                idPrefix="addr"
                province={addrProvince}
                city={addrCity}
                onProvinceChange={setAddrProvince}
                onCityChange={setAddrCity}
                legacyProvince={addrLegacyProvince}
                legacyCity={addrLegacyCity}
              />
              <p className="font-label text-label-sm text-on-surface-variant">روی نام یا نشانی دقیق بزنید تا نشانی ذخیره‌شده مرورگرتان نام، موبایل، استان، شهر، نشانی و کد پستی را یکجا پر کند.</p>
              <div className="flex flex-col gap-1">
                <label htmlFor="addr-full" className="font-label text-label-sm text-on-surface">
                  نشانی دقیق
                </label>
                <textarea
                  id="addr-full" name="street-address" autoComplete="shipping street-address"
                  rows={2}
                  required
                  minLength={5}
                  value={addrFull}
                  onChange={(e) => setAddrFull(e.target.value)}
                  onInput={(e) => setAddrFull((e.target as HTMLTextAreaElement).value)}
                  placeholder="خیابان، کوچه، پلاک و واحد"
                  className="p-3 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="addr-postal" className="font-label text-label-sm text-on-surface">
                  کد پستی (اختیاری)
                </label>
                <input
                  id="addr-postal" name="postal-code" autoComplete="shipping postal-code" inputMode="numeric" maxLength={10} pattern="[0-9۰-۹٠-٩]{10}" title="کد پستی ۱۰ رقمی"
                  type="text"
                  dir="ltr"
                  value={addrPostalCode}
                  onChange={(e) => setAddrPostalCode(e.target.value)}
                  onInput={(e) => setAddrPostalCode((e.target as HTMLInputElement).value)}
                  className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums"
                />
              </div>
              <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={addrDefault}
                  onChange={(e) => setAddrDefault(e.target.checked)}
                  className="rounded border-outline bg-surface-container-low text-primary"
                />
                <span className="font-label text-label-sm text-pearl">تنظیم به‌عنوان نشانی پیش‌فرض</span>
              </label>
              <button
                type="submit"
                disabled={savingAction}
                className="btn-press min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
              >
                {savingAction
                  ? 'در حال ذخیره...'
                  : editingAddressId
                    ? 'ذخیره ویرایش نشانی'
                    : 'ثبت نشانی جدید'}
              </button>
            </form>

            <div className="lg:col-span-7 flex flex-col gap-3">
              {addresses.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
                  هنوز نشانی‌ای ذخیره نکرده‌اید. از فرم کنار صفحه نشانی خود را اضافه کنید تا در زمان ثبت سفارش فروشگاه سریع‌تر انتخاب شود.
                </div>
              ) : (
                addresses.map((addr) => (
                  <article
                    key={addr.id}
                    className={`bg-surface-container border rounded-2xl p-4 flex flex-col gap-2 ${
                      addr.is_default ? 'border-primary/60' : 'border-outline-variant'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="font-title text-title-md text-pearl">
                        {addr.title} · {addr.neighborhood}
                      </h3>
                      {addr.is_default === 1 && (
                        <span className="font-label text-label-sm text-primary">نشانی پیش‌فرض</span>
                      )}
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">{addr.full_address}</p>
                    <p className="font-label text-label-sm text-pearl tabular-nums">
                      گیرنده: {addr.recipient_name} · <span dir="ltr">{addr.phone}</span>
                      {addr.postal_code ? ` · کد پستی: ${toFaDigits(addr.postal_code)}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAddressId(addr.id);
                          setAddrTitle(addr.title);
                          setAddrRecipient(addr.recipient_name);
                          setAddrPhone(addr.phone);
                          setAddrNeighborhood(addr.neighborhood);
                          setAddrFull(addr.full_address);
                          setAddrPostalCode(addr.postal_code || '');
                          setAddrDefault(addr.is_default === 1);
                          onEditAddress(addr);
                        }}
                        className="min-h-[44px] px-3 rounded-lg bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                      >
                        ویرایش
                      </button>
                      <button
                        type="button"
                        disabled={busyAddressId === addr.id}
                        onClick={() => void handleDeleteAddress(addr.id)}
                        className="min-h-[44px] px-3 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-50"
                      >
                        حذف
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
  );
}
