import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  IRAN_PROVINCES,
  canonicalIranCity,
  composeIranAddress,
  iranCitiesForProvince,
  isValidIranProvinceCity,
  isValidPostalCode,
  normalizePostalCode,
  parseIranProvinceCity,
} from '../shared/iranAddress';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('iran catalogue: 31 provinces, cities follow the province', () => {
  assert.equal(IRAN_PROVINCES.length, 31);
  assert.ok(iranCitiesForProvince('فارس').includes('شیراز'));
  assert.ok(iranCitiesForProvince('فارس').includes('صدرا'));
  assert.equal(isValidIranProvinceCity('فارس', 'شیراز'), true);
  assert.equal(isValidIranProvinceCity('فارس', 'مشهد'), false);
  assert.equal(isValidIranProvinceCity('استان الکی', 'شیراز'), false);
  assert.equal(isValidIranProvinceCity('فارس', 'شهر الکی'), false);
  // Forgiving input: Arabic letters, ZWNJ, استان prefix, English alias.
  assert.equal(isValidIranProvinceCity('استان فارس', 'شيراز'), true);
  assert.equal(isValidIranProvinceCity('fars', 'shiraz'), true);
  assert.equal(canonicalIranCity('خراسان رضوی', 'مشهد'), 'مشهد');
});

test('legacy free-text address still resolves province and city', () => {
  assert.deepEqual(parseIranProvinceCity('فارس، شیراز، معالی‌آباد، خیابان خلبانان'),
    { province: 'فارس', city: 'شیراز' });
  assert.deepEqual(parseIranProvinceCity('معالی‌آباد، کوچه ۵، پلاک ۱۲ — شیراز'),
    { province: 'فارس', city: 'شیراز' });
  assert.equal(parseIranProvinceCity('کوچه ۵ پلاک ۱۲'), null);
});

test('postal code: optional, exactly ten digits, Persian digits accepted', () => {
  assert.equal(normalizePostalCode('۷۱۴۳۶۱۲۳۴۵'), '7143612345');
  assert.equal(isValidPostalCode('7143612345'), true);
  assert.equal(isValidPostalCode(''), true);
  assert.equal(isValidPostalCode('12345'), false);
  assert.equal(isValidPostalCode('71436123456'), false);
});

test('composed address has province and city once, never a country', () => {
  const composed = composeIranAddress({
    province: 'فارس', city: 'شیراز',
    address: 'فارس، شیراز، معالی‌آباد، خیابان خلبانان', postalCode: '7143612345',
  });
  assert.equal(composed.split('شیراز').length - 1, 1);
  assert.match(composed, /کد پستی 7143612345/);
  assert.doesNotMatch(composed, /ایران/);
});

test('every address form: dropdowns, standard tokens, no country field', () => {
  const forms = [
    'src/components/account/AccountAddressesSection.tsx',
    'src/components/CartDrawer.tsx',
    'src/pages/StorePage.tsx',
    'src/pages/ProductDetailPage.tsx',
    'src/pages/MiniAppPage.tsx',
  ];
  for (const form of forms) {
    const src = read(form);
    assert.match(src, /IranProvinceCityFields/, form);
    assert.doesNotMatch(src, /country-name|name="country"|>کشور</, form);
    assert.match(src, /shipping name/, form);
    assert.match(src, /shipping tel/, form);
    if (!form.includes('AccountAddressesSection')) assert.match(src, /shipping email/, form);
    assert.match(src, /shipping street-address/, form);
    assert.match(src, /shipping postal-code/, form);
  }
  const fields = read('src/components/IranProvinceCityFields.tsx');
  assert.match(fields, /<select/);
  assert.match(fields, /address-level1/);
  assert.match(fields, /address-level2/);
  assert.match(fields, /iranCitiesForProvince/);
  // The old duplicate city token that broke browser autofill is gone.
  const account = read('src/components/account/AccountAddressesSection.tsx');
  assert.doesNotMatch(account, /name="address-level2"/);
  // Mini-app checkout is a real form, so the browser offers saved addresses.
  assert.match(read('src/pages/MiniAppPage.tsx'), /<form onSubmit=\{\(e\) => void checkout\(e\)\}/);
  // No invalid autocomplete token combinations remain anywhere.
  for (const form of forms) assert.doesNotMatch(read(form), /organization street-address/);
  assert.doesNotMatch(read('src/pages/PartnerRegisterPage.tsx'), /organization street-address/);
});

test('server re-validates province, city and postal code', () => {
  const api = read('api/src/routes/public.ts');
  assert.match(api, /invalid_province_city/);
  assert.match(api, /invalid_postal_code/);
  assert.match(api, /isUnchangedLegacy/);
  assert.match(api, /deliveryProvince/);
});

test('minimal site: one hero action, no fake slots, no repeated guides', () => {
  const home = read('src/pages/HomePage.tsx');
  assert.doesNotMatch(home, /۱۸:۳۰|۱۹:۱۵|۲۰:۰۰/);
  assert.doesNotMatch(home, /ثبت رایگان آرایشگاه من/);
  assert.doesNotMatch(read('src/pages/BookingPage.tsx'), /راهنما:/);
  assert.doesNotMatch(read('src/pages/SalonDetailPage.tsx'), /راهنما:/);
  const layout = read('src/components/Layout.tsx');
  assert.match(layout, /بستن اطلاعیه/);
  const defaults = read('src/context/AppContext.tsx');
  assert.match(defaults, /showQuickLaunchers: false/);
  assert.match(defaults, /showTestimonials: false/);
  assert.match(defaults, /heroEyebrow: ''/);
  const css = read('src/index.css');
  assert.match(css, /text-wrap: balance/);
  assert.match(css, /--text-label-md: 13px/);
});
