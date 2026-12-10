// #775 顶部横幅合并为一条低权重信息条：横幅测试（10 项）
// 自包含：内置桩服务（/api/state 拟真数据：3 成员 / 80 条动态 / 4 告警，
// 其中 2 条为用量突增）与 CDP 驱动，不依赖 tests/ 以外的任何本地文件
// （除被测的 console-775.html 与基线 console-v91.html）。
// 运行：node tests/test_console_banner_775.mjs
//   （Chrome 路径默认取 Playwright 缓存，可用 CHROME_PATH 覆盖；
//    被测文件默认取本文件 ../console-775.html，可用 CONSOLE_HTML 覆盖；
//    以基线为被测文件时套件应失败：node ... 前加 CONSOLE_HTML=../console-v91.html）
// 语法检查：node --check tests/test_console_banner_775.mjs
// 改动（见 README-775.md）：① .notice 各级底色由色块 tint（warn-bg / bad-bg /
// rgba(63,97,136,.09)）改为浅底 var(--surface-2)，级别只靠左侧 3px 色条与
// 级别文字区分，字号与配色不变、无新增色值；② renderAlertbar 不再按页过滤，
// 全部告警（含用量突增）并入顶部唯一汇总条，仅供该过滤存在的 visiblePane()
// 一并删除；③ usageSpikeHtml 的突增明细不再挂 .notice 横幅，改为普通
// .line-item 明细行（成员、上涨点数、detail 文本与 #435 去重逻辑不变）。
// 高度口径：除 usage / member 外的 11 个导航页按限值断言；usage 页含 80 条
// 「最近动态」长列表、member 详情页含多个编辑区块，v91 基线本身已超 1350
// （usage 2951、member 1737，#760/#772 已记录），纯横幅收敛不改布局，故这两页
// 断言为“不高于基线 5%”并记录两边数值。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console-775.html');
const BASELINE = path.join(DIR, '..', 'console-v91.html');
const CHROME_CANDS = [process.env.CHROME_PATH,
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  '/opt/meta-chromium/chrome'].filter(Boolean);
const CHROME = CHROME_CANDS.find((c) => fs.existsSync(c));
if (!CHROME) throw new Error('未找到可用的 Chromium：已查 CHROME_PATH、Playwright chromium-1255、headless-shell 缓存');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 桩数据（与 #772 实测一致：3 成员 / 80 条动态；告警 4 条，其中 2 条用量突增） ----------
const now = Date.now();
const iso = ms => new Date(ms).toISOString();
const summaries = [
  i => `task #${700 + i} completed`,
  i => `task #${700 + i} claimed by worker-01`,
  i => `task #${700 + i}: UI 收敛与折叠复核`,
  i => `worker-01 wrote demo/fleetcalc/main.py (${1200 + i * 7} chars)`,
  i => `chovy -> worker-01 (#${800 + i})`,
  i => `task #${700 + i} cancelled`,
];
const actors = ['chovy', 'worker-01', 'worker-02'];
const state = {
  seq: 812,
  counts: { total: 772, queued: 11, claimed: 4, done: 700, cancelled: 40 },
  agents: [
    { name: 'chovy', displayName: 'chovy', present: true, lastSeenAt: iso(now - 60e3), currentTasks: [{ id: 754, title: '协调舰队任务' }], role: 'coordinator', position: '总管', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-01', displayName: 'worker-01', present: true, lastSeenAt: iso(now - 120e3), currentTasks: [{ id: 775, title: 'UI：顶部横幅合并为一条低权重信息条' }], role: 'worker', position: '技术', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-02', displayName: 'worker-02', present: true, lastSeenAt: iso(now - 300e3), currentTasks: [], role: 'worker', position: '', dispatchPaused: false, avatarUrl: null },
  ],
  usage: {
    alert_at_pct: 80,
    members: [
      { name: 'chovy', week_pct: 12, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-01', week_pct: 4, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-02', week_pct: 6, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
    ],
  },
  events: Array.from({ length: 80 }, (_, k) => {
    const i = 79 - k;
    return { at: iso(now - (80 - i) * 7 * 60 * 1000 - 3 * 60 * 1000), actor: actors[i % 3], summary: summaries[i % summaries.length](i), type: 'task' };
  }),
};
const alerts = { alerts: [
  { level: 'critical', title: 'worker-02 用量接近警戒线', detail: '本周用量 82%' },
  { level: 'warning', title: '中转延迟偏高', detail: '最近 10 分钟平均 1.8s' },
  // 用量突增两条：worker-01 的 detail 与派生行完全相同（#435 只留派生行），
  // worker-02 的 detail 除派生句外还有补充（只留 detail 行）
  { level: 'warning', kind: '用量突增', agent: 'worker-01', title: '用量突增', detail: '本周用量上涨 12 个百分点' },
  { level: 'warning', kind: '用量突增', agent: 'worker-02', title: '用量突增', detail: '本周用量上涨 9 个百分点，另有夜间任务集中' },
] };

function startStub() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/api/state') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(state)); return; }
      if (u.pathname === '/api/alerts') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(alerts)); return; }
      if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
      const fp = u.pathname === '/console-775.html' ? HTML : u.pathname === '/console-v91.html' ? BASELINE : null;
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
const PROBE_PAGE = tab => `(() => {
  const btn = document.querySelector('.nav-item[data-tab="${tab}"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const c = document.querySelector('.content');
    const bar = document.querySelector('#alertbar .notice');
    const barStyle = bar ? getComputedStyle(bar) : null;
    const spikeBox = document.querySelector('#usage-spike');
    res({ tab: '${tab}', contentScrollHeight: c ? c.scrollHeight : null,
      hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      notices: document.querySelectorAll('.notice').length,
      barBg: barStyle?.backgroundColor, barLevelColor: bar ? getComputedStyle(bar.querySelector('.notice-level')).color : null,
      barText: bar ? bar.textContent.slice(0, 120) : null,
      spikeRows: spikeBox ? spikeBox.querySelectorAll('.line-item').length : 0,
      spikeNotices: spikeBox ? spikeBox.querySelectorAll('.notice').length : 0,
      spikeText: spikeBox ? spikeBox.textContent.replace(/\\s+/g, ' ').slice(0, 200) : null });
  }, 700));
})()`;

