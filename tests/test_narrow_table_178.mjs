import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v178.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1151 诊断快照表');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const css = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('diag block exists, appended after #1147 block at end of stylesheet', () => {
  assert.ok(start >= 0, '#1151 css block exists');
  assert.ok(start > html.indexOf('/* #1147 告警历史表'));
  assert.ok(html.indexOf('</style>', start) > start);
});
test('narrow-only: whole block inside max-width:767px so 1600 untouched', () => {
  assert.match(css, /@media \(max-width:767px\)\{/);
  assert.doesNotMatch(css, /@media \(min-width/);
});
test('diag container scrolls horizontally instead of clipping', () => {
  assert.match(css, /#diag-list \.table-scroll\{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain\}/);
});
test('diag table sizes to content, no fixed equal-column squeeze', () => {
  assert.match(css, /#diag-list table\.data-table\{width:max-content;min-width:100%;max-width:none;table-layout:auto\}/);
});
test('cells un-clipped: no max-width:0, no ellipsis truncation, th % widths cancelled', () => {
  assert.match(css, /#diag-list table\.data-table th,#diag-list table\.data-table td\{width:auto;padding:8px 8px;font-size:12px;max-width:none;overflow:visible;text-overflow:clip;white-space:nowrap\}/);
});
test('scope is diag list only, no other selectors', () => {
  assert.ok(css.length > 0);
  const inner = css.replace(/@media[^{]+\{/, '').replace(/\}\s*$/, '');
  for (const sel of inner.split('}').map(s => s.split('{')[0].trim()).filter(Boolean))
    for (const part of sel.split(',')) assert.ok(part.trim().startsWith('#diag-list '), part);
});
test('does not touch #1143/#1147 alert blocks or audit block', () => {
  assert.doesNotMatch(css, /#alert-|#audit-list/);
  assert.match(html, /#alert-history-list \.table-scroll\{overflow-x:auto/);
  assert.match(html, /#audit-list \.table-scroll\{overflow-x:auto/);
});
test('no new color values and no token redefinition', () => {
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(css, /--[\w-]+\s*:/);
});
test('diag DOM/render hooks unchanged (5-col header)', () => {
  assert.match(html, /id="diag-list"/);
  assert.match(html, /<th>时间<\/th><th>成员<\/th><th>原任务号<\/th><th>trigger<\/th><th>新任务号<\/th>/);
});
test('no sticky/position hacks needed for diag table', () => {
  assert.doesNotMatch(css, /position:sticky|overflow-x:hidden|table-layout:fixed/);
});
