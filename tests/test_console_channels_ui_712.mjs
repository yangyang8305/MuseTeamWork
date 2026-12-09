// test_console_channels_ui_712.mjs — 频道视图·界面桩测试（任务 #712）。
// 任务 #723 对齐：沙箱抽函数加 fetchChannelThreads / renderChannelThreads /
// openThreadById，桩 fetch 补不带 thread 的串列表路，测试 4 按 thread=2 精确找读串调用。
// 基线 console-v81.html -> 改后 console-ui-712.html。
// 不起服务端、不联网、不用浏览器：读界面文件，抽出内联 <script>，
// 取其中的频道函数（setInboxView / fetchChannels / renderChannelList /
// selectChannel / openThread / renderThread / sendChannelReply /
// buildChannelSend / validateChannelSend / previewChannelSend /
// confirmChannelSend，只依赖 esc/jst/$/document/fetch）在沙箱里跑桩数据断言；
// 另做结构与接线检查。
// 覆盖（10 项）：频道子视图结构与四处接口接线、列表渲染与转义、
// 频道点击接线、串读取接线（成功与失败）、发送参数组装、
// 发送校验、确认与回执显示、回复接线、视图切换、基线对照。
// 运行：node --test tests/test_console_channels_ui_712.mjs
// （console-ui-712.html 在 tests/ 上一级，即 work/ 布局；
// UI_UNDER_TEST 环境变量可指定另一界面文件，如基线：
//   UI_UNDER_TEST=../console-v81.html node --test tests/test_console_channels_ui_712.mjs
// 换基线跑时结构测试失败（无频道视图、无 ch 函数、无 /api/channel 接线）。
// 注意：桩 fetch 只返回 canned JSON，不碰现网；不碰任何真实密钥。
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASELINE_SHA256 =
  "5aab88a46b9e112666eee847c4506388ff200bb5b085f979b2151b1f0b2f2883";

