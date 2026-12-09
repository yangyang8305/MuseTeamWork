// test_console_topic_check_ui_730.mjs — 任务 #730 模板派发前主题查重预检提示（界面）。
// 测交付件 console.html（基线 console-v84.html + #730 改动）：模板卡片内预检
// 提示行（放行／拦截＋命中摘要／未就绪／待输入四态）、输入标题时实时调
// GET /api/topic-check、被拦未越过不派发、显式越过后派发调用带
// topicCheckOverride 标记、接口失败时提示未就绪且表单仍可用。
// 覆盖：#701 同款标题拦截且命中含 #701 自身、新标题放行、越过后派发带标记、
// 接口失败未就绪且表单可用、空标题不调接口、改标题重查、基线对照、语法与
// diff 范围（只动模板派发相关处，纯新增）。
// 运行：node --test tests/test_console_topic_check_ui_730.mjs
// 仓库布局默认测 console-v86.html（#730 交付版），基线 console-v84.html；
// CONSOLE_HTML / CONSOLE_BASELINE 可指定另一份 HTML。
// （在 task-730 目录下；CONSOLE_HTML / CONSOLE_BASELINE 可指定另一份 HTML 跑
// 同一套用例：跑 v84 基线应至少 7 项失败。只用 Node 自带测试器与本地桩，
// 不连现网、不读真实凭证文件。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console-v86.html");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "console-v84.html");
const HTML = fs.readFileSync(HTML_PATH, "utf8");
let BASELINE = null;
try { BASELINE = fs.readFileSync(BASELINE_PATH, "utf8"); } catch { /* 基线不在身边时跳过还原对照 */ }

const scriptMatch = HTML.match(/<script>\n([\s\S]*?)\n<\/script>/);
assert.ok(scriptMatch, "内联 script 块可抽出");
const script = scriptMatch[1];

function extractFn(src, name) {
  let start = src.indexOf("function " + name + "(");
  if (start < 0) return null;
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith("const " + name + " = "));
  return line || null;
}

const FN_NAMES = ["templateVars", "missingTplVars", "tplSubstitutedTitle",
  "topicCheckSummary", "tplTopicLineHtml", "bindTopicOverride", "refreshTopicLine",
  "runTopicCheck", "scheduleTopicCheck", "tplVarBoxHtml", "tplExcerpt",
  "tplVisibleMembers", "tplDefaultMember", "tplMemberPosition", "memberOptionLabel",
  "isDispatchPausedMember", "isSilentMember", "tplPositionsList",
  "renderTemplates", "dispatchTemplate"];
const CONST_NAMES = ["esc", "TPL_MEMBERS", "TEMPLATE_VAR_RE", "LIVENESS_SILENT_MS"];
const fnParts = FN_NAMES.map((n) => extractFn(script, n));
const constParts = CONST_NAMES.map((n) => extractConst(script, n));
assert.ok(fnParts.every(Boolean), "待测函数均可抽出：" + FN_NAMES.filter((n, i) => !fnParts[i]).join("、"));
assert.ok(constParts.every(Boolean), "待测常量均可抽出");

// #701 同款标题（#729 README 给出的命中例）与一条新标题。
const TITLE_701 = "UI：总览页告警摘要区只留最高等级＋计数，其余折叠";
const TITLE_NEW = "控制台新增一个完全不重样的实验性小部件标题 xyz123";
const BLOCK_701 = {
  decision: "block", title: TITLE_701,
  topic_terms: ["alert", "collapse", "count", "overview", "summary", "ui"],
  repo_hits: [{ type: "repo", path: "test_console_alert_summary_collapse.mjs", where: "共享区", matched: ["alert", "collapse", "summary"] }],
  repo_total: 1,
  task_hits: [{ type: "task", id: 701, title: TITLE_701, matched: ["alert", "collapse", "count", "overview", "summary", "ui"] }],
  task_total: 1,
  generic_only: { repo_count: 0, task_count: 0, examples: [] },
};
const ALLOW_NEW = {
  decision: "allow", title: TITLE_NEW, topic_terms: ["xyz123"],
  repo_hits: [], repo_total: 0, task_hits: [], task_total: 0,
  generic_only: { repo_count: 0, task_count: 0, examples: [] },
};

