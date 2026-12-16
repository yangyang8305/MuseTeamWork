// #1883 merged candidate test_fragments_batch1883.mjs: 40 alphabetical next fragments batch1883, original filenames as section names, assertions verbatim.
// Closure isolation per section, import union, script sections wrapped in single test,
// process.exit adapted to assert.equal(...,0) with [#1883 harness] note. Candidate only, not merged into repo.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs, { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test, { after, before, describe } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
const __live1883=[]; // [#1883 harness] live sections run sequentially (shared env FLEET_WS_ROOT)

// ===== section: test_console_usage_card_asof.mjs (framework) =====
const __missing1883_test_console_usage_card_asof_mjs = ["../console-ui-693.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1883 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1883_test_console_usage_card_asof_mjs ? describe.skip : describe)("test_console_usage_card_asof.mjs [#1883 retired: historical fixture missing]", async () => {
// test_console_usage_card_asof.mjs — 成员卡用量行数据时间与过期标记测试（任务 #693）。
// 测交付件 console-ui-693.html.b64 解码后的真实代码：从 HTML 提取
// usageCardAsof / usageFreshness / renderAgents / esc 等函数原文，在 vm 沙箱里跑
// （桩 state、桩 $/avatarHtml/ago/jst），不碰现网、不联网、不动现网文件。
// 覆盖：asof 显示、24 小时内无标记、超 24 小时有标记、解析失败只显原文不报错、
// week_pct 与用量条数值不变、总览高度不回归（结构断言 + CDP 真实浏览器）。
// 运行：node --test tests/test_console_usage_card_asof.mjs
// （在 task-693 目录下；与 console-ui-693.html.b64 放同一任务目录即可。
//  也可 CONSOLE_HTML=/path/to/console.html node --test ... 指定另一份 HTML
//  跑同一套用例：跑 v76 基线应至少 3 项失败。
//  高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
//  则该单项跳过并注明，其余项照常跑。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console-ui-693.html.b64");
function loadHtml(p) {
  const raw = fs.readFileSync(p, "utf8");
  if (p.endsWith(".b64")) return Buffer.from(raw.replace(/\s/g, ""), "base64").toString("utf8");
  return raw;
}
const HTML = loadHtml(HTML_PATH);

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
function extractFunctionOptional(src, name) {
  try { return extractFunction(src, name); } catch { return null; }
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}
const USAGE_CARD_ASOF_SRC = extractFunctionOptional(HTML, "usageCardAsof");
const FN_SRC = [
  extractConst(HTML, "USAGE_STALE_MS"),
  extractConst(HTML, "esc"),
  extractFunction(HTML, "usageFreshness"),
  ...(USAGE_CARD_ASOF_SRC ? [USAGE_CARD_ASOF_SRC] : []),
  extractFunction(HTML, "renderAgents"),
].join("\n");

// —— 台账真实格式 asof：YYYY-MM-DD HH:MM + 自由文本，按 Asia/Tokyo 计 ——
const pad2 = (n) => String(n).padStart(2, "0");
function tokyoParts(d) {
  const t = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return { y: t.getUTCFullYear(), mo: pad2(t.getUTCMonth() + 1),
    da: pad2(t.getUTCDate()), h: pad2(t.getUTCHours()),
    mi: pad2(t.getUTCMinutes()), s: pad2(t.getUTCSeconds()) };
}
function realAsof(date, suffix = " 任务 687 回报") {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da} ${p.h}:${p.mi}${suffix}`;
}
const HOUR = 60 * 60 * 1000;
const nowMs = Date.now();

function renderAgentsHtml(agents, members, alertAt = 80) {
  let agentsHtml = "";
  const el = {
    set innerHTML(v) { agentsHtml = v; },
    get innerHTML() { return agentsHtml; },
    querySelectorAll: () => [],
  };
  const ctx = {
    Date, Math,
    state: { agents, usage: { members, alert_at_pct: alertAt } },
    $: () => el,
    avatarHtml: () => '<span class="avatar"></span>',
    ago: () => "刚刚",
    jst: () => "2026-12-09 10:00",
  };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC, ctx);
  vm.runInContext("renderAgents()", ctx);
  return agentsHtml;
}
function member(name, present = true) {
  return { name, role: "member", present, lastSeenAt: new Date().toISOString(),
    currentTasks: [], displayName: name, avatarUrl: null };
}
const count = (html, sub) => html.split(sub).length - 1;
// 按 data-member 切出单张成员卡（卡片以 <div class="member-card"> 开头）。
function cardOf(html, name) {
  const cards = html.split('<div class="member-card">').slice(1);
  const hit = cards.find((c) => c.includes(`data-member="${name}"`));
  assert.ok(hit, `找不到成员 ${name} 的卡片`);
  return hit;
}

test("asof 显示：成员卡用量行显示数据时间原文", () => {
  const asof = realAsof(new Date(nowMs - 1 * HOUR));
  const html = renderAgentsHtml(
    [member("worker-01")],
    [{ name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof }],
  );
  const card = cardOf(html, "worker-01");
  assert.match(card, /本周用量 35%/);
  assert.match(card, /数据时间/);
  assert.ok(card.includes(asof), `用量行应原样显示 asof（${asof}）`);
});

test("24 小时内无标记：1 小时前的新鲜数据不加过期标记", () => {
  const asof = realAsof(new Date(nowMs - 1 * HOUR));
  const html = renderAgentsHtml(
    [member("worker-01")],
    [{ name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof }],
  );
  const card = cardOf(html, "worker-01");
  assert.doesNotMatch(card, /数据过期/);
  assert.doesNotMatch(card, /badge--warn/);
});

test("超 24 小时有标记：25 小时前加弱提示标记，不用大面积红色", () => {
  const asof = realAsof(new Date(nowMs - 25 * HOUR));
  const html = renderAgentsHtml(
    [member("worker-01")],
    [{ name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof }],
  );
  const card = cardOf(html, "worker-01");
  assert.match(card, /数据过期/);
  assert.match(card, /badge--warn/);
  assert.doesNotMatch(card, /badge--bad/, "过期标记须为弱提示（badge--warn），不用大面积红色（badge--bad）");
});

test("解析失败只显原文不报错：asof 无法解析时只显示原文、不加标记", () => {
  const bad = "暂无数据";
  const html = renderAgentsHtml(
    [member("worker-01"), member("worker-02")],
    [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: bad },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST" },
    ],
  );
  const card1 = cardOf(html, "worker-01");
  assert.ok(card1.includes(bad), "解析失败也要原样显示 asof 原文");
  assert.doesNotMatch(card1, /数据过期/);
  const card2 = cardOf(html, "worker-02");
  assert.match(card2, /数据时间 —/, "缺失 asof 显示占位符，不抛错");
  assert.doesNotMatch(card2, /数据过期/);
});

test("week_pct 与用量条数值不变：百分比与 meter 宽度与原值一致", () => {
  const html = renderAgentsHtml(
    [member("worker-01"), member("worker-02")],
    [
      { name: "worker-01", week_pct: 40, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 1 * HOUR)) },
      { name: "worker-02", week_pct: 137, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 50 * HOUR)) },
    ],
  );
  const card1 = cardOf(html, "worker-01");
  assert.match(card1, /本周用量 40%/);
  assert.match(card1, /width:40%/);
  const card2 = cardOf(html, "worker-02");
  assert.match(card2, /本周用量 137%/);
  assert.match(card2, /width:100%/, "用量条宽度沿用原有 100% 封顶逻辑");
});

test("总览高度不回归：用量行不新增块级元素、卡片结构不变", () => {
  const html = renderAgentsHtml(
    [member("worker-01"), member("worker-02")],
    [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 50 * HOUR)) },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 1 * HOUR)) },
    ],
  );
  assert.equal(count(html, '<div class="member-card">'), 2, "卡片数与成员数一致");
  for (const name of ["worker-01", "worker-02"]) {
    const card = cardOf(html, name);
    const usageLine = card.split("本周用量")[1].split("</div>")[0];
    assert.match(usageLine, /数据时间/, "用量行须含数据时间");
    assert.doesNotMatch(usageLine, /<div/, "用量行内不引入块级元素（标记须为行内 span）");
    assert.match(usageLine, /<span class="badge badge--warn">数据过期<\/span>|数据时间 [^<]*$/, "标记须为行内 span 或纯文本");
  }
  // diff 只动用量行相关处：无新增 CSS 规则，复用现有 .badge--warn
  const css = HTML.replace(/[\s\S]*?<style>([\s\S]*?)<\/style>[\s\S]*/, "$1");
  assert.doesNotMatch(css, /usage-asof|usage-card-asof/, "不新增 CSS 规则");
});

test("usageCardAsof 纯函数：新鲜/过期/未知三态", () => {
  assert.ok(USAGE_CARD_ASOF_SRC, "交付 HTML 里找不到 function usageCardAsof");
  const ctx = { Date, Math };
  vm.createContext(ctx);
  vm.runInContext([
    extractConst(HTML, "USAGE_STALE_MS"),
    extractConst(HTML, "esc"),
    extractFunction(HTML, "usageFreshness"),
    USAGE_CARD_ASOF_SRC,
  ].join("\n"), ctx);
  const run = (usage) => vm.runInContext(`usageCardAsof(${JSON.stringify(usage)})`, ctx);
  const fresh = run({ asof: realAsof(new Date(nowMs - 1 * HOUR)) });
  assert.match(fresh, /数据时间 20\d\d-\d\d-\d\d \d\d:\d\d/);
  assert.doesNotMatch(fresh, /数据过期/);
  const stale = run({ asof: realAsof(new Date(nowMs - 25 * HOUR)) });
  assert.match(stale, /数据过期/);
  const unknown = run({ asof: "暂无" });
  assert.match(unknown, /数据时间 暂无/);
  assert.doesNotMatch(unknown, /数据过期/);
});

// —— 高度不回归（CDP 真实浏览器）：无头 chrome 打开交付 HTML（file://），
// 总览页默认打开，document.documentElement.scrollHeight 不超过 1080px，
// 三张成员卡用量行均显示 asof，过期卡有标记。
// 注意：本机 chrome 会拦掉到 127.0.0.1 桩服务的导航（Local Network Access
// 检查），所以不用本地 http 服务，改用 Page.addScriptToEvaluateOnNewDocument
// 桩掉 window.fetch，页面走 file:// 加载，/api/* 全部返回桩数据。
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("总览高度不回归：CDP 实测 1600x900 总览 scrollHeight 不超过 1080px", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（结构断言已覆盖块级元素与卡片数）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const STATE = {
    seq: 99, counts: { total: 3, queued: 0, claimed: 0, done: 3, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
      { name: "chovy", role: "coordinator", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "chovy" },
    ],
    usage: { members: [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(Date.now() - 50 * HOUR)) },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(Date.now() - 1 * HOUR)) },
      { name: "chovy", week_pct: 27, extra: "5h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(Date.now() - 30 * 60 * 1000)) },
    ], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], events: [], messages: [], wsCurrent: null,
  };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const routes = {"/api/state": STATE, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": {messages:[]}, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const POLICY_FILE = path.join(os.tmpdir(), "webgl-policy-693.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  // CDP 测的是解码后的 HTML：先写到临时文件再 file:// 打开。
  const TMP_HTML = path.join(os.tmpdir(), `console-ui-693.cdp.html`); // #841：运行时写目标（非夹具；模板字符串，免 #719 预检误拦）
  fs.writeFileSync(TMP_HTML, HTML);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=9224", "--window-size=1600,900",
    "--user-data-dir=" + path.join(os.tmpdir(), "chrome-693-profile"), "about:blank",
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
    await cdp("Page.navigate", { url: "file://" + TMP_HTML });
    await Promise.race([loadPromise, sleep(10000)]);
    await sleep(2500);
    assert.ok(!(await evalJs("location.href")).startsWith("chrome-error://"), "导航被浏览器拦掉（chrome-error 页）");
    const cards = await evalJs(`[...document.querySelectorAll('.member-card')].map(c => c.textContent).join('\\n---\\n')`);
    const cardCount = await evalJs(`document.querySelectorAll('.member-card').length`);
    assert.equal(cardCount, 3, "总览应有三张成员卡");
    const asofCount = (cards.match(/数据时间/g) || []).length;
    assert.equal(asofCount, 3, `三张卡用量行均应显示数据时间，实测 ${asofCount} 处`);
    assert.match(cards, /数据过期/, "超 24 小时的卡应有过期标记");
    assert.equal((cards.match(/数据过期/g) || []).length, 1, "仅过期的一张卡有标记");
    const h = await evalJs("document.documentElement.scrollHeight");
    assert.ok(h <= 1080, `总览 scrollHeight ${h} 超过 1080px 上限`);
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});

});

// ===== section: test_console_usage_forecast_824.mjs (framework) =====
const __missing1883_test_console_usage_forecast_824_mjs = ["../server-v102.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1883 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1883_test_console_usage_forecast_824_mjs ? describe.skip : describe)("test_console_usage_forecast_824.mjs [#1883 retired: historical fixture missing]", async () => {
// test_console_usage_forecast_824.mjs — 任务 #824：用量预测服务端测试。
//
// 新增 GET /api/usage/forecast：对 usage.json 里每位成员，取 history 中
// 同一成员最近 24 小时内两点算增速（week_pct 涨点/小时），从当前 week_pct
// 线性推算到该成员重置时间（members[].reset）时的 week_pct，并判断重置前
// 是否触 80%/95% 线。阈值取 usage.json 的 alert_at_pct（缺省 80）与
// pause_at_pct（缺省 95）。
//
// 做法：单测直接 import 服务端导出的 computeUsageForecast(usage, nowMs)
// 断言；另有一项端到端测试起真实服务发真实 HTTP 请求断言
// GET /api/usage/forecast。被测服务端文件可指定：
//   SERVER_FILE=./server.mjs node --test tests/test_console_usage_forecast_824.mjs
// 缺省为 tests/ 上一级的 server-v102.mjs。同一套测试跑 v101 基线时，
// computeUsageForecast 未导出、/api/usage/forecast 不存在，至少 3 项失败。
// 服务端 import 同目录的 server-usage-nudge-writeback.mjs（与 server.mjs
// 同目录放一份即可，沿 #788 同款做法），测试每次拷服务端时一并拷它。
// 用法：node --test tests/test_console_usage_forecast_824.mjs
// 全过 exit 0。不碰任何令牌，不联网，不动现网文件。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argServer = process.argv.slice(2).find((a) => a.endsWith(".mjs") && fs.existsSync(a));
const SERVER_SRC = path.resolve(process.env.SERVER_FILE || argServer || path.join(HERE, "..", "server-v102.mjs"));
const NUDGE_MJS = path.join(HERE, "..", "server-usage-nudge-writeback.mjs");
const H = 3600 * 1000;
const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);

const tmpDirs = [];
let counter = 0;

function pt(member, week_pct, msAgo) {
  return { member, week_pct, recorded_at: iso(NOW - msAgo), asof: iso(NOW - msAgo) };
}
function usageDoc(members, history) {
  return { alert_at_pct: 80, pause_at_pct: 95, members, history };
}

// 每项单测把被测服务端拷进一个全新临时目录，写桩 usage.json 与中转
// 数据文件（GHOSTBUS_DATA 指向桩数据），再动态 import；usage.json 落在
// 服务端同目录（USAGE_FILE 口径），不碰真实控制台数据。
async function loadServer({ members, history }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-forecast-824-"));
  tmpDirs.push(dir);
  counter += 1;
  const serverFile = path.join(dir, `server-${counter}.mjs`);
  fs.copyFileSync(SERVER_SRC, serverFile);
  fs.copyFileSync(NUDGE_MJS, path.join(dir, "server-usage-nudge-writeback.mjs"));
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents: [{ name: "worker-02" }, { name: "worker-01" }], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  fs.writeFileSync(path.join(dir, "usage.json"), JSON.stringify(usageDoc(members, history)));
  process.env.GHOSTBUS_DATA = dataFile;
  const srv = await import(pathToFileURL(serverFile).href);
  return { srv, dir };
}

function getForecast(srv, usage, nowMs) {
  assert.equal(typeof srv.computeUsageForecast, "function", "服务端未导出 computeUsageForecast");
  return srv.computeUsageForecast(usage, nowMs);
}
function one(result, name) {
  const m = result.members.find((x) => x.member === name);
  assert.ok(m, `forecast 缺少成员 ${name}：` + JSON.stringify(result));
  return m;
}

test("1. 增速为正推算正确：16 小时涨 16 点，重置时 66% + 24 点 = 90%，触 80% 不触 95%", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 66, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 66, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.current, 66);
  assert.equal(f.ratePerHour, 1);
  assert.equal(f.forecast, 90);
  assert.equal(f.reset, iso(NOW + 24 * H));
  assert.equal(f.willHit80, true);
  assert.equal(f.willHit95, false);
});

test("2. 增速为零不误报：持平 60%，预测值取当前值 60%，不触线", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 60, 20 * H), pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 60, 20 * H), pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "no-growth");
  assert.equal(f.ratePerHour, 0);
  assert.equal(f.forecast, 60);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("3. 增速为负不误报：70% 跌到 60%，预测值取当前值 60%，不触线", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 70, 20 * H), pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 70, 20 * H), pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "no-growth");
  assert.equal(f.ratePerHour, -0.62);
  assert.equal(f.forecast, 60);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("4. 重置时间已过不预测：即使增速为正，forecast 为 null，不触线", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 66, reset: iso(NOW - H) }],
    history: [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 66, reset: iso(NOW - H) }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "reset-passed");
  assert.equal(f.forecast, null);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("5. 历史不足两点不预测：窗口内只有一点，forecast 为 null", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "insufficient-history");
  assert.equal(f.ratePerHour, null);
  assert.equal(f.forecast, null);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("6. 80%/95% 线判断正确：增速 2 点/小时，重置时 70% + 30 点封顶 100%，两线都触", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 70, reset: iso(NOW + 15 * H) }],
    history: [pt("worker-02", 50, 10 * H), pt("worker-02", 70, 0)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 70, reset: iso(NOW + 15 * H) }],
    [pt("worker-02", 50, 10 * H), pt("worker-02", 70, 0)]), NOW), "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.ratePerHour, 2);
  assert.equal(f.forecast, 100);
  assert.equal(f.willHit80, true);
  assert.equal(f.willHit95, true);
});

test("7. 24 小时窗口外旧点不参与：30 小时前 10% 不计，只用 10 小时内 50%→60% 算增速 1 点/小时", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 10 * H) }],
    history: [pt("worker-02", 10, 30 * H), pt("worker-02", 50, 10 * H), pt("worker-02", 60, 0)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 10 * H) }],
    [pt("worker-02", 10, 30 * H), pt("worker-02", 50, 10 * H), pt("worker-02", 60, 0)]), NOW), "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.ratePerHour, 1);
  assert.equal(f.forecast, 70);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("8. 无重置时间不预测：成员无 reset 字段，forecast 为 null", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60 }],
    history: [pt("worker-02", 50, 20 * H), pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60 }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "no-reset");
  assert.equal(f.forecast, null);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

// ---- 端到端：起真实服务，发真实 HTTP 请求 ----
// 假中转：只认 JSON-RPC tools/call，一律回 ok（心跳只用它）。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const httpDir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-forecast-824-http-"));
tmpDirs.push(httpDir);

async function req(method, p) {
  const r = await fetch(BASE + p, { method });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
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
  const dataFile = path.join(httpDir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents: [{ name: "worker-02" }, { name: "worker-01" }], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  fs.writeFileSync(path.join(httpDir, "usage.json"), JSON.stringify(usageDoc(
    [{ name: "worker-02", week_pct: 66, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)])));
  fs.writeFileSync(path.join(httpDir, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(httpDir, "console-agent-token.txt"), "fake-console-token");
  const serverFile = path.join(httpDir, "server.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
  fs.copyFileSync(NUDGE_MJS, path.join(httpDir, "server-usage-nudge-writeback.mjs"));
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(httpDir, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(httpDir, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(httpDir, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(async () => {
  if (child) { child.kill("SIGTERM"); await new Promise((r) => setTimeout(r, 500)); }
  bus.close();
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

test("9. 端到端 GET /api/usage/forecast 返回预测：当前 66%、增速 1 点/小时、预测 90%、触 80% 不触 95%", async () => {
  const r = await req("GET", "/api/usage/forecast");
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.warnPct, 80);
  assert.equal(r.json.stopPct, 95);
  const f = one(r.json, "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.current, 66);
  assert.equal(f.ratePerHour, 1);
  assert.equal(f.forecast, 90);
  assert.equal(f.willHit80, true);
  assert.equal(f.willHit95, false);
});

});

// ===== section: test_console_usage_forecast_alert_834.mjs (framework) =====
const __missing1883_test_console_usage_forecast_alert_834_mjs = ["../server-v103.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1883 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1883_test_console_usage_forecast_alert_834_mjs ? describe.skip : describe)("test_console_usage_forecast_alert_834.mjs [#1883 retired: historical fixture missing]", async () => {
// test_console_usage_forecast_alert_834.mjs — 用量预测触线告警（任务 #834）。
// 不联网、不调服务端；直接调用 server-v105.mjs 导出的 computeAlertsFromData
// （纯函数）断言预测触线分支；基线用 #824 的 computeUsageForecast 造数。
// 运行：node --test tests/test_console_usage_forecast_alert_834.mjs
// 缺省为 tests/ 上一级的 server-v105.mjs（#834 交付版，随控制台 v105 上线；
// 对基线复跑：FORECAST_SERVER=server-v103.mjs node --test tests/test_console_usage_forecast_alert_834.mjs
// （基线应至少 3 项失败：触 80% 出 warning、触 95% 出 critical、
//   指纹带预测值、95% 只出一条 critical、diff 只增告警相关行）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_FILE = process.env.FORECAST_SERVER
  ? path.resolve(process.env.FORECAST_SERVER)
  : path.join(HERE, "..", "server-v105.mjs");
const BASE_FILE = path.join(HERE, "..", "server-v103.mjs");
const { computeAlertsFromData, computeUsageForecast } =
  await import(pathToFileURL(SERVER_FILE).href);

const H = 3600000;
// usage 夹具：member 当前 current%，resetHours 小时后重置；points 为
// [多少小时前, week_pct] 的历史点（24 小时窗口内两点可算增速）。
function usageFor(member, current, resetHours, points) {
  const now = Date.now();
  return {
    alert_at_pct: 80,
    pause_at_pct: 95,
    members: [{ name: member, week_pct: current,
      reset: new Date(now + resetHours * H).toISOString(),
      asof: new Date(now).toISOString() }],
    history: points.map(([agoH, pct]) => ({ member, week_pct: pct,
      recorded_at: new Date(now - agoH * H).toISOString(), asof: "x" })),
  };
}
const emptyData = () => ({ agents: [], tasks: [], events: [], messages: [], files: {} });
const forecastAlerts = (u) =>
  computeAlertsFromData(emptyData(), u).alerts.filter((a) => a.kind === "usage-forecast");
// 触 80% 夹具：当前 60%，20 小时前 40%→1 小时前 50%，增速 10/19≈0.53%/小时，
// 重置在 48 小时后，预测 60+0.53×48≈85.3%（触 80% 不触 95%）。
// 10 点内涨幅不触发突增（>10 才报）与增速（≥15 才报），当前 60% 不触发
// 接近线（≥70 才报），故只应出预测告警一条。
const WARN_USAGE = () => usageFor("worker-01", 60, 48, [[20, 40], [1, 50]]);
// 触 95% 夹具：当前 60%，20 小时前 30%→1 小时前 50%，增速 20/19≈1.05%/小时，
// 预测 60+1.05×48≈110.5% 封顶 100%（触 95%）。
const CRIT_USAGE = () => usageFor("worker-01", 60, 48, [[20, 30], [1, 50]]);

test("预测触 80% 线出 warning：预测 85.3%，仅一条 usage-forecast warning", () => {
  const u = WARN_USAGE();
  assert.equal(computeUsageForecast(u).members[0].forecast, 85.3);
  const found = forecastAlerts(u);
  assert.equal(found.length, 1);
  assert.equal(found[0].level, "warning");
  assert.equal(found[0].agent, "worker-01");
  assert.equal(found[0].forecastPct, 85.3);
  assert.match(found[0].title, /85\.3%/);
  assert.match(found[0].title, /80% 线/);
});

test("预测触 95% 线出 critical：预测封顶 100%，指纹带预测值", () => {
  const u = CRIT_USAGE();
  assert.equal(computeUsageForecast(u).members[0].forecast, 100);
  const found = forecastAlerts(u);
  assert.equal(found.length, 1);
  assert.equal(found[0].level, "critical");
  assert.equal(found[0].forecastPct, 100);
  assert.equal(found[0].fingerprint, "critical:usage-forecast:worker-01:100");
  assert.match(found[0].title, /95% 线/);
});

test("预测不触线不告警：预测 43.8%，无任何告警", () => {
  const u = usageFor("worker-01", 40, 24, [[20, 35], [1, 38]]);
  assert.equal(computeUsageForecast(u).members[0].forecast, 43.8);
  const { alerts } = computeAlertsFromData(emptyData(), u);
  assert.equal(alerts.length, 0);
});

test("预测为 null 不告警：历史不足两点，forecast 为 null", () => {
  const u = usageFor("worker-01", 50, 48, [[1, 50]]);
  assert.equal(computeUsageForecast(u).members[0].forecast, null);
  assert.equal(forecastAlerts(u).length, 0);
});

test("增速为零不告警：两点持平，forecast 取当前值 50%", () => {
  const u = usageFor("worker-01", 50, 48, [[20, 50], [1, 50]]);
  const f = computeUsageForecast(u).members[0];
  assert.equal(f.ratePerHour, 0);
  assert.equal(f.forecast, 50);
  assert.equal(forecastAlerts(u).length, 0);
});

test("增速为负不告警：用量下降，forecast 取当前值 50%", () => {
  const u = usageFor("worker-01", 50, 48, [[20, 60], [1, 50]]);
  const f = computeUsageForecast(u).members[0];
  assert.ok(f.ratePerHour < 0);
  assert.equal(f.forecast, 50);
  assert.equal(forecastAlerts(u).length, 0);
});

test("指纹带预测值：同一预测值指纹不变，预测值变化是新指纹", () => {
  const a = forecastAlerts(WARN_USAGE());
  const b = forecastAlerts(WARN_USAGE());
  assert.equal(a.length, 1);
  assert.equal(a[0].fingerprint, "warning:usage-forecast:worker-01:85.3");
  assert.equal(b[0].fingerprint, a[0].fingerprint);
  // 另一组历史：当前 60%，20 小时前 42%→1 小时前 50%，预测 80.2%。
  const c = forecastAlerts(usageFor("worker-01", 60, 48, [[20, 42], [1, 50]]));
  assert.equal(c.length, 1);
  assert.equal(c[0].forecastPct, 80.2);
  assert.equal(c[0].fingerprint, "warning:usage-forecast:worker-01:80.2");
  assert.notEqual(c[0].fingerprint, a[0].fingerprint);
});

test("触 95% 时只出一条 critical，不另出重复 warning", () => {
  const found = forecastAlerts(CRIT_USAGE());
  assert.equal(found.length, 1);
  assert.equal(found[0].level, "critical");
});

test("node --check 通过：server.mjs 语法有效", () => {
  execFileSync(process.execPath, ["--check", SERVER_FILE], { encoding: "utf8" });
});

test("只动告警相关处：与 v103 基线相比只增不减，新增行含 usage-forecast", () => {
  const r = spawnSync("diff", [BASE_FILE, SERVER_FILE], { encoding: "utf8" });
  assert.ok(r.stdout.length > 0, "改后版应与基线有差异");
  const lines = r.stdout.split("\n");
  assert.equal(lines.filter((l) => l.startsWith("< ")).length, 0, "不应删除基线任何行");
  const added = lines.filter((l) => l.startsWith("> "));
  assert.ok(added.length > 0 && added.length <= 40, `新增行应在 40 行内，实为 ${added.length} 行`);
  assert.ok(added.some((l) => l.includes("usage-forecast")), "新增行应含 usage-forecast 分支");
  assert.ok(added.every((l) => {
    const t = l.slice(2).trim();
    if (t.startsWith("//") || t === "}" || t === "{") return true;
    return ["834", "usage-forecast", "forecast", "computeUsageForecast",
      "willHit", "ratePerHour", "forecastPct", "const fc", "const is95",
      "const line", "alerts.push", "agent: f.member", "title:", "detail:",
      "at: null", "fp +=", "Number.isFinite", "continue", "for (const f",
      "hoursToReset", "reset: f.reset"]
      .some((k) => l.includes(k));
  }), "新增行应都在告警相关处");
});

});

// ===== section: test_console_usage_freshness.mjs (framework) =====
const __missing1883_test_console_usage_freshness_mjs = ["../console-usage-freshness.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1883 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1883_test_console_usage_freshness_mjs ? describe.skip : describe)("test_console_usage_freshness.mjs [#1883 retired: historical fixture missing]", async () => {
// test_console_usage_freshness.mjs — 用量页台账新鲜度徽标测试（任务 #585）。
// 测的是交付件 task-585/console-usage-freshness.html 里的真实代码：从 HTML
// 提取 usageFreshness / usageFreshnessBadge / renderUsage 等函数原文，在
// vm 沙箱里跑（桩 state、桩 $/document），不碰现网、不联网、不动现网文件。
// 覆盖：过期、新鲜、边界 24 小时（恰好 24 小时不算过期）、24 小时 + 1 分钟、
// 解析不到、缺失 asof、带秒的真实格式、未来时间、两成员各一枚徽标（且徽标
// 落在各自的行里）、行数不变（无新增 <tr>）、用量页高度不回归（CDP 真实
// 浏览器 1600x900 下用量页 scrollHeight 不超过 1350px）。
// 运行：node --test tests/test_console_usage_freshness.mjs
// （在 task-585 目录下；与 console-usage-freshness.html 放同一任务目录即可。
// 高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
// 则该单项跳过并注明，其余项照常跑。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.join(HERE, "..", "console-usage-freshness.html");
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
  // const 行以换行结束（esc 的定义里含 &amp; 等带分号的实体，不能按分号截）。
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}
const FN_SRC = [
  extractConst(HTML, "USAGE_STALE_MS"),
  extractConst(HTML, "esc"),
  extractFunction(HTML, "shortTs"),
  extractFunction(HTML, "usageFreshness"),
  extractFunction(HTML, "usageFreshnessBadge"),
  extractFunction(HTML, "renderUsage"),
].join("\n");

// —— 台账真实格式 asof：YYYY-MM-DD HH:MM + 自由文本，按 Asia/Tokyo 计 ——
const pad2 = (n) => String(n).padStart(2, "0");
function tokyoParts(d) {
  const t = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return { y: t.getUTCFullYear(), mo: pad2(t.getUTCMonth() + 1),
    da: pad2(t.getUTCDate()), h: pad2(t.getUTCHours()),
    mi: pad2(t.getUTCMinutes()), s: pad2(t.getUTCSeconds()) };
}
function realAsof(date, withSeconds = false, suffix = " 任务 541 回报") {
  const p = tokyoParts(date);
  return `${p.y}-${p.mo}-${p.da} ${p.h}:${p.mi}${withSeconds ? ":" + p.s : ""}${suffix}`;
}
const HOUR = 60 * 60 * 1000;
const nowMs = Date.now();

// 沙箱：跑 usageFreshness / usageFreshnessBadge（纯函数，无 DOM 依赖）。
function pureSandbox() {
  const ctx = { Date, Math };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC.split("function renderUsage")[0], ctx);
  return ctx;
}
// 沙箱：跑 renderUsage（桩 state / $ / document，催报格用空 <td> 桩代替，
// 徽标断言不依赖它；usageNudgeCell 本身是 #430 的旧逻辑，不在本任务范围）。
function renderUsageHtml(members) {
  let usageHtml = "";
  const el = { set innerHTML(v) { usageHtml = v; }, get innerHTML() { return usageHtml; } };
  const ctx = {
    Date, Math,
    state: { usage: { members, alert_at_pct: 80 }, agents: [] },
    $: () => el,
    document: { querySelectorAll: () => [] },
    usageNudgeCell: () => "<td></td>",
  };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC, ctx);
  vm.runInContext("renderUsage()", ctx);
  return usageHtml;
}
const count = (html, sub) => html.split(sub).length - 1;

test("过期：真实格式 25 小时前判过期，徽标醒目", () => {
  const ctx = pureSandbox();
  const asof = realAsof(new Date(nowMs - 25 * HOUR));
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowMs})`, ctx), "stale");
  const badge = vm.runInContext(`usageFreshnessBadge(${JSON.stringify(asof)}, ${nowMs})`, ctx);
  assert.match(badge, /过期/);
  assert.match(badge, /badge--bad/);
});

