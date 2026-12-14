// test_385_frontend_unit.mjs — 任务 #385「v36 代码审查加全套测试」第 1 层：前端单体。
//
// 从 console-v36.html.dec 抽出内联 <script> 里的纯函数（渲染与格式化函数），
// 在沙箱里跑，含负面与边界用例。断言依据是接口约定与 ui-design.md 规范，
// 不照着现有输出抄答案。
//
// 运行：node --test test_385_frontend_unit.mjs（在 tests/ 目录下）
//   或：node --test tests/test_385_frontend_unit.mjs（在 task-385 目录下）
// 改坏验证：CONSOLE_V36_HTML=/tmp/xxx-mut.html node --test test_385_frontend_unit.mjs
//   （指向改坏后的 console 副本，见 run-frontend.log 末尾“改坏验证”小节）
//
// 依赖：Node >= 20（node:test、node:assert/strict，均为内置，无第三方包）。
// 基线：优先读同目录下的 console-v36.html.dec，若不存在则读 ../baseline/console-v36.html.dec；
//   也可用环境变量 CONSOLE_V36_HTML 显式指定路径（改坏验证用）。
// 只读基线，不写任何现网文件；不联网；不调用 bus。
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
function resolveBaseline() {
  if (process.env.CONSOLE_V36_HTML) return process.env.CONSOLE_V36_HTML;
  const sameDir = path.join(HERE, "console-v36.html.dec");
  if (fs.existsSync(sameDir)) return sameDir;
  const baselineDir = path.join(HERE, "..", "baseline", "console-v36.html.dec");
  if (fs.existsSync(baselineDir)) return baselineDir;
  throw new Error(
    "找不到基线文件 console-v36.html.dec：同目录 " + sameDir +
    " 与 ../baseline/console-v36.html.dec 均不存在；" +
    "可用环境变量 CONSOLE_V36_HTML 显式指定路径");
}
const UI_FILE = resolveBaseline();
const html = fs.readFileSync(UI_FILE, "utf8");
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
assert.ok(scriptMatch, "内联 script 块可抽出：" + UI_FILE);
const script = scriptMatch[1];

