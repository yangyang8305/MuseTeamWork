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
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
