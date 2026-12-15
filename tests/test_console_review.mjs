// tests/test_console_review.mjs - console review 子域合并测试（任务 #1727 v2（#1716 重合并））。
//
// 按 #1680 test consolidation 计划第二批 console 子域：test_console_review.mjs。
// 口径对账：#1680 记 console-review 5 件/97445B（共享区 tests/ 下原文
// bulk/cancelled/dedup/live/owner_decision_ui）；仓库口径 9 件另含
// owner_decision_server（共享区 tests/ 下只有 .b64，解码 11969B）与
// bulk_spec/live_spec/owner_decision_ui_spec 三件 spec 重写（共享区
// 在 task-1372/task-1397 rewritten/，不在 tests/）。v2 按总管验收
// 修正：bulk/dedup 两节改用仓库现行版（bulk 17952B、dedup 19349B，
// 含历史基线 server-v46/v45 缺失时改查现行 server 接线的回落），
// 共享区 tests/ 旧版（17222B/18505B）不再入选；其余七节与 #1716
// 逐字不变。9 件合计 128565B；只出候选、不删原件、不合入。
//
// 合并方式：导入合并一份（node:test/assert/child_process/fs/http/net/
// os/path/url/crypto 与 stub_ports 共用 helper 只导入一次）；每件原文
// 去掉 import 行后整段包入 describe(原文件名) 作用域，测试名、断言行、
// before/after 钩子逐字保留，同名顶层符号（HERE/ROOT/PORT/BASE 等）
// 由 describe 作用域隔离、无需改名。owner_decision_server 为脚本型
// （顶层 await + ok() 11 项），包入单个 async test，ok() 计数与
// PASS 汇总行保留，断言逐字不变。
//
// 检查项对账：合并前 test() 69 项（5 件原文 52 + 3 件 spec 17）+
// 脚本 ok() 11 项 = 80 项，assert.* 调用 447 处；合并后 test() 70 项
// （69 + server 包裹 1 项，内含 ok() 11 项），assert.* 调用同数。
//
// 依赖口径（与原件相同，未改）：spec 件读 ../console/console.html 与
// ../console/server.mjs（或 CONSOLE_HTML/CONSOLE_SERVER 环境变量）；
// 服务端件绑历史交付件 server-review-bulk/dedup/cancelled/live、
// server-owner-decision 与基线 server-v45/v46/v71/v72（或
// SERVER_UNDER_TEST）、fixtures 两件、stub_ports.mjs；UI 件绑
// console-owner-decision.html/console-v47.html 与 headless Chromium。
// 历史夹具不在场时对应节红、其余节照跑，与原件红绿剖面一致，
// 不改断言凑绿；合入时须在仓库布局（夹具齐备）全套复跑。
//
// 分组（编码纪律卡第十二章单体/结合/系统）：单体 = 3 件 spec；
// 结合 = bulk/dedup/cancelled/live/owner_decision_server 服务端接缝；
// 系统 = owner_decision_ui 浏览器页面。
//
// 运行：node --test tests/test_console_review.mjs
import test, { describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  pickPorts, pickPort, pickFreePort,
  listenAsync, listenStubsWithRetry, closeServer,
} from "./stub_ports.mjs";


// =====================================================================
// 单体组（unit）：spec 件抽现行 console/server 逻辑块测规格，不起服务。
// =====================================================================


// ---------------------------------------------------------------------
// 节：test_console_review_bulk_spec.mjs
// #1397 批量评审 UI 规格重写（原 bulk 服务端件的 UI 规格部分）。
// ---------------------------------------------------------------------

describe("test_console_review_bulk_spec.mjs", () => {
// #1397 重写 review_bulk 原测试（B+C 类 12）。
// 规格：批量评审须先勾选；驳回必须有原因；提交
// ids 升序、decision/by/note 透传；成功项清除勾选、
// 失败与未返回项保留勾选并计失败；接口报错保留
// 全部勾选；全选只作用当前页可见项。
// 原测试跑历史 server-review-bulk + server-v46
// 基线 diff；本重写抽现行 console 批量逻辑块测
// 规格，服务端去重/审计/超时/diff 未搬运（明说）。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console.html not found; set CONSOLE_HTML");
}
const html = loadHtml();
const m = html.match(/\/\* -+ 待审区批量操作 #437 -+ \*\/([\s\S]*?)\nfunction reviewItem/);
assert.ok(m, "批量逻辑块应存在");
function makeApi() {
  const els = new Map();
  const el = (id) => {
    if (!els.has(id)) els.set(id, { style: {}, value: "", textContent: "",
      disabled: false, checked: false, focused: false,
      focus() { this.focused = true; } });
    return els.get(id);
  };
  el("reviewer").value = "总管";
  const ctx = { els, el, alerts: [], fetches: [], renders: 0,
    loads: 0, refreshes: 0, pending: [], page: 0, size: 2,
    respond: null };
  const fn = new Function("filteredPending", "reviewPage", "RV_SIZE",
    "$", "renderReview", "alert", "dangerConfirm", "taskConfirmItems",
    "apiFetch", "loadReview", "refresh",
    m[1] + "\nreturn { bulkSelected, bulkVisibleIds, bulkSyncBar,"
    + " bulkSetAll, bulkToggle, bulkSubmit, bulkRejectOpen,"
    + " bulkRejectConfirm };");
  ctx.api = fn(() => ctx.pending, ctx.page, ctx.size, el,
    () => { ctx.renders++; if (ctx.api) ctx.api.bulkSyncBar(); },
    (s) => ctx.alerts.push(String(s)),
    () => true, (ids) => ids.map(String),
    async (url, opt) => { ctx.fetches.push({ url, opt });
      return ctx.respond(url, opt); },
    async () => { ctx.loads++; }, () => { ctx.refreshes++; });
  return ctx;
}
const okRes = (results) => ({ ok: true, json: async () => ({ results }) });

test("勾选/取消与全选只作用可见页，计数同步", () => {
  const c = makeApi();
  c.pending = [{ id: 11 }, { id: 12 }, { id: 13 }];
  assert.deepEqual(c.api.bulkVisibleIds(), [11, 12]);
  c.api.bulkToggle(11, true);
  assert.equal(c.el("rv-bulk-count").textContent, "已选 1 项");
  assert.equal(c.el("rv-select-all").checked, false);
  c.api.bulkSetAll(true);
  assert.deepEqual([...c.api.bulkSelected].sort((a, b) => a - b), [11, 12]);
  assert.equal(c.el("rv-select-all").checked, true);
  c.api.bulkToggle(11, false);
  assert.deepEqual([...c.api.bulkSelected], [12]);
  c.api.bulkSetAll(false);
  assert.equal(c.api.bulkSelected.size, 0);
  assert.equal(c.el("rv-bulk-count").textContent, "");
});

test("未勾选与驳回无原因：不提交", async () => {
  const c = makeApi();
  c.respond = async () => okRes([]);
  assert.equal(await c.api.bulkSubmit("approved", ""), null);
  c.api.bulkToggle(5, true);
  assert.equal(await c.api.bulkSubmit("rejected", "  "), null);
  assert.equal(c.fetches.length, 0);
  assert.ok(c.alerts.some((s) => s.includes("勾选")));
  assert.ok(c.alerts.some((s) => s.includes("原因")));
  assert.deepEqual([...c.api.bulkSelected], [5]);
});

test("批量过审：ids 升序透传，成功清除、失败保留", async () => {
  const c = makeApi();
  c.api.bulkToggle(9, true); c.api.bulkToggle(3, true);
  c.api.bulkToggle(7, true);
  c.respond = async () => okRes([
    { id: 3, ok: true }, { id: 7, ok: false }, { id: 9, ok: true }]);
  const r = await c.api.bulkSubmit("approved", "");
  assert.deepEqual(r, { ok: 2, fail: 1 });
  assert.equal(c.fetches[0].url, "/api/review/bulk");
  assert.deepEqual(JSON.parse(c.fetches[0].opt.body),
    { ids: [3, 7, 9], decision: "approved", by: "总管", note: "" });
  assert.deepEqual([...c.api.bulkSelected], [7]);
  assert.match(c.el("rv-bulk-msg").textContent, /成功 2 · 失败 1/);
  assert.equal(c.loads, 1); assert.equal(c.refreshes, 1);
});

test("未返回结果按失败保留；驳回原因去空白透传", async () => {
  const c = makeApi();
  c.api.bulkToggle(4, true); c.api.bulkToggle(6, true);
  c.el("rv-bulk-note").value = "  质量不达标 ";
  c.respond = async () => okRes([{ id: 4, ok: true }]);
  const r = await c.api.bulkRejectConfirm();
  assert.deepEqual(r, { ok: 1, fail: 1 });
  assert.equal(JSON.parse(c.fetches[0].opt.body).note, "质量不达标");
  assert.equal(JSON.parse(c.fetches[0].opt.body).decision, "rejected");
  assert.deepEqual([...c.api.bulkSelected], [6]);
  assert.equal(c.el("rv-bulk-note-box").style.display, "none");
  assert.equal(c.el("rv-bulk-note").value, "");
});

test("接口报错：保留全部勾选并提示，不刷新", async () => {
  const c = makeApi();
  c.api.bulkToggle(8, true);
  c.respond = async () => ({ ok: false,
    json: async () => ({ error: "ids 为空或超过 50" }) });
  assert.equal(await c.api.bulkSubmit("approved", ""), null);
  assert.deepEqual([...c.api.bulkSelected], [8]);
  assert.ok(c.alerts.some((s) => s.includes("ids 为空")));
  assert.equal(c.loads, 0);
});

test("驳回框：未勾选不开；有勾选按原因有无启停确认", () => {
  const c = makeApi();
  c.api.bulkRejectOpen();
  assert.ok(c.alerts.some((s) => s.includes("勾选")));
  assert.notEqual(c.el("rv-bulk-note-box").style.display, "");
  c.api.bulkToggle(2, true);
  c.el("rv-bulk-note").value = "";
  c.api.bulkRejectOpen();
  assert.equal(c.el("rv-bulk-note-box").style.display, "");
  assert.equal(c.el("rv-bulk-note-ok").disabled, true);
  assert.equal(c.el("rv-bulk-note").focused, true);
  c.el("rv-bulk-note").value = "原因";
  c.api.bulkRejectOpen();
  assert.equal(c.el("rv-bulk-note-ok").disabled, false);
});
});


// ---------------------------------------------------------------------
// 节：test_console_review_live_spec.mjs
// #1372 评审列表纯函数规格重写。
// ---------------------------------------------------------------------

describe("test_console_review_live_spec.mjs", () => {
// #1372 重写 review_live 原测试（B 类 14）。
// 规格（#664/#467/#663）：评审列表按给定数据构建——
// done 任务按完成时间倒序分 pending/owner-decision/
// decided（approved/rejected），cancelled 且
// approved-cancelled 并入 decided 并单计；counts 与
// 各列一致；decided 至多 20 条；未完成任务不进任何
// 列；无评审记录为 pending，记录字段透传、result
// 截断。实时/快照取数不在本件（纯函数规格）。
// 原测试绑历史服务端交付件与整机桩 harness（现行缺省
// 路径无此文件，失败）；本重写抽取现行服务端同名纯
// 函数测规格，整机 HTTP 与实时回落未搬运（明说）。
// 运行：CONSOLE_SERVER=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs，tests/ 下直接可跑。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadServer() {
  const cands = [process.env.CONSOLE_SERVER,
    path.join(HERE, "..", "console", "server.mjs")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console server not found; set CONSOLE_SERVER");
}
const src = loadServer();
function extractFn(name) {
  const re = new RegExp("(async\\s+)?function\\s+" + name + "\\s*\\(");
  const m = src.match(re);
  assert.ok(m, "函数 " + name + " 应存在");
  const start = m.index;
  let paren = src.indexOf("(", start), pd = 0;
  for (; paren < src.length; paren++) {
    if (src[paren] === "(") pd++;
    else if (src[paren] === ")" && --pd === 0) break;
  }
  let i = src.indexOf("{", paren), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error("函数 " + name + " 抽取失败");
}

function makeBuild(reviews) {
  return new Function("readReviews", "wsWalkCached", "taskOutputs",
    extractFn("reviewOf") + "\n" + extractFn("buildReviewFromData")
    + "\nreturn buildReviewFromData;")(
    () => reviews, () => [], () => []);
}
const task = (id, status, updatedAt, over = {}) => ({ id,
  title: "任务" + id, assignee: "worker-02", claimedBy: "worker-02",
  status, updatedAt, result: "ok", ...over });
const T = (h) => `2026-12-14T${String(h).padStart(2, "0")}:00:00Z`;

test("分列与计数：pending/owner-decision/decided 互斥", () => {
  const build = makeBuild({
    2: { status: "approved", by: "chovy", at: T(5) },
    3: { status: "rejected", by: "chovy", at: T(5) },
    4: { status: "owner-decision", by: "chovy", at: T(5) } });
  const r = build({ tasks: [task(1, "done", T(1)), task(2, "done", T(2)),
    task(3, "done", T(3)), task(4, "done", T(4))] });
  assert.deepEqual(r.pending.map(x => x.id), [1]);
  assert.deepEqual(r.ownerDecision.map(x => x.id), [4]);
  assert.deepEqual(r.decided.map(x => x.id), [3, 2]);
  assert.deepEqual(r.counts, { pending: 1, approved: 1, rejected: 1,
    approvedCancelled: 0, ownerDecision: 1 });
});

test("未完成任务不进任何列，空数据给零计数", () => {
  const build = makeBuild({});
  const r = build({ tasks: [task(1, "queued", T(1)),
    task(2, "claimed", T(2)), task(3, "cancelled", T(3))] });
  assert.equal(r.pending.length + r.decided.length
    + r.ownerDecision.length, 0);
  assert.deepEqual(build({}).counts, { pending: 0, approved: 0,
    rejected: 0, approvedCancelled: 0, ownerDecision: 0 });
  assert.deepEqual(build({ tasks: null }).pending, []);
});

test("cancelled 过审并入 decided 单计，不进 approved", () => {
  const build = makeBuild({
    5: { status: "approved-cancelled", by: "chovy", at: T(6) },
    6: { status: "approved", by: "chovy", at: T(6) } });
  const r = build({ tasks: [task(5, "cancelled", T(5)),
    task(6, "done", T(4))] });
  assert.deepEqual(r.decided.map(x => x.id), [5, 6]);
  assert.equal(r.counts.approvedCancelled, 1);
  assert.equal(r.counts.approved, 1);
});

test("倒序与 decided 上限 20", () => {
  const reviews = {}, tasks = [];
  for (let i = 1; i <= 25; i++) {
    reviews[i] = { status: "approved", by: "chovy", at: T(1) };
    tasks.push(task(i, "done",
      new Date(Date.parse(T(0)) + i * 60000).toISOString()));
  }
  const r = makeBuild(reviews)({ tasks });
  assert.equal(r.decided.length, 20);
  assert.equal(r.decided[0].id, 25, "最新在前");
  assert.equal(r.counts.approved, 25, "计数不受截断影响");
});

test("条目字段：无记录 pending 空字段，result 截断", () => {
  const build = makeBuild({});
  const r = build({ tasks: [task(1, "done", T(1),
    { result: "x".repeat(500), claimedBy: null })] });
  const item = r.pending[0];
  assert.equal(item.status, "pending");
  assert.equal(item.by, null);
  assert.equal(item.claimedBy, null);
  assert.equal(item.result.length, 300);
  assert.equal(item.completedAt, T(1));
});
});