// ---------- 抽取：单行 const 与 function 声明（复用 #363 的套路） ----------
function extractConstLine(src, name) {
  const line = src.split("\n").find((l) => l.startsWith("const " + name + " = "));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf("function " + name + "(");
  if (start < 0) return null;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const CONST_ARROWS = ["esc", "jst", "ago", "secs", "fmtTs", "urgencyOf", "urgencyBadge",
  "avatarCache"];
const CONSTS = ["TPL_MEMBERS", "LIVENESS_SILENT_MS", "AUDIT_KIND", "TEMPLATE_VAR_RE",
  "CHART_COLORS", "CHART_FALLBACK"];
const FNS = ["avatarInitial", "avatarHtml", "fmtDur", "fmtUptime", "fmtBytes", "fmtDurMs",
  "eventLine", "boardMeta", "taskLine", "reassignTargets", "isDispatchPausedMember",
  "reassignTargetLabel", "memberOptionLabel", "isSilentMember", "auditKind",
  "templateVars", "missingTplVars", "tplVarBoxHtml", "tplMemberPosition",
  "tplVisibleMembers", "tplDefaultMember", "tplPositionsList", "currentIsoWeek",
  "reportFormatOf", "reportFileName", "reportUrl", "inboxOrder", "inboxView",
  "mergeInbox", "colorFor", "historySeries", "spikePoints", "usageSpikeHtml",
  "alertRowHtml", "boardFiltered", "wsSearchRel"];
const constParts = [...CONST_ARROWS, ...CONSTS].map((n) => extractConstLine(script, n));
const fnParts = FNS.map((n) => extractFn(script, n));
const missingConsts = [...CONST_ARROWS, ...CONSTS].filter((_, i) => !constParts[i]);
const missingFns = FNS.filter((_, i) => !fnParts[i]);
assert.ok(missingConsts.length === 0 && missingFns.length === 0,
  "纯函数可抽出；缺失 const: " + missingConsts.join(",") + "；缺失 fn: " + missingFns.join(","));

// 沙箱：复刻脚本顶部的可变全局（state/tplProfiles 等），供纯函数读写。
const sandbox = new Function([
  "let state = null;",
  "let tplProfiles = null;",
  "let tplFilter = {};",
  "let tplPositions = null;",
  "let tplVars = {};",
  "let profilePositions = ['财务', '技术', '管理', '秘书', '宣发'];",
  "let boardFilter = { agent: '', q: '' };",
  "let inboxWindow = [];",
  "let inboxFilter = '';",
  "let inboxPage = 0;",
  "let autoReassignedIds = new Set();",
  ...constParts, ...fnParts,
  "return { esc, jst, ago, secs, fmtTs, urgencyOf, urgencyBadge, avatarInitial, avatarHtml,",
  "  fmtDur, fmtUptime, fmtBytes, fmtDurMs, eventLine, boardMeta, taskLine, reassignTargets,",
  "  isDispatchPausedMember, reassignTargetLabel, memberOptionLabel, isSilentMember, auditKind,",
  "  templateVars, missingTplVars, tplVarBoxHtml, tplMemberPosition, tplVisibleMembers,",
  "  tplDefaultMember, tplPositionsList, currentIsoWeek, reportFormatOf, reportFileName,",
  "  reportUrl, inboxOrder, inboxView, mergeInbox, colorFor, historySeries, spikePoints,",
  "  usageSpikeHtml, alertRowHtml, boardFiltered, wsSearchRel,",
  "  setState(v){ state = v; }, setProfiles(p){ tplProfiles = p; },",
  "  setTplFilter(v){ tplFilter = v; }, setTplVars(v){ tplVars = v; },",
  "  setTplPositions(v){ tplPositions = v; },",
  "  setBoardFilter(v){ boardFilter = v; },",
  "  setInbox(w, f){ inboxWindow = w; inboxFilter = f || ''; },",
  "  getInbox(){ return inboxWindow; },",
  "  setAutoReassigned(ids){ autoReassignedIds = new Set(ids); } };",
].join("\n"))();

const NOW = new Date().toISOString();
const AGO_45M = new Date(Date.now() - 45 * 60 * 1000).toISOString();
const AGO_10M = new Date(Date.now() - 10 * 60 * 1000).toISOString();
function agentsState(pausedNames) {
  return { agents: [
    { name: "worker-01", lastSeenAt: NOW, dispatchPaused: pausedNames.includes("worker-01"), position: "技术" },
    { name: "worker-02", lastSeenAt: NOW, dispatchPaused: pausedNames.includes("worker-02"), position: "财务" },
    { name: "worker-03", lastSeenAt: AGO_45M, dispatchPaused: pausedNames.includes("worker-03") },
  ] };
}

// ---------- U1. esc：HTML 转义 ----------
test("U1 esc：转义 & < > \"，单引号不转义，null/undefined/数字按空串/字符串处理", () => {
  assert.equal(sandbox.esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;\'&lt;/a&gt;');
  assert.equal(sandbox.esc("it's"), "it's"); // 单引号不在转义表内：原文照出
  assert.equal(sandbox.esc(""), "");
  assert.equal(sandbox.esc(null), "");
  assert.equal(sandbox.esc(undefined), "");
  assert.equal(sandbox.esc(42), "42");
  assert.equal(sandbox.esc(true), "true");
  assert.equal(sandbox.esc("&amp;"), "&amp;amp;"); // 已转义过的再转义一次：不做幂等假设
  const long = "<b>".repeat(5000);
  const out = sandbox.esc(long);
  assert.equal(out.length, 5000 * "&lt;b&gt;".length);
  assert.ok(!out.includes("<b>"), "超长文本中无残留未转义标签");
  assert.equal(sandbox.esc("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");
});

// ---------- U2. jst / fmtTs：东京时间格式化 ----------
test("U2 jst：有效 ISO 转东京时间（UTC+9），空值返回破折号，非法日期不抛错", () => {
  assert.equal(sandbox.jst("2026-12-02T00:00:00.000Z"), "2026/12/2 09:00:00");
  assert.equal(sandbox.jst("2026-12-02T15:30:00+09:00"), "2026/12/2 15:30:00");
  assert.equal(sandbox.jst(null), "—");
  assert.equal(sandbox.jst(""), "—");
  assert.equal(sandbox.jst(undefined), "—");
  assert.doesNotThrow(() => sandbox.jst("not-a-date"));
  assert.equal(typeof sandbox.jst("not-a-date"), "string");
});
test("U2b fmtTs：空值返回空串而非破折号（与 jst 的约定不同），有效值同 jst", () => {
  assert.equal(sandbox.fmtTs(null), "");
  assert.equal(sandbox.fmtTs(""), "");
  assert.equal(sandbox.fmtTs(0), "");
  assert.equal(sandbox.fmtTs("2026-12-02T00:00:00.000Z"), "2026/12/2 09:00:00");
  assert.doesNotThrow(() => sandbox.fmtTs("garbage"));
});

// ---------- U3. ago / secs：相对时间与秒数 ----------
test("U3 ago：刚刚/分钟/小时三档，未来时间钳制为 0 秒前，空值破折号", () => {
  // 确定性：ago 内部读 Date.now() 并 Math.round 到秒。原写法用模块加载时
  // 捕获的 NOW 与实时 Date.now() 构造输入，断言时刻跨过 500ms 边界即翻档
  // （ago(NOW) 变「1 秒前」、59 秒输入变「1 分钟前」），全套偶发红。
  // 这里冻结 Date.now 到固定时刻，输入全部相对该时刻构造，断言与真实
  // 时钟无关；三档、钳制、空值断言保留，并补 60 秒/3600 秒整边界。
  const FIXED_NOW = Date.parse("2026-12-14T00:00:00.000Z");
  const realNow = Date.now;
  Date.now = () => FIXED_NOW;
  try {
    const at = (offsetMs) => new Date(FIXED_NOW + offsetMs).toISOString();
    assert.equal(sandbox.ago(null), "—");
    assert.equal(sandbox.ago(""), "—");
    assert.equal(sandbox.ago(at(0)), "0 秒前");
    assert.equal(sandbox.ago(at(60000)), "0 秒前"); // 未来时间钳制
    assert.equal(sandbox.ago(at(-59 * 1000)), "59 秒前");
    assert.equal(sandbox.ago(at(-60 * 1000)), "1 分钟前"); // 秒/分边界
    assert.equal(sandbox.ago(at(-90 * 1000)), "1 分钟前");
    assert.equal(sandbox.ago(at(-3600 * 1000)), "1 小时前"); // 分/时边界
    assert.equal(sandbox.ago(at(-2 * 3600 * 1000)), "2 小时前");
    assert.doesNotThrow(() => sandbox.ago("garbage"));
  } finally {
    Date.now = realNow;
  }
});
test("U3b secs：null 破折号，<60 秒直出，>=60 拆分分秒", () => {
  assert.equal(sandbox.secs(null), "—");
  assert.equal(sandbox.secs(undefined), "—");
  assert.equal(sandbox.secs(0), "0 秒");
  assert.equal(sandbox.secs(59), "59 秒");
  assert.equal(sandbox.secs(60), "1 分 0 秒");
  assert.equal(sandbox.secs(125), "2 分 5 秒");
  assert.equal(typeof sandbox.secs(-5), "string");
});

// ---------- U4. fmtDur / fmtDurMs：时长 ----------
test("U4 fmtDur：null/NaN/负数破折号；秒/分/时/天四档进位", () => {
  assert.equal(sandbox.fmtDur(null), "—");
  assert.equal(sandbox.fmtDur(undefined), "—");
  assert.equal(sandbox.fmtDur(NaN), "—");
  assert.equal(sandbox.fmtDur(-1), "—");
  assert.equal(sandbox.fmtDur(0), "0秒");
  assert.equal(sandbox.fmtDur(5000), "5秒");
  assert.equal(sandbox.fmtDur(59999), "59秒");
  assert.equal(sandbox.fmtDur(65000), "1分5秒");
  assert.equal(sandbox.fmtDur(3600000), "1小时0分");
  assert.equal(sandbox.fmtDur(90061000), "1天1小时");
  assert.equal(sandbox.fmtDur(30 * 86400000 + 3600000), "30天1小时");
  assert.equal(sandbox.fmtDur("60000"), "1分0秒"); // 数字字符串可参与运算
});
test("U4b fmtDurMs：分钟档/小时档/天档，48 小时为天档分界", () => {
  assert.equal(sandbox.fmtDurMs(null), "—");
  assert.equal(sandbox.fmtDurMs(-100), "—");
  assert.equal(sandbox.fmtDurMs(0), "0 分钟");
  assert.equal(sandbox.fmtDurMs(59 * 60000), "59 分钟");
  assert.equal(sandbox.fmtDurMs(60 * 60000), "1 小时 0 分");
  assert.equal(sandbox.fmtDurMs(90 * 60000), "1 小时 30 分");
  assert.equal(sandbox.fmtDurMs(47 * 3600000), "47 小时 0 分");
  assert.equal(sandbox.fmtDurMs(48 * 3600000), "2 天 0 小时");
  assert.equal(sandbox.fmtDurMs(49 * 3600000 + 30 * 60000), "2 天 1 小时");
});

// ---------- U5. fmtUptime / fmtBytes：百分比与字节 ----------
test("U5 fmtUptime：null/非数字/无穷大返回「暂无采样」，数字转一位小数百分比", () => {
  assert.equal(sandbox.fmtUptime(null), "暂无采样");
  assert.equal(sandbox.fmtUptime(undefined), "暂无采样");
  assert.equal(sandbox.fmtUptime(NaN), "暂无采样");
  assert.equal(sandbox.fmtUptime(Infinity), "暂无采样");
  assert.equal(sandbox.fmtUptime("abc"), "暂无采样");
  assert.equal(sandbox.fmtUptime(0), "0.0%");
  assert.equal(sandbox.fmtUptime(0.5), "50.0%");
  assert.equal(sandbox.fmtUptime(1), "100.0%");
  assert.equal(sandbox.fmtUptime("0.123"), "12.3%");
  assert.equal(sandbox.fmtUptime(1.234), "123.4%"); // 超过 100% 也照算，不钳制
});
test("U5b fmtBytes：非数字/负数/无穷大破折号；1024 进位，>=100 去小数", () => {
  assert.equal(sandbox.fmtBytes(null), "—");
  assert.equal(sandbox.fmtBytes("1024"), "—");
  assert.equal(sandbox.fmtBytes(-1), "—");
  assert.equal(sandbox.fmtBytes(Infinity), "—");
  assert.equal(sandbox.fmtBytes(NaN), "—");
  assert.equal(sandbox.fmtBytes(0), "0 B");
  assert.equal(sandbox.fmtBytes(1023), "1023 B");
  assert.equal(sandbox.fmtBytes(1024), "1.0 KB");
  assert.equal(sandbox.fmtBytes(1536), "1.5 KB");
  assert.equal(sandbox.fmtBytes(1048576), "1.0 MB");
  assert.equal(sandbox.fmtBytes(150 * 1024 * 1024), "150 MB");
  assert.equal(sandbox.fmtBytes(1024 ** 3), "1.0 GB");
  assert.equal(sandbox.fmtBytes(1024 ** 4), "1.0 TB");
  assert.equal(sandbox.fmtBytes(5 * 1024 ** 4), "5.0 TB"); // TB 为最大单位，不再进位
});

// ---------- U6. 头像 ----------
test("U6 avatarInitial：取首字去空白，空/空白/null 返回 ?", () => {
  assert.equal(sandbox.avatarInitial("worker-01"), "w");
  assert.equal(sandbox.avatarInitial("  张三 "), "张");
  assert.equal(sandbox.avatarInitial(""), "?");
  assert.equal(sandbox.avatarInitial("   "), "?");
  assert.equal(sandbox.avatarInitial(null), "?");
  assert.equal(sandbox.avatarInitial(undefined), "?");
});
test("U6b avatarHtml：有 url 出 img 且转义 src/alt，无 url 出占位 span，尺寸类正确", () => {
  const img = sandbox.avatarHtml("worker-01", "https://x/y.png?a=1&b=2", "lg");
  assert.ok(img.includes('<img class="avatar avatar--lg"'), img);
  assert.ok(img.includes('src="https://x/y.png?a=1&amp;b=2"'), img);
  assert.ok(img.includes('alt="worker-01的头像"'), img);
  const span = sandbox.avatarHtml("worker-01", null, "md");
  assert.ok(span.includes('<span class="avatar avatar--md"'), span);
  assert.ok(span.includes(">w</span>"), span);
  assert.equal(sandbox.avatarHtml("x", null, "sm").includes("avatar--sm"), true);
  assert.equal(sandbox.avatarHtml("x", null, "bogus").includes("avatar--sm"), true); // 未知尺寸回落 sm
  const evil = sandbox.avatarHtml('<img src=x onerror=alert(1)>', null);
  assert.ok(!evil.includes("<img src=x"), evil);
  assert.ok(evil.includes("&lt;img"), evil);
});

// ---------- U7. 紧急度与事件行 ----------
test("U7 urgencyOf/urgencyBadge：仅 urgency==='urgent' 算紧急，其余一律 normal/无徽标", () => {
  assert.equal(sandbox.urgencyOf({ urgency: "urgent" }), "urgent");
  assert.equal(sandbox.urgencyOf({ urgency: "normal" }), "normal");
  assert.equal(sandbox.urgencyOf({}), "normal");
  assert.equal(sandbox.urgencyOf(null), "normal");
  assert.equal(sandbox.urgencyOf({ urgency: "URGENT" }), "normal");
  assert.ok(sandbox.urgencyBadge({ urgency: "urgent" }).includes("紧急"));
  assert.equal(sandbox.urgencyBadge({ urgency: "normal" }), "");
  assert.equal(sandbox.urgencyBadge(null), "");
});
test("U7b eventLine：转义 actor/summary，缺 summary 回落 type，时间走 jst", () => {
  const line = sandbox.eventLine({ at: "2026-12-02T00:00:00.000Z", actor: "<b>chovy</b>", summary: "a & b" });
  assert.ok(line.includes("2026/12/2"), line);
  assert.ok(line.includes("&lt;b&gt;chovy&lt;/b&gt;"), line);
  assert.ok(line.includes("a &amp; b"), line);
  const fallback = sandbox.eventLine({ at: NOW, actor: "w1", type: "task.created" });
  assert.ok(fallback.includes("task.created"), fallback);
});

// ---------- U8. 看板元信息与任务行 ----------
test("U8 boardMeta：queued/claimed/done 三态文案，缺时间字段回落破折号", () => {
  assert.ok(sandbox.boardMeta({ status: "queued", assignee: "worker-01", createdAt: "2026-12-02T00:00:00.000Z" }).includes("指派 worker-01 · 派发 2026/12/2"));
  assert.ok(sandbox.boardMeta({ status: "claimed", assignee: "worker-02", claimedAt: "2026-12-02T00:00:00.000Z" }).includes("worker-02 · 领取 2026/12/2"));
  assert.equal(sandbox.boardMeta({ status: "claimed", assignee: "worker-02" }), "worker-02 · 领取 —");
  assert.equal(sandbox.boardMeta({ status: "done", assignee: "worker-01" }), "worker-01 · 完成 —");
  assert.ok(sandbox.boardMeta({ status: "done", assignee: "worker-01", completedAt: "2026-12-02T00:00:00.000Z" }).includes("完成 2026/12/2"));
  assert.ok(sandbox.boardMeta({ status: "queued", assignee: "<x>", createdAt: NOW }).includes("&lt;x&gt;"));
});
test("U8b taskLine：标题转义，改派按钮按 reassign 开关，已自动改派打徽标，结果块可空", () => {
  sandbox.setAutoReassigned([]);
  const t = { id: 7, title: "<b>hi</b>", assignee: "worker-01" };
  const noBtn = sandbox.taskLine(t, "meta", "", false);
  assert.ok(noBtn.includes("#7 &lt;b&gt;hi&lt;/b&gt;"), noBtn);
  assert.ok(!noBtn.includes("data-reassign"), noBtn);
  assert.ok(!noBtn.includes("task-card__result"), noBtn);
  const withBtn = sandbox.taskLine(t, "meta", "<i>r</i>", true);
  assert.ok(withBtn.includes('data-reassign="7"'), withBtn);
  assert.ok(withBtn.includes("task-card__result"), withBtn);
  sandbox.setAutoReassigned([7]);
  assert.ok(sandbox.taskLine(t, "meta", "", false).includes("已自动改派"));
  sandbox.setAutoReassigned([]);
  const claimed = sandbox.taskLine({ id: 8, title: "t", claimedBy: "worker-02", assignee: "worker-01" }, "m", "", true);
  assert.ok(claimed.includes('data-current="worker-02"'), claimed);
});

// ---------- U9. 停派与静默 ----------
test("U9 isDispatchPausedMember/memberOptionLabel/reassignTargetLabel：读 state，缺失按未停派", () => {
  sandbox.setState(agentsState(["worker-02"]));
  assert.equal(sandbox.isDispatchPausedMember("worker-02"), true);
  assert.equal(sandbox.isDispatchPausedMember("worker-01"), false);
  assert.equal(sandbox.isDispatchPausedMember("nobody"), false);
  assert.equal(sandbox.memberOptionLabel("worker-02"), "worker-02（停派中）");
  assert.equal(sandbox.memberOptionLabel("worker-01"), "worker-01");
  assert.equal(sandbox.memberOptionLabel("worker-03"), "worker-03（离线）"); // 静默 45 分钟
  assert.equal(sandbox.reassignTargetLabel("worker-02"), "worker-02（停派中）");
  assert.equal(sandbox.reassignTargetLabel("worker-01"), "worker-01");
  sandbox.setState(null);
  assert.equal(sandbox.isDispatchPausedMember("worker-02"), false);
  sandbox.setState({ agents: [{ name: "worker-01" }] }); // 老数据无该字段
  assert.equal(sandbox.isDispatchPausedMember("worker-01"), false);
});
test("U9b isSilentMember：无成员/无 lastSeenAt/非法时间算静默，30 分钟为界", () => {
  sandbox.setState({ agents: [] }); // 名单里没有该成员
  assert.equal(sandbox.isSilentMember("worker-01"), true);
  sandbox.setState(agentsState([])); // worker-03 最后出现 45 分钟前
  assert.equal(sandbox.isSilentMember("worker-03"), true);
  assert.equal(sandbox.isSilentMember("worker-01"), false); // worker-01 刚刚出现过
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: AGO_10M }] });
  assert.equal(sandbox.isSilentMember("worker-01"), false);
  sandbox.setState({ agents: [{ name: "worker-01", lastSeenAt: "garbage" }] });
  assert.equal(sandbox.isSilentMember("worker-01"), true);
  sandbox.setState({ agents: [{ name: "worker-01" }] });
  assert.equal(sandbox.isSilentMember("worker-01"), true);
  sandbox.setState(null);
  assert.equal(sandbox.isSilentMember("worker-01"), true);
});
test("U9c reassignTargets：state 优先且排除当前成员与 console，state 为空回落 TPL_MEMBERS", () => {
  sandbox.setState(agentsState([]));
  assert.deepEqual(sandbox.reassignTargets("worker-01"), ["worker-02", "worker-03"]);
  assert.deepEqual(sandbox.reassignTargets("worker-03"), ["worker-01", "worker-02"]);
  sandbox.setState({ agents: [{ name: "console" }, { name: "worker-01" }] });
  // state 候选排除当前成员与 console 后为空，回落 TPL_MEMBERS
  assert.deepEqual(sandbox.reassignTargets("worker-01"), ["worker-02"]);
  sandbox.setState({ agents: [] });
  assert.deepEqual(sandbox.reassignTargets("worker-01"), ["worker-02"]);
  sandbox.setState(null);
  // 注意：reassignTargets 未像 isDispatchPausedMember 那样防 state 为 null，
  // state 未加载时直接抛 TypeError（真实行为，v36 现状；页面上 state 先加载故不触发）。
  assert.throws(() => sandbox.reassignTargets("worker-01"), TypeError);
});