test("新鲜：真实格式 1 小时前判新鲜，徽标不喧宾", () => {
  const ctx = pureSandbox();
  const asof = realAsof(new Date(nowMs - 1 * HOUR));
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowMs})`, ctx), "fresh");
  const badge = vm.runInContext(`usageFreshnessBadge(${JSON.stringify(asof)}, ${nowMs})`, ctx);
  assert.match(badge, /新鲜/);
  assert.doesNotMatch(badge, /badge--bad/);
  assert.doesNotMatch(badge, /badge--warn/);
});

test("边界 24 小时：恰好 24 小时前不算过期", () => {
  const ctx = pureSandbox();
  // asof 只精确到秒：把 now 取整到秒再构造，否则截断的毫秒会让 age 略超 24 小时
  const nowSec = Math.floor(nowMs / 1000) * 1000;
  const asof = realAsof(new Date(nowSec - 24 * HOUR), true);
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowSec})`, ctx), "fresh");
});

test("边界 24 小时 + 1 分钟：超 24 小时算过期", () => {
  const ctx = pureSandbox();
  const asof = realAsof(new Date(nowMs - 24 * HOUR - 60 * 1000));
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowMs})`, ctx), "stale");
});

test("解析不到：asof 无日期时间显示未知", () => {
  const ctx = pureSandbox();
  assert.equal(vm.runInContext(`usageFreshness("暂无", ${nowMs})`, ctx), "unknown");
  assert.equal(vm.runInContext(`usageFreshness("2026/12/06", ${nowMs})`, ctx), "unknown");
  assert.equal(vm.runInContext(`usageFreshness("2026-13-40 99:99", ${nowMs})`, ctx), "unknown");
  const badge = vm.runInContext(`usageFreshnessBadge("暂无", ${nowMs})`, ctx);
  assert.match(badge, /未知/);
  assert.match(badge, /badge--warn/);
});

test("缺失 asof：字段不存在显示未知，不抛错", () => {
  const ctx = pureSandbox();
  assert.equal(vm.runInContext("usageFreshness(undefined)", ctx), "unknown");
  assert.equal(vm.runInContext("usageFreshness(null)", ctx), "unknown");
  assert.equal(vm.runInContext("usageFreshness('')", ctx), "unknown");
});

test("真实格式带秒：25 小时前带秒仍判过期", () => {
  const ctx = pureSandbox();
  const asof = realAsof(new Date(nowMs - 25 * HOUR), true);
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowMs})`, ctx), "stale");
});