function resolveUiSource() {
  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "console-v82.html"),
    path.join(HERE, "console-ui-712.html"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("console-ui-712.html not found next to tests/");
}
// 版本化基线优先：先找 work/console-v81.html 并核对 sha256；绝不用其他旧界面文件。
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "console-v81.html"),
    path.join(HERE, "console-v81.html"),
  ]) {
    if (fs.existsSync(cand)) {
      const sha = createHash("sha256").update(fs.readFileSync(cand)).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 sha256 不符: " + sha);
      return cand;
    }
  }
  throw new Error("versioned baseline console-v81.html not found");
}
function isBaselineUi() {
  const html = fs.readFileSync(resolveUiSource(), "utf8");
  return !html.includes("inbox-channels-view");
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
// #723：分两组抽函数——#712 原有函数在任何带频道视图的界面都应可抽出；
// #723 新函数只在有串列表容器的界面要求可抽出（旧界面无此函数时沙箱跳过，
// 不因此判失败；旧版 selectChannel 也不调它们）。
const fns712 = ["setInboxView", "fetchChannels", "renderChannelList", "selectChannel",
  "openThread", "renderThread", "sendChannelReply", "buildChannelSend",
  "validateChannelSend", "previewChannelSend", "confirmChannelSend"]
  .map((n) => extractFn(script, n));
const fns723 = ["fetchChannelThreads", "renderChannelThreads", "openThreadById"]
  .map((n) => extractFn(script, n));
const fns = [...fns712, ...fns723];

/* ---------- 桩 DOM / 桩 fetch ---------- */
function makeElement(id) {
  const el = { id, innerHTML: "", textContent: "", value: "", checked: false,
    disabled: false, hidden: false, style: {}, onclick: null, onchange: null,
    dataset: {}, classList: { toggle() {}, add() {}, remove() {} },
    _listeners: {},
    addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); },
    // ch-list 行按钮：按当前 innerHTML 解析 data-ch，缓存与 HTML 绑定
    querySelectorAll(sel) {
      // #723：ch-threads 行用 data-thread，与 data-ch 同款解析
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
  // 视图切换 chips：记录 is-on 状态
  const chips = ["msgs", "channels"].map((v) => {
    const state = { on: v === "msgs" };
    return { dataset: { inboxview: v }, onclick: null,
      classList: { toggle(cls, force) { if (cls === "is-on") state.on = !!force; },
        add() {}, remove() {} },
      get isOn() { return state.on; } };
  });
  let channelsPayload = { channels: [
    { name: "general", count: 829 },
    { name: "algorithms", count: 3 },
  ] };
  let threadPayloads = {
    "general|2": { name: "general", thread: 2, messages: [
      { id: 11, from: "worker-01", body: "第一条", at: "2026-12-09T06:00:00.000Z" },
      { id: 12, from: "chovy", body: "第二条<script>", at: "2026-12-09T06:05:00.000Z" },
    ] },
    "general|7": { name: "general", thread: 7, messages: [
      { id: 21, from: "worker-02", body: "新建串首条", at: "2026-12-09T07:00:00.000Z" },
    ] },
  };
  let channelsShouldFail = false;
  let threadShouldFail = false;
  let sendShouldFail = false;
  let sendResult = { ok: true, threadId: 7 };
  let replyShouldFail = false;
  const fetchStub = async (url, opts = {}) => {
    const method = opts.method || "GET";
    calls.fetch.push({ url, method, body: opts.body });
    const u = new URL(url, "http://stub");
    if (u.pathname === "/api/channels" && method === "GET") {
      if (channelsShouldFail) throw new Error("channels fetch boom");
      return { ok: true, json: async () => JSON.parse(JSON.stringify(channelsPayload)) };
    }
    if (u.pathname === "/api/channel" && method === "GET") {
      if (!u.searchParams.get("thread")) {
        // #723：串列表（#722 形态），与读整串不同路
        return { ok: true, json: async () => ({ name: u.searchParams.get("name"), threads: [
          { thread: 838, title: "频道讨论端到端验证",
            firstAt: "2026-12-09T07:56:45.266Z", lastAt: "2026-12-09T08:13:24.404Z", count: 6 },
        ] }) };
      }
      if (threadShouldFail) return { ok: false, status: 500, json: async () => ({}) };
      const key = u.searchParams.get("name") + "|" + u.searchParams.get("thread");
      const p = threadPayloads[key];
      if (!p) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, json: async () => JSON.parse(JSON.stringify(p)) };
    }
    if (u.pathname === "/api/channel/send" && method === "POST") {
      if (sendShouldFail) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, json: async () => JSON.parse(JSON.stringify(sendResult)) };
    }
    const m = u.pathname.match(/^\/api\/channel\/([^/]+)\/thread\/(\d+)\/reply$/);
    if (m && method === "POST") {
      if (replyShouldFail) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, json: async () => ({ ok: true }) };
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
    ...parts, ...fns.filter(Boolean),
    "return { setInboxView, fetchChannels, renderChannelList, selectChannel,",
    "  openThread, renderThread, sendChannelReply, buildChannelSend,",
    "  validateChannelSend, previewChannelSend, confirmChannelSend,",
    "  getState: () => ({ chChannels, chSelected, chThreadId, chThreadData, chSendPending }) };",
  ].join("\n");
  const factory = new Function("$", "document", "fetch", sandboxSrc);
  const api = factory((id) => getEl(id), docStub, fetchStub);
  return { getEl, calls, api, chips,
    setChannelsPayload: (v) => { channelsPayload = v; },
    setChannelsShouldFail: (v) => { channelsShouldFail = v; },
    setThreadShouldFail: (v) => { threadShouldFail = v; },
    setSendShouldFail: (v) => { sendShouldFail = v; },
    setSendResult: (v) => { sendResult = v; },
    setReplyShouldFail: (v) => { replyShouldFail = v; } };
}

