// test_console_usage_member_paging_660.mjs — 用量页分页与成员详情折叠测试（任务 #782）。
// 桩服务（127.0.0.1）+ chrome-headless-shell 经 CDP 断言，不联网、不碰现网。
// 桩数据：80 条动态（用量页满数据）、成员详情 3 进行中 / 12 已完成 / 10 消息。
// 新版在 /，基线 v92 在 /baseline（同一桩数据，供对照与展开一致性比较）。
// 运行：node --test tests/test_console_usage_member_paging_660.mjs
// （与 console-ui-660.html / console-v92-relay.html 放同一任务目录即可；
// 基线全量对照：TEST_HTML=console-v92-relay.html 时预期 5 项失败、2 项通过
// （通过的是与改动无关的 390 横向溢出项与「基线对照」项），证明测试能检出改动）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.TEST_HTML || "console-ui-660.html";
const NEW_FILE = path.join(HERE, "..", "work", "console-ui-660.html");
const BASE_FILE = path.join(HERE, "..", "work", "console-v92-relay.html");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const NOW = Date.now();
const EVENTS = Array.from({ length: 80 }, (_, i) => {
  const n = i + 1;
  return { seq: n, type: "task.create", actor: n % 2 ? "worker-01" : "worker-02",
    at: new Date(NOW - (80 - n) * 60000).toISOString(),
    summary: `动态事件 ${String(n).padStart(3, "0")}` };
});
const STATE = {
  seq: 999, counts: { total: 15, queued: 3, claimed: 3, done: 9, cancelled: 0 },
  agents: [
    { name: "worker-01", displayName: "worker-01", present: true, role: "member", avatarUrl: null, currentTasks: [] },
    { name: "worker-02", displayName: "worker-02", present: true, role: "member", avatarUrl: null, currentTasks: [] },
  ],
  usage: { alert_at_pct: 80, members: [
    { name: "worker-01", week_pct: 46, extra: "剩余 54%", reset: "2026-12-14 09:00", asof: "2026-12-09 19:00" },
    { name: "worker-02", week_pct: 20, extra: "剩余 80%", reset: "2026-12-14 09:00", asof: "2026-12-09 19:00" },
  ] },
  events: EVENTS, queued: [], claimed: [], done: [],
};
const task = (id, done) => ({ id, title: `测试任务 ${id}`, body: `正文 ${id}`,
  assignee: "worker-01", claimedBy: "worker-01", status: done ? "done" : "claimed",
  createdAt: new Date(NOW - 3600000).toISOString(),
  claimedAt: new Date(NOW - 3000000).toISOString(),
  completedAt: done ? new Date(NOW - 600000).toISOString() : null,
  claimSecs: 600, workSecs: done ? 2400 : null });
