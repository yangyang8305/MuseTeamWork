// #1443 重写 test_console_thread_stale.mjs（C 类 0）。
// 规格（#741 频道讨论串停滞提醒）：串最后活动距今
// 严格超过停滞阈值判 stale，恰等于不判；摘要/整串
// 视图带 stale 与 lastActivityAt（取串内最晚消息）；
// /api/alerts 对停滞串出一条 warning（kind
// thread-stale，指纹 warning:thread-stale:<频道>:
// <串号>，含 silentHours）；新回复后重算即消失；
// 直发消息不成串；非法/缺失时间不误报。
// 原测试行为断言本身不伪，但绑 server-v87.mjs 历史
// 文件名、整文件复制进临时目录（同级模块
// server-usage-nudge-writeback.mjs 导出已演进，桩
// 缺 isUsageStale 即崩）、且以源码精确计数断言常量
// 定义/使用次数（C 类）。本重写抽现行函数+FAKE 桩，
// 期望按规格手算，阈值从被测常量读出后按边界出题。
// 设定值依据（主人 2026-12-15 令）：停滞阈值 24
// 小时的使用场景是频道讨论串的人工回复节奏——成员
// 与主人按天查看控制台，24 小时保证至少跨过一个
// 完整昼夜/查看周期：短于一昼夜会把隔夜未回误报
// 成停滞，长于一昼夜则问题串整天无人提醒。定错
// 代价是误报噪音或漏提醒，故取一昼夜为线；本测试
// 不另定阈值，只验边界语义（严格大于）。
// 运行：SERVER_MJS=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadServer() {
  const cands = [process.env.SERVER_MJS,
    path.join(HERE, "..", "console", "server.mjs")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("server.mjs not found; set SERVER_MJS");
}
const srcText = loadServer();
function grab(re, name) {
  const m = srcText.match(re);
  assert.ok(m, name + " 应存在");
  return m[0];
}
const fn = (name) =>
  grab(new RegExp("^(?:async )?function " + name + "\\([\\s\\S]*?\\n\\}", "m"), name);
const src = [
  grab(/^const STALE_THREAD_HOURS = [\d.]+;/m, "STALE_THREAD_HOURS"),
  grab(/^const CHANNEL_NAME_MAX = \d+;/m, "CHANNEL_NAME_MAX"),
  grab(/^const CONSOLE_AGENT = "[^"]+";/m, "CONSOLE_AGENT"),
  fn("isThreadStale"), fn("channelThreadActivity"),
  fn("channelNameOk"), fn("channelThreadIdOk"),
  fn("parseChannelsResponse"), fn("buildChannelThreadView"),
  fn("extractChannelThreadRoots"), fn("readChannelThread"),
  fn("summarizeChannelThread"), fn("listChannelThreads"),
  fn("computeAlertsFromData"),
].join("\n");
// 桩：告警函数的其他分支（成员静默/用量/配额/预测）
// 非本规格对象，数据给空集合使其不触发；阈值桩值
// 因此不参与判定，取与规格无关的中性大值并注明。
// 依据：空 agents/tasks/usage/files 下这些分支恒不
// 出告警，桩值大小不影响 thread-stale 结论。
const api = new Function(
  "isArchived", "isUsageStale", "computeUsageForecast",
  "alertFingerprint", "busCall", "readScanHits", "MAX_SCAN_ALERTS",
  "SILENT_MS", "STUCK_MS", "QUEUED_MS", "LEASE_WARN_MS",
  "GROWTH_WINDOW_MS", "QUOTA_MAX_FILES", "QUOTA_WARN_PCT",
  "QUOTA_CRIT_PCT",
  src + `\nreturn { STALE_THREAD_HOURS, isThreadStale,
    channelThreadActivity, buildChannelThreadView,
    summarizeChannelThread, listChannelThreads,
    computeAlertsFromData };`)(
  () => false, () => false, () => ({ members: [] }),
  (a) => a.fingerprint || `${a.level}:${a.kind}`,
  async () => { throw new Error("busCall stub"); }, () => [], 0,
  1e15, 1e15, 1e15, 1e15, 1e15, 1e9, 101, 102);

const H = 3600 * 1000;
// 固定时钟（规格出题不用真实当前时间，保证确定性）：
// 取整点时刻，静默小时数可手算。
const NOW = Date.parse("2026-12-15T12:00:00.000Z");
const iso = (ms) => new Date(ms).toISOString();
const TH = api.STALE_THREAD_HOURS * H;
const msg = (id, extra = {}) => ({ id, from: "FAKE", to: "*",
  channel: "algorithms", body: "FAKE", threadId: null,
  createdAt: iso(NOW - H), ...extra });
const staleAlerts = (messages) =>
  api.computeAlertsFromData(
    { agents: [], tasks: [], messages, events: [], files: {} },
    { members: [] }, NOW).alerts.filter((a) => a.kind === "thread-stale");

test("阈值边界：恰等于阈值不判停滞，多 1 毫秒即判", () => {
  assert.ok(api.STALE_THREAD_HOURS > 0);
  assert.equal(api.isThreadStale(iso(NOW - TH), NOW), false);
  assert.equal(api.isThreadStale(iso(NOW - TH - 1), NOW), true);
  assert.equal(api.isThreadStale(iso(NOW - TH + 1), NOW), false);
  // 负面：非法/缺失/未来时间不误报停滞。
  for (const bad of ["", "not-a-date", null, undefined])
    assert.equal(api.isThreadStale(bad, NOW), false);
  assert.equal(api.isThreadStale(iso(NOW + H), NOW), false);
});

