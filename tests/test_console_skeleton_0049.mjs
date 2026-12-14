// #1033 各页首屏加载骨架屏
// 用法: node --test tests/test_console_skeleton_0049.mjs
// 基线对照: CONSOLE_HTML=<基线html路径> node --test tests/test_console_skeleton_0049.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || join(here, '..', 'console', 'console.html');
const html = readFileSync(htmlPath, 'utf8');
const panes = [...html.matchAll(/<div class="page[^"]*" data-pane="([a-z]+)"/g)].map(m => m[1]);
const skels = [...html.matchAll(/<div class="skel" data-skel="([a-z]+)"/g)].map(m => m[1]);
const skelCss = (html.match(/\/\* #1033[\s\S]*?@media \(prefers-reduced-motion:reduce\)\{[^}]*\}/) || [''])[0];

test('骨架存在：每个标签页首屏都有静态骨架（不等脚本注入）', () => {
  assert.ok(panes.length >= 14, `panes=${panes.length}`);
  assert.deepEqual([...skels].sort(), [...panes].sort());
  for (const p of panes) {
    assert.match(html, new RegExp(`class="page[^"]*is-skel-loading[^"]*" data-pane="${p}"[^>]*aria-busy="true"`), p);
  }
  // 骨架在主脚本之前（静态 HTML 首帧可见）
  assert.ok(html.indexOf('data-skel="overview"') < html.indexOf('<script>'));
});

test('骨架同构：总览 KPI+双栏、看板三列+侧栏、告警双栏', () => {
  const ov = html.slice(html.indexOf('data-skel="overview"'), html.indexOf('data-pane="alerts"'));
  assert.equal((ov.match(/skel-kpi"/g) || []).length, 6);
  assert.match(ov, /skel-grid-ov/);
  assert.ok((ov.match(/skel-member/g) || []).length >= 4);
  const bd = html.slice(html.indexOf('data-skel="board"'), html.indexOf('data-pane="review"'));
  assert.equal((bd.match(/skel-col"/g) || []).length, 3);
  assert.match(bd, /skel-grid-main/);
  assert.ok((bd.match(/skel-card/g) || []).length >= 9);
  assert.match(skelCss, /\.skel-grid-ov\{[^}]*7fr[^}]*5fr/);
  assert.match(skelCss, /\.skel-board\{[^}]*repeat\(3,minmax\(0,1fr\)\)/);
});

test('克制呼吸：既有雾蓝灰令牌、低对比慢脉冲、reduced-motion 静止', () => {
  assert.match(skelCss, /\.skel-bar\{[^}]*background:var\(--border\)/);
  assert.match(skelCss, /animation:skel-pulse 1\.6s ease-in-out infinite alternate/);
  assert.match(skelCss, /@keyframes skel-pulse\{from\{opacity:\.45\}to\{opacity:\.8\}\}/);
  assert.match(skelCss, /prefers-reduced-motion:reduce\)\{\.skel-bar\{animation:none/);
  assert.doesNotMatch(skelCss.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b/, '不引入新色值');
});

test('数据到后替换：主刷新 finally 一次性清骨架，真实内容原地露出', () => {
  assert.match(html, /\.page\.is-skel-loading>\*:not\(\.skel\)\{display:none!important\}/);
  // #1227: finally 已扩为先复位 refreshInFlight 再清骨架（#1202 F-15 防轮询雪崩），骨架仍在 finally 一次性清除。
  assert.match(html, /finally \{ refreshInFlight = false; clearFirstPaintSkeleton\(\); \}/);
  // 行为级：抽出清除函数在假 DOM 上跑
  const fn = html.match(/let firstPaintSkelDone = false;[\s\S]*?\n\}\nsetTimeout\(clearFirstPaintSkeleton, 15000\);/)[0];
  const removed = [];
  const page = { classList: { remove: c => removed.push('class:' + c) }, removeAttribute: a => removed.push('attr:' + a) };
  const skelEl = { remove: () => removed.push('skel') };
  let timer = null;
  const ctx = vm.createContext({
    document: { querySelectorAll: sel => sel.includes('is-skel-loading') ? [page] : [skelEl, skelEl] },
    setTimeout: (f, ms) => { timer = ms; },
  });
  vm.runInContext(fn + '\nclearFirstPaintSkeleton(); clearFirstPaintSkeleton();', ctx);
  assert.deepEqual(removed, ['class:is-skel-loading', 'attr:aria-busy', 'skel', 'skel'], '只清一次');
  assert.equal(timer, 15000);
});

test('加载失败骨架消失：进既有错误态且 finally 清除，另有 15 秒兜底防常驻', () => {
  const refresh = html.slice(html.indexOf('async function refresh(')); // #1227: 签名已带 force 参数（#1202 F-15）
  const catchAt = refresh.indexOf("连接断开");
  const finallyAt = refresh.indexOf('finally { refreshInFlight = false; clearFirstPaintSkeleton(); }'); // #1227 同上
  assert.ok(catchAt > 0 && finallyAt > catchAt, '失败分支后 finally 清骨架');
  assert.match(html, /setTimeout\(clearFirstPaintSkeleton, 15000\)/);
  // 后续轮询不重加骨架：清除函数无添加 loading 类的代码
  const fn = html.match(/function clearFirstPaintSkeleton\(\)\{[\s\S]*?\n\}/)[0];
  assert.doesNotMatch(fn, /classList\.add/);
});

test('390 无横向溢出：单列收拢、minmax(0,1fr)、无超宽固定宽度', () => {
  assert.match(skelCss, /\.skel\{[^}]*max-width:100%;overflow:hidden/);
  assert.match(skelCss, /@media \(max-width:767px\)\{[\s\S]*?\.skel-board\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(skelCss, /@media \(max-width:767px\)\{[\s\S]*?\.skel-kpis\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(skelCss, /@media \(max-width:1100px\)\{[\s\S]*?\.skel-grid-main\{grid-template-columns:minmax\(0,1fr\)\}/);
  // 与真实布局同断点：看板 8/4 在 ≤1999 堆叠、总览双栏/KPI 在 ≤1599 收拢、看板三列 ≤1199 单列
  assert.match(skelCss, /@media \(max-width:1999px\)\{\.skel\[data-skel="board"\] \.skel-grid-main\{grid-template-columns:minmax\(0,1fr\)\}\}/);
  assert.match(skelCss, /@media \(max-width:1599px\)\{[\s\S]*?\.skel-grid-ov\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(skelCss, /@media \(max-width:1199px\)\{\.skel-board\{grid-template-columns:minmax\(0,1fr\)\}\}/);
  for (const m of skelCss.matchAll(/(?:^|[;{])\s*(?:min-)?width:(\d+)px/g)) {
    assert.ok(Number(m[1]) <= 390, `fixed width ${m[1]}px`);
  }
  assert.doesNotMatch(skelCss, /100vw/);
});

test('高度不超限：占位有 min-height 防跳版且封顶不撑高页面', () => {
  assert.match(skelCss, /\.skel\{[^}]*min-height:520px/);
  assert.match(skelCss, /\.skel\[data-skel="overview"\]\{min-height:min\(740px,calc\(100dvh - 120px\)\)\}/);
  assert.match(skelCss, /\.skel\[data-skel="board"\]\{min-height:min\(680px,calc\(100dvh - 120px\)\)\}/);
  for (const m of skelCss.matchAll(/min-height:(?:min\()?(\d+)px/g)) {
    assert.ok(Number(m[1]) <= 780, `min-height ${m[1]}px 超限`);
  }
});

test('不改数据接口与业务逻辑：骨架代码不发请求、原 /api/state 刷新保留', () => {
  const js = html.match(/\/\* #1033 首屏骨架屏收尾[\s\S]*?setTimeout\(clearFirstPaintSkeleton, 15000\);/)[0];
  assert.doesNotMatch(js, /fetch|apiFetch|XMLHttpRequest/);
  assert.match(html, /apiFetch\('\/api\/state'/);
  assert.match(html, /setInterval\(refresh, 10000\)/);
});
