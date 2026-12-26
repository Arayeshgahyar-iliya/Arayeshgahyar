import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveTheme } from '../src/lib/theme';
import {
  DEFAULT_THEME_COLORS,
  contrastRatio,
  mergeThemeColors,
  normalizeHexColor,
  readableOn,
  themeColorVars,
} from '../src/lib/themeColors';
import {
  DEFAULT_THEME_COLORS as SERVER_DEFAULT_THEME_COLORS,
  validateThemeColorsInput,
} from '../api/src/security';

test('theme preference resolution', () => {
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('auto', true), 'dark');
  assert.equal(resolveTheme('auto', false), 'light');
});

test('default light theme is blue-grey with readable brand colors', () => {
  const light = DEFAULT_THEME_COLORS.light;
  assert.equal(light.background, '#dfe9f3');
  assert.ok(contrastRatio(light.text, light.background) >= 4.5);
  assert.ok(contrastRatio(light.text, light.card) >= 4.5);
  assert.ok(contrastRatio(light.primary, light.card) >= 4.5);
  assert.ok(contrastRatio(light.secondary, light.card) >= 4.5);
  assert.equal(readableOn(light.button), '#ffffff');
  // Dark defaults keep the current cyan/gold identity.
  assert.equal(DEFAULT_THEME_COLORS.dark.primary, '#19e6e6');
  assert.equal(DEFAULT_THEME_COLORS.dark.background, '#06090e');
  // Deep navy replaces the turquoise buttons only, not the background.
  assert.equal(DEFAULT_THEME_COLORS.dark.button, '#1e2a44');
  assert.equal(DEFAULT_THEME_COLORS.light.button, '#005a8f');
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.ok(css.includes('--ay-button: #1e2a44'));
  assert.ok(css.includes('linear-gradient(135deg, #1e2a44, #162038)'));
  const migration = readFileSync(new URL('../migrations/0039_deep_navy_buttons.sql', import.meta.url), 'utf8');
  assert.ok(migration.includes("'$.themeColors.dark.button', '#1e2a44'"));
  assert.deepEqual(SERVER_DEFAULT_THEME_COLORS, DEFAULT_THEME_COLORS);
});

test('theme color vars map owner colors onto site tokens', () => {
  const vars = themeColorVars({
    primary: '#0055aa',
    secondary: '#8a6408',
    background: '#e8eef5',
    card: '#ffffff',
    text: '#102030',
    button: '#007a8a',
  });
  assert.equal(vars['--color-surface'], '#e8eef5');
  assert.equal(vars['--color-surface-container'], '#ffffff');
  assert.equal(vars['--color-on-surface'], '#102030');
  assert.equal(vars['--ay-button'], '#007a8a');
  // Brand colors used as small text are darkened until AA on page + card
  // (saved #8a6408 gold was only 4.37:1 on the blue-grey background).
  for (const key of ['--color-primary', '--color-gold-verified', '--color-on-surface-variant']) {
    assert.ok(contrastRatio(vars[key], vars['--color-surface']) >= 4.5, key);
    assert.ok(contrastRatio(vars[key], vars['--color-surface-container']) >= 4.5, key);
    assert.ok(contrastRatio(vars[key], vars['--color-surface-container-low']) >= 4.5, key);
  }
});

test('mergeThemeColors fills defaults and drops invalid colors', () => {
  const merged = mergeThemeColors({
    light: { primary: '#ABC', button: 'red; background:url(x)' },
    dark: 'nope',
  });
  assert.equal(merged.light.primary, '#aabbcc');
  assert.equal(merged.light.button, DEFAULT_THEME_COLORS.light.button);
  assert.deepEqual(merged.dark, DEFAULT_THEME_COLORS.dark);
  assert.equal(normalizeHexColor('#12'), null);
  assert.equal(normalizeHexColor('0067a3'), null);
});

