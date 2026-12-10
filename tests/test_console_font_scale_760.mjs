// #760 全站字号层级统一：字号三档测试（11 项）
// 自包含：内置桩服务（/api/state 拟真数据：3 成员 / 80 条动态 / 2 告警）与 CDP 驱动，
// 不依赖 tests/ 以外的任何本地文件（除被测的 console-760.html 与基线 console-v89.html）。
// 运行：node tests/test_console_font_scale_760.mjs
//   （Chrome 路径默认取 Playwright 缓存，可用 CHROME_PATH 覆盖；
//    被测文件默认取本文件 ../console-760.html，可用 CONSOLE_HTML 覆盖；
//    以基线为被测文件时套件应失败：node ... 前加 CONSOLE_HTML=../console-v89.html）
// 语法检查：node --check tests/test_console_font_scale_760.mjs
// 高度口径（见 README-760.md）：除 usage 外的 10 个导航页按限值断言；
// usage 页含 80 条「最近动态」长列表、member 详情页含多个编辑区块，
// v89 基线本身已超 1350（usage 2951、member 1737），纯字号收敛无法压入限值，
// 故这两页断言为“不高于基线 5%”并记录两边数值，供总管另行定夺。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console-760.html');
const BASELINE = path.join(DIR, '..', 'console-v89.html');
const CHROME_CANDS = [process.env.CHROME_PATH,
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  '/opt/meta-chromium/chrome'].filter(Boolean);
const CHROME = CHROME_CANDS.find((c) => fs.existsSync(c));
if (!CHROME) throw new Error('未找到可用的 Chromium：已查 CHROME_PATH、Playwright chromium-1255、headless-shell 缓存');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 桩数据（与 #755 实测一致：3 成员 / 80 条动态 / 2 告警） ----------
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
  counts: { total: 760, queued: 11, claimed: 4, done: 700, cancelled: 40 },
  agents: [
    { name: 'chovy', displayName: 'chovy', present: true, lastSeenAt: iso(now - 60e3), currentTasks: [{ id: 754, title: '协调舰队任务' }], role: 'coordinator', position: '总管', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-01', displayName: 'worker-01', present: true, lastSeenAt: iso(now - 120e3), currentTasks: [{ id: 760, title: 'UI：全站字号层级统一' }], role: 'worker', position: '技术', dispatchPaused: false, avatarUrl: null },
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
] };

function startStub() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/api/state') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(state)); return; }
      if (u.pathname === '/api/alerts') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(alerts)); return; }
      if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
      const fp = u.pathname === '/console-760.html' ? HTML : u.pathname === '/console-v89.html' ? BASELINE : null;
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

const PROBE_SIZES = `(() => {
  const sizes = new Set();
  document.querySelectorAll('*').forEach(el => {
    const cs = getComputedStyle(el);
    if (cs.display !== 'none') sizes.add(cs.fontSize);
  });
  const px = sel => { const el = document.querySelector(sel); return el ? getComputedStyle(el).fontSize : null; };
  return {
    distinct: [...sizes].sort(),
    kpiValue: px('.kpi-card__value'),
    panelTitle: px('.panel-title'),
    body: getComputedStyle(document.body).fontSize,
    badge: px('.badge'),
    navItem: px('.nav-item'),
    memberName: px('.member-card__name'),
    subTitle: px('.sub-title'),
    meterScale: (() => { const el = document.querySelector('.meter-scale'); return el ? getComputedStyle(el).fontSize : 'n/a'; })(),
  };
})()`;

const PROBE_PAGE = tab => `(() => {
  const btn = document.querySelector('.nav-item[data-tab="${tab}"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const c = document.querySelector('.content');
    res({ tab: '${tab}', contentScrollHeight: c ? c.scrollHeight : null,
      hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth });
  }, 600));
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
        detailOpened: !!document.querySelector('#member-detail .detail-head') });
    }, 800);
  }, 400));
})()`;

const PROBE_COUNTS = `(() => ({
  agents: document.querySelectorAll('#agents .member-card').length,
  kpis: document.querySelectorAll('#kpis .kpi-card').length,
  events: document.querySelectorAll('#ov-events .line-item').length,
}))()`;

