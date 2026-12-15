// test_usage.mjs — #1746 test consolidation usage 批合并候选（mjs 件，只出候选不合入）。
// 由共享区 tests/ 非 console usage mjs 5 件按 #1680 第三批合并，原文件名作节名；
// 每节块作用域隔离同名顶层符号，test 名与断言原文不变；autopause 脚本型
// eq 汇总转 1 个 node:test（fails 计数保留，末尾 assert 汇总，不再 process.exit）。
// 布局前提同原件：console/server.mjs 与 server-usage-nudge-writeback.mjs 等在原件相对位置。
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";


// ---- 原件节：tests/test_usage_asof_validation.mjs ----
{
// tests/test_usage_asof_validation.mjs — 任务 #717 用量台账 asof 时区与格式校验。
//
// 覆盖：写回模块 server-usage-nudge-writeback.mjs 的 validateUsageAsof 与
// 写回入口 runUsageNudgeWriteback 的 invalid-asof 拒绝分支。
//
// 用法：
//   node --test tests/test_usage_asof_validation.mjs
//   TEST_WRITEBACK_SRC=<模块路径> node --test tests/test_usage_asof_validation.mjs
// 默认测同目录上一级的 server-usage-nudge-writeback.mjs；
// TEST_WRITEBACK_SRC 指向基线文件时，同套测试应检出缺陷（多项失败，见 README）。
//
// 固定“当前时间”：2026-12-09 08:49 JST（#690 事故轮次手工更新的时刻），
// 即 2026-12-08T23:49:00Z。UTC 小时写法 "2026-12-09 23:15" 按东京解读
// 比此时晚 14 小时 26 分，必须拒绝——这正是事故写法（把 UTC 钟点 23:15
// 当东京墙钟写进 asof）。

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

// #1773 修复：主人 2026-12-15 令用量上报取消、回报写回解析停用
// （被测件 runUsageNudgeWriteback 返回 skipped:"disabled"）。原断言
// 按停用前规格写，故预存红；以下按现行规格断言停用契约：不写台账、
// 不追加 history、不记日志，validateUsageAsof 本身仍由上方单测覆盖。
test("写回入口已停用：未来 asof 的回报不写入，成员行与 history 不动", () => {
  const t = makeDeps(REPORT("2026-12-09 10:49 JST 查"));
  const r = wb.runUsageNudgeWriteback(t.deps);
  assert.equal(r.ok, true);
  assert.equal(r.updated, 0);
  assert.deepEqual(r.results, []);
  assert.equal(r.skipped, "disabled");
  assert.equal(t.written, null, "停用时不得调用 writeUsage");
  assert.equal(t.usage.members[0].asof, "2026-12-09 08:00 任务 690 回报");
  assert.equal(t.usage.members[0].week_pct, 15);
  assert.equal(t.usage.history.length, 0);
  assert.deepEqual(t.logs, []);
});

test("写回入口已停用：正常东京墙钟回报也不写回，台账原样不动", () => {
  const t = makeDeps(REPORT("2026-12-09 08:15 JST 查"));
  const r = wb.runUsageNudgeWriteback(t.deps);
  assert.equal(r.ok, true);
  assert.equal(r.updated, 0);
  assert.deepEqual(r.results, []);
  assert.equal(r.skipped, "disabled");
  assert.equal(t.usage.members[0].asof, "2026-12-09 08:00 任务 690 回报");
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

}


// ---- 原件节：tests/test_usage_writeback_parse_tolerance.mjs ----
{
// tests/test_usage_writeback_parse_tolerance.mjs — 任务 #803 用量自报写回解析容差。
//
// 测 server-usage-nudge-writeback.mjs（#803 修后版）。背景：#800/#801 两件
// 用量自报完成后，控制台写回扫描在 2026-12-09 23:29:27Z 报 cannot parse
// report，台账没更新（总管已手工修正为 worker-01 56%、worker-02 50%）。
// 根因是解析器只认 #687/#688 的固定文面。本测试覆盖三点修法：
//   ① parseReset 接受“重置”前缀（“时间”可选），月名式接受 24 小时制
//      （Dec 13 23:11 JST，无 at）；
//   ② parseReportAsof 文中无查/查询/ISO 标记时，回落到任务完成时间
//      completedAt（opts.completedAt 已传入）；
//   ③ 解析失败的任务不记 processed，下个节拍重试。
// 其余逻辑不动（#717 asof 校验、stale-asof 跳过、history 追加），旧
// #687/#688 实文仍须通过（回归项）。
//
// 运行（在 task-803/ 解包目录，或本任务 work 目录）：
//   node --test tests/test_usage_writeback_parse_tolerance.mjs
// 跑现行版（基线）对照：
//   TEST_WRITEBACK_SRC=<基线 server-usage-nudge-writeback.mjs 路径> \
//     node --test tests/test_usage_writeback_parse_tolerance.mjs
// （被测模块由环境变量指定，默认 tests/ 上一级的
// server-usage-nudge-writeback.mjs；同套跑基线至少 3 项失败，实测见 README。）
// （node:test，无外部依赖；不启控制台服务、不连中转、不碰真实 usage.json，
// 桩数据全部在临时目录。）
//

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测模块：默认新写回模块；TEST_WRITEBACK_SRC 可改成基线跑对照。
// #1777/#2337 仓库布局：写回模块现行位置在 console/（console/server.mjs
// 同目录 import，停用契约在此件）；仓库根目录同名件是停用前旧副本
// （未停用），优先根目录会测到旧副本致停用断言红 1 项。故 console/
// 件在则用它（与第一节 asof 校验节同一被测件），缺失时才回落根目录
// 同名件，环境变量指定时仍以环境变量为准。
const MODULE_SRC = process.env.TEST_WRITEBACK_SRC
  || (fs.existsSync(path.resolve(HERE, "../console/server-usage-nudge-writeback.mjs"))
    ? "../console/server-usage-nudge-writeback.mjs"
    : "../server-usage-nudge-writeback.mjs");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-writeback-parse-tolerance-"));
const moduleFile = path.join(tmp, "server-under-test.mjs");
fs.copyFileSync(path.resolve(HERE, MODULE_SRC), moduleFile);
const mod = await import(pathToFileURL(moduleFile).href);
const stateFile = path.join(tmp, "usage-nudge-writeback.json");

after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

// 基线缺写回入口时逐项失败（而不是 import 整体炸掉），便于数出失败项。
function needWriteback() {
  assert.equal(typeof mod.parseUsageReport, "function",
    "被测模块无 parseUsageReport 写回入口");
  assert.equal(typeof mod.runUsageNudgeWriteback, "function",
    "被测模块无 runUsageNudgeWriteback 写回入口");
}

// —— #800/#801 实文（任务书所引原文；另有 bus 实取任务 result 全文，见后）——
// #800（worker-01，任务书引文）：无“时间”、无 at、24 小时制。
const TEXT800 = "本周已用 56%（免费周限额），额外池 0% 已用（剩余 1B tokens），重置 Dec 13 23:11 JST。";
// #801（worker-02，任务书引文）：无“时间”、数字式重置。
const TEXT801 = "本周 50%（免费周限额），额外池 0% 已用、剩 1B tokens，重置 2026-12-13 15:46 UTC（12-14 00:46 JST）。";
// bus 实取 #800/#801 任务 result 全文（一字不改）：
const LIVE800 = "#800 用量自报：本周已用 56%（免费周限额）；额外池 0% 已用（剩余 1B tokens）；重置时间 Dec 13 at 11:11 PM JST。";
const LIVE801 = "#801 用量自报：\n- 本周用量：50%（免费周限额）\n- 额外池：0% 已用，剩余 1B tokens\n- 重置时间：2026-12-13 15:46 UTC（2026-12-14 00:46 JST）\n无订阅。";
// 旧 #687/#688 实文（bus 实取原文，一字不改；回归用）：
const W01_RESULT = "#687 用量自报（2026-12-09 08:15 JST 查）：本周已用 35%（免费周限额）；额外池已用 0%，剩余 1B tokens；重置时间 Dec 13 at 11:11 PM JST";
const W02_RESULT = "用量自报（2026-12-08 23:18 UTC 查询）：\n- 本周用量：27%（免费周限额），与上次记录持平，无订阅\n- 额外池：0% 已用，剩余 1B tokens\n- 重置时间：2026-12-13 15:46 UTC（2026-12-14 00:46 JST）";

// 任务完成时间：bus 实取 #800/#801 的 updatedAt（parseUsageReport 的
// completedAt 即取 task.updatedAt）。
const COMPLETED800 = "2026-12-10T00:01:38.302Z";
const COMPLETED801 = "2026-12-10T00:01:40.200Z";

test("#800 实文：56% / 重置 2026-12-13 23:11 JST / asof 为完成时间", () => {
  needWriteback();
  const p = mod.parseUsageReport(TEXT800, { taskId: 800, completedAt: COMPLETED800 });
  assert.ok(p, "#800 实文应解析成功");
  assert.equal(p.week_pct, 56);
  assert.equal(p.extra_pct, 0);
  assert.equal(p.extra_remaining, "1B");
  assert.equal(p.extra, "0% 已用，剩 1B");
  // 月名式 24 小时制：Dec 13 23:11 JST → 2026-12-13 23:11 JST
  // （年取 asof 所在东京年 2026）。
  assert.equal(p.reset, "2026-12-13 23:11 JST");
  // 文中无查/查询/ISO 标记：asof 回落到任务完成时间。
  assert.equal(p.asofMs, Date.parse(COMPLETED800));
  assert.equal(p.asof, "2026-12-10 09:01 任务 800 回报"); // 完成时间写东京墙钟
});

test("#801 实文：50% / 重置 2026-12-13 15:46 UTC / asof 为完成时间", () => {
  needWriteback();
  const p = mod.parseUsageReport(TEXT801, { taskId: 801, completedAt: COMPLETED801 });
  assert.ok(p, "#801 实文应解析成功");
  assert.equal(p.week_pct, 50);
  assert.equal(p.extra_pct, 0);
  assert.equal(p.extra_remaining, "1B");
  assert.equal(p.extra, "0% 已用，剩 1B");
  // 数字式重置，前缀省“时间”：“重置 2026-12-13 15:46 UTC”。
  assert.equal(p.reset, "2026-12-13 15:46 UTC");
  // 文中无查/查询/ISO 标记：asof 回落到任务完成时间。
  assert.equal(p.asofMs, Date.parse(COMPLETED801));
  assert.equal(p.asof, "2026-12-10 09:01 任务 801 回报");
});

test("无标记时 asof 回落 completedAt：无查/查询/ISO 的回报取完成时间", () => {
  needWriteback();
  const p = mod.parseUsageReport(
    "用量自报：本周已用 42%，额外池 0% 已用，剩余 1B tokens，重置时间 2026-12-13 15:46 UTC",
    { taskId: 999, completedAt: "2026-12-09T23:30:00Z" });
  assert.ok(p, "无标记回报应解析成功（asof 回落完成时间）");
  assert.equal(p.week_pct, 42);
  assert.equal(p.reset, "2026-12-13 15:46 UTC");
  assert.equal(p.asofMs, Date.parse("2026-12-09T23:30:00Z"));
  assert.equal(p.asof, "2026-12-10 08:30 任务 999 回报");
});

test("无 completedAt 时无标记回报仍解析失败：不把重置时间误认成 asof", () => {
  needWriteback();
  const text = "用量自报：本周已用 42%，额外池 0% 已用，剩余 1B tokens，重置时间 2026-12-13 15:46 UTC";
  // 不传 completedAt：无标记可取，asof 无从得来，须失败而不是取重置日期。
  assert.equal(mod.parseUsageReport(text, { taskId: 999 }), null);
  // completedAt 非法同样失败。
  assert.equal(mod.parseUsageReport(text, { taskId: 999, completedAt: "not-a-date" }), null);
});

test("写回入口已停用：解析失败与修好文面都不写回、不记 processed", () => {
  needWriteback();
  const usage = {
    members: [{ name: "worker-01", role: "成员", week_pct: 15,
      extra: "0% 已用，剩 1B", reset: "2026-12-06 23:09 JST",
      asof: "2026-12-09 08:00 任务 799 回报" }],
    updated: "2026-12-09",
    history: [],
  };
  const nowMs = Date.parse("2026-12-10T00:06:38.302Z");
  const run = (result) => {
    const errors = [];
    const r = mod.runUsageNudgeWriteback({
      data: { tasks: [{ id: 800, title: "用量自报", assignee: "worker-01",
        status: "done", createdBy: "console",
        createdAt: "2026-12-09T23:17:26Z", updatedAt: COMPLETED800,
        result }], messages: [] },
      usage,
      nowMs,
      writeUsage: () => {},
      stateFile,
      logError: (...a) => errors.push(a.join(" ")),
      appendAudit: () => {},
    });
    return { r, errors };
  };
  // 停用规格下两拍都不得解析写回：台账不动、不记 processed、不报错。
  for (const text of ["本周已用 56%，额外池 0% 已用，剩余 1B tokens", TEXT800]) {
    const { r, errors } = run(text);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.updated, 0, JSON.stringify(r));
    assert.deepEqual(r.results, []);
    assert.equal(r.skipped, "disabled");
    assert.deepEqual(errors, []);
    assert.equal(usage.members[0].week_pct, 15, "停用不得改台账");
    assert.equal(usage.history.length, 0, "停用不得追加 history");
    assert.equal(mod.readWritebackState(stateFile).processed["800"], undefined,
      "停用不得记 processed");
  }
});

test("旧 #687 实文仍通过：35% / 重置 2026-12-13 23:11 JST / asof 2026-12-08T23:15:00Z", () => {
  needWriteback();
  const p = mod.parseUsageReport(W01_RESULT,
    { taskId: 687, completedAt: "2026-12-08T23:15:30Z" });
  assert.ok(p, "worker-01 旧文面应解析成功");
  assert.equal(p.week_pct, 35);
  assert.equal(p.extra, "0% 已用，剩 1B");
  assert.equal(p.reset, "2026-12-13 23:11 JST");
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:15:00Z"));
  assert.equal(p.asof, "2026-12-09 08:15 任务 687 回报");
});

test("旧 #688 实文仍通过：27% / 重置 2026-12-13 15:46 UTC / asof 2026-12-08T23:18:00Z", () => {
  needWriteback();
  const p = mod.parseUsageReport(W02_RESULT,
    { taskId: 688, completedAt: "2026-12-08T23:18:57Z" });
  assert.ok(p, "worker-02 旧文面应解析成功");
  assert.equal(p.week_pct, 27);
  assert.equal(p.extra, "0% 已用，剩 1B");
  assert.equal(p.reset, "2026-12-13 15:46 UTC");
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:18:00Z"));
  assert.equal(p.asof, "2026-12-09 08:18 任务 688 回报");
});

test("bus 实取 #800 任务 result 全文解析：56% / 重置 2026-12-13 23:11 JST / asof 为完成时间", () => {
  needWriteback();
  const p = mod.parseUsageReport(LIVE800, { taskId: 800, completedAt: COMPLETED800 });
  assert.ok(p, "#800 任务 result 全文应解析成功");
  assert.equal(p.week_pct, 56);
  assert.equal(p.extra, "0% 已用，剩 1B");
  assert.equal(p.reset, "2026-12-13 23:11 JST");
  assert.equal(p.asofMs, Date.parse(COMPLETED800));
  assert.equal(p.asof, "2026-12-10 09:01 任务 800 回报");
});

test("bus 实取 #801 任务 result 全文解析：50% / 重置 2026-12-13 15:46 UTC / asof 为完成时间", () => {
  needWriteback();
  const p = mod.parseUsageReport(LIVE801, { taskId: 801, completedAt: COMPLETED801 });
  assert.ok(p, "#801 任务 result 全文应解析成功");
  assert.equal(p.week_pct, 50);
  assert.equal(p.extra, "0% 已用，剩 1B");
  assert.equal(p.reset, "2026-12-13 15:46 UTC");
  assert.equal(p.asofMs, Date.parse(COMPLETED801));
  assert.equal(p.asof, "2026-12-10 09:01 任务 801 回报");
});

test("月名式 24 小时制边界：00:05 / 12:05 与 12 小时制 AM/PM 对照", () => {
  needWriteback();
  const mk = (resetPart) =>
    `用量自报：本周已用 10%，额外池 0% 已用，剩余 1B tokens，${resetPart}。`;
  const opts = { taskId: 1000, completedAt: "2026-12-09T23:30:00Z" };
  // 24 小时制午夜 00:05（无 at、无 AM/PM）。
  assert.equal(mod.parseUsageReport(mk("重置 Dec 13 00:05 JST"), opts).reset,
    "2026-12-13 00:05 JST");
  // 24 小时制正午 12:05。
  assert.equal(mod.parseUsageReport(mk("重置 Dec 13 12:05 JST"), opts).reset,
    "2026-12-13 12:05 JST");
  // 12 小时制对照：12:05 AM = 00:05，12:05 PM = 12:05。
  assert.equal(mod.parseUsageReport(mk("重置时间 Dec 13 at 12:05 AM JST"), opts).reset,
    "2026-12-13 00:05 JST");
  assert.equal(mod.parseUsageReport(mk("重置时间 Dec 13 at 12:05 PM JST"), opts).reset,
    "2026-12-13 12:05 JST");
});
}


// ---- 原件节：tests/test_usage_line_fingerprint.mjs ----
{
/**
 * test_usage_line_fingerprint.mjs — 任务 #482：用量到线告警指纹带值修复的服务端测试。
 *
 * 缺陷：用量到线告警指纹不带数值（critical:usage-line:<成员>），总管手动清除
 * 一次后该成员用量再涨也不复现（同类问题 #479 只修了接近类、#425 只修了突增类）。
 * 修法参照 #479：用量到线告警指纹带上当前 week_pct（如 critical:usage-line:worker-02:80），
 * 清除记录只屏蔽同一指纹；用量变化后新指纹重新出现；旧清除记录不复活；
 * alert_push 去重不受影响。
 *
 * 做法：每项测试把改后服务端拷进一个全新临时目录，写桩 usage.json 与中转
 * 数据文件（GHOSTBUS_DATA 指向桩数据），再动态 import 该份服务端；
 * alerts-history.json / alerts-cleared.json 等控制台本地文件都落在临时目录，
 * 不碰真实控制台数据。用法：node --test test_usage_line_fingerprint.mjs。
 * 全过 exit 0。
 */

const SERVER_SRC = fileURLToPath(new URL("./server-usage-line-fingerprint.mjs", import.meta.url));
const NOW = new Date().toISOString();
const LONG_AGO = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

let counter = 0;

function worker(name, lastSeenAt = NOW) {
  return { name, role: "worker", lastSeenAt };
}

async function loadServer({ members = [], history = [], agents = [worker("worker-02"), worker("worker-01")] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-line-482-"));
  counter += 1;
  const serverFile = path.join(dir, `server-${counter}.mjs`);
  fs.copyFileSync(SERVER_SRC, serverFile);
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents, tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  setUsage(dir, members, history);
  process.env.GHOSTBUS_DATA = dataFile;
  const srv = await import(pathToFileURL(serverFile).href);
  return { srv, dir };
}

function setUsage(dir, members, history = []) {
  fs.writeFileSync(path.join(dir, "usage.json"), JSON.stringify({
    alert_at_pct: 80,
    members: members.map((m) => ({
      name: m.name, week_pct: m.week_pct,
      // #1777：asof/reset 动态取新鲜值（主人 2026-12-15 令超 1 小时
      // 过期，固定旧 asof 会被现行 stale 过滤吞掉告警）。
      asof: new Date().toISOString(),
      reset: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    })),
    history,
  }));
}

function lineAlerts(srv) {
  return srv.computeAlerts().alerts.filter((a) => a.kind === "usage-line");
}

function fps(list) {
  return list.map((a) => a.fingerprint);
}

test("1. 用量到线告警指纹带当前 week_pct", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  const alerts = lineAlerts(srv);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, "critical");
  assert.equal(alerts[0].fingerprint, "critical:usage-line:worker-02:80");
  assert.equal(alerts[0].weekPct, 80);
});

test("2. 清掉 80% 后同一数值 80% 不复现", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  const cleared = srv.clearAlert("critical:usage-line:worker-02:80", "总管");
  assert.equal(cleared.ok, true);
  const visible = srv.buildAlerts().alerts;
  assert.deepEqual(fps(visible.filter((a) => a.kind === "usage-line")), []);
  // 重复清除同一指纹幂等，不重复记审计、不报错。
  assert.equal(srv.clearAlert("critical:usage-line:worker-02:80", "总管").alreadyCleared, true);
});