// ---------- U10. 审计分类 ----------
test("U10 auditKind：按 action 前缀分类，未知/空值归「其他操作」", () => {
  assert.equal(sandbox.auditKind("template.dispatch"), "模板派发");
  assert.equal(sandbox.auditKind("review.approved"), "评审决定");
  assert.equal(sandbox.auditKind("silence.created"), "告警静默");
  assert.equal(sandbox.auditKind("member.dispatch-paused"), "其他操作");
  assert.equal(sandbox.auditKind(""), "其他操作");
  assert.equal(sandbox.auditKind(null), "其他操作");
  assert.equal(sandbox.auditKind(undefined), "其他操作");
  assert.equal(sandbox.auditKind("template"), "模板派发"); // 无点号也按首段分
});

// ---------- U11. 模板变量 ----------
test("U11 templateVars：去重、按出现顺序、只认合法标识符", () => {
  assert.deepEqual(sandbox.templateVars("你好 {{name}}，{{ name }} 再见 {{name}}"), ["name"]);
  assert.deepEqual(sandbox.templateVars("{{a}} {{b_c1}} {{d2}}"), ["a", "b_c1", "d2"]);
  assert.deepEqual(sandbox.templateVars("{{123}} {{}} {{ a-b }} 无变量"), []);
  assert.deepEqual(sandbox.templateVars(""), []);
  assert.deepEqual(sandbox.templateVars(null), []);
  assert.deepEqual(sandbox.templateVars(undefined), []);
  assert.deepEqual(sandbox.templateVars(123), []); // 非字符串先 String() 化，无变量
});
test("U11b missingTplVars：空串/空白/null/undefined/缺失都算缺失，非对象 vals 视为空对象", () => {
  assert.deepEqual(sandbox.missingTplVars(["a", "b"], { a: "x", b: "" }), ["b"]);
  assert.deepEqual(sandbox.missingTplVars(["a", "b"], { a: "  ", b: null }), ["a", "b"]);
  assert.deepEqual(sandbox.missingTplVars(["a"], {}), ["a"]);
  assert.deepEqual(sandbox.missingTplVars(["a"], null), ["a"]);
  assert.deepEqual(sandbox.missingTplVars(["a"], "str"), ["a"]);
  assert.deepEqual(sandbox.missingTplVars([], { a: "x" }), []);
  assert.deepEqual(sandbox.missingTplVars(["a"], { a: 0 }), []); // 0 是合法值
});
test("U11c tplVarBoxHtml：无变量返回空串，有变量逐个出输入框且转义", () => {
  sandbox.setTplVars({});
  assert.equal(sandbox.tplVarBoxHtml({ id: "t1", body: "无变量正文" }), "");
  const box = sandbox.tplVarBoxHtml({ id: "t1", body: "派给 {{name}} 做 {{task}}" });
  assert.ok(box.includes('data-tpl-var="t1"'), box);
  assert.ok(box.includes('data-var-name="name"'), box);
  assert.ok(box.includes('data-var-name="task"'), box);
  sandbox.setTplVars({ t1: { name: '<script>' } });
  const filled = sandbox.tplVarBoxHtml({ id: "t1", body: "{{name}}" });
  assert.ok(filled.includes('value="&lt;script&gt;"'), filled);
  sandbox.setTplVars({});
});