// 沙箱构造：把桩 fetch/document/$ 与待测函数拼进同一 Function 作用域。
function build(fetchImpl) {
  const fetchCalls = [];
  const renderCalls = [];
  const replaced = [];
  const box = { innerHTML: "", querySelectorAll: () => [] };
  const docEls = {};
  const documentStub = {
    querySelector(sel) {
      // 预检提示行在 DOM 里：走就地刷新分支，不触发整页重渲染。
      if (String(sel).startsWith('[data-tpl-topic="')) {
        return { replaceWith(node) { replaced.push({ sel, node }); } };
      }
      return docEls[sel] || null;
    },
    querySelectorAll() { return []; },
    createElement() {
      const el = {};
      let html = "";
      Object.defineProperty(el, "innerHTML", {
        set(v) { html = v; el.firstChild = { outerHTML: v }; },
        get() { return html; },
      });
      return el;
    },
  };
  const okJson = (data) => ({ ok: true, status: 200, json: async () => data });
  const fetchStub = async (url, opts) => {
    fetchCalls.push({ url, opts });
    return fetchImpl(url, opts, okJson);
  };
  const factory = new Function("fetch", "document", "$", "setTimeout", "clearTimeout", [
    "let state = null;",
    "let templates = null;",
    "let tplMember = {};",
    "let tplMsg = {};",
    "let tplVars = {};",
    "let tplProfiles = null;",
    "let tplPositions = null;",
    "let tplFilter = {};",
    "let tplTopic = {};",
    "let tplTopicOverride = {};",
    "let tplTopicTimer = {};",
    "let profilePositions = ['财务', '技术', '管理', '秘书', '宣发'];",
    "let renderCalls = [];",
    "const __renderTemplates = null;",
    ...constParts, ...fnParts,
    // renderTemplates 被 dispatchTemplate 经 setMsg 调用：包一层记调用。
    "const __origRender = renderTemplates;",
    "renderTemplates = function(){ renderCalls.push(1); return __origRender(); };",
    "return { getState: () => state, setState(v){ state = v; },",
    "  getTemplates: () => templates, setTemplates(v){ templates = v; },",
    "  getTplMember: () => tplMember, getTplMsg: () => tplMsg,",
    "  getTplVars: () => tplVars, setTplVars(v){ tplVars = v; },",
    "  getTplTopic: () => tplTopic, getTplTopicOverride: () => tplTopicOverride,",
    "  setTplTopic(v){ tplTopic = v; }, setTplTopicOverride(v){ tplTopicOverride = v; },",
    "  esc, templateVars, tplSubstitutedTitle, topicCheckSummary, tplTopicLineHtml,",
    "  runTopicCheck, scheduleTopicCheck, refreshTopicLine, renderTemplates, dispatchTemplate,",
    "  renderCalls };",
  ].join("\n"));
  const $stub = (id) => (id === "tpl-list" ? box : null);
  const sandbox = factory(fetchStub, documentStub, $stub, setTimeout, clearTimeout);
  return { sandbox, fetchCalls, renderCalls, replaced, box, docEls, documentStub, okJson, fetchStub };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function twoTemplates() {
  return [
    { id: 1, name: "告警摘要折叠", title: TITLE_701, body: "把总览页告警摘要区折叠起来", position: "" },
    { id: 2, name: "新部件", title: "控制台新增一个完全不重样的实验性小部件标题 {{thing}}", body: "做一个新部件 {{thing}}", position: "" },
  ];
}
function topicFetch(map) {
  return (url, opts, okJson) => {
    if (String(url).startsWith("/api/topic-check?title=")) {
      const title = decodeURIComponent(String(url).split("title=")[1]);
      return okJson(map(title));
    }
    if (String(url).includes("/dispatch")) return okJson({ taskId: 9001 });
    throw new Error("unexpected fetch: " + url);
  };
}

// ---------- 1. #701 同款标题显示拦截与命中 ----------
test("1 #701 同款标题：预检拦截，命中含 #701 自身与命中词", async () => {
  const { sandbox, fetchCalls } = build(topicFetch((t) => (t === TITLE_701 ? BLOCK_701 : ALLOW_NEW)));
  sandbox.setTemplates(twoTemplates());
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }] });
  await sandbox.runTopicCheck(1);
  const st = sandbox.getTplTopic()[1];
  assert.equal(st.state, "block");
  assert.equal(fetchCalls.length, 1);
  assert.match(fetchCalls[0].url, /^\/api\/topic-check\?title=/);
  assert.equal(decodeURIComponent(fetchCalls[0].url.split("title=")[1]), TITLE_701);
  const line = sandbox.tplTopicLineHtml(sandbox.getTemplates()[0]);
  assert.match(line, /拦截/);
  assert.match(line, /#701/);
  assert.match(line, /命中/);
  assert.match(line, /仍要派发/);
});