// ---------------------------------------------------------------------
// 节：test_console_review_owner_decision_ui_spec.mjs
// #1397 待主人决定 UI 规格重写。
// ---------------------------------------------------------------------

describe("test_console_review_owner_decision_ui_spec.mjs", () => {
// #1397 重写 review_owner_decision_ui 原测试
// （B+C 类 12）。规格：待主人决定列字段兼容
// ownerDecision / 'owner-decision'，缺失为空；
// 标记须填原因（空不提交、框不关）；确认后 POST
// /api/review/owner-decision {ids:[id],by,note 去
// 空白} 并刷新两列；行含原因（转义）与过审/驳回
// 决定按钮；计数文案待审与待主人决定分开计。
// 原测试跑历史 console-owner-decision.html 与
// v47 基线高度对比；本重写抽现行 console 逻辑块
// 测规格，CDP/高度/基线对比未搬运（明说）。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html。）
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console.html not found; set CONSOLE_HTML");
}
const html = loadHtml();
const m = html.match(/\/\* -+ 待审区待主人决定标记 #468 -+ \*\/([\s\S]*?)\n\/\* -+ 待审区待放行/);
const mCounts = html.match(/function reviewCountsText\(\)\{[\s\S]*?\n\}/);
assert.ok(m && mCounts, "待主人决定逻辑块应存在");
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;")
  .replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");
function makeApi() {
  const els = new Map();
  const el = (id) => {
    if (!els.has(id)) els.set(id, { style: {}, value: "", textContent: "",
      disabled: false, focused: false, focus() { this.focused = true; } });
    return els.get(id);
  };
  el("reviewer").value = "总管";
  const ctx = { els, el, alerts: [], fetches: [], loads: 0,
    refreshes: 0, reviewData: null, gateData: null, respond: null };
  const fn = new Function("reviewData", "gateData", "$", "alert",
    "dangerConfirm", "taskTitleById", "apiFetch", "loadReview",
    "refresh", "esc", "jst",
    m[1] + "\n" + mCounts[0]
    + "\nreturn { ownerDecisionList, markOwnerDecisionOpen,"
    + " markOwnerDecisionConfirm, ownerDecisionItem,"
    + " reviewCountsText, setReviewData: (v) => { reviewData = v; },"
    + " setGateData: (v) => { gateData = v; } };");
  ctx.api = fn(null, null, el, (s) => ctx.alerts.push(String(s)),
    () => true, (id) => "任务" + id,
    async (url, opt) => { ctx.fetches.push({ url, opt });
      return ctx.respond(url, opt); },
    async () => { ctx.loads++; }, () => { ctx.refreshes++; },
    esc, (t) => "JST(" + t + ")");
  return ctx;
}

test("字段兼容：camel、dash、缺失与无数据", () => {
  const c = makeApi();
  assert.deepEqual(c.api.ownerDecisionList(), []);
  c.api.setReviewData({ ownerDecision: [{ id: 1 }] });
  assert.deepEqual(c.api.ownerDecisionList().map((t) => t.id), [1]);
  c.api.setReviewData({ "owner-decision": [{ id: 2 }, { id: 3 }] });
  assert.deepEqual(c.api.ownerDecisionList().map((t) => t.id), [2, 3]);
  c.api.setReviewData({ pending: [] });
  assert.deepEqual(c.api.ownerDecisionList(), []);
});

test("打开原因框：清空、确认禁用、显示并聚焦", () => {
  const c = makeApi();
  c.el("rv-od-note").value = "旧原因";
  c.api.markOwnerDecisionOpen(101);
  assert.equal(c.el("rv-od-note").value, "");
  assert.equal(c.el("rv-od-note-ok").disabled, true);
  assert.equal(c.el("rv-od-note-box").style.display, "");
  assert.equal(c.el("rv-od-note").focused, true);
});

test("空原因确认：不提交、提示、框保持打开", async () => {
  const c = makeApi();
  c.respond = async () => ({ ok: true, json: async () => ({}) });
  c.api.markOwnerDecisionOpen(101);
  c.el("rv-od-note").value = "   ";
  await c.api.markOwnerDecisionConfirm();
  assert.equal(c.fetches.length, 0);
  assert.ok(c.alerts.some((s) => s.includes("原因")));
  assert.notEqual(c.el("rv-od-note-box").style.display, "none");
  assert.equal(c.loads, 0);
});

test("填原因确认：POST 透传去空白、关框并刷新", async () => {
  const c = makeApi();
  c.respond = async () => ({ ok: true, json: async () => ({ ok: true }) });
  c.api.markOwnerDecisionOpen(102);
  c.el("rv-od-note").value = " 等主人拍板 ";
  await c.api.markOwnerDecisionConfirm();
  assert.equal(c.fetches.length, 1);
  assert.equal(c.fetches[0].url, "/api/review/owner-decision");
  assert.deepEqual(JSON.parse(c.fetches[0].opt.body),
    { ids: [102], by: "总管", note: "等主人拍板" });
  assert.equal(c.el("rv-od-note-box").style.display, "none");
  assert.equal(c.el("rv-od-note").value, "");
  assert.equal(c.loads, 1); assert.equal(c.refreshes, 1);
});

test("行渲染：原因转义、决定按钮、无再标记按钮", () => {
  const c = makeApi();
  const h = c.api.ownerDecisionItem({ id: 100, title: "<b>OD</b>",
    claimedBy: "worker-01", ownerDecisionNote: "等<主人>确认",
    ownerDecidedAt: "2026-12-03T21:00:00Z", result: "说明&x" });
  assert.match(h, /#100 &lt;b&gt;OD&lt;\/b&gt;/);
  assert.match(h, /待主人决定/);
  assert.match(h, /原因：等&lt;主人&gt;确认/);
  assert.match(h, /data-decide="approved" data-id="100"/);
  assert.match(h, /data-decide="rejected" data-id="100"/);
  assert.ok(!h.includes("data-owner-decide"));
  const bare = c.api.ownerDecisionItem({ id: 7, title: "t",
    assignee: "worker-02", note: "备用原因", at: "T" });
  assert.match(bare, /原因：备用原因/);
  assert.match(bare, /worker-02/);
});

test("计数分开：待审不含待主人决定，待放行单列", () => {
  const c = makeApi();
  c.api.setReviewData({ counts: { pending: 3, approved: 5, rejected: 1 },
    ownerDecision: [{ id: 100 }] });
  assert.equal(c.api.reviewCountsText(),
    "待审 3 · 待放行 0 · 待主人决定 1 · 已过审 5 · 已驳回 1");
  c.api.setGateData({ counts: { pending: 2 } });
  c.api.setReviewData({ counts: { pending: 0, approved: 0, rejected: 0 },
    "owner-decision": [] });
  assert.equal(c.api.reviewCountsText(),
    "待审 0 · 待放行 2 · 待主人决定 0 · 已过审 0 · 已驳回 0");
});
});


// =====================================================================
// 结合组（integration）：假中转/假 fleet-ws + 真实服务端子进程 HTTP 接缝。
// =====================================================================


// ---------------------------------------------------------------------
// 节：test_console_review_bulk.mjs
// #436 批量评审服务端（仓库现行版，含 server-v46 基线缺失回落 #1030；节名按仓库原名 test_console_review_bulk.mjs）。
// ---------------------------------------------------------------------

describe("test_console_review_bulk.mjs", () => {
// test_console_review_bulk.mjs — 批量评审服务端（任务 #436）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-review-bulk.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假中转维护任务留言
// 状态，可模拟写回超时（先落留言、12 秒后才回包，服务端 busCall 10 秒
// 到时断开）、指定任务写回失败未落地。
// 覆盖：批量过审两件各 1 条留言、连续批量两次不重复（含同一批内重复
// 任务号）、驳回带原因、空 ids 回 400、超 50 回 400、decision 非法回
// 400、驳回无原因回 400、单项失败不中断其余、写回失败单项记 error、
// 每项审计加一条 review.bulk 汇总、单条 /api/review 回归、批量写回
// 超时读回确认、diff 范围只动批量相关处。
// 运行：node --test tests/test_console_review_bulk.mjs
// （与 server-review-bulk.mjs、server-v46.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();

// 假中转任务状态：id -> { id, status, comments: [{by, body, at}] }
const fakeTasks = new Map();
function resetFake(ids) {
  fakeTasks.clear();
  for (const id of ids) fakeTasks.set(id, { id, status: "done", comments: [] });
}
let commentMode = "ok"; // ok | timeout
let failCommentIds = new Set();
let listFail = false;
const busCalls = [];
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const reply = (obj) => {
      try {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result: obj }));
      } catch {}
    };
    if (name === "bus_list_tasks") {
      if (listFail) return reply({ isError: true, content: [{ text: "list failed" }] });
      return reply({ content: [{ text: JSON.stringify(
        { tasks: [...fakeTasks.values()] }) }] });
    }
    if (name === "bus_comment_task") {
      if (failCommentIds.has(Number(args.id))) {
        return reply({ isError: true, content: [{ text: "comment failed" }] });
      }
      const t = fakeTasks.get(Number(args.id));
      if (t) t.comments.push({ by: args.agent, body: args.body, at: NOW });
      if (commentMode === "timeout") {
        // 留言已落地，响应 12 秒后才回：服务端 busCall 10 秒超时先断开。
        res.on("error", () => {});
        setTimeout(() => reply({ content: [{ text: JSON.stringify({ ok: true }) }] }), 12000);
        return;
      }
      return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
    }
    return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-436-review-bulk-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const auditFile = path.join(tmp, "audit.json");
const fixture = JSON.parse(fs.readFileSync(
  path.join(HERE, "fixtures", "review-bulk-tasks.json"), "utf8"));

