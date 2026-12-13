import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v176.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1143 告警表操作列');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const css = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('alert ops block exists, appended after #1140 block at end of stylesheet', () => {
  assert.ok(start >= 0, '#1143 css block exists');
  assert.ok(start > html.indexOf('/* #1140 待审卡片代码块'));
  assert.ok(html.indexOf('</style>', start) > start);
});

test('narrow-only: whole block is inside max-width:767px so 1600 is untouched', () => {
  assert.match(css, /@media \(max-width:767px\)\{/);
  assert.doesNotMatch(css, /@media \(min-width/);
});

test('alert container scrolls horizontally instead of clipping (overflow-x:auto)', () => {
  assert.match(css, /#alert-active \.table-scroll\{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain\}/);
});

test('alert table sizes to content, no fixed equal-column squeeze', () => {
  assert.match(css, /#alert-active table\.data-table\.data-table--alerts\{width:max-content;min-width:100%;max-width:none;table-layout:auto\}/);
});

test('cells are un-clipped: no max-width:0, no ellipsis truncation', () => {
  assert.match(css, /th,#alert-active table\.data-table\.data-table--alerts td\{padding:8px 8px;font-size:12px;max-width:none;overflow:visible;text-overflow:clip;white-space:nowrap\}/);
});

test('operation column (9th) is sticky at the right edge with opaque token background', () => {
  assert.match(css, /th:nth-child\(9\),#alert-active table\.data-table\.data-table--alerts td:nth-child\(9\)\{position:sticky;right:0;z-index:1;background:var\(--surface-1\);border-left:1px solid var\(--border-soft\);text-align:center\}/);
  assert.match(css, /th:nth-child\(9\)\{background:var\(--surface-2\)\}/);
});

test('clear button never wraps or shrinks inside the sticky column', () => {
  assert.match(css, /td:nth-child\(9\) \.btn\{white-space:nowrap\}/);
});

test('scope is the active-alert table only, no other page selectors', () => {
  assert.ok(css.length > 0);
  const inner = css.replace(/@media[^{]+\{/, '').replace(/\}\s*$/, '');
  for (const sel of inner.split('}').map(s => s.split('{')[0].trim()).filter(Boolean)) {
    for (const part of sel.split(',')) assert.ok(part.trim().startsWith('#alert-active '), part);
  }
});

test('no new color values and no token redefinition', () => {
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(css, /--[\w-]+\s*:/);
});

test('alert DOM/render hooks unchanged (active box and clear button)', () => {
  assert.match(html, /id="alert-active"/);
  assert.match(html, /data-alert-clear=/);
  assert.match(html, /<th>操作<\/th>/);
});