test("3. 清掉 80% 后同一成员涨到 85% 时告警重新出现", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  assert.equal(srv.clearAlert("critical:usage-line:worker-02:80", "总管").ok, true);
  assert.deepEqual(fps(srv.buildAlerts().alerts.filter((a) => a.kind === "usage-line")), []);
  setUsage(dir, [{ name: "worker-02", week_pct: 85 }]);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-line");
  assert.equal(visible.length, 1);
  assert.equal(visible[0].fingerprint, "critical:usage-line:worker-02:85");
  assert.equal(visible[0].agent, "worker-02");
});

test("4. 旧清除记录不影响其他成员", async () => {
  const { srv } = await loadServer({ members: [
    { name: "worker-02", week_pct: 80 },
    { name: "worker-01", week_pct: 80 },
  ] });
  assert.equal(srv.clearAlert("critical:usage-line:worker-02:80", "总管").ok, true);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-line");
  assert.deepEqual(fps(visible), ["critical:usage-line:worker-01:80"]);
});

test("5. 旧清除记录不复活：条件消失后记录失效，80% 再触发时重新出现", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  assert.equal(srv.clearAlert("critical:usage-line:worker-02:80", "总管").ok, true);
  // 用量回落到 50%：告警消失，过期清除记录被 visibleAlerts 清理。
  setUsage(dir, [{ name: "worker-02", week_pct: 50 }]);
  assert.deepEqual(fps(srv.buildAlerts().alerts.filter((a) => a.kind === "usage-line")), []);
  const clears = JSON.parse(fs.readFileSync(path.join(dir, "alerts-cleared.json"), "utf8"));
  assert.deepEqual(clears, []);
  // 再涨回 80%：旧清除记录已失效，告警重新出现。
  setUsage(dir, [{ name: "worker-02", week_pct: 80 }]);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-line");
  assert.equal(visible.length, 1);
  assert.equal(visible[0].fingerprint, "critical:usage-line:worker-02:80");
});

