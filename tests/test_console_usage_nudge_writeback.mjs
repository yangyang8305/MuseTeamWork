// test_console_usage_nudge_writeback.mjs — 用量自报完成回报自动写回测试（任务 #690）。
//
// 测新模块 server-usage-nudge-writeback.mjs（纯模块导入断言，不启控制台
// 服务、不连中转、不碰真实 usage.json，桩数据全部在临时目录）。
// 覆盖：两号真实文面各解析出正确 week_pct/extra/reset/asof；端到端写回
// （#687/#688 实况：台账旧值 15%/13% → 35%/27%）；asof 旧于台账不写；
// 解析失败不写只记一条日志；同任务重复扫描不重复追加 history（幂等，
// 含台账 asof 被人工改旧后仍不重复追加）；非 console 建的任务不写回；
// 未完成/非自报标题任务不处理；基线检出（v75 无写回导出）。
//
// 运行：node --test tests/test_console_usage_nudge_writeback.mjs
// 跑基线对照：TEST_WRITEBACK_SRC=../server-v75.mjs \
//   TEST_BASELINE_SRC=../server-v75.mjs \
//   node --test tests/test_console_usage_nudge_writeback.mjs
// （被测模块由环境变量指定，默认新模块；v75 缺写回导出，前 8 项应在
//   needWriteback() 处失败，基线检出项本身仍通过；见末尾“基线对照结果”。）
// （node:test，无外部依赖。）
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测模块：默认新写回模块；TEST_WRITEBACK_SRC 可改成 v75 基线跑对照。
const MODULE_SRC = process.env.TEST_WRITEBACK_SRC || "../server-usage-nudge-writeback.mjs";
// 基线文件：v75 服务端（只用于“基线检出”一项，断言其无写回导出）。
// 仓库内基线在仓库根 server-v75.mjs。
const BASELINE_SRC = process.env.TEST_BASELINE_SRC || "../server-v75.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-nudge-writeback-"));
const moduleFile = path.join(tmp, "server-under-test.mjs");
fs.copyFileSync(path.resolve(HERE, MODULE_SRC), moduleFile);
const mod = await import(pathToFileURL(moduleFile).href);
const stateFile = path.join(tmp, "usage-nudge-writeback.json");
const usageFile = path.join(tmp, "usage.json");

after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

// v75 基线无写回入口：同套测试跑基线时，前 8 项都在这里失败（≥4 项）。
function needWriteback() {
  assert.equal(typeof mod.parseUsageReport, "function",
    "被测模块无 parseUsageReport 写回入口（v75 基线无写回能力）");
  assert.equal(typeof mod.runUsageNudgeWriteback, "function",
    "被测模块无 runUsageNudgeWriteback 写回入口（v75 基线无写回能力）");
}

const NOW = Date.now();
const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

// —— 两号真实文面（bus 实取原文，一字不改；#687 为任务 result，#688 为任务 result）——
// worker-01 任务结果文本：
const W01_RESULT = "#687 用量自报（2026-12-09 08:15 JST 查）：本周已用 35%（免费周限额）；额外池已用 0%，剩余 1B tokens；重置时间 Dec 13 at 11:11 PM JST";
// worker-02 任务结果文本（多行原文；此前一版误用了任务书的单行转述并配错了日期，已按 bus 实取纠正）：
const W02_RESULT = "用量自报（2026-12-08 23:18 UTC 查询）：\n- 本周用量：27%（免费周限额），与上次记录持平，无订阅\n- 额外池：0% 已用，剩余 1B tokens\n- 重置时间：2026-12-13 15:46 UTC（2026-12-14 00:46 JST）";

// —— 台账桩：#687/#688 完成前的旧值（worker-01 15%、worker-02 13%）——
function usageFixture() {
  return {
    alert_at_pct: 80,
    members: [
      { name: "chovy", role: "总管", week_pct: 15, extra: "已用 7%，剩 2.7B",
        asof: "2026-12-08 23:00 自查", reset: "2026-12-13 23:09 JST" },
      { name: "worker-01", role: "成员", week_pct: 15, extra: "0% 已用，剩 1B",
        asof: "2026-12-08 23:00 任务 680 回报", reset: "2026-12-06 23:09 JST" },
      { name: "worker-02", role: "成员", week_pct: 13, extra: "0% 已用，剩 1B",
        asof: "2026-12-08 23:00 任务 681 回报", reset: "2026-12-07 00:45 JST" },
    ],
    updated: "2026-12-08",
    history: [],
  };
}

