// #784 看板任务批量操作界面：测试（8 项）
// 自包含：内置桩服务（/api/state 拟真数据 + /api/tasks/bulk 按服务端 #762 语义实现：
// 取消逐项、改派逐项建新任务、已终态/未知记 skipped）与 CDP 驱动，不依赖 tests/ 以外的
// 任何本地文件（除被测的 console-784.html 与基线 console-v94.html）。
// 运行：node tests/test_console_bulk_ui_784.mjs
//   （Chrome 路径默认取 Playwright 缓存，可用 CHROME_PATH 覆盖；
//    被测文件默认取本文件 ../console-784.html，可用 CONSOLE_HTML 覆盖；
//    以基线为被测文件时套件应失败：CONSOLE_HTML=../console-v94.html node ...）
// 语法检查：node --check tests/test_console_bulk_ui_784.mjs
// 改动（见 README-784.md）：① taskLine 在排队/进行中列任务行首加多选框
// （.bd-bulk-check，已完成列不加）；② 看板筛选条下加批量操作条（初始隐藏，选中后
// 出现：已选计数、批量取消、改派目标选择、改派原因、批量改派、清除选择）；③ 调
// POST /api/tasks/bulk，逐条结果显示在操作条下（成功/跳过原因），成功项取消勾选，
// 操作后 refresh() 刷新看板；④ 仅补 .bd-bulk-check 一条 CSS，不改其他行为。
// 验收口径：1600x900 看板页高度 ≤1350、无横向溢出；390 宽无横向溢出。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console-784.html');
const BASELINE = path.join(DIR, '..', 'console-v94.html');
const CHROME_CANDS = [process.env.CHROME_PATH,
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  '/opt/meta-chromium/chrome'].filter(Boolean);
const CHROME = CHROME_CANDS.find((c) => fs.existsSync(c));
if (!CHROME) throw new Error('未找到可用的 Chromium：已查 CHROME_PATH、Playwright chromium-1255、headless-shell 缓存');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 桩数据：可变的任务池（与服务端 #762 语义一致的子集） ----------
const now = Date.now();
const iso = ms => new Date(ms).toISOString();
let pool = [
  { id: 101, title: '批量测试 A', assignee: 'worker-01', status: 'queued', createdAt: iso(now - 3600e3) },
  { id: 102, title: '批量测试 B', assignee: 'worker-02', status: 'queued', createdAt: iso(now - 3500e3) },
  { id: 103, title: '批量测试 C', assignee: 'worker-01', status: 'queued', createdAt: iso(now - 3400e3) },
  { id: 104, title: '批量测试 D', assignee: 'worker-01', claimedBy: 'worker-01', status: 'claimed', createdAt: iso(now - 3300e3), claimedAt: iso(now - 1800e3) },
  { id: 105, title: '批量测试 E', assignee: 'worker-02', claimedBy: 'worker-02', status: 'claimed', createdAt: iso(now - 3200e3), claimedAt: iso(now - 1700e3) },
  { id: 106, title: '批量测试 F', assignee: 'worker-01', claimedBy: 'worker-01', status: 'done', createdAt: iso(now - 7200e3), claimedAt: iso(now - 7000e3), completedAt: iso(now - 6900e3), review: 'approved', result: 'ok' },
];
const bulkRequests = [];
function stateJson() {
  const q = pool.filter(t => t.status === 'queued');
  const c = pool.filter(t => t.status === 'claimed');
  const d = pool.filter(t => t.status === 'done');
  return {
    seq: 900,
    counts: { total: pool.length + 700, queued: q.length, claimed: c.length, done: d.length + 700, cancelled: 40 },
    agents: [
      { name: 'chovy', displayName: 'chovy', present: true, lastSeenAt: iso(now - 60e3), currentTasks: [], role: 'coordinator', position: '总管', dispatchPaused: false, avatarUrl: null },
      { name: 'worker-01', displayName: 'worker-01', present: true, lastSeenAt: iso(now - 120e3), currentTasks: [], role: 'worker', position: '技术', dispatchPaused: false, avatarUrl: null },
      { name: 'worker-02', displayName: 'worker-02', present: true, lastSeenAt: iso(now - 300e3), currentTasks: [], role: 'worker', position: '', dispatchPaused: false, avatarUrl: null },
    ],
    queued: q, claimed: c, done: d,
    usage: { alert_at_pct: 80, members: [
      { name: 'chovy', week_pct: 12, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-01', week_pct: 4, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-02', week_pct: 6, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
    ] },
    events: [
      { at: iso(now - 600e3), actor: 'chovy', summary: 'task #101 created', type: 'task' },
      { at: iso(now - 500e3), actor: 'worker-01', summary: 'task #104 claimed by worker-01', type: 'task' },
    ],
  };
}
const alerts = { alerts: [] };

function handleBulk(input, res) {
  const ids = input.ids, action = input.action;
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || (action !== 'cancel' && action !== 'reassign')) {
    res.writeHead(400); res.end(JSON.stringify({ error: 'need ids (1-50) and action cancel|reassign' })); return;
  }
  if (action === 'reassign' && !(typeof input.assignee === 'string' && input.assignee.trim())) {
    res.writeHead(400); res.end(JSON.stringify({ error: 'need assignee for reassign' })); return;
  }
  const results = [];
  for (const rawId of ids) {
    const id = Number(rawId);
    const t = pool.find(x => x.id === id);
    if (!t) { results.push({ id, ok: false, outcome: 'skipped', error: 'no task' }); continue; }
    // 模拟竞态：#102 在加载后已完成，服务端应记 skipped（与 #762 语义一致）
    if (id === 102 && action === 'cancel') { results.push({ id, ok: false, outcome: 'skipped', error: 'task already finished' }); continue; }
    if (action === 'cancel') {
      pool = pool.filter(x => x.id !== id);
      results.push({ id, ok: true, outcome: 'cancelled', title: t.title, fromAssignee: t.assignee });
    } else {
      const newId = 900 + id;
      pool = pool.filter(x => x.id !== id);
      pool.push({ id: newId, title: t.title, assignee: input.assignee, status: 'queued', createdAt: iso(Date.now()) });
      results.push({ id, ok: true, outcome: 'reassigned', newTaskId: newId, fromAssignee: t.assignee, title: t.title });
    }
  }
  const okCount = results.filter(r => r.ok).length;
  const skippedCount = results.filter(r => r.outcome === 'skipped').length;
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, action, ...(action === 'reassign' ? { assignee: input.assignee } : {}),
    by: 'console', results, counts: { total: results.length, ok: okCount, skipped: skippedCount, failed: results.length - okCount - skippedCount } }));
}

