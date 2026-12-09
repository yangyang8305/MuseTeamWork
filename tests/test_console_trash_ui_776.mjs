#!/usr/bin/env node
// 任务 #776：共享工作区回收站控制台界面测试。
// 用法：node --test tests/test_console_trash_ui_776.mjs
//   （默认测 ../work/console-ui-776.html；CONSOLE_HTML 可改测其他文件，
//    CONSOLE_HTML_BASELINE 指向 v91 基线，用于基线对照项。）
// 本地桩服务（127.0.0.1）模拟控制台服务端：/api/state、/api/ws、
// /api/ws/trash（含 restore / purge）等；无头 chrome-headless-shell
// 经 CDP 做 1600x900 高度与 390 溢出、渲染与交互断言。不联网、不碰现网。
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.CONSOLE_HTML
  || path.resolve(DIR, '../work/console-ui-776.html');
const BASELINE = process.env.CONSOLE_HTML_BASELINE
  || path.resolve(DIR, '../work/console-v91.html');

const LIMIT_OVERVIEW = 1080;
const LIMIT_OTHER = 1350;
const TABS = ['overview', 'alerts', 'audit', 'board', 'review',
  'inbox', 'project', 'outputs', 'workspace', 'usage'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// 桩数据
// ---------------------------------------------------------------------------
function trashFixture() {
  const now = Date.now();
  return [
    { path: 'reports/weekly.md', deletedAt: new Date(now - 2 * 3600 * 1000).toISOString(), size: 1234, sha256: '11'.repeat(32), trash: 'reports/weekly.md' },
    { path: 'notes/todo.txt', deletedAt: new Date(now - 8 * 24 * 3600 * 1000).toISOString(), size: 56, sha256: '22'.repeat(32), trash: 'notes/todo.txt' },
    { path: 'img/photo.png', deletedAt: new Date(now - 6 * 24 * 3600 * 1000).toISOString(), size: 98765, sha256: '33'.repeat(32), trash: 'img/photo.png' },
  ];
}
const STATE = {
  seq: 12345,
  counts: { total: 3, queued: 1, claimed: 1, done: 1, cancelled: 0 },
  agents: [
    { name: 'worker-01', displayName: 'worker-01', present: true, role: 'member', avatarUrl: null, currentTasks: [] },
    { name: 'worker-02', displayName: 'worker-02', present: true, role: 'member', avatarUrl: null, currentTasks: [] },
  ],
  usage: { alert_at_pct: 80, members: [
    { name: 'worker-01', week_pct: 10, extra: '剩余 90%', reset: '2026-12-14 09:00', asof: '2026-12-09 18:00' },
    { name: 'worker-02', week_pct: 20, extra: '剩余 80%', reset: '2026-12-14 09:00', asof: '2026-12-09 18:00' },
  ] },
  events: [],
  queued: [], claimed: [], done: [],
};
const WS_LIST = [
  { name: 'reports', type: 'dir' },
  { name: 'hello.txt', type: 'file', size: 42, mtime: new Date().toISOString() },
];

const stub = {
  htmlFile: HTML,
  trash: trashFixture(),
  trashFail: false,
  calls: [], // {method, path}
  wsHits: 0,
};
function sendJson(res, obj, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => resolve(b));
  });
}
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const p = u.pathname;
  stub.calls.push({ method: req.method, path: p + u.search });
  if (p === '/' || p === '/console.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(stub.htmlFile, 'utf-8'));
    return;
  }
  if (p === '/__test__/reset-trash') { stub.trash = trashFixture(); stub.trashFail = false; return sendJson(res, { ok: true }); }
  if (p === '/__test__/set-trash') {
    const body = await readBody(req);
    stub.trash = JSON.parse(body || '[]');
    stub.trashFail = false;
    return sendJson(res, { ok: true, n: stub.trash.length });
  }
  if (p === '/__test__/set-trash-fail') { stub.trashFail = true; return sendJson(res, { ok: true }); }
  if (p === '/__test__/serve') {
    const body = await readBody(req);
    const which = JSON.parse(body || '{}').file;
    stub.htmlFile = which === 'baseline' ? BASELINE : HTML;
    return sendJson(res, { ok: true, file: stub.htmlFile });
  }
  if (p === '/api/state') return sendJson(res, STATE);
  if (p === '/api/ws' && req.method === 'GET') { stub.wsHits += 1; return sendJson(res, WS_LIST); }
  if (p === '/api/ws/trash' && req.method === 'GET') {
    if (stub.trashFail) return sendJson(res, { error: 'boom' }, 500);
    return sendJson(res, stub.trash);
  }
  if (p === '/api/ws/trash/restore' && req.method === 'POST') {
    const rel = u.searchParams.get('path') || '';
    const i = stub.trash.findIndex((e) => e.path === rel);
    if (i < 0) return sendJson(res, { error: 'no trash entry' }, 404);
    const [e] = stub.trash.splice(i, 1);
    return sendJson(res, { restored: rel, size: e.size, sha256: e.sha256 });
  }
  if (p === '/api/ws/trash' && req.method === 'DELETE') {
    const rel = u.searchParams.get('path') || '';
    const i = stub.trash.findIndex((e) => e.path === rel);
    if (i < 0) return sendJson(res, { error: 'no trash entry' }, 404);
    stub.trash.splice(i, 1);
    return sendJson(res, { purged: rel });
  }
  if (p === '/api/ws/file') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end(''); return; }
  if (p === '/api/ws/usage') return sendJson(res, { totalBytes: 1024, files: 2, dirs: [] });
  if (p === '/api/review') return sendJson(res, { counts: { pending: 0, approved: 0, rejected: 0 }, pending: [], decided: [], ownerDecision: [] });
  if (p === '/api/gate') return sendJson(res, { pending: [] });
  if (p === '/api/inbox') return sendJson(res, []);
  if (p === '/api/templates' || p === '/api/profiles' || p === '/api/projects'
    || p === '/api/outputs' || p === '/api/diagnosis' || p === '/api/audit'
    || p === '/api/alerts/history' || p === '/api/alerts/silence'
    || p === '/api/usage/history' || p === '/api/channels') return sendJson(res, []);
  if (p === '/api/alerts') return sendJson(res, { alerts: [], history: [] });
  if (p === '/api/auto-reassign') return sendJson(res, { enabled: false, history: [] });
  if (p.startsWith('/api/')) return sendJson(res, {});
  res.writeHead(404);
  res.end('{}');
});

