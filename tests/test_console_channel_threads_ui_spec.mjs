// #1282 重写 tests/test_console_channel_threads_ui.mjs（B 类，src_asserts 30）。
// 规格（#723 频道串列表）：选频道拉该频道串列表（不带 thread 参数）
// 并按服务端顺序渲染串号/标题/条数（转义）；空频道显示空状态；
// 点串行按串号读整串、同步串号输入框、已打开行高亮且仅一行；
// 服务端未就绪/失败/畸形响应明确提示且手工输入串号仍可用；
// 非法串号（0/负/小数/空）不发请求。原测试钉死 v83 基线 sha256、
// fetch 源码字面量与固定 JST 时间字符串，换基线/接线改名即红。
// 本重写抽现行频道函数 + 桩 DOM/桩 apiFetch 实跑构造数据，期望由
// 构造输入推导，请求按 URL 查询参数语义断言。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html"),
    path.join(HERE, "..", "console-v191.html"),
    path.join(HERE, "console-v191.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}

const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle() { await tick(); await tick(); await tick(); }

function makeEnv() {
  const html = loadHtml();
  const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
  const t0 = html.indexOf("const fmtTimeAbs = ");
  const t1 = html.indexOf("\n", html.indexOf("const jst = "));
  assert.ok(escLine && t0 >= 0 && t1 > t0, "esc/时间函数链应存在");
  const jstLine = html.slice(t0, t1); // fmtTimeAbs/Rel/timeHtml/jst
  const els = new Map();
  const getEl = (id) => {
    if (!els.has(id)) els.set(id, {
      id, innerHTML: "", textContent: "", value: "", hidden: true,
      dataset: {}, style: {}, classList: { toggle() {}, add() {}, remove() {} },
      querySelectorAll(sel) {
        const attr = sel === "[data-ch]" ? "ch"
          : sel === "[data-thread]" ? "thread" : null;
        if (!attr) return [];
        const key = attr + ":" + this.innerHTML;
        if (this._k !== key) {
          this._k = key;
          const re = new RegExp(`data-${attr}="([^"]*)"`, "g");
          this._rows = [...this.innerHTML.matchAll(re)].map((m) => ({
            dataset: { [attr]: m[1] }, onclick: null,
            click() { if (this.onclick) this.onclick({}); },
          }));
        }
        return this._rows;
      },
    });
    return els.get(id);
  };
  // 构造数据：串号/条数/标题均由本测试给定，期望据此推导。
  const threads = [
    { thread: 41, title: "甲串<script>", firstAt: "2026-01-01T00:00:00Z",
      lastAt: "2026-01-01T01:00:00Z", count: 3 },
    { thread: 7, title: "乙串", firstAt: "2026-01-02T00:00:00Z",
      lastAt: "2026-01-02T01:00:00Z", count: 1 },
  ];
  const messages = [
    { id: 41, from: "甲<员>", body: "首条&正文", at: "2026-01-01T00:00:00Z" },
    { id: 42, from: "乙员", body: "回复正文", at: "2026-01-01T01:00:00Z" },
  ];
  const calls = [];
  let mode = "ok"; // ok | error | http500 | malformed | empty
  const apiFetch = async (url) => {
    calls.push(url);
    const u = new URL(url, "http://stub");
    const json = (obj, ok = true, status = 200) =>
      ({ ok, status, json: async () => JSON.parse(JSON.stringify(obj)) });
    if (u.pathname === "/api/channels")
      return json({ channels: [{ name: "chan-a", count: 4 }] });
    if (u.pathname === "/api/channel" && u.searchParams.get("thread"))
      return json({ name: u.searchParams.get("name"),
        thread: Number(u.searchParams.get("thread")), messages });
    if (u.pathname === "/api/channel") {
      if (mode === "error") return json({ error: "bad channel or thread" });
      if (mode === "http500") return json({}, false, 500);
      if (mode === "malformed") return json({ threads: "nope" });
      if (mode === "empty") return json({ name: "chan-a", threads: [] });
      return json({ name: u.searchParams.get("name"), threads });
    }
    throw new Error("unexpected fetch " + url);
  };
  const code = [
    escLine, jstLine,
    "let chChannels = []; let chSelected = ''; let chThreadId = null;",
    "let chThreadData = null; let chSendPending = null;",
    "let chThreads = []; let chThreadsReady = false; let chReplyDraftKey = '';",
    "const staleThreadMark = () => '';",
    "const draftRestoreChannelReply = () => {};",
    "const showErrorState = () => {};",
    ...["setInboxView", "fetchChannels", "renderChannelList", "selectChannel",
      "fetchChannelThreads", "renderChannelThreads", "openThreadById",
      "openThread", "renderThread"].map((n) => extractFn(html, n)),
    "return { setInboxView, selectChannel, openThreadById, openThread,",
    "  renderThread, setThreadData: (d) => { chThreadData = d; } };",
  ].join("\n");
  const api = new Function("$", "document", "apiFetch", code)(
    getEl, { getElementById: getEl, querySelectorAll: () => [] }, apiFetch);
  const parsed = () => calls.map((c) => new URL(c, "http://stub"));
  return { api, getEl, calls, parsed, threads, messages,
    setMode: (m) => { mode = m; } };
}

test("选频道：拉串列表（无 thread 参数）并按序渲染转义后的串", async () => {
  const env = makeEnv();
  env.api.selectChannel("chan-a");
  await settle();
  const listReq = env.parsed().filter((u) => u.pathname === "/api/channel");
  assert.equal(listReq.length, 1);
  assert.equal(listReq[0].searchParams.get("name"), "chan-a");
  assert.equal(listReq[0].searchParams.get("thread"), null,
    "串列表请求不得带 thread 参数");
  const box = env.getEl("ch-threads").innerHTML;
  for (const t of env.threads) {
    assert.ok(box.includes("#" + t.thread), "应列串号 " + t.thread);
    assert.ok(box.includes(t.count + " 条"), "应列条数 " + t.count);
  }
  assert.ok(!box.includes("<script>"), "标题须转义");
  assert.ok(box.includes("&lt;script&gt;"));
  assert.ok(box.indexOf("#41") < box.indexOf("#7"),
    "渲染顺序应与服务端返回顺序一致");
  assert.equal(env.getEl("ch-threads").querySelectorAll("[data-thread]").length, 2);
});

test("空频道：显示空状态且无串行", async () => {
  const env = makeEnv();
  env.setMode("empty");
  env.api.selectChannel("chan-a");
  await settle();
  const box = env.getEl("ch-threads").innerHTML;
  assert.ok(box.length > 0 && !box.includes("data-thread"),
    "空列表应有空状态文案且无串行");
});

test("点串行：按串号读整串、同步输入框、仅该行高亮、消息转义", async () => {
  const env = makeEnv();
  env.api.selectChannel("chan-a");
  await settle();
  const rows = env.getEl("ch-threads").querySelectorAll("[data-thread]");
  rows[0].click();
  await settle();
  const read = env.parsed().filter((u) => u.searchParams.get("thread"));
  assert.equal(read.length, 1);
  assert.equal(read[0].searchParams.get("thread"), "41");
  assert.equal(read[0].searchParams.get("name"), "chan-a");
  assert.equal(env.getEl("ch-thread-id").value, "41");
  const body = env.getEl("ch-thread").innerHTML;
  assert.ok(body.includes("回复正文"));
  assert.ok(!body.includes("甲<员>") && body.includes("&lt;员&gt;"),
    "发送者须转义");
  assert.ok(body.includes("首条&amp;正文"), "正文须转义");
  const box = env.getEl("ch-threads").innerHTML;
  assert.equal((box.match(/is-selected/g) || []).length, 1,
    "已打开串行高亮且仅一行");
});

test("未就绪/500/畸形：明确提示手工输入，手工读串仍可用", async () => {
  for (const mode of ["error", "http500", "malformed"]) {
    const env = makeEnv();
    env.setMode(mode);
    env.api.selectChannel("chan-a");
    await settle();
    const box = env.getEl("ch-threads").innerHTML;
    assert.ok(box.includes("手工"), mode + " 应提示可手工输入串号");
    assert.ok(!box.includes("data-thread"), mode + " 不应渲染串行");
    env.getEl("ch-thread-id").value = "41";
    await env.api.openThread();
    await settle();
    assert.ok(env.getEl("ch-thread").innerHTML.includes("回复正文"),
      mode + " 后手工读串仍应可用");
  }
});

test("非法串号边界：0/负/小数/空不发请求，1 合法", async () => {
  const env = makeEnv();
  env.api.selectChannel("chan-a");
  await settle();
  const before = env.calls.length;
  for (const bad of [0, -1, 1.5, NaN]) {
    env.api.openThreadById(bad);
    await settle();
    assert.equal(env.calls.length, before, `串号 ${bad} 不得发请求`);
    assert.ok(env.getEl("ch-thread-msg").textContent.length > 0,
      "非法串号应有提示");
  }
  env.getEl("ch-thread-id").value = "  ";
  await env.api.openThread();
  assert.equal(env.calls.length, before, "空串号不得发请求");
  env.api.openThreadById(1);
  await settle();
  assert.equal(env.parsed().at(-1).searchParams.get("thread"), "1");
});

test("频道名编码：含空格与 & 不串参数；空串消息显示空状态", async () => {
  const env = makeEnv();
  env.api.selectChannel("a b&thread=99");
  await settle();
  const u = env.parsed().find((x) => x.pathname === "/api/channel");
  assert.equal(u.searchParams.get("name"), "a b&thread=99");
  assert.equal(u.searchParams.get("thread"), null, "频道名不得注入 thread 参数");
  env.api.setThreadData({ name: "chan-a", thread: 5, messages: [] });
  env.api.renderThread();
  assert.ok(env.getEl("ch-thread").innerHTML.length > 0);
  assert.equal(env.getEl("ch-reply-box").hidden, false);
});
