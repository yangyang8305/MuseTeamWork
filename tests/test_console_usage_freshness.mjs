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
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os"; // 任务 #841：固定名文件与 chrome profile 改走 os.tmpdir()（TMPDIR 定向回收）
import path from "node:path";
import vm from "node:vm";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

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