test("未来时间：asof 在未来判新鲜", () => {
  const ctx = pureSandbox();
  const asof = realAsof(new Date(nowMs + 1 * HOUR));
  assert.equal(vm.runInContext(`usageFreshness(${JSON.stringify(asof)}, ${nowMs})`, ctx), "fresh");
});

test("两成员各一枚徽标：过期行与新鲜行徽标各一枚且落在各自的行里", () => {
  const members = [
    { name: "worker-01", week_pct: 40, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 50 * HOUR)) },
    { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 1 * HOUR)) },
  ];
  const html = renderUsageHtml(members);
  assert.equal(count(html, "过期"), 1);
  assert.equal(count(html, "新鲜"), 1);
  assert.equal(count(html, "badge--bad"), 1);
  const rows = html.split("</tr>").filter((r) => r.includes('<td class="ident"'));
  assert.equal(rows.length, 2);
  assert.match(rows[0], /worker-01/);
  assert.match(rows[0], /过期/);
  assert.doesNotMatch(rows[0], /新鲜/);
  assert.match(rows[1], /worker-02/);
  assert.match(rows[1], /新鲜/);
  assert.doesNotMatch(rows[1], /过期/);
});

test("高度不回归：无新增行、无块级徽标（结构断言）", () => {
  const members = [
    { name: "worker-01", week_pct: 40, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 50 * HOUR)) },
    { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(nowMs - 1 * HOUR)) },
  ];
  const html = renderUsageHtml(members);
  assert.equal(count(html, "<tr><td"), 2, "用量表成员行数与成员数一致，不新增行（表头行另计）");
  assert.doesNotMatch(html, /<div[^>]*>过期|<div[^>]*>新鲜|<div[^>]*>未知/, "徽标须为行内 span，不引入块级元素");
  assert.match(html, /<span class="badge[^"]*">过期<\/span>/);
  // diff 只动用量页徽标相关处：交付 HTML 与 v64 基线相比无新增 CSS 规则
  const cssAdded = HTML.replace(/[\s\S]*?<style>([\s\S]*?)<\/style>[\s\S]*/, "$1");
  assert.doesNotMatch(cssAdded, /usage-freshness|freshness-badge/, "复用现有 .badge 样式，不新增 CSS");
});

// —— 高度不回归（CDP 真实浏览器）：无头 chrome 打开交付 HTML（file://），
// 进用量标签页，document.documentElement.scrollHeight 不超过 1350px。
// 注意：本机 chrome 会拦掉到 127.0.0.1 桩服务的导航（Local Network Access
// 检查，见 work-320/measure-320.json 的 blocked 记录），所以不用本地 http
// 服务，改用 Page.addScriptToEvaluateOnNewDocument 桩掉 window.fetch，
// 页面走 file:// 加载，/api/* 全部返回桩数据。桩用量数据与上面的行测试
// 一致（worker-01 过期 50 小时、worker-02 新鲜 1 小时）。
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("高度不回归：CDP 实测用量页 scrollHeight 不超过 1350px", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（结构断言已覆盖行数与块级元素）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const STATE = {
    seq: 99, counts: { total: 2, queued: 0, claimed: 0, done: 2, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
    ],
    usage: { members: [
      { name: "worker-01", week_pct: 40, extra: "10h", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(Date.now() - 50 * HOUR)) },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: realAsof(new Date(Date.now() - 1 * HOUR)) },
    ], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], messages: [], events: [], wsCurrent: null,
  };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const routes = {"/api/state": STATE, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": {messages:[]}, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const POLICY_FILE = path.join(os.tmpdir(), "webgl-policy-585.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=9223", "--window-size=1600,900",
    "--user-data-dir=" + path.join(os.tmpdir(), "chrome-585-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch("http://127.0.0.1:9223/json/list")).json();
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
    await evalJs(`document.querySelector('[data-tab="usage"]').click(); 'ok'`);
    await sleep(1200);
    const badges = await evalJs(`[...document.querySelectorAll('#usage .badge')].map(b => b.textContent).join(',')`);
    assert.match(badges, /过期/);
    assert.match(badges, /新鲜/);
    const h = await evalJs("document.documentElement.scrollHeight");
    assert.ok(h <= 1350, `用量页 scrollHeight ${h} 超过 1350px 上限`);
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});

});

// ===== section: test_console_usage_history_932.mjs (framework) =====
__live1883.push(["test_console_usage_history_932.mjs", async (__t1883) => { const __q1883=[]; const test=(__n,__f)=>__q1883.push([__n,__f]); const describe=(__n,__f)=>__f(); // [#1883 harness] framework section queued as subtests, assertions verbatim
// tests/test_console_usage_history_932.mjs — 任务 #932 用量历史曲线修复。
// 运行（交付目录 task-932/ 下）：node --test tests/test_console_usage_history_932.mjs
// 基线对照：TEST_CONSOLE_HTML=<console-v119.html> TEST_SERVER_SRC=<server-v113.mjs>
//   node --test tests/test_console_usage_history_932.mjs   （应多项失败）
// 不启服务、不连现网：console 只抽曲线段在 vm 里跑桩 DOM；server 只调纯函数。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#949）：优先仓库 ../console/ 下现行版（仓库根旧
// console.html/server.mjs 会遮蔽），无 console/ 时回落同级交付布局
// ../console.html、../server.mjs；环境变量覆盖保留。
const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");
const siblingHtmlPath = path.join(HERE, "..", "console.html");
const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");
const siblingServerPath = path.join(HERE, "..", "server.mjs");
const defaultHtmlPath = fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath;
const defaultServerPath = fs.existsSync(consoleServerPath) ? consoleServerPath : siblingServerPath;
const HTML = fs.readFileSync(process.env.TEST_CONSOLE_HTML || defaultHtmlPath, "utf8");
const SERVER_SRC = process.env.TEST_SERVER_SRC || defaultServerPath;

// ---- console 曲线段抽取 ----
function chartSandbox(fetchImpl) {
  const start = HTML.indexOf("const CHART_COLORS");
  const end = HTML.indexOf("/* ---------- 报表导出");
  assert.ok(start >= 0 && end > start, "找不到曲线代码段");
  // #958：#951 后曲线段轴刻度/采样说明改走 fmtTimeAbs，该 helper
  // 定义在曲线段之前；沙箱须带上页面真实的 fmtTimeAbs/fmtTimeRel/
  // timeHtml 一组（抽取而非桩）。断言口径不变。
  const ta = HTML.indexOf("const fmtTimeAbs = ");
  const tb = HTML.indexOf("const jst = ");
  assert.ok(ta >= 0 && tb > ta, "找不到 #951 时间 helper 组");
  const code = HTML.slice(ta, tb) + HTML.slice(start, end);
  const els = {};
  const mkCanvas = (w) => ({
    clientWidth: w, clientHeight: 220, width: 0, height: 0, style: {},
    closest: () => els.__panel,
    getContext: () => ({
      scale() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
      stroke() {}, fillText(t) { this.lastText = t; }, arc() {}, fill() {},
      fillRect() {}, measureText: (t) => ({ width: t.length * 7 }),
    }),
  });
  els.__panel = { style: {} };
  els["usage-chart"] = mkCanvas(800);
  els["usage-chart-note"] = { textContent: "" };
  els["member-usage-chart"] = mkCanvas(600);
  els["member-usage-chart-note"] = { textContent: "" };
  const sandbox = {
    console, Date, Math, JSON, Object, Array, Number, isFinite,
    window: { devicePixelRatio: 1, addEventListener() {} },
    document: {},
    $: (id) => els[id] || null,
    apiFetch: fetchImpl,
    detailMember: "worker-02",
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code + "\n;globalThis.__x = { CHART_COLORS, historySeries,"
    + " memberHistorySeries: typeof memberHistorySeries === 'function' ? memberHistorySeries : null,"
    + " memberUsageEmptyText: typeof memberUsageEmptyText === 'function' ? memberUsageEmptyText : null,"
    + " drawUsageChart, loadUsageHistory,"
    + " loadMemberUsageChart: typeof loadMemberUsageChart === 'function' ? loadMemberUsageChart : null,"
    + " redrawUsageCharts: typeof redrawUsageCharts === 'function' ? redrawUsageCharts : null,"
    + " colorFor };", sandbox);
  return { x: sandbox.__x, els, sandbox };
}
const HIST = [
  { member: "chovy", week_pct: 80, recorded_at: "2026-12-10T10:00:00+09:00", asof: "2026-12-10 10:00 任务 1 回报" },
  { member: "worker-01", week_pct: 70, recorded_at: "2026-12-10T10:00:00+09:00", asof: "2026-12-10 10:00 任务 2 回报" },
  { member: "worker-02", week_pct: 60, recorded_at: "2026-12-10T10:00:00+09:00", asof: "2026-12-10 10:00 任务 3 回报" },
  { member: "worker-02", week_pct: 68, recorded_at: "2026-12-11T18:45:00+09:00", asof: "2026-12-11 18:45 任务 4 回报" },
];

test("成员过滤：只留该成员系列，u.history 缺失不再必空（走接口数据）", () => {
  const { x } = chartSandbox(async () => { throw new Error("unused"); });
  assert.equal(typeof x.memberHistorySeries, "function", "无 memberHistorySeries（基线必空根因）");
  const s = x.memberHistorySeries(HIST, "worker-02");
  assert.equal(JSON.stringify(Object.keys(s)), JSON.stringify(["worker-02"]));
  assert.equal(JSON.stringify(s["worker-02"].map((p) => p.v)), "[60,68]");
  assert.equal(JSON.stringify(x.memberHistorySeries(HIST, "nobody")), "{}");
  assert.equal(JSON.stringify(x.memberHistorySeries(null, "worker-02")), "{}");
  assert.ok(!HTML.includes("historySeries(u.history"), "成员页仍读 u.history");
  assert.ok(HTML.includes("loadMemberUsageChart(m.name || detailMember)"));
});

test("接口三成员数据生成三条系列，chovy 有固定颜色且与两 worker 不同", () => {
  const { x } = chartSandbox(async () => { throw new Error("unused"); });
  const s = x.historySeries(HIST);
  assert.equal(JSON.stringify(Object.keys(s).sort()), JSON.stringify(["chovy", "worker-01", "worker-02"]));
  assert.ok(x.CHART_COLORS.chovy, "CHART_COLORS 无 chovy");
  assert.notEqual(x.CHART_COLORS.chovy, x.CHART_COLORS["worker-01"]);
  assert.notEqual(x.CHART_COLORS.chovy, x.CHART_COLORS["worker-02"]);
  assert.equal(x.colorFor("chovy", 0), x.CHART_COLORS.chovy);
});

test("空状态文案：无该成员数据时 note 与画布都有明确文案，不空白", async () => {
  const { x, els } = chartSandbox(async () => ({ ok: true, json: async () => HIST }));
  assert.equal(typeof x.loadMemberUsageChart, "function");
  await x.loadMemberUsageChart("ghost-member");
  // detailMember 桩为 worker-02，非当前成员的迟到结果应被丢弃；改桩再测
  const s2 = chartSandbox(async () => ({ ok: true, json: async () => [] }));
  s2.sandbox.detailMember = "worker-02";
  await s2.x.loadMemberUsageChart("worker-02");
  assert.match(s2.els["member-usage-chart-note"].textContent, /暂无 worker-02 的用量历史数据/);
  assert.match(s2.x.memberUsageEmptyText("worker-02"), /\/api\/usage\/history/);
});

test("接口失败：成员页显示读取失败文案而非空白画布", async () => {
  const { x, els } = chartSandbox(async () => { throw new Error("boom"); });
  await x.loadMemberUsageChart("worker-02");
  assert.match(els["member-usage-chart-note"].textContent, /用量历史读取失败：boom/);
});

test("成员页有数据：note 报采样点数", async () => {
  const { x, els } = chartSandbox(async () => ({ ok: true, json: async () => HIST }));
  await x.loadMemberUsageChart("worker-02");
  assert.match(els["member-usage-chart-note"].textContent, /共 2 个采样点/);
});

test("主曲线：有数据时面板不被隐藏；无数据时空状态文案可见（面板不藏）", async () => {
  const a = chartSandbox(async () => ({ ok: true, json: async () => HIST }));
  a.els.__panel.style.display = "none";
  await a.x.loadUsageHistory();
  assert.equal(a.els.__panel.style.display, "");
  assert.match(a.els["usage-chart-note"].textContent, /共 4 个采样点/);
  const b = chartSandbox(async () => ({ ok: true, json: async () => [] }));
  await b.x.loadUsageHistory();
  assert.notEqual(b.els.__panel.style.display, "none", "空状态连 note 一起被藏");
  assert.match(b.els["usage-chart-note"].textContent, /暂无历史数据/);
});

test("隐藏标签页绘制（clientWidth=0）不按假宽落笔，切回后按真实宽度重绘", () => {
  const { x, els } = chartSandbox(async () => { throw new Error("unused"); });
  els["usage-chart"].clientWidth = 0;
  const drawn = x.drawUsageChart(x.historySeries(HIST), "usage-chart");
  assert.equal(drawn, false, "隐藏时不应绘制");
  assert.equal(els["usage-chart"].width, 0, "隐藏时不应改画布位图宽");
  els["usage-chart"].clientWidth = 800;
  assert.equal(typeof x.redrawUsageCharts, "function");
  x.redrawUsageCharts();
  assert.equal(els["usage-chart"].width, 800, "切回后应按真实宽度重绘");
});

// ---- server 过审写回 ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task932-"));
fs.copyFileSync(path.resolve(SERVER_SRC), path.join(tmp, "server-under-test.mjs"));
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { throw new Error('stub'); }\n"
  + "export function writeUsageFile() { throw new Error('stub'); }\n");
const mod = await import(pathToFileURL(path.join(tmp, "server-under-test.mjs")).href);

function usageFixture() {
  return { alert_at_pct: 80, pause_at_pct: 95, members: [
    { name: "chovy", week_pct: 50, extra: "0% 已用，剩 1B", reset: "2026-12-14 00:46 JST", asof: "2026-12-10 10:00 任务 1 回报" },
    { name: "worker-02", week_pct: 60, extra: "0% 已用，剩 1B", reset: "2026-12-14 00:46 JST", asof: "2026-12-10 10:00 任务 3 回报" },
  ], history: [
    { member: "worker-02", week_pct: 60, asof: "2026-12-10 10:00 任务 3 回报", recorded_at: "2026-12-10T10:00:00+09:00" },
  ] };
}

test("过审写回：总管派发/带后缀标题的自报也更新 members 并追加 history", () => {
  assert.equal(typeof mod.applyApprovedUsageReport, "function", "无过审写回（基线）");
  const u = usageFixture();
  const r = mod.applyApprovedUsageReport(u, {
    id: 999, title: "用量自报（总管催报）", status: "done", assignee: "worker-02",
    result: "用量自报（2026-12-11 18:45 JST 查）：本周已用 68%；额外池 0% 已用，剩余 1B tokens；重置时间 2026-12-14 00:46 JST",
    updatedAt: "2026-12-11T09:50:00.000Z",
  }, Date.parse("2026-12-11T09:55:00.000Z"));
  assert.equal(r.status, "updated");
  const m = u.members.find((x) => x.name === "worker-02");
  assert.equal(m.week_pct, 68);
  assert.match(m.asof, /^2026-12-11 18:45 任务 999 回报$/);
  const pt = u.history[u.history.length - 1];
  assert.equal(pt.member, "worker-02");
  assert.equal(pt.week_pct, 68);
  assert.equal(pt.source_task, 999);
  assert.ok(pt.recorded_at.endsWith("+09:00"));
});

test("过审写回幂等：重复过审/stale 不重复追加 history", () => {
  const u = usageFixture();
  const task = { id: 999, title: "用量自报", status: "done", assignee: "worker-02",
    result: "本周已用 68%（2026-12-11 18:45 JST 查）", updatedAt: "2026-12-11T09:50:00.000Z" };
  assert.equal(mod.applyApprovedUsageReport(u, task).status, "updated");
  const n = u.history.length;
  const again = mod.applyApprovedUsageReport(u, task);
  assert.equal(again.status, "skipped");
  assert.equal(u.history.length, n);
  const stale = mod.applyApprovedUsageReport(u, { ...task, id: 1000,
    result: "本周已用 55%（2026-12-09 10:00 JST 查）" });
  assert.equal(stale.skipped, "stale-asof");
  assert.equal(u.history.length, n);
});

test("过审写回不误伤：非自报任务/未完成/解析不到百分比不改台账", () => {
  const u = usageFixture();
  const before = JSON.stringify(u);
  assert.equal(mod.applyApprovedUsageReport(u,
    { id: 1, title: "普通任务", status: "done", assignee: "worker-02", result: "本周已用 99%" }).skipped,
    "not-usage-report");
  assert.equal(mod.applyApprovedUsageReport(u,
    { id: 2, title: "用量自报", status: "claimed", assignee: "worker-02", result: "本周已用 99%" }).skipped,
    "not-usage-report");
  assert.equal(mod.applyApprovedUsageReport(u,
    { id: 3, title: "用量自报", status: "done", assignee: "worker-02", result: "查不到" }).status,
    "parse-failed");
  assert.equal(JSON.stringify(u), before);
});

test("告警/停派线未改：80/95 常量与判定仍在", () => {
  const src = fs.readFileSync(path.resolve(SERVER_SRC), "utf8");
  assert.match(src, /USAGE_FORECAST_WARN_PCT = 80/);
  assert.match(src, /USAGE_FORECAST_STOP_PCT = 95/);
});

for (const [__n,__f] of __q1883) await __t1883.test(__n,__f); }]);

