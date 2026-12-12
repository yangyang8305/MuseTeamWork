// #1040 控制台数字格式统一（千分位、对齐、单位）
// 用法: node --test tests/test_console_numfmt.mjs
// 基线对照: CONSOLE_HTML=baseline.html node --test tests/test_console_numfmt.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || join(here, '..', 'console', 'console.html');
const html = readFileSync(htmlPath, 'utf8');

function loadFmt() {
  const m = html.match(/\/\* #1040[\s\S]*?const fmtBytes = n => \{[\s\S]*?\n\};/);
  assert.ok(m, '共用数字格式化函数块存在（fmtNum/fmtPct/fmtBytes）');
  const ctx = vm.createContext({ console });
  vm.runInContext(m[0] + '\n;globalThis.__api = { fmtNum, fmtPct, fmtBytes };', ctx);
  return ctx.__api;
}

test('fmtNum 整数千分位：大数分组、零、负数、小数至多三位', () => {
  const { fmtNum } = loadFmt();
  assert.equal(fmtNum(0), '0');
  assert.equal(fmtNum(7), '7');
  assert.equal(fmtNum(1234), '1,234');
  assert.equal(fmtNum(1234567), '1,234,567');
  assert.equal(fmtNum(-12345), '-12,345');
  assert.equal(fmtNum(-0), '0');
  assert.equal(fmtNum(1.25), '1.25');
});

test('fmtNum 缺失/非有限显示 —，不出现 NaN/undefined', () => {
  const { fmtNum } = loadFmt();
  for (const v of [null, undefined, '', NaN, Infinity, -Infinity, 'abc'])
    assert.equal(fmtNum(v), '—', String(v));
});

test('fmtPct 一位小数统一：整数补 .0、负数、零、缺失', () => {
  const { fmtPct } = loadFmt();
  assert.equal(fmtPct(0), '0.0%');
  assert.equal(fmtPct(42), '42.0%');
  assert.equal(fmtPct(7.26), '7.3%');
  assert.equal(fmtPct(100), '100.0%');
  assert.equal(fmtPct(-3.5), '-3.5%');
  assert.equal(fmtPct(-0.01), '0.0%');
  for (const v of [null, undefined, NaN, Infinity]) assert.equal(fmtPct(v), '—');
});

test('fmtBytes 单位口径：B 整数千分位、KB 起一位小数、1024 进制', () => {
  const { fmtBytes } = loadFmt();
  assert.equal(fmtBytes(0), '0 B');
  assert.equal(fmtBytes(512), '512 B');
  assert.equal(fmtBytes(1023), '1,023 B');
  assert.equal(fmtBytes(1024), '1.0 KB');
  assert.equal(fmtBytes(1536), '1.5 KB');
  assert.equal(fmtBytes(102400), '100.0 KB');
  assert.equal(fmtBytes(448985), '438.5 KB');
  assert.equal(fmtBytes(1048576), '1.0 MB');
  assert.equal(fmtBytes(1073741824), '1.0 GB');
});

test('fmtBytes 边界与缺失：1024.0 升档、负数/缺失显示 —', () => {
  const { fmtBytes } = loadFmt();
  assert.equal(fmtBytes(1048575), '1.0 MB', '不显示 1024.0 KB');
  for (const v of [null, undefined, '', NaN, Infinity, -1]) assert.equal(fmtBytes(v), '—', String(v));
});

test('表格数字列右对齐＋等宽数字，徽标/用量行等宽数字', () => {
  assert.match(html, /table\.data-table td\.num,table\.data-table th\.num\{[^}]*text-align:right[^}]*font-variant-numeric:tabular-nums/);
  assert.match(html, /\.num,td\.num,th\.num\{font-variant-numeric:tabular-nums\}/);
  assert.match(html, /\.kpi-card__value\{[^}]*font-variant-numeric:tabular-nums/);
  assert.match(html, /\.board-column__count\{[^}]*font-variant-numeric:tabular-nums/);
  assert.match(html, /\.file-row \.file-size\{[^}]*text-align:right[^}]*font-variant-numeric:tabular-nums/);
});

test('调用点一 总览计数：KPI 卡与成员用量百分比走共用函数', () => {
  const kpis = html.slice(html.indexOf('function renderKpis(){'), html.indexOf('function usageCardAsof'));
  for (const frag of ['fmtNum(online)', 'fmtNum(c.queued)', 'fmtNum(c.claimed)',
                      'fmtNum(pend)', 'fmtNum(c.done)', 'fmtNum(c.cancelled)'])
    assert.ok(kpis.includes(frag), frag);
  assert.ok(html.includes('本周用量 ${fmtPct(usage.week_pct)}（警戒 ${fmtPct(state.usage.alert_at_pct)}）'));
  assert.ok(!html.includes('${usage.week_pct}%'), '旧散写百分比清除');
});

test('调用点二 看板计数：列头/叙事/筛选数/已显示走 fmtNum', () => {
  assert.ok(html.includes("（' + fmtNum(count) + '）</span>"), 'setBoardHeader');
  assert.ok(html.includes('fmtNum(n.todayDone)') && html.includes('fmtNum(n.stuck)') && html.includes('fmtNum(n.pending)'));
  assert.ok(html.includes('筛选出 ${fmtNum(boardResults.length)} 条'));
  assert.ok(html.includes("'已显示 ' + fmtNum(model.shown) + ' / 共 ' + fmtNum(model.total)"));
  assert.ok(!html.includes("const fmt = x => Number(x).toLocaleString"), '局部 fmt 已收敛');
});

test('调用点三 用量台账：百分比一位小数、警戒线与预测行同口径', () => {
  assert.ok(html.includes('<td class="num">${fmtPct(m.week_pct)}'));
  assert.ok(html.includes('警戒线 ${fmtPct(u.alert_at_pct)}：'));
  assert.ok(html.includes('当前 ${fmtPct(f.current)}'));
  assert.ok(html.includes('重置时约 ${fmtPct(f.forecast)}'));
  assert.ok(!html.includes('${m.week_pct}%') && !html.includes('${u.alert_at_pct}%'));
});

test('调用点四 工作区文件大小：列表/搜索/项目/文件管理统一 fmtBytes', () => {
  const uses = (html.match(/fmtBytes\(f\.size\)/g) || []).length;
  assert.ok(uses >= 5, `fmtBytes(f.size) uses=${uses}`);
  assert.ok(html.includes("fmtBytes(f.size) + '（' + fmtNum(f.size) + ' 字节）'"), '原始字节千分位保留处');
  assert.ok(!/\.size \+ ' 字节'/.test(html), '旧散写 N 字节清除');
  assert.ok(html.includes('<th class="num">占用</th>') && html.includes('<td class="num">${fmtBytes(x.bytes)}</td>'));
  assert.ok(html.includes('${fmtNum(d.totalFiles)} 个文件') && html.includes('${fmtNum(x.files)}'));
});

test('缺失百分比不进 meter 宽度：不出现 NaN% 宽度', () => {
  assert.ok(html.includes('Number.isFinite(Number(m.week_pct)) ? Math.min(100, Math.max(0, Number(m.week_pct))) : 0'));
  assert.ok(html.includes('Number.isFinite(Number(usage.week_pct)) ? Math.min(100, Math.max(0, Number(usage.week_pct))) : 0'));
  assert.ok(!html.includes('width:${Math.min(100, m.week_pct)}%'));
});
