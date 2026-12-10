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
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测模块：默认新写回模块；TEST_WRITEBACK_SRC 可改成基线跑对照。
const MODULE_SRC = process.env.TEST_WRITEBACK_SRC || "../server-usage-nudge-writeback.mjs";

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

test("解析失败不记 processed：失败任务下个节拍重试，修好文面后写回", () => {
  needWriteback();
  const usage = {
    members: [{ name: "worker-01", role: "成员", week_pct: 15,
      extra: "0% 已用，剩 1B", reset: "2026-12-06 23:09 JST",
      asof: "2026-12-09 08:00 任务 799 回报" }],
    updated: "2026-12-09",
    history: [],
  };
  const nowMs = Date.parse("2026-12-10T00:06:38.302Z"); // 完成 5 分钟后的一拍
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
  // 第一拍：回报缺重置时间，解析失败；台账不动，且不记已处理。
  const bad = "本周已用 56%，额外池 0% 已用，剩余 1B tokens";
  const first = run(bad);
  assert.equal(first.r.updated, 0, JSON.stringify(first.r));
  assert.equal(first.r.results[0].status, "parse-failed", JSON.stringify(first.r));
  assert.equal(first.errors.length, 1, "解析失败只记一条日志");
  assert.equal(usage.members[0].week_pct, 15, "解析失败不得改台账");
  assert.equal(usage.history.length, 0, "解析失败不得追加 history");
  const stateAfterFail = mod.readWritebackState(stateFile);
  assert.equal(stateAfterFail.processed["800"], undefined,
    "解析失败不得记 processed，下拍须重试: " + JSON.stringify(stateAfterFail));
  // 第二拍：同一任务文面已修好（#800 实文），应正常写回，不再是
  // already-processed。
  const second = run(TEXT800);
  assert.equal(second.r.updated, 1, JSON.stringify(second.r));
  assert.equal(second.r.results[0].status, "updated", JSON.stringify(second.r));
  assert.equal(usage.members[0].week_pct, 56);
  assert.equal(usage.members[0].reset, "2026-12-13 23:11 JST");
  assert.equal(usage.members[0].asof, "2026-12-10 09:01 任务 800 回报");
  assert.equal(usage.history.length, 1);
  assert.notEqual(mod.readWritebackState(stateFile).processed["800"], undefined,
    "成功写回后才记 processed");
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
