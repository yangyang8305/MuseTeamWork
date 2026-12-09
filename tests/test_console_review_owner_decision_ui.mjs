// test_console_review_owner_decision.mjs — 待审区「待主人决定」标记·界面（任务 #468）。
// 用桩服务 + headless Chromium（Playwright 缓存的 stock chrome-headless-shell，
// 非 Meta 定制版，故无 WebGL 策略检查）跑真实页面断言：
// 覆盖：待审行有「待主人决定」按钮、原因框必填（空不提交）、填原因标记后
// POST /api/review/owner-decision 且两列刷新、待主人决定行可决定（决定后两列
// 刷新）、待审计数只计 pending、页面高度不回归（1600x900：总览 ≤1080px，其余
// ≤1350px；空待主人决定时与 v47 基线差 ≤80px）、服务端字段名兼容
// （ownerDecision / 'owner-decision'）、原有过审/驳回回归。
// 运行：node --test tests/test_console_review_owner_decision.mjs
// （与 console-owner-decision.html、console-v47.html 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listenAsync, closeServer, pickPort, pickFreePort } from "./stub_ports.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const CHROME = process.env.OD_CHROME ||
  path.join(os.homedir(), ".cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell");
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let PORT = pickPort(23100, 900);
let CDP_PORT = pickPort(24100, 900);
let BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 桩数据 ---------- */
function mkTask(id, title, by, result = "") {
  return { id, title, status: "pending", claimedBy: by, assignee: by, completedAt: "2026-12-03T20:00:00.000Z", result, outputs: [] };
}
function freshReview(odCount = 1, pendingCount = 3) {
  const all = [mkTask(101, "测试任务 A", "worker-01", "完成说明 A"), mkTask(102, "测试任务 B", "worker-02", "完成说明 B"), mkTask(103, "测试任务 C", "worker-01", "")];
  const od = odCount ? [{ id: 100, title: "测试任务 OD", status: "owner-decision", claimedBy: "worker-01", assignee: "worker-01", completedAt: "2026-12-03T19:00:00.000Z", result: "完成说明 OD", outputs: [], ownerDecisionNote: "等主人确认口径", ownerDecidedAt: "2026-12-03T21:00:00.000Z", by: "总管" }] : [];
  return {
    pending: all.slice(0, pendingCount),
    ownerDecision: od,
    decided: [{ id: 99, title: "已评审任务", status: "approved", claimedBy: "worker-02", assignee: "worker-02", completedAt: "2026-12-03T18:00:00.000Z", result: "", outputs: [], by: "总管", at: "2026-12-03T20:30:00.000Z", note: "" }],
  };
}
let review = freshReview();
let odKey = "camel"; // 'camel' -> ownerDecision；'dash' -> 'owner-decision'
let posts = []; // 记录发到 /api/review* 的 POST
const STATE = {
  seq: 2946,
  counts: { total: 10, queued: 2, claimed: 3, done: 4, cancelled: 1 },
  agents: [
    { name: "worker-01", displayName: "worker-01", present: true, role: "member", position: "", dispatchPaused: false, avatarUrl: null, currentTasks: [] },
    { name: "worker-02", displayName: "worker-02", present: true, role: "member", position: "", dispatchPaused: false, avatarUrl: null, currentTasks: [] },
  ],
  usage: { members: [{ name: "worker-01", week_pct: 12, extra: "剩余 80%", reset: "2026-12-07 09:00", asof: "2026-12-03 23:00" }], alert_at_pct: 80 },
  wsCurrent: "", events: [], tasks: [],
};
function reviewPayload() {
  const counts = {
    pending: review.pending.length,
    approved: review.decided.filter((t) => t.status === "approved").length,
    rejected: review.decided.filter((t) => t.status === "rejected").length,
  };
  const v = { counts, pending: review.pending, decided: review.decided };
  if (odKey === "camel") v.ownerDecision = review.ownerDecision;
  else v["owner-decision"] = review.ownerDecision;
  return v;
}
function readBody(req) {
  return new Promise((resolve) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => { try { resolve(JSON.parse(s || "{}")); } catch { resolve({}); } }); });
}
function send(res, code, obj) { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); }

