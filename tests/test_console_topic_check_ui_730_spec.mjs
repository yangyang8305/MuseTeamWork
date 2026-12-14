// #1297 重写 tests/test_console_topic_check_ui_730.mjs（B 类，src_asserts 26）。
// 规格（#730 模板派发前主题查重）：代入标题调 GET /api/topic-check；
// 放行/拦截（含命中摘要与仍要派发）/未就绪/待输入四态；被拦未越过
// 不派发，显式越过派发带 topicCheckOverride 且只对本次有效；接口
// 失败未就绪但仍可派发；空标题不调接口；标题变重查、同标题不重复查。
// 原测试钉死 v84/v86 基线文件与 diff 纯新增、#701 标题字面量，且桩
// fetch 已与现行 apiFetch 脱节，对 v191 多项红。本重写以新构造标题/
// 命中实跑现行函数，期望手算。renderTemplates 整卡渲染未搬运。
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
function sliceBetween(src, a, b) {
  const i = src.indexOf(a), j = src.indexOf(b, i);
  assert.ok(i >= 0 && j > i, `片段 ${a} 应存在`);
  return src.slice(i, j);
}

function makeUi(fetchImpl) {
  const html = loadHtml();
  const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
  const constLine = (n) => html.split("\n").find((l) => l.startsWith(`const ${n} = `));
  assert.ok(escLine && constLine("TPL_MEMBERS") && constLine("TEMPLATE_VAR_RE"));
  const calls = [];
  const apiFetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    return fetchImpl(url, opts);
  };
  const code = [escLine, constLine("TPL_MEMBERS"), constLine("TEMPLATE_VAR_RE"),
    "let state = { agents: [{ name: 'worker-01', lastSeenAt: new Date().toISOString() },",
    "  { name: 'worker-02', lastSeenAt: new Date().toISOString() }] };",
    "let templates = null; let tplMember = {}; let tplMsg = {};",
    "let tplVars = {}; let tplTopic = {}; let tplTopicOverride = {};",
    "let tplTopicTimer = {}; let tplFilter = {}; let tplProfiles = null;",
    "const renderTemplates = () => {};",
    ...["templateVars", "missingTplVars", "tplSubstitutedTitle",
      "topicCheckSummary", "tplTopicLineHtml", "bindTopicOverride",
      "refreshTopicLine", "runTopicCheck", "scheduleTopicCheck",
      "isDispatchPausedMember", "tplVisibleMembers", "tplMemberPosition",
      "tplDefaultMember", "dispatchTemplate",
    ].map((n) => extractFn(html, n)),
    "return { runTopicCheck, scheduleTopicCheck, dispatchTemplate,",
    "  tplTopicLineHtml, topicCheckSummary, tplSubstitutedTitle,",
    "  setTemplates: (v) => { templates = v; },",
    "  setVars: (v) => { tplVars = v; },",
    "  setOverride: (v) => { tplTopicOverride = v; },",
    "  getTopic: () => tplTopic, getOverride: () => tplTopicOverride,",
    "  getMsg: () => tplMsg, setMember: (id, m) => { tplMember[id] = m; } };",
  ].join("\n");
  const doc = { querySelector: () => null, querySelectorAll: () => [],
    createElement: () => ({}) };
  const api = new Function("apiFetch", "document", code)(apiFetch, doc);
  return { ...api, calls };
}
const okJson = (data) => ({ ok: true, status: 200, json: async () => data });
// 构造命中：任务 2 处 + 仓库 3 处 = 手算总数 5；标题含 HTML 验转义。
const BLOCK = { decision: "block",
  task_hits: [{ id: 41, matched: ["alpha", "beta"] }, { id: 42, matched: ["alpha"] }],
  task_total: 2,
  repo_hits: [{ path: "x-<script>.mjs", matched: ["alpha"] }],
  repo_total: 3 };
const ALLOW = { decision: "allow", task_hits: [], task_total: 0,
  repo_hits: [], repo_total: 0 };