// ---------------------------------------------------------------------------
// CDP 驱动（Node 24 全局 WebSocket；只用标准库）
// ---------------------------------------------------------------------------
function findChrome() {
  const cands = [];
  if (process.env.CHROME_PATH) cands.push(process.env.CHROME_PATH);
  const home = os.homedir();
  for (const d of fs.readdirSync(path.join(home, '.cache/ms-playwright'))) {
    if (!d.startsWith('chromium_headless_shell-')) continue;
    cands.push(path.join(home, '.cache/ms-playwright', d, 'chrome-headless-shell-linux64', 'chrome-headless-shell'));
  }
  cands.push('/opt/meta-chromium/chrome');
  for (const n of ['chromium', 'google-chrome']) {
    try {
      const p = execFileSyncWhich(n);
      if (p) cands.push(p);
    } catch { /* ignore */ }
  }
  return cands.find((c) => c && fs.existsSync(c) && fs.accessSync(c, fs.constants.X_OK) === undefined);
}
function execFileSyncWhich(name) {
  try { return execFileSync('which', [name], { encoding: 'utf-8' }).trim() || null; }
  catch { return null; }
}
function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}
class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 0;
    this.pending = new Map();
    this.dialogs = 0;
    this.pageErrors = [];
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`CDP ${msg.error.message}`));
        else resolve(msg.result || {});
      } else if (msg.method === 'Page.javascriptDialogOpening') {
        this.dialogs += 1;
        this.call('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(JSON.stringify(msg.params.exceptionDetails).slice(0, 500));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        this.pageErrors.push('console.error: ' + JSON.stringify(msg.params.args).slice(0, 300));
      }
    };
  }
  ready() { return new Promise((resolve, reject) => { this.ws.onopen = resolve; this.ws.onerror = reject; }); }
  call(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`CDP 超时：${method}`)); }
      }, 30000);
    });
  }
  async evalJs(expr) {
    const r = await this.call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('页面 JS 报错：' + JSON.stringify(r.exceptionDetails).slice(0, 500));
    return r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

let baseUrl;
let chromeProc;
let chromeProfile;
let cdp;

async function postTest(pathname, body) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  return res.json();
}
async function gotoTab(tab) {
  await cdp.evalJs(`document.querySelector('[data-tab="${tab}"]').click()`);
  await sleep(700);
}

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const chrome = findChrome();
  assert.ok(chrome, '未找到可用的 Chromium（chrome-headless-shell 或 chrome）');
  const dbgPort = await freePort();
  chromeProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'trash-ui-776-'));
  chromeProc = spawn(chrome, [
    '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars',
    '--disable-features=LocalNetworkAccessChecks',
    `--remote-debugging-port=${dbgPort}`,
    `--user-data-dir=${chromeProfile}`,
    '--window-size=1600,900', 'about:blank',
  ], { stdio: 'ignore' });
  let wsUrl = null;
  const deadline = Date.now() + 20000;
  while (!wsUrl && Date.now() < deadline) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) wsUrl = page.webSocketDebuggerUrl;
    } catch { /* 未起 */ }
    if (!wsUrl) await sleep(200);
  }
  assert.ok(wsUrl, 'DevTools 端点 20 秒内未起来');
  cdp = new CDP(wsUrl);
  await cdp.ready();
  await cdp.call('Page.enable');
  await cdp.call('Runtime.enable');
  await cdp.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp.call('Page.navigate', { url: baseUrl + '/' });
  const readyDeadline = Date.now() + 15000;
  let ready = false;
  while (Date.now() < readyDeadline) {
    try { if (await cdp.evalJs('document.readyState') === 'complete') { ready = true; break; } } catch { /* 重试 */ }
    await sleep(300);
  }
  assert.ok(ready, '页面 15 秒内未加载完成');
  await sleep(1200); // 等首轮 /api/state + /api/ws 渲染
});