/* ---------- 桩服务 ---------- */
let server;
async function startServer() {
  // 端口随机碰撞重试（任务 #740）：桩服务 listen 失败 EADDRINUSE 时重选再试，最多 5 次。
  server = http.createServer(async (req, res) => {
      const u = new URL(req.url, BASE);
      const p = u.pathname;
      if (req.method === "GET" && (p === "/console-owner-decision.html" || p === "/console-v47.html" || p === "/")) {
        const file = p === "/console-v47.html" ? "console-v47.html" : "console-owner-decision.html";
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fs.readFileSync(path.join(ROOT, file)));
        return;
      }
      if (req.method === "GET" && p === "/api/review") { send(res, 200, reviewPayload()); return; }
      if (req.method === "POST" && p === "/api/review/owner-decision") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 50) { send(res, 400, { error: "ids 为空或超过 50" }); return; }
        if (!String(b.note || "").trim()) { send(res, 400, { error: "note 必填" }); return; }
        const results = [];
        for (const id of b.ids) {
          const i = review.pending.findIndex((t) => t.id === id);
          if (i < 0) { results.push({ id, ok: false, error: "不在待审列" }); continue; }
          const t = review.pending.splice(i, 1)[0];
          t.status = "owner-decision"; t.ownerDecisionNote = b.note.trim(); t.ownerDecidedAt = new Date().toISOString(); t.by = b.by || "";
          review.ownerDecision.push(t);
          results.push({ id, ok: true });
        }
        send(res, 200, { ok: true, results });
        return;
      }
      if (req.method === "POST" && p === "/api/review") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        const src = review.pending.findIndex((t) => t.id === b.id) >= 0 ? review.pending : review.ownerDecision;
        const i = src.findIndex((t) => t.id === b.id);
        if (i < 0) { send(res, 400, { error: "任务不在待审/待主人决定列" }); return; }
        const t = src.splice(i, 1)[0];
        t.status = b.decision; t.by = b.by || ""; t.at = new Date().toISOString(); t.note = b.note || "";
        review.decided.unshift(t);
        send(res, 200, { ok: true });
        return;
      }
      if (req.method === "POST" && p === "/api/review/bulk") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        send(res, 200, { results: (b.ids || []).map((id) => ({ id, ok: true })) });
        return;
      }
      if (req.method === "GET" && p === "/api/state") { send(res, 200, STATE); return; }
      if (req.method === "GET" && p === "/__test__/reset") {
        review = freshReview(Number(u.searchParams.get("od") ?? 1), Number(u.searchParams.get("pending") ?? 3));
        posts = [];
        send(res, 200, { ok: true });
        return;
      }
      if (req.method === "GET" && p === "/__test__/posts") { send(res, 200, { posts }); return; }
      if (req.method === "GET" && p === "/__test__/review") { send(res, 200, reviewPayload()); return; }
      if (req.method === "GET" && p === "/__test__/odkey") { odKey = u.searchParams.get("key") === "dash" ? "dash" : "camel"; send(res, 200, { ok: true, odKey }); return; }
      if (p.startsWith("/api/")) { send(res, 200, {}); return; } // 其余接口桩：空对象，各 loader 自带 try/catch
      res.writeHead(404); res.end("not found");
    });
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await listenAsync(server, PORT);
      return;
    } catch (e) {
      await closeServer(server);
      if (e?.code !== "EADDRINUSE" || attempt === 4) throw e;
      PORT = pickPort(23100, 900);
      BASE = `http://127.0.0.1:${PORT}`;
    }
  }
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
async function waitFor(expression, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { if (await evalJs(expression)) return true; } catch { /* 再试 */ }
    await sleep(200);
  }
  throw new Error("等待超时：" + expression);
}
async function loadPage(file) {
  await cdp("Page.navigate", { url: BASE + "/" + file });
  await waitFor(`document.readyState === 'complete' && document.querySelectorAll('#review-pending .review-card').length >= 1`);
  // 桩掉弹窗，避免 headless 下 alert/prompt 阻塞脚本
  await evalJs(`window.__alerts = []; window.alert = (m) => { window.__alerts.push(String(m)); }; window.prompt = () => (window.__promptValue || '');`);
  await sleep(300);
}
async function testReset(query = "") {
  await fetch(BASE + "/__test__/reset" + query);
  await fetch(BASE + "/__test__/odkey?key=camel");
}
async function measureHeights() {
  const panes = ["overview", "alerts", "audit", "board", "review", "inbox", "project", "outputs", "workspace", "usage", "diagnosis"];
  const out = {};
  for (const name of panes) {
    out[name] = await evalJs(`switchTab(${JSON.stringify(name)}); document.querySelector('.page[data-pane="${name}"]').scrollHeight`);
  }
  return out;
}

before(async () => {
  await startServer();
  CDP_PORT = await pickFreePort(24100, 900); // CDP 端口先探查，撞车即重选（任务 #740）。
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "od-chrome-"));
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
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
});

after(async () => {
  try { ws && ws.close(); } catch {}
  try { chrome && chrome.kill(); } catch {}
  await new Promise((r) => server.close(r));
});

