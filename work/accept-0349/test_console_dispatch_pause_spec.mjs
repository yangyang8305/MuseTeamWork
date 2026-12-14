// #1309 重写 tests/test_console_dispatch_pause.mjs（B 类，src_asserts 21）。
// 规格（#363 前端）：成员暂停派活后——判定读 state.agents 的
// dispatchPaused（缺失/未知按未停派）；派发与改派下拉标注「停派中」
// 且选项禁用（停派优先于离线）；默认派发目标跳过停派成员、优先
// 模板职位、无可用者返回 null，绝不默认选中停派成员；模板派发与
// 手动改派提交前拦截停派成员且不发请求；详情开关经确认后调
// POST /api/member/dispatch-pause 翻转状态；成员墙照常显示停派
// 成员并加「停派中」标记，不隐藏。原测试绑死 #363 历史文件
// （console-v27-pause.html 等四件＋stub_ports），对现网 v191 根本
// 跑不起来，且 A5/A7 为源码字面量与 diff 范围断言。本重写对现网
// console 实跑上述函数（桩 DOM/接口），期望手算构造（新成员名/
// 新时刻/新任务号）。服务端 B 部（409/持久化/自动改派）不在
// console 文件内，未搬运，见报告。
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
const html = loadHtml();
const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
const constLine = (n) => {
  const l = html.split("\n").find((x) => x.startsWith(`const ${n} = `));
  assert.ok(l, `常量 ${n} 应存在`);
  return l;
};
const ago = (min) => new Date(Date.now() - min * 60 * 1000).toISOString();
function makeApi() {
  const stub = { apiCalls: [], confirms: [], confirmOk: true, drawer: null,
    reloaded: [], refreshed: 0, renderedTpl: 0, vars: [],
    apiResult: { ok: true, status: 200, json: async () => ({}) } };
  const els = {};
  const mkEl = () => ({ innerHTML: "", textContent: "", value: "", disabled: false,
    style: {}, dataset: {}, classList: { add() {}, remove() {} },
    addEventListener() {}, querySelectorAll: () => [] });
  const documentStub = { querySelector: () => null, querySelectorAll: () => [] };
  const code = [escLine, constLine("TPL_MEMBERS"), constLine("LIVENESS_SILENT_MS"),
    "let state = null, tplProfiles = null, tplFilter = {}, templates = [];",
    "let profilePositions = ['财务', '技术', '管理'];",
    "let tplMember = {}, tplMsg = {}, tplVars = {}, tplTopic = {}, tplTopicOverride = {};",
    "const $ = (id) => els[id] || (els[id] = mkEl());",
    "const apiFetch = async (url, opt) => { stub.apiCalls.push([url, opt]); return stub.apiResult; };",
    "const dangerConfirm = (o) => { stub.confirms.push(o); return stub.confirmOk; };",
    "const loadMemberDetail = (n) => stub.reloaded.push(n);",
    "const openDrawer = (t, b) => { stub.drawer = { title: t, body: b }; };",
    "const closeDrawer = () => {};",
    "const taskTitleById = () => '桩任务';",
    "const refresh = async () => { stub.refreshed++; };",
    "const templateVars = () => stub.vars;",
    "const missingTplVars = () => [];",
    "const topicCheckSummary = () => ({ shown: '' });",
    "const renderTemplates = () => { stub.renderedTpl++; };",
    "const avatarHtml = () => '';",
    "const jst = (t) => 'JST';",
    "const fmtPct = (n) => (n == null ? '—' : n + '%');",
    "const fmtNum = (n) => String(n);",
    "const usageFreshness = () => 'fresh';",
    "const openMemberDetail = () => {};",
    ...["isDispatchPausedMember", "isSilentMember", "memberOptionLabel",
      "reassignTargetLabel", "tplMemberPosition", "tplVisibleMembers",
      "tplDefaultMember", "toggleDispatchPause", "reassignTargets",
      "openReassign", "submitReassign", "dispatchTemplate", "renderAgents",
    ].map((n) => extractFn(html, n)),
    "return { isDispatchPausedMember, memberOptionLabel, reassignTargetLabel,",
    "  tplDefaultMember, toggleDispatchPause, openReassign, submitReassign,",
    "  dispatchTemplate, renderAgents,",
    "  setState(v) { state = v; }, setProfiles(p) { tplProfiles = p; },",
    "  setTemplates(t) { templates = t; }, setTplMember(v) { tplMember = v; },",
    "  getTplMsg() { return tplMsg; } };",
  ].join("\n");
  const api = new Function("stub", "els", "mkEl", "document", code)(
    stub, els, mkEl, documentStub);
  api.stub = stub; api.els = els;
  return api;
}
const agents = (list) => ({ agents: list, usage: { members: [] } });