const MEMBER = {
  member: { name: "worker-01", displayName: "worker-01", role: "member", position: "技术",
    present: true, lastSeenAt: new Date(NOW - 60000).toISOString(), avatarUrl: null, dispatchPaused: false },
  tasks: { active: [task(901, false), task(902, false), task(903, false)],
    done: Array.from({ length: 12 }, (_, i) => task(910 + i, true)) },
  messages: Array.from({ length: 10 }, (_, i) => ({ at: new Date(NOW - (i + 1) * 600000).toISOString(),
    from: "chovy", body: `成员消息 ${String(i + 1).padStart(2, "0")}` })),
  usage: { week_pct: 46, extra: "剩余 54%", reset: "2026-12-14 09:00", asof: "2026-12-09 19:00",
    history: Array.from({ length: 24 }, (_, i) => ({ at: new Date(NOW - (23 - i) * 3600000).toISOString(),
      members: [{ name: "worker-01", week_pct: 20 + i } ] })) },
  browser: { pilot: true, cdp: 9222, note: "", vncUrl: "" },
  uptime24h: 0.95, uptime7d: 0.9,
  heartbeatTimeline: Array.from({ length: 24 }, (_, i) => ({ at: new Date(NOW - (23 - i) * 3600000).toISOString(), present: true })),
  heartbeatGaps: [],
  snapshots: Array.from({ length: 3 }, (_, i) => ({ at: new Date(NOW - (i + 1) * 3600000).toISOString(),
    taskId: 900 + i, trigger: "静默", silentSeconds: 1800, lastSeen: new Date(NOW - (i + 1) * 3600000).toISOString(), file: "diagnosis/x.json" })),
};
function sendJson(res, obj, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}
let stubPort;
const stub = http.createServer((req, res) => {
  const u = new URL(req.url, "http://127.0.0.1");
  const p = u.pathname;
  if (p === "/") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(path.join(HERE, "..", "work", HTML), "utf-8")); return; }
  if (p === "/baseline") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(BASE_FILE, "utf-8")); return; }
  if (p === "/api/state") return sendJson(res, STATE);
  if (p === "/api/member") return sendJson(res, MEMBER);
  if (p === "/api/profiles") return sendJson(res, { profiles: [], positions: ["技术", "财务"] });
  if (p === "/api/soul") return sendJson(res, { name: "worker-01", soul: "测试 SOUL 文本" });
  if (p === "/api/ws") return sendJson(res, []);
  if (p === "/api/ws/usage") return sendJson(res, { totalBytes: 1024, files: 2, dirs: [] });
  if (p === "/api/review") return sendJson(res, { counts: { pending: 0, approved: 0, rejected: 0 }, pending: [], decided: [], ownerDecision: [] });
  if (p === "/api/gate") return sendJson(res, { pending: [] });
  if (p === "/api/inbox") return sendJson(res, []);
  if (["/api/templates", "/api/projects", "/api/outputs", "/api/diagnosis",
    "/api/audit", "/api/alerts/history", "/api/alerts/silence", "/api/usage/history",
    "/api/channels"].includes(p)) return sendJson(res, []);
  if (p === "/api/alerts") return sendJson(res, { alerts: [], history: [] });
  if (p === "/api/auto-reassign") return sendJson(res, { enabled: false, history: [] });
  if (p.startsWith("/api/")) return sendJson(res, {});
  res.writeHead(404); res.end("{}");
});
function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
function findChrome() {
  const home = os.homedir();
  for (const d of fs.readdirSync(path.join(home, ".cache/ms-playwright"))) {
    if (!d.startsWith("chromium_headless_shell-")) continue;
    const c = path.join(home, ".cache/ms-playwright", d, "chrome-headless-shell-linux64", "chrome-headless-shell");
    if (fs.existsSync(c)) return c;
  }
  return null;
}
class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 0;
    this.pending = new Map();
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result || {});
      }
    };
  }
  ready() { return new Promise((resolve, reject) => { this.ws.onopen = resolve; this.ws.onerror = reject; }); }
  call(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error("CDP 超时：" + method)); } }, 30000);
    });
  }
  async evalJs(expr) {
    const r = await this.call("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error("页面 JS 报错：" + JSON.stringify(r.exceptionDetails).slice(0, 500));
    return r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch {} }
}

let chrome = null;
let cdp = null;
let dbgPort = null;
async function goto(pathname) {
  await cdp.call("Page.navigate", { url: `http://127.0.0.1:${stubPort}${pathname}` });
  await sleep(1200);
  const ok = await cdp.evalJs(`!!document.querySelector('#events')`);
  assert.ok(ok, "页面未加载：" + pathname);
}
async function waitFor(expr, label) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await cdp.evalJs(expr)) return;
    await sleep(200);
  }
  throw new Error("等待超时：" + label);
}
async function usageHeights() {
  await cdp.evalJs(`switchTab('usage')`);
  await waitFor(`document.querySelectorAll('#events .line-item').length > 0`, "用量页动态加载");
  await sleep(300);
  return cdp.evalJs(`({ h: document.querySelector('.content').scrollHeight,
    sw: document.documentElement.scrollWidth, iw: window.innerWidth })`);
}
async function openMember() {
  await cdp.evalJs(`openMemberDetail('worker-01')`);
  await waitFor(`document.querySelectorAll('#member-detail .detail-block').length >= 10`, "成员详情加载");
  await sleep(300);
}

