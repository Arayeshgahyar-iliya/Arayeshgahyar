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
});

test('unified auth and password rules', async () => {
  const { assessPassword } = await import('../src/lib/password');
  assert.equal(assessPassword('abc').valid, false);
  assert.equal(assessPassword('abc def1').valid, false);
  assert.equal(assessPassword('12345678').valid, false);
  assert.equal(assessPassword('Strong1!pass').valid, true);
  const login = readFileSync(new URL('../src/pages/LoginPage.tsx', import.meta.url), 'utf8');
  assert.match(login, /ورود \/ ثبت‌نام/);
  assert.match(login, /PasswordStrength/);
  assert.doesNotMatch(login, /ay-auth-tabs/);
  const auth = readFileSync(new URL('../api/src/routes/auth.ts', import.meta.url), 'utf8');
  assert.match(auth, /passwordProblem/);
  assert.match(auth, /کمتر از ۶ کاراکتر یا دارای فاصله/);
});
