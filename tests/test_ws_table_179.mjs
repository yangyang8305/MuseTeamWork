import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v179.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1155 清理计划与顶层目录表');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const css = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('ws block exists, appended after #1151 block at end of stylesheet', () => {
  assert.ok(start >= 0, '#1155 css block exists');
  assert.ok(start > html.indexOf('/* #1151 诊断快照表'));
  assert.ok(html.indexOf('</style>', start) > start);
});
test('narrow-only: whole block inside max-width:767px so 1600 untouched', () => {
  assert.ok(css.length > 0);
  assert.match(css, /@media \(max-width:767px\)\{/);
  assert.doesNotMatch(css, /@media \(min-width/);
});
test('both containers scroll horizontally instead of clipping', () => {
  assert.match(css, /#ws-cleanup-plan \.table-scroll,#ws-usage \.table-scroll\{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain\}/);
});
test('both tables size to content width with min-width:100%', () => {
  assert.match(css, /#ws-cleanup-plan table\.data-table,#ws-usage table\.data-table\{width:max-content;min-width:100%;max-width:none;table-layout:auto\}/);
});
test('cleanup cells un-clipped: no ellipsis truncation', () => {
  assert.match(css, /#ws-cleanup-plan table\.data-table th,#ws-cleanup-plan table\.data-table td/);
  assert.match(css, /max-width:none;overflow:visible;text-overflow:clip;white-space:nowrap/);
});
test('usage cells un-clipped: no ellipsis truncation', () => {
  assert.match(css, /#ws-usage table\.data-table th,#ws-usage table\.data-table td\{width:auto;padding:8px 8px;font-size:12px;/);
});
test('scope is the two ws tables only, no other selectors', () => {
  assert.ok(css.length > 0);
  const inner = css.replace(/@media[^{]+\{/, '').replace(/\}\s*$/, '');
  for (const sel of inner.split('}').map(s => s.split('{')[0].trim()).filter(Boolean))
    for (const part of sel.split(','))
      assert.ok(part.trim().startsWith('#ws-cleanup-plan ') || part.trim().startsWith('#ws-usage '), part);
});
test('does not touch #1151 diag block or other tables', () => {
  assert.ok(css.length > 0);
  assert.doesNotMatch(css, /#diag-list|#alert-|#audit-list/);
  assert.match(html, /#diag-list \.table-scroll\{overflow-x:auto/);
});
test('no new color values and no token redefinition', () => {
  assert.ok(css.length > 0);
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(css, /--[\w-]+\s*:/);
});
test('DOM/render hooks unchanged for both tables', () => {
  assert.match(html, /id="ws-cleanup-plan"/);
  assert.match(html, /id="ws-usage"/);
  assert.match(html, /<th>类别<\/th>/);
  assert.match(html, /<th>顶层目录<\/th>/);
});