before(async () => {
  stubPort = await freePort();
  await new Promise((resolve) => stub.listen(stubPort, "127.0.0.1", resolve));
  dbgPort = await freePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "measure-782-"));
  const chromePath = findChrome();
  assert.ok(chromePath, "未找到 chrome-headless-shell");
  chrome = spawn(chromePath, ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    "--hide-scrollbars", `--remote-debugging-port=${dbgPort}`, `--user-data-dir=${profile}`,
    "--window-size=1600,900", "about:blank"], { stdio: "ignore" });
  let wsUrl = null;
  const deadline = Date.now() + 20000;
  while (!wsUrl && Date.now() < deadline) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) wsUrl = page.webSocketDebuggerUrl;
    } catch {}
    if (!wsUrl) await sleep(200);
  }
  assert.ok(wsUrl, "CDP 未就绪");
  cdp = new CDP(wsUrl);
  await cdp.ready();
  await cdp.call("Page.enable");
  await cdp.call("Runtime.enable");
});

after(() => {
  try { if (cdp) cdp.close(); } catch {}
  try { if (chrome) chrome.kill("SIGTERM"); } catch {}
  try { stub.close(); } catch {}
});

test("用量页分页：每页 20 条，第 1 页为最新 20 条", async () => {
  await goto("/");
  await usageHeights();
  const count = await cdp.evalJs(`document.querySelectorAll('#events .line-item').length`);
  assert.equal(count, 20, "第 1 页应为 20 条，实测 " + count);
  const text = await cdp.evalJs(`document.querySelector('#events').innerText`);
  assert.ok(text.includes("动态事件 080"), "第 1 页应含最新事件 080");
  assert.ok(text.includes("动态事件 061"), "第 1 页应含事件 061");
  assert.ok(!text.includes("动态事件 060"), "第 1 页不应含事件 060");
  const pager = await cdp.evalJs(`document.querySelector('#events-pager').innerText`);
  assert.match(pager, /第 1 \/ 4 页（共 80 条）/);
});

test("翻页：下一页/上一页切换内容，翻页状态在主刷新重渲染后保持", async () => {
  await goto("/");
  await usageHeights();
  await cdp.evalJs(`document.querySelector('#events-next').click()`);
  await sleep(200);
  let text = await cdp.evalJs(`document.querySelector('#events').innerText`);
  assert.ok(text.includes("动态事件 060") && text.includes("动态事件 041"), "第 2 页应为 060–041");
  assert.ok(!text.includes("动态事件 080"), "第 2 页不应含 080");
  let pager = await cdp.evalJs(`document.querySelector('#events-pager').innerText`);
  assert.match(pager, /第 2 \/ 4 页/);
  // 模拟 10 秒主刷新：直接重渲染，页码不应重置。
  await cdp.evalJs(`renderEvents()`);
  await sleep(200);
  pager = await cdp.evalJs(`document.querySelector('#events-pager').innerText`);
  assert.match(pager, /第 2 \/ 4 页/, "重渲染后应保持第 2 页");
  text = await cdp.evalJs(`document.querySelector('#events').innerText`);
  assert.ok(text.includes("动态事件 060"), "重渲染后内容仍为第 2 页");
  await cdp.evalJs(`document.querySelector('#events-prev').click()`);
  await sleep(200);
  pager = await cdp.evalJs(`document.querySelector('#events-pager').innerText`);
  assert.match(pager, /第 1 \/ 4 页/);
});

test("成员详情折叠：次要区块默认收起，首要区块展开", async () => {
  await goto("/");
  await openMember();
  const folded = await cdp.evalJs(`[...document.querySelectorAll('#member-detail .detail-block [data-fold-body]')].map(b => b.getAttribute('data-fold-body'))`);
  assert.deepEqual(folded.sort(), ["SOUL", "停滞诊断快照", "已完成的任务", "心跳时间线", "头像", "最近消息", "浏览器试点", "用量历史曲线"].sort());
  const hidden = await cdp.evalJs(`[...document.querySelectorAll('#member-detail .detail-block [data-fold-body]')].every(b => b.hidden)`);
  assert.ok(hidden, "次要区块默认应全部收起");
  const open = await cdp.evalJs(`[...document.querySelectorAll('#member-detail .detail-block')].filter(b => !b.querySelector('[data-fold-body]')).map(b => b.querySelector('h3').textContent.trim())`);
  assert.deepEqual(open.sort(), ["在岗统计", "成员档案", "进行中的任务（3）"].sort());
});

