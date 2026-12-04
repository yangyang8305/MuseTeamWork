// test_console_heartbeat_timeline_ui.mjs — 成员详情页心跳时间线界面桩测试（任务 #473）。
// 测 console-heartbeat-timeline.html 里的 heartbeatTimelineHtml(d)：
// 从改后 HTML 全文抽出该函数与它依赖的 esc/jst，在 vm 沙箱里用桩数据渲染断言。
// 不联网，不碰令牌，不动现网文件。
// 运行：node --test test_console_heartbeat_timeline_ui.mjs
// （与 console-heartbeat-timeline.html 按共享区布局放同一目录树即可：
//  测试在 tests/ 下，HTML 在上一级；同目录也行。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_CANDIDATES = [
  path.join(HERE, "..", "console-heartbeat-timeline.html"),
  path.join(HERE, "console-heartbeat-timeline.html"),
  path.resolve("console-heartbeat-timeline.html"),
];
const HTML_PATH = HTML_CANDIDATES.find((p) => fs.existsSync(p));
assert.ok(HTML_PATH, "找不到 console-heartbeat-timeline.html（试过 tests/ 上一级与同目录）");
const HTML = fs.readFileSync(HTML_PATH, "utf8");

// ---- 从 HTML 全文抽出被测函数及其依赖（只读，不改原文） ----
function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", start);
  let depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`抽取 ${name} 时大括号不匹配`);
}
const escLine = HTML.split("\n").find((l) => l.startsWith("const esc ="));
const jstLine = HTML.split("\n").find((l) => l.startsWith("const jst ="));
assert.ok(escLine, "HTML 里找不到 const esc");
assert.ok(jstLine, "HTML 里找不到 const jst");
const fnCode = extractFunction(HTML, "heartbeatTimelineHtml");
const heartbeatTimelineHtml = vm.runInNewContext(
  `${escLine}\n${jstLine}\n${fnCode}\nheartbeatTimelineHtml;`, {},
);

// ---- 桩数据夹具（与 #472 服务端约定同形：每点 {at, present}，每段 {start, end, minutes}） ----
const NOW = Date.now();
const minsAgo = (m) => new Date(NOW - m * 60 * 1000).toISOString();
// 24 小时、每 4 分钟一个采样点（360 点）；gapMinutesAgo 为 [startAgo, endAgo] 分钟区间
function makeTimeline(gapRanges = []) {
  const tl = [];
  for (let m = 24 * 60; m >= 0; m -= 4) {
    const present = !gapRanges.some(([s, e]) => m <= s && m >= e);
    tl.push({ at: minsAgo(m), present });
  }
  const gaps = gapRanges.map(([s, e]) => ({
    start: minsAgo(s), end: minsAgo(e), minutes: s - e,
  }));
  return { heartbeatTimeline: tl, gaps };
}
const FIXTURE_ALL_PRESENT = makeTimeline();                    // 全在岗
const FIXTURE_ONE_GAP = makeTimeline([[645, 600]]);           // 一段 45 分钟缺口
const FIXTURE_TWO_GAPS = makeTimeline([[645, 600], [180, 60]]); // 45 分钟 + 120 分钟两段
const FIXTURE_NO_SAMPLES = { heartbeatTimeline: [], gaps: [] };
const FIXTURE_NO_FIELDS = {};                                  // 服务端未上线：字段缺失

const count = (html, sub) => html.split(sub).length - 1;

test("全在岗：绿点数等于采样点数，无红段，显示无缺口", () => {
  const html = heartbeatTimelineHtml(FIXTURE_ALL_PRESENT);
  assert.match(html, /心跳时间线/);
  assert.equal(count(html, '<i class="hb-dot"'), FIXTURE_ALL_PRESENT.heartbeatTimeline.length);
  assert.equal(count(html, "hb-dot--off"), 1, "图例里只有 1 个 --off（缺口图例），采样点里不应有");
  assert.equal(count(html, '<i class="hb-gap"'), 0);
  assert.match(html, /24 小时内无缺口/);
  assert.match(html, /hb-track/);
});

test("一段缺口：红段与缺口点存在，gap 行标起止时间与 45 分钟", () => {
  const html = heartbeatTimelineHtml(FIXTURE_ONE_GAP);
  assert.equal(count(html, '<i class="hb-gap"'), 1);
  assert.ok(count(html, '<i class="hb-dot hb-dot--off"') > 0, "缺口采样点应为红点");
  const line = html.match(/<div class="hb-gap-line">.*?<\/div>/);
  assert.ok(line, "应有一行 gap 标注");
  assert.match(line[0], /\d{1,2}:\d{2}–\d{1,2}:\d{2}/, "gap 行应含起止 HH:MM");
  assert.match(line[0], /45 分钟/);
});

test("无采样：显示空态文字，不画时间线", () => {
  const html = heartbeatTimelineHtml(FIXTURE_NO_SAMPLES);
  assert.match(html, /暂无心跳采样/);
  assert.equal(count(html, "hb-track"), 0);
  assert.equal(count(html, '<i class="hb-dot"'), 0);
});

test("服务端字段缺失（未上线）：同样显示空态，不抛错", () => {
  const html = heartbeatTimelineHtml(FIXTURE_NO_FIELDS);
  assert.match(html, /暂无心跳采样/);
  assert.equal(count(html, "hb-track"), 0);
});

test("gap 分钟数显示：120 分钟缺口行如实标注", () => {
  const html = heartbeatTimelineHtml(FIXTURE_TWO_GAPS);
  assert.match(html, /120 分钟/);
  assert.match(html, /45 分钟/);
});

test("多段缺口：两段各成一行、两段红段", () => {
  const html = heartbeatTimelineHtml(FIXTURE_TWO_GAPS);
  assert.equal(count(html, '<div class="hb-gap-line">'), 2);
  assert.equal(count(html, '<i class="hb-gap"'), 2);
});

test("采样点数一致：渲染点数与输入 heartbeatTimeline 长度相同", () => {
  const html = heartbeatTimelineHtml(FIXTURE_ONE_GAP);
  const dots = count(html, '<i class="hb-dot');
  assert.equal(dots, FIXTURE_ONE_GAP.heartbeatTimeline.length);
});

test("详情页已接入：标题、样式与调用点都在改后全文里", () => {
  assert.match(HTML, /心跳时间线/);
  assert.match(HTML, /\.hb-track\{/);
  assert.match(HTML, /\.hb-dot\{/);
  assert.match(HTML, /heartbeatTimelineHtml\(d\)/);
  assert.match(HTML, /在岗统计/); // 旧区块仍在
});
