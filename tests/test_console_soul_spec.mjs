// #1412 重写 test_console_soul.mjs（B+C 类 5）。
// 规格（前端 SOUL 区）：状态三态文案（已生效/待确认/
// 未下发，未知为 —）；编辑区渲染状态、最近下发与全文
// 并转义；接口不可用（soul=null）时禁用编辑与下发并
// 明示；保存走 POST /api/soul 带 name+soul，成功提示
// 已保存并刷新，失败提示状态码；下发走 POST
// /api/soul/dispatch 只带 name，成功提示等待确认。
// 原测试绑已不存在的 server-soul.mjs 服务端布局与
// 精确错误串/审计计数；本重写抽现行前端函数测行为，
// 服务端落盘/审计/409 语义未搬运（明说）。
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
function grab(re, name) {
  const m = html.match(re);
  assert.ok(m, name + " 应存在");
  return m[0];
}
const src = [
  grab(/const esc = [^\n]+/, "esc"),
  "const jst = iso => 'JST(' + iso + ')';",
  grab(/let soulSavedMsg = '';/, "soulSavedMsg"),
  grab(/function soulStatusText\(s\)\{[\s\S]*?\n\}/, "soulStatusText"),
  grab(/function soulEditHtml\(m, soul\)\{[\s\S]*?\n\}/, "soulEditHtml"),
  grab(/async function saveSoul\(name\)\{[\s\S]*?\n\}/, "saveSoul"),
  grab(/async function dispatchSoul\(name\)\{[\s\S]*?\n\}/, "dispatchSoul"),
].join("\n");
// 桩：$ / apiFetch / loadMemberDetail 由用例注入。
let els = {}, calls = [], reloads = [], responder = null;
const $ = (id) => els[id] || null;
const apiFetch = async (url, opt) => { calls.push([url, opt]); return responder(url, opt); };
const loadMemberDetail = (name, force) => reloads.push([name, force]);
const api = new Function("$", "apiFetch", "loadMemberDetail",
  src + "\nreturn { soulStatusText, soulEditHtml, saveSoul, dispatchSoul,"
  + " setMsg: v => { soulSavedMsg = v; } };")($, apiFetch, loadMemberDetail);
function reset() {
  els = { "soul-msg": { textContent: "" },
          "soul-text": { value: "# 新 SOUL" } };
  calls = []; reloads = [];
  responder = async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) });
}

test("状态三态文案，未知/空为 —", () => {
  assert.equal(api.soulStatusText("active"), "已生效");
  assert.equal(api.soulStatusText("pending"), "待确认");
  assert.equal(api.soulStatusText("none"), "未下发");
  assert.equal(api.soulStatusText("weird"), "—");
  assert.equal(api.soulStatusText(null), "—");
  assert.equal(api.soulStatusText(undefined), "—");
});

test("编辑区渲染状态/下发时刻/全文并转义", () => {
  const h = api.soulEditHtml({ name: "worker-02" },
    { status: "pending", dispatchedAt: "2026-12-15T00:00:00Z",
      soul: "<b>你是</b> & \"x\"" });
  assert.ok(h.includes("下发状态：待确认"));
  assert.ok(h.includes("JST(2026-12-15T00:00:00Z)"));
  assert.ok(h.includes("&lt;b&gt;你是&lt;/b&gt; &amp; &quot;x&quot;"));
  assert.ok(!h.includes("<b>你是</b>"));
  assert.ok(h.includes('id="soul-save"') && h.includes('id="soul-dispatch"'));
  assert.ok(!h.includes("disabled"));
});

test("无下发记录显示 —；soul 非字符串按空全文", () => {
  const h = api.soulEditHtml({}, { status: "none", dispatchedAt: null, soul: 42 });
  assert.ok(h.includes("下发状态：未下发 · 最近下发：—"));
  assert.ok(h.includes('placeholder="SOUL 全文"></textarea>'));
});

test("接口不可用时禁用并明示，保存消息只消费一次", () => {
  api.setMsg("已保存");
  const h1 = api.soulEditHtml({}, null);
  assert.ok(h1.includes("接口不可用"));
  assert.ok(h1.includes("编辑与下发暂不可用"));
  assert.equal((h1.match(/ disabled/g) || []).length, 3);
  assert.ok(h1.includes("已保存"));
  const h2 = api.soulEditHtml({}, null);
  assert.ok(!h2.includes("已保存"), "消息不应重复出现");
});

test("保存 POST /api/soul 带 name+soul，成功刷新详情", async () => {
  reset();
  await api.saveSoul("worker-02");
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "/api/soul");
  assert.equal(calls[0][1].method, "POST");
  assert.deepEqual(JSON.parse(calls[0][1].body),
    { name: "worker-02", soul: "# 新 SOUL" });
  assert.deepEqual(reloads, [["worker-02", true]]);
  assert.ok(api.soulEditHtml({}, { status: "none", soul: "" }).includes("已保存"));
});

test("保存失败提示状态码且不刷新；下发只带 name", async () => {
  reset();
  responder = async () => ({ ok: false, status: 409, json: async () => ({}) });
  await api.saveSoul("worker-02");
  assert.ok(els["soul-msg"].textContent.includes("保存失败"));
  assert.ok(els["soul-msg"].textContent.includes("409"));
  assert.equal(reloads.length, 0);
  reset();
  await api.dispatchSoul("worker-01");
  assert.equal(calls[0][0], "/api/soul/dispatch");
  assert.deepEqual(JSON.parse(calls[0][1].body), { name: "worker-01" });
  assert.deepEqual(reloads, [["worker-01", true]]);
  assert.ok(api.soulEditHtml({}, { status: "pending", soul: "x" })
    .includes("已下发，等待确认"));
});