test("待审行有「待主人决定」按钮，待主人决定区单独列出", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.querySelectorAll('[data-owner-decide]').length`), 3);
  assert.match(await evalJs(`document.querySelector('[data-owner-decide="101"]').textContent`), /待主人决定/);
  assert.equal(await evalJs(`document.querySelectorAll('#review-owner-decision .review-card').length`), 1);
  assert.match(await evalJs(`document.getElementById('review-owner-decision').textContent`), /#100/);
});

test("原因框必填：空原因不提交，取消不标记", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('[data-owner-decide="101"]').click()`);
  assert.notEqual(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none");
  await evalJs(`document.getElementById('rv-od-note-ok').click()`);
  await sleep(500);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  assert.equal(posts.posts.filter((p) => p.path === "/api/review/owner-decision").length, 0, "空原因不应发 POST");
  assert.match((await evalJs(`window.__alerts.join(' ')`)), /原因/);
  assert.notEqual(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none", "空原因提交后原因框应仍打开");
  await evalJs(`document.getElementById('rv-od-note-cancel').click()`);
  assert.equal(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none");
  assert.equal(await evalJs(`document.querySelectorAll('#review-pending .review-card').length`), 3);
});

test("填原因标记：POST /api/review/owner-decision，两列刷新", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('[data-owner-decide="102"]').click()`);
  await evalJs(`document.getElementById('rv-od-note').value = '等主人拍板'; document.getElementById('rv-od-note-ok').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 2 && document.querySelectorAll('#review-owner-decision .review-card').length === 2`);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const mark = posts.posts.find((p) => p.path === "/api/review/owner-decision");
  assert.ok(mark, "应 POST /api/review/owner-decision");
  assert.deepEqual(mark.body.ids, [102]);
  assert.equal(mark.body.note, "等主人拍板");
  assert.equal(mark.body.by, "总管");
  const odText = await evalJs(`document.getElementById('review-owner-decision').textContent`);
  assert.match(odText, /#102/);
  assert.match(odText, /等主人拍板/);
  assert.match(odText, /标记/);
  assert.match(await evalJs(`document.getElementById('review-counts').textContent`), /待主人决定 2/);
});

test("待主人决定行可决定：过审后两列刷新", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('#review-owner-decision [data-decide="approved"]').click()`);
  await waitFor(`document.querySelectorAll('#review-owner-decision .review-card').length === 0`);
  assert.match(await evalJs(`document.getElementById('review-decided').textContent`), /#100/);
  assert.equal(await evalJs(`document.querySelectorAll('#review-pending .review-card').length`), 3, "决定待主人决定项不应动 pending 列");
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const d = posts.posts.find((p) => p.path === "/api/review");
  assert.ok(d && d.body.id === 100 && d.body.decision === "approved");
});

test("待审计数只计 pending，不含待主人决定", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.getElementById('review-bdg').textContent`), "3");
  assert.match(await evalJs(`document.getElementById('review-counts').textContent`), /待审 3 · 待主人决定 1/);
  const kpi = await evalJs(`[...document.querySelectorAll('.kpi-card')].find(c => c.textContent.includes('待审')).querySelector('.kpi-card__value').textContent`);
  assert.equal(kpi, "3");
});

test("页面高度不回归（1600x900）：总览 ≤1080px，其余 ≤1350px；空待主人决定时与 v47 基线差 ≤80px", { timeout: 120000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  const h = await measureHeights();
  assert.ok(h.overview <= 1080, `总览高度 ${h.overview} 超过 1080`);
  for (const [k, v] of Object.entries(h)) {
    if (k === "overview") continue;
    assert.ok(v <= 1350, `${k} 高度 ${v} 超过 1350`);
  }
  // 空待主人决定时，与 v47 基线同数据对比
  await testReset("?od=0");
  await loadPage("console-owner-decision.html");
  const hNew = await evalJs(`switchTab('review'); document.querySelector('.page[data-pane="review"]').scrollHeight`);
  await loadPage("console-v47.html");
  const hOld = await evalJs(`switchTab('review'); document.querySelector('.page[data-pane="review"]').scrollHeight`);
  assert.ok(hNew - hOld <= 80, `空待主人决定时待审页比基线高 ${hNew - hOld}px（新 ${hNew}，基线 ${hOld}），超过 80px`);
});

test("字段名兼容：服务端用 'owner-decision' 键返回时同样渲染", { timeout: 60000 }, async () => {
  await testReset();
  await fetch(BASE + "/__test__/odkey?key=dash");
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.querySelectorAll('#review-owner-decision .review-card').length`), 1);
  assert.match(await evalJs(`document.getElementById('review-owner-decision').textContent`), /#100/);
});

test("回归：原有过审/驳回仍可用", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('#review-pending [data-decide="approved"][data-id="101"]').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 2`);
  assert.match(await evalJs(`document.getElementById('review-decided').textContent`), /#101/);
  await evalJs(`window.__promptValue = '数据口径不对'; document.querySelector('#review-pending [data-decide="rejected"][data-id="102"]').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 1`);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const rej = posts.posts.filter((p) => p.path === "/api/review").find((p) => p.body.decision === "rejected");
  assert.ok(rej && rej.body.id === 102 && rej.body.note === "数据口径不对");
});