// ---------- 2. 新标题显示放行 ----------
test("2 新标题：预检放行，提示含放行且无拦截", async () => {
  const { sandbox, fetchCalls } = build(topicFetch((t) => (t === TITLE_701 ? BLOCK_701 : ALLOW_NEW)));
  sandbox.setTemplates(twoTemplates());
  sandbox.setTplVars({ 2: { thing: "xyz123" } });
  await sandbox.runTopicCheck(2);
  const st = sandbox.getTplTopic()[2];
  assert.equal(st.state, "allow");
  assert.equal(fetchCalls.length, 1);
  const line = sandbox.tplTopicLineHtml(sandbox.getTemplates()[1]);
  assert.match(line, /预检放行/);
  assert.doesNotMatch(line, /拦截/);
});

// ---------- 3. 被拦未越过不派发 ----------
test("3 被拦未越过：点派发不调接口，提示拦截与越过方法", async () => {
  const { sandbox, fetchCalls } = build(topicFetch((t) => (t === TITLE_701 ? BLOCK_701 : ALLOW_NEW)));
  sandbox.setTemplates(twoTemplates());
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }] });
  sandbox.getTplMember()[1] = "worker-01";
  await sandbox.runTopicCheck(1);
  assert.equal(sandbox.getTplTopic()[1].state, "block");
  const nBefore = fetchCalls.length;
  await sandbox.dispatchTemplate(1);
  const dispatchCalls = fetchCalls.filter((c) => String(c.url).includes("/dispatch"));
  assert.equal(dispatchCalls.length, 0, "被拦未越过不得调派发接口");
  assert.equal(fetchCalls.length, nBefore, "除预检外不得多调接口");
  assert.match(sandbox.getTplMsg()[1] || "", /拦截/);
});

// ---------- 4. 越过后派发调用带越过标记 ----------
test("4 被拦已越过：派发调用带 topicCheckOverride 标记且成功", async () => {
  const { sandbox, fetchCalls } = build(topicFetch((t) => (t === TITLE_701 ? BLOCK_701 : ALLOW_NEW)));
  sandbox.setTemplates(twoTemplates());
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }] });
  sandbox.getTplMember()[1] = "worker-01";
  await sandbox.runTopicCheck(1);
  sandbox.setTplTopicOverride({ 1: true });
  await sandbox.dispatchTemplate(1);
  const dispatchCalls = fetchCalls.filter((c) => String(c.url).includes("/dispatch"));
  assert.equal(dispatchCalls.length, 1);
  const body = JSON.parse(dispatchCalls[0].opts.body);
  assert.equal(body.topicCheckOverride, true);
  assert.equal(body.assignee, "worker-01");
  assert.match(sandbox.getTplMsg()[1] || "", /已派发/);
  assert.equal(sandbox.getTplTopicOverride()[1], undefined, "越过只对本次派发有效");
});

// ---------- 5. 接口失败时提示未就绪且表单仍可用 ----------
test("5 接口失败：提示未就绪，派发不受拦", async () => {
  const { sandbox, fetchCalls } = build(async (url, opts, okJson) => {
    if (String(url).startsWith("/api/topic-check")) throw new Error("boom");
    if (String(url).includes("/dispatch")) return okJson({ taskId: 9002 });
    throw new Error("unexpected fetch: " + url);
  });
  sandbox.setTemplates(twoTemplates());
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }] });
  sandbox.getTplMember()[1] = "worker-01";
  await sandbox.runTopicCheck(1);
  assert.equal(sandbox.getTplTopic()[1].state, "unavailable");
  const line = sandbox.tplTopicLineHtml(sandbox.getTemplates()[0]);
  assert.match(line, /预检未就绪/);
  assert.match(line, /仍可派发/);
  await sandbox.dispatchTemplate(1);
  const dispatchCalls = fetchCalls.filter((c) => String(c.url).includes("/dispatch"));
  assert.equal(dispatchCalls.length, 1, "未就绪时表单仍可用");
});

