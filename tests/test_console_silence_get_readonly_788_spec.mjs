// #1409 重写 silence_get_readonly_788 原测试
// （C 类 0）。规格（前端侧）：静默列表加载只发
// GET /api/alerts/silence（纯读、无 body）；返回
// 非数组按空列表；渲染区分读取中/暂无/列表行
// （kind/agent 转义、缺 agent 为全部成员、取消
// 按钮带下标）；创建须选 kind，payload 含
// kind/hours、agent 空则省略；取消走 DELETE 带
// kind（有 agent 才带 agent）参数；失败提示不崩。
// 原测试绑 server-788/v95 基线跑真服务验 GET
// 不写文件；本重写抽现行 console 静默逻辑，
// 服务端纯读/过期清理未搬运（明说）。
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
const m = html.match(/function renderSilences\(\)\{[\s\S]*?\n\}\nasync function loadSilences[\s\S]*?\n\}\nasync function createSilence[\s\S]*?\n\}\nasync function cancelSilence[\s\S]*?\n\}/);
assert.ok(m, "静默逻辑块应存在");
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;")
  .replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function makeApi() {
  const els = new Map();
  const el = (id) => {
    if (!els.has(id)) els.set(id, { innerHTML: "", textContent: "",
      value: "", querySelectorAll: () => [] });
    return els.get(id);
  };
  const ctx = { els, el, fetches: [], respond: null, errors: [] };
  const fn = new Function("$", "apiFetch", "esc", "timeHtml",
    "showErrorState", "dangerConfirm",
    "let silences = null; let silKind = ''; let silReq = 0;\n"
    + m[0]
    + "\nreturn { renderSilences, loadSilences, createSilence,"
    + " cancelSilence, setSilences: (v) => { silences = v; },"
    + " getSilences: () => silences,"
    + " setSilKind: (v) => { silKind = v; } };");
  ctx.api = fn(el, async (url, opt) => {
      ctx.fetches.push({ url, opt });
      return ctx.respond(url, opt);
    }, esc, (t) => "T(" + t + ")",
    (id, o) => ctx.errors.push({ id, o }), () => true);
  return ctx;
}
const okJson = (d) => ({ ok: true, json: async () => d });

test("渲染三态：读取中、暂无、列表行转义", () => {
  const c = makeApi();
  c.api.renderSilences();
  assert.match(c.el("sil-list").innerHTML, /读取中/);
  c.api.setSilences([]);
  c.api.renderSilences();
  assert.match(c.el("sil-list").innerHTML, /暂无静默/);
  c.api.setSilences([{ kind: "<b>k</b>", agent: "", until: "U1" },
    { kind: "quota", agent: "worker-02", until: "U2" }]);
  c.api.renderSilences();
  const h = c.el("sil-list").innerHTML;
  assert.match(h, /&lt;b&gt;k&lt;\/b&gt;/);
  assert.match(h, /全部成员/);
  assert.match(h, /worker-02/);
  assert.match(h, /data-sil-cancel="0"/);
  assert.match(h, /data-sil-cancel="1"/);
});

test("加载只发 GET 纯读、无 body", async () => {
  const c = makeApi();
  c.respond = async () => okJson({ silences: [{ kind: "k" }] });
  await c.api.loadSilences();
  assert.equal(c.fetches.length, 1);
  assert.equal(c.fetches[0].url, "/api/alerts/silence");
  assert.equal(c.fetches[0].opt, undefined);
  assert.deepEqual(c.api.getSilences(), [{ kind: "k" }]);
});

test("返回非数组按空列表；读取失败提示不崩", async () => {
  const c = makeApi();
  c.respond = async () => okJson({ silences: "nope" });
  await c.api.loadSilences();
  assert.deepEqual(c.api.getSilences(), []);
  const c2 = makeApi();
  c2.respond = async () => ({ ok: false, status: 500,
    json: async () => ({}) });
  await c2.api.loadSilences();
  assert.equal(c2.errors.length, 1);
  assert.equal(c2.errors[0].id, "sil-list");
});

test("创建须选 kind，未选不提交", async () => {
  const c = makeApi();
  c.respond = async () => okJson({});
  await c.api.createSilence();
  assert.equal(c.fetches.length, 0);
  assert.match(c.el("sil-msg").textContent, /选 kind/);
});

test("创建 payload：agent 空省略、有则透传", async () => {
  const c = makeApi();
  c.api.setSilKind("workspace-quota");
  c.el("sil-hours").value = "2";
  c.el("sil-agent").value = "  ";
  c.respond = async (url, opt) => opt && opt.method === "POST"
    ? okJson({ ok: true }) : okJson({ silences: [] });
  await c.api.createSilence();
  const post = c.fetches.find((f) => f.opt && f.opt.method === "POST");
  assert.deepEqual(JSON.parse(post.opt.body),
    { kind: "workspace-quota", hours: 2 });
  const c2 = makeApi();
  c2.api.setSilKind("k");
  c2.el("sil-hours").value = "1";
  c2.el("sil-agent").value = " worker-01 ";
  c2.respond = c.respond;
  await c2.api.createSilence();
  const post2 = c2.fetches.find((f) => f.opt && f.opt.method === "POST");
  assert.deepEqual(JSON.parse(post2.opt.body),
    { kind: "k", hours: 1, agent: "worker-01" });
});

test("取消走 DELETE 带参数；下标无效不提交", async () => {
  const c = makeApi();
  c.api.setSilences([{ kind: "k1", agent: "worker-02" },
    { kind: "k2", agent: "" }]);
  c.respond = async (url, opt) => opt && opt.method === "DELETE"
    ? okJson({ ok: true }) : okJson({ silences: [] });
  await c.api.cancelSilence(9);
  assert.equal(c.fetches.length, 0);
  await c.api.cancelSilence(0);
  let del = c.fetches.find((f) => f.opt && f.opt.method === "DELETE");
  assert.equal(del.url, "/api/alerts/silence?kind=k1&agent=worker-02");
  c.fetches.length = 0;
  c.api.setSilences([{ kind: "k2", agent: "" }]);
  await c.api.cancelSilence(0);
  del = c.fetches.find((f) => f.opt && f.opt.method === "DELETE");
  assert.equal(del.url, "/api/alerts/silence?kind=k2");
});
