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
