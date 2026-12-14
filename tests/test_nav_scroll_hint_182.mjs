import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v182.html');
const html = readFileSync(page, 'utf8');
const start = html.indexOf('/* #1167 窄屏顶部导航横滚边缘提示');
// 块边界：下一个任务注释块或样式表末尾，先到者为准（v183 起 #1169 块
// 追加在本块之后，只切到 </style> 会把后续块选择器误算进本块作用域）。
const nextBlock = start >= 0 ? html.indexOf('\n/* #', start + 1) : -1;
const styleEnd = start >= 0 ? html.indexOf('</style>', start) : -1;
const blockEnd = nextBlock >= 0 && nextBlock < styleEnd ? nextBlock : styleEnd;
const block = start >= 0 ? html.slice(start, blockEnd) : '';
const css = block.replace(/\/\*[\s\S]*?\*\//g, '');

test('block exists after #1163 block at end of stylesheet', () => {
  assert.ok(start >= 0);
  assert.ok(start > html.indexOf('/* #1163 共享工作区页文件表头行遮挡修复'));
  assert.ok(html.indexOf('</style>', start) > start);
});
test('scope only nav container selectors', () => {
  assert.ok(css.length > 0);
  const sels = [...css.matchAll(/([^{}]+)\{/g)].map(m => m[1].trim())
    .filter(s => !s.startsWith('@media'));
  assert.ok(sels.length >= 4);
  for (const s of sels) assert.match(s, /^\.nav-list(:|\.|$)/, s);
});
test('breakpoint matches existing nav breakpoint 767px', () => {
  assert.match(css, /@media \(max-width:767px\)\{/);
  assert.match(html, /\.nav-list\{flex-direction:row;overflow-x:auto/);
});
test('right fade widened to 56px, wider than old 28px', () => {
  assert.match(css, /\.nav-list:not\(\.is-at-end\)\{-webkit-mask-image:linear-gradient\(to right,#000 calc\(100% - 56px\),transparent\);mask-image:linear-gradient\(to right,#000 calc\(100% - 56px\),transparent\)\}/);
  assert.ok(56 > 28 * 1.5);
});
test('hint does not depend only on is-scrollable class', () => {
  // 负面用例：JS 未加 is-scrollable 时仍应有右缘提示规则
  assert.match(css, /\.nav-list:not\(\.is-at-end\)\{/);
  assert.doesNotMatch(css, /\.nav-list\.is-scrollable:not\(\.is-at-end\)\{/);
});
test('middle state fades both edges, end state only left', () => {
  assert.match(css, /\.nav-list\.is-scrollable:not\(\.is-at-start\):not\(\.is-at-end\)\{[^}]*transparent,#000 56px,#000 calc\(100% - 56px\),transparent/);
  assert.match(css, /\.nav-list\.is-scrollable:not\(\.is-at-start\)\.is-at-end\{[^}]*transparent,#000 56px\)/);
});
test('scroll-padding keeps labels out of fade zone', () => {
  assert.match(css, /\.nav-list\{scroll-padding-inline:56px\}/);
});
test('no new color values beyond existing mask #000/transparent', () => {
  assert.ok(css.length > 0);
  const hexes = [...css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0]);
  assert.ok(hexes.length > 0);
  for (const h of hexes) assert.equal(h, '#000');
  assert.doesNotMatch(css, /rgba?\(|hsla?\(|--[\w-]+\s*:/);
});
test('1600 unaffected: all rules inside max-width media query', () => {
  const outside = css.replace(/@media \(max-width:767px\)\{[\s\S]*\}\s*$/, '');
  assert.equal(outside.trim(), '');
});
test('DOM/JS hooks unchanged', () => {
  assert.match(html, /<div class="nav-list" id="nav-list">/);
  assert.match(html, /data-tab="workspace"/);
  assert.match(html, /function updateNavHint\(\)/);
  assert.match(html, /function scrollActiveNavIntoView\(\)/);
});