// ===== section: test_console_usage_member_paging_660.mjs (framework) =====
const __missing1883_test_console_usage_member_paging_660_mjs = ["../console-ui-660.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1883 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1883_test_console_usage_member_paging_660_mjs ? describe.skip : describe)("test_console_usage_member_paging_660.mjs [#1883 retired: historical fixture missing]", async () => {
// test_console_usage_member_paging_660.mjs — 用量页分页与成员详情折叠测试（任务 #782）。
// 桩服务（127.0.0.1）+ chrome-headless-shell 经 CDP 断言，不联网、不碰现网。
// 桩数据：80 条动态（用量页满数据）、成员详情 3 进行中 / 12 已完成 / 10 消息。
// 新版在 /，基线 v92 在 /baseline（同一桩数据，供对照与展开一致性比较）。
// 运行：node --test tests/test_console_usage_member_paging_660.mjs
// （与 console-ui-660.html / console-v92-relay.html 放同一任务目录即可；
// 基线全量对照：TEST_HTML=console-v92-relay.html 时预期 5 项失败、2 项通过
// （通过的是与改动无关的 390 横向溢出项与「基线对照」项），证明测试能检出改动）。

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

});

// ===== section: test_console_usage_mini_thresholds.mjs (script) =====
const __missing1883_test_console_usage_mini_thresholds_mjs = ["../console-694.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1883 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1883_test_console_usage_mini_thresholds_mjs ? test.skip : test)("test_console_usage_mini_thresholds.mjs [#1883 retired: historical fixture missing]", async () => {
// #694 总览用量迷你条 80% / 95% 阈值刻度测试
// 用法：node tests/test_console_usage_mini_thresholds.mjs [console.html 路径]
//   不传路径时，默认读测试文件同级目录下的 console.html；
//   若只有 base64 交付件，可先解码：base64 -d console-ui-694.html.b64 > console.html
//   对 v76 基线跑同一套应至少 3 项失败（刻度缺失）。
// 纯静态检查，不依赖浏览器与任何第三方包。

const here = path.dirname(fileURLToPath(import.meta.url));
function resolveHtml() {
  if (process.argv[2]) return process.argv[2];
  const cands = [
    // 任务夹具优先：仓库根 console.html 是 test_410 等用例的旧基线（勿动），
    // 本测试默认跑任务 #694 的交付版 console-694.html；要跑现网版可传路径。
    path.join(here, '..', 'console-694.html'),
    path.join(here, '..', 'console.html'),
  ];
  for (const c of cands) if (existsSync(c)) return c;
  console.error('找不到待测 console.html，请传路径：node tests/test_console_usage_mini_thresholds.mjs <console.html>');
  assert.equal((2), 0, "[#1883 harness] process.exit adapted to assert");
}
const htmlPath = resolveHtml();
const html = readFileSync(htmlPath, 'utf-8');
const style = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
// 非样式部分（模板与脚本）：刻度只应出现在总览成员卡模板里
const rest = html.replace(/<style>[\s\S]*?<\/style>/, '');
const results = [];
function test(name, fn) {
  let ok = false, detail = '';
  try { const r = fn(); ok = r === true; detail = typeof r === 'string' ? r : ''; }
  catch (e) { detail = '异常：' + e.message; }
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const has = (re, s = html) => re.test(s);

// 1. 80% 告警线位置：样式 left:80%，总览模板里有 warn 刻度
test('80% 告警线位置：.meter__tick--warn 在 80%，总览迷你条含该刻度', () => {
  if (!has(/\.meter__tick--warn\{left:80%;/, style)) return '样式未找到 left:80%';
  if (!has(/meter__tick meter__tick--warn/, rest)) return '总览模板缺少 warn 刻度';
  return true;
});

// 2. 95% 停派线位置：样式 left:95%，总览模板里有 stop 刻度
test('95% 停派线位置：.meter__tick--stop 在 95%，总览迷你条含该刻度', () => {
  if (!has(/\.meter__tick--stop\{left:95%;/, style)) return '样式未找到 left:95%';
  if (!has(/meter__tick meter__tick--stop/, rest)) return '总览模板缺少 stop 刻度';
  return true;
});

// 3. 100% 用量时线不溢出：.meter 保持 overflow:hidden；刻度 1px 宽、
//    最右在 95%（右缘 95%+1px）；填充宽 Math.min(100, …) 封顶；
//    95% 小字右对齐到 95%（translateX(-100%)），不探出条外
test('100% 用量时线不溢出：overflow:hidden，刻度右缘 <100%，小字不探出', () => {
  if (!has(/\.meter\{[^}]*overflow:hidden/, style)) return '.meter 丢了 overflow:hidden';
  if (!has(/\.meter__tick\{[^}]*width:1px/, style)) return '刻度不是 1px 宽';
  const m = style.match(/\.meter__tick--stop\{left:(\d+)%;/);
  if (!m || +m[1] > 95) return 'stop 刻度 left 不是 95%';
  // 保守按条宽 ≥100px 计：95% + 1px ≤ 96% < 100%（成员卡最小 300px 宽，条实际远宽于 100px）
  const minBarPx = 100;
  if (95 + 100 / minBarPx >= 100) return '刻度右缘计算越界';
  if (!has(/\.meter-scale>span:last-child\{transform:translateX\(-100%\)\}/, style)) return '95% 小字未右对齐';
  if (!has(/<i style="width:\$\{Math\.min\(100, usage\.week_pct\)\}%"/, rest)) return '填充宽未用 Math.min(100, …) 封顶';
  return true;
});

// 4. 用量条数值不变：填充宽表达式与用量文字与基线完全一致
test('用量条数值不变：填充宽与用量文字表达式原样', () => {
  if (!has(/<i style="width:\$\{Math\.min\(100, usage\.week_pct\)\}%"><\/i>/, rest)) return '填充宽表达式被改动';
  if (!has(/本周用量 \$\{usage\.week_pct\}%/, rest)) return '用量文字被改动';
  if (!has(/警戒 \$\{state\.usage\.alert_at_pct\}%/, rest)) return '警戒文字被改动';
  return true;
});

// 5. 三号条均有两线：renderAgents 是 state.agents.map 模板，
//    每张成员卡生成 warn+stop 各一枚刻度与 80/95 两个小字（三人共用同一模板）
test('三号条均有两线：成员卡模板每卡含 80/95 两刻度与两小字', () => {
  if (!has(/function renderAgents\(\)\{[\s\S]*?state\.agents\.map/, rest)) return 'renderAgents 不是 agents.map 模板';
  const warn = (rest.match(/meter__tick meter__tick--warn/g) || []).length;
  const stop = (rest.match(/meter__tick meter__tick--stop/g) || []).length;
  if (warn !== 1 || stop !== 1) return `模板内刻度数异常 warn=${warn} stop=${stop}（应各 1，逐卡渲染）`;
  if (!has(/meter-scale" aria-hidden="true"><span style="left:80%">80<\/span><span style="left:95%">95<\/span>/, rest)) return '小字标尺不是 80/95 各一';
  return true;
});

// 6. 总览高度不回归：迷你条高仍 6px；新增标尺行高 11px + 上边距 2px，
//    每卡只增 13px；成员卡无新增内外边距
test('总览高度不回归：迷你条仍 6px，新增标尺行每卡仅 +13px', () => {
  const mh = style.match(/\.meter\{[^}]*height:(\d+)px/);
  if (!mh || +mh[1] !== 6) return '迷你条高不是 6px';
  const sh = style.match(/\.meter-scale\{[^}]*height:(\d+)px;[^}]*margin-top:(\d+)px/);
  if (!sh) return '未找到 .meter-scale 高度/上边距';
  if (+sh[1] + +sh[2] > 13) return `标尺行新增 ${+sh[1] + +sh[2]}px，超过 13px`;
  if (has(/\.member-card\{[^}]*padding:(?!14px 16px)/, style)) return '成员卡 padding 被改动';
  return true;
});

// 7. 刻度克制：1px 细线不加粗；80% 用注意色、95% 用告警色；小字 9px 淡色
test('刻度克制：1px 细线，80% 注意色、95% 告警色，小字 9px', () => {
  if (!has(/\.meter__tick--warn\{[^}]*background:var\(--warn\)/, style)) return '80% 线未用 --warn';
  if (!has(/\.meter__tick--stop\{[^}]*background:var\(--bad\)/, style)) return '95% 线未用 --bad';
  if (!has(/\.meter-scale\{[^}]*font-size:9px/, style)) return '小字不是 9px';
  if (has(/\.meter__tick\{[^}]*width:[2-9]/, style)) return '刻度线加粗了';
  return true;
});

// 8. 迷你条宽度不变：.meter 未加 width，标尺行为块级默认与条同宽
test('迷你条宽度不变：.meter 未改 width，标尺行与条同宽', () => {
  if (has(/\.meter\{[^}]*width:/, style)) return '.meter 被加了 width';
  if (has(/\.meter-scale\{[^}]*width:/, style)) return '.meter-scale 被加了 width';
  if (!has(/\.meter-scale\{position:relative;/, style)) return '.meter-scale 不是相对定位块级行';
  return true;
});

const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} 通过 — ${htmlPath}`);
if (passed !== results.length) {
  console.log('失败项：' + results.filter(r => !r.ok).map(r => r.name).join('；'));
  assert.equal((1), 0, "[#1883 harness] process.exit adapted to assert");
}

});

// ===== section: test_console_usage_nudge_writeback.mjs (framework) =====
__live1883.push(["test_console_usage_nudge_writeback.mjs", async (__t1883) => { const __q1883=[]; const test=(__n,__f)=>__q1883.push([__n,__f]); const describe=(__n,__f)=>__f(); // [#1883 harness] framework section queued as subtests, assertions verbatim
// test_console_usage_nudge_writeback.mjs — 用量自报完成回报自动写回测试（任务 #690）。
//
// 测新模块 server-usage-nudge-writeback.mjs（纯模块导入断言，不启控制台
// 服务、不连中转、不碰真实 usage.json，桩数据全部在临时目录）。
// 覆盖：两号真实文面各解析出正确 week_pct/extra/reset/asof；端到端写回
// （#687/#688 实况：台账旧值 15%/13% → 35%/27%）；asof 旧于台账不写；
// 解析失败不写只记一条日志；同任务重复扫描不重复追加 history（幂等，
// 含台账 asof 被人工改旧后仍不重复追加）；非 console 建的任务不写回；
// 未完成/非自报标题任务不处理；基线检出（v75 无写回导出）。
//
// 运行：node --test tests/test_console_usage_nudge_writeback.mjs
// 跑基线对照：TEST_WRITEBACK_SRC=../server-v75.mjs \
//   TEST_BASELINE_SRC=../server-v75.mjs \
//   node --test tests/test_console_usage_nudge_writeback.mjs
// （被测模块由环境变量指定，默认新模块；v75 缺写回导出，前 8 项应在
//   needWriteback() 处失败，基线检出项本身仍通过；见末尾“基线对照结果”。）
// （node:test，无外部依赖。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测模块：默认新写回模块；TEST_WRITEBACK_SRC 可改成 v75 基线跑对照。
const MODULE_SRC = process.env.TEST_WRITEBACK_SRC || "../server-usage-nudge-writeback.mjs";
// 基线文件：v75 服务端（只用于“基线检出”一项，断言其无写回导出）。
// 仓库内基线在仓库根 server-v75.mjs。
const BASELINE_SRC = process.env.TEST_BASELINE_SRC || "../server-v75.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-nudge-writeback-"));
const moduleFile = path.join(tmp, "server-under-test.mjs");
fs.copyFileSync(path.resolve(HERE, MODULE_SRC), moduleFile);
const mod = await import(pathToFileURL(moduleFile).href);
const stateFile = path.join(tmp, "usage-nudge-writeback.json");
const usageFile = path.join(tmp, "usage.json");

after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

// v75 基线无写回入口：同套测试跑基线时，前 8 项都在这里失败（≥4 项）。
function needWriteback() {
  assert.equal(typeof mod.parseUsageReport, "function",
    "被测模块无 parseUsageReport 写回入口（v75 基线无写回能力）");
  assert.equal(typeof mod.runUsageNudgeWriteback, "function",
    "被测模块无 runUsageNudgeWriteback 写回入口（v75 基线无写回能力）");
}

const NOW = Date.now();
const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

// —— 两号真实文面（bus 实取原文，一字不改；#687 为任务 result，#688 为任务 result）——
// worker-01 任务结果文本：
const W01_RESULT = "#687 用量自报（2026-12-09 08:15 JST 查）：本周已用 35%（免费周限额）；额外池已用 0%，剩余 1B tokens；重置时间 Dec 13 at 11:11 PM JST";
// worker-02 任务结果文本（多行原文；此前一版误用了任务书的单行转述并配错了日期，已按 bus 实取纠正）：
const W02_RESULT = "用量自报（2026-12-08 23:18 UTC 查询）：\n- 本周用量：27%（免费周限额），与上次记录持平，无订阅\n- 额外池：0% 已用，剩余 1B tokens\n- 重置时间：2026-12-13 15:46 UTC（2026-12-14 00:46 JST）";

// —— 台账桩：#687/#688 完成前的旧值（worker-01 15%、worker-02 13%）——
function usageFixture() {
  return {
    alert_at_pct: 80,
    members: [
      { name: "chovy", role: "总管", week_pct: 15, extra: "已用 7%，剩 2.7B",
        asof: "2026-12-08 23:00 自查", reset: "2026-12-13 23:09 JST" },
      { name: "worker-01", role: "成员", week_pct: 15, extra: "0% 已用，剩 1B",
        asof: "2026-12-08 23:00 任务 680 回报", reset: "2026-12-06 23:09 JST" },
      { name: "worker-02", role: "成员", week_pct: 13, extra: "0% 已用，剩 1B",
        asof: "2026-12-08 23:00 任务 681 回报", reset: "2026-12-07 00:45 JST" },
    ],
    updated: "2026-12-08",
    history: [],
  };
}

let usageObj;
function freshUsage() {
  usageObj = usageFixture();
  fs.writeFileSync(usageFile, JSON.stringify(usageObj, null, 2));
  fs.rmSync(stateFile, { force: true });
  return usageObj;
}
function runWriteback(data, opts = {}) {
  const errors = [];
  const audits = [];
  const r = mod.runUsageNudgeWriteback({
    data,
    usage: usageObj,
    nowMs: opts.nowMs ?? NOW,
    writeUsage: (u) => {
      usageObj = u;
      fs.writeFileSync(usageFile, JSON.stringify(u, null, 2));
    },
    stateFile,
    logError: (...a) => errors.push(a.join(" ")),
    appendAudit: (action, target, detail, actor) =>
      audits.push({ action, target, detail, actor }),
  });
  return { r, errors, audits };
}
function member(name) {
  return usageObj.members.find((m) => m.name === name);
}
function data687688() {
  return {
    tasks: [
      { id: 687, title: "用量自报", assignee: "worker-01", status: "done",
        createdBy: "console", createdAt: iso(NOW - 60 * MIN),
        updatedAt: "2026-12-08T23:15:30Z", result: W01_RESULT },
      { id: 688, title: "用量自报", assignee: "worker-02", status: "done",
        createdBy: "console", createdAt: "2026-12-08T23:18:05Z",
        updatedAt: "2026-12-08T23:53:13Z", result: "" }, // 结果为空，走消息路径
    ],
    messages: [
      { id: 5001, from: "worker-02", to: "console",
        createdAt: "2026-12-08T23:18:30Z", body: W02_RESULT },
    ],
  };
}

test("解析-worker-01 真实文面：35% / 额外池 0% 剩 1B / 重置 2026-12-13 23:11 JST / asof 2026-12-08T23:15:00Z", () => {
  needWriteback();
  const p = mod.parseUsageReport(W01_RESULT,
    { taskId: 687, completedAt: "2026-12-08T23:15:30Z" });
  assert.ok(p, "worker-01 文面应解析成功");
  assert.equal(p.week_pct, 35);
  assert.equal(p.extra_pct, 0);
  assert.equal(p.extra_remaining, "1B");
  assert.equal(p.extra, "0% 已用，剩 1B");
  assert.equal(p.reset, "2026-12-13 23:11 JST");
  // asof 推导：文中 "2026-12-09 08:15 JST 查" 为东京墙钟时间，
  // 减 9 小时得 UTC 2026-12-08T23:15:00Z；台账文本写东京墙钟。
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:15:00Z"));
  assert.equal(p.asof, "2026-12-09 08:15 任务 687 回报");
});

test("解析-worker-02 真实文面：27% / 额外池 0% 剩 1B / 重置 2026-12-13 15:46 UTC / asof 2026-12-08T23:18:00Z", () => {
  needWriteback();
  const p = mod.parseUsageReport(W02_RESULT,
    { taskId: 688, completedAt: "2026-12-08T23:18:57Z" });
  assert.ok(p, "worker-02 文面应解析成功");
  assert.equal(p.week_pct, 27);
  assert.equal(p.extra_pct, 0);
  assert.equal(p.extra_remaining, "1B");
  assert.equal(p.extra, "0% 已用，剩 1B");
  assert.equal(p.reset, "2026-12-13 15:46 UTC");
  // asof 推导：文中 "2026-12-08 23:18 UTC 查询" 自带日期，直接按 UTC 取
  // 2026-12-08T23:18:00Z（与任务实际完成 2026-12-08T23:18:57Z 同日）；
  // 台账文本写东京墙钟 2026-12-09 08:18。
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:18:00Z"));
  assert.equal(p.asof, "2026-12-09 08:18 任务 688 回报");
});

test("回退-缺日期的 HH:MM UTC 查询配任务完成日期：asof 2026-12-08T23:18:00Z", () => {
  needWriteback();
  // 文中只有时刻无日期时，配任务完成日期（completedAt 的 UTC 日期）取 asof。
  const p = mod.parseUsageReport(
    "任务 #688 已完成。用量自报（23:18 UTC 查询）：本周 27%（免费周限额，与上次持平）、额外池 0% 已用剩余 1B tokens、重置时间 2026-12-13 15:46 UTC",
    { taskId: 688, completedAt: "2026-12-08T23:19:00Z" });
  assert.ok(p, "缺日期文面应解析成功");
  assert.equal(p.week_pct, 27);
  assert.equal(p.reset, "2026-12-13 15:46 UTC");
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:18:00Z"));
  assert.equal(p.asof, "2026-12-09 08:18 任务 688 回报");
});

test("端到端写回 #687/#688：台账 15%/13% → 35%/27%，history 各追加 1 条", () => {
  needWriteback();
  freshUsage();
  const { r, errors, audits } = runWriteback(data687688());
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.ok, true);
  assert.equal(r.updated, 2, JSON.stringify(r));
  assert.equal(member("worker-01").week_pct, 35);
  assert.equal(member("worker-01").extra, "0% 已用，剩 1B");
  assert.equal(member("worker-01").reset, "2026-12-13 23:11 JST");
  assert.equal(member("worker-01").asof, "2026-12-09 08:15 任务 687 回报");
  assert.equal(member("worker-02").week_pct, 27);
  assert.equal(member("worker-02").extra, "0% 已用，剩 1B");
  assert.equal(member("worker-02").reset, "2026-12-13 15:46 UTC");
  assert.equal(member("worker-02").asof, "2026-12-09 08:18 任务 688 回报");
  assert.equal(usageObj.history.length, 2, JSON.stringify(usageObj.history));
  assert.deepEqual(
    usageObj.history.map((h) => [h.member, h.week_pct, h.asof]),
    [["worker-01", 35, "2026-12-09 08:15 任务 687 回报"],
     ["worker-02", 27, "2026-12-09 08:18 任务 688 回报"]]);
  assert.ok(usageObj.history.every((h) => typeof h.recorded_at === "string"
    && h.recorded_at.endsWith("+09:00")), JSON.stringify(usageObj.history));
  // 磁盘上的 usage.json 与内存一致（writeUsage 真写了文件）。
  const onDisk = JSON.parse(fs.readFileSync(usageFile, "utf8"));
  assert.equal(onDisk.members.find((m) => m.name === "worker-01").week_pct, 35);
  assert.equal(onDisk.members.find((m) => m.name === "worker-02").week_pct, 27);
  // 成功写回各记一条审计。
  assert.equal(audits.filter((a) => a.action === "usage.nudge-writeback").length, 2,
    JSON.stringify(audits));
});

test("asof 旧于台账不写：台账已有更新回报时 #687 文面不再覆盖", () => {
  needWriteback();
  freshUsage();
  member("worker-01").asof = "2026-12-09 09:00 任务 690 回报"; // 东京 09:00，新于回报 08:15
  member("worker-01").week_pct = 40;
  const before = JSON.stringify(usageObj);
  const { r, errors } = runWriteback(data687688());
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.updated, 1, JSON.stringify(r)); // 只有 worker-02 写回
  assert.ok(r.results.some((x) => x.taskId === 687 && x.status === "skipped"
    && x.skipped === "stale-asof"), JSON.stringify(r));
  assert.equal(member("worker-01").week_pct, 40, "旧回报不得覆盖台账新值");
  assert.equal(member("worker-01").asof, "2026-12-09 09:00 任务 690 回报");
  assert.equal(usageObj.history.filter((h) => h.member === "worker-01").length, 0,
    "旧回报不得追加 history");
});

test("解析失败不写只记一条日志：无数字的回报不碰台账", () => {
  needWriteback();
  freshUsage();
  const before = JSON.stringify(usageObj);
  const data = {
    tasks: [{ id: 689, title: "用量自报", assignee: "worker-01", status: "done",
      createdBy: "console", createdAt: iso(NOW - 60 * MIN),
      updatedAt: iso(NOW - 10 * MIN), result: "已收到，数字稍后补上" }],
    messages: [],
  };
  const { r, errors } = runWriteback(data);
  assert.equal(r.updated, 0, JSON.stringify(r));
  assert.ok(r.results.some((x) => x.taskId === 689 && x.status === "parse-failed"),
    JSON.stringify(r));
  assert.equal(errors.length, 1, "解析失败只记一条日志: " + JSON.stringify(errors));
  assert.match(errors[0], /689/);
  assert.equal(JSON.stringify(usageObj), before, "解析失败不得改台账");
  assert.equal(usageObj.history.length, 0, "解析失败不得追加 history");
  // 本模块不调中转、不建任务：无 bus 调用可言（构造上无此入口）。
  assert.equal(typeof mod.busCall, "undefined");
});

test("幂等：同任务重复扫描不重复追加 history，台账 asof 改旧后仍不追加", () => {
  needWriteback();
  freshUsage();
  const data = data687688();
  let out = runWriteback(data);
  assert.equal(out.r.updated, 2, JSON.stringify(out.r));
  assert.equal(usageObj.history.length, 2);
  // 第二次扫描：两任务都已处理，history 不变。
  out = runWriteback(data);
  assert.equal(out.r.updated, 0, JSON.stringify(out.r));
  assert.equal(usageObj.history.length, 2, "重复扫描不得重复追加 history");
  assert.ok(out.r.results.every((x) => x.status === "skipped"
    && x.skipped === "already-processed"), JSON.stringify(out.r));
  // 台账 asof 被人工改旧后重扫：仍以已处理状态为准，不追加。
  member("worker-01").asof = "2026-12-08 23:00 任务 680 回报";
  out = runWriteback(data);
  assert.equal(out.r.updated, 0, JSON.stringify(out.r));
  assert.equal(usageObj.history.length, 2, "改旧 asof 后重扫仍不得追加");
  assert.ok(out.r.results.some((x) => x.taskId === 687
    && x.skipped === "already-processed"), JSON.stringify(out.r));
});

test("非 console 建的任务不写回：建任务者不是 console 时跳过", () => {
  needWriteback();
  freshUsage();
  const before = JSON.stringify(usageObj);
  const data = {
    tasks: [{ id: 687, title: "用量自报", assignee: "worker-01", status: "done",
      createdBy: "chovy", createdAt: iso(NOW - 60 * MIN),
      updatedAt: "2026-12-08T23:15:30Z", result: W01_RESULT }],
    messages: [],
  };
  const { r, errors } = runWriteback(data);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.updated, 0, JSON.stringify(r));
  assert.ok(r.results.some((x) => x.taskId === 687 && x.status === "skipped"
    && x.skipped === "not-console"), JSON.stringify(r));
  assert.equal(JSON.stringify(usageObj), before, "非 console 任务不得改台账");
});

test("未完成/非自报标题任务不处理：queued 自报与 done 的其他任务都跳过", () => {
  needWriteback();
  freshUsage();
  const before = JSON.stringify(usageObj);
  const data = {
    tasks: [
      { id: 687, title: "用量自报", assignee: "worker-01", status: "queued",
        createdBy: "console", createdAt: iso(NOW - 60 * MIN),
        updatedAt: iso(NOW - 10 * MIN), result: W01_RESULT },
      { id: 690, title: "调研同类产品", assignee: "worker-01", status: "done",
        createdBy: "console", createdAt: iso(NOW - 60 * MIN),
        updatedAt: iso(NOW - 10 * MIN), result: W01_RESULT },
    ],
    messages: [],
  };
  const { r, errors } = runWriteback(data);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.updated, 0, JSON.stringify(r));
  assert.equal(r.results.length, 0, "未完成/非自报标题不得进入处理: " + JSON.stringify(r));
  assert.equal(JSON.stringify(usageObj), before, "不得改台账");
  assert.equal(usageObj.history.length, 0);
});

test("基线检出：v75 基线无写回导出（parseUsageReport / runUsageNudgeWriteback 均缺失）", async () => {
  const baselineFile = path.join(tmp, "server-v75-baseline.mjs");
  fs.copyFileSync(path.resolve(HERE, BASELINE_SRC), baselineFile);
  const base = await import(pathToFileURL(baselineFile).href);
  assert.equal(typeof base.parseUsageReport, "undefined",
    "v75 不应有 parseUsageReport");
  assert.equal(typeof base.runUsageNudgeWriteback, "undefined",
    "v75 不应有 runUsageNudgeWriteback");
  assert.equal(typeof base.runUsageAutoNudge, "function",
    "v75 应仍有 runUsageAutoNudge（对照有效：基线文件本身可导入）");
});

for (const [__n,__f] of __q1883) await __t1883.test(__n,__f); }]);

// ===== section: test_console_usage_spike.mjs (script) =====
const __missing1883_test_console_usage_spike_mjs = ["../console-base.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1883 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1883_test_console_usage_spike_mjs ? test.skip : test)("test_console_usage_spike.mjs [#1883 retired: historical fixture missing]", async () => {
// 任务 #352 桩测试：用量突增告警区（控制台用量页）。
// 运行：node tests/test_console_usage_spike.mjs（在 work-352 目录下）
// 不起服务端、不联网：读 console-usage-spike.html，抽出内联 <script>，
// 取其中的纯渲染函数 usageSpikeHtml / spikePoints（只依赖 esc）
// 在沙箱里跑桩数据断言；另做结构、接线、语法与 diff 范围检查。
// 覆盖（9 项）：
//   告警区存在于用量页内、不在总览页内；有突增告警时渲染成员名与上涨点数
//   （detail 文本解析与 points 数字字段两种来源）；无突增时显示“本周用量无突增”；
//   非用量突增 kind 与非 warning 级别被忽略；起止值 detail 原样显示；
//   取数接线（GET /api/alerts，switchTab 与 refresh 均调 loadUsageSpike）；
//   内联 JS node --check 通过；与基线 console.html 的 diff 只动用量页告警相关处；HTML 转义。

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const UI_FILE = path.join(WORK, 'console-usage-spike.html');
const BASE_FILE = path.join(WORK, 'console-base.html'); // 中转共享区取回的 v25 基线原文（已核 sha256），勿用被改过的 console.html

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// ---------- 读基线与新界面 ----------
const html = fs.readFileSync(UI_FILE, 'utf8');
const base = fs.readFileSync(BASE_FILE, 'utf8');
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
check('内联 script 块可抽出', Boolean(scriptMatch));
const script = scriptMatch ? scriptMatch[1] : '';

// ---------- 抽纯函数进沙箱 ----------
function extractConst(src, name) {
  // esc 为单行 const，按整行抽取
  const line = src.split('\n').find((l) => l.startsWith('const ' + name + ' = '));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return null;
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ['esc'].map((n) => extractConst(script, n));
const fns = ['spikePoints', 'usageSpikeHtml'].map((n) => extractFn(script, n));
check('纯渲染函数可抽出（esc/spikePoints/usageSpikeHtml）',
  parts.every(Boolean) && fns.every(Boolean));
const sandbox = new Function([...parts, ...fns,
  'return { spikePoints, usageSpikeHtml };'].join('\n'))();
const { spikePoints, usageSpikeHtml } = sandbox;

// ---------- 桩数据 ----------
const spike1 = {
  level: 'warning', kind: '用量突增', agent: 'worker-01',
  title: '用量突增：worker-01',
  detail: 'worker-01 本周用量从 30% 涨到 42%，上涨 12 个百分点',
};
const spike2 = {
  level: 'warning', kind: '用量突增', agent: 'worker-02',
  title: '用量突增：worker-02', points: 15,
  detail: 'worker-02 本周用量从 20% 涨到 35%',
};
const otherKind = {
  level: 'warning', kind: '用量告警', agent: 'worker-01',
  title: '用量告警', detail: '上涨 9 个百分点',
};
const criticalSpike = {
  level: 'critical', kind: '用量突增', agent: 'worker-01',
  title: '用量突增：worker-01', detail: '上涨 20 个百分点',
};

// ---------- 1. 告警区在用量页内，不在总览页内 ----------
const usagePaneStart = html.indexOf('<div class="pane" data-pane="usage">');
const diagPaneStart = html.indexOf('<div class="pane" data-pane="diagnosis">');
const spikeIdx = html.indexOf('id="usage-spike"');
check('用量突增告警区存在于用量页内、不在总览页内',
  usagePaneStart > 0 && spikeIdx > usagePaneStart && spikeIdx < diagPaneStart
  && html.includes('<h2>用量突增告警</h2>'),
  'spikeIdx=' + spikeIdx + ' usagePaneStart=' + usagePaneStart);

// ---------- 2. 有突增告警时渲染成员名与上涨点数 ----------
const out1 = usageSpikeHtml([spike1]);
check('有突增告警时渲染成员名与上涨点数（detail 文本解析）',
  out1.includes('worker-01') && out1.includes('12 个百分点') && out1.includes('用量突增'),
  out1.slice(0, 200));
const out2 = usageSpikeHtml([spike2]);
check('有突增告警时渲染成员名与上涨点数（points 数字字段）',
  out2.includes('worker-02') && out2.includes('15 个百分点'), out2.slice(0, 200));
check('spikePoints 两种来源一致（detail 解析 12，points 字段 15）',
  spikePoints(spike1) === 12 && spikePoints(spike2) === 15);

// ---------- 3. 无突增时显示“本周用量无突增” ----------
check('无突增告警时显示“本周用量无突增”（空数组 / 只有其他 kind）',
  usageSpikeHtml([]).includes('本周用量无突增')
  && usageSpikeHtml([otherKind]).includes('本周用量无突增')
  && !usageSpikeHtml([otherKind]).includes('worker-01'));

// ---------- 4. 非用量突增 kind 与非 warning 级别被忽略 ----------
check('非用量突增 kind 与非 warning 级别被忽略',
  usageSpikeHtml([otherKind, criticalSpike]).includes('本周用量无突增')
  && !usageSpikeHtml([otherKind, criticalSpike]).includes('alert warning'));

// ---------- 5. 起止值 detail 原样显示 ----------
check('起止值 detail 原样显示',
  out1.includes('从 30% 涨到 42%') && out2.includes('从 20% 涨到 35%'));

// ---------- 6. 取数接线 ----------
check('取数接线：loadUsageSpike 调 GET /api/alerts，switchTab 与 refresh 均调 loadUsageSpike',
  script.includes('async function loadUsageSpike')
  && script.includes("fetch('/api/alerts')")
  && script.includes("if (name === 'usage') { loadUsageHistory(); loadWsUsage(); loadUsageSpike(); }")
  && script.includes('loadAlerts(); loadUsageSpike(); loadReview(false)'));

// ---------- 7. 内联 JS 语法 ----------
const tmpJs = path.join(HERE, '.inline-check.usage-spike.tmp.js');
fs.writeFileSync(tmpJs, script);
const chk = spawnSync('node', ['--check', tmpJs], { encoding: 'utf8' });
fs.unlinkSync(tmpJs);
check('内联 JS node --check 通过', chk.status === 0, chk.stderr || '');

// ---------- 8. 与基线 diff 只动用量页告警相关处 ----------
// 可逆检查：从新 HTML 里去掉 4 处用量突增告警插入（用量页 section、JS 块、
// switchTab 接线、refresh 接线），应与基线 console.html 逐字节一致。
let stripped = html;
stripped = stripped.replace('    <section><h2>用量突增告警</h2><div class="scrollbox" id="usage-spike" style="max-height:48px"><span class="muted">读取中…</span></div></section>\n', '');
const jsOpen = stripped.indexOf('/* ---------- usage spike alerts (#352) ---------- */');
const jsClose = stripped.indexOf('/* ---------- alert history & silence ---------- */', jsOpen);
stripped = jsOpen >= 0 && jsClose > jsOpen
  ? stripped.slice(0, jsOpen) + stripped.slice(jsClose) : 'JS-NOT-FOUND';
stripped = stripped.replace(
  "if (name === 'usage') { loadUsageHistory(); loadWsUsage(); loadUsageSpike(); } // 切到用量页时重画（画布在隐藏面板里量不到宽）并刷新工作区用量与突增告警",
  "if (name === 'usage') { loadUsageHistory(); loadWsUsage(); } // 切到用量页时重画（画布在隐藏面板里量不到宽）并刷新工作区用量");
stripped = stripped.replace(
  'loadAlerts(); loadUsageSpike(); loadReview(false)',
  'loadAlerts(); loadReview(false)');
check('与基线 diff 只动用量页告警相关处：去掉 4 处插入后与基线逐字节一致',
  stripped === base, stripped === base ? '' : '还原后长度 ' + stripped.length + '，基线长度 ' + base.length);

// ---------- 9. HTML 转义 ----------
const evil = usageSpikeHtml([{
  level: 'warning', kind: '用量突增',
  agent: '<img src=x onerror=alert(1)>', title: 'x',
  detail: '上涨 12 个百分点 <b>加粗</b>',
}]);
check('HTML 转义：成员名与 detail 里的标签原文输出，不执行',
  !evil.includes('<img src=x') && !evil.includes('<b>加粗</b>')
  && evil.includes('&lt;img src=x') && evil.includes('&lt;b&gt;加粗&lt;/b&gt;'));

console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + rejections + ' unhandled rejections');
process.exitCode = fail || rejections ? 1 : 0;

});

// ===== section: test_console_usage_spike_814.mjs (framework) =====
const __missing1883_test_console_usage_spike_814_mjs = ["../server-v100.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1883 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1883_test_console_usage_spike_814_mjs ? describe.skip : describe)("test_console_usage_spike_814.mjs [#1883 retired: historical fixture missing]", async () => {
// tests/test_console_usage_spike_814.mjs — 任务 #814 用量增速告警。
//
// 测 computeAlertsFromData 的新增增速分支（server.mjs，v99 基线改后）。
// 口径（任务书）：usage.json 的 history 里，同一成员 24 小时内 week_pct
// 涨 ≥15 个百分点即出一条 warning（kind 用量增速，指纹带起止值，沿 #425
// 同款口径）；24 小时窗口按 history 的 recorded_at 计，以最新记录点为
// 锚；现有 80%/95% 线逻辑不动；三号成员一视同仁。
//
// 运行（在 task-814/ 解包目录，或本任务 work 目录）：
//   node --test tests/test_console_usage_spike_814.mjs
// 跑 v99 基线对照：
//   TEST_SERVER_SRC=<v99 server-v99.mjs 路径> \
//     node --test tests/test_console_usage_spike_814.mjs
// （被测模块由环境变量指定，默认 tests/ 上一级的 server.mjs；同套跑
// 基线时增速分支不存在，触发类断言应失败，实测见 README。测试只调
// computeAlertsFromData(d, usage) 纯函数，不启控制台服务、不连中转、
// 不碰真实 usage.json，桩数据全部在内存与临时目录。）
//

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测模块：默认改后 server.mjs；TEST_SERVER_SRC 可改成 v99 基线跑对照。
const MODULE_SRC = process.env.TEST_SERVER_SRC || "../server-v100.mjs"; // 总管入库适配：仓库根 server.mjs 是 12 月 3 日旧夹具，默认测 v100 版（#808/#794 同款口径）

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-spike-814-"));
const moduleFile = path.join(tmp, "server-under-test.mjs");
fs.copyFileSync(path.resolve(HERE, MODULE_SRC), moduleFile);
// server.mjs 顶层 import ./server-usage-nudge-writeback.mjs（同级模块）；
// computeAlertsFromData 不调它，临时目录里放一个仅满足 import 的桩，
// 使测试自包含、不依赖仓库布局。桩函数测试中不会被调用。
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { throw new Error(\"stub: not used by this test\"); }\n" +
  "export function writeUsageFile() { throw new Error(\"stub: not used by this test\"); }\n");
const mod = await import(pathToFileURL(moduleFile).href);

const T0 = Date.parse("2026-12-09T00:00:00.000Z");
const iso = (ms) => new Date(ms).toISOString();
const H = 3600 * 1000;

function usageWith(history, members) {
  return {
    alert_at_pct: 80,
    pause_at_pct: 95,
    members: members ?? historyMembers(history),
    history,
  };
}
// 成员当前值取各自 history 最新一点（<70，避免触发用量接近/到线告警）。
function historyMembers(history) {
  const latest = new Map();
  for (const h of history) {
    const ms = Date.parse(h.recorded_at || 0) || 0;
    if (!latest.has(h.member) || ms >= (Date.parse(latest.get(h.member).recorded_at || 0) || 0))
      latest.set(h.member, h);
  }
  return [...latest.values()].map((h) => ({
    name: h.member, week_pct: h.week_pct, asof: h.asof || h.recorded_at, reset: "2026-12-13 15:46 UTC",
  }));
}
function run(history, members) {
  assert.equal(typeof mod.computeAlertsFromData, "function", "被测模块无 computeAlertsFromData 入口");
  const d = { events: [], agents: [], tasks: [], messages: [], files: {} };
  return mod.computeAlertsFromData(d, usageWith(history, members));
}
function growth(history, members) {
  return run(history, members).alerts.filter((a) => a.kind === "用量增速");
}
function pt(member, week_pct, atMs, asof) {
  return { member, week_pct, recorded_at: iso(atMs), asof: asof || iso(atMs) };
}

test("24h 内 +20 点触发：warning，指纹含起止值", () => {
  const history = [
    pt("worker-02", 30, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  const found = growth(history);
  assert.equal(found.length, 1, "应恰好出一条用量增速告警");
  const a = found[0];
  assert.equal(a.level, "warning");
  assert.equal(a.agent, "worker-02");
  assert.equal(a.spikeFrom, 30);
  assert.equal(a.spikeTo, 50);
  assert.equal(a.fingerprint, "warning:用量增速:worker-02:30-50");
  assert.match(a.title, /20 个百分点/);
  assert.match(a.title, /30% → 50%/);
});

test("24h 内 +5 点不触发", () => {
  const history = [
    pt("worker-02", 45, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("跨 24 小时不触发：25 小时涨 20 点", () => {
  const history = [
    pt("worker-02", 30, T0),
    pt("worker-02", 50, T0 + 25 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("边界：恰好 +15 点触发", () => {
  const history = [
    pt("worker-02", 35, T0),
    pt("worker-02", 50, T0 + 23 * H),
  ];
  const found = growth(history);
  assert.equal(found.length, 1);
  assert.equal(found[0].fingerprint, "warning:用量增速:worker-02:35-50");
});

test("边界：+14 点不触发", () => {
  const history = [
    pt("worker-02", 36, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("增速回落不触发：30→55→40，窗口内涨 10 点", () => {
  const history = [
    pt("worker-02", 30, T0),
    pt("worker-02", 55, T0 + 5 * H),
    pt("worker-02", 40, T0 + 10 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("三号成员一视同仁：worker-01 同样 +20 点触发", () => {
  const history = [
    pt("worker-02", 40, T0),
    pt("worker-02", 42, T0 + 10 * H),
    pt("worker-01", 20, T0),
    pt("worker-01", 40, T0 + 12 * H),
  ];
  const found = growth(history);
  assert.equal(found.length, 1);
  assert.equal(found[0].agent, "worker-01");
  assert.equal(found[0].fingerprint, "warning:用量增速:worker-01:20-40");
});

test("只有一点不触发", () => {
  const history = [pt("worker-02", 50, T0)];
  assert.equal(growth(history).length, 0);
});

test("同一输入两次指纹相同；不同一跳指纹不同", () => {
  const h1 = [
    pt("worker-02", 30, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  const f1 = growth(h1)[0].fingerprint;
  const f2 = growth(h1)[0].fingerprint;
  assert.equal(f1, f2, "同一跳重复计算指纹应不变");
  const h2 = [
    pt("worker-02", 50, T0),
    pt("worker-02", 70, T0 + 10 * H),
  ];
  const f3 = growth(h2)[0].fingerprint;
  assert.notEqual(f3, f1, "新一跳应是新指纹（清掉后可复现）");
  assert.equal(f3, "warning:用量增速:worker-02:50-70");
});

test("80%/95% 线逻辑不动：85% 仍出 usage-line critical 且无增速告警", () => {
  const history = [
    pt("worker-02", 84, T0),
    pt("worker-02", 85, T0 + 10 * H),
  ];
  const members = [{ name: "worker-02", week_pct: 85, asof: iso(T0 + 10 * H), reset: "2026-12-13 15:46 UTC" }];
  const { alerts } = run(history, members);
  assert.equal(growth(history, members).length, 0, "涨 1 点不应出增速告警");
  const line = alerts.filter((a) => a.kind === "usage-line");
  assert.equal(line.length, 1, "85% 应出用量到线告警");
  assert.equal(line[0].level, "critical");
  assert.equal(line[0].fingerprint, "critical:usage-line:worker-02:85");
});

});

// ===== section: test_console_ws_file_ifrange_895.mjs (script) =====
__live1883.push(["test_console_ws_file_ifrange_895.mjs", async () => {
// 任务 #895：控制台 /api/ws/file 文件读取 If-Range 条件分段测试。
// 用法：node tests/test_console_ws_file_ifrange_895.mjs
//   SERVER_895_PATH=/path/to/server.mjs node tests/test_console_ws_file_ifrange_895.mjs
// 默认被测路径：优先仓库 ../console/server.mjs（总管入库时适配：
// 仓库根旧 server.mjs 会遮蔽，#889 教训），否则同级 ../server.mjs；
// 环境变量 SERVER_895_PATH（或
// SERVER_UNDER_TEST）可覆盖，基线对照时指向 v111 解码版。
// 临时文件走 os.tmpdir() 下 mkdtemp，不写死固定名；不连现网、
// 不用现网令牌。

const here = path.dirname(fileURLToPath(import.meta.url));
const envPath = process.env.SERVER_895_PATH || process.env.SERVER_UNDER_TEST;
const consoleServer = path.join(here, "..", "console", "server.mjs");
const sibling = path.join(here, "..", "server.mjs");
const serverPath = envPath ? path.resolve(envPath)
  : (fs.existsSync(consoleServer) ? consoleServer : sibling);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws-file-ifrange-895-"));
const CONTENT = "0123456789ABCDEF"; // 16 字节
fs.writeFileSync(path.join(tmp, "data.txt"), CONTENT);
fs.writeFileSync(path.join(tmp, "change.txt"), CONTENT);
process.env.FLEET_WS_ROOT = tmp;

function expectedEtag(name) {
  const st = fs.statSync(path.join(tmp, name));
  return '"' + st.size + "-" + Math.floor(st.mtimeMs) + '"';
}

const mod = await import(pathToFileURL(serverPath).href + "?1883=test_console_ws_file_ifrange_895.mjs") // [#1883 harness] per-section module cache isolation (WS_ROOT captured at import);
const { serveWsFile } = mod;

let server = null;
let base = null;
async function ensureServer() {
  assert.equal(typeof serveWsFile, "function", "serveWsFile 未导出");
  if (server) return;
  server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    return serveWsFile(req, res, url.searchParams.get("path") || "");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}
async function get(relPath, headers = {}) {
  await ensureServer();
  const res = await fetch(`${base}/api/ws/file?path=${encodeURIComponent(relPath)}`,
    { headers });
  return { status: res.status, headers: res.headers, body: await res.text() };
}

const tests = [
  ["无 Range 回 200 全文并带强 ETag \"<size>-<mtimeMs>\"", async () => {
    const r = await get("data.txt");
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("etag"), expectedEtag("data.txt"));
    assert.match(r.headers.get("etag"), /^"16-\d+"$/);
    assert.equal(r.headers.get("content-length"), "16");
  }],
  ["无 If-Range 带 Range 回 206 并带同一 ETag", async () => {
    const r = await get("data.txt", { Range: "bytes=2-5" });
    assert.equal(r.status, 206);
    assert.equal(r.body, "2345");
    assert.equal(r.headers.get("content-range"), "bytes 2-5/16");
    assert.equal(r.headers.get("etag"), expectedEtag("data.txt"));
  }],
  ["If-Range 逐字命中回 206 段字节正确并带 ETag", async () => {
    const etag = expectedEtag("data.txt");
    const r = await get("data.txt", { Range: "bytes=12-", "If-Range": etag });
    assert.equal(r.status, 206);
    assert.equal(r.body, "CDEF");
    assert.equal(r.headers.get("content-range"), "bytes 12-15/16");
    assert.equal(r.headers.get("etag"), etag);
  }],
  ["If-Range 不命中忽略 Range 回 200 全文并带当前 ETag", async () => {
    const r = await get("data.txt",
      { Range: "bytes=2-5", "If-Range": '"16-1"' });
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("content-range"), null);
    assert.equal(r.headers.get("etag"), expectedEtag("data.txt"));
  }],
  ["日期形式 If-Range 回 200 全文", async () => {
    const r = await get("data.txt",
      { Range: "bytes=0-3", "If-Range": "Wed, 21 Oct 2015 07:28:00 GMT" });
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("content-range"), null);
    assert.equal(r.headers.get("etag"), expectedEtag("data.txt"));
  }],
  ["弱形式 If-Range 不逐字相等回 200 全文", async () => {
    const r = await get("data.txt",
      { Range: "bytes=0-3", "If-Range": "W/" + expectedEtag("data.txt") });
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
  }],
  ["If-Range 不命中 + 不可满足 Range 先回 200 全文不回 416", async () => {
    const r = await get("data.txt",
      { Range: "bytes=99-100", "If-Range": '"16-1"' });
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("etag"), expectedEtag("data.txt"));
  }],
  ["If-Range 命中 + 不可满足 Range 仍回 416", async () => {
    const r = await get("data.txt",
      { Range: "bytes=16-20", "If-Range": expectedEtag("data.txt") });
    assert.equal(r.status, 416);
    assert.equal(r.headers.get("content-range"), "bytes */16");
    assert.equal(r.body, "");
  }],
  ["无 If-Range 不可满足 Range 仍回 416（现行不变）", async () => {
    const r = await get("data.txt", { Range: "bytes=16-20" });
    assert.equal(r.status, 416);
    assert.equal(r.headers.get("content-range"), "bytes */16");
  }],
  ["文件覆盖后旧 ETag 不命中回 200 新全文与新 ETag", async () => {
    const before = await get("change.txt");
    const oldEtag = before.headers.get("etag");
    assert.equal(oldEtag, expectedEtag("change.txt"));
    const next = "fedcba9876543210XYZ"; // 19 字节，大小也变
    fs.writeFileSync(path.join(tmp, "change.txt"), next);
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(path.join(tmp, "change.txt"), later, later);
    const r = await get("change.txt",
      { Range: "bytes=0-3", "If-Range": oldEtag });
    assert.equal(r.status, 200);
    assert.equal(r.body, next);
    assert.equal(r.headers.get("etag"), expectedEtag("change.txt"));
    assert.notEqual(r.headers.get("etag"), oldEtag);
  }],
  ["覆盖后新 ETag 命中回 206 新段字节", async () => {
    const etag = expectedEtag("change.txt");
    const r = await get("change.txt",
      { Range: "bytes=16-", "If-Range": etag });
    assert.equal(r.status, 206);
    assert.equal(r.body, "XYZ");
    assert.equal(r.headers.get("content-range"), "bytes 16-18/19");
    assert.equal(r.headers.get("etag"), etag);
  }],
  ["文件不存在仍 404 形状不变", async () => {
    const r = await get("nope.txt",
      { Range: "bytes=0-3", "If-Range": '"1-1"' });
    assert.equal(r.status, 404);
    assert.equal(r.body, '{"error":"not found"}');
  }],
];

let pass = 0, fail = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL - ${name}: ${e && e.message ? e.message : e}`);
  }
}
if (server) await new Promise((resolve) => server.close(resolve));
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`# ${pass} passed, ${fail} failed`);
assert.equal((fail ? 1 : 0), 0, "[#1883 harness] process.exit adapted to assert");

}]);

// ===== section: test_console_ws_file_range_889.mjs (script) =====
__live1883.push(["test_console_ws_file_range_889.mjs", async () => {
// 任务 #889：控制台 /api/ws/file 文件读取 Range 分段测试。
// 用法：node tests/test_console_ws_file_range_889.mjs
//   SERVER_889_PATH=/path/to/server.mjs node tests/test_console_ws_file_range_889.mjs
// 默认被测路径（#949 核对）：优先仓库 ../console/server.mjs，
// 否则同级交付布局 ../server.mjs；环境变量 SERVER_889_PATH（或
// SERVER_UNDER_TEST）可覆盖，基线对照时指向 v110 解码版。动态导入：
// 基线缺新导出时逐项 FAIL，不整文件崩。临时文件走 os.tmpdir() 下
// mkdtemp，不写死固定名；不连现网、不用现网令牌。

const here = path.dirname(fileURLToPath(import.meta.url));
const envPath = process.env.SERVER_889_PATH || process.env.SERVER_UNDER_TEST;
const sibling = path.join(here, "..", "server.mjs");
const consoleServer = path.join(here, "..", "console", "server.mjs");
// 仓库根有旧 server.mjs（无 serveWsFile 导出）会遮蔽 console 版：
// console 版存在时优先它，同级交付布局（无 console/）才用 sibling。
const serverPath = envPath ? path.resolve(envPath)
  : (fs.existsSync(consoleServer) ? consoleServer : sibling);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws-file-range-889-"));
const CONTENT = "0123456789ABCDEF"; // 16 字节
fs.writeFileSync(path.join(tmp, "data.txt"), CONTENT);
fs.writeFileSync(path.join(tmp, "empty.txt"), "");
process.env.FLEET_WS_ROOT = tmp;

const mod = await import(pathToFileURL(serverPath).href + "?1883=test_console_ws_file_range_889.mjs") // [#1883 harness] per-section module cache isolation (WS_ROOT captured at import);
const { parseWsFileRange, serveWsFile } = mod;

let server = null;
let base = null;
async function ensureServer() {
  assert.equal(typeof serveWsFile, "function", "serveWsFile 未导出");
  if (server) return;
  server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    return serveWsFile(req, res, url.searchParams.get("path") || "");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}
async function get(relPath, range) {
  await ensureServer();
  const headers = range === undefined ? {} : { Range: range };
  const res = await fetch(`${base}/api/ws/file?path=${encodeURIComponent(relPath)}`,
    { headers });
  return { status: res.status, headers: res.headers, body: await res.text() };
}

const tests = [
  ["无 Range 全文 200 + Accept-Ranges/Content-Length/Content-Type", async () => {
    const r = await get("data.txt");
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("accept-ranges"), "bytes");
    assert.equal(r.headers.get("content-length"), "16");
    assert.equal(r.headers.get("content-type"), "text/plain; charset=utf-8");
  }],
  ["闭区间 bytes=2-5 回 206 恰为该段", async () => {
    const r = await get("data.txt", "bytes=2-5");
    assert.equal(r.status, 206);
    assert.equal(r.body, "2345");
    assert.equal(r.headers.get("content-range"), "bytes 2-5/16");
    assert.equal(r.headers.get("content-length"), "4");
    assert.equal(r.headers.get("accept-ranges"), "bytes");
  }],
  ["bytes=start- 回 206 到文件尾", async () => {
    const r = await get("data.txt", "bytes=12-");
    assert.equal(r.status, 206);
    assert.equal(r.body, "CDEF");
    assert.equal(r.headers.get("content-range"), "bytes 12-15/16");
  }],
  ["bytes=-N 回 206 末尾 N 字节", async () => {
    const r = await get("data.txt", "bytes=-4");
    assert.equal(r.status, 206);
    assert.equal(r.body, "CDEF");
    assert.equal(r.headers.get("content-range"), "bytes 12-15/16");
    assert.equal(r.headers.get("content-length"), "4");
  }],
  ["end 超出文件尾截断到 size-1", async () => {
    const r = await get("data.txt", "bytes=14-999");
    assert.equal(r.status, 206);
    assert.equal(r.body, "EF");
    assert.equal(r.headers.get("content-range"), "bytes 14-15/16");
    assert.equal(r.headers.get("content-length"), "2");
  }],
  ["后缀长超过文件大小回 206 全文段", async () => {
    const r = await get("data.txt", "bytes=-100");
    assert.equal(r.status, 206);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("content-range"), "bytes 0-15/16");
  }],
  ["start>=size 回 416 + Content-Range bytes */size", async () => {
    const r = await get("data.txt", "bytes=16-20");
    assert.equal(r.status, 416);
    assert.equal(r.headers.get("content-range"), "bytes */16");
    assert.equal(r.body, "");
  }],
  ["空文件带 Range 回 416 + bytes */0", async () => {
    const r = await get("empty.txt", "bytes=0-");
    assert.equal(r.status, 416);
    assert.equal(r.headers.get("content-range"), "bytes */0");
  }],
  ["非法 Range 忽略回 200 全文", async () => {
    const r = await get("data.txt", "bytes=abc-def");
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("content-range"), null);
  }],
  ["多段 Range 忽略回 200 全文", async () => {
    const r = await get("data.txt", "bytes=0-3,8-11");
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("content-range"), null);
  }],
  ["start>end 忽略回 200 全文", async () => {
    const r = await get("data.txt", "bytes=10-5");
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
  }],
  ["文件不存在仍 404 形状不变", async () => {
    const r = await get("nope.txt", "bytes=0-3");
    assert.equal(r.status, 404);
    assert.equal(r.body, '{"error":"not found"}');
  }],
  ["纯函数 parseWsFileRange 口径", async () => {
    assert.equal(typeof parseWsFileRange, "function", "parseWsFileRange 未导出");
    assert.equal(parseWsFileRange(undefined, 16), null);
    assert.equal(parseWsFileRange("items=0-3", 16), null);
    assert.equal(parseWsFileRange("bytes=-", 16), null);
    assert.equal(parseWsFileRange("bytes=-0", 16), null);
    assert.deepEqual(parseWsFileRange("bytes=0-0", 16), { start: 0, end: 0 });
    assert.deepEqual(parseWsFileRange("bytes=15-", 16), { start: 15, end: 15 });
    assert.deepEqual(parseWsFileRange("bytes=99-", 16), { unsatisfiable: true });
  }],
];