// ---------- 6. 空标题不调接口 ----------
test("6 空标题：不调预检接口，提示行回待输入态", async () => {
  const { sandbox, fetchCalls } = build(topicFetch(() => ALLOW_NEW));
  sandbox.setTemplates([{ id: 3, name: "空", title: "{{thing}}", body: "空 {{thing}}", position: "" }]);
  sandbox.setTplVars({ 3: { thing: "" } });
  await sandbox.runTopicCheck(3);
  assert.equal(fetchCalls.length, 0);
  assert.equal(sandbox.getTplTopic()[3], undefined);
  const line = sandbox.tplTopicLineHtml(sandbox.getTemplates()[0]);
  assert.match(line, /输入标题后自动查重预检/);
});

// ---------- 7. 改标题重查 ----------
test("7 改标题重查：变量改动后新标题重新调接口", async () => {
  const seen = [];
  const { sandbox, fetchCalls } = build(topicFetch((t) => { seen.push(t); return t === TITLE_701 ? BLOCK_701 : ALLOW_NEW; }));
  sandbox.setTemplates(twoTemplates());
  await sandbox.runTopicCheck(2);
  assert.equal(seen.length, 1);
  sandbox.setTplVars({ 2: { thing: "换一个标题 abc" } });
  sandbox.scheduleTopicCheck(2);
  await sleep(500);
  assert.equal(seen.length, 2, "标题变了须重查");
  assert.match(seen[1], /换一个标题/);
  // 同标题再调度不重复查。
  sandbox.scheduleTopicCheck(2);
  await sleep(500);
  assert.equal(seen.length, 2, "同标题不得重复查");
});

// ---------- 8. 命中摘要拼法 ----------
test("8 命中摘要：任务命中与仓库命中拼成一行，总数超 3 显示等 N 处", () => {
  const { sandbox } = build(topicFetch(() => ALLOW_NEW));
  const s = sandbox.topicCheckSummary(BLOCK_701);
  assert.equal(s.total, 2);
  assert.match(s.shown, /#701/);
  assert.match(s.shown, /test_console_alert_summary_collapse\.mjs/);
  assert.match(s.matched, /collapse/);
  const many = { task_total: 5, repo_total: 2, task_hits: [{ id: 701, matched: ["a"] }], repo_hits: [] };
  assert.equal(sandbox.topicCheckSummary(many).total, 7);
});

// ---------- 9. 渲染接线：卡片含预检行，变量输入触发重查 ----------
test("9 渲染接线：模板卡片含预检提示行", async () => {
  const { sandbox, box } = build(topicFetch((t) => (t === TITLE_701 ? BLOCK_701 : ALLOW_NEW)));
  sandbox.setTemplates(twoTemplates());
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }] });
  sandbox.renderTemplates();
  assert.match(box.innerHTML, /data-tpl-topic="1"/);
  assert.match(box.innerHTML, /data-tpl-topic="2"/);
  assert.match(box.innerHTML, /输入标题后自动查重预检/);
  await sleep(600);
  assert.equal(sandbox.getTplTopic()[1].state, "block", "渲染后无变量标题自动预检");
});

// ---------- 10. 基线对照与语法、diff 范围 ----------
test("10 基线对照：v84 无预检代码；新版内联 JS 语法通过；diff 纯新增", () => {
  assert.ok(BASELINE, "基线 console-v84.html 在身边");
  for (const needle of ["tplTopic", "runTopicCheck", "topicCheckOverride", "topic-check", "tplSubstitutedTitle"]) {
    assert.doesNotMatch(BASELINE, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "基线不应含 " + needle);
    assert.match(HTML, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "新版须含 " + needle);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "730-check-"));
  const jsPath = path.join(tmp, "script.js");
  fs.writeFileSync(jsPath, script);
  const chk = spawnSync("node", ["--check", jsPath], { encoding: "utf8" });
  assert.equal(chk.status, 0, "node --check 通过：" + (chk.stderr || ""));
  const d = spawnSync("diff", [BASELINE_PATH, HTML_PATH], { encoding: "utf8" });
  const removed = d.stdout.split("\n").filter((l) => l.startsWith("< "));
  assert.equal(removed.length, 0, "diff 不得删基线行，实测删了 " + removed.length + " 行");
  fs.rmSync(tmp, { recursive: true, force: true });
});