after(async () => {
  cdp && cdp.close();
  if (chromeProc) { try { chromeProc.kill(); } catch { /* ignore */ } }
  fs.rmSync(chromeProfile, { recursive: true, force: true });
  await new Promise((resolve) => server.close(resolve));
});

// ---------------------------------------------------------------------------
// 测试
// ---------------------------------------------------------------------------
test('1. 静态：新版含回收站界面标记（区、列表、接口、恢复/删除、清理状态）', () => {
  const html = fs.readFileSync(HTML, 'utf-8');
  for (const needle of [
    'id="ws-trash"', 'id="ws-trash-list"', 'id="ws-trash-refresh"',
    "fetch('/api/ws/trash')", '/api/ws/trash/restore', '/api/ws/trash?path=',
    'data-trash-restore', 'data-trash-purge', 'WS_TRASH_TTL_MS',
    '已超 7 天', '天后清理', 'loadWsTrash',
  ]) assert.ok(html.includes(needle), '缺标记：' + needle);
});

test('2. diff 只增不改：基线各行按序全在新版中，且每处新增块都含回收站标记', () => {
  const base = fs.readFileSync(BASELINE, 'utf-8').split('\n');
  const next = fs.readFileSync(HTML, 'utf-8').split('\n');
  // 子序列走查：基线行按序全在新版中（零删除、零改动），同时收集新增块。
  let j = 0;
  const blocks = [];
  let cur = [];
  const flush = () => { if (cur.length) { blocks.push(cur); cur = []; } };
  for (const line of base) {
    while (j < next.length && next[j] !== line) { cur.push(next[j]); j += 1; }
    assert.ok(j < next.length, '基线行在新版中缺失或被改动：' + line.slice(0, 120));
    flush();
    j += 1;
  }
  while (j < next.length) { cur.push(next[j]); j += 1; }
  flush();
  assert.ok(blocks.length > 0, '新版相对基线无新增行');
  const marker = /trash|回收站|已超 7 天|天后清理|WS_TRASH/i;
  for (const b of blocks) {
    assert.ok(b.some((l) => marker.test(l)),
      '新增块不含回收站标记（疑似无关改动）：' + b.slice(0, 3).join(' | ').slice(0, 200));
  }
});

