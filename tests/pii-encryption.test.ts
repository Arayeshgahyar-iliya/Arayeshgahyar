import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hashPassword, verifyPassword, passwordNeedsUpgrade } from '../api/src/auth';
import { encryptPii, decryptPii, piiFingerprint, userPiiColumns } from '../api/src/pii';
import type { Env } from '../api/src/types';

const env = { SESSION_PEPPER: 'test-session-pepper-32-chars-minimum-entropy' } as Env;

test('password: peppered one-way v2, legacy still verifies and upgrades', async () => {
  const pepper = env.SESSION_PEPPER;
  const v2 = await hashPassword('StrongPass!234', pepper);
  assert.match(v2, /^pbkdf2v2\$210000\$/);
  assert.ok(!v2.includes('StrongPass'));
  assert.equal(await verifyPassword('StrongPass!234', v2, pepper), true);
  assert.equal(await verifyPassword('wrong-password', v2, pepper), false);
  assert.equal(await verifyPassword('StrongPass!234', v2, 'other-pepper-other-pepper-other-pepper'), false);
  assert.equal(passwordNeedsUpgrade(v2), false);
  const legacy = await hashPassword('StrongPass!234');
  assert.match(legacy, /^pbkdf2\$/);
  assert.equal(await verifyPassword('StrongPass!234', legacy, pepper), true);
  assert.equal(passwordNeedsUpgrade(legacy), true);
  assert.notEqual(await hashPassword('StrongPass!234', pepper), v2); // random salt
});

test('pii: AES-GCM roundtrip, rotation decrypts old, fingerprint stable', async () => {
  const cipher = await encryptPii(env, 'alice@example.com');
  assert.ok(cipher?.startsWith('v1.'));
  assert.ok(!cipher!.includes('alice'));
  assert.equal(await decryptPii(env, cipher), 'alice@example.com');
  const rotated = { ...env, DATA_ENCRYPTION_KEY: 'new-data-key-new-data-key-new-data-key-1234',
    DATA_ENCRYPTION_KEY_PREVIOUS: env.SESSION_PEPPER } as Env;
  assert.equal(await decryptPii(rotated, cipher), 'alice@example.com');
  const fresh = await encryptPii(rotated, 'alice@example.com');
  assert.equal(await decryptPii(env, fresh), null);
  assert.equal(await piiFingerprint(env, 'email', ' Alice@Example.COM '),
    await piiFingerprint(env, 'email', 'alice@example.com'));
  assert.equal(await piiFingerprint(env, 'phone', '+989171234567'),
    await piiFingerprint(env, 'phone', '09171234567'));
  const cols = await userPiiColumns(env,
    { email: 'a@b.ir', phone: '09171234567', fullName: 'علی رضایی' });
  assert.ok(cols.emailEnc && cols.phoneEnc && cols.fullNameEnc && cols.emailFp && cols.phoneFp);
  assert.ok(!JSON.stringify(cols).includes('09171234567'));
});

test('address autocomplete standard tokens in site and mini-app forms', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  for (const token of ['shipping street-address', 'shipping postal-code',
    'shipping name', 'shipping tel'])
    assert.ok(read('src/components/account/AccountAddressesSection.tsx').includes(token), token);
  // Province/city tokens live in the shared dropdown component now.
  for (const token of ['address-level1', 'address-level2'])
    assert.ok(read('src/components/IranProvinceCityFields.tsx').includes(token), token);
  assert.match(read('src/pages/MiniAppPage.tsx'), /name="street-address"/);
  assert.match(read('src/pages/MiniAppPage.tsx'), /name="postal-code"/);
  assert.match(read('src/components/CartDrawer.tsx'), /name="street-address"/);
  assert.match(read('src/components/QuickOrderDialog.tsx'), /shipping street-address/);
  assert.match(read('src/components/CartDrawer.tsx'), /IranProvinceCityFields/);
  assert.doesNotMatch(read('src/pages/MiniAppPage.tsx'), /country-name/);
  assert.match(read('src/pages/LoginPage.tsx'), /name="username"/);
  assert.match(read('src/pages/ComplaintsPage.tsx'), /autoComplete="email"/);
  assert.match(read('docs/DATA_ENCRYPTION_FA.md'), /DATA_ENCRYPTION_KEY/);
  assert.match(read('migrations/0034_pii_encryption.sql'), /email_fp/);
});

test('auth page: Cloudflare-inspired centered card, exact Google label', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  assert.match(read('src/pages/LoginPage.tsx'), /ay-auth-card/);
  assert.match(read('src/pages/LoginPage.tsx'), /label="ورود با google"/);
  assert.match(read('src/components/GoogleSignInButton.tsx'), /label = 'ورود با google'/);
  assert.doesNotMatch(read('src/pages/LoginPage.tsx'), /ادامه دادن با Google|ثبت‌نام و ادامه/);
  assert.match(read('src/index.css'), /ay-auth-shell/);
  assert.match(read('src/pages/LoginPage.tsx'), /name="username"/);
});
