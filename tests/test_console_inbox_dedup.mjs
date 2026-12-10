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
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os"; // 任务 #841：固定名文件与 chrome profile 改走 os.tmpdir()（TMPDIR 定向回收）
import path from "node:path";
import vm from "node:vm";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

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