let usageObj;
function freshUsage() {
  usageObj = usageFixture();
  fs.writeFileSync(usageFile, JSON.stringify(usageObj, null, 2));
  fs.rmSync(stateFile, { force: true });
  return usageObj;
}
function runWriteback(data, opts = {}) {
  const errors = [];
  const audits = [];
  const r = mod.runUsageNudgeWriteback({
    data,
    usage: usageObj,
    nowMs: opts.nowMs ?? NOW,
    writeUsage: (u) => {
      usageObj = u;
      fs.writeFileSync(usageFile, JSON.stringify(u, null, 2));
    },
    stateFile,
    logError: (...a) => errors.push(a.join(" ")),
    appendAudit: (action, target, detail, actor) =>
      audits.push({ action, target, detail, actor }),
  });
  return { r, errors, audits };
}
function member(name) {
  return usageObj.members.find((m) => m.name === name);
}
function data687688() {
  return {
    tasks: [
      { id: 687, title: "用量自报", assignee: "worker-01", status: "done",
        createdBy: "console", createdAt: iso(NOW - 60 * MIN),
        updatedAt: "2026-12-08T23:15:30Z", result: W01_RESULT },
      { id: 688, title: "用量自报", assignee: "worker-02", status: "done",
        createdBy: "console", createdAt: "2026-12-08T23:18:05Z",
        updatedAt: "2026-12-08T23:53:13Z", result: "" }, // 结果为空，走消息路径
    ],
    messages: [
      { id: 5001, from: "worker-02", to: "console",
        createdAt: "2026-12-08T23:18:30Z", body: W02_RESULT },
    ],
  };
}

test("解析-worker-01 真实文面：35% / 额外池 0% 剩 1B / 重置 2026-12-13 23:11 JST / asof 2026-12-08T23:15:00Z", () => {
  needWriteback();
  const p = mod.parseUsageReport(W01_RESULT,
    { taskId: 687, completedAt: "2026-12-08T23:15:30Z" });
  assert.ok(p, "worker-01 文面应解析成功");
  assert.equal(p.week_pct, 35);
  assert.equal(p.extra_pct, 0);
  assert.equal(p.extra_remaining, "1B");
  assert.equal(p.extra, "0% 已用，剩 1B");
  assert.equal(p.reset, "2026-12-13 23:11 JST");
  // asof 推导：文中 "2026-12-09 08:15 JST 查" 为东京墙钟时间，
  // 减 9 小时得 UTC 2026-12-08T23:15:00Z；台账文本写东京墙钟。
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:15:00Z"));
  assert.equal(p.asof, "2026-12-09 08:15 任务 687 回报");
});

test("解析-worker-02 真实文面：27% / 额外池 0% 剩 1B / 重置 2026-12-13 15:46 UTC / asof 2026-12-08T23:18:00Z", () => {
  needWriteback();
  const p = mod.parseUsageReport(W02_RESULT,
    { taskId: 688, completedAt: "2026-12-08T23:18:57Z" });
  assert.ok(p, "worker-02 文面应解析成功");
  assert.equal(p.week_pct, 27);
  assert.equal(p.extra_pct, 0);
  assert.equal(p.extra_remaining, "1B");
  assert.equal(p.extra, "0% 已用，剩 1B");
  assert.equal(p.reset, "2026-12-13 15:46 UTC");
  // asof 推导：文中 "2026-12-08 23:18 UTC 查询" 自带日期，直接按 UTC 取
  // 2026-12-08T23:18:00Z（与任务实际完成 2026-12-08T23:18:57Z 同日）；
  // 台账文本写东京墙钟 2026-12-09 08:18。
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:18:00Z"));
  assert.equal(p.asof, "2026-12-09 08:18 任务 688 回报");
});