test('3. 基线对照：v91 不含回收站界面（证明测试能检出改动）', async () => {
  const html = fs.readFileSync(BASELINE, 'utf-8');
  assert.ok(!html.includes('id="ws-trash"'), '基线不应有 #ws-trash');
  assert.ok(!html.includes("fetch('/api/ws/trash')"), '基线不应调 /api/ws/trash');
  await postTest('/__test__/serve', { file: 'baseline' });
  await cdp.call('Page.navigate', { url: baseUrl + '/' });
  await sleep(1200);
  assert.equal(await cdp.evalJs(`document.querySelector('#ws-trash')`), null, '基线渲染后不应有回收站区');
  await postTest('/__test__/serve', { file: 'new' });
  await cdp.call('Page.navigate', { url: baseUrl + '/' });
  await sleep(1200);
  assert.ok(await cdp.evalJs(`!!document.querySelector('#ws-trash')`), '切回新版后应有回收站区');
});

test('4. 1600x900：各页高度在限值内（总览≤1080，其余≤1350）', async () => {
  await postTest('/__test__/reset-trash');
  await cdp.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  const over = [];
  for (const tab of TABS) {
    await gotoTab(tab);
    const h = await cdp.evalJs('document.documentElement.scrollHeight');
    const limit = tab === 'overview' ? LIMIT_OVERVIEW : LIMIT_OTHER;
    if (h > limit) over.push(`${tab}: ${h} > ${limit}`);
  }
  assert.deepEqual(over, [], '超限页：' + over.join('; '));
});

test('5. 390：工作区页无横向溢出', async () => {
  await postTest('/__test__/reset-trash');
  await cdp.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(300);
  for (const tab of ['workspace', 'overview']) {
    await gotoTab(tab);
    const sw = await cdp.evalJs('document.documentElement.scrollWidth');
    const iw = await cdp.evalJs('window.innerWidth');
    assert.ok(sw <= iw, `${tab} 横向溢出：scrollWidth ${sw} > innerWidth ${iw}`);
  }
  await gotoTab('workspace');
  const bad = await cdp.evalJs(`[...document.querySelectorAll('.trash-row')].filter(el => el.getBoundingClientRect().right > 390.5).length`);
  assert.equal(bad, 0, '回收站行超出 390 视口');
  await cdp.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
});

test('6. 回收站渲染：条目字段与清理状态', async () => {
  await postTest('/__test__/reset-trash');
  await gotoTab('workspace');
  const rows = await cdp.evalJs(`document.querySelectorAll('.trash-row').length`);
  assert.equal(rows, 3, '应渲染 3 条回收站条目，实际 ' + rows);
  const text = await cdp.evalJs(`document.querySelector('#ws-trash-list').innerText`);
  assert.ok(text.includes('reports/weekly.md'), '应列出原路径 reports/weekly.md');
  assert.ok(text.includes('1234 字节'), '应列出大小 1234 字节');
  assert.ok(text.includes('11'.repeat(32)), '应列出完整 sha256');
  assert.ok(text.includes('已超 7 天 · 待清理'), '超 7 天条目应标清理状态');
  assert.ok(/天后清理/.test(text), '7 天内条目应标几天后清理');
  assert.ok((await cdp.evalJs(`document.querySelector('#ws-trash-count').textContent`)).includes('3'), '计数应为共 3 条');
  const overdueBadge = await cdp.evalJs(`[...document.querySelectorAll('.trash-row')].find(r => r.innerText.includes('notes/todo.txt')).querySelector('.badge--warn') !== null`);
  assert.ok(overdueBadge, '超 7 天条目应用 badge--warn 徽标');
});

test('7. 一键恢复：调 POST restore，条目消失，文件列表重载', async () => {
  await postTest('/__test__/reset-trash');
  await gotoTab('workspace');
  stub.calls.length = 0;
  const wsBefore = stub.wsHits;
  await cdp.evalJs(`document.querySelector('[data-trash-restore="reports/weekly.md"]').click()`);
  await sleep(900);
  const restoreCall = stub.calls.find((c) => c.method === 'POST' && c.path.startsWith('/api/ws/trash/restore') && c.path.includes('reports%2Fweekly.md'));
  assert.ok(restoreCall, '应调 POST /api/ws/trash/restore?path=reports/weekly.md，实际：' + JSON.stringify(stub.calls));
  assert.equal(await cdp.evalJs(`document.querySelectorAll('.trash-row').length`), 2, '恢复后回收站应剩 2 条');
  assert.ok((await cdp.evalJs(`document.querySelector('#ws-trash-msg').textContent`)).includes('已恢复'), '应提示已恢复');
  assert.ok(stub.wsHits > wsBefore, '恢复后应重载工作区文件列表');
});