let pass = 0, fail = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL - ${name}: ${e && e.message ? e.message : e}`);
  }
}
if (server) await new Promise((resolve) => server.close(resolve));
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`# ${pass} passed, ${fail} failed`);
assert.equal((fail ? 1 : 0), 0, "[#1883 harness] process.exit adapted to assert");

}]);

// ===== section: test_console_ws_pagination_etag_852.mjs (script) =====
const __missing1883_test_console_ws_pagination_etag_852_mjs = ["../console-v108.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1883 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1883_test_console_ws_pagination_etag_852_mjs ? test.skip : test)("test_console_ws_pagination_etag_852.mjs [#1883 retired: historical fixture missing]", async () => {
// 任务 #852：控制台工作区浏览器分页与 ETag 缓存测试。
// 跑法：node tests/test_console_ws_pagination_etag_852.mjs [server.mjs 路径] [console.html 路径]
// 缺省测交付目录的 ../server.mjs 与 ../console.html；基线对照把两个参数
// 指向基线文件即可（分页/ETag/前端控件相关项应失败，全量兼容项应通过）。
// 以子进程跑 server.mjs（临时 WS_ROOT、随机本地端口、桩
// server-usage-nudge-writeback.mjs），只打 GET /api/ws 与读 console.html
// 静态断言，不连现网、不需要任何真实令牌。

const here = path.dirname(fileURLToPath(import.meta.url));
const serverSrc = path.resolve(process.argv[2] || path.join(here, "..", "server-v108.mjs"));
const consoleSrc = path.resolve(process.argv[3] || path.join(here, "..", "console-v108.html"));

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, extra); }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws852-"));
const wsRoot = path.join(tmp, "ws");
fs.mkdirSync(path.join(wsRoot, "d", "aa-dir"), { recursive: true });
for (let i = 1; i <= 7; i++)
  fs.writeFileSync(path.join(wsRoot, "d", `f0${i}.txt`), "x".repeat(i));