const PROBE_MEMBER = `(() => {
  const btn = document.querySelector('.nav-item[data-tab="overview"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const mn = document.querySelector('.member-card__name');
    if (mn) mn.click();
    setTimeout(() => {
      const c = document.querySelector('.content');
      res({ contentScrollHeight: c ? c.scrollHeight : null,
        detailOpened: !!document.querySelector('#member-detail .detail-head'),
        notices: document.querySelectorAll('.notice').length });
    }, 800);
  }, 400));
})()`;

const PROBE_COUNTS = `(() => ({
  agents: document.querySelectorAll('#agents .member-card').length,
  kpis: document.querySelectorAll('#kpis .kpi-card').length,
  events: document.querySelectorAll('#ov-events .line-item').length,
}))()`;

const PROBE_EXPAND = `(() => {
  const btn = document.querySelector('.nav-item[data-tab="overview"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const tgl = document.querySelector('#alertbar-toggle');
    if (tgl) tgl.click();
    setTimeout(() => res({
      notices: document.querySelectorAll('.notice').length,
      expandedRows: document.querySelectorAll('#alertbar .alertbar-all .line-item').length,
      expandedText: document.querySelector('#alertbar .alertbar-all')?.textContent.replace(/\\s+/g, ' ').slice(0, 300) ?? null,
    }), 500);
  }, 400));
})()`;