test("回退-缺日期的 HH:MM UTC 查询配任务完成日期：asof 2026-12-08T23:18:00Z", () => {
  needWriteback();
  // 文中只有时刻无日期时，配任务完成日期（completedAt 的 UTC 日期）取 asof。
  const p = mod.parseUsageReport(
    "任务 #688 已完成。用量自报（23:18 UTC 查询）：本周 27%（免费周限额，与上次持平）、额外池 0% 已用剩余 1B tokens、重置时间 2026-12-13 15:46 UTC",
    { taskId: 688, completedAt: "2026-12-08T23:19:00Z" });
  assert.ok(p, "缺日期文面应解析成功");
  assert.equal(p.week_pct, 27);
  assert.equal(p.reset, "2026-12-13 15:46 UTC");
  assert.equal(p.asofMs, Date.parse("2026-12-08T23:18:00Z"));
  assert.equal(p.asof, "2026-12-09 08:18 任务 688 回报");
});

test("端到端写回 #687/#688：台账 15%/13% → 35%/27%，history 各追加 1 条", () => {
  needWriteback();
  freshUsage();
  const { r, errors, audits } = runWriteback(data687688());
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.ok, true);
  assert.equal(r.updated, 2, JSON.stringify(r));
  assert.equal(member("worker-01").week_pct, 35);
  assert.equal(member("worker-01").extra, "0% 已用，剩 1B");
  assert.equal(member("worker-01").reset, "2026-12-13 23:11 JST");
  assert.equal(member("worker-01").asof, "2026-12-09 08:15 任务 687 回报");
  assert.equal(member("worker-02").week_pct, 27);
  assert.equal(member("worker-02").extra, "0% 已用，剩 1B");
  assert.equal(member("worker-02").reset, "2026-12-13 15:46 UTC");
  assert.equal(member("worker-02").asof, "2026-12-09 08:18 任务 688 回报");
  assert.equal(usageObj.history.length, 2, JSON.stringify(usageObj.history));
  assert.deepEqual(
    usageObj.history.map((h) => [h.member, h.week_pct, h.asof]),
    [["worker-01", 35, "2026-12-09 08:15 任务 687 回报"],
     ["worker-02", 27, "2026-12-09 08:18 任务 688 回报"]]);
  assert.ok(usageObj.history.every((h) => typeof h.recorded_at === "string"
    && h.recorded_at.endsWith("+09:00")), JSON.stringify(usageObj.history));
  // 磁盘上的 usage.json 与内存一致（writeUsage 真写了文件）。
  const onDisk = JSON.parse(fs.readFileSync(usageFile, "utf8"));
  assert.equal(onDisk.members.find((m) => m.name === "worker-01").week_pct, 35);
  assert.equal(onDisk.members.find((m) => m.name === "worker-02").week_pct, 27);
  // 成功写回各记一条审计。
  assert.equal(audits.filter((a) => a.action === "usage.nudge-writeback").length, 2,
    JSON.stringify(audits));
});

test("asof 旧于台账不写：台账已有更新回报时 #687 文面不再覆盖", () => {
  needWriteback();
  freshUsage();
  member("worker-01").asof = "2026-12-09 09:00 任务 690 回报"; // 东京 09:00，新于回报 08:15
  member("worker-01").week_pct = 40;
  const before = JSON.stringify(usageObj);
  const { r, errors } = runWriteback(data687688());
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.updated, 1, JSON.stringify(r)); // 只有 worker-02 写回
  assert.ok(r.results.some((x) => x.taskId === 687 && x.status === "skipped"
    && x.skipped === "stale-asof"), JSON.stringify(r));
  assert.equal(member("worker-01").week_pct, 40, "旧回报不得覆盖台账新值");
  assert.equal(member("worker-01").asof, "2026-12-09 09:00 任务 690 回报");
  assert.equal(usageObj.history.filter((h) => h.member === "worker-01").length, 0,
    "旧回报不得追加 history");
});

test("解析失败不写只记一条日志：无数字的回报不碰台账", () => {
  needWriteback();
  freshUsage();
  const before = JSON.stringify(usageObj);
  const data = {
    tasks: [{ id: 689, title: "用量自报", assignee: "worker-01", status: "done",
      createdBy: "console", createdAt: iso(NOW - 60 * MIN),
      updatedAt: iso(NOW - 10 * MIN), result: "已收到，数字稍后补上" }],
    messages: [],
  };
  const { r, errors } = runWriteback(data);
  assert.equal(r.updated, 0, JSON.stringify(r));
  assert.ok(r.results.some((x) => x.taskId === 689 && x.status === "parse-failed"),
    JSON.stringify(r));
  assert.equal(errors.length, 1, "解析失败只记一条日志: " + JSON.stringify(errors));
  assert.match(errors[0], /689/);
  assert.equal(JSON.stringify(usageObj), before, "解析失败不得改台账");
  assert.equal(usageObj.history.length, 0, "解析失败不得追加 history");
  // 本模块不调中转、不建任务：无 bus 调用可言（构造上无此入口）。
  assert.equal(typeof mod.busCall, "undefined");
});

