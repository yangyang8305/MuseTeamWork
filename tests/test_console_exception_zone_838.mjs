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
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
// #1037：console-v106.html 已删，默认指向它时桩服务读文件抛错、页面
// 挂住、每项等满 60 秒超时。默认改为现行 console.html（v106 还在时
// 仍优先用它）；显式 CONSOLE_FILE 不回退，缺文件在 before 里快速报错。
const FILE = process.env.CONSOLE_FILE ||
  (fs.existsSync(path.join(ROOT, "console-v106.html")) ? "console-v106.html"
    : fs.existsSync(path.join(ROOT, "console", "console.html")) ? "console/console.html" : "console.html");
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
        // #1037：读文件失败回 500 并结束响应，不抛错挂住连接——挂住时
        // 页面导航永不完成，CDP evaluate 跟着永不返回，整项等满超时。
        try {
          const html = fs.readFileSync(path.join(ROOT, FILE));
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(html);
        } catch (e) {
          res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
          res.end(`console file missing: ${FILE}: ${e.code || e.message}`);
        }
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
    // #1037：CDP 调用带超时。页面挂住（导航未完成/上下文已销毁）时
    // evaluate 可能永不返回，waitFor 的重试循环就卡死在第一次调用上，
    // 只能等满单项 60 秒。超时 reject 后 waitFor 可继续重试并按自身
    // 时限结束，断言随即给出可读失败，而不是整项超时。
    const timer = setTimeout(() => {
      cdpPending.delete(id);
      reject(new Error(`CDP ${method} 超时（10 秒无响应）`));
    }, 10000);
    cdpPending.set(id, {
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    });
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
  assert.ok(fs.existsSync(path.join(ROOT, FILE)),
    `被测控制台文件不存在：${FILE}（CONSOLE_FILE 指定或默认回退后仍缺失）`);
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
  if (server) await new Promise((r) => server.close(r));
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
  // #1037：异常类已从四类扩到十类（依赖冷却/开机自检/探针/归档/
  // 越权/测试耗时），四类全异常时其余已知正常类仍留一行计数，
  // normal 元素不再为 null。原意不变：四类异常不得出现在正常行。
  const normalText = await evalJs(`(function(){ const n = document.querySelector('#ov-exc-zone .exc-zone__normal'); return n ? n.textContent : ''; })()`);
  assert.doesNotMatch(normalText, /停滞任务 0|静默成员 0|待审积压 0|失败冒烟 0/);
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
  // #1037：v104 基线已删，只增不减 diff 无从比起；基线缺失时改查
  // 现行文件仍带异常区接线标记。基线在时仍走原 diff 判定。
  if (!fs.existsSync(path.join(ROOT, BASE_FILE))) {
    const html = fs.readFileSync(path.join(ROOT, FILE), "utf8");
    for (const marker of ["ov-exc-zone", "computeExceptionZone",
      "renderExceptionZone", "EXC_STUCK_MS", "EXC_SILENT_MS"]) {
      assert.ok(html.includes(marker), `现行文件缺异常区接线：${marker}`);
    }
    return;
  }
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