test("判定与标注：停派读 dispatchPaused，缺失/未知/无状态按未停派，停派优先于离线", () => {
  const api = makeApi();
  api.setState(agents([
    { name: "alpha", lastSeenAt: ago(1), dispatchPaused: true },
    { name: "beta", lastSeenAt: ago(1), dispatchPaused: false },
    { name: "gamma", lastSeenAt: ago(90) },
    { name: "delta", lastSeenAt: ago(90), dispatchPaused: true },
    { name: "epsilon", lastSeenAt: "不是时间" },
  ]));
  assert.equal(api.isDispatchPausedMember("alpha"), true);
  assert.equal(api.isDispatchPausedMember("beta"), false);
  assert.equal(api.isDispatchPausedMember("gamma"), false, "老数据无字段按未停派");
  assert.equal(api.isDispatchPausedMember("nobody"), false);
  assert.equal(api.memberOptionLabel("alpha"), "alpha（停派中）");
  assert.equal(api.memberOptionLabel("beta"), "beta");
  assert.equal(api.memberOptionLabel("gamma"), "gamma（离线）", "静默超 30 分钟标离线");
  assert.equal(api.memberOptionLabel("delta"), "delta（停派中）", "停派优先于离线");
  assert.equal(api.memberOptionLabel("epsilon"), "epsilon（离线）", "坏时刻按离线不崩");
  assert.equal(api.reassignTargetLabel("alpha"), "alpha（停派中）");
  assert.equal(api.reassignTargetLabel("gamma"), "gamma", "改派下拉只标停派");
  api.setState(null);
  assert.equal(api.isDispatchPausedMember("alpha"), false, "无状态不崩");
});

test("默认目标：跳过停派、优先职位、全停派/空名单返回 null、绝不选中停派者", () => {
  const api = makeApi();
  api.setState(agents([
    { name: "worker-01", dispatchPaused: true },
    { name: "worker-02", dispatchPaused: false },
  ]));
  api.setProfiles(null);
  assert.equal(api.tplDefaultMember(null, ["worker-01", "worker-02"]), "worker-02");
  assert.equal(api.tplDefaultMember({ position: "" }, ["worker-02", "worker-01"]), "worker-02");
  api.setState(agents([
    { name: "worker-01", dispatchPaused: true },
    { name: "worker-02", dispatchPaused: true },
  ]));
  assert.equal(api.tplDefaultMember(null, ["worker-01", "worker-02"]), null, "全停派无默认");
  assert.equal(api.tplDefaultMember(null, []), null, "空名单无默认");
  // 职位优先：该职位首位停派、次位可用，即使名单里别职位排更前也选次位
  api.setState(agents([
    { name: "worker-01", dispatchPaused: true },
    { name: "worker-02", dispatchPaused: false },
  ]));
  api.setProfiles([
    { name: "worker-01", position: "技术" },
    { name: "worker-02", position: "技术" },
  ]);
  assert.equal(api.tplDefaultMember({ position: "技术" }, ["worker-01", "worker-02"]), "worker-02");
  // 全员无该职位成员：返回 null（不随便派给别人）
  api.setProfiles([{ name: "worker-01", position: "财务" },
                   { name: "worker-02", position: "财务" }]);
  assert.equal(api.tplDefaultMember({ position: "技术" }, ["worker-01", "worker-02"]), null);
  // 该职位全停派而别职位可用：无论回退与否，绝不返回停派成员（规格不变量）
  api.setState(agents([
    { name: "worker-01", dispatchPaused: true },
    { name: "worker-02", dispatchPaused: false },
  ]));
  api.setProfiles([{ name: "worker-01", position: "技术" },
                   { name: "worker-02", position: "财务" }]);
  const hit = api.tplDefaultMember({ position: "技术" }, ["worker-01", "worker-02"]);
  assert.ok(hit === null || hit === "worker-02", `不得选中停派者，实际 ${hit}`);
});

test("详情开关：取消确认不发请求；确认暂停/恢复各发一次并刷新；失败有提示不刷新", async () => {
  const api = makeApi();
  api.stub.confirmOk = false;
  await api.toggleDispatchPause("alpha", true);
  assert.equal(api.stub.apiCalls.length, 0, "取消确认零请求");
  assert.equal(api.stub.confirms[0].action, "暂停派活");
  api.stub.confirmOk = true;
  await api.toggleDispatchPause("alpha", true);
  assert.equal(api.stub.apiCalls.length, 1);
  assert.equal(api.stub.apiCalls[0][0], "/api/member/dispatch-pause");
  assert.equal(api.stub.apiCalls[0][1].method, "POST");
  assert.deepEqual(JSON.parse(api.stub.apiCalls[0][1].body),
    { name: "alpha", paused: true, by: "console" });
  assert.deepEqual(api.stub.reloaded, ["alpha"]);
  await api.toggleDispatchPause("alpha", false);
  assert.deepEqual(JSON.parse(api.stub.apiCalls[1][1].body),
    { name: "alpha", paused: false, by: "console" });
  assert.equal(api.stub.confirms.at(-1).action, "恢复派活");
  api.stub.apiResult = { ok: false, status: 409, json: async () => ({ error: "member-dispatch-paused" }) };
  const before = api.stub.reloaded.length;
  await api.toggleDispatchPause("alpha", true);
  assert.match(api.els["dp-msg"].textContent, /提交失败/);
  assert.equal(api.stub.reloaded.length, before, "失败不假装刷新成功");
});

