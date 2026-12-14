import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v180.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1159 窄屏浮动钮遮挡内容处理');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const css = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('float block exists, appended after #1155 block at end of stylesheet', () => {
  assert.ok(start >= 0, '#1159 css block exists');
  assert.ok(start > html.indexOf('/* #1155 清理计划与顶层目录表'));
  assert.ok(html.indexOf('</style>', start) > start);
});
test('narrow-only: whole block inside max-width:767px so 1600 untouched', () => {
  assert.ok(css.length > 0);
  assert.match(css, /@media \(max-width:767px\)\{/);
  assert.doesNotMatch(css, /@media \(min-width/);
});
test('content bottom safe distance 208px plus safe-area', () => {
  assert.match(css, /\.content,\.content:has\(> \.page\[data-pane="overview"\]\.is-active\)\{padding-bottom:calc\(208px \+ env\(safe-area-inset-bottom\)\)\}/);
});
test('safe distance covers full 5-chip stack arithmetic', () => {
  // 芯片/钮高 22 = 2+2 padding + 16 line-height + 2 border；
  // 满栈 5*22 + 4*4 anchors gap + 4 stack gap + 22 btn = 152，
  // bottom 48 -> 栈顶距视口底 200 <= 安全距 208，余量 8。
  const chipH = 2 + 2 + 16 + 2;
  const stack = 5 * chipH + 4 * 4 + 4 + chipH;
  assert.equal(stack, 152);
  assert.ok(208 - (stack + 48) >= 8);
  assert.match(css, /padding:2px 8px;font-size:11px;line-height:16px/);
});
test('floating stack converged position, clears refresh hint', () => {
  assert.match(css, /\.back-to-top\{right:10px;bottom:calc\(48px \+ env\(safe-area-inset-bottom\)\);gap:4px;max-width:calc\(100vw - 20px\)\}/);
  assert.match(css, /\.back-to-top__anchors\{gap:4px\}/);
});
test('chips and button shrink with capped width', () => {
  assert.match(css, /\.back-to-top__chip,\.back-to-top__btn\{padding:2px 8px;font-size:11px;line-height:16px;max-width:min\(46vw,180px\)\}/);
});
test('scope is content safe distance and floating stack only', () => {
  assert.ok(css.length > 0);
  const inner = css.replace(/@media[^{]+\{/, '').replace(/\}\s*$/, '');
  const allowed = ['.content', '.content:has(> .page[data-pane="overview"].is-active)',
    '.back-to-top', '.back-to-top__anchors',
    '.back-to-top__chip', '.back-to-top__btn'];
  for (const sel of inner.split('}').map(s => s.split('{')[0].trim()).filter(Boolean))
    for (const part of sel.split(','))
      assert.ok(allowed.includes(part.trim()), part);
});
test('does not touch #1155 table block or refresh hint rules', () => {
  assert.ok(css.length > 0);
  assert.doesNotMatch(css, /#ws-cleanup-plan|#ws-usage|\.refresh-hint|table/);
  assert.match(html, /#ws-cleanup-plan \.table-scroll,#ws-usage \.table-scroll\{overflow-x:auto/);
});
test('no new color values and no token redefinition', () => {
  assert.ok(css.length > 0);
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(css, /--[\w-]+\s*:/);
});
test('DOM/JS hooks unchanged for floating stack', () => {
  assert.match(html, /id="back-to-top"/);
  assert.match(html, /id="back-to-top-anchors"/);
  assert.match(html, /id="back-to-top-btn"/);
  assert.match(html, /function buildSectionAnchors\(\)/);
  assert.match(html, /function updateBackToTop\(\)/);
});
