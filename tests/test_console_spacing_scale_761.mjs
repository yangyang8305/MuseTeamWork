/**
 * test_console_spacing_scale_761.mjs — #761 全站间距刻度统一。
 *
 * 刻度表（8/12/16/24 四档，0 与 auto 不动）：
 *   8  = 紧凑：小卡片内边距、行距、微间距（任务卡片、文件行、表元）
 *   12 = 默认：小卡片内边距、区块标题间距、中等 gap（看板列、通知、抽屉行）
 *   16 = 标准：标准卡片内边距、区块 gap（面板、看板网格、成员卡片）
 *   24 = 大：页面内边距、大区块间距（.content、空态）
 * 值映射（就近刻度）：2,3,4,5,6,7->8；10->12；14->16；18->16；20->16
 * （.empty-state__text margin-bottom 20px 特例 ->24）；28,32,40,48->24。
 * 例外（不在刻度范围内，见 README-761.md）：
 *   控件内部：.btn/.btn--small/.chip/输入框/.badge/.new-tag/.task-dur/.nav-badge
 *   像素定位：.hb-dot/.hb-dot--key/.hb-track/.hb-gaps/.meter/.meter-scale/
 *             .ch-field>label
 *
 * 静态断言（纯 node，不联网）：刻度合规、刻度表抽查、例外未动、
 * 字号与配色未动、diff 只动间距。
 * 渲染断言（有 headless 浏览器时跑 CDP + 本地桩服务，无浏览器时 SKIP）：
 * 1600x900 各页高度在限值内（总览≤1080、其余≤1350），且每页不比同种子
 * 数据的基线高出超过一档（24px）；390 总览与看板均无横向溢出。
 * 高度取两项：documentElement.scrollHeight（验收口径）与 .content
 * scrollHeight（真正滚动的列；文档高被 100dvh 外壳锁死在视口高）。
 * SCREENSHOT_DIR 设置时存截图。
 *
 * 页面定位：CONSOLE_UI_HTML 环境变量优先；否则按仓库布局找
 *   ../task-761/console-ui-761.html.b64 或 ../task-761/console-ui-761.html；
 * 基线：CONSOLE_V89_HTML 环境变量优先，否则 ../console-v89.html.b64。
 *
 * 用法：node tests/test_console_spacing_scale_761.mjs（仓库根目录下跑）
 * 退出码：0 = 全部通过（渲染项无浏览器时记 SKIP）；1 = 有检查失败；
 *   2 = 找不到页面文件或基线文件。
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCALE = new Set([0, 8, 12, 16, 24]);
const EXCEPT_SELECTORS = new Set([
  ".btn", ".btn--small", ".chip",
  'input[type="text"],input[type="search"],input[type="number"],select,textarea',
  ".badge", ".new-tag", ".task-dur", ".nav-badge",
  ".hb-dot", ".hb-dot--key", ".hb-track", ".hb-gaps",
  ".meter", ".meter-scale", ".ch-field>label",
]);
const SPACING_PROPS = ["padding", "padding-top", "padding-right",
  "padding-bottom", "padding-left", "margin", "margin-top", "margin-right",
  "margin-bottom", "margin-left", "gap", "row-gap", "column-gap"];

function readMaybeB64(p) {
  const raw = fs.readFileSync(p);
  return p.endsWith(".b64")
    ? Buffer.from(raw.toString("utf8").replace(/\s+/g, ""), "base64").toString("utf8")
    : raw.toString("utf8");
}
function firstExisting(cands) {
  for (const p of cands) if (fs.existsSync(p)) return p;
  return null;
}
const uiPath = firstExisting([
  process.env.CONSOLE_UI_HTML,
  path.resolve(HERE, "..", "task-761", "console-ui-761.html.b64"),
  path.resolve(HERE, "..", "task-761", "console-ui-761.html"),
  path.resolve(HERE, "console-ui-761.html.b64"),
  path.resolve(HERE, "console-ui-761.html"),
].filter(Boolean));
const basePath = firstExisting([
  process.env.CONSOLE_V89_HTML,
  path.resolve(HERE, "..", "console-v89.html.b64"),
  path.resolve(HERE, "..", "console-v89.html"),
  path.resolve(HERE, "console-v89.html.b64"),
].filter(Boolean));
if (!uiPath || !basePath) {
  console.error("找不到页面文件或基线文件：ui=" + uiPath + " base=" + basePath);
  process.exit(2);
}
const html = readMaybeB64(uiPath);
const baseline = readMaybeB64(basePath);
console.log("页面文件：" + uiPath);
console.log("基线文件：" + basePath);

function styleBlock(h) {
  const m = h.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  return m ? m[1] : "";
}
function stripComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ""); }
// {selector: [body, ...]}（去掉注释、空白归一）
function rulesOf(h) {
  const out = new Map();
  for (const m of stripComments(styleBlock(h)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].replace(/\s+/g, " ").trim();
    if (!out.has(sel)) out.set(sel, []);
    out.get(sel).push(m[2]);
  }
  return out;
}
function spacingDecls(body) {
  const out = [];
  for (const m of body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) {
    if (SPACING_PROPS.includes(m[1].trim())) out.push([m[1].trim(), m[2].trim()]);
  }
  return out;
}
function pxNums(v) { return [...v.matchAll(/(-?\d+)px/g)].map((m) => Number(m[1])); }
// 把间距声明里的 px 数值归一为 Npx（其余不动），用于“diff 只动间距”判定
function normalizeSpacing(h) {
  const re = new RegExp(
    `((?:${SPACING_PROPS.join("|")})\\s*:\\s*)([^;}{]+)`, "g");
  return h.replace(re, (m, head, vals) =>
    head + vals.replace(/-?\d+px/g, "Npx"));
}

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

// 1. 刻度合规：除例外选择器外，所有间距 px 值都在 8/12/16/24（或 0/auto）
test("刻度合规：布局间距 px 值全在 8/12/16/24（0/auto 除外，例外选择器除外）", () => {
  const bad = [];
  for (const [sel, bodies] of rulesOf(html)) {
    if (EXCEPT_SELECTORS.has(sel)) continue;
    for (const b of bodies) for (const [, v] of spacingDecls(b)) {
      for (const n of pxNums(v)) if (!SCALE.has(n)) bad.push(`${sel} ${v}`);
    }
  }
  for (const m of html.matchAll(/style="([^"]*)"/g)) {
    for (const [, v] of spacingDecls(m[1])) {
      for (const n of pxNums(v)) if (!SCALE.has(n)) bad.push(`inline ${v}`);
    }
  }
  assert.equal(bad.length, 0, "仍有非刻度值：\n" + bad.slice(0, 10).join("\n"));
});

// 2. 刻度表抽查：四档各有代表、且值符合角色
test("刻度表抽查：页面/标准卡/小卡/行距四档齐全且值符合角色", () => {
  const rules = rulesOf(html);
  const get = (sel, prop) => {
    for (const b of (rules.get(sel) || [])) {
      for (const [p, v] of spacingDecls(b)) if (p === prop) return v;
    }
    return null;
  };
  assert.equal(get(".content", "padding"), "24px 24px 24px");
  assert.equal(get(".panel", "padding"), "16px 16px");
  assert.equal(get(".board-column", "padding"), "12px 16px");
  assert.equal(get(".task-card", "padding"), "8px 12px");
  assert.equal(get(".board-grid", "gap"), "16px");
  assert.equal(get(".review-card__head", "gap"), "12px");
  assert.equal(get(".file-row", "padding"), "8px 8px");
  assert.equal(get(".empty-state", "padding"), "24px 24px");
});

// 3. 例外未动：控件内部与像素定位选择器与基线完全一致
test("例外未动：控件内部与像素定位选择器与基线完全一致", () => {
  const a = rulesOf(baseline), b = rulesOf(html);
  for (const sel of EXCEPT_SELECTORS) {
    assert.deepEqual(b.get(sel) || null, a.get(sel) || null,
      "例外选择器被改动：" + sel);
  }
});

// 4. 字号与配色未动
test("字号与配色未动：font-size 与颜色声明分布与基线一致", () => {
  const dist = (h, re) => {
    const c = new Map();
    for (const m of h.matchAll(re)) c.set(m[1].trim(), (c.get(m[1].trim()) || 0) + 1);
    return c;
  };
  assert.deepEqual(dist(html, /font-size\s*:\s*([^;}{]+)/g),
    dist(baseline, /font-size\s*:\s*([^;}{]+)/g), "font-size 分布变了");
  assert.deepEqual(
    dist(html, /(?:color|background|border-color)\s*:\s*([^;}{]+)/g),
    dist(baseline, /(?:color|background|border-color)\s*:\s*([^;}{]+)/g),
    "颜色分布变了");
});

// 5. diff 只动间距：把间距数值归一后两文件应完全相同
test("diff 只动间距：间距数值归一后改后文件与基线完全相同", () => {
  assert.equal(normalizeSpacing(html), normalizeSpacing(baseline),
    "归一后仍有差异：改动超出间距范围");
});

// 6. 渲染断言（CDP + 桩服务；无浏览器时 SKIP）
test("渲染：1600x900 各页高度在限值内（总览≤1080、其余≤1350），390 无横向溢出", async () => {
  const shell = findShell();
  if (!shell) {
    console.log("  (SKIP：无 headless 浏览器)");
    return "skip";
  }
  const res = await runRenderChecks(shell);
  assert.ok(res.overview <= 1080, "总览高度超限：" + res.overview);
  for (const [tab, h] of Object.entries(res.tabs)) {
    assert.ok(h <= 1350, `${tab} 页高度超限：${h}`);
  }
  for (const [tab, h] of Object.entries(res.tabs)) {
    assert.ok(h <= res.baseTabs[tab] + 24,
      `${tab} 页比基线高出超过一档（24px）：改后 ${h}，基线 ${res.baseTabs[tab]}`);
  }
  // .content 是真正滚动的列：文档高被 100dvh 外壳锁死在视口高，
  // 内容列高度才是各页实际高度；同样断言限值与相对基线增量
  assert.ok(res.overviewContent <= 1080, "总览内容列高度超限：" + res.overviewContent);
  for (const [tab, h] of Object.entries(res.contentTabs)) {
    assert.ok(h <= 1350, `${tab} 页内容列高度超限：${h}`);
    assert.ok(h <= res.baseContentTabs[tab] + 24,
      `${tab} 页内容列比基线高出超过一档（24px）：改后 ${h}，基线 ${res.baseContentTabs[tab]}`);
  }
  assert.ok(res.overflow390 === false, "390 宽有横向溢出");
});

function findShell() {
  const cands = [
    process.env.CHROME_PATH,
    "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell",
    "/opt/meta-chromium/chrome",
  ].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  return null;
}

async function runRenderChecks(chrome) {
  const LONG_TITLE = "这是一个超过六十字的很长很长的任务标题用来验证看板截断行为是否正常工作不会溢出换行在三列与单列下都应单行省略悬停可见全文的";
  const NOW = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const tasks = [
    { id: 901, title: LONG_TITLE, assignee: "worker-02", status: "queued", createdAt: iso(NOW - 3600e3) },
    { id: 902, title: "短标题冒烟", assignee: "worker-01", status: "queued", createdAt: iso(NOW - 7200e3) },
    { id: 903, title: "进行中任务", assignee: "worker-02", status: "claimed", createdAt: iso(NOW - 5400e3), claimedAt: iso(NOW - 3000e3), claimExpiresAt: iso(NOW + 3600e3) },
    { id: 904, title: "已完成任务", assignee: "worker-02", status: "done", createdAt: iso(NOW - 9000e3), completedAt: iso(NOW - 1800e3), result: "完成结果文本", review: "approved", claimSecs: 120, workSecs: 300 },
  ];
  const state = {
    seq: 5900,
    counts: { total: 4, queued: 2, claimed: 1, done: 1, cancelled: 0 },
    agents: [
      { name: "worker-02", role: "worker", present: true, avatarUrl: null, currentTasks: [], displayName: "worker-02" },
      { name: "worker-01", role: "worker", present: true, avatarUrl: null, currentTasks: [], displayName: "worker-01" },
      { name: "chovy", role: "coordinator", present: true, avatarUrl: null, currentTasks: [], displayName: "chovy" },
    ],
    usage: { week_pct: 43, extra: "0% used, 1B tokens left", reset: "2026-12-13 15:46 UTC", alert_at_pct: 80, pause_at_pct: 95, members: [] },
    queued: tasks.filter((t) => t.status === "queued"),
    claimed: tasks.filter((t) => t.status === "claimed"),
    done: tasks.filter((t) => t.status === "done"),
    events: [], messages: [],
  };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    const json = (o) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    if (u.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html); return;
    }
    if (u.pathname === "/base") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(baseline); return;
    }
    if (u.pathname === "/api/state") return json(state);
    if (u.pathname === "/api/tasks") {
      let list = tasks.slice();
      const q = u.searchParams.get("q");
      const agent = u.searchParams.get("agent");
      if (q) list = list.filter((t) => (t.title + (t.result || "")).includes(q));
      if (agent) list = list.filter((t) => (t.claimedBy || t.assignee) === agent);
      return json(list);
    }
    if (u.pathname === "/api/task") {
      const t = tasks.find((x) => String(x.id) === u.searchParams.get("id"));
      if (!t) { res.writeHead(404); res.end("not found"); return; }
      return json({ ...t, events: [], messages: [], comments: [] });
    }
    if (u.pathname.startsWith("/api/")) return json({});
    res.writeHead(404); res.end("not found");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const dbgPort = 19431 + Math.floor(Math.random() * 500);
  const child = spawn(chrome,
    ["--remote-debugging-port=" + dbgPort, "--no-sandbox", "--disable-gpu",
     "--disable-dev-shm-usage", "--no-proxy-server", "about:blank"],
    { stdio: "ignore" });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let target = null;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(300);
      try {
        const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
        target = list.find((t) => t.type === "page");
      } catch { /* 未就绪 */ }
    }
    if (!target) throw new Error("浏览器 DevTools 端点未就绪");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0;
    const pending = new Map();
    const errors = [];
    ws.onmessage = (ev) => {
      const d = JSON.parse(ev.data);
      if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
      if (d.method === "Runtime.exceptionThrown") errors.push("pageerror");
      if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console.error");
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, (d) => (d.error ? reject(new Error(d.error.message)) : resolve(d.result)));
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("CDP 超时：" + method)); } }, 30000);
    });
    const evalJs = async (expr) => {
      const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error("页面 JS 异常");
      return r.result.value;
    };
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    const tabs = ["overview", "alerts", "audit", "board", "review", "inbox",
      "project", "outputs", "workspace", "usage", "diagnosis"];
    const heights = {};
    const contentHeights = {};
    const measureAll = async (store, contentStore) => {
      for (const tab of tabs) {
        await evalJs(`switchTab('${tab}')`);
        await sleep(400);
        const h = await evalJs(`({doc: document.documentElement.scrollHeight, content: document.querySelector('.content').scrollHeight})`);
        store[tab] = h.doc;
        contentStore[tab] = h.content;
      }
    };
    await measureAll(heights, contentHeights);
    console.log("  各页文档高度 1600x900（改后）：" + JSON.stringify(heights));
    console.log("  各页内容列高度 1600x900（改后）：" + JSON.stringify(contentHeights));
    // 同种子数据量基线各页高度：改后每页不得比基线高出超过一档（24px）
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/base` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    const baseHeights = {};
    const baseContentHeights = {};
    await measureAll(baseHeights, baseContentHeights);
    console.log("  各页文档高度 1600x900（基线）：" + JSON.stringify(baseHeights));
    console.log("  各页内容列高度 1600x900（基线）：" + JSON.stringify(baseContentHeights));
    // 回到改后页：总览截图（1600）与看板截图（390）
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    await evalJs(`switchTab('overview')`);
    await sleep(400);
    const shotDir = process.env.SCREENSHOT_DIR;
    if (shotDir) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(shotDir, "shot-1600.png"), Buffer.from(r.data, "base64"));
    }
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(600);
    const overflow390 = await evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
    await evalJs(`switchTab('board')`);
    await sleep(400);
    const overflow390Board = await evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
    if (shotDir) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(shotDir, "shot-390.png"), Buffer.from(r.data, "base64"));
    }
    assert.equal(errors.length, 0, "页面有 JS 异常/console.error：" + errors.join(","));
    ws.close();
    return { overview: heights.overview, tabs: heights, baseTabs: baseHeights,
      overviewContent: contentHeights.overview, contentTabs: contentHeights,
      baseContentTabs: baseContentHeights,
      overflow390: overflow390 || overflow390Board };
  } finally {
    child.kill();
    server.close();
  }
}

let failed = 0, skipped = 0;
for (const [name, fn] of tests) {
  try {
    const r = await fn();
    if (r === "skip") { skipped++; console.log("SKIP " + name); }
    else console.log("PASS " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + "\n  " + String(e.message).split("\n").join("\n  "));
  }
}
console.log(`\n${tests.length - failed - skipped}/${tests.length} 通过，${skipped} 项跳过`);
if (failed) process.exit(1);