test('server validates theme colors strictly', () => {
  assert.equal(validateThemeColorsInput(undefined).ok, true);
  const good = validateThemeColorsInput({
    light: { primary: '#0055AA' },
    dark: { button: '#19e6e6' },
  });
  assert.equal(good.ok, true);
  if (good.ok) assert.equal(good.value.light.primary, '#0055aa');

  for (const bad of [
    { light: { primary: 'blue' } },
    { light: { primary: '#12345' } },
    { light: { primary: '#0067a3', evil: '#000000' } },
    { sepia: { primary: '#0067a3' } },
    // Unreadable: text nearly identical to background/card.
    { light: { text: '#eef4fa', background: '#dfe9f3', card: '#ffffff' } },
    // Brand color with almost no contrast on the card.
    { dark: { primary: '#101820' } },
  ]) {
    assert.equal(validateThemeColorsInput(bad).ok, false, JSON.stringify(bad));
  }
});

test('derived vars keep AA contrast for defaults and previously saved colors', () => {
  const sets = [
    DEFAULT_THEME_COLORS.light,
    DEFAULT_THEME_COLORS.dark,
    // Colors saved in production before the contrast fix.
    { primary: '#0067a3', secondary: '#8a6408', background: '#dfe9f3', card: '#ffffff', text: '#12263a', button: '#0067a3' },
  ];
  for (const colors of sets) {
    const vars = themeColorVars(colors);
    for (const key of ['--color-primary', '--color-secondary', '--color-on-surface-variant']) {
      for (const bg of ['--color-surface', '--color-surface-container', '--color-surface-container-low', '--color-surface-container-high']) {
        assert.ok(contrastRatio(vars[key], vars[bg]) >= 4.5, `${key} on ${bg}: ${vars[key]} / ${vars[bg]}`);
      }
    }
  }
});

test('owner glow settings are validated and clamped', async () => {
  const { normalizeAppearanceInput } = await import('../api/src/security');
  const good = normalizeAppearanceInput({ glowColor: '#AABBCC', glowIntensity: 250, glowSize: 5000, showAmbientGlow: false });
  assert.equal(good.glowColor, '#aabbcc');
  assert.equal(good.glowIntensity, 100);
  assert.equal(good.glowSize, 900);
  assert.equal(good.showAmbientGlow, false);
  const bad = normalizeAppearanceInput({ glowColor: 'red;evil', glowIntensity: 'x', glowSize: 1 });
  assert.equal(bad.glowColor, '#f0d680');
  assert.equal(bad.glowSize, 240);
});

test('owner manages the top announcement bar colour end to end', () => {
  const manager = readFileSync(new URL('../src/components/SiteAppearanceManager.tsx', import.meta.url), 'utf8');
  const layout = readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
  const security = readFileSync(new URL('../api/src/security.ts', import.meta.url), 'utf8');
  assert.ok(manager.includes('رنگ بند بالای سایت'));
  assert.ok(manager.includes("updateAppearance('announcementBarColor'"));
  assert.ok(layout.includes('appearance.announcementBarColor'));
  assert.ok(security.includes('announcementBarColor'));
  assert.ok(manager.includes('طلایی شامپایی') && manager.includes('فیروزه‌ای سایت') && manager.includes('آبی یاقوتی'));
  assert.ok(layout.includes('linear-gradient(90deg, color-mix'));
});

test('champagne gold button keeps the former light gradient', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.ok(css.includes('--cta-booking-from: #f4da88'));
  assert.ok(css.includes('--cta-booking-to: #ce9c32'));
  assert.ok(css.includes('--cta-booking-shadow: rgba(229, 193, 88, 0.28)'));
  const flatOverride = css.slice(css.indexOf('/* Champagne-gold booking buttons'));
  assert.ok(flatOverride.includes('background-image: linear-gradient(135deg, var(--cta-booking-from), var(--cta-booking-to))'));
  assert.ok(flatOverride.includes('box-shadow: 0 8px 24px var(--cta-booking-shadow)'));
  assert.ok(!flatOverride.slice(0, flatOverride.indexOf('.btn-cta-emerald')).includes('background-image: none'));
});