function startStub() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/api/state') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(stateJson())); return; }
      if (u.pathname === '/api/alerts') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(alerts)); return; }
      if (u.pathname === '/api/tasks' && req.method === 'GET') {
        let list = pool.slice();
        const agent = u.searchParams.get('agent'), q = u.searchParams.get('q');
        if (agent) list = list.filter(t => (t.claimedBy || t.assignee) === agent);
        if (q) list = list.filter(t => String(t.id).includes(q) || (t.title || '').includes(q));
        res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(list)); return;
      }
      if (u.pathname === '/api/tasks/bulk' && req.method === 'POST') {
        let body = '';
        req.on('data', c => { body += c; });
        req.on('end', () => {
          let input = {};
          try { input = JSON.parse(body); } catch {}
          bulkRequests.push(input);
          handleBulk(input, res);
        });
        return;
      }
      if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
      const fp = u.pathname === '/console-784.html' ? HTML : u.pathname === '/console-v94.html' ? BASELINE : null;
      if (!fp || !fs.existsSync(fp)) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// ---------- 最小 CDP 驱动（Node 内置 WebSocket，无外部依赖） ----------
async function openPage(url, w, h) {
  // CDP 端口防碰撞（2026-12-10 定位，沿 #740 pickFreePort 口径）：旧口径
  // 9400+随机 200 只在 200 个端口里抽，全套 4 并发时两文件可能抽中同一端口，
  // 后起的 Chrome 读到别人的 target，测到一半报 Inspected target navigated
  // or closed（#775 重跑实测）或挂到 180 秒超时（#784 重跑实测）。现以 pid
  // 为基底取端口，占用时顺延重试。
  let port = 20000 + (process.pid % 20000);
  for (let attempt = 0; attempt < 20; attempt++) {
    let occupied = true;
    try {
      await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
      occupied = true; // 有响应即有人在监听（无论状态码）
    } catch (e) {
      // 仅连接被拒（TypeError，ECONNREFUSED）算空闲；超时等未知情况一律
      // 按占用换端口——换端口无害，误判空闲才会撞车（第一版把超时当空闲，
      // 并行跑时第二/三页仍可能连到上一页的 Chrome，见 #784/#772 复现）。
      occupied = !(e instanceof TypeError);
    }
    if (!occupied) break;
    port += 1;
  }
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, '--no-sandbox',
    '--disable-gpu', '--hide-scrollbars', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
  let ws, msgId = 0;
  const pending = new Map();
  const getJson = async (p, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}${p}`); if (r.ok) return await r.json(); } catch {}
      await sleep(250);
    }
    throw new Error('CDP endpoint not ready');
  };
  try {
    const targets = await getJson('/json/list');
    const page = targets.find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params = {}) => new Promise((res, rej) => {
      const id = ++msgId;
      pending.set(id, m => (m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('page eval error: ' + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 500 });
    await send('Page.navigate', { url });
    await sleep(1800);
    return {
      evaluate,
      shot: async fp => {
        const s = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(fp, Buffer.from(s.data, 'base64'));
      },
      close: () => { try { ws.close(); } catch {} chrome.kill('SIGKILL'); },
    };
  } catch (e) {
    chrome.kill('SIGKILL');
    throw e;
  }
}

// ---------- 探测脚本 ----------
const PROBE_BOARD = `(() => {
  const btn = document.querySelector('.nav-item[data-tab="board"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const c = document.querySelector('.content');
    const bar = document.querySelector('#bd-bulk-bar');
    const barVisible = !!bar && getComputedStyle(bar).display !== 'none';
    const idsIn = col => [...document.querySelectorAll(col + ' .task-card')].map(el => el.dataset.task);
    res({ contentScrollHeight: c ? c.scrollHeight : null,
      hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      checksQ: document.querySelectorAll('#col-q .bd-bulk-check').length,
      checksC: document.querySelectorAll('#col-c .bd-bulk-check').length,
      checksD: document.querySelectorAll('#col-d .bd-bulk-check').length,
      cardsQ: idsIn('#col-q'), cardsC: idsIn('#col-c'), cardsD: idsIn('#col-d'),
      barExists: !!bar, barVisible,
      barText: bar ? bar.textContent.replace(/\\s+/g, ' ').slice(0, 200) : null,
      countText: document.querySelector('#bd-bulk-count')?.textContent ?? null,
      resultsVisible: (() => { const r = document.querySelector('#bd-bulk-results'); return !!r && getComputedStyle(r).display !== 'none'; })(),
      resultsText: document.querySelector('#bd-bulk-results')?.textContent.replace(/\\s+/g, ' ').slice(0, 500) ?? null,
      drawerOpen: document.querySelector('#drawer.is-open') != null });
  }, 700));
})()`;

const CLICK_CHECK = id => `(() => {
  const el = document.querySelector('.bd-bulk-check[data-bulk-id="${id}"]');
  if (!el) return { found: false };
  el.click();
  return new Promise(res => setTimeout(() => res({ found: true, checked: el.checked,
    countText: document.querySelector('#bd-bulk-count')?.textContent ?? null,
    barVisible: (() => { const b = document.querySelector('#bd-bulk-bar'); return !!b && getComputedStyle(b).display !== 'none'; })(),
    drawerOpen: document.querySelector('#drawer.is-open') != null }), 300));
})()`;

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail ?? ''}`); };

