import {
  IRAN_PROVINCES,
  canonicalIranCity,
  canonicalIranProvince,
  iranCitiesForProvince,
} from '../../shared/iranAddress';

export interface IranProvinceCityFieldsProps {
  /** Unique prefix so several address forms can share one page. */
  idPrefix: string;
  province: string;
  city: string;
  onProvinceChange: (province: string) => void;
  onCityChange: (city: string) => void;
  required?: boolean;
  /** shipping (delivery) or billing; the two never mix in autofill. */
  section?: 'shipping' | 'billing';
  selectClassName?: string;
  labelClassName?: string;
  wrapperClassName?: string;
  /**
   * A legacy saved value that is not in the catalogue. It stays selectable
   * (labelled as the previous value) so editing an old address never
   * silently rewrites it; picking any catalogue value replaces it.
   */
  legacyProvince?: string;
  legacyCity?: string;
}

const DEFAULT_SELECT =
  'w-full min-h-[44px] px-3 bg-surface-container-low border border-outline rounded-xl text-on-surface focus:border-primary focus:outline-none';
const DEFAULT_LABEL = 'font-label text-label-sm text-on-surface';

/**
 * Province + dependent city dropdowns with real browser-autofill tokens.
 *
 * Why this exists: the old forms rendered decorative country/state/city
 * inputs with hard-coded default values that were never read on submit,
 * and the account form even had two `address-level2` fields (the Shiraz
 * neighbourhood select plus a city input), so the browser could not map
 * a saved address onto the form. Here both fields are controlled state,
 * the city list follows the province, and `onInput` mirrors `onChange`
 * so a browser autofill that only fires `input` still reaches React.
 */
export function IranProvinceCityFields({
  idPrefix,
  province,
  city,
  onProvinceChange,
  onCityChange,
  required = true,
  section = 'shipping',
  selectClassName = DEFAULT_SELECT,
  labelClassName = DEFAULT_LABEL,
  wrapperClassName = 'grid grid-cols-1 sm:grid-cols-2 gap-2',
  legacyProvince = '',
  legacyCity = '',
}: IranProvinceCityFieldsProps) {
  const canonicalProvince = canonicalIranProvince(province);
  const cities = iranCitiesForProvince(province);
  const canonicalCity = canonicalProvince ? canonicalIranCity(canonicalProvince, city) : null;
  const showLegacyProvince = Boolean(legacyProvince) && !canonicalProvince;
  const showLegacyCity = Boolean(legacyCity) && !canonicalCity;

  const handleProvince = (raw: string) => {
    const next = canonicalIranProvince(raw) ?? raw;
    onProvinceChange(next);
    // A city from another province can never stay selected.
    if (!canonicalIranCity(next, city)) onCityChange('');
  };
  const handleCity = (raw: string) => {
    onCityChange(canonicalIranCity(province, raw) ?? raw);
  };

  return (
    <div className={wrapperClassName}>
      <div className="flex flex-col gap-1 min-w-0">
        <label htmlFor={`${idPrefix}-state`} className={labelClassName}>
          استان
        </label>
        <select
          id={`${idPrefix}-state`}
          name="state"
          autoComplete={`${section} address-level1`}
          required={required}
          value={canonicalProvince ?? (showLegacyProvince ? legacyProvince : '')}
          onChange={(e) => handleProvince(e.target.value)}
          onInput={(e) => handleProvince((e.target as HTMLSelectElement).value)}
          className={selectClassName}
        >
          <option value="" disabled>
            استان را انتخاب کنید
          </option>
          {showLegacyProvince && (
            <option value={legacyProvince}>{legacyProvince} (مقدار قبلی)</option>
          )}
          {IRAN_PROVINCES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1 min-w-0">
        <label htmlFor={`${idPrefix}-city`} className={labelClassName}>
          شهر
        </label>
        <select
          id={`${idPrefix}-city`}
          name="city"
          autoComplete={`${section} address-level2`}
          required={required}
          disabled={!canonicalProvince && !showLegacyCity}
          value={canonicalCity ?? (showLegacyCity ? legacyCity : '')}
          onChange={(e) => handleCity(e.target.value)}
          onInput={(e) => handleCity((e.target as HTMLSelectElement).value)}
          className={`${selectClassName} disabled:opacity-50`}
        >
          <option value="" disabled>
            {canonicalProvince ? 'شهر را انتخاب کنید' : 'اول استان را انتخاب کنید'}
          </option>
          {showLegacyCity && <option value={legacyCity}>{legacyCity} (مقدار قبلی)</option>}
          {cities.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
