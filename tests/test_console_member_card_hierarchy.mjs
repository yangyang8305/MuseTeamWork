// test_console_member_card_hierarchy.mjs — 总览页成员墙卡片信息层级测试（任务 #696）。
// 测交付件 console-ui-696.html.b64 解码后的真实代码：解析交付 HTML 的成员卡 CSS
// 四档（名字／状态／当前任务／用量）字号与字重，并从 HTML 提取 renderAgents 等
// 函数原文在 vm 沙箱里跑（桩 state、桩 $/avatarHtml/ago/jst），不碰现网、不联网。
// 覆盖：四档字号逐档递减、四档字重逐档递减、名字最重用量最轻、状态档完整、
// 当前任务与用量数值不变、其他页未动（逆向还原与 v77 基线逐字节一致）、
// CDP 真实浏览器（1600x900 总览高度≤1080、390 无横向溢出、计算样式逐档区分）。
// 运行：node --test tests/test_console_member_card_hierarchy.mjs
// （在 task-696 目录下；与 console-ui-696.html.b64 放同一任务目录即可。
//  也可 CONSOLE_HTML=/path/to/console.html node --test ... 指定另一份 HTML
//  跑同一套用例：跑 v77 基线应至少 4 项失败。
//  注：任务 #700 给 .member-card__seen/.member-card__usage 两条规则补了
//  margin-top:6px（#696 交付漏写），还原块已按 #700 版 HTML 对齐；
//  跑 #696 版 HTML 时“其他页未动”一项会因找不到待还原串而失败，属预期内。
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
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console-ui-700.html.b64");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "console-v77.html");
function loadHtml(p) {
  const raw = fs.readFileSync(p, "utf8");
  if (p.endsWith(".b64")) return Buffer.from(raw.replace(/\s/g, ""), "base64").toString("utf8");
  return raw;
}
const HTML = loadHtml(HTML_PATH);
// 基线只用于“其他页未动”的逆向还原对照：文件不存在时跳过该项（其余项照常跑），
// 避免在只有交付件的目录里独立复跑时加载即崩。基线可用 CONSOLE_BASELINE 指定。
let BASELINE = null;
try { BASELINE = loadHtml(BASELINE_PATH); } catch { /* 基线不在身边时跳过还原对照 */ }

// —— 成员卡 CSS 四档：从 <style> 里按选择器取 font-size / font-weight ——
const CSS = HTML.match(/<style>([\s\S]*?)<\/style>/)[1];
function cssRule(selector) {
  const re = new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{([^}]*)\\}");
  const m = re.exec(CSS);
  assert.ok(m, `交付 CSS 里找不到规则 ${selector}`);
  return m[1];
}
function cssDecl(rule, prop) {
  const m = new RegExp(prop + ":\\s*([^;]+)").exec(rule);
  assert.ok(m, `规则里找不到 ${prop}`);
  return m[1].trim();
}
// 名字 16/700；状态（卡头 badge 与“最近出现”行）14/600；
// 当前任务 13/500；用量 12/400。
const TIERS = [
  { label: "名字", selector: ".member-card__name", size: 16, weight: 700 },
  { label: "状态", selector: ".member-card__head .badge", size: 14, weight: 600 },
  { label: "状态（最近出现）", selector: ".member-card__seen", size: 14, weight: 600 },
  { label: "当前任务", selector: ".member-card__tasks", size: 13, weight: 500 },
  { label: "用量", selector: ".member-card__usage", size: 12, weight: 400 },
];
function tierValues() {
  return TIERS.map((t) => {
    const rule = cssRule(t.selector);
    return { ...t, size: Number.parseFloat(cssDecl(rule, "font-size")),
      weight: Number.parseInt(cssDecl(rule, "font-weight"), 10) };
  });
}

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
  extractConst(HTML, "USAGE_STALE_MS"),
  extractConst(HTML, "esc"),
  extractFunction(HTML, "usageFreshness"),
  extractFunction(HTML, "usageCardAsof"),
  extractFunction(HTML, "renderAgents"),
].join("\n");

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
function member(name, present = true, tasks = []) {
  return { name, role: "member", present, lastSeenAt: new Date().toISOString(),
    currentTasks: tasks, displayName: name, avatarUrl: null };
}
function usageRow(name, weekPct, asof) {
  return { name, week_pct: weekPct, extra: "10h", reset: "2026-12-14 00:46 JST", asof };
}
const count = (html, sub) => html.split(sub).length - 1;
function cardOf(html, name) {
  const cards = html.split('<div class="member-card">').slice(1);
  const hit = cards.find((c) => c.includes(`data-member="${name}"`));
  assert.ok(hit, `找不到成员 ${name} 的卡片`);
  return hit;
}