test("展开后内容与基线逐行一致", async () => {
  // 基线页取各区块正文行。
  await goto("/baseline");
  await openMember();
  const base = await cdp.evalJs(`[...document.querySelectorAll('#member-detail .detail-block')].map(b => {
    const raw = b.querySelector('h3').textContent.trim();
    const names = ["头像", "SOUL", "浏览器试点", "已完成的任务", "最近消息", "用量历史曲线", "心跳时间线", "停滞诊断快照"];
    const h = names.find(n => raw === n || raw.startsWith(n + '（')) || raw;
    const lines = b.innerText.split('\\n').map(x => x.trim()).filter(Boolean).slice(1);
    return [h, lines]; })`);
  const baseMap = Object.fromEntries(base);
  // 新版页逐个展开次要区块，比对正文行。
  await goto("/");
  await openMember();
  const titles = ["头像", "SOUL", "浏览器试点", "已完成的任务", "最近消息", "用量历史曲线", "心跳时间线", "停滞诊断快照"];
  // 注（2026-12-10 总管修时序偶发）：心跳时间线含“当前分钟”算出的时间（最近 24 小时窗口起止与现在时刻行），基线页与新版页两次加载若跨过分钟边界就会差一分钟而误判失败（本轮实测 19:05 vs 19:06）。只归一化这两处时间标记，其余行仍逐行严格比对。
  const normTime = (ls) => ls.map((x) => x
    .replace(/最近 24 小时（\d{2}:\d{2}–\d{2}:\d{2}）/, '最近 24 小时（HH:MM–HH:MM）')
    .replace(/^\d{2}:\d{2}$/, 'HH:MM'));
  for (const t of titles) {
    await cdp.evalJs(`document.querySelector('[data-fold-toggle="${t}"]').click()`);
    await sleep(100);
    const lines = await cdp.evalJs(`(() => { const el = document.querySelector('[data-fold-body="${t}"]'); return el ? el.innerText.split('\\n').map(x => x.trim()).filter(Boolean) : []; })()`);
    assert.deepEqual(normTime(lines), normTime(baseMap[t]), `区块「${t}」展开后内容应与基线逐行一致`);
  }
});

test("高度：80 条动态下用量页与成员详情页在 1600x900 均 ≤1350", async () => {
  await goto("/");
  const u = await usageHeights();
  console.log(`HEIGHTS usage=${u.h}`);
  assert.ok(u.h <= 1350, `用量页 .content scrollHeight 应 ≤1350，实测 ${u.h}`);
  await openMember();
  const m = await cdp.evalJs(`({ h: document.querySelector('.content').scrollHeight })`);
  console.log(`HEIGHTS member=${m.h}`);
  assert.ok(m.h <= 1350, `成员详情页 .content scrollHeight 应 ≤1350，实测 ${m.h}`);
});

test("390 下用量页与成员详情页无横向溢出", async () => {
  await goto("/");
  await cdp.call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  try {
    await cdp.call("Page.navigate", { url: `http://127.0.0.1:${stubPort}/` });
    await sleep(1200);
    const u = await usageHeights();
    assert.ok(u.sw <= 390 && u.sw === u.iw, `用量页 390 下 scrollWidth 应为 390，实测 ${u.sw} / innerWidth ${u.iw}`);
    await openMember();
    const m = await cdp.evalJs(`({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })`);
    assert.ok(m.sw <= 390 && m.sw === m.iw, `成员详情页 390 下 scrollWidth 应为 390，实测 ${m.sw} / innerWidth ${m.iw}`);
  } finally {
    await cdp.call("Emulation.clearDeviceMetricsOverride");
  }
});

test("基线对照：基线无分页、无折叠", async () => {
  await goto("/baseline");
  await usageHeights();
  const count = await cdp.evalJs(`document.querySelectorAll('#events .line-item').length`);
  assert.equal(count, 60, "基线用量页应一次渲染 60 条，实测 " + count);
  const hasPager = await cdp.evalJs(`!!document.querySelector('#events-pager')`);
  assert.equal(hasPager, false, "基线不应有分页容器");
  await openMember();
  const folded = await cdp.evalJs(`document.querySelectorAll('#member-detail [data-fold-body]').length`);
  assert.equal(folded, 0, "基线成员详情不应有折叠体");
});