function makeData() {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: fixture.tasks,
    messages: [], events: [], files: {},
  };
}
function writeData() { fs.writeFileSync(dataFile, JSON.stringify(makeData())); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
function readAudit() {
  try { return JSON.parse(fs.readFileSync(auditFile, "utf8")); } catch { return []; }
}
function resetReviews() { fs.writeFileSync(reviewsFile, "{}"); }
function resetAudit() { fs.writeFileSync(auditFile, "[]"); }
function commentCalls() { return busCalls.filter((c) => c.name === "bus_comment_task"); }
function verdictCount(id, line) {
  const t = fakeTasks.get(id);
  if (!t) return 0;
  return t.comments.filter((c) => String(c.body || "").split("\n")[0].trim().startsWith(line)).length;
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function bulk(ids, decision, extra = {}) {
  return req("POST", "/api/review/bulk", { ids, decision, by: "总管", ...extra });
}
async function review(id, decision, extra = {}) {
  return req("POST", "/api/review", { id, decision, by: "总管", ...extra });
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
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  writeData();
  resetReviews();
  resetAudit();
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-review-bulk.mjs");
  fs.copyFileSync(path.join(ROOT, "server-review-bulk.mjs"), serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function resetAll(ids) {
  resetFake(ids);
  resetReviews();
  resetAudit();
  commentMode = "ok";
  failCommentIds = new Set();
  listFail = false;
}

test("1 批量过审两件：200，每项 ok 且 deduped=false，中转各 1 条留言，本地 2 条", async () => {
  resetAll([423, 424]);
  const before = commentCalls().length;
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 2);
  assert.deepEqual(r.json.results.map((x) => x.id), [423, 424]);
  assert.ok(r.json.results.every((x) => x.ok === true && x.deduped === false), JSON.stringify(r.json.results));
  assert.equal(commentCalls().length, before + 2);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 2);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["424"].status, "approved");
});

test("2 连续批量两次不重复：第二次每项 deduped=true，中转仍各 1 条；同一批内重复任务号也不写第二条", async () => {
  resetAll([423, 424]);
  const r1 = await bulk([423, 424], "approved");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const before = commentCalls().length;
  const r2 = await bulk([423, 424], "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.ok(r2.json.results.every((x) => x.ok === true && x.deduped === true), JSON.stringify(r2.json.results));
  assert.equal(commentCalls().length, before, "第二次批量不得再写回");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 2);
  const r3 = await bulk([423, 423], "approved");
  assert.equal(r3.status, 200, JSON.stringify(r3.json));
  assert.ok(r3.json.results.every((x) => x.ok === true && x.deduped === true), JSON.stringify(r3.json.results));
  assert.equal(commentCalls().length, before, "同一批内重复任务号不得写第二条");
  assert.equal(verdictCount(423, "评审：过审"), 1);
});

test("3 驳回带原因：每项写驳回留言，本地记 rejected 与原因", async () => {
  resetAll([425]);
  const r = await bulk([425], "rejected", { note: "质量不达标" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[0].deduped, false);
  assert.equal(verdictCount(425, "评审：驳回"), 1);
  assert.equal(readReviews()["425"].status, "rejected");
  assert.equal(readReviews()["425"].note, "质量不达标");
  const body = fakeTasks.get(425).comments[0].body;
  assert.ok(body.includes("原因：质量不达标"), body);
});

test("4 空 ids 回 400，不写回、不写本地、不记审计", async () => {
  resetAll([423]);
  const before = commentCalls().length;
  const r = await bulk([], "approved");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(Object.keys(readReviews()).length, 0);
  assert.equal(readAudit().filter((a) => a.action === "review.bulk").length, 0);
});

test("5 超 50 个回 400，不写回、不写本地", async () => {
  resetAll([423]);
  const ids = Array.from({ length: 51 }, (_, i) => 423 + (i % 8));
  const before = commentCalls().length;
  const r = await bulk(ids, "approved");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(Object.keys(readReviews()).length, 0);
});

test("6 decision 非法回 400，不写回", async () => {
  resetAll([423]);
  const before = commentCalls().length;
  const r = await bulk([423], "maybe");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(readReviews()["423"], undefined);
});

test("7 驳回无原因回 400，不写回、不写本地", async () => {
  resetAll([425]);
  const before = commentCalls().length;
  const r = await bulk([425], "rejected", { note: "  " });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(readReviews()["425"], undefined);
});

test("8 单项失败不中断其余：不存在的任务记 error，其余照常成功", async () => {
  resetAll([423]);
  const r = await bulk([999, 423], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 2);
  assert.equal(r.json.results[0].id, 999);
  assert.equal(r.json.results[0].ok, false);
  assert.equal(r.json.results[0].error, "task not done");
  assert.equal(r.json.results[1].ok, true);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["999"], undefined);
});

test("9 写回失败单项记 error 不中断其余：失败项不写本地，成功项照常", async () => {
  resetAll([423, 424]);
  failCommentIds = new Set([424]);
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[1].ok, false);
  assert.equal(r.json.results[1].deduped, false);
  assert.equal(r.json.results[1].error, "review write-back failed");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 0);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["424"], undefined);
  failCommentIds = new Set();
});

test("10 审计：每项写 review.approved，另记一条 review.bulk 汇总", async () => {
  resetAll([423, 424]);
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const audit = readAudit();
  assert.equal(audit.filter((a) => a.action === "review.approved").length, 2);
  const bulks = audit.filter((a) => a.action === "review.bulk");
  assert.equal(bulks.length, 1);
  assert.equal(bulks[0].target, "review:bulk");
  assert.ok(bulks[0].detail.includes("共 2 项"), bulks[0].detail);
  assert.ok(bulks[0].detail.includes("成功 2"), bulks[0].detail);
  const r2 = await bulk([999], "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  const bulks2 = readAudit().filter((a) => a.action === "review.bulk");
  assert.equal(bulks2.length, 2, "失败项在内的批量也应记汇总");
  assert.ok(bulks2[1].detail.includes("失败 1"), bulks2[1].detail);
});

test("11 单条回归：POST /api/review 仍回 200、响应与旧格式一致（无 ok 字段）", async () => {
  resetAll([426]);
  const r = await review(426, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.id, 426);
  assert.equal(r.json.status, "approved");
  assert.equal(r.json.deduped, false);
  assert.equal("ok" in r.json, false, "单条响应不应多出 ok 字段");
  assert.equal(verdictCount(426, "评审：过审"), 1);
  const r2 = await review(999, "approved");
  assert.equal(r2.status, 400, JSON.stringify(r2.json));
  const r3 = await review(426, "rejected", { note: "" });
  assert.equal(r3.status, 400, JSON.stringify(r3.json));
});

test("12 批量写回超时读回确认：留言已落地、响应 12 秒后才回，批量仍回 200 且 deduped=true", async () => {
  resetAll([424]);
  commentMode = "timeout";
  const t0 = Date.now();
  const r = await bulk([424], "approved");
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 9000, `超时路径应等满 10 秒 busCall 超时，实际 ${elapsed}ms`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[0].deduped, true);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  commentMode = "ok";
});

test("13 diff 只动批量相关处：去掉新增 helper、还原单条 handler 后与基线逐字节一致", () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, "server-review-bulk.mjs"), "utf8");
  // #1030：v46 基线已删，逐字节还原无从比起；基线缺失时改查现行
  // server 接线：#436 applyReview 与批量 handler 仍在。
  if (!fs.existsSync(path.join(ROOT, "server-v46.mjs"))) {
    const cur = [path.join(ROOT, "console", "server.mjs"),
      path.join(ROOT, "server.mjs")].find(p => fs.existsSync(p));
    assert.ok(cur, "现行 server.mjs 未找到");
    const curSrc = fs.readFileSync(cur, "utf8");
    for (const marker of ["async function applyReview(",
      '"/api/review/bulk"', '"/api/review"']) {
      assert.ok(curSrc.includes(marker), `现行 server 缺 #436 接线：${marker}`);
      assert.ok(serverSrc.includes(marker), `改后快照缺：${marker}`);
    }
    return;
  }
  const base = fs.readFileSync(path.join(ROOT, "server-v46.mjs"), "utf8");
  let reverted = serverSrc;
  // 去掉 #436 新增的 helper 块（注释 + 常量 + applyReview）。
  const hStart = reverted.indexOf("\n// 任务 #436：批量评审服务端");
  assert.ok(hStart >= 0, "helper 块未找到");
  const fnStart = reverted.indexOf("async function applyReview(id, decision, by, note) {", hStart);
  assert.ok(fnStart > hStart, "applyReview 未找到");
  const fnEnd = reverted.indexOf("\n}\n", fnStart);
  assert.ok(fnEnd > fnStart, "applyReview 结尾未找到");
  reverted = reverted.slice(0, hStart) + reverted.slice(fnEnd + 3);
  // 还原单条 handler：基线中从 const d = readData() 到 GET /api/review 之前
  // 的整段（旧单条后半段），替换改后文件中从 #436 注释到 GET handler 之前
  // 的整段（新单条后半段 + 整个批量 handler）。
  const postStart = base.indexOf('if (url.pathname === "/api/review" && req.method === "POST")');
  const oldMidStart = base.indexOf("      const d = readData();", postStart);
  const getStart = base.indexOf('  if (url.pathname === "/api/review") {', postStart);
  assert.ok(oldMidStart > 0 && getStart > oldMidStart, "基线 handler 边界未找到");
  const oldMiddle = base.slice(oldMidStart, getStart);
  const newStart = reverted.indexOf("      // 任务 #436：单条评审走共用流程 applyReview");
  const newEnd = reverted.indexOf('  if (url.pathname === "/api/review") {', newStart);
  assert.ok(newStart >= 0 && newEnd > newStart, "改后 handler 边界未找到");
  reverted = reverted.slice(0, newStart) + oldMiddle + reverted.slice(newEnd);
  assert.equal(reverted, base, "还原后与基线不一致：改动超出批量评审范围");
});
});


// ---------------------------------------------------------------------
// 节：test_console_review_dedup.mjs
// #433 评审写回去重（仓库现行版，含 server-v45 基线缺失回落 #1037；节名按仓库原名 test_console_review_dedup.mjs）。
// ---------------------------------------------------------------------

describe("test_console_review_dedup.mjs", () => {
// test_console_review_dedup.mjs — 评审写回 502 后重试去重（任务 #433）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-review-dedup.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假中转维护任务留言
// 状态，可模拟写回超时（先落留言、12 秒后才回包，服务端 busCall 10 秒
// 到时断开）、写回 500 但留言已落地、写回失败未落地、读回失败。
// 覆盖：正常评审、连续评审两次、超时读回确认、500 后读回确认、失败未
// 落地仍 502、驳回去重与不同 verdict、旧格式一行留言、非评审留言不跳过、
// 校验 400、读回失败时的 fail-open / 不误判、事故夹具、diff 范围。
// 运行：node --test tests/test_console_review_dedup.mjs
// （与 server-review-dedup.mjs、server-v45.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();

// 假中转任务状态：id -> { id, status, comments: [{by, body, at}] }
const fakeTasks = new Map();
function resetFake(ids) {
  fakeTasks.clear();
  for (const id of ids) fakeTasks.set(id, { id, status: "done", comments: [] });
}
let commentMode = "ok"; // ok | timeout | errorAfterCommit | failNoCommit
let listFail = false;
const busCalls = [];
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const reply = (obj) => {
      try {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result: obj }));
      } catch {}
    };
    if (name === "bus_list_tasks") {
      if (listFail) return reply({ isError: true, content: [{ text: "list failed" }] });
      return reply({ content: [{ text: JSON.stringify(
        { tasks: [...fakeTasks.values()] }) }] });
    }
    if (name === "bus_comment_task") {
      const t = fakeTasks.get(Number(args.id));
      if (commentMode === "failNoCommit") {
        return reply({ isError: true, content: [{ text: "comment failed" }] });
      }
      if (t) t.comments.push({ by: args.agent, body: args.body, at: NOW });
      if (commentMode === "errorAfterCommit") {
        try { res.writeHead(500, { "Content-Type": "application/json" }); res.end("{}"); }
        catch {}
        return;
      }
      if (commentMode === "timeout") {
        // 留言已落地，响应 12 秒后才回：服务端 busCall 10 秒超时先断开。
        res.on("error", () => {});
        setTimeout(() => reply({ content: [{ text: JSON.stringify({ ok: true }) }] }), 12000);
        return;
      }
      return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
    }
    return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-433-review-dedup-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");

