// #1036 控制台错误状态统一模板（原因＋重试入口）
// 用法: node --test tests/test_console_error_state_1036.mjs
// 基线对照: CONSOLE_HTML=<基线html路径> node --test tests/test_console_error_state_1036.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || join(here, '..', 'console', 'console.html');
const html = readFileSync(htmlPath, 'utf8');
const errCss = (html.match(/\/\* #1036[\s\S]*?@media \(max-width:560px\)\{[^}]*\}/) || [''])[0];

function loadErrorFns() {
  const m = html.match(/const errorRetryHandlers[\s\S]*?\n\}\n(?=\/\* #850)/);
  assert.ok(m, 'error-state JS block exists');
  let clickHandler = null;
  const els = {};
  const ctx = vm.createContext({
    console,
    document: {
      getElementById: id => (els[id] ||= { innerHTML: '' }),
      addEventListener: (ev, fn) => { if (ev === 'click') clickHandler = fn; },
    },
  });
  vm.runInContext(
    "const $ = id => document.getElementById(id);\n" +
    "const esc = s => String(s ?? '').replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));\n" +
    m[0] + '\n;globalThis.__api = { errorStateHtml, showErrorState, clearErrorState, errorReasonText, errorRetryHandlers };',
    ctx);
  return { ...ctx.__api, els, click: () => clickHandler };
}

test('共用函数存在：errorStateHtml/showErrorState＋既有令牌、无新色值', () => {
  assert.match(html, /function errorStateHtml\(opts\)/);
  assert.match(html, /function showErrorState\(target, opts\)/);
  assert.match(errCss, /\.error-state\{[^}]*background:var\(--bad-bg\)/);
  assert.match(errCss, /\.error-state__icon\{[^}]*color:var\(--bad-ink\)/);
  assert.doesNotMatch(errCss.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b/, '不引入新色值');
  assert.doesNotMatch(errCss, /position:\s*(fixed|absolute)/, '不遮挡正文');
});

test('原因文案显示：标记＋人话原因，网络/解析/状态码各有说法且防注入', () => {
  const api = loadErrorFns();
  const out = api.errorStateHtml({ title: '总览数据没加载出来', error: new Error('Failed to fetch'), retry: () => {}, retryKey: 't1' });
  assert.match(out, /class="error-state" role="alert"/);
  assert.match(out, /error-state__icon" aria-hidden="true">!</);
  assert.match(out, /总览数据没加载出来/);
  assert.match(out, /连接不上控制台服务/);
  assert.match(api.errorReasonText(new SyntaxError('Unexpected token < in JSON')), /无法解析/);
  assert.match(api.errorReasonText(new Error('状态接口返回 503')), /503/);
  const evil = api.errorStateHtml({ title: '<script>x</script>', reason: '<img onerror=1>' });
  assert.doesNotMatch(evil, /<script>|<img/);
  assert.match(evil, /&lt;script&gt;/);
});

test('重试按钮存在且绑定对应加载函数：点击真正重新调用（行为级）', async () => {
  const api = loadErrorFns();
  let calls = 0;
  const ok = api.showErrorState('ov-error', {
    title: '总览数据没加载出来', error: new Error('状态接口返回 500'),
    retry: () => { calls++; }, retryKey: 'overview',
  });
  assert.equal(ok, true);
  assert.match(api.els['ov-error'].innerHTML, /<button[^>]*data-error-retry="overview"[^>]*>重试<\/button>/);
  const btn = { dataset: { errorRetry: 'overview' }, disabled: false, textContent: '重试', isConnected: true,
                closest: sel => (sel === '[data-error-retry]' ? btn : null) };
  await api.click()({ target: btn });
  assert.equal(calls, 1, '重试调用了注册的加载函数');
  assert.equal(btn.disabled, false, '重试后按钮恢复可用');
});

test('retryKey 稳定复用：重复渲染不堆积注册槽', () => {
  const api = loadErrorFns();
  for (let i = 0; i < 5; i++)
    api.errorStateHtml({ title: 'x', error: new Error('e'), retry: () => i, retryKey: 'fm-list' });
  assert.equal(api.errorRetryHandlers.size, 1);
});

test('至少两个不同页面失败路径走共用模板：总览/看板/工作区/审计', () => {
  assert.match(html, /showErrorState\('ov-error', \{ title: '总览数据没加载出来'[^}]*retry: \(\) => refresh\(\)/);
  assert.match(html, /showErrorState\('board-error', \{ title: '任务看板数据没加载出来'[^}]*retry: \(\) => refresh\(\)/);
  assert.match(html, /title: '共享工作区列表没加载出来'[^}]*retry: \(\) => loadWs\(\)/);
  assert.match(html, /title: '操作审计没加载出来'[^}]*retry: \(\) => loadAuditLog\(\)/);
  assert.match(html, /id="ov-error"/);
  assert.match(html, /id="board-error"/);
});

test('散写错误提示收敛：showErrorState 多处接入，旧纯文本失败提示清除', () => {
  const uses = (html.match(/showErrorState\(/g) || []).length;
  assert.ok(uses >= 18, `showErrorState uses=${uses}`);
  for (const old of [
    "$('wslist').textContent = '读取失败：'",
    "$('outputs').textContent = '读取失败：'",
    "$('review-pending').textContent = '读取失败：'",
    "频道列表读取失败：' + esc(e.message)",
    "告警历史读取失败：' + esc(e.message)",
    "模板列表读取失败：' + esc(e.message)",
  ]) assert.ok(!html.includes(old), `old scattered: ${old}`);
});

test('接口非 200 也进错误态：主刷新与告警先查 r.ok 再解析', () => {
  // #1227: refresh 签名已改为 refresh(force = false)（#1202 F-15 防轮询雪崩/切回前台强制刷新），规格不变：仍先查 r.ok 再解析。
  const refresh = html.slice(html.indexOf('async function refresh('), html.indexOf("document.querySelectorAll('[data-inbfilter]')"));
  assert.match(refresh, /if \(!r\.ok\) throw new Error\('状态接口返回 ' \+ r\.status\)/);
  assert.ok(refresh.indexOf('!r.ok') < refresh.indexOf('state = await r.json()'));
  assert.match(html, /if \(!r\.ok\) throw new Error\('告警读取失败（' \+ r\.status \+ '）'\)/);
});

test('成功后清除错误态：主刷新成功清总览/看板错误槽', () => {
  const refresh = html.slice(html.indexOf('async function refresh(')); // #1227 同上：签名带 force 参数
  assert.match(refresh, /clearErrorState\('ov-error'\); clearErrorState\('board-error'\);/);
  const api = loadErrorFns();
  api.showErrorState('x', { title: 't', error: new Error('e') });
  assert.match(api.els.x.innerHTML, /error-state/);
  api.clearErrorState('x');
  assert.equal(api.els.x.innerHTML, '');
});

test('空状态与骨架屏不被误触发：模板互不串扰', () => {
  const api = loadErrorFns();
  const out = api.errorStateHtml({ title: 't', error: new Error('e'), retry: () => {}, retryKey: 'k' });
  assert.doesNotMatch(out, /empty-state|class="skel/);
  // 空状态仍走 #963 模板（看板空列/空目录），骨架仍由 finally 清除（#1033）
  assert.match(html, /emptyStateHtml\(\{ compact: true, icon: '◷', title: '暂无排队任务'/);
  assert.match(html, /function emptyStateHtml\(opts\)/);
  // #1227: finally 已扩为先复位 refreshInFlight 再清骨架（#1202 F-15），骨架仍在 finally 清除。
  assert.match(html, /finally \{ refreshInFlight = false; clearFirstPaintSkeleton\(\); \}/);
  // 文件管理：错误走错误模板，空/无匹配仍走空状态
  assert.match(html, /errorStateHtml\(\{ compact: true, title: s\.title[^}]*retryKey: 'fm-list' \}\)/);
  assert.match(html, /fmStateText\('empty'\)[\s\S]{0,200}emptyStateHtml/);
});

test('390 无横向溢出：max-width/断行/窄屏换行、无超宽固定宽度', () => {
  assert.match(errCss, /\.error-state\{[^}]*max-width:100%/);
  assert.match(errCss, /\.error-state__body\{[^}]*min-width:0/);
  assert.match(errCss, /\.error-state__reason\{[^}]*overflow-wrap:anywhere/);
  assert.match(errCss, /@media \(max-width:560px\)\{\.error-state\{flex-wrap:wrap\}/);
  assert.doesNotMatch(errCss.replace(/\/\*[\s\S]*?\*\//g, ''), /(?:^|[;{])width:\s*[4-9]\d\dpx/);
});