test("6. alert_push 去重不受影响：同一数值指纹稳定、不同数值指纹不同", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  const first = lineAlerts(srv);
  const second = lineAlerts(srv);
  assert.equal(first.length, 1);
  assert.equal(second.length, 1);
  // 同一数值两次算出同一指纹：去重键稳定，不会重复推。
  assert.equal(first[0].fingerprint, second[0].fingerprint);
  // 不同数值指纹不同：alert_push 按指纹去重时 85% 是新告警。
  const other = srv.alertFingerprint({ level: "critical", kind: "usage-line", agent: "worker-02", weekPct: 85 });
  assert.notEqual(first[0].fingerprint, other);
  assert.equal(other, "critical:usage-line:worker-02:85");
});

test("7. 用量接近（#479）指纹不变，仍带当前 week_pct", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "usage-near");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "warning:usage-near:worker-02:71");
});

test("8. 用量突增（#425）指纹不变，仍带起止值", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-01", week_pct: 51 }],
    history: [
      { member: "worker-01", week_pct: 31,
        recorded_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), asof: "01:00" },
      { member: "worker-01", week_pct: 51,
        recorded_at: new Date(Date.now() - 3600 * 1000).toISOString(), asof: "02:00" },
    ],
  });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "用量突增");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "warning:用量突增:worker-01:31-51");
});

