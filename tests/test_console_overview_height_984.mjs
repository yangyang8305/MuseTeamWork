// #984 总览高度回归测试：node tests/test_console_overview_height_984.mjs [console.html 路径]
// 默认读 ../console-v137-candidate.html；传基线 console-v136.html 路径可复现基线失败数。
// 真渲染：本机起确定性夹具 API（3 成员/告警条/异常区全正常/探针·归档·越权三行），
// 用 Playwright chrome-headless-shell 经 CDP 在 1600x900 / 390 / 2560 实测 .content。
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || [join(here, '..', 'console', 'console.html'), join(here, '..', 'console.html'), join(here, '..', 'console-v137-candidate.html')].find(p => existsSync(p)); // #1049 缺省测现行版，传基线路径做对照
const html = readFileSync(file, 'utf8');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};

// ---------- 静态检查 ----------
// #1007 修：块界止于下一任务注释（如 #997），不再吞入后续样式误报色值
const block = (html.match(/\/\* #984[\s\S]*?(?=\/\* #\d+|<\/style>)/) || [''])[0];
check('#984 总览压缩块存在且不新增色值（无 hex/rgba）',
  block.length > 0 && !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(block.replace(/\/\*[\s\S]*?\*\//g, '')));
check('探针/归档/越权三行与异常区 DOM 完整保留（不删信息行）',
  ['ov-exc-zone', 'ov-probe-summary', 'ov-archive-trigger', 'ov-forbidden-attempts']
    .every(id => html.includes(`id="${id}"`)));
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
let jsOk = scripts.length > 0;
for (const src of scripts) { try { new vm.Script(src); } catch { jsOk = false; } }
check(`内联 JS 可编译（${scripts.length} 个 script 块，数据逻辑未动）`, jsOk);

// ---------- 确定性夹具 ----------
const now = Date.now();
const iso = ms => new Date(ms).toISOString();
const jstNow = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(now));
const agent = (name, role, taskTitle, pct) => ({
  name, role, displayName: name, present: true, position: role === 'worker' && name.endsWith('01') ? '技术' : '',
  dispatchPaused: false, avatarUrl: null, lastSeenAt: iso(now - 2 * 60000),
  account: { accountName: name + '@example.invalid', assistantName: 'Muse' },
  currentTasks: taskTitle ? [{ id: 984, title: taskTitle }] : [],
});
const state = {
  seq: 9840, wsCurrent: '',
  agents: [
    agent('coordinator', 'coordinator', '', 84),
    agent('worker-01', 'worker', '越权尝试最近事件进故障诊断包', 75),
    agent('worker-02', 'worker', '总览高度压回1080内 v137候选', 68),
  ],
  counts: { queued: 0, claimed: 2, done: 889, cancelled: 93 },
  queued: [],
  claimed: [{ id: 984, title: '总览高度压回1080内 v137候选', claimedBy: 'worker-02', claimedAt: iso(now - 5 * 60000) }],
  done: [],
  events: [{ type: 'task.completed', actor: 'worker-02', at: iso(now - 60000), summary: 'task #983 completed' }],
  usage: {
    alert_at_pct: 80,
    members: ['coordinator', 'worker-01', 'worker-02'].map((name, i) => ({
      name, week_pct: [84, 75, 68][i], extra: '已用 6%，剩 3.7B',
      reset: '2026-12-13 14:06 JST', asof: jstNow + ' 自查',
    })),
  },
};
const wsFiles = {
  'dep-cooldown-latest.json': { checkedAt: iso(now - 3600000), pendingCooldown: 0, adoptable: 0, exceptionMissingBasis: 0 },
  'boot-tunnel-latest.json': { at: iso(now - 3600000), result: 'PASS', summary: 'fixture boot check' },
  'probe-summary.json': {
    generatedAt: iso(now - 600000), windowHours: 24,
    services: {
      ghostbus: { count: 11, p95Ms: 307, jitterMs: 62, insufficient: false },
      'fleet-ws': { count: 11, p95Ms: 349.5, jitterMs: 124.5, insufficient: false },
      'fleet-console': { count: 11, p95Ms: 358.5, jitterMs: 134.5, insufficient: false },
    },
  },
  'archive-trigger-latest.json': { at: iso(now - 3600000), decision: 'unreadable-history', consecutive_warn_or_above: 0, required_consecutive: 3, latest_level: null },
};
const alerts = [{ level: 'critical', kind: 'usage-line', agent: 'coordinator', title: '成员 coordinator 本周用量 84% 已到警戒线 80%', detail: '', count: 1, firstSeen: iso(now - 3600000), lastSeen: iso(now - 60000), fingerprint: 'fx1' },
  ...Array.from({ length: 8 }, (_, i) => ({ level: 'warning', kind: 'task-stuck', agent: 'worker-01', title: '夹具告警 ' + i, detail: '', count: 1, firstSeen: iso(now - 3600000), lastSeen: iso(now - 60000), fingerprint: 'fx' + (i + 2) }))];

function apiBody(pathname, params) {
  if (pathname === '/api/state') return state;
  if (pathname === '/api/alerts') return { alerts };
  if (pathname === '/api/alerts/history') return { history: alerts.map(a => ({ ...a, clearedAt: null })) };
  if (pathname === '/api/review') return { counts: { pending: 0, approved: 0, rejected: 0 }, pending: [], ownerDecision: [] };
  if (pathname === '/api/gate') return { pending: [], released: [], counts: { pending: 0, released: 0 } };
  if (pathname === '/api/ws/file') return wsFiles[params.get('path')] || null;
  if (pathname === '/api/ws') return { entries: [], total: 0, dir: '' };
  if (pathname === '/api/inbox') return { messages: [], total: 0 };
  if (pathname === '/api/templates') return { templates: [] };
  if (pathname === '/api/auto-reassign') return { enabled: true, history: [] };
  if (pathname === '/api/projects') return { projects: [] };
  if (pathname === '/api/outputs') return { outputs: [], total: 0 };
  if (pathname === '/api/usage/history') return { members: [] };
  if (pathname === '/api/usage/forecast') return { members: [] };
  if (pathname === '/api/audit') return { entries: [] };
  if (pathname === '/api/changelog') return { entries: [] };
  if (pathname === '/api/diagnosis') return { snapshots: [] };
  if (pathname === '/api/ws/usage') return { totalBytes: 0, files: 0 };
  if (pathname === '/api/channels') return { channels: [] };
  return { alerts: [], history: [], entries: [], items: [], members: [], projects: [], outputs: [], pending: [], templates: [], channels: [], messages: [], total: 0, counts: { pending: 0, approved: 0, rejected: 0 } };
}

const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/' || u.pathname === '/console.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); return;
  }
  if (u.pathname.startsWith('/api/')) {
    const body = apiBody(u.pathname, u.searchParams);
    if (body === null) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"error":"not found"}'); return; }
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); return;
  }
  res.writeHead(404); res.end();
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const pageUrl = `http://127.0.0.1:${server.address().port}/console.html`;

