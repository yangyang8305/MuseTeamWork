// tests/test_console_usage_spike_814.mjs — 任务 #814 用量增速告警。
//
// 测 computeAlertsFromData 的新增增速分支（server.mjs，v99 基线改后）。
// 口径（任务书）：usage.json 的 history 里，同一成员 24 小时内 week_pct
// 涨 ≥15 个百分点即出一条 warning（kind 用量增速，指纹带起止值，沿 #425
// 同款口径）；24 小时窗口按 history 的 recorded_at 计，以最新记录点为
// 锚；现有 80%/95% 线逻辑不动；三号成员一视同仁。
//
// 运行（在 task-814/ 解包目录，或本任务 work 目录）：
//   node --test tests/test_console_usage_spike_814.mjs
// 跑 v99 基线对照：
//   TEST_SERVER_SRC=<v99 server-v99.mjs 路径> \
//     node --test tests/test_console_usage_spike_814.mjs
// （被测模块由环境变量指定，默认 tests/ 上一级的 server.mjs；同套跑
// 基线时增速分支不存在，触发类断言应失败，实测见 README。测试只调
// computeAlertsFromData(d, usage) 纯函数，不启控制台服务、不连中转、
// 不碰真实 usage.json，桩数据全部在内存与临时目录。）
//
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测模块：默认改后 server.mjs；TEST_SERVER_SRC 可改成 v99 基线跑对照。
const MODULE_SRC = process.env.TEST_SERVER_SRC || "../server-v100.mjs"; // 总管入库适配：仓库根 server.mjs 是 12 月 3 日旧夹具，默认测 v100 版（#808/#794 同款口径）

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-spike-814-"));
const moduleFile = path.join(tmp, "server-under-test.mjs");
fs.copyFileSync(path.resolve(HERE, MODULE_SRC), moduleFile);
// server.mjs 顶层 import ./server-usage-nudge-writeback.mjs（同级模块）；
// computeAlertsFromData 不调它，临时目录里放一个仅满足 import 的桩，
// 使测试自包含、不依赖仓库布局。桩函数测试中不会被调用。
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { throw new Error(\"stub: not used by this test\"); }\n" +
  "export function writeUsageFile() { throw new Error(\"stub: not used by this test\"); }\n" + "export function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");
const mod = await import(pathToFileURL(moduleFile).href);

const T0 = Date.parse("2026-12-09T00:00:00.000Z");
const iso = (ms) => new Date(ms).toISOString();
const H = 3600 * 1000;

function usageWith(history, members) {
  return {
    alert_at_pct: 80,
    pause_at_pct: 95,
    members: members ?? historyMembers(history),
    history,
  };
}
// 成员当前值取各自 history 最新一点（<70，避免触发用量接近/到线告警）。
function historyMembers(history) {
  const latest = new Map();
  for (const h of history) {
    const ms = Date.parse(h.recorded_at || 0) || 0;
    if (!latest.has(h.member) || ms >= (Date.parse(latest.get(h.member).recorded_at || 0) || 0))
      latest.set(h.member, h);
  }
  return [...latest.values()].map((h) => ({
    name: h.member, week_pct: h.week_pct, asof: h.asof || h.recorded_at, reset: "2026-12-13 15:46 UTC",
  }));
}
function run(history, members) {
  assert.equal(typeof mod.computeAlertsFromData, "function", "被测模块无 computeAlertsFromData 入口");
  const d = { events: [], agents: [], tasks: [], messages: [], files: {} };
  return mod.computeAlertsFromData(d, usageWith(history, members));
}
function growth(history, members) {
  return run(history, members).alerts.filter((a) => a.kind === "用量增速");
}
function pt(member, week_pct, atMs, asof) {
  return { member, week_pct, recorded_at: iso(atMs), asof: asof || iso(atMs) };
}

test("24h 内 +20 点触发：warning，指纹含起止值", () => {
  const history = [
    pt("worker-02", 30, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  const found = growth(history);
  assert.equal(found.length, 1, "应恰好出一条用量增速告警");
  const a = found[0];
  assert.equal(a.level, "warning");
  assert.equal(a.agent, "worker-02");
  assert.equal(a.spikeFrom, 30);
  assert.equal(a.spikeTo, 50);
  assert.equal(a.fingerprint, "warning:用量增速:worker-02:30-50");
  assert.match(a.title, /20 个百分点/);
  assert.match(a.title, /30% → 50%/);
});

test("24h 内 +5 点不触发", () => {
  const history = [
    pt("worker-02", 45, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("跨 24 小时不触发：25 小时涨 20 点", () => {
  const history = [
    pt("worker-02", 30, T0),
    pt("worker-02", 50, T0 + 25 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("边界：恰好 +15 点触发", () => {
  const history = [
    pt("worker-02", 35, T0),
    pt("worker-02", 50, T0 + 23 * H),
  ];
  const found = growth(history);
  assert.equal(found.length, 1);
  assert.equal(found[0].fingerprint, "warning:用量增速:worker-02:35-50");
});

test("边界：+14 点不触发", () => {
  const history = [
    pt("worker-02", 36, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("增速回落不触发：30→55→40，窗口内涨 10 点", () => {
  const history = [
    pt("worker-02", 30, T0),
    pt("worker-02", 55, T0 + 5 * H),
    pt("worker-02", 40, T0 + 10 * H),
  ];
  assert.equal(growth(history).length, 0);
});

test("三号成员一视同仁：worker-01 同样 +20 点触发", () => {
  const history = [
    pt("worker-02", 40, T0),
    pt("worker-02", 42, T0 + 10 * H),
    pt("worker-01", 20, T0),
    pt("worker-01", 40, T0 + 12 * H),
  ];
  const found = growth(history);
  assert.equal(found.length, 1);
  assert.equal(found[0].agent, "worker-01");
  assert.equal(found[0].fingerprint, "warning:用量增速:worker-01:20-40");
});

test("只有一点不触发", () => {
  const history = [pt("worker-02", 50, T0)];
  assert.equal(growth(history).length, 0);
});

test("同一输入两次指纹相同；不同一跳指纹不同", () => {
  const h1 = [
    pt("worker-02", 30, T0),
    pt("worker-02", 50, T0 + 10 * H),
  ];
  const f1 = growth(h1)[0].fingerprint;
  const f2 = growth(h1)[0].fingerprint;
  assert.equal(f1, f2, "同一跳重复计算指纹应不变");
  const h2 = [
    pt("worker-02", 50, T0),
    pt("worker-02", 70, T0 + 10 * H),
  ];
  const f3 = growth(h2)[0].fingerprint;
  assert.notEqual(f3, f1, "新一跳应是新指纹（清掉后可复现）");
  assert.equal(f3, "warning:用量增速:worker-02:50-70");
});

test("80%/95% 线逻辑不动：85% 仍出 usage-line critical 且无增速告警", () => {
  const history = [
    pt("worker-02", 84, T0),
    pt("worker-02", 85, T0 + 10 * H),
  ];
  const members = [{ name: "worker-02", week_pct: 85, asof: iso(T0 + 10 * H), reset: "2026-12-13 15:46 UTC" }];
  const { alerts } = run(history, members);
  assert.equal(growth(history, members).length, 0, "涨 1 点不应出增速告警");
  const line = alerts.filter((a) => a.kind === "usage-line");
  assert.equal(line.length, 1, "85% 应出用量到线告警");
  assert.equal(line[0].level, "critical");
  assert.equal(line[0].fingerprint, "critical:usage-line:worker-02:85");
});