test("9. 其他 kind 指纹不变：成员无动静仍为 level:kind:agent", async () => {
  const { srv } = await loadServer({
    members: [],
    agents: [worker("worker-02", LONG_AGO), worker("worker-01")],
  });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "member-silent");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "critical:member-silent:worker-02");
});

test("10. 历史按新指纹分别记录：80% 与 85% 是两条记录，同一数值不重复建记录", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  srv.buildAlerts();
  srv.buildAlerts();
  let history = srv.listAlertsHistory();
  let rec80 = history.filter((h) => h.fingerprint === "critical:usage-line:worker-02:80");
  assert.equal(rec80.length, 1);
  assert.equal(rec80[0].count, 2);
  setUsage(dir, [{ name: "worker-02", week_pct: 85 }]);
  srv.buildAlerts();
  history = srv.listAlertsHistory();
  const rec85 = history.filter((h) => h.fingerprint === "critical:usage-line:worker-02:85");
  assert.equal(rec85.length, 1);
  assert.equal(rec85[0].count, 1);
  assert.equal(history.filter((h) => h.kind === "usage-line").length, 2);
});
}


// ---- 原件节：tests/test_usage_near_fingerprint.mjs ----
{
/**
 * test_usage_near_fingerprint.mjs — 任务 #479：用量接近告警指纹带值修复的服务端测试。
 *
 * 缺陷：用量接近告警指纹不带数值（warning:usage-near:<成员>），总管手动清除
 * 一次后该成员用量再涨也不复现（2026-12-04 02:54 总管手动清掉 worker-02 71%
 * 那条后，/api/alerts 一直 0 条；同类问题 #425 只修了突增类）。修法参照 #425：
 * 用量接近告警指纹带上当前 week_pct（如 warning:usage-near:worker-02:71），
 * 清除记录只屏蔽同一指纹；用量变化后新指纹重新出现；旧清除记录不复活；
 * alert_push 去重不受影响。
 *
 * 做法：每项测试把改后服务端拷进一个全新临时目录，写桩 usage.json 与中转
 * 数据文件（GHOSTBUS_DATA 指向桩数据），再动态 import 该份服务端；
 * alerts-history.json / alerts-cleared.json 等控制台本地文件都落在临时目录，
 * 不碰真实控制台数据。用法：node --test test_usage_near_fingerprint.mjs。
 * 全过 exit 0。
 */

const SERVER_SRC = fileURLToPath(new URL("./server-usage-near-fingerprint.mjs", import.meta.url));
const NOW = new Date().toISOString();
const LONG_AGO = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

let counter = 0;

function worker(name, lastSeenAt = NOW) {
  return { name, role: "worker", lastSeenAt };
}

async function loadServer({ members = [], history = [], agents = [worker("worker-02"), worker("worker-01")] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-near-479-"));
  counter += 1;
  const serverFile = path.join(dir, `server-${counter}.mjs`);
  fs.copyFileSync(SERVER_SRC, serverFile);
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents, tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  setUsage(dir, members, history);
  process.env.GHOSTBUS_DATA = dataFile;
  const srv = await import(pathToFileURL(serverFile).href);
  return { srv, dir };
}

function setUsage(dir, members, history = []) {
  fs.writeFileSync(path.join(dir, "usage.json"), JSON.stringify({
    alert_at_pct: 80,
    members: members.map((m) => ({
      name: m.name, week_pct: m.week_pct,
      asof: new Date().toISOString(),
      reset: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    })),
    history,
  }));
}

function nearAlerts(srv) {
  return srv.computeAlerts().alerts.filter((a) => a.kind === "usage-near");
}

function fps(list) {
  return list.map((a) => a.fingerprint);
}

test("1. 用量接近告警指纹带当前 week_pct", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  const alerts = nearAlerts(srv);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "warning:usage-near:worker-02:71");
  assert.equal(alerts[0].weekPct, 71);
});

