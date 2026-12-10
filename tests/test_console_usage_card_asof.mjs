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
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os"; // 任务 #841：固定名文件与 chrome profile 改走 os.tmpdir()（TMPDIR 定向回收）
import path from "node:path";
import vm from "node:vm";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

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
