// #1356 重写 tests/test_console_heartbeat_timeline_ui.mjs
// （B 类，src_asserts 16）。
// 规格（#473）：成员心跳时间线——无采样显示空态；在岗/缺口
// 点区分；缺口段与缺口行列出（最多 5 段，多出注明）；无缺口
// 明说；坏时间点跳过不抛错。原测试绑交付件
// console-heartbeat-timeline.html（现行 v191 无此文件，失败）；
// 本重写抽取 v191 同名函数测规格。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html，tests/ 下直接可跑。）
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
  throw new Error("console html not found; set CONSOLE_HTML");
}
const html = loadHtml();
function extractFn(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = html.indexOf("{", start), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === "{") depth++;
    else if (html[i] === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmtTimeAbs = (iso) => {
  const t = Date.parse(iso);
  return Number.isFinite(t)
    ? new Date(t + 9 * 3600000).toISOString().slice(0, 19).replace("T", " ")
    : "";
};
const { heartbeatTimelineHtml } = new Function("esc", "fmtTimeAbs",
  extractFn("heartbeatTimelineHtml") +
  "\nreturn { heartbeatTimelineHtml };")(esc, fmtTimeAbs);
const agoMin = (m) => new Date(Date.now() - m * 60000).toISOString();
const pts = (spec) => spec.map(([m, present]) =>
  ({ at: agoMin(m), present }));

test("无采样/畸形数据空态不抛错", () => {
  for (const d of [{}, { heartbeatTimeline: [] },
      { heartbeatTimeline: "x", gaps: null }]) {
    assert.match(heartbeatTimelineHtml(d), /暂无心跳采样/);
  }
});

test("在岗与缺口点区分，无缺口明说", () => {
  const out = heartbeatTimelineHtml(
    { heartbeatTimeline: pts([[60, true], [30, false], [0, true]]),
      gaps: [] });
  assert.match(out, /心跳时间线/);
  assert.match(out, /hb-dot--off/);
  assert.match(out, /24 小时内无缺口/);
  assert.match(out, /在岗/); assert.match(out, /缺口/);
});

test("缺口段与缺口行：分钟数可见", () => {
  const out = heartbeatTimelineHtml({
    heartbeatTimeline: pts([[120, true], [0, true]]),
    gaps: [{ start: agoMin(90), end: agoMin(60), minutes: 30 }],
  });
  assert.match(out, /hb-gap/);
  assert.match(out, /缺口 30 分钟/);
});

test("缺口多于 5 段只列 5 段并注明剩余", () => {
  const gaps = Array.from({ length: 7 }, (_, i) => ({
    start: agoMin(600 - i * 60), end: agoMin(570 - i * 60),
    minutes: 30 }));
  const out = heartbeatTimelineHtml(
    { heartbeatTimeline: pts([[0, true]]), gaps });
  assert.equal((out.match(/hb-gap-line"/g) || []).length, 5);
  assert.match(out, /另有 2 段缺口未列出/);
});

test("坏时间点跳过，坏缺口段跳过，分钟畸形显示占位", () => {
  const out = heartbeatTimelineHtml({
    heartbeatTimeline: [{ at: "not-a-date", present: true },
      ...pts([[0, true]])],
    gaps: [{ start: "x", end: "y", minutes: "z" },
      { start: agoMin(30), end: agoMin(60), minutes: 5 }],
  });
  assert.match(out, /心跳时间线/);
  assert.doesNotThrow(() => heartbeatTimelineHtml(
    { heartbeatTimeline: pts([[0, true]]),
      gaps: [{ start: agoMin(60), end: agoMin(30), minutes: "x" }] }));
  const badMin = heartbeatTimelineHtml(
    { heartbeatTimeline: pts([[0, true]]),
      gaps: [{ start: agoMin(60), end: agoMin(30), minutes: "x" }] });
  assert.match(badMin, /缺口 — 分钟/);
});