test("改派：下拉排除本人与 console、停派选项禁用；提交拦截停派/空原因/取消确认", async () => {
  const api = makeApi();
  api.setState(agents([
    { name: "alpha", dispatchPaused: false },
    { name: "beta", dispatchPaused: true },
    { name: "gamma", dispatchPaused: false },
    { name: "console", dispatchPaused: false },
  ]));
  api.openReassign(4242, "alpha");
  const body = api.stub.drawer.body;
  assert.ok(!body.includes('value="alpha"'), "不含当前成员");
  assert.ok(!body.includes('value="console"'), "不含 console");
  assert.match(body, /<option value="beta" disabled>beta（停派中）<\/option>/);
  assert.match(body, /<option value="gamma">gamma<\/option>/);
  // 陈旧选择指向停派者：提交前拦截，零请求
  api.els["reassign-target"] ??= { value: "", textContent: "" };
  api.els["reassign-msg"] ??= { value: "", textContent: "" };
  api.els["reassign-target"].value = "beta";
  api.els["reassign-reason"].value = "换人做";
  await api.submitReassign(4242);
  assert.match(api.els["reassign-msg"].textContent, /已暂停派活，无法改派/);
  assert.equal(api.stub.apiCalls.length, 0);
  // 空原因拦截
  api.els["reassign-target"].value = "gamma";
  api.els["reassign-reason"].value = "   ";
  await api.submitReassign(4242);
  assert.match(api.els["reassign-msg"].textContent, /原因/);
  assert.equal(api.stub.apiCalls.length, 0);
  // 取消确认拦截
  api.els["reassign-reason"].value = "换人做";
  api.stub.confirmOk = false;
  await api.submitReassign(4242);
  assert.equal(api.stub.apiCalls.length, 0, "取消确认零请求");
  // 正常改派：编码任务号、带目标与原因、成功刷新
  api.stub.confirmOk = true;
  api.stub.apiResult = { ok: true, status: 200, json: async () => ({ taskId: 4243 }) };
  await api.submitReassign(4242);
  assert.equal(api.stub.apiCalls.length, 1);
  assert.equal(api.stub.apiCalls[0][0], "/api/tasks/4242/reassign");
  assert.deepEqual(JSON.parse(api.stub.apiCalls[0][1].body),
    { agent: "gamma", reason: "换人做", by: "console" });
  assert.equal(api.stub.refreshed, 1);
});

test("模板派发：已选停派成员提交前拦截零请求；未停派正常派发", async () => {
  const api = makeApi();
  api.setState(agents([
    { name: "worker-01", dispatchPaused: true },
    { name: "worker-02", dispatchPaused: false },
  ]));
  api.setProfiles(null);
  api.setTemplates([{ id: 77, title: "桩模板", body: "正文" }]);
  api.setTplMember({ 77: "worker-01" });
  await api.dispatchTemplate(77);
  assert.match(api.getTplMsg()[77], /已暂停派活，无法派发/);
  assert.equal(api.stub.apiCalls.length, 0, "拦截不发请求");
  api.setTplMember({ 77: "worker-02" });
  api.stub.apiResult = { ok: true, status: 200, json: async () => ({ taskId: 9001 }) };
  await api.dispatchTemplate(77);
  assert.equal(api.stub.apiCalls.length, 1);
  assert.equal(api.stub.apiCalls[0][0], "/api/templates/77/dispatch");
  assert.deepEqual(JSON.parse(api.stub.apiCalls[0][1].body), { assignee: "worker-02" });
  assert.match(api.getTplMsg()[77], /已派发给 worker-02：新任务 #9001/);
});

test("回归：成员墙照常显示停派成员并标记，不隐藏、不误标他人", () => {
  const api = makeApi();
  api.setState({ agents: [
    { name: "alpha", role: "worker", present: true, dispatchPaused: true, currentTasks: [] },
    { name: "beta", role: "worker", present: true, dispatchPaused: false, currentTasks: [] },
  ], usage: { members: [], asof: "2026-12-14T00:00:00Z" } });
  api.renderAgents();
  const wall = api.els["agents"].innerHTML;
  assert.ok(wall.includes("alpha") && wall.includes("beta"), "停派成员照常显示");
  assert.equal((wall.match(/停派中/g) || []).length, 1, "只标停派者一处");
});