// 1. 频道子视图结构与四处接口接线
test("1 结构：收件箱内有频道子视图、新建表单与确认回执区，四处接口接线齐全", () => {
  if (isBaselineUi()) resolveBaseline(); // 核对所跑基线确为 console-v81.html（sha256）
  assert.ok(scriptMatch, "内联 script 块可抽出");
  for (const id of ["inbox-msgs-view", "inbox-channels-view", "ch-list", "ch-list-msg",
    "ch-thread-box", "ch-thread-title", "ch-thread-id", "ch-thread-open", "ch-thread",
    "ch-thread-msg", "ch-reply-box", "ch-reply-body", "ch-reply-send", "ch-reply-receipt",
    "ch-new-name", "ch-new-title", "ch-new-body", "ch-new-invite", "ch-new-preview",
    "ch-new-confirm", "ch-new-confirm-summary", "ch-new-send", "ch-new-cancel",
    "ch-new-receipt", "ch-refresh"]) {
    assert.ok(html.includes(`id="${id}"`), `应有 #${id}（v81 基线无）`);
  }
  assert.ok(html.includes('data-inboxview="msgs"'), "应有消息/频道切换 chip（消息）");
  assert.ok(html.includes('data-inboxview="channels"'), "应有消息/频道切换 chip（频道）");
  assert.ok(script.includes("fetch('/api/channels')") || script.includes('fetch("/api/channels")'),
    "应取 GET /api/channels（v81 基线无）");
  assert.ok(script.includes("'/api/channel?name='") || script.includes('"/api/channel?name="'),
    "应取 GET /api/channel?name=&thread=（v81 基线无）");
  assert.ok(script.includes("'/api/channel/send'") || script.includes('"/api/channel/send"'),
    "应有 POST /api/channel/send 接线（v81 基线无）");
  assert.ok(script.includes("/thread/") && script.includes("/reply"),
    "应有 POST /api/channel/:name/thread/:id/reply 接线（v81 基线无）");
  assert.ok(parts.every(Boolean) && fns712.every(Boolean),
    "频道纯函数可抽出（esc/jst/setInboxView/fetchChannels/renderChannelList/selectChannel/openThread/renderThread/sendChannelReply/buildChannelSend/validateChannelSend/previewChannelSend/confirmChannelSend）");
  if (html.includes('id="ch-threads"')) {
    assert.ok(fns723.every(Boolean),
      "有串列表容器的界面应可抽出 fetchChannelThreads/renderChannelThreads/openThreadById");
  }
});

// 2. 列表渲染与转义
test("2 列表渲染：两条频道含名称与条数，空列表有空态，频道名做 HTML 转义", () => {
  const env = makeEnv();
  env.api.renderChannelList();
  assert.ok(env.getEl("ch-list").innerHTML.includes("暂无频道"), "初始空列表应显示空态");
  env.setChannelsPayload({ channels: [
    { name: "general", count: 829 },
    { name: "algorithms", count: 3 },
  ] });
  env.api.fetchChannels();
  return env.api.fetchChannels().then(() => {
    const h = env.getEl("ch-list").innerHTML;
    assert.ok(h.includes("#general"), "应含 #general: " + h);
    assert.ok(h.includes("829 条"), "general 应显示 829 条");
    assert.ok(h.includes("#algorithms"), "应含 #algorithms");
    assert.ok(h.includes("3 条"), "algorithms 应显示 3 条");
    assert.ok(h.includes('data-ch="general"'), "行应带 data-ch 供点击");
  }).then(async () => {
    env.setChannelsPayload({ channels: [{ name: "<b>x</b>", count: 1 }] });
    await env.api.fetchChannels();
    const h = env.getEl("ch-list").innerHTML;
    assert.ok(!h.includes("<b>x</b>"), "频道名不得原样输出 HTML 标签");
    assert.ok(h.includes("&lt;b&gt;x&lt;/b&gt;"), "频道名应转义: " + h);
  });
});

// 3. 频道点击接线
test("3 频道点击：点频道行选中该频道，串区出现且新建表单预填频道名", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  const rows = env.getEl("ch-list").querySelectorAll("[data-ch]");
  assert.equal(rows.length, 2, "应有两行频道");
  rows[0].click();
  const st = env.api.getState();
  assert.equal(st.chSelected, "general", "点击后应选中 general");
  assert.equal(env.getEl("ch-thread-box").hidden, false, "串区应出现");
  assert.equal(env.getEl("ch-thread-title").textContent, "#general", "串标题应为 #general");
  assert.equal(env.getEl("ch-new-name").value, "general", "新建表单频道名应预填 general");
  assert.ok(env.getEl("ch-thread").innerHTML.includes("打开串"), "串区应提示输入串号");
});

// 4. 串读取接线
test("4 串读取：按给定形状取串，消息含发件人/正文/时间，回复框出现", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  env.getEl("ch-list").querySelectorAll("[data-ch]")[0].click();
  env.getEl("ch-thread-id").value = "2";
  await env.api.openThread();
  // #723：选频道后先调一次不带 thread 的串列表，读串须按 thread=2 精确找
  const fetchCall = env.calls.fetch.find((c) => c.url === "/api/channel?name=general&thread=2");
  assert.ok(fetchCall, "应调用 GET /api/channel?name=general&thread=2: " + JSON.stringify(env.calls.fetch));
  const h = env.getEl("ch-thread").innerHTML;
  assert.ok(h.includes("worker-01"), "应含发件人 worker-01: " + h);
  assert.ok(h.includes("第一条"), "应含第一条消息正文");
  assert.ok(h.includes("chovy"), "应含发件人 chovy");
  assert.ok(!h.includes("<script>"), "消息正文不得原样输出 script 标签");
  assert.ok(h.includes("&lt;script&gt;"), "消息正文应转义");
  assert.equal(env.getEl("ch-reply-box").hidden, false, "读串成功后回复框应出现");
  assert.equal(env.getEl("ch-thread-title").textContent, "#general · 串 2", "串标题应含串号");
});