test("串摘要与整串视图：lastActivityAt 取最晚，stale 随之", () => {
  const old = NOW - TH - 5 * H; // 超阈值 5 小时，手算 stale
  const view = api.buildChannelThreadView("algorithms", 806, { messages: [
    msg(807, { threadId: 806, createdAt: iso(old) }),
    msg(806, { createdAt: iso(old - H) }),
  ] }, NOW);
  assert.equal(view.lastActivityAt, iso(old));
  assert.equal(view.stale, true);
  assert.deepEqual(view.messages.map((m) => m.id), [806, 807]);
  const s = api.summarizeChannelThread("algorithms", 806, view, NOW);
  assert.equal(s.stale, true);
  assert.equal(s.lastActivityAt, iso(old));
  assert.equal(s.count, 2);
  // 负面：频道不符/空串/摘要对象不符回 null，不抛错。
  assert.equal(api.buildChannelThreadView("general", 806,
    { messages: [msg(806)] }, NOW), null);
  assert.equal(api.buildChannelThreadView("algorithms", 806,
    { messages: [] }, NOW), null);
  assert.equal(api.summarizeChannelThread("general", 806, view, NOW), null);
});

test("活动汇总：根+回复归同串取最晚，直发与坏数据排除", () => {
  const act = api.channelThreadActivity([
    msg(806, { createdAt: iso(NOW - 30 * H) }),
    msg(807, { threadId: 806, createdAt: iso(NOW - 2 * H) }),
    msg(900, { to: "worker-01", createdAt: iso(NOW - 40 * H) }),
    msg(100, { channel: "general", createdAt: iso(NOW - 50 * H) }),
    msg(101, { channel: "general", createdAt: "bad" }),
    null, "junk", { channel: "general" },
  ]);
  assert.deepEqual(act, [
    { channel: "algorithms", thread: 806, lastActivityAt: iso(NOW - 2 * H) },
    { channel: "general", thread: 100, lastActivityAt: iso(NOW - 50 * H) },
  ]);
  assert.deepEqual(api.channelThreadActivity(null), []);
  assert.deepEqual(api.channelThreadActivity(undefined), []);
});

test("告警：停滞串一条 warning，指纹/静默小时手算", () => {
  const last = NOW - TH - 6 * H; // 静默 = 阈值+6 小时
  const found = staleAlerts([
    msg(806, { createdAt: iso(last - H) }),
    msg(807, { threadId: 806, createdAt: iso(last) }),
  ]);
  assert.equal(found.length, 1);
  const a = found[0];
  assert.equal(a.level, "warning");
  assert.equal(a.fingerprint, "warning:thread-stale:algorithms:806");
  assert.equal(a.channel, "algorithms");
  assert.equal(a.thread, 806);
  assert.equal(a.lastActivityAt, iso(last));
  assert.equal(a.silentHours, api.STALE_THREAD_HOURS + 6);
});

test("告警：阈值内不报，新回复后重算消失，多串不串扰", () => {
  const before = [msg(806, { createdAt: iso(NOW - TH - H) }),
    msg(810, { createdAt: iso(NOW - H) }),
    msg(100, { channel: "general", createdAt: iso(NOW - TH - 2 * H) })];
  assert.deepEqual(staleAlerts(before).map((a) => a.fingerprint).sort(),
    ["warning:thread-stale:algorithms:806",
     "warning:thread-stale:general:100"]);
  const after = [...before,
    msg(808, { threadId: 806, createdAt: iso(NOW - 10 * 60 * 1000) })];
  assert.deepEqual(staleAlerts(after).map((a) => a.thread), [100]);
  // 恰在阈值上不报（与 isThreadStale 同一边界口径）。
  assert.equal(staleAlerts(
    [msg(820, { createdAt: iso(NOW - TH) })]).length, 0);
});

test("串列表：桩 bus 列串带 stale，非法频道/不存在频道负面", async () => {
  const realNow = Date.now();
  const rIso = (ms) => new Date(ms).toISOString();
  const bus = async (tool, args) => {
    if (tool === "bus_channels")
      return { channels: [{ channel: "algorithms", messages: 2 }] };
    if (tool === "bus_inbox") return { messages: [
      msg(806, { createdAt: rIso(realNow - TH - H) }),
      msg(810, { createdAt: rIso(realNow - H) })] };
    if (tool === "bus_thread") return { messages: [
      msg(args.id, { createdAt: rIso(realNow - (args.id === 806 ? TH + H : H)) })] };
    throw new Error("unexpected " + tool);
  };
  const r = await api.listChannelThreads("algorithms", bus);
  assert.deepEqual(r.threads.map((t) => t.thread), [810, 806]);
  assert.equal(r.threads.find((t) => t.thread === 806).stale, true);
  assert.equal(r.threads.find((t) => t.thread === 810).stale, false);
  assert.deepEqual(await api.listChannelThreads("bad/name", bus),
    { error: "bad channel", status: 400 });
  assert.deepEqual(await api.listChannelThreads("nope", bus),
    { error: "channel not found", status: 404 });
});