function makeData() {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: [423, 424, 425, 426, 427, 428, 429, 430].map((id) => ({
      id, title: `#${id}`, status: "done", assignee: "worker-01", comments: [],
    })),
    messages: [], events: [], files: {},
  };
}
function writeData() { fs.writeFileSync(dataFile, JSON.stringify(makeData())); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
function resetReviews() { fs.writeFileSync(reviewsFile, "{}"); }
function commentCalls() { return busCalls.filter((c) => c.name === "bus_comment_task"); }
function verdictCount(id, line) {
  const t = fakeTasks.get(id);
  if (!t) return 0;
  return t.comments.filter((c) => String(c.body || "").split("\n")[0].trim().startsWith(line)).length;
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function review(id, decision, extra = {}) {
  return req("POST", "/api/review", { id, decision, by: "总管", ...extra });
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
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  writeData();
  resetReviews();
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-review-dedup.mjs");
  fs.copyFileSync(path.join(ROOT, "server-review-dedup.mjs"), serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// 从改后 server 文件里抽出 hasReviewVerdict 纯函数实跑（与 test_423.mjs 同法）。
function extractHasReviewVerdict(src) {
  const start = src.indexOf("function hasReviewVerdict(task, verdictLine) {");
  if (start < 0) throw new Error("hasReviewVerdict not found");
  let depth = 0, i = src.indexOf("{", start);
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) break; }
  }
  const fnSrc = src.slice(start, i + 1);
  return new Function(fnSrc + "; return hasReviewVerdict;")();
}
const serverSrc = fs.readFileSync(path.join(ROOT, "server-review-dedup.mjs"), "utf8");
const hasReviewVerdict = extractHasReviewVerdict(serverSrc);

test("1 纯函数：相同 verdict 首行命中，不同 verdict 与非评审留言不命中，旧一行格式也命中", () => {
  const t = { comments: [
    { body: "评审：过审\n总管 2026-12-03T01:00:00.000Z" },
    { body: "辛苦了" },
  ] };
  assert.equal(hasReviewVerdict(t, "评审：过审"), true);
  assert.equal(hasReviewVerdict(t, "评审：驳回"), false);
  assert.equal(hasReviewVerdict({ comments: [{ body: "评审：过审（总管，2026-12-01）。" }] }, "评审：过审"), true);
  assert.equal(hasReviewVerdict({ comments: [] }, "评审：过审"), false);
  assert.equal(hasReviewVerdict(null, "评审：过审"), false);
  assert.equal(hasReviewVerdict({ comments: [{ body: null }] }, "评审：过审"), false);
});

test("2 正常过审：200 且 deduped=false，中转 1 条留言，本地 reviews.json 1 条", async () => {
  resetFake([423]); resetReviews(); commentMode = "ok"; listFail = false;
  const before = commentCalls().length;
  const r = await review(423, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, false);
  assert.equal(commentCalls().length, before + 1);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  assert.equal(readReviews()["423"].status, "approved");
});

test("3 验收：同一任务连续评审两次，中转只有 1 条 verdict 留言，本地仍只记 1 条", async () => {
  resetFake([423]); resetReviews(); commentMode = "ok"; listFail = false;
  const before423 = commentCalls().filter((c) => c.args.id === 423).length;
  const r1 = await review(423, "approved");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const r2 = await review(423, "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.deduped, true, "第二次应命中写前检查、跳过写回");
  assert.equal(commentCalls().filter((c) => c.args.id === 423).length, before423 + 1, "两次评审只写回一次");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
});

test("4 验收：写回超时模拟——首试留言已落地、响应 12 秒后才回，请求应回 200 而非 502；再评审一次仍只有 1 条留言", async () => {
  resetFake([424]); resetReviews(); commentMode = "timeout"; listFail = false;
  const t0 = Date.now();
  const r1 = await review(424, "approved");
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 9000, `超时路径应等满 10 秒 busCall 超时，实际 ${elapsed}ms`);
  assert.equal(r1.status, 200, "读回确认留言已落地，应回 200 而非 502：" + JSON.stringify(r1.json));
  assert.equal(r1.json.deduped, true);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  commentMode = "ok";
  const r2 = await review(424, "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(verdictCount(424, "评审：过审"), 1, "超时后的重试不得再写第二条");
  assert.equal(Object.keys(readReviews()).length, 1);
});

test("5 写回回 500 但留言已落地：读回确认后回 200，中转只有 1 条留言", async () => {
  resetFake([425]); resetReviews(); commentMode = "errorAfterCommit"; listFail = false;
  const r = await review(425, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, true);
  assert.equal(verdictCount(425, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  commentMode = "ok";
});

test("6 写回失败且留言未落地：仍回 502，不写本地，本地无记录", async () => {
  resetFake([426]); resetReviews(); commentMode = "failNoCommit"; listFail = false;
  const r = await review(426, "approved");
  assert.equal(r.status, 502, JSON.stringify(r.json));
  assert.equal(r.json.error, "review write-back failed");
  assert.equal(verdictCount(426, "评审：过审"), 0);
  assert.equal(readReviews()["426"], undefined);
  commentMode = "ok";
});

test("7 驳回去重：驳回两次只有 1 条驳回留言；改判过审是不同 verdict，才写第二条；本地仍只记 1 条", async () => {
  resetFake([427]); resetReviews(); commentMode = "ok"; listFail = false;
  const r1 = await review(427, "rejected", { note: "质量不达标" });
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const r2 = await review(427, "rejected", { note: "质量不达标" });
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.deduped, true);
  assert.equal(verdictCount(427, "评审：驳回"), 1);
  const r3 = await review(427, "approved");
  assert.equal(r3.status, 200, JSON.stringify(r3.json));
  assert.equal(r3.json.deduped, false, "不同 verdict 不应跳过");
  assert.equal(verdictCount(427, "评审：驳回"), 1);
  assert.equal(verdictCount(427, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  assert.equal(readReviews()["427"].status, "approved");
  assert.equal(readReviews()["427"].history.length, 2, "三次写入各归档一次前态，仍只一条记录");
});

test("8 预存旧格式一行留言：写前检查命中，0 次新写回，仍回 200 且写本地", async () => {
  resetFake([428]); resetReviews(); commentMode = "ok"; listFail = false;
  fakeTasks.get(428).comments.push(
    { by: "console", body: "评审：过审（总管，2026-12-01）。", at: NOW });
  const before = commentCalls().length;
  const r = await review(428, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, true);
  assert.equal(commentCalls().length, before, "已有相同 verdict 不得再写回");
  assert.equal(verdictCount(428, "评审：过审"), 1);
  assert.equal(readReviews()["428"].status, "approved");
});

test("9 非评审留言不触发跳过：正常写回，留言总数 2 条", async () => {
  resetFake([429]); resetReviews(); commentMode = "ok"; listFail = false;
  fakeTasks.get(429).comments.push({ by: "chovy", body: "辛苦了", at: NOW });
  const r = await review(429, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, false);
  assert.equal(verdictCount(429, "评审：过审"), 1);
  assert.equal(fakeTasks.get(429).comments.length, 2);
});

test("10 校验：任务未完成回 400 不写回；驳回无原因回 400 不写回", async () => {
  resetFake([430]); resetReviews(); commentMode = "ok"; listFail = false;
  const before = commentCalls().length;
  const r1 = await review(999, "approved");
  assert.equal(r1.status, 400, JSON.stringify(r1.json));
  const r2 = await review(430, "rejected", { note: "" });
  assert.equal(r2.status, 400, JSON.stringify(r2.json));
  assert.equal(commentCalls().length, before, "校验失败不得调写回");
  assert.equal(readReviews()["430"], undefined);
});

test("11 读回失败时：写回成功仍放行回 200（写前检查 fail-open）；写回失败则仍回 502，不误判成功", async () => {
  resetFake([423]); resetReviews(); commentMode = "ok"; listFail = true;
  const r1 = await review(423, "approved");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  assert.equal(verdictCount(423, "评审：过审"), 1);
  resetFake([424]); resetReviews(); commentMode = "failNoCommit"; listFail = true;
  const r2 = await review(424, "approved");
  assert.equal(r2.status, 502, JSON.stringify(r2.json));
  assert.equal(readReviews()["424"], undefined);
  commentMode = "ok"; listFail = false;
});

test("12 事故夹具：#423 原样有两条相同首行「评审：过审」留言，去重判定识别为已有 verdict", () => {
  const fixture = JSON.parse(fs.readFileSync(
    path.join(HERE, "fixtures", "task-423-duplicate-comments.json"), "utf8"));
  const task = fixture.task;
  assert.equal(task.id, 423);
  const lines = task.comments.map((c) => c.body.split("\n")[0]);
  assert.deepEqual(lines, ["评审：过审", "评审：过审"]);
  assert.equal(hasReviewVerdict(task, "评审：过审"), true);
  assert.equal(hasReviewVerdict(task, "评审：驳回"), false);
});

test("13 diff 只动评审写回：还原新增 helpers 与 handler 新段后，改后文件与基线逐字节一致", () => {
  // #1037：v45 基线已删，逐字节还原无从比起；基线缺失时改查现行
  // server 接线：#433 去重 helpers 与 finishReview 落定仍在，且改后
  // 快照同样带这些标记。基线在时仍走原逐字节还原判定。
  if (!fs.existsSync(path.join(ROOT, "server-v45.mjs"))) {
    const cur = [path.join(ROOT, "console", "server.mjs"),
      path.join(ROOT, "server.mjs")].find((p) => fs.existsSync(p));
    assert.ok(cur, "现行 server.mjs 未找到");
    const curSrc = fs.readFileSync(cur, "utf8");
    for (const marker of ["function hasReviewVerdict(",
      "async function fetchTaskForReview(", "finishReview"]) {
      assert.ok(curSrc.includes(marker), `现行 server 缺 #433 接线：${marker}`);
      assert.ok(serverSrc.includes(marker), `改后快照缺：${marker}`);
    }
    return;
  }
  const base = fs.readFileSync(path.join(ROOT, "server-v45.mjs"), "utf8");
  let reverted = serverSrc;
  const hStart = reverted.indexOf("\n// 任务 #433：评审写回去重");
  assert.ok(hStart >= 0, "helpers 块未找到");
  const fnStart = reverted.indexOf("async function fetchTaskForReview(id) {", hStart);
  const fnEnd = reverted.indexOf("\n}\n", fnStart);
  assert.ok(fnEnd > fnStart, "fetchTaskForReview 结尾未找到");
  reverted = reverted.slice(0, hStart) + reverted.slice(fnEnd + 3);
  const oldHandler = `      // 先把 verdict 写回中转任务记录，再写本地 reviews.json；写回失败则
      // 整个请求返回 502 且不写本地，避免两处不一致。
      const at = new Date().toISOString();
      const verdictLine = decision === "approved" ? "评审：过审" : "评审：驳回";
      let comment = \`\${verdictLine}\\n\${by} \${at}\`;
      if (decision === "rejected") comment += \`\\n原因：\${note}\`;
      try {
        await busCall("bus_comment_task", { agent: CONSOLE_AGENT, id, body: comment });
      } catch (e) {
        console.error("review write-back failed:", e.message);
        res.writeHead(502); return res.end(JSON.stringify({ error: "review write-back failed" }));
      }
      const reviews = readReviews();
      const prev = reviews[String(id)];
      const rec = { status: decision, by, at, note,
        history: prev ? [...(prev.history || []), { status: prev.status, by: prev.by, at: prev.at, note: prev.note || "" }] : [] };
      reviews[String(id)] = rec;
      writeReviews(reviews);
      appendAudit(decision === "approved" ? "review.approved" : "review.rejected",
        \`task:\${id}\`, decision === "approved" ? "评审过审" : \`评审驳回：\${note}\`, by);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id, ...rec }));
`;
  const newStart = reverted.indexOf("      // 先把 verdict 写回中转任务记录，再写本地 reviews.json。");
  assert.ok(newStart >= 0, "新 handler 未找到");
  const newEndMarker = "      finishReview(false);\n";
  const newEnd = reverted.indexOf(newEndMarker, newStart);
  assert.ok(newEnd >= 0, "finishReview(false) 未找到");
  reverted = reverted.slice(0, newStart) + oldHandler
    + reverted.slice(newEnd + newEndMarker.length);
  assert.equal(reverted, base, "还原后与基线不一致：改动超出评审写回范围");
});
});


// ---------------------------------------------------------------------
// 节：test_console_review_cancelled.mjs
// #663 已取消任务评审。
// ---------------------------------------------------------------------

describe("test_console_review_cancelled.mjs", () => {
// test_console_review_cancelled.mjs — 控制台评审已取消任务（任务 #663）。
// 基线 server-v71.mjs -> 改后 server-review-cancelled.mjs。
// 复用 #661 的桩 harness：假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实
// 改后服务端，起临时端口真实服务，发真实 HTTP 请求断言。
// 背景：控制台 POST /api/review 只认 done 状态的任务；#656 被自动改派取消后
// 总管已按实际产出验收通过（交付取回核对、全套测试通过），却走不了控制台评审，
// 评审记录与任务历史分在两处。修法：POST /api/review 允许对 cancelled 状态的
// 任务评审，请求须附总管核对证据 verifiedBy 与 evidence（如交付 sha256 与测试
// 结果）；本地 reviews.json 记 outcome approved-cancelled（与 approved 区分开）；
// 任务轨迹页（/api/task）显示该评审；无证据时回 400；done 任务路径不变（仍走
// 现有写回与 outcome）。写回中转与现有过审一致（任务上留「评审：过审」留言，
// 带总管核对说明）。只改评审相关处；不改自动改派、告警、用量代码；不部署。
// 覆盖：1 cancelled 带证据 200 且 outcome 为 approved-cancelled；
// 2 cancelled 无证据 400；3 cancelled 只有 verifiedBy、无 evidence 400；
// 4 cancelled 驳回 400（只接受过审）；5 done 照常（200、approved、无核对行）；
// 6 轨迹页 /api/task 显示该评审；7 重复评审写回只一条留言（deduped）；
// 8 GET /api/review 的 decided 含已取消过审任务、counts.approvedCancelled 为 1；
// 9 基线 v71 对照：同请求在基线返回 400 task not done（新行为失败）。
// 运行：node --test tests/test_console_review_cancelled.mjs
// （server-review-cancelled.mjs 在上一级目录；SERVER_UNDER_TEST 环境变量可指定
// 另一服务端文件，如基线 server-v71.mjs：用例 1/6/7/8/9 在基线分支中断言旧行为
// 400/无评审，其余用例两边行为一致；用例 1/6/7/8/9 的基线分支即对照新行为失败的证明。）
// 实测：改后服务端 9/9 通过；基线 v71 9 通过（用例 1/6/7/8/9 走基线分支断言旧行为）。
// （node:test，无外部依赖。）
// 任务 #727：挂起修复——原有 fetch 均无超时，被测服务接受连接但不响应时永久挂起
// （合跑 180 秒单文件超时杀掉，last_output 为 Promise resolution is still pending…）。
// 复现定位：黑洞服务（接受连接、永不响应）下，waitReady 与 req() 的无超时 fetch
// 均无限挂起、与合跑特征一致；修法只动本文件：所有 fetch 走 fetchWithTimeout
// （AbortSignal.timeout，超时即抛错），waitReady 加总时限，listen 加 error 拒绝，
// 停服等退出、3 秒不退改 SIGKILL。新增回归用例 10、11，原 9 项断言不动。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
// （总管 2026-12-09 19:49 轮在本文件内的临时重试已并入统一修法，不再单写。）
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const MIN = 60 * 1000;

// ---- 任务 #727：带超时的 fetch 与监听（挂起点快速失败） ----
// 单次请求超时 20 秒：正常请求 <1 秒，20 秒留足余量（含服务端写回重试）；
// waitReady 单次探测 2 秒、总时限 15 秒：冷启动慢也不超 15 秒即抛错。
const FETCH_TIMEOUT_MS = 20000;
const WAIT_READY_FETCH_MS = 2000;
const WAIT_READY_DEADLINE_MS = 15000;
async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const EVIDENCE = "交付 task-656/run_tests.py sha256 9cbda21c53b90e5c36525b32eecd35a749a09b1c7c56885fba3266af50fb8572；测试 10/10 通过";
const VERIFIED_BY = "总管";

// ---- 任务夹具 ----
function cancelledTask(id = 901) {
  return { id, title: "run_tests.py 逐文件跑有界并行", body: "交付 task-656/run_tests.py",
    assignee: "worker-01", claimedBy: "worker-01", status: "cancelled",
    createdAt: mins(120), updatedAt: mins(60), result: "交付 task-656/run_tests.py，全套测试通过",
    comments: [] };
}
function doneTask(id = 902) {
  return { id, title: "待评审任务", body: "已完成正文",
    assignee: "worker-01", claimedBy: "worker-01", status: "done",
    createdAt: mins(120), updatedAt: mins(60), result: "done ok", comments: [] };
}
function snapshotAgents() {
  return [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
  ];
}

// ---- 假中转：实时数据唯一来源（busTasks 即实时任务表） ----
const busCalls = [];
const busTasks = new Map();
function resetBus() { busCalls.length = 0; busTasks.clear(); }
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function commentsOf(id) { return busTasks.get(Number(id))?.comments || []; }
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    const errReply = (text) => done(
      { content: [{ type: "text", text }], isError: true });
    if (name === "bus_agents") { done(mcpResult({ agents: snapshotAgents() })); return; }
    if (name === "bus_list_tasks") {
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_inbox") { done(mcpResult({ messages: [] })); return; }
    if (name === "bus_sync") {
      done(mcpResult({ events: [], headSeq: 4411, truncated: false })); return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ by: args.agent, body: args.body, at: new Date().toISOString() });
      done(mcpResult({ ok: true })); return;
    }
    if (name === "bus_heartbeat") { done(mcpResult({ ok: true })); return; }
    if (name === "bus_send") { done(mcpResult({ ok: true })); return; }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：其余回空列表 ----
const ws = http.createServer((req, res) => {
  req.on("data", () => {});
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-663-review-cancelled-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

async function req(method, p, body) {
  const r = await fetchWithTimeout(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function postReview(input) { return req("POST", "/api/review", input); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
async function waitReady(base = BASE, { fetchMs = WAIT_READY_FETCH_MS, deadlineMs = WAIT_READY_DEADLINE_MS } = {}) {
  const deadline = Date.now() + deadlineMs;
  for (;;) {
    try {
      const r = await fetchWithTimeout(base + "/api/templates", {}, fetchMs);
      if (r.ok) return;
    } catch { /* 未起或探测超时，继续轮询直至总时限 */ }
    if (Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-review-cancelled.mjs"),
    path.join(HERE, "server-review-cancelled.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-review-cancelled.mjs not found next to tests/");
}
function isBaselineServer() {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  return !src.includes("approved-cancelled");
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      FLEET_CONSOLE_REVIEWS: reviewsFile,
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-fleet-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  if (c.exitCode !== null) return; // 子进程已退出，无需等
  const exited = new Promise((resolve) => c.once("exit", resolve));
  c.kill("SIGTERM");
  const died = await Promise.race([
    exited.then(() => true),
    new Promise((r) => setTimeout(() => r(false), 3000)),
  ]);
  if (!died) c.kill("SIGKILL"); // 3 秒不退出则强制杀，不让进程因管道句柄滞留
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740，统一修法）。
  await listenStubsWithRetry([bus, ws],
    () => ({ PORT, BUS_PORT, WS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(resolveServerSource(), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function setData(tasks, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 4400, agents: snapshotAgents(), tasks, messages: [], events, files: {},
  }));
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  const nowMs = Date.now();
  fs.utimesSync(dataFile, new Date(nowMs - 65 * MIN), new Date(nowMs - 65 * MIN));
  fs.utimesSync(dataFile + ".journal", new Date(nowMs), new Date(nowMs));
}
function setup(tasks) {
  resetBus();
  fs.writeFileSync(reviewsFile, JSON.stringify({}));
  setData(tasks);
  for (const t of tasks) seedBusTask(t);
}
// 写回中转后会产生新事件、journal 更新，实时缓存才失效；测试里模拟这一步，
// 使 /api/task 的实时分支重新读中转（否则读到写回前的缓存任务，comments 为空）。
function bumpJournal() {
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  fs.utimesSync(dataFile + ".journal", new Date(), new Date());
}
const cancelledInput = (overrides = {}) => ({
  id: 901, decision: "approved", by: "总管", note: "总管已按实际产出验收通过",
  verifiedBy: VERIFIED_BY, evidence: EVIDENCE, ...overrides });

// 1. cancelled 带证据 200 且 outcome 为 approved-cancelled
test("1 已取消带证据过审：200、reviews.json 为 approved-cancelled、写回带总管核对", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.match(String(r.json?.error || ""), /task not done/, JSON.stringify(r.json));
    assert.equal(commentsOf(901).length, 0, "基线不得写回");
    assert.equal(readReviews()["901"], undefined, "基线不得写 reviews.json");
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved-cancelled", JSON.stringify(r.json));
  assert.equal(r.json.verifiedBy, VERIFIED_BY, JSON.stringify(r.json));
  assert.equal(r.json.evidence, EVIDENCE, JSON.stringify(r.json));
  assert.notEqual(r.json.status, "approved", "outcome 须与 approved 区分开");
  const rec = readReviews()["901"];
  assert.equal(rec.status, "approved-cancelled", JSON.stringify(rec));
  assert.equal(rec.verifiedBy, VERIFIED_BY, JSON.stringify(rec));
  assert.equal(rec.evidence, EVIDENCE, JSON.stringify(rec));
  assert.equal(commentsOf(901).length, 1, JSON.stringify(commentsOf(901)));
  assert.equal(commentsOf(901)[0].body.split("\n")[0], "评审：过审", JSON.stringify(commentsOf(901)));
  assert.match(commentsOf(901)[0].body, /总管核对/, JSON.stringify(commentsOf(901)));
  assert.match(commentsOf(901)[0].body, /9cbda21c53b90e5c36525b32eecd35a749a09b1c7c56885fba3266af50fb8572/, JSON.stringify(commentsOf(901)));
});

// 2. cancelled 无证据 400
test("2 已取消无证据：400、无写回、reviews.json 不变", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview({ id: 901, decision: "approved", by: "总管" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  // 基线：已取消任务在状态核对就被拦下，错误为 task not done；
  // 改后：通过状态核对后才校验证据，错误为 evidence 相关。
  assert.match(String(r.json?.error || ""),
    isBaselineServer() ? /task not done/ : /evidence/, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 3. cancelled 只有 verifiedBy、无 evidence 400
test("3 已取消只有核对人无证据文本：400、无写回", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput({ evidence: "   " }));
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.match(String(r.json?.error || ""),
    isBaselineServer() ? /task not done/ : /evidence/, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 4. cancelled 驳回 400（只接受过审）
test("4 已取消驳回：400、无写回、reviews.json 不变", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput({ decision: "rejected", note: "不行" }));
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 5. done 照常（200、approved、无核对行）
test("5 done 照常：200、outcome 仍为 approved、不要求证据", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview({ id: 902, decision: "approved", by: "总管", note: "好" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved", JSON.stringify(r.json));
  assert.equal(readReviews()["902"].status, "approved", JSON.stringify(readReviews()));
  assert.equal(readReviews()["902"].verifiedBy, undefined, "done 路径不记 verifiedBy");
  assert.equal(commentsOf(902).length, 1, JSON.stringify(commentsOf(902)));
  assert.equal(commentsOf(902)[0].body.split("\n")[0], "评审：过审", JSON.stringify(commentsOf(902)));
  assert.doesNotMatch(commentsOf(902)[0].body, /总管核对/, JSON.stringify(commentsOf(902)));
});

// 6. 轨迹页 /api/task 显示该评审
test("6 轨迹页显示评审：/api/task 的 review 为 approved-cancelled 且带证据", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    const tl = await req("GET", "/api/task?id=901");
    assert.equal(tl.status, 200, JSON.stringify(tl.json));
    assert.ok(!tl.json.review, "基线轨迹页无评审记录: " + JSON.stringify(tl.json.review));
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  bumpJournal();
  const tl = await req("GET", "/api/task?id=901");
  assert.equal(tl.status, 200, JSON.stringify(tl.json));
  assert.equal(tl.json.status, "cancelled", JSON.stringify(tl.json));
  assert.equal(tl.json.review.status, "approved-cancelled", JSON.stringify(tl.json.review));
  assert.equal(tl.json.review.verifiedBy, VERIFIED_BY, JSON.stringify(tl.json.review));
  assert.equal(tl.json.review.evidence, EVIDENCE, JSON.stringify(tl.json.review));
  assert.equal(tl.json.comments.length, 1, JSON.stringify(tl.json.comments));
  assert.match(tl.json.comments[0].body, /评审：过审/, JSON.stringify(tl.json.comments));
});

// 7. 重复评审写回只一条留言（deduped）
test("7 写回只一条留言：重复过审同一已取消任务时 deduped 且留言仍为 1 条", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.equal(commentsOf(901).length, 0, "基线不得写回");
    return;
  }
  const first = await postReview(cancelledInput());
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.deduped, false, JSON.stringify(first.json));
  const second = await postReview(cancelledInput());
  assert.equal(second.status, 200, JSON.stringify(second.json));
  assert.equal(second.json.deduped, true, "重复评审应去重: " + JSON.stringify(second.json));
  assert.equal(second.json.status, "approved-cancelled", JSON.stringify(second.json));
  assert.equal(commentsOf(901).length, 1, "写回只一条留言: " + JSON.stringify(commentsOf(901)));
});

// 8. GET /api/review 的 decided 含已取消过审任务
test("8 评审列表显示已取消过审：decided 含 901、counts.approvedCancelled 为 1", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    const list = await req("GET", "/api/review");
    assert.equal(list.status, 200, JSON.stringify(list.json));
    assert.ok(!list.json.decided.some((t) => t.id === 901), "基线 decided 不得含 901");
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const list = await req("GET", "/api/review");
  assert.equal(list.status, 200, JSON.stringify(list.json));
  const found = list.json.decided.find((t) => t.id === 901);
  assert.ok(found, "decided 应含 901: " + JSON.stringify(list.json.decided));
  assert.equal(found.status, "approved-cancelled", JSON.stringify(found));
  assert.equal(found.verifiedBy, VERIFIED_BY, JSON.stringify(found));
  assert.equal(found.evidence, EVIDENCE, JSON.stringify(found));
  assert.equal(list.json.counts.approvedCancelled, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.approved, 0, "approved 计数不得把 approved-cancelled 算进去");
});

// 9. 基线 v71 对照：同请求在基线返回 400 task not done（新行为失败）
test("9 基线对照：已取消带证据在基线 400、在改后 200", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput());
  if (isBaselineServer()) {
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.match(String(r.json?.error || ""), /task not done/, JSON.stringify(r.json));
    return;
  }
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved-cancelled", JSON.stringify(r.json));
});

// 10. 回归（任务 #727）：黑洞服务下请求快速失败——被测服务接受连接但永不响应时，
// 带超时的 fetch 应在超时内抛 TimeoutError，而不是无限挂起。
test("10 回归：黑洞服务下请求在超时内失败、不无限挂起", async () => {
  const hole = http.createServer((req, res) => { /* 永不响应 */ });
  await listenAsync(hole, 0);
  const port = hole.address().port;
  const t0 = Date.now();
  try {
    await assert.rejects(
      fetchWithTimeout(`http://127.0.0.1:${port}/api/review`, { method: "POST" }, 1000),
      (e) => e && e.name === "TimeoutError",
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 10000, `应在 10 秒内快速失败，实际 ${elapsed}ms`);
  } finally {
    hole.closeAllConnections();
    await new Promise((resolve) => hole.close(resolve));
  }
});

// 11. 回归（任务 #727）：waitReady 总时限——黑洞服务下就绪探测应在总时限内抛错，
// 而不是无限轮询。
test("11 回归：黑洞服务下 waitReady 在总时限内抛错、不无限轮询", async () => {
  const hole = http.createServer((req, res) => { /* 永不响应 */ });
  await listenAsync(hole, 0);
  const port = hole.address().port;
  const t0 = Date.now();
  try {
    await assert.rejects(
      waitReady(`http://127.0.0.1:${port}`, { fetchMs: 200, deadlineMs: 1500 }),
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 10000, `应在 10 秒内抛错，实际 ${elapsed}ms`);
  } finally {
    hole.closeAllConnections();
    await new Promise((resolve) => hole.close(resolve));
  }
});
});


// ---------------------------------------------------------------------
// 节：test_console_review_live.mjs
// #664 评审列表实时数据。
// ---------------------------------------------------------------------

describe("test_console_review_live.mjs", () => {
// test_console_review_live.mjs — 控制台评审列表读实时数据（任务 #664）。
// 基线 server-v72.mjs -> 改后 server-review-live.mjs。
// 复用 #663 的桩 harness：假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实
// 改后服务端，起临时端口真实服务，发真实 HTTP 请求断言。
// 背景：GET /api/review 的 buildReview 用 readData() 直接读快照
// （ghostbus-data.json，只在压实时重写）；#662/#663 完成于 13:01/13:05Z，
// 评审记录已进 reviews.json（approved 570 条），但 /api/review counts.approved
// 仍为 568，差的 2 条正是 #662/#663——刚完成的任务在下次压实前不进待审列、
// 计数也滞后。评审单件 POST 已走 readDataLive（#639 修法），只剩列表/计数
// 口径没改。修法：buildReview 抽成 buildReviewFromData(d)（纯函数），同步
// buildReview() 保持原行为（读快照）；新增 buildReviewLive()（await
// readDataLive()，与 /api/state 同一实时分支；实时失败回落快照并记可见日志），
// GET /api/review 走实时分支、失败再兜底同步版。只改评审列表相关处；不改
// applyReview、自动改派、告警、用量代码；不部署。
// 覆盖：1 快照旧、任务已完成且已有评审记录时 counts 含它；
// 2 实时失败回落快照并记可见日志；3 任务真未完成时 pending 不含它；
// 4 decided 含新完成任务；5 现网行为对照（journal 不比快照新时与现网一致，
//   只读快照）；6 基线 v72 对照（同场景在基线计数滞后、新行为失败）；
// 7 pending/decided/counts 形状与现有测试不变。
// 运行：node --test tests/test_console_review_live.mjs
// （server-review-live.mjs 在上一级目录；SERVER_UNDER_TEST 环境变量可指定
// 另一服务端文件，如基线 server-v72.mjs：用例 1/4/6 在基线分支中断言旧行为
// 计数滞后，其余用例两边行为一致；用例 1/4/6 的基线分支即对照新行为失败的证明。
// resolveBaseline 写版本化基线优先：先找 server-v72.mjs，找不到再解码同目录
// server-v72.mjs.b64 并核对 sha256；绝不用仓库根 server.mjs（12 月 3 日旧夹具，
// 见 #661 教训）。）
// 实测：改后服务端 7/7 通过；基线 v72 7 通过（用例 1/4/6 走基线分支断言旧行为）。
// （node:test，无外部依赖。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const MIN = 60 * 1000;
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const BASELINE_SHA256 = "94d553ae98726f4857390c073152dc05794311c5a5c00ecd68a0f50c915a0c6c";

// ---- 任务夹具 ----
// 快照里仍排队、实时里已完成（复现 #662/#663：快照滞后、评审记录已进 reviews.json）
function staleDoneTask(id, updatedMins) {
  return { id, title: `刚完成任务 ${id}`, body: "已完成正文",
    assignee: "worker-02", claimedBy: "worker-02", status: "queued",
    createdAt: mins(120), updatedAt: mins(updatedMins), result: "done ok", comments: [] };
}
function doneTask(id = 901, updatedMins = 60) {
  return { id, title: "待评审任务", body: "已完成正文",
    assignee: "worker-01", claimedBy: "worker-01", status: "done",
    createdAt: mins(120), updatedAt: mins(updatedMins), result: "done ok", comments: [] };
}
function cancelledTask(id = 905, updatedMins = 45) {
  return { id, title: "已取消任务", body: "已取消正文",
    assignee: "worker-01", claimedBy: "worker-01", status: "cancelled",
    createdAt: mins(120), updatedAt: mins(updatedMins), result: "cancelled ok", comments: [] };
}
function queuedTask(id = 666) {
  return { id, title: "真未完成任务", body: "还在排队",
    assignee: "worker-02", claimedBy: null, status: "queued",
    createdAt: mins(120), updatedAt: mins(30), result: "", comments: [] };
}
function snapshotAgents() {
  return [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
  ];
}
function reviewRecord(status, atMins, extra = {}) {
  return { status, by: "总管", at: mins(atMins), note: "评审记录", ...extra };
}
// reviews.json：662/663 已过审（生产 570 条里的那 2 条）；902 过审、903 驳回、
// 904 待主人决定、905 已取消过审；666 虽有过审记录但任务真未完成（异常记录）。
const REVIEWS = {
  662: reviewRecord("approved", 30),
  663: reviewRecord("approved", 25),
  902: reviewRecord("approved", 50),
  903: reviewRecord("rejected", 40),
  904: reviewRecord("owner-decision", 35),
  905: reviewRecord("approved-cancelled", 20, { verifiedBy: "总管", evidence: "交付核对" }),
  666: reviewRecord("approved", 10),
};
function snapshotTasks() {
  return [staleDoneTask(662, 5), staleDoneTask(663, 10), doneTask(901, 70),
    doneTask(902, 60), doneTask(903, 55), doneTask(904, 50), cancelledTask(),
    queuedTask()];
}
function liveTasks() {
  return snapshotTasks().map((t) => {
    if (t.id === 662 || t.id === 663) return { ...t, status: "done" };
    return t;
  });
}

// ---- 假中转：实时数据唯一来源（busTasks 即实时任务表） ----
const busCalls = [];
const busTasks = new Map();
let busFailTasks = false;
function resetBus() { busCalls.length = 0; busTasks.clear(); busFailTasks = false; }
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    const errReply = (text) => done(
      { content: [{ type: "text", text }], isError: true });
    if (name === "bus_agents") { done(mcpResult({ agents: snapshotAgents() })); return; }
    if (name === "bus_list_tasks") {
      if (busFailTasks) { errReply("simulated live failure: bus_list_tasks unavailable"); return; }
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_inbox") { done(mcpResult({ messages: [] })); return; }
    if (name === "bus_sync") {
      done(mcpResult({ events: [], headSeq: 4411, truncated: false })); return;
    }
    if (name === "bus_heartbeat") { done(mcpResult({ ok: true })); return; }
    if (name === "bus_send") { done(mcpResult({ ok: true })); return; }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：其余回空列表 ----
const ws = http.createServer((req, res) => {
  req.on("data", () => {});
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-664-review-live-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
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
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-review-live.mjs"),
    path.join(HERE, "server-review-live.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-review-live.mjs not found next to tests/");
}
// 版本化基线优先（#661 教训）：先找 server-v72.mjs；找不到再解码同目录
// server-v72.mjs.b64 并核对 sha256；绝不用仓库根 server.mjs（12 月 3 日旧夹具）。
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "server-v72.mjs"),
    path.join(HERE, "server-v72.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  for (const cand of [
    path.join(HERE, "..", "server-v72.mjs.b64"),
    path.join(HERE, "server-v72.mjs.b64"),
  ]) {
    if (fs.existsSync(cand)) {
      const raw = Buffer.from(fs.readFileSync(cand, "utf8").trim(), "base64");
      const sha = createHash("sha256").update(raw).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 .b64 解码后 sha256 不符: " + sha);
      const out = path.join(os.tmpdir(), "task-664-baseline-v72.mjs");
      fs.writeFileSync(out, raw);
      return out;
    }
  }
  throw new Error("versioned baseline server-v72.mjs(.b64) not found; refusing bare server.mjs (see #661)");
}
function isBaselineServer() {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  return !src.includes("buildReviewLive");
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      FLEET_CONSOLE_REVIEWS: reviewsFile,
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-fleet-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus, ws],
    () => ({ PORT, BUS_PORT, WS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(resolveServerSource(), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function setData(tasks, journalMode = "newer") {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 4400, agents: snapshotAgents(), tasks, messages: [], events: [], files: {},
  }));
  if (journalMode === "absent") {
    fs.rmSync(dataFile + ".journal", { force: true });
    return;
  }
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  const nowMs = Date.now();
  fs.utimesSync(dataFile, new Date(nowMs - 65 * MIN), new Date(nowMs - 65 * MIN));
  fs.utimesSync(dataFile + ".journal", new Date(nowMs), new Date(nowMs));
}
function setupReview({ journal = "newer", failLive = false } = {}) {
  resetBus();
  busFailTasks = failLive;
  fs.writeFileSync(reviewsFile, JSON.stringify(REVIEWS));
  setData(snapshotTasks(), journal);
  for (const t of liveTasks()) seedBusTask(t);
}
async function getReview() {
  const r = await req("GET", "/api/review");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r;
}
function idsOf(list) { return list.map((t) => t.id); }

// 1. 快照旧、任务已完成且已有评审记录时 counts 含它
test("1 快照滞后已完成任务：counts.approved 含 662/663（生产 568 变 570 的同款场景）", async () => {
  setupReview();
  const list = await getReview();
  if (isBaselineServer()) {
    assert.equal(list.json.counts.approved, 1, "基线只算快照里的 902: " + JSON.stringify(list.json.counts));
    assert.ok(!idsOf(list.json.decided).includes(662), "基线 decided 不得含 662");
    assert.ok(!idsOf(list.json.decided).includes(663), "基线 decided 不得含 663");
    assert.ok(!busCalls.some((c) => c.name === "bus_list_tasks"),
      "基线评审列表不调中转: " + JSON.stringify(busCalls.map((c) => c.name)));
    return;
  }
  assert.equal(list.json.counts.approved, 3, "应含 662、663、902: " + JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.pending, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.rejected, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.approvedCancelled, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.ownerDecision, 1, JSON.stringify(list.json.counts));
  assert.ok(busCalls.some((c) => c.name === "bus_list_tasks"),
    "改后评审列表应走实时分支调 bus_list_tasks: " + JSON.stringify(busCalls.map((c) => c.name)));
});

// 2. 实时失败回落快照并记可见日志
test("2 实时失败回落快照：bus_list_tasks 失败时返回快照计数并记 falling back 日志", async () => {
  setupReview({ failLive: true });
  const logBefore = childLog.length;
  const list = await getReview();
  assert.equal(list.json.counts.approved, 1, "回落快照只算 902: " + JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.pending, 1, JSON.stringify(list.json.counts));
  assert.ok(!idsOf(list.json.decided).includes(662), "回落快照 decided 不得含 662");
  assert.ok(!idsOf(list.json.decided).includes(663), "回落快照 decided 不得含 663");
  assert.deepEqual(idsOf(list.json.pending), [901], "回落快照 pending 仍为 901: " + JSON.stringify(list.json.pending));
  if (!isBaselineServer()) {
    assert.match(childLog.slice(logBefore), /falling back to snapshot/,
      "实时失败须记可见回落日志: " + JSON.stringify(childLog.slice(logBefore)));
  }
});

// 3. 任务真未完成时 pending 不含它
test("3 真未完成任务：666 排队中，纵有过审记录也不进 pending/decided/计数", async () => {
  setupReview();
  const list = await getReview();
  assert.ok(!idsOf(list.json.pending).includes(666), "pending 不得含 666: " + JSON.stringify(list.json.pending));
  assert.ok(!idsOf(list.json.decided).includes(666), "decided 不得含 666: " + JSON.stringify(list.json.decided));
  assert.ok(!idsOf(list.json.ownerDecision).includes(666), "ownerDecision 不得含 666");
  assert.equal(list.json.counts.approved, isBaselineServer() ? 1 : 3,
    "666 的过审记录不得计入 approved（只算 done 任务）: " + JSON.stringify(list.json.counts));
});

// 4. decided 含新完成任务
test("4 decided 含新完成任务：662/663 以 approved 进 decided", async () => {
  setupReview();
  const list = await getReview();
  if (isBaselineServer()) {
    assert.ok(!idsOf(list.json.decided).includes(662), "基线 decided 不得含 662");
    assert.ok(!idsOf(list.json.decided).includes(663), "基线 decided 不得含 663");
    assert.equal(list.json.decided.length, 3, "基线 decided 只有 902/903/905: " + JSON.stringify(idsOf(list.json.decided)));
    return;
  }
  const d662 = list.json.decided.find((t) => t.id === 662);
  const d663 = list.json.decided.find((t) => t.id === 663);
  assert.ok(d662, "decided 应含 662: " + JSON.stringify(idsOf(list.json.decided)));
  assert.ok(d663, "decided 应含 663: " + JSON.stringify(idsOf(list.json.decided)));
  assert.equal(d662.status, "approved", JSON.stringify(d662));
  assert.equal(d663.status, "approved", JSON.stringify(d663));
  assert.equal(list.json.decided.length, 5, "decided 应为 662/663/902/903/905: " + JSON.stringify(idsOf(list.json.decided)));
});

// 5. 现网行为对照：journal 不比快照新时与现网一致，只读快照
test("5 现网行为对照：无新 journal 时改后与现网一致（662/663 不进计数）", async () => {
  setupReview({ journal: "absent" });
  const list = await getReview();
  assert.equal(list.json.counts.approved, 1, "无新 journal 时只读快照、只算 902: " + JSON.stringify(list.json.counts));
  assert.ok(!idsOf(list.json.decided).includes(662), "无新 journal 时 decided 不得含 662");
  assert.ok(!idsOf(list.json.decided).includes(663), "无新 journal 时 decided 不得含 663");
  assert.deepEqual(idsOf(list.json.pending), [901], "pending 仍为 901: " + JSON.stringify(list.json.pending));
});

// 6. 基线 v72 对照：同场景在基线计数滞后（新行为失败）
test("6 基线 v72 对照：版本化基线 sha 核对通过；同场景基线 approved 为 1、改后为 3", async () => {
  const baselinePath = resolveBaseline();
  assert.match(path.basename(baselinePath), /v72/, "对照基线须是版本化 v72，不得是仓库根 server.mjs: " + baselinePath);
  const baselineBytes = fs.readFileSync(baselinePath);
  assert.equal(createHash("sha256").update(baselineBytes).digest("hex"), BASELINE_SHA256,
    "对照基线 sha256 须为 v72: " + baselinePath);
  setupReview();
  const list = await getReview();
  if (isBaselineServer()) {
    assert.equal(list.json.counts.approved, 1, "基线对照：同场景 approved 仍为 1（新行为失败）: " + JSON.stringify(list.json.counts));
    return;
  }
  assert.equal(list.json.counts.approved, 3, "改后同场景 approved 为 3: " + JSON.stringify(list.json.counts));
});

// 7. pending/decided/counts 形状与现有测试不变
test("7 形状不变：顶层键、counts 键、单项字段与现有评审列表一致", async () => {
  setupReview();
  const list = await getReview();
  assert.deepEqual(Object.keys(list.json).sort(), ["counts", "decided", "ownerDecision", "pending"],
    JSON.stringify(Object.keys(list.json)));
  assert.deepEqual(Object.keys(list.json.counts).sort(),
    ["approved", "approvedCancelled", "ownerDecision", "pending", "rejected"],
    JSON.stringify(list.json.counts));
  const item = list.json.pending[0];
  assert.equal(item.id, 901, JSON.stringify(item));
  assert.deepEqual(Object.keys(item).sort(), ["assignee", "at", "by", "claimedBy", "completedAt",
    "evidence", "history", "id", "note", "outputs", "result", "status", "title", "verifiedBy"],
    JSON.stringify(Object.keys(item).sort()));
  assert.equal(item.status, "pending", JSON.stringify(item));
});
});


// ---------------------------------------------------------------------
// 节：test_console_review_owner_decision_server.mjs
// #467 待主人决定标记服务端（脚本型 11 check，转单个 test 包裹，ok() 计数保留）。
// ---------------------------------------------------------------------

describe("test_console_review_owner_decision_server.mjs", () => {
test("脚本型 11 check（ok 计数保留）", async () => {
/**
 * test_console_review_owner_decision.mjs — #467 待审区「待主人决定」标记验收测试。
 * 对临时目录跑真实 server-owner-decision.mjs（子进程，真实 HTTP 端口），
 * 中转侧用本地桩 MCP（bus_list_tasks / bus_comment_task / bus_heartbeat），
 * ghostbus-data.json 用种子数据（3 个 done 任务 + 1 个 queued 任务）。
 * 覆盖：note 为空回 400、ids 为空回 400、ids 超 50 回 400、正常标记写
 * reviews.json（status owner-decision，含原因与时间）、不向中转写 verdict、
 * 审计有 review.owner-decision、GET /api/review 两列分开、未完成任务逐项
 * 失败不中断整批、完整流程（标记→分列→再决定清除）、重复标记更新原因。
 * 用法：node tests/test_console_review_owner_decision.mjs（在任务目录下跑，
 * 或任意目录跑，服务端文件按相对 tests/ 定位）。不联网、不动现网文件。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.resolve(HERE, "..", "server-owner-decision.mjs");
assert.ok(fs.existsSync(SERVER_SRC), `server file missing: ${SERVER_SRC}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-owner-decision-test-"));
const serverFile = path.join(dir, "server-owner-decision.mjs");
fs.copyFileSync(SERVER_SRC, serverFile);

// 种子数据：101/102/103 已完成（进待审区），104 未完成（逐项失败用）。
const stubTasks = [
  { id: 101, title: "测试任务 A", assignee: "worker-01", status: "done",
    updatedAt: "2026-12-04T00:00:00.000Z", result: "产出 A", comments: [] },
  { id: 102, title: "测试任务 B", assignee: "worker-01", status: "done",
    updatedAt: "2026-12-04T01:00:00.000Z", result: "产出 B", comments: [] },
  { id: 103, title: "测试任务 C", assignee: "worker-01", status: "done",
    updatedAt: "2026-12-04T02:00:00.000Z", result: "产出 C", comments: [] },
  { id: 104, title: "未完成任务 D", assignee: "worker-01", status: "queued",
    updatedAt: "2026-12-04T03:00:00.000Z", result: "", comments: [] },
];
const dataFile = path.join(dir, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify(
  { agents: [], tasks: stubTasks, messages: [], events: [], files: {}, seq: 0 }, null, 2));
// 桩密钥文件（仅测试用假值，不连真实中转）。
fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");

// 桩 MCP：记录每次 tools/call，供断言“不向中转写 verdict”。
const mcpCalls = [];
const mcp = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload = {};
    try { payload = JSON.parse(body || "{}"); } catch {}
    const name = payload?.params?.name;
    const args = payload?.params?.arguments || {};
    mcpCalls.push({ tool: name, args });
    let result = {};
    if (name === "bus_list_tasks") result = { tasks: stubTasks };
    else if (name === "bus_comment_task") {
      const t = stubTasks.find((x) => Number(x.id) === Number(args.id));
      if (t) t.comments.push({ body: args.body });
      result = { ok: true };
    } else if (name === "bus_heartbeat") result = { ok: true };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1,
      result: { content: [{ type: "text", text: JSON.stringify(result) }] } }));
  });
});
await new Promise((r) => mcp.listen(0, "127.0.0.1", r));
const mcpPort = mcp.address().port;

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const port = await freePort();
const child = spawn(process.execPath, [serverFile], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: String(port),
    GHOSTBUS_DATA: dataFile,
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${mcpPort}/mcp`,
    RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
    FLEET_WS_ROOT: dir },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", (c) => { serverLog += c; });
child.stderr.on("data", (c) => { serverLog += c; });

const base = `http://127.0.0.1:${port}`;
async function call(method, p, body) {
  const res = await fetch(base + p, method === "GET" ? {} : {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
async function waitReady() {
  const deadline = Date.now() + 10000;
  for (;;) {
    try { const r = await call("GET", "/api/review"); if (r.status === 200) return; }
    catch {}
    if (Date.now() > deadline) throw new Error(`server did not start in 10s; log: ${serverLog}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
const readReviews = () => JSON.parse(fs.readFileSync(path.join(dir, "reviews.json"), "utf8"));
const commentCalls = () => mcpCalls.filter((c) => c.tool === "bus_comment_task");

let n = 0;
const ok = (label) => { n += 1; console.log(`ok ${n} - ${label}`); };

try {
  await waitReady();

  // 1. note 为空回 400。
  let r = await call("POST", "/api/review/owner-decision", { ids: [101], by: "总管", note: "" });
  assert.equal(r.status, 400);
  ok("note 为空回 400");

  // 2. note 只有空白回 400。
  r = await call("POST", "/api/review/owner-decision", { ids: [101], by: "总管", note: "   " });
  assert.equal(r.status, 400);
  ok("note 只有空白回 400");

  // 3. ids 为空回 400。
  r = await call("POST", "/api/review/owner-decision", { ids: [], by: "总管", note: "等主人定" });
  assert.equal(r.status, 400);
  ok("ids 为空回 400");

  // 4. ids 超 50 回 400。
  r = await call("POST", "/api/review/owner-decision",
    { ids: Array.from({ length: 51 }, (_, i) => 200 + i), by: "总管", note: "等主人定" });
  assert.equal(r.status, 400);
  ok("ids 超 50 回 400");

  // 5. 正常标记 101/102：200，reviews.json 里 status 为 owner-decision，
  //    含原因 note、标记人 by 与 ISO 时间 at。
  const beforeComments = commentCalls().length;
  r = await call("POST", "/api/review/owner-decision",
    { ids: [101, 102], by: "总管", note: "等主人定夺方向" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.results.map((x) => [x.id, x.ok]), [[101, true], [102, true]]);
  const reviews = readReviews();
  for (const id of [101, 102]) {
    assert.equal(reviews[String(id)].status, "owner-decision");
    assert.equal(reviews[String(id)].note, "等主人定夺方向");
    assert.equal(reviews[String(id)].by, "总管");
    assert.match(reviews[String(id)].at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  }
  ok("正常标记：reviews.json status=owner-decision，含原因与时间");

  // 6. 不向中转写 verdict：标记前后 bus_comment_task 调用数不变，
  //    且中转任务 101/102 的 comments 仍为空。
  assert.equal(commentCalls().length, beforeComments);
  assert.deepEqual(stubTasks.find((t) => t.id === 101).comments, []);
  assert.deepEqual(stubTasks.find((t) => t.id === 102).comments, []);
  ok("标记不向中转写 verdict 留言");

  // 7. 审计有 review.owner-decision（逐项 + 汇总），detail 含原因。
  r = await call("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200);
  const odAudits = (r.json.audit || []).filter((a) => a.action === "review.owner-decision");
  assert.ok(odAudits.some((a) => a.target === "task:101" && a.detail.includes("等主人定夺方向")));
  assert.ok(odAudits.some((a) => a.target === "task:102"));
  assert.ok(odAudits.some((a) => a.target === "review:owner-decision"));
  ok("审计有 review.owner-decision（逐项与汇总）");

  // 8. GET /api/review 两列分开：pending 只剩 103，ownerDecision 有
  //    101/102 且带原因，decided 为空，counts.ownerDecision=2。
  r = await call("GET", "/api/review");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.pending.map((t) => t.id), [103]);
  assert.deepEqual(r.json.ownerDecision.map((t) => t.id).sort(), [101, 102]);
  assert.equal(r.json.ownerDecision.find((t) => t.id === 101).note, "等主人定夺方向");
  assert.equal(r.json.ownerDecision.find((t) => t.id === 101).status, "owner-decision");
  assert.deepEqual(r.json.decided, []);
  assert.equal(r.json.counts.pending, 1);
  assert.equal(r.json.counts.ownerDecision, 2);
  assert.equal(r.json.counts.approved, 0);
  assert.equal(r.json.counts.rejected, 0);
  ok("GET /api/review：pending 与 owner-decision 两列分开");

  // 9. 未完成任务逐项失败不中断整批：103 成功标记，104 报 task not done。
  r = await call("POST", "/api/review/owner-decision",
    { ids: [103, 104], by: "总管", note: "等主人定夺方向" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.results, [
    { id: 103, ok: true, error: null }, { id: 104, ok: false, error: "task not done" }]);
  assert.equal(readReviews()["103"].status, "owner-decision");
  assert.equal(readReviews()["104"], undefined);
  ok("未完成任务逐项失败不中断整批");

  // 10. 完整流程：103 已标记→分列显示→再决定过审清除标记。
  //     标记后分列确认，再 POST /api/review approved。
  r = await call("GET", "/api/review");
  assert.deepEqual(r.json.ownerDecision.map((t) => t.id).sort(), [101, 102, 103]);
  assert.deepEqual(r.json.pending.map((t) => t.id), []);
  const commentsBeforeDecide = commentCalls().length;
  r = await call("POST", "/api/review", { id: 103, decision: "approved", by: "总管", note: "" });
  assert.equal(r.status, 200);
  assert.equal(r.json.status, "approved");
  // 再决定走了正常写回通道：中转收到一条「评审：过审」verdict。
  assert.equal(commentCalls().length, commentsBeforeDecide + 1);
  assert.match(stubTasks.find((t) => t.id === 103).comments[0].body, /^评审：过审/);
  // 标记已清除：ownerDecision 不再含 103，decided 含 103 且为 approved；
  // reviews.json 里 status 已改，history 保留 owner-decision 旧记录。
  r = await call("GET", "/api/review");
  assert.deepEqual(r.json.ownerDecision.map((t) => t.id).sort(), [101, 102]);
  assert.equal(r.json.decided.find((t) => t.id === 103).status, "approved");
  assert.equal(readReviews()["103"].status, "approved");
  assert.ok(readReviews()["103"].history.some((h) => h.status === "owner-decision"));
  ok("完整流程：标记→分列→再决定清除");

  // 11. 重复标记更新原因与时间：101 再次标记新原因，旧记录进 history。
  const prevAt = readReviews()["101"].at;
  await new Promise((res2) => setTimeout(res2, 5));
  r = await call("POST", "/api/review/owner-decision",
    { ids: [101], by: "总管", note: "主人改主意了，再等等" });
  assert.equal(r.status, 200);
  assert.equal(readReviews()["101"].note, "主人改主意了，再等等");
  assert.notEqual(readReviews()["101"].at, prevAt);
  assert.equal(readReviews()["101"].history.length, 1);
  assert.equal(readReviews()["101"].history[0].status, "owner-decision");
  assert.equal(readReviews()["101"].history[0].note, "等主人定夺方向");
  ok("重复标记更新原因与时间，旧记录进 history");

  console.log(`\nPASS: ${n}/11 tests passed`);
} finally {
  child.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 300));
  if (!child.killed) child.kill("SIGKILL");
  mcp.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
});
});


// =====================================================================
// 系统组（system）：桩服务 + headless Chromium 真实页面。
// =====================================================================


// ---------------------------------------------------------------------
// 节：test_console_review_owner_decision_ui.mjs
// #468 待主人决定标记界面。
// ---------------------------------------------------------------------

describe("test_console_review_owner_decision_ui.mjs", () => {
// test_console_review_owner_decision.mjs — 待审区「待主人决定」标记·界面（任务 #468）。
// 用桩服务 + headless Chromium（Playwright 缓存的 stock chrome-headless-shell，
// 非 Meta 定制版，故无 WebGL 策略检查）跑真实页面断言：
// 覆盖：待审行有「待主人决定」按钮、原因框必填（空不提交）、填原因标记后
// POST /api/review/owner-decision 且两列刷新、待主人决定行可决定（决定后两列
// 刷新）、待审计数只计 pending、页面高度不回归（1600x900：总览 ≤1080px，其余
// ≤1350px；空待主人决定时与 v47 基线差 ≤80px）、服务端字段名兼容
// （ownerDecision / 'owner-decision'）、原有过审/驳回回归。
// 运行：node --test tests/test_console_review_owner_decision.mjs
// （与 console-owner-decision.html、console-v47.html 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const CHROME = process.env.OD_CHROME ||
  path.join(os.homedir(), ".cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell");
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let PORT = pickPort(23100, 900);
let CDP_PORT = pickPort(24100, 900);
let BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 桩数据 ---------- */
function mkTask(id, title, by, result = "") {
  return { id, title, status: "pending", claimedBy: by, assignee: by, completedAt: "2026-12-03T20:00:00.000Z", result, outputs: [] };
}
function freshReview(odCount = 1, pendingCount = 3) {
  const all = [mkTask(101, "测试任务 A", "worker-01", "完成说明 A"), mkTask(102, "测试任务 B", "worker-02", "完成说明 B"), mkTask(103, "测试任务 C", "worker-01", "")];
  const od = odCount ? [{ id: 100, title: "测试任务 OD", status: "owner-decision", claimedBy: "worker-01", assignee: "worker-01", completedAt: "2026-12-03T19:00:00.000Z", result: "完成说明 OD", outputs: [], ownerDecisionNote: "等主人确认口径", ownerDecidedAt: "2026-12-03T21:00:00.000Z", by: "总管" }] : [];
  return {
    pending: all.slice(0, pendingCount),
    ownerDecision: od,
    decided: [{ id: 99, title: "已评审任务", status: "approved", claimedBy: "worker-02", assignee: "worker-02", completedAt: "2026-12-03T18:00:00.000Z", result: "", outputs: [], by: "总管", at: "2026-12-03T20:30:00.000Z", note: "" }],
  };
}
let review = freshReview();
let odKey = "camel"; // 'camel' -> ownerDecision；'dash' -> 'owner-decision'
let posts = []; // 记录发到 /api/review* 的 POST
const STATE = {
  seq: 2946,
  counts: { total: 10, queued: 2, claimed: 3, done: 4, cancelled: 1 },
  agents: [
    { name: "worker-01", displayName: "worker-01", present: true, role: "member", position: "", dispatchPaused: false, avatarUrl: null, currentTasks: [] },
    { name: "worker-02", displayName: "worker-02", present: true, role: "member", position: "", dispatchPaused: false, avatarUrl: null, currentTasks: [] },
  ],
  usage: { members: [{ name: "worker-01", week_pct: 12, extra: "剩余 80%", reset: "2026-12-07 09:00", asof: "2026-12-03 23:00" }], alert_at_pct: 80 },
  wsCurrent: "", events: [], tasks: [],
};
function reviewPayload() {
  const counts = {
    pending: review.pending.length,
    approved: review.decided.filter((t) => t.status === "approved").length,
    rejected: review.decided.filter((t) => t.status === "rejected").length,
  };
  const v = { counts, pending: review.pending, decided: review.decided };
  if (odKey === "camel") v.ownerDecision = review.ownerDecision;
  else v["owner-decision"] = review.ownerDecision;
  return v;
}
function readBody(req) {
  return new Promise((resolve) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => { try { resolve(JSON.parse(s || "{}")); } catch { resolve({}); } }); });
}
function send(res, code, obj) { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); }

/* ---------- 桩服务 ---------- */
let server;
async function startServer() {
  // 端口随机碰撞重试（任务 #740）：桩服务 listen 失败 EADDRINUSE 时重选再试，最多 5 次。
  server = http.createServer(async (req, res) => {
      const u = new URL(req.url, BASE);
      const p = u.pathname;
      if (req.method === "GET" && (p === "/console-owner-decision.html" || p === "/console-v47.html" || p === "/")) {
        const file = p === "/console-v47.html" ? "console-v47.html" : "console-owner-decision.html";
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fs.readFileSync(path.join(ROOT, file)));
        return;
      }
      if (req.method === "GET" && p === "/api/review") { send(res, 200, reviewPayload()); return; }
      if (req.method === "POST" && p === "/api/review/owner-decision") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 50) { send(res, 400, { error: "ids 为空或超过 50" }); return; }
        if (!String(b.note || "").trim()) { send(res, 400, { error: "note 必填" }); return; }
        const results = [];
        for (const id of b.ids) {
          const i = review.pending.findIndex((t) => t.id === id);
          if (i < 0) { results.push({ id, ok: false, error: "不在待审列" }); continue; }
          const t = review.pending.splice(i, 1)[0];
          t.status = "owner-decision"; t.ownerDecisionNote = b.note.trim(); t.ownerDecidedAt = new Date().toISOString(); t.by = b.by || "";
          review.ownerDecision.push(t);
          results.push({ id, ok: true });
        }
        send(res, 200, { ok: true, results });
        return;
      }
      if (req.method === "POST" && p === "/api/review") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        const src = review.pending.findIndex((t) => t.id === b.id) >= 0 ? review.pending : review.ownerDecision;
        const i = src.findIndex((t) => t.id === b.id);
        if (i < 0) { send(res, 400, { error: "任务不在待审/待主人决定列" }); return; }
        const t = src.splice(i, 1)[0];
        t.status = b.decision; t.by = b.by || ""; t.at = new Date().toISOString(); t.note = b.note || "";
        review.decided.unshift(t);
        send(res, 200, { ok: true });
        return;
      }
      if (req.method === "POST" && p === "/api/review/bulk") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        send(res, 200, { results: (b.ids || []).map((id) => ({ id, ok: true })) });
        return;
      }
      if (req.method === "GET" && p === "/api/state") { send(res, 200, STATE); return; }
      if (req.method === "GET" && p === "/__test__/reset") {
        review = freshReview(Number(u.searchParams.get("od") ?? 1), Number(u.searchParams.get("pending") ?? 3));
        posts = [];
        send(res, 200, { ok: true });
        return;
      }
      if (req.method === "GET" && p === "/__test__/posts") { send(res, 200, { posts }); return; }
      if (req.method === "GET" && p === "/__test__/review") { send(res, 200, reviewPayload()); return; }
      if (req.method === "GET" && p === "/__test__/odkey") { odKey = u.searchParams.get("key") === "dash" ? "dash" : "camel"; send(res, 200, { ok: true, odKey }); return; }
      if (p.startsWith("/api/")) { send(res, 200, {}); return; } // 其余接口桩：空对象，各 loader 自带 try/catch
      res.writeHead(404); res.end("not found");
    });
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await listenAsync(server, PORT);
      return;
    } catch (e) {
      await closeServer(server);
      if (e?.code !== "EADDRINUSE" || attempt === 4) throw e;
      PORT = pickPort(23100, 900);
      BASE = `http://127.0.0.1:${PORT}`;
    }
  }
}

/* ---------- CDP ---------- */
let chrome, ws, msgId = 0;
const cdpPending = new Map();
const pageErrors = [];
function cdp(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    cdpPending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJs(expression, awaitPromise = false) {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
  if (r.exceptionDetails) throw new Error("页面 JS 异常：" + JSON.stringify(r.exceptionDetails).slice(0, 600));
  return r.result ? r.result.value : undefined;
}
async function waitFor(expression, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { if (await evalJs(expression)) return true; } catch { /* 再试 */ }
    await sleep(200);
  }
  throw new Error("等待超时：" + expression);
}
async function loadPage(file) {
  await cdp("Page.navigate", { url: BASE + "/" + file });
  await waitFor(`document.readyState === 'complete' && document.querySelectorAll('#review-pending .review-card').length >= 1`);
  // 桩掉弹窗，避免 headless 下 alert/prompt 阻塞脚本
  await evalJs(`window.__alerts = []; window.alert = (m) => { window.__alerts.push(String(m)); }; window.prompt = () => (window.__promptValue || '');`);
  await sleep(300);
}
async function testReset(query = "") {
  await fetch(BASE + "/__test__/reset" + query);
  await fetch(BASE + "/__test__/odkey?key=camel");
}
async function measureHeights() {
  const panes = ["overview", "alerts", "audit", "board", "review", "inbox", "project", "outputs", "workspace", "usage", "diagnosis"];
  const out = {};
  for (const name of panes) {
    out[name] = await evalJs(`switchTab(${JSON.stringify(name)}); document.querySelector('.page[data-pane="${name}"]').scrollHeight`);
  }
  return out;
}

before(async () => {
  await startServer();
  CDP_PORT = await pickFreePort(24100, 900); // CDP 端口先探查，撞车即重选（任务 #740）。
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "od-chrome-"));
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
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
});

