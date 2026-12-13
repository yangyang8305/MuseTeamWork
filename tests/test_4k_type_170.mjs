import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v170.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1120 4K');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';

test('4K rules exist and are scoped to min-width:3840px only', () => {
  assert.ok(start >= 0, '#1120 css block exists');
  assert.match(block, /@media \(min-width:3840px\)\{/);
  assert.doesNotMatch(block, /min-width:(2560|1600)px|max-width:(767|390)px/);
  assert.ok(start > html.indexOf('/* #1116 2560'));
});
test('body type scales up at 4K (14px base to 16px)', () => {
  assert.match(html, /--fs-body:14px/);
  assert.match(block, /--fs-body:16px/);
  assert.match(block, /body\{font-size:var\(--fs-body\)\}/);
  assert.match(block, /--fs-sub:14\.5px;--fs-note:13px;--fs-panel:17px;--fs-page:22px/);
});
test('long text line width is capped at 78ch', () => {
  assert.match(block, /--text-measure:78ch/);
  assert.match(block, /\.body-text,\.board-narrative,\.template-card__body,\.group-msg-body,\.detail-block p\{max-width:var\(--text-measure\)\}/);
});
test('2560 content-column centering from v169 is preserved', () => {
  assert.match(html, /@media \(min-width:2560px\)\{\s*:root\{--wide-content-max:clamp\(1920px,80vw,2560px\)\}/);
  assert.match(html, /\.page,#alertbar\{max-width:var\(--wide-content-max\);margin-left:auto;margin-right:auto\}/);
  assert.doesNotMatch(block, /--wide-content-max|\.page,#alertbar/);
});
test('1600 layout base rules unchanged outside 4K block', () => {
  assert.ok(start >= 0);
  assert.match(html, /\.content\{padding:20px 24px 28px\}/);
  assert.match(html, /\.side-nav\{width:240px;flex-basis:240px/);
});
test('390 narrow rules unchanged outside 4K block', () => {
  assert.ok(start >= 0);
  assert.match(html, /@media \(max-width:767px\)\{\s*\.side-nav\{width:auto/);
  assert.doesNotMatch(block, /767px|390px/);
});
test('no new color values in the 4K block', () => {
  assert.ok(start >= 0);
  const cssOnly = block.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(cssOnly, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
});
test('refresh hint and back-to-top offsets unchanged', () => {
  assert.ok(start >= 0);
  assert.match(html, /\.refresh-hint\{position:fixed;right:16px;bottom:16px/);
  assert.match(html, /\.back-to-top\{position:fixed;right:16px;bottom:56px/);
  assert.doesNotMatch(block, /refresh-hint|back-to-top/);
});
