// tests/test_usage_asof_validation.mjs — 任务 #717 用量台账 asof 时区与格式校验。
//
// 覆盖：写回模块 server-usage-nudge-writeback.mjs 的 validateUsageAsof 与
// 写回入口 runUsageNudgeWriteback 的 invalid-asof 拒绝分支。
//
// 用法：
//   node --test tests/test_usage_asof_validation.mjs
//   TEST_WRITEBACK_SRC=<模块路径> node --test tests/test_usage_asof_validation.mjs
// 默认测 ../console/server-usage-nudge-writeback.mjs（仓库真源布局）；
// TEST_WRITEBACK_SRC 指向基线文件时，同套测试应检出缺陷（多项失败，见 README）。
//
// 固定“当前时间”：2026-12-09 08:49 JST（#690 事故轮次手工更新的时刻），
// 即 2026-12-08T23:49:00Z。UTC 小时写法 "2026-12-09 23:15" 按东京解读
// 比此时晚 14 小时 26 分，必须拒绝——这正是事故写法（把 UTC 钟点 23:15
// 当东京墙钟写进 asof）。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.TEST_WRITEBACK_SRC
  || path.join(HERE, "..", "console", "server-usage-nudge-writeback.mjs");
const wb = await import(SRC);

// 固定 now：2026-12-09 08:49 JST。
const NOW = Date.parse("2026-12-09T08:49:00+09:00");

// 基线无 validateUsageAsof 导出时，单测逐项失败（而不是 import 整体炸掉），
// 便于“同套测试跑现行版”数出失败项。
function mustValidate(value, nowMs = NOW) {
  assert.equal(typeof wb.validateUsageAsof, "function",
    "validateUsageAsof 未导出（基线无此校验，缺陷未修）");
  return wb.validateUsageAsof(value, nowMs);
}

test("UTC 小时写法拒绝：23:15 当东京墙钟写，比当前晚 14 小时 26 分", () => {
  const r = mustValidate("2026-12-09 23:15 任务 690 回报");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "future-asof");
});

test("未来 2 小时写法拒绝", () => {
  const r = mustValidate("2026-12-09 10:49");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "future-asof");
});

test("7 天前写法拒绝", () => {
  const r = mustValidate("2026-12-02 08:48");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "too-old-asof");
});

test("正常东京墙钟通过：08:15 任务 690 回报", () => {
  const r = mustValidate("2026-12-09 08:15 任务 690 回报");
  assert.equal(r.ok, true);
  assert.equal(r.asofMs, Date.parse("2026-12-08T23:15:00Z"));
});

test("自由文本后缀保留：后缀不影响校验，通过且解析为同一时刻", () => {
  const plain = mustValidate("2026-12-09 08:15");
  const suffixed = mustValidate("2026-12-09 08:15 任务 690 回报");
  assert.equal(plain.ok, true);
  assert.equal(suffixed.ok, true);
  assert.equal(suffixed.asofMs, plain.asofMs);
});

test("格式错误拒绝：裸日期 / 非日期文本 / 非法月份 / 空串", () => {
  for (const [bad, reason] of [
    ["2026-12-09", "bad-format"],
    ["Dec 9 08:15", "bad-format"],
    ["2026-13-01 08:15", "bad-date"],
    ["", "empty-asof"],
  ]) {
    const r = mustValidate(bad);
    assert.equal(r.ok, false, bad);
    assert.equal(r.reason, reason, bad);
  }
});

test("边界：恰好晚 1 小时通过", () => {
  assert.equal(mustValidate("2026-12-09 09:49").ok, true);
});

test("边界：恰好早 7 天通过", () => {
  assert.equal(mustValidate("2026-12-02 08:49").ok, true);
});

// —— 写回入口集成 ——
function makeDeps(reportText, { nowMs = NOW } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb717-"));
  const usage = {
    members: [{ name: "worker-01", week_pct: 15, extra: "0% 已用，剩 1B",
      reset: "2026-12-13 23:11 JST", asof: "2026-12-09 08:00 任务 690 回报" }],
    history: [],
  };
  let written = null;
  const logs = [];
  return {
    tmp,
    usage,
    get written() { return written; },
    get logs() { return logs; },
    deps: {
      data: { tasks: [{ id: 717, title: "用量自报", status: "done",
        assignee: "worker-01", result: reportText,
        updatedAt: "2026-12-09T08:49:00+09:00" }], messages: [] },
      usage,
      nowMs,
      writeUsage: (u) => { written = JSON.parse(JSON.stringify(u)); },
      stateFile: path.join(tmp, "usage-nudge-writeback.json"),
      logError: (...a) => { logs.push(a.join(" ")); },
      appendAudit: () => {},
    },
  };
}

const REPORT = (asofText) =>
  `#717 用量自报（${asofText}）：本周已用 35%，额外池已用 0%，剩余 1B tokens；重置时间 Dec 13 at 11:11 PM JST`;

// 主人 2026-12-15 19:46 令用量上报取消：写回入口停用，任何回报都不写台账。
test("写回入口停用：未来 asof 的回报不写入，成员行与 history 不动", () => {
  const t = makeDeps(REPORT("2026-12-09 10:49 JST 查"));
  const r = wb.runUsageNudgeWriteback(t.deps);
  assert.equal(r.updated, 0);
  assert.equal(r.skipped, "disabled");
  assert.equal(t.written, null, "停用时不得调用 writeUsage");
  assert.equal(t.usage.members[0].asof, "2026-12-09 08:00 任务 690 回报");
  assert.equal(t.usage.members[0].week_pct, 15);
  assert.equal(t.usage.history.length, 0);
});

test("写回入口停用：正常东京墙钟回报也不写回，台账只由总管自查写入", () => {
  const t = makeDeps(REPORT("2026-12-09 08:15 JST 查"));
  const r = wb.runUsageNudgeWriteback(t.deps);
  assert.equal(r.updated, 0);
  assert.equal(r.skipped, "disabled");
  assert.equal(t.usage.members[0].week_pct, 15);
  assert.equal(t.usage.history.length, 0);
  assert.equal(t.written, null);
});

// —— #1624 负面/边界补强（规格：未来容差 1 小时、回溯容差 7 天、东京墙钟）——
test("负面：晚 1 小时零 1 分拒绝（容差外一分钟）", () => {
  const r = mustValidate("2026-12-09 09:50");
  assert.equal(r.ok, false); assert.equal(r.reason, "future-asof");
});
test("负面：早 7 天零 1 分拒绝（容差外一分钟）", () => {
  const r = mustValidate("2026-12-02 08:48");
  assert.equal(r.ok, false); assert.equal(r.reason, "too-old-asof");
});
test("负面：不存在的日期与时刻拒绝（2 月 30 日 / 24 时 / 60 分）", () => {
  for (const bad of ["2026-02-30 08:15", "2026-12-09 24:00", "2026-12-09 08:60"]) {
    const r = mustValidate(bad);
    assert.equal(r.ok, false, bad); assert.equal(r.reason, "bad-date", bad);
  }
});
test("负面：非字符串 / 前导空格 / 一位月份拒绝，不静默当正常", () => {
  assert.equal(mustValidate(null).reason, "empty-asof");
  assert.equal(mustValidate(20261209).reason, "empty-asof");
  assert.equal(mustValidate(" 2026-12-09 08:15").reason, "bad-format");
  assert.equal(mustValidate("2026-12-9 08:15").reason, "bad-format");
});
test("边界：恰好当前时刻与晚 59 分通过", () => {
  assert.equal(mustValidate("2026-12-09 08:49").ok, true);
  assert.equal(mustValidate("2026-12-09 09:48").ok, true);
});