after(async () => {
  try { ws && ws.close(); } catch {}
  try { chrome && chrome.kill(); } catch {}
  await new Promise((r) => server.close(r));
});

test("待审行有「待主人决定」按钮，待主人决定区单独列出", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.querySelectorAll('[data-owner-decide]').length`), 3);
  assert.match(await evalJs(`document.querySelector('[data-owner-decide="101"]').textContent`), /待主人决定/);
  assert.equal(await evalJs(`document.querySelectorAll('#review-owner-decision .review-card').length`), 1);
  assert.match(await evalJs(`document.getElementById('review-owner-decision').textContent`), /#100/);
});

test("原因框必填：空原因不提交，取消不标记", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('[data-owner-decide="101"]').click()`);
  assert.notEqual(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none");
  await evalJs(`document.getElementById('rv-od-note-ok').click()`);
  await sleep(500);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  assert.equal(posts.posts.filter((p) => p.path === "/api/review/owner-decision").length, 0, "空原因不应发 POST");
  assert.match((await evalJs(`window.__alerts.join(' ')`)), /原因/);
  assert.notEqual(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none", "空原因提交后原因框应仍打开");
  await evalJs(`document.getElementById('rv-od-note-cancel').click()`);
  assert.equal(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none");
  assert.equal(await evalJs(`document.querySelectorAll('#review-pending .review-card').length`), 3);
});

test("填原因标记：POST /api/review/owner-decision，两列刷新", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('[data-owner-decide="102"]').click()`);
  await evalJs(`document.getElementById('rv-od-note').value = '等主人拍板'; document.getElementById('rv-od-note-ok').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 2 && document.querySelectorAll('#review-owner-decision .review-card').length === 2`);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const mark = posts.posts.find((p) => p.path === "/api/review/owner-decision");
  assert.ok(mark, "应 POST /api/review/owner-decision");
  assert.deepEqual(mark.body.ids, [102]);
  assert.equal(mark.body.note, "等主人拍板");
  assert.equal(mark.body.by, "总管");
  const odText = await evalJs(`document.getElementById('review-owner-decision').textContent`);
  assert.match(odText, /#102/);
  assert.match(odText, /等主人拍板/);
  assert.match(odText, /标记/);
  assert.match(await evalJs(`document.getElementById('review-counts').textContent`), /待主人决定 2/);
});

test("待主人决定行可决定：过审后两列刷新", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('#review-owner-decision [data-decide="approved"]').click()`);
  await waitFor(`document.querySelectorAll('#review-owner-decision .review-card').length === 0`);
  assert.match(await evalJs(`document.getElementById('review-decided').textContent`), /#100/);
  assert.equal(await evalJs(`document.querySelectorAll('#review-pending .review-card').length`), 3, "决定待主人决定项不应动 pending 列");
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const d = posts.posts.find((p) => p.path === "/api/review");
  assert.ok(d && d.body.id === 100 && d.body.decision === "approved");
});

