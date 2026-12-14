import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v181.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1163 共享工作区页文件表头行遮挡修复');
const block = start >= 0 ? html.slice(start, html.indexOf('</style>', start)) : '';
const css = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('ws-header block exists, appended after #1159 block at end of stylesheet', () => {
  assert.ok(start >= 0, '#1163 css block exists');
  assert.ok(start > html.indexOf('/* #1159 窄屏浮动钮遮挡内容处理'));
  assert.ok(html.indexOf('</style>', start) > start);
});
test('scope is workspace pane crumb only, no other page selectors', () => {
  assert.ok(css.length > 0);
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].map(m => m[1].trim())
    .filter(s => !s.startsWith('@media'));
  assert.ok(selectors.length >= 2);
  for (const sel of selectors)
    assert.equal(sel, '[data-pane="workspace"] .crumb', sel);
  assert.doesNotMatch(css, /data-pane="(?!workspace")/);
});
test('crumb sticks below search bar: sticky, top 55px, z-index 5, panel bg', () => {
  assert.match(css, /\[data-pane="workspace"\] \.crumb\{position:sticky;top:55px;z-index:5;background:var\(--surface-1\);margin-bottom:0;padding-bottom:8px\}/);
});
test('desktop top arithmetic clears stuck search bar', () => {
  // 实测吸顶条高 73.3px、.content 上内边距 20px：表头行 sticky top
  // 至少 73.3-20=53.3 才不钻入条下；取 55，条底到表头行顶间隙约 1.7px。
  const m = css.match(/\.crumb\{position:sticky;top:(\d+)px/);
  assert.ok(m, 'desktop top present');
  const top = Number(m[1]);
  assert.ok(top >= 53.3 && top - 53.3 <= 4, `top=${top}`);
});
test('narrow top 51px inside max-width:720px and flow-root contains pager', () => {
  assert.match(css, /@media \(max-width:720px\)\{\s*\[data-pane="workspace"\] \.crumb\{top:51px;display:flow-root\}\s*\}/);
  // 实测窄屏吸顶条高 63.3px、.content 上内边距 14px：至少 49.3，取 51。
  assert.ok(51 >= 63.3 - 14 && 51 - (63.3 - 14) <= 4);
});
test('z-index below search bar (6) so search card stays on top', () => {
  assert.ok(css.length > 0);
  const z = Number(css.match(/z-index:(\d+)/)[1]);
  assert.ok(z < 6 && z > 0, `z=${z}`);
  assert.match(html, /\.toolbar\.filter-bar\{position:sticky;top:-20px;z-index:6;/);
});
test('natural-state height preserved: margin-bottom 8 becomes padding-bottom 8', () => {
  assert.match(html, /\.crumb\{margin-bottom:8px;font-size:14px\}/);
  assert.match(css, /margin-bottom:0;padding-bottom:8px/);
});
test('does not touch filter-bar, preview pane or other page rules', () => {
  assert.ok(css.length > 0);
  assert.doesNotMatch(css, /filter-bar|preview-pane|ws-layout|table|back-to-top/);
});
test('no new color values and no token redefinition', () => {
  assert.ok(css.length > 0);
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(css, /--[\w-]+\s*:/);
  assert.match(css, /background:var\(--surface-1\)/);
});
test('DOM/JS hooks unchanged for workspace header row', () => {
  assert.match(html, /<div class="crumb" id="crumb"><\/div>/);
  assert.match(html, /id="ws-search-q"/);
  assert.match(html, /id="ws-prev"/);
  assert.match(html, /id="ws-next"/);
  assert.match(html, /id="ws-refresh"/);
  assert.match(html, /data-pane="workspace"/);
});
