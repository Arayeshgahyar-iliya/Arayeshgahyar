import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveTheme } from '../src/lib/theme';

test('theme preference resolution', () => {
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('auto', true), 'dark');
  assert.equal(resolveTheme('auto', false), 'light');
});
