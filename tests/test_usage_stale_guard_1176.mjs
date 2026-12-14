// test_usage_stale_guard_1176.mjs — 任务 #1176 用量过期守卫移植测试。
// 覆盖：过期不告警（usage-line/usage-near/预测/突增/增速）、未过期
// 照常告警（负面）、已过重置不自动停派/自动停派过期恢复/手动停派
// 不恢复、重置后催报不被 fresh 与 24 小时冷却挡住、本地
// parseUsageResetMs（#936）导出语义不变（防与写回模块同名撞名回归）。
// 运行：node --test tests/test_usage_stale_guard_1176.mjs
// 候选默认 ../server-v121.mjs；基线对照用环境变量
// USAGE_SERVER_1176_SRC 指向未移植基线（应多项失败）。
// 写回模块默认 ../server-usage-nudge-writeback.mjs，不存在时回落
// ../../task-1172/server-usage-nudge-writeback.mjs（#1172 交付件，
// 现网已部署同版）；可用 USAGE_WRITEBACK_1176_SRC 覆盖。
// 测试把候选与写回模块拷进临时沙箱再导入：applyUsageAutoPause /
// runUsageAutoNudge 读同目录 usage.json 等文件，沙箱隔离不碰现网。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = process.env.USAGE_SERVER_1176_SRC
  || path.join(HERE, "..", "server-v121.mjs");
const WB_CANDIDATES = [
  process.env.USAGE_WRITEBACK_1176_SRC,
  path.join(HERE, "..", "server-usage-nudge-writeback.mjs"),
  path.join(HERE, "..", "..", "task-1172", "server-usage-nudge-writeback.mjs"),
].filter(Boolean);
const WB_SRC = WB_CANDIDATES.find((p) => fs.existsSync(p));
assert.ok(WB_SRC, "找不到 server-usage-nudge-writeback.mjs");

const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), "u1176-"));
fs.copyFileSync(SERVER_SRC, path.join(SANDBOX, "server.mjs"));
fs.copyFileSync(WB_SRC, path.join(SANDBOX, "server-usage-nudge-writeback.mjs"));
process.env.GHOSTBUS_DATA = path.join(SANDBOX, "ghostbus-data.json");
process.env.FLEET_WS_ROOT = SANDBOX;
const server = await import(pathToFileURL(path.join(SANDBOX, "server.mjs")).href);

const NOW = Date.parse("2026-12-14T02:10:00Z"); // 2026-12-14 11:10 JST
const EMPTY = { agents: [], tasks: [], events: [], messages: [] };
function usage(members, history = []) {
  return { alert_at_pct: 80, pause_at_pct: 95, members, history };
}
function kinds(alerts) { return alerts.map((a) => a.kind); }
const STALE_84 = { name: "chovy", role: "总管", week_pct: 84,
  reset: "2026-12-13 14:06 JST", asof: "2026-12-11 18:02 自查" };
const FRESH_84 = { ...STALE_84, reset: "2026-12-20", asof: "2026-12-14 10:56 自查" };

test("过期不告警：usage-line 旧周 84% 无告警", () => {
  const { alerts } = server.computeAlertsFromData(EMPTY, usage([STALE_84]), NOW);
  assert.deepEqual(kinds(alerts).filter((k) => k.startsWith("usage")), []);
});

test("负面：未过期到线照常告警（84% 新鲜）", () => {
  const { alerts } = server.computeAlertsFromData(EMPTY, usage([FRESH_84]), NOW);
  const line = alerts.filter((a) => a.kind === "usage-line");
  assert.equal(line.length, 1);
  assert.equal(line[0].weekPct, 84);
});

test("过期不告警：usage-near 75% 旧数据无告警；新鲜 75% 照常", () => {
  const stale = { name: "worker-01", week_pct: 75,
    reset: "2026-12-13 23:11 JST", asof: "2026-12-11 18:50 任务 916 回报" };
  const a1 = server.computeAlertsFromData(EMPTY, usage([stale]), NOW).alerts;
  assert.deepEqual(kinds(a1).filter((k) => k.startsWith("usage")), []);
  const fresh = { ...stale, reset: "2026-12-20 23:11 JST",
    asof: "2026-12-14 09:34 消息 1441 自报" };
  const a2 = server.computeAlertsFromData(EMPTY, usage([fresh]), NOW).alerts;
  assert.equal(a2.filter((a) => a.kind === "usage-near").length, 1);
});