test("2. 清掉 71% 后同一数值 71% 不复现", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  const cleared = srv.clearAlert("warning:usage-near:worker-02:71", "总管");
  assert.equal(cleared.ok, true);
  const visible = srv.buildAlerts().alerts;
  assert.deepEqual(fps(visible.filter((a) => a.kind === "usage-near")), []);
  // 重复清除同一指纹幂等，不重复记审计、不报错。
  assert.equal(srv.clearAlert("warning:usage-near:worker-02:71", "总管").alreadyCleared, true);
});

test("3. 清掉 71% 后同一成员涨到 75% 时告警重新出现", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  assert.equal(srv.clearAlert("warning:usage-near:worker-02:71", "总管").ok, true);
  assert.deepEqual(fps(srv.buildAlerts().alerts.filter((a) => a.kind === "usage-near")), []);
  setUsage(dir, [{ name: "worker-02", week_pct: 75 }]);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-near");
  assert.equal(visible.length, 1);
  assert.equal(visible[0].fingerprint, "warning:usage-near:worker-02:75");
  assert.equal(visible[0].agent, "worker-02");
});

test("4. 旧清除记录不影响其他成员", async () => {
  const { srv } = await loadServer({ members: [
    { name: "worker-02", week_pct: 71 },
    { name: "worker-01", week_pct: 71 },
  ] });
  assert.equal(srv.clearAlert("warning:usage-near:worker-02:71", "总管").ok, true);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-near");
  assert.deepEqual(fps(visible), ["warning:usage-near:worker-01:71"]);
});