test("幂等：同任务重复扫描不重复追加 history，台账 asof 改旧后仍不追加", () => {
  needWriteback();
  freshUsage();
  const data = data687688();
  let out = runWriteback(data);
  assert.equal(out.r.updated, 2, JSON.stringify(out.r));
  assert.equal(usageObj.history.length, 2);
  // 第二次扫描：两任务都已处理，history 不变。
  out = runWriteback(data);
  assert.equal(out.r.updated, 0, JSON.stringify(out.r));
  assert.equal(usageObj.history.length, 2, "重复扫描不得重复追加 history");
  assert.ok(out.r.results.every((x) => x.status === "skipped"
    && x.skipped === "already-processed"), JSON.stringify(out.r));
  // 台账 asof 被人工改旧后重扫：仍以已处理状态为准，不追加。
  member("worker-01").asof = "2026-12-08 23:00 任务 680 回报";
  out = runWriteback(data);
  assert.equal(out.r.updated, 0, JSON.stringify(out.r));
  assert.equal(usageObj.history.length, 2, "改旧 asof 后重扫仍不得追加");
  assert.ok(out.r.results.some((x) => x.taskId === 687
    && x.skipped === "already-processed"), JSON.stringify(out.r));
});

test("非 console 建的任务不写回：建任务者不是 console 时跳过", () => {
  needWriteback();
  freshUsage();
  const before = JSON.stringify(usageObj);
  const data = {
    tasks: [{ id: 687, title: "用量自报", assignee: "worker-01", status: "done",
      createdBy: "chovy", createdAt: iso(NOW - 60 * MIN),
      updatedAt: "2026-12-08T23:15:30Z", result: W01_RESULT }],
    messages: [],
  };
  const { r, errors } = runWriteback(data);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.updated, 0, JSON.stringify(r));
  assert.ok(r.results.some((x) => x.taskId === 687 && x.status === "skipped"
    && x.skipped === "not-console"), JSON.stringify(r));
  assert.equal(JSON.stringify(usageObj), before, "非 console 任务不得改台账");
});

test("未完成/非自报标题任务不处理：queued 自报与 done 的其他任务都跳过", () => {
  needWriteback();
  freshUsage();
  const before = JSON.stringify(usageObj);
  const data = {
    tasks: [
      { id: 687, title: "用量自报", assignee: "worker-01", status: "queued",
        createdBy: "console", createdAt: iso(NOW - 60 * MIN),
        updatedAt: iso(NOW - 10 * MIN), result: W01_RESULT },
      { id: 690, title: "调研同类产品", assignee: "worker-01", status: "done",
        createdBy: "console", createdAt: iso(NOW - 60 * MIN),
        updatedAt: iso(NOW - 10 * MIN), result: W01_RESULT },
    ],
    messages: [],
  };
  const { r, errors } = runWriteback(data);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(r.updated, 0, JSON.stringify(r));
  assert.equal(r.results.length, 0, "未完成/非自报标题不得进入处理: " + JSON.stringify(r));
  assert.equal(JSON.stringify(usageObj), before, "不得改台账");
  assert.equal(usageObj.history.length, 0);
});

test("基线检出：v75 基线无写回导出（parseUsageReport / runUsageNudgeWriteback 均缺失）", async () => {
  const baselineFile = path.join(tmp, "server-v75-baseline.mjs");
  fs.copyFileSync(path.resolve(HERE, BASELINE_SRC), baselineFile);
  const base = await import(pathToFileURL(baselineFile).href);
  assert.equal(typeof base.parseUsageReport, "undefined",
    "v75 不应有 parseUsageReport");
  assert.equal(typeof base.runUsageNudgeWriteback, "undefined",
    "v75 不应有 runUsageNudgeWriteback");
  assert.equal(typeof base.runUsageAutoNudge, "function",
    "v75 应仍有 runUsageAutoNudge（对照有效：基线文件本身可导入）");
});