// 5. 串读取失败
test("5 串读取失败：服务端 500 时显示失败信息，不抛异常", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  env.getEl("ch-list").querySelectorAll("[data-ch]")[0].click();
  env.setThreadShouldFail(true);
  env.getEl("ch-thread-id").value = "2";
  await env.api.openThread();
  assert.ok(env.getEl("ch-thread-msg").textContent.includes("失败"),
    "应显示串读取失败: " + env.getEl("ch-thread-msg").textContent);
  env.getEl("ch-thread-id").value = "abc";
  await env.api.openThread();
  assert.ok(env.getEl("ch-thread-msg").textContent.includes("有效的串号"),
    "非法串号应提示输入有效串号");
});

// 6. 发送参数组装
test("6 发送参数组装：广播全体 invite 为空数组，指定成员按逗号拆成数组", () => {
  const env = makeEnv();
  const g = env.getEl;
  g("ch-new-name").value = "general";
  g("ch-new-title").value = "议题 A";
  g("ch-new-body").value = "正文内容";
  g("ch-invite-some").checked = false;
  let p = env.api.buildChannelSend();
  assert.deepEqual(
    { name: p.name, title: p.title, body: p.body, invite: p.invite },
    { name: "general", title: "议题 A", body: "正文内容", invite: [] },
    "广播全体时 invite 应为 []");
  g("ch-invite-some").checked = true;
  g("ch-new-invite").value = "worker-01， chovy,worker-02 ";
  p = env.api.buildChannelSend();
  assert.deepEqual(p.invite, ["worker-01", "chovy", "worker-02"],
    "指定成员应按中英文逗号拆分并去空白: " + JSON.stringify(p.invite));
  assert.equal(p.mode, "some", "指定成员模式应为 some");
});

// 7. 发送校验
test("7 发送校验：缺频道名/标题/正文或指定成员为空时拒绝，确认框不出现", () => {
  const env = makeEnv();
  const g = env.getEl;
  const cases = [
    [{ name: "", title: "t", body: "b", invite: [], mode: "all" }, "频道名"],
    [{ name: "general", title: "", body: "b", invite: [], mode: "all" }, "标题"],
    [{ name: "general", title: "t", body: "", invite: [], mode: "all" }, "正文"],
    [{ name: "general", title: "t", body: "b", invite: [], mode: "some" }, "成员名"],
  ];
  for (const [p, want] of cases) {
    const err = env.api.validateChannelSend(p);
    assert.ok(err && err.includes(want), `缺${want}应报错，实际: ${err}`);
  }
  assert.equal(env.api.validateChannelSend(
    { name: "general", title: "t", body: "b", invite: [], mode: "all" }), "",
    "完整广播表单应校验通过");
  g("ch-new-name").value = "general";
  g("ch-new-title").value = "";
  g("ch-new-body").value = "b";
  g("ch-invite-some").checked = false;
  g("ch-new-confirm").hidden = true; // HTML 初始态：确认框带 hidden 属性
  env.api.previewChannelSend();
  assert.equal(env.getEl("ch-new-confirm").hidden, true, "校验不通过时确认框不应出现");
  assert.ok(env.getEl("ch-new-receipt").textContent.includes("标题"),
    "校验不通过时回执区应显示原因");
});