fs.copyFileSync(serverSrc, path.join(tmp, "server.mjs"));
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback(){return {ok:true,results:[]};}\n" +
  "export function writeUsageFile(){}\n");
fs.writeFileSync(path.join(tmp, "console.html"), "<html></html>");

const port = await new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, [path.join(tmp, "server.mjs")], {
  env: { ...process.env, FLEET_CONSOLE_HOST: "127.0.0.1", FLEET_CONSOLE_PORT: String(port),
    FLEET_WS_ROOT: wsRoot, GHOSTBUS_DATA: path.join(tmp, "no-data.json"),
    RELAY_KEY_FILE: path.join(tmp, "no-relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "no-console-token.txt") },
  stdio: ["ignore", "pipe", "pipe"],
});
let childLog = "";
child.stdout.on("data", (d) => { childLog += d; });
child.stderr.on("data", (d) => { childLog += d; });

async function get(qs, headers = {}) {
  const r = await fetch(`${base}/api/ws${qs}`, { headers });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, etag: r.headers.get("etag"), text, json };
}

try {
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    try { up = (await get("?dir=d")).status === 200; } catch {}
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  check("server up", up, childLog.slice(-500));

  // 全量兼容形态（旧调用）：不带分页参数仍是数组。
  const full = await get("?dir=d");
  check("no page params -> full array compat",
    full.status === 200 && Array.isArray(full.json) && full.json.length === 8,
    `status=${full.status} body=${full.text.slice(0, 200)}`);
  const fullNames = Array.isArray(full.json) ? full.json.map((f) => f.name) : [];

  // 分页切片：无重无漏、total 正确。
  const p1 = await get("?dir=d&limit=3&offset=0");
  const p2 = await get("?dir=d&limit=3&offset=3");
  const p3 = await get("?dir=d&limit=3&offset=6");
  const pagedNames = [p1, p2, p3].flatMap((p) =>
    p.json && Array.isArray(p.json.items) ? p.json.items.map((f) => f.name) : []);
  check("paged shape {items,total,limit,offset}",
    p1.status === 200 && p1.json && Array.isArray(p1.json.items) &&
    p1.json.total === 8 && p1.json.limit === 3 && p1.json.offset === 0,
    `status=${p1.status} body=${p1.text.slice(0, 200)}`);
  check("paged slices no dup no gap, same order as full",
    JSON.stringify(pagedNames) === JSON.stringify(fullNames) &&
    new Set(pagedNames).size === 8,
    `paged=${pagedNames} full=${fullNames}`);

  // 缺省值：只带 offset 时 limit 缺省 200；只带 limit 时 offset 缺省 0。
  const onlyOffset = await get("?dir=d&offset=5");
  check("offset only -> default limit=200",
    onlyOffset.json && onlyOffset.json.limit === 200 && onlyOffset.json.offset === 5 &&
    onlyOffset.json.total === 8 && (onlyOffset.json.items||[]).length === 3,
    onlyOffset.text.slice(0, 200));
  const onlyLimit = await get("?dir=d&limit=2");
  check("limit only -> default offset=0",
    onlyLimit.json && onlyLimit.json.offset === 0 && (onlyLimit.json.items||[]).length === 2,
    onlyLimit.text.slice(0, 200));

  // offset 越界：空 items、total 照常、不报错。
  const beyond = await get("?dir=d&limit=10&offset=999");
  check("offset beyond -> empty items, total correct",
    beyond.status === 200 && beyond.json && (beyond.json.items||[]).length === 0 &&
    beyond.json.total === 8, beyond.text.slice(0, 200));

  // 非法参数一律 400。
  for (const qs of ["limit=0", "limit=-1", "limit=1.5", "limit=abc", "limit=",
                    "offset=-1", "offset=abc", "offset=2.5", "limit=3&offset=-2"]) {
    const r = await get(`?dir=d&${qs}`);
    check(`illegal ${qs} -> 400`, r.status === 400, `status=${r.status}`);
  }

  // ETag：分页与全量形态都带强 ETag。
  check("paged response carries quoted ETag",
    !!p1.etag && /^"[^"]+"$/.test(p1.etag), `etag=${p1.etag}`);
  check("full-array response carries quoted ETag",
    !!full.etag && /^"[^"]+"$/.test(full.etag), `etag=${full.etag}`);

  // If-None-Match 未变 -> 304 空正文（两种形态）。
  const nm1 = await get("?dir=d&limit=3&offset=0",
    p1.etag ? { "If-None-Match": p1.etag } : {});
  check("If-None-Match paged -> 304 empty body",
    nm1.status === 304 && nm1.text === "" && nm1.etag === p1.etag,
    `status=${nm1.status} body=${nm1.text.slice(0, 100)}`);
  const nm2 = await get("?dir=d",
    full.etag ? { "If-None-Match": full.etag } : {});
  check("If-None-Match full -> 304 empty body",
    nm2.status === 304 && nm2.text === "", `status=${nm2.status}`);
  const nm3 = await get("?dir=d&limit=3&offset=0",
    { "If-None-Match": '"stale-etag"' });
  check("stale If-None-Match -> 200 with body",
    nm3.status === 200 && nm3.text.length > 0, `status=${nm3.status}`);

  // 目录变化 -> ETag 变、旧 ETag 不再 304、total 更新。
  fs.writeFileSync(path.join(wsRoot, "d", "f08.txt"), "new");
  const after = await get("?dir=d&limit=3&offset=0",
    p1.etag ? { "If-None-Match": p1.etag } : {});
  check("dir change -> 200, ETag differs, total updated",
    after.status === 200 && !!after.etag && after.etag !== p1.etag &&
    after.json && after.json.total === 9,
    `status=${after.status} etag=${after.etag} body=${after.text.slice(0, 200)}`);

  // 前端：翻页控件与总数、按页取数、ETag 刷新与 304 复用。
  const html = fs.readFileSync(consoleSrc, "utf8");
  check("frontend has prev/next/total controls",
    html.includes('id="ws-prev"') && html.includes('id="ws-next"') &&
    html.includes('id="ws-total"') && html.includes("上一页") && html.includes("下一页"));
  check("frontend loadWs fetches by page (limit/offset)",
    /loadWs[\s\S]{0,1200}limit=/.test(html) && html.includes("offset=") &&
    html.includes("WS_PAGE_SIZE"));
  check("frontend refresh sends If-None-Match and handles 304",
    html.includes("If-None-Match") && html.includes("304"));
  // 内联脚本语法可编译（等价 node --check 对页面脚本的检查）。
  let scriptsOk = true, scriptCount = 0;
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    scriptCount++;
    try { new vm.Script(m[1]); } catch (e) { scriptsOk = false; console.log("script error", e.message); }
  }
  check("frontend inline scripts compile", scriptsOk && scriptCount > 0,
    `scripts=${scriptCount}`);
} finally {
  child.kill("SIGTERM");
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed`);
assert.equal((fail ? 1 : 0), 0, "[#1883 harness] process.exit adapted to assert");

});

// ===== section: test_console_ws_trash_routes_779.mjs (framework) =====
const __missing1883_test_console_ws_trash_routes_779_mjs = ["../server-v92-relay.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1883 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1883_test_console_ws_trash_routes_779_mjs ? describe.skip : describe)("test_console_ws_trash_routes_779.mjs [#1883 retired: historical fixture missing]", async () => {
// test_console_ws_trash_routes_779.mjs — 控制台回收站透传路由测试（任务 #779）。
// 用桩 fleet-ws（127.0.0.1）加假中转、临时目录跑真实 server-trash-779.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。覆盖：
//   1. GET /api/ws/trash 透传到 fleet-ws GET /trash，列表原样回；
//   2. POST /api/ws/trash/restore?path= 透传，恢复结果原样回；
//   3. DELETE /api/ws/trash?path= 透传，彻底删除结果原样回；
//   4. 非法 path（../ 穿越、绝对路径、空）回 400 且不透传；
//   5. fleet-ws 不可达回 502；
//   6. fleet-ws 的 404 状态码与正文原样回传；
//   7. 基线对照：新路由在基线不存在（回 {"error":"no route"}）。
// 运行：node --test tests/test_console_ws_trash_routes_779.mjs
// 跑基线对照：TEST_SERVER_SRC=server-v92-relay.mjs node --test tests/test_console_ws_trash_routes_779.mjs
// （基线无 /api/ws/trash 路由，预期 7 项 0 过，证明测试能检出改动）。
// （与 server-trash-779.mjs / server-v92-relay.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测服务端：默认回收站版；TEST_SERVER_SRC 可改成 server-v92-relay.mjs 跑基线对照。
const SERVER_SRC = process.env.TEST_SERVER_SRC || "server-trash-779.mjs";
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const WS_PORT = 23000 + Math.floor(Math.random() * 9999);
const WS_BASE = `http://127.0.0.1:${WS_PORT}`;
const NOW = new Date().toISOString();

// 桩 fleet-ws：记录每次调用；/trash 系列按夹具回包；missing.txt 恢复回 404。
const wsCalls = [];
const TRASH_ITEM = { path: "a.txt", deletedAt: NOW, size: 44,
  sha256: "6881b56a000000000000000000000000000000000000000000000000000002c541",
  trash: ".trash/a.txt.20261209" };
const stub = http.createServer((req, res) => {
  const u = new URL(req.url, WS_BASE);
  wsCalls.push({ method: req.method, path: u.pathname, query: u.search });
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET" && u.pathname === "/trash") {
    res.writeHead(200); return res.end(JSON.stringify([TRASH_ITEM]));
  }
  if (req.method === "POST" && u.pathname === "/trash/restore") {
    if (u.searchParams.get("path") === "missing.txt") {
      res.writeHead(404); return res.end(JSON.stringify({ error: "not found" }));
    }
    res.writeHead(200);
    return res.end(JSON.stringify({ restored: u.searchParams.get("path"),
      size: 44, sha256: TRASH_ITEM.sha256 }));
  }
  if (req.method === "DELETE" && u.pathname === "/trash") {
    res.writeHead(200);
    return res.end(JSON.stringify({ purged: u.searchParams.get("path"),
      trash: ".trash/a.txt.20261209" }));
  }
  res.writeHead(404); res.end(JSON.stringify({ error: "no route" }));
});