// ---------- U12. 模板成员选择 ----------
test("U12 tplMemberPosition：档案优先，档案无职位回落 state.agents 的 position，都无为空串", () => {
  sandbox.setState(agentsState([]));
  sandbox.setProfiles([{ name: "worker-01", position: "秘书" }]);
  assert.equal(sandbox.tplMemberPosition("worker-01"), "秘书");
  assert.equal(sandbox.tplMemberPosition("worker-02"), "财务"); // 档案无，回落 state
  assert.equal(sandbox.tplMemberPosition("worker-03"), "");
  sandbox.setProfiles([{ name: "worker-01" }]); // 档案有但无职位
  assert.equal(sandbox.tplMemberPosition("worker-01"), "技术");
  sandbox.setProfiles(null);
  sandbox.setState(null);
  assert.equal(sandbox.tplMemberPosition("worker-01"), "");
});
test("U12b tplVisibleMembers/tplPositionsList：无筛选返回全部副本，有筛选按职位过滤", () => {
  sandbox.setState(agentsState([]));
  sandbox.setProfiles(null);
  sandbox.setTplFilter({});
  assert.deepEqual(sandbox.tplVisibleMembers("t1"), ["worker-01", "worker-02"]);
  sandbox.setTplFilter({ t1: "技术" });
  assert.deepEqual(sandbox.tplVisibleMembers("t1"), ["worker-01"]);
  sandbox.setTplFilter({ t1: "宣发" });
  assert.deepEqual(sandbox.tplVisibleMembers("t1"), []);
  sandbox.setTplFilter({});
  sandbox.setTplPositions(["A", "B"]);
  assert.deepEqual(sandbox.tplPositionsList(), ["A", "B"]);
  sandbox.setTplPositions([]);
  assert.deepEqual(sandbox.tplPositionsList(), ["财务", "技术", "管理", "秘书", "宣发"]);
  sandbox.setTplPositions(null);
  assert.deepEqual(sandbox.tplPositionsList(), ["财务", "技术", "管理", "秘书", "宣发"]);
});
test("U12c tplDefaultMember：无职位取首位未停派；有职位优先该职位；全停派/无该职位返回 null", () => {
  sandbox.setState(agentsState(["worker-02"]));
  sandbox.setProfiles(null);
  assert.equal(sandbox.tplDefaultMember(null, ["worker-01", "worker-02"]), "worker-01");
  assert.equal(sandbox.tplDefaultMember({ position: "财务" }, ["worker-01", "worker-02"]), "worker-01"); // 财务的 worker-02 停派，回落首位未停派
  sandbox.setState(agentsState([]));
  assert.equal(sandbox.tplDefaultMember({ position: "财务" }, ["worker-01", "worker-02"]), "worker-02");
  sandbox.setState(agentsState(["worker-01", "worker-02"]));
  assert.equal(sandbox.tplDefaultMember(null, ["worker-01", "worker-02"]), null);
  assert.equal(sandbox.tplDefaultMember({ position: "技术" }, ["worker-01", "worker-02"]), null);
  sandbox.setState(agentsState([]));
  assert.equal(sandbox.tplDefaultMember({ position: "宣发" }, ["worker-01", "worker-02"]), null); // 无人是该职位
  assert.equal(sandbox.tplDefaultMember(null, []), null);
});