test('8. 彻底删除：confirm 确认后调 DELETE，条目消失', async () => {
  await postTest('/__test__/reset-trash');
  await gotoTab('workspace');
  stub.calls.length = 0;
  const dialogsBefore = cdp.dialogs;
  await cdp.evalJs(`document.querySelector('[data-trash-purge="notes/todo.txt"]').click()`);
  await sleep(900);
  assert.ok(cdp.dialogs > dialogsBefore, '彻底删除应弹出确认框');
  const delCall = stub.calls.find((c) => c.method === 'DELETE' && c.path.startsWith('/api/ws/trash') && c.path.includes('notes%2Ftodo.txt'));
  assert.ok(delCall, '应调 DELETE /api/ws/trash?path=notes/todo.txt，实际：' + JSON.stringify(stub.calls));
  assert.equal(await cdp.evalJs(`document.querySelectorAll('.trash-row').length`), 2, '删除后回收站应剩 2 条');
  assert.ok((await cdp.evalJs(`document.querySelector('#ws-trash-msg').textContent`)).includes('已彻底删除'), '应提示已彻底删除');
});

test('9. 空回收站与读取失败：空态与错误态', async () => {
  await postTest('/__test__/set-trash', []);
  await cdp.evalJs(`document.querySelector('#ws-trash-refresh').click()`);
  await sleep(700);
  assert.ok((await cdp.evalJs(`document.querySelector('#ws-trash-list').innerText`)).includes('回收站是空的'), '空回收站应显示空态');
  await postTest('/__test__/set-trash-fail');
  await cdp.evalJs(`document.querySelector('#ws-trash-refresh').click()`);
  await sleep(700);
  assert.ok((await cdp.evalJs(`document.querySelector('#ws-trash-list').innerText`)).includes('回收站读取失败'), '接口 500 应显示读取失败');
  await postTest('/__test__/reset-trash');
});

test('11. 条目多时页高仍受限：30 条回收站条目，列表内部滚动', async () => {
  const now = Date.now();
  const many = Array.from({ length: 30 }, (_, i) => ({
    path: `bulk/file-${String(i).padStart(2, '0')}.txt`,
    deletedAt: new Date(now - (i % 9 + 1) * 24 * 3600 * 1000).toISOString(),
    size: 100 + i, sha256: String(i).padStart(2, '0').repeat(32), trash: `bulk/file-${String(i).padStart(2, '0')}.txt`,
  }));
  await postTest('/__test__/set-trash', many);
  await cdp.evalJs(`document.querySelector('#ws-trash-refresh').click()`);
  await sleep(800);
  assert.equal(await cdp.evalJs(`document.querySelectorAll('.trash-row').length`), 30, '30 条应全在 DOM 中');
  const listScroll = await cdp.evalJs(`(() => { const el = document.querySelector('#ws-trash-list'); return { sh: el.scrollHeight, ch: el.clientHeight }; })()`);
  assert.ok(listScroll.sh > listScroll.ch, `回收站列表应内部滚动（scrollHeight ${listScroll.sh} > clientHeight ${listScroll.ch}）`);
  const docH = await cdp.evalJs('document.documentElement.scrollHeight');
  const contentH = await cdp.evalJs(`document.querySelector('.content').scrollHeight`);
  assert.ok(docH <= LIMIT_OTHER && contentH <= LIMIT_OTHER, `30 条时工作区页高仍应在限值内：document=${docH} content=${contentH}（限 ${LIMIT_OTHER}）`);
  await postTest('/__test__/reset-trash');
});

test('10. 内联脚本语法：node --check 通过，且页面无 JS 报错', async () => {
  const html = fs.readFileSync(HTML, 'utf-8');
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m, '应有且仅有一段内联脚本');
  const tmp = path.join(os.tmpdir(), `trash-ui-776-inline-${process.pid}.js`);
  fs.writeFileSync(tmp, m[1]);
  await new Promise((resolve, reject) => {
    execFile(process.execPath, ['--check', tmp], (err) => {
      fs.rmSync(tmp, { force: true });
      if (err) reject(new Error('node --check 未通过：' + err.message));
      else resolve();
    });
  });
  assert.deepEqual(cdp.pageErrors, [], '页面 JS 报错：' + cdp.pageErrors.join(' | '));
});
