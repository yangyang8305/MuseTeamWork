// #1392 重写 forbidden_overview_1049 原测试（B 类 12）。
// 规格（#978）：总览越权尝试行只用 state.events 中
// forbidden.attempt 事件——近 24 小时计数（恰 24h
// 前计入、未来事件不计近窗）与累计分离，近窗>0
// 计异常并标红、0 次不计；最近一次取时间最大者
// （JST 显示、actor 缺失为未知、HTML 转义）；畸形
// 条目跳过，events 缺失/非数组显示未知不计异常。
// 原测试含异常区联动与接线精确文本查；本重写抽取
// 现行 console 逻辑块测模型规格，异常区/DOM 接线
// 未搬运（明说）。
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
const mFmt = html.match(/const fmtTimeAbs = t => \{[\s\S]*?\n\};/);
const mBlock = html.match(
  /\/\* forbidden-overview-1049:start \*\/([\s\S]*?)\/\* forbidden-overview-1049:end \*\//);
assert.ok(mFmt && mBlock, "逻辑块应存在");
const api = new Function(mFmt[0] + "\n" + mBlock[1]
  + "\nreturn { forbiddenAttemptModel,"
  + " forbiddenAttemptLineText, forbiddenAttemptLineHtml };")();
const NOW = Date.parse("2026-12-12T02:00:00Z");
const ev = (actor, at, type = "forbidden.attempt") =>
  ({ type, actor, at, summary: "x" });

test("0 次：计数 0、不计异常、不标红", () => {
  const m = api.forbiddenAttemptModel([], NOW);
  assert.equal(m.known, true);
  assert.equal(m.recent24h, 0);
  assert.equal(m.total, 0);
  assert.equal(m.exception, false);
  assert.equal(api.forbiddenAttemptLineText(m),
    "越权尝试：近 24 小时 0 次 · 累计 0 次");
  assert.ok(!api.forbiddenAttemptLineHtml(m).includes("text-err"));
});

test("近窗与累计分离、异常计数、标红、最近一次 JST", () => {
  const m = api.forbiddenAttemptModel([
    ev("worker-02", "2026-12-12T01:30:00Z"),
    ev("console", "2026-12-11T03:00:00Z"),
    ev("worker-01", "2026-12-10T02:00:00Z")], NOW);
  assert.equal(m.recent24h, 2);
  assert.equal(m.total, 3);
  assert.equal(m.exception, true);
  assert.equal(m.exceptionCount, 2);
  assert.ok(api.forbiddenAttemptLineHtml(m)
    .includes('<span class="text-err">近 24 小时 2 次</span>'));
  assert.equal(m.latestActor, "worker-02");
  assert.ok(api.forbiddenAttemptLineText(m)
    .includes("最近一次 worker-02（2026-12-12 10:30:00 JST）"));
});

test("24h 边界：恰界计入、超界与未来不计近窗", () => {
  assert.equal(api.forbiddenAttemptModel(
    [ev("a", "2026-12-11T02:00:00Z")], NOW).recent24h, 1);
  const out = api.forbiddenAttemptModel(
    [ev("a", "2026-12-11T01:59:59Z")], NOW);
  assert.equal(out.recent24h, 0);
  assert.equal(out.total, 1);
  assert.equal(out.exception, false);
  const future = api.forbiddenAttemptModel(
    [ev("a", "2026-12-12T03:00:00Z")], NOW);
  assert.equal(future.recent24h, 0);
  assert.equal(future.total, 1);
});

test("乱序取最新、其他类型不计", () => {
  assert.equal(api.forbiddenAttemptModel([
    ev("newer", "2026-12-12T01:00:00Z"),
    ev("older", "2026-12-12T00:00:00Z")], NOW).latestActor,
    "newer");
  assert.equal(api.forbiddenAttemptModel([
    ev("a", "2026-12-12T01:00:00Z", "task_created"),
    ev("b", "2026-12-12T01:00:00Z", "file.put")], NOW).total, 0);
});

test("畸形跳过、actor 缺失未知、events 缺失未知", () => {
  const m = api.forbiddenAttemptModel(
    [null, "x", 42, [], {}, { type: "forbidden.attempt" },
     { type: "forbidden.attempt", at: "not-a-date", actor: "a" },
     ev("ok", "2026-12-12T01:00:00Z")], NOW);
  assert.equal(m.total, 1);
  assert.equal(m.latestActor, "ok");
  assert.equal(api.forbiddenAttemptModel(
    [{ type: "forbidden.attempt",
       at: "2026-12-12T01:00:00Z" }], NOW).latestActor, "未知");
  for (const v of [null, undefined, {}, "x", 42]) {
    const u = api.forbiddenAttemptModel(v, NOW);
    assert.equal(u.known, false);
    assert.equal(u.exceptionCount, 0);
    assert.equal(api.forbiddenAttemptLineText(u), "越权尝试：未知");
  }
});

test("actor HTML 转义", () => {
  const m = api.forbiddenAttemptModel(
    [ev("<b>x</b>", "2026-12-12T01:00:00Z")], NOW);
  const h = api.forbiddenAttemptLineHtml(m);
  assert.ok(h.includes("&lt;b&gt;x&lt;/b&gt;"));
  assert.ok(!h.includes("<b>x</b>"));
});
