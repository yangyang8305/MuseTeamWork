// 任务 #722：频道讨论串列表服务端。
//
// 背景：GET /api/channel?name=<频道名> 不带 thread 参数时，返回该频道全部串
// 的列表，每串含串号（根消息 id）、标题首行、首条与末条时间、消息数；
// 带 thread 时行为不变（读整串）。中转没有“列频道消息”工具，串根从
// bus_inbox 里找：频道根消息特征为 channel===频道名、threadId==null、
// to==="*"；直发消息 to===人名不是频道帖，必须排除。
//
// 用法（被测模块在 tests/ 上一级；仓库布局默认测版本化文件
// server-v87.mjs，即 #741 落地版——#741 给串摘要与整串视图加了
// lastActivityAt 与 stale 两字段，本文件 4 处期望已同步到新形状；
// 仓库根 server.mjs 是 12 月 3 日钉住的旧版共享夹具，绝不覆盖；
// 共享区布局可用 STATE_MODULE 指回 ../server.mjs）：
//   node --test tests/test_console_channel_threads.mjs
// 换被测模块（同套测试跑 v85 基线，应失败——基线无新字段，4 处期望对不上）：
//   STATE_MODULE=../server-v85.mjs node --test tests/test_console_channel_threads.mjs
// 测试只调导出的纯函数与编排函数，bus 全部用桩，不碰真实中转。
// 被测模块按 #711 同款做法复制进临时目录再导入：DIR 指向临时目录，
// 与运行位置无关；其兄弟 import ./server-usage-nudge-writeback.mjs
// （#690 用量自报写回，只在定时器里用，频道代码不碰它）在临时目录里
// 用同名桩补齐导出（runUsageNudgeWriteback / writeUsageFile）。
// （node:test，无外部依赖。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v87.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "console-channel-threads-722-"));
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
fs.writeFileSync(path.join(TMP, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");

const {
  extractChannelThreadRoots,
  summarizeChannelThread,
  listChannelThreads,
  getChannel,
  isThreadStale,
} = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);

// 任务 #741：串摘要与整串视图新增 lastActivityAt 与 stale 两个字段；
// stale 与运行时间有关（夹具末条在 2026-12-09，距今不足 24 小时为 false，
// 超 24 小时后为 true），期望值用被测模块的 isThreadStale 现算，不写死。
// 旧服务端无此导出时 isThreadStale 为 undefined，staleOf 回 false，
// deepEqual 仍因缺字段而失败（杀伤力保留）。
const staleOf = (t) => (typeof isThreadStale === "function" ? isThreadStale(t) : false);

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

// 实测 bus_channels 返回形状：{channels:[{channel, messages}]}。
const CHANNELS_RAW = { channels: [
  { channel: "general", messages: 844 },
  { channel: "console-e2e", messages: 6 },
  { channel: "algorithms", messages: 3 },
  { channel: "empty-chan", messages: 0 },
] };

// 实测线程数据（2026-12-09 中转现网值，用作夹具）：
// algorithms 串 806：根 806 chovy 发，标题首行「全套测试怎么更快、更稳」。
const THREAD_806_RAW = { messages: [
  { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "全套测试怎么更快、更稳",
    threadId: null, urgency: "normal", createdAt: "2026-12-09T01:43:22.003Z", readBy: [] },
  { id: 807, from: "worker-01", to: "*", channel: "algorithms", body: "我先看一眼",
    threadId: 806, urgency: "normal", createdAt: "2026-12-09T01:44:10.000Z", readBy: [] },
  { id: 808, from: "worker-02", to: "*", channel: "algorithms", body: "同意",
    threadId: 806, urgency: "normal", createdAt: "2026-12-09T01:44:58.957Z", readBy: [] },
] };
// console-e2e 串 838：根 838 console 发，标题首行「频道讨论端到端验证」。
const THREAD_838_RAW = { messages: [
  { id: 838, from: "console", to: "*", channel: "console-e2e", body: "频道讨论端到端验证",
    threadId: null, urgency: "normal", createdAt: "2026-12-09T07:56:45.266Z", readBy: [] },
  { id: 841, from: "worker-01", to: "*", channel: "console-e2e", body: "收到",
    threadId: 838, urgency: "normal", createdAt: "2026-12-09T08:00:00.000Z", readBy: [] },
  { id: 842, from: "worker-02", to: "*", channel: "console-e2e", body: "跟进",
    threadId: 838, urgency: "normal", createdAt: "2026-12-09T08:02:30.000Z", readBy: [] },
  { id: 846, from: "chovy", to: "*", channel: "console-e2e", body: "继续",
    threadId: 838, urgency: "normal", createdAt: "2026-12-09T08:05:00.000Z", readBy: [] },
  { id: 848, from: "worker-01", to: "*", channel: "console-e2e", body: "补充",
    threadId: 838, urgency: "normal", createdAt: "2026-12-09T08:10:00.000Z", readBy: [] },
  { id: 850, from: "worker-02", to: "*", channel: "console-e2e", body: "完成",
    threadId: 838, urgency: "normal", createdAt: "2026-12-09T08:13:52.832Z", readBy: [] },
] };
// 第二根 algorithms 串 810（合成夹具，仅用于断言串按串号倒序）。
const THREAD_810_RAW = { messages: [
  { id: 810, from: "chovy", to: "*", channel: "algorithms", body: "第二串标题",
    threadId: null, urgency: "normal", createdAt: "2026-12-09T02:00:00.000Z", readBy: [] },
] };

// 实测 bus_inbox 返回形状：{messages:[...]}。含频道根、串内回复、直发消息
// （to===人名，即使 channel 字段也是 general，也不是频道帖）、
// 别频道根消息，以及一个 bus_thread 会报 message not found 的幽灵根 999。
const INBOX_RAW = { messages: [
  { id: 806, from: "chovy", to: "*", channel: "algorithms", body: "全套测试怎么更快、更稳",
    threadId: null, createdAt: "2026-12-09T01:43:22.003Z" },
  { id: 807, from: "worker-01", to: "*", channel: "algorithms", body: "我先看一眼",
    threadId: 806, createdAt: "2026-12-09T01:44:10.000Z" },
  { id: 810, from: "chovy", to: "*", channel: "algorithms", body: "第二串标题",
    threadId: null, createdAt: "2026-12-09T02:00:00.000Z" },
  { id: 838, from: "console", to: "*", channel: "console-e2e", body: "频道讨论端到端验证",
    threadId: null, createdAt: "2026-12-09T07:56:45.266Z" },
  { id: 900, from: "chovy", to: "worker-01", channel: "general", body: "直发消息不是频道帖",
    threadId: null, createdAt: "2026-12-09T03:00:00.000Z" },
  { id: 100, from: "chovy", to: "*", channel: "general", body: "general 频道的串",
    threadId: null, createdAt: "2026-12-09T00:00:00.000Z" },
  { id: 999, from: "chovy", to: "*", channel: "algorithms", body: "已被删除的串根",
    threadId: null, createdAt: "2026-12-09T02:30:00.000Z" },
] };

function threadBus() {
  return stubBus({
    bus_channels: () => CHANNELS_RAW,
    bus_inbox: () => INBOX_RAW,
    bus_thread: (args) => {
      if (args.id === 806) return THREAD_806_RAW;
      if (args.id === 838) return THREAD_838_RAW;
      if (args.id === 810) return THREAD_810_RAW;
      if (args.id === 999) throw new Error("bus bus_thread: Error: message not found: 999");
      throw new Error(`unexpected thread id: ${args.id}`);
    },
  });
}

test("串列表：algorithms 回串列表且含 806（标题/首末时间/消息数为实测值）", async () => {
  const bus = threadBus();
  const r = await listChannelThreads("algorithms", bus);
  assert.equal(r.name, "algorithms");
  const t806 = r.threads.find((t) => t.thread === 806);
  assert.deepEqual(t806, {
    thread: 806,
    title: "全套测试怎么更快、更稳",
    firstAt: "2026-12-09T01:43:22.003Z",
    lastAt: "2026-12-09T01:44:58.957Z",
    lastActivityAt: "2026-12-09T01:44:58.957Z",
    stale: staleOf("2026-12-09T01:44:58.957Z"),
    count: 3,
  });
  // 直发消息 900 与 general 串 100 不属于 algorithms；幽灵根 999 被跳过。
  assert.ok(!r.threads.some((t) => t.thread === 900 || t.thread === 100 || t.thread === 999));
  assert.deepEqual(bus.calls[0], { tool: "bus_channels", args: { agent: "console" } });
  assert.deepEqual(bus.calls[1], { tool: "bus_inbox",
    args: { agent: "console", limit: 500, markRead: false } });
});

test("串列表：console-e2e 回串列表且含 838（标题/首末时间/消息数为实测值）", async () => {
  const bus = threadBus();
  const r = await listChannelThreads("console-e2e", bus);
  assert.equal(r.name, "console-e2e");
  assert.deepEqual(r.threads, [ {
    thread: 838,
    title: "频道讨论端到端验证",
    firstAt: "2026-12-09T07:56:45.266Z",
    lastAt: "2026-12-09T08:13:52.832Z",
    lastActivityAt: "2026-12-09T08:13:52.832Z",
    stale: staleOf("2026-12-09T08:13:52.832Z"),
    count: 6,
  } ]);
});

test("串列表：空频道回空列表", async () => {
  const bus = threadBus();
  assert.deepEqual(await listChannelThreads("empty-chan", bus),
    { name: "empty-chan", threads: [] });
  // 空频道只调 bus_channels 与 bus_inbox，不调 bus_thread。
  assert.deepEqual(bus.calls.map((c) => c.tool), ["bus_channels", "bus_inbox"]);
});

test("分发：带 thread 经 getChannel 仍回整串（readChannelThread 行为不变）", async () => {
  const bus = threadBus();
  assert.deepEqual(await getChannel("algorithms", "806", bus), {
    name: "algorithms",
    thread: 806,
    lastActivityAt: "2026-12-09T01:44:58.957Z",
    stale: staleOf("2026-12-09T01:44:58.957Z"),
    messages: [
      { id: 806, from: "chovy", body: "全套测试怎么更快、更稳", at: "2026-12-09T01:43:22.003Z" },
      { id: 807, from: "worker-01", body: "我先看一眼", at: "2026-12-09T01:44:10.000Z" },
      { id: 808, from: "worker-02", body: "同意", at: "2026-12-09T01:44:58.957Z" },
    ],
  });
  // 不带 thread 时 getChannel 等同于 listChannelThreads。
  const listed = await getChannel("algorithms", "", bus);
  assert.equal(listed.name, "algorithms");
  assert.ok(listed.threads.some((t) => t.thread === 806));
  assert.deepEqual(await getChannel("algorithms", undefined, bus), listed);
});

test("串列表：非频道名明确报错 404，非法频道名 400，且不调 bus_inbox", async () => {
  const bus = threadBus();
  assert.deepEqual(await listChannelThreads("no-such-channel", bus),
    { error: "channel not found", status: 404 });
  assert.deepEqual(bus.calls.map((c) => c.tool), ["bus_channels"]);
  const bad = threadBus();
  assert.deepEqual(await listChannelThreads("a/b", bad),
    { error: "bad channel", status: 400 });
  assert.deepEqual(await listChannelThreads("", bad),
    { error: "bad channel", status: 400 });
  assert.equal(bad.calls.length, 0, "非法频道名不调中转");
  assert.deepEqual(await getChannel("no-such-channel", "", threadBus()),
    { error: "channel not found", status: 404 });
  assert.deepEqual(await getChannel("a/b", "", threadBus()),
    { error: "bad channel", status: 400 });
});

test("根提取：直发消息不被当成串根，只挑本频道 to 为 * 的根消息", () => {
  assert.deepEqual(extractChannelThreadRoots("algorithms", INBOX_RAW.messages), [806, 810, 999]);
  assert.deepEqual(extractChannelThreadRoots("general", INBOX_RAW.messages), [100]);
  assert.deepEqual(extractChannelThreadRoots("console-e2e", INBOX_RAW.messages), [838]);
  assert.deepEqual(extractChannelThreadRoots("algorithms", null), []);
  assert.deepEqual(extractChannelThreadRoots("algorithms", "nope"), []);
});

test("串摘要：多行标题只取首行（去空白），空标题回空串", () => {
  const view = { name: "algorithms", thread: 806, messages: [
    { id: 806, from: "chovy", body: "  首行标题  \n第二行正文\n第三行", at: "2026-12-09T01:43:22.003Z" },
    { id: 807, from: "worker-01", body: "回复", at: "2026-12-09T01:44:10.000Z" },
  ] };
  assert.deepEqual(summarizeChannelThread("algorithms", 806, view), {
    thread: 806, title: "首行标题",
    firstAt: "2026-12-09T01:43:22.003Z", lastAt: "2026-12-09T01:44:10.000Z",
    lastActivityAt: "2026-12-09T01:44:10.000Z",
    stale: staleOf("2026-12-09T01:44:10.000Z"), count: 2,
  });
  const emptyTitle = { name: "algorithms", thread: 806, messages: [
    { id: 806, from: "chovy", body: "   \n正文", at: "2026-12-09T01:43:22.003Z" },
  ] };
  assert.equal(summarizeChannelThread("algorithms", 806, emptyTitle).title, "");
  assert.equal(summarizeChannelThread("general", 806, view), null);
  assert.equal(summarizeChannelThread("algorithms", 806, null), null);
  assert.equal(summarizeChannelThread("algorithms", 806,
    { name: "algorithms", thread: 806, messages: [] }), null);
});

test("串列表：串按串号倒序（最新串在前）", async () => {
  const bus = threadBus();
  const r = await listChannelThreads("algorithms", bus);
  assert.deepEqual(r.threads.map((t) => t.thread), [810, 806]);
});

test("串列表：bus_inbox 失败时抛错（路由层按 502 处理）", async () => {
  const bus = stubBus({
    bus_channels: () => CHANNELS_RAW,
    bus_inbox: () => { throw new Error("bus bus_inbox HTTP 500"); },
    bus_thread: () => THREAD_806_RAW,
  });
  await assert.rejects(listChannelThreads("algorithms", bus), /HTTP 500/);
  const badThread = stubBus({
    bus_channels: () => CHANNELS_RAW,
    bus_inbox: () => ({ messages: [
      { id: 806, from: "chovy", to: "*", channel: "algorithms",
        threadId: null, createdAt: "2026-12-09T01:43:22.003Z" },
    ] }),
    bus_thread: () => { throw new Error("bus bus_thread HTTP 500"); },
  });
  await assert.rejects(listChannelThreads("algorithms", badThread), /HTTP 500/);
});