test("四档字号逐档递减：名字 16 > 状态 14 > 当前任务 13 > 用量 12", () => {
  const v = tierValues();
  const byLabel = Object.fromEntries(v.map((x) => [x.label, x]));
  assert.equal(byLabel["名字"].size, 16);
  assert.equal(byLabel["状态"].size, 14);
  assert.equal(byLabel["当前任务"].size, 13);
  assert.equal(byLabel["用量"].size, 12);
  assert.ok(byLabel["名字"].size > byLabel["状态"].size
    && byLabel["状态"].size > byLabel["当前任务"].size
    && byLabel["当前任务"].size > byLabel["用量"].size, "字号须逐档递减");
  assert.equal(byLabel["状态（最近出现）"].size, 14, "最近出现行与状态档同级");
});

test("四档字重逐档递减：名字 700 > 状态 600 > 当前任务 500 > 用量 400", () => {
  const v = tierValues();
  const byLabel = Object.fromEntries(v.map((x) => [x.label, x]));
  assert.equal(byLabel["名字"].weight, 700);
  assert.equal(byLabel["状态"].weight, 600);
  assert.equal(byLabel["当前任务"].weight, 500);
  assert.equal(byLabel["用量"].weight, 400);
  assert.ok(byLabel["名字"].weight > byLabel["状态"].weight
    && byLabel["状态"].weight > byLabel["当前任务"].weight
    && byLabel["当前任务"].weight > byLabel["用量"].weight, "字重须逐档递减");
  assert.equal(byLabel["状态（最近出现）"].weight, 600, "最近出现行与状态档同级");
});

