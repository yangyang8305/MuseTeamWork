// test_console_thread_stale_ui.mjs — 任务 #747 频道讨论串停滞提醒（界面）。
// 测交付件 console.html（基线 work/console-v86.html + #747 改动）：频道视图里
// stale 的串显示「停滞」标记（文字＋静默时长，如“停滞 26 小时”，复用既有
// .badge--warn 琥珀徽标，不用大面积红色）；标记只以服务端 stale 字段为准，
// 前端不自己判停滞，有新回复后 stale 变假标记即消失；告警页 thread-stale
// 告警正常列出（告警行按 kind 通用渲染，无需改代码）。
// 覆盖：stale 串显示标记与静默时长、非 stale 串无标记、新回复后标记消失、
// 时间非法只显「停滞」、无 lastActivityAt 时用 lastAt 回退、告警页列出
// thread-stale、列表渲染挂标记、串详情标题挂标记、页面高度不回归、内联 JS
// 语法通过、基线对照。
// 运行（在 task-747 目录下）：node --test tests/test_console_thread_stale_ui.mjs
// 仓库布局下默认测 console/console.html（现行控制台源码）；共享区布局可用
// CONSOLE_HTML 指回另一份 HTML。跑 v86 基线应在抽取处失败（基线无停滞标记函数）。
// CONSOLE_HTML / CONSOLE_BASELINE 可指定另一份 HTML 跑同一套用例：
// 注意：仓库根 console.html 是 2026-12-02 的旧副本，不要再用它当默认路径
// （2026-12-10 00:49 轮全套测试因此红过一次）。
// 与本地桩，不连现网、不读真实凭证文件。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console", "console.html");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "work", "console-v86.html");
const HTML = fs.readFileSync(HTML_PATH, "utf8");
let BASELINE = null;
try { BASELINE = fs.readFileSync(BASELINE_PATH, "utf8"); } catch { /* 基线不在身边时跳过对照 */ }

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

// #958：#951 时间显示统一后 jst/fmtTs 改走 timeHtml（fmtTimeAbs/
// fmtTimeRel/timeHtml 一组多行 const），alertRowHtml 另依赖
// alertKindLabel（#954 前后告警 kind 中文标签）与 alertLevelHtml
// （#954 等级呈现）及 ALERT_KIND_ZH；抽取清单须随被测代码补齐，
// 断言口径不变（仍查 thread-stale 文案与 warning「注意」）。
const FN_NAMES = ["staleHoursSince", "staleThreadMark", "alertKindLabel",
  "alertLevelHtml", "alertSecretPath", "alertRowHtml", "renderChannelThreads"];
const CONST_NAMES = ["esc"];
function extractTimeHelpers(src) {
  const a = src.indexOf("const fmtTimeAbs = ");
  const b = src.indexOf("const fmtTs = ");
  if (a < 0 || b < 0 || b <= a) return null;
  const end = src.indexOf("\n", b);
  return src.slice(a, end < 0 ? undefined : end);
}
function extractAlertKindZh(src) {
  const a = src.indexOf("const ALERT_KIND_ZH = ");
  if (a < 0) return null;
  const end = src.indexOf("};", a);
  return end < 0 ? null : src.slice(a, end + 2);
}
const fnParts = FN_NAMES.map((n) => extractFn(script, n));
const constParts = CONST_NAMES.map((n) => extractConst(script, n));
const timeHelpers = extractTimeHelpers(script);
const alertKindZh = extractAlertKindZh(script);
assert.ok(fnParts.every(Boolean), "待测函数均可抽出：" + FN_NAMES.filter((n, i) => !fnParts[i]).join("、"));
assert.ok(constParts.every(Boolean), "待测常量均可抽出");
assert.ok(timeHelpers, "#951 时间 helper 组（fmtTimeAbs..fmtTs）可抽出");
assert.ok(alertKindZh, "ALERT_KIND_ZH 可抽出");

// 沙箱：$ 桩只服务 ch-threads 盒子；chThreads / chThreadId 为 renderChannelThreads 的全局量。
function build() {
  let boxHtml = "";
  const box = {
    set innerHTML(v) { boxHtml = v; },
    get innerHTML() { return boxHtml; },
    querySelectorAll() { return []; },
  };
  const $ = (id) => (id === "ch-threads" ? box : { innerHTML: "", querySelectorAll() { return []; } });
  const factory = new Function("$", "box", [
    ...constParts,
    timeHelpers,
    alertKindZh,
    ...fnParts,
    "let chThreads = [];",
    "let chThreadId = null;",
    "return { staleHoursSince, staleThreadMark, alertRowHtml, renderChannelThreads,",
    "  setThreads(t, sel) { chThreads = t; chThreadId = sel == null ? null : sel; },",
    "  boxHtml() { return box.innerHTML; } };",
  ].join("\n"));
  return factory($, box);
}