test("5. 旧清除记录不复活：条件消失后记录失效，71% 再触发时重新出现", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  assert.equal(srv.clearAlert("warning:usage-near:worker-02:71", "总管").ok, true);
  // 用量回落到 50%：告警消失，过期清除记录被 visibleAlerts 清理。
  setUsage(dir, [{ name: "worker-02", week_pct: 50 }]);
  assert.deepEqual(fps(srv.buildAlerts().alerts.filter((a) => a.kind === "usage-near")), []);
  const clears = JSON.parse(fs.readFileSync(path.join(dir, "alerts-cleared.json"), "utf8"));
  assert.deepEqual(clears, []);
  // 再涨回 71%：旧清除记录已失效，告警重新出现。
  setUsage(dir, [{ name: "worker-02", week_pct: 71 }]);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-near");
  assert.equal(visible.length, 1);
  assert.equal(visible[0].fingerprint, "warning:usage-near:worker-02:71");
});

test("6. alert_push 去重不受影响：同一数值指纹稳定、不同数值指纹不同", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  const first = nearAlerts(srv);
  const second = nearAlerts(srv);
  assert.equal(first.length, 1);
  assert.equal(second.length, 1);
  // 同一数值两次算出同一指纹：去重键稳定，不会重复推。
  assert.equal(first[0].fingerprint, second[0].fingerprint);
  // 不同数值指纹不同：alert_push 按指纹去重时 75% 是新告警。
  const other = srv.alertFingerprint({ level: "warning", kind: "usage-near", agent: "worker-02", weekPct: 75 });
  assert.notEqual(first[0].fingerprint, other);
  assert.equal(other, "warning:usage-near:worker-02:75");
});

