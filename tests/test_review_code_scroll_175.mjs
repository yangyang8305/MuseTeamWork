import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v175.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1140 待审卡片代码块');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const css = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('scroll-hint block exists, appended after #1137 block at end of stylesheet', () => {
  assert.ok(start >= 0, '#1140 css block exists');
  assert.ok(start > html.indexOf('/* #1137 审计表时间列'));
  assert.ok(html.indexOf('</style>', start) > start);
});

test('review-card pre scrolls inside the block and cannot stretch the page', () => {
  assert.match(css, /\.review-card pre,\.review-card pre\.plain\{max-width:100%;overflow-x:auto;overflow-y:auto;white-space:pre-wrap;overflow-wrap:normal;word-break:normal;/);
});

test('scroll shadows only show on the side with unscrolled content (local/scroll layers)', () => {
  assert.match(css, /background-image:linear-gradient\(to right,var\(--surface-2\) 30%,transparent\),linear-gradient\(to right,transparent,var\(--surface-2\) 70%\),radial-gradient\(farthest-side at 0 50%,var\(--text-3\),transparent\),radial-gradient\(farthest-side at 100% 50%,var\(--text-3\),transparent\)/);
  assert.match(css, /background-attachment:local,local,scroll,scroll/);
  assert.match(css, /background-size:40px 100%,40px 100%,14px 100%,14px 100%/);
  assert.match(css, /background-repeat:no-repeat/);
});

test('thin horizontal scrollbar is always styled for review-card code blocks', () => {
  assert.match(css, /scrollbar-width:thin;scrollbar-color:var\(--text-3\) var\(--surface-2\)/);
  assert.match(css, /\.review-card pre::-webkit-scrollbar\{height:8px;width:8px\}/);
  assert.match(css, /\.review-card pre::-webkit-scrollbar-thumb\{background:var\(--text-3\);border-radius:999px;/);
  assert.match(css, /\.review-card pre::-webkit-scrollbar-thumb:hover\{background:var\(--text-2\)\}/);
});

test('code inside the block inherits wrapping so long tokens scroll, not break anywhere', () => {
  assert.match(css, /\.review-card pre code\{white-space:inherit;overflow-wrap:normal;word-break:normal\}/);
});

test('scope is review-card code blocks only, no other page selectors', () => {
  assert.ok(css.length > 0);
  for (const sel of css.split('}').map(s => s.split('{')[0].trim()).filter(Boolean)) {
    for (const part of sel.split(',')) assert.ok(part.trim().startsWith('.review-card pre'), part);
  }
});

test('no new color values and no token redefinition', () => {
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(css, /--[\w-]+\s*:/);
});

test('review DOM/render hooks unchanged (pending list and card result)', () => {
  assert.match(html, /id="review-pending"/);
  assert.match(html, /class="review-card__result"/);
});
