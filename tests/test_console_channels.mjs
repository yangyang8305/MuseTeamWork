// 任务 #711：控制台频道讨论服务端。
//
// 背景：基线 v81（server-v81.mjs）没有频道接口；本任务新增 GET /api/channels、
// GET /api/channel、POST /api/channel/send、POST /api/channel/:name/thread/:id/reply，
// 底层直接用中转已有工具 bus_channels（列频道与消息数）、bus_thread（按根消息 id
// 读整串）、bus_send（发消息，threadId 指根消息 id、在串内追发；to 指名直发），
// 发言身份为控制台 console（CHANNEL_SPEAKER_AGENT；中转按令牌绑定身份，见 server.mjs 注释）。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-v81-channels.mjs）：
//   node --test tests/test_console_channels.mjs
// 换被测模块（同套测试跑 v81 基线，应失败——基线无频道函数导出）：
//   STATE_MODULE=../server-v81.mjs node --test tests/test_console_channels.mjs
// 测试只调导出的纯函数与编排函数，bus 全部用桩，不碰真实中转。
// 被测模块按 #630 同款做法复制进临时目录再导入：DIR 指向临时目录，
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

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v82.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "console-channels-711-"));
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
fs.writeFileSync(path.join(TMP, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");

const {
  CHANNEL_SPEAKER_AGENT,
  parseChannelsResponse,
  buildChannelThreadView,
  buildChannelSendParams,
  channelInviteRecipients,
  buildChannelInviteBody,
  buildChannelReplyParams,
  extractSentMessageId,
  listChannels,
  readChannelThread,
  sendChannelThread,
  replyChannelThread,
} = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);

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
  { channel: "general", messages: 829 },
  { channel: "algorithms", messages: 3 },
] };

// 实测 bus_thread 返回形状：{messages:[根消息, 回复...]}，时间顺序。
// 故意把输入排乱，断言输出按 createdAt（同时间按 id）排回时间顺序。
const THREAD_RAW = { messages: [
  { id: 12, from: "worker-02", to: null, channel: "algorithms", body: "同意，+1",
    threadId: 10, urgency: "normal", createdAt: "2026-12-09T02:00:10.000Z", readBy: [] },
  { id: 10, from: "chovy", to: null, channel: "algorithms", body: "新算法讨论",
    threadId: null, urgency: "normal", createdAt: "2026-12-09T02:00:00.000Z", readBy: [] },
  { id: 11, from: "worker-01", to: null, channel: "algorithms", body: "我先看一眼",
    threadId: 10, urgency: "normal", createdAt: "2026-12-09T02:00:05.000Z", readBy: [] },
] };

test("频道列表解析：bus_channels 原样转任务书形状", () => {
  assert.deepEqual(parseChannelsResponse(CHANNELS_RAW), {
    channels: [
      { name: "general", count: 829 },
      { name: "algorithms", count: 3 },
    ],
  });
});

test("频道列表解析：缺失/非法输入回空列表，非法消息数记 0", () => {
  assert.deepEqual(parseChannelsResponse(null), { channels: [] });
  assert.deepEqual(parseChannelsResponse({}), { channels: [] });
  assert.deepEqual(parseChannelsResponse({ channels: "nope" }), { channels: [] });
  assert.deepEqual(parseChannelsResponse({ channels: [
    { channel: "", messages: 5 },
    { channel: "x", messages: "很多" },
    { channel: "y" },
  ] }), { channels: [ { name: "x", count: 0 }, { name: "y", count: 0 } ] });
});

test("串读取：整串按时间顺序完整呈现，字段为 {id, from, body, at}", () => {
  assert.deepEqual(buildChannelThreadView("algorithms", 10, THREAD_RAW), {
    name: "algorithms",
    thread: 10,
    messages: [
      { id: 10, from: "chovy", body: "新算法讨论", at: "2026-12-09T02:00:00.000Z" },
      { id: 11, from: "worker-01", body: "我先看一眼", at: "2026-12-09T02:00:05.000Z" },
      { id: 12, from: "worker-02", body: "同意，+1", at: "2026-12-09T02:00:10.000Z" },
    ],
  });
});

test("串读取：根消息不在该频道、或串为空时回 null（路由层按 404 处理）", () => {
  assert.equal(buildChannelThreadView("general", 10, THREAD_RAW), null);
  assert.equal(buildChannelThreadView("algorithms", 10, { messages: [] }), null);
  assert.equal(buildChannelThreadView("algorithms", 10, null), null);
});

test("发送参数组装：根消息以 console 身份发到该频道，正文首行为标题", async () => {
  const bus = stubBus({
    bus_send: () => ({ id: 900 }),
  });
  const r = await sendChannelThread(
    { name: "algorithms", title: "新算法讨论", body: "请大家看一眼", invite: [] }, bus);
  assert.deepEqual(r, { ok: true, threadId: 900, invited: 0, inviteFailed: [] });
  assert.equal(bus.calls.length, 1);
  assert.deepEqual(bus.calls[0], { tool: "bus_send",
    args: { agent: "console", channel: "algorithms", body: "新算法讨论\n请大家看一眼" } });
  assert.equal(CHANNEL_SPEAKER_AGENT, "console");
});

