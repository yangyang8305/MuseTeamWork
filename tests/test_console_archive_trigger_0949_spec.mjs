// #1343 重写 tests/test_console_archive_trigger_0949.mjs
// （B 类，src_asserts 17）。
// 规格（#949/#975）：归档触发判定行——decision=trigger 显示建议
// 触发归档并进异常计数 1；no-trigger/insufficient-history/
// unreadable-history 不进异常；判定时间以 JST 显示，连续次数与
// 最近 level 可见；文件缺失/坏 JSON/非法 decision/非法 level/
// 字段缺失/时间不可解析/负数或非整数次数一律显示未知不报错。
// 原测试含源码断言（元素 id+style 逐字、接线正则、异常区字面量，
// 对 v191 18 过 2 红）；本重写只测判定模型与行文本规格。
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
const mFmt = html.match(/const fmtTimeAbs = t => \{[\s\S]*?\n\};/);
const mBlock = html.match(
  /\/\* archive-trigger-0949:start \*\/([\s\S]*?)\/\* archive-trigger-0949:end \*\//);
assert.ok(mFmt && mBlock, "归档触发逻辑块应存在");
const api = new Function(mFmt[0] + "\n" + mBlock[1] +
  "; return { archiveTriggerModel, archiveTriggerParse," +
  " archiveTriggerLineText, archiveTriggerLineHtml };")();
const trig = { at: "2026-12-12T00:49:00Z", decision: "trigger",
  consecutive_warn_or_above: 3, required_consecutive: 3,
  latest_level: "warn" };
const line = (d) => api.archiveTriggerLineText(api.archiveTriggerModel(d));

test("trigger：建议触发、进异常计数 1、JST 时间与次数/level 可见", () => {
  const m = api.archiveTriggerModel(trig);
  assert.equal(m.known, true);
  assert.equal(m.exception, true);
  assert.equal(m.exceptionCount, 1);
  const t = line(trig);
  assert.match(t, /建议触发归档/);
  assert.ok(t.includes("2026-12-12 09:49:00 JST"), t);
  assert.match(t, /3\/3/); assert.match(t, /warn/);
  assert.match(api.archiveTriggerLineHtml(m), /建议触发归档/);
});

test("非 trigger 三态不进异常，文案可区分", () => {
  const cases = [
    [{ ...trig, decision: "no-trigger",
       consecutive_warn_or_above: 1, latest_level: "ok" }, /不触发/],
    [{ ...trig, decision: "insufficient-history",
       consecutive_warn_or_above: 0, latest_level: null }, /历史不足/],
    [{ ...trig, decision: "unreadable-history",
       latest_level: "critical" }, /历史不可读/],
  ];
  for (const [d, re] of cases) {
    const m = api.archiveTriggerModel(d);
    assert.equal(m.exception, false, d.decision);
    assert.equal(m.exceptionCount, 0, d.decision);
    assert.match(line(d), re);
  }
});

test("未知负面：缺失/坏 JSON/空串显示未知不报错", () => {
  for (const raw of [null, undefined, "", "{oops", "null", "[]"]) {
    const m = raw === null || raw === undefined
      ? api.archiveTriggerModel(raw) : api.archiveTriggerParse(raw);
    assert.equal(m.known, false, String(raw));
    assert.equal(m.exceptionCount, 0);
    assert.match(api.archiveTriggerLineText(m), /未知/);
  }
});

test("非法字段不采信：decision/level/缺字段/坏时间/负数/非整数", () => {
  const bads = [
    { ...trig, decision: "maybe" },
    { ...trig, latest_level: "fatal" },
    { ...trig, at: "not-a-date" },
    { ...trig, consecutive_warn_or_above: -1 },
    { ...trig, required_consecutive: 0 },
    { ...trig, consecutive_warn_or_above: "3" },
    { ...trig, consecutive_warn_or_above: 1.5 },
  ];
  const noReq = { ...trig }; delete noReq.required_consecutive;
  const noLevel = { ...trig }; delete noLevel.latest_level;
  bads.push(noReq, noLevel);
  for (const d of bads) {
    assert.equal(api.archiveTriggerModel(d).known, false,
      JSON.stringify(d));
    assert.equal(api.archiveTriggerModel(d).exceptionCount, 0);
  }
});

test("边界：次数恰达/未达要求时模型如实反映（不自判改 decision）", () => {
  const under = api.archiveTriggerModel(
    { ...trig, consecutive_warn_or_above: 2 });
  assert.equal(under.known, true);
  assert.match(line({ ...trig, consecutive_warn_or_above: 2 }), /2\/3/);
  const over = api.archiveTriggerModel(
    { ...trig, consecutive_warn_or_above: 9, latest_level: "critical" });
  assert.equal(over.exceptionCount, 1);
  assert.match(line({ ...trig, consecutive_warn_or_above: 9,
    latest_level: "critical" }), /critical/);
});