// ---------- U13. 周报工具 ----------
test("U13 currentIsoWeek：ISO 周编号，跨年周归属新年，格式 YYYY-Www", () => {
  assert.equal(sandbox.currentIsoWeek(new Date(2026, 0, 1)), "2026-W01"); // 2026-01-01 周四
  assert.equal(sandbox.currentIsoWeek(new Date(2025, 11, 29)), "2026-W01"); // 2025-12-29 周一属 2026 年第 1 周
  assert.equal(sandbox.currentIsoWeek(new Date(2026, 0, 4)), "2026-W01"); // 周日仍属第 1 周
  assert.equal(sandbox.currentIsoWeek(new Date(2026, 0, 5)), "2026-W02");
  assert.equal(sandbox.currentIsoWeek(new Date(2026, 11, 2)), "2026-W49");
  assert.equal(sandbox.currentIsoWeek(new Date(2026, 11, 28)), "2026-W53");
  assert.match(sandbox.currentIsoWeek(), /^\d{4}-W\d{2}$/);
});
test("U13b reportFormatOf/reportFileName/reportUrl：按 Content-Type 识别格式，fallback 兜底 json", () => {
  assert.equal(sandbox.reportFormatOf("text/csv; charset=utf-8", "json"), "csv");
  assert.equal(sandbox.reportFormatOf("application/json", "csv"), "json");
  assert.equal(sandbox.reportFormatOf("TEXT/CSV", "json"), "csv");
  assert.equal(sandbox.reportFormatOf("text/html", "csv"), "csv");
  assert.equal(sandbox.reportFormatOf("text/html", "json"), "json");
  assert.equal(sandbox.reportFormatOf("", "csv"), "csv");
  assert.equal(sandbox.reportFormatOf(null, null), "json");
  assert.equal(sandbox.reportFormatOf(undefined, "bogus"), "json");
  assert.equal(sandbox.reportFileName("2026-W49", "csv"), "report-2026-W49.csv");
  assert.equal(sandbox.reportFileName("2026-W49", "json"), "report-2026-W49.json");
  assert.equal(sandbox.reportFileName("2026-W49", "xml"), "report-2026-W49.json"); // 非 csv 一律 json
  assert.equal(sandbox.reportUrl("2026-W49", "csv"), "/api/report?week=2026-W49&format=csv");
  assert.ok(sandbox.reportUrl("2026 W49", "json").includes("week=2026%20W49"));
});