test("7. 用量到线（critical）指纹不变，不带数值后缀", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 85 }] });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "usage-line");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "critical:usage-line:worker-02");
});

test("8. 用量突增（#425）指纹不变，仍带起止值", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-01", week_pct: 51 }],
    history: [
      { member: "worker-01", week_pct: 31,
        recorded_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), asof: "01:00" },
      { member: "worker-01", week_pct: 51,
        recorded_at: new Date(Date.now() - 3600 * 1000).toISOString(), asof: "02:00" },
    ],
  });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "用量突增");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "warning:用量突增:worker-01:31-51");
});

test("9. 其他 kind 指纹不变：成员无动静仍为 level:kind:agent", async () => {
  const { srv } = await loadServer({
    members: [],
    agents: [worker("worker-02", LONG_AGO), worker("worker-01")],
  });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "member-silent");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "critical:member-silent:worker-02");
});

test("10. 历史按新指纹分别记录：71% 与 75% 是两条记录，同一数值不重复建记录", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  srv.buildAlerts();
  srv.buildAlerts();
  let history = srv.listAlertsHistory();
  let rec71 = history.filter((h) => h.fingerprint === "warning:usage-near:worker-02:71");
  assert.equal(rec71.length, 1);
  assert.equal(rec71[0].count, 2);
  setUsage(dir, [{ name: "worker-02", week_pct: 75 }]);
  srv.buildAlerts();
  history = srv.listAlertsHistory();
  const rec75 = history.filter((h) => h.fingerprint === "warning:usage-near:worker-02:75");
  assert.equal(rec75.length, 1);
  assert.equal(rec75[0].count, 1);
  assert.equal(history.filter((h) => h.kind === "usage-near").length, 2);
});
}