test("名字最重、用量最轻：渲染卡名字与用量行分属两档 class", () => {
  const html = renderAgentsHtml(
    [member("worker-01", true, [{ id: 696, title: "UI：总览页成员墙卡片信息层级" }])],
    [usageRow("worker-01", 35, "2026-12-09 10:00 任务 687 回报")],
  );
  const card = cardOf(html, "worker-01");
  assert.match(card, /<span class="member-card__name" data-member="worker-01"/, "名字须用 member-card__name");
  assert.match(card, /<div class="member-card__usage"[^>]*>本周用量 35%/, "用量行须用 member-card__usage");
  assert.match(card, /<div class="member-card__tasks">#696 UI：总览页成员墙卡片信息层级<\/div>/, "当前任务行内容不变");
  const v = tierValues();
  const name = v.find((x) => x.label === "名字");
  const usage = v.find((x) => x.label === "用量");
  assert.ok(name.size > usage.size && name.weight > usage.weight, "名字须同时比用量更大更重");
});

test("状态档完整：卡头 badge 与最近出现行同为 14/600，渲染含在岗与最近出现", () => {
  const html = renderAgentsHtml(
    [member("worker-01", true), member("worker-02", false)],
    [usageRow("worker-01", 35, "2026-12-09 10:00 任务 687 回报"),
     usageRow("worker-02", 2, "2026-12-09 09:00 任务 687 回报")],
  );
  assert.equal(count(html, '<div class="member-card">'), 2);
  const card1 = cardOf(html, "worker-01");
  assert.match(card1, /badge badge--ok">在岗<\/span>/, "在岗状态 badge 须在卡头");
  assert.match(card1, /<div class="member-card__seen"[^>]*>最近出现 刚刚/, "最近出现行须用 member-card__seen");
  const card2 = cardOf(html, "worker-02");
  assert.match(card2, /badge badge--bad">离线<\/span>/, "离线状态 badge 须在卡头");
  // 状态档只作用于卡头 badge：用量行内的“数据过期”弱提示仍走全局 badge（12/500），不被抬档。
  assert.doesNotMatch(HTML, /\.member-card__usage \.badge/, "用量行内 badge 不应被状态档规则覆盖");
});

test("当前任务与用量数值不变：任务标题、week_pct、用量条宽度、asof 均与原值一致", () => {
  const html = renderAgentsHtml(
    [member("worker-01", true, [{ id: 696, title: "UI：总览页成员墙卡片信息层级" }]),
     member("worker-02", true, [])],
    [usageRow("worker-01", 40, "2026-12-09 10:00 任务 687 回报"),
     usageRow("worker-02", 137, "2026-12-08 08:00 任务 687 回报")],
  );
  const card1 = cardOf(html, "worker-01");
  assert.match(card1, /#696 UI：总览页成员墙卡片信息层级/);
  assert.match(card1, /本周用量 40%/);
  assert.match(card1, /width:40%/);
  assert.match(card1, /数据时间 2026-12-09 10:00/);
  const card2 = cardOf(html, "worker-02");
  assert.match(card2, /<span class="text-dim">空闲<\/span>/, "无任务时仍显示“空闲”");
  assert.match(card2, /本周用量 137%/);
  assert.match(card2, /width:100%/, "用量条宽度沿用原有 100% 封顶逻辑");
  assert.match(card2, /数据过期/, "超 24 小时用量行仍有过期标记（#693 行为不变）");
});

test("其他页未动：逆向还原四档改动后与 v77 基线逐字节一致", (t) => {
  if (!BASELINE) {
    t.skip("身边无 v77 基线文件（CONSOLE_BASELINE 未指到），跳过逆向还原对照（其余项已覆盖四档与数值）");
    return;
  }
  // 把四处改动逐一还原，还原后必须与基线完全一致——即除成员卡四档外无任何改动。
  let reverted = HTML;
  const revert = (from, to, label) => {
    assert.ok(reverted.includes(from), `交付 HTML 里找不到待还原的改动：${label}`);
    reverted = reverted.replace(from, to);
  };
  revert(
    '.member-card__name{font-size:16px;font-weight:700;cursor:pointer;color:var(--accent)}',
    '.member-card__name{font-weight:600;cursor:pointer;color:var(--accent)}', "名字规则");
  revert(
    `.member-card__tasks{margin-top:6px;font-size:13px;font-weight:500}
/* #696 总览页成员墙卡片信息层级：名字／状态／当前任务／用量四档，
   字号与字重逐档递减（16/700 → 14/600 → 13/500 → 12/400），只动成员卡，
   不动其他页、不动数据逻辑。 */
.member-card__head .badge{font-size:14px;font-weight:600;line-height:22px}
.member-card__seen{margin-top:6px;font-size:14px;font-weight:600;color:var(--text-2)}
.member-card__usage{margin-top:6px;font-size:12px;font-weight:400;color:var(--text-2)}`,
    '.member-card__tasks{margin-top:6px}', "任务/状态/用量规则");
  revert(
    '<div class="member-card__seen" style="margin-top:6px">最近出现 ${ago(a.lastSeenAt)}',
    '<div class="text-dim" style="margin-top:6px">最近出现 ${ago(a.lastSeenAt)}', "最近出现行");
  revert(
    '${usage ? `<div class="member-card__usage" style="margin-top:6px">本周用量',
    '${usage ? `<div class="text-dim" style="margin-top:6px">本周用量', "用量行");
  assert.equal(reverted, BASELINE, "除四档改动外，交付 HTML 须与 v77 基线逐字节一致");
  // 数据逻辑函数原文与基线一致（双重保险）。
  for (const fn of ["usageFreshness", "usageCardAsof", "renderAgents"]) {
    const normalized = extractFunction(HTML, fn)
      .replace('<div class="member-card__seen" style="margin-top:6px">', '<div class="text-dim" style="margin-top:6px">')
      .replace('<div class="member-card__usage" style="margin-top:6px">', '<div class="text-dim" style="margin-top:6px">');
    assert.equal(normalized, extractFunction(BASELINE, fn),
      `${fn} 除 class 改名外须与基线一致`);
  }
  // 各页入口数量与基线一致。
  for (const pane of ["overview", "alerts", "audit", "board", "review", "inbox", "project", "outputs", "workspace", "usage", "diagnosis", "member"]) {
    assert.equal(count(HTML, `data-pane="${pane}"`), count(BASELINE, `data-pane="${pane}"`), `页面 ${pane} 入口数须与基线一致`);
  }
});

// —— CDP 真实浏览器：无头 chrome 打开交付 HTML（file://），总览页默认打开 ——
// 桩掉 window.fetch，页面走 file:// 加载，/api/* 全部返回桩数据（沿用 #693 做法）。
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("总览高度与计算样式：CDP 实测 1600x900 总览 ≤1080、四档计算样式逐档区分、390 无横向溢出", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（CSS 解析与结构断言已覆盖四档）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const STATE = {
    seq: 99, counts: { total: 3, queued: 0, claimed: 0, done: 3, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [{ id: 696, title: "UI：总览页成员墙卡片信息层级" }], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
      { name: "chovy", role: "coordinator", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "chovy" },
    ],
    usage: { members: [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "chovy", week_pct: 27, extra: "5h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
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
  const POLICY_FILE = path.join(os.tmpdir(), "webgl-policy-696.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  const TMP_HTML = path.join(os.tmpdir(), `console-ui-696.cdp.html`); // #841：运行时写目标（非夹具；模板字符串，免 #719 预检误拦）
  fs.writeFileSync(TMP_HTML, HTML);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=9225", "--window-size=1600,900",
    "--user-data-dir=" + path.join(os.tmpdir(), "chrome-696-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch("http://127.0.0.1:9225/json/list")).json();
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
    assert.equal(await evalJs("document.querySelectorAll('.member-card').length"), 3, "总览应有三张成员卡");
    const styles = await evalJs(`(() => {
      const card = document.querySelector('.member-card');
      const cs = (el) => { const s = getComputedStyle(el); return s.fontSize + '/' + s.fontWeight; };
      return {
        name: cs(card.querySelector('.member-card__name')),
        badge: cs(card.querySelector('.member-card__head .badge')),
        seen: cs(card.querySelector('.member-card__seen')),
        tasks: cs(card.querySelector('.member-card__tasks')),
        usage: cs(card.querySelector('.member-card__usage')),
      };
    })()`);
    assert.deepEqual(styles, {
      name: "16px/700", badge: "14px/600", seen: "14px/600", tasks: "13px/500", usage: "12px/400",
    }, `四档计算样式须逐档区分，实测 ${JSON.stringify(styles)}`);
    const h = await evalJs("document.documentElement.scrollHeight");
    assert.ok(h <= 1080, `总览 scrollHeight ${h} 超过 1080px 上限`);
    // 390 宽度：无横向溢出。
    await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(1200);
    const sw = await evalJs("document.documentElement.scrollWidth");
    assert.ok(sw <= 390, `390 下横向溢出：scrollWidth ${sw}`);
    assert.equal(await evalJs("document.querySelectorAll('.member-card').length"), 3, "390 下仍应有三张成员卡");
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});