test("待审计数只计 pending，不含待主人决定", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.getElementById('review-bdg').textContent`), "3");
  assert.match(await evalJs(`document.getElementById('review-counts').textContent`), /待审 3 · 待主人决定 1/);
  const kpi = await evalJs(`[...document.querySelectorAll('.kpi-card')].find(c => c.textContent.includes('待审')).querySelector('.kpi-card__value').textContent`);
  assert.equal(kpi, "3");
});

test("页面高度不回归（1600x900）：总览 ≤1080px，其余 ≤1350px；空待主人决定时与 v47 基线差 ≤80px", { timeout: 120000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  const h = await measureHeights();
  assert.ok(h.overview <= 1080, `总览高度 ${h.overview} 超过 1080`);
  for (const [k, v] of Object.entries(h)) {
    if (k === "overview") continue;
    assert.ok(v <= 1350, `${k} 高度 ${v} 超过 1350`);
  }
  // 空待主人决定时，与 v47 基线同数据对比
  await testReset("?od=0");
  await loadPage("console-owner-decision.html");
  const hNew = await evalJs(`switchTab('review'); document.querySelector('.page[data-pane="review"]').scrollHeight`);
  await loadPage("console-v47.html");
  const hOld = await evalJs(`switchTab('review'); document.querySelector('.page[data-pane="review"]').scrollHeight`);
  assert.ok(hNew - hOld <= 80, `空待主人决定时待审页比基线高 ${hNew - hOld}px（新 ${hNew}，基线 ${hOld}），超过 80px`);
});

test("字段名兼容：服务端用 'owner-decision' 键返回时同样渲染", { timeout: 60000 }, async () => {
  await testReset();
  await fetch(BASE + "/__test__/odkey?key=dash");
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.querySelectorAll('#review-owner-decision .review-card').length`), 1);
  assert.match(await evalJs(`document.getElementById('review-owner-decision').textContent`), /#100/);
});

test("回归：原有过审/驳回仍可用", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('#review-pending [data-decide="approved"][data-id="101"]').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 2`);
  assert.match(await evalJs(`document.getElementById('review-decided').textContent`), /#101/);
  await evalJs(`window.__promptValue = '数据口径不对'; document.querySelector('#review-pending [data-decide="rejected"][data-id="102"]').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 1`);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const rej = posts.posts.filter((p) => p.path === "/api/review").find((p) => p.body.decision === "rejected");
  assert.ok(rej && rej.body.id === 102 && rej.body.note === "数据口径不对");
});
});