test("发送参数组装：缺频道名/空正文/invite 非数组回 400 且不调中转", async () => {
  const bus = stubBus({ bus_send: () => ({ id: 1 }) });
  for (const input of [
    { name: "", title: "t", body: "b" },
    { name: "algorithms", title: "t", body: "   " },
    { name: "algorithms", title: "t", body: "b", invite: "worker-01" },
    { name: "a/b", title: "t", body: "b" },
  ]) {
    const r = await sendChannelThread(input, bus);
    assert.equal(r.status, 400);
    assert.equal(typeof r.error, "string");
  }
  assert.equal(bus.calls.length, 0);
});

test("邀请直消息名单：去重去空保序，每人一条直发带频道名与串号", async () => {
  const bus = stubBus({
    bus_send: (args) => ({ id: 901 }),
  });
  const r = await sendChannelThread(
    { name: "algorithms", title: "新算法讨论", body: "请大家看一眼",
      invite: ["worker-01", " ", "worker-02", "worker-01", "", "worker-02"] }, bus);
  assert.deepEqual(r, { ok: true, threadId: 901, invited: 2, inviteFailed: [] });
  assert.equal(bus.calls.length, 3);
  const invites = bus.calls.slice(1);
  assert.deepEqual(invites.map((c) => c.args.to), ["worker-01", "worker-02"]);
  for (const c of invites) {
    assert.equal(c.tool, "bus_send");
    assert.equal(c.args.agent, "console");
    assert.ok(c.args.body.includes("algorithms"), "邀请正文带频道名");
    assert.ok(c.args.body.includes("#901"), "邀请正文带串号");
  }
  assert.deepEqual(channelInviteRecipients(["a", " ", "b", "a", 7, null]), ["a", "b"]);
  assert.equal(buildChannelInviteBody("algorithms", 901, "新算法讨论"),
    "总管邀请你加入频道「algorithms」的讨论串 #901「新算法讨论」，欢迎参与讨论。");
});

test("邀请直消息名单：一人失败不中断其余，失败者记进 inviteFailed", async () => {
  const bus = stubBus({
    bus_send: (args) => {
      if (args.to === "worker-02") throw new Error("bus_send HTTP 500");
      return { id: 902 };
    },
  });
  const r = await sendChannelThread(
    { name: "general", title: "", body: "周会纪要", invite: ["worker-01", "worker-02"] }, bus);
  assert.deepEqual(r, { ok: true, threadId: 902, invited: 1, inviteFailed: ["worker-02"] });
  assert.equal(bus.calls.length, 3);
});

test("串内回复：先确认串存在再以 console 身份追发，串不存在回 404 且不发消息", async () => {
  const bus = stubBus({
    bus_thread: () => THREAD_RAW,
    bus_send: () => ({ id: 13 }),
  });
  const r = await replyChannelThread("algorithms", 10, "收到，我补充一点", bus);
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(bus.calls.map((c) => c.tool), ["bus_thread", "bus_send"]);
  assert.deepEqual(bus.calls[1].args,
    { agent: "console", channel: "algorithms", threadId: 10, body: "收到，我补充一点" });
  assert.deepEqual(buildChannelReplyParams("algorithms", "10", " hi "), {
    name: "algorithms", thread: 10, body: " hi ",
    send: { agent: "console", channel: "algorithms", threadId: 10, body: " hi " },
  });

  const missing = stubBus({
    bus_thread: () => { throw new Error("bus bus_thread: Error: message not found: 999"); },
    bus_send: () => ({ id: 14 }),
  });
  const r2 = await replyChannelThread("algorithms", 999, "hello", missing);
  assert.deepEqual(r2, { error: "thread not found", status: 404 });
  assert.equal(missing.calls.length, 1, "串不存在时只读串，不发回复");

  const bad = stubBus({ bus_thread: () => THREAD_RAW, bus_send: () => ({ id: 15 }) });
  assert.deepEqual(await replyChannelThread("algorithms", 10, "   ", bad),
    { error: "need body", status: 400 });
  assert.equal(bad.calls.length, 0);
});

test("发串取串号：bus_send 未返回 id 时抛错（路由层按 502 处理）", async () => {
  const bus = stubBus({ bus_send: () => ({}) });
  await assert.rejects(sendChannelThread({ name: "general", body: "x" }, bus),
    /no message id/);
  assert.equal(extractSentMessageId({ id: 5 }), 5);
  assert.equal(extractSentMessageId({ message: { id: 6 } }), 6);
  assert.equal(extractSentMessageId({ messageId: 7 }), 7);
  assert.equal(extractSentMessageId({}), null);
  assert.equal(extractSentMessageId("ok"), null);
});

test("频道列表编排：bus_channels 失败时抛错（路由层按 502 处理）", async () => {
  const bus = stubBus({ bus_channels: () => { throw new Error("bus bus_channels HTTP 500"); } });
  await assert.rejects(listChannels(bus), /HTTP 500/);
  const okBus = stubBus({ bus_channels: () => CHANNELS_RAW });
  assert.deepEqual(await listChannels(okBus),
    { channels: [ { name: "general", count: 829 }, { name: "algorithms", count: 3 } ] });
  assert.deepEqual(okBus.calls, [ { tool: "bus_channels", args: { agent: "console" } } ]);
  const badThread = stubBus({
    bus_thread: () => { throw new Error("bus bus_thread: Error: message not found: 999"); },
  });
  assert.deepEqual(await readChannelThread("algorithms", 999, badThread),
    { error: "thread not found", status: 404 });
  assert.deepEqual(await readChannelThread("algorithms", "不是数字", badThread),
    { error: "bad channel or thread", status: 400 });
});
