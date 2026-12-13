import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v171.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1124 390');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';

test('audit390 rules exist, scoped to max-width:767px and #audit-list only', () => {
  assert.ok(start >= 0, '#1124 css block exists');
  assert.match(block, /@media \(max-width:767px\)\{/);
  assert.doesNotMatch(block, /min-width:(2560|3840|1600)px/);
  const selectors = block.split('\n').filter(l => l.includes('{') && !l.includes('@media'));
  assert.ok(selectors.length >= 8);
  for (const s of selectors) assert.match(s, /#audit-list/, s);
  assert.ok(start > html.indexOf('/* #1120 4K'));
});
test('audit table container scrolls horizontally on narrow screens', () => {
  assert.match(block, /#audit-list \.table-scroll\{overflow-x:auto;max-width:100%/);
  assert.match(block, /overscroll-behavior-x:contain/);
});
test('audit table keeps a min-width floor instead of being squeezed', () => {
  assert.match(block, /#audit-list table\.data-table\{width:max-content;min-width:860px;max-width:none;table-layout:auto\}/);
});
test('cells no longer truncate with ellipsis and font is not shrunk to fit', () => {
  assert.match(block, /font-size:12px;max-width:none;overflow:visible;text-overflow:clip;white-space:nowrap/);
  assert.doesNotMatch(block, /font-size:(9|10|11)px/);
  assert.doesNotMatch(block, /text-overflow:ellipsis/);
});
test('every one of the six columns has a min-width floor', () => {
  for (const [n, w] of [[1,68],[2,88],[3,156],[4,104],[5,150],[6,288]]) {
    assert.match(block, new RegExp(`th:nth-child\\(${n}\\),#audit-list table\\.data-table td:nth-child\\(${n}\\)\\{min-width:${w}px\\}`));
  }
});
test('detail column wraps so the full text is readable at scroll end', () => {
  assert.match(block, /td:nth-child\(6\)\{white-space:normal;overflow-wrap:anywhere;line-height:1\.55\}/);
  assert.match(block, /th:nth-child\(6\),#audit-list table\.data-table td:nth-child\(6\)\{width:288px;max-width:288px\}/);
});
test('desktop and wide rules unchanged outside the narrow audit block', () => {
  assert.ok(start >= 0);
  assert.match(html, /@media \(min-width:2560px\)\{\s*:root\{--wide-content-max:clamp\(1920px,80vw,2560px\)\}/);
  assert.match(html, /@media \(min-width:3840px\)\{\s*:root\{--fs-body:16px/);
  assert.match(html, /\.content\{padding:20px 24px 28px\}/);
  assert.doesNotMatch(block, /--wide-content-max|--fs-body|\.side-nav|\.content\{/);
});
test('no new color values in the audit390 block', () => {
  assert.ok(start >= 0);
  const cssOnly = block.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(cssOnly, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
});