// ---------- U14. 收件箱排序与合并 ----------
test("U14 inboxOrder：紧急优先，再按时间倒序，最后按 id 倒序", () => {
  const m = (id, urgency, createdAt) => ({ id, urgency, createdAt });
  const list = [
    m(1, "normal", "2026-12-02T00:00:00.000Z"),
    m(2, "urgent", "2026-12-01T00:00:00.000Z"),
    m(3, "urgent", "2026-12-02T00:00:00.000Z"),
    m(4, "normal", "2026-12-02T00:00:00.000Z"),
  ];
  assert.deepEqual([...list].sort(sandbox.inboxOrder).map((x) => x.id), [3, 2, 4, 1]);
  // 缺 createdAt 时回落 at 字段
  const a = { id: 5, at: "2026-12-02T01:00:00.000Z" };
  const b = { id: 6, at: "2026-12-02T00:00:00.000Z" };
  assert.ok(sandbox.inboxOrder(a, b) < 0);
});
test("U14b mergeInbox：按 id 去重、返回新增数、自动排序；inboxView 按筛选过滤", () => {
  sandbox.setInbox([], "");
  assert.equal(sandbox.mergeInbox([
    { id: 2, urgency: "normal", createdAt: "2026-12-02T00:00:00.000Z" },
    { id: 1, urgency: "urgent", createdAt: "2026-12-01T00:00:00.000Z" },
    { id: 2, urgency: "normal", createdAt: "2026-12-02T00:00:00.000Z" },
    null, { noId: true },
  ]), 2);
  assert.deepEqual(sandbox.getInbox().map((m) => m.id), [1, 2]); // 紧急在前
  assert.equal(sandbox.mergeInbox([{ id: 1, urgency: "urgent" }]), 0); // 重复不加
  assert.equal(sandbox.mergeInbox(null), 0);
  assert.equal(sandbox.mergeInbox([]), 0);
  sandbox.setInbox([
    { id: 1, urgency: "urgent" }, { id: 2, urgency: "normal" },
  ], "urgent");
  assert.deepEqual(sandbox.inboxView().map((m) => m.id), [1]);
  sandbox.setInbox([
    { id: 1, urgency: "urgent" }, { id: 2, urgency: "normal" },
  ], "");
  assert.deepEqual(sandbox.inboxView().map((m) => m.id), [1, 2]);
});