test("asof 解析不了按过期：90% 不告警", () => {
  const m = { name: "worker-02", week_pct: 90, reset: "2026-12-20", asof: "未知" };
  const { alerts } = server.computeAlertsFromData(EMPTY, usage([m]), NOW);
  assert.deepEqual(kinds(alerts).filter((k) => k.startsWith("usage")), []);
});

test("已过重置且 asof 恰等于重置时刻：90% 不告警（#1106 形态）", () => {
  const m = { name: "worker-02", week_pct: 90,
    reset: "2026-12-13 15:46 UTC", asof: "2026-12-14 00:46 任务 1106 回报" };
  const { alerts } = server.computeAlertsFromData(EMPTY, usage([m]), NOW);
  assert.deepEqual(kinds(alerts).filter((k) => k.startsWith("usage")), []);
});

// 预测/突增/增速共用历史：24 小时内 50→75（突增 25 点、增速 25 点、
// 增速为正且重置在未来时预测触线）。
const HISTORY = [
  { member: "worker-01", week_pct: 50, asof: "2026-12-13 12:00 回报",
    recorded_at: "2026-12-13T03:00:00Z" },
  { member: "worker-01", week_pct: 75, asof: "2026-12-14 10:00 回报",
    recorded_at: "2026-12-14T01:00:00Z" },
];
const FRESH_75 = { name: "worker-01", week_pct: 75,
  reset: "2026-12-20 23:11 JST", asof: "2026-12-14 10:00 回报" };
const STALE_75 = { ...FRESH_75, asof: "2026-12-12 10:00 回报" }; // 超 24 小时

test("负面：新鲜数据预测/突增/增速照常告警", () => {
  const { alerts } = server.computeAlertsFromData(
    EMPTY, usage([FRESH_75], HISTORY), NOW);
  assert.ok(kinds(alerts).includes("usage-forecast"), kinds(alerts).join(","));
  assert.ok(kinds(alerts).includes("用量突增"), kinds(alerts).join(","));
  assert.ok(kinds(alerts).includes("用量增速"), kinds(alerts).join(","));
});

test("过期不告警：预测/突增/增速旧行全无", () => {
  const { alerts } = server.computeAlertsFromData(
    EMPTY, usage([STALE_75], HISTORY), NOW);
  assert.deepEqual(kinds(alerts).filter((k) =>
    k === "usage-forecast" || k === "用量突增" || k === "用量增速"), []);
});

test("isUsageStale 导出与 24 小时边界", () => {
  assert.equal(typeof server.isUsageStale, "function");
  const edge = { name: "worker-01", week_pct: 10,
    reset: "2026-12-20", asof: "2026-12-13 11:10 回报" }; // 恰 24 小时
  assert.equal(server.isUsageStale(edge, NOW), false);
  assert.equal(server.isUsageStale(edge, NOW + 60 * 1000), true);
});

test("本地 parseUsageResetMs（#936）语义不变：只到日按 UTC 午夜", () => {
  assert.equal(server.parseUsageResetMs("2026-12-20"),
    Date.parse("2026-12-20T00:00:00Z"));
  assert.equal(server.parseUsageResetMs("2026-12-20 23:11 JST"),
    Date.parse("2026-12-20T14:11:00Z"));
});

// --- 自动停派（沙箱 usage.json / dispatch-pause.json） ---
function writeSandboxUsage(members) {
  fs.writeFileSync(path.join(SANDBOX, "usage.json"),
    JSON.stringify(usage(members), null, 2));
}
function writePause(list) {
  fs.writeFileSync(path.join(SANDBOX, "dispatch-pause.json"),
    JSON.stringify(list, null, 2));
}
function readPause() {
  try {
    return JSON.parse(fs.readFileSync(
      path.join(SANDBOX, "dispatch-pause.json"), "utf8"));
  } catch { return []; }
}
const STALE_96 = { name: "worker-01", week_pct: 96,
  reset: "2026-12-13 23:11 JST", asof: "2026-12-11 18:50 任务 916 回报" };
