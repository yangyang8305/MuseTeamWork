import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v174.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1137 审计表时间列');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const css = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('audit align block exists, appended after #1132 block', () => {
  assert.ok(start >= 0, '#1137 css block exists');
  assert.ok(start > html.indexOf('/* #1132 等宽代码块'));
});

test('actor (col 2) and time (col 5) th/td share padding/leading/align', () => {
  assert.match(css, /#audit-list table\.data-table th:nth-child\(2\),#audit-list table\.data-table td:nth-child\(2\),#audit-list table\.data-table th:nth-child\(5\),#audit-list table\.data-table td:nth-child\(5\)\{padding:8px 12px;line-height:1\.55;text-align:left;vertical-align:top;/);
});

test('tabular numerals and nowrap on both columns', () => {
  assert.match(css, /font-variant-numeric:tabular-nums;white-space:nowrap\}/);
});

test('actor column fixed width band, long names ellipsize not stretch', () => {
  assert.match(css, /th:nth-child\(2\),#audit-list table\.data-table td:nth-child\(2\)\{width:144px;min-width:112px;max-width:160px;overflow:hidden;text-overflow:ellipsis\}/);
});

test('time column fixed width band with same truncation guard', () => {
  assert.match(css, /th:nth-child\(5\),#audit-list table\.data-table td:nth-child\(5\)\{width:172px;min-width:156px;max-width:184px;overflow:hidden;text-overflow:ellipsis\}/);
});

test('scope is audit list only, no other table selectors', () => {
  assert.ok(css.length > 0);
  for (const sel of css.split('}').map(s => s.split('{')[0].trim()).filter(Boolean)) {
    for (const part of sel.split(',')) assert.ok(part.trim().startsWith('#audit-list '), part);
  }
});

test('no new color values and no token redefinition', () => {
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(css, /--[\w-]+\s*:/);
});

test('audit DOM/render hooks unchanged (actor col2, time col5)', () => {
  assert.match(html, /<th>类别<\/th><th>操作者<\/th><th>动作<\/th><th>对象<\/th><th>时间<\/th><th>详情<\/th>/);
  assert.match(html, /id="audit-list"/);
});