const TABS = ['overview', 'alerts', 'audit', 'board', 'review', 'inbox', 'project', 'outputs', 'workspace', 'usage', 'diagnosis'];
const LIMITS = { overview: 1080 };
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail ?? ''}`); };

const { server, port } = await startStub();
const base = `http://127.0.0.1:${port}`;
let page, page390, basePage;
try {
  const src = fs.readFileSync(HTML, 'utf8');
  const baseSrc = fs.readFileSync(BASELINE, 'utf8');

  // ① 源码：仅一处渲染 .notice（顶部汇总条）；.notice 各级底色均为浅底
  //    var(--surface-2)，级别文字色与左侧 3px 色条保留；无新增色值
  const noticeRenders = (src.match(/class="notice /g) || []).length;
  const noticeCss = [...src.matchAll(/^\.notice[^{]*\{[^}]*\}/gm)].map(m => m[0]);
  const noticeBgOk = noticeCss.length > 0
    && noticeCss.every(r => /background:var\(--surface-2\)/.test(r) || !/background:/.test(r))
    && !noticeCss.some(r => /warn-bg|bad-bg|rgba\(/.test(r));
  const spikeFn = src.slice(src.indexOf('function usageSpikeHtml'));
  const spikeFnBody = spikeFn.slice(0, spikeFn.indexOf('\n}\n') + 3);
  const levelColorsOk = /\.notice--critical \.notice-level\{color:var\(--bad-ink\)\}/.test(src)
    && /\.notice--warning \.notice-level\{color:var\(--accent\)\}/.test(src)
    && /\.notice\{[^}]*border-left:3px solid var\(--warn\)/.test(src)
    && /\.notice--critical\{[^}]*border-left-color:var\(--bad\)/.test(src);
  const noNewColor = !/rgba\(63,97,136/.test(noticeCss.join(' '));
  check('1. 源码：仅一处渲染 .notice；各级底色均为浅底 surface-2，级别色与左条保留，无新增色值',
    noticeRenders === 1 && noticeBgOk && levelColorsOk && noNewColor
    && !spikeFnBody.includes('class="notice') && spikeFnBody.includes('line-item') && spikeFnBody.includes('badge--warn'),
    JSON.stringify({ noticeRenders, noticeCssCount: noticeCss.length, noticeBgOk, levelColorsOk, noNewColor,
      spikeHasNotice: spikeFnBody.includes('class="notice') }));

  // ② diff 只动横幅相关处（改动行落在横幅 CSS 区 / renderAlertbar 区 / usageSpikeHtml 区）
  //    用系统 diff 取真实改动行（逐行下标比较会在插入行后错位，故不用）
  const { execSync } = await import('node:child_process');
  let diffOut = '';
  try { execSync(`diff -U0 "${BASELINE}" "${HTML}"`, { encoding: 'utf8' }); }
  catch (e) { diffOut = e.stdout || ''; }
  const inRanges = (n, ranges) => ranges.some(([a, b]) => n >= a && n <= b);
  const oldRanges = [[126, 135], [368, 371], [2579, 2600], [2653, 2670]];
  const newRanges = [[126, 136], [369, 372], [2580, 2593], [2646, 2665]];
  const changedOld = [], changedNew = [];
  for (const m of diffOut.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
    const os = +m[1], on = m[2] === undefined ? 1 : +m[2];
    const ns = +m[3], nn = m[4] === undefined ? 1 : +m[4];
    for (let i = 0; i < on; i++) changedOld.push(os + i);
    for (let i = 0; i < nn; i++) changedNew.push(ns + i);
  }
  const a = baseSrc.split('\n');
  const b = src.split('\n');
  const diffOk = changedOld.length > 0 && changedOld.length <= 40
    && changedOld.every(n => inRanges(n, oldRanges))
    && changedNew.every(n => inRanges(n, newRanges))
    && Math.abs(a.length - b.length) <= 10;
  check('2. diff 只动横幅相关处（改动行均在横幅 CSS / renderAlertbar / usageSpikeHtml 区）',
    diffOk, `${changedOld.length} 行改动，行数 ${a.length}→${b.length}，旧行 ${JSON.stringify(changedOld)}`);

  // ③ 渲染 1600x900：顶部横幅浅底 + 同色文字；每页最多一条横幅
  page = await openPage(`${base}/console-775.html`, 1600, 900);
  let bannerOk = true; const bannerInfo = {};
  for (const tab of TABS) {
    const r = await page.evaluate(PROBE_PAGE(tab));
    bannerInfo[tab] = { notices: r.notices, barBg: r.barBg, barLevelColor: r.barLevelColor };
    if (r.notices !== 1 || r.barBg !== 'rgb(238, 241, 245)') bannerOk = false;
  }
  const usageR = await page.evaluate(PROBE_PAGE('usage'));
  const spikeOk = usageR.spikeRows === 2 && usageR.spikeNotices === 0
    && /worker-01/.test(usageR.spikeText) && /worker-02/.test(usageR.spikeText)
    && /12 个百分点/.test(usageR.spikeText) && /9 个百分点/.test(usageR.spikeText)
    && /当前告警 4 条/.test(usageR.barText);
  check('3. 渲染：每页恰一条顶部横幅，浅底 surface-2；用量页突增明细为 2 行普通行、无横幅',
    bannerOk && spikeOk,
    JSON.stringify({ overviewBar: bannerInfo.overview, usage: { notices: usageR.notices, spikeRows: usageR.spikeRows, spikeNotices: usageR.spikeNotices, barText: usageR.barText, spikeText: usageR.spikeText } }));

  // ④ 内容完整
  await page.evaluate(PROBE_PAGE('overview'));
  const counts = await page.evaluate(PROBE_COUNTS);
  check('4. 内容完整：3 成员 / 6 KPI / 80 条动态', counts.agents === 3 && counts.kpis === 6 && counts.events === 80, JSON.stringify(counts));

  // ⑤ 渲染 1600x900：除 usage 外各页高度在限值内且无横向溢出
  let heightsOk = true; const heights = {};
  for (const tab of TABS) {
    if (tab === 'usage') continue;
    const r = await page.evaluate(PROBE_PAGE(tab));
    const limit = LIMITS[tab] ?? 1350;
    heights[tab] = r.contentScrollHeight;
    if (!(r.contentScrollHeight <= limit) || r.hOverflow) heightsOk = false;
  }
  const usageNew = await page.evaluate(PROBE_PAGE('usage'));
  const memberNew = await page.evaluate(PROBE_MEMBER);
  heights.usage = usageNew.contentScrollHeight;
  heights.member = memberNew.contentScrollHeight;
  check('5. 1600x900 除 usage 外各页高度在限值内且无横向溢出', heightsOk, JSON.stringify(heights));
  await page.evaluate(PROBE_PAGE('overview'));
  await page.shot(path.join(DIR, '..', 'shot-1600x900.png'));

  // ⑥ 渲染 390：无横向溢出；顶部横幅仍为浅底
  page390 = await openPage(`${base}/console-775.html`, 390, 844);
  const r390 = await page390.evaluate(`(() => {
    const bar = document.querySelector('#alertbar .notice');
    const s = bar ? getComputedStyle(bar) : null;
    return { hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      notices: document.querySelectorAll('.notice').length,
      barBg: s?.backgroundColor, barLevelColor: bar ? getComputedStyle(bar.querySelector('.notice-level')).color : null };
  })()`);
  check('6. 390 宽无横向溢出，顶部横幅仍为浅底 surface-2',
    !r390.hOverflow && r390.notices === 1 && r390.barBg === 'rgb(238, 241, 245)',
    JSON.stringify(r390));

  // ⑦ 基线渲染对照：v91 用量页有 3 条横幅（顶部 1 + 突增 2），横幅底色为色块 tint
  //    （桩数据含 1 条严重告警，顶部条为 critical 级，底色 bad-bg）
  basePage = await openPage(`${base}/console-v91.html`, 1600, 900);
  const baseUsage = await basePage.evaluate(PROBE_PAGE('usage'));
  check('7. 基线渲染对照：v91 用量页 3 条横幅，横幅底色为色块 tint（非浅底）',
    baseUsage.notices === 3 && baseUsage.spikeNotices === 2
    && baseUsage.barBg === 'rgba(172, 75, 62, 0.11)',
    JSON.stringify({ notices: baseUsage.notices, spikeNotices: baseUsage.spikeNotices, barBg: baseUsage.barBg }));
  const usageBase = { contentScrollHeight: baseUsage.contentScrollHeight };
  const memberBase = await basePage.evaluate(PROBE_MEMBER);

  // ⑧ usage/member 高度不回归（基线本身已超 1350，见文件头说明）
  const noRegress = usageNew.contentScrollHeight <= usageBase.contentScrollHeight * 1.05
    && memberNew.contentScrollHeight <= memberBase.contentScrollHeight * 1.05
    && memberNew.detailOpened && memberBase.detailOpened;
  check('8. usage/member 高度不高于基线 5%（基线已超限，见 README）',
    noRegress && usageBase.contentScrollHeight > 1350,
    JSON.stringify({ usage: { base: usageBase.contentScrollHeight, now: usageNew.contentScrollHeight },
      member: { base: memberBase.contentScrollHeight, now: memberNew.contentScrollHeight } }));

  // ⑨ 展开全部：4 条告警明细均可见，且仍只有 1 条横幅
  const expanded = await page.evaluate(PROBE_EXPAND);
  check('9. 展开全部：4 条告警明细可见，仍只有 1 条横幅',
    expanded.notices === 1 && expanded.expandedRows === 4
    && /worker-02 用量接近警戒线/.test(expanded.expandedText)
    && /用量突增/.test(expanded.expandedText),
    JSON.stringify({ notices: expanded.notices, expandedRows: expanded.expandedRows }));

  // ⑩ 390 用量页：突增明细行与横幅均无横向溢出
  const r390usage = await page390.evaluate(PROBE_PAGE('usage'));
  check('10. 390 用量页无横向溢出，突增明细 2 行、横幅 1 条',
    !r390usage.hOverflow && r390usage.spikeRows === 2 && r390usage.notices === 1,
    JSON.stringify({ hOverflow: r390usage.hOverflow, spikeRows: r390usage.spikeRows, notices: r390usage.notices }));
  await page390.shot(path.join(DIR, '..', 'shot-390.png'));
} finally {
  page?.close(); page390?.close(); basePage?.close();
  server.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过` + (failed.length ? `，失败：${failed.map(f => f.name).join('；')}` : ''));
process.exit(failed.length ? 1 : 0);