function router(map) {
  return (url) => {
    if (String(url).startsWith("/api/topic-check?title="))
      return okJson(map(decodeURIComponent(String(url).split("title=")[1])));
    if (String(url).includes("/dispatch")) return okJson({ taskId: 777 });
    throw new Error("unexpected " + url);
  };
}
const TPLS = [
  { id: 5, name: "甲", title: "重复主题甲", body: "正文甲", position: "" },
  { id: 6, name: "乙", title: "全新主题 {{thing}}", body: "正文 {{thing}}", position: "" },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
test("四态与摘要：拦截含手算总数/命中且转义，放行/待输入区分", async () => {
  const ui = makeUi(router((t) => (t === "重复主题甲" ? BLOCK : ALLOW)));
  ui.setTemplates(TPLS);
  assert.ok(ui.tplTopicLineHtml(TPLS[0]).includes("输入标题后自动查重预检"), "待输入态");
  await ui.runTopicCheck(5);
  assert.equal(ui.getTopic()[5].state, "block");
  assert.equal(decodeURIComponent(ui.calls[0].url.split("title=")[1]), "重复主题甲");
  const line = ui.tplTopicLineHtml(TPLS[0]);
  assert.ok(line.includes("拦截") && line.includes("#41") && line.includes("等 5 处"),
    "总数手算 2+3=5: " + line);
  assert.ok(line.includes("alpha") && line.includes("仍要派发"));
  assert.ok(!line.includes("<script>") && line.includes("&lt;script&gt;"), "命中路径转义");
  const s = ui.topicCheckSummary(BLOCK);
  assert.equal(s.total, 5);
  ui.setVars({ 6: { thing: "zeta" } });
  await ui.runTopicCheck(6);
  assert.equal(ui.getTopic()[6].state, "allow");
  const allowLine = ui.tplTopicLineHtml(TPLS[1]);
  assert.ok(allowLine.includes("预检放行") && !allowLine.includes("拦截"));
});
test("派发门：被拦未越过不派发，越过带标记且只用一次", async () => {
  const ui = makeUi(router(() => BLOCK));
  ui.setTemplates(TPLS); ui.setMember(5, "worker-01");
  await ui.runTopicCheck(5);
  const n = ui.calls.length;
  await ui.dispatchTemplate(5);
  assert.equal(ui.calls.length, n, "被拦未越过不得调任何接口");
  assert.ok((ui.getMsg()[5] || "").includes("拦截"));
  ui.setOverride({ 5: true });
  await ui.dispatchTemplate(5);
  const disp = ui.calls.filter((c) => String(c.url).includes("/dispatch"));
  assert.equal(disp.length, 1);
  const body = JSON.parse(disp[0].opts.body);
  assert.equal(body.topicCheckOverride, true);
  assert.equal(body.assignee, "worker-01");
  assert.equal(ui.getOverride()[5], undefined, "越过只对本次有效");
  assert.ok((ui.getMsg()[5] || "").includes("777"));
});
test("负面：接口失败未就绪仍可派发，空标题不调接口", async () => {
  const ui = makeUi((url) => {
    if (String(url).startsWith("/api/topic-check")) throw new Error("boom");
    if (String(url).includes("/dispatch")) return okJson({ taskId: 778 });
    throw new Error("unexpected " + url);
  });
  ui.setTemplates(TPLS); ui.setMember(5, "worker-01");
  await ui.runTopicCheck(5);
  assert.equal(ui.getTopic()[5].state, "unavailable");
  const line = ui.tplTopicLineHtml(TPLS[0]);
  assert.ok(line.includes("预检未就绪") && line.includes("仍可派发"));
  await ui.dispatchTemplate(5);
  assert.equal(ui.calls.filter((c) => String(c.url).includes("/dispatch")).length, 1);
  const ui2 = makeUi(router(() => ALLOW));
  ui2.setTemplates([{ id: 7, name: "空", title: "{{thing}}", body: "空 {{thing}}", position: "" }]);
  ui2.setVars({ 7: { thing: "  " } });
  await ui2.runTopicCheck(7);
  assert.equal(ui2.calls.length, 0, "空标题不调接口");
  assert.equal(ui2.getTopic()[7], undefined);
});
test("重查：标题变才重查，同标题调度不重复查", async () => {
  const seen = [];
  const ui = makeUi(router((t) => { seen.push(t); return ALLOW; }));
  ui.setTemplates(TPLS);
  ui.setVars({ 6: { thing: "one" } });
  await ui.runTopicCheck(6);
  assert.deepEqual(seen, ["全新主题 one"]);
  ui.scheduleTopicCheck(6);
  await sleep(450);
  assert.equal(seen.length, 1, "同标题不重复查");
  ui.setVars({ 6: { thing: "two" } });
  ui.scheduleTopicCheck(6);
  await sleep(450);
  assert.deepEqual(seen, ["全新主题 one", "全新主题 two"]);
});