const FRESH_96 = { ...STALE_96, reset: "2026-12-20 23:11 JST",
  asof: "2026-12-14 09:34 消息 1441 自报" };

test("已过重置不自动停派：过期 96% 不停派", () => {
  writeSandboxUsage([STALE_96]); writePause([]);
  const changes = server.applyUsageAutoPause(NOW);
  assert.deepEqual(changes, []);
  assert.deepEqual(readPause(), []);
});

test("负面：未过期 96% 照常自动停派", () => {
  writeSandboxUsage([FRESH_96]); writePause([]);
  const changes = server.applyUsageAutoPause(NOW);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].paused, true);
  assert.equal(readPause()[0].by, "auto-usage");
});

test("已自动停派且数据过期：自动恢复", () => {
  writeSandboxUsage([STALE_96]);
  writePause([{ name: "worker-01", paused: true, by: "auto-usage" }]);
  const changes = server.applyUsageAutoPause(NOW);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].paused, false);
});

test("负面：手动停派不因数据过期自动恢复", () => {
  writeSandboxUsage([STALE_96]);
  writePause([{ name: "worker-01", paused: true, by: "chovy" }]);
  const changes = server.applyUsageAutoPause(NOW);
  assert.deepEqual(changes, []);
  assert.equal(readPause()[0].by, "chovy");
});

// --- 重置后催报（沙箱无中转数据：成员不在 agents 表，
// 过了 fresh/cooldown 两关后会在 liveness 关 skipped:"silent"；
// 用 skipped 值区分是否被 fresh/cooldown 挡住，不真建任务） ---
function writeNudgeState(lastNudgedAt) {
  fs.writeFileSync(path.join(SANDBOX, "usage-auto-nudge.json"),
    JSON.stringify({ lastNudgedAt }, null, 2));
}
const RESET_PASSED_FRESH_ASOF = { name: "worker-02", week_pct: 90,
  reset: "2026-12-13 15:46 UTC", asof: "2026-12-14 00:46 任务 1106 回报" };

test("重置后催报：asof 看似新鲜也不被 fresh 挡住", async () => {
  writeSandboxUsage([RESET_PASSED_FRESH_ASOF]); writePause([]);
  writeNudgeState({});
  const r = await server.runUsageAutoNudge(NOW);
  assert.equal(r.results[0].member, "worker-02");
  assert.notEqual(r.results[0].skipped, "fresh");
  assert.equal(r.results[0].skipped, "silent"); // 沙箱无成员表，止步于此
});

test("重置后催报冷却 6 小时：3 小时前催过仍冷却、12 小时前放行", async () => {
  writeSandboxUsage([RESET_PASSED_FRESH_ASOF]); writePause([]);
  writeNudgeState({ "worker-02": new Date(NOW - 3 * 3600 * 1000).toISOString() });
  let r = await server.runUsageAutoNudge(NOW);
  assert.equal(r.results[0].skipped, "cooldown");
  writeNudgeState({ "worker-02": new Date(NOW - 12 * 3600 * 1000).toISOString() });
  r = await server.runUsageAutoNudge(NOW);
  assert.equal(r.results[0].skipped, "silent"); // 已过 6 小时冷却（旧口径 24 小时会被挡）
});

test("负面：未过重置且 asof 新鲜仍 skipped fresh", async () => {
  writeSandboxUsage([{ name: "worker-02", week_pct: 2,
    reset: "2026-12-20 15:46 UTC", asof: "2026-12-14 08:58 消息 1437 自报" }]);
  writePause([]); writeNudgeState({});
  const r = await server.runUsageAutoNudge(NOW);
  assert.equal(r.results[0].skipped, "fresh");
});
