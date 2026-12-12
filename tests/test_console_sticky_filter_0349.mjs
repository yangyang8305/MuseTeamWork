// #1044 控制台筛选条吸顶（均衡清单 UI 类）
// 用法: CONSOLE_HTML=console.html node --test tests/test_console_sticky_filter_0349.mjs
// 基线对照: CONSOLE_HTML=baseline.html node --test tests/test_console_sticky_filter_0349.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || join(here, '..', 'console', 'console.html');
const html = readFileSync(htmlPath, 'utf8');
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
const body = html.split('<body>')[1].split('<script>')[0];

// 8 条筛选条：页 -> 条内标志控件 id
const BARS = [
  ['alerts', 'alert-level-filter'],
  ['audit', 'audit-kind-filter'],
  ['board', 'board-agent'],
  ['review', 'review-q'],
  ['inbox', 'inbox-counts'],
  ['outputs', 'out-filters'],
  ['workspace', 'ws-search-q'],
  ['files', 'fm-search'],
];

function filterBarRule() {
  const m = css.match(/\.toolbar\.filter-bar\{([^}]*)\}/);
  assert.ok(m, '.toolbar.filter-bar 规则存在');
  return m[1];
}

test('8 页筛选条都带 filter-bar 类（告警/审计/看板/待审/对话/产出库/工作区搜索/文件搜索）', () => {
  assert.equal((body.match(/class="toolbar filter-bar"/g) || []).length, 8);
  for (const [pane, id] of BARS) {
    const paneAt = body.indexOf(`data-pane="${pane}"`);
    assert.ok(paneAt >= 0, pane + ' 页存在');
    const barAt = body.indexOf('class="toolbar filter-bar"', paneAt);
    const idAt = body.indexOf(`id="${id}"`, paneAt);
    assert.ok(barAt > paneAt && idAt > barAt, `${pane} 筛选条包住 #${id}`);
    // 筛选条须在本页范围内（下一个 data-pane 之前）
    const nextPane = body.indexOf('data-pane="', paneAt + 10);
    assert.ok(nextPane === -1 || barAt < nextPane, pane + ' 筛选条不串页');
  }
});

test('筛选条 sticky 声明：position:sticky', () => {
  assert.match(filterBarRule(), /position\s*:\s*sticky/);
});

test('top 对齐：top:-20px 抵 .content 上内边距，贴顶栏下沿无缝（顶栏 60px 在滚动容器外）', () => {
  assert.match(filterBarRule(), /top\s*:\s*-20px/);
  assert.match(css, /\.content\{padding:20px 24px 28px\}/);
  assert.match(css, /\.top-bar\{height:60px/);
  assert.match(css, /\.content\{flex:1;overflow-y:auto/);
});

test('吸顶底色与区分：--surface-1 底 + 下边框 + 轻影，只用既有令牌', () => {
  const rule = filterBarRule();
  assert.match(rule, /background\s*:\s*var\(--surface-1\)/);
  assert.match(rule, /border-bottom\s*:\s*1px solid var\(--border-soft\)/);
  assert.match(rule, /box-shadow\s*:/);
  assert.doesNotMatch(rule, /#[0-9a-fA-F]{3,8}/, '不引入新色值');
});

test('390 窄屏无溢出：控件 min-width:0、搜索框 flex 收缩、pager 换行、窄屏断点', () => {
  assert.match(css, /\.toolbar\.filter-bar>\*\{min-width:0\}/);
  assert.match(css, /\.toolbar\.filter-bar input\[type="search"\]\{[^}]*min-width:0/);
  assert.match(css, /\.toolbar\.filter-bar \.pager\{flex-wrap:wrap\}/);
  const narrow = css.match(/@media \(max-width:720px\)\{([\s\S]*?)\n\}/g) || [];
  assert.ok(narrow.some(b => b.includes('.toolbar.filter-bar')),
    '720 断点内有 filter-bar 窄屏规则（覆盖 390）');
  assert.match(css, /@media \(max-width:767px\)\{\.main-col\{min-height:0\}\.content\{min-height:0\}\}/,
    '移动端 .content 内滚，sticky 才能吸顶');
});

test('层级：filter-bar z-index 低于 backdrop/drawer/auth-modal/cmdk，弹窗抽屉不被盖', () => {
  const z = Number((filterBarRule().match(/z-index\s*:\s*(\d+)/) || [])[1]);
  assert.ok(Number.isFinite(z) && z > 0, 'filter-bar 有正 z-index 盖住列表');
  for (const [sel, name] of [['.backdrop', 'backdrop'], ['.drawer', 'drawer'],
                             ['.auth-modal', 'auth-modal'], ['.cmdk-overlay', 'cmdk']]) {
    const m = css.match(new RegExp('\\' + sel + '\\{[^}]*z-index\\s*:\\s*(\\d+)'));
    assert.ok(m, name + ' z-index 存在');
    assert.ok(z < Number(m[1]), `filter-bar(${z}) < ${name}(${m[1]})`);
  }
});

test('非筛选工具条不吸顶：批量条/静默/模板等不带 filter-bar', () => {
  for (const id of ['bd-bulk-bar', 'rv-bulk-bar'])
    assert.doesNotMatch(body, new RegExp(`class="toolbar filter-bar" id="${id}"`), id);
  assert.doesNotMatch(css, /^\.toolbar\{[^}]*position\s*:\s*sticky/m,
    '通用 .toolbar 不吸顶，只 .filter-bar 吸顶');
});

test('吸顶前后同高不跳版：初始态即带 padding 与下边框', () => {
  const rule = filterBarRule();
  assert.match(rule, /padding\s*:\s*28px 20px 8px/);
  assert.match(rule, /margin\s*:\s*0 -20px 12px/);
});