// ---------- U15. 图表与用量 ----------
test("U15 colorFor：已知成员走固定色，未知成员按下标轮换回落色", () => {
  assert.equal(sandbox.colorFor("worker-01", 0), "#3f6188");
  assert.equal(sandbox.colorFor("worker-02", 1), "#3e7a5f");
  assert.equal(sandbox.colorFor("worker-99", 0), "#a87f35");
  assert.equal(sandbox.colorFor("worker-99", 1), "#ac4b3e");
  assert.equal(sandbox.colorFor("worker-99", 2), "#3f6188");
  assert.equal(sandbox.colorFor("worker-99", 3), "#a87f35"); // 3 % 3 == 0 轮回
});
test("U15b historySeries：按成员分组、按时间排序、跳过非数字与坏条目", () => {
  assert.deepEqual(sandbox.historySeries(null), {});
  assert.deepEqual(sandbox.historySeries([]), {});
  const h = [
    { at: "2026-12-02T00:00:00.000Z", members: [
      { name: "worker-01", week_pct: 10 }, { name: "worker-02", week_pct: 20 } ] },
    { at: "2026-12-01T00:00:00.000Z", members: [
      { name: "worker-01", week_pct: 5 }, { name: "worker-02", week_pct: "x" } ] },
    null, "junk", { at: "bad-date", members: [{ name: "worker-01", week_pct: 7 }] },
  ];
  const s = sandbox.historySeries(h);
  assert.deepEqual(Object.keys(s).sort(), ["worker-01", "worker-02"]);
  assert.deepEqual(s["worker-01"].map((p) => p.v), [5, 10]); // 按时间升序
  assert.deepEqual(s["worker-02"].map((p) => p.v), [20]); // 字符串值被跳过
  // 扁平条目：顶层键即成员名
  const flat = sandbox.historySeries([{ at: "2026-12-02T00:00:00.000Z", "worker-01": 3 }]);
  assert.deepEqual(flat["worker-01"].map((p) => p.v), [3]);
});
test("U15c spikePoints：points > rise > delta > 文本解析，皆无返回 null", () => {
  assert.equal(sandbox.spikePoints(null), null);
  assert.equal(sandbox.spikePoints(undefined), null);
  assert.equal(sandbox.spikePoints({ points: 12 }), 12);
  assert.equal(sandbox.spikePoints({ rise: 8 }), 8);
  assert.equal(sandbox.spikePoints({ delta: 3 }), 3);
  assert.equal(sandbox.spikePoints({ points: 12, rise: 8 }), 12); // points 优先
  assert.equal(sandbox.spikePoints({ detail: "本周上涨 12.5 个百分点", title: "" }), 12.5);
  assert.equal(sandbox.spikePoints({ title: "上涨 7 个百分点" }), 7);
  assert.equal(sandbox.spikePoints({ detail: "无数字" }), null);
  assert.equal(sandbox.spikePoints({}), null);
});
test("U15d usageSpikeHtml：只取 warning 级「用量突增」，空列表给空状态文案", () => {
  assert.equal(sandbox.usageSpikeHtml([]), '<span class="text-dim">本周用量无突增</span>');
  assert.equal(sandbox.usageSpikeHtml(null), '<span class="text-dim">本周用量无突增</span>');
  const out = sandbox.usageSpikeHtml([
    { level: "warning", kind: "用量突增", agent: "<x>", points: 12 },
    { level: "critical", kind: "用量突增", agent: "worker-01" },
    { level: "warning", kind: "其他告警", agent: "worker-01" },
  ]);
  assert.ok(out.includes("用量突增"), out);
  assert.ok(out.includes("&lt;x&gt;"), out);
  assert.ok(out.includes("本周用量上涨 12 个百分点"), out);
  assert.ok(!out.includes("其他告警"), out);
});

