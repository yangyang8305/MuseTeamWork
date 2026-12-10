// #772 左侧导航当前页高亮对比度与指示条统一：导航高亮测试（10 项）
// 自包含：内置桩服务（/api/state 拟真数据：3 成员 / 80 条动态 / 2 告警）与 CDP 驱动，
// 不依赖 tests/ 以外的任何本地文件（除被测的 console-772.html 与基线 console-v89.html）。
// 运行：node tests/test_console_nav_active_772.mjs
//   （Chrome 路径默认取 Playwright 缓存，可用 CHROME_PATH 覆盖；
//    被测文件默认取本文件 ../console-772.html，可用 CONSOLE_HTML 覆盖；
//    以基线为被测文件时套件应失败：node ... 前加 CONSOLE_HTML=../console-v89.html）
// 语法检查：node --check tests/test_console_nav_active_772.mjs
// 改动（见 README-772.md）：仅 .nav-item.is-active 一行，底色由 --surface-2 改为
// 主题已有色值 --border（雾蓝灰同色系更深一档），悬停仍用 --surface-2，
// 当前页与悬停态由此可区分；左侧 3px accent 指示条与 accent 文字不变；
// 移动端横向导航仍用底部 3px accent 指示条（既有适配，不动）。
// 高度口径：除 usage / member 外的 10 个导航页按限值断言；usage 页含 80 条
// 「最近动态」长列表、member 详情页含多个编辑区块，v89 基线本身已超 1350
// （usage 2951、member 1737，#760 已记录），纯高亮收敛不改布局，故这两页
// 断言为“不高于基线 5%”并记录两边数值。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console-772.html');
const BASELINE = path.join(DIR, '..', 'console-v89.html');
const CHROME_CANDS = [process.env.CHROME_PATH,
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  '/opt/meta-chromium/chrome'].filter(Boolean);
const CHROME = CHROME_CANDS.find((c) => fs.existsSync(c));
if (!CHROME) throw new Error('未找到可用的 Chromium：已查 CHROME_PATH、Playwright chromium-1255、headless-shell 缓存');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 桩数据（与 #760 实测一致：3 成员 / 80 条动态 / 2 告警） ----------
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
    { name: 'worker-01', displayName: 'worker-01', present: true, lastSeenAt: iso(now - 120e3), currentTasks: [{ id: 772, title: 'UI：左侧导航当前页高亮对比度与指示条统一' }], role: 'worker', position: '技术', dispatchPaused: false, avatarUrl: null },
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
      const fp = u.pathname === '/console-772.html' ? HTML : u.pathname === '/console-v89.html' ? BASELINE : null;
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
      mouseMove: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }),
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
const PROBE_NAV = `(() => {
  const cs = sel => { const el = document.querySelector(sel); if (!el) return null;
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, color: s.color, fontWeight: s.fontWeight, boxShadow: s.boxShadow }; };
  const rect = sel => { const el = document.querySelector(sel); if (!el) return null;
    const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  return { active: cs('.nav-item.is-active'), overview: cs('.nav-item[data-tab="overview"]'),
    alerts: cs('.nav-item[data-tab="alerts"]'), alertsPos: rect('.nav-item[data-tab="alerts"]'),
    overviewPos: rect('.nav-item[data-tab="overview"]'), navCount: document.querySelectorAll('.nav-item').length };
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

// ---------- 对比度（WCAG 相对亮度，源码 :root 色值） ----------
function lum(hex) {
  const f = i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5);
}
const ratio = (a, b) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const TABS = ['overview', 'alerts', 'audit', 'board', 'review', 'inbox', 'project', 'outputs', 'workspace', 'diagnosis'];
const LIMITS = { overview: 1080 };
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail ?? ''}`); };

