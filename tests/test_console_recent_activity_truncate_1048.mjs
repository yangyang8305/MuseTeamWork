// #1048 总览「最近动态」行宽上限与摘要截断
// 用法: node --test tests/test_console_recent_activity_truncate_1048.mjs
//   缺省指向候选文件本身（../console.html 或 ../console-candidate.html），
//   可用 CONSOLE_HTML 注入其他路径（如基线对照 CONSOLE_HTML 指向基线文件）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const candidates = [join(here, '..', 'console', 'console.html'), join(here, '..', 'console.html'), join(here, '..', 'console-candidate.html')];
const htmlPath = process.env.CONSOLE_HTML || candidates.find(p => existsSync(p)) || candidates[0];
const html = readFileSync(htmlPath, 'utf8');
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';

function rule(sel) {
  const m = css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}'));
  assert.ok(m, sel + ' 规则存在');
  return m[1];
}

test('行宽上限：#ov-events 行 flex 布局且 max-width 封顶，宽视口不通栏', () => {
  const r = rule('#ov-events .ov-event');
  assert.match(r, /display\s*:\s*flex/);
  const m = r.match(/max-width\s*:\s*(\d+)px/);
  assert.ok(m, '行有 px 行宽上限');
  assert.ok(Number(m[1]) >= 720 && Number(m[1]) <= 1200, '行宽上限在可读区间: ' + m[1]);
});

test('摘要截断：max-width 78ch + 单行 nowrap + overflow hidden + ellipsis', () => {
  const r = rule('#ov-events .ov-event__summary');
  assert.match(r, /max-width\s*:\s*78ch/);
  assert.match(r, /white-space\s*:\s*nowrap/);
  assert.match(r, /overflow\s*:\s*hidden/);
  assert.match(r, /text-overflow\s*:\s*ellipsis/);
  assert.match(r, /min-width\s*:\s*0/, '摘要可收缩，窄屏不撑破行');
});

test('时间与执行者列不截断不挤压：flex:none + nowrap', () => {
  const r = rule('#ov-events .ov-event__time,#ov-events .ov-event__actor');
  assert.match(r, /flex\s*:\s*none/);
  assert.match(r, /white-space\s*:\s*nowrap/);
});

test('悬停 title 显示全文：eventLine 摘要 span 带 title=esc(summary) 且正文同源', () => {
  const m = html.match(/function eventLine\(e\)\{([\s\S]*?)\n\}/);
  assert.ok(m, 'eventLine 存在');
  assert.match(m[1], /class="ov-event__summary" title="\$\{esc\(summary\)\}">\$\{esc\(summary\)\}/);
  assert.match(m[1], /const summary = zhSummary\(e\)/, '摘要仍走 zhSummary，数据逻辑不变');
  assert.match(m[1], /ov-event__time">\$\{jst\(e\.at\)\}/);
  assert.match(m[1], /ov-event__actor">\$\{esc\(e\.actor\)\}/);
});

test('390 窄屏规则：720 断点内摘要 flex 收缩、max-width:100%，无横向溢出', () => {
  const narrow = css.match(/@media \(max-width:720px\)\{([\s\S]*?)\n\}/g) || [];
  const hit = narrow.find(b => b.includes('#ov-events .ov-event__summary'));
  assert.ok(hit, '720 断点内有 ov-event 窄屏规则（覆盖 390）');
  assert.match(hit, /flex\s*:\s*1 1 auto/);
  assert.match(hit, /max-width\s*:\s*100%/);
  assert.match(rule('#ov-events .ov-event'), /min-width\s*:\s*0/);
});

test('不引入新配色：新增规则无色值，只用既有字号间距语汇', () => {
  for (const sel of ['#ov-events .ov-event', '#ov-events .ov-event__summary',
                     '#ov-events .ov-event__time,#ov-events .ov-event__actor'])
    assert.doesNotMatch(rule(sel), /#[0-9a-fA-F]{3,8}|rgba?\(/, sel + ' 无新色值');
});

test('折叠行为（#755）不变：ov-events 默认 hidden、toggle 与渲染上限照旧', () => {
  assert.match(html, /id="ov-events" hidden/);
  assert.match(html, /ovEventsOpen = false/);
  assert.match(html, /all\.slice\(0, 80\)\.map\(eventLine\)/);
});

test('只动最近动态行：通用 .line-item 不加截断，其他页行不受影响', () => {
  assert.doesNotMatch(css, /^\.line-item\{[^}]*text-overflow/m);
  assert.doesNotMatch(css, /^\.line-item\{[^}]*max-width/m);
  assert.equal((html.match(/ov-event__summary/g) || []).length >= 2, true);
});
