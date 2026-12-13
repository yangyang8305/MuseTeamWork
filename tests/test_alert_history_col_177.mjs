import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v177.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1147 告警历史表');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const css = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('history block exists, appended after #1143 block at end of stylesheet', () => {
  assert.ok(start >= 0, '#1147 css block exists');
  assert.ok(start > html.indexOf('/* #1143 告警表操作列'));
  assert.ok(html.indexOf('</style>', start) > start);
});
test('narrow-only: whole block inside max-width:767px so 1600 untouched', () => {
  assert.match(css, /@media \(max-width:767px\)\{/);
  assert.doesNotMatch(css, /@media \(min-width/);
});
test('history container scrolls horizontally instead of clipping', () => {
  assert.match(css, /#alert-history-list \.table-scroll\{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain\}/);
});
test('history table sizes to content, no fixed equal-column squeeze', () => {
  assert.match(css, /#alert-history-list table\.data-table\.data-table--alerts\{width:max-content;min-width:100%;max-width:none;table-layout:auto\}/);
});
test('cells un-clipped: no max-width:0, no ellipsis truncation', () => {
  assert.match(css, /th,#alert-history-list table\.data-table\.data-table--alerts td\{padding:8px 8px;font-size:12px;max-width:none;overflow:visible;text-overflow:clip;white-space:nowrap\}/);
});
test('scope is history list only, no other selectors', () => {
  assert.ok(css.length > 0);
  const inner = css.replace(/@media[^{]+\{/, '').replace(/\}\s*$/, '');
  for (const sel of inner.split('}').map(s => s.split('{')[0].trim()).filter(Boolean))
    for (const part of sel.split(',')) assert.ok(part.trim().startsWith('#alert-history-list '), part);
});
test('does not touch #1143 active-alert block', () => {
  assert.doesNotMatch(css, /#alert-active/);
  assert.match(html, /#alert-active table\.data-table\.data-table--alerts th:nth-child\(9\)/);
});
test('no new color values and no token redefinition', () => {
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(css, /--[\w-]+\s*:/);
});
test('history DOM/render hooks unchanged (8-col header)', () => {
  assert.match(html, /id="alert-history-list"/);
  assert.match(html, /<th>类型<\/th><th>成员<\/th><th>级别<\/th><th>任务<\/th><th>次数<\/th><th>首次<\/th><th>最后<\/th><th>清除<\/th>/);
});
test('no sticky/position hacks needed for history table', () => {
  assert.doesNotMatch(css, /position:sticky|overflow-x:hidden|table-layout:fixed/);
});
