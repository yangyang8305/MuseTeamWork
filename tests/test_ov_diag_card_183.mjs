import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const page = process.env.CONSOLE_HTML || join(here, '..', 'console-v183.html');
const html = readFileSync(page, 'utf8');
const IDS = ['ov-dep-cooldown','ov-boot-tunnel','ov-probe-summary',
  'ov-archive-trigger','ov-suite-duration-trend','ov-forbidden-attempts'];
const LABELS = ['旧文件清理核查','开机自检','探针 24h p95/抖动',
  '归档触发判定','测试耗时趋势','越权尝试'];
// 抽取 ovDiag helper 实跑（规格出题，不照实现输出）
const hStart = html.indexOf('const OV_DIAG_STALE_MS');
const hEnd = html.indexOf('setTimeout(function(){', hStart);
const helper = (hStart >= 0 && hEnd > hStart) ? html.slice(hStart, hEnd) : '';
const api = helper ? new Function(helper +
  ';return {ovDiagIsStale, ovDiagValueHtml};')() : null;
const NOW = Date.parse('2026-12-14T11:00:00+09:00');
const agoH = h => new Date(NOW - h * 3600e3).toISOString();

test('diag card exists with title 系统自检 and panel spec', () => {
  assert.match(html, /<section class="panel ov-diag" aria-label="系统自检"><h2 class="panel-title">系统自检<\/h2>/);
  // 同规格靠既有 .panel 规则（白底/边框/圆角），不是只加背景色
  assert.match(html, /\.panel\{background:var\(--surface-1\);border:1px solid var\(--border\);border-radius:var\(--radius-card\)/);
});
test('all six rows inside card with left label right value', () => {
  const cardStart = html.indexOf('class="panel ov-diag"');
  const cardEnd = html.indexOf('</section>', cardStart);
  assert.ok(cardStart >= 0 && cardEnd > cardStart);
  const card = html.slice(cardStart, cardEnd);
  IDS.forEach((id, i) => {
    assert.ok(card.includes(`id="${id}"`), id);
    assert.ok(card.includes(`<span class="ov-diag-label">${LABELS[i]}</span>`), LABELS[i]);
  });
  assert.equal((card.match(/ov-diag-row/g) || []).length, 6);
});
test('no bare diag divs left outside card', () => {
  for (const id of IDS)
    assert.doesNotMatch(html, new RegExp(`<div class="text-dim" id="${id}"`));
});
test('row layout grid label/value, narrow stacks', () => {
  assert.match(html, /\.ov-diag-row\{display:grid;grid-template-columns:150px minmax\(0,1fr\)/);
  assert.match(html, /@media \(max-width:767px\)\{\s*\.ov-diag-row\{grid-template-columns:minmax\(0,1fr\)/);
});
test('stale over 24h marked 数据过期, fresh not, boundary exact 24h not', () => {
  assert.ok(api);
  assert.equal(api.ovDiagIsStale(agoH(25), NOW), true);
  assert.equal(api.ovDiagIsStale(agoH(23), NOW), false);
  assert.equal(api.ovDiagIsStale(agoH(24), NOW), false);
  assert.equal(api.ovDiagIsStale('not-a-date', NOW), false);
  const old = api.ovDiagValueHtml('开机自检', '开机自检 2026-12-11 · PASS', agoH(72), true, NOW);
  assert.match(old, /数据过期/);
  assert.match(old, /PASS/); // 数值保留供追溯
  const fresh = api.ovDiagValueHtml('开机自检', '开机自检 今天 · PASS', agoH(1), true, NOW);
  assert.doesNotMatch(fresh, /数据过期/);
});
test('label prefix stripped, date parens normalized', () => {
  assert.ok(api);
  const v = api.ovDiagValueHtml('归档触发判定',
    '归档触发判定（2026-12-12 11:00 JST）：不触发', agoH(1), true, NOW);
  assert.equal(v, '2026-12-12 11:00 JST · 不触发');
});
test('unknown shows 读不到 with reason, never 读取中', () => {
  assert.ok(api);
  assert.match(api.ovDiagValueHtml('探针 24h p95/抖动', '探针 24h p95/抖动：未知', null, false, NOW),
    /^读不到：文件缺失或字段不完整$/);
  assert.match(api.ovDiagValueHtml('开机自检', '开机自检：暂无结果（设备重启后会写）', null, false, NOW),
    /^读不到：暂无结果/);
});
test('reading watchdog resolves stuck 读取中 to 读不到 timeout', () => {
  assert.match(html, /读取超时（15 秒未返回）/);
  assert.match(html, /\}, 15000\);/);
});
test('suite stale over 48h shows 数据过期 not bare unknown', () => {
  assert.match(html, /超 48 小时，未显示数值/);
});
test('forbidden row not stale-marked by event time', () => {
  assert.match(html, /最近一次是事件时间不是数据生成时间，不传 iso、不标过期/);
});
test('alertbar and member blocks untouched hooks', () => {
  assert.match(html, /id="alertbar"/);
  assert.match(html, /id="ov-exc-zone"/);
  assert.match(html, /<h2 class="panel-title">成员状态<\/h2>/);
});