// ---------- 浏览器发现（AGENTS.md：meta-chromium 拦 127.0.0.1，用 headless-shell） ----------
function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const base = join(homedir(), '.cache', 'ms-playwright');
  try {
    for (const d of readdirSync(base).filter(x => x.startsWith('chromium_headless_shell')).sort().reverse()) {
      const p = join(base, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (existsSync(p)) return p;
    }
  } catch {}
  return null;
}
const chrome = findChrome();
if (!chrome) { console.log('FAIL 找不到 chrome-headless-shell'); process.exit(2); }

const freePort = await new Promise(r => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const profile = mkdtempSync(join(tmpdir(), 'h984-'));
const proc = spawn(chrome, ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars',
  '--no-proxy-server', `--remote-debugging-port=${freePort}`, '--window-size=1600,900',
  `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });

let wsUrl = null;
for (let i = 0; i < 100 && !wsUrl; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${freePort}/json/list`)).json();
    wsUrl = (list.find(t => t.type === 'page') || {}).webSocketDebuggerUrl || null;
  } catch {}
  if (!wsUrl) await new Promise(r => setTimeout(r, 200));
}
if (!wsUrl) { console.log('FAIL DevTools 端点未起'); proc.kill(); server.close(); process.exit(2); }

const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const pending = new Map();
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { resolve, reject } = pending.get(m.id); pending.delete(m.id); m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); }
};
const cdp = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq; pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expr => (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true })).result.value;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const MEASURE = `(() => {
  const c = document.querySelector('.content');
  const part = s => { const e = document.querySelector(s); if (!e) return null;
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    return { h: r.height, w: r.width, display: cs.display, visibility: cs.visibility,
      lineHeight: cs.lineHeight, marginBottom: cs.marginBottom, paddingTop: cs.paddingTop,
      text: (e.innerText || '').slice(0, 200),
      rowText: ((e.closest('.ov-diag-row') || e).innerText || '').slice(0, 300) }; };
  return {
    scrollHeight: c.scrollHeight, clientHeight: c.clientHeight,
    contentPadTop: getComputedStyle(c).paddingTop, contentPadBottom: getComputedStyle(c).paddingBottom,
    docW: document.documentElement.scrollWidth, innerW: innerWidth,
    exc: part('#ov-exc-zone'), probe: part('#ov-probe-summary'),
    archive: part('#ov-archive-trigger'), forbidden: part('#ov-forbidden-attempts'),
    panel: part('[data-pane="overview"] .overview-grid .panel'),
    eventsBottom: (() => { const e = document.querySelector('#ov-events-panel'); const r = e.getBoundingClientRect();
      return r.bottom - c.getBoundingClientRect().top + c.scrollTop; })(),
  };
})()`;