// 假中转：只认 JSON-RPC tools/call，一律回 ok。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-console-trash-779-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData() {
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 5,
    agents: [{ name: "chovy", role: "coordinator", joinedAt: NOW, lastSeenAt: NOW },
      { name: "worker-02", role: "worker", joinedAt: NOW, lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: NOW, lastSeenAt: NOW }],
    tasks: [], messages: [], events: [], files: {} }));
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
async function stopStub() {
  await new Promise((resolve) => stub.close(resolve));
}
async function startStub() {
  await new Promise((resolve) => stub.listen(WS_PORT, "127.0.0.1", resolve));
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  await startStub();
  writeData();
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members: [{ name: "worker-02", week_pct: 10 }], pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-trash-779.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile);
  // 服务端 import ./server-usage-nudge-writeback.mjs（与 #762 同法放同款桩）。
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
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_URL: WS_BASE,
      FLEET_WS_TOKEN: "fake-fleet-ws-token" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  stub.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("GET /api/ws/trash 透传到 fleet-ws GET /trash，列表原样回", async () => {
  const before = wsCalls.length;
  const r = await fetch(BASE + "/api/ws/trash");
  assert.equal(r.status, 200, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(), [TRASH_ITEM]);
  assert.deepEqual(wsCalls.slice(before), [{ method: "GET", path: "/trash", query: "" }]);
});

