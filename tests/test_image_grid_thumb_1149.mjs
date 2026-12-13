// Task #1077: output-library image-grid thumbnails unified to 3:2.
// Default path console/console.html; CONSOLE_HTML can point at the v159
// baseline, which must FAIL (fixed 150px height, no decoding, no
// broken-image handling, no narrow-screen grid guard).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML ||
  path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(htmlPath, 'utf8');
function rule(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ms = [...html.matchAll(new RegExp('(?<![\\w>#.-])' + esc + '\\{([^}]*)\\}', 'g'))];
  assert.ok(ms.length, sel + ' present');
  return ms[ms.length - 1][1];
}
const thumbRule = () => rule('.output-card img,.output-card video');

test('thumbnails share one unified 3:2 aspect ratio, no fixed height', () => {
  assert.match(thumbRule(), /aspect-ratio:3\/2/);
  assert.match(rule('.output-card__placeholder'), /aspect-ratio:3\/2/);
  assert.doesNotMatch(thumbRule(), /height:150px/);
  assert.doesNotMatch(rule('.output-card__placeholder'), /height:150px/);
});

test('object-fit cover crops instead of stretching, width fills column', () => {
  const r = thumbRule();
  assert.match(r, /width:100%/);
  assert.match(r, /height:auto/);
  assert.match(r, /object-fit:cover/);
  assert.doesNotMatch(r, /object-fit:(fill|contain|none|scale-down)/);
});

test('grid images load lazily and decode asynchronously', () => {
  assert.match(html,
    /f\.kind === 'image'[\s\S]{0,200}?<img src="\$\{f\.thumb \|\| url\}" alt="\$\{esc\(f\.name\)\}" loading="lazy" decoding="async"/);
});

test('pre-load placeholder colour uses existing --surface-2 token, no new hex', () => {
  assert.match(thumbRule(), /background:var\(--surface-2\)/);
  assert.match(rule('.output-card__placeholder'), /background:var\(--surface-2\)/);
  assert.match(rule('.output-card__placeholder'), /color:var\(--text-3\)/);
  for (const r of [thumbRule(), rule('.output-card__placeholder'),
                   rule('.output-grid'), rule('.output-card')]) {
    assert.doesNotMatch(r, /#[0-9a-fA-F]{3,8}\b/, 'no new colour value');
  }
});

test('broken image swaps to same-ratio placeholder, does not撑 layout', () => {
  assert.match(html, /decoding="async" onerror="outputThumbError\(this\)">/);
  assert.match(html, /function outputThumbError\(el\)\{[\s\S]*?d\.className = 'output-card__placeholder';[\s\S]*?d\.textContent = '图片加载失败';[\s\S]*?el\.replaceWith\(d\);/);
  // placeholder carries the same 3:2 ratio, so card/row height is unchanged
  assert.match(rule('.output-card__placeholder'), /aspect-ratio:3\/2/);
});

test('390px narrow screen: grid column cannot force horizontal overflow', () => {
  assert.match(rule('.output-grid'),
    /grid-template-columns:repeat\(auto-fill,minmax\(min\(220px,100%\),1fr\)\)/);
  assert.match(rule('.output-card'), /min-width:0/);
  assert.match(rule('.output-card'), /overflow:hidden/);
  assert.match(rule('.output-card__cap'), /overflow-wrap:anywhere/);
  assert.match(thumbRule(), /width:100%/);
});

test('grid structure retained: auto-fill columns, 16px gap, card surface', () => {
  assert.match(rule('.output-grid'), /display:grid/);
  assert.match(rule('.output-grid'), /gap:16px/);
  assert.match(rule('.output-card'), /background:var\(--surface-1\)/);
  assert.match(rule('.output-card'), /border-radius:var\(--radius-ctl\)/);
});

test('card click-to-preview wiring unchanged by the thumbnail change', () => {
  assert.match(html, /<div class="output-card" data-file="\$\{esc\(f\.path\)\}" data-name="\$\{esc\(f\.name\)\}"><img /);
  assert.match(html, /box\.querySelectorAll\('\.output-card'\)\.forEach\(el => el\.onclick = \(\) => \{[\s\S]*?preview\(el\.dataset\.file, el\.dataset\.name\);/);
});
