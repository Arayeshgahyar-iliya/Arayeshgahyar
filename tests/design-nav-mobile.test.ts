import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const layout = readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
const logo = readFileSync(new URL('../src/components/PlatformLogo.tsx', import.meta.url), 'utf8');
test('header nav: sliding indicator, pending feedback, active state', () => {
  assert.match(layout, /ay-nav-indicator/);
  assert.match(layout, /pendingNav/);
  assert.match(layout, /data-nav-active/);
  assert.match(layout, /aria-current/);
  assert.match(css, /\.ay-nav-indicator/);
  assert.match(css, /ay-page-enter/);
});
test('official Atomic Mail mark and articles icon', () => {
  assert.match(logo, /#0DF189/);
  assert.match(logo, /Five-pointed asterisk/);
  assert.doesNotMatch(logo, /<ellipse/);
  assert.match(layout, /ArticlesIcon/);
});
test('mobile: buttons complete, wrap, touch target, no page overflow', () => {
  assert.match(css, /Mobile completeness pass/);
  assert.match(css, /white-space: normal/);
  assert.match(css, /scroll-snap-type/);
  const layoutSrc = readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
  assert.match(layoutSrc, /name="cart" className="w-8 h-8"/);
});

test('login default, register link, password rules and consent', async () => {
  const { assessPassword } = await import('../src/lib/password');
  assert.equal(assessPassword('abc').valid, false);
  assert.equal(assessPassword('abc def1').valid, false);
  assert.equal(assessPassword('12345678').valid, false);
  // Longer than 6 characters is accepted even when weak, with guidance.
  const weak = assessPassword('abcdefg');
  assert.equal(weak.valid, true);
  assert.equal(weak.label, 'ضعیف');
  assert.ok(weak.tips.some((t) => !t.done));
  assert.match(weak.message, /قابل قبول است/);
  assert.equal(assessPassword('Strong1!pass').valid, true);
  const login = readFileSync(new URL('../src/pages/LoginPage.tsx', import.meta.url), 'utf8');
  // Default view is sign-in; no-account prompt goes to the register page.
  assert.match(login, /initialView = 'signin'/);
  assert.match(login, /ورود به حساب/);
  assert.match(login, /حساب ندارید؟/);
  assert.match(login, /pathname: '\/register'/);
  assert.match(login, /حساب دارید؟/);
  assert.doesNotMatch(login, /showRegisterFields/);
  assert.doesNotMatch(login, /ay-auth-tabs/);
  // Google strong-password suggestion via standard autocomplete.
  assert.match(login, /autoComplete="new-password"/);
  assert.match(login, /autoComplete="username"/);
  const strength = readFileSync(new URL('../src/components/PasswordStrength.tsx', import.meta.url), 'utf8');
  assert.match(strength, /رمز قوی/);
  // Short professional consent with terms + privacy links only.
  assert.match(login, /با ساخت حساب،/);
  assert.match(login, /شرایط استفاده/);
  assert.match(login, /حریم خصوصی/);
  assert.doesNotMatch(login, /قوانین پرداخت/);
  const auth = readFileSync(new URL('../api/src/routes/auth.ts', import.meta.url), 'utf8');
  assert.match(auth, /passwordProblem\(password, 6\)/);
  assert.match(auth, /کمتر از ۶ کاراکتر یا دارای فاصله/);
});