try {
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: pageUrl });
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    const t = await evaluate(`(document.querySelector('#ov-probe-summary')||{}).innerText || ''`);
    const k = await evaluate(`document.querySelectorAll('.kpi-card').length`);
    if (t && !t.includes('读取中') && k === 6) break;
  }
  await sleep(500);
  const m = await evaluate(MEASURE);
  console.log(`[measure] 1600x900 .content scrollHeight=${m.scrollHeight} clientHeight=${m.clientHeight} pad=${m.contentPadTop}/${m.contentPadBottom}`);
  check('1600x900 总览 .content scrollHeight ≤1110（#1049 重基线）', m.scrollHeight <= 1110, `实测 ${m.scrollHeight}`);
  check('1600x900 高度余量：scrollHeight ≤1103', m.scrollHeight <= 1103, `实测 ${m.scrollHeight}`);
  const visible = p => p && p.h > 0 && p.display !== 'none' && p.visibility !== 'hidden';
  check('探针行完整可见', visible(m.probe) && m.probe.rowText.includes('探针 24h p95/抖动') && m.probe.text.includes('ghostbus') && m.probe.text.includes('p95'), m.probe && m.probe.rowText.slice(0, 80));
  check('归档行完整可见', visible(m.archive) && m.archive.rowText.includes('归档触发判定') && m.archive.text.includes('连续 warn 以上'), m.archive && m.archive.rowText.slice(0, 80));
  check('越权行完整可见', visible(m.forbidden) && m.forbidden.rowText.includes('越权尝试') && m.forbidden.text.includes('近 24 小时'), m.forbidden && m.forbidden.rowText.slice(0, 80));
  check('异常区完整可见', visible(m.exc) && m.exc.text.length > 0, m.exc && m.exc.text.slice(0, 60));
  check('五信息行行高收紧（探针行 line-height ≤21.5px，基线22.4）',
    parseFloat(m.probe.lineHeight) <= 21.5, `line-height=${m.probe.lineHeight}`);
  check('越权行下边距收紧（margin-bottom ≤12px，基线16）',
    parseFloat(m.forbidden.marginBottom) <= 12, `margin-bottom=${m.forbidden.marginBottom}`);
  check('总览面板内边距收紧（padding-top ≤17px，基线20）',
    parseFloat(m.panel.paddingTop) <= 17, `padding-top=${m.panel.paddingTop}`);
  check('总览 .content 上/下内边距收紧（≤16/≤20，基线20/28）',
    parseFloat(m.contentPadTop) <= 16 && parseFloat(m.contentPadBottom) <= 20,
    `pad=${m.contentPadTop}/${m.contentPadBottom}`);

  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(600);
  const m390 = await evaluate(MEASURE);
  console.log(`[measure] 390 docW=${m390.docW} innerW=${m390.innerW} scrollHeight=${m390.scrollHeight}`);
  check('390 无横向溢出（documentElement.scrollWidth ≤390）', m390.docW <= 390, `docW=${m390.docW}`);
  check('390 三行与异常区仍可见', [m390.probe, m390.archive, m390.forbidden, m390.exc].every(visible));

  await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 1440, deviceScaleFactor: 1, mobile: false });
  await sleep(600);
  const m2560 = await evaluate(MEASURE);
  console.log(`[measure] 2560 scrollHeight=${m2560.scrollHeight} clientHeight=${m2560.clientHeight} eventsBottom=${Math.round(m2560.eventsBottom)}`);
  check('2560 不回退（内容底边在视口内、scrollHeight ≤clientHeight）',
    m2560.scrollHeight <= m2560.clientHeight && m2560.eventsBottom <= m2560.clientHeight,
    `scroll=${m2560.scrollHeight} client=${m2560.clientHeight}`);

  await cdp('Emulation.setDeviceMetricsOverride', { width: 3840, height: 2160, deviceScaleFactor: 1, mobile: false });
  await sleep(600);
  const m3840 = await evaluate(MEASURE);
  console.log(`[measure] 3840 scrollHeight=${m3840.scrollHeight} clientHeight=${m3840.clientHeight} eventsBottom=${Math.round(m3840.eventsBottom)}`);
  check('3840 不回退（内容底边在视口内、scrollHeight ≤clientHeight）',
    m3840.scrollHeight <= m3840.clientHeight && m3840.eventsBottom <= m3840.clientHeight,
    `scroll=${m3840.scrollHeight} client=${m3840.clientHeight}`);
} finally {
  try { ws.close(); } catch {}
  proc.kill(); server.close();
}
console.log(`\n${pass} passed, ${fail} failed (${file})`);
process.exit(fail ? 1 : 0);