// ---------- U16. 告警行 ----------
test("U16 alertRowHtml：critical 标严重其余标注意，taskId 缺失为破折号，count 缺省 1", () => {
  const row = sandbox.alertRowHtml({
    kind: "<静默>", agent: "worker-01", level: "critical", taskId: 42,
    count: 3, firstSeen: "2026-12-02T00:00:00.000Z", lastSeen: "2026-12-02T01:00:00.000Z",
  }, "已持续 1 小时");
  assert.ok(row.includes("&lt;静默&gt;"), row);
  assert.ok(row.includes("严重"), row);
  assert.ok(row.includes("任务 #42"), row);
  assert.ok(row.includes("出现 3 次"), row);
  assert.ok(row.includes("2026/12/2"), row);
  assert.ok(row.includes("已持续 1 小时"), row);
  const row2 = sandbox.alertRowHtml({ kind: "k", agent: "a", level: "warning" }, "x");
  assert.ok(row2.includes("注意"), row2);
  assert.ok(row2.includes("任务 #") === false, row2);
  assert.ok(row2.includes("出现 1 次"), row2);
});

// ---------- U17. 看板筛选与工作区路径 ----------
test("U17 boardFiltered：agent 或 q 任一非空即算已筛选", () => {
  sandbox.setBoardFilter({ agent: "", q: "" });
  assert.equal(sandbox.boardFiltered(), false);
  sandbox.setBoardFilter({ agent: "worker-01", q: "" });
  assert.equal(sandbox.boardFiltered(), true);
  sandbox.setBoardFilter({ agent: "", q: "x" });
  assert.equal(sandbox.boardFiltered(), true);
  sandbox.setBoardFilter({ agent: "worker-01", q: "x" });
  assert.equal(sandbox.boardFiltered(), true);
  sandbox.setBoardFilter({ agent: "", q: "" });
});
test("U17b wsSearchRel：path 优先，其次 dir/name，最后 name", () => {
  assert.equal(sandbox.wsSearchRel({ path: "a/b.txt" }), "a/b.txt");
  assert.equal(sandbox.wsSearchRel({ dir: "a", name: "b.txt" }), "a/b.txt");
  assert.equal(sandbox.wsSearchRel({ name: "b.txt" }), "b.txt");
  assert.equal(sandbox.wsSearchRel({ dir: "", name: "b.txt" }), "b.txt");
});

// ---------- U18. 语法与 ui-design.md 令牌 ----------
test("U18 内联 JS 语法通过", () => {
  const tmpJs = path.join(os.tmpdir(), "task-385-inline-check.tmp.js");
  fs.writeFileSync(tmpJs, script);
  try {
    const chk = spawnSync("node", ["--check", tmpJs], { encoding: "utf8" });
    assert.equal(chk.status, 0, chk.stderr || "");
  } finally { fs.unlinkSync(tmpJs); }
});
test("U18b 设计令牌：浅色雾蓝灰令牌齐全，无旧深色外壳残留，数字等宽生效", () => {
  // ui-design.md 第二节：--bg #f3f5f7、--accent #3f6188、color-scheme: light、tabular-nums
  assert.ok(html.includes("--bg:#f3f5f7"), "页面底色令牌 --bg:#f3f5f7");
  assert.ok(html.includes("--accent:#3f6188"), "强调色令牌 --accent:#3f6188");
  assert.ok(html.includes("color-scheme: light"), ":root 声明 color-scheme: light");
  assert.ok(html.includes("tabular-nums"), "数字列 font-variant-numeric: tabular-nums");
  assert.ok(!html.includes("rgba(12,12,21"), "旧深色外壳 rgba(12,12,21,…) 已清零");
  assert.ok(!html.includes("#0c0c15"), "无近黑硬编码色 #0c0c15");
  // 状态色走浅底令牌：--ok/--warn/--bad 均存在
  assert.ok(html.includes("--ok:"), "状态色 --ok 存在");
  assert.ok(html.includes("--warn:"), "状态色 --warn 存在");
  assert.ok(html.includes("--bad:"), "状态色 --bad 存在");
});
test("U18c 导航结构：11 个 nav tab 与 11 个 pane 一一对应（member 为详情页不计入导航）", () => {
  const tabs = [...html.matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]);
  const panes = [...html.matchAll(/data-pane="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabs, ["overview", "alerts", "audit", "board", "review", "inbox",
    "project", "outputs", "workspace", "usage", "diagnosis"]);
  assert.equal(tabs.length, 11);
  assert.ok(tabs.every((t) => panes.includes(t)), "每个导航 tab 都有对应 pane");
  assert.ok(panes.includes("member"), "成员详情 pane 存在");
});
