// 任务 #741：频道讨论串停滞提醒服务端。
//
// 背景：GET /api/channel（串列表与整串视图）每串加 stale 与 lastActivityAt；
// /api/alerts 对最后活动超 24 小时无新消息的串出一条 warning（kind
// thread-stale，指纹 warning:thread-stale:<频道>:<串号>）；阈值 24 小时
// 只写成常量 STALE_THREAD_HOURS 一处。
//
// 用法（仓库布局默认测版本化文件 server-v87.mjs，即 #741 落地版；
// 仓库根 server.mjs 是 12 月 3 日钉住的旧版共享夹具，绝不覆盖，
// 故默认不指向它；共享区布局可用 STATE_MODULE 指回 ../server.mjs）：
//   node --test tests/test_console_thread_stale.mjs
// 换被测模块（同套测试跑 v85 基线，应失败——基线无新导出与新字段）：
//   STATE_MODULE=../server-v85.mjs node --test tests/test_console_thread_stale.mjs
// 测试只调导出的纯函数与编排函数，bus 全部用桩，不碰真实中转。
// 被测模块按 #722 同款做法复制进临时目录再导入：DIR 指向临时目录，
// 与运行位置无关；其兄弟 import ./server-usage-nudge-writeback.mjs
// （#690 用量自报写回，只在定时器里用，停滞代码不碰它）在临时目录里
// 用同名桩补齐导出（runUsageNudgeWriteback / writeUsageFile）。
// （node:test，无外部依赖。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v87.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "console-thread-stale-741-"));
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
fs.writeFileSync(path.join(TMP, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");

const {
  STALE_THREAD_HOURS,
  isThreadStale,
  channelThreadActivity,
  buildChannelThreadView,
  summarizeChannelThread,
  listChannelThreads,
  computeAlertsFromData,
} = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);

const H = 3600 * 1000;
const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();

// 桩 bus：按工具名分发到 handlers，记下每次调用（工具名与参数原文）。
function stubBus(handlers) {
  const calls = [];
  const bus = async (tool, args) => {
    calls.push({ tool, args });
    if (typeof handlers[tool] !== "function") throw new Error(`unexpected bus call: ${tool}`);
    return handlers[tool](args, calls);
  };
  bus.calls = calls;
  return bus;
}

// 空数据骨架：只留 messages，令 computeAlertsFromData 仅产出 thread-stale
//（无成员/任务/用量/文件数告警干扰）。
function dataWith(messages) {
  return { agents: [], tasks: [], messages, events: [], files: {} };
}
function staleAlerts(d) {
  return computeAlertsFromData(d, {}).alerts.filter((a) => a.kind === "thread-stale");
}

test("阈值常量一处：STALE_THREAD_HOURS 为 24，定义恰一次，两处使用都走常量", () => {
  assert.equal(STALE_THREAD_HOURS, 24);
  const src = fs.readFileSync(fileURLToPath(MODULE_URL), "utf8");
  assert.equal(src.match(/const STALE_THREAD_HOURS = 24;/g)?.length, 1,
    "阈值定义应恰有一处");
  assert.equal(src.match(/STALE_THREAD_HOURS \* 3600 \* 1000/g)?.length, 2,
    "判定与告警两处使用都应走常量，不另写字面量");
  // 边界：恰 24 小时不算停滞（严格大于），多 1 毫秒即停滞。
  assert.equal(isThreadStale(iso(NOW - 24 * H), NOW), false);
  assert.equal(isThreadStale(iso(NOW - 24 * H - 1), NOW), true);
  // 非法/缺失时间不判停滞。
  assert.equal(isThreadStale("", NOW), false);
  assert.equal(isThreadStale("not-a-date", NOW), false);
});

test("串摘要：超 24 小时无新消息判 stale，lastActivityAt 取末条时间", () => {
  const view = { name: "algorithms", thread: 806, messages: [
    { id: 806, from: "chovy", body: "全套测试怎么更快、更稳", at: iso(NOW - 30 * H) },
    { id: 807, from: "worker-01", body: "我先看一眼", at: iso(NOW - 29 * H) },
  ] };
  const s = summarizeChannelThread("algorithms", 806, view, NOW);
  assert.equal(s.stale, true);
  assert.equal(s.lastActivityAt, iso(NOW - 29 * H));
  assert.equal(s.lastAt, iso(NOW - 29 * H));
  assert.equal(s.count, 2);
});

test("串摘要：24 小时内有消息不判 stale", () => {
  const view = { name: "algorithms", thread: 806, messages: [
    { id: 806, from: "chovy", body: "全套测试怎么更快、更稳", at: iso(NOW - 2 * H) },
    { id: 807, from: "worker-01", body: "我先看一眼", at: iso(NOW - 1 * H) },
  ] };
  const s = summarizeChannelThread("algorithms", 806, view, NOW);
  assert.equal(s.stale, false);
  assert.equal(s.lastActivityAt, iso(NOW - 1 * H));
});

test("整串视图：带 stale 与 lastActivityAt（取排序后末条时间）", () => {
  const res = { messages: [
    { id: 808, from: "worker-02", to: "*", channel: "algorithms", body: "同意",
      threadId: 806, createdAt: iso(NOW - 30 * H) },
    { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "全套测试怎么更快、更稳",
      threadId: null, createdAt: iso(NOW - 31 * H) },
  ] };
  const v = buildChannelThreadView("algorithms", 806, res, NOW);
  assert.equal(v.lastActivityAt, iso(NOW - 30 * H));
  assert.equal(v.stale, true);
  assert.equal(v.messages.length, 2);
});

test("告警：停滞串出一条 warning，指纹带频道与串号，含最后活动与静默小时数", () => {
  const messages = [
    { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "根",
      threadId: null, createdAt: iso(NOW - 30 * H) },
    { id: 807, from: "worker-01", to: "*", channel: "algorithms", body: "回复",
      threadId: 806, createdAt: iso(NOW - 30 * H) },
  ];
  const found = staleAlerts(dataWith(messages));
  assert.equal(found.length, 1);
  const a = found[0];
  assert.equal(a.level, "warning");
  assert.equal(a.kind, "thread-stale");
  assert.equal(a.fingerprint, "warning:thread-stale:algorithms:806");
  assert.equal(a.channel, "algorithms");
  assert.equal(a.thread, 806);
  assert.equal(a.lastActivityAt, iso(NOW - 30 * H));
  assert.equal(a.silentHours, 30);
  assert.equal(a.at, iso(NOW - 30 * H));
});

test("告警：24 小时内不报警；串里有新回复后下一次计算即不再停滞", () => {
  const fresh = [
    { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "根",
      threadId: null, createdAt: iso(NOW - 2 * H) },
  ];
  assert.equal(staleAlerts(dataWith(fresh)).length, 0);
  // 同一串先停滞（末条 30 小时前），再追加一条新回复后重算即消失。
  const before = [
    { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "根",
      threadId: null, createdAt: iso(NOW - 31 * H) },
    { id: 807, from: "worker-01", to: "*", channel: "algorithms", body: "旧回复",
      threadId: 806, createdAt: iso(NOW - 30 * H) },
  ];
  assert.equal(staleAlerts(dataWith(before)).length, 1);
  const after = [...before,
    { id: 808, from: "worker-02", to: "*", channel: "algorithms", body: "新回复",
      threadId: 806, createdAt: iso(NOW - 10 * 60 * 1000) }];
  assert.equal(staleAlerts(dataWith(after)).length, 0);
});

test("告警：两串各一条不串扰——同频道一 stale 一 fresh，只报 stale 那条", () => {
  const messages = [
    { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "旧串根",
      threadId: null, createdAt: iso(NOW - 30 * H) },
    { id: 810, from: "chovy", to: "*", channel: "algorithms", body: "新串根",
      threadId: null, createdAt: iso(NOW - 1 * H) },
    { id: 811, from: "worker-01", to: "*", channel: "algorithms", body: "新串回复",
      threadId: 810, createdAt: iso(NOW - 30 * 60 * 1000) },
    { id: 900, from: "chovy", to: "worker-01", channel: "algorithms", body: "直发不是串",
      threadId: null, createdAt: iso(NOW - 40 * H) },
    { id: 100, from: "chovy", to: "*", channel: "general", body: "别频道旧串根",
      threadId: null, createdAt: iso(NOW - 50 * H) },
  ];
  const found = staleAlerts(dataWith(messages));
  assert.deepEqual(found.map((a) => a.fingerprint).sort(), [
    "warning:thread-stale:algorithms:806",
    "warning:thread-stale:general:100",
  ]);
  // 直发消息 900 不成串，不出告警；806 与 810 互不干扰。
  assert.ok(!found.some((a) => a.thread === 900 || a.thread === 810));
  // 汇总本身：根 + 回复归入同串取最晚时间，直发排除。
  assert.deepEqual(channelThreadActivity(messages), [
    { channel: "algorithms", thread: 806, lastActivityAt: iso(NOW - 30 * H) },
    { channel: "algorithms", thread: 810, lastActivityAt: iso(NOW - 30 * 60 * 1000) },
    { channel: "general", thread: 100, lastActivityAt: iso(NOW - 50 * H) },
  ]);
});

test("串列表：经桩 bus 列出的串带 stale 与 lastActivityAt", async () => {
  const bus = stubBus({
    bus_channels: () => ({ channels: [{ channel: "algorithms", messages: 5 }] }),
    bus_inbox: () => ({ messages: [
      { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "旧串",
        threadId: null, createdAt: iso(NOW - 30 * H) },
      { id: 810, from: "chovy", to: "*", channel: "algorithms", body: "新串",
        threadId: null, createdAt: iso(NOW - 1 * H) },
    ] }),
    bus_thread: (args) => {
      if (args.id === 806) return { messages: [
        { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "旧串",
          threadId: null, createdAt: iso(NOW - 30 * H) },
      ] };
      if (args.id === 810) return { messages: [
        { id: 810, from: "chovy", to: "*", channel: "algorithms", body: "新串",
          threadId: null, createdAt: iso(NOW - 1 * H) },
      ] };
      throw new Error(`unexpected thread id: ${args.id}`);
    },
  });
  const r = await listChannelThreads("algorithms", bus);
  assert.equal(r.threads.length, 2);
  const t806 = r.threads.find((t) => t.thread === 806);
  const t810 = r.threads.find((t) => t.thread === 810);
  assert.equal(t806.stale, true);
  assert.equal(t806.lastActivityAt, iso(NOW - 30 * H));
  assert.equal(t810.stale, false);
  assert.equal(t810.lastActivityAt, iso(NOW - 1 * H));
  // 串仍按串号倒序。
  assert.deepEqual(r.threads.map((t) => t.thread), [810, 806]);
});