// ---- 原件节：tests/test_usage_autopause.mjs（脚本型转 node:test 汇总） ----
test('usage autopause script checks', async () => {
// 用量自动停派测试（主人 2026-12-03 定：除总管外，成员本周用量到 95%
// 自动触发停派开关）。把 console/server.mjs 复制到临时目录配夹具后
// import，只测 applyUsageAutoPause 的行为，不碰真实数据文件。
// 覆盖：到线自动停派、总管豁免、线下不触发、幂等、自动停派可自动恢复、
// 手动停派永不自动恢复、审计落笔。
// 改坏验证（2026-12-03 已实测）：把函数内 rec.by === AUTO_PAUSE_BY 反转
// 为 !== → 3 项 FAIL；把 m.week_pct >= pauseAt 改为 > 且成员恰好 95 →
// 2 项 FAIL。两种变异均变红，本测试有杀伤力。

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "autopause-"));
fs.copyFileSync(path.join(here, "..", "console", "server.mjs"), path.join(dir, "server.mjs"));
// 任务 #690：server.mjs  import ./server-usage-nudge-writeback.mjs，
// 临时目录里须与部署布局一致、把同目录模块一起拷过去，否则 import 失败。
// #1777 仓库复跑本节为唯一红项（40 pass 1 fail 的分母与末节汇总
// 测试吻合）：现行 server 可能新增同目录 import，只拷写回一件会
// import 失败。改为把 console/ 下全部 .mjs 兄弟模块一并拷入，
// 与部署布局一致；断言原文不变。
for (const f of fs.readdirSync(path.join(here, "..", "console"))) {
  if (f.endsWith(".mjs") && f !== "server.mjs")
    fs.copyFileSync(path.join(here, "..", "console", f), path.join(dir, f));
}
// 服务端 import 期读中转数据文件：指向临时目录桩，不碰真实数据。
process.env.GHOSTBUS_DATA = path.join(dir, "ghostbus-data.json");
fs.writeFileSync(process.env.GHOSTBUS_DATA, JSON.stringify(
  { agents: [], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
const write = (f, v) => fs.writeFileSync(path.join(dir, f), JSON.stringify(v, null, 2));
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
// #1773 修复：现行 isUsageStale 把无 asof/超 1 小时/已过重置的旧值判
// 过期，过期值不自动停派；原夹具成员无 asof/reset 故 worker-a 不停派
// 预存红。按规格给夹具动态补新鲜 asof（当前东京墙钟）与未来 reset，
// 不绑历史日期，停派/恢复断言原文不变。
const tokyoWall = (ms) => new Date(ms + 9 * 3600 * 1000).toISOString()
  .slice(0, 16).replace("T", " ");
const freshAsof = tokyoWall(Date.now());
const futureReset = tokyoWall(Date.now() + 7 * 24 * 3600 * 1000) + " JST";
const fresh = { asof: freshAsof, reset: futureReset };
write("usage.json", { alert_at_pct: 80, pause_at_pct: 95, members: [
  { name: "chovy", role: "总管", week_pct: 99, ...fresh },
  { name: "worker-a", role: "成员", week_pct: 96, ...fresh },
  { name: "worker-b", role: "成员", week_pct: 94, ...fresh },
  { name: "worker-c", role: "成员", week_pct: 96, ...fresh },
  { name: "worker-d", role: "成员", week_pct: 30, ...fresh } ], history: [] });
write("dispatch-pause.json", [
  { name: "worker-c", pausedAt: "2026-12-01T00:00:00.000Z", by: "总管" },
  { name: "worker-d", pausedAt: "2026-12-01T00:00:00.000Z", by: "auto-usage" } ]);

const srv = await import(path.join(dir, "server.mjs"));
let fails = 0;
const eq = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? "PASS" : "FAIL"), label, ok ? "" : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
};
const ch = srv.applyUsageAutoPause();
eq("changes-1", ch.map(c => c.name + ":" + c.paused).sort(), ["worker-a:true", "worker-d:false"]);
eq("paused-set-1", read("dispatch-pause.json").map(r => r.name).sort(), ["worker-a", "worker-c"]);
eq("a-by-auto", read("dispatch-pause.json").find(r => r.name === "worker-a").by, "auto-usage");
eq("idempotent", srv.applyUsageAutoPause(), []);
let u = read("usage.json"); u.members.find(m => m.name === "worker-c").week_pct = 10; write("usage.json", u);
srv.applyUsageAutoPause();
eq("manual-survives", read("dispatch-pause.json").map(r => r.name).sort(), ["worker-a", "worker-c"]);
u = read("usage.json"); u.members.find(m => m.name === "worker-a").week_pct = 50; write("usage.json", u);
eq("auto-resume", srv.applyUsageAutoPause(), [{ name: "worker-a", paused: false, week_pct: 50 }]);
eq("paused-set-final", read("dispatch-pause.json").map(r => r.name), ["worker-c"]);
const audit = read("audit.json");
eq("audit-has-pause", audit.some(x => x.action === "member.dispatch-paused" && x.target === "member:worker-a" && x.actor === "auto-usage"), true);
eq("audit-has-resume", audit.some(x => x.action === "member.dispatch-resumed" && x.target === "member:worker-a"), true);
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails === 0 ? "ALL-PASS" : `FAILURES=${fails}`);
assert.equal(fails, 0, `autopause failures=${fails}`);
});