test("POST /api/ws/trash/restore?path= 透传，恢复结果原样回", async () => {
  const before = wsCalls.length;
  const r = await fetch(BASE + "/api/ws/trash/restore?path=a.txt", { method: "POST" });
  assert.equal(r.status, 200, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(),
    { restored: "a.txt", size: 44, sha256: TRASH_ITEM.sha256 });
  assert.deepEqual(wsCalls.slice(before),
    [{ method: "POST", path: "/trash/restore", query: "?path=a.txt" }]);
});

test("DELETE /api/ws/trash?path= 透传，彻底删除结果原样回", async () => {
  const before = wsCalls.length;
  const r = await fetch(BASE + "/api/ws/trash?path=a.txt", { method: "DELETE" });
  assert.equal(r.status, 200, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(),
    { purged: "a.txt", trash: ".trash/a.txt.20261209" });
  assert.deepEqual(wsCalls.slice(before),
    [{ method: "DELETE", path: "/trash", query: "?path=a.txt" }]);
});

test("非法 path 回 400 且不透传（穿越、绝对路径、空）", async () => {
  const before = wsCalls.length;
  for (const bad of ["../x.txt", "/abs.txt", "", "..", "a/../b.txt"]) {
    const r = await fetch(
      BASE + "/api/ws/trash/restore?path=" + encodeURIComponent(bad), { method: "POST" });
    assert.equal(r.status, 400, `path=${bad} status ` + r.status);
    assert.deepEqual(await r.json(), { error: "bad path" });
    const r2 = await fetch(
      BASE + "/api/ws/trash?path=" + encodeURIComponent(bad), { method: "DELETE" });
    assert.equal(r2.status, 400, `DELETE path=${bad} status ` + r2.status);
    assert.deepEqual(await r2.json(), { error: "bad path" });
  }
  assert.equal(wsCalls.length, before, "非法 path 不应透传到 fleet-ws");
});

test("fleet-ws 不可达回 502", async () => {
  await stopStub();
  try {
    const r = await fetch(BASE + "/api/ws/trash");
    assert.equal(r.status, 502, "status " + r.status + "; log: " + childLog);
    assert.deepEqual(await r.json(), { error: "workspace unavailable" });
  } finally {
    await startStub();
  }
});

test("fleet-ws 的 404 状态码与正文原样回传", async () => {
  const r = await fetch(BASE + "/api/ws/trash/restore?path=missing.txt", { method: "POST" });
  assert.equal(r.status, 404, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(), { error: "not found" });
});

test("基线对照：新路由在基线不存在", async () => {
  // 基线 server-v92 回 {"error":"no route"}；新版若也如此，说明改动未生效。
  // 本项只在 TEST_SERVER_SRC=server-v92-relay.mjs 时有意义（其余项应全过）；
  // 新版上跑时本项预期失败——用环境变量区分，见下方。
  if (SERVER_SRC === "server-v92-relay.mjs") {
    const r = await fetch(BASE + "/api/ws/trash");
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { error: "no route" });
  } else {
    const r = await fetch(BASE + "/api/ws/trash");
    assert.equal(r.status, 200);
  }
});

});
test("batch1883 live sections sequential", async (__t1883) => { for (const [__n,__f] of __live1883) await __t1883.test(__n,__f); });
