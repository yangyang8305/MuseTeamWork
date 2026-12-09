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
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