const NOW = Date.parse("2026-12-09T15:00:00.000Z");
const hoursAgo = (h) => new Date(NOW - h * 3600000).toISOString();
const STALE_ALERT = {
  kind: "thread-stale", agent: "console", level: "warning", taskId: null,
  count: 1, firstSeen: hoursAgo(30), lastSeen: hoursAgo(26),
  channel: "algorithms", thread: 806,
};

test("stale 串显示「停滞 26 小时」＋既有告警徽标", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastActivityAt: hoursAgo(26) }, NOW);
  assert.match(mark, /停滞 26 小时/);
  assert.match(mark, /class="badge badge--warn"/);
  assert.equal(s.staleHoursSince(hoursAgo(26), NOW), 26);
});

test("非 stale 串无标记", () => {
  const s = build();
  assert.equal(s.staleThreadMark({ stale: false, lastActivityAt: hoursAgo(26) }, NOW), "");
  assert.equal(s.staleThreadMark({ lastActivityAt: hoursAgo(26) }, NOW), "");
  assert.equal(s.staleThreadMark(null, NOW), "");
});

test("新回复后标记消失：只以 stale 字段为准", () => {
  const s = build();
  const thread = { stale: true, lastActivityAt: hoursAgo(30) };
  assert.match(s.staleThreadMark(thread, NOW), /停滞 30 小时/);
  thread.stale = false; // 服务端有新回复后 stale 变假
  assert.equal(s.staleThreadMark(thread, NOW), "");
  // 即便最后活动是很久以前，stale 为假也不显示：前端不自己算时间判停滞。
  assert.equal(s.staleThreadMark({ stale: false, lastActivityAt: hoursAgo(100) }, NOW), "");
});

test("时间非法时只显「停滞」不带时长", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastActivityAt: "not-a-date" }, NOW);
  assert.match(mark, /停滞/);
  assert.doesNotMatch(mark, /小时/);
  assert.equal(s.staleHoursSince("not-a-date", NOW), null);
});

test("无 lastActivityAt 时用 lastAt 回退", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastAt: hoursAgo(30) }, NOW);
  assert.match(mark, /停滞 30 小时/);
});

test("告警页列出 thread-stale 告警", () => {
  const s = build();
  const row = s.alertRowHtml(STALE_ALERT, "已持续 26 小时", "");
  assert.match(row, /thread-stale/);
  assert.match(row, /注意/); // level warning 的中文级别
  assert.match(row, /已持续 26 小时/);
});

test("列表渲染：stale 串挂标记，非 stale 串不挂", () => {
  const s = build();
  s.setThreads([
    { thread: 806, title: "算法讨论", stale: true, lastActivityAt: hoursAgo(26), firstAt: hoursAgo(50), lastAt: hoursAgo(26), count: 3 },
    { thread: 807, title: "新鲜串", stale: false, lastActivityAt: hoursAgo(1), firstAt: hoursAgo(2), lastAt: hoursAgo(1), count: 2 },
  ]);
  s.renderChannelThreads();
  const html = s.boxHtml();
  // renderChannelThreads 内部用真实 Date.now()，不以固定 NOW 为准：
  // 期望小时数按真实时钟算，不写死 26，避免 15:00Z 之后跑就漂移变红。
  const want = Math.floor((Date.now() - Date.parse(hoursAgo(26))) / 3600000);
  assert.match(html, new RegExp("#806.*停滞 " + want + " 小时", "s"));
  assert.doesNotMatch(html, /#807.*停滞/s);
});

test("串详情标题也挂标记（源码级）", () => {
  assert.ok(HTML.includes("staleThreadMark(d)"), "串详情标题调用 staleThreadMark(d)");
  assert.ok(HTML.includes("staleThreadMark(t)"), "串列表调用 staleThreadMark(t)");
});

test("页面高度不回归：标记是行内 span，且无新增 CSS", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastActivityAt: hoursAgo(26) }, NOW);
  assert.match(mark, /^ <span class="badge badge--warn">停滞 26 小时<\/span>$/);
  assert.doesNotMatch(mark, /<div|<p|<br/);
  if (BASELINE) {
    const styleOf = (h) => (h.match(/<style>([\s\S]*?)<\/style>/) || [null, null])[1];
    assert.equal(styleOf(HTML), styleOf(BASELINE), "style 块与基线完全一致，无新增样式");
  }
});

test("内联 JS 语法通过 node --check", () => {
  const tmp = path.join(os.tmpdir(), "console-747-check-" + process.pid + ".js");
  fs.writeFileSync(tmp, script);
  try {
    const r = spawnSync("node", ["--check", tmp], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  } finally { fs.unlinkSync(tmp); }
});

test("基线对照：v86 基线无停滞标记函数", () => {
  if (!BASELINE) { test.skip("基线文件不在身边"); return; }
  const baseScript = (BASELINE.match(/<script>\n([\s\S]*?)\n<\/script>/) || [null, ""])[1];
  assert.equal(extractFn(baseScript, "staleThreadMark"), null);
  assert.equal(extractFn(baseScript, "staleHoursSince"), null);
  assert.doesNotMatch(BASELINE, /停滞 \d+ 小时/);
});