const { server, port } = await startStub();
const base = `http://127.0.0.1:${port}`;
let page, page390, basePage;
try {
  const src = fs.readFileSync(HTML, 'utf8');
  const baseSrc = fs.readFileSync(BASELINE, 'utf8');
  const rootVars = Object.fromEntries([...src.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(m => [m[1], m[2]]));

  // ① 源码：当前页底色与悬停底色不同，均为主题已有色值；左侧指示条在
  //    （3px accent 内嵌左条）；移动端底部指示条适配保留；无新增色值
  const activeRule = src.match(/\.nav-item\.is-active\{[^}]*\}/)?.[0] ?? '';
  const hoverRule = src.match(/\.nav-item:hover\{[^}]*\}/)?.[0] ?? '';
  const activeBg = activeRule.match(/background:var\(--([\w-]+)\)/)?.[1];
  const hoverBg = hoverRule.match(/background:var\(--([\w-]+)\)/)?.[1];
  const mobileRule = src.includes('.nav-item.is-active{box-shadow:inset 0 -3px 0 var(--accent)}');
  const noNewColor = !/#[0-9a-f]{3,8}|rgba?\(/.test(activeRule);
  check('1. 源码：当前页底色与悬停底色不同，均为主题已有色值，左侧指示条在',
    activeBg === 'border' && hoverBg === 'surface-2' && activeBg in rootVars && hoverBg in rootVars
    && /box-shadow:inset 3px 0 0 var\(--accent\)/.test(activeRule)
    && /color:var\(--accent\)/.test(activeRule) && mobileRule && noNewColor,
    JSON.stringify({ activeBg, hoverBg, mobileBottomStrip: mobileRule, noNewColor }));

  // ② diff 只动导航高亮相关行（1 行）
  const a = baseSrc.split('\n');
  const b = src.split('\n');
  const changed = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) changed.push({ i: i + 1, from: a[i] ?? '', to: b[i] ?? '' });
  }
  const onlyNavHighlight = changed.length === 1
    && changed[0].i === 45
    && /^\.nav-item\.is-active\{/.test(changed[0].from)
    && changed[0].from.replace('var(--surface-2)', 'var(--border)') === changed[0].to
    && a.length === b.length;
  check('2. diff 只动导航高亮相关行（1 行，第 45 行）', onlyNavHighlight,
    `${changed.length} 行改动，行数 ${a.length}→${b.length}`);

  // ③ 渲染 1600x900：当前页项计算样式（底色 --border、accent 文字、左侧指示条）
  page = await openPage(`${base}/console-772.html`, 1600, 900);
  await page.evaluate(PROBE_PAGE('overview'));
  const nav = await page.evaluate(PROBE_NAV);
  const activeOk = nav.active && nav.active.bg === 'rgb(219, 225, 233)'
    && nav.active.color === 'rgb(63, 97, 136)'
    && /inset/.test(nav.active.boxShadow) && /3px/.test(nav.active.boxShadow)
    && /63, 97, 136/.test(nav.active.boxShadow) && nav.navCount === 11;
  check('3. 渲染：当前页项底色 --border + accent 文字 + 左侧 3px 指示条',
    activeOk, JSON.stringify({ active: nav.active, navCount: nav.navCount }));

  // ④ 渲染 1600x900：悬停非当前页项底色 --surface-2，与当前页可区分；
  //    悬停当前页项仍保持当前页底色（不被 hover 覆盖）
  await page.mouseMove(nav.alertsPos.x, nav.alertsPos.y);
  await sleep(300);
  const hovered = await page.evaluate(`(() => { const s = getComputedStyle(document.querySelector('.nav-item[data-tab="alerts"]'));
    return { bg: s.backgroundColor, color: s.color }; })()`);
  await page.mouseMove(nav.overviewPos.x, nav.overviewPos.y);
  await sleep(300);
  const activeHovered = await page.evaluate(`(() => { const s = getComputedStyle(document.querySelector('.nav-item.is-active'));
    return { bg: s.backgroundColor, color: s.color }; })()`);
  check('4. 渲染：悬停态与当前态可区分（悬停 --surface-2，当前页 --border；悬停当前页不褪色）',
    hovered.bg === 'rgb(238, 241, 245)' && hovered.bg !== nav.active.bg
    && activeHovered.bg === 'rgb(219, 225, 233)' && activeHovered.color === 'rgb(63, 97, 136)',
    JSON.stringify({ hovered, activeHovered }));

  // ⑤ 内容完整
  const counts = await page.evaluate(PROBE_COUNTS);
  check('5. 内容完整：3 成员 / 6 KPI / 80 条动态', counts.agents === 3 && counts.kpis === 6 && counts.events === 80, JSON.stringify(counts));

  // ⑥ 渲染 1600x900：除 usage 外各页高度在限值内且无横向溢出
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
  check('6. 1600x900 除 usage 外各页高度在限值内且无横向溢出', heightsOk, JSON.stringify(heights));
  await page.evaluate(PROBE_PAGE('overview'));
  await page.shot(path.join(DIR, '..', 'shot-1600x900.png'));

  // ⑦ 渲染 390：无横向溢出；当前页仍有高亮底色 + 底部指示条（移动端适配）
  page390 = await openPage(`${base}/console-772.html`, 390, 844);
  const r390 = await page390.evaluate(`(() => { const el = document.querySelector('.nav-item.is-active');
    const s = el ? getComputedStyle(el) : null;
    return { hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      bg: s?.backgroundColor, boxShadow: s?.boxShadow }; })()`);
  check('7. 390 宽无横向溢出，当前页高亮底色 + 底部 3px 指示条',
    !r390.hOverflow && r390.bg === 'rgb(219, 225, 233)'
    && /inset/.test(r390.boxShadow) && /-3px/.test(r390.boxShadow) && /63, 97, 136/.test(r390.boxShadow),
    JSON.stringify(r390));
  await page390.shot(path.join(DIR, '..', 'shot-390.png'));

  // ⑧ 基线渲染对照：v89 当前页底色 == 悬停底色（未改基线在 ③④ 下失败）；
  //    同时取基线 usage/member 高度供 ⑨ 用
  basePage = await openPage(`${base}/console-v89.html`, 1600, 900);
  await basePage.evaluate(PROBE_PAGE('overview'));
  const baseNav = await basePage.evaluate(PROBE_NAV);
  await basePage.mouseMove(baseNav.alertsPos.x, baseNav.alertsPos.y);
  await sleep(300);
  const baseHovered = await basePage.evaluate(`(() => getComputedStyle(document.querySelector('.nav-item[data-tab="alerts"]')).backgroundColor)()`);
  check('8. 基线渲染对照：v89 当前页底色 == 悬停底色（均为 --surface-2）',
    baseNav.active.bg === 'rgb(238, 241, 245)' && baseHovered === baseNav.active.bg,
    JSON.stringify({ baseActiveBg: baseNav.active.bg, baseHoveredBg: baseHovered }));
  const usageBase = await basePage.evaluate(PROBE_PAGE('usage'));
  const memberBase = await basePage.evaluate(PROBE_MEMBER);

  // ⑨ usage/member 高度不回归（基线本身已超 1350，见文件头说明）
  const noRegress = usageNew.contentScrollHeight <= usageBase.contentScrollHeight * 1.05
    && memberNew.contentScrollHeight <= memberBase.contentScrollHeight * 1.05
    && memberNew.detailOpened && memberBase.detailOpened;
  check('9. usage/member 高度不高于基线 5%（基线已超限，见 README）',
    noRegress && usageBase.contentScrollHeight > 1350,
    JSON.stringify({ usage: { base: usageBase.contentScrollHeight, now: usageNew.contentScrollHeight },
      member: { base: memberBase.contentScrollHeight, now: memberNew.contentScrollHeight } }));

  // ⑩ 对比度：以源码实际当前页底色为准——accent 文字在其上 ≥ 4.5，
  //    且当前页底与导航底的对比高于改前（--surface-2）；基线上当前页底
  //    就是 --surface-2，故本项在基线对照中应失败
  const accentOnActive = ratio(rootVars.accent, rootVars[activeBg]);
  const text1OnHover = ratio(rootVars['text-1'], rootVars['surface-2']);
  const activeVsShell = ratio(rootVars[activeBg], rootVars.shell);
  const oldActiveVsShell = ratio(rootVars['surface-2'], rootVars.shell);
  check('10. 对比度：accent 文字/当前页底 ≥ 4.5，当前页底与导航底对比高于改前',
    accentOnActive >= 4.5 && text1OnHover >= 4.5 && activeVsShell > oldActiveVsShell,
    JSON.stringify({ activeBg, accentOnActive: +accentOnActive.toFixed(2), text1OnHover: +text1OnHover.toFixed(2),
      activeVsShell: +activeVsShell.toFixed(2), oldActiveVsShell: +oldActiveVsShell.toFixed(2) }));
} finally {
  page?.close(); page390?.close(); basePage?.close();
  server.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过` + (failed.length ? `，失败：${failed.map(f => f.name).join('；')}` : ''));
process.exit(failed.length ? 1 : 0);