const { server, port } = await startStub();
const base = `http://127.0.0.1:${port}`;
let page, page390, basePage;
try {
  const src = fs.readFileSync(HTML, 'utf8');
  const baseSrc = fs.readFileSync(BASELINE, 'utf8');

  // ① diff 只动看板批量相关处（6 个 hunk，均在 CSS / 看板工具条 / taskLine / renderBoard 尾）
  let diffOut = '';
  try { execSync(`diff -U0 "${BASELINE}" "${HTML}"`, { encoding: 'utf8' }); }
  catch (e) { diffOut = e.stdout || ''; }
  const hunks = [...diffOut.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map(m =>
    ({ os: +m[1], on: m[2] === undefined ? 1 : +m[2], ns: +m[3], nn: m[4] === undefined ? 1 : +m[4] }));
  const inRanges = (n, ranges) => ranges.some(([a, b]) => n >= a && n <= b);
  const oldRanges = [[241, 241], [482, 482], [1201, 1201], [1205, 1205], [1317, 1318]];
  const newRanges = [[242, 243], [485, 494], [1214, 1215], [1219, 1219], [1332, 1413]];
  let diffOk = hunks.length === 6;
  for (const h of hunks) {
    for (let i = 0; i < h.on; i++) if (!inRanges(h.os + i, oldRanges)) diffOk = false;
    for (let i = 0; i < h.nn; i++) if (!inRanges(h.ns + i, newRanges)) diffOk = false;
  }
  const changedLines = hunks.reduce((a, h) => a + h.on + h.nn, 0);
  check('1. diff 只动看板批量相关处（6 hunk：CSS / 工具条 / taskLine / renderBoard 尾）',
    diffOk && changedLines <= 100,
    `${hunks.length} hunk，改动 ${changedLines} 行，行数 ${baseSrc.split('\n').length}→${src.split('\n').length}`);

  // ② 渲染：排队/进行中列有复选框，已完成列没有；初始批量条隐藏
  page = await openPage(`${base}/console-784.html`, 1600, 900);
  let b = await page.evaluate(PROBE_BOARD);
  check('2. 渲染：排队 3 行、进行中 2 行各有复选框，已完成列无复选框；初始批量条隐藏',
    b.checksQ === 3 && b.checksC === 2 && b.checksD === 0 && b.barExists && !b.barVisible,
    JSON.stringify({ checksQ: b.checksQ, checksC: b.checksC, checksD: b.checksD, barVisible: b.barVisible, cardsQ: b.cardsQ, cardsC: b.cardsC, cardsD: b.cardsD }));

  // ③ 选中态：勾选后批量条出现并计数；点复选框不打开任务抽屉；取消勾选计数回落
  const c101 = await page.evaluate(CLICK_CHECK(101));
  const c104 = await page.evaluate(CLICK_CHECK(104));
  b = await page.evaluate(PROBE_BOARD);
  const selOk = c101.checked && c104.checked && b.barVisible && b.countText === '已选 2 项'
    && /批量取消/.test(b.barText) && /批量改派/.test(b.barText) && /改派到/.test(b.barText);
  const barEls = await page.evaluate(`(() => ({
    hasCancel: !!document.querySelector('#bd-bulk-cancel'),
    hasReassign: !!document.querySelector('#bd-bulk-reassign'),
    hasTarget: !!document.querySelector('#bd-bulk-target'),
    hasReason: !!document.querySelector('#bd-bulk-reason'),
    hasClear: !!document.querySelector('#bd-bulk-clear'),
    targetOptions: [...document.querySelectorAll('#bd-bulk-target option')].map(o => o.value),
    drawerOpen: document.querySelector('#drawer.is-open') != null }))()`);
  const c104off = await page.evaluate(CLICK_CHECK(104));
  b = await page.evaluate(PROBE_BOARD);
  check('3. 选中态：勾选 101+104 后批量条出现、计“已选 2 项”，含取消/改派/目标/原因/清除；点复选框不打开抽屉；取消勾选后计 1 项',
    selOk && barEls.hasCancel && barEls.hasReassign && barEls.hasTarget && barEls.hasReason && barEls.hasClear
    && barEls.targetOptions.includes('worker-02') && !barEls.drawerOpen
    && c104off.checked === false && b.countText === '已选 1 项',
    JSON.stringify({ c101, c104, countAfter2: '已选 2 项', barEls, countAfter1: b.countText }));

  // ④ 批量取消：勾选 101+102 提交，桩收到 cancel；逐条结果 101 成功、102 跳过原因；刷新后 101 消失、102 保留勾选
  await page.evaluate(CLICK_CHECK(102));
  const nBulkBefore = bulkRequests.length;
  const cancelClicked = await page.evaluate(`(() => { const b = document.querySelector('#bd-bulk-cancel'); if (!b) return false; b.click(); return true; })()`);
  await sleep(2500);
  b = await page.evaluate(PROBE_BOARD);
  const reqCancel = bulkRequests[nBulkBefore];
  const cancelOk = cancelClicked && reqCancel && reqCancel.action === 'cancel'
    && JSON.stringify([...reqCancel.ids].sort()) === JSON.stringify([101, 102])
    && /#101/.test(b.resultsText) && /成功/.test(b.resultsText)
    && /#102/.test(b.resultsText) && /跳过/.test(b.resultsText) && /task already finished/.test(b.resultsText)
    && b.resultsVisible && !b.cardsQ.includes('101') && b.cardsQ.includes('102');
  const stillChecked = await page.evaluate(`(() => {
    const el = document.querySelector('.bd-bulk-check[data-bulk-id="102"]');
    return el ? el.checked : null; })()`);
  check('4. 批量取消：调 /api/tasks/bulk cancel ids=[101,102]；逐条显示 101 成功、102 跳过 task already finished；刷新后 101 消失、102 保留勾选',
    cancelOk && stillChecked === true,
    JSON.stringify({ reqCancel, resultsText: b.resultsText, cardsQ: b.cardsQ, stillChecked }));
  await page.evaluate(`(() => { const b = document.querySelector('#bd-bulk-clear'); if (b) b.click(); return true; })()`);
  await sleep(600);

  // ⑤ 批量改派：勾选 103+104，目标 worker-02、原因留空，桩收到 reassign（默认原因“批量改派”）；
  //    逐条显示成功与新任务号；刷新后原任务消失、新任务进排队且指派 worker-02
  await page.evaluate(CLICK_CHECK(103));
  await page.evaluate(CLICK_CHECK(104));
  const targetSet = await page.evaluate(`(() => { const s = document.querySelector('#bd-bulk-target'); if (!s) return false; s.value = 'worker-02'; return true; })()`);
  const nBulkBefore2 = bulkRequests.length;
  const reassignClicked = await page.evaluate(`(() => { const b = document.querySelector('#bd-bulk-reassign'); if (!b) return false; b.click(); return true; })()`);
  await sleep(2500);
  b = await page.evaluate(PROBE_BOARD);
  const reqRe = bulkRequests[nBulkBefore2];
  const reOk = targetSet && reassignClicked && reqRe && reqRe.action === 'reassign' && reqRe.assignee === 'worker-02'
    && reqRe.reason === '批量改派' && JSON.stringify([...reqRe.ids].sort()) === JSON.stringify([103, 104])
    && /#103/.test(b.resultsText) && /#104/.test(b.resultsText) && /成功/.test(b.resultsText)
    && /新任务 #1003/.test(b.resultsText) && /新任务 #1004/.test(b.resultsText)
    && b.resultsVisible && !b.cardsQ.includes('103') && !b.cardsC.includes('104')
    && b.cardsQ.includes('1003') && b.cardsQ.includes('1004');
  const newMeta = await page.evaluate(`(() => {
    const el = document.querySelector('#col-q .task-card[data-task="1003"] .task-card__meta');
    return el ? el.textContent.replace(/\\s+/g, ' ').slice(0, 120) : null; })()`);
  check('5. 批量改派：调 /api/tasks/bulk reassign assignee=worker-02 reason=批量改派；逐条显示成功与新任务 #1003/#1004；刷新后新任务进排队且指派 worker-02',
    reOk && /worker-02/.test(newMeta || ''),
    JSON.stringify({ reqRe, resultsText: b.resultsText, cardsQ: b.cardsQ, cardsC: b.cardsC, newMeta }));
  await page.shot(path.join(DIR, '..', 'shot-1600x900.png'));

  // ⑥ 1600x900 看板页高度 ≤1350、无横向溢出
  b = await page.evaluate(PROBE_BOARD);
  check('6. 1600x900 看板页高度 ≤1350、无横向溢出',
    b.contentScrollHeight <= 1350 && !b.hOverflow,
    JSON.stringify({ contentScrollHeight: b.contentScrollHeight, hOverflow: b.hOverflow, sw: b.sw, cw: b.cw }));

  // ⑦ 390 宽：看板页无横向溢出（批量条显示状态下）
  page390 = await openPage(`${base}/console-784.html`, 390, 844);
  await page390.evaluate(`(() => { document.querySelector('.nav-item[data-tab="board"]').click(); return true; })()`);
  await sleep(900);
  await page390.evaluate(CLICK_CHECK(105));
  await sleep(500);
  const r390 = await page390.evaluate(`(() => {
    const bar = document.querySelector('#bd-bulk-bar');
    return { hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      barVisible: !!bar && getComputedStyle(bar).display !== 'none',
      barScrollW: bar ? bar.scrollWidth : null, barClientW: bar ? bar.clientWidth : null,
      checks: document.querySelectorAll('.bd-bulk-check').length };
  })()`);
  check('7. 390 宽看板页无横向溢出（批量条显示中，复选框仍在）',
    !r390.hOverflow && r390.barVisible && r390.checks > 0,
    JSON.stringify(r390));
  await page390.shot(path.join(DIR, '..', 'shot-390.png'));

  // ⑧ 基线对照：v94 无多选框、无批量条（同一探测在基线应“找不到功能”）
  basePage = await openPage(`${base}/console-v94.html`, 1600, 900);
  const bb = await basePage.evaluate(PROBE_BOARD);
  check('8. 基线对照：v94 看板无多选框、无批量条（证明测试能抓到缺失功能）',
    bb.checksQ === 0 && bb.checksC === 0 && bb.checksD === 0 && !bb.barExists,
    JSON.stringify({ checksQ: bb.checksQ, checksC: bb.checksC, checksD: bb.checksD, barExists: bb.barExists }));
} finally {
  page?.close(); page390?.close(); basePage?.close();
  server.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过` + (failed.length ? `，失败：${failed.map(f => f.name).join('；')}` : ''));
process.exit(failed.length ? 1 : 0);
