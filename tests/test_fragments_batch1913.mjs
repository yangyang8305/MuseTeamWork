// test_fragments_batch1913.mjs - fragments retire next40 C merge candidate (task #1913).
// Pool: repo301 alphabetical excl batch candidates, C group 41-80
// (test_console_banner_775.mjs .. test_console_live_read.mjs, 39 mjs here;
// py 1 in test_fragments_batch1913.py). Range confirmed by chovy bus #2574.
// Sources:
// - #41 tests/test_console_banner_775.mjs 21729B sha256 ff3394b90fa9a0a6860a03bff913c01cbc5d3cea1eb42e5ea62b70404caf1837
// - #42 tests/test_console_bind_host_786.mjs 7880B sha256 fb74ca6893444ad9231fdfef8e51d603bfc9dedce03036d16e79fc7e8efc5232
// - #43 tests/test_console_board_column_headers.mjs 8645B sha256 ed2d7b69b027c6d34c22bdfbc4980c94b92d7f9bd1c1721124b4364f5c5e4e7b
// - #44 tests/test_console_board_narrative_876.mjs 7535B sha256 f7b16153277f749c7d28ae5ca371492327c2da299645e39823d8ae72f8609269
// - #45 tests/test_console_boot_tunnel_overview_920.mjs 6106B sha256 aecf4a4fb95f492dd6e114c32b17b9cf4cd320b8e4f4e4afbac99ffeef1a1711
// - #46 tests/test_console_bulk_ops_762.mjs 15228B sha256 3a15f0ddb52372368de17bdbefebc9eebc08a7f9730beac879e0a1ac4a179ae1
// - #47 tests/test_console_bulk_ui_784.mjs 24040B sha256 37f07f61458aef41706b58e490683e399cb10b5ce881f65562bfd5b6c88c0009
// - #48 tests/test_console_button_states_858.mjs 6711B sha256 0ef6c8b2298f04da147d8fdd7b65b788d12d725d831d7b07d1d59c820f9f0dac
// - #49 tests/test_console_changelog_930.mjs 9853B sha256 53c453fb0813cfa1a6482c9e38cc28f05dec6b9c3922ba98647fc46289922d15
// - #50 tests/test_console_channel_threads.mjs 14155B sha256 1382d34bc02c6d9317d35b4240c344cdbf1672e53f64476b23d0573733a5db3f
// - #51 tests/test_console_channel_threads_ui.mjs 15193B sha256 74b6bc55f2d7cc81bdf40ea85b459c783a5da121270b47cd6878c723d97d413d
// - #52 tests/test_console_channels.mjs 11218B sha256 b23752ce80ff96922a471b65256df5c72618cf6c5a25cb943be2eee2d029d473
// - #53 tests/test_console_channels_routes.mjs 5954B sha256 4b091684fca5aff6bbb65964810d0aae13e0b579e2c643e6a1c8db8e6639b471
// - #54 tests/test_console_channels_ui_712.mjs 22957B sha256 d990f37a4fa7cacb5ff02ca9d47a295b9f682415fee9e7e74e3ab18182177fdc
// - #55 tests/test_console_cleanup_preview_873.mjs 5022B sha256 1e78d9bfeb87ed9d32b692775d2b2549e2e8d38dfa973bb46cc28ee3341da612
// - #56 tests/test_console_cmdk_825.mjs 9084B sha256 ec5b3b1acc3641440083e788a80bb17db1169f8fb4cd868b85452042c55991f7
// - #57 tests/test_console_dep_cooldown_910.mjs 5185B sha256 acc30361cf591f69a5690a8b02a0257bdbab5dda340222a4ce5ff411f86af5fd
// - #58 tests/test_console_design_940.mjs 4024B sha256 4d6bedcdcb6cedbc2d2a4a43612bb64c63c57ffdc1b8f3d0bac880da401af8b8
// - #59 tests/test_console_diagnosis_snapshots.mjs 12660B sha256 ca2d4e6dcdbe6c8294ee19f75f7050f80280e257e9b65698bba069c835868a0e
// - #60 tests/test_console_diagnosis_snapshots_ui.mjs 7630B sha256 adeb1a2486acc5ae47d8fc89fc8cddd8e490870079000024d03cdd077e9d371b
// - #61 tests/test_console_diagnosis_ui.mjs 10459B sha256 13c4081bbd3fa27fc2b7487ca50ae8a56870a89338eac6d1daf9467b02951296
// - #62 tests/test_console_dispatch_pause.mjs 24688B sha256 d86aeb9aa69b09a9d6be81219477c8c77e80b98cf37c8e5db765768080777f86
// - #63 tests/test_console_empty_state_963.mjs 4714B sha256 2d5a893119340bc8127b62705d972ce3a18a4cb680987315b26db9b5c970b180
// - #64 tests/test_console_error_state_1036.mjs 7717B sha256 f4d219f6eefd3f1065a9300ec9ef3f467be0b1ec571e07a1d819e19afe79eb91
// - #65 tests/test_console_exception_zone_838.mjs 16711B sha256 f6b46901095cf20510bea86bfd3aec379027e7e93bb89b5d6c16719083bc4499
// - #66 tests/test_console_file_row_align_948.mjs 3419B sha256 da01b0f6a067cfb0f455a4b0d32cb18b0cdf7b1255568985fc9310c9575516fd
// - #67 tests/test_console_focus_ring_868.mjs 4859B sha256 2e40daec76c60dc826fbe8d59e713b7703127c6bc6e89dc1807280a2c72b6f7c
// - #68 tests/test_console_font_scale_760.mjs 16089B sha256 2b1525b8354d41c60db2a07f3330818b05cbb7eb041f613459b63aa69f47efcb
// - #69 tests/test_console_gate_release.mjs 23063B sha256 14d56de8ec1fd5e0f98f765bc911eaa76bfbeb625820e0b25278266c71f8106f
// - #70 tests/test_console_gate_release_ui.mjs 14548B sha256 356177d52c6f5d7649487848adde1db844e5ad1a265ed673cbadc67e55c4fd42
// - #71 tests/test_console_gzip_etag_874.mjs 7809B sha256 481cae2817578bb126bdb07df151819c17f143e20e1c601c1da60a40bf33db56
// - #72 tests/test_console_heartbeat_timeline.mjs 14313B sha256 cf0f5694cf3fb855dfba0c74952b186eb33bee22b36b3d685f303fb6b5cf7811
// - #73 tests/test_console_heartbeat_timeline_ui.mjs 5952B sha256 43fadcd3a6f3c6a5b92b1b4bbdf86dd29db0a203d8f00d7b0e10adf5e2a3803d
// - #74 tests/test_console_height_check.py 8673B sha256 bb63e48109d72754a5004efd7c033279ef6154ec462a3a731fb581f08cc26e19
// - #75 tests/test_console_inbox_dedup.mjs 16979B sha256 3814cd1e636b81012e7ecb05b869d864cde7df140274dcb5d682d578ffa89bb6
// - #76 tests/test_console_inquiry_headseq_819.mjs 20689B sha256 16a4d8283967b674b14b73feae04649241405ea711c9bdeaf8c155de1cebd2c9
// - #77 tests/test_console_kanban_title_truncate.mjs 8026B sha256 803ccea67e48bedad145576b476cb3e1bb0c2a64184ccd7133c54b5ba1d434b8
// - #78 tests/test_console_link_hover_867.mjs 6313B sha256 840d774cf47800ed88fe2e8cbf3cbc252b7a8d78fabd85b93ddd69e24f332e75
// - #79 tests/test_console_live_inbox_journal.mjs 19312B sha256 3d8044b18f09534ecc9c032b0c4e6ed3297907bb7cf80dfc726238b16aea1c14
// - #80 tests/test_console_live_read.mjs 20600B sha256 4026613f68d2012a5432a995db1398d042b514ab2a0e0cd73b562377b6465503
// Original filename as section name, assertions verbatim, closure isolation,
// imports union. Sections referencing historical snapshot fixtures
// (console-v*/server-v*) are conditionally retired: default skip, original
// text retained, set CONSOLE_OBSOLETE_1913=1 to run when fixtures present.
// Candidate only: not merged, originals not deleted, not deployed.
// Anti-double-count: live_read also in #1911 D group (pool口径差), and
// C range overlaps old-pool batch1882/1883 coverage in part; merge must
// pick one lineage per original, not stack candidates.
import test, { describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs, { readFileSync, existsSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path, { dirname, join } from "node:path";
import vm, { Script, createContext } from "node:vm";
import crypto, { createHash } from "node:crypto";
import zlib from "node:zlib";
import { spawn, spawnSync, execFileSync, execFile, execSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pickPorts, listenAsync, listenStubsWithRetry, pickFreePort, closeServer, pickPort } from "./stub_ports.mjs";
const RUN_RETIRED_1913 = process.env.CONSOLE_OBSOLETE_1913 === "1";

// ---- script section #41: test_console_banner_775.mjs RETIRED hist=console-v91.html,console-v91.html）,console-v91.html）。 ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_banner_775.mjs (script section)", async () => {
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
{ assert.equal((failed.length ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- script section #42: test_console_bind_host_786.mjs live ----
test("test_console_bind_host_786.mjs (script section)", async () => {
// tests/test_console_bind_host_786.mjs — 任务 #786：控制台监听只绑组网 IP
// 用法：node tests/test_console_bind_host_786.mjs [目标 server 文件路径]
//   目标缺省：tests/ 目录的上级目录下的 server-bind-786.mjs
//   （即中转共享区 task-786/server-bind-786.mjs.b64 解码后与 tests/ 同级存放时）。
//   也可指向基线 v93 文件做对照：基线应在静态断言与功能断言上失败。
// 功能断言会把目标文件复制到临时目录后真实启动（FLEET_CONSOLE_HOST=127.0.0.1，
// 临时端口），只验证监听行为，不改目标文件、不部署、不动现网。
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 本机 NODE_USE_ENV_PROXY=1 且 no_proxy 只含 127.0.0.1：http.get 到 127.0.0.2
// 会被误走出口代理（Node 在启动时已按该变量启用代理，事后删变量无效；
// 实测 env -u 掉代理变量的全新进程即 200）。故 HTTP 探测改用 net 直连，
// 完全不走代理逻辑，在任何机器上都直连回环。
function httpGet(host, port) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    const timer = setTimeout(() => { sock.destroy(); resolve(0); }, 3000);
    let buf = "";
    sock.on("connect", () => sock.write(`GET / HTTP/1.0\r\nHost: ${host}:${port}\r\n\r\n`));
    sock.on("data", (d) => {
      buf += d;
      const m = buf.match(/^HTTP\/\d(?:\.\d)? (\d{3})/);
      if (m) { clearTimeout(timer); sock.destroy(); resolve(Number(m[1])); }
    });
    sock.on("error", () => { clearTimeout(timer); resolve(0); });
    sock.on("close", () => { clearTimeout(timer); resolve(0); });
  });
}
const target = path.resolve(process.argv[2] || path.join(HERE, "..", "server-bind-786.mjs"));
const src = fs.readFileSync(target, "utf8");

let passed = 0;
let failed = 0;
const failures = [];
function test(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === "function") return r.then(
      () => { passed++; console.log(`ok   - ${name}`); },
      (e) => { failed++; failures.push(name); console.log(`FAIL - ${name}: ${e.message}`); });
    passed++;
    console.log(`ok   - ${name}`);
  } catch (e) {
    failed++;
    failures.push(name);
    console.log(`FAIL - ${name}: ${e.message}`);
  }
  return Promise.resolve();
}

// ---- 静态断言 ----
await test("1. 默认绑组网 IP：HOST 默认值为 100.126.115.63", () => {
  assert.match(src, /const HOST = process\.env\.FLEET_CONSOLE_HOST \|\| "100\.126\.115\.63"/);
});

await test("2. 环境变量覆盖：HOST 取自 FLEET_CONSOLE_HOST", () => {
  assert.ok(src.includes("process.env.FLEET_CONSOLE_HOST"),
    "源码中找不到 process.env.FLEET_CONSOLE_HOST");
});

await test("3. listen 调用使用 HOST 变量而非 0.0.0.0 字面量", () => {
  const m = src.match(/server\.listen\([^)]*\)/);
  assert.ok(m, "源码中找不到 server.listen 调用");
  assert.match(m[0], /server\.listen\(PORT, HOST,/);
  assert.ok(!m[0].includes("0.0.0.0"), `listen 调用仍含 0.0.0.0：${m[0]}`);
});

await test("4. 0.0.0.0 不再出现：改后文件全文不含 0.0.0.0", () => {
  assert.ok(!src.includes("0.0.0.0"), "文件仍含 0.0.0.0");
});

await test("5. PORT 默认 8380 不变", () => {
  assert.match(src, /const PORT = Number\(process\.env\.FLEET_CONSOLE_PORT \|\| 8380\)/);
});

await test("6. PORT 定义行与 v93 基线完全一致（只改监听，不动端口口径）", () => {
  const portLines = src.split("\n").filter((l) => l.startsWith("const PORT ="));
  assert.equal(portLines.length, 1, `PORT 定义行应恰好 1 行，实得 ${portLines.length}`);
  assert.equal(portLines[0], "const PORT = Number(process.env.FLEET_CONSOLE_PORT || 8380);");
});

// ---- 功能断言：真实启动 ----
async function bootServer(host, port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bind786-"));
  const serverFile = path.join(dir, "server.mjs");
  fs.copyFileSync(target, serverFile);
  // 服务端 import 的同级模块：有真实文件就用真实的，缺失则用同名桩（只为能启动；
  // 该模块与监听无关，桩不影响 listen 行为）。
  const realMod = path.join(path.dirname(target), "server-usage-nudge-writeback.mjs");
  const modFile = path.join(dir, "server-usage-nudge-writeback.mjs");
  if (fs.existsSync(realMod)) fs.copyFileSync(realMod, modFile);
  else fs.writeFileSync(modFile,
    "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
    "export function writeUsageFile() {}\n");
  fs.writeFileSync(path.join(dir, "console.html"), "<!doctype html><title>stub</title>\n");
  const child = spawn(process.execPath, [serverFile], {
    cwd: dir,
    env: { ...process.env, FLEET_CONSOLE_HOST: host, FLEET_CONSOLE_PORT: String(port),
           GHOSTBUS_DATA: path.join(dir, "data.json") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const started = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 8000);
    const iv = setInterval(() => {
      if (out.includes(`fleet-console on ${host}:${port}`)) { clearTimeout(timer); clearInterval(iv); resolve(true); }
    }, 100);
    child.on("exit", () => { clearTimeout(timer); clearInterval(iv); resolve(false); });
  });
  return { dir, child, out: () => out, started };
}

function ssListenLines(port) {
  try {
    return execFileSync("ss", ["-ltn"], { encoding: "utf8" })
      .split("\n").filter((l) => l.includes(`:${port}`));
  } catch {
    return null; // 本机无 ss：跳过该子断言
  }
}

async function runBootChecks() {
  const port = 18786 + Math.floor(Math.random() * 100);
  const { dir, child, out, started } = await bootServer("127.0.0.1", port);
  try {
    assert.ok(started, `服务端未在 8 秒内输出 fleet-console on 127.0.0.1:${port}；输出：${out().slice(0, 500)}`);
    const status = await httpGet("127.0.0.1", port);
    assert.equal(status, 200, `GET / 应返回 200，实得 ${status}`);
    const lines = ssListenLines(port);
    if (lines !== null) {
      assert.ok(lines.length >= 1, `ss 未找到监听端口 ${port}`);
      // ss 列：State Recv-Q Send-Q Local Address:Port Peer Address:Port；
      // 只看本地地址列（对端列恒为 0.0.0.0:*，不作数）。
      const locals = lines.map((l) => l.trim().split(/\s+/)[3]);
      assert.ok(locals.every((a) => a === `127.0.0.1:${port}`),
        `ss 本地监听地址不是仅 127.0.0.1:${port}：${locals.join(", ")}`);
    } else {
      console.log("     (本机无 ss，跳过 ss 监听地址子断言)");
    }
  } finally {
    child.kill("SIGKILL");
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

await test("7. 功能：默认启动只监听指定 host，HTTP 可达", runBootChecks);

await test("8. 功能：FLEET_CONSOLE_HOST 环境变量覆盖生效", async () => {
  const port = 18786 + Math.floor(Math.random() * 100);
  const { dir, child, out, started } = await bootServer("127.0.0.2", port);
  try {
    assert.ok(started, `服务端未在 8 秒内输出 fleet-console on 127.0.0.2:${port}；输出：${out().slice(0, 500)}`);
    const status = await httpGet("127.0.0.2", port);
    assert.equal(status, 200, `GET / (127.0.0.2) 应返回 200，实得 ${status}`);
  } finally {
    child.kill("SIGKILL");
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`\n${passed} passed, ${failed} failed` + (failures.length ? ` — 失败：${failures.join("；")}` : ""));
{ assert.equal((failed ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- script section #43: test_console_board_column_headers.mjs RETIRED hist=console-v77.html,console-v77.html； ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_board_column_headers.mjs (script section)", async () => {
// #697 任务看板三列列头计数与颜色统一测试
// 用法：node tests/test_console_board_column_headers.mjs [console.html 路径] [v77 基线路径]
//   不传路径时，默认读测试文件同级目录下的 console-697.html 与 console-v77.html；
//   若只有 base64 交付件，可先解码：base64 -d console-ui-697.html.b64 > console-697.html
//   对 v77 基线跑同一套应至少 4 项失败（列头格式不统一）。
// 纯静态检查，不依赖浏览器与任何第三方包。
const here = path.dirname(fileURLToPath(import.meta.url));
function resolveHtml(defName, arg) {
  if (arg) return arg;
  const cands = [path.join(here, '..', defName)];
  for (const c of cands) if (existsSync(c)) return c;
  console.error(`找不到 ${defName}，请传路径：node tests/test_console_board_column_headers.mjs <console.html> [v77 基线]`);
  { assert.equal((2), 0, 'script section exit code (harness adaptation #1913)'); return; }
}
const htmlPath = resolveHtml('console-697.html', process.argv[2]);
const basePath = resolveHtml('console-v77.html', process.argv[3]);
const html = readFileSync(htmlPath, 'utf-8');
const baseline = readFileSync(basePath, 'utf-8');
const styleOf = (h) => (h.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
const scriptOf = (h) => (h.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
const results = [];
function test(name, fn) {
  let ok = false, detail = '';
  try { const r = fn(); ok = r === true; detail = typeof r === 'string' ? r : ''; }
  catch (e) { detail = '异常：' + e.message; }
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const has = (re, s = html) => re.test(s);

// 断言函数抽出，供测试 8 在 v77 基线上复用。
function checkStaticHeaders(h) {
  const heads = [...h.matchAll(/<h3 class="board-column__title" id="h-[qcd]">([\s\S]*?)<\/h3>/g)];
  if (heads.length !== 3) return `列头 h3 不是 3 个，实为 ${heads.length}`;
  for (const [, inner] of heads) {
    if ((inner.match(/board-column__count/g) || []).length !== 1) return `列头计数 span 不是各 1 个：${inner}`;
  }
  const doneInner = (h.match(/id="h-d">([\s\S]*?)<\/h3>/) || [])[1] || '';
  if (!/board-column__note">最近 20<\/span>/.test(doneInner)) return '已完成列缺少独立的 note span（最近 20）';
  if (/已完成（最近 20）/.test(h)) return '静态 h-d 仍是“已完成（最近 20）”，备注未移出计数括号';
  if ((h.match(/board-column__note/g) || []).length < 2) return 'note 样式/结构出现次数不足（应 ≥2：静态 span + 样式规则）';
  return true;
}
function checkCountStyle(h) {
  const style = styleOf(h);
  const countRules = style.match(/\.board-column__count\{[^}]*\}/g) || [];
  if (countRules.length !== 1) return `.board-column__count 规则不是唯一，实为 ${countRules.length}`;
  if (!/\.board-column__count\{[^}]*color:var\(--accent\)/.test(style)) return '计数未用强调色 var(--accent)';
  if (!/\.board-column__count\{[^}]*font-weight:600/.test(style)) return '计数未加粗（font-weight:600）';
  if (/\.board-column__count\{[^}]*font-size:/.test(style)) return '计数另设了 font-size，应继承列头同一字号';
  if (!/\.board-column__title\{[^}]*font-size:13px/.test(style)) return '列头字号不是 13px';
  if ((h.match(/class="board-column__title"/g) || []).length !== 3) return '三列未共用 board-column__title';
  return true;
}
function checkBranches(h) {
  for (const id of ['h-q', 'h-c', 'h-d']) {
    if (new RegExp(`\\$\\('${id}'\\)\\.textContent`).test(h)) return `仍有直接赋值 ${id}.textContent，未走统一 helper`;
  }
  for (const id of ['h-q', 'h-c', 'h-d']) {
    const n = (h.match(new RegExp(`setBoardHeader\\('${id}',`, 'g')) || []).length;
    if (n !== 2) return `setBoardHeader('${id}') 应出现 2 次（两分支），实为 ${n}`;
  }
  return true;
}
function checkDoneCount(h) {
  const tpl = h.match(/function setBoardHeader[\s\S]*?\n\}/);
  if (!tpl) return '未找到 setBoardHeader';
  if (!/board-column__count">（' \+ count \+ '）/.test(tpl[0])) return '计数模板不是“（count）”纯数字格式';
  if (/最近 20/.test(tpl[0].replace(/esc\(note\)/, '')) && !/note \?/.test(tpl[0])) return '计数模板里混入了“最近 20”';
  const calls = [...h.matchAll(/setBoardHeader\('h-d', '已完成', ([^)]+)\)/g)];
  if (calls.length !== 2) return `h-d 调用不是 2 次，实为 ${calls.length}`;
  const withNote = calls.filter(([, args]) => /'最近 20'/.test(args));
  if (withNote.length !== 1) return `“最近 20”备注应只在 1 处调用（未筛选分支），实为 ${withNote.length}`;
  if (/已完成（\$\{[^}]*\}，最近 20）/.test(h)) return '仍有“已完成（N，最近 20）”旧格式';
  return true;
}

// 1. 三列静态列头结构一致
test('三列静态列头结构一致：各含 1 个计数 span，仅已完成列有独立 note', () => checkStaticHeaders(html));

// 2. 计数样式统一：同一规则、强调色、继承同一字号
test('计数样式统一：.board-column__count 唯一，强调色 + 加粗，不另设字号', () => checkCountStyle(html));

// 3. 两分支列头格式一致：均走同一 helper，各列头赋值 2 次
test('两分支列头格式一致：无直接 textContent 赋值，三列各走 helper 2 次', () => checkBranches(html));

// 4. 已完成计数括号内只有数字，“最近 20”只作备注
test('已完成计数括号内只有数字：“最近 20”只在未筛选分支作备注', () => checkDoneCount(html));

// 5. 其他页未动：与 v77 基线逐行 diff，改动行只含列头相关标记
test('其他页未动：与 v77 diff 的增删行只涉及看板列头', () => {
  const countLines = (h) => {
    const m = new Map();
    for (const l of h.split('\n')) m.set(l, (m.get(l) || 0) + 1);
    return m;
  };
  const base = countLines(baseline), next = countLines(html);
  const allowed = /board-column__|setBoardHeader|h-q|h-c|h-d|最近 ?20|列头/;
  const structural = /^\s*[{}]\s*$/; // helper 函数体独占的 { / } 行
  const changed = [];
  for (const [l, n] of base) { const d = n - (next.get(l) || 0); for (let i = 0; i < d; i++) changed.push(l); }
  for (const [l, n] of next) { const d = n - (base.get(l) || 0); for (let i = 0; i < d; i++) changed.push(l); }
  if (!changed.length) return '与基线无任何差异，未改动';
  const bad = changed.filter((l) => !allowed.test(l) && !structural.test(l));
  if (bad.length) return `改动行超出列头范围：${bad.slice(0, 3).join(' / ')}`;
  if (changed.length > 40) return `改动行数 ${changed.length}，超过 40 行上限`;
  return true;
});

// 6. 列头不增高、不溢出：标题无新增内外边距/行高，计数与备注均为行内元素
test('列头不增高不溢出：标题盒模型未动，计数/备注无块级与定宽', () => {
  const style = styleOf(html);
  const title = (style.match(/\.board-column__title\{[^}]*\}/) || [''])[0];
  if (!/font-size:13px;font-weight:500;color:var\(--text-2\);margin:0 0 10px/.test(title)) return '列头基础规则被改动';
  if (/\.board-column__count\{[^}]*(display:block|width:|font-size:)/.test(style)) return '计数 span 被改成块级/定宽/另设字号';
  if (/\.board-column__note\{[^}]*(display:block|width:|font-size:)/.test(style)) return '备注 span 被改成块级/定宽/另设字号';
  if (!/\.board-grid\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(style)) return '三列网格规则被改动';
  return true;
});

// 7. 内联 JS 语法通过
test('内联 JS 语法通过（vm.Script 解析）', () => {
  const code = scriptOf(html);
  if (!code) return '未找到 <script>';
  new Script(code);
  return true;
});

// 8. v77 基线对照：同一套断言在基线上至少 4 项失败
test('v77 基线对照：测试 1–4 在基线上至少 4 项失败', () => {
  const checks = [checkStaticHeaders, checkCountStyle, checkBranches, checkDoneCount];
  const fails = checks.filter((fn) => fn(baseline) !== true).length;
  if (fails < 4) return `基线只失败 ${fails} 项，不足 4 项（断言可能未覆盖 v77 的不统一处）`;
  return true;
});

const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} 通过 — ${htmlPath}（基线 ${basePath}）`);
if (passed !== results.length) {
  console.log('失败项：' + results.filter(r => !r.ok).map(r => r.name).join('；'));
  { assert.equal((1), 0, 'script section exit code (harness adaptation #1913)'); return; }
}
});

// ---- script section #44: test_console_board_narrative_876.mjs RETIRED hist=console-v116.html,console-v116.html（总管入库适配）；传 ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_board_narrative_876.mjs (script section)", async () => {
// 任务 #876：看板叙事摘要（看板页顶当日进展一句）。
// 用法：node tests/test_console_board_narrative_876.mjs [console.html 路径]
// 缺省测仓库 ../console-v116.html（总管入库适配）；传 v115 基线路径做对照（应有失败）。
const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v116.html");
const html = readFileSync(target, "utf8");

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

const m = html.match(/\/\* board-narrative-876:start \*\/([\s\S]*?)\/\* board-narrative-876:end \*\//);
check("存在 board-narrative-876 纯函数块", !!m);
let api = null;
if (m) {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(m[1] + "\nthis.__api = { boardTokyoDay, boardNarrativeStats, boardNarrativeText };", ctx);
  api = ctx.__api;
}
check("纯函数可运行", !!api);

// 固定 now：2026-12-11T03:00:00Z = Asia/Tokyo 2026-12-11 12:00
const NOW = Date.parse("2026-12-11T03:00:00Z");
const stats = st => api && api.boardNarrativeStats(st, NOW);
const text = st => api && api.boardNarrativeText(st, NOW);

// 今日完成计数（completedAt 落在东京当日）
const s1 = stats({ done: [
  { completedAt: "2026-12-11T01:00:00Z", review: "approved" },
  { completedAt: "2026-12-10T16:00:00Z", review: "approved" }, // JST 12-11 01:00
  { completedAt: "2026-12-09T16:00:00Z", review: "approved" }, // JST 12-10
], queued: [], claimed: [] });
check("今日完成计数正确", !!s1 && s1.todayDone === 2);

// 东京日界：UTC 前一日 14:59Z = JST 当日 23:59 不计；15:00Z = JST 次日 00:00 计入
const s2 = stats({ done: [
  { completedAt: "2026-12-10T14:59:00Z", review: "approved" },
  { completedAt: "2026-12-10T15:00:00Z", review: "approved" },
], queued: [], claimed: [] });
check("东京日界（UTC 前一日晚间完成件不计入今日）", !!s2 && s2.todayDone === 1);
check("boardTokyoDay 用 Asia/Tokyo", !!api && api.boardTokyoDay(Date.parse("2026-12-10T15:00:00Z")) === "2026-12-11");

// completedAt 缺失时用 updatedAt
const s3 = stats({ done: [{ updatedAt: "2026-12-11T02:00:00Z", review: "approved" }], queued: [], claimed: [] });
check("completedAt 缺失用 updatedAt", !!s3 && s3.todayDone === 1);

// done 最近 20 件全为今日 → 只能确证下限，文案「至少」
const full = Array.from({ length: 20 }, () => ({ completedAt: "2026-12-11T01:00:00Z", review: "approved" }));
check("20 件全今日时文案为至少", !!api && text({ done: full, queued: [], claimed: [] }).includes("今日已完成至少 20 件"));
const notFull = full.slice(0, 19).concat([{ completedAt: "2026-12-09T01:00:00Z", review: "approved" }]);
check("20 件含非今日时计数确切无至少", !!api && text({ done: notFull, queued: [], claimed: [] }).includes("今日已完成 19 件"));

// 卡住：claimed 超 30 分钟 + queued 超 30 分钟合并；恰好 30 分钟不算超
const s4 = stats({ done: [], claimed: [
  { claimedAt: "2026-12-11T02:29:00Z" }, // 31 分钟
  { claimedAt: "2026-12-11T02:30:00Z" }, // 恰好 30 分钟
  { claimedAt: "2026-12-11T02:50:00Z" }, // 10 分钟
], queued: [
  { createdAt: "2026-12-11T01:00:00Z" }, // 2 小时
  { createdAt: "2026-12-11T02:59:00Z" },
] });
check("卡住计数正确（claimed+queued，超 30 分钟）", !!s4 && s4.stuck === 2);
check("有卡住文案", !!api && text({ done: [], claimed: [{ claimedAt: "2026-12-11T01:00:00Z" }], queued: [] }).includes("1 件卡住超 30 分钟"));

// 无卡住 / 待审为 0 的文案变化
const t0 = text({ done: [{ completedAt: "2026-12-11T01:00:00Z", review: "approved" }], queued: [], claimed: [] });
check("无卡住文案变化", !!t0 && t0.includes("无卡住项") && !t0.includes("0 件卡住"));
check("待审为 0 文案变化", !!t0 && t0.includes("无待审") && !t0.includes("0 件待审"));
check("今日暂无完成文案", !!api && text({ done: [], queued: [], claimed: [] }).startsWith("今日暂无完成"));

// 待审由 done.review 推导（非 approved/rejected）
const s5 = stats({ done: [
  { completedAt: "2026-12-11T01:00:00Z", review: "approved" },
  { completedAt: "2026-12-11T01:00:00Z", review: "rejected" },
  { completedAt: "2026-12-11T01:00:00Z", review: "pending" },
  { completedAt: "2026-12-11T01:00:00Z" },
], queued: [], claimed: [] });
check("待审数由 review 字段推导", !!s5 && s5.pending === 2);
check("待审文案", !!api && text({ done: [{ completedAt: "2026-12-11T01:00:00Z", review: "pending" }], queued: [], claimed: [] }).includes("1 件待审"));

// state 有现成待审字段时优先用它
const s6 = stats({ review: { pending: 7 }, done: [{ completedAt: "2026-12-11T01:00:00Z", review: "pending" }], queued: [], claimed: [] });
check("现成待审字段优先", !!s6 && s6.pending === 7);

// 数字不写死：换桩数据文案随变
const ta = text({ done: [{ completedAt: "2026-12-11T01:00:00Z", review: "pending" }], queued: [], claimed: [] });
const tb = text({ done: [
  { completedAt: "2026-12-11T01:00:00Z", review: "pending" },
  { completedAt: "2026-12-11T01:30:00Z", review: "pending" },
  { completedAt: "2026-12-11T02:00:00Z", review: "pending" },
], queued: [{ createdAt: "2026-12-11T01:00:00Z" }], claimed: [] });
check("数字不写死（换桩数据文案随变）", !!ta && !!tb && ta !== tb && tb.includes("今日已完成 3 件") && tb.includes("3 件待审"));

// 千分位
const manyQueued = Array.from({ length: 1234 }, () => ({ createdAt: "2026-12-11T01:00:00Z" }));
check("数字千分位", !!api && text({ done: [], queued: manyQueued, claimed: [] }).includes("1,234 件卡住"));

// 坏数据不抛错
check("null/空 state 安全", !!api && text(null).includes("今日暂无完成") && text({}).includes("无卡住项"));
const s7 = stats({ done: [{ completedAt: "不是时间" }, null], queued: [{ createdAt: "" }], claimed: [{}] });
check("无效时间忽略", !!s7 && s7.todayDone === 0 && s7.stuck === 0);

// 页面结构：叙事行在看板页顶、筛选条（board-agent）上方，一行低权重文本
const idxNarr = html.indexOf('id="board-narrative"');
const idxFilter = html.indexOf('id="board-agent"');
const idxBoard = html.indexOf('data-pane="board"');
check("看板页顶有叙事摘要行", idxNarr > idxBoard && idxBoard >= 0);
check("叙事行在筛选条上方", idxNarr >= 0 && idxFilter > idxNarr);
check("叙事行样式沿用 text-dim 且无新色值", html.includes('class="text-dim board-narrative"') &&
  /\.board-narrative\{[^}]*\}/.test(html) && !/\.board-narrative\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
check("renderBoard 接线实时拼文案", /renderBoard\(\)\{[\s\S]{0,300}board-narrative[\s\S]{0,200}boardNarrativeText\(state, Date\.now\(\)\)/.test(html));
check("既有筛选元素 id 未删", html.includes('id="board-q"') && html.includes('id="board-counts"') && html.includes('id="col-q"'));

// 内联 JS 可编译
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]).filter(s => s.trim());
let compiles = scripts.length > 0;
for (const s of scripts) { try { new vm.Script(s); } catch { compiles = false; } }
check("内联 JS 可编译（" + scripts.length + " 段）", compiles);

console.log(`\n${pass} 通过 / ${fail} 失败`);
{ assert.equal((fail ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- framework section #45: test_console_boot_tunnel_overview_920.mjs RETIRED hist=console-v118.html,console-v119.html ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_boot_tunnel_overview_920.mjs", async () => {
// test_console_boot_tunnel_overview_920.mjs — 开机自检结果进控制台总览（任务 #920）。
// 抽取 console.html 中 boot-tunnel-920 纯函数块与异常区 computeExceptionZone
// 直接调用断言；不连现网、不调服务端。
// 运行：node --test tests/test_console_boot_tunnel_overview_920.mjs
// 对 v118 基线复跑：CONSOLE_FILE=../console-v118.html node --test tests/test_console_boot_tunnel_overview_920.mjs
// （基线无纯函数块与总览行，应多项失败。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = process.env.CONSOLE_FILE
  ? path.resolve(process.env.CONSOLE_FILE)
  : [path.join(HERE, "..", "console-v119.html"), path.join(HERE, "..", "console", "console.html"), path.join(HERE, "..", "console.html")].find(p => fs.existsSync(p));
const html = fs.readFileSync(FILE, "utf8");

function extract(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a < 0 || b < 0 || b <= a) return null;
  return html.slice(a, b);
}

let api = null;
try {
  const dep = extract("/* dep-cooldown-910:start */", "/* dep-cooldown-910:end */");
  const pure = extract("/* boot-tunnel-920:start */", "/* boot-tunnel-920:end */");
  const exc = extract("const EXC_STUCK_MS", "function excDetail");
  if (dep && pure && exc) {
    api = new Function(
      dep + "\n" + pure + "\n" + exc +
      "\nreturn { BOOT_TUNNEL_PATH, bootTunnelModel, bootTunnelParse," +
      " bootTunnelLineText, bootTunnelJst, bootTunnelRedact," +
      " computeExceptionZone, EXC_CATS };"
    )();
  }
} catch (e) { api = null; }

const need = () => assert.ok(api, "boot-tunnel-920 纯函数块缺失或无法求值");
const PASS = { at: "2026-12-11T01:02:03.000Z", result: "PASS", summary: "隧道与中转均通" };
const FAIL = { at: "2026-12-11T01:02:03.000Z", result: "FAIL", summary: "隧道未通" };
const emptyState = { claimed: [], agents: [], done: [] };

test("PASS 显示判定时间（JST）＋结果＋摘要，不进异常区", () => {
  need();
  const m = api.bootTunnelModel(PASS);
  assert.equal(m.known, true);
  assert.equal(api.bootTunnelLineText(m),
    "开机自检 2026-12-11 10:02:03 JST · PASS · 隧道与中转均通");
  const z = api.computeExceptionZone(emptyState, [], 0, null, PASS);
  assert.equal(z.bootTunnel.count, 0);
  assert.equal(z.bootTunnel.known, true);
  assert.equal(z.total, 0);
  assert.equal(z.allOk, true);
});

test("FAIL 进异常区计数（小写 fail 同样认）", () => {
  need();
  for (const data of [FAIL, { ...FAIL, result: "fail" }, { ...FAIL, result: " Fail " }]) {
    const m = api.bootTunnelModel(data);
    assert.equal(m.known, true);
    assert.equal(m.result, "FAIL");
    assert.equal(m.exception, true);
    assert.equal(m.exceptionCount, 1);
    const z = api.computeExceptionZone(emptyState, [], 0, null, data);
    assert.equal(z.bootTunnel.count, 1);
    assert.equal(z.total, 1);
    assert.equal(z.allOk, false);
  }
  assert.ok(api.EXC_CATS.some(c => c.key === "bootTunnel" && c.label === "开机自检"));
});

test("文件缺失（null）显示未知、不进异常区", () => {
  need();
  const m = api.bootTunnelModel(null);
  assert.equal(m.known, false);
  assert.equal(api.bootTunnelLineText(m), "开机自检未知");
  const z = api.computeExceptionZone(emptyState, [], 0, null, null);
  assert.equal(z.bootTunnel.count, 0);
  assert.equal(z.bootTunnel.known, false);
  assert.equal(z.total, 0);
});

test("坏 JSON 显示未知", () => {
  need();
  assert.equal(api.bootTunnelParse("{not json").known, false);
  assert.equal(api.bootTunnelParse("").known, false);
  assert.equal(api.bootTunnelLineText(api.bootTunnelParse("[]")), "开机自检未知");
});

test("非法 result 显示未知、不进异常区", () => {
  need();
  for (const result of ["OK", "ERROR", "", "PASSED", 1, null]) {
    const m = api.bootTunnelModel({ ...PASS, result });
    assert.equal(m.known, false, String(result));
    assert.equal(m.exceptionCount, 0);
  }
});

test("字段缺失或类型不对显示未知", () => {
  need();
  for (const bad of [
    { result: "PASS", summary: "x" },
    { at: PASS.at, summary: "x" },
    { at: PASS.at, result: "PASS" },
    { ...PASS, at: 12345 },
    { ...PASS, at: "garbage" },
    { ...PASS, summary: 42 },
    [], "x", 42,
  ]) {
    assert.equal(api.bootTunnelModel(bad).known, false, JSON.stringify(bad));
  }
});

test("摘要脱敏：token/key/password/secret/Bearer 值不得原样显示", () => {
  need();
  const raw = "token=abc123 key: def456 password=hunter2 secret='s3cr3t' " +
    '"token": "quoted99" Authorization: Bearer xyz789 隧道未通';
  const m = api.bootTunnelModel({ ...FAIL, summary: raw });
  assert.equal(m.known, true);
  for (const leaked of ["abc123", "def456", "hunter2", "s3cr3t", "quoted99", "xyz789"]) {
    assert.ok(!m.summary.includes(leaked), leaked);
    assert.ok(!api.bootTunnelLineText(m).includes(leaked), leaked);
  }
  assert.ok(m.summary.includes("Bearer ***"));
  assert.ok(m.summary.includes("隧道未通"));
});

test("摘要截断显示", () => {
  need();
  const m = api.bootTunnelModel({ ...PASS, summary: "长".repeat(300) });
  assert.ok(m.summary.length <= 121);
  assert.ok(m.summary.endsWith("…"));
});

test("判定时间 JST 格式化（UTC+9，含跨日）", () => {
  need();
  assert.equal(api.bootTunnelJst("2026-12-11T01:02:03.000Z"), "2026-12-11 10:02:03 JST");
  assert.equal(api.bootTunnelJst("2026-12-11T16:30:00.000Z"), "2026-12-12 01:30:00 JST");
  assert.equal(api.bootTunnelJst("not-a-date"), null);
});

test("总览接线：固定文件路径、总览行元素与主刷新加载", () => {
  need();
  assert.equal(api.BOOT_TUNNEL_PATH, "boot-tunnel-latest.json");
  assert.ok(html.includes('id="ov-boot-tunnel"'));
  assert.ok(html.includes("loadBootTunnel();"));
  assert.ok(html.includes("/api/ws/file?path=' + encodeURIComponent(BOOT_TUNNEL_PATH)"));
});
});

// ---- framework section #46: test_console_bulk_ops_762.mjs RETIRED hist=server-v89.mjs ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_bulk_ops_762.mjs", async () => {
// test_console_bulk_ops_762.mjs — 控制台任务批量操作测试（任务 #762）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-bulk-762.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；bus_create_task
// 返回递增 id，可按需模拟取消失败。覆盖：批量取消 3 件、批量改派 2 件、
// 非法 id 跳过、空列表 400、非法 action/超 50/改派缺 assignee 400、
// 取消中转失败记 failed 不中断整批、改派目标非法逐项 failed、
// 改派默认 reason、改派已终态任务跳过；另断言逐项审计
// （task.bulk-cancelled / task.bulk-reassigned）与汇总审计 task.bulk。
// 运行：node --test tests/test_console_bulk_ops_762.mjs
// 跑基线对照：TEST_SERVER_SRC=server-v89.mjs node --test tests/test_console_bulk_ops_762.mjs
// （基线无 /api/tasks/bulk 路由，预期 9 项 0 过，证明测试能检出改动）。
// （与 server-bulk-762.mjs / server-v89.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测服务端：默认批量版；TEST_SERVER_SRC 可改成 server-v89.mjs 跑基线对照。
const SERVER_SRC = process.env.TEST_SERVER_SRC || "server-bulk-762.mjs";
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();

function makeData(tasks) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: tasks || [], messages: [], events: [], files: {},
  };
}
const T = (id, status, assignee = "worker-01") => ({
  id, title: `批量测试任务 ${id}`, body: `正文 ${id}`,
  assignee, claimedBy: status === "claimed" ? assignee : null,
  status, createdAt: NOW, updatedAt: NOW,
});

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回
// 递增 id；failCancelIds 里的 id 调 bus_cancel_task 返回 isError，模拟取消失败。
const busCalls = [];
let nextTaskId = 900;
const failCancelIds = new Set();
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    res.writeHead(200, { "Content-Type": "application/json" });
    if (name === "bus_cancel_task" && failCancelIds.has(args.id)) {
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
        result: { isError: true, content: [{ text: "cancel failed" }] } }));
      return;
    }
    const result = name === "bus_create_task" ? { id: nextTaskId++ } : { ok: true };
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-console-bulk-762-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(tasks) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(tasks)));
}
function calls(name) {
  return busCalls.filter((c) => c.name === name);
}
async function audit() {
  const r = await fetch(BASE + "/api/audit?limit=100");
  return (await r.json()).audit;
}
function auditsOf(list, action) {
  return list.filter((a) => a.action === action);
}
async function bulk(body) {
  const r = await fetch(BASE + "/api/tasks/bulk", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  writeData([]);
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members: [{ name: "worker-02", week_pct: 10 }], pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-bulk-762.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile);
  // v89 起服务端 import ./server-usage-nudge-writeback.mjs（任务 #690）：
  // 与批量操作无关，测试只放同款桩（任务 #706 同法），不从共享区取原文件。
  fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
    "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n"
    + "export function writeUsageFile() {}\n");
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("批量取消 3 件：逐个取消、记审计、汇总计数全对", async () => {
  writeData([T(101, "queued"), T(102, "claimed"), T(103, "queued")]);
  const beforeCancel = calls("bus_cancel_task").length;
  const beforeAudit = auditsOf(await audit(), "task.bulk-cancelled").length;
  const r = await bulk({ ids: [101, 102, 103], action: "cancel", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.deepEqual(r.json.counts, { total: 3, ok: 3, skipped: 0, failed: 0 });
  assert.deepEqual(r.json.results.map((x) => [x.id, x.outcome]),
    [[101, "cancelled"], [102, "cancelled"], [103, "cancelled"]]);
  assert.equal(calls("bus_cancel_task").length, beforeCancel + 3, JSON.stringify(busCalls));
  assert.deepEqual(calls("bus_cancel_task").slice(-3).map((c) => c.args.id), [101, 102, 103]);
  assert.ok(calls("bus_cancel_task").slice(-3).every((c) => c.args.agent === "console"));
  const after = auditsOf(await audit(), "task.bulk-cancelled");
  assert.equal(after.length, beforeAudit + 3, JSON.stringify(await audit()));
  // /api/audit 按时间倒序：最新 3 条即本次的，集合比较（同毫秒时序不保证）。
  assert.deepEqual(after.slice(0, 3).map((a) => a.target).sort(),
    ["task:101", "task:102", "task:103"]);
  const summary = auditsOf(await audit(), "task.bulk")[0];
  assert.ok(summary && summary.target === "task:bulk", JSON.stringify(await audit()));
  assert.match(summary.detail, /共 3 项，成功 3/);
});

test("批量改派 2 件：复用单任务改派流程、记批量审计、不记单任务审计", async () => {
  writeData([T(111, "queued"), T(112, "claimed")]);
  const beforeCreate = calls("bus_create_task").length;
  const beforeRe = auditsOf(await audit(), "task.bulk-reassigned").length;
  const beforeSingle = auditsOf(await audit(), "task.reassigned").length;
  const r = await bulk({ ids: [111, 112], action: "reassign",
    assignee: "worker-02", reason: "批量改派测试", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.counts, { total: 2, ok: 2, skipped: 0, failed: 0 });
  assert.equal(r.json.assignee, "worker-02");
  assert.deepEqual(r.json.results.map((x) => [x.id, x.outcome]),
    [[111, "reassigned"], [112, "reassigned"]]);
  assert.ok(r.json.results.every((x) => typeof x.newTaskId === "number"
    && x.newTaskId >= 900 && x.fromAssignee === "worker-01"));
  assert.equal(calls("bus_create_task").length, beforeCreate + 2);
  assert.ok(calls("bus_create_task").slice(-2)
    .every((c) => c.args.assignee === "worker-02" && c.args.agent === "console"));
  assert.equal(calls("bus_comment_task").length >= 2, true);
  assert.equal(calls("bus_cancel_task").filter((c) => [111, 112].includes(c.args.id)).length, 2);
  const afterRe = auditsOf(await audit(), "task.bulk-reassigned");
  assert.equal(afterRe.length, beforeRe + 2, JSON.stringify(await audit()));
  assert.deepEqual(afterRe.slice(0, 2).map((a) => a.target).sort(),
    ["task:111", "task:112"]);
  assert.match(afterRe[0].detail, /改派给 worker-02/);
  // 批量改派只记 task.bulk-reassigned，不混记单任务的 task.reassigned。
  assert.equal(auditsOf(await audit(), "task.reassigned").length, beforeSingle);
});

test("非法 id 跳过：查无任务、非数字、已终态都记 skipped，不整体失败", async () => {
  writeData([T(101, "queued"), T(105, "done"), T(106, "cancelled")]);
  const beforeCancel = calls("bus_cancel_task").length;
  const r = await bulk({ ids: [101, 99999, "abc", 105, 106], action: "cancel" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.counts, { total: 5, ok: 1, skipped: 4, failed: 0 });
  assert.deepEqual(r.json.results.map((x) => [x.id, x.outcome, x.error]),
    [[101, "cancelled", undefined], [99999, "skipped", "no task"],
     ["abc", "skipped", "invalid id"], [105, "skipped", "task already finished"],
     [106, "skipped", "task already finished"]]);
  // 只有有效未终态的 101 真调了中转取消。
  assert.equal(calls("bus_cancel_task").length, beforeCancel + 1);
  assert.equal(calls("bus_cancel_task").at(-1).args.id, 101);
});

test("空列表 400：ids 为空数组或缺失都回 400，不调中转", async () => {
  writeData([T(101, "queued")]);
  const beforeCancel = calls("bus_cancel_task").length;
  for (const body of [{ ids: [], action: "cancel" }, { action: "cancel" }]) {
    const r = await bulk(body);
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.ok(r.json.error, JSON.stringify(r.json));
  }
  assert.equal(calls("bus_cancel_task").length, beforeCancel, "空列表不得调中转");
});

test("请求非法 400：action 非法、超 50 项、改派缺 assignee", async () => {
  writeData([T(101, "queued")]);
  let r = await bulk({ ids: [101], action: "delete" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  r = await bulk({ ids: Array.from({ length: 51 }, (_, i) => 1000 + i), action: "cancel" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  r = await bulk({ ids: [101], action: "reassign" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  r = await bulk({ ids: [101], action: "reassign", assignee: "   " });
  assert.equal(r.status, 400, JSON.stringify(r.json));
});

test("取消中转失败记 failed 不中断整批：失败项无审计，其余照常取消", async () => {
  writeData([T(101, "queued"), T(102, "queued"), T(103, "queued")]);
  failCancelIds.add(102);
  const beforeAudit = auditsOf(await audit(), "task.bulk-cancelled").length;
  try {
    const r = await bulk({ ids: [101, 102, 103], action: "cancel" });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.counts, { total: 3, ok: 2, skipped: 0, failed: 1 });
    assert.deepEqual(r.json.results.map((x) => [x.id, x.outcome]),
      [[101, "cancelled"], [102, "failed"], [103, "cancelled"]]);
    assert.equal(r.json.results[1].error, "cancel failed");
    const after = auditsOf(await audit(), "task.bulk-cancelled");
    assert.equal(after.length, beforeAudit + 2, JSON.stringify(await audit()));
    assert.deepEqual(after.slice(0, 2).map((a) => a.target).sort(),
      ["task:101", "task:103"]);
  } finally {
    failCancelIds.delete(102);
  }
});

test("改派目标非法逐项 failed：console 当目标不建任务、不记改派审计", async () => {
  writeData([T(111, "queued"), T(112, "queued")]);
  const beforeCreate = calls("bus_create_task").length;
  const beforeRe = auditsOf(await audit(), "task.bulk-reassigned").length;
  const r = await bulk({ ids: [111, 112], action: "reassign", assignee: "console", reason: "x" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.counts, { total: 2, ok: 0, skipped: 0, failed: 2 });
  assert.ok(r.json.results.every((x) => x.outcome === "failed" && x.error === "service-account"));
  assert.equal(calls("bus_create_task").length, beforeCreate, "非法目标不得建任务");
  assert.equal(auditsOf(await audit(), "task.bulk-reassigned").length, beforeRe);
  // 未知成员同样逐项 failed。
  const r2 = await bulk({ ids: [111], action: "reassign", assignee: "ghost-99", reason: "x" });
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.results[0].outcome, "failed");
  assert.equal(r2.json.results[0].error, "unknown agent");
});

test("改派默认 reason：reason 缺省时留言用“批量改派”，改派照常成功", async () => {
  writeData([T(121, "queued")]);
  const beforeComment = calls("bus_comment_task").length;
  const r = await bulk({ ids: [121], action: "reassign", assignee: "worker-02" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].outcome, "reassigned");
  const comment = calls("bus_comment_task").at(-1);
  assert.equal(comment.args.id, 121);
  assert.match(comment.args.body, /批量改派/);
});

test("改派已终态任务跳过：done 任务不建新任务，有效任务照常改派", async () => {
  writeData([T(131, "queued"), T(132, "done")]);
  const beforeCreate = calls("bus_create_task").length;
  const r = await bulk({ ids: [131, 132], action: "reassign",
    assignee: "worker-02", reason: "批量改派测试" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.counts, { total: 2, ok: 1, skipped: 1, failed: 0 });
  assert.deepEqual(r.json.results.map((x) => [x.id, x.outcome]),
    [[131, "reassigned"], [132, "skipped"]]);
  assert.equal(r.json.results[1].error, "task already finished");
  assert.equal(calls("bus_create_task").length, beforeCreate + 1);
  assert.equal(calls("bus_create_task").at(-1).args.title, "批量测试任务 131");
});
});

// ---- script section #47: test_console_bulk_ui_784.mjs RETIRED hist=console-v94.html,console-v94.html）。 ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_bulk_ui_784.mjs (script section)", async () => {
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
{ assert.equal((failed.length ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- script section #48: test_console_button_states_858.mjs RETIRED hist=console-v110.html ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_button_states_858.mjs (script section)", async () => {
// 任务 #858：按钮三态（默认/悬停/禁用）样式统一。
// 用法：node tests/test_console_button_states_858.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v109 基线路径可做对照（应至少 3 项失败）。
const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v110.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");

// 解析 CSS 规则：selector -> 声明体（同名后者覆盖）
const rules = new Map();
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim().replace(/\s+/g, " ");
  if (sel) rules.set(sel, m[2].trim());
}
const rule = sel => rules.get(sel) || "";
const GUARD = ":not(:disabled):not([disabled]):hover";

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 1. 默认态：浅色雾蓝灰底 + 边框 + pointer，尺寸与基线一致
check("默认态 .btn：surface-2 底/border 边框/cursor:pointer/原 padding 与字号行高",
  rule(".btn").includes("background:var(--surface-2)") &&
  rule(".btn").includes("border:1px solid var(--border)") &&
  rule(".btn").includes("cursor:pointer") &&
  rule(".btn").includes("padding:5px 12px") &&
  rule(".btn").includes("font-size:14px") &&
  rule(".btn").includes("line-height:1.4"));

// 2. 悬停态：可见但克制——底色切已有雾蓝灰令牌 --border，边框/字色 accent
check("悬停态 .btn：底色 var(--border) 雾蓝灰令牌 + accent 边框/字色",
  rule(".btn" + GUARD).includes("background:var(--border)") &&
  rule(".btn" + GUARD).includes("border-color:var(--accent)") &&
  rule(".btn" + GUARD).includes("color:var(--accent)"));

// 3. 悬停守卫：禁用（:disabled 与 [disabled]）不触发悬停高亮
check("悬停守卫：.btn 悬停规则带 :not(:disabled):not([disabled])",
  rules.has(".btn" + GUARD));

// 4. primary 变体三态：默认 accent 底，悬停守卫且保持 accent-ink
check("变体 primary：默认 accent 底，悬停守卫且保持 accent 底/accent-ink 字",
  rule(".btn--primary").includes("background:var(--accent)") &&
  rule(".btn--primary" + GUARD).includes("background:var(--accent)") &&
  rule(".btn--primary" + GUARD).includes("color:var(--accent-ink)"));

// 5. danger 变体悬停：语义底色 bad-bg + bad-ink，不被通用 accent 覆盖
check("变体 danger：悬停守卫，底色 var(--bad-bg)/字色 var(--bad-ink)",
  rule(".btn--danger" + GUARD).includes("background:var(--bad-bg)") &&
  rule(".btn--danger" + GUARD).includes("color:var(--bad-ink)") &&
  !rule(".btn--danger" + GUARD).includes("var(--accent)"));

// 6. ok 变体悬停：语义底色 ok-bg + ok-ink
check("变体 ok：悬停守卫，底色 var(--ok-bg)/字色 var(--ok-ink)",
  rule(".btn--ok" + GUARD).includes("background:var(--ok-bg)") &&
  rule(".btn--ok" + GUARD).includes("color:var(--ok-ink)") &&
  !rule(".btn--ok" + GUARD).includes("var(--accent)"));

// 7. small 变体：尺寸不变，三态经 .btn 继承（无单独三态规则打架）
check("变体 small：padding/字号与基线一致",
  rule(".btn--small").includes("padding:2px 8px") &&
  rule(".btn--small").includes("font-size:12px"));

// 8. 禁用态：:disabled 与 [disabled] 同规则，降不透明度 + not-allowed
check("禁用态 .btn:disabled,.btn[disabled]：opacity:.5 且 cursor:not-allowed",
  rule(".btn:disabled,.btn[disabled]").includes("opacity:.5") &&
  rule(".btn:disabled,.btn[disabled]").includes("cursor:not-allowed"));

// 9. 无未守卫的按钮悬停规则残留（禁用悬停不高亮的结构保证）
check("无未守卫悬停规则：不存在裸 .btn:hover/.btn--*:hover/.link-button:hover",
  ![...rules.keys()].some(s =>
    /^\.btn(--[a-z]+)?:hover$/.test(s) || s === ".link-button:hover" ||
    s === ".btn:disabled:hover"));

// 10. 不新增配色/无黑色遮罩：按钮相关规则只用已有 var() 令牌，无色值字面量
const btnBodies = [...rules.entries()]
  .filter(([s]) => s.includes(".btn") || s.includes(".link-button"))
  .map(([, b]) => b).join(";");
check("按钮规则不新增配色：无 hex/rgba/hsla/black 字面量，只用已有令牌",
  btnBodies.length > 0 &&
  !/#[0-9a-fA-F]{3,8}\b/.test(btnBodies) &&
  !/rgba?\(|hsla?\(/.test(btnBodies) &&
  !/\bblack\b/.test(btnBodies));

// 11. 键盘焦点环：.btn:focus-visible 与既有 fold-toggle/input 焦点环同口径且未破坏
check("键盘焦点环：.btn:focus-visible accent 描边，既有焦点规则保留",
  rule(".btn:focus-visible").includes("outline:2px solid var(--accent)") &&
  rule(".btn:focus-visible").includes("outline-offset:2px") &&
  rule(".fold-toggle:focus-visible").includes("outline:2px solid var(--accent)") &&
  css.includes("input:focus,select:focus,textarea:focus"));

// 12. link-button 同口径：悬停守卫 + 禁用降不透明度/not-allowed
check("link-button：悬停守卫下划线，禁用 opacity:.5/cursor:not-allowed",
  rule(".link-button" + GUARD).includes("text-decoration:underline") &&
  rule(".link-button:disabled,.link-button[disabled]").includes("opacity:.5") &&
  rule(".link-button:disabled,.link-button[disabled]").includes("cursor:not-allowed"));

// 13. 页面高度不增（结构性）：按钮规则不新增 height/margin，尺寸声明与基线一致
check("高度不增（结构）：.btn/.btn--small 无 height/margin 声明，尺寸不变",
  !/(^|;)\s*(height|margin)/.test(rule(".btn")) &&
  !/(^|;)\s*(height|margin)/.test(rule(".btn--small")) &&
  rule(".btn").includes("padding:5px 12px") &&
  rule(".btn--small").includes("padding:2px 8px"));

// 14. 三态过渡克制：.btn 有 background/border/color 过渡（无尺寸动画）
check("三态过渡：.btn transition 只含颜色/不透明度，不含尺寸属性",
  /transition:[^}]*background-color/.test(rule(".btn")) &&
  !/transition:[^}]*(width|height|padding|margin)/.test(rule(".btn")));

// 15. 内联 JS 可编译
let compiled = false, scriptCount = 0;
try {
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    new vm.Script(m[1]);
    scriptCount++;
  }
  compiled = scriptCount > 0;
} catch { compiled = false; }
check("内联 JS 可编译（" + scriptCount + " 段）", compiled);

console.log(`\n${pass} 通过 / ${fail} 失败（目标：${target}）`);
{ assert.equal((fail ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- framework section #49: test_console_changelog_930.mjs live ----
describe("test_console_changelog_930.mjs", async () => {
// test_console_changelog_930.mjs — 控制台更新日志板块（任务 #930）。
// 覆盖：gen_changelog.py 字段/JST 换算/7 天口径/150 上限、服务端
// readChangelog 正常/缺失/坏 JSON 三态、页面更新日志标签/分组渲染/
// 哈希链接/空态与失败文案。不连现网、不部署。
// 运行：node --test tests/test_console_changelog_930.mjs
// 对基线复跑（对应断言应失败）：
//   CONSOLE_FILE=../console_baseline.html SERVER_FILE=../server_baseline.mjs \
//     node --test tests/test_console_changelog_930.mjs
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#949）：优先仓库 ../console/ 下现行版，无 console/
// 时回落同级交付布局 ../console.html、../server.mjs、
// ../gen_changelog.py；环境变量覆盖保留。
const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");
const siblingHtmlPath = path.join(HERE, "..", "console.html");
const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");
const siblingServerPath = path.join(HERE, "..", "server.mjs");
const consoleGenPath = path.join(HERE, "..", "console", "gen_changelog.py");
const siblingGenPath = path.join(HERE, "..", "gen_changelog.py");
const CONSOLE = process.env.CONSOLE_FILE
  ? path.resolve(process.env.CONSOLE_FILE)
  : (fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath);
const SERVER = process.env.SERVER_FILE
  ? path.resolve(process.env.SERVER_FILE)
  : (fs.existsSync(consoleServerPath) ? consoleServerPath : siblingServerPath);
const GEN = process.env.GEN_FILE
  ? path.resolve(process.env.GEN_FILE)
  : (fs.existsSync(consoleGenPath) ? consoleGenPath : siblingGenPath);
const html = fs.readFileSync(CONSOLE, "utf8");

function extractPure() {
  const a = html.indexOf("/* changelog-930:start */");
  const b = html.indexOf("/* changelog-930:end */");
  if (a < 0 || b < 0 || b <= a) return null;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const jst = (iso) => (iso ? String(iso) : "—");
  // #958：#951 时间显示统一后 changelogTimeText 改走 timeHtml，
  // 纯函数块不再自带时间格式化；沙箱须带上页面真实的
  // fmtTimeAbs/fmtTimeRel/timeHtml 一组（抽取而非桩，避免测假实现）。
  const ta = html.indexOf("const fmtTimeAbs = ");
  const tb = html.indexOf("const jst = ");
  if (ta < 0 || tb < 0 || tb <= ta) return null;
  const timeHelpers = html.slice(ta, tb);
  return new Function("esc", "jst",
    timeHelpers + html.slice(a, b) +
    "\nreturn { changelogEntries, changelogHashUrl, changelogGroups," +
    " changelogMetaText, changelogHtml, changelogTimeText };")(esc, jst);
}
const pure = extractPure();

const SAMPLE = {
  generatedAt: "2026-12-11T22:27:21+09:00",
  count: 3,
  entries: [
    { hash: "f95883dc9884a25bfad109d6951ef4721e2ebd73", shortHash: "f95883d",
      timeJst: "2026-12-11T22:03:43+09:00", dateJst: "2026-12-11",
      title: "最新 <b>提交</b>" },
    { hash: "d8bad6eeecd63d0e302b5de99819dfa9440c971f", shortHash: "d8bad6e",
      timeJst: "2026-12-11T21:00:50+09:00", dateJst: "2026-12-11",
      title: "同日第二条" },
    { hash: "476060117d78217961351f7d559b9e4eb540e643", shortHash: "4760601",
      timeJst: "2026-12-04T22:34:57+09:00", dateJst: "2026-12-04",
      title: "一周前一条" },
  ],
};

test("页面含更新日志标签页（第 12 个）与面板", () => {
  assert.ok(html.includes('data-tab="changelog">更新日志</button>'));
  assert.ok(html.includes('data-pane="changelog"'));
  assert.ok(html.includes('id="changelog-list"'));
  assert.ok(html.includes("changelog:'更新日志'"));
  assert.equal((html.match(/data-tab=/g) || []).length, 12);
});

test("切换到更新日志页时取数，列表区限高内部滚动", () => {
  assert.ok(html.includes("if (name === 'changelog') loadChangelog();"));
  assert.ok(html.includes("apiFetch('/api/changelog')"));
  assert.ok(/\.changelog-scroll\{[^}]*max-height:[^}]*overflow-y:auto/.test(html));
});

test("纯函数块存在且按 JST 日期分组倒序", () => {
  assert.ok(pure, "changelog-930 纯函数块缺失");
  const groups = pure.changelogGroups(SAMPLE);
  assert.deepEqual(groups.map((g) => [g.date, g.items.length]),
    [["2026-12-11", 2], ["2026-12-04", 1]]);
  assert.equal(groups[0].items[0].shortHash, "f95883d");
});

test("哈希链接到 GitHub commit 且新窗口打开，标题转义", () => {
  assert.ok(pure);
  assert.equal(pure.changelogHashUrl(SAMPLE.entries[0].hash),
    "https://github.com/yangyang8305/MuseTeamWork/commit/" + SAMPLE.entries[0].hash);
  assert.equal(pure.changelogHashUrl("not-a-hash!"), "");
  const out = pure.changelogHtml(SAMPLE);
  assert.ok(out.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(out.includes("最新 &lt;b&gt;提交&lt;/b&gt;"));
  // #958 期望更新（依据 #951 规格）：列表时间改相对显示、title 悬停
  // 完整绝对时间（Asia/Tokyo），不再是旧的「22:03 JST」常显文本；
  // 样本 timeJst 为 +09:00，绝对时间即 2026-12-11 22:03:43。
  assert.ok(out.includes('class="time-rel" title="2026-12-11 22:03:43"'),
    "changelog 时间应为相对显示＋title 绝对时间");
  assert.ok(out.includes("2026-12-11"));
});

test("顶部口径文案含总条数与生成时间", () => {
  assert.ok(pure);
  const meta = pure.changelogMetaText(SAMPLE);
  assert.ok(meta.includes("共 3 条"));
  assert.ok(meta.includes("2026-12-11 22:27 JST"));
});

test("空数据与加载失败都有明确空状态文案", () => {
  assert.ok(pure);
  assert.ok(pure.changelogHtml({ entries: [] }).includes("暂无更新日志"));
  const fail = pure.changelogHtml({ entries: [], error: "changelog.json missing" });
  assert.ok(fail.includes("更新日志加载失败"));
  assert.ok(fail.includes("changelog.json missing"));
});

test("服务端 readChangelog 正常/缺失/坏 JSON 三态不抛错", () => {
  // server.mjs 还 import 同目录其他模块，单测按控制台纯函数同法抽取
  // readChangelog 函数体直接调用（注入 fs 与缺省路径），不整文件 import。
  const src = fs.readFileSync(SERVER, "utf8");
  const a = src.indexOf("function readChangelog(");
  const b = src.indexOf("\n// 中转写回", a);
  assert.ok(a >= 0 && b > a, "readChangelog 函数缺失");
  const mod = new Function("fs", "CHANGELOG_FILE",
    src.slice(a, b) + "\nreturn { readChangelog };")(
    fs, "/nonexistent/changelog.json");
  assert.equal(typeof mod.readChangelog, "function");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "changelog930-"));
  const good = path.join(dir, "changelog.json");
  fs.writeFileSync(good, JSON.stringify(SAMPLE));
  const ok = mod.readChangelog(good);
  assert.equal(ok.count, 3);
  assert.equal(ok.entries[0].shortHash, "f95883d");
  assert.equal(ok.generatedAt, SAMPLE.generatedAt);
  const missing = mod.readChangelog(path.join(dir, "nope.json"));
  assert.deepEqual(missing.entries, []);
  assert.ok(missing.error.includes("missing"));
  const bad = path.join(dir, "bad.json");
  fs.writeFileSync(bad, "{not json");
  const badOut = mod.readChangelog(bad);
  assert.deepEqual(badOut.entries, []);
  assert.ok(badOut.error.includes("invalid json"));
});

test("服务端路由含 GET /api/changelog 只读接口", () => {
  const src = fs.readFileSync(SERVER, "utf8");
  assert.ok(src.includes('url.pathname === "/api/changelog" && req.method === "GET"'));
  assert.ok(src.includes("readChangelog()"));
});

test("gen_changelog.py：字段、JST 换算、7 天口径与上限", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gen930-"));
  const input = path.join(dir, "gitlog.txt");
  const out = path.join(dir, "changelog.json");
  // now = 2026-12-11T22:19+09:00；7 天边界 = 12-04T22:19+09:00 = 13:19Z
  const lines = [
    // UTC 12-11 16:30 -> JST 12-12 01:30（跨日）但晚于 now，应被口径排除
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\t2026-12-11T16:30:00+00:00\t未来条",
    "f95883dc9884a25bfad109d6951ef4721e2ebd73\t2026-12-11T13:03:43+00:00\t最新条",
    // UTC 12-10 16:30 -> JST 12-11 01:30 跨日换算
    "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\t2026-12-10T16:30:00+00:00\t跨日条",
    // 恰在 7 天边界上，保留
    "cccccccccccccccccccccccccccccccccccccccc\t2026-12-04T13:19:00+00:00\t边界条",
    // 边界外 1 秒，排除
    "dddddddddddddddddddddddddddddddddddddddd\t2026-12-04T13:18:59+00:00\t过期条",
    "坏行没有制表符",
  ];
  fs.writeFileSync(input, lines.join("\n") + "\n");
  execFileSync("python3", [GEN, "--input", input, "--out", out,
    "--now", "2026-12-11T22:19:00+09:00"], { encoding: "utf8" });
  const data = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.equal(data.timezone, "Asia/Tokyo");
  assert.equal(data.days, 7);
  assert.equal(data.limit, 150);
  assert.equal(data.count, 3);
  assert.deepEqual(data.entries.map((e) => e.title), ["最新条", "跨日条", "边界条"]);
  assert.equal(data.entries[0].shortHash, "f95883d");
  assert.equal(data.entries[0].timeJst, "2026-12-11T22:03:43+09:00");
  assert.equal(data.entries[1].timeJst, "2026-12-11T01:30:00+09:00");
  assert.equal(data.entries[1].dateJst, "2026-12-11");
  // 上限：--limit 2 只留最新 2 条
  execFileSync("python3", [GEN, "--input", input, "--out", out,
    "--now", "2026-12-11T22:19:00+09:00", "--limit", "2"], { encoding: "utf8" });
  assert.equal(JSON.parse(fs.readFileSync(out, "utf8")).count, 2);
});
});

// ---- framework section #50: test_console_channel_threads.mjs RETIRED hist=server-v85.mjs,server-v87.mjs,server-v87.mjs，即 ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_channel_threads.mjs", async () => {
// 任务 #722：频道讨论串列表服务端。
//
// 背景：GET /api/channel?name=<频道名> 不带 thread 参数时，返回该频道全部串
// 的列表，每串含串号（根消息 id）、标题首行、首条与末条时间、消息数；
// 带 thread 时行为不变（读整串）。中转没有“列频道消息”工具，串根从
// bus_inbox 里找：频道根消息特征为 channel===频道名、threadId==null、
// to==="*"；直发消息 to===人名不是频道帖，必须排除。
//
// 用法（被测模块在 tests/ 上一级；仓库布局默认测版本化文件
// server-v87.mjs，即 #741 落地版——#741 给串摘要与整串视图加了
// lastActivityAt 与 stale 两字段，本文件 4 处期望已同步到新形状；
// 仓库根 server.mjs 是 12 月 3 日钉住的旧版共享夹具，绝不覆盖；
// 共享区布局可用 STATE_MODULE 指回 ../server.mjs）：
//   node --test tests/test_console_channel_threads.mjs
// 换被测模块（同套测试跑 v85 基线，应失败——基线无新字段，4 处期望对不上）：
//   STATE_MODULE=../server-v85.mjs node --test tests/test_console_channel_threads.mjs
// 测试只调导出的纯函数与编排函数，bus 全部用桩，不碰真实中转。
// 被测模块按 #711 同款做法复制进临时目录再导入：DIR 指向临时目录，
// 与运行位置无关；其兄弟 import ./server-usage-nudge-writeback.mjs
// （#690 用量自报写回，只在定时器里用，频道代码不碰它）在临时目录里
// 用同名桩补齐导出（runUsageNudgeWriteback / writeUsageFile）。
// （node:test，无外部依赖。）
const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v87.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "console-channel-threads-722-"));
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
fs.writeFileSync(path.join(TMP, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\n");

const {
  extractChannelThreadRoots,
  summarizeChannelThread,
  listChannelThreads,
  getChannel,
  isThreadStale,
} = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);

// 任务 #741：串摘要与整串视图新增 lastActivityAt 与 stale 两个字段；
// stale 与运行时间有关（夹具末条在 2026-12-09，距今不足 24 小时为 false，
// 超 24 小时后为 true），期望值用被测模块的 isThreadStale 现算，不写死。
// 旧服务端无此导出时 isThreadStale 为 undefined，staleOf 回 false，
// deepEqual 仍因缺字段而失败（杀伤力保留）。
const staleOf = (t) => (typeof isThreadStale === "function" ? isThreadStale(t) : false);

// 桩 bus：按工具名分发到 handlers，记下每次调用（工具名与参数原文）。
function stubBus(handlers) {
  const calls = [];
  const bus = async (tool, args) => {
    calls.push({ tool, args });
    if (typeof handlers[tool] !== "function") throw new Error(`unexpected bus call: ${tool}`);
    return handlers[tool](args, calls);
  };
  bus.calls = calls;
  return bus;
}

// 实测 bus_channels 返回形状：{channels:[{channel, messages}]}。
const CHANNELS_RAW = { channels: [
  { channel: "general", messages: 844 },
  { channel: "console-e2e", messages: 6 },
  { channel: "algorithms", messages: 3 },
  { channel: "empty-chan", messages: 0 },
] };

// 实测线程数据（2026-12-09 中转现网值，用作夹具）：
// algorithms 串 806：根 806 chovy 发，标题首行「全套测试怎么更快、更稳」。
const THREAD_806_RAW = { messages: [
  { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "全套测试怎么更快、更稳",
    threadId: null, urgency: "normal", createdAt: "2026-12-09T01:43:22.003Z", readBy: [] },
  { id: 807, from: "worker-01", to: "*", channel: "algorithms", body: "我先看一眼",
    threadId: 806, urgency: "normal", createdAt: "2026-12-09T01:44:10.000Z", readBy: [] },
  { id: 808, from: "worker-02", to: "*", channel: "algorithms", body: "同意",
    threadId: 806, urgency: "normal", createdAt: "2026-12-09T01:44:58.957Z", readBy: [] },
] };
// console-e2e 串 838：根 838 console 发，标题首行「频道讨论端到端验证」。
const THREAD_838_RAW = { messages: [
  { id: 838, from: "console", to: "*", channel: "console-e2e", body: "频道讨论端到端验证",
    threadId: null, urgency: "normal", createdAt: "2026-12-09T07:56:45.266Z", readBy: [] },
  { id: 841, from: "worker-01", to: "*", channel: "console-e2e", body: "收到",
    threadId: 838, urgency: "normal", createdAt: "2026-12-09T08:00:00.000Z", readBy: [] },
  { id: 842, from: "worker-02", to: "*", channel: "console-e2e", body: "跟进",
    threadId: 838, urgency: "normal", createdAt: "2026-12-09T08:02:30.000Z", readBy: [] },
  { id: 846, from: "chovy", to: "*", channel: "console-e2e", body: "继续",
    threadId: 838, urgency: "normal", createdAt: "2026-12-09T08:05:00.000Z", readBy: [] },
  { id: 848, from: "worker-01", to: "*", channel: "console-e2e", body: "补充",
    threadId: 838, urgency: "normal", createdAt: "2026-12-09T08:10:00.000Z", readBy: [] },
  { id: 850, from: "worker-02", to: "*", channel: "console-e2e", body: "完成",
    threadId: 838, urgency: "normal", createdAt: "2026-12-09T08:13:52.832Z", readBy: [] },
] };
// 第二根 algorithms 串 810（合成夹具，仅用于断言串按串号倒序）。
const THREAD_810_RAW = { messages: [
  { id: 810, from: "chovy", to: "*", channel: "algorithms", body: "第二串标题",
    threadId: null, urgency: "normal", createdAt: "2026-12-09T02:00:00.000Z", readBy: [] },
] };

// 实测 bus_inbox 返回形状：{messages:[...]}。含频道根、串内回复、直发消息
// （to===人名，即使 channel 字段也是 general，也不是频道帖）、
// 别频道根消息，以及一个 bus_thread 会报 message not found 的幽灵根 999。
const INBOX_RAW = { messages: [
  { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "全套测试怎么更快、更稳",
    threadId: null, createdAt: "2026-12-09T01:43:22.003Z" },
  { id: 807, from: "worker-01", to: "*", channel: "algorithms", body: "我先看一眼",
    threadId: 806, createdAt: "2026-12-09T01:44:10.000Z" },
  { id: 810, from: "chovy", to: "*", channel: "algorithms", body: "第二串标题",
    threadId: null, createdAt: "2026-12-09T02:00:00.000Z" },
  { id: 838, from: "console", to: "*", channel: "console-e2e", body: "频道讨论端到端验证",
    threadId: null, createdAt: "2026-12-09T07:56:45.266Z" },
  { id: 900, from: "chovy", to: "worker-01", channel: "general", body: "直发消息不是频道帖",
    threadId: null, createdAt: "2026-12-09T03:00:00.000Z" },
  { id: 100, from: "chovy", to: "*", channel: "general", body: "general 频道的串",
    threadId: null, createdAt: "2026-12-09T00:00:00.000Z" },
  { id: 999, from: "chovy", to: "*", channel: "algorithms", body: "已被删除的串根",
    threadId: null, createdAt: "2026-12-09T02:30:00.000Z" },
] };

function threadBus() {
  return stubBus({
    bus_channels: () => CHANNELS_RAW,
    bus_inbox: () => INBOX_RAW,
    bus_thread: (args) => {
      if (args.id === 806) return THREAD_806_RAW;
      if (args.id === 838) return THREAD_838_RAW;
      if (args.id === 810) return THREAD_810_RAW;
      if (args.id === 999) throw new Error("bus bus_thread: Error: message not found: 999");
      throw new Error(`unexpected thread id: ${args.id}`);
    },
  });
}

test("串列表：algorithms 回串列表且含 806（标题/首末时间/消息数为实测值）", async () => {
  const bus = threadBus();
  const r = await listChannelThreads("algorithms", bus);
  assert.equal(r.name, "algorithms");
  const t806 = r.threads.find((t) => t.thread === 806);
  assert.deepEqual(t806, {
    thread: 806,
    title: "全套测试怎么更快、更稳",
    firstAt: "2026-12-09T01:43:22.003Z",
    lastAt: "2026-12-09T01:44:58.957Z",
    lastActivityAt: "2026-12-09T01:44:58.957Z",
    stale: staleOf("2026-12-09T01:44:58.957Z"),
    count: 3,
  });
  // 直发消息 900 与 general 串 100 不属于 algorithms；幽灵根 999 被跳过。
  assert.ok(!r.threads.some((t) => t.thread === 900 || t.thread === 100 || t.thread === 999));
  assert.deepEqual(bus.calls[0], { tool: "bus_channels", args: { agent: "console" } });
  assert.deepEqual(bus.calls[1], { tool: "bus_inbox",
    args: { agent: "console", limit: 500, markRead: false } });
});

test("串列表：console-e2e 回串列表且含 838（标题/首末时间/消息数为实测值）", async () => {
  const bus = threadBus();
  const r = await listChannelThreads("console-e2e", bus);
  assert.equal(r.name, "console-e2e");
  assert.deepEqual(r.threads, [ {
    thread: 838,
    title: "频道讨论端到端验证",
    firstAt: "2026-12-09T07:56:45.266Z",
    lastAt: "2026-12-09T08:13:52.832Z",
    lastActivityAt: "2026-12-09T08:13:52.832Z",
    stale: staleOf("2026-12-09T08:13:52.832Z"),
    count: 6,
  } ]);
});

test("串列表：空频道回空列表", async () => {
  const bus = threadBus();
  assert.deepEqual(await listChannelThreads("empty-chan", bus),
    { name: "empty-chan", threads: [] });
  // 空频道只调 bus_channels 与 bus_inbox，不调 bus_thread。
  assert.deepEqual(bus.calls.map((c) => c.tool), ["bus_channels", "bus_inbox"]);
});

test("分发：带 thread 经 getChannel 仍回整串（readChannelThread 行为不变）", async () => {
  const bus = threadBus();
  assert.deepEqual(await getChannel("algorithms", "806", bus), {
    name: "algorithms",
    thread: 806,
    lastActivityAt: "2026-12-09T01:44:58.957Z",
    stale: staleOf("2026-12-09T01:44:58.957Z"),
    messages: [
      { id: 806, from: "chovy", body: "全套测试怎么更快、更稳", at: "2026-12-09T01:43:22.003Z" },
      { id: 807, from: "worker-01", body: "我先看一眼", at: "2026-12-09T01:44:10.000Z" },
      { id: 808, from: "worker-02", body: "同意", at: "2026-12-09T01:44:58.957Z" },
    ],
  });
  // 不带 thread 时 getChannel 等同于 listChannelThreads。
  const listed = await getChannel("algorithms", "", bus);
  assert.equal(listed.name, "algorithms");
  assert.ok(listed.threads.some((t) => t.thread === 806));
  assert.deepEqual(await getChannel("algorithms", undefined, bus), listed);
});

test("串列表：非频道名明确报错 404，非法频道名 400，且不调 bus_inbox", async () => {
  const bus = threadBus();
  assert.deepEqual(await listChannelThreads("no-such-channel", bus),
    { error: "channel not found", status: 404 });
  assert.deepEqual(bus.calls.map((c) => c.tool), ["bus_channels"]);
  const bad = threadBus();
  assert.deepEqual(await listChannelThreads("a/b", bad),
    { error: "bad channel", status: 400 });
  assert.deepEqual(await listChannelThreads("", bad),
    { error: "bad channel", status: 400 });
  assert.equal(bad.calls.length, 0, "非法频道名不调中转");
  assert.deepEqual(await getChannel("no-such-channel", "", threadBus()),
    { error: "channel not found", status: 404 });
  assert.deepEqual(await getChannel("a/b", "", threadBus()),
    { error: "bad channel", status: 400 });
});

test("根提取：直发消息不被当成串根，只挑本频道 to 为 * 的根消息", () => {
  assert.deepEqual(extractChannelThreadRoots("algorithms", INBOX_RAW.messages), [806, 810, 999]);
  assert.deepEqual(extractChannelThreadRoots("general", INBOX_RAW.messages), [100]);
  assert.deepEqual(extractChannelThreadRoots("console-e2e", INBOX_RAW.messages), [838]);
  assert.deepEqual(extractChannelThreadRoots("algorithms", null), []);
  assert.deepEqual(extractChannelThreadRoots("algorithms", "nope"), []);
});

test("串摘要：多行标题只取首行（去空白），空标题回空串", () => {
  const view = { name: "algorithms", thread: 806, messages: [
    { id: 806, from: "chovy", body: "  首行标题  \n第二行正文\n第三行", at: "2026-12-09T01:43:22.003Z" },
    { id: 807, from: "worker-01", body: "回复", at: "2026-12-09T01:44:10.000Z" },
  ] };
  assert.deepEqual(summarizeChannelThread("algorithms", 806, view), {
    thread: 806, title: "首行标题",
    firstAt: "2026-12-09T01:43:22.003Z", lastAt: "2026-12-09T01:44:10.000Z",
    lastActivityAt: "2026-12-09T01:44:10.000Z",
    stale: staleOf("2026-12-09T01:44:10.000Z"), count: 2,
  });
  const emptyTitle = { name: "algorithms", thread: 806, messages: [
    { id: 806, from: "chovy", body: "   \n正文", at: "2026-12-09T01:43:22.003Z" },
  ] };
  assert.equal(summarizeChannelThread("algorithms", 806, emptyTitle).title, "");
  assert.equal(summarizeChannelThread("general", 806, view), null);
  assert.equal(summarizeChannelThread("algorithms", 806, null), null);
  assert.equal(summarizeChannelThread("algorithms", 806,
    { name: "algorithms", thread: 806, messages: [] }), null);
});

test("串列表：串按串号倒序（最新串在前）", async () => {
  const bus = threadBus();
  const r = await listChannelThreads("algorithms", bus);
  assert.deepEqual(r.threads.map((t) => t.thread), [810, 806]);
});

test("串列表：bus_inbox 失败时抛错（路由层按 502 处理）", async () => {
  const bus = stubBus({
    bus_channels: () => CHANNELS_RAW,
    bus_inbox: () => { throw new Error("bus bus_inbox HTTP 500"); },
    bus_thread: () => THREAD_806_RAW,
  });
  await assert.rejects(listChannelThreads("algorithms", bus), /HTTP 500/);
  const badThread = stubBus({
    bus_channels: () => CHANNELS_RAW,
    bus_inbox: () => ({ messages: [
      { id: 806, from: "chovy", to: "*", channel: "algorithms",
        threadId: null, createdAt: "2026-12-09T01:43:22.003Z" },
    ] }),
    bus_thread: () => { throw new Error("bus bus_thread HTTP 500"); },
  });
  await assert.rejects(listChannelThreads("algorithms", badThread), /HTTP 500/);
});
});

// ---- framework section #51: test_console_channel_threads_ui.mjs RETIRED hist=console-v82.html,console-v83,console-v83.html,console-v83.html（197576,console-v83.html（sha256）,console-v84.html ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_channel_threads_ui.mjs", async () => {
// test_console_channel_threads_ui.mjs — 频道串列表·界面桩测试（任务 #723）。
// 基线 console-v83.html -> 改后 console-v84.html。
// 不起服务端、不联网、不用浏览器：读界面文件，抽出内联 <script>，
// 取其中的频道函数（setInboxView / fetchChannels / renderChannelList /
// selectChannel / fetchChannelThreads / renderChannelThreads /
// openThreadById / openThread / renderThread，只依赖 esc/jst/$/document/fetch）
// 在沙箱里跑桩数据断言；另做结构与接线检查。
// 覆盖（8 项）：串列表结构与不带 thread 接线、串列表渲染与转义、
// 空频道空状态、点串号读整串与高亮、服务端未就绪明确提示、
// 手工输入串号仍可用、视图切换与频道点击回归、基线对照。
// 运行：node --test tests/test_console_channel_threads_ui.mjs
// （console-v84.html 在 tests/ 上一级，即仓库布局；共享区布局可用
// UI_UNDER_TEST 指回 ../console.html；
// UI_UNDER_TEST 环境变量可指定另一界面文件，如基线：
//   UI_UNDER_TEST=../console-v83.html node --test tests/test_console_channel_threads_ui.mjs
// 换基线跑时新行为测试失败（无 #ch-threads、无新函数、无不带 thread 接线、
// 选频道不拉串列表）；基线文件 console-v83.html 须与 console-v84.html 同目录，
// 即仓库根 console-v83.html（197576 字节，
// sha256 6824068fbe6835b71708439374568a606790c0c63073b20fa1270134217615e9，
// 与 console-v82.html 逐字节一致——v83 未改界面）。
// 注意：桩 fetch 只返回 canned JSON，不碰现网；不碰任何真实密钥。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASELINE_SHA256 =
  "6824068fbe6835b71708439374568a606790c0c63073b20fa1270134217615e9";

function resolveUiSource() {
  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "console-v84.html"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("console-v84.html not found next to tests/");
}
// 版本化基线优先：先找 task-723/console-v83.html 并核对 sha256。
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "console-v83.html"),
    path.join(HERE, "console-v83.html"),
  ]) {
    if (fs.existsSync(cand)) {
      const sha = createHash("sha256").update(fs.readFileSync(cand)).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 sha256 不符: " + sha);
      return cand;
    }
  }
  throw new Error("versioned baseline console-v83.html not found");
}
function isBaselineUi() {
  const html = fs.readFileSync(resolveUiSource(), "utf8");
  return !html.includes('id="ch-threads"');
}

const html = fs.readFileSync(resolveUiSource(), "utf8");
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
const script = scriptMatch ? scriptMatch[1] : "";

function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith(`const ${name} = `));
  return line || null;
}
function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  // async 函数：把前面的 async 一并带上，否则抽出的函数体内 await 非法
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ["esc", "jst"].map((n) => extractConst(script, n));
const fns = ["setInboxView", "fetchChannels", "renderChannelList", "selectChannel",
  "fetchChannelThreads", "renderChannelThreads", "openThreadById",
  "openThread", "renderThread"]
  .map((n) => extractFn(script, n));

/* ---------- 桩 DOM / 桩 fetch ---------- */
function makeElement(id) {
  const el = { id, innerHTML: "", textContent: "", value: "", checked: false,
    disabled: false, hidden: false, style: {}, onclick: null, onchange: null,
    dataset: {}, classList: { toggle() {}, add() {}, remove() {} },
    _listeners: {},
    addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); },
    // ch-list / ch-threads 行按钮：按当前 innerHTML 解析 data-ch / data-thread
    querySelectorAll(sel) {
      const attr = sel === "[data-ch]" ? "ch" : sel === "[data-thread]" ? "thread" : null;
      if (!attr) return [];
      const key = attr + ":" + this.innerHTML;
      if (this._rowCacheKey !== key) {
        this._rowCacheKey = key;
        const re = new RegExp(`data-${attr}="([^"]*)"`, "g");
        this._rowCache = [...this.innerHTML.matchAll(re)].map((mm) => ({
          dataset: { [attr]: mm[1] }, onclick: null,
          click(ev) { if (this.onclick) this.onclick(ev || {}); },
        }));
      }
      return this._rowCache;
    },
  };
  return el;
}
function makeEnv() {
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  const calls = { fetch: [] };
  const chips = ["msgs", "channels"].map((v) => {
    const state = { on: v === "msgs" };
    return { dataset: { inboxview: v }, onclick: null,
      classList: { toggle(cls, force) { if (cls === "is-on") state.on = !!force; },
        add() {}, remove() {} },
      get isOn() { return state.on; } };
  });
  const channelsPayload = { channels: [
    { name: "general", count: 829 },
    { name: "algorithms", count: 3 },
    { name: "console-e2e", count: 6 },
  ] };
  const threadsPayloads = {
    "console-e2e": { name: "console-e2e", threads: [
      { thread: 838, title: "频道讨论端到端验证",
        firstAt: "2026-12-09T07:56:45.266Z", lastAt: "2026-12-09T08:13:24.404Z", count: 6 },
      { thread: 800, title: "旧串标题<script>",
        firstAt: "2026-12-09T01:00:00.000Z", lastAt: "2026-12-09T01:05:00.000Z", count: 2 },
    ] },
    algorithms: { name: "algorithms", threads: [
      { thread: 806, title: "算法串",
        firstAt: "2026-12-09T01:43:22.003Z", lastAt: "2026-12-09T01:44:58.957Z", count: 3 },
    ] },
    general: { name: "general", threads: [] },
  };
  const threadPayloads = {
    "console-e2e|838": { name: "console-e2e", thread: 838, messages: [
      { id: 838, from: "console", body: "频道讨论端到端验证", at: "2026-12-09T07:56:45.266Z" },
      { id: 848, from: "worker-02", body: "接口回复", at: "2026-12-09T08:13:24.404Z" },
    ] },
    "algorithms|806": { name: "algorithms", thread: 806, messages: [
      { id: 806, from: "console", body: "算法串首条", at: "2026-12-09T01:43:22.003Z" },
    ] },
  };
  let threadsNotReady = false; // 模拟旧版服务端：不带 thread 回 {error}
  let threadsShouldFail = false;
  const fetchStub = async (url, opts = {}) => {
    const method = opts.method || "GET";
    calls.fetch.push({ url, method, body: opts.body });
    const u = new URL(url, "http://stub");
    if (u.pathname === "/api/channels" && method === "GET") {
      return { ok: true, json: async () => JSON.parse(JSON.stringify(channelsPayload)) };
    }
    if (u.pathname === "/api/channel" && method === "GET") {
      if (u.searchParams.get("thread")) {
        const key = u.searchParams.get("name") + "|" + u.searchParams.get("thread");
        const p = threadPayloads[key];
        if (!p) return { ok: false, status: 404, json: async () => ({}) };
        return { ok: true, json: async () => JSON.parse(JSON.stringify(p)) };
      }
      if (threadsShouldFail) return { ok: false, status: 500, json: async () => ({}) };
      if (threadsNotReady) return { ok: true, json: async () => ({ error: "bad channel or thread" }) };
      const p = threadsPayloads[u.searchParams.get("name")];
      if (!p) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, json: async () => JSON.parse(JSON.stringify(p)) };
    }
    throw new Error("unexpected fetch: " + method + " " + url);
  };
  const docStub = {
    getElementById: getEl,
    querySelectorAll: (sel) => (sel === "[data-inboxview]" ? chips : []),
  };
  const sandboxSrc = [
    "let chChannels = []; let chSelected = ''; let chThreadId = null;",
    "let chThreadData = null; let chSendPending = null;",
    "let chThreads = []; let chThreadsReady = false;",
    ...parts, ...fns,
    "return { setInboxView, fetchChannels, renderChannelList, selectChannel,",
    "  fetchChannelThreads, renderChannelThreads, openThreadById,",
    "  openThread, renderThread,",
    "  getState: () => ({ chChannels, chSelected, chThreadId, chThreadData,",
    "    chSendPending, chThreads, chThreadsReady }) };",
  ].join("\n");
  const factory = new Function("$", "document", "fetch", sandboxSrc);
  const api = factory((id) => getEl(id), docStub, fetchStub);
  return { getEl, calls, api, chips,
    setThreadsNotReady: (v) => { threadsNotReady = v; },
    setThreadsShouldFail: (v) => { threadsShouldFail = v; } };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

// 1. 结构：频道子视图有串列表容器，接线含不带 thread 的串列表接口
test("1 结构：频道子视图有 #ch-threads 容器，接线含 GET /api/channel 不带 thread", () => {
  if (isBaselineUi()) resolveBaseline(); // 核对所跑基线确为 console-v83.html（sha256）
  assert.ok(scriptMatch, "内联 script 块可抽出");
  for (const id of ["inbox-channels-view", "ch-list", "ch-threads",
    "ch-thread-box", "ch-thread-title", "ch-thread-id", "ch-thread-open",
    "ch-thread", "ch-reply-box"]) {
    assert.ok(html.includes(`id="${id}"`), "缺少元素 #" + id);
  }
  for (const fn of ["fetchChannelThreads", "renderChannelThreads", "openThreadById"]) {
    assert.ok(script.includes(`function ${fn}(`), "缺少函数 " + fn);
  }
  assert.ok(script.includes("fetch('/api/channel?name=' + encodeURIComponent(name))")
    || script.includes("fetch(`/api/channel?name="),
    "串列表应调 GET /api/channel 不带 thread");
  assert.ok(script.includes("d.threads"), "串列表应读 threads 数组");
});

// 2. 串列表渲染：两条串含串号/标题首行/首末时间/条数，标题做 HTML 转义
test("2 串列表渲染：两条串含串号、标题首行、首末时间、条数，标题做转义", async () => {
  const env = makeEnv();
  await env.api.selectChannel("console-e2e");
  await tick(); await tick();
  const box = env.getEl("ch-threads").innerHTML;
  assert.ok(box.includes("#838"), "应列出串号 838");
  assert.ok(box.includes("频道讨论端到端验证"), "应列出标题首行");
  assert.ok(box.includes("2026/12/9 16:56:45"), "应列出首条时间（JST）");
  assert.ok(box.includes("2026/12/9 17:13:24"), "应列出末条时间（JST）");
  assert.ok(box.includes("6 条"), "应列出消息数");
  assert.ok(box.includes("#800"), "应列出串号 800");
  assert.ok(!box.includes("<script>"), "标题里的 <script> 须转义");
  assert.ok(box.includes("&lt;script&gt;"), "转义后应含 &lt;script&gt;");
  assert.ok(box.indexOf("#838") < box.indexOf("#800"), "串按串号倒序");
});

// 3. 空频道空状态
test("3 空频道：串列表为空时显示空状态", async () => {
  const env = makeEnv();
  await env.api.selectChannel("general");
  await tick(); await tick();
  assert.ok(env.getEl("ch-threads").innerHTML.includes("暂无讨论串"), "空频道应显示空状态");
});

// 4. 点串号读整串：点串行直接读串，不用手工填串号；已打开的串行高亮
test("4 点串号读串：点串行直接读整串，串行高亮，串号输入框同步", async () => {
  const env = makeEnv();
  await env.api.selectChannel("console-e2e");
  await tick(); await tick();
  const rows = env.getEl("ch-threads").querySelectorAll("[data-thread]");
  assert.equal(rows.length, 2, "应有两行串");
  rows[0].click();
  await tick(); await tick(); await tick();
  const fetched = env.calls.fetch.map((c) => c.url);
  assert.ok(fetched.some((u) => u.includes("/api/channel?name=console-e2e&thread=838")),
    "点串行应按串号读整串，实际 fetch：" + fetched.join(" | "));
  assert.equal(env.getEl("ch-thread-id").value, "838", "串号输入框应同步为 838");
  assert.ok(env.getEl("ch-thread").innerHTML.includes("接口回复"), "串内容应渲染");
  assert.ok(env.getEl("ch-threads").innerHTML.includes("is-selected"), "已打开的串行应高亮");
});

// 5. 服务端未就绪：旧版回 {error} 时明确提示，手工输入仍可用
test("5 未就绪：旧版服务端回 {error} 时明确提示未就绪，手工输入仍可用", async () => {
  const env = makeEnv();
  env.setThreadsNotReady(true);
  await env.api.selectChannel("console-e2e");
  await tick(); await tick();
  const box = env.getEl("ch-threads").innerHTML;
  assert.ok(box.includes("未就绪"), "应明确提示服务端串列表接口未就绪");
  assert.ok(box.includes("手工输入串号"), "应提示可手工输入串号");
  // 手工输入串号仍能读串（#712 回归）
  env.getEl("ch-thread-id").value = "838";
  await env.api.openThread();
  await tick(); await tick();
  assert.ok(env.getEl("ch-thread").innerHTML.includes("接口回复"), "手工输入串号仍应读串");
});

// 6. 服务端 500：串列表失败同样明确提示，不抛异常
test("6 串列表 500：失败时明确提示未就绪，不抛异常", async () => {
  const env = makeEnv();
  env.setThreadsShouldFail(true);
  await env.api.selectChannel("console-e2e");
  await tick(); await tick();
  assert.ok(env.getEl("ch-threads").innerHTML.includes("未就绪"), "500 时应提示未就绪");
});

// 7. 视图切换与频道点击回归：切频道拉列表、选频道预填新建表单
test("7 回归：切到频道拉取列表，选频道后串区出现且新建表单预填频道名", async () => {
  const env = makeEnv();
  env.api.setInboxView("channels");
  await tick(); await tick();
  assert.equal(env.chips[1].isOn, true, "频道 chip 应点亮");
  assert.ok(env.getEl("ch-list").innerHTML.includes("console-e2e"), "频道列表应渲染");
  await env.api.selectChannel("algorithms");
  await tick(); await tick();
  assert.equal(env.getEl("ch-thread-box").hidden, false, "串区应出现");
  assert.equal(env.getEl("ch-new-name").value, "algorithms", "新建表单应预填频道名");
  assert.ok(env.getEl("ch-threads").innerHTML.includes("#806"), "应拉取 algorithms 的串列表");
});

// 8. 基线对照：v83 基线无串列表（跑基线时本测试失败即检出缺失）
test("8 基线对照：改后文件含串列表实现，基线无", () => {
  if (isBaselineUi()) {
    resolveBaseline();
    assert.fail("基线 console-v83.html 无 #ch-threads（预期失败，检出缺失）");
  }
  assert.ok(html.includes('id="ch-threads"'), "改后文件应有 #ch-threads");
  assert.ok(!html.includes("console-v83"), "改后文件不应再标 v83 基线名");
});
});

// ---- framework section #52: test_console_channels.mjs RETIRED hist=server-v81-channels.mjs）：,server-v81.mjs,server-v81.mjs）没有频道接口；本任务新增,server-v82.mjs ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_channels.mjs", async () => {
// 任务 #711：控制台频道讨论服务端。
//
// 背景：基线 v81（server-v81.mjs）没有频道接口；本任务新增 GET /api/channels、
// GET /api/channel、POST /api/channel/send、POST /api/channel/:name/thread/:id/reply，
// 底层直接用中转已有工具 bus_channels（列频道与消息数）、bus_thread（按根消息 id
// 读整串）、bus_send（发消息，threadId 指根消息 id、在串内追发；to 指名直发），
// 发言身份为控制台 console（CHANNEL_SPEAKER_AGENT；中转按令牌绑定身份，见 server.mjs 注释）。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-v81-channels.mjs）：
//   node --test tests/test_console_channels.mjs
// 换被测模块（同套测试跑 v81 基线，应失败——基线无频道函数导出）：
//   STATE_MODULE=../server-v81.mjs node --test tests/test_console_channels.mjs
// 测试只调导出的纯函数与编排函数，bus 全部用桩，不碰真实中转。
// 被测模块按 #630 同款做法复制进临时目录再导入：DIR 指向临时目录，
// 与运行位置无关；其兄弟 import ./server-usage-nudge-writeback.mjs
// （#690 用量自报写回，只在定时器里用，频道代码不碰它）在临时目录里
// 用同名桩补齐导出（runUsageNudgeWriteback / writeUsageFile）。
// （node:test，无外部依赖。）
const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v82.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "console-channels-711-"));
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
fs.writeFileSync(path.join(TMP, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\n");

const {
  CHANNEL_SPEAKER_AGENT,
  parseChannelsResponse,
  buildChannelThreadView,
  buildChannelSendParams,
  channelInviteRecipients,
  buildChannelInviteBody,
  buildChannelReplyParams,
  extractSentMessageId,
  listChannels,
  readChannelThread,
  sendChannelThread,
  replyChannelThread,
} = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);

// 桩 bus：按工具名分发到 handlers，记下每次调用（工具名与参数原文）。
function stubBus(handlers) {
  const calls = [];
  const bus = async (tool, args) => {
    calls.push({ tool, args });
    if (typeof handlers[tool] !== "function") throw new Error(`unexpected bus call: ${tool}`);
    return handlers[tool](args, calls);
  };
  bus.calls = calls;
  return bus;
}

// 实测 bus_channels 返回形状：{channels:[{channel, messages}]}。
const CHANNELS_RAW = { channels: [
  { channel: "general", messages: 829 },
  { channel: "algorithms", messages: 3 },
] };

// 实测 bus_thread 返回形状：{messages:[根消息, 回复...]}，时间顺序。
// 故意把输入排乱，断言输出按 createdAt（同时间按 id）排回时间顺序。
const THREAD_RAW = { messages: [
  { id: 12, from: "worker-02", to: null, channel: "algorithms", body: "同意，+1",
    threadId: 10, urgency: "normal", createdAt: "2026-12-09T02:00:10.000Z", readBy: [] },
  { id: 10, from: "chovy", to: null, channel: "algorithms", body: "新算法讨论",
    threadId: null, urgency: "normal", createdAt: "2026-12-09T02:00:00.000Z", readBy: [] },
  { id: 11, from: "worker-01", to: null, channel: "algorithms", body: "我先看一眼",
    threadId: 10, urgency: "normal", createdAt: "2026-12-09T02:00:05.000Z", readBy: [] },
] };

test("频道列表解析：bus_channels 原样转任务书形状", () => {
  assert.deepEqual(parseChannelsResponse(CHANNELS_RAW), {
    channels: [
      { name: "general", count: 829 },
      { name: "algorithms", count: 3 },
    ],
  });
});

test("频道列表解析：缺失/非法输入回空列表，非法消息数记 0", () => {
  assert.deepEqual(parseChannelsResponse(null), { channels: [] });
  assert.deepEqual(parseChannelsResponse({}), { channels: [] });
  assert.deepEqual(parseChannelsResponse({ channels: "nope" }), { channels: [] });
  assert.deepEqual(parseChannelsResponse({ channels: [
    { channel: "", messages: 5 },
    { channel: "x", messages: "很多" },
    { channel: "y" },
  ] }), { channels: [ { name: "x", count: 0 }, { name: "y", count: 0 } ] });
});

test("串读取：整串按时间顺序完整呈现，字段为 {id, from, body, at}", () => {
  assert.deepEqual(buildChannelThreadView("algorithms", 10, THREAD_RAW), {
    name: "algorithms",
    thread: 10,
    messages: [
      { id: 10, from: "chovy", body: "新算法讨论", at: "2026-12-09T02:00:00.000Z" },
      { id: 11, from: "worker-01", body: "我先看一眼", at: "2026-12-09T02:00:05.000Z" },
      { id: 12, from: "worker-02", body: "同意，+1", at: "2026-12-09T02:00:10.000Z" },
    ],
  });
});

test("串读取：根消息不在该频道、或串为空时回 null（路由层按 404 处理）", () => {
  assert.equal(buildChannelThreadView("general", 10, THREAD_RAW), null);
  assert.equal(buildChannelThreadView("algorithms", 10, { messages: [] }), null);
  assert.equal(buildChannelThreadView("algorithms", 10, null), null);
});

test("发送参数组装：根消息以 console 身份发到该频道，正文首行为标题", async () => {
  const bus = stubBus({
    bus_send: () => ({ id: 900 }),
  });
  const r = await sendChannelThread(
    { name: "algorithms", title: "新算法讨论", body: "请大家看一眼", invite: [] }, bus);
  assert.deepEqual(r, { ok: true, threadId: 900, invited: 0, inviteFailed: [] });
  assert.equal(bus.calls.length, 1);
  assert.deepEqual(bus.calls[0], { tool: "bus_send",
    args: { agent: "console", channel: "algorithms", body: "新算法讨论\n请大家看一眼" } });
  assert.equal(CHANNEL_SPEAKER_AGENT, "console");
});

test("发送参数组装：缺频道名/空正文/invite 非数组回 400 且不调中转", async () => {
  const bus = stubBus({ bus_send: () => ({ id: 1 }) });
  for (const input of [
    { name: "", title: "t", body: "b" },
    { name: "algorithms", title: "t", body: "   " },
    { name: "algorithms", title: "t", body: "b", invite: "worker-01" },
    { name: "a/b", title: "t", body: "b" },
  ]) {
    const r = await sendChannelThread(input, bus);
    assert.equal(r.status, 400);
    assert.equal(typeof r.error, "string");
  }
  assert.equal(bus.calls.length, 0);
});

test("邀请直消息名单：去重去空保序，每人一条直发带频道名与串号", async () => {
  const bus = stubBus({
    bus_send: (args) => ({ id: 901 }),
  });
  const r = await sendChannelThread(
    { name: "algorithms", title: "新算法讨论", body: "请大家看一眼",
      invite: ["worker-01", " ", "worker-02", "worker-01", "", "worker-02"] }, bus);
  assert.deepEqual(r, { ok: true, threadId: 901, invited: 2, inviteFailed: [] });
  assert.equal(bus.calls.length, 3);
  const invites = bus.calls.slice(1);
  assert.deepEqual(invites.map((c) => c.args.to), ["worker-01", "worker-02"]);
  for (const c of invites) {
    assert.equal(c.tool, "bus_send");
    assert.equal(c.args.agent, "console");
    assert.ok(c.args.body.includes("algorithms"), "邀请正文带频道名");
    assert.ok(c.args.body.includes("#901"), "邀请正文带串号");
  }
  assert.deepEqual(channelInviteRecipients(["a", " ", "b", "a", 7, null]), ["a", "b"]);
  assert.equal(buildChannelInviteBody("algorithms", 901, "新算法讨论"),
    "总管邀请你加入频道「algorithms」的讨论串 #901「新算法讨论」，欢迎参与讨论。");
});

test("邀请直消息名单：一人失败不中断其余，失败者记进 inviteFailed", async () => {
  const bus = stubBus({
    bus_send: (args) => {
      if (args.to === "worker-02") throw new Error("bus_send HTTP 500");
      return { id: 902 };
    },
  });
  const r = await sendChannelThread(
    { name: "general", title: "", body: "周会纪要", invite: ["worker-01", "worker-02"] }, bus);
  assert.deepEqual(r, { ok: true, threadId: 902, invited: 1, inviteFailed: ["worker-02"] });
  assert.equal(bus.calls.length, 3);
});

test("串内回复：先确认串存在再以 console 身份追发，串不存在回 404 且不发消息", async () => {
  const bus = stubBus({
    bus_thread: () => THREAD_RAW,
    bus_send: () => ({ id: 13 }),
  });
  const r = await replyChannelThread("algorithms", 10, "收到，我补充一点", bus);
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(bus.calls.map((c) => c.tool), ["bus_thread", "bus_send"]);
  assert.deepEqual(bus.calls[1].args,
    { agent: "console", channel: "algorithms", threadId: 10, body: "收到，我补充一点" });
  assert.deepEqual(buildChannelReplyParams("algorithms", "10", " hi "), {
    name: "algorithms", thread: 10, body: " hi ",
    send: { agent: "console", channel: "algorithms", threadId: 10, body: " hi " },
  });

  const missing = stubBus({
    bus_thread: () => { throw new Error("bus bus_thread: Error: message not found: 999"); },
    bus_send: () => ({ id: 14 }),
  });
  const r2 = await replyChannelThread("algorithms", 999, "hello", missing);
  assert.deepEqual(r2, { error: "thread not found", status: 404 });
  assert.equal(missing.calls.length, 1, "串不存在时只读串，不发回复");

  const bad = stubBus({ bus_thread: () => THREAD_RAW, bus_send: () => ({ id: 15 }) });
  assert.deepEqual(await replyChannelThread("algorithms", 10, "   ", bad),
    { error: "need body", status: 400 });
  assert.equal(bad.calls.length, 0);
});

test("发串取串号：bus_send 未返回 id 时抛错（路由层按 502 处理）", async () => {
  const bus = stubBus({ bus_send: () => ({}) });
  await assert.rejects(sendChannelThread({ name: "general", body: "x" }, bus),
    /no message id/);
  assert.equal(extractSentMessageId({ id: 5 }), 5);
  assert.equal(extractSentMessageId({ message: { id: 6 } }), 6);
  assert.equal(extractSentMessageId({ messageId: 7 }), 7);
  assert.equal(extractSentMessageId({}), null);
  assert.equal(extractSentMessageId("ok"), null);
});

test("频道列表编排：bus_channels 失败时抛错（路由层按 502 处理）", async () => {
  const bus = stubBus({ bus_channels: () => { throw new Error("bus bus_channels HTTP 500"); } });
  await assert.rejects(listChannels(bus), /HTTP 500/);
  const okBus = stubBus({ bus_channels: () => CHANNELS_RAW });
  assert.deepEqual(await listChannels(okBus),
    { channels: [ { name: "general", count: 829 }, { name: "algorithms", count: 3 } ] });
  assert.deepEqual(okBus.calls, [ { tool: "bus_channels", args: { agent: "console" } } ]);
  const badThread = stubBus({
    bus_thread: () => { throw new Error("bus bus_thread: Error: message not found: 999"); },
  });
  assert.deepEqual(await readChannelThread("algorithms", 999, badThread),
    { error: "thread not found", status: 404 });
  assert.deepEqual(await readChannelThread("algorithms", "不是数字", badThread),
    { error: "bad channel or thread", status: 400 });
});
});

// ---- script section #53: test_console_channels_routes.mjs RETIRED hist=server-v82.mjs ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_channels_routes.mjs (script section)", async () => {
// 任务 #711 路由冒烟：起真服务端（GHOSTBUS_MCP_URL 指本地桩中转），
// 对四条频道路由做端到端 HTTP 调用。只用桩数据，不碰真实中转。
// 用法：node tests/test_console_channels_routes.mjs
const DIR = path.dirname(fileURLToPath(import.meta.url));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "channels-smoke-711-"));
fs.copyFileSync(path.join(DIR, "..", "server-v82.mjs"),
  path.join(WORK, "server-under-test.mjs"));
fs.writeFileSync(path.join(WORK, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\n");
fs.writeFileSync(path.join(WORK, "relay-key.txt"), "smoke-key");
fs.writeFileSync(path.join(WORK, "console-agent-token.txt"), "smoke-token");

let sendSeq = 900;
const seen = [];
const stub = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    const d = JSON.parse(body || "{}");
    const tool = d?.params?.name;
    const args = d?.params?.arguments || {};
    seen.push({ tool, args });
    let out;
    if (tool === "bus_heartbeat") out = {};
    else if (tool === "bus_channels") out = { channels: [
      { channel: "general", messages: 829 }, { channel: "algorithms", messages: 3 } ] };
    else if (tool === "bus_thread") {
      if (args.id === 999) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
          result: { content: [{ type: "text", text: "Error: message not found: 999" }], isError: true } }));
      }
      out = { messages: [
        { id: 10, from: "chovy", to: null, channel: "algorithms", body: "新算法讨论",
          threadId: null, urgency: "normal", createdAt: "2026-12-09T02:00:00.000Z", readBy: [] },
        { id: 11, from: "worker-01", to: null, channel: "algorithms", body: "我先看一眼",
          threadId: 10, urgency: "normal", createdAt: "2026-12-09T02:00:05.000Z", readBy: [] },
      ] };
    } else if (tool === "bus_send") out = { id: sendSeq++ };
    else out = {};
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ type: "text", text: JSON.stringify(out) }] } }));
  });
});
await new Promise((r) => stub.listen(0, "127.0.0.1", r));
const stubPort = stub.address().port;

const srv = spawn(process.execPath, [path.join(WORK, "server-under-test.mjs")], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: "8399",
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${stubPort}/mcp`,
    RELAY_KEY_FILE: path.join(WORK, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(WORK, "console-agent-token.txt"),
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let srvOut = "";
srv.stdout.on("data", (c) => { srvOut += c; });
srv.stderr.on("data", (c) => { srvOut += c; });
await new Promise((r) => setTimeout(r, 1200));

async function call(method, p, body) {
  const res = await fetch(`http://127.0.0.1:8399${p}`, {
    method, headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const results = [];
function check(name, cond, extra) {
  results.push({ name, ok: !!cond, extra });
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra !== undefined ? " " + JSON.stringify(extra) : ""}`);
}
try {
  const c1 = await call("GET", "/api/channels");
  check("GET /api/channels 200 且形状正确", c1.status === 200
    && JSON.stringify(c1.json) === JSON.stringify({ channels: [
      { name: "general", count: 829 }, { name: "algorithms", count: 3 } ] }), c1.json);
  const c2 = await call("GET", "/api/channel?name=algorithms&thread=10");
  check("GET /api/channel 读整串", c2.status === 200 && c2.json.messages.length === 2
    && c2.json.messages[0].id === 10 && c2.json.messages[1].id === 11
    && c2.json.messages[0].at === "2026-12-09T02:00:00.000Z", c2.json);
  const c3 = await call("GET", "/api/channel?name=algorithms&thread=999");
  check("GET /api/channel 串不存在回 404", c3.status === 404, c3.json);
  const c4 = await call("GET", "/api/channel?name=general&thread=10");
  check("GET /api/channel 根消息不在该频道回 404", c4.status === 404, c4.json);
  const c5 = await call("POST", "/api/channel/send",
    { name: "algorithms", title: "新算法讨论", body: "请大家看一眼", invite: ["worker-01"] });
  check("POST /api/channel/send 回 {ok, threadId}", c5.status === 200
    && c5.json.ok === true && typeof c5.json.threadId === "number"
    && c5.json.invited === 1 && c5.json.inviteFailed.length === 0, c5.json);
  const c6 = await call("POST", "/api/channel/send", { name: "", body: "x" });
  check("POST /api/channel/send 非法入参回 400", c6.status === 400, c6.json);
  const c7 = await call("POST", "/api/channel/algorithms/thread/10/reply", { body: "收到" });
  check("POST reply 200 且回 {ok}", c7.status === 200 && c7.json.ok === true, c7.json);
  const c8 = await call("POST", "/api/channel/algorithms/thread/999/reply", { body: "收到" });
  check("POST reply 串不存在回 404", c8.status === 404, c8.json);
  const replyCall = seen.find((s) => s.tool === "bus_send" && s.args.threadId === 10);
  check("reply 经 bus_send 带 threadId 且发言为 console",
    !!replyCall && replyCall.args.agent === "console" && replyCall.args.body === "收到", replyCall?.args);
} finally {
  srv.kill("SIGTERM");
  stub.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`smoke: ${results.length - failed.length}/${results.length} passed`);
{ assert.equal((failed.length ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- framework section #54: test_console_channels_ui_712.mjs RETIRED hist=console-v81.html,console-v81.html（sha256）,console-v82.html ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_channels_ui_712.mjs", async () => {
// test_console_channels_ui_712.mjs — 频道视图·界面桩测试（任务 #712）。
// 任务 #723 对齐：沙箱抽函数加 fetchChannelThreads / renderChannelThreads /
// openThreadById，桩 fetch 补不带 thread 的串列表路，测试 4 按 thread=2 精确找读串调用。
// 基线 console-v81.html -> 改后 console-ui-712.html。
// 不起服务端、不联网、不用浏览器：读界面文件，抽出内联 <script>，
// 取其中的频道函数（setInboxView / fetchChannels / renderChannelList /
// selectChannel / openThread / renderThread / sendChannelReply /
// buildChannelSend / validateChannelSend / previewChannelSend /
// confirmChannelSend，只依赖 esc/jst/$/document/fetch）在沙箱里跑桩数据断言；
// 另做结构与接线检查。
// 覆盖（10 项）：频道子视图结构与四处接口接线、列表渲染与转义、
// 频道点击接线、串读取接线（成功与失败）、发送参数组装、
// 发送校验、确认与回执显示、回复接线、视图切换、基线对照。
// 运行：node --test tests/test_console_channels_ui_712.mjs
// （console-ui-712.html 在 tests/ 上一级，即 work/ 布局；
// UI_UNDER_TEST 环境变量可指定另一界面文件，如基线：
//   UI_UNDER_TEST=../console-v81.html node --test tests/test_console_channels_ui_712.mjs
// 换基线跑时结构测试失败（无频道视图、无 ch 函数、无 /api/channel 接线）。
// 注意：桩 fetch 只返回 canned JSON，不碰现网；不碰任何真实密钥。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASELINE_SHA256 =
  "5aab88a46b9e112666eee847c4506388ff200bb5b085f979b2151b1f0b2f2883";

function resolveUiSource() {
  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "console-v82.html"),
    path.join(HERE, "console-ui-712.html"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("console-ui-712.html not found next to tests/");
}
// 版本化基线优先：先找 work/console-v81.html 并核对 sha256；绝不用其他旧界面文件。
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "console-v81.html"),
    path.join(HERE, "console-v81.html"),
  ]) {
    if (fs.existsSync(cand)) {
      const sha = createHash("sha256").update(fs.readFileSync(cand)).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 sha256 不符: " + sha);
      return cand;
    }
  }
  throw new Error("versioned baseline console-v81.html not found");
}
function isBaselineUi() {
  const html = fs.readFileSync(resolveUiSource(), "utf8");
  return !html.includes("inbox-channels-view");
}

const html = fs.readFileSync(resolveUiSource(), "utf8");
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
const script = scriptMatch ? scriptMatch[1] : "";

function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith(`const ${name} = `));
  return line || null;
}
function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  // async 函数：把前面的 async 一并带上，否则抽出的函数体内 await 非法
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ["esc", "jst"].map((n) => extractConst(script, n));
// #723：分两组抽函数——#712 原有函数在任何带频道视图的界面都应可抽出；
// #723 新函数只在有串列表容器的界面要求可抽出（旧界面无此函数时沙箱跳过，
// 不因此判失败；旧版 selectChannel 也不调它们）。
const fns712 = ["setInboxView", "fetchChannels", "renderChannelList", "selectChannel",
  "openThread", "renderThread", "sendChannelReply", "buildChannelSend",
  "validateChannelSend", "previewChannelSend", "confirmChannelSend"]
  .map((n) => extractFn(script, n));
const fns723 = ["fetchChannelThreads", "renderChannelThreads", "openThreadById"]
  .map((n) => extractFn(script, n));
const fns = [...fns712, ...fns723];

/* ---------- 桩 DOM / 桩 fetch ---------- */
function makeElement(id) {
  const el = { id, innerHTML: "", textContent: "", value: "", checked: false,
    disabled: false, hidden: false, style: {}, onclick: null, onchange: null,
    dataset: {}, classList: { toggle() {}, add() {}, remove() {} },
    _listeners: {},
    addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); },
    // ch-list 行按钮：按当前 innerHTML 解析 data-ch，缓存与 HTML 绑定
    querySelectorAll(sel) {
      // #723：ch-threads 行用 data-thread，与 data-ch 同款解析
      const attr = sel === "[data-ch]" ? "ch" : sel === "[data-thread]" ? "thread" : null;
      if (!attr) return [];
      const key = attr + ":" + this.innerHTML;
      if (this._rowCacheKey !== key) {
        this._rowCacheKey = key;
        const re = new RegExp(`data-${attr}="([^"]*)"`, "g");
        this._rowCache = [...this.innerHTML.matchAll(re)].map((mm) => ({
          dataset: { [attr]: mm[1] }, onclick: null,
          click(ev) { if (this.onclick) this.onclick(ev || {}); },
        }));
      }
      return this._rowCache;
    },
  };
  return el;
}
function makeEnv() {
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  const calls = { fetch: [] };
  // 视图切换 chips：记录 is-on 状态
  const chips = ["msgs", "channels"].map((v) => {
    const state = { on: v === "msgs" };
    return { dataset: { inboxview: v }, onclick: null,
      classList: { toggle(cls, force) { if (cls === "is-on") state.on = !!force; },
        add() {}, remove() {} },
      get isOn() { return state.on; } };
  });
  let channelsPayload = { channels: [
    { name: "general", count: 829 },
    { name: "algorithms", count: 3 },
  ] };
  let threadPayloads = {
    "general|2": { name: "general", thread: 2, messages: [
      { id: 11, from: "worker-01", body: "第一条", at: "2026-12-09T06:00:00.000Z" },
      { id: 12, from: "chovy", body: "第二条<script>", at: "2026-12-09T06:05:00.000Z" },
    ] },
    "general|7": { name: "general", thread: 7, messages: [
      { id: 21, from: "worker-02", body: "新建串首条", at: "2026-12-09T07:00:00.000Z" },
    ] },
  };
  let channelsShouldFail = false;
  let threadShouldFail = false;
  let sendShouldFail = false;
  let sendResult = { ok: true, threadId: 7 };
  let replyShouldFail = false;
  const fetchStub = async (url, opts = {}) => {
    const method = opts.method || "GET";
    calls.fetch.push({ url, method, body: opts.body });
    const u = new URL(url, "http://stub");
    if (u.pathname === "/api/channels" && method === "GET") {
      if (channelsShouldFail) throw new Error("channels fetch boom");
      return { ok: true, json: async () => JSON.parse(JSON.stringify(channelsPayload)) };
    }
    if (u.pathname === "/api/channel" && method === "GET") {
      if (!u.searchParams.get("thread")) {
        // #723：串列表（#722 形态），与读整串不同路
        return { ok: true, json: async () => ({ name: u.searchParams.get("name"), threads: [
          { thread: 838, title: "频道讨论端到端验证",
            firstAt: "2026-12-09T07:56:45.266Z", lastAt: "2026-12-09T08:13:24.404Z", count: 6 },
        ] }) };
      }
      if (threadShouldFail) return { ok: false, status: 500, json: async () => ({}) };
      const key = u.searchParams.get("name") + "|" + u.searchParams.get("thread");
      const p = threadPayloads[key];
      if (!p) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, json: async () => JSON.parse(JSON.stringify(p)) };
    }
    if (u.pathname === "/api/channel/send" && method === "POST") {
      if (sendShouldFail) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, json: async () => JSON.parse(JSON.stringify(sendResult)) };
    }
    const m = u.pathname.match(/^\/api\/channel\/([^/]+)\/thread\/(\d+)\/reply$/);
    if (m && method === "POST") {
      if (replyShouldFail) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, json: async () => ({ ok: true }) };
    }
    throw new Error("unexpected fetch: " + method + " " + url);
  };
  const docStub = {
    getElementById: getEl,
    querySelectorAll: (sel) => (sel === "[data-inboxview]" ? chips : []),
  };
  const sandboxSrc = [
    "let chChannels = []; let chSelected = ''; let chThreadId = null;",
    "let chThreadData = null; let chSendPending = null;",
    "let chThreads = []; let chThreadsReady = false;",
    ...parts, ...fns.filter(Boolean),
    "return { setInboxView, fetchChannels, renderChannelList, selectChannel,",
    "  openThread, renderThread, sendChannelReply, buildChannelSend,",
    "  validateChannelSend, previewChannelSend, confirmChannelSend,",
    "  getState: () => ({ chChannels, chSelected, chThreadId, chThreadData, chSendPending }) };",
  ].join("\n");
  const factory = new Function("$", "document", "fetch", sandboxSrc);
  const api = factory((id) => getEl(id), docStub, fetchStub);
  return { getEl, calls, api, chips,
    setChannelsPayload: (v) => { channelsPayload = v; },
    setChannelsShouldFail: (v) => { channelsShouldFail = v; },
    setThreadShouldFail: (v) => { threadShouldFail = v; },
    setSendShouldFail: (v) => { sendShouldFail = v; },
    setSendResult: (v) => { sendResult = v; },
    setReplyShouldFail: (v) => { replyShouldFail = v; } };
}

// 1. 频道子视图结构与四处接口接线
test("1 结构：收件箱内有频道子视图、新建表单与确认回执区，四处接口接线齐全", () => {
  if (isBaselineUi()) resolveBaseline(); // 核对所跑基线确为 console-v81.html（sha256）
  assert.ok(scriptMatch, "内联 script 块可抽出");
  for (const id of ["inbox-msgs-view", "inbox-channels-view", "ch-list", "ch-list-msg",
    "ch-thread-box", "ch-thread-title", "ch-thread-id", "ch-thread-open", "ch-thread",
    "ch-thread-msg", "ch-reply-box", "ch-reply-body", "ch-reply-send", "ch-reply-receipt",
    "ch-new-name", "ch-new-title", "ch-new-body", "ch-new-invite", "ch-new-preview",
    "ch-new-confirm", "ch-new-confirm-summary", "ch-new-send", "ch-new-cancel",
    "ch-new-receipt", "ch-refresh"]) {
    assert.ok(html.includes(`id="${id}"`), `应有 #${id}（v81 基线无）`);
  }
  assert.ok(html.includes('data-inboxview="msgs"'), "应有消息/频道切换 chip（消息）");
  assert.ok(html.includes('data-inboxview="channels"'), "应有消息/频道切换 chip（频道）");
  assert.ok(script.includes("fetch('/api/channels')") || script.includes('fetch("/api/channels")'),
    "应取 GET /api/channels（v81 基线无）");
  assert.ok(script.includes("'/api/channel?name='") || script.includes('"/api/channel?name="'),
    "应取 GET /api/channel?name=&thread=（v81 基线无）");
  assert.ok(script.includes("'/api/channel/send'") || script.includes('"/api/channel/send"'),
    "应有 POST /api/channel/send 接线（v81 基线无）");
  assert.ok(script.includes("/thread/") && script.includes("/reply"),
    "应有 POST /api/channel/:name/thread/:id/reply 接线（v81 基线无）");
  assert.ok(parts.every(Boolean) && fns712.every(Boolean),
    "频道纯函数可抽出（esc/jst/setInboxView/fetchChannels/renderChannelList/selectChannel/openThread/renderThread/sendChannelReply/buildChannelSend/validateChannelSend/previewChannelSend/confirmChannelSend）");
  if (html.includes('id="ch-threads"')) {
    assert.ok(fns723.every(Boolean),
      "有串列表容器的界面应可抽出 fetchChannelThreads/renderChannelThreads/openThreadById");
  }
});

// 2. 列表渲染与转义
test("2 列表渲染：两条频道含名称与条数，空列表有空态，频道名做 HTML 转义", () => {
  const env = makeEnv();
  env.api.renderChannelList();
  assert.ok(env.getEl("ch-list").innerHTML.includes("暂无频道"), "初始空列表应显示空态");
  env.setChannelsPayload({ channels: [
    { name: "general", count: 829 },
    { name: "algorithms", count: 3 },
  ] });
  env.api.fetchChannels();
  return env.api.fetchChannels().then(() => {
    const h = env.getEl("ch-list").innerHTML;
    assert.ok(h.includes("#general"), "应含 #general: " + h);
    assert.ok(h.includes("829 条"), "general 应显示 829 条");
    assert.ok(h.includes("#algorithms"), "应含 #algorithms");
    assert.ok(h.includes("3 条"), "algorithms 应显示 3 条");
    assert.ok(h.includes('data-ch="general"'), "行应带 data-ch 供点击");
  }).then(async () => {
    env.setChannelsPayload({ channels: [{ name: "<b>x</b>", count: 1 }] });
    await env.api.fetchChannels();
    const h = env.getEl("ch-list").innerHTML;
    assert.ok(!h.includes("<b>x</b>"), "频道名不得原样输出 HTML 标签");
    assert.ok(h.includes("&lt;b&gt;x&lt;/b&gt;"), "频道名应转义: " + h);
  });
});

// 3. 频道点击接线
test("3 频道点击：点频道行选中该频道，串区出现且新建表单预填频道名", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  const rows = env.getEl("ch-list").querySelectorAll("[data-ch]");
  assert.equal(rows.length, 2, "应有两行频道");
  rows[0].click();
  const st = env.api.getState();
  assert.equal(st.chSelected, "general", "点击后应选中 general");
  assert.equal(env.getEl("ch-thread-box").hidden, false, "串区应出现");
  assert.equal(env.getEl("ch-thread-title").textContent, "#general", "串标题应为 #general");
  assert.equal(env.getEl("ch-new-name").value, "general", "新建表单频道名应预填 general");
  assert.ok(env.getEl("ch-thread").innerHTML.includes("打开串"), "串区应提示输入串号");
});

// 4. 串读取接线
test("4 串读取：按给定形状取串，消息含发件人/正文/时间，回复框出现", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  env.getEl("ch-list").querySelectorAll("[data-ch]")[0].click();
  env.getEl("ch-thread-id").value = "2";
  await env.api.openThread();
  // #723：选频道后先调一次不带 thread 的串列表，读串须按 thread=2 精确找
  const fetchCall = env.calls.fetch.find((c) => c.url === "/api/channel?name=general&thread=2");
  assert.ok(fetchCall, "应调用 GET /api/channel?name=general&thread=2: " + JSON.stringify(env.calls.fetch));
  const h = env.getEl("ch-thread").innerHTML;
  assert.ok(h.includes("worker-01"), "应含发件人 worker-01: " + h);
  assert.ok(h.includes("第一条"), "应含第一条消息正文");
  assert.ok(h.includes("chovy"), "应含发件人 chovy");
  assert.ok(!h.includes("<script>"), "消息正文不得原样输出 script 标签");
  assert.ok(h.includes("&lt;script&gt;"), "消息正文应转义");
  assert.equal(env.getEl("ch-reply-box").hidden, false, "读串成功后回复框应出现");
  assert.equal(env.getEl("ch-thread-title").textContent, "#general · 串 2", "串标题应含串号");
});

// 5. 串读取失败
test("5 串读取失败：服务端 500 时显示失败信息，不抛异常", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  env.getEl("ch-list").querySelectorAll("[data-ch]")[0].click();
  env.setThreadShouldFail(true);
  env.getEl("ch-thread-id").value = "2";
  await env.api.openThread();
  assert.ok(env.getEl("ch-thread-msg").textContent.includes("失败"),
    "应显示串读取失败: " + env.getEl("ch-thread-msg").textContent);
  env.getEl("ch-thread-id").value = "abc";
  await env.api.openThread();
  assert.ok(env.getEl("ch-thread-msg").textContent.includes("有效的串号"),
    "非法串号应提示输入有效串号");
});

// 6. 发送参数组装
test("6 发送参数组装：广播全体 invite 为空数组，指定成员按逗号拆成数组", () => {
  const env = makeEnv();
  const g = env.getEl;
  g("ch-new-name").value = "general";
  g("ch-new-title").value = "议题 A";
  g("ch-new-body").value = "正文内容";
  g("ch-invite-some").checked = false;
  let p = env.api.buildChannelSend();
  assert.deepEqual(
    { name: p.name, title: p.title, body: p.body, invite: p.invite },
    { name: "general", title: "议题 A", body: "正文内容", invite: [] },
    "广播全体时 invite 应为 []");
  g("ch-invite-some").checked = true;
  g("ch-new-invite").value = "worker-01， chovy,worker-02 ";
  p = env.api.buildChannelSend();
  assert.deepEqual(p.invite, ["worker-01", "chovy", "worker-02"],
    "指定成员应按中英文逗号拆分并去空白: " + JSON.stringify(p.invite));
  assert.equal(p.mode, "some", "指定成员模式应为 some");
});

// 7. 发送校验
test("7 发送校验：缺频道名/标题/正文或指定成员为空时拒绝，确认框不出现", () => {
  const env = makeEnv();
  const g = env.getEl;
  const cases = [
    [{ name: "", title: "t", body: "b", invite: [], mode: "all" }, "频道名"],
    [{ name: "general", title: "", body: "b", invite: [], mode: "all" }, "标题"],
    [{ name: "general", title: "t", body: "", invite: [], mode: "all" }, "正文"],
    [{ name: "general", title: "t", body: "b", invite: [], mode: "some" }, "成员名"],
  ];
  for (const [p, want] of cases) {
    const err = env.api.validateChannelSend(p);
    assert.ok(err && err.includes(want), `缺${want}应报错，实际: ${err}`);
  }
  assert.equal(env.api.validateChannelSend(
    { name: "general", title: "t", body: "b", invite: [], mode: "all" }), "",
    "完整广播表单应校验通过");
  g("ch-new-name").value = "general";
  g("ch-new-title").value = "";
  g("ch-new-body").value = "b";
  g("ch-invite-some").checked = false;
  g("ch-new-confirm").hidden = true; // HTML 初始态：确认框带 hidden 属性
  env.api.previewChannelSend();
  assert.equal(env.getEl("ch-new-confirm").hidden, true, "校验不通过时确认框不应出现");
  assert.ok(env.getEl("ch-new-receipt").textContent.includes("标题"),
    "校验不通过时回执区应显示原因");
});

// 8. 确认与回执显示
test("8 确认与回执：先出确认框列明内容，确认后按形状 POST，成功回执含串号与打开按钮", async () => {
  const env = makeEnv();
  const g = env.getEl;
  g("ch-new-name").value = "general";
  g("ch-new-title").value = "议题 A";
  g("ch-new-body").value = "正文内容";
  g("ch-invite-some").checked = true;
  g("ch-new-invite").value = "worker-01, chovy";
  env.api.previewChannelSend();
  assert.equal(g("ch-new-confirm").hidden, false, "确认框应出现");
  const sum = g("ch-new-confirm-summary").innerHTML;
  assert.ok(sum.includes("#general"), "确认摘要应含频道: " + sum);
  assert.ok(sum.includes("议题 A"), "确认摘要应含标题");
  assert.ok(sum.includes("正文内容"), "确认摘要应含正文");
  assert.ok(sum.includes("worker-01"), "确认摘要应含指定成员");
  assert.ok(!env.api.getState().chSendPending || env.calls.fetch.length === 0,
    "确认前不应发任何请求");
  await env.api.confirmChannelSend();
  const post = env.calls.fetch.find((c) => c.url === "/api/channel/send");
  assert.ok(post, "确认后应 POST /api/channel/send");
  assert.equal(post.method, "POST", "新建串应用 POST");
  assert.deepEqual(JSON.parse(post.body),
    { name: "general", title: "议题 A", body: "正文内容", invite: ["worker-01", "chovy"] },
    "发送体应按形状组装");
  const receipt = g("ch-new-receipt").innerHTML;
  assert.ok(receipt.includes("已发送"), "成功回执应显示已发送: " + receipt);
  assert.ok(receipt.includes("#7"), "成功回执应含服务端返回的串号 #7");
  assert.ok(receipt.includes("ch-new-open-thread"), "成功回执应有打开该串按钮");
  assert.equal(g("ch-new-confirm").hidden, true, "发送成功后确认框应收起");
  // 点“打开该串”应按形状取该串
  g("ch-new-open-thread").onclick();
  await new Promise((r) => setImmediate(r));
  assert.ok(env.calls.fetch.some((c) => c.url === "/api/channel?name=general&thread=7"),
    "点打开该串应取 thread=7: " + JSON.stringify(env.calls.fetch));
});

// 9. 回复接线
test("9 回复：按形状 POST 回复，成功显示回执并重读该串，空回复不发送", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  env.getEl("ch-list").querySelectorAll("[data-ch]")[0].click();
  env.getEl("ch-thread-id").value = "2";
  await env.api.openThread();
  const before = env.calls.fetch.length;
  env.getEl("ch-reply-body").value = "   ";
  await env.api.sendChannelReply();
  assert.equal(env.calls.fetch.length, before, "空回复不应发请求");
  assert.ok(env.getEl("ch-reply-receipt").textContent.includes("不能为空"),
    "空回复应提示内容不能为空");
  env.getEl("ch-reply-body").value = "收到，跟进中";
  await env.api.sendChannelReply();
  const post = env.calls.fetch.find((c) => c.url === "/api/channel/general/thread/2/reply");
  assert.ok(post, "应 POST 回复: " + JSON.stringify(env.calls.fetch));
  assert.equal(post.method, "POST", "回复应用 POST");
  assert.deepEqual(JSON.parse(post.body), { body: "收到，跟进中" }, "回复体应只含 body");
  assert.equal(env.getEl("ch-reply-receipt").textContent, "回复已发送", "成功应显示回复已发送");
  assert.equal(env.getEl("ch-reply-body").value, "", "成功后回复框应清空");
  const reReads = env.calls.fetch.filter((c) => c.url === "/api/channel?name=general&thread=2");
  assert.ok(reReads.length >= 2, "回复成功后应重读该串");
});

// 10. 视图切换
test("10 视图切换：切到频道隐藏消息视图并点亮 chip，切回恢复，首次切频道拉取列表", async () => {
  const env = makeEnv();
  env.api.setInboxView("channels");
  assert.equal(env.getEl("inbox-msgs-view").hidden, true, "频道视图下消息视图应隐藏");
  assert.equal(env.getEl("inbox-channels-view").hidden, false, "频道视图应显示");
  assert.equal(env.chips[1].isOn, true, "频道 chip 应点亮");
  assert.equal(env.chips[0].isOn, false, "消息 chip 应熄灭");
  await new Promise((r) => setImmediate(r));
  assert.ok(env.calls.fetch.some((c) => c.url === "/api/channels"),
    "首次切到频道应拉取频道列表");
  env.api.setInboxView("msgs");
  assert.equal(env.getEl("inbox-msgs-view").hidden, false, "切回消息视图应显示");
  assert.equal(env.getEl("inbox-channels-view").hidden, true, "切回消息视图应隐藏频道视图");
  assert.equal(env.chips[0].isOn, true, "消息 chip 应点亮");
});
});

// ---- script section #55: test_console_cleanup_preview_873.mjs RETIRED hist=console-v115.html,console-v115.html；传 ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_cleanup_preview_873.mjs (script section)", async () => {
// 任务 #873：清理计划控制台只读预览。
// 用法：node tests/test_console_cleanup_preview_873.mjs [console.html 路径]
// 缺省测仓库 ../console-v115.html；传 v114 基线路径做对照（应有失败）。
const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v115.html");
const html = readFileSync(target, "utf8");

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 提取纯函数块，用桩 esc/jst/fmtBytes 运行（与页面同名函数等价口径）
const m = html.match(/\/\* cleanup-plan-873:start \*\/([\s\S]*?)\/\* cleanup-plan-873:end \*\//);
check("存在 cleanup-plan-873 纯函数块", !!m);
let api = null;
if (m) {
  const ctx = {
    esc: s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])),
    jst: iso => iso ? "JST(" + iso + ")" : "—",
    fmtBytes: n => n < 1024 ? n + " B" : (n / 1024).toFixed(1) + " KB",
  };
  vm.createContext(ctx);
  vm.runInContext(m[1] + "\nthis.__api = { cleanupPlanSummary, cleanupPlanHtml, CLEANUP_PLAN_PATHS };", ctx);
  api = ctx.__api;
}
check("纯函数可运行", !!api);

// 桩计划：字段与 #859 root_cleanup_plan.py 输出一致
const plan = {
  generated_at: "2026-12-10T15:54:24Z",
  candidate_count: 378,
  candidate_bytes: 10604807,
  by_category: {
    "expired-baseline": { count: 29, bytes: 10590528 },
    "smoke-old": { count: 265, bytes: 14279 },
    "old-task-dir": { count: 84, bytes: 0 },
  },
  candidates: [],
};
const sum = api && api.cleanupPlanSummary(plan);
check("候选总数与文件一致", !!sum && sum.count === 378);
check("总字节与文件一致", !!sum && sum.bytes === 10604807);
check("三类计数与文件逐项一致", !!sum &&
  sum.cats.map(c => c.key + ":" + c.count + ":" + c.bytes).join("|") ===
  "expired-baseline:29:10590528|smoke-old:265:14279|old-task-dir:84:0");
check("生成时间取 generated_at", !!sum && sum.generatedAt === "2026-12-10T15:54:24Z");

const out = api ? api.cleanupPlanHtml(plan) : "";
check("渲染含候选总数与原始总字节", out.includes("候选总数 378") && out.includes("10604807 字节"));
check("渲染含三类计数", out.includes(">29<") && out.includes(">265<") && out.includes(">84<"));
check("渲染含生成时间", out.includes("2026-12-10T15:54:24Z"));
check("渲染无删除/执行按钮", !/<button/i.test(out) && !/删除|执行清理|确认清理/.test(out));

// 缺失/坏数据 → 无计划，不抛错
check("null 计划显示无计划", !!api && api.cleanupPlanHtml(null).includes("无计划"));
check("空对象显示无计划", !!api && api.cleanupPlanHtml({}).includes("无计划"));
check("非对象显示无计划", !!api && api.cleanupPlanHtml("x").includes("无计划"));

// by_category 缺失时由 candidates 推导三类
const derived = api && api.cleanupPlanSummary({
  generated_at: "2026-12-11T00:00:00Z",
  candidates: [
    { path: "a", category: "smoke-old", bytes: 10 },
    { path: "b", category: "smoke-old", bytes: 5 },
    { path: "c", category: "old-task-dir", bytes: 0 },
  ],
});
check("无汇总字段时由 candidates 推导", !!derived && derived.count === 3 && derived.bytes === 15 &&
  derived.cats[1].count === 2 && derived.cats[1].bytes === 15 && derived.cats[2].count === 1);

// 页面结构与接线
check("工作区页有只读预览区", html.includes('id="ws-cleanup-preview"') && html.includes('id="ws-cleanup-plan"'));
check("预览区标题标明只读", html.includes("清理计划（只读预览）"));
const section = (html.match(/id="ws-cleanup-preview"[\s\S]*?<\/section>/) || [""])[0];
check("预览区 HTML 无按钮", !!section && !/<button/i.test(section));
check("经现有 /api/ws/file 读计划", /loadWsCleanupPlan[\s\S]{0,600}\/api\/ws\/file\?path=/.test(html));
check("计划路径含根目录与 task-859 交付目录", !!api &&
  api.CLEANUP_PLAN_PATHS.includes("root-cleanup-plan-live.json") &&
  api.CLEANUP_PLAN_PATHS.includes("task-859/root-cleanup-plan-live.json"));
check("切到工作区页触发加载", html.includes("loadWsCleanupPlan()"));
check("加载失败兜底显示无计划", /loadWsCleanupPlan[\s\S]{0,900}无计划/.test(html));
check("不新造服务端接口（无 cleanup-plan 接口）", !html.includes("/api/ws/cleanup-plan") && !html.includes("/api/cleanup-plan"));

// 内联 JS 可编译
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]).filter(s => s.trim());
let compiles = scripts.length > 0;
for (const s of scripts) { try { new vm.Script(s); } catch { compiles = false; } }
check("内联 JS 可编译（" + scripts.length + " 段）", compiles);

console.log(`\n${pass} 通过 / ${fail} 失败`);
{ assert.equal((fail ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- framework section #56: test_console_cmdk_825.mjs RETIRED hist=console-v102.html,console-v102.html，每个,console-v103.html ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_cmdk_825.mjs", async () => {
// test_console_cmdk_825.mjs — 命令面板 Cmd+K：控制台侧界面桩测试（任务 #825）。
// 不联网、不调服务端；用桩 DOM 直接调用从 console.html 抽取的真实命令面板函数。
// 运行：node --test tests/test_console_cmdk_825.mjs
// 对基线复跑：CMDK_HTML=../console-v102.html node --test tests/test_console_cmdk_825.mjs
// （基线应至少 3 项失败：无命令面板代码块、无浮层、无样式）。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_FILE = process.env.CMDK_HTML
  ? path.resolve(process.env.CMDK_HTML)
  : path.join(HERE, "..", "console-v103.html");
const BASE_HTML = path.join(HERE, "..", "console-v102.html");
const html = fs.readFileSync(HTML_FILE, "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function grab(re, label) {
  const m = script.match(re);
  assert.ok(m, `抽取 ${label} 失败`);
  return m[0];
}

// 桩 DOM：按 id 取同一对象；cmdk 代码只读写 hidden/value/innerHTML，
// 并用 document.querySelector 找派发按钮、用 document.addEventListener 绑按键。
function makeCmdk({ hasDispatch = true } = {}) {
  const els = {};
  const el = (id) => {
    if (!els[id]) {
      els[id] = {
        id, innerHTML: "", textContent: "", value: "",
        hidden: id === "cmdk-overlay",
        style: {}, dataset: {}, focused: false, clicked: 0, scrolled: false,
        listeners: {},
        classList: { toggle() {}, add() {}, remove() {} },
        querySelectorAll: () => [],
        addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
        focus() { this.focused = true; },
        click() { this.clicked += 1; },
        scrollIntoView() { this.scrolled = true; },
      };
    }
    return els[id];
  };
  const dispatchBtn = hasDispatch ? el("tpl-dispatch-btn") : null;
  const keyHandlers = [];
  const document = {
    querySelector: (sel) => (sel === "[data-tpl-dispatch]" ? dispatchBtn : null),
    querySelectorAll: () => [],
    getElementById: (id) => el(id),
    addEventListener(type, fn) { if (type === "keydown") keyHandlers.push(fn); },
  };
  const switched = [];
  const switchTab = (name) => { switched.push(name); };
  const src = [
    grab(/const \$ = [^\n]+\n/, "$"),
    grab(/const esc = [^\n]+\n/, "esc"),
    grab(/const PAGE_TITLES = \{[^}]*\};/, "PAGE_TITLES"),
    grab(/\/\* ---------- 命令面板 Cmd\+K \(#825\) ---------- \*\/[\s\S]*?\/\* ---------- \/命令面板 \(#825\) ---------- \*\//, "cmdk block"),
  ].join("\n");
  const api = eval(src + `\n;({
    cmdkFilter, cmdkAllItems, cmdkShow, cmdkHide, cmdkMove, cmdkRun,
    getState: () => ({ open: cmdkOpen, selected: cmdkSelected,
      current: cmdkCurrent.slice() }),
  });`);
  const fireKey = (e) => {
    const ev = { key: "", metaKey: false, ctrlKey: false,
      preventDefault() { ev.defaultPrevented = true; }, ...e };
    keyHandlers.forEach((fn) => fn(ev));
    return ev;
  };
  const renderedLabels = () => [...els["cmdk-list"].innerHTML.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
  const input = (v) => {
    els["cmdk-input"].value = v;
    (els["cmdk-input"].listeners.input || []).forEach((fn) => fn());
  };
  return { ...api, els, switched, dispatchBtn, fireKey, renderedLabels, input };
}

test("内联 JS 抽出：node --check 通过", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cmdk-825-"));
  try {
    const f = path.join(tmp, "console-inline.js");
    fs.writeFileSync(f, script);
    execFileSync(process.execPath, ["--check", f], { encoding: "utf8" });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("Cmd+K 打开：浮层显示、输入框聚焦、列出 11 个标签页 + 3 个动作", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  assert.equal(t.getState().open, true);
  assert.equal(t.els["cmdk-overlay"].hidden, false);
  assert.equal(t.els["cmdk-input"].focused, true);
  assert.equal(t.getState().current.length, 14);
  assert.deepEqual(t.renderedLabels().slice(0, 3), ["总览", "告警", "审计"]);
  assert.ok(t.renderedLabels().includes("派发模板任务"));
  assert.ok(t.renderedLabels().includes("刷新数据"));
  assert.ok(t.renderedLabels().includes("跳到待审区"));
});

test("Ctrl+K 也能打开（Windows）", () => {
  const t = makeCmdk();
  t.fireKey({ key: "K", ctrlKey: true });
  assert.equal(t.getState().open, true);
  assert.equal(t.getState().current.length, 14);
});

test("输入过滤：待审命中标签页与动作共 2 项；告警 1 项；无匹配显示空态", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.input("待审");
  assert.deepEqual(t.renderedLabels(), ["待审区", "跳到待审区"]);
  t.input("告警");
  assert.deepEqual(t.renderedLabels(), ["告警"]);
  t.input("不存在的命令");
  assert.equal(t.renderedLabels().length, 0);
  assert.match(t.els["cmdk-list"].innerHTML, /没有匹配的命令/);
  t.input("");
  assert.equal(t.getState().current.length, 14);
});

test("键盘导航：下移/上移换选、回车跳到对应页", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.fireKey({ key: "ArrowDown" });
  t.fireKey({ key: "ArrowDown" });
  assert.equal(t.getState().selected, 2);
  assert.match(t.els["cmdk-list"].innerHTML, /cmdk-item is-selected[^>]*><span>审计<\/span>/);
  t.fireKey({ key: "ArrowUp" });
  assert.equal(t.getState().selected, 1);
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["alerts"]);
  assert.equal(t.getState().open, false);
  assert.equal(t.els["cmdk-overlay"].hidden, true);
});

test("回车执行动作：刷新数据点刷新按钮；派发模板任务跳看板并聚焦派发按钮", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.input("刷新数据");
  t.fireKey({ key: "Enter" });
  assert.equal(t.els["refresh-btn"].clicked, 1);
  assert.deepEqual(t.switched, []);
  t.fireKey({ key: "k", metaKey: true });
  t.input("派发模板任务");
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["board"]);
  assert.equal(t.dispatchBtn.focused, true);
  assert.equal(t.dispatchBtn.scrolled, true);
});

test("派发模板任务：无模板时聚焦新建模板输入框", () => {
  const t = makeCmdk({ hasDispatch: false });
  t.fireKey({ key: "k", metaKey: true });
  t.input("派发模板任务");
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["board"]);
  assert.equal(t.els["tpl-name"].focused, true);
});

test("Esc 关闭；关闭后方向键与回车不再执行", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.fireKey({ key: "Escape" });
  assert.equal(t.getState().open, false);
  assert.equal(t.els["cmdk-overlay"].hidden, true);
  t.fireKey({ key: "ArrowDown" });
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, []);
});

test("静态检查：浮层在各页之外、position:fixed；样式只用现有令牌，无新增配色", () => {
  assert.ok(html.includes('id="cmdk-overlay"'), "缺少 #cmdk-overlay");
  assert.ok(html.includes('id="cmdk-input"'), "缺少 #cmdk-input");
  assert.ok(html.includes('id="cmdk-list"'), "缺少 #cmdk-list");
  assert.ok(html.includes('class="cmdk-overlay" id="cmdk-overlay" hidden'), "浮层默认应 hidden");
  // 浮层在全部 data-pane 页之后（不在任何一页内部），且为 fixed 定位，不占文档流
  assert.ok(html.indexOf('id="cmdk-overlay"') > html.lastIndexOf("data-pane="),
    "浮层应在各页标记之后");
  const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const cmdkCss = style.slice(style.indexOf("/* #825")).replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(cmdkCss, /\.cmdk-overlay\{position:fixed/);
  assert.ok(!/#[0-9a-fA-F]{3,8}/.test(cmdkCss), "命令面板样式不应含新增十六进制配色：" + cmdkCss.slice(0, 200));
  assert.ok(!/box-shadow/.test(cmdkCss), "命令面板样式不应新增阴影配色");
  // 各页数量与基线一致：只加浮层，不动页面
  assert.equal((html.match(/data-pane="/g) || []).length,
    (fs.readFileSync(BASE_HTML, "utf8").match(/data-pane="/g) || []).length);
});

// ---- diff 范围：只改命令面板相关处（每个增删 hunk 至少含一处命令面板关键词） ----
test("diff 范围：相对基线 console-v102.html，每个 hunk 都属命令面板相关", () => {
  let diffOut = "";
  try { execFileSync("diff", ["-U3", BASE_HTML, HTML_FILE], { encoding: "utf8" }); }
  catch (e) { diffOut = e.stdout || ""; }
  const hunks = diffOut.split(/^@@/m).slice(1).map((h) => "@@" + h);
  assert.ok(hunks.length > 0, "应有改动");
  const badHunks = hunks.filter((h) => !/cmdk|命令面板|825/i.test(h));
  assert.deepEqual(badHunks, [], JSON.stringify(badHunks).slice(0, 500));
});
});

// ---- framework section #57: test_console_dep_cooldown_910.mjs RETIRED hist=console-v117.html,console-v118.html ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_dep_cooldown_910.mjs", async () => {
// test_console_dep_cooldown_910.mjs — 依赖冷却判定进控制台总览（任务 #910）。
// 抽取 console.html 中 dep-cooldown-910 纯函数块与异常区 computeExceptionZone
// 直接调用断言；不连现网、不调服务端。
// 运行：node --test tests/test_console_dep_cooldown_910.mjs
// 对 v117 基线复跑：CONSOLE_FILE=../console-v117.html node --test tests/test_console_dep_cooldown_910.mjs
// （基线无纯函数块与总览行，应多项失败。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = process.env.CONSOLE_FILE
  ? path.resolve(process.env.CONSOLE_FILE)
  : [path.join(HERE, "..", "console-v118.html"), path.join(HERE, "..", "console", "console.html"), path.join(HERE, "..", "console.html")].find(p => fs.existsSync(p));
const html = fs.readFileSync(FILE, "utf8");

function extract(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a < 0 || b < 0 || b <= a) return null;
  return html.slice(a, b);
}

let api = null;
try {
  const pure = extract("/* dep-cooldown-910:start */", "/* dep-cooldown-910:end */");
  const exc = extract("const EXC_STUCK_MS", "function excDetail");
  if (pure && exc) {
    api = new Function(
      pure + "\n" + exc +
      "\nreturn { DEP_COOLDOWN_PATH, depCooldownModel, depCooldownParse," +
      " depCooldownLineText, depCooldownJst, computeExceptionZone, EXC_CATS };"
    )();
  }
} catch (e) { api = null; }

const need = () => assert.ok(api, "dep-cooldown-910 纯函数块缺失或无法求值");
const OK = { checkedAt: "2026-12-11T05:49:00.000Z", pendingCooldown: 1, adoptable: 3, exceptionMissingBasis: 0 };
const emptyState = { claimed: [], agents: [], done: [] };

test("待冷却 1 项：显示行三数正确且异常计数加一", () => {
  need();
  const m = api.depCooldownModel(OK);
  assert.equal(m.known, true);
  assert.equal(api.depCooldownLineText(m),
    "依赖冷却判定 2026-12-11 14:49:00 JST · 待冷却 1 · 可采用 3 · 缺依据 0");
  const z0 = api.computeExceptionZone(emptyState, [], 0,
    { ...OK, pendingCooldown: 0 });
  const z1 = api.computeExceptionZone(emptyState, [], 0, OK);
  assert.equal(z1.depCooldown.count, 1);
  assert.equal(z1.total, z0.total + 1);
  assert.equal(z1.allOk, false);
});

test("全零不进异常", () => {
  need();
  const data = { ...OK, pendingCooldown: 0, adoptable: 5, exceptionMissingBasis: 0 };
  const m = api.depCooldownModel(data);
  assert.equal(m.known, true);
  assert.equal(m.exception, false);
  const z = api.computeExceptionZone(emptyState, [], 0, data);
  assert.equal(z.depCooldown.count, 0);
  assert.equal(z.total, 0);
  assert.equal(z.allOk, true);
});

test("缺依据 >0 进异常", () => {
  need();
  const data = { ...OK, pendingCooldown: 0, exceptionMissingBasis: 2 };
  const m = api.depCooldownModel(data);
  assert.equal(m.exception, true);
  assert.equal(m.exceptionCount, 2);
  const z = api.computeExceptionZone(emptyState, [], 0, data);
  assert.equal(z.depCooldown.count, 2);
  assert.equal(z.total, 2);
});

test("文件缺失（null）显示未知、不进异常", () => {
  need();
  const m = api.depCooldownModel(null);
  assert.equal(m.known, false);
  assert.equal(api.depCooldownLineText(m), "依赖冷却判定未知");
  const z = api.computeExceptionZone(emptyState, [], 0, null);
  assert.equal(z.depCooldown.count, 0);
  assert.equal(z.depCooldown.known, false);
  assert.equal(z.total, 0);
});

test("坏 JSON 显示未知", () => {
  need();
  const m = api.depCooldownParse("{not json");
  assert.equal(m.known, false);
  assert.equal(api.depCooldownLineText(m), "依赖冷却判定未知");
  assert.equal(api.depCooldownParse("").known, false);
});

test("判定时间 JST 格式化（UTC+9，含跨日）", () => {
  need();
  assert.equal(api.depCooldownJst("2026-12-11T05:49:00.000Z"), "2026-12-11 14:49:00 JST");
  assert.equal(api.depCooldownJst("2026-12-11T16:30:00.000Z"), "2026-12-12 01:30:00 JST");
  assert.equal(api.depCooldownJst("not-a-date"), null);
});

test("字段类型异常 / 缺失 / 负数 / 小数按未知", () => {
  need();
  for (const bad of [
    { ...OK, pendingCooldown: "1" },
    { ...OK, adoptable: null },
    { ...OK, exceptionMissingBasis: -1 },
    { ...OK, pendingCooldown: 1.5 },
    { pendingCooldown: 0, adoptable: 0, exceptionMissingBasis: 0 },
    { ...OK, checkedAt: 12345 },
    { ...OK, checkedAt: "garbage" },
    [], "x", 42,
  ]) {
    assert.equal(api.depCooldownModel(bad).known, false, JSON.stringify(bad));
  }
});

test("总览行与取数接线存在（固定文件经 /api/ws/file）", () => {
  need();
  assert.equal(api.DEP_COOLDOWN_PATH, "dep-cooldown-latest.json");
  assert.ok(html.includes('id="ov-dep-cooldown"'), "总览缺 ov-dep-cooldown 行");
  assert.ok(html.includes("'/api/ws/file?path=' + encodeURIComponent(DEP_COOLDOWN_PATH)"),
    "未沿用 /api/ws/file 读固定文件");
  assert.ok(api.EXC_CATS.some(c => c.key === "depCooldown"), "异常区缺依赖冷却类");
});
});

// ---- script section #58: test_console_design_940.mjs live ----
test("test_console_design_940.mjs (script section)", async () => {
// #940 UI 设计语言测试：令牌阶梯 / 组件一致性 / 无廉价效果 / 不动逻辑。
// 用法：node test_console_design_940.mjs [console.html] [基线 console.html]
// 对基线 v124 跑应多项失败（无设计层）。
const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const basePath = process.argv[3] || null;
const html = fs.readFileSync(htmlPath, 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? 'ok - ' : 'FAIL - ') + name); };

const layer = html.match(/#940 控制台 UI 设计语言整体提升[\s\S]*?<\/style>/);
ok('设计层存在', !!layer);
const css = layer ? layer[0] : '';
// 令牌：字体阶梯 / 间距 / 圆角 / 阴影一档
ok('字体阶梯令牌 20/15.5/14/13/12', ['--fs-page:20px','--fs-panel:15.5px','--fs-body:14px','--fs-sub:13px','--fs-note:12px'].every(t => css.includes(t)));
ok('强调色浅底派生档', css.includes('--accent-soft:#e3ebf4') && css.includes('--accent-softer:#eef3f9'));
ok('卡片圆角 14 / 控件 8', css.includes('--radius-card:14px') && /\.btn\{[^}]*border-radius:8px/.test(css));
ok('阴影克制一档', css.includes('--shadow-card:0 1px 2px'));
ok('无渐变/发光充设计感', !/linear-gradient|radial-gradient|text-shadow|filter:\s*drop-shadow/.test(css));
// 排版层级
ok('页标题 20/650', /\.top-bar-title\{font-size:var\(--fs-page\);font-weight:650/.test(css));
ok('面板标题 15.5/650', /\.panel-title\{font-size:var\(--fs-panel\);font-weight:650/.test(css));
ok('KPI 数字 26px tabular', /\.kpi-card__value\{font-size:26px/.test(css));
ok('表格数字 tabular', /table\.data-table\{[^}]*tabular-nums/.test(css));
// 组件一致性与状态
ok('导航选中 accent-soft', /\.nav-item\.is-active\{background:var\(--accent-soft\)/.test(css));
ok('按钮悬停/主按钮/禁用保留', css.includes('.btn:not(:disabled)') && css.includes('.btn--primary{') && html.includes('.btn:disabled'));
ok('chip 选中态', /\.chip\.is-on\{background:var\(--accent\)/.test(css));
ok('输入白底+焦点环', /input\[type="text"\][\s\S]*?background:var\(--surface-1\)/.test(css) && css.includes('box-shadow:0 0 0 3px var(--accent-soft)'));
ok('表格表头带+行悬停、无斑马纹', /table\.data-table th\{[^}]*background:var\(--surface-2\)/.test(css)
   && css.includes('table.data-table tbody tr:hover td')
   && /tr:nth-child\(even\) td\{background:transparent\}/.test(css));
ok('看板列分层+卡片悬停', /\.board-column\{[^}]*background:var\(--surface-2\)/.test(css) && css.includes('.task-card:hover'));
ok('成员卡悬停', css.includes('.member-card:hover'));
ok('抽屉/空状态层级', css.includes('.drawer-head .t{font-size:15.5px') && css.includes('.empty-state__title'));
// 布局与窄屏
ok('面板 padding 20 + 软阴影', /\.panel\{[^}]*padding:20px;box-shadow:var\(--shadow-card\)/.test(css));
ok('移动端外壳恢复（767）', /@media \(max-width:767px\)\{\s*\.side-nav\{width:auto;flex:none/.test(css));
ok('窄屏间距收档', /@media \(max-width:720px\)/.test(css));
// 不动逻辑：与基线比脚本与 id 集合（给基线路径时）
if (basePath) {
  const base = fs.readFileSync(basePath, 'utf8');
  const scripts = s => [...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  const ids = s => new Set([...s.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
  ok('内联脚本与基线逐字一致（未动逻辑）', scripts(html) === scripts(base));
  const a = ids(html), b = ids(base);
  ok('id 集合与基线一致', a.size === b.size && [...a].every(x => b.has(x)));
  const tabs = s => [...s.matchAll(/data-tab="([^"]+)"/g)].map(m => m[1]).sort().join(',');
  ok('标签页集合与基线一致', tabs(html) === tabs(base));
}
console.log(`\n${pass} passed, ${fail} failed (${htmlPath})`);
{ assert.equal((fail ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- script section #59: test_console_diagnosis_snapshots.mjs live ----
test("test_console_diagnosis_snapshots.mjs (script section)", async () => {
/**
 * test_console_diagnosis_snapshots.mjs — #477 成员详情页停滞诊断快照·服务端验收测试。
 * 对临时目录跑真实 server-diagnosis-snapshots.mjs（子进程，真实 HTTP 端口），
 * 中转侧用本地桩 MCP（bus_list_tasks / bus_heartbeat），ghostbus-data.json
 * 用种子数据（worker-01 / worker-02 / worker-03，含任务与消息），
 * fleet-ws 用本地桩（/list?dir=diagnosis 与 /files/diagnosis/<名>，
 * 令牌校验 test-fleet-ws-token），heartbeat-log.json 为空。
 * 覆盖：最近 5 份按时间倒序、字段与数量与桩数据一致、他成员不混入、
 * 无快照为空数组、损坏文件跳过、at 缺失回退文件名时间、列表非 200 返回
 * 空数组、fleet-ws 不可达返回空数组且 200 并记 console.error、旧字段不变、
 * 未知成员 404。
 * 用法：node tests/test_console_diagnosis_snapshots.mjs（在任务目录下跑，
 * 或任意目录跑，服务端文件按相对 tests/ 定位）。不联网、不动现网文件。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.resolve(HERE, "..", "server-diagnosis-snapshots.mjs");
assert.ok(fs.existsSync(SERVER_SRC), `server file missing: ${SERVER_SRC}`);

const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60 * 1000;
const compact = (ms) => new Date(ms).toISOString().replace(/[-:.]/g, "");
const fileName = (ms, taskId) => `diagnosis-${compact(ms)}-${taskId}.json`;
const fallbackAt = (ms) => {
  const ts = compact(ms);
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(9, 11)}:${ts.slice(11, 13)}:${ts.slice(13, 15)}Z`;
};

// 桩 fleet-ws 快照：worker-01 7 份（-10 至 -70 分钟），worker-02 2 份，
// 另有一份最新时间戳的损坏文件（-5 分钟，task 999，内容不是 JSON），
// 一份非诊断文件 notes.txt（应被忽略）。
const snap = (ms, agent, taskId, extra = {}) => ({
  at: iso(ms), agent, taskId, trigger: "task-stuck",
  silentSeconds: 100 + taskId, lastSeen: iso(ms - 5 * MIN), ...extra,
});
const files = new Map(); // 文件名 -> 文本内容
const w01 = [];
for (let i = 1; i <= 7; i++) {
  const ms = NOW - i * 10 * MIN;
  const taskId = 500 + i;
  // 第 3 份（-30 分钟）故意缺 at 字段，验收回退文件名时间。
  const obj = i === 3 ? snap(ms, "worker-01", taskId) : snap(ms, "worker-01", taskId);
  if (i === 3) delete obj.at;
  w01.push({ ms, taskId, obj });
  files.set(fileName(ms, taskId), JSON.stringify(obj));
}
const w02 = [];
for (const [i, taskId] of [15, 25].entries()) {
  const ms = NOW - taskId * MIN;
  const obj = snap(ms, "worker-02", 600 + i);
  w02.push({ ms, taskId: 600 + i, obj });
  files.set(fileName(ms, 600 + i), JSON.stringify(obj));
}
files.set(fileName(NOW - 5 * MIN, 999), "this is not json");
files.set("notes.txt", "not a snapshot");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-diagnosis-snapshots-test-"));
const serverFile = path.join(dir, "server-diagnosis-snapshots.mjs");
fs.copyFileSync(SERVER_SRC, serverFile);
fs.writeFileSync(path.join(dir, "heartbeat-log.json"), "");

const seedTasks = [
  { id: 201, title: "进行中任务", assignee: "worker-01", status: "claimed",
    createdAt: iso(NOW - 3600 * 1000), updatedAt: iso(NOW - 1800 * 1000),
    claimedBy: "worker-01", result: "", comments: [] },
  { id: 202, title: "已完成任务", assignee: "worker-01", status: "done",
    createdAt: iso(NOW - 7200 * 1000), updatedAt: iso(NOW - 3600 * 1000),
    claimedBy: "worker-01", result: "done", comments: [] },
];
const seedMessages = [
  { id: 301, from: "worker-01", to: "chovy", createdAt: iso(NOW - 1800 * 1000), body: "你好" },
];
const dataFile = path.join(dir, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify({
  agents: [
    { name: "worker-01", role: "worker", lastSeenAt: iso(NOW) },
    { name: "worker-02", role: "worker", lastSeenAt: iso(NOW) },
    { name: "worker-03", role: "worker", lastSeenAt: iso(NOW) },
  ],
  tasks: seedTasks, messages: seedMessages, events: [], files: {}, seq: 0,
}, null, 2));
fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");
fs.writeFileSync(path.join(dir, "fleet-ws-token.txt"), "test-fleet-ws-token");

// 桩 MCP：只应答心跳与任务列表；/api/member 本身不调中转。
const mcp = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload = {};
    try { payload = JSON.parse(body || "{}"); } catch {}
    const name = payload?.params?.name;
    let result = {};
    if (name === "bus_list_tasks") result = { tasks: seedTasks };
    else if (name === "bus_heartbeat") result = { ok: true };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1,
      result: { content: [{ type: "text", text: JSON.stringify(result) }] } }));
  });
});
await new Promise((r) => mcp.listen(0, "127.0.0.1", r));
const mcpPort = mcp.address().port;

// 桩 fleet-ws：/list?dir=diagnosis 列出文件，/files/diagnosis/<名> 读原文。
// mode 可切 "ok" / "list500"（列表非 200），测试不可达时直接关掉本服务。
let mode = "ok";
const fleetWs = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.headers["x-fleet-token"] !== "test-fleet-ws-token") {
    res.writeHead(401); return res.end("unauthorized");
  }
  if (u.pathname === "/list" && u.searchParams.get("dir") === "diagnosis") {
    if (mode === "list500") { res.writeHead(500); return res.end("boom"); }
    const list = [...files.keys()].map((name) => ({ name, type: "file", size: files.get(name).length }));
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(list));
  }
  if (u.pathname.startsWith("/files/diagnosis/")) {
    const name = decodeURIComponent(u.pathname.slice("/files/diagnosis/".length));
    if (!files.has(name)) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(files.get(name));
  }
  res.writeHead(404); return res.end("not found");
});
await new Promise((r) => fleetWs.listen(0, "127.0.0.1", r));
const fleetWsPort = fleetWs.address().port;

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const port = await freePort();
const child = spawn(process.execPath, [serverFile], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: String(port),
    GHOSTBUS_DATA: dataFile,
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${mcpPort}/mcp`,
    RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
    FLEET_WS_ROOT: dir,
    FLEET_WS_URL: `http://127.0.0.1:${fleetWsPort}`,
    FLEET_WS_TOKEN_FILE: path.join(dir, "fleet-ws-token.txt") },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", (c) => { serverLog += c; });
child.stderr.on("data", (c) => { serverLog += c; });

const base = `http://127.0.0.1:${port}`;
async function getMember(name) {
  const res = await fetch(`${base}/api/member?name=${encodeURIComponent(name)}`);
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
async function waitReady() {
  const deadline = Date.now() + 10000;
  for (;;) {
    try { const r = await getMember("__nobody__"); if (r.status === 404) return; }
    catch {}
    if (Date.now() > deadline) throw new Error(`server did not start in 10s; log: ${serverLog}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

let n = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("最近 5 份按时间倒序：worker-01 只取最新 5 份", async () => {
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.equal(r.json.snapshots.length, 5);
  assert.deepEqual(r.json.snapshots.map((s) => s.taskId), [501, 502, 503, 504, 505]);
  const ats = r.json.snapshots.map((s) => Date.parse(s.at));
  assert.deepEqual(ats, [...ats].sort((a, b) => b - a));
});

test("字段与数量与桩数据一致：每份 {at, taskId, trigger, silentSeconds, lastSeen, file}", async () => {
  const r = await getMember("worker-01");
  const first = r.json.snapshots[0];
  assert.deepEqual(first, {
    at: iso(NOW - 10 * MIN), taskId: 501, trigger: "task-stuck",
    silentSeconds: 601, lastSeen: iso(NOW - 15 * MIN),
    file: `diagnosis/${fileName(NOW - 10 * MIN, 501)}`,
  });
  for (const s of r.json.snapshots) {
    assert.deepEqual(Object.keys(s).sort(),
      ["at", "file", "lastSeen", "silentSeconds", "taskId", "trigger"]);
  }
});

test("他成员不混入：worker-02 只返回自己的 2 份", async () => {
  const r = await getMember("worker-02");
  assert.equal(r.status, 200);
  assert.equal(r.json.snapshots.length, 2);
  assert.deepEqual(r.json.snapshots.map((s) => s.taskId), [600, 601]);
  assert.ok(r.json.snapshots.every((s) => s.file.startsWith("diagnosis/diagnosis-")));
});

test("无快照为空数组：worker-03 无快照不报错", async () => {
  const r = await getMember("worker-03");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.snapshots, []);
  assert.equal(r.json.tasks.active.length, 0);
});

test("损坏文件跳过：最新时间戳的损坏文件不在结果里，仍取满 5 份", async () => {
  const r = await getMember("worker-01");
  assert.ok(!r.json.snapshots.some((s) => s.taskId === 999));
  assert.equal(r.json.snapshots.length, 5);
});

test("at 缺失回退文件名时间：第 3 份 at 为文件名时间戳转回的 ISO", async () => {
  const r = await getMember("worker-01");
  const third = r.json.snapshots.find((s) => s.taskId === 503);
  assert.equal(third.at, fallbackAt(NOW - 30 * MIN));
  assert.equal(third.trigger, "task-stuck");
  assert.equal(third.silentSeconds, 603);
});

test("列表非 200 返回空数组且 200：其余字段不受影响", async () => {
  mode = "list500";
  try {
    const r = await getMember("worker-01");
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.snapshots, []);
    assert.equal(r.json.tasks.active.length, 1);
    assert.equal(r.json.member.name, "worker-01");
  } finally { mode = "ok"; }
});

test("旧字段不变：除 snapshots 外响应与无快照时完全相同", async () => {
  const withSnaps = await getMember("worker-01");
  const { snapshots, ...restWith } = withSnaps.json;
  const noSnaps = await getMember("worker-03");
  const { snapshots: _s, ...restWithout } = noSnaps.json;
  // worker-01 与 worker-03 的成员名/任务不同，只比与快照无关的共性字段。
  assert.equal(withSnaps.json.uptime24h, null);
  assert.deepEqual(withSnaps.json.heartbeatTimeline, []);
  assert.deepEqual(withSnaps.json.gaps, []);
  assert.equal(withSnaps.json.usage.week_pct, null);
  assert.equal(withSnaps.json.browser.pilot, false);
  assert.equal(restWith.member.name, "worker-01");
  assert.equal(restWith.tasks.active[0].id, 201);
  assert.equal(restWith.tasks.done[0].id, 202);
  assert.equal(restWith.messages.length, 1);
});

test("未知成员 404", async () => {
  const r = await getMember("ghost");
  assert.equal(r.status, 404);
});

test("fleet-ws 不可达返回空数组且 200，并记 console.error", async () => {
  await new Promise((r) => fleetWs.close(r));
  const before = serverLog.length;
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.snapshots, []);
  assert.equal(r.json.tasks.active.length, 1);
  assert.equal(r.json.member.name, "worker-01");
  assert.ok(serverLog.slice(before).includes("diagnosis snapshots failed:"),
    `expected console.error in server log, got: ${serverLog.slice(before)}`);
});

await waitReady();
let failed = 0;
for (const [name, fn] of tests) {
  n++;
  try { await fn(); console.log(`ok ${n} - ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${n} - ${name}: ${e.message}`); }
}
child.kill();
mcp.close();
try { fleetWs.close(); } catch {}
console.log(`${tests.length - failed}/${tests.length} passed`);
{ assert.equal((failed ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- framework section #60: test_console_diagnosis_snapshots_ui.mjs live ----
describe("test_console_diagnosis_snapshots_ui.mjs", async () => {
/**
 * test_console_diagnosis_snapshots_ui.mjs — #478 详情页“停滞诊断快照”区桩测试。
 *
 * 用 node:vm 跑 console-diagnosis-snapshots.html 里真实的 <script>（从文件现取），
 * document/window/localStorage/fetch 全部用桩代替；只测新增的 diagnosisSnapshotsHtml(d)，
 * 不碰服务端（服务端未上线时也可用同一份桩数据开发）。
 *
 * 桩数据夹具 SNAPSHOTS：3 份快照（字段形状与 #477 约定一致：
 * {at, taskId, trigger, silentSeconds, lastSeen, file}）。
 *
 * 断言（共 10 项）：
 *  1. 有快照时渲染标题与 3 行； 2. 每行显示时间； 3. 显示任务号；
 *  4. 显示触发原因； 5. 显示静默秒数； 6. 显示最后心跳；
 *  7. 每行下载链接 href 为 /api/ws/file?path=<file 字段值>；
 *  8. snapshots 缺失与空数组都显示空态“暂无诊断快照”；
 *  9. 超过 10 份只列 10 份并提示余数； 10. file 缺失的行没有下载链接。
 * 用法：node --test tests/test_console_diagnosis_snapshots_ui.mjs；全过 exit 0。
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(__dirname, "..", "console-diagnosis-snapshots.html"), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
assert.ok(script.includes("function diagnosisSnapshotsHtml"), "改后界面缺少 diagnosisSnapshotsHtml");

// ---- 桩数据夹具：与 #477 同一份服务端字段约定 ----
const T0 = Date.now();
const iso = (msAgo) => new Date(T0 - msAgo).toISOString();
const SNAPSHOTS = [
  { at: iso(3600000), taskId: 477, trigger: "silent-10m", silentSeconds: 3600, lastSeen: iso(3660000), file: "diagnosis/worker-02-477.json" },
  { at: iso(7200000), taskId: 470, trigger: "silent-10m", silentSeconds: 900, lastSeen: iso(7209000), file: "diagnosis/worker-02-470.json" },
  { at: iso(86400000), taskId: 465, trigger: "no-heartbeat", silentSeconds: 5400, lastSeen: iso(86454000), file: "diagnosis/worker-02-465.json" },
];
const memberWithSnaps = { member: { name: "worker-02" }, snapshots: SNAPSHOTS };

// ---- 最小 DOM / fetch 桩（只够脚本顶层加载与被测函数运行） ----
class El {
  constructor(id) {
    this.id = id; this.innerHTML = ""; this.textContent = ""; this.value = "";
    this.style = {}; this.dataset = {}; this.clientWidth = 600;
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    this._handlers = {};
  }
  addEventListener(type, fn) { (this._handlers[type] = this._handlers[type] || []).push(fn); }
  querySelectorAll() { return []; }
  querySelector() { return null; }
  getContext() { return new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 0 }) : () => {}), set: () => true }); }
}
const els = {};
const documentStub = {
  body: new El("body"),
  getElementById: (id) => (els[id] = els[id] || new El(id)),
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener: () => {},
};
async function fetchStub() {
  return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
}
const store = new Map();
const sandbox = {
  console, document: documentStub,
  window: { devicePixelRatio: 1, scrollTo() {}, addEventListener: () => {} },
  localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
  fetch: fetchStub,
  alert: () => {}, prompt: () => "",
  MutationObserver: class { constructor() {} observe() {} disconnect() {} },
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  // 定时器在桩里不真实调度：脚本顶层 setInterval(refresh, 10000) 否则会拖住进程不退出
  URLSearchParams, URL, JSON, Date, Math, Promise,
};
vm.createContext(sandbox);
vm.runInContext(script, sandbox);
const render = (d) => vm.runInContext(`diagnosisSnapshotsHtml(${JSON.stringify(d)})`, sandbox);

test("有快照：渲染标题与 3 行", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("停滞诊断快照"), "缺少区标题");
  assert.equal((out.match(/diag-snap-row"/g) || []).length, 3, "应恰好 3 行");
  assert.ok(!out.includes("暂无诊断快照"), "有快照时不应出现空态");
});

test("每行显示时间", () => {
  const out = render(memberWithSnaps);
  // jst() 用 Asia/Tokyo 输出本地时间：期望日期按夹具第一份的 at 实时算，不写死日期
  //（写死 2026/12/4 之类会随日历过期而误红，与“测试把现网数值写死”同类教训）
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(SNAPSHOTS[0].at));
  const get = (t) => parts.find((p) => p.type === t).value;
  const ymd = `${get("year")}/${get("month")}/${get("day")}`;
  assert.ok(out.includes(ymd), `时间未按 JST 渲染，应含 ${ymd}`);
});

test("显示任务号", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("#477") && out.includes("#470") && out.includes("#465"), "任务号缺失");
});

test("显示触发原因", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("silent-10m") && out.includes("no-heartbeat"), "触发原因缺失");
});

test("显示静默秒数", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("3600 秒") && out.includes("900 秒") && out.includes("5400 秒"), "静默秒数未按原值秒数显示");
});

test("显示最后心跳", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("最后心跳"), "缺少最后心跳标签");
  assert.equal((out.match(/最后心跳/g) || []).length, 3, "每行都应有最后心跳");
});

test("每行下载链接指向 file 字段值", () => {
  const out = render(memberWithSnaps);
  for (const s of SNAPSHOTS) {
    const href = `/api/ws/file?path=${encodeURIComponent(s.file)}`;
    assert.ok(out.includes(`href="${href}"`), `缺少下载链接 ${href}`);
  }
  assert.equal((out.match(/>下载<\/a>/g) || []).length, 3, "应恰好 3 个下载链接");
});

test("空态：snapshots 缺失与空数组都显示“暂无诊断快照”", () => {
  assert.ok(render({ member: { name: "worker-02" } }).includes("暂无诊断快照"), "字段缺失时无空态");
  assert.ok(render({ member: { name: "worker-02" }, snapshots: [] }).includes("暂无诊断快照"), "空数组时无空态");
  assert.ok(render({ member: { name: "worker-02" }, snapshots: null }).includes("暂无诊断快照"), "null 时无空态");
});

test("超过 10 份只列 10 份并提示余数", () => {
  const many = Array.from({ length: 12 }, (_, i) => ({
    at: iso(60000 * (i + 1)), taskId: 400 + i, trigger: "silent-10m",
    silentSeconds: 600, lastSeen: iso(60000 * (i + 1)), file: `diagnosis/s-${i}.json`,
  }));
  const out = render({ snapshots: many });
  assert.equal((out.match(/diag-snap-row"/g) || []).length, 10, "应只列 10 份");
  assert.ok(out.includes("另有 2 份快照未列出"), "缺少余数提示");
});

test("file 缺失的行没有下载链接", () => {
  const out = render({ snapshots: [{ at: iso(1000), taskId: 1, trigger: "silent-10m", silentSeconds: 60, lastSeen: iso(2000) }] });
  assert.ok(!out.includes("/api/ws/file?path="), "无 file 时不应出现下载链接");
  assert.ok(out.includes("#1") && out.includes("60 秒"), "无 file 的行仍应显示其余字段");
});
});

// ---- script section #61: test_console_diagnosis_ui.mjs RETIRED hist=console-v23.html ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_diagnosis_ui.mjs (script section)", async () => {
// 任务 #342 桩测试：诊断快照查看界面（控制台新标签页）。
// 运行：node tests/test_console_diagnosis_ui.mjs（在 work-342 目录下）
// 不起服务端、不联网：读 console-diagnosis-ui.html，抽出内联 <script>，
// 取其中的纯渲染函数 diagListHtml / diagSnapshotHtml（只依赖 esc/jst/ago/secs）
// 在沙箱里跑桩数据断言；另做结构、接线、语法与 diff 范围检查。
// 覆盖（10 项）：
//   标签页与面板存在且不在总览页内；列表渲染两条快照（时间/成员/原任务号/
//   trigger/新任务号）；行带 data-file 文件名；抽屉九项字段齐全
//   （20 条最近事件与 10 条心跳采样全量渲染）；附加字段 to/newTaskId/reason；
//   空列表空态；取数接线（GET /api/diagnosis 与 /api/ws/file?path=diagnosis/）；
//   内联 JS node --check 通过；与 v23 的 diff 只动诊断快照相关处；HTML 转义。
let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const UI_FILE = path.join(WORK, 'console-diagnosis-ui.html');
const V23_FILE = path.join(WORK, 'console-v23.html');

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// ---------- 读基线与新界面 ----------
const html = fs.readFileSync(UI_FILE, 'utf8');
const v23 = fs.readFileSync(V23_FILE, 'utf8');
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
check('内联 script 块可抽出', Boolean(scriptMatch));
const script = scriptMatch ? scriptMatch[1] : '';

// ---------- 抽纯函数进沙箱 ----------
function extractConst(src, name) {
  // esc/jst/ago/secs 均为单行 const（含分号的字符串字面量），按整行抽取
  const line = src.split('\n').find((l) => l.startsWith(`const ${name} = `));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ['esc', 'jst', 'ago', 'secs'].map((n) => extractConst(script, n));
const fns = ['diagListHtml', 'diagSnapshotHtml'].map((n) => extractFn(script, n));
check('纯渲染函数可抽出（esc/jst/ago/secs/diagListHtml/diagSnapshotHtml）',
  parts.every(Boolean) && fns.every(Boolean));
const sandbox = new Function([...parts, ...fns,
  'return { diagListHtml, diagSnapshotHtml };'].join('\n'))();
const { diagListHtml, diagSnapshotHtml } = sandbox;

// ---------- 桩数据：两条快照与空列表 ----------
const isoAgo = (ms) => new Date(Date.now() - ms).toISOString();
const snap1 = {
  at: isoAgo(5 * 60 * 1000), agent: 'worker-01', taskId: 261, trigger: 'member-silent',
  silentSeconds: 3720, lastSeen: isoAgo(3720 * 1000),
  recentEvents: Array.from({ length: 20 }, (_, i) => ({
    seq: 1000 + i, at: isoAgo((20 - i) * 60 * 1000), actor: 'worker-01',
    type: 'task.claimed', summary: '事件摘要' + (i + 1),
  })),
  heartbeatTail: Array.from({ length: 10 }, (_, i) => ({
    at: isoAgo((10 - i) * 240 * 1000), name: 'worker-01', lastSeenAt: isoAgo(3720 * 1000),
  })),
  openTasks: [
    { id: 261, title: '原任务标题', claimedAt: isoAgo(3600 * 1000) },
    { id: 259, title: '另一未完成任务', claimedAt: null },
  ],
  to: 'worker-02', newTaskId: 263, reason: '静默超 30 分钟，自动改派',
};
const snap2 = {
  at: isoAgo(2 * 60 * 60 * 1000), agent: 'worker-02', taskId: 250, trigger: 'task-stuck',
  silentSeconds: 180, lastSeen: isoAgo(180 * 1000),
  recentEvents: [
    { seq: 900, at: isoAgo(10 * 60 * 1000), actor: 'worker-02', type: 'task.claimed', summary: '领取任务' },
    { seq: 901, at: isoAgo(9 * 60 * 1000), actor: 'worker-02', type: 'task.progress', summary: '进度上报' },
    { seq: 902, at: isoAgo(8 * 60 * 1000), actor: 'worker-02', type: 'task.stuck', summary: '任务停滞' },
  ],
  heartbeatTail: [
    { at: isoAgo(4 * 60 * 1000), name: 'worker-02', lastSeenAt: isoAgo(180 * 1000) },
    { at: isoAgo(8 * 60 * 1000), name: 'worker-02', lastSeenAt: isoAgo(180 * 1000) },
  ],
  openTasks: [{ id: 250, title: '停滞任务', claimedAt: isoAgo(3 * 60 * 60 * 1000) }],
  to: 'worker-01', newTaskId: 251, reason: '含 <b>加粗</b> 与 <img src=x onerror=alert(1)> 的原因',
};
const list2 = [
  { file: 'diagnosis-20261201T120000Z-261.json', at: snap1.at, agent: 'worker-01', taskId: 261, trigger: 'member-silent', newTaskId: 263 },
  { file: 'diagnosis-20261201T100000Z-250.json', at: snap2.at, agent: 'worker-02', taskId: 250, trigger: 'task-stuck', newTaskId: 251 },
];

// ---------- 1. 标签页与面板存在，且不在总览页内 ----------
const tabOk = /<button class="tab" data-tab="diagnosis">诊断快照<\/button>/.test(html);
const paneStart = html.indexOf('<div class="pane" data-pane="diagnosis">');
const overviewStart = html.indexOf('<div class="pane on" data-pane="overview">');
const overviewEnd = html.indexOf('<div class="pane" data-pane="alerts">');
check('诊断快照标签页与面板存在，且面板不在总览页内',
  tabOk && paneStart > 0 && paneStart > overviewStart && paneStart > overviewEnd,
  tabOk ? '' : 'tab 按钮缺失');

// ---------- 2. 列表渲染两条快照 ----------
const listHtml = diagListHtml(list2);
check('列表渲染两条快照：时间/成员/原任务号/trigger/新任务号齐全',
  listHtml.includes('worker-01') && listHtml.includes('worker-02')
  && listHtml.includes('#261') && listHtml.includes('#250')
  && listHtml.includes('member-silent') && listHtml.includes('task-stuck')
  && listHtml.includes('#263') && listHtml.includes('#251')
  && listHtml.includes('2026'), listHtml.slice(0, 200));

// ---------- 3. 行带 data-file 文件名 ----------
check('列表行带 data-file 文件名（点行可开抽屉）',
  listHtml.includes('data-file="diagnosis-20261201T120000Z-261.json"')
  && listHtml.includes('data-file="diagnosis-20261201T100000Z-250.json"')
  && script.includes("querySelectorAll('.diag-row')")
  && script.includes('openDiagnosisSnapshot(el.dataset.file)'));

// ---------- 4. 抽屉九项字段 ----------
const drawer1 = diagSnapshotHtml(snap1);
const nineOk = drawer1.includes('worker-01') && drawer1.includes('#261')
  && drawer1.includes('member-silent') && drawer1.includes('62 分 0 秒')
  && drawer1.includes('最近事件（20 条）') && drawer1.includes('事件摘要1')
  && drawer1.includes('事件摘要20') && drawer1.includes('心跳采样（10 条）')
  && drawer1.includes('未完成任务（2 个）') && drawer1.includes('#259')
  && drawer1.includes('另一未完成任务');
check('抽屉九项字段齐全（at/agent/taskId/trigger/静默时长/最后出现/20条事件/10条心跳/未完成任务）',
  nineOk, drawer1.slice(0, 300));
const drawer2 = diagSnapshotHtml(snap2);
check('抽屉渲染第二条快照：3 条事件与 2 条心跳全量显示',
  drawer2.includes('最近事件（3 条）') && drawer2.includes('任务停滞')
  && drawer2.includes('心跳采样（2 条）') && drawer2.includes('#250'));

// ---------- 5. 附加字段 to/newTaskId/reason ----------
check('抽屉附加字段 to/newTaskId/reason 显示',
  drawer1.includes('worker-02') && drawer1.includes('#263')
  && drawer1.includes('静默超 30 分钟，自动改派'));

// ---------- 6. 空态 ----------
const emptyHtml = diagListHtml([]);
check('空列表显示空态，不渲染表格', emptyHtml.includes('暂无诊断快照') && !emptyHtml.includes('<table>'));

// ---------- 7. 取数接线 ----------
check('取数接线：GET /api/diagnosis 取列表，抽屉经 /api/ws/file?path=diagnosis/<文件> 取全文',
  script.includes("fetch('/api/diagnosis')")
  && script.includes("'/api/ws/file?path=' + encodeURIComponent('diagnosis/' + file)")
  && script.includes('JSON.parse(await r.text())')
  && script.includes('Array.isArray(d.snapshots)'));

// ---------- 8. 内联 JS 语法 ----------
const tmpJs = path.join(HERE, '.inline-check.diagnosis-ui.tmp.js');
fs.writeFileSync(tmpJs, script);
const chk = spawnSync('node', ['--check', tmpJs], { encoding: 'utf8' });
fs.unlinkSync(tmpJs);
check('内联 JS node --check 通过', chk.status === 0, chk.stderr || '');

// ---------- 9. 与 v23 diff 只动诊断快照相关处 ----------
// 可逆检查：从新 HTML 里去掉 5 处诊断插入（tab 按钮、面板、JS 块、
// 刷新调用、启动调用），应与 v23 逐字节一致。
let stripped = html;
stripped = stripped.replace('  <button class="tab" data-tab="diagnosis">诊断快照</button>\n', '');
const paneOpen = stripped.indexOf('  <div class="pane" data-pane="diagnosis">');
const paneClose = stripped.indexOf('  <div class="pane" data-pane="member">', paneOpen);
stripped = paneOpen >= 0 && paneClose > paneOpen
  ? stripped.slice(0, paneOpen) + stripped.slice(paneClose) : 'PANE-NOT-FOUND';
const jsOpen = stripped.indexOf('/* ---------- diagnosis snapshots (#342) ---------- */');
const jsClose = stripped.indexOf('/* ---------- templates ---------- */', jsOpen);
stripped = jsOpen >= 0 && jsClose > jsOpen
  ? stripped.slice(0, jsOpen) + stripped.slice(jsClose) : 'JS-NOT-FOUND';
stripped = stripped.replace(
  'loadAuditLog(); loadDiagnosis(); if (detailMember)',
  'loadAuditLog(); if (detailMember)');
stripped = stripped.replace(
  'loadSilences(); loadAuditLog(); loadDiagnosis();',
  'loadSilences(); loadAuditLog();');
check('与 v23 diff 只动诊断快照相关处：去掉 5 处诊断插入后与 v23 逐字节一致',
  stripped === v23, stripped === v23 ? '' : `还原后长度 ${stripped.length}，v23 长度 ${v23.length}`);

// ---------- 10. HTML 转义 ----------
check('HTML 转义：原因里的标签原文输出，不执行',
  !drawer2.includes('<b>加粗</b>') && !drawer2.includes('<img src=x')
  && drawer2.includes('&lt;b&gt;加粗&lt;/b&gt;'));

console.log(`\n${pass} passed, ${fail} failed, ${rejections} unhandled rejections`);
process.exitCode = fail || rejections ? 1 : 0;
});

// ---- framework section #62: test_console_dispatch_pause.mjs RETIRED hist=console-v27-base.html,console-v27-pause.html,console-v27.html,console-v27.html（#362,server-v27-base.mjs,server-v27-pause.mjs ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_dispatch_pause.mjs", async () => {
// test_console_dispatch_pause.mjs — 任务 #363 成员暂停派活开关桩测试。
// 两部分：A) 纯函数桩测试——读 console-v27.html 抽出内联 <script> 里的
// isDispatchPausedMember / memberOptionLabel / reassignTargetLabel /
// tplDefaultMember 等纯函数，在沙箱里跑桩数据断言；另做结构、接线、
// 语法与 diff 范围检查。B) 真实服务端测试——假中转（fake bus MCP）加
// 临时目录跑真实 server-v27.mjs，发真实 HTTP 请求断言：停派设置/取消
// 持久化、/api/state 与 /api/member 带 dispatchPaused、模板派发与手动
// 改派对停派成员回 409 且不建任务、自动改派候选排除停派成员。
// 运行：node --test tests/test_console_dispatch_pause.mjs（在 task-363 目录下）
// （仓库根目录的 server-v27-pause.mjs / console-v27-pause.html 是 #363 交付，
// server-v27-base.mjs / console-v27-base.html 是 #363 基线；不碰任何令牌，不联网，不动现网文件）。
// 注：仓库根已有的 server-v27.mjs / console-v27.html 是 #362 版（头像修复），不是 #363 交付，
// 故 #363 交付与基线另存为 -pause / -base 文件，测试按下述四处取值（总管 2026-12-02 修）。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, "..");
const UI_FILE = path.join(WORK, "console-v27-pause.html"); // #363 交付（中转共享区取回，143806 字节，sha256 2d8cadac…）
const BASE_FILE = path.join(WORK, "console-v27-base.html"); // #363 基线 = 仓库 console-v27.html（#362 版，sha256 1a15b454…）
const SERVER_FILE = path.join(WORK, "server-v27-pause.mjs"); // #363 交付（142923 字节，sha256 ea37b219…）
const SERVER_BASE_FILE = path.join(WORK, "server-v27-base.mjs"); // #363 基线 = 仓库 server-v27.mjs（#362 版，sha256 6592e964…）

const html = fs.readFileSync(UI_FILE, "utf8");
const baseHtml = fs.readFileSync(BASE_FILE, "utf8");
const serverSrc = fs.readFileSync(SERVER_FILE, "utf8");
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
assert.ok(scriptMatch, "内联 script 块可抽出");
const script = scriptMatch[1];

// ---------- A. 抽纯函数进沙箱 ----------
function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith("const " + name + " = "));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf("function " + name + "(");
  if (start < 0) return null;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const constParts = ["TPL_MEMBERS", "LIVENESS_SILENT_MS"].map((n) => extractConst(script, n));
const fnParts = ["isDispatchPausedMember", "isSilentMember", "memberOptionLabel",
  "reassignTargetLabel", "tplMemberPosition", "tplVisibleMembers", "tplDefaultMember"]
  .map((n) => extractFn(script, n));
assert.ok(constParts.every(Boolean) && fnParts.every(Boolean),
  "纯函数可抽出（isDispatchPausedMember/isSilentMember/memberOptionLabel/reassignTargetLabel/tplMemberPosition/tplVisibleMembers/tplDefaultMember）");
const sandbox = new Function([
  "let state = null;",
  "let tplProfiles = null;",
  "let tplFilter = {};",
  'let profilePositions = ["财务", "技术", "管理", "秘书", "宣发"];',
  ...constParts, ...fnParts,
  "return { isDispatchPausedMember, isSilentMember, memberOptionLabel, reassignTargetLabel, tplMemberPosition, tplVisibleMembers, tplDefaultMember, setState(v){ state = v; }, setProfiles(p){ tplProfiles = p; } };",
].join("\n"))();

const NOW = new Date().toISOString();
const SILENT_AGO = new Date(Date.now() - 45 * 60 * 1000).toISOString();
function agentsState(pausedNames) {
  return { agents: [
    { name: "worker-01", lastSeenAt: NOW, dispatchPaused: pausedNames.includes("worker-01") },
    { name: "worker-02", lastSeenAt: NOW, dispatchPaused: pausedNames.includes("worker-02") },
    { name: "worker-03", lastSeenAt: SILENT_AGO, dispatchPaused: pausedNames.includes("worker-03") },
  ] };
}

// ---------- A1. 停派判断 ----------
test("A1 停派判断：读 state.agents 的 dispatchPaused，缺失/未知成员按未停派", () => {
  sandbox.setState(agentsState(["worker-02"]));
  assert.equal(sandbox.isDispatchPausedMember("worker-02"), true);
  assert.equal(sandbox.isDispatchPausedMember("worker-01"), false);
  assert.equal(sandbox.isDispatchPausedMember("nobody"), false);
  sandbox.setState(null);
  assert.equal(sandbox.isDispatchPausedMember("worker-02"), false);
  sandbox.setState({ agents: [{ name: "worker-01" }] }); // 老数据无该字段
  assert.equal(sandbox.isDispatchPausedMember("worker-01"), false);
});

// ---------- A2. 派发下拉标注 ----------
test("A2 派发下拉标注：停派成员注「停派中」，静默成员注「离线」，在岗成员无后缀", () => {
  sandbox.setState(agentsState(["worker-02"]));
  assert.equal(sandbox.memberOptionLabel("worker-02"), "worker-02（停派中）");
  assert.equal(sandbox.memberOptionLabel("worker-01"), "worker-01");
  assert.equal(sandbox.memberOptionLabel("worker-03"), "worker-03（离线）");
  sandbox.setState({ agents: [
    { name: "worker-02", lastSeenAt: SILENT_AGO, dispatchPaused: true },
  ] });
  assert.equal(sandbox.memberOptionLabel("worker-02"), "worker-02（停派中）"); // 停派优先于离线
});

// ---------- A3. 改派下拉标注 ----------
test("A3 改派下拉标注：停派成员注「停派中」，其余只显示名字", () => {
  sandbox.setState(agentsState(["worker-02"]));
  assert.equal(sandbox.reassignTargetLabel("worker-02"), "worker-02（停派中）");
  assert.equal(sandbox.reassignTargetLabel("worker-01"), "worker-01");
});

// ---------- A4. 默认派发目标跳过停派成员 ----------
test("A4 默认派发目标：无职位模板默认首位未停派成员，全停派返回 null", () => {
  sandbox.setState(agentsState(["worker-02"]));
  sandbox.setProfiles(null);
  assert.equal(sandbox.tplDefaultMember(null, ["worker-01", "worker-02"]), "worker-01");
  assert.equal(sandbox.tplDefaultMember({ position: "" }, ["worker-02", "worker-01"]), "worker-01");
  sandbox.setState(agentsState(["worker-01", "worker-02"]));
  assert.equal(sandbox.tplDefaultMember(null, ["worker-01", "worker-02"]), null);
});
test("A4b 默认派发目标：带职位模板优先该职位未停派成员，该职位全停派返回 null", () => {
  sandbox.setState(agentsState(["worker-02"]));
  sandbox.setProfiles([
    { name: "worker-01", position: "技术" },
    { name: "worker-02", position: "技术" },
  ]);
  assert.equal(
    sandbox.tplDefaultMember({ position: "技术" }, ["worker-01", "worker-02"]), "worker-01");
  sandbox.setState(agentsState(["worker-01", "worker-02"]));
  assert.equal(
    sandbox.tplDefaultMember({ position: "技术" }, ["worker-01", "worker-02"]), null);
  // 全员里没有该职位成员时同样返回 null（原有行为不变）
  sandbox.setState(agentsState([]));
  sandbox.setProfiles([{ name: "worker-01", position: "财务" }]);
  assert.equal(
    sandbox.tplDefaultMember({ position: "技术" }, ["worker-01"]), null);
});

// ---------- A5. 结构与接线 ----------
test("A5 总览卡片：停派成员加 amber「停派中」标记，成员照常显示不隐藏", () => {
  assert.ok(script.includes("const pauseTag = a.dispatchPaused ? '<span class=\"pill amber\">停派中</span>' : '';"),
    "renderAgents 有 pauseTag");
  assert.ok(script.includes("${posTag}${pauseTag}<br>"), "pauseTag 接在职位徽标后");
  assert.ok(!script.includes("filter((a) => !a.dispatchPaused)"), "总览不过滤停派成员");
});
test("A5b 详情页开关：页头有停派标记与暂停/恢复按钮，点按钮调开关接口", () => {
  assert.ok(script.includes("${m.dispatchPaused ? ' <span class=\"pill amber\">停派中</span>' : ''}"),
    "详情页头有停派标记");
  assert.ok(script.includes('<button class="pbtn" id="dp-toggle">'), "详情页有开关按钮");
  assert.ok(script.includes("${m.dispatchPaused ? '恢复派活' : '暂停派活'}"), "按钮文案随状态切换");
  assert.ok(script.includes("fetch('/api/member/dispatch-pause'"), "开关调 POST /api/member/dispatch-pause");
  assert.ok(script.includes("body: JSON.stringify({ name, paused, by: 'console' })"), "开关入参含 name/paused");
  assert.ok(script.includes("dpBtn.onclick = () => toggleDispatchPause(m.name || detailMember, !m.dispatchPaused);"),
    "开关按钮翻转当前状态");
});
test("A5c 派发界面置灰：模板与改派下拉的停派选项带 disabled，陈旧选择提交前拦截", () => {
  const disabled = "isDispatchPausedMember(m) ? ' disabled' : ''";
  assert.ok(script.includes(disabled), "模板下拉停派选项 disabled");
  assert.ok(script.includes("isDispatchPausedMember(n) ? ' disabled' : ''"), "改派下拉停派选项 disabled");
  assert.ok(script.includes("if (sel && isDispatchPausedMember(sel)) { sel = ''; delete tplMember[t.id]; }"),
    "已选成员停派后清除选择");
  assert.ok(script.includes("if (isDispatchPausedMember(member)) { setMsg('该成员已暂停派活，无法派发'); return; }"),
    "模板派发提交前拦截停派成员");
  assert.ok(script.includes("if (isDispatchPausedMember(target)) { msg.textContent = '该成员已暂停派活，无法改派。'; return; }"),
    "手动改派提交前拦截停派成员");
});

// ---------- A6. 语法 ----------
test("A6 内联 JS 与服务端 JS 语法通过", () => {
  const tmpJs = path.join(HERE, ".inline-check.dispatch-pause.tmp.js");
  fs.writeFileSync(tmpJs, script);
  try {
    const chk = spawnSync("node", ["--check", tmpJs], { encoding: "utf8" });
    assert.equal(chk.status, 0, chk.stderr || "");
  } finally { fs.unlinkSync(tmpJs); }
  const chkSrv = spawnSync("node", ["--check", SERVER_FILE], { encoding: "utf8" });
  assert.equal(chkSrv.status, 0, chkSrv.stderr || "");
});

// ---------- A7. diff 范围：每处新增 hunk 都与停派开关相关 ----------
test("A7 diff 范围：服务端与界面相对基线的新增 hunk 全部含停派开关关键字", () => {
  const kw = /#363|dispatchPaused|dispatch-pause|停派中|member-dispatch-paused|dp-toggle|isDispatchPaused|toggleDispatchPause|reassignTargetLabel|pauseTag|paused/;
  for (const [file, base] of [[UI_FILE, BASE_FILE], [SERVER_FILE, SERVER_BASE_FILE]]) {
    const d = spawnSync("diff", ["-U0", base, file], { encoding: "utf8" });
    assert.ok(d.status === 0 || d.status === 1, "diff 可执行：" + file);
    const hunks = d.stdout.split(/^@@.*$/m).slice(1);
    assert.ok(hunks.length > 0, "相对基线有改动：" + file);
    for (const h of hunks) {
      const added = h.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
      assert.ok(added.length > 0, "hunk 有新增行：" + file);
      assert.ok(added.some((l) => kw.test(l)),
        "新增 hunk 含停派开关关键字：" + file + " —— " + added.slice(0, 3).join(" / "));
    }
  }
});

// ---------- B. 真实服务端 ----------
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const CREATED_AGO = new Date(Date.now() - 20 * 60 * 1000).toISOString();
const DATA = {
  seq: 12,
  agents: [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: SILENT_AGO },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
  ],
  tasks: [
    { id: 11, title: "待改派任务", body: "改派正文", assignee: "worker-01", claimedBy: null,
      status: "queued", createdAt: "2026-11-30T09:00:00.000Z", updatedAt: "2026-11-30T09:00:00.000Z" },
    { id: 12, title: "另一待改派任务", body: "另一正文", assignee: "worker-02", claimedBy: null,
      status: "queued", createdAt: "2026-11-30T09:00:00.000Z", updatedAt: "2026-11-30T09:00:00.000Z" },
    { id: 21, title: "静默成员的排队任务", body: "等改派", assignee: "worker-03", claimedBy: null,
      status: "queued", createdAt: CREATED_AGO, updatedAt: CREATED_AGO },
  ],
  messages: [], events: [], files: {},
};

const busCalls = [];
let nextTaskId = 99;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    let result;
    if (name === "bus_create_task") {
      result = { content: [{ text: JSON.stringify({
        id: nextTaskId, task: { id: nextTaskId },
        title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }) }] };
      nextTaskId += 1;
    } else {
      result = { content: [{ text: JSON.stringify({ ok: true }) }] };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-dispatch-pause-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const pauseFile = path.join(tmp, "dispatch-pause.json");

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
async function auditList() {
  const r = await req("GET", "/api/audit");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(Array.isArray(r.json.audit), JSON.stringify(r.json));
  return r.json.audit;
}
function auditCount(action) {
  return auditList().then((l) => l.filter((e) => e.action === action).length);
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.writeFileSync(path.join(tmp, "fleet-ws-token.txt"), "fake-fleet-ws-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(SERVER_FILE, path.join(tmp, "server-v27.mjs"));
  fs.copyFileSync(UI_FILE, path.join(tmp, "console.html"));
  child = spawn(process.execPath, [path.join(tmp, "server-v27.mjs")], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN_FILE: path.join(tmp, "fleet-ws-token.txt"),
      FLEET_WS_URL: "http://127.0.0.1:1/", // 诊断快照写 fleet-ws：指到关闭端口，失败快且不阻断改派
      AUTO_REASSIGN_INTERVAL_MS: "3600000" }, // 关掉 4 分钟定时自动改派，测试手动触发
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ---------- B1. 基线：未停派 ----------
test("B1 基线：/api/state 与 /api/member 的 dispatchPaused 初始为 false", async () => {
  const st = await req("GET", "/api/state");
  assert.equal(st.status, 200, JSON.stringify(st.json));
  for (const a of st.json.agents) assert.equal(a.dispatchPaused, false, a.name);
  const m = await req("GET", "/api/member?name=worker-02");
  assert.equal(m.status, 200, JSON.stringify(m.json));
  assert.equal(m.json.member.dispatchPaused, false);
  assert.equal(fs.existsSync(pauseFile), false); // 未操作过，不建文件
});

// ---------- B2. 暂停：持久化 + 两端接口 + 审计 ----------
test("B2 暂停 worker-02：200，dispatch-pause.json 落盘，两端接口带标记，记审计", async () => {
  const r = await req("POST", "/api/member/dispatch-pause",
    { name: "worker-02", paused: true, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.name, "worker-02");
  assert.equal(r.json.dispatchPaused, true);
  assert.ok(r.json.pausedAt, JSON.stringify(r.json));
  assert.equal(r.json.by, "chovy");
  const saved = JSON.parse(fs.readFileSync(pauseFile, "utf8"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, "worker-02");
  assert.equal(saved[0].by, "chovy");
  const st = await req("GET", "/api/state");
  assert.equal(st.json.agents.find((a) => a.name === "worker-02").dispatchPaused, true);
  assert.equal(st.json.agents.find((a) => a.name === "worker-01").dispatchPaused, false);
  assert.ok(st.json.agents.find((a) => a.name === "worker-02"), "停派成员仍在成员墙");
  const m = await req("GET", "/api/member?name=worker-02");
  assert.equal(m.json.member.dispatchPaused, true);
  const audit = await auditList();
  assert.ok(audit.some((e) => e.action === "member.dispatch-paused"
    && e.target === "member:worker-02"), JSON.stringify(audit.slice(0, 3)));
});

// ---------- B3. 幂等：重复暂停不重复记审计 ----------
test("B3 重复暂停同一成员：200 且不重复记审计", async () => {
  const before = await auditCount("member.dispatch-paused");
  const r = await req("POST", "/api/member/dispatch-pause",
    { name: "worker-02", paused: true, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.dispatchPaused, true);
  assert.equal(await auditCount("member.dispatch-paused"), before);
});

// ---------- B4. 校验 ----------
test("B4 开关校验：未知成员、非布尔 paused、缺 name 均回 400", async () => {
  for (const body of [
    { name: "nobody", paused: true },
    { name: "worker-01", paused: "yes" },
    { paused: true },
    { name: "worker-01" },
  ]) {
    const r = await req("POST", "/api/member/dispatch-pause", body);
    assert.equal(r.status, 400, JSON.stringify(body) + " -> " + JSON.stringify(r.json));
  }
});

// ---------- B5. 模板派发：停派 409，不建任务；未停派 200 ----------
test("B5 模板派发：停派成员 409 且不调 bus_create_task，未停派成员 200", async () => {
  const tpl = await req("POST", "/api/templates",
    { name: "tpl-pause", title: "派发测试", body: "正文无占位符" });
  assert.equal(tpl.status, 200, JSON.stringify(tpl.json));
  const tplId = tpl.json.id;
  const mark = busCalls.length;
  const bad = await req("POST", `/api/templates/${tplId}/dispatch`, { agent: "worker-02" });
  assert.equal(bad.status, 409, JSON.stringify(bad.json));
  assert.equal(bad.json.error, "member-dispatch-paused");
  assert.ok(bad.json.reason.includes("已暂停派活"), JSON.stringify(bad.json));
  assert.equal(busCalls.slice(mark).filter((c) => c.name === "bus_create_task").length, 0);
  const audit = await auditList();
  assert.ok(audit.some((e) => e.action === "task.dispatch-refused"
    && e.target === `template:${tplId}`), JSON.stringify(audit.slice(0, 3)));
  const ok = await req("POST", `/api/templates/${tplId}/dispatch`, { agent: "worker-01" });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.assignee, "worker-01");
  assert.ok(Number.isInteger(ok.json.taskId), JSON.stringify(ok.json));
});

// ---------- B6. 手动改派：停派 409，不留言不取消不建任务；未停派 200 ----------
test("B6 手动改派：改派给停派成员 409 且无任何中转写调用，改派给未停派成员 200", async () => {
  const mark = busCalls.length;
  const bad = await req("POST", "/api/tasks/11/reassign",
    { agent: "worker-02", reason: "改派给停派成员应被拒", by: "chovy" });
  assert.equal(bad.status, 409, JSON.stringify(bad.json));
  assert.equal(bad.json.error, "member-dispatch-paused");
  assert.ok(bad.json.reason.includes("已暂停派活"), JSON.stringify(bad.json));
  assert.deepEqual(busCalls.slice(mark).map((c) => c.name), []);
  const ok = await req("POST", "/api/tasks/12/reassign",
    { agent: "worker-01", reason: "改派给未停派成员", by: "chovy" });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.assignee, "worker-01");
  assert.equal(ok.json.oldTaskId, 12);
  const calls = busCalls.slice(mark).map((c) => c.name);
  assert.deepEqual(calls, ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(calls));
});

// ---------- B7. 恢复：取消停派，文件清空，审计 ----------
test("B7 恢复 worker-02：200，dispatch-pause.json 清空，两端标记回 false，记审计", async () => {
  const r = await req("POST", "/api/member/dispatch-pause",
    { name: "worker-02", paused: false, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.dispatchPaused, false);
  assert.equal(r.json.pausedAt, null);
  assert.deepEqual(JSON.parse(fs.readFileSync(pauseFile, "utf8")), []);
  const st = await req("GET", "/api/state");
  assert.equal(st.json.agents.find((a) => a.name === "worker-02").dispatchPaused, false);
  const m = await req("GET", "/api/member?name=worker-02");
  assert.equal(m.json.member.dispatchPaused, false);
  const audit = await auditList();
  assert.ok(audit.some((e) => e.action === "member.dispatch-resumed"
    && e.target === "member:worker-02"), JSON.stringify(audit.slice(0, 3)));
});

// ---------- B8. 自动改派候选排除停派成员 ----------
test("B8 自动改派：仅剩的在岗候选全停派时只告警不改派，恢复一人后改派给该人", async () => {
  // 任务 #21：指派给静默 45 分钟的 worker-03，排队 20 分钟，满足自动改派条件。
  // 在岗候选只有 worker-01 与 worker-02（worker-03 本人排除在外）。
  await req("POST", "/api/member/dispatch-pause", { name: "worker-01", paused: true, by: "chovy" });
  await req("POST", "/api/member/dispatch-pause", { name: "worker-02", paused: true, by: "chovy" });
  const mark = busCalls.length;
  const r1 = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  assert.equal(r1.json.reassigned, 0, JSON.stringify(r1.json));
  assert.ok(r1.json.results.some((x) => x.taskId === 21 && x.outcome === "alert-only"),
    JSON.stringify(r1.json));
  assert.equal(busCalls.slice(mark).filter((c) => c.name === "bus_create_task").length, 0);
  // 恢复 worker-02（worker-01 仍停派）：再跑一次，应改派给 worker-02 而非 worker-01。
  await req("POST", "/api/member/dispatch-pause", { name: "worker-02", paused: false, by: "chovy" });
  const r2 = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.reassigned, 1, JSON.stringify(r2.json));
  const done = r2.json.results.find((x) => x.taskId === 21);
  assert.ok(done && done.outcome === "reassigned", JSON.stringify(r2.json));
  assert.equal(done.to, "worker-02");
  const create = busCalls.slice(mark).find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(busCalls.slice(mark)));
  assert.equal(create.args.assignee, "worker-02");
});
});

// ---- script section #63: test_console_empty_state_963.mjs live ----
test("test_console_empty_state_963.mjs (script section)", async () => {
// #963 空状态统一模板测试。缺省 ../console/console.html，可传参指定基线（预期至少 4 项失败）。
// 跑法: node tests/test_console_empty_state_963.mjs [path-to-console.html]
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const count = (re) => (html.match(re) || []).length;

const mEsc = html.match(/const esc = s =>[^\n]*/);
const mFn = html.match(/function emptyStateHtml\(opts\)\{[\s\S]*?\n\}/);
check('共用函数 emptyStateHtml 存在', !!mFn);
const emptyStateHtml = (mEsc && mFn)
  ? new Function(mEsc[0] + '\n' + mFn[0] + '; return emptyStateHtml;')() : null;

const large = emptyStateHtml ? emptyStateHtml({ icon: '◎', title: '暂无产出', text: '说明一句',
  actions: [{ label: '去共享工作区', goto: 'workspace', primary: true }] }) : '';
check('大模板结构：图标+标题+说明+动作按钮',
  large.includes('class="empty-state"') && large.includes('empty-state__icon')
  && large.includes('<p class="empty-state__title">暂无产出</p>')
  && large.includes('<p class="empty-state__text">说明一句</p>')
  && large.includes('<button class="btn btn--primary" data-goto="workspace">去共享工作区</button>'), large);
const compact = emptyStateHtml ? emptyStateHtml({ compact: true, icon: '◷', title: '暂无排队任务', text: '新任务派发后会出现在这里。' }) : '';
check('compact 模板加 empty-state--compact 且无按钮时不渲染 actions',
  compact.includes('class="empty-state empty-state--compact"') && !compact.includes('empty-state__actions'), compact);
const evil = emptyStateHtml ? emptyStateHtml({ icon: '<x>', title: '<script>1</script>', text: 'a & "b"',
  actions: [{ label: '<点我>', goto: 'x" onmouseover="y' }] }) : '';
check('所有插值走 esc() 防注入（图标/标题/说明/按钮文案与 goto）',
  !!evil && !evil.includes('<script>') && evil.includes('&lt;script&gt;')
  && evil.includes('a &amp; &quot;b&quot;') && !evil.includes('onmouseover="y"')
  && evil.includes('&lt;点我&gt;'), evil);
check('actions 可空、text 可空不报错',
  !!emptyStateHtml && emptyStateHtml({ title: '只有标题' }).includes('只有标题')
  && !emptyStateHtml({ title: '只有标题' }).includes('empty-state__text'));

check('看板三列空走 compact（筛选+未筛选两分支共 6 处）',
  count(/emptyStateHtml\(\{ compact: true, icon: '[◷◎✓]', title: '暂无(排队|进行中|已完成)任务'/g) === 6,
  String(count(/emptyStateHtml\(\{ compact: true/g)));
check('筛选无匹配走 compact 模板',
  html.includes("emptyStateHtml({ compact: true, icon: '⌕', title: '没有匹配的任务'"));
check('旧 .board-column__empty 一行灰字不再用于三列（类名全文件消失）',
  !html.includes('board-column__empty'));
check('共享工作区空目录走统一模板且说明上传入口',
  html.includes("title: '这个目录是空的', text: '用上方上传按钮往当前目录放文件，或点子目录进入。'"));
check('产出库空走统一模板且带去共享工作区按钮',
  html.includes("title: '暂无产出'") && html.includes("actions: [{ label: '去共享工作区', goto: 'workspace', primary: true }]"));
check('空目录/产出库不再用 .empty-note 一段话',
  !/empty-note"><p/.test(html));
check('项目页空态调用同一函数、文案不变',
  html.includes("emptyStateHtml({ icon: '◎', title: '还没有选择项目', text: '从上方下拉里选一个项目"));
check('待审空态调用同一函数、文案不变',
  html.includes("emptyStateHtml({ icon: '✓', title: '暂无待审任务', text: '没有符合条件的待审任务"));
check('compact 样式存在且克制（小图标 36px、收紧 padding）',
  /\.empty-state--compact\{max-width:none;margin:0;padding:18px 12px\}/.test(html)
  && /\.empty-state--compact \.empty-state__icon\{width:36px;height:36px/.test(html));
check('compact 样式无新散写色值（只用现有令牌/继承）',
  !/\.empty-state--compact[^{]*\{[^}]*#[0-9a-fA-F]{3,8}/.test(html)
  && !/\.empty-state--compact[^{]*\{[^}]*rgba?\(/.test(html));
check('按钮 goto 目标真实存在（workspace/outputs/board 均为现有页签）',
  ['workspace', 'outputs', 'board'].every(t => html.includes(`data-tab="${t}"`)));

console.log(`target=${target} pass=${pass} fail=${fail}`);
{ assert.equal((fail ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- framework section #64: test_console_error_state_1036.mjs live ----
describe("test_console_error_state_1036.mjs", async () => {
// #1036 控制台错误状态统一模板（原因＋重试入口）
// 用法: node --test tests/test_console_error_state_1036.mjs
// 基线对照: CONSOLE_HTML=baseline.html node --test tests/test_console_error_state_1036.mjs
const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || join(here, '..', 'console.html');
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
  const refresh = html.slice(html.indexOf('async function refresh(){'), html.indexOf("document.querySelectorAll('[data-inbfilter]')"));
  assert.match(refresh, /if \(!r\.ok\) throw new Error\('状态接口返回 ' \+ r\.status\)/);
  assert.ok(refresh.indexOf('!r.ok') < refresh.indexOf('state = await r.json()'));
  assert.match(html, /if \(!r\.ok\) throw new Error\('告警读取失败（' \+ r\.status \+ '）'\)/);
});

test('成功后清除错误态：主刷新成功清总览/看板错误槽', () => {
  const refresh = html.slice(html.indexOf('async function refresh(){'));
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
  assert.match(html, /finally \{ clearFirstPaintSkeleton\(\); \}/);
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
});

// ---- framework section #65: test_console_exception_zone_838.mjs RETIRED hist=console-v104.html,console-v106.html ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_exception_zone_838.mjs", async () => {
// test_console_exception_zone_838.mjs — 总览页异常优先区（任务 #838）。
// 用桩服务 + headless Chromium（Playwright 缓存的 stock chrome-headless-shell，
// 非 Meta 定制版）跑真实页面断言；不联网、不调服务端、不动现网文件。
// 覆盖：停滞任务行出现且计数正确（点进看板）、四类全正常只显示“全部正常”一行、
// 四类全异常各一行且计数正确、正常项只留计数不占位、行点击跳转到对应列表、
// 1600×900 总览高度 ≤1080、390 宽无横向溢出、内联 JS node --check 通过、
// 与 v104 基线只增不减（新增行均属异常区）。
// 运行：node --test tests/test_console_exception_zone_838.mjs
// 对基线复跑：CONSOLE_FILE=console-v104.html node --test tests/test_console_exception_zone_838.mjs
// （基线应至少 3 项失败：第 1、2、3、4、5、9 项——无异常区；其余 3 项通过）。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const FILE = process.env.CONSOLE_FILE || "console-v106.html";
const BASE_FILE = "console-v104.html";
const CHROME = process.env.EXC_CHROME ||
  path.join(os.homedir(), ".cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell");
const PORT = 23300 + Math.floor(Math.random() * 900);
const CDP_PORT = 24300 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60000;

/* ---------- 桩数据：每次请求按当前时间现算，阈值相对加载时刻稳定 ---------- */
let scenario = "allok";
function mkAgent(name, lastSeenAgoMin, currentTasks = []) {
  const now = Date.now();
  return { name, displayName: name, role: "worker", position: "", dispatchPaused: false,
    avatarUrl: null, joinedAt: iso(now - 86400000), lastSeenAt: iso(now - lastSeenAgoMin * MIN),
    present: lastSeenAgoMin < 40, online: lastSeenAgoMin < 40, currentTasks };
}
function mkTask(id, title, by, result = "") {
  return { id, title, status: "pending", claimedBy: by, assignee: by,
    completedAt: "2026-12-10T08:00:00.000Z", result, outputs: [] };
}
function makeState() {
  const now = Date.now();
  const claimed901 = { id: 901, title: "常规任务 A", assignee: "worker-01", claimedBy: "worker-01",
    createdAt: iso(now - 3600000), claimedAt: iso(now - 52 * MIN), claimExpiresAt: iso(now + 3600000) };
  const claimed903 = { id: 903, title: "常规任务 B", assignee: "worker-01", claimedBy: "worker-01",
    createdAt: iso(now - 5400000), claimedAt: iso(now - 90 * MIN), claimExpiresAt: iso(now + 3600000) };
  const freshClaimed = { id: 901, title: "常规任务 A", assignee: "worker-01", claimedBy: "worker-01",
    createdAt: iso(now - 3600000), claimedAt: iso(now - 10 * MIN), claimExpiresAt: iso(now + 3600000) };
  const doneOk = { id: 900, title: "已完成任务", assignee: "worker-01", claimedBy: "worker-01",
    createdAt: iso(now - 7200000), claimedAt: iso(now - 7000000), completedAt: iso(now - 3600000),
    claimSecs: 200, workSecs: 3400, result: "ok", review: "approved" };
  const donePending = (id, title) => ({ id, title, assignee: "worker-01", claimedBy: "worker-01",
    createdAt: iso(now - 7200000), claimedAt: iso(now - 7000000), completedAt: iso(now - 3600000),
    claimSecs: 200, workSecs: 3400, result: "ok", review: "pending" });
  const base = {
    seq: 3000, now: iso(now),
    counts: { total: 10, queued: 2, claimed: 3, done: 4, cancelled: 1 },
    queued: [{ id: 902, title: "排队任务", assignee: "worker-02", createdAt: iso(now - 300000) }],
    messages: [], events: [], relayFiles: {},
    usage: { members: [
      { name: "worker-01", week_pct: 12, extra: "剩余 80%", reset: "2026-12-07 09:00", asof: iso(now) },
      { name: "worker-02", week_pct: 8, extra: "剩余 80%", reset: "2026-12-07 09:00", asof: iso(now) }], alert_at_pct: 80 },
    wsRoot: [], wsCurrent: "",
  };
  switch (scenario) {
    case "stalled":
      return { ...base,
        agents: [mkAgent("worker-01", 1, [{ id: 901, title: "常规任务 A", claimedAt: iso(now - 52 * MIN) }]), mkAgent("worker-02", 2)],
        claimed: [claimed901], done: [doneOk] };
    case "allbad":
      return { ...base,
        agents: [mkAgent("worker-01", 1, [{ id: 901, title: "常规任务 A", claimedAt: iso(now - 52 * MIN) }, { id: 903, title: "常规任务 B", claimedAt: iso(now - 90 * MIN) }]), mkAgent("worker-02", 65)],
        claimed: [claimed901, claimed903],
        done: [donePending(911, "待审任务甲"), donePending(912, "待审任务乙"), doneOk] };
    case "mixed":
      return { ...base,
        agents: [mkAgent("worker-01", 1, [{ id: 901, title: "常规任务 A", claimedAt: iso(now - 52 * MIN) }]), mkAgent("worker-02", 2)],
        claimed: [claimed901], done: [doneOk] };
    case "allok":
    default:
      return { ...base,
        agents: [mkAgent("worker-01", 1, [{ id: 901, title: "常规任务 A", claimedAt: iso(now - 10 * MIN) }]), mkAgent("worker-02", 2)],
        claimed: [freshClaimed], done: [doneOk] };
  }
}
function makeAlerts() {
  const now = Date.now();
  if (scenario === "stalled" || scenario === "mixed") {
    return [{ level: "warning", kind: "task-stuck", agent: "worker-01",
      title: "任务 #901 领取后超 30 分钟无完成", detail: "常规任务 A，领取者 worker-01", at: iso(now - 52 * MIN) }];
  }
  if (scenario === "allbad") {
    return [
      { level: "warning", kind: "task-stuck", agent: "worker-01", title: "任务 #901 领取后超 30 分钟无完成", detail: "常规任务 A", at: iso(now - 52 * MIN) },
      { level: "warning", kind: "task-stuck", agent: "worker-01", title: "任务 #903 领取后超 30 分钟无完成", detail: "常规任务 B", at: iso(now - 90 * MIN) },
      { level: "critical", kind: "member-silent", agent: "worker-02", title: "成员 worker-02 超 40 分钟没动静", detail: "最近出现", at: iso(now - 65 * MIN) },
      { level: "warning", kind: "smoke-failed", agent: "console", title: "冒烟检查失败：部署后健康检查未通过", detail: "健康检查 /api/state 失败", at: iso(now - 5 * MIN) },
    ];
  }
  return [];
}
function makeReview() {
  if (scenario === "allbad") {
    const pending = [mkTask(911, "待审任务甲", "worker-01", "完成说明甲"), mkTask(912, "待审任务乙", "worker-01", ""), mkTask(913, "待审任务丙", "worker-02", "")];
    return { counts: { pending: 3, approved: 1, rejected: 0 }, pending, ownerDecision: [], decided: [] };
  }
  return { counts: { pending: 0, approved: 1, rejected: 0 }, pending: [], ownerDecision: [], decided: [] };
}
function send(res, code, obj) { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); }

/* ---------- 桩服务 ---------- */
let server;
function startServer() {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      const u = new URL(req.url, BASE);
      const p = u.pathname;
      if (req.method === "GET" && (p === "/console.html" || p === "/")) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fs.readFileSync(path.join(ROOT, FILE)));
        return;
      }
      if (req.method === "GET" && p === "/api/state") { send(res, 200, makeState()); return; }
      if (req.method === "GET" && p === "/api/alerts") { send(res, 200, { alerts: makeAlerts() }); return; }
      if (req.method === "GET" && p === "/api/review") { send(res, 200, makeReview()); return; }
      if (req.method === "GET" && p === "/__test__/reset") {
        scenario = u.searchParams.get("scenario") || "allok";
        send(res, 200, { ok: true, scenario });
        return;
      }
      if (p.startsWith("/api/")) { send(res, 200, {}); return; } // 其余接口桩：空对象，各 loader 自带 try/catch
      res.writeHead(404); res.end("not found");
    });
    server.listen(PORT, "127.0.0.1", resolve);
  });
}

/* ---------- CDP ---------- */
let chrome, ws, msgId = 0;
const cdpPending = new Map();
const pageErrors = [];
function cdp(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    cdpPending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJs(expression, awaitPromise = false) {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
  if (r.exceptionDetails) throw new Error("页面 JS 异常：" + JSON.stringify(r.exceptionDetails).slice(0, 600));
  return r.result ? r.result.value : undefined;
}
async function waitFor(expression, timeoutMs = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { if (await evalJs(expression)) return true; } catch { /* 再试 */ }
    await sleep(200);
  }
  return false;
}
async function loadPage(sc) {
  await fetch(BASE + "/__test__/reset?scenario=" + sc);
  await cdp("Page.navigate", { url: BASE + "/console.html" });
  await waitFor(`document.readyState === 'complete' && document.querySelectorAll('#agents .member-card').length >= 2`, 15000);
  // 等异常区渲染出最终态（非“读取中”）；基线无此区，等满即走断言失败分支
  await waitFor(`(function(){ const z = document.getElementById('ov-exc-zone'); return z && !z.textContent.includes('读取中'); })()`, 5000);
  await sleep(300);
}
async function setMetrics(width, height) {
  await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(400);
}

before(async () => {
  await startServer();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "exc838-chrome-"));
  chrome = spawn(CHROME, ["--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
    `--remote-debugging-port=${CDP_PORT}`, "--window-size=1600,900", `--user-data-dir=${profile}`, "about:blank"],
    { stdio: "ignore" });
  const t0 = Date.now();
  let targets;
  while (Date.now() - t0 < 30000) {
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); break; }
    catch { await sleep(300); }
  }
  assert.ok(targets, "CDP 未启动");
  const page = targets.find((t) => t.type === "page");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && cdpPending.has(m.id)) { cdpPending.get(m.id).resolve(m.result || {}); cdpPending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") pageErrors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300));
  };
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await setMetrics(1600, 900);
});

after(async () => {
  try { ws && ws.close(); } catch {}
  try { chrome && chrome.kill(); } catch {}
  await new Promise((r) => server.close(r));
});

test("停滞任务行出现且计数正确，点击跳到任务看板", { timeout: 60000 }, async () => {
  await loadPage("stalled");
  assert.equal(await evalJs(`document.querySelectorAll('#ov-exc-zone .exc-row').length`), 1);
  const row = await evalJs(`document.querySelector('#ov-exc-zone .exc-row[data-exc="stuck"]').textContent`);
  assert.match(row, /停滞任务/);
  assert.match(row, /1/);
  assert.match(row, /#901/);
  assert.match(row, /查看列表/);
  await evalJs(`document.querySelector('#ov-exc-zone .exc-row[data-exc="stuck"]').click()`);
  await sleep(300);
  assert.equal(await evalJs(`document.querySelector('.page[data-pane="board"]').classList.contains('is-active')`), true);
});

test("四类全正常时异常区只显示“全部正常”一行", { timeout: 60000 }, async () => {
  await loadPage("allok");
  assert.equal(await evalJs(`document.querySelectorAll('#ov-exc-zone .exc-row').length`), 0);
  assert.equal(await evalJs(`document.getElementById('ov-exc-zone').textContent.trim()`), "全部正常");
});

test("四类全异常时各一行且计数正确", { timeout: 60000 }, async () => {
  await loadPage("allbad");
  assert.equal(await evalJs(`document.querySelectorAll('#ov-exc-zone .exc-row').length`), 4);
  const counts = await evalJs(`[...document.querySelectorAll('#ov-exc-zone .exc-row')].map(r => r.querySelector('.exc-row__count').textContent).join(',')`);
  assert.equal(counts, "2,1,3,1");
  const labels = await evalJs(`[...document.querySelectorAll('#ov-exc-zone .exc-row')].map(r => r.dataset.exc).join(',')`);
  assert.equal(labels, "stuck,silent,review,smoke");
  assert.match(await evalJs(`document.querySelector('#ov-exc-zone .exc-row[data-exc="review"]').textContent`), /#911/);
  assert.match(await evalJs(`document.querySelector('#ov-exc-zone .exc-row[data-exc="smoke"]').textContent`), /冒烟检查失败/);
  assert.equal(await evalJs(`document.querySelector('#ov-exc-zone .exc-zone__normal')`), null);
});

test("正常项只留计数不占位", { timeout: 60000 }, async () => {
  await loadPage("mixed");
  assert.equal(await evalJs(`document.querySelectorAll('#ov-exc-zone .exc-row').length`), 1);
  assert.equal(await evalJs(`document.querySelector('#ov-exc-zone .exc-row').dataset.exc`), "stuck");
  const normal = await evalJs(`document.querySelector('#ov-exc-zone .exc-zone__normal').textContent`);
  assert.match(normal, /静默成员 0/);
  assert.match(normal, /待审积压 0/);
  assert.match(normal, /失败冒烟 0/);
});

test("行点击跳转到对应列表：静默→告警、待审→待审区、冒烟→告警", { timeout: 60000 }, async () => {
  await loadPage("allbad");
  await evalJs(`document.querySelector('#ov-exc-zone .exc-row[data-exc="silent"]').click()`);
  await sleep(300);
  assert.equal(await evalJs(`document.querySelector('.page[data-pane="alerts"]').classList.contains('is-active')`), true);
  await evalJs(`switchTab('overview')`);
  await evalJs(`document.querySelector('#ov-exc-zone .exc-row[data-exc="review"]').click()`);
  await sleep(300);
  assert.equal(await evalJs(`document.querySelector('.page[data-pane="review"]').classList.contains('is-active')`), true);
  await evalJs(`switchTab('overview')`);
  await evalJs(`document.querySelector('#ov-exc-zone .exc-row[data-exc="smoke"]').click()`);
  await sleep(300);
  assert.equal(await evalJs(`document.querySelector('.page[data-pane="alerts"]').classList.contains('is-active')`), true);
});

test("1600×900 总览高度 ≤1080（四类全异常最满态）", { timeout: 60000 }, async () => {
  await loadPage("allbad");
  await setMetrics(1600, 900);
  const h = await evalJs(`(function(){ switchTab('overview'); return document.querySelector('.page[data-pane="overview"]').scrollHeight; })()`);
  assert.ok(h <= 1080, `总览高度应 ≤1080，实为 ${h}`);
});

test("390 宽无横向溢出", { timeout: 60000 }, async () => {
  await loadPage("allbad");
  await setMetrics(390, 844);
  const w = await evalJs(`(function(){ switchTab('overview'); return document.documentElement.scrollWidth; })()`);
  assert.ok(w <= 390, `390 下横向溢出：scrollWidth ${w}`);
  await setMetrics(1600, 900);
});

test("内联 JS node --check 通过", () => {
  const html = fs.readFileSync(path.join(ROOT, FILE), "utf8");
  const m = html.match(/<script>([\s\S]*)<\/script>/);
  assert.ok(m, "应含内联 <script>");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "exc838-check-"));
  const f = path.join(tmp, "inline.js");
  fs.writeFileSync(f, m[1]);
  execFileSync(process.execPath, ["--check", f], { encoding: "utf8" });
});

test("与 v104 基线只增不减，新增行均属异常区", () => {
  const r = spawnSync("diff", [path.join(ROOT, BASE_FILE), path.join(ROOT, FILE)], { encoding: "utf8" });
  assert.ok(r.stdout.length > 0, "改后版应与基线有差异");
  const lines = r.stdout.split("\n");
  assert.equal(lines.filter((l) => l.startsWith("< ")).length, 0, "不应删除基线任何行");
  const added = lines.filter((l) => l.startsWith("> "));
  assert.ok(added.length > 0 && added.length <= 220, `新增行应在 220 行内，实为 ${added.length} 行`);
  for (const marker of ["ov-exc-zone", "computeExceptionZone", "renderExceptionZone", "EXC_STUCK_MS", "EXC_SILENT_MS"]) {
    assert.ok(added.some((l) => l.includes(marker)), `新增行应含 ${marker}`);
  }
});
});

// ---- framework section #66: test_console_file_row_align_948.mjs live ----
describe("test_console_file_row_align_948.mjs", async () => {
const here = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#958）：优先仓库 ../console/console.html 现行版，无
// console/ 时回落同级交付布局 ../console.html；argv 覆盖保留。
// 依据：#949 缺省路径守卫——仓库根裸名 console.html 是旧副本会遮蔽
// 现行版（tests-stubs 本件 8 红与守卫 1 红同源），仿 #949 既有写法。
const consoleHtmlPath = path.join(here, '..', 'console', 'console.html');
const siblingHtmlPath = path.join(here, '..', 'console.html');
const target = process.argv[2] ? path.resolve(process.argv[2])
  : (fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath);
const html = fs.readFileSync(target, 'utf8');

function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`${escaped}\\{([^}]*)\\}`));
  return match ? match[1] : '';
}

test('file-size column is right aligned', () => {
  assert.match(rule('.file-row .file-size'), /text-align:right/);
});

test('file-size uses tabular numbers and a fixed 196px column', () => {
  const css = rule('.file-row .file-size');
  assert.match(css, /font-variant-numeric:tabular-nums/);
  assert.match(css, /flex:0 0 196px/);
  assert.match(css, /min-width:196px/);
  assert.match(css, /white-space:nowrap/);
  assert.match(css, /flex-shrink:0/);
});

test('file name flexes, shrinks and truncates on one line', () => {
  const css = rule('.file-row .file-name');
  assert.match(css, /flex:1 1 auto/);
  assert.match(css, /min-width:0/);
  assert.match(css, /overflow:hidden/);
  assert.match(css, /text-overflow:ellipsis/);
  assert.match(css, /white-space:nowrap/);
});

test('renderWs file row carries file-name class and full-name title', () => {
  assert.ok(html.includes('<span class="file-name" title="${esc(f.name)}">📄 ${esc(f.name)}</span>'));
});

test('renderWsSearch file row carries file-name class and full-path title', () => {
  assert.ok(html.includes('<span class="file-name" title="${esc(rel)}">📄 ${hl(rel, wsSearchQ)}</span>'));
});

test('project filesHtml row carries file-name class and full-path title', () => {
  assert.ok(html.includes('<span class="file-name project-file-name" title="${esc(f.path)}">📄 ${esc(f.path)}</span>'));
});

test('720px media rule keeps narrow-screen meta from overflowing', () => {
  const media = html.match(/@media \(max-width:720px\)\{\s*\/\* #948[\s\S]*?\n\}/);
  assert.ok(media, 'missing #948 narrow-screen media block');
  assert.match(media[0], /\.ws-layout>\*\{min-width:0\}/);
  assert.match(media[0], /\.file-row\{flex-wrap:wrap;row-gap:2px;min-width:0;max-width:100%;clear:both\}/);
  assert.match(media[0], /\.file-row \.file-name\{order:1;flex-basis:calc\(100% - 64px\)\}/);
  assert.match(media[0], /\.file-row \.file-size\{order:4;flex:1 1 100%;min-width:0\}/);
});

test('version button and new-upload tag are retained without shrinking', () => {
  assert.ok(html.includes('data-versions="${esc(rel)}"'));
  assert.ok(html.includes('>版本</button>'));
  assert.match(rule('.file-row .btn'), /white-space:nowrap/);
  assert.match(rule('.file-row .btn'), /flex-shrink:0/);
  assert.match(rule('.file-row .new-tag'), /flex-shrink:0/);
});
});

// ---- script section #67: test_console_focus_ring_868.mjs RETIRED hist=console-v113.html ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_focus_ring_868.mjs (script section)", async () => {
// #868 焦点环样式统一测试：node tests/test_console_focus_ring_868.mjs [console.html 路径]
// 默认读 ../console.html；传基线路径可复现基线失败数。
const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, '..', 'console-v113.html');
const html = readFileSync(file, 'utf8');
const style = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
const css = style.replace(/\/\*[\s\S]*?\*\//g, '');

// 解析规则：[{selectors:[...], decls:{prop:value}}]
const rules = [];
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const selectors = m[1].split(',').map(s => s.trim()).filter(Boolean);
  const decls = {};
  for (const d of m[2].split(';')) {
    const i = d.indexOf(':');
    if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
  }
  rules.push({ selectors, decls });
}
const UNIFIED = { outline: '2px solid var(--accent)', 'outline-offset': '2px' };
const ruleFor = sel => rules.find(r => r.selectors.includes(sel));
const isUnified = sel => {
  const r = ruleFor(sel);
  return !!r && r.decls.outline === UNIFIED.outline && r.decls['outline-offset'] === UNIFIED['outline-offset'];
};

let pass = 0, fail = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); ok ? pass++ : fail++; };

// 1 按钮类可聚焦选择器焦点环统一
check('按钮类(.btn/.nav-item/.chip/.link-button/.cmdk-item):focus-visible 统一',
  ['.btn', '.nav-item', '.chip', '.link-button', '.cmdk-item'].every(s => isUnified(`${s}:focus-visible`)));
// 2 表单/链接/summary/tabindex 行统一
check('表单与链接(input/select/textarea/a/summary/[tabindex]):focus-visible 统一',
  ['input:not(.cmdk-input):focus-visible', 'select:focus-visible', 'textarea:focus-visible',
   'a:focus-visible', 'summary:focus-visible', '[tabindex]:focus-visible'].every(isUnified));
// 3 fold-toggle 统一且不再覆写圆角（圆角跟随元素自身）
const fold = ruleFor('.fold-toggle:focus-visible');
check('.fold-toggle:focus-visible 统一且无 border-radius 覆写',
  isUnified('.fold-toggle:focus-visible') && !(fold && 'border-radius' in fold.decls));
// 4 鼠标口径：裸 :focus 规则不设 outline（不出现突兀焦点环）
check('裸 :focus 规则均不设置 outline',
  rules.filter(r => r.selectors.some(s => /:focus(?![-\w])/.test(s)))
       .every(r => !('outline' in r.decls)));
// 5 所有 :focus-visible 规则的 outline/offset 只有同一套
const fvDecls = new Set(rules
  .filter(r => r.selectors.some(s => s.includes(':focus-visible')) && 'outline' in r.decls)
  .map(r => `${r.decls.outline}|${r.decls['outline-offset']}`));
check('全部 :focus-visible outline/offset 仅一套 (2px solid var(--accent)/2px)',
  fvDecls.size === 1 && fvDecls.has(`${UNIFIED.outline}|${UNIFIED['outline-offset']}`));
// 6 无新色值：焦点规则只用已有令牌 var(--accent)，令牌值未动
check('焦点规则无新色值且 --accent 令牌未动',
  rules.filter(r => r.selectors.some(s => s.includes(':focus')))
       .every(r => !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(JSON.stringify(r.decls)))
  && /--accent:#3f6188/.test(css));
// 7 cmdk 搜索框例外保留（模态内唯一字段，底边框为线索，不套外环）
check('.cmdk-input 例外：input 焦点选择器排除它且其 outline:none 保留',
  !!ruleFor('input:not(.cmdk-input):focus-visible')
  && (ruleFor('.cmdk-input') || {}).decls?.outline === 'none');
// 8 输入框 :focus 保留 border-color 线索（非焦点环）
check('input/select/textarea :focus 保留 border-color:var(--accent) 线索',
  ['input:not(.cmdk-input):focus', 'select:focus', 'textarea:focus']
    .every(s => (ruleFor(s) || {}).decls?.['border-color'] === 'var(--accent)'));
// 9 tabindex 可点行实际存在（.exc-row）且被 [tabindex] 规则覆盖
check('.exc-row 带 tabindex="0" 且 [tabindex]:focus-visible 统一',
  /class="exc-row"[^>]*tabindex="0"/.test(html) && isUnified('[tabindex]:focus-visible'));
// 10 悬停规则未动（抽查既有 hover 仍在）
check('既有 :hover 规则保留（.nav-item/.btn/.link-button）',
  ['.nav-item:hover', '.link-button:not(:disabled):not([disabled]):hover']
    .every(s => !!ruleFor(s)) && rules.some(r => r.selectors.some(s => s.startsWith('.btn') && s.includes(':hover'))));
// 11 内联 JS 可编译
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
let jsOk = scripts.length > 0;
for (const src of scripts) { try { new vm.Script(src); } catch { jsOk = false; } }
check(`内联 JS 可编译（${scripts.length} 个 script 块）`, jsOk);

console.log(`\n${pass} passed, ${fail} failed (${file})`);
{ assert.equal((fail ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- script section #68: test_console_font_scale_760.mjs RETIRED hist=console-v89.html,console-v89.html）,console-v89.html）。 ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_font_scale_760.mjs (script section)", async () => {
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
{ assert.equal((failed.length ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- framework section #69: test_console_gate_release.mjs RETIRED hist=server-v80.mjs,server-v80.mjs.b64,server-v80.mjs；找不到再解码,server-v81-gate.mjs,server-v81-gate.mjs。 ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_gate_release.mjs", async () => {
// test_console_gate_release.mjs — 高风险任务执行前审批门·服务端（任务 #706）。
// 基线 server-v80.mjs -> 改后 server-v81-gate.mjs。
// 覆盖（10 项）：纯函数 4 项（标记判定、列表过滤、放行留言判定、
// 放行记录持久化往返）+ 真实服务 6 项（假中转 MCP + 假 fleet-ws +
// 临时目录跑真实改后服务端，起临时端口发真实 HTTP 请求断言）。
// 运行：node --test tests/test_console_gate_release.mjs
// （server-v81-gate.mjs 在 tests/ 上一级，即 out/ 布局；
// SERVER_UNDER_TEST 环境变量可指定另一服务端文件，如基线：
// SERVER_UNDER_TEST=../work/server-v80.mjs node --test tests/test_console_gate_release.mjs
// 换基线跑时纯函数 4 项因导出缺失失败、真实服务 6 项中 5 项因接口
// 404 失败（第 10 项基线对照在两边都按各自预期通过），共 9/10 失败。
// 注意：v80/v81 都 import./server-usage-nudge-writeback.mjs（任务 #690，
// 真实模块只在 A7A 控制台目录，不在共享区）；测试在临时目录放一个仅
// 导出 runUsageNudgeWriteback / writeUsageFile 的惰性桩模块供 import，
// 审批门代码路径不调用它，AUTO_REASSIGN_INTERVAL_MS=3600000 让定时器
// 在测试期间不触发；不碰任何真实密钥，不联网，不动现网文件。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const MIN = 60 * 1000;
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const BASELINE_SHA256 = "64a3e88320c3fa74f66b603f44c8a2868460425eedf617daefe30ba6bd5e6e54";
const MARK = "【高风险·待放行】";

function resolveServerSource() {
if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
for (const cand of [
path.join(HERE, "..", "server-v81-gate.mjs"),
path.join(HERE, "server-v81-gate.mjs"),
]) {
if (fs.existsSync(cand)) return cand;
}
throw new Error("server-v81-gate.mjs not found next to tests/");
}
// 版本化基线优先（#661 教训）：先找 work/server-v80.mjs；找不到再解码
// 同目录 server-v80.mjs.b64 并核对 sha256；绝不用仓库根 server.mjs。
function resolveBaseline() {
for (const cand of [
path.join(HERE, "..", "..", "work", "server-v80.mjs"),
path.join(HERE, "..", "server-v80.mjs"),
path.join(HERE, "server-v80.mjs"),
]) {
if (fs.existsSync(cand)) {
const sha = createHash("sha256").update(fs.readFileSync(cand)).digest("hex");
assert.equal(sha, BASELINE_SHA256, "基线 sha256 不符: " + sha);
return cand;
}
}
throw new Error("versioned baseline server-v80.mjs not found; refusing bare server.mjs (see #661)");
}
function isBaselineServer() {
const src = fs.readFileSync(resolveServerSource(), "utf8");
return!src.includes("buildGateListLive");
}

/* ---------- 纯函数：导入被测模块（临时目录 + 桩数据文件） ---------- */
const TMP_PURE = fs.mkdtempSync(path.join(os.tmpdir(), "task-706-gate-pure-"));
const PURE_DATA = path.join(TMP_PURE, "ghostbus-data.json");
const PURE_GATE = path.join(TMP_PURE, "gate-releases.json");
const PURE_SERVER = path.join(TMP_PURE, "server-under-test.mjs");
const WRITEBACK_STUB = "export function runUsageNudgeWriteback() { return { ok: true, results: []};}\nexport function writeUsageFile() {}\n";
fs.copyFileSync(resolveServerSource(), PURE_SERVER);
fs.writeFileSync(path.join(TMP_PURE, "server-usage-nudge-writeback.mjs"), WRITEBACK_STUB);
fs.writeFileSync(PURE_DATA, JSON.stringify({ agents: [], tasks: [], messages: [], events: [], files: {}, seq: 0}));
process.env.GHOSTBUS_DATA = PURE_DATA;
process.env.FLEET_CONSOLE_GATE_RELEASES = PURE_GATE;
const mod = await import(pathToFileURL(PURE_SERVER).href);

function gateStubData() {
return {
agents: [], messages: [], events: [], files: {}, seq: 1,
tasks: [
{ id: 701, title: "高风险排队", body: MARK + "\n\n删库操作", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(60), updatedAt: mins(60), comments: []},
{ id: 702, title: "高风险进行中", body: MARK + "\n\n改生产配置", assignee: "worker-01", claimedBy: "worker-01", status: "claimed", createdAt: mins(50), updatedAt: mins(50), comments: []},
{ id: 703, title: "普通排队", body: "普通正文", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(40), updatedAt: mins(40), comments: []},
{ id: 704, title: "高风险已完成", body: MARK + "\n\n已做完", assignee: "worker-02", claimedBy: "worker-02", status: "done", createdAt: mins(30), updatedAt: mins(30), comments: []},
{ id: 705, title: "标记在中间", body: "前面有字\n" + MARK + "\n\n后面", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(20), updatedAt: mins(20), comments: []},
{ id: 706, title: "无正文", body: "", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(10), updatedAt: mins(10), comments: []},
],
};
}

// 1. 标记判定：只认正文开头
test("1 标记判定：正文开头带标记为高风险，其余一律不算", () => {
assert.equal(typeof mod.isHighRiskTask, "function", "被测模块未导出 isHighRiskTask（v80 基线缺陷）");
assert.equal(mod.HIGH_RISK_MARK, MARK);
assert.equal(mod.isHighRiskTask({ body: MARK + "\n\n正文"}), true);
assert.equal(mod.isHighRiskTask({ body: MARK}), true);
assert.equal(mod.isHighRiskTask({ body: "普通正文"}), false);
assert.equal(mod.isHighRiskTask({ body: "前面有字\n" + MARK}), false, "标记在正文中间不算");
assert.equal(mod.isHighRiskTask({ body: " " + MARK}), false, "标记前有空格不算开头");
assert.equal(mod.isHighRiskTask({ body: ""}), false);
assert.equal(mod.isHighRiskTask({}), false, "无正文不算");
assert.equal(mod.isHighRiskTask(null), false);
});

// 2. 列表过滤
test("2 列表过滤：pending 只含未放行的 queued/claimed 打标任务，released 只含已放行", () => {
assert.equal(typeof mod.buildGateListFromData, "function", "被测模块未导出 buildGateListFromData（v80 基线缺陷）");
fs.rmSync(PURE_GATE, { force: true});
const g0 = mod.buildGateListFromData(gateStubData());
assert.deepEqual(g0.pending.map((t) => t.id), [701, 702]);
assert.deepEqual(g0.released, []);
assert.deepEqual(g0.counts, { pending: 2, released: 0});
// 701 放行后：pending 只剩 702，released 含 701；704 已完成即使打标也不进 pending
fs.writeFileSync(PURE_GATE, JSON.stringify({ 701: { by: "总管", at: mins(5)}}));
const g1 = mod.buildGateListFromData(gateStubData());
assert.deepEqual(g1.pending.map((t) => t.id), [702]);
assert.deepEqual(g1.released.map((t) => t.id), [701]);
assert.deepEqual(g1.counts, { pending: 1, released: 1});
assert.equal(g1.released[0].releasedBy, "总管");
assert.equal(g1.pending[0].body, MARK + "\n\n改生产配置");
});

// 3. 放行留言判定
test("3 放行留言判定：首行「放行：」命中，其他留言不命中", () => {
assert.equal(typeof mod.hasGateReleaseComment, "function", "被测模块未导出 hasGateReleaseComment（v80 基线缺陷）");
assert.equal(mod.hasGateReleaseComment({ comments: [{ body: "放行：任务 #701 已放行，可以执行\n总管 2026-12-09"}]}), true);
assert.equal(mod.hasGateReleaseComment({ comments: [{ body: "改派：原因\n总管"}]}), false);
assert.equal(mod.hasGateReleaseComment({ comments: [{ body: "前面\n放行：任务 #701"}]}), false, "放行须在留言首行");
assert.equal(mod.hasGateReleaseComment({ comments: []}), false);
assert.equal(mod.hasGateReleaseComment({}), false);
});

// 4. 放行记录持久化往返
test("4 放行记录持久化：写入 gate-releases.json 后读回一致，脏文件视为空", () => {
assert.equal(typeof mod.readGateReleases, "function", "被测模块未导出 readGateReleases（v80 基线缺陷）");
fs.rmSync(PURE_GATE, { force: true});
assert.deepEqual(mod.readGateReleases(), {});
fs.writeFileSync(PURE_GATE, JSON.stringify({ 702: { by: "主人", at: mins(1)}}));
assert.deepEqual(mod.readGateReleases(), { 702: { by: "主人", at: mins(1)}});
fs.writeFileSync(PURE_GATE, "not json{{{");
assert.deepEqual(mod.readGateReleases(), {}, "脏文件应视为空对象，不抛错");
fs.writeFileSync(PURE_GATE, JSON.stringify([1, 2]));
assert.deepEqual(mod.readGateReleases(), {}, "数组形状应视为空对象");
});

/* ---------- 真实服务：假中转 + 假 fleet-ws + 临时目录 ---------- */
const busCalls = [];
const busTasks = new Map();
let busFailComment = false;
let busFailSend = false;
let busSendOk = 0; // bus_send 成功次数（失败调用也进 busCalls，只计成功）
function resetBus() {
busCalls.length = 0; busTasks.clear();
busFailComment = false; busFailSend = false;
busSendOk = 0;
}
function seedBusTask(t) {
busTasks.set(Number(t.id), JSON.parse(JSON.stringify({...t, comments: t.comments || []})));
}
function mcpResult(payload) {
return { content: [{ type: "text", text: JSON.stringify(payload)}]};
}
function snapshotAgents() {
return [
{ name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5)},
{ name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5)},
{ name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5)},
{ name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5)},
];
}
const bus = http.createServer((req, res) => {
let body = "";
req.on("data", (c) => { body += c;});
req.on("end", () => {
let rpc = {};
try { rpc = JSON.parse(body || "{}");} catch {}
const name = rpc?.params?.name;
const args = rpc?.params?.arguments || {};
busCalls.push({ name, args});
const done = (result) => {
if (res.destroyed) return;
res.writeHead(200, { "Content-Type": "application/json"});
res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id?? 1, result}));
};
const errReply = (text) => done(
{ content: [{ type: "text", text}], isError: true});
if (name === "bus_agents") { done(mcpResult({ agents: snapshotAgents()})); return;}
if (name === "bus_list_tasks") {
done(mcpResult({ tasks: [...busTasks.values()]
.map((t) => JSON.parse(JSON.stringify(t)))}));
return;
}
if (name === "bus_sync") { done(mcpResult({ events: [], headSeq: 4411, truncated: false})); return;}
if (name === "bus_heartbeat") { done(mcpResult({ ok: true})); return;}
if (name === "bus_comment_task") {
if (busFailComment) { errReply("simulated comment failure"); return;}
const t = busTasks.get(Number(args.id));
if (t) t.comments.push({ by: args.agent, body: args.body, at: new Date().toISOString()});
done(mcpResult({ ok: true}));
return;
}
if (name === "bus_send") {
if (busFailSend) { errReply("simulated send failure"); return;}
busSendOk += 1;
done(mcpResult({ ok: true}));
return;
}
done(mcpResult({ ok: true}));
});
});
const ws = http.createServer((req, res) => {
req.on("data", () => {});
req.on("end", () => {
res.writeHead(200, { "Content-Type": "application/json"});
res.end(JSON.stringify({ ok: true, files: []}));
});
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-706-gate-live-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const gateFile = path.join(tmp, "gate-releases.json");
const auditFile = path.join(tmp, "audit.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

async function req(method, p, body) {
const r = await fetch(BASE + p, {
method,
headers: { "Content-Type": "application/json"},
body: body === undefined? undefined: JSON.stringify(body),
});
const text = await r.text();
let json = null;
try { json = JSON.parse(text);} catch {}
return { status: r.status, json, text};
}
async function waitReady() {
for (let i = 0; i < 50; i++) {
try {
const r = await fetch(BASE + "/api/templates");
if (r.ok) return;
} catch { /* not up yet */}
await new Promise((r) => setTimeout(r, 100));
}
throw new Error("server did not start; log: " + childLog);
}
function startServer() {
child = spawn(process.execPath, [serverFile], {
env: {...process.env,
GHOSTBUS_DATA: dataFile,
FLEET_CONSOLE_PORT: String(PORT),
FLEET_WS_ROOT: path.join(tmp, "ws"),
FLEET_CONSOLE_REVIEWS: path.join(tmp, "reviews.json"),
FLEET_CONSOLE_GATE_RELEASES: gateFile,
GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
FLEET_WS_TOKEN: "stub-ws-token",
FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
AUTO_REASSIGN_INTERVAL_MS: "3600000"},
stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (c) => { childLog += c;});
child.stderr.on("data", (c) => { childLog += c;});
}
async function stopServer() {
if (!child) return;
const c = child;
child = null;
c.kill("SIGTERM");
await new Promise((r) => setTimeout(r, 500));
}

function liveTasks() {
return [
{ id: 701, title: "高风险排队", body: MARK + "\n\n删库操作", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(60), updatedAt: mins(60), comments: []},
{ id: 702, title: "高风险进行中", body: MARK + "\n\n改生产配置", assignee: "worker-01", claimedBy: "worker-01", status: "claimed", createdAt: mins(50), updatedAt: mins(50), comments: []},
{ id: 703, title: "普通排队", body: "普通正文", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(40), updatedAt: mins(40), comments: []},
{ id: 704, title: "高风险已完成", body: MARK + "\n\n已做完", assignee: "worker-02", claimedBy: "worker-02", status: "done", createdAt: mins(30), updatedAt: mins(30), comments: []},
];
}
function setData(tasks) {
fs.writeFileSync(dataFile, JSON.stringify({
seq: 4400, agents: snapshotAgents(), tasks, messages: [], events: [], files: {},
}));
journalSeq += 1;
fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
const nowMs = Date.now();
fs.utimesSync(dataFile, new Date(nowMs - 65 * MIN), new Date(nowMs - 65 * MIN));
fs.utimesSync(dataFile + ".journal", new Date(nowMs), new Date(nowMs));
}
function setupGate({ failComment = false, failSend = false} = {}) {
resetBus();
busFailComment = failComment;
busFailSend = failSend;
fs.rmSync(gateFile, { force: true});
fs.rmSync(auditFile, { force: true});
// 快照故意滞后：只有普通任务；实时里才有打标任务（走实时分支的证明）
setData([liveTasks()[2]]);
for (const t of liveTasks()) seedBusTask(t);
}
function readGateFile() {
try { return JSON.parse(fs.readFileSync(gateFile, "utf8"));}
catch { return null;}
}
function readAuditFile() {
try { return JSON.parse(fs.readFileSync(auditFile, "utf8"));}
catch { return null;}
}
function busSends() { return busCalls.filter((c) => c.name === "bus_send");}
function busComments() { return busCalls.filter((c) => c.name === "bus_comment_task");}

before(async () => {
// 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
await listenStubsWithRetry([bus, ws],
  () => ({ PORT, BUS_PORT, WS_PORT }),
  (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {}}));
fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-token");
fs.mkdirSync(path.join(tmp, "ws"));
fs.copyFileSync(resolveServerSource(), serverFile);
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"), WRITEBACK_STUB);
startServer();
await waitReady();
});
after(async () => {
await stopServer();
bus.close();
ws.close();
fs.rmSync(tmp, { recursive: true, force: true});
fs.rmSync(TMP_PURE, { recursive: true, force: true});
});

// 5. 待放行列表：打标任务可见，未放行前无放行记录
test("5 待放行列表：打标的 queued/claimed 可见，未放行前无放行记录", async () => {
setupGate();
const r = await req("GET", "/api/gate");
assert.equal(r.status, 200, "GET /api/gate 应 200（v80 基线 404）: " + r.text);
assert.deepEqual(r.json.pending.map((t) => t.id), [701, 702]);
assert.deepEqual(r.json.released, []);
assert.deepEqual(r.json.counts, { pending: 2, released: 0});
assert.equal(readGateFile(), null, "未放行前 gate-releases.json 不应存在");
const audit = readAuditFile();
assert.ok(!audit ||!audit.some((a) => a.action === "gate.released"), "未放行前审计不应有 gate.released");
assert.ok(busCalls.some((c) => c.name === "bus_list_tasks"), "列表应走实时分支调 bus_list_tasks");
});

// 6. 放行：消息 + 留言进 history + 持久化 + 审计 + 列表变化
test("6 放行：成员收到放行消息，留言进任务 history，放行记录持久化并记审计", async () => {
setupGate();
const r = await req("POST", "/api/gate/702/release", { by: "总管"});
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.equal(r.json.ok, true);
assert.equal(r.json.id, 702);
assert.equal(r.json.to, "worker-01", "消息应发给 claimedBy（领取人），不是 assignee 兜底");
const sends = busSends();
assert.equal(sends.length, 1, "应恰好发一条放行消息: " + JSON.stringify(sends));
assert.equal(sends[0].args.to, "worker-01");
assert.equal(sends[0].args.body, "任务 #702 已放行，可以执行");
const comments = busComments();
assert.equal(comments.length, 1, "应恰好留一条放行留言: " + JSON.stringify(comments));
assert.equal(comments[0].args.id, 702);
assert.ok(String(comments[0].args.body).startsWith("放行：任务 #702 已放行，可以执行"),
"放行留言首行应为「放行：任务 #702 已放行，可以执行」: " + comments[0].args.body);
// 读回确认：留言确实落在任务 comments 里（轨迹页 history 可见）
const live = busTasks.get(702);
assert.ok(live.comments.some((c) => String(c.body).startsWith("放行：任务 #702 已放行")),
"放行留言应落在任务 comments（history）里");
const rel = readGateFile();
assert.deepEqual(rel, { 702: { by: "总管", at: r.json.at}}, "gate-releases.json 应持久化放行记录");
const audit = readAuditFile();
assert.ok(audit && audit.some((a) => a.action === "gate.released" && a.target === "task:702"),
"审计应有 gate.released（task:702）: " + JSON.stringify(audit));
const after = await req("GET", "/api/gate");
assert.deepEqual(after.json.pending.map((t) => t.id), [701], "放行后 702 应离开 pending");
assert.deepEqual(after.json.released.map((t) => t.id), [702]);
assert.equal(after.json.released[0].releasedBy, "总管");
});

// 7. 重复放行幂等：不再发消息、不再留言、不重复记审计
test("7 重复放行幂等：第二次回 already，不再发消息/留言/审计", async () => {
setupGate();
const first = await req("POST", "/api/gate/701/release", { by: "总管"});
assert.equal(first.status, 200, JSON.stringify(first.json));
const sendsBefore = busSends().length;
const commentsBefore = busComments().length;
const auditBefore = (readAuditFile() || []).filter((a) => a.action === "gate.released").length;
const second = await req("POST", "/api/gate/701/release", { by: "总管"});
assert.equal(second.status, 200, JSON.stringify(second.json));
assert.equal(second.json.already, true);
assert.equal(busSends().length, sendsBefore, "重复放行不应再发消息");
assert.equal(busComments().length, commentsBefore, "重复放行不应再留言");
assert.equal((readAuditFile() || []).filter((a) => a.action === "gate.released").length,
auditBefore, "重复放行不应重复记审计");
});

// 8. 校验：非高风险 400、不存在 404、已完成 400
test("8 放行校验：非高风险 400、不存在 404、已完成 400，且均不产生副作用", async () => {
setupGate();
const notHigh = await req("POST", "/api/gate/703/release", { by: "总管"});
assert.equal(notHigh.status, 400, JSON.stringify(notHigh.json));
assert.equal(notHigh.json.error, "not-high-risk");
const missing = await req("POST", "/api/gate/999/release", { by: "总管"});
assert.equal(missing.status, 404, JSON.stringify(missing.json));
const done = await req("POST", "/api/gate/704/release", { by: "总管"});
assert.equal(done.status, 400, JSON.stringify(done.json));
assert.equal(busSends().length, 0, "校验失败不应发消息");
assert.equal(busComments().length, 0, "校验失败不应留言");
assert.equal(readGateFile(), null, "校验失败不应写放行记录");
assert.equal(readAuditFile(), null, "校验失败不应记审计");
});

// 9. 留言/发消息失败回 502 且不记放行（fail closed）
test("9 放行写回失败回 502：留言失败与发消息失败均不记放行记录", async () => {
setupGate({ failComment: true});
const cFail = await req("POST", "/api/gate/701/release", { by: "总管"});
assert.equal(cFail.status, 502, JSON.stringify(cFail.json));
assert.equal(readGateFile(), null, "留言失败不应写放行记录");
assert.equal(busSends().length, 0, "留言失败不应发消息");
setupGate({ failSend: true});
const sFail = await req("POST", "/api/gate/701/release", { by: "总管"});
assert.equal(sFail.status, 502, JSON.stringify(sFail.json));
assert.equal(readGateFile(), null, "发消息失败不应写放行记录");
assert.equal(readAuditFile(), null, "发消息失败不应记审计");
// 失败后重试应成功：留言已落地但消息失败时，重试应认领已有留言
// （不重复留言）、补发消息后成功
busFailSend = false;
const commentsBeforeRetry = busComments().length;
assert.equal(commentsBeforeRetry, 1, "失败那次留言已落地一次");
const retry = await req("POST", "/api/gate/701/release", { by: "总管"});
assert.equal(retry.status, 200, JSON.stringify(retry.json));
assert.equal(retry.json.adoptedComment, true, "重试应认领已有放行留言");
assert.equal(busComments().length, commentsBeforeRetry, "认领时不应重复留言");
assert.equal(busSendOk, 1, "重试应补发一次放行消息（失败那次不计）");
assert.ok(readGateFile() && readGateFile()["701"], "重试成功后应写放行记录");
});

// 10. 基线对照：v80 无此接口（404），新服务端有（200）
test("10 基线对照：v80 的 GET /api/gate 为 404，新服务端为 200", async () => {
setupGate();
const r = await req("GET", "/api/gate");
if (isBaselineServer()) {
resolveBaseline(); // 核对所跑基线确为 v80（sha256），不是别的旧文件
assert.equal(r.status, 404, "基线 v80 应无 /api/gate 接口: " + r.text);
return;
}
assert.equal(r.status, 200, "新服务端 GET /api/gate 应 200: " + r.text);
});
});

// ---- framework section #70: test_console_gate_release_ui.mjs RETIRED hist=console-v80.html,console-v80.html.b64,console-v80.html（sha256）,console-v80.html，找不到再解码 ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_gate_release_ui.mjs", async () => {
// test_console_gate_release_ui.mjs — 高风险任务执行前审批门·界面桩测试（任务 #706）。
// 基线 console-v80.html -> 改后 console-ui-706.html。
// 不起服务端、不联网、不用浏览器：读界面文件，抽出内联 <script>，
// 取其中的纯渲染/接线函数（gateItem / gateListHtml / renderGate /
// loadGate / releaseGate / reviewCountsText，只依赖 esc/jst/$/document/
// fetch/confirm/alert）在沙箱里跑桩数据断言；另做结构与接线检查。
// 覆盖（8 项）：待放行区结构、列表渲染、HTML 转义、loadGate 取数接线
// （成功与失败）、放行按钮点击接线与计数同步、confirm 取消不提交、
// 放行成功/失败流程、计数文本。
// 运行：node --test tests/test_console_gate_release_ui.mjs
// （console-ui-706.html 在 tests/ 上一级，即 out/ 布局；
// UI_UNDER_TEST 环境变量可指定另一界面文件，如基线：
//   UI_UNDER_TEST=../work/console-v80.html node --test tests/test_console_gate_release_ui.mjs
// 换基线跑时 8 项全部失败（无待放行区、无 gate 函数、无 /api/gate 接线）。
// 注意：桩 fetch 只返回 canned JSON，不碰现网；标记常量用 \u 转义写，
// 避免全角括号在文件写入时被处理。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MARK = "\u3010\u9ad8\u98ce\u9669\u00b7\u5f85\u653e\u884c\u3011";
const BASELINE_SHA256 = "95cc7f8495a2701a37eed09fe4db4ecb5f745c02ed033f83d9376f3b45cdf789";

function resolveUiSource() {
  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "console-ui-706.html"),
    path.join(HERE, "console-ui-706.html"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("console-ui-706.html not found next to tests/");
}
// 版本化基线优先（#661 教训）：先找 work/console-v80.html，找不到再解码
// 同目录 console-v80.html.b64 并核对 sha256；绝不用其他旧界面文件。
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "..", "work", "console-v80.html"),
    path.join(HERE, "..", "console-v80.html"),
    path.join(HERE, "console-v80.html"),
  ]) {
    if (fs.existsSync(cand)) {
      const sha = createHash("sha256").update(fs.readFileSync(cand)).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 sha256 不符: " + sha);
      return cand;
    }
  }
  throw new Error("versioned baseline console-v80.html not found");
}
function isBaselineUi() {
  const html = fs.readFileSync(resolveUiSource(), "utf8");
  return !html.includes("review-gate");
}

const html = fs.readFileSync(resolveUiSource(), "utf8");
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
const script = scriptMatch ? scriptMatch[1] : "";

function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith(`const ${name} = `));
  return line || null;
}
function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  // async 函数：把前面的 async 一并带上，否则抽出的函数体内 await 非法
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ["esc", "jst"].map((n) => extractConst(script, n));
const fns = ["gateItem", "gateListHtml", "reviewCountsText", "renderGate", "loadGate", "releaseGate", "ownerDecisionList"]
  .map((n) => extractFn(script, n));

/* ---------- 桩 DOM / 桩 fetch ---------- */
function makeElement(id) {
  return { id, innerHTML: "", textContent: "", value: "总管", style: {}, onclick: null,
    dataset: {}, classList: { toggle() {}, add() {}, remove() {} } };
}
function makeEnv() {
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  const calls = { fetch: [], confirm: [], alert: [], showTask: [], loadReview: [], refresh: [] };
  let confirmValue = true;
  let gatePayload = null;
  let gateShouldFail = false;
  let releaseShouldFail = false;
  const fetchStub = async (url, opts = {}) => {
    calls.fetch.push({ url, method: opts.method || "GET", body: opts.body });
    if (url === "/api/gate" && (opts.method || "GET") === "GET") {
      if (gateShouldFail) throw new Error("gate fetch boom");
      return { ok: true, json: async () => JSON.parse(JSON.stringify(gatePayload)) };
    }
    const m = String(url).match(/^\/api\/gate\/(\d+)\/release$/);
    if (m && opts.method === "POST") {
      if (releaseShouldFail) return { ok: false, json: async () => ({ error: "gate release failed" }) };
      return { ok: true, json: async () => ({ ok: true, id: Number(m[1]), by: "总管" }) };
    }
    throw new Error("unexpected fetch: " + url);
  };
  // 桩 document：按钮对象按 (selector + 容器 HTML) 缓存，renderGate 绑定的
  // 就是测试随后 click 的同一批对象；容器 HTML 变化时重建。
  const btnCache = new Map();
  const docStub = {
    getElementById: getEl,
    querySelectorAll: (sel) => {
      const gateHtml = getEl("review-gate").innerHTML || "";
      const key = sel + "\n" + gateHtml;
      if (btnCache.has(key)) return btnCache.get(key);
      let out = [];
      if (sel === "[data-gate-release]") {
        out = [...gateHtml.matchAll(/data-gate-release="(\d+)"/g)].map((mm) => ({
          dataset: { gateRelease: mm[1] }, onclick: null,
          click(ev) { if (this.onclick) this.onclick(ev || { stopPropagation() {} }); },
        }));
      } else if (sel === "#review-gate [data-tasklink]") {
        out = [...gateHtml.matchAll(/data-tasklink="(\d+)"/g)].map((mm) => ({
          dataset: { tasklink: mm[1] }, onclick: null,
          click(ev) { if (this.onclick) this.onclick(ev || { stopPropagation() {} }); },
        }));
      }
      btnCache.set(key, out);
      return out;
    },
  };
  const sandboxSrc = [
    "let gateData = null; let reviewData = null;",
    ...parts, ...fns,
    "return { gateItem, gateListHtml, reviewCountsText, renderGate, loadGate, releaseGate,",
    "  setGateData: (v) => { gateData = v; }, setReviewData: (v) => { reviewData = v; },",
    "  getGateData: () => gateData };",
  ].join("\n");
  const factory = new Function("$", "document", "fetch", "confirm", "alert",
    "showTask", "loadReview", "refresh", sandboxSrc);
  const api = factory(
    (id) => getEl(id),
    docStub,
    fetchStub,
    (msg) => { calls.confirm.push(msg); return confirmValue; },
    (msg) => { calls.alert.push(msg); },
    (id) => { calls.showTask.push(id); },
    (keep) => { calls.loadReview.push(keep); },
    () => { calls.refresh.push(true); },
  );
  return { getEl, calls, api, querySelectorAll: docStub.querySelectorAll,
    setConfirm: (v) => { confirmValue = v; },
    setGatePayload: (v) => { gatePayload = v; },
    setGateShouldFail: (v) => { gateShouldFail = v; },
    setReleaseShouldFail: (v) => { releaseShouldFail = v; } };
}

function gateTask(id, title, by) {
  return { id, title, assignee: by, claimedBy: by,
    status: "queued", createdAt: "2026-12-09T05:00:00.000Z",
    body: MARK + "\n\n删库操作", released: false, releasedBy: null, releasedAt: null };
}
function gatePayloadOf(tasks) {
  return { pending: tasks, released: [],
    counts: { pending: tasks.length, released: 0 } };
}

// 1. 待放行区结构
test("1 待放行区结构：待审区有待放行小节、容器与计数 span", () => {
  if (isBaselineUi()) resolveBaseline(); // 核对所跑基线确为 console-v80.html（sha256）
  assert.ok(scriptMatch, "内联 script 块可抽出");
  assert.ok(html.includes('id="rv-gate-section"'), "应有 #rv-gate-section（v80 基线无）");
  assert.ok(html.includes('id="review-gate"'), "应有 #review-gate 容器（v80 基线无）");
  assert.ok(html.includes('id="rv-gate-count"'), "应有 #rv-gate-count 计数（v80 基线无）");
  assert.ok(html.includes("待放行"), "待放行小节标题应为“待放行”");
  assert.ok(script.includes("fetch('/api/gate')") || script.includes('fetch("/api/gate")'),
    "应取 GET /api/gate（v80 基线无）");
  assert.ok(script.includes("/api/gate/"), "应有 POST /api/gate/:id/release 接线（v80 基线无）");
});

// 2. 列表渲染
test("2 列表渲染：两条待放行任务含标题、成员、放行按钮与轨迹按钮，空列表有空态", () => {
  assert.ok(parts.every(Boolean) && fns.every(Boolean),
    "gate 纯函数可抽出（esc/jst/gateItem/gateListHtml/reviewCountsText/renderGate/loadGate/releaseGate/ownerDecisionList）");
  const env = makeEnv();
  const list = env.api.gateListHtml([gateTask(701, "高风险任务 A", "worker-02"), gateTask(702, "高风险任务 B", "worker-01")]);
  assert.ok(list.includes("#701 高风险任务 A"), "应含 #701 标题: " + list);
  assert.ok(list.includes("#702 高风险任务 B"), "应含 #702 标题");
  assert.ok(list.includes('data-gate-release="701"'), "701 行应有放行按钮");
  assert.ok(list.includes('data-gate-release="702"'), "702 行应有放行按钮");
  assert.ok(list.includes("放行</button>"), "放行按钮文案应为“放行”");
  assert.ok(list.includes('data-tasklink="701"'), "701 行应有轨迹按钮");
  assert.ok(list.includes("待放行"), "应有“待放行”徽标");
  assert.ok(list.includes("worker-02"), "应显示成员名");
  assert.ok(env.api.gateListHtml([]).includes("暂无待放行任务"), "空列表应显示空态");
});

// 3. HTML 转义
test("3 HTML 转义：标题/正文里的标签原样转义，不出未转义标签", () => {
  const env = makeEnv();
  const t = gateTask(701, "<script>alert(1)</script>删库", "worker-02");
  t.body = MARK + "\n\nA & B <C>";
  const out = env.api.gateItem(t);
  assert.ok(!out.includes("<script>alert(1)</script>"), "标题里的 script 标签应被转义");
  assert.ok(out.includes("&lt;script&gt;"), "转义后应含 &lt;script&gt;");
  assert.ok(out.includes("A &amp; B &lt;C&gt;"), "正文里的 &<> 应被转义");
});

// 4. loadGate 取数接线
test("4 loadGate 取数：GET /api/gate 成功渲染列表与计数，失败显示读取失败", async () => {
  const env = makeEnv();
  env.setGatePayload(gatePayloadOf([gateTask(701, "高风险任务 A", "worker-02")]));
  await env.api.loadGate();
  assert.equal(env.calls.fetch.length, 1);
  assert.equal(env.calls.fetch[0].url, "/api/gate");
  assert.ok(env.getEl("review-gate").innerHTML.includes("#701 高风险任务 A"), "容器应渲染出任务");
  assert.equal(env.getEl("rv-gate-count").textContent, 1, "计数应为 1");
  env.setGateShouldFail(true);
  await env.api.loadGate();
  assert.ok(String(env.getEl("review-gate").textContent).includes("读取失败"),
    "取数失败容器应显示读取失败: " + env.getEl("review-gate").textContent);
});

// 5. 放行按钮点击接线与计数同步
test("5 放行按钮点击：点 701 的放行按钮即 POST /api/gate/701/release，计数同步进待审行", async () => {
  const env = makeEnv();
  env.setGatePayload(gatePayloadOf([gateTask(701, "高风险任务 A", "worker-02"), gateTask(702, "高风险任务 B", "worker-01")]));
  env.api.setReviewData({ pending: [], ownerDecision: [], decided: [],
    counts: { pending: 3, approved: 1, rejected: 0, ownerDecision: 0 } });
  await env.api.loadGate();
  assert.ok(env.getEl("review-counts").textContent.includes("待放行 2"),
    "待审行计数应同步待放行 2: " + env.getEl("review-counts").textContent);
  // 真点一次放行按钮（renderGate 绑定的 onclick 应触发 releaseGate）
  const btns = env.querySelectorAll("[data-gate-release]");
  assert.equal(btns.length, 2, "应有两个放行按钮");
  assert.equal(btns[0].dataset.gateRelease, "701");
  btns[0].click();
  await new Promise((r) => setTimeout(r, 0));
  const post = env.calls.fetch.find((c) => c.method === "POST");
  assert.ok(post, "点击后应有一次 POST: " + JSON.stringify(env.calls.fetch));
  assert.equal(post.url, "/api/gate/701/release");
  assert.deepEqual(JSON.parse(post.body), { by: "总管" });
  assert.ok(env.calls.fetch.some((c) => c.url === "/api/gate" && c.method === "GET"),
    "放行成功后应重新 GET /api/gate 刷新列表");
  assert.deepEqual(env.calls.loadReview, [true], "放行成功后应 loadReview(true)");
  assert.equal(env.calls.refresh.length, 1, "放行成功后应 refresh()");
});

// 6. confirm 取消不提交
test("6 confirm 取消：点放行后取消确认，不发任何请求", async () => {
  const env = makeEnv();
  env.setConfirm(false);
  await env.api.releaseGate(701);
  assert.equal(env.calls.fetch.length, 0, "取消确认不应发请求");
  assert.equal(env.calls.confirm.length, 1, "应弹一次确认");
  assert.ok(env.calls.confirm[0].includes("#701"), "确认文案应含任务号");
});

// 7. 放行失败流程
test("7 放行失败：POST 不成功时 alert“放行失败”，不刷新列表", async () => {
  const env = makeEnv();
  env.setReleaseShouldFail(true);
  await env.api.releaseGate(701);
  assert.equal(env.calls.fetch.length, 1, "失败也只发一次 POST");
  assert.equal(env.calls.alert.length, 1);
  assert.ok(env.calls.alert[0].includes("放行失败"), "应 alert 放行失败: " + env.calls.alert[0]);
  assert.equal(env.calls.loadReview.length, 0, "失败不应刷新待审列");
  assert.equal(env.calls.refresh.length, 0, "失败不应 refresh");
});

// 8. 计数文本
test("8 计数文本：待审行含待审/待放行/待主人决定/已过审/已驳回，gate 未加载时待放行计 0", () => {
  const env = makeEnv();
  env.api.setReviewData({ pending: [], ownerDecision: [{ id: 100 }], decided: [],
    counts: { pending: 3, approved: 1, rejected: 2, ownerDecision: 1 } });
  assert.equal(env.api.reviewCountsText(), "待审 3 · 待放行 0 · 待主人决定 1 · 已过审 1 · 已驳回 2");
  env.api.setGateData(gatePayloadOf([gateTask(701, "高风险任务 A", "worker-02")]));
  assert.equal(env.api.reviewCountsText(), "待审 3 · 待放行 1 · 待主人决定 1 · 已过审 1 · 已驳回 2");
});
});

// ---- script section #71: test_console_gzip_etag_874.mjs live ----
test("test_console_gzip_etag_874.mjs (script section)", async () => {
// 任务 #874：控制台首页 gzip 传输与 ETag 缓存测试。
// 用法：node tests/test_console_gzip_etag_874.mjs
//   SERVER_874_PATH=/path/to/server.mjs node tests/test_console_gzip_etag_874.mjs
// 动态导入被测 server.mjs：基线 v108 没有新导出时逐项报 FAIL 计数，
// 不会因命名导入缺失整文件崩掉，便于改后/基线两组数字对照。
const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = process.env.SERVER_874_PATH
  ? path.resolve(process.env.SERVER_874_PATH)
  : path.join(here, "..", "console", "server.mjs");
const mod = await import(pathToFileURL(serverPath).href);
const { acceptsGzip, homeHtmlEtag, getHomeHtml, clearHomeHtmlCache, serveHomeHtml } = mod;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gzip-etag-874-"));
const htmlFile = path.join(tmp, "console.html");
const HTML = "<!doctype html><html><head><title>console</title></head><body>"
  + "<div>fleet console 首页</div>".repeat(2000) + "</body></html>\n";
fs.writeFileSync(htmlFile, HTML);

function mockRes() {
  return { status: null, headers: null, body: null,
    writeHead(status, headers) { this.status = status; this.headers = headers || {}; },
    end(body) { this.body = body === undefined ? Buffer.alloc(0)
      : Buffer.isBuffer(body) ? body : Buffer.from(String(body)); return this; } };
}
function serve(headers = {}, method = "GET") {
  assert.equal(typeof serveHomeHtml, "function", "serveHomeHtml 未导出");
  const res = mockRes();
  serveHomeHtml({ method, headers }, res, htmlFile);
  return res;
}
function header(res, name) {
  const key = Object.keys(res.headers).find((k) => k.toLowerCase() === name);
  return key ? res.headers[key] : undefined;
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("gzip 请求回 Content-Encoding: gzip 与 Vary，解压与原文逐字节一致", () => {
  const res = serve({ "accept-encoding": "gzip" });
  assert.equal(res.status, 200);
  assert.equal(header(res, "content-encoding"), "gzip");
  assert.match(String(header(res, "vary")), /Accept-Encoding/i);
  assert.ok(zlib.gunzipSync(res.body).equals(Buffer.from(HTML)));
  assert.ok(res.body.length < Buffer.byteLength(HTML));
  assert.equal(Number(header(res, "content-length")), res.body.length);
});

test("不接受 gzip 回原文、无 Content-Encoding，带 ETag 与 no-cache", () => {
  const res = serve({});
  assert.equal(res.status, 200);
  assert.equal(header(res, "content-encoding"), undefined);
  assert.ok(res.body.equals(Buffer.from(HTML)));
  assert.match(String(header(res, "etag")), /^"[0-9a-f]{64}"$/);
  assert.equal(header(res, "cache-control"), "no-cache");
  assert.match(String(header(res, "content-type")), /text\/html/);
});

test("Accept-Encoding 只有 deflate 时回原文", () => {
  const res = serve({ "accept-encoding": "deflate" });
  assert.equal(res.status, 200);
  assert.equal(header(res, "content-encoding"), undefined);
  assert.ok(res.body.equals(Buffer.from(HTML)));
});

test("gzip;q=0 明确拒绝时回原文（哪怕同时有 *）", () => {
  for (const ae of ["gzip;q=0", "*, gzip;q=0", "br, gzip;q=0.0"]) {
    const res = serve({ "accept-encoding": ae });
    assert.equal(header(res, "content-encoding"), undefined, ae);
    assert.ok(res.body.equals(Buffer.from(HTML)), ae);
  }
});

test("ETag 稳定：内容不变多次请求 ETag 相同", () => {
  const a = header(serve({}), "etag");
  const b = header(serve({ "accept-encoding": "gzip" }), "etag");
  assert.equal(a, b);
});

test("If-None-Match 命中回 304 空体且带 ETag", () => {
  const etag = header(serve({}), "etag");
  const res = serve({ "if-none-match": etag, "accept-encoding": "gzip" });
  assert.equal(res.status, 304);
  assert.equal(res.body.length, 0);
  assert.equal(header(res, "etag"), etag);
});

test("If-None-Match 不命中回 200 全文", () => {
  const res = serve({ "if-none-match": '"0000000000000000000000000000000000000000000000000000000000000000"' });
  assert.equal(res.status, 200);
  assert.ok(res.body.equals(Buffer.from(HTML)));
});

test("If-None-Match 弱前缀 W/ 与逗号列表命中回 304", () => {
  const etag = header(serve({}), "etag");
  assert.equal(serve({ "if-none-match": "W/" + etag }).status, 304);
  assert.equal(serve({ "if-none-match": '"other", ' + etag }).status, 304);
  assert.equal(serve({ "if-none-match": "*" }).status, 304);
});

test("homeHtmlEtag 为原文 sha256 的强 ETag 字面量", () => {
  assert.equal(typeof homeHtmlEtag, "function", "homeHtmlEtag 未导出");
  const want = '"' + crypto.createHash("sha256").update(HTML).digest("hex") + '"';
  assert.equal(homeHtmlEtag(Buffer.from(HTML)), want);
  assert.notEqual(homeHtmlEtag(Buffer.from(HTML + "x")), want);
});

test("acceptsGzip 解析：大小写、列表、*、空头", () => {
  assert.equal(typeof acceptsGzip, "function", "acceptsGzip 未导出");
  assert.equal(acceptsGzip("gzip"), true);
  assert.equal(acceptsGzip("br, GZIP"), true);
  assert.equal(acceptsGzip("gzip;q=0.5"), true);
  assert.equal(acceptsGzip("*"), true);
  assert.equal(acceptsGzip("deflate"), false);
  assert.equal(acceptsGzip(""), false);
  assert.equal(acceptsGzip(undefined), false);
});

test("压缩缓存复用：文件未变 getHomeHtml 返回同一缓存对象", () => {
  assert.equal(typeof getHomeHtml, "function", "getHomeHtml 未导出");
  clearHomeHtmlCache();
  const a = getHomeHtml(htmlFile);
  const b = getHomeHtml(htmlFile);
  assert.equal(a, b);
  assert.ok(zlib.gunzipSync(a.gzip).equals(Buffer.from(HTML)));
});

test("HEAD 带 gzip 头与长度但空体", () => {
  const res = serve({ "accept-encoding": "gzip" }, "HEAD");
  assert.equal(res.status, 200);
  assert.equal(header(res, "content-encoding"), "gzip");
  assert.equal(res.body.length, 0);
  assert.ok(Number(header(res, "content-length")) > 0);
});

test("内容变化后 ETag 变化且缓存失效（新 gzip 解压为新内容）", () => {
  const before = header(serve({}), "etag");
  const HTML2 = HTML + "<!-- v2 -->\n";
  fs.writeFileSync(htmlFile, HTML2);
  const future = new Date(Date.now() + 5000);
  fs.utimesSync(htmlFile, future, future);
  try {
    const res = serve({ "accept-encoding": "gzip" });
    assert.notEqual(header(res, "etag"), before);
    assert.ok(zlib.gunzipSync(res.body).equals(Buffer.from(HTML2)));
    // 旧 ETag 不再命中
    assert.equal(serve({ "if-none-match": before }).status, 200);
    // 新 ETag 命中
    assert.equal(serve({ "if-none-match": header(res, "etag") }).status, 304);
  } finally {
    fs.writeFileSync(htmlFile, HTML);
    const later = new Date(Date.now() + 10000);
    fs.utimesSync(htmlFile, later, later);
    if (typeof clearHomeHtmlCache === "function") clearHomeHtmlCache();
  }
});

test("文件缺失回 404 不崩", () => {
  assert.equal(typeof serveHomeHtml, "function", "serveHomeHtml 未导出");
  const res = mockRes();
  // 故意指向不存在的文件验 404；文件名不带 .html 后缀，避免 run_tests
  // 夹具预检把这个故意缺失的名字当成缺夹具拦下整套（2026-12-11 06:49 轮）。
  serveHomeHtml({ method: "GET", headers: {} }, res, path.join(tmp, "nope-missing-home"));
  assert.equal(res.status, 404);
});

let pass = 0, fail = 0;
for (const [name, fn] of tests) {
  try { fn(); pass++; console.log("PASS", name); }
  catch (e) { fail++; console.log("FAIL", name, "-", e.message); }
}
console.log(`\n${pass} passed, ${fail} failed, ${tests.length} total`);
fs.rmSync(tmp, { recursive: true, force: true });
{ assert.equal((fail ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- script section #72: test_console_heartbeat_timeline.mjs live ----
test("test_console_heartbeat_timeline.mjs (script section)", async () => {
/**
 * test_console_heartbeat_timeline.mjs — #472 成员详情页心跳时间线·服务端验收测试。
 * 对临时目录跑真实 server-heartbeat-timeline.mjs（子进程，真实 HTTP 端口），
 * 中转侧用本地桩 MCP（bus_list_tasks / bus_heartbeat），ghostbus-data.json
 * 用种子数据（worker-01 / worker-02，含任务与消息），heartbeat-log.json
 * 按用例重写（服务端每次请求现读文件，无需重启）。
 * 覆盖：24 小时窗口裁剪、present 判定边界 10 分钟、gap 段合并、gap 分钟数、
 * 缺文件/空文件不报错、旧字段不变、点数与日志一致、他成员采样不混入、
 * 损坏行跳过、交付夹具点数一致、未知成员 404。
 * 用法：node tests/test_console_heartbeat_timeline.mjs（在任务目录下跑，
 * 或任意目录跑，服务端文件与夹具按相对 tests/ 定位）。不联网、不动现网文件。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.resolve(HERE, "..", "server-heartbeat-timeline.mjs");
const FIXTURE_SRC = path.resolve(HERE, "fixtures", "heartbeat-log.json");
assert.ok(fs.existsSync(SERVER_SRC), `server file missing: ${SERVER_SRC}`);
assert.ok(fs.existsSync(FIXTURE_SRC), `fixture missing: ${FIXTURE_SRC}`);

const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60 * 1000;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-heartbeat-timeline-test-"));
const serverFile = path.join(dir, "server-heartbeat-timeline.mjs");
fs.copyFileSync(SERVER_SRC, serverFile);
const logFile = path.join(dir, "heartbeat-log.json");

// 种子数据：worker-01 有 1 个进行中任务、1 个已完成任务、2 条消息。
const seedTasks = [
  { id: 201, title: "进行中任务", assignee: "worker-01", status: "claimed",
    createdAt: iso(NOW - 3600 * 1000), updatedAt: iso(NOW - 1800 * 1000),
    claimedBy: "worker-01", result: "", comments: [] },
  { id: 202, title: "已完成任务", assignee: "worker-01", status: "done",
    createdAt: iso(NOW - 7200 * 1000), updatedAt: iso(NOW - 3600 * 1000),
    claimedBy: "worker-01", result: "done", comments: [] },
];
const seedMessages = [
  { id: 301, from: "worker-01", to: "chovy", createdAt: iso(NOW - 1800 * 1000), body: "你好" },
  { id: 302, from: "chovy", to: "worker-01", createdAt: iso(NOW - 900 * 1000), body: "收到" },
];
const dataFile = path.join(dir, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify({
  agents: [
    { name: "worker-01", role: "worker", lastSeenAt: iso(NOW) },
    { name: "worker-02", role: "worker", lastSeenAt: iso(NOW) },
  ],
  tasks: seedTasks, messages: seedMessages, events: [], files: {}, seq: 0,
}, null, 2));
// 桩密钥文件（仅测试用假值，不连真实中转）。
fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");

// 桩 MCP：只应答心跳与任务列表；/api/member 本身不调中转。
const mcp = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload = {};
    try { payload = JSON.parse(body || "{}"); } catch {}
    const name = payload?.params?.name;
    let result = {};
    if (name === "bus_list_tasks") result = { tasks: seedTasks };
    else if (name === "bus_heartbeat") result = { ok: true };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1,
      result: { content: [{ type: "text", text: JSON.stringify(result) }] } }));
  });
});
await new Promise((r) => mcp.listen(0, "127.0.0.1", r));
const mcpPort = mcp.address().port;

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const port = await freePort();
const child = spawn(process.execPath, [serverFile], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: String(port),
    GHOSTBUS_DATA: dataFile,
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${mcpPort}/mcp`,
    RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
    FLEET_WS_ROOT: dir },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", (c) => { serverLog += c; });
child.stderr.on("data", (c) => { serverLog += c; });

const base = `http://127.0.0.1:${port}`;
async function getMember(name) {
  const res = await fetch(`${base}/api/member?name=${encodeURIComponent(name)}`);
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
async function waitReady() {
  const deadline = Date.now() + 10000;
  for (;;) {
    try { const r = await getMember("__nobody__"); if (r.status === 404) return; }
    catch {}
    if (Date.now() > deadline) throw new Error(`server did not start in 10s; log: ${serverLog}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
const writeLog = (lines) => fs.writeFileSync(logFile, lines.map((l) =>
  typeof l === "string" ? l : JSON.stringify(l)).join("\n") + (lines.length ? "\n" : ""));
const sample = (atMs, name, lastSeenMs) => ({ at: iso(atMs), name,
  lastSeenAt: lastSeenMs === null ? null : iso(lastSeenMs) });
const stripNew = (md) => {
  // uptime24h/7d 同样读 heartbeat-log.json（#284），有日志与无日志时
  // 本就不同，故比较旧字段时一并排除，另在下面单独断言其值。
  const { heartbeatTimeline, gaps, uptime24h, uptime7d, ...rest } = md;
  return rest;
};

let n = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("24 小时窗口裁剪：窗口外采样不进时间线", async () => {
  writeLog([
    sample(NOW - 25 * 3600 * 1000, "worker-01", NOW - 25 * 3600 * 1000),
    sample(NOW - 23 * 3600 * 1000 - 59 * MIN, "worker-01", NOW - 23 * 3600 * 1000 - 59 * MIN),
    sample(NOW - 30 * MIN, "worker-01", NOW - 30 * MIN),
  ]);
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.equal(r.json.heartbeatTimeline.length, 2);
  assert.equal(r.json.heartbeatTimeline[0].at, iso(NOW - 23 * 3600 * 1000 - 59 * MIN));
  assert.equal(r.json.heartbeatTimeline[1].at, iso(NOW - 30 * MIN));
});

test("present 判定边界 10 分钟：恰 10 分钟在岗，超 1 秒缺席，缺失缺席", async () => {
  const t = NOW - 60 * MIN;
  writeLog([
    sample(t, "worker-01", t - 10 * MIN),          // 恰 10 分钟 -> present
    sample(t + 4 * MIN, "worker-01", t + 4 * MIN - 10 * MIN - 1000), // 超 1 秒 -> false
    sample(t + 8 * MIN, "worker-01", null),        // lastSeenAt 缺失 -> false
    sample(t + 12 * MIN, "worker-01", t + 12 * MIN - 9 * MIN - 59 * 1000), // 9分59秒 -> true
  ]);
  const r = await getMember("worker-01");
  assert.deepEqual(r.json.heartbeatTimeline.map((p) => p.present), [true, false, false, true]);
});

test("gap 段合并：连续缺席合成一段，在岗点断开", async () => {
  const t = NOW - 60 * MIN;
  const pts = [true, false, false, true, false].map((present, i) =>
    sample(t + i * 4 * MIN, "worker-01", present ? t + i * 4 * MIN : t + i * 4 * MIN - 30 * MIN));
  writeLog(pts);
  const r = await getMember("worker-01");
  assert.equal(r.json.gaps.length, 2);
  assert.deepEqual(r.json.gaps[0], { start: iso(t + 4 * MIN), end: iso(t + 8 * MIN), minutes: 4 });
  assert.deepEqual(r.json.gaps[1], { start: iso(t + 16 * MIN), end: iso(t + 16 * MIN), minutes: 0 });
});

test("gap 分钟数：3 个连续缺席点（4 分钟间隔）为 8 分钟", async () => {
  const t = NOW - 60 * MIN;
  writeLog([0, 1, 2].map((i) => sample(t + i * 4 * MIN, "worker-01", t + i * 4 * MIN - 30 * MIN)));
  const r = await getMember("worker-01");
  assert.equal(r.json.gaps.length, 1);
  assert.equal(r.json.gaps[0].minutes, 8);
  assert.equal(r.json.gaps[0].start, iso(t));
  assert.equal(r.json.gaps[0].end, iso(t + 8 * MIN));
});

test("缺文件不报错：返回空数组", async () => {
  try { fs.unlinkSync(logFile); } catch {}
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.heartbeatTimeline, []);
  assert.deepEqual(r.json.gaps, []);
});

test("空文件不报错：返回空数组", async () => {
  writeLog([]);
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.heartbeatTimeline, []);
  assert.deepEqual(r.json.gaps, []);
});

test("旧字段不变：除新增两字段外响应与空日志时完全相同，uptime 与种子一致", async () => {
  const t = NOW - 60 * MIN;
  writeLog([true, false, true].map((present, i) =>
    sample(t + i * 4 * MIN, "worker-01", present ? t + i * 4 * MIN : t + i * 4 * MIN - 30 * MIN)));
  const withLog = await getMember("worker-01");
  assert.equal(withLog.status, 200);
  writeLog([]);
  const withoutLog = await getMember("worker-01");
  assert.equal(withoutLog.status, 200);
  assert.deepEqual(stripNew(withLog.json), stripNew(withoutLog.json));
  // 旧字段值与种子一致：uptime24h = 2/3（3 点中 2 点在岗），任务/消息/用量/浏览器齐全。
  assert.equal(withLog.json.uptime24h, 2 / 3);
  assert.equal(withLog.json.uptime7d, 2 / 3);
  assert.equal(withLog.json.tasks.active.length, 1);
  assert.equal(withLog.json.tasks.active[0].id, 201);
  assert.equal(withLog.json.tasks.done.length, 1);
  assert.equal(withLog.json.tasks.done[0].id, 202);
  assert.equal(withLog.json.messages.length, 2);
  assert.equal(withLog.json.usage.week_pct, null);
  assert.deepEqual(withLog.json.usage.history, []);
  assert.equal(withLog.json.browser.pilot, false);
  assert.equal(withLog.json.browser.note, "未试点");
  assert.equal(withLog.json.member.name, "worker-01");
  assert.equal(withLog.json.member.present, true);
});

test("点数与日志一致：窗口内点数等于日志行数，他成员行不计入", async () => {
  const t = NOW - 120 * MIN;
  const lines = [];
  for (let i = 0; i < 5; i++) lines.push(sample(t + i * 4 * MIN, "worker-01", t + i * 4 * MIN));
  for (let i = 0; i < 3; i++) lines.push(sample(t + i * 4 * MIN, "worker-02", t + i * 4 * MIN));
  lines.push(sample(NOW - 25 * 3600 * 1000, "worker-01", NOW - 25 * 3600 * 1000)); // 窗口外
  writeLog(lines);
  const r = await getMember("worker-01");
  assert.equal(r.json.heartbeatTimeline.length, 5);
  assert.deepEqual(r.json.heartbeatTimeline.map((p) => p.at),
    [0, 1, 2, 3, 4].map((i) => iso(t + i * 4 * MIN)));
  assert.ok(r.json.heartbeatTimeline.every((p) => p.present));
  assert.deepEqual(r.json.gaps, []);
});

test("他成员采样不混入：只有 worker-02 的采样时 worker-01 时间线为空", async () => {
  writeLog([sample(NOW - 10 * MIN, "worker-02", NOW - 10 * MIN)]);
  const r = await getMember("worker-01");
  assert.deepEqual(r.json.heartbeatTimeline, []);
  assert.deepEqual(r.json.gaps, []);
  assert.equal(r.json.uptime24h, null);
});

test("损坏行跳过：垃圾行与缺 at 的行不计入", async () => {
  const t = NOW - 60 * MIN;
  writeLog([
    "this is not json",
    JSON.stringify({ name: "worker-01", lastSeenAt: iso(t) }), // 缺 at
    sample(t, "worker-01", t),
    "{bad json",
    sample(t + 4 * MIN, "worker-01", t + 4 * MIN),
  ]);
  const r = await getMember("worker-01");
  assert.equal(r.json.heartbeatTimeline.length, 2);
  assert.deepEqual(r.json.heartbeatTimeline.map((p) => p.at), [iso(t), iso(t + 4 * MIN)]);
});

test("交付夹具点数一致：时间线点数与夹具内窗口内采样数一致", async () => {
  const fixtureText = fs.readFileSync(FIXTURE_SRC, "utf8");
  // 夹具是固定快照：加载时把各时间戳整体重基线到以现在结束（相对间隔
  // 不变，行数不变），避免快照随时间流逝滑出 24 小时窗口；断言与阈值不动。
  const parsed = fixtureText.split("\n").filter((l) => l.trim())
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((s) => s && Number.isFinite(Date.parse(s.at || "")));
  const latest = parsed.length ? Math.max(...parsed.map((s) => Date.parse(s.at))) : 0;
  const shift = latest ? Date.now() - latest : 0;
  const rebased = parsed.map((s) => {
    const row = { ...s, at: iso(Date.parse(s.at) + shift) };
    if (typeof s.lastSeenAt === "string") {
      row.lastSeenAt = iso(Date.parse(s.lastSeenAt) + shift);
    }
    return row;
  });
  fs.writeFileSync(logFile, rebased.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const rows = rebased
    .filter((s) => s && s.name === "worker-01" && Date.parse(s.at || 0) >= Date.now() - 24 * 3600 * 1000);
  const r = await getMember("worker-01");
  assert.equal(r.json.heartbeatTimeline.length, rows.length);
  assert.ok(rows.length > 100, `fixture should have many in-window rows, got ${rows.length}`);
  // gap 段与按同一口径重算的结果一致。
  const present = rows.map((s) => Date.parse(s.at) - Date.parse(s.lastSeenAt) <= 10 * MIN);
  const expectedGaps = [];
  let cur = null;
  present.forEach((p, i) => {
    if (!p) { if (!cur) cur = { start: rows[i].at, end: rows[i].at }; else cur.end = rows[i].at; }
    else if (cur) { expectedGaps.push(cur); cur = null; }
  });
  if (cur) expectedGaps.push(cur);
  assert.equal(r.json.gaps.length, expectedGaps.length);
  r.json.gaps.forEach((g, i) => {
    assert.equal(g.start, expectedGaps[i].start);
    assert.equal(g.end, expectedGaps[i].end);
    assert.equal(g.minutes, Math.round((Date.parse(g.end) - Date.parse(g.start)) / 60000));
  });
});

test("未知成员 404", async () => {
  const r = await getMember("ghost");
  assert.equal(r.status, 404);
});

await waitReady();
let failed = 0;
for (const [name, fn] of tests) {
  n++;
  try { await fn(); console.log(`ok ${n} - ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${n} - ${name}: ${e.message}`); }
}
child.kill();
mcp.close();
console.log(`${tests.length - failed}/${tests.length} passed`);
{ assert.equal((failed ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- framework section #73: test_console_heartbeat_timeline_ui.mjs live ----
describe("test_console_heartbeat_timeline_ui.mjs", async () => {
// test_console_heartbeat_timeline_ui.mjs — 成员详情页心跳时间线界面桩测试（任务 #473）。
// 测 console-heartbeat-timeline.html 里的 heartbeatTimelineHtml(d)：
// 从改后 HTML 全文抽出该函数与它依赖的 esc/jst，在 vm 沙箱里用桩数据渲染断言。
// 不联网，不碰令牌，不动现网文件。
// 运行：node --test test_console_heartbeat_timeline_ui.mjs
// （与 console-heartbeat-timeline.html 按共享区布局放同一目录树即可：
//  测试在 tests/ 下，HTML 在上一级；同目录也行。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_CANDIDATES = [
  path.join(HERE, "..", "console-heartbeat-timeline.html"),
  path.join(HERE, "console-heartbeat-timeline.html"),
  path.resolve("console-heartbeat-timeline.html"),
];
const HTML_PATH = HTML_CANDIDATES.find((p) => fs.existsSync(p));
assert.ok(HTML_PATH, "找不到 console-heartbeat-timeline.html（试过 tests/ 上一级与同目录）");
const HTML = fs.readFileSync(HTML_PATH, "utf8");

// ---- 从 HTML 全文抽出被测函数及其依赖（只读，不改原文） ----
function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", start);
  let depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`抽取 ${name} 时大括号不匹配`);
}
const escLine = HTML.split("\n").find((l) => l.startsWith("const esc ="));
const jstLine = HTML.split("\n").find((l) => l.startsWith("const jst ="));
assert.ok(escLine, "HTML 里找不到 const esc");
assert.ok(jstLine, "HTML 里找不到 const jst");
const fnCode = extractFunction(HTML, "heartbeatTimelineHtml");
const heartbeatTimelineHtml = vm.runInNewContext(
  `${escLine}\n${jstLine}\n${fnCode}\nheartbeatTimelineHtml;`, {},
);

// ---- 桩数据夹具（与 #472 服务端约定同形：每点 {at, present}，每段 {start, end, minutes}） ----
const NOW = Date.now();
const minsAgo = (m) => new Date(NOW - m * 60 * 1000).toISOString();
// 24 小时、每 4 分钟一个采样点（360 点）；gapMinutesAgo 为 [startAgo, endAgo] 分钟区间
function makeTimeline(gapRanges = []) {
  const tl = [];
  for (let m = 24 * 60; m >= 0; m -= 4) {
    const present = !gapRanges.some(([s, e]) => m <= s && m >= e);
    tl.push({ at: minsAgo(m), present });
  }
  const gaps = gapRanges.map(([s, e]) => ({
    start: minsAgo(s), end: minsAgo(e), minutes: s - e,
  }));
  return { heartbeatTimeline: tl, gaps };
}
const FIXTURE_ALL_PRESENT = makeTimeline();                    // 全在岗
const FIXTURE_ONE_GAP = makeTimeline([[645, 600]]);           // 一段 45 分钟缺口
const FIXTURE_TWO_GAPS = makeTimeline([[645, 600], [180, 60]]); // 45 分钟 + 120 分钟两段
const FIXTURE_NO_SAMPLES = { heartbeatTimeline: [], gaps: [] };
const FIXTURE_NO_FIELDS = {};                                  // 服务端未上线：字段缺失

const count = (html, sub) => html.split(sub).length - 1;

test("全在岗：绿点数等于采样点数，无红段，显示无缺口", () => {
  const html = heartbeatTimelineHtml(FIXTURE_ALL_PRESENT);
  assert.match(html, /心跳时间线/);
  assert.equal(count(html, '<i class="hb-dot"'), FIXTURE_ALL_PRESENT.heartbeatTimeline.length);
  assert.equal(count(html, "hb-dot--off"), 1, "图例里只有 1 个 --off（缺口图例），采样点里不应有");
  assert.equal(count(html, '<i class="hb-gap"'), 0);
  assert.match(html, /24 小时内无缺口/);
  assert.match(html, /hb-track/);
});

test("一段缺口：红段与缺口点存在，gap 行标起止时间与 45 分钟", () => {
  const html = heartbeatTimelineHtml(FIXTURE_ONE_GAP);
  assert.equal(count(html, '<i class="hb-gap"'), 1);
  assert.ok(count(html, '<i class="hb-dot hb-dot--off"') > 0, "缺口采样点应为红点");
  const line = html.match(/<div class="hb-gap-line">.*?<\/div>/);
  assert.ok(line, "应有一行 gap 标注");
  assert.match(line[0], /\d{1,2}:\d{2}–\d{1,2}:\d{2}/, "gap 行应含起止 HH:MM");
  assert.match(line[0], /45 分钟/);
});

test("无采样：显示空态文字，不画时间线", () => {
  const html = heartbeatTimelineHtml(FIXTURE_NO_SAMPLES);
  assert.match(html, /暂无心跳采样/);
  assert.equal(count(html, "hb-track"), 0);
  assert.equal(count(html, '<i class="hb-dot"'), 0);
});

test("服务端字段缺失（未上线）：同样显示空态，不抛错", () => {
  const html = heartbeatTimelineHtml(FIXTURE_NO_FIELDS);
  assert.match(html, /暂无心跳采样/);
  assert.equal(count(html, "hb-track"), 0);
});

test("gap 分钟数显示：120 分钟缺口行如实标注", () => {
  const html = heartbeatTimelineHtml(FIXTURE_TWO_GAPS);
  assert.match(html, /120 分钟/);
  assert.match(html, /45 分钟/);
});

test("多段缺口：两段各成一行、两段红段", () => {
  const html = heartbeatTimelineHtml(FIXTURE_TWO_GAPS);
  assert.equal(count(html, '<div class="hb-gap-line">'), 2);
  assert.equal(count(html, '<i class="hb-gap"'), 2);
});

test("采样点数一致：渲染点数与输入 heartbeatTimeline 长度相同", () => {
  const html = heartbeatTimelineHtml(FIXTURE_ONE_GAP);
  const dots = count(html, '<i class="hb-dot');
  assert.equal(dots, FIXTURE_ONE_GAP.heartbeatTimeline.length);
});

test("详情页已接入：标题、样式与调用点都在改后全文里", () => {
  assert.match(HTML, /心跳时间线/);
  assert.match(HTML, /\.hb-track\{/);
  assert.match(HTML, /\.hb-dot\{/);
  assert.match(HTML, /heartbeatTimelineHtml\(d\)/);
  assert.match(HTML, /在岗统计/); // 旧区块仍在
});
});

// ---- framework section #75: test_console_inbox_dedup.mjs live ----
describe("test_console_inbox_dedup.mjs", async () => {
// test_console_inbox_dedup.mjs — 收件箱重复消息折叠测试（任务 #588）。
// 测的是交付件 task-588/console-inbox-dedup.html 里的真实代码：从 HTML
// 提取 foldInboxMessages / inboxDedupBadge / renderInbox 等函数原文，在
// vm 沙箱里跑（桩 state、桩 $/document/localStorage），不碰现网、不联网、
// 不动现网文件。覆盖：三连发折叠成一行×3、不同正文不折叠、一字之差不折叠、
// 不同发送人不折叠、超 10 分钟不折叠、边界 10 分钟（恰好折叠、+1 秒不折）、
// 展开显示全部原文与各自时间、次数徽标文案（×N + 中文“重复”）、行数不变
// （无重复时渲染行数等于消息数，折叠后展开仍能看到全部消息）、收件箱页
// 高度不回归（CDP 真实浏览器 1600x900 下收件箱页 scrollHeight 不超过 1350px）。
// 运行：node --test tests/test_console_inbox_dedup.mjs
// （在 task-588 目录下；与 console-inbox-dedup.html 放同一任务目录即可。
// 高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
// 则该单项跳过并注明，其余项照常跑。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.join(HERE, "..", "console-inbox-dedup.html");
const HTML = fs.readFileSync(HTML_PATH, "utf8");

// —— 从交付 HTML 提取函数原文（花括号配对截取），测真实代码 ——
function extractFunction(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `交付 HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", m.index);
  assert.ok(i > 0, `${name} 无函数体`);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(m.index, j + 1);
    }
  }
  throw new Error(`${name} 花括号不配对`);
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}
const FN_SRC = [
  extractConst(HTML, "INBOX_DEDUP_WINDOW_MS"),
  extractConst(HTML, "INBOX_PAGE_SIZE"),
  extractConst(HTML, "READ_KEY"),
  extractConst(HTML, "esc"),
  extractConst(HTML, "jst"),
  extractConst(HTML, "urgencyOf"),
  extractConst(HTML, "urgencyBadge"),
  extractFunction(HTML, "inboxMsgTime"),
  extractFunction(HTML, "foldInboxMessages"),
  extractFunction(HTML, "inboxDedupBadge"),
  extractFunction(HTML, "toggleInboxGroup"),
  extractFunction(HTML, "inboxView"),
  extractFunction(HTML, "avatarInitial"),
  extractFunction(HTML, "avatarHtml"),
  extractFunction(HTML, "readSet"),
  extractFunction(HTML, "bindExpand"),
  extractFunction(HTML, "renderInbox"),
  // 收件箱状态脚手架（与交付 HTML 里的 let 声明一致）：
  "let inboxWindow = [];",
  "let inboxPage = 0;",
  "let inboxEnd = false;",
  "let inboxLoading = false;",
  "let inboxFilter = '';",
  "let inboxText = {};",
  "let inboxExpandedGroups = new Set();",
  "const avatarCache = {};",
].join("\n");

// —— 桩数据：本轮真实实例（worker-01 的 #586 自查完成消息三连发） ——
const BODY = "任务 #586 自查完成：watch2.py 守听正常，最近一次心跳正常。";
const m650 = { id: 650, from: "worker-01", body: BODY, at: "2026-12-07T00:24:30Z" };
const m651 = { id: 651, from: "worker-01", body: BODY, at: "2026-12-07T00:24:55Z" };
const m652 = { id: 652, from: "worker-01", body: BODY, at: "2026-12-07T00:25:34Z" };
// inboxWindow 在 mergeInbox 里已按紧急度、时间倒序排好：三连发按时间倒序喂入
const TRIPLE = [m652, m651, m650];
const MIN = 60 * 1000;

// 沙箱：跑 foldInboxMessages 等纯函数
function pureSandbox() {
  const ctx = { Date, Math };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC.split("function renderInbox")[0], ctx);
  return ctx;
}
function fold(ctx, list) {
  return vm.runInContext(`foldInboxMessages(${JSON.stringify(list)})`, ctx);
}

// 沙箱：跑 renderInbox，返回 #inbox 的 innerHTML（桩 $ / document / localStorage）
function renderInboxHtml(msgs, expandKeys = []) {
  let inboxHtml = "";
  const els = {};
  const makeEl = () => ({ textContent: "", disabled: false, _html: "",
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; } });
  const inboxEl = makeEl();
  Object.defineProperty(inboxEl, "innerHTML", {
    set(v) { inboxHtml = v; }, get() { return inboxHtml; },
  });
  const ctx = {
    Date, Math,
    $: (id) => {
      if (id === "inbox") return inboxEl;
      if (!els[id]) els[id] = makeEl();
      return els[id];
    },
    document: { querySelectorAll: () => [], getElementById: () => null },
    localStorage: { getItem: () => "[]", setItem: () => {} },
  };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC, ctx);
  vm.runInContext(`inboxWindow = ${JSON.stringify(msgs)}; inboxPage = 0; inboxEnd = true; inboxFilter = '';`, ctx);
  for (const k of expandKeys) vm.runInContext(`inboxExpandedGroups.add(${JSON.stringify(k)})`, ctx);
  vm.runInContext("renderInbox()", ctx);
  return inboxHtml;
}
const count = (html, sub) => html.split(sub).length - 1;

test("三连发折叠成一行×3：同发送人、10 分钟内、正文完全相同", () => {
  const ctx = pureSandbox();
  const groups = fold(ctx, TRIPLE);
  assert.equal(groups.length, 1, "三连发应折成 1 组");
  assert.equal(groups[0].messages.length, 3);
  // vm 沙箱里的数组与宿主 Array 原型不同，deepStrictEqual 会跨 realm 误判，先转回宿主数组
  assert.deepEqual(JSON.parse(JSON.stringify(groups[0].messages.map((m) => m.id))), [652, 651, 650]);
  const html = renderInboxHtml(TRIPLE);
  assert.equal(count(html, 'data-group="g652"'), 1, "只渲染一行折叠行");
  assert.equal(count(html, "line-item"), 1);
  assert.match(html, /重复 ×3/);
});

test("不同正文不折叠", () => {
  const ctx = pureSandbox();
  const list = [
    { id: 2, from: "worker-01", body: "自查完成 A", at: "2026-12-07T00:25:34Z" },
    { id: 1, from: "worker-01", body: "自查完成 B", at: "2026-12-07T00:25:00Z" },
  ];
  assert.equal(fold(ctx, list).length, 2);
});

test("一字之差不折叠", () => {
  const ctx = pureSandbox();
  const list = [
    { id: 2, from: "worker-01", body: BODY, at: "2026-12-07T00:25:34Z" },
    { id: 1, from: "worker-01", body: BODY + "。", at: "2026-12-07T00:25:00Z" },
  ];
  assert.equal(fold(ctx, list).length, 2, "末尾多一个句号也算不同正文");
});

test("不同发送人不折叠", () => {
  const ctx = pureSandbox();
  const list = [
    { id: 2, from: "worker-02", body: BODY, at: "2026-12-07T00:25:34Z" },
    { id: 1, from: "worker-01", body: BODY, at: "2026-12-07T00:25:00Z" },
  ];
  assert.equal(fold(ctx, list).length, 2);
});

test("超 10 分钟不折叠", () => {
  const ctx = pureSandbox();
  const list = [
    { id: 2, from: "worker-01", body: BODY, at: "2026-12-07T00:25:34Z" },
    { id: 1, from: "worker-01", body: BODY, at: "2026-12-07T00:14:00Z" },
  ];
  assert.equal(fold(ctx, list).length, 2, "间隔 11 分 34 秒，不折叠");
});

test("边界 10 分钟：恰好 10 分钟折叠，10 分钟零 1 秒不折叠", () => {
  const ctx = pureSandbox();
  const at = (ms) => new Date(ms).toISOString();
  const t0 = Date.parse("2026-12-07T00:25:34Z");
  const edge = [
    { id: 2, from: "worker-01", body: BODY, at: at(t0) },
    { id: 1, from: "worker-01", body: BODY, at: at(t0 - 10 * MIN) },
  ];
  assert.equal(fold(ctx, edge).length, 1, "恰好 10 分钟属于 10 分钟内");
  const over = [
    { id: 2, from: "worker-01", body: BODY, at: at(t0) },
    { id: 1, from: "worker-01", body: BODY, at: at(t0 - 10 * MIN - 1000) },
  ];
  assert.equal(fold(ctx, over).length, 2, "10 分钟零 1 秒已超窗");
});

test("展开显示全部原文与各自时间", () => {
  const collapsed = renderInboxHtml(TRIPLE);
  assert.equal(count(collapsed, '<div class="group-item">'), 0, "未展开时不渲染明细");
  assert.match(collapsed, /展开全部（3 条）/);
  const expanded = renderInboxHtml(TRIPLE, ["g652"]);
  assert.match(expanded, /收起/);
  const items = expanded.split('<div class="group-item">').slice(1);
  assert.equal(items.length, 3, "展开后三条原文各一行");
  // 每条带各自的时间（用交付 HTML 里的 jst 换算，格式与实现一致）
  const ctx = pureSandbox();
  for (const m of TRIPLE) {
    const t = vm.runInContext(`jst(${JSON.stringify(m.at)})`, ctx);
    const hit = items.find((it) => it.includes(m.body) && it.includes(t));
    assert.ok(hit, `展开明细里应有 #${m.id} 的原文与时间 ${t}`);
  }
});

test("次数徽标文案：含 ×N 与中文“重复”", () => {
  const ctx = pureSandbox();
  const badge = vm.runInContext("inboxDedupBadge(3)", ctx);
  assert.match(badge, /×3/);
  assert.match(badge, /重复/);
  assert.match(badge, /<span class="badge">/);
  const html = renderInboxHtml(TRIPLE);
  assert.match(html, /<span class="badge">重复 ×3<\/span>/);
});

test("行数不变：无重复时渲染行数等于消息数，折叠后展开仍能看到全部消息", () => {
  const msgs = [
    { id: 5, from: "worker-01", body: "甲", at: "2026-12-07T00:30:00Z" },
    { id: 4, from: "worker-02", body: "乙", at: "2026-12-07T00:29:00Z" },
    { id: 3, from: "chovy", body: "丙", at: "2026-12-07T00:28:00Z" },
  ];
  const html = renderInboxHtml(msgs);
  assert.equal(count(html, "line-item"), 3, "无重复：行数与消息数一致，不丢消息");
  assert.doesNotMatch(html, /data-group=/);
  const expanded = renderInboxHtml(TRIPLE, ["g652"]);
  assert.equal(count(expanded, '<div class="group-item">'), 3, "折叠组展开后三条原文都在，不丢消息");
  assert.equal(count(expanded, BODY), 4, "正文出现 4 次：行内摘要 1 次 + 展开明细 3 次");
});

// —— 高度不回归（CDP 真实浏览器）：无头 chrome 打开交付 HTML（file://），
// 进收件箱标签页，document.documentElement.scrollHeight 不超过 1350px。
// 注意：本机 chrome 会拦掉到 127.0.0.1 桩服务的导航（Local Network Access
// 检查），所以不用本地 http 服务，改用 Page.addScriptToEvaluateOnNewDocument
// 桩掉 window.fetch，页面走 file:// 加载，/api/* 全部返回桩数据。桩收件箱
// 数据与上面的行测试一致（三连发 + 两条普通消息）。
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("高度不回归：CDP 实测收件箱页 scrollHeight 不超过 1350px", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（结构断言已覆盖行数与折叠）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const STATE = {
    seq: 99, counts: { total: 2, queued: 0, claimed: 0, done: 2, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
    ],
    usage: { members: [], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], messages: [], events: [], wsCurrent: null,
  };
  const INBOX = { messages: [
    ...TRIPLE,
    { id: 649, from: "chovy", body: "收到，明天继续。", at: "2026-12-07T00:20:00Z" },
    { id: 648, from: "worker-02", body: "任务 #585 已完成。", at: "2026-12-07T00:10:00Z" },
  ] };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const INBOX = ${JSON.stringify(INBOX)};
    const routes = {"/api/state": STATE, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": INBOX, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const POLICY_FILE = path.join(os.tmpdir(), "webgl-policy-588.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=9224", "--window-size=1600,900",
    "--user-data-dir=" + path.join(os.tmpdir(), "chrome-588-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch("http://127.0.0.1:9224/json/list")).json();
        target = list.find((x) => x.type === "page");
        if (target) break;
      } catch { /* 还没起来 */ }
    }
    assert.ok(target, "chrome DevTools endpoint did not come up");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const pending = new Map();
    let idSeq = 0;
    let loadFired = null;
    const loadPromise = new Promise((r) => { loadFired = r; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Page.loadEventFired" && loadFired) { const f = loadFired; loadFired = null; f(); }
      if (msg.id && pending.has(msg.id)) {
        const h = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
      }
    };
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++idSeq;
      const to = setTimeout(() => reject(new Error("CDP timeout " + method)), 30000);
      pending.set(id, { resolve: (v) => { clearTimeout(to); resolve(v); }, reject: (e) => { clearTimeout(to); reject(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true });
      if (r.exceptionDetails) throw new Error("page JS error: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.enable");
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: stub });
    await cdp("Page.navigate", { url: "file://" + HTML_PATH });
    await Promise.race([loadPromise, sleep(10000)]);
    await sleep(2500);
    assert.ok(!(await evalJs("location.href")).startsWith("chrome-error://"), "导航被浏览器拦掉（chrome-error 页）");
    await evalJs(`document.querySelector('[data-tab="inbox"]').click(); 'ok'`);
    await sleep(1500);
    const groups = await evalJs(`document.querySelectorAll('#inbox .line-item[data-group]').length`);
    assert.equal(groups, 1, "三连发在真实页面里应折成一行");
    const badge = await evalJs(`[...document.querySelectorAll('#inbox .badge')].map(b => b.textContent).join(',')`);
    assert.match(badge, /重复 ×3/);
    const rows = await evalJs(`document.querySelectorAll('#inbox .line-item').length`);
    assert.equal(rows, 3, "5 条消息折成 3 行（1 组 + 2 条单发）");
    const h = await evalJs("document.documentElement.scrollHeight");
    assert.ok(h <= 1350, `收件箱页 scrollHeight ${h} 超过 1350px 上限`);
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});
});

// ---- script section #76: test_console_inquiry_headseq_819.mjs RETIRED hist=server-v100.mjs.b64,server-v100.mjs.b64（基线对照）；,server-v100.mjs.b64；仓库根,server-v101.mjs,server-v101.mjs（交付物）与,server-v101.mjs， ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_inquiry_headseq_819.mjs (script section)", async () => {
// 任务 #819 新测试：问询关卡事件窗口改走 headSeq 锚定＋单次原子判定
// 用法（总管独立复跑）：在 task-819/ 目录下执行
//   node tests/test_console_inquiry_headseq_819.mjs
// 仓库内适配（总管，沿 #808/#794 口径）：默认被测模块改为仓库根 server-v101.mjs，
// 基线对照为仓库根 server-v100.mjs.b64；仓库根 server.mjs 是 12 月 3 日钉住的旧夹具，绝不覆盖。
// 只依赖仓库根的 server-v101.mjs（交付物）与 server-v100.mjs.b64（基线对照）；
// 假中转（127.0.0.1 随机端口）实现 bus_sync 分页（sinceSeq/limit、truncated、
// headSeq）与 bus_agents/bus_list_tasks/bus_send/改派三件套；服务端在临时运行
// 目录中启动（127.0.0.1 随机端口），数据文件、审计、工作区均为夹具，
// 中转/fleet-ws 指向 127.0.0.1:9（立即拒绝），不碰现网数据与真实中转。
// 退出码：全部通过 0；任一检查失败 1。
// 覆盖：T1–T8 在修复版上应全部通过；B1–B3 在 v100 基线上复现旧缺陷
// （对照通过＝缺陷存在：T1/T8 场景基线误改派、T5 场景基线同 tick 双结论）。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TASK_DIR = path.dirname(HERE);
const SERVER_FILE = path.join(TASK_DIR, "server-v101.mjs");
const BASELINE_B64 = path.join(TASK_DIR, "server-v100.mjs.b64");
const PORT = 21000 + Math.floor(Math.random() * 9000);
const BUS_PORT = 22000 + Math.floor(Math.random() * 9000);
const BASE = `http://127.0.0.1:${PORT}`;
const T0 = Date.now();
const mins = (m) => new Date(T0 - m * 60000).toISOString();

const STUB_WRITEBACK = `// 任务 #819 本地测试桩（仅临时运行目录内使用，非交付物）：
// 真实文件在 A7A 控制台目录；此处只提供同名导出，使 server.mjs 能在无 A7A
// 环境下启动；定时器调用返回空结果，不产生任何写操作。
export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }
export function writeUsageFile() {}
`;
const STUB_HTML = "<!doctype html><html><body>console stub</body></html>";

// 写接口令牌（#808 鉴权）：每次运行现生成临时值，只存内存与临时目录摘要夹具，
// 摘要文件 console-write-token.sha256（600）只写进临时运行目录，绝不进交付物。
const WRITE_TOKEN = crypto.randomBytes(32).toString("base64url");
const WRITE_TOKEN_DIGEST = crypto.createHash("sha256").update(Buffer.from(WRITE_TOKEN, "utf8")).digest("hex");

let failures = 0;
let passes = 0;
function check(name, ok, detail) {
  if (ok) { passes++; console.log(`PASS ${name}`); }
  else { failures++; console.log(`FAIL ${name}${detail ? " — " + detail : ""}`); }
}

// ---------- 假中转 ----------
const fixture = { agents: [], tasks: [], events: [], headSeq: 0 };
const busCalls = [];
let nextTaskId = 900;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    let result;
    if (name === "bus_agents") {
      result = { agents: fixture.agents };
    } else if (name === "bus_list_tasks") {
      result = { tasks: fixture.tasks };
    } else if (name === "bus_sync") {
      // 与真实中转同款语义：seq > sinceSeq、升序、limit 截断、回 headSeq 与 truncated。
      const since = typeof args.sinceSeq === "number" ? args.sinceSeq : 0;
      const limit = typeof args.limit === "number" ? args.limit : 25;
      const rest = fixture.events.filter((e) => e.seq > since);
      result = { events: rest.slice(0, limit), headSeq: fixture.headSeq,
        truncated: rest.length > limit };
    } else if (name === "bus_create_task") {
      const id = nextTaskId++;
      result = { id, task: { id }, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" };
    } else {
      result = { ok: true };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

// ---------- 场景夹具 ----------
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(50) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "console", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
  ];
  return base.map((a) => ({ ...a, ...(overrides[a.name] || {}) }));
}
function stuckTask() {
  return { id: 808, title: "卡住任务", body: "卡住正文", assignee: "worker-01",
    claimedBy: "worker-01", status: "claimed", createdAt: mins(50), updatedAt: mins(40) };
}
function queuedTask() {
  return { id: 808, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) };
}
function ev(seq, type, actor, minsAgo, summary) {
  return { seq, type, actor, at: mins(minsAgo), summary: summary || `${type} by ${actor}` };
}
// 缺口填充事件：全部由他人发出，不含 worker-01 的 message.send/file.put，
// 避免误触问询关卡；时间均匀散在过去 50 分钟内。
function fillerEvents(fromSeq, count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const actor = i % 3 === 2 ? "chovy" : "worker-02";
    const type = i % 2 === 0 ? "file.put" : "task.complete";
    out.push(ev(fromSeq + i, type, actor, 50 - Math.floor((40 * i) / Math.max(count, 1))));
  }
  return out;
}
function expiredInquiry() {
  return { 808: { at: mins(12), waitUntil: mins(2), condition: "task-stuck",
    reason: "测试问询", from: "worker-01" } };
}

// ---------- 运行目录与服务端 ----------
let journalCounter = 0;
function makeRunDir(serverSrc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "task-819-"));
  fs.writeFileSync(path.join(dir, "server.mjs"), serverSrc);
  fs.writeFileSync(path.join(dir, "server-usage-nudge-writeback.mjs"), STUB_WRITEBACK);
  fs.writeFileSync(path.join(dir, "console.html"), STUB_HTML);
  fs.writeFileSync(path.join(dir, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "fake-console-token");
  const digestFile = path.join(dir, "console-write-token.sha256");
  fs.writeFileSync(digestFile, WRITE_TOKEN_DIGEST + "\n");
  fs.chmodSync(digestFile, 0o600);
  fs.mkdirSync(path.join(dir, "ws"));
  fs.writeFileSync(path.join(dir, "ghostbus-data.json"),
    JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  return dir;
}
let child = null;
let childLog = "";
function startServer(dir, port) {
  childLog = "";
  child = spawn(process.execPath, [path.join(dir, "server.mjs")], {
    env: { ...process.env,
      GHOSTBUS_DATA: path.join(dir, "ghostbus-data.json"),
      FLEET_CONSOLE_PORT: String(port),
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_WS_ROOT: path.join(dir, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-test-token-819",
      FLEET_WS_URL: "http://127.0.0.1:9",
      CONSOLE_WRITE_TOKEN_FILE: path.join(dir, "console-write-token.sha256"),
      CONSOLE_WRITE_AUTH: "on",
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog.slice(-2000));
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json", "x-console-token": WRITE_TOKEN },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function runCheck() {
  const r = await req("POST", "/api/auto-reassign/run", {});
  if (r.status !== 200) throw new Error("run failed: " + JSON.stringify(r.json));
  return r.json;
}
function readAudit(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, "audit.json"), "utf8")); }
  catch { return []; }
}

// 每个场景：重写快照（滞后 seq）＋ journal（mtime 晚于快照， bust 实时缓存）
// ＋ auto_reassign.json（可预置已发问询）＋清空审计与 bus 调用记录。
function setScenario(dir, o) {
  fixture.agents = o.liveAgents ?? o.agents;
  fixture.tasks = o.tasks;
  fixture.events = o.liveEvents;
  fixture.headSeq = o.headSeq;
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify({ seq: o.snapSeq, agents: o.agents,
    tasks: o.tasks, messages: [], events: o.snapEvents || [], files: {} }));
  // 快照 mtime 拨早 2 秒，保证 journal 一定比快照新（journalIsNewer）。
  const past = new Date(Date.now() - 2000);
  fs.utimesSync(dataFile, past, past);
  journalCounter += 1;
  fs.writeFileSync(dataFile + ".journal",
    `{"n":${journalCounter},"pad":"${"x".repeat(journalCounter)}"}\n`);
  fs.writeFileSync(path.join(dir, "auto_reassign.json"), JSON.stringify({
    enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [],
    inquiries: o.inquiries || {}, progress: {} }));
  try { fs.unlinkSync(path.join(dir, "audit.json")); } catch {}
  busCalls.length = 0;
}
function busCount(name) { return busCalls.filter((c) => c.name === name).length; }
function auditFor(dir, taskId, actionPrefix) {
  return readAudit(dir).filter((a) => a.target === `task:${taskId}`
    && (!actionPrefix || String(a.action || "").startsWith(actionPrefix)));
}

// ---------- 场景 ----------
// 缺口 40 条（快照 seq 1000，headSeq 1040）：旧 25 条窗口看不到 seq 1035 的回复。
function gap40Scenario(replyType, replyMinsAgo) {
  const live = fillerEvents(1001, 34);
  if (replyType) live.push(ev(1035, replyType, "worker-01", replyMinsAgo));
  live.push(...fillerEvents(1036, 5));
  live.sort((a, b) => a.seq - b.seq);
  return {
    snapSeq: 1000, headSeq: 1040,
    snapEvents: [ev(999, "task.claim", "worker-01", 40, "task #808 claimed by worker-01")],
    liveEvents: live, agents: agents(), tasks: [stuckTask()],
    inquiries: expiredInquiry(),
  };
}

// #810 场景：问询过期、成员 5 分钟前 task.claim（另一任务 #999）。
// claim 事件放在缺口前 25 条内（seq 1010），使 v100 基线也能看到它——
// 否则基线的 25 条窗口连 claim 都看不到，双结论复现不出来。
function claimScenario() {
  const live = fillerEvents(1001, 9);
  live.push(ev(1010, "task.claim", "worker-01", 5, "task #999 claimed by worker-01"));
  live.push(...fillerEvents(1011, 30));
  live.sort((a, b) => a.seq - b.seq);
  return {
    snapSeq: 1000, headSeq: 1040,
    snapEvents: [ev(999, "task.claim", "worker-01", 40, "task #808 claimed by worker-01")],
    liveEvents: live, agents: agents(), tasks: [stuckTask()],
    inquiries: expiredInquiry(),
  };
}

async function main() {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  const fixedDir = makeRunDir(fs.readFileSync(SERVER_FILE, "utf8"));
  startServer(fixedDir, PORT);
  try {
    await waitReady();

    // T1：缺口超 25 条，问询后 8 分钟 message.send 回复在窗口外——应认出、不改派。
    setScenario(fixedDir, gap40Scenario("message.send", 8));
    {
      const r = await runCheck();
      check("T1 缺口 40 条、问询后 message.send 回复：认出进度、不改派",
        r.reassigned === 0 && r.results.length === 1
        && r.results[0].outcome === "inquiry-answered"
        && busCount("bus_cancel_task") === 0 && busCount("bus_create_task") === 0,
        JSON.stringify(r));
    }

    // T2：同 T1，回复为 file.put——应认出、不改派。
    setScenario(fixedDir, gap40Scenario("file.put", 8));
    {
      const r = await runCheck();
      check("T2 缺口 40 条、问询后 file.put 回复：认出进度、不改派",
        r.reassigned === 0 && r.results.length === 1
        && r.results[0].outcome === "inquiry-answered"
        && busCount("bus_cancel_task") === 0 && busCount("bus_create_task") === 0,
        JSON.stringify(r));
    }

    // T3：缺口 40 条、无任何回复、问询已过期——应继续改派给 worker-02。
    setScenario(fixedDir, gap40Scenario(null, 0));
    {
      const r = await runCheck();
      const calls = busCalls.filter((c) => ["bus_comment_task", "bus_cancel_task", "bus_create_task"].includes(c.name));
      check("T3 缺口 40 条、无回复、问询过期：继续改派给 worker-02",
        r.reassigned === 1 && r.results.length === 1
        && r.results[0].outcome === "reassigned" && r.results[0].to === "worker-02"
        && calls.map((c) => c.name).join(",") === "bus_comment_task,bus_cancel_task,bus_create_task",
        JSON.stringify(r));
    }

    // T4：回复在问询发出之前（15 分钟前、问询 12 分钟前发出）——不算本次回复，照常改派。
    setScenario(fixedDir, gap40Scenario("message.send", 15));
    {
      const r = await runCheck();
      check("T4 问询前 15 分钟的回复不算本次回复：照常改派",
        r.reassigned === 1 && r.results.length === 1
        && r.results[0].outcome === "reassigned"
        && auditFor(fixedDir, 808, "auto-reassign.inquiry").some((a) => a.detail.includes("继续改派")),
        JSON.stringify(r));
    }

    // T5（#810）：问询过期、成员 5 分钟前 task.claim（另一任务）——同 tick 只记一条结论。
    {
      setScenario(fixedDir, claimScenario());
      const r = await runCheck();
      const inqAudits = auditFor(fixedDir, 808, "auto-reassign");
      check("T5 同 tick 单结论：问询过期＋近期 task.claim，只记“继续改派”、不另记“暂缓”",
        r.reassigned === 1 && r.results.length === 1
        && r.results[0].outcome === "reassigned"
        && inqAudits.length === 1 && inqAudits[0].action === "auto-reassign.inquiry"
        && !r.results.some((x) => x.outcome === "deferred"),
        `results=${JSON.stringify(r.results)} audits=${JSON.stringify(inqAudits.map((a) => a.action))}`);
    }

    // T6：未问询的卡住任务——只发一次问询、本轮等待，不改派、不重复结论。
    {
      const live = fillerEvents(1001, 10);
      setScenario(fixedDir, {
        snapSeq: 1000, headSeq: 1010,
        snapEvents: [ev(999, "task.claim", "worker-01", 40, "task #808 claimed by worker-01")],
        liveEvents: live, agents: agents(), tasks: [stuckTask()],
        inquiries: {},
      });
      const r = await runCheck();
      const sends = busCalls.filter((c) => c.name === "bus_send");
      const state = JSON.parse(fs.readFileSync(path.join(fixedDir, "auto_reassign.json"), "utf8"));
      check("T6 未问询卡住任务：只发一次问询、本轮等待、不改派",
        r.reassigned === 0 && r.results.length === 1
        && r.results[0].outcome === "inquiry-sent"
        && sends.length === 1 && String(sends[0].args.body || "").includes("任务 #808 进度问询")
        && state.inquiries && state.inquiries["808"] && typeof state.inquiries["808"].waitUntil === "string",
        JSON.stringify(r));
    }

    // T7：实时在岗不误判——快照里 worker-01 静默 50 分钟，实时 bus_agents 显示刚活动：
    // 排队任务不应按 member-silent 改派。
    {
      const liveAgents = agents({ "worker-01": { lastSeenAt: mins(0) } });
      setScenario(fixedDir, {
        snapSeq: 1000, headSeq: 1000, snapEvents: [], liveEvents: [],
        agents: agents(), liveAgents, tasks: [queuedTask()], inquiries: {},
      });
      const r = await runCheck();
      check("T7 实时在岗不误判：快照静默但实时刚活动，排队任务不改派",
        r.reassigned === 0 && r.results.length === 0
        && busCount("bus_cancel_task") === 0 && busCount("bus_create_task") === 0,
        JSON.stringify(r));
    }

    // T8：缺口 250 条（超 200 条上限），回复在 headSeq 前 5 条——尾部锚定应认出、不改派。
    {
      const live = fillerEvents(1001, 244);
      live.push(ev(1245, "message.send", "worker-01", 8));
      live.push(...fillerEvents(1246, 5));
      live.sort((a, b) => a.seq - b.seq);
      setScenario(fixedDir, {
        snapSeq: 1000, headSeq: 1250,
        snapEvents: [ev(999, "task.claim", "worker-01", 40, "task #808 claimed by worker-01")],
        liveEvents: live, agents: agents(), tasks: [stuckTask()],
        inquiries: expiredInquiry(),
      });
      const r = await runCheck();
      check("T8 缺口 250 条、回复在 headSeq 前 5 条：尾部锚定认出进度、不改派",
        r.reassigned === 0 && r.results.length === 1
        && r.results[0].outcome === "inquiry-answered"
        && busCount("bus_cancel_task") === 0 && busCount("bus_create_task") === 0,
        JSON.stringify(r));
    }
  } finally {
    await stopServer();
  }

  // ---------- v100 基线对照：同一场景在基线上应复现旧缺陷 ----------
  const baselineSrc = Buffer.from(fs.readFileSync(BASELINE_B64, "utf8"), "base64").toString("utf8");
  const baseDir = makeRunDir(baselineSrc);
  startServer(baseDir, PORT);
  try {
    await waitReady();

    // B1：T1 场景在基线上——回复在 25 条窗口外，关卡看不到，误改派（缺陷复现）。
    setScenario(baseDir, gap40Scenario("message.send", 8));
    {
      const r = await runCheck();
      check("B1 基线对照：T1 场景在 v100 上误改派（reassigned=1，缺陷复现）",
        r.reassigned === 1 && r.results.some((x) => x.outcome === "reassigned"),
        JSON.stringify(r));
    }

    // B2：T5 场景在基线上——同 tick 两条相反结论（“继续改派”＋“暂缓”），缺陷复现。
    {
      setScenario(baseDir, claimScenario());
      const r = await runCheck();
      const inqAudits = auditFor(baseDir, 808, "auto-reassign");
      check("B2 基线对照：T5 场景在 v100 上同 tick 双结论（继续改派＋暂缓，缺陷复现）",
        r.deferred === 1 && r.results.some((x) => x.outcome === "deferred")
        && inqAudits.some((a) => a.action === "auto-reassign.inquiry")
        && inqAudits.some((a) => a.action === "auto-reassign.deferred"),
        `results=${JSON.stringify(r.results)} audits=${JSON.stringify(inqAudits.map((a) => a.action))}`);
    }

    // B3：T8 场景在基线上——回复在尾部、超 25 条窗口，误改派（缺陷复现）。
    {
      const live = fillerEvents(1001, 244);
      live.push(ev(1245, "message.send", "worker-01", 8));
      live.push(...fillerEvents(1246, 5));
      live.sort((a, b) => a.seq - b.seq);
      setScenario(baseDir, {
        snapSeq: 1000, headSeq: 1250,
        snapEvents: [ev(999, "task.claim", "worker-01", 40, "task #808 claimed by worker-01")],
        liveEvents: live, agents: agents(), tasks: [stuckTask()],
        inquiries: expiredInquiry(),
      });
      const r = await runCheck();
      check("B3 基线对照：T8 场景在 v100 上误改派（reassigned=1，缺陷复现）",
        r.reassigned === 1 && r.results.some((x) => x.outcome === "reassigned"),
        JSON.stringify(r));
    }
  } finally {
    await stopServer();
  }
  bus.close();
  console.log(`\n结果：${passes} 通过，${failures} 失败。`);
  { assert.equal((failures ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
}

main().catch((e) => {
  console.error("测试运行失败：", e);
  { assert.equal((1), 0, 'script section exit code (harness adaptation #1913)'); return; }
});
});

// ---- script section #77: test_console_kanban_title_truncate.mjs live ----
test("test_console_kanban_title_truncate.mjs (script section)", async () => {
/**
 * test_console_kanban_title_truncate.mjs — #756 任务看板长标题截断＋悬停全文。
 *
 * 看板任务卡片标题过长时单行截断加省略号，悬停显示完整标题（title 属性，
 * 与 #410 #17 项目文件名单行省略同款做法）；截断不影响筛选、排序与点击；
 * 390 宽移动端同样截断、无横向溢出。
 *
 * 纯静态 + 沙箱渲染断言：不联网、不起浏览器、不动现网文件。
 * 页面文件定位：CONSOLE_UI_HTML 环境变量优先；否则按仓库布局找
 *   ../console/console.html（现行控制台源码）
 *   或交付布局的 ../task-756/console-ui-756.html.b64（base64 解码后断言）
 *   或同目录 / 上级的 console-ui-756.html（.b64）明文。
 * 真实浏览器下的截断/溢出/悬停量测见任务 README（CDP 探针 + 截图）。
 *
 * 用法：node tests/test_console_kanban_title_truncate.mjs（仓库根目录下跑）
 * 退出码：0 = 全部通过；1 = 有检查失败；2 = 找不到页面文件。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));

function loadHtml() {
  const cands = [];
  if (process.env.CONSOLE_UI_HTML) cands.push(process.env.CONSOLE_UI_HTML);
  // 候选数组（同一解析器二选一；夹具预检按组算，任一存在即通过）：
  const CANDS = [
    path.resolve(HERE, "..", "console", "console.html"),
    path.resolve(HERE, "..", "task-756", "console-ui-756.html.b64"),
    path.resolve(HERE, "..", "task-756", "console-ui-756.html"),
    path.resolve(HERE, "console-ui-756.html.b64"),
    path.resolve(HERE, "console-ui-756.html"),
    path.resolve(HERE, "..", "console-ui-756.html"),
  ];
  cands.push(...CANDS);
  for (const p of cands) {
    if (!fs.existsSync(p)) continue;
    const raw = fs.readFileSync(p);
    const text = p.endsWith(".b64")
      ? Buffer.from(raw.toString("utf8").replace(/\s+/g, ""), "base64").toString("utf8")
      : raw.toString("utf8");
    if (text.includes("task-card__title")) return { file: p, html: text };
  }
  console.error("找不到页面文件， tried: " + cands.join(", "));
  { assert.equal((2), 0, 'script section exit code (harness adaptation #1913)'); return; }
}

const { file, html } = loadHtml();
console.log("页面文件：" + file);

const LONG_TITLE =
  "这是一个超过六十字的很长很长的任务标题用来验证看板截断行为是否正常工作不会溢出换行在三列与单列下都应单行省略悬停可见全文的";
assert.ok([...LONG_TITLE].length >= 60, "测试用长标题须 ≥60 字");
const SHORT_TITLE = "短标题冒烟";

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

// 1. 标题单行省略的 CSS 四件套齐全
test("CSS：.task-card__title .t 单行省略（nowrap + hidden + ellipsis + min-width:0）", () => {
  const m = html.match(/\.task-card__title\s+\.t\{([^}]*)\}/);
  assert.ok(m, "找不到 .task-card__title .t 规则");
  const rule = m[1];
  for (const decl of ["white-space:nowrap", "overflow:hidden", "text-overflow:ellipsis", "min-width:0"]) {
    assert.ok(rule.includes(decl), "缺少声明：" + decl + "，实际规则：" + rule);
  }
  assert.ok(!rule.includes("overflow-wrap:anywhere"), "旧的多行换行声明应已去掉");
});

// 2. 标题行仍是 flex 横排（截断不破坏行结构）
test("CSS：.task-card__title 仍为 flex 横排", () => {
  const m = html.match(/\.task-card__title\{([^}]*)\}/);
  assert.ok(m && m[1].includes("display:flex"), "标题行 display:flex 丢失");
});

// 3. 徽章与改派按钮不参与压缩（只压标题）
test("CSS：标题行内的徽章与改派按钮 flex-shrink:0", () => {
  const m = html.match(/\.task-card__title\s+\.btn,\s*\.task-card__title\s+\.badge\{([^}]*)\}/);
  assert.ok(m && m[1].includes("flex-shrink:0"), "缺少徽章/按钮不压缩规则");
});

// 4. taskLine：标题 span 带完整标题的 title 属性；卡片仍可点
test("JS：taskLine 的标题 span 有完整标题 title 属性，卡片保留 data-task 与点开提示", () => {
  assert.ok(
    html.includes('<span class="t" title="#${t.id} ${esc(t.title)}">#${t.id} ${esc(t.title)}</span>'),
    "taskLine 未给标题 span 加完整标题 title 属性",
  );
  assert.ok(html.includes('class="task-card" data-task="${t.id}" title="点开看轨迹"'),
    "任务卡片的 data-task / 点开看轨迹 title 丢失");
});

// 5. 项目页任务列表同款标题 span 也带 title（共用 .t 截断样式，不留无全文的截断）
test("JS：项目页任务列表的标题 span 同样带完整标题 title 属性", () => {
  const m = html.match(/const tasksHtml = p\.tasks\.length[\s\S]{0,400}?<span class="t"[^>]*>/);
  assert.ok(m && m[0].includes('title="#${t.id} ${esc(t.title)}"'),
    "项目页任务列表标题 span 未加完整标题 title 属性");
});

// 6. esc 转义双引号（title 属性值安全）
test("JS：esc 转义双引号，标题含引号也不会冲破 title 属性", () => {
  const m = html.match(/const esc = s => [^\n]*;/);
  assert.ok(m && m[0].includes(`'"':'&quot;'`), "esc 未转义双引号");
});

// 7. 未动其他卡片样式：结果仍 clamp 3 行，meta 仍可换行
test("CSS 回归：结果区仍 3 行 clamp，meta 区仍 flex-wrap", () => {
  assert.ok(html.includes(".task-card__result{") && html.includes("-webkit-line-clamp:3"),
    "结果区 3 行 clamp 被动了");
  const m = html.match(/\.task-card__meta\{([^}]*)\}/);
  assert.ok(m && m[1].includes("flex-wrap:wrap"), "meta 区 flex-wrap 丢失");
});

// 8. 沙箱实跑 taskLine：长标题全文同时出现在 title 属性与可见文本里，短标题不受影响
test("渲染：沙箱执行 taskLine，长/短标题全文都在 title 属性与文本里", () => {
  const start = html.indexOf("function taskLine(");
  const end = html.indexOf("function reassignTargets(");
  assert.ok(start > 0 && end > start, "找不到 taskLine 源码");
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const avatarHtml = () => "";
  const autoReassignedIds = new Set();
  // #784 起 taskLine 引用页级 bdBulkSelected（多选勾选集合）；沙箱里先定义
  // 一个同名空集合再求值，否则 ReferenceError（生产页上该变量始终在位）。
  // #850 起 taskLine 引用 hl/hlQ（搜索高亮）；沙箱给同义桩（无关键词时 hl=esc）
  const hl = (text) => esc(text);
  const taskLine = new Function("esc", "avatarHtml", "autoReassignedIds", "hl",
    "var bdBulkSelected = new Set(); var hlQ = '';" + html.slice(start, end) + "; return taskLine;")(esc, avatarHtml, autoReassignedIds, hl);
  const quoted = '带"引号"的' + LONG_TITLE;
  const outLong = taskLine({ id: 999, title: quoted, assignee: "worker-02" }, "指派 worker-02", undefined, true);
  assert.ok(outLong.includes('title="#999 ' + esc(quoted) + '"'),
    "长标题的 title 属性不是全文：\n" + outLong);
  assert.ok(outLong.includes("#999 " + esc(quoted) + "</span>"),
    "长标题可见文本被改动");
  assert.ok(outLong.includes("&quot;"), "标题里的双引号未转义");
  assert.ok(outLong.includes('data-reassign="999"'), "改派按钮丢失");
  const outShort = taskLine({ id: 1000, title: SHORT_TITLE, assignee: "worker-02" }, "指派 worker-02", undefined, false);
  assert.ok(outShort.includes('title="#1000 ' + SHORT_TITLE + '"'),
    "短标题 title 属性异常");
  assert.ok(outShort.includes("#1000 " + SHORT_TITLE + "</span>"), "短标题文本异常");
  assert.ok(!outShort.includes("data-reassign"), "未要求改派时不应出现改派按钮");
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log("PASS " + name); }
  catch (e) { failed++; console.log("FAIL " + name + "\n  " + String(e.message).split("\n").join("\n  ")); }
}
console.log(`\n${tests.length - failed}/${tests.length} 通过`);
if (failed) { assert.equal((1), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- script section #78: test_console_link_hover_867.mjs RETIRED hist=console-v113.html ----
(RUN_RETIRED_1913 ? test : test.skip)("test_console_link_hover_867.mjs (script section)", async () => {
// 任务 #867：可点文本悬停反馈统一。
// 用法：node tests/test_console_link_hover_867.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v112 基线路径可做对照（应至少 3 项失败）。
const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v113.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

const rules = new Map();
for (const m of cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (!sel) continue;
  rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
}
const rule = sel => rules.get(sel) || "";
const decl = (sel, prop) => {
  const m = rule(sel).match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  return m ? m[1].trim() : null;
};

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 全站实际存在的可点文本选择器（无 .link 类、无页签文字类；
// .crumb a 与 .diag-snap-row__dl 均为 <a>，由 a 规则覆盖）。
const BASE_SELS = ["a", ".link-button", ".member-card__name",
  ".fold-toggle__label", ".exc-row__label"];
const HOVER_SELS = [
  'a:not([aria-disabled="true"]):hover',
  ".link-button:not(:disabled):not([disabled]):hover",
  '.member-card__name:not([aria-disabled="true"]):hover',
  ".fold-toggle:not(:disabled):not([disabled]):hover .fold-toggle__label",
  '.exc-row:not([aria-disabled="true"]):hover .exc-row__label',
];

// 悬停一致：同一颜色令牌 + 同一下划线
check("各可点文本悬停颜色一致（均为 var(--accent)）",
  HOVER_SELS.every(s => decl(s, "color") === "var(--accent)"));
check("各可点文本悬停下划线一致（均为 underline）",
  HOVER_SELS.every(s => decl(s, "text-decoration") === "underline"));
check("悬停规则只动颜色与下划线（无底色/内边距/字号，不增高）",
  HOVER_SELS.every(s => {
    const props = [...rule(s).matchAll(/(?:^|;)\s*([a-z-]+)\s*:/g)].map(m => m[1]);
    return props.length > 0 && props.every(p => p === "color" || p === "text-decoration");
  }));

// 基态一致：无下划线（链接不再靠浏览器默认下划线，与按钮型文本一致）
check("各可点文本基态下划线一致（均为 none）",
  BASE_SELS.every(s => decl(s, "text-decoration") === "none"));
check("链接基态颜色为 var(--accent)（.crumb a/.diag-snap-row__dl 同享）",
  decl("a", "color") === "var(--accent)" && decl(".crumb a", "cursor") === "pointer");
check("无 .crumb a/.diag-snap-row__dl 专属悬停规则（统一走 a 悬停）",
  ![...rules.keys()].some(s => /(\.crumb a|\.diag-snap-row__dl)[^{]*:hover/.test(s)));

// 过渡一致：color .15s ease，与 .btn 既有过渡时长一致
check("各可点文本过渡一致（均为 color .15s ease）",
  BASE_SELS.every(s => decl(s, "transition") === "color .15s ease"));
check("过渡时长与 .btn 一致（.15s ease）",
  (decl(".btn", "transition") || "").includes("color .15s ease") &&
  BASE_SELS.every(s => (decl(s, "transition") || "").includes(".15s ease")));

// 禁用态无悬停：按钮型以 :not(:disabled):not([disabled]) 守卫，
// 非按钮型以 :not([aria-disabled="true"]) 守卫，且无未守卫的同类悬停规则
check("按钮型可点文本悬停带禁用守卫（.link-button/.fold-toggle）",
  HOVER_SELS[1].includes(":not(:disabled):not([disabled])") &&
  HOVER_SELS[3].includes(":not(:disabled):not([disabled])") &&
  decl(HOVER_SELS[1], "text-decoration") === "underline" &&
  decl(HOVER_SELS[3], "text-decoration") === "underline");
check("非按钮型可点文本悬停带 aria-disabled 守卫（a/成员名/异常行标签）",
  [HOVER_SELS[0], HOVER_SELS[2], HOVER_SELS[4]]
    .every(s => s.includes(':not([aria-disabled="true"])') &&
      decl(s, "text-decoration") === "underline"));
check("无未守卫的可点文本悬停规则（旧 .member-card__name:hover 等已清除）",
  ![...rules.keys()].some(s =>
    ["a:hover", ".link-button:hover", ".member-card__name:hover",
     ".fold-toggle:hover .fold-toggle__label",
     ".exc-row:hover .exc-row__label"].includes(s)));
check("禁用态样式保留（.link-button 禁用半透明+not-allowed，a aria-disabled not-allowed）",
  decl(".link-button:disabled,.link-button[disabled]", "opacity") === ".5" &&
  decl(".link-button:disabled,.link-button[disabled]", "cursor") === "not-allowed" &&
  decl('a[aria-disabled="true"]', "cursor") === "not-allowed");

// 全扫描：text-decoration 只出现在统一集合内，取值只有 none/underline
check("全站 text-decoration 只在统一集合内（基态 none/悬停 underline）",
  [...rules.entries()].every(([sel, body]) => {
    const m = body.match(/(?:^|;)\s*text-decoration\s*:\s*([^;]+)/);
    if (!m) return true;
    if (BASE_SELS.includes(sel)) return m[1].trim() === "none";
    if (HOVER_SELS.includes(sel)) return m[1].trim() === "underline";
    return false;
  }));

// 无新配色：CSS 十六进制色值集合不超出基线令牌集合
const BASE_HEX = new Set(["#f3f5f7", "#ffffff", "#eef1f5", "#fcfdfe", "#dbe1e9", "#242b34",
  "#5f6d7e", "#8b96a5", "#3f6188", "#3e7a5f", "#2f6b4f", "#a87f35", "#8a6420", "#ac4b3e",
  "#9c4234", "#000", "#fff", "#222", "#ccc"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
check("令牌本身未改（--accent）", css.includes("--accent:#3f6188"));

// 内联 JS 可编译
let jsOk = true, jsCount = 0;
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  if (!m[1].trim()) continue;
  jsCount++;
  try { new vm.Script(m[1]); } catch { jsOk = false; }
}
check(`内联 JS 可编译（${jsCount} 段）`, jsOk && jsCount > 0);

console.log(`\n${pass} 通过 / ${fail} 失败`);
{ assert.equal((fail ? 1 : 0), 0, 'script section exit code (harness adaptation #1913)'); return; }
});

// ---- framework section #79: test_console_live_inbox_journal.mjs RETIRED hist=server-v73.mjs ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_live_inbox_journal.mjs", async () => {
// 任务 #675：控制台实时收件箱改读 journal 合并，不再调 bus_inbox。
//
// 背景（已核实）：控制台 server.mjs 的 readDataLive 每 4 分钟调 bus_inbox
// （agent chovy），因 console 号令牌调不动 chovy 的收件箱必定抛
// AGENT_AUTH，messages 只能回落快照 base.messages；快照只在压实才重写，
// 安静期可滞后数小时（总管实测：快照 16:55Z，journal 里消息 #778/#779
// 已有全文）；journal 每 4 分钟还写两条 console.error（12:00–17:51Z
// 共 218 条）。journal 文件里有 messages.add 全文记录。
//
// 修法：readDataLive 不再调 bus_inbox；改为直接读 ghostbus-data.json.journal
// （与 journalIsNewer 同一文件、控制台同机可读），把 messages.add 的消息
// 按 id 去重合并进 base.messages（按 createdAt/id 排序，取最新 50 条，
// 与现有形状一致）；journal 缺失/解析失败时回落快照 messages 并记一条
// 可见日志；合并走现有 _liveCache（journal mtime/size 未变不重复解析）；
// 其余三路（agents/tasks/sync）与回落口径不变；绝不把 chovy 的令牌给
// console，也不改 bus_inbox 的 agent。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-live-inbox-journal.mjs）：
//   node --test tests/test_console_live_inbox_journal.mjs
// 换被测模块（同套测试跑 v73 基线，真新鲜度那条应失败）：
//   STATE_MODULE=../server-v73.mjs node --test tests/test_console_live_inbox_journal.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件；journal 桩就是数据文件同目录的 .journal 文件；
// 中转用本地桩 MCP 服务（GHOSTBUS_MCP_URL 指向它），不碰真实 A7A 与真实中转。
// 桩模拟令牌规则：bus_inbox 在 agent 为 chovy 且令牌不是 chovy 号时抛
// AGENT_AUTH（与生产中转 _requireAgent 一致）；测试用的 console 号令牌
// 是桩值 "stub-token"，chovy 号桩值 "chovy-token" 只是桩内占位符，
// 不是真实凭证，绝不用于生产。新实现根本不调 bus_inbox，所以桩里
// bus_inbox 永远不应被调用；v73 基线调它时按生产规则被拒，messages
// 回落快照——这正是基线对照里新鲜度失败的原因。
// （node:test，无外部依赖。）
const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-live-inbox-journal.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "live-inbox-675-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const JOURNAL_FILE = DATA_FILE + ".journal";
const REVIEWS_FILE = path.join(TMP, "reviews.json");
const SNAP_TIME = new Date(Date.UTC(2026, 11, 8, 2, 3, 43, 0));

const OLD_SEEN = "2026-12-08T02:02:00.000Z";
const NEW_SEEN = "2026-12-08T02:50:00.000Z";

// ---- 桩 MCP 服务：记录每次调用，可注入失败、可改 headSeq / 实时数据 ----
const CHOVY_TOKEN = "chovy-token";
const stub = {
  calls: {},
  failTool: null,
  failAll: false,
  headSeq: 4355,
  liveSeen: NEW_SEEN,
};
function liveAgents(seen = stub.liveSeen) {
  return [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
  ];
}
function liveTasks() {
  return [
    { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:00:00.000Z", updatedAt: "2026-12-08T02:50:00.000Z" },
    { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: "2026-12-08T02:01:00.000Z", updatedAt: "2026-12-08T02:01:00.000Z" },
    { id: 632, title: "t632", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:02:00.000Z", updatedAt: "2026-12-08T02:51:00.000Z" },
    { id: 633, title: "t633", assignee: "worker-02", status: "done", createdAt: "2026-12-08T02:03:00.000Z", updatedAt: "2026-12-08T02:52:00.000Z" },
  ];
}
function stubPayload(tool) {
  if (tool === "bus_agents") return { agents: liveAgents() };
  if (tool === "bus_list_tasks") return { tasks: liveTasks() };
  if (tool === "bus_sync") return { events: [], headSeq: stub.headSeq, truncated: false };
  throw new Error(`stub: unknown tool ${tool}`);
}
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload;
    try {
      const rpc = JSON.parse(body || "{}");
      const tool = rpc?.params?.name;
      const args = rpc?.params?.arguments || {};
      stub.calls[tool] = (stub.calls[tool] || 0) + 1;
      const errReply = (text) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
          result: { content: [{ type: "text", text }], isError: true } }));
      };
      if (stub.failAll) { errReply(`Error: stub ${tool} failed`); return; }
      // 令牌规则（与生产中转 _requireAgent 一致）：bus_inbox 读 chovy
      // 收件箱必须持 chovy 号令牌，console 号令牌（桩值 "stub-token"）
      // 调用时抛 AGENT_AUTH。新实现不调 bus_inbox，此分支只在跑 v73
      // 基线时被命中。
      if (tool === "bus_inbox" && args.agent === "chovy" && args.token !== CHOVY_TOKEN) {
        errReply("Error: agent token required or wrong for: chovy (AGENT_AUTH)");
        return;
      }
      if (stub.failTool === tool) { errReply(`Error: stub ${tool} failed`); return; }
      payload = stubPayload(tool);
    } catch (e) {
      res.writeHead(500); res.end(String(e.message)); return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ type: "text", text: JSON.stringify(payload) }], isError: false } }));
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const MCP_URL = `http://127.0.0.1:${server.address().port}/mcp`;
after(() => new Promise((resolve) => server.close(resolve)));

// ---- 桩快照数据（旧） ----
function stubData(lastSeen = OLD_SEEN) {
  return {
    agents: [
      { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
      { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
      { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
    ],
    tasks: [
      { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:00:00.000Z", updatedAt: "2026-12-08T02:00:00.000Z" },
      { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: "2026-12-08T02:01:00.000Z", updatedAt: "2026-12-08T02:01:00.000Z" },
    ],
    messages: [
      { id: 1, from: "chovy", to: "worker-01", createdAt: "2026-12-08T02:00:00.000Z", body: "old snapshot msg" },
      { id: 2, from: "worker-01", to: "chovy", createdAt: "2026-12-08T02:01:00.000Z", body: "second snapshot msg" },
    ],
    events: [
      { seq: 4325, at: "2026-12-08T02:00:00.000Z", actor: "chovy", type: "message.send", summary: "snapshot event 4325" },
    ],
    files: {},
    seq: 4325,
    workspace: "test-ws",
  };
}
function seed(lastSeen = OLD_SEEN) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(stubData(lastSeen)));
  if (fs.existsSync(JOURNAL_FILE)) fs.unlinkSync(JOURNAL_FILE);
  fs.utimesSync(DATA_FILE, SNAP_TIME, SNAP_TIME);
}
function reset() {
  mod.clearStateSlimCache();
  stub.calls = {};
  stub.failTool = null;
  stub.failAll = false;
  stub.headSeq = 4355;
  stub.liveSeen = NEW_SEEN;
  seed();
}
// ---- journal 桩：按生产 JournalStore 格式写 NDJSON 记录 ----
// 首行 {v:1, base} 头；每条记录 {v:1, gen, a:{...}, sum}，sum 为
// sha256(JSON.stringify({v, gen, a})).slice(0, 16)。
function journalSum(payload) {
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 16);
}
function journalRecord(gen, a) {
  const payload = { v: 1, gen, a };
  return JSON.stringify({ ...payload, sum: journalSum(payload) });
}
function writeJournal(records) {
  const lines = [JSON.stringify({ v: 1, base: 4325 }), ...records];
  fs.writeFileSync(JOURNAL_FILE, lines.join("\n") + "\n");
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs > fs.statSync(DATA_FILE).mtimeMs,
    "journal 桩的 mtime 必须晚于快照，即 journal 比快照新");
}
function msg(id, createdAt, body) {
  return { id, from: "chovy", to: "worker-01", createdAt, body };
}
function totalCalls() {
  return Object.values(stub.calls).reduce((a, b) => a + b, 0);
}
function agentOf(state, name) { return state.agents.find((a) => a.name === name); }
function idsOf(list) { return list.map((m) => m.id); }

seed();
fs.writeFileSync(REVIEWS_FILE, JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
fs.writeFileSync(path.join(TMP, "templates.json"), JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "alerts-history.json"), JSON.stringify([]));
fs.writeFileSync(path.join(TMP, "relay-key.txt"), "stub-key");
fs.writeFileSync(path.join(TMP, "console-agent-token.txt"), "stub-token");
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
fs.writeFileSync(path.join(wsroot, "a.txt"), "x");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
process.env.GHOSTBUS_MCP_URL = MCP_URL;
process.env.RELAY_KEY_FILE = path.join(TMP, "relay-key.txt");
process.env.CONSOLE_AGENT_TOKEN_FILE = path.join(TMP, "console-agent-token.txt");
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
const mod = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);
const { buildState, buildStateLive, readDataLive } = mod;

test("1 新鲜度：journal 里 #778/#779 合并进 live，快照旧消息仍在", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [
    msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778"),
    msg(779, "2026-12-08T02:56:00.000Z", "journal msg 779"),
  ] } })]);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [1, 2, 778, 779],
    "journal 的 messages.add 必须合并进 live.messages，快照消息保留");
  assert.equal(live.messages.find((m) => m.id === 778).body, "journal msg 778");
  assert.equal(live.seq, 4355, "seq 仍取 bus_sync 的 headSeq");
  assert.equal(agentOf({ agents: live.agents }, "worker-01").lastSeenAt, NEW_SEEN);
  // 同一条经 buildStateLive 也可见（/api/state 只取前 10 条，此处共 4 条）。
  const state = await buildStateLive(null);
  assert.ok(state.messages.some((m) => m.id === 778), "buildStateLive 也应含 journal 消息 778");
  assert.ok(state.messages.some((m) => m.id === 779), "buildStateLive 也应含 journal 消息 779");
});

test("2 id 去重：journal 版覆盖快照同 id，同一 id 在两条记录里取后者", async () => {
  reset();
  writeJournal([
    journalRecord(4326, { messages: { add: [msg(1, "2026-12-08T02:54:00.000Z", "journal version of 1")] } }),
    journalRecord(4327, { messages: { add: [msg(1, "2026-12-08T02:55:00.000Z", "journal version of 1 newer")] } }),
  ]);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [2, 1],
    "同 id 只留一条：快照 id 1 被 journal 版覆盖，按 createdAt 排在 id 2 之后");
  assert.equal(live.messages.filter((m) => m.id === 1).length, 1, "id 1 不得重复出现");
  assert.equal(live.messages.find((m) => m.id === 1).body, "journal version of 1 newer",
    "同一 id 在两条 journal 记录里出现时以后一条为准");
});

test("3 排序与截断 50：60 条 journal 消息只取最新 50 条，按 createdAt/id 升序", async () => {
  reset();
  const adds = [];
  for (let i = 0; i < 60; i++) {
    const id = 100 + i;
    adds.push(msg(id, `2026-12-08T03:${String(i).padStart(2, "0")}:00.000Z`, `journal msg ${id}`));
  }
  writeJournal([journalRecord(4326, { messages: { add: adds } })]);
  const live = await readDataLive();
  assert.equal(live.messages.length, 50, "合并后只取最新 50 条");
  assert.deepEqual(idsOf(live.messages).slice(0, 3), [110, 111, 112],
    "截断后最旧的应是 id 110（快照 id 1/2 与 journal 前 10 条被截掉）");
  assert.equal(live.messages[49].id, 159, "最新的应是 id 159");
  const times = live.messages.map((m) => Date.parse(m.createdAt));
  assert.ok(times.every((t, i) => i === 0 || times[i - 1] <= t), "必须按 createdAt 升序");
});

test("4 journal 为空时回落快照 messages，其余三路仍实时", async () => {
  reset();
  fs.writeFileSync(JOURNAL_FILE, "");
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs > fs.statSync(DATA_FILE).mtimeMs);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [1, 2], "空 journal 时 messages 为快照值");
  assert.equal(live.seq, 4355, "空 journal 时 seq 仍取实时 headSeq");
  assert.equal(agentOf({ agents: live.agents }, "worker-01").lastSeenAt, NEW_SEEN);
  assert.equal(live.tasks.length, 4, "空 journal 时 tasks 仍是实时的");
});

test("5 journal 缺失走原路径：不调中转，返回快照", async () => {
  reset();
  assert.ok(!fs.existsSync(JOURNAL_FILE));
  const live = await readDataLive();
  assert.equal(totalCalls(), 0, "无 journal 时不得调用任何实时接口");
  assert.deepEqual(idsOf(live.messages), [1, 2]);
  assert.equal(live.seq, 4325);
});

test("6 journal 损坏时回落快照 messages、记一条可见日志，其余三路仍实时", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } })]);
  fs.appendFileSync(JOURNAL_FILE, "{broken json\n");
  const errors = [];
  const origError = console.error;
  console.error = (...a) => { errors.push(a.map(String).join(" ")); };
  try {
    const live = await readDataLive();
    assert.deepEqual(idsOf(live.messages), [1, 2], "journal 损坏时 messages 必须回落快照值");
    assert.equal(live.seq, 4355, "journal 损坏时 seq 仍取实时 headSeq");
    assert.equal(live.tasks.length, 4, "journal 损坏时 tasks 仍是实时的");
    assert.ok(!idsOf(live.messages).includes(778), "journal 损坏时不得用其中任何消息");
  } finally {
    console.error = origError;
  }
  assert.equal(errors.length, 1, "journal 解析失败必须记一条可见日志");
  assert.match(errors[0], /journal/i, "日志应指明是 journal 失败");
});

test("7 旧快照消息保留：journal 只有新消息时快照消息一条不少", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [
    msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778"),
  ] } })]);
  const live = await readDataLive();
  assert.ok(live.messages.some((m) => m.id === 1 && m.body === "old snapshot msg"), "快照 id 1 必须保留");
  assert.ok(live.messages.some((m) => m.id === 2 && m.body === "second snapshot msg"), "快照 id 2 必须保留");
});

test("8 不再调 bus_inbox：实时刷新只调 agents/tasks/sync 各一次", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } })]);
  await buildStateLive(null);
  assert.deepEqual(
    { a: stub.calls.bus_agents, t: stub.calls.bus_list_tasks,
      i: stub.calls.bus_inbox, s: stub.calls.bus_sync },
    { a: 1, t: 1, i: undefined, s: 1 },
    "readDataLive 不得再调 bus_inbox，其余三路各调一次");
  const live = await readDataLive();
  assert.equal(stub.calls.bus_inbox, undefined, "第二次刷新（缓存命中）也不得调 bus_inbox");
  assert.ok(idsOf(live.messages).includes(778));
});

test("9 _liveCache：journal mtime/size 未变不重复解析", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg A")] } })]);
  const first = await readDataLive();
  assert.ok(idsOf(first.messages).includes(778));
  const firstCalls = { ...stub.calls };
  const second = await readDataLive();
  assert.equal(second, first, "journal 未变时第二次应直接返回缓存对象");
  assert.deepEqual(stub.calls, firstCalls, "journal 未变时不得重复调中转");
  // 同尺寸、同 mtime 改写 journal 内容：缓存键不变，不得重新解析。
  const jst = fs.statSync(JOURNAL_FILE);
  const replacement = [JSON.stringify({ v: 1, base: 4325 }),
    journalRecord(4326, { messages: { add: [msg(779, "2026-12-08T02:55:00.000Z", "journal msg B")] } })].join("\n") + "\n";
  assert.equal(Buffer.byteLength(replacement), jst.size, "改写前 journal 内容必须等长，缓存键才不变");
  fs.writeFileSync(JOURNAL_FILE, replacement);
  // 用浮点秒恢复 mtime（Date 只到毫秒，会丢亚毫秒精度、缓存键就变了）。
  fs.utimesSync(JOURNAL_FILE, jst.atimeMs / 1000, jst.mtimeMs / 1000);
  assert.equal(fs.statSync(JOURNAL_FILE).mtimeMs, jst.mtimeMs, "改写后 journal mtime 必须与原来完全一致");
  assert.equal(fs.statSync(JOURNAL_FILE).size, jst.size, "改写后 journal 体积必须与原来一致");
  const third = await readDataLive();
  assert.equal(third, first, "journal mtime/size 未变时改写内容也不得重新解析");
  assert.ok(idsOf(third.messages).includes(778), "缓存命中的消息仍是旧的 778");
  assert.ok(!idsOf(third.messages).includes(779), "改写后的 779 不得出现在缓存命中结果里");
  assert.deepEqual(stub.calls, firstCalls, "缓存命中时不得重复调中转");
});

test("10 同步 buildState 不变：journal 新时同步路径仍返回快照消息", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } })]);
  const snap = buildState(null);
  assert.deepEqual([...idsOf(snap.messages)].sort((a, b) => a - b), [1, 2],
    "同步 buildState 只读快照，不得悄悄走 journal 合并（buildState 的 messages 本就按 createdAt 倒序）");
  assert.equal(snap.seq, 4325);
});

test("11 journal 里非 messages 记录被忽略：tasks 的 add 不影响收件箱", async () => {
  reset();
  writeJournal([
    journalRecord(4326, { tasks: { add: [{ id: 999, title: "t999", assignee: "worker-01", status: "queued" }] } }),
    journalRecord(4327, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } }),
  ]);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [1, 2, 778], "非 messages 的 journal 记录不得影响收件箱");
  assert.ok(!live.tasks.some((t) => t.id === 999), "journal 的 tasks add 也不得混进实时 tasks（tasks 仍走 bus_list_tasks）");
});
});

// ---- framework section #80: test_console_live_read.mjs RETIRED hist=server-v67.mjs ----
(RUN_RETIRED_1913 ? describe : describe.skip)("test_console_live_read.mjs", async () => {
// 任务 #635：控制台快照滞后修返工——bus_inbox 失败不得拖垮实时分支。
//
// 背景：#634 返工（P0）。#634 的修法在桩测试里 10/10、同套在 v67 与
// #630 版上 1 过 9 失败，杀伤力没问题；但按原样部署到生产等于没修：
// 中转 core.mjs 的 _inbox（812 行）调 _requireAgent（661–668 行），
// 要求令牌与被读的 agent 匹配，否则抛 agent token required or wrong
// for: chovy（666 行）；控制台 busCall 用 console 号令牌，所以
// bus_inbox(agent chovy) 在生产上必定抛 AGENT_AUTH；#634 把四个实时
// 调用包在一个 Promise.all 里，任一失败整体回落快照——等于每次都回落
// 快照，lastSeen 照样冻结。总管任务书 #634 写 bus_inbox 覆盖 messages
// 是规格错，不是实现错。
// 返工（起点是 task-634/server-live-read.mjs）：四个实时调用改为各自
// 独立失败（Promise.allSettled）。agents / tasks / sync 三者仍是必需的，
// 任一失败或形状不对则整体回落快照；bus_inbox 单独失败时，只 messages
// 回落快照，agents / tasks / seq 仍用实时数据。绝不把 chovy 的令牌给
// console，也绝不把 bus_inbox 的 agent 改成 console。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-live-read-v2.mjs）：
//   node --test tests/test_console_live_read.mjs
// 换被测模块（同套测试跑 v67 基线、#630 版或 #634 版，真新鲜度那条应失败）：
//   STATE_MODULE=../../task-630/server-v67.mjs node --test tests/test_console_live_read.mjs
//   STATE_MODULE=../../task-630/server-journal-cache-fix.mjs node --test tests/test_console_live_read.mjs
//   STATE_MODULE=../../task-634/server-live-read.mjs node --test tests/test_console_live_read.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件；journal 桩就是数据文件同目录的 .journal 文件；
// 中转用本地桩 MCP 服务（GHOSTBUS_MCP_URL 指向它），不碰真实 A7A 与真实中转。
// 桩模拟令牌规则：bus_inbox 在 agent 为 chovy 且令牌不是 chovy 号时抛
// AGENT_AUTH（与生产中转 _requireAgent 一致）；测试用的 console 号令牌
// 是桩值 "stub-token"，chovy 号桩值 "chovy-token" 只是桩内占位符，
// 不是真实凭证，绝不用于生产。因此桩里 bus_inbox(agent chovy) 用
// console 号令牌调用时永远失败，messages 总是回落快照——这正是生产
// 行为；第 1、9 项的 messages 断言相应取快照值（见 #635）。
// （node:test，无外部依赖。）
const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-live-read-v2.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "live-read-634-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const JOURNAL_FILE = DATA_FILE + ".journal";
const REVIEWS_FILE = path.join(TMP, "reviews.json");
const SNAP_TIME = new Date(Date.UTC(2026, 11, 8, 2, 3, 43, 0));

const OLD_SEEN = "2026-12-08T02:02:00.000Z";
const NEW_SEEN = "2026-12-08T02:50:00.000Z";
const NEWER_SEEN = "2026-12-08T02:55:00.000Z";

// ---- 桩 MCP 服务：记录每次调用，可注入失败、可改 headSeq / 实时数据 ----
// #635：桩模拟中转令牌规则——bus_inbox 在 agent 为 chovy 且令牌不是
// chovy 号时抛 AGENT_AUTH（与生产中转 _requireAgent 一致）。测试用的
// console 号令牌是桩值 "stub-token"（见下 console-agent-token.txt），
// "chovy-token" 只是桩内占位符，不是真实凭证，绝不用于生产。
const CHOVY_TOKEN = "chovy-token";
const stub = {
  calls: {},
  failTool: null,
  failAll: false,
  headSeq: 4355,
  liveSeen: NEW_SEEN,
};
function liveAgents(seen = stub.liveSeen) {
  return [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
  ];
}
function liveTasks() {
  return [
    { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:00:00.000Z", updatedAt: "2026-12-08T02:50:00.000Z" },
    { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: "2026-12-08T02:01:00.000Z", updatedAt: "2026-12-08T02:01:00.000Z" },
    { id: 632, title: "t632", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:02:00.000Z", updatedAt: "2026-12-08T02:51:00.000Z" },
    { id: 633, title: "t633", assignee: "worker-02", status: "done", createdAt: "2026-12-08T02:03:00.000Z", updatedAt: "2026-12-08T02:52:00.000Z" },
  ];
}
function liveMessages() {
  return [
    { id: 707, from: "chovy", to: "worker-01", createdAt: "2026-12-08T02:55:00.000Z", body: "live msg from chovy" },
    { id: 706, from: "worker-01", to: "chovy", createdAt: "2026-12-08T02:54:00.000Z", body: "live msg to chovy" },
  ];
}
function stubPayload(tool) {
  if (tool === "bus_agents") return { agents: liveAgents() };
  if (tool === "bus_list_tasks") return { tasks: liveTasks() };
  if (tool === "bus_inbox") return { messages: liveMessages() };
  if (tool === "bus_sync") return { events: [], headSeq: stub.headSeq, truncated: false };
  throw new Error(`stub: unknown tool ${tool}`);
}
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload;
    try {
      const rpc = JSON.parse(body || "{}");
      const tool = rpc?.params?.name;
      const args = rpc?.params?.arguments || {};
      stub.calls[tool] = (stub.calls[tool] || 0) + 1;
      const errReply = (text) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
          result: { content: [{ type: "text", text }], isError: true } }));
      };
      if (stub.failAll) { errReply(`Error: stub ${tool} failed`); return; }
      // #635 (c)：令牌规则——bus_inbox 读 chovy 收件箱必须持 chovy 号令牌，
      // console 号令牌（桩值 "stub-token"）调用时抛 AGENT_AUTH，与生产一致。
      if (tool === "bus_inbox" && args.agent === "chovy" && args.token !== CHOVY_TOKEN) {
        errReply("Error: agent token required or wrong for: chovy (AGENT_AUTH)");
        return;
      }
      if (stub.failTool === tool) { errReply(`Error: stub ${tool} failed`); return; }
      payload = stubPayload(tool);
    } catch (e) {
      res.writeHead(500); res.end(String(e.message)); return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ type: "text", text: JSON.stringify(payload) }], isError: false } }));
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const MCP_URL = `http://127.0.0.1:${server.address().port}/mcp`;
after(() => new Promise((resolve) => server.close(resolve)));

// ---- 桩快照数据（旧） ----
function stubData(lastSeen = OLD_SEEN) {
  return {
    agents: [
      { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
      { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
      { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
    ],
    tasks: [
      { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:00:00.000Z", updatedAt: "2026-12-08T02:00:00.000Z" },
      { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: "2026-12-08T02:01:00.000Z", updatedAt: "2026-12-08T02:01:00.000Z" },
    ],
    messages: [
      { id: 1, from: "chovy", to: "worker-01", createdAt: "2026-12-08T02:00:00.000Z", body: "old snapshot msg" },
    ],
    events: [
      { seq: 4325, at: "2026-12-08T02:00:00.000Z", actor: "chovy", type: "message.send", summary: "snapshot event 4325" },
    ],
    files: {},
    seq: 4325,
    workspace: "test-ws",
  };
}
function seed(lastSeen = OLD_SEEN) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(stubData(lastSeen)));
  if (fs.existsSync(JOURNAL_FILE)) fs.unlinkSync(JOURNAL_FILE);
  fs.utimesSync(DATA_FILE, SNAP_TIME, SNAP_TIME);
}
function reset() {
  mod.clearStateSlimCache();
  stub.calls = {};
  stub.failTool = null;
  stub.failAll = false;
  stub.headSeq = 4355;
  stub.liveSeen = NEW_SEEN;
  seed();
}
function writeJournalNew() {
  fs.writeFileSync(JOURNAL_FILE, '{"seq":4326,"type":"task.claim"}\n');
  // journal mtime 即写入时刻（晚于快照的 02:03:43Z），即“journal 比快照新”。
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs > fs.statSync(DATA_FILE).mtimeMs);
}
function totalCalls() {
  return Object.values(stub.calls).reduce((a, b) => a + b, 0);
}
function agentOf(state, name) { return state.agents.find((a) => a.name === name); }

seed();
fs.writeFileSync(REVIEWS_FILE, JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
fs.writeFileSync(path.join(TMP, "templates.json"), JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "alerts-history.json"), JSON.stringify([]));
fs.writeFileSync(path.join(TMP, "relay-key.txt"), "stub-key");
fs.writeFileSync(path.join(TMP, "console-agent-token.txt"), "stub-token");
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
fs.writeFileSync(path.join(wsroot, "a.txt"), "x");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
process.env.GHOSTBUS_MCP_URL = MCP_URL;
process.env.RELAY_KEY_FILE = path.join(TMP, "relay-key.txt");
process.env.CONSOLE_AGENT_TOKEN_FILE = path.join(TMP, "console-agent-token.txt");
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
const mod = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);
const { buildState, buildStateLive, readDataLive } = mod;
// 注意：此处不做顶层断言——在 v67 / #630 版上 buildStateLive 未导出，
// 调用它的各条测试会各自以 TypeError 失败（其中第 1 条真新鲜度必失败），
// 而只用同步 buildState 的第 8 条仍应通过，正好说明旧版只缺实时分支。

test("1 真新鲜度：快照旧、journal 新时返回新 lastSeen（#634 主项，在 v67 与 #630 版上失败）", async () => {
  reset();
  const snap = await buildStateLive(null);
  assert.equal(agentOf(snap, "worker-01").lastSeenAt, OLD_SEEN);
  assert.equal(snap.seq, 4325);
  writeJournalNew();
  const live = await buildStateLive(null);
  const w = agentOf(live, "worker-01");
  assert.equal(w.lastSeenAt, NEW_SEEN,
    "快照旧加 journal 新时必须读到实时新 lastSeen 02:50，而不是快照的 02:02 旧值");
  assert.equal(live.seq, 4355, "seq 必须取 bus_sync 的 headSeq，而不是冻结的快照 seq");
  assert.equal(live.counts.done, 3, "实时 tasks 应覆盖快照：done 由 1 变 3");
  assert.equal(live.counts.total, 4);
  // #635：桩模拟令牌规则，bus_inbox(agent chovy) 用 console 号令牌调用时
  // 永远抛 AGENT_AUTH（与生产一致），messages 回落快照值；这正是 (a) 的场景。
  assert.ok(live.messages.some((m) => m.body === "old snapshot msg"),
    "bus_inbox 失败时 messages 必须回落快照值");
  assert.ok(!live.messages.some((m) => m.body === "live msg from chovy"),
    "bus_inbox 失败时 messages 不得是实时收件箱内容");
});

test("2 实时分支覆盖热字段，events 与 relayFiles 仍用快照", async () => {
  reset();
  writeJournalNew();
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, NEW_SEEN);
  assert.equal(live.seq, 4355);
  assert.deepEqual(live.events.map((e) => e.seq), [4325],
    "events 列表仍用快照，不被 bus_sync 的事件覆盖");
  assert.equal(live.events[0].summary, "snapshot event 4325");
  assert.equal(live.workspace, "test-ws", "workspace 仍用快照");
  assert.deepEqual(live.relayFiles, (await buildState(null)).relayFiles,
    "relayFiles 仍用快照，与同步快照路径一致");
});

test("3 实时调用失败回落快照：bus_agents 失败时不抛错、返回旧数据", async () => {
  reset();
  writeJournalNew();
  stub.failTool = "bus_agents";
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN, "实时失败应回落快照旧值");
  assert.equal(live.seq, 4325, "实时失败时 seq 仍为快照 seq");
  assert.equal(live.counts.done, 1);
});

test("4 无 journal 走原路径：不调中转，返回快照", async () => {
  reset();
  assert.ok(!fs.existsSync(JOURNAL_FILE));
  const live = await buildStateLive(null);
  assert.equal(totalCalls(), 0, "无 journal 时不得调用任何实时接口");
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN);
  assert.equal(live.seq, 4325);
});

test("5 journal 比快照旧走原路径：压实后快照已赶上时不调中转", async () => {
  reset();
  fs.writeFileSync(JOURNAL_FILE, '{"seq":4326}\n');
  const old = new Date(Date.UTC(2026, 11, 8, 2, 0, 0, 0));
  fs.utimesSync(JOURNAL_FILE, old, old);
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs < fs.statSync(DATA_FILE).mtimeMs);
  const live = await buildStateLive(null);
  assert.equal(totalCalls(), 0, "journal 不比快照新时不得调用实时接口");
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN);
});

test("6 缓存按 headSeq 键控：同 headSeq 不重复调中转，headSeq 变了才重拉", async () => {
  reset();
  writeJournalNew();
  await buildStateLive(null);
  const firstCalls = { ...stub.calls };
  assert.equal(firstCalls.bus_agents, 1);
  assert.equal(firstCalls.bus_list_tasks, 1);
  assert.equal(firstCalls.bus_inbox, 1);
  assert.equal(firstCalls.bus_sync, 1);
  const second = await buildStateLive(null);
  assert.deepEqual(stub.calls, firstCalls, "同 headSeq 且 journal 未变时不得重复调中转");
  assert.equal(agentOf(second, "worker-01").lastSeenAt, NEW_SEEN);
  // 中转前进：headSeq 4356，journal 再追加，实时 lastSeen 变为 02:55。
  stub.headSeq = 4356;
  stub.liveSeen = NEWER_SEEN;
  fs.appendFileSync(JOURNAL_FILE, '{"seq":4356,"type":"task.complete"}\n');
  const third = await buildStateLive(null);
  assert.equal(stub.calls.bus_agents, 2, "headSeq 变了应重新拉取");
  assert.equal(agentOf(third, "worker-01").lastSeenAt, NEWER_SEEN);
  assert.equal(third.seq, 4356);
});

test("7 形状不变：buildStateLive 与同步 buildState 返回的键完全一致", async () => {
  reset();
  writeJournalNew();
  const live = await buildStateLive(null);
  const snap = await buildState(null);
  assert.deepEqual(Object.keys(live).sort(), Object.keys(snap).sort());
  assert.deepEqual(Object.keys(agentOf(live, "worker-01")).sort(),
    Object.keys(agentOf(snap, "worker-01")).sort());
  assert.deepEqual(Object.keys(live.counts).sort(), Object.keys(snap.counts).sort());
  assert.deepEqual(Object.keys(live.relayFiles).sort(), Object.keys(snap.relayFiles).sort());
});

test("8 同步 buildState 不变：journal 新时同步路径仍返回快照旧数据", () => {
  reset();
  writeJournalNew();
  const snap = buildState(null);
  assert.equal(agentOf(snap, "worker-01").lastSeenAt, OLD_SEEN,
    "同步 buildState 只读快照，不得悄悄走实时分支");
  assert.equal(snap.seq, 4325);
});

test("9 readDataLive 直接断言：覆盖热字段、保留快照 events/files，无 journal 返回快照对象", async () => {
  reset();
  writeJournalNew();
  const live = await readDataLive();
  assert.equal(live.agents[0].lastSeenAt, NEW_SEEN);
  assert.equal(live.tasks.length, 4);
  // #635：桩里 bus_inbox(agent chovy) 用 console 号令牌必抛 AGENT_AUTH，
  // messages 回落快照值（"old snapshot msg"），agents/tasks/seq 仍是实时的。
  assert.equal(live.messages[0].body, "old snapshot msg");
  assert.equal(live.seq, 4355);
  assert.deepEqual(live.events, stubData().events, "events 仍为快照");
  reset();
  const snap = await readDataLive();
  assert.equal(snap.agents[0].lastSeenAt, OLD_SEEN);
  assert.equal(totalCalls(), 0, "无 journal 时 readDataLive 不调中转");
});

test("10 一次 bus_list_tasks 调用返回全量任务：无分页循环", async () => {
  reset();
  writeJournalNew();
  await buildStateLive(null);
  assert.equal(stub.calls.bus_list_tasks, 1, "每刷新一次只调一次 bus_list_tasks，不得分页循环");
  const live = await buildStateLive(null);
  assert.equal(live.counts.total, 4, "一次调用返回的任务即全量");
  assert.equal(stub.calls.bus_list_tasks, 1, "headSeq 缓存命中时不再调 bus_list_tasks");
});

// ---- #635 新增（返工）：bus_inbox 失败不得拖垮实时分支 ----
test("11 (a) bus_inbox 抛错时新鲜度仍成立：agents/tasks/seq 新、messages 为快照值", async () => {
  reset();
  writeJournalNew();
  stub.failTool = "bus_inbox";
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, NEW_SEEN,
    "bus_inbox 失败也不得拖垮实时分支：agents 仍应是实时的");
  assert.equal(live.seq, 4355, "bus_inbox 失败时 seq 仍应取实时 headSeq");
  assert.equal(live.counts.done, 3, "bus_inbox 失败时 tasks 仍应是实时的");
  assert.equal(live.counts.total, 4);
  assert.ok(live.messages.some((m) => m.body === "old snapshot msg"),
    "bus_inbox 失败时 messages 必须回落快照值");
  assert.deepEqual(
    { a: stub.calls.bus_agents, t: stub.calls.bus_list_tasks,
      i: stub.calls.bus_inbox, s: stub.calls.bus_sync },
    { a: 1, t: 1, i: 1, s: 1 },
    "四个实时调用各自独立：bus_inbox 失败也不得阻止其余三个被调用");
});

test("12 (b) 四个调用全失败时回落快照：不抛错、返回旧数据", async () => {
  reset();
  writeJournalNew();
  stub.failAll = true;
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN, "全失败时应回落快照旧值");
  assert.equal(live.seq, 4325, "全失败时 seq 仍为快照 seq");
  assert.equal(live.counts.done, 1);
  assert.equal(live.counts.total, 2);
  assert.deepEqual(
    { a: stub.calls.bus_agents, t: stub.calls.bus_list_tasks,
      i: stub.calls.bus_inbox, s: stub.calls.bus_sync },
    { a: 1, t: 1, i: 1, s: 1 },
    "全失败时四个调用仍各尝试一次（allSettled 不短路），再整体回落");
});

test("13 (c) 桩模拟令牌规则：bus_inbox 读 chovy 收件箱必须持 chovy 号令牌", async () => {
  reset(); // 清掉第 12 项的 failAll，保证桩恢复正常
  async function stubRpc(tool, args) {
    const res = await fetch(MCP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: tool, arguments: args } }),
    });
    return res.json();
  }
  // console 号令牌（桩值 "stub-token"，与测试用的 console-agent-token.txt 一致）
  // 读 chovy 收件箱：必须抛 AGENT_AUTH，与生产中转 _requireAgent 一致。
  const asConsole = await stubRpc("bus_inbox", { agent: "chovy", token: "stub-token" });
  assert.equal(asConsole.result.isError, true, "console 号令牌读 chovy 收件箱必须被拒");
  assert.match(String(asConsole.result.content[0].text), /AGENT_AUTH/,
    "拒因必须是 AGENT_AUTH（agent token required or wrong for: chovy）");
  // 持 chovy 号令牌（桩占位符 "chovy-token"，非真实凭证）时允许。
  const asChovy = await stubRpc("bus_inbox", { agent: "chovy", token: CHOVY_TOKEN });
  assert.ok(!asChovy.result.isError, "chovy 号令牌读 chovy 收件箱应允许");
  assert.ok(Array.isArray(JSON.parse(asChovy.result.content[0].text).messages));
  // console 号令牌读自己的收件箱允许（规则只针对被读的 agent）。
  const own = await stubRpc("bus_inbox", { agent: "console", token: "stub-token" });
  assert.ok(!own.result.isError, "console 号令牌读 console 自己的收件箱应允许");
});
});
