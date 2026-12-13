import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v169.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1116 2560 宽视口内容最大宽度与居中');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';

test('wide rules scoped to min-width:2560px only (1600/390 untouched)', () => {
  assert.ok(start >= 0, '#1116 css block exists');
  assert.match(block, /@media \(min-width:2560px\)\{/);
  assert.doesNotMatch(block, /max-width:(767|390|1600)px/);
  // the block is the last thing in the stylesheet, after the 390 rules
  assert.ok(start > html.indexOf('/* #1112 390 窄屏'));
});

test('content column capped by clamp(1920px,80vw,2560px) and centered', () => {
  assert.match(block, /:root\{--wide-content-max:clamp\(1920px,80vw,2560px\)\}/);
  assert.match(block, /\.page,#alertbar\{max-width:var\(--wide-content-max\);margin-left:auto;margin-right:auto\}/);
});

test('cap at 2560 viewport is 2048px, below the ~2272px usable width', () => {
  const m = block.match(/clamp\((\d+)px,(\d+)vw,(\d+)px\)/);
  assert.ok(m, 'clamp found');
  const [lo, vw, hi] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at2560 = Math.min(hi, Math.max(lo, 2560 * vw / 100));
  assert.equal(at2560, 2048);
  // usable width at 2560 = viewport - 240 sidebar - 48 content padding
  assert.ok(at2560 < 2560 - 240 - 48, 'cap actually engages at 2560');
  // margins on both sides of the content column are real留白, not a sliver
  assert.ok((2560 - 240 - 48 - at2560) / 2 >= 64);
});

test('3840 tier keeps the pre-existing 2560px ceiling (no shrink)', () => {
  const m = block.match(/clamp\((\d+)px,(\d+)vw,(\d+)px\)/);
  assert.ok(m);
  const [lo, vw, hi] = [Number(m[1]), Number(m[2]), Number(m[3])];
  assert.equal(hi, 2560);
  assert.equal(Math.min(hi, Math.max(lo, 3840 * vw / 100)), 2560);
  // pre-existing >=2000px rule is still present underneath
  assert.match(html, /@media \(min-width:2000px\)\{\s*\.page,#alertbar\{max-width:2560px;margin-left:auto;margin-right:auto\}/);
});

test('top bar background stays full width, inner inset aligns with content column', () => {
  assert.match(block, /\.top-bar\{padding-left:calc\(\(100% - var\(--wide-content-max\)\) \/ 2\);padding-right:calc\(\(100% - var\(--wide-content-max\)\) \/ 2\)\}/);
  // sidebar is not re-sized or centered by the wide block
  assert.doesNotMatch(block, /\.side-nav\{/);
  assert.match(html, /\.side-nav\{width:240px;flex-basis:240px/);
});

test('refresh hint and back-to-top align to content right edge, still stacked apart', () => {
  assert.match(block, /\.refresh-hint,\.back-to-top\{right:calc\(\(100vw - 240px - var\(--wide-content-max\)\) \/ 2 \+ 16px\)\}/);
  // base vertical offsets unchanged: hint bottom:16, chip bottom:56
  assert.match(html, /\.refresh-hint\{position:fixed;right:16px;bottom:16px/);
  assert.match(html, /\.back-to-top\{position:fixed;right:16px;bottom:56px/);
});

test('no new color values in the wide block', () => {
  assert.ok(start >= 0);
  const cssOnly = block.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(cssOnly, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
});

test('1600 and 390 base layout rules unchanged outside the wide block', () => {
  assert.ok(start >= 0);
  // desktop content padding and narrow shell rules still as in baseline
  assert.match(html, /\.content\{padding:20px 24px 28px\}/);
  assert.match(html, /@media \(max-width:767px\)\{\s*\.side-nav\{width:auto/);
  assert.match(html, /\.table-scroll table\.kv-table\{width:100%;max-width:100%;table-layout:fixed\}/);
});
