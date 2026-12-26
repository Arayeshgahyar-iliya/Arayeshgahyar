import { AccountSectionIcon } from './AccountIcon';
import { Link } from 'react-router-dom';
import { SafeImage } from '../SafeImage';
import { formatToman, toFaDigits } from '../../data/mockData';
import type { SavedSalonItem, SiteSettings } from '../../lib/api';
import { buildSalonDetailUrl } from '../../lib/routes';
import { resolveSiteLogo } from '../../lib/telegram';

export interface AccountSavedSectionProps {
  siteSettings: SiteSettings;
  savedSalons: SavedSalonItem[];
  favoriteProducts?: Array<{id:string;name:string;price:number}>;
  busySavedId: string | null;
  handleRemoveSavedSalon: (salonId: string) => Promise<void>;
}

export function AccountSavedSection({
  siteSettings,
  savedSalons,
  favoriteProducts = [],
  busySavedId,
  handleRemoveSavedSalon,
}: AccountSavedSectionProps) {
  return (
          <section className="flex flex-col gap-3">
            {favoriteProducts.length > 0 && (
              <div className="grid gap-2">
                <h3 className="ay-account-heading"><AccountSectionIcon name="heart" />محصولات علاقه‌مند</h3>
                {favoriteProducts.map((p) => (
                  <Link key={p.id} to={`/product/${p.id}`} className="min-h-[52px] rounded-2xl border border-outline-variant bg-surface-container px-4 flex items-center justify-between gap-3">
                    <span className="font-label text-label-md text-pearl break-words">{p.name}</span>
                    <b className="text-primary whitespace-nowrap">{formatToman(p.price)}</b>
                  </Link>
                ))}
              </div>
            )}
            {savedSalons.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center flex flex-col items-center gap-3">
                <p className="font-title text-title-md text-pearl">هنوز سالنی ذخیره نکرده‌اید</p>
                <Link
                  to="/salons"
                  className="btn-press min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  مرور آرایشگاه‌های شیراز
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {savedSalons.map((s) => (
                  <article
                    key={s.salon_id}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex items-center gap-3.5"
                  >
                    <SafeImage
                      src={s.logo_image_key || s.cover_image_key || resolveSiteLogo(siteSettings)}
                      alt={s.name}
                      className="w-16 h-16 rounded-xl object-cover border border-outline shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <h2 className="font-title text-title-md text-pearl truncate">{s.name}</h2>
                      <p className="font-body text-body-sm text-on-surface-variant tabular-nums">
                        {s.neighborhood} · امتیاز {toFaDigits(Number(s.rating || 4.8).toFixed(1).replace('.', '٫'))}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <Link
                          to={buildSalonDetailUrl(s.slug || s.salon_id)}
                          className="min-h-[44px] px-3 rounded-lg bg-primary text-on-primary font-label text-label-sm inline-flex items-center"
                        >
                          مشاهده سالن
                        </Link>
                        <button
                          type="button"
                          disabled={busySavedId === s.salon_id}
                          onClick={() => void handleRemoveSavedSalon(s.salon_id)}
                          className="min-h-[44px] px-3 rounded-lg bg-surface-container-low border border-error/40 text-error font-label text-label-sm disabled:opacity-50"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
  );
}
