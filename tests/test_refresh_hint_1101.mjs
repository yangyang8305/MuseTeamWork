import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v166.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1101 数据刷新轻提示');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const cssOnly = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('hint element exists once, polite live region, initially hidden', () => {
  assert.equal((html.match(/id="refresh-hint"/g) || []).length, 1);
  assert.match(html, /<div class="refresh-hint" id="refresh-hint" role="status" aria-live="polite" aria-hidden="true"><\/div>/);
});

test('fixed bottom-right badge, out of flow, no pointer capture, below overlays', () => {
  assert.match(block, /\.refresh-hint\{position:fixed;right:16px;bottom:16px;z-index:30;/);
  assert.match(block, /pointer-events:none/);
  assert.match(block, /max-width:calc\(100vw - 32px\)/);
});

test('show/hide only animates opacity/transform/visibility (no layout jump)', () => {
  assert.match(block, /\.refresh-hint\{[^}]*opacity:0;visibility:hidden;transform:translateY\(4px\)/);
  assert.match(block, /\.refresh-hint\.is-on\{opacity:1;visibility:visible;transform:none;/);
  for (const m of cssOnly.matchAll(/transition:([^;}]+)/g)) {
    if (m[1].trim() === 'none') continue;
    for (const part of m[1].split(','))
      assert.match(part.trim(), /^(opacity|transform|visibility)\b/, m[0]);
  }
});

test('only existing color tokens, motion token reused, no new color values', () => {
  assert.match(block, /background:var\(--surface-1\);color:var\(--text-2\);border:1px solid var\(--border\)/);
  assert.match(block, /transition:opacity var\(--motion-overlay\) var\(--motion-overlay-ease\)/);
  assert.doesNotMatch(cssOnly, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
});

test('prefers-reduced-motion cancels hint transition and offset', () => {
  assert.match(block, /@media \(prefers-reduced-motion:reduce\)\{\s*\.refresh-hint,\.refresh-hint\.is-on\{transition:none;transform:none\}\s*\}/);
});

test('first successful load is primed silently, later refresh shows timestamp', () => {
  assert.match(html, /let refreshHintPrimed = false;/);
  assert.match(html, /if \(!refreshHintPrimed\) \{ refreshHintPrimed = true; return; \}/);
  assert.match(html, /el\.textContent = '已更新 ' \+ fmtTimeAbs\(Date\.now\(\)\)\.slice\(11\);/);
  assert.match(html, /el\.classList\.add\('is-on'\);/);
});

test('hint auto-fades after 3s and repeated refresh resets the timer', () => {
  assert.match(html, /clearTimeout\(refreshHintTimer\);\s*refreshHintTimer = setTimeout\(hideRefreshHint, 3000\);/);
  assert.match(html, /function hideRefreshHint\(\)\{[\s\S]*?el\.classList\.remove\('is-on'\);/);
});

test('refresh success shows hint, failure hides it and never reports updated', () => {
  assert.match(html, /showRefreshHint\(\);\s*\} catch \(e\) \{ hideRefreshHint\(\);/);
  // the only place writing 已更新 is showRefreshHint, gated by the success path
  assert.equal((html.match(/已更新 ' \+/g) || []).length, 1);
});

test('10s auto-refresh cadence and data interface unchanged', () => {
  assert.match(html, /refresh\(\); setInterval\(refresh, 10000\);/);
  assert.match(html, /const r = await apiFetch\('\/api\/state'/);
  assert.doesNotMatch(block, /fetch|apiFetch/);
});