// 8. 确认与回执显示
test("8 确认与回执：先出确认框列明内容，确认后按形状 POST，成功回执含串号与打开按钮", async () => {
  const env = makeEnv();
  const g = env.getEl;
  g("ch-new-name").value = "general";
  g("ch-new-title").value = "议题 A";
  g("ch-new-body").value = "正文内容";
  g("ch-invite-some").checked = true;
  g("ch-new-invite").value = "worker-01, chovy";
  env.api.previewChannelSend();
  assert.equal(g("ch-new-confirm").hidden, false, "确认框应出现");
  const sum = g("ch-new-confirm-summary").innerHTML;
  assert.ok(sum.includes("#general"), "确认摘要应含频道: " + sum);
  assert.ok(sum.includes("议题 A"), "确认摘要应含标题");
  assert.ok(sum.includes("正文内容"), "确认摘要应含正文");
  assert.ok(sum.includes("worker-01"), "确认摘要应含指定成员");
  assert.ok(!env.api.getState().chSendPending || env.calls.fetch.length === 0,
    "确认前不应发任何请求");
  await env.api.confirmChannelSend();
  const post = env.calls.fetch.find((c) => c.url === "/api/channel/send");
  assert.ok(post, "确认后应 POST /api/channel/send");
  assert.equal(post.method, "POST", "新建串应用 POST");
  assert.deepEqual(JSON.parse(post.body),
    { name: "general", title: "议题 A", body: "正文内容", invite: ["worker-01", "chovy"] },
    "发送体应按形状组装");
  const receipt = g("ch-new-receipt").innerHTML;
  assert.ok(receipt.includes("已发送"), "成功回执应显示已发送: " + receipt);
  assert.ok(receipt.includes("#7"), "成功回执应含服务端返回的串号 #7");
  assert.ok(receipt.includes("ch-new-open-thread"), "成功回执应有打开该串按钮");
  assert.equal(g("ch-new-confirm").hidden, true, "发送成功后确认框应收起");
  // 点“打开该串”应按形状取该串
  g("ch-new-open-thread").onclick();
  await new Promise((r) => setImmediate(r));
  assert.ok(env.calls.fetch.some((c) => c.url === "/api/channel?name=general&thread=7"),
    "点打开该串应取 thread=7: " + JSON.stringify(env.calls.fetch));
});

// 9. 回复接线
test("9 回复：按形状 POST 回复，成功显示回执并重读该串，空回复不发送", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  env.getEl("ch-list").querySelectorAll("[data-ch]")[0].click();
  env.getEl("ch-thread-id").value = "2";
  await env.api.openThread();
  const before = env.calls.fetch.length;
  env.getEl("ch-reply-body").value = "   ";
  await env.api.sendChannelReply();
  assert.equal(env.calls.fetch.length, before, "空回复不应发请求");
  assert.ok(env.getEl("ch-reply-receipt").textContent.includes("不能为空"),
    "空回复应提示内容不能为空");
  env.getEl("ch-reply-body").value = "收到，跟进中";
  await env.api.sendChannelReply();
  const post = env.calls.fetch.find((c) => c.url === "/api/channel/general/thread/2/reply");
  assert.ok(post, "应 POST 回复: " + JSON.stringify(env.calls.fetch));
  assert.equal(post.method, "POST", "回复应用 POST");
  assert.deepEqual(JSON.parse(post.body), { body: "收到，跟进中" }, "回复体应只含 body");
  assert.equal(env.getEl("ch-reply-receipt").textContent, "回复已发送", "成功应显示回复已发送");
  assert.equal(env.getEl("ch-reply-body").value, "", "成功后回复框应清空");
  const reReads = env.calls.fetch.filter((c) => c.url === "/api/channel?name=general&thread=2");
  assert.ok(reReads.length >= 2, "回复成功后应重读该串");
});

// 10. 视图切换
test("10 视图切换：切到频道隐藏消息视图并点亮 chip，切回恢复，首次切频道拉取列表", async () => {
  const env = makeEnv();
  env.api.setInboxView("channels");
  assert.equal(env.getEl("inbox-msgs-view").hidden, true, "频道视图下消息视图应隐藏");
  assert.equal(env.getEl("inbox-channels-view").hidden, false, "频道视图应显示");
  assert.equal(env.chips[1].isOn, true, "频道 chip 应点亮");
  assert.equal(env.chips[0].isOn, false, "消息 chip 应熄灭");
  await new Promise((r) => setImmediate(r));
  assert.ok(env.calls.fetch.some((c) => c.url === "/api/channels"),
    "首次切到频道应拉取频道列表");
  env.api.setInboxView("msgs");
  assert.equal(env.getEl("inbox-msgs-view").hidden, false, "切回消息视图应显示");
  assert.equal(env.getEl("inbox-channels-view").hidden, true, "切回消息视图应隐藏频道视图");
  assert.equal(env.chips[0].isOn, true, "消息 chip 应点亮");
});