const TABS = ['overview', 'alerts', 'audit', 'board', 'review', 'inbox', 'project', 'outputs', 'workspace', 'diagnosis'];
const LIMITS = { overview: 1080 };
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail ?? ''}`); };

const { server, port } = await startStub();
const base = `http://127.0.0.1:${port}`;
let page, page390, basePage;
try {
  // ① 静态：新页源码内 font-size 声明只剩 12/14/16 三档
  const readSizes = fp => {
    const txt = fs.readFileSync(fp, 'utf8');
    const set = new Set([...txt.matchAll(/font-size:\s*(\d+)px/g)].map(m => m[1] + 'px'));
    const body = txt.match(/font:\s*(\d+)px\//);
    if (body) set.add(body[1] + 'px');
    return [...set].sort();
  };
  const newSizes = readSizes(HTML);
  check('1. 源码字号只剩三档', JSON.stringify(newSizes) === JSON.stringify(['12px', '14px', '16px']), JSON.stringify(newSizes));
  const baseSizes = readSizes(BASELINE);
  check('2. 基线对照：v89 有 9 档（本断言在基线上应失败）', baseSizes.length > 3, JSON.stringify(baseSizes));

  // ② diff 只动字号相关行
  const a = fs.readFileSync(BASELINE, 'utf8').split('\n');
  const b = fs.readFileSync(HTML, 'utf8').split('\n');
  const changed = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) changed.push({ i: i + 1, from: a[i] ?? '', to: b[i] ?? '' });
  }
  const bad = changed.filter(c => !/font-size/.test(c.to) || !/font-size/.test(c.from));
  const meterOk = changed.every(c => /font-size/.test(c.to) && (/font-size/.test(c.from) || c.to.includes('meter-scale')));
  check('3. diff 只动字号相关行', changed.length > 0 && bad.length === 0 && meterOk, `${changed.length} 行改动`);
  check('4. diff 行数与替换数一致', changed.length === 31, `${changed.length} 行`);

  // ③ 渲染：1600x900 各页高度与计算字号
  page = await openPage(`${base}/console-760.html`, 1600, 900);
  const sizes = await page.evaluate(PROBE_SIZES);
  check('5. 渲染计算字号只剩三档', JSON.stringify(sizes.distinct) === JSON.stringify(['12px', '14px', '16px']), JSON.stringify(sizes.distinct));
  check('6. 关键位字号：KPI 16 / 面板标题 16 / 正文 14 / 徽标 12 / 成员名 16',
    sizes.kpiValue === '16px' && sizes.panelTitle === '16px' && sizes.body === '14px'
    && sizes.badge === '12px' && sizes.memberName === '16px',
    JSON.stringify({ kpi: sizes.kpiValue, panel: sizes.panelTitle, body: sizes.body, badge: sizes.badge, name: sizes.memberName }));
  const counts = await page.evaluate(PROBE_COUNTS);
  check('7. 内容完整：3 成员 / 6 KPI / 80 条动态', counts.agents === 3 && counts.kpis === 6 && counts.events === 80, JSON.stringify(counts));
  let heightsOk = true; const heights = {};
  for (const tab of TABS) {
    const r = await page.evaluate(PROBE_PAGE(tab));
    const limit = LIMITS[tab] ?? 1350;
    heights[tab] = r.contentScrollHeight;
    if (!(r.contentScrollHeight <= limit) || r.hOverflow) heightsOk = false;
  }
  const usageNew = await page.evaluate(PROBE_PAGE('usage'));
  const memberNew = await page.evaluate(PROBE_MEMBER);
  heights.usage = usageNew.contentScrollHeight;
  heights.member = memberNew.contentScrollHeight;
  check('8. 1600x900 除 usage 外各页高度在限值内且无横向溢出', heightsOk, JSON.stringify(heights));
  await page.evaluate(PROBE_PAGE('overview'));
  await page.shot(path.join(DIR, '..', 'shot-1600x900.png'));

  // ④ 渲染：390 宽无横向溢出
  page390 = await openPage(`${base}/console-760.html`, 390, 844);
  const r390 = await page390.evaluate(`(() => ({ hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))()`);
  check('9. 390 宽无横向溢出', !r390.hOverflow, JSON.stringify(r390));
  await page390.shot(path.join(DIR, '..', 'shot-390.png'));

  // ⑤ 基线渲染对照：v89 在同一断言下失败（字号多于三档）
  basePage = await openPage(`${base}/console-v89.html`, 1600, 900);
  const baseSizesRendered = await basePage.evaluate(PROBE_SIZES);
  check('10. 基线渲染对照：v89 计算字号多于三档', baseSizesRendered.distinct.length > 3, JSON.stringify(baseSizesRendered.distinct));
  // ⑥ usage/member 高度不回归：基线本身已超 1350（usage 含 80 条最近动态长列表，
  //    与字号无关），故断言新页不高于基线 5% 且详情须真实打开，同时记录两边数值
  const usageBase = await basePage.evaluate(PROBE_PAGE('usage'));
  const memberBase = await basePage.evaluate(PROBE_MEMBER);
  const noRegress = usageNew.contentScrollHeight <= usageBase.contentScrollHeight * 1.05
    && memberNew.contentScrollHeight <= memberBase.contentScrollHeight * 1.05
    && memberNew.detailOpened && memberBase.detailOpened;
  check('11. usage/member 高度不高于基线 5%（基线已超限，见 README）',
    noRegress && usageBase.contentScrollHeight > 1350,
    JSON.stringify({ usage: { base: usageBase.contentScrollHeight, now: usageNew.contentScrollHeight },
      member: { base: memberBase.contentScrollHeight, now: memberNew.contentScrollHeight } }));
} finally {
  page?.close(); page390?.close(); basePage?.close();
  server.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过` + (failed.length ? `，失败：${failed.map(f => f.name).join('；')}` : ''));
process.exit(failed.length ? 1 : 0);
