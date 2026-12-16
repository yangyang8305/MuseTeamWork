// #1911 merged candidate test_fragments_batch1911.mjs: repo301 excl batch candidates alphabetical 81-120 (40 files), original filenames as section names, assertions verbatim.
// Closure isolation per section, import union, script sections wrapped, framework live sections queued as subtests,
// historical-fixture sections conditionally skipped when fixture missing (original retained, runs when present),
// process.exit adapted to assert.equal(...,0) with [#1911 harness] note. Candidate only, not merged into repo.
import { closeServer, listenAsync, listenStubsWithRetry, pickFreePort, pickPort, pickPorts } from "./stub_ports.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import crypto, { createHash } from "node:crypto";
import fs, { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path, { dirname, join } from "node:path";
import test, { after, before, describe } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import zlib from "node:zlib";
const __live1911=[]; // [#1911 harness] live sections run sequentially

// ===== section: test_console_live_read.mjs (framework) =====
const __missing1911_test_console_live_read_mjs = ["../server-live-read-v2.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_live_read_mjs ? describe.skip : describe)("test_console_live_read.mjs [#1911 retired: historical fixture missing]", async () => {
// 任务 #635：控制台快照滞后修返工——bus_inbox 失败不得拖垮实时分支。
//
// 背景：#634 返工（P0）。#634 的修法在桩测试里 10/10、同套在 v67 与
// #630 版上 1 过 9 失败，杀伤力没问题；但按原样部署到生产等于没修：
// 中转 core.mjs 的 _inbox（812 行）调 _requireAgent（661–668 行），
// 要求令牌与被读的 agent 匹配，否则抛 agent token required or wrong
// for: chovy（666 行）；控制台 busCall 用 console 号令牌，所以
// bus_inbox(agent chovy) 在生产上必定抛 AGENT_AUTH；#634 把四个实时
// 调用包在一个 Promise.all 里，任一失败整体回落快照——等于每次都回落
// 快照，lastSeen 照样冻结。总管任务书 #634 写 bus_inbox 覆盖 messages
// 是规格错，不是实现错。
// 返工（起点是 task-634/server-live-read.mjs）：四个实时调用改为各自
// 独立失败（Promise.allSettled）。agents / tasks / sync 三者仍是必需的，
// 任一失败或形状不对则整体回落快照；bus_inbox 单独失败时，只 messages
// 回落快照，agents / tasks / seq 仍用实时数据。绝不把 chovy 的令牌给
// console，也绝不把 bus_inbox 的 agent 改成 console。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-live-read-v2.mjs）：
//   node --test tests/test_console_live_read.mjs
// 换被测模块（同套测试跑 v67 基线、#630 版或 #634 版，真新鲜度那条应失败）：
//   STATE_MODULE=../../task-630/server-v67.mjs node --test tests/test_console_live_read.mjs
//   STATE_MODULE=../../task-630/server-journal-cache-fix.mjs node --test tests/test_console_live_read.mjs
//   STATE_MODULE=../../task-634/server-live-read.mjs node --test tests/test_console_live_read.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件；journal 桩就是数据文件同目录的 .journal 文件；
// 中转用本地桩 MCP 服务（GHOSTBUS_MCP_URL 指向它），不碰真实 A7A 与真实中转。
// 桩模拟令牌规则：bus_inbox 在 agent 为 chovy 且令牌不是 chovy 号时抛
// AGENT_AUTH（与生产中转 _requireAgent 一致）；测试用的 console 号令牌
// 是桩值 "stub-token"，chovy 号桩值 "chovy-token" 只是桩内占位符，
// 不是真实凭证，绝不用于生产。因此桩里 bus_inbox(agent chovy) 用
// console 号令牌调用时永远失败，messages 总是回落快照——这正是生产
// 行为；第 1、9 项的 messages 断言相应取快照值（见 #635）。
// （node:test，无外部依赖。）

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-live-read-v2.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "live-read-634-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const JOURNAL_FILE = DATA_FILE + ".journal";
const REVIEWS_FILE = path.join(TMP, "reviews.json");
const SNAP_TIME = new Date(Date.UTC(2026, 11, 8, 2, 3, 43, 0));

const OLD_SEEN = "2026-12-08T02:02:00.000Z";
const NEW_SEEN = "2026-12-08T02:50:00.000Z";
const NEWER_SEEN = "2026-12-08T02:55:00.000Z";

// ---- 桩 MCP 服务：记录每次调用，可注入失败、可改 headSeq / 实时数据 ----
// #635：桩模拟中转令牌规则——bus_inbox 在 agent 为 chovy 且令牌不是
// chovy 号时抛 AGENT_AUTH（与生产中转 _requireAgent 一致）。测试用的
// console 号令牌是桩值 "stub-token"（见下 console-agent-token.txt），
// "chovy-token" 只是桩内占位符，不是真实凭证，绝不用于生产。
const CHOVY_TOKEN = "chovy-token";
const stub = {
  calls: {},
  failTool: null,
  failAll: false,
  headSeq: 4355,
  liveSeen: NEW_SEEN,
};
function liveAgents(seen = stub.liveSeen) {
  return [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
  ];
}
function liveTasks() {
  return [
    { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:00:00.000Z", updatedAt: "2026-12-08T02:50:00.000Z" },
    { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: "2026-12-08T02:01:00.000Z", updatedAt: "2026-12-08T02:01:00.000Z" },
    { id: 632, title: "t632", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:02:00.000Z", updatedAt: "2026-12-08T02:51:00.000Z" },
    { id: 633, title: "t633", assignee: "worker-02", status: "done", createdAt: "2026-12-08T02:03:00.000Z", updatedAt: "2026-12-08T02:52:00.000Z" },
  ];
}
function liveMessages() {
  return [
    { id: 707, from: "chovy", to: "worker-01", createdAt: "2026-12-08T02:55:00.000Z", body: "live msg from chovy" },
    { id: 706, from: "worker-01", to: "chovy", createdAt: "2026-12-08T02:54:00.000Z", body: "live msg to chovy" },
  ];
}
function stubPayload(tool) {
  if (tool === "bus_agents") return { agents: liveAgents() };
  if (tool === "bus_list_tasks") return { tasks: liveTasks() };
  if (tool === "bus_inbox") return { messages: liveMessages() };
  if (tool === "bus_sync") return { events: [], headSeq: stub.headSeq, truncated: false };
  throw new Error(`stub: unknown tool ${tool}`);
}
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload;
    try {
      const rpc = JSON.parse(body || "{}");
      const tool = rpc?.params?.name;
      const args = rpc?.params?.arguments || {};
      stub.calls[tool] = (stub.calls[tool] || 0) + 1;
      const errReply = (text) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
          result: { content: [{ type: "text", text }], isError: true } }));
      };
      if (stub.failAll) { errReply(`Error: stub ${tool} failed`); return; }
      // #635 (c)：令牌规则——bus_inbox 读 chovy 收件箱必须持 chovy 号令牌，
      // console 号令牌（桩值 "stub-token"）调用时抛 AGENT_AUTH，与生产一致。
      if (tool === "bus_inbox" && args.agent === "chovy" && args.token !== CHOVY_TOKEN) {
        errReply("Error: agent token required or wrong for: chovy (AGENT_AUTH)");
        return;
      }
      if (stub.failTool === tool) { errReply(`Error: stub ${tool} failed`); return; }
      payload = stubPayload(tool);
    } catch (e) {
      res.writeHead(500); res.end(String(e.message)); return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ type: "text", text: JSON.stringify(payload) }], isError: false } }));
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const MCP_URL = `http://127.0.0.1:${server.address().port}/mcp`;
after(() => new Promise((resolve) => server.close(resolve)));

// ---- 桩快照数据（旧） ----
function stubData(lastSeen = OLD_SEEN) {
  return {
    agents: [
      { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
      { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
      { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
    ],
    tasks: [
      { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:00:00.000Z", updatedAt: "2026-12-08T02:00:00.000Z" },
      { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: "2026-12-08T02:01:00.000Z", updatedAt: "2026-12-08T02:01:00.000Z" },
    ],
    messages: [
      { id: 1, from: "chovy", to: "worker-01", createdAt: "2026-12-08T02:00:00.000Z", body: "old snapshot msg" },
    ],
    events: [
      { seq: 4325, at: "2026-12-08T02:00:00.000Z", actor: "chovy", type: "message.send", summary: "snapshot event 4325" },
    ],
    files: {},
    seq: 4325,
    workspace: "test-ws",
  };
}
function seed(lastSeen = OLD_SEEN) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(stubData(lastSeen)));
  if (fs.existsSync(JOURNAL_FILE)) fs.unlinkSync(JOURNAL_FILE);
  fs.utimesSync(DATA_FILE, SNAP_TIME, SNAP_TIME);
}
function reset() {
  mod.clearStateSlimCache();
  stub.calls = {};
  stub.failTool = null;
  stub.failAll = false;
  stub.headSeq = 4355;
  stub.liveSeen = NEW_SEEN;
  seed();
}
function writeJournalNew() {
  fs.writeFileSync(JOURNAL_FILE, '{"seq":4326,"type":"task.claim"}\n');
  // journal mtime 即写入时刻（晚于快照的 02:03:43Z），即“journal 比快照新”。
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs > fs.statSync(DATA_FILE).mtimeMs);
}
function totalCalls() {
  return Object.values(stub.calls).reduce((a, b) => a + b, 0);
}
function agentOf(state, name) { return state.agents.find((a) => a.name === name); }

seed();
fs.writeFileSync(REVIEWS_FILE, JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
fs.writeFileSync(path.join(TMP, "templates.json"), JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "alerts-history.json"), JSON.stringify([]));
fs.writeFileSync(path.join(TMP, "relay-key.txt"), "stub-key");
fs.writeFileSync(path.join(TMP, "console-agent-token.txt"), "stub-token");
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
fs.writeFileSync(path.join(wsroot, "a.txt"), "x");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
process.env.GHOSTBUS_MCP_URL = MCP_URL;
process.env.RELAY_KEY_FILE = path.join(TMP, "relay-key.txt");
process.env.CONSOLE_AGENT_TOKEN_FILE = path.join(TMP, "console-agent-token.txt");
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
const mod = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);
const { buildState, buildStateLive, readDataLive } = mod;
// 注意：此处不做顶层断言——在 v67 / #630 版上 buildStateLive 未导出，
// 调用它的各条测试会各自以 TypeError 失败（其中第 1 条真新鲜度必失败），
// 而只用同步 buildState 的第 8 条仍应通过，正好说明旧版只缺实时分支。

test("1 真新鲜度：快照旧、journal 新时返回新 lastSeen（#634 主项，在 v67 与 #630 版上失败）", async () => {
  reset();
  const snap = await buildStateLive(null);
  assert.equal(agentOf(snap, "worker-01").lastSeenAt, OLD_SEEN);
  assert.equal(snap.seq, 4325);
  writeJournalNew();
  const live = await buildStateLive(null);
  const w = agentOf(live, "worker-01");
  assert.equal(w.lastSeenAt, NEW_SEEN,
    "快照旧加 journal 新时必须读到实时新 lastSeen 02:50，而不是快照的 02:02 旧值");
  assert.equal(live.seq, 4355, "seq 必须取 bus_sync 的 headSeq，而不是冻结的快照 seq");
  assert.equal(live.counts.done, 3, "实时 tasks 应覆盖快照：done 由 1 变 3");
  assert.equal(live.counts.total, 4);
  // #635：桩模拟令牌规则，bus_inbox(agent chovy) 用 console 号令牌调用时
  // 永远抛 AGENT_AUTH（与生产一致），messages 回落快照值；这正是 (a) 的场景。
  assert.ok(live.messages.some((m) => m.body === "old snapshot msg"),
    "bus_inbox 失败时 messages 必须回落快照值");
  assert.ok(!live.messages.some((m) => m.body === "live msg from chovy"),
    "bus_inbox 失败时 messages 不得是实时收件箱内容");
});

test("2 实时分支覆盖热字段，events 与 relayFiles 仍用快照", async () => {
  reset();
  writeJournalNew();
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, NEW_SEEN);
  assert.equal(live.seq, 4355);
  assert.deepEqual(live.events.map((e) => e.seq), [4325],
    "events 列表仍用快照，不被 bus_sync 的事件覆盖");
  assert.equal(live.events[0].summary, "snapshot event 4325");
  assert.equal(live.workspace, "test-ws", "workspace 仍用快照");
  assert.deepEqual(live.relayFiles, (await buildState(null)).relayFiles,
    "relayFiles 仍用快照，与同步快照路径一致");
});

test("3 实时调用失败回落快照：bus_agents 失败时不抛错、返回旧数据", async () => {
  reset();
  writeJournalNew();
  stub.failTool = "bus_agents";
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN, "实时失败应回落快照旧值");
  assert.equal(live.seq, 4325, "实时失败时 seq 仍为快照 seq");
  assert.equal(live.counts.done, 1);
});

test("4 无 journal 走原路径：不调中转，返回快照", async () => {
  reset();
  assert.ok(!fs.existsSync(JOURNAL_FILE));
  const live = await buildStateLive(null);
  assert.equal(totalCalls(), 0, "无 journal 时不得调用任何实时接口");
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN);
  assert.equal(live.seq, 4325);
});

test("5 journal 比快照旧走原路径：压实后快照已赶上时不调中转", async () => {
  reset();
  fs.writeFileSync(JOURNAL_FILE, '{"seq":4326}\n');
  const old = new Date(Date.UTC(2026, 11, 8, 2, 0, 0, 0));
  fs.utimesSync(JOURNAL_FILE, old, old);
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs < fs.statSync(DATA_FILE).mtimeMs);
  const live = await buildStateLive(null);
  assert.equal(totalCalls(), 0, "journal 不比快照新时不得调用实时接口");
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN);
});

test("6 缓存按 headSeq 键控：同 headSeq 不重复调中转，headSeq 变了才重拉", async () => {
  reset();
  writeJournalNew();
  await buildStateLive(null);
  const firstCalls = { ...stub.calls };
  assert.equal(firstCalls.bus_agents, 1);
  assert.equal(firstCalls.bus_list_tasks, 1);
  assert.equal(firstCalls.bus_inbox, 1);
  assert.equal(firstCalls.bus_sync, 1);
  const second = await buildStateLive(null);
  assert.deepEqual(stub.calls, firstCalls, "同 headSeq 且 journal 未变时不得重复调中转");
  assert.equal(agentOf(second, "worker-01").lastSeenAt, NEW_SEEN);
  // 中转前进：headSeq 4356，journal 再追加，实时 lastSeen 变为 02:55。
  stub.headSeq = 4356;
  stub.liveSeen = NEWER_SEEN;
  fs.appendFileSync(JOURNAL_FILE, '{"seq":4356,"type":"task.complete"}\n');
  const third = await buildStateLive(null);
  assert.equal(stub.calls.bus_agents, 2, "headSeq 变了应重新拉取");
  assert.equal(agentOf(third, "worker-01").lastSeenAt, NEWER_SEEN);
  assert.equal(third.seq, 4356);
});

test("7 形状不变：buildStateLive 与同步 buildState 返回的键完全一致", async () => {
  reset();
  writeJournalNew();
  const live = await buildStateLive(null);
  const snap = await buildState(null);
  assert.deepEqual(Object.keys(live).sort(), Object.keys(snap).sort());
  assert.deepEqual(Object.keys(agentOf(live, "worker-01")).sort(),
    Object.keys(agentOf(snap, "worker-01")).sort());
  assert.deepEqual(Object.keys(live.counts).sort(), Object.keys(snap.counts).sort());
  assert.deepEqual(Object.keys(live.relayFiles).sort(), Object.keys(snap.relayFiles).sort());
});

test("8 同步 buildState 不变：journal 新时同步路径仍返回快照旧数据", () => {
  reset();
  writeJournalNew();
  const snap = buildState(null);
  assert.equal(agentOf(snap, "worker-01").lastSeenAt, OLD_SEEN,
    "同步 buildState 只读快照，不得悄悄走实时分支");
  assert.equal(snap.seq, 4325);
});

test("9 readDataLive 直接断言：覆盖热字段、保留快照 events/files，无 journal 返回快照对象", async () => {
  reset();
  writeJournalNew();
  const live = await readDataLive();
  assert.equal(live.agents[0].lastSeenAt, NEW_SEEN);
  assert.equal(live.tasks.length, 4);
  // #635：桩里 bus_inbox(agent chovy) 用 console 号令牌必抛 AGENT_AUTH，
  // messages 回落快照值（"old snapshot msg"），agents/tasks/seq 仍是实时的。
  assert.equal(live.messages[0].body, "old snapshot msg");
  assert.equal(live.seq, 4355);
  assert.deepEqual(live.events, stubData().events, "events 仍为快照");
  reset();
  const snap = await readDataLive();
  assert.equal(snap.agents[0].lastSeenAt, OLD_SEEN);
  assert.equal(totalCalls(), 0, "无 journal 时 readDataLive 不调中转");
});

test("10 一次 bus_list_tasks 调用返回全量任务：无分页循环", async () => {
  reset();
  writeJournalNew();
  await buildStateLive(null);
  assert.equal(stub.calls.bus_list_tasks, 1, "每刷新一次只调一次 bus_list_tasks，不得分页循环");
  const live = await buildStateLive(null);
  assert.equal(live.counts.total, 4, "一次调用返回的任务即全量");
  assert.equal(stub.calls.bus_list_tasks, 1, "headSeq 缓存命中时不再调 bus_list_tasks");
});

// ---- #635 新增（返工）：bus_inbox 失败不得拖垮实时分支 ----
test("11 (a) bus_inbox 抛错时新鲜度仍成立：agents/tasks/seq 新、messages 为快照值", async () => {
  reset();
  writeJournalNew();
  stub.failTool = "bus_inbox";
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, NEW_SEEN,
    "bus_inbox 失败也不得拖垮实时分支：agents 仍应是实时的");
  assert.equal(live.seq, 4355, "bus_inbox 失败时 seq 仍应取实时 headSeq");
  assert.equal(live.counts.done, 3, "bus_inbox 失败时 tasks 仍应是实时的");
  assert.equal(live.counts.total, 4);
  assert.ok(live.messages.some((m) => m.body === "old snapshot msg"),
    "bus_inbox 失败时 messages 必须回落快照值");
  assert.deepEqual(
    { a: stub.calls.bus_agents, t: stub.calls.bus_list_tasks,
      i: stub.calls.bus_inbox, s: stub.calls.bus_sync },
    { a: 1, t: 1, i: 1, s: 1 },
    "四个实时调用各自独立：bus_inbox 失败也不得阻止其余三个被调用");
});

test("12 (b) 四个调用全失败时回落快照：不抛错、返回旧数据", async () => {
  reset();
  writeJournalNew();
  stub.failAll = true;
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN, "全失败时应回落快照旧值");
  assert.equal(live.seq, 4325, "全失败时 seq 仍为快照 seq");
  assert.equal(live.counts.done, 1);
  assert.equal(live.counts.total, 2);
  assert.deepEqual(
    { a: stub.calls.bus_agents, t: stub.calls.bus_list_tasks,
      i: stub.calls.bus_inbox, s: stub.calls.bus_sync },
    { a: 1, t: 1, i: 1, s: 1 },
    "全失败时四个调用仍各尝试一次（allSettled 不短路），再整体回落");
});

test("13 (c) 桩模拟令牌规则：bus_inbox 读 chovy 收件箱必须持 chovy 号令牌", async () => {
  reset(); // 清掉第 12 项的 failAll，保证桩恢复正常
  async function stubRpc(tool, args) {
    const res = await fetch(MCP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: tool, arguments: args } }),
    });
    return res.json();
  }
  // console 号令牌（桩值 "stub-token"，与测试用的 console-agent-token.txt 一致）
  // 读 chovy 收件箱：必须抛 AGENT_AUTH，与生产中转 _requireAgent 一致。
  const asConsole = await stubRpc("bus_inbox", { agent: "chovy", token: "stub-token" });
  assert.equal(asConsole.result.isError, true, "console 号令牌读 chovy 收件箱必须被拒");
  assert.match(String(asConsole.result.content[0].text), /AGENT_AUTH/,
    "拒因必须是 AGENT_AUTH（agent token required or wrong for: chovy）");
  // 持 chovy 号令牌（桩占位符 "chovy-token"，非真实凭证）时允许。
  const asChovy = await stubRpc("bus_inbox", { agent: "chovy", token: CHOVY_TOKEN });
  assert.ok(!asChovy.result.isError, "chovy 号令牌读 chovy 收件箱应允许");
  assert.ok(Array.isArray(JSON.parse(asChovy.result.content[0].text).messages));
  // console 号令牌读自己的收件箱允许（规则只针对被读的 agent）。
  const own = await stubRpc("bus_inbox", { agent: "console", token: "stub-token" });
  assert.ok(!own.result.isError, "console 号令牌读 console 自己的收件箱应允许");
});

});

// ===== section: test_console_live_read_v3.mjs (framework) =====
const __missing1911_test_console_live_read_v3_mjs = ["../server-live-read-v3.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_live_read_v3_mjs ? describe.skip : describe)("test_console_live_read_v3.mjs [#1911 retired: historical fixture missing]", async () => {
// 任务 #639：评审、任务轨迹与告警读实时数据。
//
// 背景：v68 只把 /api/state 的热字段改成 journal 新时读实时数据；
// POST /api/review、GET /api/task、/api/alerts 仍读快照。现网快照
// ghostbus-data.json mtime 停在 03:57:04Z，journal 已到 04:53Z：
// 任务 #638 完成于 03:58:30Z，评审两次回 400 task not done；
// /api/alerts 误报 3 条 member-silent critical（三号实际 04:52Z 都活着）
// 与 #636/#637/#638 的过期 warning。
//
// 本任务：POST /api/review 的任务状态核对（applyReview /
// applyOwnerDecision）、GET /api/task（taskTimelineLive）、/api/alerts
// （buildAlertsLive）三处改走与 /api/state 同一 readDataLive 实时分支
// （journal 新时读实时数据，任一实时调用失败回落快照；bus_inbox 的
// 令牌规则不变——console 号令牌调 bus_inbox(agent chovy) 会抛
// AGENT_AUTH，见 #634 教训：bus_inbox 单独失败时只回落 messages，
// agents/tasks/seq 仍用实时数据）。/api/state 形状与现有测试不变；
// 告警指纹口径不变。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-live-read-v3.mjs）：
//   node --test tests/test_console_live_read_v3.mjs
// 换被测模块（同套测试跑 v68 基线，真新鲜度那几条应失败）：
//   STATE_MODULE=../server-v68.mjs node --test tests/test_console_live_read_v3.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件；journal 桩就是数据文件同目录的 .journal 文件；
// 中转用本地桩 MCP 服务（GHOSTBUS_MCP_URL 指向它），不碰真实 A7A 与真实中转。
// 桩模拟令牌规则：bus_inbox 在 agent 为 chovy 且令牌不是 chovy 号时抛
// AGENT_AUTH（与生产中转 _requireAgent 一致）；测试用的 console 号令牌
// 是桩值 "stub-token"，"chovy-token" 只是桩内占位符，不是真实凭证，
// 绝不用于生产。因此桩里 bus_inbox(agent chovy) 用 console 号令牌调用时
// 永远失败，messages 总是回落快照——这正是生产行为。
// 时间夹具全部相对测试启动时刻（NOW）生成，不依赖固定钟点：快照成员
// lastSeen 为 NOW-65 分钟（超 40 分钟静默线），实时 lastSeen 为 NOW-5
// 分钟（在岗），真实静默那项实时 lastSeen 为 NOW-50 分钟。
// （node:test，无外部依赖。）

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-live-read-v3.mjs", import.meta.url);
const NOW = Date.now();
const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();
const SNAP_SEEN = iso(NOW - 65 * MIN); // 快照成员 lastSeen：65 分钟前（已静默）
const LIVE_SEEN = iso(NOW - 5 * MIN); // 实时成员 lastSeen：5 分钟前（在岗）
const SILENT_SEEN = iso(NOW - 50 * MIN); // 真实静默：50 分钟前（超 40 分钟线）
const SNAP_UPDATED = iso(NOW - 65 * MIN);
const LIVE_UPDATED = iso(NOW - 5 * MIN);

// ---- 桩 MCP 服务：记录每次调用，可注入失败、可改实时数据 ----
const CHOVY_TOKEN = "chovy-token"; // 桩内占位符，不是真实凭证
const stub = {
  calls: {},
  failTool: null,
  failAll: false,
  headSeq: 4411,
  liveSeen: LIVE_SEEN,
  taskStatus: { 636: "done", 637: "done", 638: "done" },
};
function liveAgents(seen = stub.liveSeen) {
  return [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "worker-02", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "worker-03", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
  ];
}
function liveTasks() {
  const st = (id) => stub.taskStatus[id] || "done";
  const doneAt = (id) => (st(id) === "done" ? LIVE_UPDATED : SNAP_UPDATED);
  return [
    { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: iso(NOW - 70 * MIN), updatedAt: LIVE_UPDATED, result: "done 630", comments: [] },
    { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: iso(NOW - 5 * MIN), updatedAt: iso(NOW - 5 * MIN), comments: [] },
    { id: 636, title: "t636", assignee: "worker-01", status: st(636), createdAt: iso(NOW - 65 * MIN), updatedAt: doneAt(636), result: "done 636", comments: [] },
    { id: 637, title: "t637", assignee: "worker-01", status: st(637), createdAt: iso(NOW - 65 * MIN), updatedAt: doneAt(637), claimedBy: "worker-01", result: "done 637", comments: [] },
    { id: 638, title: "t638", assignee: "worker-01", status: st(638), createdAt: iso(NOW - 65 * MIN), updatedAt: doneAt(638), claimedBy: "worker-01", result: "done 638", comments: [] },
  ];
}
function liveMessages() {
  return [
    { id: 907, from: "chovy", to: "worker-01", createdAt: iso(NOW - 5 * MIN), body: "live msg from chovy" },
  ];
}
function stubPayload(tool) {
  if (tool === "bus_agents") return { agents: liveAgents() };
  if (tool === "bus_list_tasks") return { tasks: liveTasks() };
  if (tool === "bus_inbox") return { messages: liveMessages() };
  if (tool === "bus_sync") return { events: [], headSeq: stub.headSeq, truncated: false };
  if (tool === "bus_comment_task") return { ok: true };
  if (tool === "bus_heartbeat") return { ok: true };
  throw new Error(`stub: unknown tool ${tool}`);
}
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload;
    try {
      const rpc = JSON.parse(body || "{}");
      const tool = rpc?.params?.name;
      const args = rpc?.params?.arguments || {};
      stub.calls[tool] = (stub.calls[tool] || 0) + 1;
      const errReply = (text) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
          result: { content: [{ type: "text", text }], isError: true } }));
      };
      if (stub.failAll) { errReply(`Error: stub ${tool} failed`); return; }
      // 令牌规则：bus_inbox 读 chovy 收件箱必须持 chovy 号令牌，
      // console 号令牌（桩值 "stub-token"）调用时抛 AGENT_AUTH，与生产一致。
      if (tool === "bus_inbox" && args.agent === "chovy" && args.token !== CHOVY_TOKEN) {
        errReply("Error: agent token required or wrong for: chovy (AGENT_AUTH)");
        return;
      }
      if (stub.failTool === tool) { errReply(`Error: stub ${tool} failed`); return; }
      payload = stubPayload(tool);
    } catch (e) {
      res.writeHead(500); res.end(String(e.message)); return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ type: "text", text: JSON.stringify(payload) }] } }));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const STUB_URL = `http://127.0.0.1:${server.address().port}/mcp`;
after(() => server.close());

// ---- 快照夹具：内容旧（成员 65 分钟前、#636/#637/#638 未完成），
// 文件 mtime 旧（NOW-65 分钟），journal 桩 mtime 新（NOW-5 分钟） ----
function snapshotData() {
  return {
    agents: [
      { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
      { name: "worker-02", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
      { name: "worker-03", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
      { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
      { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
    ],
    tasks: [
      { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: iso(NOW - 70 * MIN), updatedAt: iso(NOW - 70 * MIN), result: "done 630", comments: [] },
      { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: iso(NOW - 5 * MIN), updatedAt: iso(NOW - 5 * MIN), comments: [] },
      { id: 636, title: "t636", assignee: "worker-01", status: "queued", createdAt: iso(NOW - 65 * MIN), updatedAt: iso(NOW - 65 * MIN), comments: [] },
      { id: 637, title: "t637", assignee: "worker-01", status: "claimed", createdAt: iso(NOW - 65 * MIN), updatedAt: iso(NOW - 65 * MIN), claimedBy: "worker-01", comments: [] },
      { id: 638, title: "t638", assignee: "worker-01", status: "claimed", createdAt: iso(NOW - 65 * MIN), updatedAt: iso(NOW - 65 * MIN), claimedBy: "worker-01", comments: [] },
    ],
    messages: [
      { id: 900, from: "chovy", to: "worker-01", createdAt: iso(NOW - 65 * MIN), body: "old snapshot msg" },
    ],
    events: [
      { seq: 4390, at: iso(NOW - 65 * MIN), actor: "worker-01", type: "task.claim", summary: "task #637 claimed by worker-01" },
      { seq: 4391, at: iso(NOW - 65 * MIN), actor: "worker-01", type: "task.claim", summary: "task #638 claimed by worker-01" },
    ],
    files: {},
    workspace: null,
    seq: 4400,
  };
}

// ---- 被测模块：复制进临时目录，DIR 指向临时目录 ----
function makeModuleDir(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `live-read-639-${tag}-`));
  fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(dir, "server-live-read-v3.mjs"));
  fs.writeFileSync(path.join(dir, "relay-key.txt"), "stub-relay-key");
  fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "stub-token");
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(snapshotData()));
  fs.writeFileSync(dataFile + ".journal", "journal-stub\n");
  const snapMs = NOW - 65 * MIN, journalMs = NOW - 5 * MIN;
  fs.utimesSync(dataFile, new Date(snapMs), new Date(snapMs));
  fs.utimesSync(dataFile + ".journal", new Date(journalMs), new Date(journalMs));
  fs.writeFileSync(path.join(dir, "reviews.json"), "{}");
  return { dir, dataFile };
}
const main = makeModuleDir("main");
process.env.GHOSTBUS_DATA = main.dataFile;
process.env.GHOSTBUS_MCP_URL = STUB_URL;
process.env.FLEET_CONSOLE_REVIEWS = path.join(main.dir, "reviews.json");
const mod = await import(pathToFileURL(path.join(main.dir, "server-live-read-v3.mjs")).href);

function resetStub() {
  stub.failAll = false;
  stub.failTool = null;
  stub.liveSeen = LIVE_SEEN;
  stub.taskStatus = { 636: "done", 637: "done", 638: "done" };
  stub.headSeq = 4411;
  mod.clearStateSlimCache();
}
const kinds = (alerts) => alerts.map((a) => `${a.kind}:${a.agent}`);
const silentOf = (alerts, name) => alerts.find((a) => a.kind === "member-silent" && a.agent === name);

// 1. 快照旧、任务已完成时评审放行（真新鲜度：快照 #638 是 claimed，实时是 done）
test("1 评审放行：快照 #638 未完成、实时已完成时 POST /api/review 过审", async () => {
  resetStub();
  const r = await mod.applyReview(638, "approved", "总管", "");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.error, null);
  assert.ok((stub.calls.bus_comment_task || 0) >= 1, "应写回中转 verdict 留言");
});

// 2. 实时失败回落快照：全部实时调用失败时评审仍按快照判（#638 快照未完成 → 400）
test("2 实时失败回落快照：实时调用全失败时评审按快照判 task not done", async () => {
  resetStub();
  stub.failAll = true;
  const r = await mod.applyReview(637, "approved", "总管", "");
  assert.equal(r.ok, false);
  assert.equal(r.error, "task not done");
});

// 3. 任务真未完成时仍拒绝：实时 #638 也是 claimed 时评审拒绝，且不写回留言
test("3 任务真未完成仍拒绝：实时 #638 未完成时评审回 task not done", async () => {
  resetStub();
  stub.taskStatus[638] = "claimed";
  const before = stub.calls.bus_comment_task || 0;
  const r = await mod.applyReview(638, "approved", "总管", "");
  assert.equal(r.ok, false);
  assert.equal(r.error, "task not done");
  assert.equal(stub.calls.bus_comment_task || 0, before, "未完成任务不得写回 verdict");
});

// 4. 快照旧、成员实际在岗时告警不报 member-silent（真新鲜度）
test("4 告警不误报：快照成员 65 分钟前、实时 5 分钟前时不报 member-silent", async () => {
  resetStub();
  const sync = mod.computeAlerts().alerts;
  assert.ok(silentOf(sync, "worker-01"), "快照算出的告警应含 worker-01 member-silent（对照）");
  assert.ok(silentOf(sync, "worker-03"), "快照算出的告警应含 worker-03 member-silent（对照）");
  const live = await mod.buildAlertsLive();
  assert.equal(silentOf(live.alerts, "worker-01"), undefined);
  assert.equal(silentOf(live.alerts, "worker-02"), undefined);
  assert.equal(silentOf(live.alerts, "worker-03"), undefined);
});

// 5. 成员真实静默超 40 分钟时仍报 member-silent
test("5 成员真实静默仍报：实时 lastSeen 50 分钟前时报 member-silent critical", async () => {
  resetStub();
  stub.liveSeen = SILENT_SEEN;
  const live = await mod.buildAlertsLive();
  const a = silentOf(live.alerts, "worker-01");
  assert.ok(a, "真实静默的 worker-01 应报 member-silent");
  assert.equal(a.level, "critical");
  assert.equal(a.fingerprint, "critical:member-silent:worker-01");
});

// 6. /api/task 返回已完成状态（真新鲜度：快照 #638 是 claimed，实时是 done）
test("6 任务轨迹读实时：快照 #638 未完成、实时已完成时 /api/task 返回 done", async () => {
  resetStub();
  const sync = mod.taskTimeline(638);
  assert.equal(sync.status, "claimed", "快照时间线应为 claimed（对照）");
  const live = await mod.taskTimelineLive(638);
  assert.equal(live.status, "done");
  assert.equal(live.completedAt, LIVE_UPDATED);
  assert.equal(live.result, "done 638");
});

// 7. bus_inbox 失败不拖垮实时分支：inbox 抛错时评审/任务/告警仍用实时数据
test("7 bus_inbox 失败不拖垮：inbox 抛错时评审放行、任务 done、告警无 member-silent", async () => {
  resetStub();
  stub.failTool = "bus_inbox";
  const r = await mod.applyReview(637, "approved", "总管", "");
  assert.equal(r.ok, true, "inbox 失败不得拖垮评审放行");
  const tl = await mod.taskTimelineLive(638);
  assert.equal(tl.status, "done");
  const live = await mod.buildAlertsLive();
  assert.equal(silentOf(live.alerts, "worker-01"), undefined);
  // messages 回落快照：/api/state 的 messages 仍是快照那条
  const st = await mod.buildStateLive();
  assert.equal(st.seq, 4411);
  assert.ok(st.messages.some((m) => m.id === 900), "messages 应回落快照");
});

// 8. 过期 warning 消失：快照 #636 排队超 15 分钟、#637/#638 领取超 30 分钟，
// 实时三者已完成时不再报 task-queued-long / task-stuck
test("8 过期 warning 消失：实时 #636/#637/#638 已完成时不再报排队/卡住 warning", async () => {
  resetStub();
  const sync = mod.computeAlerts().alerts;
  assert.ok(sync.some((a) => a.kind === "task-queued-long"), "快照应有 task-queued-long（对照）");
  assert.ok(sync.some((a) => a.kind === "task-stuck"), "快照应有 task-stuck（对照）");
  const live = await mod.buildAlertsLive();
  assert.equal(live.alerts.filter((a) => a.kind === "task-queued-long").length, 0);
  assert.equal(live.alerts.filter((a) => a.kind === "task-stuck").length, 0);
});

// 9. /api/state 形状不变：实时分支返回与同步版同一形状，热字段为实时值
test("9 /api/state 形状不变：buildStateLive 与 buildState 同键，seq/counts 为实时值", async () => {
  resetStub();
  const sync = mod.buildState();
  const live = await mod.buildStateLive();
  assert.deepEqual(Object.keys(live).sort(), Object.keys(sync).sort());
  assert.equal(live.seq, 4411);
  assert.equal(live.counts.done, 4);
  assert.equal(live.counts.total, 5);
  assert.equal(live.agents.find((a) => a.name === "worker-01").present, true);
});

// ---- HTTP 端到端：另起一个临时目录跑真服务端（不碰真实 A7A） ----
function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const httpDir = makeModuleDir("http");
const httpPort = await freePort();
let child = null;
async function httpJson(method, p, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: httpPort, path: p, method,
      headers: body ? { "Content-Type": "application/json" } : {} }, (res) => {
      let d = ""; res.on("data", (c) => { d += c; });
      res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(d) }));
    });
    req.on("error", reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}
async function waitUp() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try { const r = await httpJson("GET", "/api/task?id=630"); if (r.status === 200) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("http server did not come up");
}
test("10 HTTP /api/task：GET /api/task?id=638 返回已完成状态", async () => {
  resetStub();
  if (!child) {
    child = spawn(process.execPath, [path.join(httpDir.dir, "server-live-read-v3.mjs")], {
      env: { ...process.env, GHOSTBUS_DATA: httpDir.dataFile, GHOSTBUS_MCP_URL: STUB_URL,
        FLEET_CONSOLE_PORT: String(httpPort),
        FLEET_CONSOLE_REVIEWS: path.join(httpDir.dir, "reviews.json") },
      stdio: "ignore",
    });
    await waitUp();
  }
  const r = await httpJson("GET", "/api/task?id=638");
  assert.equal(r.status, 200);
  assert.equal(r.json.status, "done");
  assert.equal(r.json.completedAt, LIVE_UPDATED);
});

test("11 HTTP /api/alerts：快照旧、成员在岗时不报 member-silent", async () => {
  resetStub();
  const r = await httpJson("GET", "/api/alerts");
  assert.equal(r.status, 200);
  assert.equal(r.json.alerts.some((a) => a.kind === "member-silent"), false);
  assert.equal(r.json.alerts.some((a) => a.kind === "task-stuck"), false);
});

test("12 HTTP POST /api/review：快照 #638 未完成、实时已完成时过审回 200", async () => {
  resetStub();
  const r = await httpJson("POST", "/api/review", { id: 638, decision: "approved", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved");
});
after(() => { if (child) child.kill(); });

});

// ===== section: test_console_liveness_live.mjs (framework) =====
const __missing1911_test_console_liveness_live_mjs = ["../server-liveness-794.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_liveness_live_mjs ? describe.skip : describe)("test_console_liveness_live.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_liveness_live.mjs — 控制台在岗预检改走实时数据测试（任务 #794）。
// 基线 server-v96.mjs -> 改后 server.mjs（五处 checkMemberLiveness 调用点：
// 模板派发、用量催报、审批门/SOUL 下发、用量自动催报、单任务/批量改派共用核心
// reassignTaskOne——全部改走 readDataLive；30 分钟阈值与拒绝文案不动）。
// 用假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实改后服务端：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。不碰真令牌，不联网，
// 不动现网文件。服务端另 import 同目录 server-usage-nudge-writeback.mjs
// （v96 同款、未改动；取自 task-757 副本，sha256 775c8149…），before 钩子会
// 随 server.mjs 一并拷进临时目录。
// 背景：reassignTaskOne 用 readData() 直接读快照 ghostbus-data.json（只在压实
// 时重写，事发时 mtime 滞后约 33 分钟），checkMemberLiveness 据此误判
// member-silent，拒绝改派；同款已修 #639（四处 HTTP 口径走 readDataLive）、
// #647（runAutoReassign 定时器走 readDataLive），本次是漏网的改派路径。
// 快照夹具：成员 lastSeen 均为 NOW-65 分钟（已静默），快照文件 mtime 为
// NOW-65 分钟；journal 桩 mtime 为当前（比快照新），触发实时分支。
// 实时桩：bus_agents / bus_list_tasks / bus_sync 返回实时数据（可按用例改
// 成员 lastSeen）；bus_inbox 不再被 readDataLive 调用（#675）。
// 时间夹具全部相对测试启动时刻（T0）生成，不依赖固定钟点。
// 覆盖：1 快照滞后 33 分钟以上、实时在岗时单任务改派放行；
// 2 实时静默超 30 分钟时改派仍拒绝 409 member-silent；
// 3 实时读失败时回落快照并记可见日志（按快照判、stderr 含 falling back to snapshot）；
// 4 快照静默、实时在岗时模板派发放行；
// 5 快照静默、实时在岗时用量催报放行；
// 6 快照静默、实时在岗时 SOUL 下发放行；
// 7 快照静默、实时在岗时用量自动催报放行（asof 过期 25 小时）；
// 8 改后服务端含 #794 标记（五处读数点 + 阈值/文案未动）；
// 9 diff 范围：相对 v96 基线只动五处读数点相关行。
// 运行：node --test tests/test_console_liveness_live.mjs
// （server.mjs 在上一级目录；SERVER_UNDER_TEST 环境变量可指定另一服务端文件，
// 如基线 server-v96.mjs：同套测试在 v96 上用例 1/3/4/5/6/7/8 应失败，
// 用例 2 也失败——仅 silentMinutes 一项：v96 读滞后快照报 65 分钟而非实时
// 50 分钟，这本身正是本次要修的滞后读数；用例 9 通过（基线与自身无 diff）。
// 实测 v96：8 失败 / 1 通过，满足验收“基线至少 3 项失败”。
// server-v96.mjs[.b64]，找不到时跳过该项。）
// （node:test，无外部依赖。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const WS_PORT = 23000 + Math.floor(Math.random() * 9999);
const T0 = Date.now();
const MIN = 60 * 1000;
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const SNAP_SEEN = mins(65); // 快照成员 lastSeen：65 分钟前（已静默，滞后 > 33 分钟）
const LIVE_SEEN = mins(5); // 实时成员 lastSeen：5 分钟前（在岗）
const SILENT_SEEN = mins(50); // 真实静默：50 分钟前（超 30 分钟线）

// ---- 成员与任务夹具 ----
function snapshotAgents() {
  return [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
    { name: "stub-bot-341", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: SNAP_SEEN },
  ];
}
function plainTask(id, overrides = {}) {
  return { id, title: "普通任务", body: "普通正文", assignee: "worker-01",
    claimedBy: "worker-01", status: "claimed",
    createdAt: mins(60), updatedAt: mins(35), ...overrides };
}

// ---- 假中转：实时数据唯一来源（busTasks 即实时任务表），可注入实时失败 ----
const stub = {
  calls: {},
  failLive: false, // 只让 readDataLive 的三路必需调用失败（bus_agents/list_tasks/sync）
  liveSeen: {}, // 按成员名覆盖实时 lastSeen，缺省 LIVE_SEEN（在岗）
  headSeq: 4411,
};
const busCalls = [];
const busSends = [];
let nextTaskId = 900;
const busTasks = new Map();
function resetBus() {
  stub.calls = {};
  stub.failLive = false;
  stub.liveSeen = {};
  stub.headSeq = 4411;
  busCalls.length = 0;
  busSends.length = 0;
  nextTaskId = 900;
  busTasks.clear();
}
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function liveAgents() {
  return snapshotAgents().map((a) => ({
    ...a,
    lastSeenAt: stub.liveSeen[a.name] !== undefined ? stub.liveSeen[a.name] : LIVE_SEEN,
  }));
}
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    stub.calls[name] = (stub.calls[name] || 0) + 1;
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    const errReply = (text) => done(
      { content: [{ type: "text", text }], isError: true });
    if (stub.failLive && (name === "bus_agents" || name === "bus_list_tasks" || name === "bus_sync")) {
      errReply(`Error: stub ${name} failed`); return;
    }
    if (name === "bus_agents") { done(mcpResult({ agents: liveAgents() })); return; }
    if (name === "bus_list_tasks") {
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_inbox") { done(mcpResult({ messages: [] })); return; }
    if (name === "bus_sync") {
      done(mcpResult({ events: [], headSeq: stub.headSeq, truncated: false })); return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ body: args.body });
      done(mcpResult({ ok: true })); return;
    }
    if (name === "bus_cancel_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.status = "cancelled";
      done(mcpResult({ ok: true })); return;
    }
    if (name === "bus_create_task") {
      const id = nextTaskId;
      nextTaskId += 1;
      busTasks.set(id, { id, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        comments: [] });
      done(mcpResult({ id, task: { id }, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }));
      return;
    }
    if (name === "bus_send") {
      busSends.push({ ...args });
      done(mcpResult({ ok: true })); return;
    }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：只记录 PUT，其余回空列表 ----
const wsPuts = [];
const ws = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => { chunks.push(c); });
  req.on("end", () => {
    if (req.method === "PUT" && req.url.startsWith("/files/")) {
      wsPuts.push({ path: req.url.slice("/files/".length),
        body: Buffer.concat(chunks).toString("utf8") });
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-794-live-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const usageFile = path.join(tmp, "usage.json");
const templatesFile = path.join(tmp, "templates.json");
const soulsFile = path.join(tmp, "souls.json");
const pauseFile = path.join(tmp, "dispatch-pause.json");
const autoNudgeFile = path.join(tmp, "usage-auto-nudge.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  // 总管适配（2026-12-10 08:49 轮）：仓库里没有裸名 server.mjs（现行服务端
  // 在 console/server.mjs，版本快照按 server-vNN.mjs 命名）；本测试的被测对象
  // 是 #794 交付件（v96＋五处读数点），快照存仓库根 server-liveness-794.mjs，
  // 默认先找它。SERVER_UNDER_TEST 仍可指定别的服务端文件（如合并版 v98，
  // 此时第 9 项 diff 范围守则会因含 #795 而失败，属预期，见 README-794）。
  for (const cand of [
    path.join(HERE, "..", "server-liveness-794.mjs"),
    path.join(HERE, "..", "server.mjs"),
    path.join(HERE, "server.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server.mjs not found next to tests/");
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-fleet-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  await new Promise((resolve) => ws.listen(WS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(resolveServerSource(), serverFile);
  // server.mjs 另 import 同目录的 server-usage-nudge-writeback.mjs（v96 同款，
  // 未改动），须一并拷进临时目录，否则服务端因缺模块无法启动。
  const sibling = path.join(path.dirname(resolveServerSource()),
    "server-usage-nudge-writeback.mjs");
  if (fs.existsSync(sibling)) {
    fs.copyFileSync(sibling, path.join(tmp, "server-usage-nudge-writeback.mjs"));
  }
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// 每用例准备：重置假中转，写控制台目录夹具（用量/模板/SOUL/停派/自动催报
// 状态），快照与 journal 用当前时间设 mtime，使缓存失效、每用例重新读实时数据。
function setData(tasks, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 4400, agents: snapshotAgents(), tasks, messages: [], events, files: {},
  }));
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  const nowMs = Date.now();
  fs.utimesSync(dataFile, new Date(nowMs - 65 * MIN), new Date(nowMs - 65 * MIN));
  fs.utimesSync(dataFile + ".journal", new Date(nowMs), new Date(nowMs));
}
function setUsage(asofOverrides = {}) {
  const asof = (name) => asofOverrides[name] !== undefined
    ? asofOverrides[name] : mins(10); // 默认 asof 10 分钟前（新鲜）
  const usage = { alert_at_pct: 80, pause_at_pct: 95,
    members: ["worker-01", "worker-02", "worker-03"].map((name) => (
      { name, week_pct: 10, asof: asof(name) })) };
  fs.writeFileSync(usageFile, JSON.stringify(usage, null, 2));
}
function setupBase(asofOverrides) {
  resetBus();
  wsPuts.length = 0;
  setUsage(asofOverrides);
  fs.writeFileSync(templatesFile, JSON.stringify([
    { id: 1, name: "算术验收", title: "算 {{a}} 加 {{b}}", body: "算 {{a}} 加 {{b}}",
      createdAt: mins(60) },
  ], null, 2));
  fs.writeFileSync(soulsFile, JSON.stringify([
    { name: "worker-02", soul: "测试 SOUL 全文。", status: "已确认" },
  ], null, 2));
  fs.writeFileSync(pauseFile, JSON.stringify([], null, 2));
  fs.writeFileSync(autoNudgeFile, JSON.stringify({ lastNudgedAt: {} }, null, 2));
  fs.writeFileSync(autoFile, JSON.stringify({
    enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [],
    inquiries: {}, progress: {},
  }, null, 2));
}
function setupTask(id) {
  setupBase();
  const t = plainTask(id);
  setData([t], []);
  seedBusTask(t);
  return t;
}

// 1. 快照滞后、实时在岗时单任务改派放行（#794 主场景：快照 65 分钟前静默，
// 实时 5 分钟前在岗——基线会因快照误判 member-silent 而 409）
test("1 改派放行：快照滞后、实时在岗时单任务改派成功", async () => {
  setupTask(801);
  stub.liveSeen["worker-02"] = LIVE_SEEN;
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/801/reassign",
    { agent: "worker-02", reason: "测试改派", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  const names = busCalls.slice(before).map((c) => c.name);
  assert.ok(names.includes("bus_comment_task"), JSON.stringify(names));
  assert.ok(names.includes("bus_cancel_task"), JSON.stringify(names));
  assert.ok(names.includes("bus_create_task"), JSON.stringify(names));
  assert.equal(busTasks.get(801).status, "cancelled", "原任务应已取消");
  const created = [...busTasks.values()].find((t) => t.id !== 801 && t.assignee === "worker-02");
  assert.ok(created, "应建出给 worker-02 的新任务");
  assert.equal(created.title, "普通任务", JSON.stringify(created));
});

// 2. 实时静默超 30 分钟时改派仍拒绝（阈值与文案不动）
test("2 改派仍拒绝：实时静默超 30 分钟时回 409 member-silent", async () => {
  setupTask(802);
  stub.liveSeen["worker-02"] = SILENT_SEEN;
  const createsBefore = stub.calls.bus_create_task || 0;
  const r = await req("POST", "/api/tasks/802/reassign",
    { agent: "worker-02", reason: "测试改派", by: "总管" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  assert.match(r.json.reason, /超 30 分钟/, JSON.stringify(r.json));
  assert.equal(r.json.silentMinutes, 50, JSON.stringify(r.json));
  assert.equal(stub.calls.bus_create_task || 0, createsBefore, "拒绝时不得建新任务");
  assert.equal(busTasks.get(802).status, "claimed", "原任务不得被取消");
});

// 3. 实时读失败回落快照并记可见日志（快照判静默→409；stderr 含回落日志）
test("3 实时失败回落：实时调用失败时按快照判并记可见日志", async () => {
  setupTask(803);
  stub.failLive = true;
  const logBefore = childLog.length;
  const r = await req("POST", "/api/tasks/803/reassign",
    { agent: "worker-02", reason: "测试改派", by: "总管" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  const newLog = childLog.slice(logBefore);
  assert.ok(newLog.includes("falling back to snapshot"),
    "回落快照时应记可见日志: " + JSON.stringify(newLog));
});

// 4. 快照静默、实时在岗时模板派发放行
test("4 模板派发放行：快照静默、实时在岗时模板派发成功", async () => {
  setupBase();
  setData([], []);
  stub.liveSeen["worker-02"] = LIVE_SEEN;
  const r = await req("POST", "/api/templates/1/dispatch",
    { agent: "worker-02", vars: { a: 17, b: 25 } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const created = [...busTasks.values()].find((t) => t.assignee === "worker-02");
  assert.ok(created, "应建出给 worker-02 的任务");
  // #291 口径：vars 只替换正文，标题原样透传（v96 同款，#794 未动）。
  assert.equal(created.body, "算 17 加 25", JSON.stringify(created));
  assert.equal(created.title, "算 {{a}} 加 {{b}}", JSON.stringify(created));
});

// 5. 快照静默、实时在岗时用量催报放行
test("5 用量催报放行：快照静默、实时在岗时催报成功", async () => {
  setupBase();
  setData([], []);
  stub.liveSeen["worker-02"] = LIVE_SEEN;
  const r = await req("POST", "/api/usage/nudge", { member: "worker-02" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.member, "worker-02", JSON.stringify(r.json));
  assert.equal(r.json.weekPct, 10, JSON.stringify(r.json));
  const created = [...busTasks.values()].find((t) => t.title === "用量自报");
  assert.ok(created, "应建出用量自报任务");
});

// 6. 快照静默、实时在岗时 SOUL 下发放行
test("6 SOUL 下发放行：快照静默、实时在岗时下发成功", async () => {
  setupBase();
  setData([], []);
  stub.liveSeen["worker-02"] = LIVE_SEEN;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-02" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  const created = [...busTasks.values()].find((t) => t.assignee === "worker-02");
  assert.ok(created, "应建出 SOUL 下发任务");
  assert.match(created.title, /SOUL 更新：worker-02/, JSON.stringify(created));
});

// 7. 快照静默、实时在岗时用量自动催报放行（worker-02 asof 过期 25 小时）
test("7 自动催报放行：快照静默、实时在岗、asof 过期时自动催报", async () => {
  setupBase({ "worker-02": mins(25 * 60) });
  setData([], []);
  stub.liveSeen["worker-02"] = LIVE_SEEN;
  const r = await req("POST", "/api/usage/auto-nudge/run", {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  const hit = (r.json.results || []).find((x) => x.member === "worker-02");
  assert.ok(hit && hit.nudged, JSON.stringify(r.json));
  const created = [...busTasks.values()].find((t) => t.title === "用量自报");
  assert.ok(created, "应建出用量自报任务");
});

// 8. 改后服务端含 #794 标记：五处读数点改走 readDataLive，阈值与文案未动
test("8 改动标记：五处读数点改走 readDataLive，阈值与文案未动", async () => {
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  const marks = (current.match(/任务 #794/g) || []).length;
  assert.ok(marks >= 6, `应有 ≥6 处“任务 #794”注释（1 处总述 + 5 处读数点），实测 ${marks}`);
  const fnStart = current.indexOf("async function reassignTaskOne(");
  assert.ok(fnStart >= 0, "找不到 reassignTaskOne");
  const fnEnd = current.indexOf("\n}\n", fnStart);
  assert.ok(fnEnd > fnStart, "找不到 reassignTaskOne 结束");
  const fnBody = current.slice(fnStart, fnEnd);
  assert.ok(fnBody.includes("const d = await readDataLive();"),
    "reassignTaskOne 内应走 readDataLive");
  assert.ok(!fnBody.includes("const d = readData();"),
    "reassignTaskOne 内不应再同步读快照");
  assert.ok(current.includes("const LIVENESS_GATE_MS = 30 * 60 * 1000;"),
    "30 分钟阈值不得改动");
  assert.ok(current.includes("超 30 分钟"),
    "拒绝文案不得改动");
  const gateStart = current.indexOf("function checkMemberLiveness(");
  const gateEnd = current.indexOf("\n}\n", gateStart);
  const gateBody = current.slice(gateStart, gateEnd);
  assert.ok(gateBody.includes("已静默 ${minutes} 分钟（超 30 分钟），拒绝派发"),
    "checkMemberLiveness 拒绝文案不得改动");
});

// 9. diff 范围：相对 v96 基线只动五处读数点相关行
test("9 diff 范围：相对 v96 基线只动五处读数点相关行", async (t) => {
  const baseline = resolveBaseline();
  if (!baseline) {
    t.skip("找不到基线（BASELINE_SERVER / ../server-v96.mjs[.b64]），跳过 diff 检查");
    return;
  }
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  const { added, deleted } = diffLines(baseline, current);
  if (added.length === 0 && deleted.length === 0) return;
  const marker = /794|readDataLive|实时/;
  const nearMarker = (line, text) => {
    const lines = text.split("\n");
    for (let k = Math.max(0, line - 4); k <= Math.min(lines.length - 1, line + 2); k++) {
      if (marker.test(lines[k])) return true;
    }
    return false;
  };
  for (const d of deleted) {
    if (d.text.trim() === "") continue;
    if (d.text.trim().startsWith("//")) continue;
    if (marker.test(d.text)) continue;
    assert.equal(d.text.trim(), "const d = readData();",
      `基线第 ${d.line} 行被删改，超出五处读数点范围: ${d.text}`);
  }
  for (const a of added) {
    if (a.text.trim() === "") continue;
    if (a.text.trim().startsWith("//")) continue;
    if (marker.test(a.text)) continue;
    assert.ok(nearMarker(a.line - 1, current),
      `新增第 ${a.line} 行超出五处读数点范围: ${a.text}`);
  }
  // 阈值函数本身不得改动：基线与改后 checkMemberLiveness 函数体逐字一致。
  const fnOf = (text) => {
    const s = text.indexOf("function checkMemberLiveness(");
    const e = text.indexOf("\n}\n", s);
    return text.slice(s, e);
  };
  assert.equal(fnOf(current), fnOf(baseline), "checkMemberLiveness 函数体不得改动");
});

function resolveBaseline() {
  const candidates = [];
  if (process.env.BASELINE_SERVER) candidates.push(process.env.BASELINE_SERVER);
  candidates.push(path.join(HERE, "..", "server-v96.mjs"));
  candidates.push(path.join(HERE, "server-v96.mjs"));
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");
  }
  for (const cand of [path.join(HERE, "..", "server-v96.mjs.b64"),
    path.join(HERE, "server-v96.mjs.b64")]) {
    if (fs.existsSync(cand)) {
      return Buffer.from(fs.readFileSync(cand, "utf8").trim(), "base64").toString("utf8");
    }
  }
  return null;
}

// 行级 diff（LCS）：返回 added/deleted，每条 {line（1 起）, text}。
function diffLines(oldText, newText) {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const added = [], deleted = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { deleted.push({ line: i + 1, text: a[i] }); i++; }
    else { added.push({ line: j + 1, text: b[j] }); j++; }
  }
  while (i < m) { deleted.push({ line: i + 1, text: a[i] }); i++; }
  while (j < n) { added.push({ line: j + 1, text: b[j] }); j++; }
  return { added, deleted };
}

});

// ===== section: test_console_member_account_937.mjs (framework) =====
__live1911.push(["test_console_member_account_937.mjs", async (__t1911) => { const __q1911=[]; const test=(__n,__f)=>__q1911.push([__n,__f]); test.skip=(__n)=>__q1911.push([__n,async(__tt1911)=>{__tt1911.skip();}]); const describe=(__n,__f)=>__f(); describe.skip=()=>{}; // [#1911 harness] framework section queued as subtests, assertions verbatim
// tests/test_console_member_account_937.mjs — 任务 #937 成员账号信息。
// 运行：node --test tests/test_console_member_account_937.mjs
// 基线对照：TEST_CONSOLE_HTML=<console-v121.html> TEST_SERVER_SRC=<server-v115.mjs>
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#949）：优先仓库 ../console/ 下现行版（仓库根旧
// console.html/server.mjs 会遮蔽），无 console/ 时回落同级交付布局
// ../console.html、../server.mjs；环境变量覆盖保留。
const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");
const siblingHtmlPath = path.join(HERE, "..", "console.html");
const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");
const siblingServerPath = path.join(HERE, "..", "server.mjs");
const defaultHtmlPath = fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath;
const defaultServerPath = fs.existsSync(consoleServerPath) ? consoleServerPath : siblingServerPath;
const HTML = fs.readFileSync(process.env.TEST_CONSOLE_HTML || defaultHtmlPath, "utf8");
const SERVER_SRC = process.env.TEST_SERVER_SRC || defaultServerPath;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task937-"));
fs.copyFileSync(path.resolve(SERVER_SRC), path.join(tmp, "server-under-test.mjs"));
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback(){throw new Error('stub')}\n"
  + "export function writeUsageFile(){throw new Error('stub')}\n");
const mod = await import(pathToFileURL(path.join(tmp, "server-under-test.mjs")).href);

test("种子已知值：三成员助手名/邮箱/浏览器，账号名未记录不编造", () => {
  assert.equal(typeof mod.profileAccount, "function", "基线无 profileAccount");
  const c = mod.profileAccount("chovy", null);
  assert.equal(c.assistantName, "Chovy");
  assert.equal(c.museMail, "chovy@muse.ai");
  assert.equal(c.accountName, null);
  const w1 = mod.profileAccount("worker-01", null);
  assert.equal(w1.museMail, "chovy-worker-01@muse.ai");
  assert.equal(w1.museMailStatus, "已开通");
  assert.equal(w1.browserProfile, "9222/6081");
  const w2 = mod.profileAccount("worker-02", null);
  assert.equal(w2.assistantName, "Muse");
  assert.equal(w2.museMail, null);
  assert.equal(w2.museMailStatus, "未开通");
  assert.equal(w2.browserProfile, "9223/6080");
  assert.equal(w2.accountName, null);
});

test("保存值优先于种子，显式 null 显示未记录不回种子", () => {
  const saved = mod.profileAccount("worker-02",
    { accountName: "yu@example.com", assistantName: null, joinedDate: "2026-11-30" });
  assert.equal(saved.accountName, "yu@example.com");
  assert.equal(saved.assistantName, null);
  assert.equal(saved.joinedDate, "2026-11-30");
  assert.equal(saved.browserProfile, "9223/6080"); // 未存字段回种子
  const unknown = mod.profileAccount("new-member", null);
  assert.deepEqual(Object.values(unknown), [null, null, null, null, null, null]);
});

test("字段表不含密码/令牌，服务端拒绝存秘密", () => {
  assert.ok(!mod.PROFILE_ACCOUNT_FIELDS.some((k) => /pass|token|secret/i.test(k)));
  const src = fs.readFileSync(path.resolve(SERVER_SRC), "utf8");
  assert.match(src, /档案不存密码或令牌/);
  assert.match(src, /museMailStatus 须为已开通或未开通/);
});

test("成员详情置顶账号信息区，空值未记录", () => {
  assert.match(HTML, /function accountInfoHtml/);
  assert.match(HTML, /账号信息/);
  assert.match(HTML, /未记录/);
  const detailAt = HTML.indexOf("accountInfoHtml(m, prof)");
  const gridAt = HTML.indexOf('<div class="detail-grid">', detailAt);
  assert.ok(detailAt > 0 && gridAt > detailAt, "账号区不在详情网格之前置顶");
});

test("总览成员卡显示账号名一行小字", () => {
  assert.match(HTML, /账号：\$\{esc\(\(a\.account && a\.account\.accountName\) \|\| '未记录'\)\}/);
});

test("编辑保存包含六个账号字段", () => {
  for (const id of ["profile-account-name", "profile-assistant-name", "profile-muse-mail",
                    "profile-muse-mail-status", "profile-browser", "profile-joined"])
    assert.ok(HTML.includes(id), id);
  for (const k of ["accountName", "assistantName", "museMail", "museMailStatus",
                   "browserProfile", "joinedDate"])
    assert.ok(HTML.includes(k + ":"), k);
});

for (const [__n,__f] of __q1911) await __t1911.test(__n,__f); }]);

// ===== section: test_console_member_card_hierarchy.mjs (framework) =====
const __missing1911_test_console_member_card_hierarchy_mjs = ["../console-ui-700.html.b64"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_member_card_hierarchy_mjs ? describe.skip : describe)("test_console_member_card_hierarchy.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_member_card_hierarchy.mjs — 总览页成员墙卡片信息层级测试（任务 #696）。
// 测交付件 console-ui-696.html.b64 解码后的真实代码：解析交付 HTML 的成员卡 CSS
// 四档（名字／状态／当前任务／用量）字号与字重，并从 HTML 提取 renderAgents 等
// 函数原文在 vm 沙箱里跑（桩 state、桩 $/avatarHtml/ago/jst），不碰现网、不联网。
// 覆盖：四档字号逐档递减、四档字重逐档递减、名字最重用量最轻、状态档完整、
// 当前任务与用量数值不变、其他页未动（逆向还原与 v77 基线逐字节一致）、
// CDP 真实浏览器（1600x900 总览高度≤1080、390 无横向溢出、计算样式逐档区分）。
// 运行：node --test tests/test_console_member_card_hierarchy.mjs
// （在 task-696 目录下；与 console-ui-696.html.b64 放同一任务目录即可。
//  也可 CONSOLE_HTML=/path/to/console.html node --test ... 指定另一份 HTML
//  跑同一套用例：跑 v77 基线应至少 4 项失败。
//  注：任务 #700 给 .member-card__seen/.member-card__usage 两条规则补了
//  margin-top:6px（#696 交付漏写），还原块已按 #700 版 HTML 对齐；
//  跑 #696 版 HTML 时“其他页未动”一项会因找不到待还原串而失败，属预期内。
//  高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
//  则该单项跳过并注明，其余项照常跑。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console-ui-700.html.b64");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "console-v77.html");
function loadHtml(p) {
  const raw = fs.readFileSync(p, "utf8");
  if (p.endsWith(".b64")) return Buffer.from(raw.replace(/\s/g, ""), "base64").toString("utf8");
  return raw;
}
const HTML = loadHtml(HTML_PATH);
// 基线只用于“其他页未动”的逆向还原对照：文件不存在时跳过该项（其余项照常跑），
// 避免在只有交付件的目录里独立复跑时加载即崩。基线可用 CONSOLE_BASELINE 指定。
let BASELINE = null;
try { BASELINE = loadHtml(BASELINE_PATH); } catch { /* 基线不在身边时跳过还原对照 */ }

// —— 成员卡 CSS 四档：从 <style> 里按选择器取 font-size / font-weight ——
const CSS = HTML.match(/<style>([\s\S]*?)<\/style>/)[1];
function cssRule(selector) {
  const re = new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{([^}]*)\\}");
  const m = re.exec(CSS);
  assert.ok(m, `交付 CSS 里找不到规则 ${selector}`);
  return m[1];
}
function cssDecl(rule, prop) {
  const m = new RegExp(prop + ":\\s*([^;]+)").exec(rule);
  assert.ok(m, `规则里找不到 ${prop}`);
  return m[1].trim();
}
// 名字 16/700；状态（卡头 badge 与“最近出现”行）14/600；
// 当前任务 13/500；用量 12/400。
const TIERS = [
  { label: "名字", selector: ".member-card__name", size: 16, weight: 700 },
  { label: "状态", selector: ".member-card__head .badge", size: 14, weight: 600 },
  { label: "状态（最近出现）", selector: ".member-card__seen", size: 14, weight: 600 },
  { label: "当前任务", selector: ".member-card__tasks", size: 13, weight: 500 },
  { label: "用量", selector: ".member-card__usage", size: 12, weight: 400 },
];
function tierValues() {
  return TIERS.map((t) => {
    const rule = cssRule(t.selector);
    return { ...t, size: Number.parseFloat(cssDecl(rule, "font-size")),
      weight: Number.parseInt(cssDecl(rule, "font-weight"), 10) };
  });
}

// —— 从交付 HTML 提取函数原文（花括号配对截取），测真实代码 ——
function extractFunction(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `交付 HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", m.index);
  assert.ok(i > 0, `${name} 无函数体`);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(m.index, j + 1);
    }
  }
  throw new Error(`${name} 花括号不配对`);
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}
const FN_SRC = [
  extractConst(HTML, "USAGE_STALE_MS"),
  extractConst(HTML, "esc"),
  extractFunction(HTML, "usageFreshness"),
  extractFunction(HTML, "usageCardAsof"),
  extractFunction(HTML, "renderAgents"),
].join("\n");

const HOUR = 60 * 60 * 1000;
const nowMs = Date.now();
function renderAgentsHtml(agents, members, alertAt = 80) {
  let agentsHtml = "";
  const el = {
    set innerHTML(v) { agentsHtml = v; },
    get innerHTML() { return agentsHtml; },
    querySelectorAll: () => [],
  };
  const ctx = {
    Date, Math,
    state: { agents, usage: { members, alert_at_pct: alertAt } },
    $: () => el,
    avatarHtml: () => '<span class="avatar"></span>',
    ago: () => "刚刚",
    jst: () => "2026-12-09 10:00",
  };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC, ctx);
  vm.runInContext("renderAgents()", ctx);
  return agentsHtml;
}
function member(name, present = true, tasks = []) {
  return { name, role: "member", present, lastSeenAt: new Date().toISOString(),
    currentTasks: tasks, displayName: name, avatarUrl: null };
}
function usageRow(name, weekPct, asof) {
  return { name, week_pct: weekPct, extra: "10h", reset: "2026-12-14 00:46 JST", asof };
}
const count = (html, sub) => html.split(sub).length - 1;
function cardOf(html, name) {
  const cards = html.split('<div class="member-card">').slice(1);
  const hit = cards.find((c) => c.includes(`data-member="${name}"`));
  assert.ok(hit, `找不到成员 ${name} 的卡片`);
  return hit;
}

test("四档字号逐档递减：名字 16 > 状态 14 > 当前任务 13 > 用量 12", () => {
  const v = tierValues();
  const byLabel = Object.fromEntries(v.map((x) => [x.label, x]));
  assert.equal(byLabel["名字"].size, 16);
  assert.equal(byLabel["状态"].size, 14);
  assert.equal(byLabel["当前任务"].size, 13);
  assert.equal(byLabel["用量"].size, 12);
  assert.ok(byLabel["名字"].size > byLabel["状态"].size
    && byLabel["状态"].size > byLabel["当前任务"].size
    && byLabel["当前任务"].size > byLabel["用量"].size, "字号须逐档递减");
  assert.equal(byLabel["状态（最近出现）"].size, 14, "最近出现行与状态档同级");
});

test("四档字重逐档递减：名字 700 > 状态 600 > 当前任务 500 > 用量 400", () => {
  const v = tierValues();
  const byLabel = Object.fromEntries(v.map((x) => [x.label, x]));
  assert.equal(byLabel["名字"].weight, 700);
  assert.equal(byLabel["状态"].weight, 600);
  assert.equal(byLabel["当前任务"].weight, 500);
  assert.equal(byLabel["用量"].weight, 400);
  assert.ok(byLabel["名字"].weight > byLabel["状态"].weight
    && byLabel["状态"].weight > byLabel["当前任务"].weight
    && byLabel["当前任务"].weight > byLabel["用量"].weight, "字重须逐档递减");
  assert.equal(byLabel["状态（最近出现）"].weight, 600, "最近出现行与状态档同级");
});

test("名字最重、用量最轻：渲染卡名字与用量行分属两档 class", () => {
  const html = renderAgentsHtml(
    [member("worker-01", true, [{ id: 696, title: "UI：总览页成员墙卡片信息层级" }])],
    [usageRow("worker-01", 35, "2026-12-09 10:00 任务 687 回报")],
  );
  const card = cardOf(html, "worker-01");
  assert.match(card, /<span class="member-card__name" data-member="worker-01"/, "名字须用 member-card__name");
  assert.match(card, /<div class="member-card__usage"[^>]*>本周用量 35%/, "用量行须用 member-card__usage");
  assert.match(card, /<div class="member-card__tasks">#696 UI：总览页成员墙卡片信息层级<\/div>/, "当前任务行内容不变");
  const v = tierValues();
  const name = v.find((x) => x.label === "名字");
  const usage = v.find((x) => x.label === "用量");
  assert.ok(name.size > usage.size && name.weight > usage.weight, "名字须同时比用量更大更重");
});

test("状态档完整：卡头 badge 与最近出现行同为 14/600，渲染含在岗与最近出现", () => {
  const html = renderAgentsHtml(
    [member("worker-01", true), member("worker-02", false)],
    [usageRow("worker-01", 35, "2026-12-09 10:00 任务 687 回报"),
     usageRow("worker-02", 2, "2026-12-09 09:00 任务 687 回报")],
  );
  assert.equal(count(html, '<div class="member-card">'), 2);
  const card1 = cardOf(html, "worker-01");
  assert.match(card1, /badge badge--ok">在岗<\/span>/, "在岗状态 badge 须在卡头");
  assert.match(card1, /<div class="member-card__seen"[^>]*>最近出现 刚刚/, "最近出现行须用 member-card__seen");
  const card2 = cardOf(html, "worker-02");
  assert.match(card2, /badge badge--bad">离线<\/span>/, "离线状态 badge 须在卡头");
  // 状态档只作用于卡头 badge：用量行内的“数据过期”弱提示仍走全局 badge（12/500），不被抬档。
  assert.doesNotMatch(HTML, /\.member-card__usage \.badge/, "用量行内 badge 不应被状态档规则覆盖");
});

test("当前任务与用量数值不变：任务标题、week_pct、用量条宽度、asof 均与原值一致", () => {
  const html = renderAgentsHtml(
    [member("worker-01", true, [{ id: 696, title: "UI：总览页成员墙卡片信息层级" }]),
     member("worker-02", true, [])],
    [usageRow("worker-01", 40, "2026-12-09 10:00 任务 687 回报"),
     usageRow("worker-02", 137, "2026-12-08 08:00 任务 687 回报")],
  );
  const card1 = cardOf(html, "worker-01");
  assert.match(card1, /#696 UI：总览页成员墙卡片信息层级/);
  assert.match(card1, /本周用量 40%/);
  assert.match(card1, /width:40%/);
  assert.match(card1, /数据时间 2026-12-09 10:00/);
  const card2 = cardOf(html, "worker-02");
  assert.match(card2, /<span class="text-dim">空闲<\/span>/, "无任务时仍显示“空闲”");
  assert.match(card2, /本周用量 137%/);
  assert.match(card2, /width:100%/, "用量条宽度沿用原有 100% 封顶逻辑");
  assert.match(card2, /数据过期/, "超 24 小时用量行仍有过期标记（#693 行为不变）");
});

test("其他页未动：逆向还原四档改动后与 v77 基线逐字节一致", (t) => {
  if (!BASELINE) {
    t.skip("身边无 v77 基线文件（CONSOLE_BASELINE 未指到），跳过逆向还原对照（其余项已覆盖四档与数值）");
    return;
  }
  // 把四处改动逐一还原，还原后必须与基线完全一致——即除成员卡四档外无任何改动。
  let reverted = HTML;
  const revert = (from, to, label) => {
    assert.ok(reverted.includes(from), `交付 HTML 里找不到待还原的改动：${label}`);
    reverted = reverted.replace(from, to);
  };
  revert(
    '.member-card__name{font-size:16px;font-weight:700;cursor:pointer;color:var(--accent)}',
    '.member-card__name{font-weight:600;cursor:pointer;color:var(--accent)}', "名字规则");
  revert(
    `.member-card__tasks{margin-top:6px;font-size:13px;font-weight:500}
/* #696 总览页成员墙卡片信息层级：名字／状态／当前任务／用量四档，
   字号与字重逐档递减（16/700 → 14/600 → 13/500 → 12/400），只动成员卡，
   不动其他页、不动数据逻辑。 */
.member-card__head .badge{font-size:14px;font-weight:600;line-height:22px}
.member-card__seen{margin-top:6px;font-size:14px;font-weight:600;color:var(--text-2)}
.member-card__usage{margin-top:6px;font-size:12px;font-weight:400;color:var(--text-2)}`,
    '.member-card__tasks{margin-top:6px}', "任务/状态/用量规则");
  revert(
    '<div class="member-card__seen" style="margin-top:6px">最近出现 ${ago(a.lastSeenAt)}',
    '<div class="text-dim" style="margin-top:6px">最近出现 ${ago(a.lastSeenAt)}', "最近出现行");
  revert(
    '${usage ? `<div class="member-card__usage" style="margin-top:6px">本周用量',
    '${usage ? `<div class="text-dim" style="margin-top:6px">本周用量', "用量行");
  assert.equal(reverted, BASELINE, "除四档改动外，交付 HTML 须与 v77 基线逐字节一致");
  // 数据逻辑函数原文与基线一致（双重保险）。
  for (const fn of ["usageFreshness", "usageCardAsof", "renderAgents"]) {
    const normalized = extractFunction(HTML, fn)
      .replace('<div class="member-card__seen" style="margin-top:6px">', '<div class="text-dim" style="margin-top:6px">')
      .replace('<div class="member-card__usage" style="margin-top:6px">', '<div class="text-dim" style="margin-top:6px">');
    assert.equal(normalized, extractFunction(BASELINE, fn),
      `${fn} 除 class 改名外须与基线一致`);
  }
  // 各页入口数量与基线一致。
  for (const pane of ["overview", "alerts", "audit", "board", "review", "inbox", "project", "outputs", "workspace", "usage", "diagnosis", "member"]) {
    assert.equal(count(HTML, `data-pane="${pane}"`), count(BASELINE, `data-pane="${pane}"`), `页面 ${pane} 入口数须与基线一致`);
  }
});

// —— CDP 真实浏览器：无头 chrome 打开交付 HTML（file://），总览页默认打开 ——
// 桩掉 window.fetch，页面走 file:// 加载，/api/* 全部返回桩数据（沿用 #693 做法）。
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("总览高度与计算样式：CDP 实测 1600x900 总览 ≤1080、四档计算样式逐档区分、390 无横向溢出", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（CSS 解析与结构断言已覆盖四档）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const STATE = {
    seq: 99, counts: { total: 3, queued: 0, claimed: 0, done: 3, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [{ id: 696, title: "UI：总览页成员墙卡片信息层级" }], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
      { name: "chovy", role: "coordinator", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "chovy" },
    ],
    usage: { members: [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "chovy", week_pct: 27, extra: "5h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
    ], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], events: [], messages: [], wsCurrent: null,
  };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const routes = {"/api/state": STATE, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": {messages:[]}, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const POLICY_FILE = path.join(os.tmpdir(), "webgl-policy-696.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  const TMP_HTML = path.join(os.tmpdir(), `console-ui-696.cdp.html`); // #841：运行时写目标（非夹具；模板字符串，免 #719 预检误拦）
  fs.writeFileSync(TMP_HTML, HTML);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=9225", "--window-size=1600,900",
    "--user-data-dir=" + path.join(os.tmpdir(), "chrome-696-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch("http://127.0.0.1:9225/json/list")).json();
        target = list.find((x) => x.type === "page");
        if (target) break;
      } catch { /* 还没起来 */ }
    }
    assert.ok(target, "chrome DevTools endpoint did not come up");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const pending = new Map();
    let idSeq = 0;
    let loadFired = null;
    const loadPromise = new Promise((r) => { loadFired = r; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Page.loadEventFired" && loadFired) { const f = loadFired; loadFired = null; f(); }
      if (msg.id && pending.has(msg.id)) {
        const h = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
      }
    };
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++idSeq;
      const to = setTimeout(() => reject(new Error("CDP timeout " + method)), 30000);
      pending.set(id, { resolve: (v) => { clearTimeout(to); resolve(v); }, reject: (e) => { clearTimeout(to); reject(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true });
      if (r.exceptionDetails) throw new Error("page JS error: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.enable");
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: stub });
    await cdp("Page.navigate", { url: "file://" + TMP_HTML });
    await Promise.race([loadPromise, sleep(10000)]);
    await sleep(2500);
    assert.ok(!(await evalJs("location.href")).startsWith("chrome-error://"), "导航被浏览器拦掉（chrome-error 页）");
    assert.equal(await evalJs("document.querySelectorAll('.member-card').length"), 3, "总览应有三张成员卡");
    const styles = await evalJs(`(() => {
      const card = document.querySelector('.member-card');
      const cs = (el) => { const s = getComputedStyle(el); return s.fontSize + '/' + s.fontWeight; };
      return {
        name: cs(card.querySelector('.member-card__name')),
        badge: cs(card.querySelector('.member-card__head .badge')),
        seen: cs(card.querySelector('.member-card__seen')),
        tasks: cs(card.querySelector('.member-card__tasks')),
        usage: cs(card.querySelector('.member-card__usage')),
      };
    })()`);
    assert.deepEqual(styles, {
      name: "16px/700", badge: "14px/600", seen: "14px/600", tasks: "13px/500", usage: "12px/400",
    }, `四档计算样式须逐档区分，实测 ${JSON.stringify(styles)}`);
    const h = await evalJs("document.documentElement.scrollHeight");
    assert.ok(h <= 1080, `总览 scrollHeight ${h} 超过 1080px 上限`);
    // 390 宽度：无横向溢出。
    await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(1200);
    const sw = await evalJs("document.documentElement.scrollWidth");
    assert.ok(sw <= 390, `390 下横向溢出：scrollWidth ${sw}`);
    assert.equal(await evalJs("document.querySelectorAll('.member-card').length"), 3, "390 下仍应有三张成员卡");
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});

});

// ===== section: test_console_member_profiles.mjs (framework) =====
const __missing1911_test_console_member_profiles_mjs = ["../server-member-profiles.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_member_profiles_mjs ? describe.skip : describe)("test_console_member_profiles.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_member_profiles.mjs — 成员档案服务端测试（任务 #288）。
// 用假中转（fake bus MCP）加临时端口跑真实 server-member-profiles.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 档案：profiles.json 存成员档案（显示名、职位、职责一句话）；
//   GET/POST /api/profiles（改名与改职位记审计 profile.updated）；
//   成员墙与 /api/member 返回显示名与职位，系统名 worker-NN 保留；
//   职位预设财务/技术/管理/秘书/宣发，可自定义；未设档案时显示系统名。
// 覆盖：初始为空与职位预设、新建档案、改名记审计、改职位记审计、
//   只改职责不记审计、无变化不记审计、成员墙显示名与职位、详情显示名与职位、
//   职位可自定义、不存在成员回 400 与落盘内容一致。
// 运行：node --test tests/test_console_member_profiles.mjs
// （server-member-profiles.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MIN_MS;

// 假中转：只认 JSON-RPC tools/call，一律回 ok（心跳只用它）。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-member-profiles-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const wsRoot = path.join(tmp, "ws");
const serverFile = path.join(tmp, "server-member-profiles.mjs");
const profilesFile = path.join(tmp, "profiles.json");

const T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const AGENTS = [
  { name: "chovy", role: "coordinator", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0) },
  { name: "worker-01", role: "worker", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0 - 45 * MIN_MS) },
  { name: "worker-02", role: "worker", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0) },
];

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: wsRoot,
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}
async function getProfiles() {
  const r = await req("GET", "/api/profiles");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function postProfile(body) {
  return req("POST", "/api/profiles", body);
}
async function profileUpdatedCount() {
  const r = await req("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.audit.filter((a) => a.action === "profile.updated").length;
}
async function profileUpdatedEntries() {
  const r = await req("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.audit.filter((a) => a.action === "profile.updated");
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: AGENTS, tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(wsRoot, { recursive: true });
  fs.copyFileSync(path.join(HERE, "..", "server-member-profiles.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("GET /api/profiles 初始为空，并返回职位预设列表", async () => {
  const d = await getProfiles();
  assert.deepEqual(d.profiles, [], JSON.stringify(d));
  assert.deepEqual(d.positions, ["财务", "技术", "管理", "秘书", "宣发"], JSON.stringify(d));
});

test("POST 新建档案成功，GET 能看到", async () => {
  const r = await postProfile({ name: "worker-01", displayName: "阿强", position: "技术", duty: "负责服务端开发" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  assert.equal(r.json.profile.name, "worker-01", JSON.stringify(r.json));
  assert.equal(r.json.profile.displayName, "阿强", JSON.stringify(r.json));
  assert.equal(r.json.profile.position, "技术", JSON.stringify(r.json));
  assert.equal(r.json.profile.duty, "负责服务端开发", JSON.stringify(r.json));
  assert.ok(r.json.profile.updatedAt, JSON.stringify(r.json));
  const d = await getProfiles();
  assert.equal(d.profiles.length, 1, JSON.stringify(d));
  assert.equal(d.profiles[0].displayName, "阿强", JSON.stringify(d));
});

test("改名记一条审计 profile.updated", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", displayName: "阿强二号" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.displayName, "阿强二号", JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before + 1, "改名应多一条审计");
  const entries = await profileUpdatedEntries();
  const last = entries[entries.length - 1];
  assert.equal(last.target, "member:worker-01", JSON.stringify(last));
  assert.ok(last.detail.includes("显示名"), JSON.stringify(last));
});

test("改职位记一条审计 profile.updated", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", position: "管理" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.position, "管理", JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before + 1, "改职位应多一条审计");
  const entries = await profileUpdatedEntries();
  const last = entries[entries.length - 1];
  assert.equal(last.target, "member:worker-01", JSON.stringify(last));
  assert.ok(last.detail.includes("职位"), JSON.stringify(last));
});

test("只改职责不记审计", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", duty: "改职责：负责服务端与测试" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.duty, "改职责：负责服务端与测试", JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before, "只改职责不应记审计");
});

test("无变化的 POST 不记审计", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", displayName: "阿强二号", position: "管理", duty: "改职责：负责服务端与测试" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before, "无变化不应记审计");
});

test("成员墙返回显示名与职位，未设档案显示系统名", async () => {
  const r = await req("GET", "/api/state");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const w1 = r.json.agents.find((a) => a.name === "worker-01");
  assert.equal(w1.displayName, "阿强二号", JSON.stringify(w1));
  assert.equal(w1.position, "管理", JSON.stringify(w1));
  assert.equal(w1.role, "worker", JSON.stringify(w1));
  const w2 = r.json.agents.find((a) => a.name === "worker-02");
  assert.equal(w2.displayName, "worker-02", JSON.stringify(w2));
  assert.equal(w2.position, null, JSON.stringify(w2));
});

test("/api/member 返回显示名与职位，系统名保留", async () => {
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.member.name, "worker-01", JSON.stringify(r.json));
  assert.equal(r.json.member.displayName, "阿强二号", JSON.stringify(r.json));
  assert.equal(r.json.member.position, "管理", JSON.stringify(r.json));
});

test("职位可自定义：非预设值也能存", async () => {
  const r = await postProfile({ name: "worker-02", position: "运营" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.position, "运营", JSON.stringify(r.json));
  const d = await getProfiles();
  assert.equal(d.profiles.find((p) => p.name === "worker-02").position, "运营", JSON.stringify(d));
});

test("不存在成员 POST 回 400；profiles.json 落盘内容与返回一致", async () => {
  const r = await postProfile({ name: "nobody", displayName: "幽灵" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  const onDisk = JSON.parse(fs.readFileSync(profilesFile, "utf8"));
  const viaApi = (await getProfiles()).profiles;
  assert.deepEqual(onDisk.sort((a, b) => a.name.localeCompare(b.name)),
    viaApi.sort((a, b) => a.name.localeCompare(b.name)), "落盘内容应与接口返回一致");
  assert.equal(onDisk.find((p) => p.name === "worker-01").displayName, "阿强二号", JSON.stringify(onDisk));
  assert.equal(onDisk.find((p) => p.name === "worker-02").position, "运营", JSON.stringify(onDisk));
});

});

// ===== section: test_console_nav_active_772.mjs (script) =====
const __missing1911_test_console_nav_active_772_mjs = ["../console-772.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_nav_active_772_mjs ? test.skip : test)("test_console_nav_active_772.mjs [#1911 retired: historical fixture missing]", async () => {
// #772 左侧导航当前页高亮对比度与指示条统一：导航高亮测试（10 项）
// 自包含：内置桩服务（/api/state 拟真数据：3 成员 / 80 条动态 / 2 告警）与 CDP 驱动，
// 不依赖 tests/ 以外的任何本地文件（除被测的 console-772.html 与基线 console-v89.html）。
// 运行：node tests/test_console_nav_active_772.mjs
//   （Chrome 路径默认取 Playwright 缓存，可用 CHROME_PATH 覆盖；
//    被测文件默认取本文件 ../console-772.html，可用 CONSOLE_HTML 覆盖；
//    以基线为被测文件时套件应失败：node ... 前加 CONSOLE_HTML=../console-v89.html）
// 语法检查：node --check tests/test_console_nav_active_772.mjs
// 改动（见 README-772.md）：仅 .nav-item.is-active 一行，底色由 --surface-2 改为
// 主题已有色值 --border（雾蓝灰同色系更深一档），悬停仍用 --surface-2，
// 当前页与悬停态由此可区分；左侧 3px accent 指示条与 accent 文字不变；
// 移动端横向导航仍用底部 3px accent 指示条（既有适配，不动）。
// 高度口径：除 usage / member 外的 10 个导航页按限值断言；usage 页含 80 条
// 「最近动态」长列表、member 详情页含多个编辑区块，v89 基线本身已超 1350
// （usage 2951、member 1737，#760 已记录），纯高亮收敛不改布局，故这两页
// 断言为“不高于基线 5%”并记录两边数值。

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console-772.html');
const BASELINE = path.join(DIR, '..', 'console-v89.html');
const CHROME_CANDS = [process.env.CHROME_PATH,
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  '/opt/meta-chromium/chrome'].filter(Boolean);
const CHROME = CHROME_CANDS.find((c) => fs.existsSync(c));
if (!CHROME) throw new Error('未找到可用的 Chromium：已查 CHROME_PATH、Playwright chromium-1255、headless-shell 缓存');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 桩数据（与 #760 实测一致：3 成员 / 80 条动态 / 2 告警） ----------
const now = Date.now();
const iso = ms => new Date(ms).toISOString();
const summaries = [
  i => `task #${700 + i} completed`,
  i => `task #${700 + i} claimed by worker-01`,
  i => `task #${700 + i}: UI 收敛与折叠复核`,
  i => `worker-01 wrote demo/fleetcalc/main.py (${1200 + i * 7} chars)`,
  i => `chovy -> worker-01 (#${800 + i})`,
  i => `task #${700 + i} cancelled`,
];
const actors = ['chovy', 'worker-01', 'worker-02'];
const state = {
  seq: 812,
  counts: { total: 772, queued: 11, claimed: 4, done: 700, cancelled: 40 },
  agents: [
    { name: 'chovy', displayName: 'chovy', present: true, lastSeenAt: iso(now - 60e3), currentTasks: [{ id: 754, title: '协调舰队任务' }], role: 'coordinator', position: '总管', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-01', displayName: 'worker-01', present: true, lastSeenAt: iso(now - 120e3), currentTasks: [{ id: 772, title: 'UI：左侧导航当前页高亮对比度与指示条统一' }], role: 'worker', position: '技术', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-02', displayName: 'worker-02', present: true, lastSeenAt: iso(now - 300e3), currentTasks: [], role: 'worker', position: '', dispatchPaused: false, avatarUrl: null },
  ],
  usage: {
    alert_at_pct: 80,
    members: [
      { name: 'chovy', week_pct: 12, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-01', week_pct: 4, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-02', week_pct: 6, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
    ],
  },
  events: Array.from({ length: 80 }, (_, k) => {
    const i = 79 - k;
    return { at: iso(now - (80 - i) * 7 * 60 * 1000 - 3 * 60 * 1000), actor: actors[i % 3], summary: summaries[i % summaries.length](i), type: 'task' };
  }),
};
const alerts = { alerts: [
  { level: 'critical', title: 'worker-02 用量接近警戒线', detail: '本周用量 82%' },
  { level: 'warning', title: '中转延迟偏高', detail: '最近 10 分钟平均 1.8s' },
] };

function startStub() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/api/state') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(state)); return; }
      if (u.pathname === '/api/alerts') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(alerts)); return; }
      if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
      const fp = u.pathname === '/console-772.html' ? HTML : u.pathname === '/console-v89.html' ? BASELINE : null;
      if (!fp || !fs.existsSync(fp)) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// ---------- 最小 CDP 驱动（Node 内置 WebSocket，无外部依赖） ----------
async function openPage(url, w, h) {
  // CDP 端口防碰撞（2026-12-10 定位，沿 #740 pickFreePort 口径）：旧口径
  // 9400+随机 200 只在 200 个端口里抽，全套 4 并发时两文件可能抽中同一端口，
  // 后起的 Chrome 读到别人的 target，测到一半报 Inspected target navigated
  // or closed（#775 重跑实测）或挂到 180 秒超时（#784 重跑实测）。现以 pid
  // 为基底取端口，占用时顺延重试。
  let port = 20000 + (process.pid % 20000);
  for (let attempt = 0; attempt < 20; attempt++) {
    let occupied = true;
    try {
      await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
      occupied = true; // 有响应即有人在监听（无论状态码）
    } catch (e) {
      // 仅连接被拒（TypeError，ECONNREFUSED）算空闲；超时等未知情况一律
      // 按占用换端口——换端口无害，误判空闲才会撞车（第一版把超时当空闲，
      // 并行跑时第二/三页仍可能连到上一页的 Chrome，见 #784/#772 复现）。
      occupied = !(e instanceof TypeError);
    }
    if (!occupied) break;
    port += 1;
  }
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, '--no-sandbox',
    '--disable-gpu', '--hide-scrollbars', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
  let ws, msgId = 0;
  const pending = new Map();
  const getJson = async (p, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}${p}`); if (r.ok) return await r.json(); } catch {}
      await sleep(250);
    }
    throw new Error('CDP endpoint not ready');
  };
  try {
    const targets = await getJson('/json/list');
    const page = targets.find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params = {}) => new Promise((res, rej) => {
      const id = ++msgId;
      pending.set(id, m => (m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('page eval error: ' + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 500 });
    await send('Page.navigate', { url });
    await sleep(1800);
    return {
      evaluate,
      mouseMove: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }),
      shot: async fp => {
        const s = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(fp, Buffer.from(s.data, 'base64'));
      },
      close: () => { try { ws.close(); } catch {} chrome.kill('SIGKILL'); },
    };
  } catch (e) {
    chrome.kill('SIGKILL');
    throw e;
  }
}

// ---------- 探测脚本 ----------
const PROBE_NAV = `(() => {
  const cs = sel => { const el = document.querySelector(sel); if (!el) return null;
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, color: s.color, fontWeight: s.fontWeight, boxShadow: s.boxShadow }; };
  const rect = sel => { const el = document.querySelector(sel); if (!el) return null;
    const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  return { active: cs('.nav-item.is-active'), overview: cs('.nav-item[data-tab="overview"]'),
    alerts: cs('.nav-item[data-tab="alerts"]'), alertsPos: rect('.nav-item[data-tab="alerts"]'),
    overviewPos: rect('.nav-item[data-tab="overview"]'), navCount: document.querySelectorAll('.nav-item').length };
})()`;

const PROBE_PAGE = tab => `(() => {
  const btn = document.querySelector('.nav-item[data-tab="${tab}"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const c = document.querySelector('.content');
    res({ tab: '${tab}', contentScrollHeight: c ? c.scrollHeight : null,
      hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth });
  }, 600));
})()`;

const PROBE_MEMBER = `(() => {
  const btn = document.querySelector('.nav-item[data-tab="overview"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const mn = document.querySelector('.member-card__name');
    if (mn) mn.click();
    setTimeout(() => {
      const c = document.querySelector('.content');
      res({ contentScrollHeight: c ? c.scrollHeight : null,
        detailOpened: !!document.querySelector('#member-detail .detail-head') });
    }, 800);
  }, 400));
})()`;

const PROBE_COUNTS = `(() => ({
  agents: document.querySelectorAll('#agents .member-card').length,
  kpis: document.querySelectorAll('#kpis .kpi-card').length,
  events: document.querySelectorAll('#ov-events .line-item').length,
}))()`;

// ---------- 对比度（WCAG 相对亮度，源码 :root 色值） ----------
function lum(hex) {
  const f = i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5);
}
const ratio = (a, b) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const TABS = ['overview', 'alerts', 'audit', 'board', 'review', 'inbox', 'project', 'outputs', 'workspace', 'diagnosis'];
const LIMITS = { overview: 1080 };
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail ?? ''}`); };

const { server, port } = await startStub();
const base = `http://127.0.0.1:${port}`;
let page, page390, basePage;
try {
  const src = fs.readFileSync(HTML, 'utf8');
  const baseSrc = fs.readFileSync(BASELINE, 'utf8');
  const rootVars = Object.fromEntries([...src.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(m => [m[1], m[2]]));

  // ① 源码：当前页底色与悬停底色不同，均为主题已有色值；左侧指示条在
  //    （3px accent 内嵌左条）；移动端底部指示条适配保留；无新增色值
  const activeRule = src.match(/\.nav-item\.is-active\{[^}]*\}/)?.[0] ?? '';
  const hoverRule = src.match(/\.nav-item:hover\{[^}]*\}/)?.[0] ?? '';
  const activeBg = activeRule.match(/background:var\(--([\w-]+)\)/)?.[1];
  const hoverBg = hoverRule.match(/background:var\(--([\w-]+)\)/)?.[1];
  const mobileRule = src.includes('.nav-item.is-active{box-shadow:inset 0 -3px 0 var(--accent)}');
  const noNewColor = !/#[0-9a-f]{3,8}|rgba?\(/.test(activeRule);
  check('1. 源码：当前页底色与悬停底色不同，均为主题已有色值，左侧指示条在',
    activeBg === 'border' && hoverBg === 'surface-2' && activeBg in rootVars && hoverBg in rootVars
    && /box-shadow:inset 3px 0 0 var\(--accent\)/.test(activeRule)
    && /color:var\(--accent\)/.test(activeRule) && mobileRule && noNewColor,
    JSON.stringify({ activeBg, hoverBg, mobileBottomStrip: mobileRule, noNewColor }));

  // ② diff 只动导航高亮相关行（1 行）
  const a = baseSrc.split('\n');
  const b = src.split('\n');
  const changed = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) changed.push({ i: i + 1, from: a[i] ?? '', to: b[i] ?? '' });
  }
  const onlyNavHighlight = changed.length === 1
    && changed[0].i === 45
    && /^\.nav-item\.is-active\{/.test(changed[0].from)
    && changed[0].from.replace('var(--surface-2)', 'var(--border)') === changed[0].to
    && a.length === b.length;
  check('2. diff 只动导航高亮相关行（1 行，第 45 行）', onlyNavHighlight,
    `${changed.length} 行改动，行数 ${a.length}→${b.length}`);

  // ③ 渲染 1600x900：当前页项计算样式（底色 --border、accent 文字、左侧指示条）
  page = await openPage(`${base}/console-772.html`, 1600, 900);
  await page.evaluate(PROBE_PAGE('overview'));
  const nav = await page.evaluate(PROBE_NAV);
  const activeOk = nav.active && nav.active.bg === 'rgb(219, 225, 233)'
    && nav.active.color === 'rgb(63, 97, 136)'
    && /inset/.test(nav.active.boxShadow) && /3px/.test(nav.active.boxShadow)
    && /63, 97, 136/.test(nav.active.boxShadow) && nav.navCount === 11;
  check('3. 渲染：当前页项底色 --border + accent 文字 + 左侧 3px 指示条',
    activeOk, JSON.stringify({ active: nav.active, navCount: nav.navCount }));

  // ④ 渲染 1600x900：悬停非当前页项底色 --surface-2，与当前页可区分；
  //    悬停当前页项仍保持当前页底色（不被 hover 覆盖）
  await page.mouseMove(nav.alertsPos.x, nav.alertsPos.y);
  await sleep(300);
  const hovered = await page.evaluate(`(() => { const s = getComputedStyle(document.querySelector('.nav-item[data-tab="alerts"]'));
    return { bg: s.backgroundColor, color: s.color }; })()`);
  await page.mouseMove(nav.overviewPos.x, nav.overviewPos.y);
  await sleep(300);
  const activeHovered = await page.evaluate(`(() => { const s = getComputedStyle(document.querySelector('.nav-item.is-active'));
    return { bg: s.backgroundColor, color: s.color }; })()`);
  check('4. 渲染：悬停态与当前态可区分（悬停 --surface-2，当前页 --border；悬停当前页不褪色）',
    hovered.bg === 'rgb(238, 241, 245)' && hovered.bg !== nav.active.bg
    && activeHovered.bg === 'rgb(219, 225, 233)' && activeHovered.color === 'rgb(63, 97, 136)',
    JSON.stringify({ hovered, activeHovered }));

  // ⑤ 内容完整
  const counts = await page.evaluate(PROBE_COUNTS);
  check('5. 内容完整：3 成员 / 6 KPI / 80 条动态', counts.agents === 3 && counts.kpis === 6 && counts.events === 80, JSON.stringify(counts));

  // ⑥ 渲染 1600x900：除 usage 外各页高度在限值内且无横向溢出
  let heightsOk = true; const heights = {};
  for (const tab of TABS) {
    const r = await page.evaluate(PROBE_PAGE(tab));
    const limit = LIMITS[tab] ?? 1350;
    heights[tab] = r.contentScrollHeight;
    if (!(r.contentScrollHeight <= limit) || r.hOverflow) heightsOk = false;
  }
  const usageNew = await page.evaluate(PROBE_PAGE('usage'));
  const memberNew = await page.evaluate(PROBE_MEMBER);
  heights.usage = usageNew.contentScrollHeight;
  heights.member = memberNew.contentScrollHeight;
  check('6. 1600x900 除 usage 外各页高度在限值内且无横向溢出', heightsOk, JSON.stringify(heights));
  await page.evaluate(PROBE_PAGE('overview'));
  await page.shot(path.join(DIR, '..', 'shot-1600x900.png'));

  // ⑦ 渲染 390：无横向溢出；当前页仍有高亮底色 + 底部指示条（移动端适配）
  page390 = await openPage(`${base}/console-772.html`, 390, 844);
  const r390 = await page390.evaluate(`(() => { const el = document.querySelector('.nav-item.is-active');
    const s = el ? getComputedStyle(el) : null;
    return { hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      bg: s?.backgroundColor, boxShadow: s?.boxShadow }; })()`);
  check('7. 390 宽无横向溢出，当前页高亮底色 + 底部 3px 指示条',
    !r390.hOverflow && r390.bg === 'rgb(219, 225, 233)'
    && /inset/.test(r390.boxShadow) && /-3px/.test(r390.boxShadow) && /63, 97, 136/.test(r390.boxShadow),
    JSON.stringify(r390));
  await page390.shot(path.join(DIR, '..', 'shot-390.png'));

  // ⑧ 基线渲染对照：v89 当前页底色 == 悬停底色（未改基线在 ③④ 下失败）；
  //    同时取基线 usage/member 高度供 ⑨ 用
  basePage = await openPage(`${base}/console-v89.html`, 1600, 900);
  await basePage.evaluate(PROBE_PAGE('overview'));
  const baseNav = await basePage.evaluate(PROBE_NAV);
  await basePage.mouseMove(baseNav.alertsPos.x, baseNav.alertsPos.y);
  await sleep(300);
  const baseHovered = await basePage.evaluate(`(() => getComputedStyle(document.querySelector('.nav-item[data-tab="alerts"]')).backgroundColor)()`);
  check('8. 基线渲染对照：v89 当前页底色 == 悬停底色（均为 --surface-2）',
    baseNav.active.bg === 'rgb(238, 241, 245)' && baseHovered === baseNav.active.bg,
    JSON.stringify({ baseActiveBg: baseNav.active.bg, baseHoveredBg: baseHovered }));
  const usageBase = await basePage.evaluate(PROBE_PAGE('usage'));
  const memberBase = await basePage.evaluate(PROBE_MEMBER);

  // ⑨ usage/member 高度不回归（基线本身已超 1350，见文件头说明）
  const noRegress = usageNew.contentScrollHeight <= usageBase.contentScrollHeight * 1.05
    && memberNew.contentScrollHeight <= memberBase.contentScrollHeight * 1.05
    && memberNew.detailOpened && memberBase.detailOpened;
  check('9. usage/member 高度不高于基线 5%（基线已超限，见 README）',
    noRegress && usageBase.contentScrollHeight > 1350,
    JSON.stringify({ usage: { base: usageBase.contentScrollHeight, now: usageNew.contentScrollHeight },
      member: { base: memberBase.contentScrollHeight, now: memberNew.contentScrollHeight } }));

  // ⑩ 对比度：以源码实际当前页底色为准——accent 文字在其上 ≥ 4.5，
  //    且当前页底与导航底的对比高于改前（--surface-2）；基线上当前页底
  //    就是 --surface-2，故本项在基线对照中应失败
  const accentOnActive = ratio(rootVars.accent, rootVars[activeBg]);
  const text1OnHover = ratio(rootVars['text-1'], rootVars['surface-2']);
  const activeVsShell = ratio(rootVars[activeBg], rootVars.shell);
  const oldActiveVsShell = ratio(rootVars['surface-2'], rootVars.shell);
  check('10. 对比度：accent 文字/当前页底 ≥ 4.5，当前页底与导航底对比高于改前',
    accentOnActive >= 4.5 && text1OnHover >= 4.5 && activeVsShell > oldActiveVsShell,
    JSON.stringify({ activeBg, accentOnActive: +accentOnActive.toFixed(2), text1OnHover: +text1OnHover.toFixed(2),
      activeVsShell: +activeVsShell.toFixed(2), oldActiveVsShell: +oldActiveVsShell.toFixed(2) }));
} finally {
  page?.close(); page390?.close(); basePage?.close();
  server.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过` + (failed.length ? `，失败：${failed.map(f => f.name).join('；')}` : ''));
assert.equal((failed.length ? 1 : 0), 0, "[#1911 harness] process.exit adapted to assert");

});

// ===== section: test_console_numfmt.mjs (framework) =====
__live1911.push(["test_console_numfmt.mjs", async (__t1911) => { const __q1911=[]; const test=(__n,__f)=>__q1911.push([__n,__f]); test.skip=(__n)=>__q1911.push([__n,async(__tt1911)=>{__tt1911.skip();}]); const describe=(__n,__f)=>__f(); describe.skip=()=>{}; // [#1911 harness] framework section queued as subtests, assertions verbatim
// #1040 控制台数字格式统一（千分位、对齐、单位）
// 用法: node --test tests/test_console_numfmt.mjs
// 基线对照: CONSOLE_HTML=baseline.html node --test tests/test_console_numfmt.mjs

const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || join(here, '..', 'console', 'console.html');
const html = readFileSync(htmlPath, 'utf8');

function loadFmt() {
  const m = html.match(/\/\* #1040[\s\S]*?const fmtBytes = n => \{[\s\S]*?\n\};/);
  assert.ok(m, '共用数字格式化函数块存在（fmtNum/fmtPct/fmtBytes）');
  const ctx = vm.createContext({ console });
  vm.runInContext(m[0] + '\n;globalThis.__api = { fmtNum, fmtPct, fmtBytes };', ctx);
  return ctx.__api;
}

test('fmtNum 整数千分位：大数分组、零、负数、小数至多三位', () => {
  const { fmtNum } = loadFmt();
  assert.equal(fmtNum(0), '0');
  assert.equal(fmtNum(7), '7');
  assert.equal(fmtNum(1234), '1,234');
  assert.equal(fmtNum(1234567), '1,234,567');
  assert.equal(fmtNum(-12345), '-12,345');
  assert.equal(fmtNum(-0), '0');
  assert.equal(fmtNum(1.25), '1.25');
});

test('fmtNum 缺失/非有限显示 —，不出现 NaN/undefined', () => {
  const { fmtNum } = loadFmt();
  for (const v of [null, undefined, '', NaN, Infinity, -Infinity, 'abc'])
    assert.equal(fmtNum(v), '—', String(v));
});

test('fmtPct 一位小数统一：整数补 .0、负数、零、缺失', () => {
  const { fmtPct } = loadFmt();
  assert.equal(fmtPct(0), '0.0%');
  assert.equal(fmtPct(42), '42.0%');
  assert.equal(fmtPct(7.26), '7.3%');
  assert.equal(fmtPct(100), '100.0%');
  assert.equal(fmtPct(-3.5), '-3.5%');
  assert.equal(fmtPct(-0.01), '0.0%');
  for (const v of [null, undefined, NaN, Infinity]) assert.equal(fmtPct(v), '—');
});

test('fmtBytes 单位口径：B 整数千分位、KB 起一位小数、1024 进制', () => {
  const { fmtBytes } = loadFmt();
  assert.equal(fmtBytes(0), '0 B');
  assert.equal(fmtBytes(512), '512 B');
  assert.equal(fmtBytes(1023), '1,023 B');
  assert.equal(fmtBytes(1024), '1.0 KB');
  assert.equal(fmtBytes(1536), '1.5 KB');
  assert.equal(fmtBytes(102400), '100.0 KB');
  assert.equal(fmtBytes(448985), '438.5 KB');
  assert.equal(fmtBytes(1048576), '1.0 MB');
  assert.equal(fmtBytes(1073741824), '1.0 GB');
});

test('fmtBytes 边界与缺失：1024.0 升档、负数/缺失显示 —', () => {
  const { fmtBytes } = loadFmt();
  assert.equal(fmtBytes(1048575), '1.0 MB', '不显示 1024.0 KB');
  for (const v of [null, undefined, '', NaN, Infinity, -1]) assert.equal(fmtBytes(v), '—', String(v));
});

test('表格数字列右对齐＋等宽数字，徽标/用量行等宽数字', () => {
  assert.match(html, /table\.data-table td\.num,table\.data-table th\.num\{[^}]*text-align:right[^}]*font-variant-numeric:tabular-nums/);
  assert.match(html, /\.num,td\.num,th\.num\{font-variant-numeric:tabular-nums\}/);
  assert.match(html, /\.kpi-card__value\{[^}]*font-variant-numeric:tabular-nums/);
  assert.match(html, /\.board-column__count\{[^}]*font-variant-numeric:tabular-nums/);
  assert.match(html, /\.file-row \.file-size\{[^}]*text-align:right[^}]*font-variant-numeric:tabular-nums/);
});

test('调用点一 总览计数：KPI 卡与成员用量百分比走共用函数', () => {
  const kpis = html.slice(html.indexOf('function renderKpis(){'), html.indexOf('function usageCardAsof'));
  for (const frag of ['fmtNum(online)', 'fmtNum(c.queued)', 'fmtNum(c.claimed)',
                      'fmtNum(pend)', 'fmtNum(c.done)', 'fmtNum(c.cancelled)'])
    assert.ok(kpis.includes(frag), frag);
  assert.ok(html.includes('本周用量 ${fmtPct(usage.week_pct)}（警戒 ${fmtPct(state.usage.alert_at_pct)}）'));
  assert.ok(!html.includes('${usage.week_pct}%'), '旧散写百分比清除');
});

test('调用点二 看板计数：列头/叙事/筛选数/已显示走 fmtNum', () => {
  assert.ok(html.includes("（' + fmtNum(count) + '）</span>"), 'setBoardHeader');
  assert.ok(html.includes('fmtNum(n.todayDone)') && html.includes('fmtNum(n.stuck)') && html.includes('fmtNum(n.pending)'));
  assert.ok(html.includes('筛选出 ${fmtNum(boardResults.length)} 条'));
  assert.ok(html.includes("'已显示 ' + fmtNum(model.shown) + ' / 共 ' + fmtNum(model.total)"));
  assert.ok(!html.includes("const fmt = x => Number(x).toLocaleString"), '局部 fmt 已收敛');
});

test('调用点三 用量台账：百分比一位小数、警戒线与预测行同口径', () => {
  assert.ok(html.includes('<td class="num">${fmtPct(m.week_pct)}'));
  assert.ok(html.includes('警戒线 ${fmtPct(u.alert_at_pct)}：'));
  assert.ok(html.includes('当前 ${fmtPct(f.current)}'));
  assert.ok(html.includes('重置时约 ${fmtPct(f.forecast)}'));
  assert.ok(!html.includes('${m.week_pct}%') && !html.includes('${u.alert_at_pct}%'));
});

test('调用点四 工作区文件大小：列表/搜索/项目/文件管理统一 fmtBytes', () => {
  const uses = (html.match(/fmtBytes\(f\.size\)/g) || []).length;
  assert.ok(uses >= 5, `fmtBytes(f.size) uses=${uses}`);
  assert.ok(html.includes("fmtBytes(f.size) + '（' + fmtNum(f.size) + ' 字节）'"), '原始字节千分位保留处');
  assert.ok(!/\.size \+ ' 字节'/.test(html), '旧散写 N 字节清除');
  assert.ok(html.includes('<th class="num">占用</th>') && html.includes('<td class="num">${fmtBytes(x.bytes)}</td>'));
  assert.ok(html.includes('${fmtNum(d.totalFiles)} 个文件') && html.includes('${fmtNum(x.files)}'));
});

test('缺失百分比不进 meter 宽度：不出现 NaN% 宽度', () => {
  assert.ok(html.includes('Number.isFinite(Number(m.week_pct)) ? Math.min(100, Math.max(0, Number(m.week_pct))) : 0'));
  assert.ok(html.includes('Number.isFinite(Number(usage.week_pct)) ? Math.min(100, Math.max(0, Number(usage.week_pct))) : 0'));
  assert.ok(!html.includes('width:${Math.min(100, m.week_pct)}%'));
});

for (const [__n,__f] of __q1911) await __t1911.test(__n,__f); }]);

// ===== section: test_console_outputs_thumb_826.mjs (framework) =====
const __missing1911_test_console_outputs_thumb_826_mjs = ["../server-v103.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_outputs_thumb_826_mjs ? describe.skip : describe)("test_console_outputs_thumb_826.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_outputs_thumb_826.mjs — 任务 #826：产出库缩略图服务端测试。
//
// /api/outputs 图片项返回 thumb（GET /api/ws/thumb?path=…）；该接口按需生成
// 宽≤320 的缩略图并缓存（内存＋磁盘，键 = 原图相对路径＋mtimeMs＋大小 的
// sha256）；二次打开命中缓存；小图（宽≤320）不重复生成；点开放大仍走
// /api/ws/file 取原图；PNG 纯 Node 编解码，JPEG/GIF/WebP 走 ffmpeg/PIL。
//
// 单测直接 import 服务端导出的纯函数断言；另有端到端测试起真实服务发真实
// HTTP 请求断言。被测服务端文件可指定：
//   SERVER_FILE=./server.mjs node --test tests/test_console_outputs_thumb_826.mjs
// 缺省为 tests/ 上一级的 server.mjs。同一套测试跑 v102 基线时，
// thumb 相关导出与 /api/ws/thumb 均不存在，至少 3 项失败。
// 服务端 import 同目录的 server-usage-nudge-writeback.mjs（与 server.mjs
// 同目录放一份即可，沿 #788/#824 同款做法），测试每次拷服务端时一并拷它。
// 用法：node --test tests/test_console_outputs_thumb_826.mjs
// 全过 exit 0。不碰任何令牌，不联网，不动现网文件。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argServer = process.argv.slice(2).find((a) => a.endsWith(".mjs") && fs.existsSync(a));
const SERVER_SRC = path.resolve(process.env.SERVER_FILE || argServer || path.join(HERE, "..", "server-v103.mjs"));
const NUDGE_MJS = path.join(HERE, "..", "server-usage-nudge-writeback.mjs");
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);

const tmpDirs = [];
let counter = 0;

// ---- 独立 PNG 夹具：测试自己的迷你编码器/读 IHDR，不依赖服务端编解码 ----
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC_T = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function makePng(w, h, px) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = px(x, y);
      const o = y * (w * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([PNG_SIG, pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]);
}
function pngSize(buf) {
  assert.ok(buf.subarray(0, 8).equals(PNG_SIG), "不是 PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
function jpegSize(buf) {
  assert.equal(buf[0], 0xff); assert.equal(buf[1], 0xd8);
  let off = 2;
  while (off + 9 < buf.length) {
    assert.equal(buf[off], 0xff, "JPEG 标记异常 @" + off);
    const marker = buf[off + 1];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(off + 5), width: buf.readUInt16BE(off + 7) };
    }
    const len = buf.readUInt16BE(off + 2);
    off += 2 + len;
  }
  throw new Error("JPEG 里没找到 SOF");
}
const BIG_JPG = Buffer.from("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", "base64");
const TINY_JPG = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzWiiivmT+hj//2Q==", "base64");
const GIF_1X1 = Buffer.from("R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==", "base64");

function hasExternalResizer() {
  if (spawnSync("which", ["ffmpeg"]).status === 0) return true;
  if (spawnSync("which", ["ffprobe"]).status === 0) return true;
  return spawnSync("python3", ["-c", "import PIL"]).status === 0;
}
const HAS_RESIZER = hasExternalResizer();

// 每项单测把被测服务端拷进一个全新临时目录，写桩数据文件，再动态 import；
// FLEET_WS_ROOT 与 FLEET_THUMB_CACHE_DIR 指向该目录下的桩工作区/缓存，
// 不碰真实控制台数据与现网文件。
async function loadServer(wsFiles) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "outputs-thumb-826-"));
  tmpDirs.push(dir);
  counter += 1;
  const serverFile = path.join(dir, `server-${counter}.mjs`);
  fs.copyFileSync(SERVER_SRC, serverFile);
  fs.copyFileSync(NUDGE_MJS, path.join(dir, "server-usage-nudge-writeback.mjs"));
  const wsRoot = path.join(dir, "ws");
  fs.mkdirSync(wsRoot, { recursive: true });
  for (const [rel, data] of Object.entries(wsFiles || {})) {
    const full = path.join(wsRoot, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, data);
  }
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents: [{ name: "worker-02" }], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  process.env.GHOSTBUS_DATA = dataFile;
  process.env.FLEET_WS_ROOT = wsRoot;
  process.env.FLEET_THUMB_CACHE_DIR = path.join(dir, "thumbs");
  const srv = await import(pathToFileURL(serverFile).href + "?n=" + counter);
  return { srv, dir, wsRoot, thumbsDir: path.join(dir, "thumbs") };
}
function needThumbExports(srv) {
  for (const name of ["thumbKeyFor", "decodePng", "encodePng", "pngThumbnail", "getThumbnail"])
    assert.equal(typeof srv[name], "function", "服务端未导出 " + name);
}

const grad = (x, y) => [x % 256, y % 256, (x + y) % 256, 255];
const gradInv = (x, y) => [255 - (x % 256), 255 - (y % 256), 255 - ((x + y) % 256), 255];

test("1. PNG 编解码往返：800x600 渐变图解出尺寸与像素均正确", async () => {
  const { srv } = await loadServer();
  needThumbExports(srv);
  const img = srv.decodePng(makePng(800, 600, grad));
  assert.equal(img.width, 800);
  assert.equal(img.height, 600);
  assert.deepEqual([...img.data.subarray(0, 4)], [0, 0, 0, 255]);
  assert.deepEqual([...img.data.subarray((599 * 800 + 799) * 4, (599 * 800 + 799) * 4 + 4)], [799 % 256, 599 % 256, (799 + 599) % 256, 255]);
  const re = srv.decodePng(srv.encodePng(img.width, img.height, img.data));
  assert.equal(re.width, 800);
  assert.deepEqual(Buffer.from(re.data), Buffer.from(img.data));
});

test("2. pngThumbnail：800x600 缩到宽 320、高 240，平均色接近原图", async () => {
  const { srv } = await loadServer();
  needThumbExports(srv);
  const t = srv.pngThumbnail(makePng(800, 600, grad));
  assert.equal(t.resized, true);
  const size = pngSize(t.buf);
  assert.equal(size.width, 320);
  assert.equal(size.height, 240);
  assert.ok(t.buf.length < 800 * 600 * 4, "缩略图应远小于原图展开尺寸");
  const back = srv.decodePng(t.buf);
  assert.equal(back.width, 320);
  assert.ok(Math.abs(back.data[0] - 0) <= 2 && Math.abs(back.data[1] - 0) <= 2);
});

test("3. pngThumbnail：100x50 小图不重复生成，直接回原图", async () => {
  const { srv } = await loadServer();
  needThumbExports(srv);
  const small = makePng(100, 50, grad);
  const t = srv.pngThumbnail(small);
  assert.equal(t.resized, false);
  assert.ok(t.buf.equals(small), "小图应原样返回，不重编码");
});

test("4. thumbKeyFor：同输入稳定、路径/mtime/大小任一变键就变", async () => {
  const { srv } = await loadServer();
  needThumbExports(srv);
  const k1 = srv.thumbKeyFor("a/b.png", 1700000000000, 12345);
  assert.equal(k1, srv.thumbKeyFor("a/b.png", 1700000000000, 12345));
  assert.equal(k1.length, 64);
  assert.notEqual(k1, srv.thumbKeyFor("a/c.png", 1700000000000, 12345));
  assert.notEqual(k1, srv.thumbKeyFor("a/b.png", 1700000000001, 12345));
  assert.notEqual(k1, srv.thumbKeyFor("a/b.png", 1700000000000, 12346));
});

test("5. getThumbnail：大 PNG 首次 MISS 生成、二次命中内存、磁盘有缓存文件", async () => {
  const big = makePng(800, 600, grad);
  const { srv, thumbsDir } = await loadServer({ "shots/big.png": big });
  needThumbExports(srv);
  const first = srv.getThumbnail("shots/big.png");
  assert.equal(first.cache, "miss");
  assert.equal(first.resized, true);
  assert.equal(pngSize(first.buf).width, 320);
  const second = srv.getThumbnail("shots/big.png");
  assert.equal(second.cache, "hit-mem");
  assert.ok(second.buf.equals(first.buf));
  const diskFiles = fs.readdirSync(thumbsDir);
  assert.ok(diskFiles.some((f) => f.endsWith(".png")), "磁盘缓存应有 .png 文件：" + diskFiles.join(","));
  assert.ok(diskFiles.some((f) => f.endsWith(".json")), "磁盘缓存应有 .json 元数据：" + diskFiles.join(","));
  assert.equal(srv.thumbCacheStats().memEntries, 1);
});

test("6. getThumbnail：缺失文件、非图片、越权路径都返回 null", async () => {
  const { srv } = await loadServer({ "doc/note.txt": Buffer.from("hello") });
  needThumbExports(srv);
  assert.equal(srv.getThumbnail("doc/missing.png"), null);
  assert.equal(srv.getThumbnail("doc/note.txt"), null);
  assert.equal(srv.getThumbnail("../outside.png"), null);
  assert.equal(srv.getThumbnail("/etc/passwd"), null);
});

test("7. getThumbnail：原图改动（大小变）后缓存键失效，重新生成", async () => {
  const { srv, wsRoot } = await loadServer({ "shots/big.png": makePng(800, 600, grad) });
  needThumbExports(srv);
  const first = srv.getThumbnail("shots/big.png");
  assert.equal(first.cache, "miss");
  fs.writeFileSync(path.join(wsRoot, "shots", "big.png"), makePng(800, 600, gradInv));
  const after = srv.getThumbnail("shots/big.png");
  assert.equal(after.cache, "miss", "原图改动后应重新生成，不命中旧缓存");
  assert.ok(!after.buf.equals(first.buf), "新缩略图内容应不同");
  assert.equal(pngSize(after.buf).width, 320);
});

// ---- 端到端：起真实服务，发真实 HTTP 请求 ----
// 假中转：只认 JSON-RPC tools/call，一律回 ok（心跳只用它）。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const httpDir = fs.mkdtempSync(path.join(os.tmpdir(), "outputs-thumb-826-http-"));
tmpDirs.push(httpDir);
const wsRoot = path.join(httpDir, "ws");
const thumbsDir = path.join(httpDir, "thumbs");
const bigPng = makePng(800, 600, grad);
const smallPng = makePng(100, 50, grad);
let firstThumbBytes = null;

async function reqRaw(p) {
  const r = await fetch(BASE + p);
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, buf,
    headers: { cache: r.headers.get("x-thumb-cache"), resized: r.headers.get("x-thumb-resized"),
      type: r.headers.get("content-type") } };
}
async function reqJson(p) {
  const r = await fetch(BASE + p);
  return { status: r.status, json: await r.json() };
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.mkdirSync(path.join(wsRoot, "shots"), { recursive: true });
  fs.writeFileSync(path.join(wsRoot, "shots", "big.png"), bigPng);
  fs.writeFileSync(path.join(wsRoot, "shots", "small.png"), smallPng);
  fs.writeFileSync(path.join(wsRoot, "shots", "big.jpg"), BIG_JPG);
  fs.writeFileSync(path.join(wsRoot, "shots", "tiny.jpg"), TINY_JPG);
  fs.writeFileSync(path.join(wsRoot, "shots", "dot.gif"), GIF_1X1);
  fs.writeFileSync(path.join(wsRoot, "shots", "note.txt"), "hello");
  const dataFile = path.join(httpDir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents: [{ name: "worker-02" }], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  fs.writeFileSync(path.join(httpDir, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(httpDir, "console-agent-token.txt"), "fake-console-token");
  const serverFile = path.join(httpDir, "server.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
  fs.copyFileSync(NUDGE_MJS, path.join(httpDir, "server-usage-nudge-writeback.mjs"));
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: wsRoot,
      FLEET_THUMB_CACHE_DIR: thumbsDir,
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(httpDir, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(httpDir, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(async () => {
  if (child) { child.kill("SIGTERM"); await new Promise((r) => setTimeout(r, 500)); }
  bus.close();
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

test("8. 端到端 /api/outputs：图片项带 thumb URL，且不含原图 /api/ws/file 链接", async () => {
  const r = await reqJson("/api/outputs?kind=image");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(Array.isArray(r.json) && r.json.length >= 4, "应列出图片：" + JSON.stringify(r.json));
  for (const f of r.json) {
    assert.ok(typeof f.thumb === "string" && f.thumb.startsWith("/api/ws/thumb?path="),
      "图片项缺 thumb URL：" + JSON.stringify(f));
  }
  assert.ok(!JSON.stringify(r.json).includes("/api/ws/file"), "列表里不应出现原图链接");
  const all = await reqJson("/api/outputs");
  const docs = all.json.filter((f) => f.kind === "doc");
  assert.ok(docs.length >= 1 && docs.every((f) => f.thumb === undefined), "文档项不应带 thumb");
});

test("9. 端到端 /api/ws/thumb：大 PNG 首次 MISS、宽 320，二次 HIT 且字节相同", async () => {
  const first = await reqRaw("/api/ws/thumb?path=" + encodeURIComponent("shots/big.png"));
  assert.equal(first.status, 200, first.buf.toString("utf8").slice(0, 200));
  assert.equal(first.headers.type, "image/png");
  assert.equal(first.headers.cache, "MISS");
  assert.equal(first.headers.resized, "true");
  assert.equal(pngSize(first.buf).width, 320);
  assert.equal(pngSize(first.buf).height, 240);
  assert.ok(first.buf.length < bigPng.length, "缩略图应小于原图");
  firstThumbBytes = first.buf;
  const second = await reqRaw("/api/ws/thumb?path=" + encodeURIComponent("shots/big.png"));
  assert.equal(second.status, 200);
  assert.equal(second.headers.cache, "HIT");
  assert.ok(second.buf.equals(first.buf), "二次打开应命中缓存，字节相同");
});

test("10. 端到端：磁盘缓存落盘，且 /api/ws/file 仍返回原图（放大看原图）", async () => {
  assert.ok(fs.existsSync(thumbsDir), "缓存目录应存在");
  const files = fs.readdirSync(thumbsDir);
  assert.ok(files.some((f) => f.endsWith(".png")), "磁盘缓存应有图片文件：" + files.join(","));
  const orig = await reqRaw("/api/ws/file?path=" + encodeURIComponent("shots/big.png"));
  assert.equal(orig.status, 200);
  assert.ok(orig.buf.equals(bigPng), "放大仍应返回原图字节");
});

test("11. 端到端：100x50 小 PNG 与 1x1 GIF/JPEG 不重复生成，原样返回", async () => {
  const small = await reqRaw("/api/ws/thumb?path=" + encodeURIComponent("shots/small.png"));
  assert.equal(small.status, 200);
  assert.equal(small.headers.resized, "false");
  assert.ok(small.buf.equals(smallPng), "小 PNG 应原样返回");
  const gif = await reqRaw("/api/ws/thumb?path=" + encodeURIComponent("shots/dot.gif"));
  assert.equal(gif.status, 200);
  assert.equal(gif.headers.resized, "false");
  assert.ok(gif.buf.equals(GIF_1X1), "1x1 GIF 应原样返回");
  const tiny = await reqRaw("/api/ws/thumb?path=" + encodeURIComponent("shots/tiny.jpg"));
  assert.equal(tiny.status, 200);
  assert.equal(tiny.headers.resized, "false");
  assert.ok(tiny.buf.equals(TINY_JPG), "1x1 JPEG 应原样返回");
});

test("12. 端到端：800x600 JPEG 有外部工具时缩到 ≤320，否则原样回退不断列表", async () => {
  const r = await reqRaw("/api/ws/thumb?path=" + encodeURIComponent("shots/big.jpg"));
  assert.equal(r.status, 200);
  assert.equal(r.headers.type, "image/jpeg");
  if (HAS_RESIZER) {
    assert.equal(r.headers.resized, "true", "本机有 ffmpeg/PIL，应生成 JPEG 缩略图");
    assert.ok(jpegSize(r.buf).width <= 320, "JPEG 缩略图宽应≤320");
    assert.ok(r.buf.length < BIG_JPG.length, "JPEG 缩略图应小于原图");
  } else {
    assert.equal(r.headers.resized, "false", "无外部工具时应原样回退");
    assert.ok(r.buf.equals(BIG_JPG));
  }
});

test("13. 端到端：原图改动后缩略图重新生成；缺失/越权/非图片回 404", async () => {
  fs.writeFileSync(path.join(wsRoot, "shots", "big.png"), makePng(800, 600, gradInv));
  const again = await reqRaw("/api/ws/thumb?path=" + encodeURIComponent("shots/big.png"));
  assert.equal(again.status, 200);
  assert.equal(again.headers.cache, "MISS", "原图改动后应重新生成");
  assert.ok(!again.buf.equals(firstThumbBytes), "新缩略图内容应不同");
  assert.equal(pngSize(again.buf).width, 320);
  for (const bad of ["shots/nope.png", "../secret.png", "shots/note.txt", ""]) {
    const r = await reqRaw("/api/ws/thumb?path=" + encodeURIComponent(bad));
    assert.equal(r.status, 404, "应 404：" + bad);
  }
});

});

// ===== section: test_console_overview_avatar.mjs (script) =====
const __missing1911_test_console_overview_avatar_mjs = ["../console-v27.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_overview_avatar_mjs ? test.skip : test)("test_console_overview_avatar.mjs [#1911 retired: historical fixture missing]", async () => {
// 任务 #362 桩测试：总览成员卡片显示真实头像。
// 运行：node tests/test_console_overview_avatar.mjs（仓库根目录布局：
//   UI_FILE=console-v27.html、BASE_FILE=console-v26.html、
//   SERVER_FILE=server-v27.mjs、SERVER_BASE_FILE=server-v26.mjs；
//   总管 2026-12-02 按仓库布局改了四处路径，断言未动）
// 不起服务端、不联网：读 console-v26.html，抽出内联 <script>，
// 取其中的纯函数 esc / avatarInitial / avatarHtml（只依赖 avatarCache）
// 在沙箱里跑桩数据断言；另做结构、接线、语法与 diff 范围检查。
// 覆盖（13 项）：
//   有头像时总览卡片渲染 40px 圆图（md 尺寸）；无头像时字母占位；
//   缓存命中/缓存为 null（头像被移除）两分支；详情页 lg 与默认尺寸不受影响；
//   CSS 40px 与圆形；取数接线（服务端 /api/state 带 avatarUrl、refresh 记缓存、
//   renderAgents 用 md）；总览高度护栏；内联 JS 语法；与基线 diff 只动头像相关处；HTML 转义。

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const UI_FILE = path.join(WORK, 'console-v27.html');
const BASE_FILE = path.join(WORK, 'console-v26.html'); // v26 基线原文（仓库根，勿用被改过的文件）
const SERVER_FILE = path.join(WORK, 'server-v27.mjs');
const SERVER_BASE_FILE = path.join(WORK, 'server-v26.mjs'); // v26 基线服务端

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// ---------- 读基线与新界面 ----------
const html = fs.readFileSync(UI_FILE, 'utf8');
const base = fs.readFileSync(BASE_FILE, 'utf8');
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
check('内联 script 块可抽出', Boolean(scriptMatch));
const script = scriptMatch ? scriptMatch[1] : '';

// ---------- 抽纯函数进沙箱 ----------
function extractConst(src, name) {
  const line = src.split('\n').find((l) => l.startsWith('const ' + name + ' = '));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return null;
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ['esc', 'avatarCache'].map((n) => extractConst(script, n));
const fns = ['avatarInitial', 'avatarHtml'].map((n) => extractFn(script, n));
check('纯函数可抽出（esc/avatarCache/avatarInitial/avatarHtml）',
  parts.every(Boolean) && fns.every(Boolean));
const sandbox = new Function([...parts, ...fns,
  'return { avatarHtml, avatarCache };'].join('\n'))();
const { avatarHtml, avatarCache } = sandbox;

// ---------- 桩数据 ----------
const URL1 = '/api/avatar?name=worker-01';
const URL2 = '/api/avatar?name=worker-02';

// ---------- 1. 有头像时总览卡片渲染 40px 圆图（md 尺寸） ----------
const outMd = avatarHtml('worker-01', URL1, 'md');
check('有头像 + md：渲染 img，class 含 avatar avatar-md，src 为 avatarUrl',
  outMd.startsWith('<img') && outMd.includes('class="avatar avatar-md"')
  && outMd.includes(`src="${URL1}"`) && outMd.includes('worker-01'),
  outMd);
check('有头像 + md：alt 含成员名', outMd.includes('alt="worker-01的头像"'), outMd);

// ---------- 2. 默认尺寸与 lg 不受影响 ----------
const outDefault = avatarHtml('worker-02', URL2);
check('有头像 + 默认尺寸：渲染 img，class 只有 avatar（28px）',
  outDefault.startsWith('<img') && outDefault.includes('class="avatar"')
  && outDefault.includes(`src="${URL2}"`), outDefault);
const outLg = avatarHtml('worker-01', URL1, 'lg');
check('有头像 + lg：渲染 img，class 含 avatar-lg（详情页不受影响）',
  outLg.startsWith('<img') && outLg.includes('class="avatar avatar-lg"'), outLg);

// ---------- 3. 无头像时字母占位 ----------
const outPh = avatarHtml('worker-02', '');
check('无头像 + 空缓存：渲染占位 span，class 含 avatar-ph，内容为首字',
  outPh.startsWith('<span') && outPh.includes('avatar-ph')
  && outPh.includes('>w<') && outPh.includes('title="worker-02"'), outPh);

// ---------- 4. 缓存命中与缓存为 null ----------
avatarCache['worker-01'] = URL1;
const outCached = avatarHtml('worker-01');
check('无 url 但缓存命中：渲染 img（看板/收件箱路径）',
  outCached.startsWith('<img') && outCached.includes(`src="${URL1}"`), outCached);
avatarCache['worker-02'] = null; // 头像被移除后 refresh() 记 null，不残留旧图
const outNullCache = avatarHtml('worker-02');
check('缓存为 null：回落到字母占位，不残留旧图',
  outNullCache.startsWith('<span') && outNullCache.includes('avatar-ph'), outNullCache);

// ---------- 5. CSS：40px 与圆形 ----------
check('CSS：.avatar-md 为 40px',
  html.includes('.avatar-md { width:40px; height:40px; }'));
check('CSS：.avatar 圆形（border-radius:50%，md 复用）',
  html.includes('.avatar { width:28px; height:28px; border-radius:50%;'));

// ---------- 6. 取数与渲染接线 ----------
check('接线：renderAgents 用 md 尺寸渲染总览卡片',
  script.includes("avatarHtml(a.name, a.avatarUrl, 'md')"));
check('接线：refresh() 取回 /api/state 后把成员 avatarUrl 记进缓存',
  script.includes('(state.agents || []).forEach(a => { avatarCache[a.name] = a.avatarUrl || null; });'));
check('接线：服务端 buildState 的成员带 avatarUrl（与 /api/member 同一约定）',
  fs.readFileSync(SERVER_FILE, 'utf8').includes('avatarUrl: avatarUrlFor(a.name),')
  && fs.readFileSync(SERVER_FILE, 'utf8').includes('function avatarUrlFor(name)'));

// ---------- 7. 总览高度护栏 ----------
check('总览高度护栏：成员墙容器仍 max-height:360px（卡片长高不撑爆总览）',
  html.includes('#agents { max-height:360px; overflow-y:auto;'));

// ---------- 8. 内联 JS 与服务端 JS 语法 ----------
const tmpJs = path.join(HERE, '.inline-check.overview-avatar.tmp.js');
fs.writeFileSync(tmpJs, script);
const chk = spawnSync('node', ['--check', tmpJs], { encoding: 'utf8' });
fs.unlinkSync(tmpJs);
check('内联 JS node --check 通过', chk.status === 0, chk.stderr || '');
const chkSrv = spawnSync('node', ['--check', SERVER_FILE], { encoding: 'utf8' });
check('服务端 server-v26.mjs node --check 通过', chkSrv.status === 0, chkSrv.stderr || '');

// ---------- 9. 与基线 diff 只动头像相关处 ----------
// 可逆检查：从新 HTML 里去掉本次 5 处头像改动，应与基线 console-v26.html 逐字节一致。
let stripped = html;
stripped = stripped.replace('  .avatar-md { width:40px; height:40px; } /* #362：总览成员卡片头像约 40px */\n', '');
stripped = stripped.replace(
  '// #362 起 /api/state 的成员也带 avatarUrl，总览卡片直接用它渲染约 40px 圆图（md 尺寸），\n// 无头像才用系统名首字占位。成员墙、详情页页头、任务看板、收件箱共用 avatarHtml；\n// /api/member 取回后把 avatarUrl 记进 avatarCache，供墙/看板/收件箱复用；\n// refresh() 取回 /api/state 后也会把各成员 avatarUrl 记进缓存，看板与收件箱不再依赖先点开详情页。',
  '// 有则显示图片，无则用系统名首字占位。成员墙、详情页页头、任务看板、收件箱共用 avatarHtml；\n// /api/member 取回后把 avatarUrl 记进 avatarCache，供墙/看板/收件箱复用。');
stripped = stripped.replace(
  "const cls = 'avatar' + (size === 'lg' ? ' avatar-lg' : size === 'md' ? ' avatar-md' : size === 'sm' ? ' avatar-sm' : '');",
  "const cls = 'avatar' + (size === 'lg' ? ' avatar-lg' : size === 'sm' ? ' avatar-sm' : '');");
stripped = stripped.replace("avatarHtml(a.name, a.avatarUrl, 'md')", 'avatarHtml(a.name, a.avatarUrl)');
stripped = stripped.replace(
  "    // #362：总览取回的成员头像记进缓存（与详情页同一约定），供任务看板、收件箱复用——\n    // 它们只调 avatarHtml(name)，靠缓存才能显示图片；未设头像的记 null，避免残留旧图。\n    (state.agents || []).forEach(a => { avatarCache[a.name] = a.avatarUrl || null; });\n", '');
check('与基线 diff 只动头像相关处：去掉 5 处改动后与基线逐字节一致',
  stripped === base, stripped === base ? '' : '还原后长度 ' + stripped.length + '，基线长度 ' + base.length);
// 服务端同理：去掉 buildState 的 3 行新增，应与基线逐字节一致。
const server = fs.readFileSync(SERVER_FILE, 'utf8');
const serverBase = fs.readFileSync(SERVER_BASE_FILE, 'utf8');
let strippedSrv = server;
strippedSrv = strippedSrv.replace(
  '    // #362：成员墙也要头像——/api/state 的成员带上 avatarUrl（与 /api/member 同一约定，\n    // 未设为空串），总览卡片才能渲染真实头像，不再只显示字母占位。\n', '');
strippedSrv = strippedSrv.replace('             avatarUrl: avatarUrlFor(a.name),\n', '');
check('服务端与基线 diff 只动头像相关处：去掉 3 行新增后与基线逐字节一致',
  strippedSrv === serverBase,
  strippedSrv === serverBase ? '' : '还原后长度 ' + strippedSrv.length + '，基线长度 ' + serverBase.length);

// ---------- 10. HTML 转义 ----------
const evil = avatarHtml('<img src=x onerror=alert(1)>', '/api/avatar?name=x', 'md');
check('HTML 转义：名字里的标签在 img alt 中原文输出，不执行',
  !evil.includes('<img src=x onerror') && evil.includes('&lt;img src=x'),
  evil.slice(0, 200));
const evilPh = avatarHtml('<b>加粗</b>', '');
check('HTML 转义：占位 span 里名字与首字均转义',
  !evilPh.includes('<b>加粗</b>') && evilPh.includes('&lt;b&gt;'),
  evilPh.slice(0, 200));

console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + rejections + ' unhandled rejections');
process.exitCode = fail || rejections ? 1 : 0;

});

// ===== section: test_console_position_ui.mjs (script) =====
const __missing1911_test_console_position_ui_mjs = ["../console-v23.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_position_ui_mjs ? test.skip : test)("test_console_position_ui.mjs [#1911 retired: historical fixture missing]", async () => {
// 任务 #332 桩测试：控制台职位与派活联动（console-v23.html 内联 JS，假 DOM）。
// 运行：node tests/test_console_position_ui.mjs（在 work-332 目录下）
// 覆盖（17 项）：
//   1. 派发区成员下拉按职位筛选：筛“技术”只剩 worker-01；筛“管理”只剩 worker-02；
//      清空筛选恢复两人。
//   2. 带 position“技术”的模板自动 preselect 该职位成员 worker-01（下拉选中态 + 内存已选）。
//   3. 手动改选为 worker-02 后保持（内存更新、重绘后仍选中 worker-02）。
//   4. 无该职位成员的模板（财务）：不 preselect、不报错——下拉显示“— 选择成员 —”占位
//      （value 为空、处于选中态），模板区正常渲染。
//   5. 未选成员时点派发不提交：不调派发接口，页内提示“请先选择成员再派发”；
//      手动选成员后派发正常提交（assignee 为所选成员）；职位筛选到无成员时派发提示
//      “该职位暂无成员，无法派发”且不提交。
// 桩说明：沿用 #328 的假 DOM（El/ClassList/documentStub/localStorageStub）与 fetch 桩；
//   profiles 桩给 worker-01=技术、worker-02=管理（无财务成员）；模板桩含技术/财务/通用三条。

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const html = fs.readFileSync(path.join(WORK, 'console-v23.html'), 'utf8');
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
if (!js) throw new Error('no inline script found');

// ---------- 假 DOM（沿用 #328 测试的 harness） ----------
class ClassList {
  constructor() { this.s = new Set(); }
  add(c) { this.s.add(c); }
  remove(c) { this.s.delete(c); }
  toggle(c, f) { if (f === undefined) f = !this.s.has(c); if (f) this.s.add(c); else this.s.delete(c); return f; }
  contains(c) { return this.s.has(c); }
}
const ctxStub = new Proxy({}, {
  get(t, k) { if (typeof k === 'symbol') return undefined; return (...a) => ({ width: 0 }); },
  set() { return true; },
});
const KIND_KEY = {
  'tpl-member': 'tplMember', 'tpl-posfilter': 'tplPosfilter', 'tpl-dispatch': 'tplDispatch',
  'tpl-delete': 'tplDelete', 'tpl-var': 'tplVar', 'tpl-msg': 'tplMsg',
  'vnc-open': 'vncOpen',
  dir: 'dir', file: 'file',
};
function parseChildren(htmlStr) {
  const out = [];
  const re = /<([a-z]+)[^>]*?\bdata-(tpl-member|tpl-posfilter|tpl-dispatch|tpl-delete|tpl-var|tpl-msg|vnc-open|dir|file)="([^"]*)"(?:[^>]*?\bdata-name="([^"]*)")?[^>]*>/g;
  let m;
  while ((m = re.exec(htmlStr))) {
    const el = new El('child:' + m[2] + ':' + m[3]);
    el._tag = m[1]; el._kind = m[2];
    el.dataset[KIND_KEY[m[2]]] = m[3];
    if (m[4] !== undefined) el.dataset.name = m[4];
    const close = htmlStr.indexOf('</' + m[1] + '>', re.lastIndex);
    if (close !== -1) {
      const inner = htmlStr.slice(re.lastIndex, close);
      el._html = inner;
      el.textContent = inner.replace(/<[^>]*>/g, '');
      re.lastIndex = close + m[1].length + 3;
    }
    out.push(el);
  }
  return out;
}
class El {
  constructor(id) {
    this.id = id; this._html = ''; this.textContent = ''; this.value = '';
    this.style = {}; this.dataset = {}; this.classList = new ClassList();
    this.onclick = null; this.onchange = null; this.disabled = false; this.files = null;
    this._kids = null; this._htmlCacheFor = null;
  }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); this._kids = null; this._htmlCacheFor = null; }
  querySelectorAll(sel) {
    if (this._htmlCacheFor !== this._html) { this._kids = parseChildren(this._html); this._htmlCacheFor = this._html; }
    const kids = this._kids || [];
    for (const kind of Object.keys(KIND_KEY)) {
      if (String(sel).includes('data-' + kind)) return kids.filter(k => k._kind === kind);
    }
    if (sel === 'a') return kids.filter(k => k._tag === 'a');
    return kids;
  }
  querySelector() { return null; }
  addEventListener() {}
  getContext() { return ctxStub; }
  getBoundingClientRect() { return { width: 600, height: 200 }; }
  appendChild() {}
  remove() {}
  click() { if (this.onclick) return this.onclick(); }
}
const els = new Map();
const documentStub = {
  getElementById(id) { if (!els.has(id)) els.set(id, new El(id)); return els.get(id); },
  querySelectorAll() { return []; },
  querySelector() { return null; },
  addEventListener() {},
  createElement(tag) { return new El(tag); },
  body: new El('body'),
};
const ls = new Map();
const localStorageStub = {
  getItem: k => (ls.has(k) ? ls.get(k) : null),
  setItem: (k, v) => { ls.set(k, String(v)); },
  removeItem: k => { ls.delete(k); },
};

// ---------- fetch 桩 ----------
const NOW = new Date().toISOString();
// profiles 桩：worker-01=技术、worker-02=管理；无人是财务（覆盖“无该职位成员”）。
const PROFILES = [
  { name: 'worker-01', position: '技术' },
  { name: 'worker-02', position: '管理' },
];
const TEMPLATES = [
  { id: 1, name: '技术模板', title: '技术任务', body: '做技术活', position: '技术' },
  { id: 2, name: '财务模板', title: '财务任务', body: '做财务活', position: '财务' },
  { id: 3, name: '通用模板', title: '通用任务', body: '做通用活', position: null },
];
const fetchCalls = [];
function resp(data, { ok = true, status = 200, text = null } = {}) {
  return Promise.resolve({
    ok, status,
    json: async () => data,
    text: async () => (text !== null ? text : JSON.stringify(data)),
    arrayBuffer: async () => new ArrayBuffer(0),
    headers: { get: () => '' },
  });
}
async function stubFetch(url, opts = {}) {
  const u = String(url);
  fetchCalls.push({ url: u, method: (opts && opts.method) || 'GET', body: (opts && opts.body) || null });
  const parsed = new URL(u, 'http://stub');
  if (parsed.pathname === '/api/member') return resp({ member: { name: 'worker-01' } });
  if (parsed.pathname === '/api/state') return resp({
    seq: 1, counts: { total: 0, queued: 0, claimed: 0, done: 0, cancelled: 0 },
    agents: [
      { name: 'worker-01', role: 'member', position: '技术', present: true, lastSeenAt: NOW, currentTasks: [] },
      { name: 'worker-02', role: 'member', position: '管理', present: true, lastSeenAt: NOW, currentTasks: [] },
    ],
    usage: { members: [], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], messages: [], events: [], wsCurrent: null,
  });
  if (parsed.pathname === '/api/profiles') return resp({ positions: ['财务', '技术', '管理', '秘书', '宣发'], profiles: PROFILES });
  if (parsed.pathname === '/api/templates' && (!opts.method || opts.method === 'GET')) return resp(TEMPLATES);
  if (/^\/api\/templates\/\d+\/dispatch$/.test(parsed.pathname) && opts.method === 'POST') {
    return resp({ taskId: 99 });
  }
  if (parsed.pathname === '/api/ws' && !parsed.searchParams.has('q')) return resp([]);
  if (parsed.pathname === '/api/ws/search') return resp([]);
  if (parsed.pathname === '/api/ws/file') return resp(null, { text: '' });
  if (parsed.pathname === '/api/ws/usage') return resp({ totalBytes: 0, totalFiles: 0, dirs: [] });
  if (parsed.pathname === '/api/usage/history') return resp([]);
  if (parsed.pathname === '/api/inbox') return resp({ messages: [] });
  if (parsed.pathname === '/api/auto-reassign') return resp({ enabled: false, history: [] });
  if (parsed.pathname === '/api/audit') return resp({ audit: [] });
  if (parsed.pathname === '/api/alerts') return resp({ alerts: [] });
  if (parsed.pathname === '/api/review') return resp({ counts: { pending: 0, approved: 0, rejected: 0 }, pending: [] });
  if (parsed.pathname === '/api/alerts/history') return resp({ history: [] });
  if (parsed.pathname === '/api/alerts/silence') return resp({ silences: [] });
  if (parsed.pathname === '/api/projects') return resp([]);
  if (parsed.pathname === '/api/outputs') return resp([]);
  return resp({});
}

// ---------- vm 沙箱 ----------
const sandbox = {
  document: documentStub,
  localStorage: localStorageStub,
  fetch: stubFetch,
  console,
  URL,
  Date, Math, JSON, Promise, Array, Object, String, Number, Set, Map,
  isNaN, isFinite, parseInt, parseFloat, encodeURIComponent, decodeURIComponent,
  window: { scrollTo() {}, devicePixelRatio: 1 },
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
  confirm: () => true,
  prompt: () => '',
  alert: () => {},
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(js, sandbox);

// ---------- 断言 ----------
let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = id => documentStub.getElementById(id);
const tplBox = () => $('tpl-list');
// 取某模板成员下拉的 innerHTML（option 串）
function memberSelectHtml(id) {
  const m = tplBox().innerHTML.match(new RegExp('<select data-tpl-member="' + id + '">([\\s\\S]*?)</select>'));
  return m ? m[1] : null;
}
function memberSelectEl(id) {
  return tplBox().querySelectorAll('[data-tpl-member]').find(el => el.dataset.tplMember === String(id));
}
function posfilterEl(id) {
  return tplBox().querySelectorAll('[data-tpl-posfilter]').find(el => el.dataset.tplPosfilter === String(id));
}
function dispatchBtnEl(id) {
  return tplBox().querySelectorAll('[data-tpl-dispatch]').find(el => el.dataset.tplDispatch === String(id));
}
function dispatchCalls() {
  return fetchCalls.filter(c => /\/api\/templates\/\d+\/dispatch$/.test(c.url) && c.method === 'POST');
}
const vmVal = expr => vm.runInContext(expr, sandbox);

// 等顶层 refresh()/loadTemplates()/loadTplProfiles() 落定
await sleep(500);

// ---------- 1. 带 position 的模板自动 preselect 该职位成员 ----------
check('带 position“技术”的模板自动 preselect worker-01（内存已选）',
  vmVal('tplMember[1]') === 'worker-01', 'tplMember[1]=' + vmVal('tplMember[1]'));
check('技术模板成员下拉选中态为 worker-01',
  (memberSelectHtml(1) || '').includes('<option value="worker-01" selected>'),
  memberSelectHtml(1));
check('无 position 的通用模板默认首位成员 worker-01（原有行为）',
  (memberSelectHtml(3) || '').includes('<option value="worker-01" selected>'),
  memberSelectHtml(3));

// ---------- 2. 成员下拉按职位筛选 ----------
posfilterEl(1).onchange({ target: { value: '技术' } });
check('筛“技术”后技术模板成员下拉只剩 worker-01',
  (memberSelectHtml(1) || '').includes('value="worker-01"') && !(memberSelectHtml(1) || '').includes('value="worker-02"'),
  memberSelectHtml(1));
posfilterEl(1).onchange({ target: { value: '管理' } });
check('筛“管理”后技术模板成员下拉只剩 worker-02',
  (memberSelectHtml(1) || '').includes('value="worker-02"') && !(memberSelectHtml(1) || '').includes('value="worker-01"'),
  memberSelectHtml(1));
posfilterEl(1).onchange({ target: { value: '' } });
check('清空筛选后技术模板成员下拉恢复两人',
  (memberSelectHtml(1) || '').includes('value="worker-01"') && (memberSelectHtml(1) || '').includes('value="worker-02"'),
  memberSelectHtml(1));

// ---------- 3. 手动改选后保持 ----------
memberSelectEl(1).onchange({ target: { value: 'worker-02' } });
check('手动改选后内存 tplMember[1] 更新为 worker-02',
  vmVal('tplMember[1]') === 'worker-02', 'tplMember[1]=' + vmVal('tplMember[1]'));
vmVal('renderTemplates()');
check('重绘后手动改选仍保持 worker-02 选中',
  (memberSelectHtml(1) || '').includes('<option value="worker-02" selected>'),
  memberSelectHtml(1));

// ---------- 4. 无该职位成员：不 preselect、不报错 ----------
// （渲染在上面各步中已多次跑过；此处显式再跑一次并确认无异常、模板区完整）
let renderErr = null;
try { vmVal('renderTemplates()'); } catch (e) { renderErr = e; }
check('无该职位成员时 renderTemplates 不抛错、模板区正常渲染',
  renderErr === null && tplBox().innerHTML.includes('财务模板') &&
  tplBox().querySelectorAll('[data-tpl-dispatch]').some(el => el.dataset.tplDispatch === '2'),
  renderErr ? String(renderErr) : tplBox().innerHTML.slice(0, 300));
check('财务模板不 preselect：下拉显示“— 选择成员 —”占位（value 为空、选中态）',
  (memberSelectHtml(2) || '').includes('<option value="" selected>— 选择成员 —</option>'),
  memberSelectHtml(2));
check('财务模板 tplMember[2] 为空（未留任何选择）',
  vmVal('tplMember[2]') === undefined || vmVal('tplMember[2]') === '',
  'tplMember[2]=' + vmVal('tplMember[2]'));

// ---------- 5. 未选成员时派发不提交；手动选后正常派发 ----------
const callsBefore = dispatchCalls().length;
await dispatchBtnEl(2).click();
await sleep(100);
check('未选成员时点派发不调派发接口',
  dispatchCalls().length === callsBefore,
  'dispatch calls=' + JSON.stringify(dispatchCalls()));
check('未选成员时派发提示“请先选择成员再派发”',
  tplBox().innerHTML.includes('请先选择成员再派发'),
  tplBox().innerHTML.slice(0, 500));
memberSelectEl(2).onchange({ target: { value: 'worker-01' } });
await dispatchBtnEl(2).click();
await sleep(100);
const dc = dispatchCalls();
check('手动选成员后派发提交一次，assignee 为所选成员 worker-01',
  dc.length === callsBefore + 1 && JSON.parse(dc[dc.length - 1].body).assignee === 'worker-01',
  'dispatch calls=' + JSON.stringify(dc));
check('派发成功提示含成员与新任务号',
  tplBox().innerHTML.includes('已派发给 worker-01：新任务 #99'),
  tplBox().innerHTML.slice(0, 500));

// ---------- 6. 职位筛选到无成员时派发不提交 ----------
posfilterEl(1).onchange({ target: { value: '财务' } });
check('筛“财务”后技术模板成员下拉显示“无该职位成员”',
  (memberSelectHtml(1) || '').includes('无该职位成员'),
  memberSelectHtml(1));
const callsBefore2 = dispatchCalls().length;
await dispatchBtnEl(1).click();
await sleep(100);
check('筛选后无成员时派发不调接口并提示“该职位暂无成员，无法派发”',
  dispatchCalls().length === callsBefore2 && tplBox().innerHTML.includes('该职位暂无成员，无法派发'),
  'dispatch calls=' + JSON.stringify(dispatchCalls()));

console.log(`\n${pass} passed, ${fail} failed, unhandledRejections=${rejections}`);
if (fail) assert.equal((1), 0, "[#1911 harness] process.exit adapted to assert");

});

// ===== section: test_console_present_376.mjs (framework) =====
const __missing1911_test_console_present_376_mjs = ["../server-v31.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_present_376_mjs ? describe.skip : describe)("test_console_present_376.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_present_376.mjs — 桩测试（任务 #376，在岗判断口径统一）。
// 对 server-v31.mjs 与 console-v33.html 做纯字符串与数值断言，
// 不联网、不起服务、不碰现网文件。
// 基线：server-v30.mjs（146905 字节，sha256 fec1ae290cac34fa094a5874d61b2679c7b62fe7cd4793b55ac99939a567d832）、
// console-v32.html（152954 字节，sha256 c6a886da5901435f438ecefc0817aefed943b3d0754d90a0bb55530ac505db70）。
// 覆盖：1）memberDetail 返回 present 字段且与 online 口径不同；
// 2）lastSeen 3 分钟时 present 为真而 online 为假；
// 3）详情页渲染用 present；4）总览不受影响；
// 5）其余口径（SOUL 防改派、停派守门、自动改派候选）不动；
// 6）只改口径行，结构不变。
// 运行：node --test tests/test_console_present_376.mjs

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = fs.readFileSync(path.join(HERE, "..", "server-v31.mjs"), "utf8");
const SERVER_BASE = fs.readFileSync(path.join(HERE, "..", "server-v30-baseline.mjs"), "utf8");
const HTML = fs.readFileSync(path.join(HERE, "..", "console-v33.html"), "utf8");
const HTML_BASE = fs.readFileSync(path.join(HERE, "..", "console-v32-baseline.html"), "utf8");

const constMs = (src, name) => {
  const m = src.match(new RegExp("const " + name + " = ([0-9 *]+);"));
  assert.ok(m, `缺少常量 ${name}`);
  return Function(`"use strict"; return (${m[1]});`)();
};

const memberDetailFn = SERVER.match(/function memberDetail\(name\) \{[\s\S]*?\n\}/);
assert.ok(memberDetailFn, "缺少 memberDetail 函数");
const detailSrc = memberDetailFn[0];

// ---- 1) present 字段存在且与 online 口径不同 ----
test("#376 memberDetail 返回 present（PRESENT_MS），online 保留（ONLINE_MS）", () => {
  assert.ok(/present: now - last <= PRESENT_MS/.test(detailSrc),
    "memberDetail 的 member 应含 present: now - last <= PRESENT_MS");
  assert.ok(/online: now - last <= ONLINE_MS/.test(detailSrc),
    "memberDetail 的 member 应保留 online: now - last <= ONLINE_MS");
  const presentMs = constMs(SERVER, "PRESENT_MS");
  const onlineMs = constMs(SERVER, "ONLINE_MS");
  assert.equal(presentMs, 10 * 60 * 1000, "PRESENT_MS 应为 10 分钟");
  assert.equal(onlineMs, 120 * 1000, "ONLINE_MS 应为 120 秒");
  assert.notEqual(presentMs, onlineMs, "两口径阈值应不同");
  // 与 /api/state 同一常量与口径：state 的成员行同样用这两个常量。
  assert.ok(/online: now - last <= ONLINE_MS, present: now - last <= PRESENT_MS,/.test(SERVER),
    "/api/state 的成员行应仍为 online + present 同一对常量");
});

// ---- 2) lastSeen 3 分钟：present 真、online 假 ----
test("#376 lastSeen 3 分钟时 present 为真而 online 为假", () => {
  const presentMs = constMs(SERVER, "PRESENT_MS");
  const onlineMs = constMs(SERVER, "ONLINE_MS");
  for (const mins of [0, 1, 3, 9]) {
    const gap = mins * 60 * 1000;
    assert.equal(gap <= presentMs, true, `lastSeen ${mins} 分钟时 present 应为真`);
  }
  assert.equal(3 * 60 * 1000 <= onlineMs, false, "lastSeen 3 分钟时 online 应为假（120 秒阈值）");
  assert.equal(11 * 60 * 1000 <= presentMs, false, "lastSeen 11 分钟时 present 应为假");
  assert.equal(1 * 60 * 1000 <= onlineMs, true, "lastSeen 1 分钟时 online 仍为真（回归）");
});

// ---- 3) 详情页渲染用 present ----
test("#376 详情页在岗/离线显示改读 present", () => {
  const fn = HTML.match(/function renderMemberDetail\(d, prof, soul\)\{[\s\S]*?\n\}/);
  assert.ok(fn, "缺少 renderMemberDetail 函数");
  const src = fn[0];
  assert.ok(/const presentNow = m\.present !== undefined \? m\.present : m\.online;/.test(src),
    "详情页应先取 m.present（缺时回退 m.online）");
  assert.ok(/\$\{presentNow \? 'green' : 'red'\}/.test(src), "详情页徽标颜色应读 presentNow");
  assert.ok(/\$\{presentNow \? '在岗' : '离线'\}/.test(src), "详情页在岗/离线文字应读 presentNow");
  assert.ok(!/\$\{m\.online \? 'green' : 'red'\}/.test(src), "详情页不应再直接读 m.online 画徽标");
  assert.ok(!/\$\{m\.online \? '在岗' : '离线'\}/.test(src), "详情页不应再直接读 m.online 写文字");
});

// ---- 4) 总览不受影响 ----
test("#376 总览页仍用 a.present，不动", () => {
  assert.ok(/const online = state\.agents\.filter\(a => a\.present\)\.length;/.test(HTML),
    "总览在岗计数仍应读 a.present");
  assert.ok(/\$\{a\.present \? '在岗' : '离线'\}/.test(HTML), "总览成员徽标仍应读 a.present");
});

// ---- 5) 其余口径不动 ----
test("#376 SOUL 防改派、停派守门、自动改派候选逻辑不动", () => {
  assert.ok(/const AUTO_REASSIGN_PRESENT_MS = PRESENT_MS;/.test(SERVER),
    "自动改派候选仍用 PRESENT_MS 常量");
  assert.ok(/now - last <= AUTO_REASSIGN_PRESENT_MS/.test(SERVER),
    "自动改派在岗判断仍在");
  assert.ok(/dispatchPaused/.test(SERVER) && /dispatch-pause/.test(SERVER),
    "停派守门逻辑仍在");
  // 派发对话框的离线提示（30 分钟静默口径，#271）与在岗预检（#272）不动。
  assert.ok(/isSilentMember/.test(HTML), "派发下拉离线提示仍在");
  assert.ok(SERVER.includes("dispatch-pause.json") || SERVER.includes("dispatchPaused"),
    "停派状态存储仍在");
});

// ---- 6) 只改口径行，结构不变 ----
test("#376 不动结构：服务端只改一行，界面只增一行改两行", () => {
  const sLines = SERVER.split("\n"), bLines = SERVER_BASE.split("\n");
  assert.equal(sLines.length, bLines.length, "服务端行数应与 v30 基线相同");
  const sChanged = sLines.filter((l, i) => l !== bLines[i]);
  assert.equal(sChanged.length, 1, `服务端应只改 1 行，实际 ${sChanged.length} 行`);
  assert.ok(/present: now - last <= PRESENT_MS/.test(sChanged[0]), "服务端唯一改动行应为 present 字段");

  const hLines = HTML.split("\n"), hbLines = HTML_BASE.split("\n");
  assert.equal(hLines.length, hbLines.length + 1, "界面应只比 v32 基线多 1 行（presentNow 定义）");
  // 剔除新增的 presentNow 定义行后，其余行应与基线逐行一致，只剩注释行与徽标行两处改动。
  const insIdx = hLines.findIndex((l) => /const presentNow = m\.present/.test(l));
  assert.ok(insIdx >= 0, "应找到新增的 presentNow 定义行");
  const hRest = [...hLines.slice(0, insIdx), ...hLines.slice(insIdx + 1)];
  assert.equal(hRest.length, hbLines.length, "剔除新增行后行数应与基线相同");
  const diffs = [];
  for (let i = 0; i < hRest.length; i++) if (hRest[i] !== hbLines[i]) diffs.push(i + 1);
  assert.deepEqual(diffs, [541, 730], `界面除新增行外应只改 2 行（注释 541、徽标 730），实际改动行：${diffs.join(",")}`);
  assert.ok(/present/.test(hRest[540]), "第 541 行改动应为 present 注释");
  assert.ok(/presentNow/.test(hRest[729]), "第 730 行改动应为 presentNow 徽标");
});

// ---- 7) 页面高度不超限：不增定高、不改布局 ----
test("#376 不改布局结构与高度约束", () => {
  assert.ok(/--maxw\s*:\s*1560px/.test(HTML), "限宽 1560px 不变");
  assert.ok(/id="usage-spike"[^>]*>/.test(HTML) && !/id="usage-spike"[^>]*max-height/.test(HTML),
    "#usage-spike 仍无定高（#371 成果保留）");
  assert.ok(!/presentNow/.test(HTML_BASE), "基线不应已有 presentNow（改动确为本次引入）");
});

});

// ===== section: test_console_preview_esc_960.mjs (script) =====
__live1911.push(["test_console_preview_esc_960.mjs", async () => {
// #960 预览弹层 Esc 关闭测试。缺省 ../console/console.html，可传参指定基线（预期至少 3 项失败）。
// 跑法: node tests/test_console_preview_esc_960.mjs [控制台HTML路径]
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

// 静态：上层 Esc 不穿透到预览层；预览经 preview()->openDrawer 打开
check('命令面板 Esc stopImmediatePropagation（只关最上层）',
  html.includes("if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cmdkHide(); }"));
check('令牌框 Esc stopPropagation（不跟关预览层）',
  html.includes("else if (e.key === 'Escape') { e.stopPropagation(); __closeTokenPrompt(null); }"));
check('preview() 经 openDrawer 打开预览弹层',
  /function preview\(relPath, name\)\{\s*\n\s*openDrawer\(name,/.test(html));
check('抽屉布局 CSS 未改（宽度/层级原样）',
  html.includes('.drawer{position:fixed;top:0;right:0;bottom:0;width:min(560px,94vw)'));

const m = html.match(/let drawerReturnFocus[\s\S]*?document\.addEventListener\('keydown', e => \{[\s\S]*?\n\}\);/);
check('预览 Esc 守卫块存在（drawerReturnFocus + keydown）', !!m && m[0].includes('drawerEscShouldClose'));

function makeEl(id) {
  const classes = new Set();
  return { id, style: {}, hidden: false, textContent: '', innerHTML: '', isConnected: true,
    attrs: {}, focusable: true,
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    hasAttribute(k) { return k in this.attrs; },
    setAttribute(k, v) { this.attrs[k] = v; },
    focus() { if (this.focusable || 'tabindex' in this.attrs) env.document.activeElement = this; } };
}
let env = null;
function makeEnv() {
  const els = {};
  for (const id of ['drawer', 'drawer-title', 'drawer-body', 'backdrop', 'drawer-x', 'cmdk-overlay', 'auth-modal'])
    els[id] = makeEl(id);
  els['cmdk-overlay'].hidden = true;
  els['auth-modal'].style.display = 'none';
  const handlers = [];
  const document = { body: makeEl('body'), activeElement: null,
    addEventListener: (t, fn) => { if (t === 'keydown') handlers.push(fn); } };
  document.activeElement = document.body;
  const $ = id => els[id] || null;
  const api = m ? new Function('$', 'document',
    m[0] + '; return { openDrawer, closeDrawer, drawerEscShouldClose };')($, document) : null;
  const esc = () => handlers.forEach(fn => fn({ key: 'Escape', preventDefault() {} }));
  const key = k => handlers.forEach(fn => fn({ key: k, preventDefault() {} }));
  return { els, document, api, esc, key, handlers };
}

// 1 Esc 关闭打开中的预览弹层
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', '<img>'); env.esc(); }
check('Esc 关闭打开中的预览弹层', !!env.api
  && !env.els.drawer.classList.contains('is-open') && env.els.backdrop.style.display === 'none');

// 2 未打开时 Esc 不误关（backdrop 不被动、焦点不被抢）
env = makeEnv();
const sentinel = makeEl('other'); env.document.activeElement = sentinel;
env.els.backdrop.style.display = 'block';
if (env.api) env.esc();
check('弹层未打开时 Esc 不误关其他层', !!env.api
  && env.els.backdrop.style.display === 'block' && env.document.activeElement === sentinel);

// 3 命令面板在上：预览层不跟关
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', 'x'); env.els['cmdk-overlay'].hidden = false; env.esc(); }
check('多层打开时 Esc 只关最上层（命令面板在上，预览保留）', !!env.api
  && env.els.drawer.classList.contains('is-open'));

// 4 令牌框在上：预览层不跟关
env = makeEnv();
if (env.api) { env.api.openDrawer('v.mp4', 'x'); env.els['auth-modal'].style.display = 'flex'; env.esc(); }
check('多层打开时 Esc 只关最上层（令牌框在上，预览保留）', !!env.api
  && env.els.drawer.classList.contains('is-open'));

// 5 上层关闭后再 Esc 才关预览
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', 'x'); env.els['cmdk-overlay'].hidden = false; env.esc();
  env.els['cmdk-overlay'].hidden = true; env.esc(); }
check('上层关闭后第二次 Esc 关闭预览', !!env.api
  && !env.els.drawer.classList.contains('is-open'));

// 6 焦点归还打开预览的元素
env = makeEnv();
const opener = makeEl('file-btn'); env.document.activeElement = opener;
if (env.api) { env.api.openDrawer('a.png', 'x'); env.document.activeElement = env.els['drawer-x']; env.esc(); }
check('Esc 关闭后焦点归还打开预览的元素', !!env.api && env.document.activeElement === opener);

// 7 打开元素原本不可聚焦时补 tabindex=-1 后归还
env = makeEnv();
const row = makeEl('file-row'); row.focusable = false; env.document.activeElement = row;
if (env.api) { env.api.openDrawer('a.txt', 'x'); env.document.activeElement = env.document.body; env.esc(); }
check('不可聚焦的打开元素补 tabindex 并归还焦点', !!env.api
  && row.attrs.tabindex === '-1' && env.document.activeElement === row);

// 8 非 Esc 键不关闭
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', 'x'); env.key('Enter'); env.key('a'); }
check('非 Esc 键不关闭预览弹层', !!env.api && env.els.drawer.classList.contains('is-open'));

// 9 关闭按钮仍绑定 closeDrawer，且经它关闭也归还焦点
env = makeEnv();
const opener2 = makeEl('file-btn-2'); env.document.activeElement = opener2;
let btnOk = false;
if (env.api) { env.api.openDrawer('a.png', 'x'); btnOk = typeof env.els['drawer-x'].onclick === 'function';
  if (btnOk) env.els['drawer-x'].onclick(); }
check('关闭按钮仍可用且归还焦点', btnOk && !env.els.drawer.classList.contains('is-open')
  && env.document.activeElement === opener2);

// 10 重复 Esc / 已关闭后再 Esc 无副作用
env = makeEnv();
if (env.api) { env.api.openDrawer('a.png', 'x'); env.esc(); env.els.backdrop.style.display = 'block'; env.esc(); }
check('已关闭后再次 Esc 无副作用', !!env.api && env.els.backdrop.style.display === 'block');

console.log(`target=${target} pass=${pass} fail=${fail}`);
assert.equal((fail ? 1 : 0), 0, "[#1911 harness] process.exit adapted to assert");

}]);

// ===== section: test_console_preview_fingerprint_898.mjs (script) =====
__live1911.push(["test_console_preview_fingerprint_898.mjs", async () => {
// #898 文件版本指纹进预览弹层测试。
// 测真实交付代码：从 console.html 抽取指纹函数段（标记之间）与
// previewInto 本体，在桩 esc/jst/apiFetch/DOM 下运行；不连现网、不用令牌。
// 对基线跑：CONSOLE_HTML=<基线 console.html 路径> node 本文件
// （基线无指纹段，相关断言应失败）。

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || [path.join(here, '..', 'console-v117.html'), path.join(here, '..', 'console', 'console.html'), path.join(here, '..', 'console.html')].find(p => fs.existsSync(p));
const html = fs.readFileSync(htmlPath, 'utf8');

const segMatch = html.match(/\/\* __PREVIEW_FP_898_START__ \*\/([\s\S]*?)\/\* __PREVIEW_FP_898_END__ \*\//);
const seg = segMatch ? segMatch[1] : '';
const fnMatch = html.match(/function previewInto\(box, relPath, name\)\{[\s\S]*?\n\}\nfunction preview\(/);
if (!fnMatch) { console.log('FAIL 抽取 previewInto'); assert.equal((1), 0, "[#1911 harness] process.exit adapted to assert"); }
const previewSrc = fnMatch[0].replace(/\nfunction preview\($/, '');

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok - ' + name); }
  else { fail++; console.log('FAIL - ' + name); }
}
const tick = () => new Promise(r => setTimeout(r, 10));

// 每组场景新建上下文（指纹 Map 是页面内存，须隔离）
function makeCtx(apiFetch) {
  const ctx = {
    console,
    esc: s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
    jst: iso => { if (!iso) return '—'; return new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Tokyo', hour12: false }); },
    apiFetch,
  };
  vm.createContext(ctx);
  vm.runInContext(seg + '\n' + previewSrc + '\n;this.__api = { previewInto, parsePreviewEtag: typeof parsePreviewEtag === "function" ? parsePreviewEtag : null };', ctx);
  return ctx.__api;
}
function makeBox() {
  const box = { innerHTML: '' };
  box.querySelectorAll = () => {
    const els = [];
    const re = /<div class="text-dim" data-preview-fingerprint="([^"]*)">[\s\S]*?<\/div>/g;
    let m;
    while ((m = re.exec(box.innerHTML))) {
      const whole = m[0], p = m[1];
      els.push({
        dataset: { previewFingerprint: p },
        set outerHTML(v) { box.innerHTML = box.innerHTML.replace(whole, v); },
        get outerHTML() { return whole; },
      });
    }
    return els;
  };
  return box;
}
function resp({ ok = true, status = 200, etag = null, contentRange = null, text = '' } = {}) {
  return {
    ok, status,
    headers: { get: n => n.toLowerCase() === 'etag' ? etag : n.toLowerCase() === 'content-range' ? contentRange : null },
    body: { cancel: async () => {} },
    text: async () => text,
  };
}
const ETAG1 = '"1234-1765400000000"';
const ETAG2 = '"2345-1765403600000"';

// 1) ETag 解析 size/mtime + Content-Range 总长
{
  const api = makeCtx(async () => resp({}));
  const info = api.parsePreviewEtag ? api.parsePreviewEtag(ETAG1, 'bytes 0-0/1234') : null;
  check('ETag 解析 size/mtimeMs', !!info && info.size === 1234 && info.mtimeMs === 1765400000000 && info.etag === ETAG1);
  check('无 ETag 解析为 null', api.parsePreviewEtag ? api.parsePreviewEtag(null, null) === null : false);
}

// 2) 四类预览都含指纹行（图片/视频/下载走 Range 轻量请求，文本复用响应头）
for (const [kind, name, marker] of [
  ['图片', 'a.png', '<img'],
  ['视频', 'a.mp4', '<video'],
  ['下载链接', 'a.zip', '下载查看'],
]) {
  const calls = [];
  const api = makeCtx(async (url, opts) => { calls.push(opts); return resp({ status: 206, etag: ETAG1, contentRange: 'bytes 0-0/1234' }); });
  const box = makeBox();
  api.previewInto(box, 'dir/' + name, name);
  await tick();
  check(kind + '预览含指纹行(ETag/大小/修改时间)', box.innerHTML.includes('版本指纹') && box.innerHTML.includes('1234-1765400000000') && box.innerHTML.includes('1234 字节') && box.innerHTML.includes('修改时间'));
  check(kind + '预览原内容不阻断', box.innerHTML.includes(marker));
  check(kind + '取指纹用 Range bytes=0-0 轻量请求', calls.length === 1 && calls[0] && calls[0].headers && calls[0].headers.Range === 'bytes=0-0');
  check(kind + '首次预览不显示更新提示', !box.innerHTML.includes('文件已更新'));
}
{
  const calls = [];
  const api = makeCtx(async (url, opts) => { calls.push(opts); return resp({ etag: ETAG1, text: 'hello 文本' }); });
  const box = makeBox();
  api.previewInto(box, 'dir/a.txt', 'a.txt');
  await tick();
  check('文本预览含指纹行且正文显示', box.innerHTML.includes('版本指纹') && box.innerHTML.includes('1234-1765400000000') && box.innerHTML.includes('hello 文本'));
  check('文本取指纹不多发请求(仅一次 fetch 且无 Range)', calls.length === 1 && !(calls[0] && calls[0].headers && calls[0].headers.Range));
}

// 3) 指纹变化出提示、不变不出
{
  let etag = ETAG1;
  const api = makeCtx(async () => resp({ status: 206, etag, contentRange: 'bytes 0-0/1234' }));
  const box = makeBox();
  api.previewInto(box, 'dir/a.png', 'a.png'); await tick();
  check('变化场景首次无提示', !box.innerHTML.includes('文件已更新'));
  api.previewInto(box, 'dir/a.png', 'a.png'); await tick();
  check('指纹不变不显示提示', !box.innerHTML.includes('文件已更新'));
  etag = ETAG2;
  api.previewInto(box, 'dir/a.png', 'a.png'); await tick();
  check('指纹变化显示「文件已更新（指纹已变化）」', box.innerHTML.includes('文件已更新（指纹已变化）') && box.innerHTML.includes('2345-1765403600000'));
}

// 4) 取指纹失败显示未知且预览不阻断（图片 404 / 下载网络错 / 文本无 ETag）
{
  const api = makeCtx(async () => resp({ ok: false, status: 404 }));
  const box = makeBox();
  api.previewInto(box, 'dir/a.png', 'a.png'); await tick();
  check('图片取指纹 404 显示未知且 img 仍在', box.innerHTML.includes('版本指纹未知') && box.innerHTML.includes('<img'));
}
{
  const api = makeCtx(async () => { throw new Error('network'); });
  const box = makeBox();
  api.previewInto(box, 'dir/a.zip', 'a.zip'); await tick();
  check('下载取指纹网络错显示未知且链接仍在', box.innerHTML.includes('版本指纹未知') && box.innerHTML.includes('下载查看'));
}
{
  const api = makeCtx(async () => resp({ etag: null, text: '正文还在' }));
  const box = makeBox();
  api.previewInto(box, 'dir/a.md', 'a.md'); await tick();
  check('文本无 ETag 显示未知且正文仍在', box.innerHTML.includes('版本指纹未知') && box.innerHTML.includes('正文还在'));
}

console.log(`\n${pass} 通过 / ${fail} 失败（共 ${pass + fail} 项）console=${htmlPath}`);
assert.equal((fail ? 1 : 0), 0, "[#1911 harness] process.exit adapted to assert");

}]);

// ===== section: test_console_quota_alert.mjs (framework) =====
const __missing1911_test_console_quota_alert_mjs = ["../server-quota-alert.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_quota_alert_mjs ? describe.skip : describe)("test_console_quota_alert.mjs [#1911 retired: historical fixture missing]", async () => {
// tests/test_console_quota_alert.mjs — 共享区文件数配额监控告警（任务 #640）。
// 在 server-quota-alert.mjs（v68 全本 + 配额告警）上跑桩数据断言：
// 不起服务端、不联网、不动现网文件；GHOSTBUS_DATA 指向临时夹具文件，
// computeAlerts 每次现读该文件，所以改写夹具即可换文件数。
// 运行：node --test tests/test_console_quota_alert.mjs
// （从 task-640 目录；只需 Node.js 标准库）
//
// 覆盖（10 项）：
//   1. 80% 触发 warning；2. 95% 触发 critical；3. 低于阈值不触发
//   （含现网 1009/2000 约 50% 不触发）；4. 恰好 80%/95% 边界；
//   5. 指纹带当前计数；6. 清除后计数再涨可复发（同一计数不重复推）；
//   7. 上限取自配置而非写死（GHOSTBUS_MAX_FILES=100 时 80 个文件即 warning）；
//   8. 告警带 fileCount/fileMax/filePct 数值字段；
//   9. files 为空或缺失时不报警；10. 现有告警无回归（同夹具下新旧模块
//   除 workspace-quota 外告警集完全一致）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, "..", "server-quota-alert.mjs");
const BASELINE = path.join(HERE, "..", "server-v68.mjs");
const CLEARS_FILE = path.join(HERE, "..", "alerts-cleared.json");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-640-quota-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

// 夹具：一个在岗成员（不触发 member-silent）、一个排队超时的任务
// （触发 task-queued-long，供回归比对用）；其余段为空。
function writeData(fileCount) {
  const files = {};
  for (let i = 0; i < fileCount; i++)
    files[`task-${String(i).padStart(4, "0")}/note.txt`] = {
      text: "x", updatedBy: "worker-02",
      updatedAt: "2026-12-08T04:00:00.000Z", history: [],
    };
  const now = new Date().toISOString();
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 1,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: now },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: now },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: now },
    ],
    tasks: [{ id: 1, title: "old queued", body: "", from: "chovy",
      assignee: "worker-01", priority: "normal", status: "queued",
      needsApproval: false, approvedBy: null, claimedBy: null,
      claimExpiresAt: null, result: null, comments: [], blockedBy: [],
      createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z",
      history: [{ at: "2026-12-08T00:00:00.000Z", by: "chovy", action: "created" }] }],
    messages: [], events: [], files,
  }));
  return files;
}

process.env.GHOSTBUS_DATA = dataFile;
delete process.env.GHOSTBUS_MAX_FILES;
delete process.env.GHOSTBUS_QUOTA_WARN_PCT;
delete process.env.GHOSTBUS_QUOTA_CRIT_PCT;

const mod = await import(pathToFileURL(SERVER).href);
const { computeAlerts, alertFingerprint, visibleAlerts } = mod;

function quotaAlerts(alerts) {
  return alerts.filter((a) => a.kind === "workspace-quota");
}

test("80% 触发 warning（1600/2000）", () => {
  writeData(1600);
  const { alerts } = computeAlerts();
  const q = quotaAlerts(alerts);
  assert.equal(q.length, 1);
  assert.equal(q[0].level, "warning");
  assert.equal(q[0].fileCount, 1600);
  assert.equal(q[0].fileMax, 2000);
  assert.equal(q[0].filePct, 80);
});

test("95% 触发 critical（1900/2000），且只报一条配额告警", () => {
  writeData(1900);
  const { alerts } = computeAlerts();
  const q = quotaAlerts(alerts);
  assert.equal(q.length, 1);
  assert.equal(q[0].level, "critical");
  assert.equal(q[0].fileCount, 1900);
  assert.equal(q[0].filePct, 95);
});

test("低于阈值不触发：1599 个文件无配额告警，现网 1009/2000（约 50%）不触发", () => {
  writeData(1599);
  assert.equal(quotaAlerts(computeAlerts().alerts).length, 0);
  writeData(1009);
  assert.equal(quotaAlerts(computeAlerts().alerts).length, 0);
});

test("恰好 80% 报 warning、恰好 95% 报 critical；1899 个文件仍是 warning", () => {
  writeData(1600);
  assert.equal(quotaAlerts(computeAlerts().alerts)[0].level, "warning");
  writeData(1899);
  assert.equal(quotaAlerts(computeAlerts().alerts)[0].level, "warning");
  writeData(1900);
  assert.equal(quotaAlerts(computeAlerts().alerts)[0].level, "critical");
});

test("指纹带当前计数：warning:workspace-quota:console:1600", () => {
  writeData(1600);
  const q = quotaAlerts(computeAlerts().alerts)[0];
  assert.equal(q.fingerprint, "warning:workspace-quota:console:1600");
  assert.equal(alertFingerprint(q), "warning:workspace-quota:console:1600");
  writeData(1900);
  const c = quotaAlerts(computeAlerts().alerts)[0];
  assert.equal(c.fingerprint, "critical:workspace-quota:console:1900");
});

test("清除后计数再涨可复发：清掉 1600 的指纹后 1650 重新出现，1600 本身仍被抑制", () => {
  writeData(1600);
  const old = quotaAlerts(computeAlerts().alerts)[0];
  fs.writeFileSync(CLEARS_FILE, JSON.stringify([{
    fingerprint: old.fingerprint, level: old.level, kind: old.kind,
    agent: old.agent, taskId: null, title: old.title,
    clearedAt: new Date().toISOString(), clearedBy: "test",
    clearedHow: "manual",
  }]));
  try {
    // 同一计数：仍被清除记录抑制。
    assert.equal(visibleAlerts(computeAlerts().alerts)
      .filter((a) => a.kind === "workspace-quota").length, 0);
    // 计数再涨：新指纹，不被旧清除记录抑制，重新出现。
    writeData(1650);
    const again = visibleAlerts(computeAlerts().alerts)
      .filter((a) => a.kind === "workspace-quota");
    assert.equal(again.length, 1);
    assert.equal(again[0].fingerprint, "warning:workspace-quota:console:1650");
  } finally {
    fs.unlinkSync(CLEARS_FILE);
  }
});

test("上限取自配置而非写死：GHOSTBUS_MAX_FILES=100 时 80 个文件即 warning、95 个即 critical", async () => {
  process.env.GHOSTBUS_MAX_FILES = "100";
  const cfg = await import(pathToFileURL(SERVER).href + "?max=100");
  try {
    writeData(80);
    const w = cfg.computeAlerts().alerts.filter((a) => a.kind === "workspace-quota");
    assert.equal(w.length, 1);
    assert.equal(w[0].level, "warning");
    assert.equal(w[0].fileMax, 100);
    writeData(95);
    const c = cfg.computeAlerts().alerts.filter((a) => a.kind === "workspace-quota");
    assert.equal(c.length, 1);
    assert.equal(c[0].level, "critical");
    writeData(79);
    assert.equal(cfg.computeAlerts().alerts
      .filter((a) => a.kind === "workspace-quota").length, 0);
  } finally {
    delete process.env.GHOSTBUS_MAX_FILES;
  }
});

test("告警带 fileCount/fileMax/filePct 数值字段，标题含计数与上限", () => {
  writeData(1700);
  const q = quotaAlerts(computeAlerts().alerts)[0];
  assert.equal(q.fileCount, 1700);
  assert.equal(q.fileMax, 2000);
  assert.equal(q.filePct, 85);
  assert.match(q.title, /1700\/2000/);
  assert.equal(typeof q.detail, "string");
});

test("files 为空或缺失时不报警", () => {
  writeData(0);
  assert.equal(quotaAlerts(computeAlerts().alerts).length, 0);
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 1, agents: [], tasks: [], messages: [], events: [],
  }));
  assert.equal(quotaAlerts(computeAlerts().alerts).length, 0);
});

test("现有告警无回归：同夹具下新旧模块除 workspace-quota 外告警集完全一致", async () => {
  const base = await import(pathToFileURL(BASELINE).href);
  for (const n of [0, 1009, 1600, 1900]) {
    writeData(n);
    const strip = (list) => list.filter((a) => a.kind !== "workspace-quota")
      .map((a) => [a.level, a.kind, a.agent, a.title, a.fingerprint]);
    assert.deepEqual(strip(computeAlerts().alerts), strip(base.computeAlerts().alerts),
      `fileCount=${n} 时旧告警不一致`);
  }
});

});

// ===== section: test_console_rate_limit_904.mjs (script) =====
__live1911.push(["test_console_rate_limit_904.mjs", async () => {
// 任务 #904 新测试：控制台写接口尝试限速（429＋审计）
// 用法（总管独立复跑）：在 task-904/ 目录下执行
//   node tests/test_console_rate_limit_904.mjs
// 基线对照：CONSOLE_SERVER_FILE=<基线 server.mjs 路径> node tests/test_console_rate_limit_904.mjs
//   （同一套测试对基线 v112 应至少 3 项失败：限速导出缺失、第 11 次不回 429、
//    无 write.rate-limit 审计等。交付版应全过。）
// 只依赖同目录上级 server.mjs；服务端在临时目录中以随机空闲端口启动
// （127.0.0.1），数据/审计/工作区均为夹具，不碰现网、不连中转
// （中转/fleet-ws 地址指向 127.0.0.1:9 立即拒绝），不用现网令牌
// （写鉴权 CONSOLE_WRITE_AUTH=off，限速在鉴权之前判定、不依赖令牌）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TASK_DIR = path.dirname(HERE);
const CONSOLE_SERVER = path.join(TASK_DIR, "console", "server.mjs");
const SERVER_FILE = process.env.CONSOLE_SERVER_FILE
  ? path.resolve(process.env.CONSOLE_SERVER_FILE)
  : (fs.existsSync(CONSOLE_SERVER) ? CONSOLE_SERVER : path.join(TASK_DIR, "server.mjs"));

const STUB_WRITEBACK = `export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }
function writeUsageFile() {}
`;
const NOW_ISO = new Date().toISOString();
const FIXTURE_DATA = JSON.stringify({ agents: [{ name: "worker-01", role: "worker",
  lastSeenAt: NOW_ISO, joinedAt: NOW_ISO }],
  tasks: [], messages: [], events: [], files: {}, seq: 0 });

// 全部 31 个写接口（方法＋路径）：W1–W29（WRITE_ROUTES，W29=/api/message/send，#945 新增，
// 已入 WRITE_ROUTES 故自动进限速清单；#952 核实非真缺口，旧期望 30 过期）＋ ws/trash 两条。
const WRITE_ROUTES_31 = [
  ["POST", "/api/review"], ["POST", "/api/review/bulk"],
  ["POST", "/api/review/owner-decision"], ["POST", "/api/gate/1/release"],
  ["POST", "/api/channel/send"], ["POST", "/api/channel/x/thread/1/reply"],
  ["POST", "/api/auto-reassign/toggle"], ["POST", "/api/auto-reassign/run"],
  ["POST", "/api/usage/nudge"], ["POST", "/api/usage/auto-nudge/run"],
  ["POST", "/api/claim-silence-nudge/run"], ["POST", "/api/alerts/silence"],
  ["DELETE", "/api/alerts/silence"], ["POST", "/api/alerts/clear"],
  ["POST", "/api/member/dispatch-pause"], ["POST", "/api/profiles"],
  ["POST", "/api/soul"], ["POST", "/api/soul/dispatch"],
  ["POST", "/api/soul/receipt"], ["POST", "/api/avatar"],
  ["POST", "/api/templates"], ["DELETE", "/api/templates"],
  ["PATCH", "/api/templates/1"], ["POST", "/api/templates/1/dispatch"],
  ["POST", "/api/tasks/bulk"], ["POST", "/api/tasks/1/reassign"],
  ["POST", "/api/ws/upload"], ["POST", "/api/ws/cleanup"],
  ["POST", "/api/message/send"],
  ["POST", "/api/ws/trash/restore"], ["DELETE", "/api/ws/trash"],
];

let failures = 0, passes = 0;
function check(name, ok, detail) {
  if (ok) { passes++; console.log(`PASS ${name}`); }
  else { failures++; console.log(`FAIL ${name}${detail ? " — " + detail : ""}`); }
}

function makeRunDir(serverSrc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "console-904-"));
  fs.writeFileSync(path.join(dir, "server.mjs"), serverSrc);
  fs.writeFileSync(path.join(dir, "server-usage-nudge-writeback.mjs"), STUB_WRITEBACK);
  fs.writeFileSync(path.join(dir, "console.html"), "<!doctype html><html><body>stub</body></html>");
  fs.writeFileSync(path.join(dir, "ghostbus-data.json"), FIXTURE_DATA);
  fs.mkdirSync(path.join(dir, "wsroot"));
  fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
  fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");
  fs.writeFileSync(path.join(dir, "fleet-ws-token.txt"), "test-fleet-ws-token");
  return dir;
}
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
async function startServer(dir, extraEnv = {}) {
  const port = await freePort();
  const logFile = fs.openSync(path.join(dir, "server.log"), "w");
  const child = spawn("node", ["server.mjs"], { cwd: dir, stdio: ["ignore", logFile, logFile],
    env: { ...process.env,
      FLEET_CONSOLE_PORT: String(port), FLEET_CONSOLE_HOST: "127.0.0.1",
      GHOSTBUS_DATA: path.join(dir, "ghostbus-data.json"),
      FLEET_WS_ROOT: path.join(dir, "wsroot"),
      FLEET_WS_URL: "http://127.0.0.1:9",
      GHOSTBUS_MCP_URL: "http://127.0.0.1:9/mcp",
      RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
      FLEET_WS_TOKEN_FILE: path.join(dir, "fleet-ws-token.txt"),
      FLEET_CONSOLE_REVIEWS: path.join(dir, "reviews.json"),
      FLEET_CONSOLE_GATE_RELEASES: path.join(dir, "gate-releases.json"),
      CONSOLE_WRITE_AUTH: "off", ...extraEnv } });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try { const r = await fetch(base + "/", { signal: AbortSignal.timeout(2000) });
      if (r.status === 200) return { child, base, dir }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  const log = fs.readFileSync(path.join(dir, "server.log"), "utf8").slice(-2000);
  child.kill("SIGKILL");
  throw new Error(`server did not start: ${log}`);
}
async function stopServer(srv) {
  if (!srv) return;
  srv.child.kill("SIGTERM");
  await new Promise((r) => { srv.child.once("exit", r); setTimeout(r, 3000); });
}
async function req(base, method, p, body) {
  const headers = {};
  let b;
  if (body !== undefined) { headers["Content-Type"] = "application/json"; b = JSON.stringify(body); }
  const r = await fetch(base + p, { method, headers, body: b, signal: AbortSignal.timeout(10000) });
  return { status: r.status, text: await r.text(), retryAfter: r.headers.get("retry-after") };
}
function readAudit(dir) {
  try { const v = JSON.parse(fs.readFileSync(path.join(dir, "audit.json"), "utf8"));
    return Array.isArray(v) ? v : []; } catch { return []; }
}

// ---------- 单元检查（纯函数，不起服） ----------
const serverSrc = fs.readFileSync(SERVER_FILE, "utf8");
const unitDir = makeRunDir(serverSrc);
const unit = await import(path.join(unitDir, "server.mjs"));
const has = (n) => typeof unit[n] === "function";

check("U1 限速清单覆盖全部 31 个写接口、排除读接口",
  has("isRateLimitedWriteRoute")
  && WRITE_ROUTES_31.every(([m, p]) => unit.isRateLimitedWriteRoute(m, p))
  && unit.RATE_LIMIT_WRITE_ROUTES.length === 31
  && !unit.isRateLimitedWriteRoute("GET", "/api/review")
  && !unit.isRateLimitedWriteRoute("GET", "/api/alerts/silence")
  && !unit.isRateLimitedWriteRoute("GET", "/api/ws/trash")
  && !unit.isRateLimitedWriteRoute("GET", "/api/message/send")
  && !unit.isRateLimitedWriteRoute("POST", "/api/unknown")
  && !unit.isRateLimitedWriteRoute("OPTIONS", "/api/review"),
  has("isRateLimitedWriteRoute") ? `routes=${unit.RATE_LIMIT_WRITE_ROUTES?.length}` : "导出缺失");

check("U2 常量 RATE_LIMIT_MAX=10、RATE_LIMIT_WINDOW_MS=60000",
  unit.RATE_LIMIT_MAX === 10 && unit.RATE_LIMIT_WINDOW_MS === 60000,
  `${unit.RATE_LIMIT_MAX}/${unit.RATE_LIMIT_WINDOW_MS}`);

{
  // 第 10 次放行、第 11 次拒绝、429 判定带 retryAfterSec
  let ok = false, detail = "导出缺失";
  if (has("checkWriteRateLimit")) {
    const store = new Map(); const t0 = 1_000_000;
    const rs = Array.from({ length: 11 }, (_, i) =>
      unit.checkWriteRateLimit(store, "1.2.3.4", t0 + i * 1000, { max: 10, windowMs: 60000 }));
    ok = rs.slice(0, 10).every((r) => r.allowed) && rs[9].count === 10
      && !rs[10].allowed && rs[10].count === 11
      && Number.isInteger(rs[10].retryAfterSec) && rs[10].retryAfterSec >= 1
      && rs[10].retryAfterSec <= 60;
    detail = JSON.stringify(rs[10]);
  }
  check("U3 第 10 次放行、第 11 次拒绝且 retryAfterSec 为 1–60 整数秒", ok, detail);
}
{
  // 窗口过期后恢复放行（滑动窗口：最旧一条过期即腾位）
  let ok = false, detail = "导出缺失";
  if (has("checkWriteRateLimit")) {
    const store = new Map(); const t0 = 2_000_000;
    for (let i = 0; i < 10; i++)
      unit.checkWriteRateLimit(store, "1.2.3.4", t0 + i * 1000, { max: 10, windowMs: 60000 });
    const blocked = unit.checkWriteRateLimit(store, "1.2.3.4", t0 + 10000, { max: 10, windowMs: 60000 });
    const after = unit.checkWriteRateLimit(store, "1.2.3.4", t0 + 60001, { max: 10, windowMs: 60000 });
    ok = !blocked.allowed && after.allowed;
    detail = `blocked=${blocked.allowed} after=${after.allowed}`;
  }
  check("U4 窗口过期后恢复放行", ok, detail);
}
{
  // 不同地址互不影响；IPv4-mapped IPv6 与 IPv4 同桶
  let ok = false, detail = "导出缺失";
  if (has("checkWriteRateLimit") && has("normalizeRateLimitIp")) {
    const store = new Map(); const t0 = 3_000_000;
    for (let i = 0; i < 10; i++)
      unit.checkWriteRateLimit(store, "::ffff:1.2.3.4", t0 + i, { max: 10, windowMs: 60000 });
    const sameBucket = unit.checkWriteRateLimit(store, "1.2.3.4", t0 + 20, { max: 10, windowMs: 60000 });
    const other = unit.checkWriteRateLimit(store, "5.6.7.8", t0 + 20, { max: 10, windowMs: 60000 });
    ok = !sameBucket.allowed && other.allowed && other.count === 1
      && unit.normalizeRateLimitIp(" ::FFFF:1.2.3.4 ") === "1.2.3.4";
    detail = `same=${sameBucket.allowed} other=${other.allowed}`;
  }
  check("U5 不同地址互不影响、::ffff: 与 IPv4 同桶", ok, detail);
}
{
  // 环境变量覆盖阈值、非法值回退默认
  let ok = false, detail = "导出缺失";
  if (has("resolveRateLimitConfig")) {
    const a = unit.resolveRateLimitConfig({ CONSOLE_RATE_LIMIT_MAX: "3", CONSOLE_RATE_LIMIT_WINDOW_MS: "5000" });
    const b = unit.resolveRateLimitConfig({ CONSOLE_RATE_LIMIT_MAX: "abc", CONSOLE_RATE_LIMIT_WINDOW_MS: "-1" });
    const c = unit.resolveRateLimitConfig({ CONSOLE_RATE_LIMIT_MAX: "2.5", CONSOLE_RATE_LIMIT_WINDOW_MS: "" });
    const d = unit.resolveRateLimitConfig({});
    ok = a.max === 3 && a.windowMs === 5000 && b.max === 10 && b.windowMs === 60000
      && c.max === 10 && c.windowMs === 60000 && d.max === 10 && d.windowMs === 60000;
    detail = JSON.stringify({ a, b, c, d });
  }
  check("U6 环境变量覆盖阈值、非法值回退默认", ok, detail);
}
{
  // 审计记录被调用（桩）：超限时 enforce 调 audit，动作含 rate-limit，
  // 记来源/路径/次数，不记令牌；响应 429 体含 error 与 retryAfterSec
  let ok = false, detail = "导出缺失";
  if (has("enforceWriteRateLimit")) {
    const audits = [];
    const mkRes = () => ({ status: null, headers: null, body: "",
      writeHead(s, h) { this.status = s; this.headers = h; },
      end(b) { this.body = b || ""; } });
    const store = new Map(); const t0 = 4_000_000;
    const reqStub = { method: "POST", socket: { remoteAddress: "::ffff:9.9.9.9" },
      headers: { "x-console-token": "secret-token-value" } };
    let allowedCount = 0;
    for (let i = 0; i < 10; i++) {
      if (unit.enforceWriteRateLimit(reqStub, mkRes(), "/api/review",
        { now: t0 + i, store, config: { max: 10, windowMs: 60000 },
          audit: (...a) => audits.push(a) })) allowedCount++;
    }
    const res11 = mkRes();
    const r11 = unit.enforceWriteRateLimit(reqStub, res11, "/api/review",
      { now: t0 + 10, store, config: { max: 10, windowMs: 60000 },
        audit: (...a) => audits.push(a) });
    const body = JSON.parse(res11.body || "{}");
    ok = allowedCount === 10 && r11 === false && res11.status === 429
      && typeof body.error === "string" && body.error.includes("rate limit")
      && Number.isInteger(body.retryAfterSec)
      && audits.length === 1 && String(audits[0][0]).includes("rate-limit")
      && String(audits[0][2]).includes("9.9.9.9")
      && String(audits[0][2]).includes("/api/review")
      && String(audits[0][2]).includes("11")
      && !JSON.stringify(audits).includes("secret-token-value");
    detail = `allowed=${allowedCount} status=${res11.status} audits=${JSON.stringify(audits)}`;
  }
  check("U7 超限调审计（桩）记来源/路径/次数不记令牌、429 体含 retryAfterSec", ok, detail);
}
{
  // 过期条目清理：窗口全过期后旧桶被删，不无限涨
  let ok = false, detail = "导出缺失";
  if (has("checkWriteRateLimit")) {
    const store = new Map(); const t0 = 5_000_000;
    unit.checkWriteRateLimit(store, "1.1.1.1", t0, { max: 10, windowMs: 60000 });
    unit.checkWriteRateLimit(store, "2.2.2.2", t0 + 120000, { max: 10, windowMs: 60000 });
    ok = !store.has("1.1.1.1") && store.get("2.2.2.2").length === 1;
    detail = `keys=${[...store.keys()].join(",")}`;
  }
  check("U8 过期条目清理（旧桶删除）", ok, detail);
}

// ---------- 集成检查（真实起服，随机端口） ----------
{
  const dir = makeRunDir(serverSrc);
  const srv = await startServer(dir);
  try {
    // 读请求不计数：先连打 15 次读，再打写，前 10 次写仍放行到业务（400）
    let readsOk = true;
    for (let i = 0; i < 15; i++) {
      const r = await req(srv.base, "GET", "/api/alerts/silence");
      if (r.status !== 200) readsOk = false;
    }
    const writes = [];
    for (let i = 0; i < 11; i++) writes.push(await req(srv.base, "POST", "/api/review", {}));
    check("T1 读请求不计数（15 次读后写仍可打满 10 次）且第 10 次写放行到业务 400",
      readsOk && writes.slice(0, 10).every((r) => r.status === 400),
      writes.map((r) => r.status).join(","));
    let body11 = {};
    try { body11 = JSON.parse(writes[10].text); } catch { /* not json */ }
    check("T2 第 11 次写回 429，体含 error 与 retryAfterSec、带 Retry-After 头",
      writes[10].status === 429 && typeof body11.error === "string"
      && body11.error.includes("rate limit")
      && Number.isInteger(body11.retryAfterSec) && body11.retryAfterSec >= 1
      && writes[10].retryAfter === String(body11.retryAfterSec),
      `${writes[10].status} ${writes[10].text}`);
    const readAfter = await req(srv.base, "GET", "/api/alerts/silence");
    check("T3 超限后读请求仍不受限（200）", readAfter.status === 200, `${readAfter.status}`);
    const audit = readAudit(dir).filter((e) => String(e.action).includes("rate-limit"));
    check("T4 超限记审计 write.rate-limit（来源/路径/次数齐全）",
      audit.length === 1 && audit[0].action === "write.rate-limit"
      && String(audit[0].detail).includes("127.0.0.1")
      && String(audit[0].detail).includes("/api/review")
      && String(audit[0].detail).includes("11"),
      JSON.stringify(audit));
  } finally { await stopServer(srv); }
}
{
  // 环境变量覆盖（集成）：MAX=2 时第 3 次写 429；未进鉴权清单的
  // DELETE /api/ws/trash 同样计数（与 POST /api/review 同桶累计）
  const dir = makeRunDir(serverSrc);
  const srv = await startServer(dir, { CONSOLE_RATE_LIMIT_MAX: "2" });
  try {
    const r1 = await req(srv.base, "POST", "/api/review", {});
    const r2 = await req(srv.base, "DELETE", "/api/ws/trash?id=nonexistent-904");
    const r3 = await req(srv.base, "POST", "/api/review", {});
    check("T5 环境变量 MAX=2 生效且 ws/trash 写接口同桶计数（第 3 次 429）",
      r1.status !== 429 && r2.status !== 429 && r3.status === 429,
      `${r1.status},${r2.status},${r3.status}`);
  } finally { await stopServer(srv); }
}

console.log(`\n结果：${passes} 通过，${failures} 失败。`);
assert.equal((failures ? 1 : 0), 0, "[#1911 harness] process.exit adapted to assert");

}]);

// ===== section: test_console_review_bulk.mjs (framework) =====
const __missing1911_test_console_review_bulk_mjs = ["../server-review-bulk.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_review_bulk_mjs ? describe.skip : describe)("test_console_review_bulk.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_review_bulk.mjs — 批量评审服务端（任务 #436）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-review-bulk.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假中转维护任务留言
// 状态，可模拟写回超时（先落留言、12 秒后才回包，服务端 busCall 10 秒
// 到时断开）、指定任务写回失败未落地。
// 覆盖：批量过审两件各 1 条留言、连续批量两次不重复（含同一批内重复
// 任务号）、驳回带原因、空 ids 回 400、超 50 回 400、decision 非法回
// 400、驳回无原因回 400、单项失败不中断其余、写回失败单项记 error、
// 每项审计加一条 review.bulk 汇总、单条 /api/review 回归、批量写回
// 超时读回确认、diff 范围只动批量相关处。
// 运行：node --test tests/test_console_review_bulk.mjs
// （与 server-review-bulk.mjs、server-v46.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();

// 假中转任务状态：id -> { id, status, comments: [{by, body, at}] }
const fakeTasks = new Map();
function resetFake(ids) {
  fakeTasks.clear();
  for (const id of ids) fakeTasks.set(id, { id, status: "done", comments: [] });
}
let commentMode = "ok"; // ok | timeout
let failCommentIds = new Set();
let listFail = false;
const busCalls = [];
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const reply = (obj) => {
      try {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result: obj }));
      } catch {}
    };
    if (name === "bus_list_tasks") {
      if (listFail) return reply({ isError: true, content: [{ text: "list failed" }] });
      return reply({ content: [{ text: JSON.stringify(
        { tasks: [...fakeTasks.values()] }) }] });
    }
    if (name === "bus_comment_task") {
      if (failCommentIds.has(Number(args.id))) {
        return reply({ isError: true, content: [{ text: "comment failed" }] });
      }
      const t = fakeTasks.get(Number(args.id));
      if (t) t.comments.push({ by: args.agent, body: args.body, at: NOW });
      if (commentMode === "timeout") {
        // 留言已落地，响应 12 秒后才回：服务端 busCall 10 秒超时先断开。
        res.on("error", () => {});
        setTimeout(() => reply({ content: [{ text: JSON.stringify({ ok: true }) }] }), 12000);
        return;
      }
      return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
    }
    return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-436-review-bulk-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const auditFile = path.join(tmp, "audit.json");
const fixture = JSON.parse(fs.readFileSync(
  path.join(HERE, "fixtures", "review-bulk-tasks.json"), "utf8"));

function makeData() {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: fixture.tasks,
    messages: [], events: [], files: {},
  };
}
function writeData() { fs.writeFileSync(dataFile, JSON.stringify(makeData())); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
function readAudit() {
  try { return JSON.parse(fs.readFileSync(auditFile, "utf8")); } catch { return []; }
}
function resetReviews() { fs.writeFileSync(reviewsFile, "{}"); }
function resetAudit() { fs.writeFileSync(auditFile, "[]"); }
function commentCalls() { return busCalls.filter((c) => c.name === "bus_comment_task"); }
function verdictCount(id, line) {
  const t = fakeTasks.get(id);
  if (!t) return 0;
  return t.comments.filter((c) => String(c.body || "").split("\n")[0].trim().startsWith(line)).length;
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function bulk(ids, decision, extra = {}) {
  return req("POST", "/api/review/bulk", { ids, decision, by: "总管", ...extra });
}
async function review(id, decision, extra = {}) {
  return req("POST", "/api/review", { id, decision, by: "总管", ...extra });
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  writeData();
  resetReviews();
  resetAudit();
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-review-bulk.mjs");
  fs.copyFileSync(path.join(ROOT, "server-review-bulk.mjs"), serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function resetAll(ids) {
  resetFake(ids);
  resetReviews();
  resetAudit();
  commentMode = "ok";
  failCommentIds = new Set();
  listFail = false;
}

test("1 批量过审两件：200，每项 ok 且 deduped=false，中转各 1 条留言，本地 2 条", async () => {
  resetAll([423, 424]);
  const before = commentCalls().length;
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 2);
  assert.deepEqual(r.json.results.map((x) => x.id), [423, 424]);
  assert.ok(r.json.results.every((x) => x.ok === true && x.deduped === false), JSON.stringify(r.json.results));
  assert.equal(commentCalls().length, before + 2);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 2);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["424"].status, "approved");
});

test("2 连续批量两次不重复：第二次每项 deduped=true，中转仍各 1 条；同一批内重复任务号也不写第二条", async () => {
  resetAll([423, 424]);
  const r1 = await bulk([423, 424], "approved");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const before = commentCalls().length;
  const r2 = await bulk([423, 424], "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.ok(r2.json.results.every((x) => x.ok === true && x.deduped === true), JSON.stringify(r2.json.results));
  assert.equal(commentCalls().length, before, "第二次批量不得再写回");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 2);
  const r3 = await bulk([423, 423], "approved");
  assert.equal(r3.status, 200, JSON.stringify(r3.json));
  assert.ok(r3.json.results.every((x) => x.ok === true && x.deduped === true), JSON.stringify(r3.json.results));
  assert.equal(commentCalls().length, before, "同一批内重复任务号不得写第二条");
  assert.equal(verdictCount(423, "评审：过审"), 1);
});

test("3 驳回带原因：每项写驳回留言，本地记 rejected 与原因", async () => {
  resetAll([425]);
  const r = await bulk([425], "rejected", { note: "质量不达标" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[0].deduped, false);
  assert.equal(verdictCount(425, "评审：驳回"), 1);
  assert.equal(readReviews()["425"].status, "rejected");
  assert.equal(readReviews()["425"].note, "质量不达标");
  const body = fakeTasks.get(425).comments[0].body;
  assert.ok(body.includes("原因：质量不达标"), body);
});

test("4 空 ids 回 400，不写回、不写本地、不记审计", async () => {
  resetAll([423]);
  const before = commentCalls().length;
  const r = await bulk([], "approved");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(Object.keys(readReviews()).length, 0);
  assert.equal(readAudit().filter((a) => a.action === "review.bulk").length, 0);
});

test("5 超 50 个回 400，不写回、不写本地", async () => {
  resetAll([423]);
  const ids = Array.from({ length: 51 }, (_, i) => 423 + (i % 8));
  const before = commentCalls().length;
  const r = await bulk(ids, "approved");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(Object.keys(readReviews()).length, 0);
});

test("6 decision 非法回 400，不写回", async () => {
  resetAll([423]);
  const before = commentCalls().length;
  const r = await bulk([423], "maybe");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(readReviews()["423"], undefined);
});

test("7 驳回无原因回 400，不写回、不写本地", async () => {
  resetAll([425]);
  const before = commentCalls().length;
  const r = await bulk([425], "rejected", { note: "  " });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(readReviews()["425"], undefined);
});

test("8 单项失败不中断其余：不存在的任务记 error，其余照常成功", async () => {
  resetAll([423]);
  const r = await bulk([999, 423], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 2);
  assert.equal(r.json.results[0].id, 999);
  assert.equal(r.json.results[0].ok, false);
  assert.equal(r.json.results[0].error, "task not done");
  assert.equal(r.json.results[1].ok, true);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["999"], undefined);
});

test("9 写回失败单项记 error 不中断其余：失败项不写本地，成功项照常", async () => {
  resetAll([423, 424]);
  failCommentIds = new Set([424]);
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[1].ok, false);
  assert.equal(r.json.results[1].deduped, false);
  assert.equal(r.json.results[1].error, "review write-back failed");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 0);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["424"], undefined);
  failCommentIds = new Set();
});

test("10 审计：每项写 review.approved，另记一条 review.bulk 汇总", async () => {
  resetAll([423, 424]);
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const audit = readAudit();
  assert.equal(audit.filter((a) => a.action === "review.approved").length, 2);
  const bulks = audit.filter((a) => a.action === "review.bulk");
  assert.equal(bulks.length, 1);
  assert.equal(bulks[0].target, "review:bulk");
  assert.ok(bulks[0].detail.includes("共 2 项"), bulks[0].detail);
  assert.ok(bulks[0].detail.includes("成功 2"), bulks[0].detail);
  const r2 = await bulk([999], "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  const bulks2 = readAudit().filter((a) => a.action === "review.bulk");
  assert.equal(bulks2.length, 2, "失败项在内的批量也应记汇总");
  assert.ok(bulks2[1].detail.includes("失败 1"), bulks2[1].detail);
});

test("11 单条回归：POST /api/review 仍回 200、响应与旧格式一致（无 ok 字段）", async () => {
  resetAll([426]);
  const r = await review(426, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.id, 426);
  assert.equal(r.json.status, "approved");
  assert.equal(r.json.deduped, false);
  assert.equal("ok" in r.json, false, "单条响应不应多出 ok 字段");
  assert.equal(verdictCount(426, "评审：过审"), 1);
  const r2 = await review(999, "approved");
  assert.equal(r2.status, 400, JSON.stringify(r2.json));
  const r3 = await review(426, "rejected", { note: "" });
  assert.equal(r3.status, 400, JSON.stringify(r3.json));
});

test("12 批量写回超时读回确认：留言已落地、响应 12 秒后才回，批量仍回 200 且 deduped=true", async () => {
  resetAll([424]);
  commentMode = "timeout";
  const t0 = Date.now();
  const r = await bulk([424], "approved");
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 9000, `超时路径应等满 10 秒 busCall 超时，实际 ${elapsed}ms`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[0].deduped, true);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  commentMode = "ok";
});

test("13 diff 只动批量相关处：去掉新增 helper、还原单条 handler 后与基线逐字节一致", () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, "server-review-bulk.mjs"), "utf8");
  const base = fs.readFileSync(path.join(ROOT, "server-v46.mjs"), "utf8");
  let reverted = serverSrc;
  // 去掉 #436 新增的 helper 块（注释 + 常量 + applyReview）。
  const hStart = reverted.indexOf("\n// 任务 #436：批量评审服务端");
  assert.ok(hStart >= 0, "helper 块未找到");
  const fnStart = reverted.indexOf("async function applyReview(id, decision, by, note) {", hStart);
  assert.ok(fnStart > hStart, "applyReview 未找到");
  const fnEnd = reverted.indexOf("\n}\n", fnStart);
  assert.ok(fnEnd > fnStart, "applyReview 结尾未找到");
  reverted = reverted.slice(0, hStart) + reverted.slice(fnEnd + 3);
  // 还原单条 handler：基线中从 const d = readData() 到 GET /api/review 之前
  // 的整段（旧单条后半段），替换改后文件中从 #436 注释到 GET handler 之前
  // 的整段（新单条后半段 + 整个批量 handler）。
  const postStart = base.indexOf('if (url.pathname === "/api/review" && req.method === "POST")');
  const oldMidStart = base.indexOf("      const d = readData();", postStart);
  const getStart = base.indexOf('  if (url.pathname === "/api/review") {', postStart);
  assert.ok(oldMidStart > 0 && getStart > oldMidStart, "基线 handler 边界未找到");
  const oldMiddle = base.slice(oldMidStart, getStart);
  const newStart = reverted.indexOf("      // 任务 #436：单条评审走共用流程 applyReview");
  const newEnd = reverted.indexOf('  if (url.pathname === "/api/review") {', newStart);
  assert.ok(newStart >= 0 && newEnd > newStart, "改后 handler 边界未找到");
  reverted = reverted.slice(0, newStart) + oldMiddle + reverted.slice(newEnd);
  assert.equal(reverted, base, "还原后与基线不一致：改动超出批量评审范围");
});

});

// ===== section: test_console_review_cancelled.mjs (framework) =====
const __missing1911_test_console_review_cancelled_mjs = ["../server-review-cancelled.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_review_cancelled_mjs ? describe.skip : describe)("test_console_review_cancelled.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_review_cancelled.mjs — 控制台评审已取消任务（任务 #663）。
// 基线 server-v71.mjs -> 改后 server-review-cancelled.mjs。
// 复用 #661 的桩 harness：假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实
// 改后服务端，起临时端口真实服务，发真实 HTTP 请求断言。
// 背景：控制台 POST /api/review 只认 done 状态的任务；#656 被自动改派取消后
// 总管已按实际产出验收通过（交付取回核对、全套测试通过），却走不了控制台评审，
// 评审记录与任务历史分在两处。修法：POST /api/review 允许对 cancelled 状态的
// 任务评审，请求须附总管核对证据 verifiedBy 与 evidence（如交付 sha256 与测试
// 结果）；本地 reviews.json 记 outcome approved-cancelled（与 approved 区分开）；
// 任务轨迹页（/api/task）显示该评审；无证据时回 400；done 任务路径不变（仍走
// 现有写回与 outcome）。写回中转与现有过审一致（任务上留「评审：过审」留言，
// 带总管核对说明）。只改评审相关处；不改自动改派、告警、用量代码；不部署。
// 覆盖：1 cancelled 带证据 200 且 outcome 为 approved-cancelled；
// 2 cancelled 无证据 400；3 cancelled 只有 verifiedBy、无 evidence 400；
// 4 cancelled 驳回 400（只接受过审）；5 done 照常（200、approved、无核对行）；
// 6 轨迹页 /api/task 显示该评审；7 重复评审写回只一条留言（deduped）；
// 8 GET /api/review 的 decided 含已取消过审任务、counts.approvedCancelled 为 1；
// 9 基线 v71 对照：同请求在基线返回 400 task not done（新行为失败）。
// 运行：node --test tests/test_console_review_cancelled.mjs
// （server-review-cancelled.mjs 在上一级目录；SERVER_UNDER_TEST 环境变量可指定
// 另一服务端文件，如基线 server-v71.mjs：用例 1/6/7/8/9 在基线分支中断言旧行为
// 400/无评审，其余用例两边行为一致；用例 1/6/7/8/9 的基线分支即对照新行为失败的证明。）
// 实测：改后服务端 9/9 通过；基线 v71 9 通过（用例 1/6/7/8/9 走基线分支断言旧行为）。
// （node:test，无外部依赖。）
// 任务 #727：挂起修复——原有 fetch 均无超时，被测服务接受连接但不响应时永久挂起
// （合跑 180 秒单文件超时杀掉，last_output 为 Promise resolution is still pending…）。
// 复现定位：黑洞服务（接受连接、永不响应）下，waitReady 与 req() 的无超时 fetch
// 均无限挂起、与合跑特征一致；修法只动本文件：所有 fetch 走 fetchWithTimeout
// （AbortSignal.timeout，超时即抛错），waitReady 加总时限，listen 加 error 拒绝，
// 停服等退出、3 秒不退改 SIGKILL。新增回归用例 10、11，原 9 项断言不动。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
// （总管 2026-12-09 19:49 轮在本文件内的临时重试已并入统一修法，不再单写。）
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const MIN = 60 * 1000;

// ---- 任务 #727：带超时的 fetch 与监听（挂起点快速失败） ----
// 单次请求超时 20 秒：正常请求 <1 秒，20 秒留足余量（含服务端写回重试）；
// waitReady 单次探测 2 秒、总时限 15 秒：冷启动慢也不超 15 秒即抛错。
const FETCH_TIMEOUT_MS = 20000;
const WAIT_READY_FETCH_MS = 2000;
const WAIT_READY_DEADLINE_MS = 15000;
async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const EVIDENCE = "交付 task-656/run_tests.py sha256 9cbda21c53b90e5c36525b32eecd35a749a09b1c7c56885fba3266af50fb8572；测试 10/10 通过";
const VERIFIED_BY = "总管";

// ---- 任务夹具 ----
function cancelledTask(id = 901) {
  return { id, title: "run_tests.py 逐文件跑有界并行", body: "交付 task-656/run_tests.py",
    assignee: "worker-01", claimedBy: "worker-01", status: "cancelled",
    createdAt: mins(120), updatedAt: mins(60), result: "交付 task-656/run_tests.py，全套测试通过",
    comments: [] };
}
function doneTask(id = 902) {
  return { id, title: "待评审任务", body: "已完成正文",
    assignee: "worker-01", claimedBy: "worker-01", status: "done",
    createdAt: mins(120), updatedAt: mins(60), result: "done ok", comments: [] };
}
function snapshotAgents() {
  return [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
  ];
}

// ---- 假中转：实时数据唯一来源（busTasks 即实时任务表） ----
const busCalls = [];
const busTasks = new Map();
function resetBus() { busCalls.length = 0; busTasks.clear(); }
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function commentsOf(id) { return busTasks.get(Number(id))?.comments || []; }
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    const errReply = (text) => done(
      { content: [{ type: "text", text }], isError: true });
    if (name === "bus_agents") { done(mcpResult({ agents: snapshotAgents() })); return; }
    if (name === "bus_list_tasks") {
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_inbox") { done(mcpResult({ messages: [] })); return; }
    if (name === "bus_sync") {
      done(mcpResult({ events: [], headSeq: 4411, truncated: false })); return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ by: args.agent, body: args.body, at: new Date().toISOString() });
      done(mcpResult({ ok: true })); return;
    }
    if (name === "bus_heartbeat") { done(mcpResult({ ok: true })); return; }
    if (name === "bus_send") { done(mcpResult({ ok: true })); return; }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：其余回空列表 ----
const ws = http.createServer((req, res) => {
  req.on("data", () => {});
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-663-review-cancelled-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

async function req(method, p, body) {
  const r = await fetchWithTimeout(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function postReview(input) { return req("POST", "/api/review", input); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
async function waitReady(base = BASE, { fetchMs = WAIT_READY_FETCH_MS, deadlineMs = WAIT_READY_DEADLINE_MS } = {}) {
  const deadline = Date.now() + deadlineMs;
  for (;;) {
    try {
      const r = await fetchWithTimeout(base + "/api/templates", {}, fetchMs);
      if (r.ok) return;
    } catch { /* 未起或探测超时，继续轮询直至总时限 */ }
    if (Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-review-cancelled.mjs"),
    path.join(HERE, "server-review-cancelled.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-review-cancelled.mjs not found next to tests/");
}
function isBaselineServer() {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  return !src.includes("approved-cancelled");
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      FLEET_CONSOLE_REVIEWS: reviewsFile,
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-fleet-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  if (c.exitCode !== null) return; // 子进程已退出，无需等
  const exited = new Promise((resolve) => c.once("exit", resolve));
  c.kill("SIGTERM");
  const died = await Promise.race([
    exited.then(() => true),
    new Promise((r) => setTimeout(() => r(false), 3000)),
  ]);
  if (!died) c.kill("SIGKILL"); // 3 秒不退出则强制杀，不让进程因管道句柄滞留
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740，统一修法）。
  await listenStubsWithRetry([bus, ws],
    () => ({ PORT, BUS_PORT, WS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(resolveServerSource(), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function setData(tasks, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 4400, agents: snapshotAgents(), tasks, messages: [], events, files: {},
  }));
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  const nowMs = Date.now();
  fs.utimesSync(dataFile, new Date(nowMs - 65 * MIN), new Date(nowMs - 65 * MIN));
  fs.utimesSync(dataFile + ".journal", new Date(nowMs), new Date(nowMs));
}
function setup(tasks) {
  resetBus();
  fs.writeFileSync(reviewsFile, JSON.stringify({}));
  setData(tasks);
  for (const t of tasks) seedBusTask(t);
}
// 写回中转后会产生新事件、journal 更新，实时缓存才失效；测试里模拟这一步，
// 使 /api/task 的实时分支重新读中转（否则读到写回前的缓存任务，comments 为空）。
function bumpJournal() {
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  fs.utimesSync(dataFile + ".journal", new Date(), new Date());
}
const cancelledInput = (overrides = {}) => ({
  id: 901, decision: "approved", by: "总管", note: "总管已按实际产出验收通过",
  verifiedBy: VERIFIED_BY, evidence: EVIDENCE, ...overrides });

// 1. cancelled 带证据 200 且 outcome 为 approved-cancelled
test("1 已取消带证据过审：200、reviews.json 为 approved-cancelled、写回带总管核对", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.match(String(r.json?.error || ""), /task not done/, JSON.stringify(r.json));
    assert.equal(commentsOf(901).length, 0, "基线不得写回");
    assert.equal(readReviews()["901"], undefined, "基线不得写 reviews.json");
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved-cancelled", JSON.stringify(r.json));
  assert.equal(r.json.verifiedBy, VERIFIED_BY, JSON.stringify(r.json));
  assert.equal(r.json.evidence, EVIDENCE, JSON.stringify(r.json));
  assert.notEqual(r.json.status, "approved", "outcome 须与 approved 区分开");
  const rec = readReviews()["901"];
  assert.equal(rec.status, "approved-cancelled", JSON.stringify(rec));
  assert.equal(rec.verifiedBy, VERIFIED_BY, JSON.stringify(rec));
  assert.equal(rec.evidence, EVIDENCE, JSON.stringify(rec));
  assert.equal(commentsOf(901).length, 1, JSON.stringify(commentsOf(901)));
  assert.equal(commentsOf(901)[0].body.split("\n")[0], "评审：过审", JSON.stringify(commentsOf(901)));
  assert.match(commentsOf(901)[0].body, /总管核对/, JSON.stringify(commentsOf(901)));
  assert.match(commentsOf(901)[0].body, /9cbda21c53b90e5c36525b32eecd35a749a09b1c7c56885fba3266af50fb8572/, JSON.stringify(commentsOf(901)));
});

// 2. cancelled 无证据 400
test("2 已取消无证据：400、无写回、reviews.json 不变", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview({ id: 901, decision: "approved", by: "总管" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  // 基线：已取消任务在状态核对就被拦下，错误为 task not done；
  // 改后：通过状态核对后才校验证据，错误为 evidence 相关。
  assert.match(String(r.json?.error || ""),
    isBaselineServer() ? /task not done/ : /evidence/, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 3. cancelled 只有 verifiedBy、无 evidence 400
test("3 已取消只有核对人无证据文本：400、无写回", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput({ evidence: "   " }));
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.match(String(r.json?.error || ""),
    isBaselineServer() ? /task not done/ : /evidence/, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 4. cancelled 驳回 400（只接受过审）
test("4 已取消驳回：400、无写回、reviews.json 不变", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput({ decision: "rejected", note: "不行" }));
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 5. done 照常（200、approved、无核对行）
test("5 done 照常：200、outcome 仍为 approved、不要求证据", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview({ id: 902, decision: "approved", by: "总管", note: "好" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved", JSON.stringify(r.json));
  assert.equal(readReviews()["902"].status, "approved", JSON.stringify(readReviews()));
  assert.equal(readReviews()["902"].verifiedBy, undefined, "done 路径不记 verifiedBy");
  assert.equal(commentsOf(902).length, 1, JSON.stringify(commentsOf(902)));
  assert.equal(commentsOf(902)[0].body.split("\n")[0], "评审：过审", JSON.stringify(commentsOf(902)));
  assert.doesNotMatch(commentsOf(902)[0].body, /总管核对/, JSON.stringify(commentsOf(902)));
});

// 6. 轨迹页 /api/task 显示该评审
test("6 轨迹页显示评审：/api/task 的 review 为 approved-cancelled 且带证据", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    const tl = await req("GET", "/api/task?id=901");
    assert.equal(tl.status, 200, JSON.stringify(tl.json));
    assert.ok(!tl.json.review, "基线轨迹页无评审记录: " + JSON.stringify(tl.json.review));
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  bumpJournal();
  const tl = await req("GET", "/api/task?id=901");
  assert.equal(tl.status, 200, JSON.stringify(tl.json));
  assert.equal(tl.json.status, "cancelled", JSON.stringify(tl.json));
  assert.equal(tl.json.review.status, "approved-cancelled", JSON.stringify(tl.json.review));
  assert.equal(tl.json.review.verifiedBy, VERIFIED_BY, JSON.stringify(tl.json.review));
  assert.equal(tl.json.review.evidence, EVIDENCE, JSON.stringify(tl.json.review));
  assert.equal(tl.json.comments.length, 1, JSON.stringify(tl.json.comments));
  assert.match(tl.json.comments[0].body, /评审：过审/, JSON.stringify(tl.json.comments));
});

// 7. 重复评审写回只一条留言（deduped）
test("7 写回只一条留言：重复过审同一已取消任务时 deduped 且留言仍为 1 条", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.equal(commentsOf(901).length, 0, "基线不得写回");
    return;
  }
  const first = await postReview(cancelledInput());
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.deduped, false, JSON.stringify(first.json));
  const second = await postReview(cancelledInput());
  assert.equal(second.status, 200, JSON.stringify(second.json));
  assert.equal(second.json.deduped, true, "重复评审应去重: " + JSON.stringify(second.json));
  assert.equal(second.json.status, "approved-cancelled", JSON.stringify(second.json));
  assert.equal(commentsOf(901).length, 1, "写回只一条留言: " + JSON.stringify(commentsOf(901)));
});

// 8. GET /api/review 的 decided 含已取消过审任务
test("8 评审列表显示已取消过审：decided 含 901、counts.approvedCancelled 为 1", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    const list = await req("GET", "/api/review");
    assert.equal(list.status, 200, JSON.stringify(list.json));
    assert.ok(!list.json.decided.some((t) => t.id === 901), "基线 decided 不得含 901");
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const list = await req("GET", "/api/review");
  assert.equal(list.status, 200, JSON.stringify(list.json));
  const found = list.json.decided.find((t) => t.id === 901);
  assert.ok(found, "decided 应含 901: " + JSON.stringify(list.json.decided));
  assert.equal(found.status, "approved-cancelled", JSON.stringify(found));
  assert.equal(found.verifiedBy, VERIFIED_BY, JSON.stringify(found));
  assert.equal(found.evidence, EVIDENCE, JSON.stringify(found));
  assert.equal(list.json.counts.approvedCancelled, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.approved, 0, "approved 计数不得把 approved-cancelled 算进去");
});

// 9. 基线 v71 对照：同请求在基线返回 400 task not done（新行为失败）
test("9 基线对照：已取消带证据在基线 400、在改后 200", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput());
  if (isBaselineServer()) {
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.match(String(r.json?.error || ""), /task not done/, JSON.stringify(r.json));
    return;
  }
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved-cancelled", JSON.stringify(r.json));
});

// 10. 回归（任务 #727）：黑洞服务下请求快速失败——被测服务接受连接但永不响应时，
// 带超时的 fetch 应在超时内抛 TimeoutError，而不是无限挂起。
test("10 回归：黑洞服务下请求在超时内失败、不无限挂起", async () => {
  const hole = http.createServer((req, res) => { /* 永不响应 */ });
  await listenAsync(hole, 0);
  const port = hole.address().port;
  const t0 = Date.now();
  try {
    await assert.rejects(
      fetchWithTimeout(`http://127.0.0.1:${port}/api/review`, { method: "POST" }, 1000),
      (e) => e && e.name === "TimeoutError",
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 10000, `应在 10 秒内快速失败，实际 ${elapsed}ms`);
  } finally {
    hole.closeAllConnections();
    await new Promise((resolve) => hole.close(resolve));
  }
});

// 11. 回归（任务 #727）：waitReady 总时限——黑洞服务下就绪探测应在总时限内抛错，
// 而不是无限轮询。
test("11 回归：黑洞服务下 waitReady 在总时限内抛错、不无限轮询", async () => {
  const hole = http.createServer((req, res) => { /* 永不响应 */ });
  await listenAsync(hole, 0);
  const port = hole.address().port;
  const t0 = Date.now();
  try {
    await assert.rejects(
      waitReady(`http://127.0.0.1:${port}`, { fetchMs: 200, deadlineMs: 1500 }),
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 10000, `应在 10 秒内抛错，实际 ${elapsed}ms`);
  } finally {
    hole.closeAllConnections();
    await new Promise((resolve) => hole.close(resolve));
  }
});

});

// ===== section: test_console_review_dedup.mjs (framework) =====
const __missing1911_test_console_review_dedup_mjs = ["../server-review-dedup.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_review_dedup_mjs ? describe.skip : describe)("test_console_review_dedup.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_review_dedup.mjs — 评审写回 502 后重试去重（任务 #433）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-review-dedup.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假中转维护任务留言
// 状态，可模拟写回超时（先落留言、12 秒后才回包，服务端 busCall 10 秒
// 到时断开）、写回 500 但留言已落地、写回失败未落地、读回失败。
// 覆盖：正常评审、连续评审两次、超时读回确认、500 后读回确认、失败未
// 落地仍 502、驳回去重与不同 verdict、旧格式一行留言、非评审留言不跳过、
// 校验 400、读回失败时的 fail-open / 不误判、事故夹具、diff 范围。
// 运行：node --test tests/test_console_review_dedup.mjs
// （与 server-review-dedup.mjs、server-v45.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();

// 假中转任务状态：id -> { id, status, comments: [{by, body, at}] }
const fakeTasks = new Map();
function resetFake(ids) {
  fakeTasks.clear();
  for (const id of ids) fakeTasks.set(id, { id, status: "done", comments: [] });
}
let commentMode = "ok"; // ok | timeout | errorAfterCommit | failNoCommit
let listFail = false;
const busCalls = [];
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const reply = (obj) => {
      try {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result: obj }));
      } catch {}
    };
    if (name === "bus_list_tasks") {
      if (listFail) return reply({ isError: true, content: [{ text: "list failed" }] });
      return reply({ content: [{ text: JSON.stringify(
        { tasks: [...fakeTasks.values()] }) }] });
    }
    if (name === "bus_comment_task") {
      const t = fakeTasks.get(Number(args.id));
      if (commentMode === "failNoCommit") {
        return reply({ isError: true, content: [{ text: "comment failed" }] });
      }
      if (t) t.comments.push({ by: args.agent, body: args.body, at: NOW });
      if (commentMode === "errorAfterCommit") {
        try { res.writeHead(500, { "Content-Type": "application/json" }); res.end("{}"); }
        catch {}
        return;
      }
      if (commentMode === "timeout") {
        // 留言已落地，响应 12 秒后才回：服务端 busCall 10 秒超时先断开。
        res.on("error", () => {});
        setTimeout(() => reply({ content: [{ text: JSON.stringify({ ok: true }) }] }), 12000);
        return;
      }
      return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
    }
    return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-433-review-dedup-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");

function makeData() {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: [423, 424, 425, 426, 427, 428, 429, 430].map((id) => ({
      id, title: `#${id}`, status: "done", assignee: "worker-01", comments: [],
    })),
    messages: [], events: [], files: {},
  };
}
function writeData() { fs.writeFileSync(dataFile, JSON.stringify(makeData())); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
function resetReviews() { fs.writeFileSync(reviewsFile, "{}"); }
function commentCalls() { return busCalls.filter((c) => c.name === "bus_comment_task"); }
function verdictCount(id, line) {
  const t = fakeTasks.get(id);
  if (!t) return 0;
  return t.comments.filter((c) => String(c.body || "").split("\n")[0].trim().startsWith(line)).length;
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function review(id, decision, extra = {}) {
  return req("POST", "/api/review", { id, decision, by: "总管", ...extra });
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  writeData();
  resetReviews();
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-review-dedup.mjs");
  fs.copyFileSync(path.join(ROOT, "server-review-dedup.mjs"), serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// 从改后 server 文件里抽出 hasReviewVerdict 纯函数实跑（与 test_423.mjs 同法）。
function extractHasReviewVerdict(src) {
  const start = src.indexOf("function hasReviewVerdict(task, verdictLine) {");
  if (start < 0) throw new Error("hasReviewVerdict not found");
  let depth = 0, i = src.indexOf("{", start);
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) break; }
  }
  const fnSrc = src.slice(start, i + 1);
  return new Function(fnSrc + "; return hasReviewVerdict;")();
}
const serverSrc = fs.readFileSync(path.join(ROOT, "server-review-dedup.mjs"), "utf8");
const hasReviewVerdict = extractHasReviewVerdict(serverSrc);

test("1 纯函数：相同 verdict 首行命中，不同 verdict 与非评审留言不命中，旧一行格式也命中", () => {
  const t = { comments: [
    { body: "评审：过审\n总管 2026-12-03T01:00:00.000Z" },
    { body: "辛苦了" },
  ] };
  assert.equal(hasReviewVerdict(t, "评审：过审"), true);
  assert.equal(hasReviewVerdict(t, "评审：驳回"), false);
  assert.equal(hasReviewVerdict({ comments: [{ body: "评审：过审（总管，2026-12-01）。" }] }, "评审：过审"), true);
  assert.equal(hasReviewVerdict({ comments: [] }, "评审：过审"), false);
  assert.equal(hasReviewVerdict(null, "评审：过审"), false);
  assert.equal(hasReviewVerdict({ comments: [{ body: null }] }, "评审：过审"), false);
});

test("2 正常过审：200 且 deduped=false，中转 1 条留言，本地 reviews.json 1 条", async () => {
  resetFake([423]); resetReviews(); commentMode = "ok"; listFail = false;
  const before = commentCalls().length;
  const r = await review(423, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, false);
  assert.equal(commentCalls().length, before + 1);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  assert.equal(readReviews()["423"].status, "approved");
});

test("3 验收：同一任务连续评审两次，中转只有 1 条 verdict 留言，本地仍只记 1 条", async () => {
  resetFake([423]); resetReviews(); commentMode = "ok"; listFail = false;
  const before423 = commentCalls().filter((c) => c.args.id === 423).length;
  const r1 = await review(423, "approved");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const r2 = await review(423, "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.deduped, true, "第二次应命中写前检查、跳过写回");
  assert.equal(commentCalls().filter((c) => c.args.id === 423).length, before423 + 1, "两次评审只写回一次");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
});

test("4 验收：写回超时模拟——首试留言已落地、响应 12 秒后才回，请求应回 200 而非 502；再评审一次仍只有 1 条留言", async () => {
  resetFake([424]); resetReviews(); commentMode = "timeout"; listFail = false;
  const t0 = Date.now();
  const r1 = await review(424, "approved");
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 9000, `超时路径应等满 10 秒 busCall 超时，实际 ${elapsed}ms`);
  assert.equal(r1.status, 200, "读回确认留言已落地，应回 200 而非 502：" + JSON.stringify(r1.json));
  assert.equal(r1.json.deduped, true);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  commentMode = "ok";
  const r2 = await review(424, "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(verdictCount(424, "评审：过审"), 1, "超时后的重试不得再写第二条");
  assert.equal(Object.keys(readReviews()).length, 1);
});

test("5 写回回 500 但留言已落地：读回确认后回 200，中转只有 1 条留言", async () => {
  resetFake([425]); resetReviews(); commentMode = "errorAfterCommit"; listFail = false;
  const r = await review(425, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, true);
  assert.equal(verdictCount(425, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  commentMode = "ok";
});

test("6 写回失败且留言未落地：仍回 502，不写本地，本地无记录", async () => {
  resetFake([426]); resetReviews(); commentMode = "failNoCommit"; listFail = false;
  const r = await review(426, "approved");
  assert.equal(r.status, 502, JSON.stringify(r.json));
  assert.equal(r.json.error, "review write-back failed");
  assert.equal(verdictCount(426, "评审：过审"), 0);
  assert.equal(readReviews()["426"], undefined);
  commentMode = "ok";
});

test("7 驳回去重：驳回两次只有 1 条驳回留言；改判过审是不同 verdict，才写第二条；本地仍只记 1 条", async () => {
  resetFake([427]); resetReviews(); commentMode = "ok"; listFail = false;
  const r1 = await review(427, "rejected", { note: "质量不达标" });
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const r2 = await review(427, "rejected", { note: "质量不达标" });
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.deduped, true);
  assert.equal(verdictCount(427, "评审：驳回"), 1);
  const r3 = await review(427, "approved");
  assert.equal(r3.status, 200, JSON.stringify(r3.json));
  assert.equal(r3.json.deduped, false, "不同 verdict 不应跳过");
  assert.equal(verdictCount(427, "评审：驳回"), 1);
  assert.equal(verdictCount(427, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  assert.equal(readReviews()["427"].status, "approved");
  assert.equal(readReviews()["427"].history.length, 2, "三次写入各归档一次前态，仍只一条记录");
});

test("8 预存旧格式一行留言：写前检查命中，0 次新写回，仍回 200 且写本地", async () => {
  resetFake([428]); resetReviews(); commentMode = "ok"; listFail = false;
  fakeTasks.get(428).comments.push(
    { by: "console", body: "评审：过审（总管，2026-12-01）。", at: NOW });
  const before = commentCalls().length;
  const r = await review(428, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, true);
  assert.equal(commentCalls().length, before, "已有相同 verdict 不得再写回");
  assert.equal(verdictCount(428, "评审：过审"), 1);
  assert.equal(readReviews()["428"].status, "approved");
});

test("9 非评审留言不触发跳过：正常写回，留言总数 2 条", async () => {
  resetFake([429]); resetReviews(); commentMode = "ok"; listFail = false;
  fakeTasks.get(429).comments.push({ by: "chovy", body: "辛苦了", at: NOW });
  const r = await review(429, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deduped, false);
  assert.equal(verdictCount(429, "评审：过审"), 1);
  assert.equal(fakeTasks.get(429).comments.length, 2);
});

test("10 校验：任务未完成回 400 不写回；驳回无原因回 400 不写回", async () => {
  resetFake([430]); resetReviews(); commentMode = "ok"; listFail = false;
  const before = commentCalls().length;
  const r1 = await review(999, "approved");
  assert.equal(r1.status, 400, JSON.stringify(r1.json));
  const r2 = await review(430, "rejected", { note: "" });
  assert.equal(r2.status, 400, JSON.stringify(r2.json));
  assert.equal(commentCalls().length, before, "校验失败不得调写回");
  assert.equal(readReviews()["430"], undefined);
});

test("11 读回失败时：写回成功仍放行回 200（写前检查 fail-open）；写回失败则仍回 502，不误判成功", async () => {
  resetFake([423]); resetReviews(); commentMode = "ok"; listFail = true;
  const r1 = await review(423, "approved");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  assert.equal(verdictCount(423, "评审：过审"), 1);
  resetFake([424]); resetReviews(); commentMode = "failNoCommit"; listFail = true;
  const r2 = await review(424, "approved");
  assert.equal(r2.status, 502, JSON.stringify(r2.json));
  assert.equal(readReviews()["424"], undefined);
  commentMode = "ok"; listFail = false;
});

test("12 事故夹具：#423 原样有两条相同首行「评审：过审」留言，去重判定识别为已有 verdict", () => {
  const fixture = JSON.parse(fs.readFileSync(
    path.join(HERE, "fixtures", "task-423-duplicate-comments.json"), "utf8"));
  const task = fixture.task;
  assert.equal(task.id, 423);
  const lines = task.comments.map((c) => c.body.split("\n")[0]);
  assert.deepEqual(lines, ["评审：过审", "评审：过审"]);
  assert.equal(hasReviewVerdict(task, "评审：过审"), true);
  assert.equal(hasReviewVerdict(task, "评审：驳回"), false);
});

test("13 diff 只动评审写回：还原新增 helpers 与 handler 新段后，改后文件与基线逐字节一致", () => {
  const base = fs.readFileSync(path.join(ROOT, "server-v45.mjs"), "utf8");
  let reverted = serverSrc;
  const hStart = reverted.indexOf("\n// 任务 #433：评审写回去重");
  assert.ok(hStart >= 0, "helpers 块未找到");
  const fnStart = reverted.indexOf("async function fetchTaskForReview(id) {", hStart);
  const fnEnd = reverted.indexOf("\n}\n", fnStart);
  assert.ok(fnEnd > fnStart, "fetchTaskForReview 结尾未找到");
  reverted = reverted.slice(0, hStart) + reverted.slice(fnEnd + 3);
  const oldHandler = `      // 先把 verdict 写回中转任务记录，再写本地 reviews.json；写回失败则
      // 整个请求返回 502 且不写本地，避免两处不一致。
      const at = new Date().toISOString();
      const verdictLine = decision === "approved" ? "评审：过审" : "评审：驳回";
      let comment = \`\${verdictLine}\\n\${by} \${at}\`;
      if (decision === "rejected") comment += \`\\n原因：\${note}\`;
      try {
        await busCall("bus_comment_task", { agent: CONSOLE_AGENT, id, body: comment });
      } catch (e) {
        console.error("review write-back failed:", e.message);
        res.writeHead(502); return res.end(JSON.stringify({ error: "review write-back failed" }));
      }
      const reviews = readReviews();
      const prev = reviews[String(id)];
      const rec = { status: decision, by, at, note,
        history: prev ? [...(prev.history || []), { status: prev.status, by: prev.by, at: prev.at, note: prev.note || "" }] : [] };
      reviews[String(id)] = rec;
      writeReviews(reviews);
      appendAudit(decision === "approved" ? "review.approved" : "review.rejected",
        \`task:\${id}\`, decision === "approved" ? "评审过审" : \`评审驳回：\${note}\`, by);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id, ...rec }));
`;
  const newStart = reverted.indexOf("      // 先把 verdict 写回中转任务记录，再写本地 reviews.json。");
  assert.ok(newStart >= 0, "新 handler 未找到");
  const newEndMarker = "      finishReview(false);\n";
  const newEnd = reverted.indexOf(newEndMarker, newStart);
  assert.ok(newEnd >= 0, "finishReview(false) 未找到");
  reverted = reverted.slice(0, newStart) + oldHandler
    + reverted.slice(newEnd + newEndMarker.length);
  assert.equal(reverted, base, "还原后与基线不一致：改动超出评审写回范围");
});

});

// ===== section: test_console_review_live.mjs (framework) =====
const __missing1911_test_console_review_live_mjs = ["../server-review-live.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_review_live_mjs ? describe.skip : describe)("test_console_review_live.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_review_live.mjs — 控制台评审列表读实时数据（任务 #664）。
// 基线 server-v72.mjs -> 改后 server-review-live.mjs。
// 复用 #663 的桩 harness：假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实
// 改后服务端，起临时端口真实服务，发真实 HTTP 请求断言。
// 背景：GET /api/review 的 buildReview 用 readData() 直接读快照
// （ghostbus-data.json，只在压实时重写）；#662/#663 完成于 13:01/13:05Z，
// 评审记录已进 reviews.json（approved 570 条），但 /api/review counts.approved
// 仍为 568，差的 2 条正是 #662/#663——刚完成的任务在下次压实前不进待审列、
// 计数也滞后。评审单件 POST 已走 readDataLive（#639 修法），只剩列表/计数
// 口径没改。修法：buildReview 抽成 buildReviewFromData(d)（纯函数），同步
// buildReview() 保持原行为（读快照）；新增 buildReviewLive()（await
// readDataLive()，与 /api/state 同一实时分支；实时失败回落快照并记可见日志），
// GET /api/review 走实时分支、失败再兜底同步版。只改评审列表相关处；不改
// applyReview、自动改派、告警、用量代码；不部署。
// 覆盖：1 快照旧、任务已完成且已有评审记录时 counts 含它；
// 2 实时失败回落快照并记可见日志；3 任务真未完成时 pending 不含它；
// 4 decided 含新完成任务；5 现网行为对照（journal 不比快照新时与现网一致，
//   只读快照）；6 基线 v72 对照（同场景在基线计数滞后、新行为失败）；
// 7 pending/decided/counts 形状与现有测试不变。
// 运行：node --test tests/test_console_review_live.mjs
// （server-review-live.mjs 在上一级目录；SERVER_UNDER_TEST 环境变量可指定
// 另一服务端文件，如基线 server-v72.mjs：用例 1/4/6 在基线分支中断言旧行为
// 计数滞后，其余用例两边行为一致；用例 1/4/6 的基线分支即对照新行为失败的证明。
// resolveBaseline 写版本化基线优先：先找 server-v72.mjs，找不到再解码同目录
// server-v72.mjs.b64 并核对 sha256；绝不用仓库根 server.mjs（12 月 3 日旧夹具，
// 见 #661 教训）。）
// 实测：改后服务端 7/7 通过；基线 v72 7 通过（用例 1/4/6 走基线分支断言旧行为）。
// （node:test，无外部依赖。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const MIN = 60 * 1000;
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const BASELINE_SHA256 = "94d553ae98726f4857390c073152dc05794311c5a5c00ecd68a0f50c915a0c6c";

// ---- 任务夹具 ----
// 快照里仍排队、实时里已完成（复现 #662/#663：快照滞后、评审记录已进 reviews.json）
function staleDoneTask(id, updatedMins) {
  return { id, title: `刚完成任务 ${id}`, body: "已完成正文",
    assignee: "worker-02", claimedBy: "worker-02", status: "queued",
    createdAt: mins(120), updatedAt: mins(updatedMins), result: "done ok", comments: [] };
}
function doneTask(id = 901, updatedMins = 60) {
  return { id, title: "待评审任务", body: "已完成正文",
    assignee: "worker-01", claimedBy: "worker-01", status: "done",
    createdAt: mins(120), updatedAt: mins(updatedMins), result: "done ok", comments: [] };
}
function cancelledTask(id = 905, updatedMins = 45) {
  return { id, title: "已取消任务", body: "已取消正文",
    assignee: "worker-01", claimedBy: "worker-01", status: "cancelled",
    createdAt: mins(120), updatedAt: mins(updatedMins), result: "cancelled ok", comments: [] };
}
function queuedTask(id = 666) {
  return { id, title: "真未完成任务", body: "还在排队",
    assignee: "worker-02", claimedBy: null, status: "queued",
    createdAt: mins(120), updatedAt: mins(30), result: "", comments: [] };
}
function snapshotAgents() {
  return [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
  ];
}
function reviewRecord(status, atMins, extra = {}) {
  return { status, by: "总管", at: mins(atMins), note: "评审记录", ...extra };
}
// reviews.json：662/663 已过审（生产 570 条里的那 2 条）；902 过审、903 驳回、
// 904 待主人决定、905 已取消过审；666 虽有过审记录但任务真未完成（异常记录）。
const REVIEWS = {
  662: reviewRecord("approved", 30),
  663: reviewRecord("approved", 25),
  902: reviewRecord("approved", 50),
  903: reviewRecord("rejected", 40),
  904: reviewRecord("owner-decision", 35),
  905: reviewRecord("approved-cancelled", 20, { verifiedBy: "总管", evidence: "交付核对" }),
  666: reviewRecord("approved", 10),
};
function snapshotTasks() {
  return [staleDoneTask(662, 5), staleDoneTask(663, 10), doneTask(901, 70),
    doneTask(902, 60), doneTask(903, 55), doneTask(904, 50), cancelledTask(),
    queuedTask()];
}
function liveTasks() {
  return snapshotTasks().map((t) => {
    if (t.id === 662 || t.id === 663) return { ...t, status: "done" };
    return t;
  });
}

// ---- 假中转：实时数据唯一来源（busTasks 即实时任务表） ----
const busCalls = [];
const busTasks = new Map();
let busFailTasks = false;
function resetBus() { busCalls.length = 0; busTasks.clear(); busFailTasks = false; }
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    const errReply = (text) => done(
      { content: [{ type: "text", text }], isError: true });
    if (name === "bus_agents") { done(mcpResult({ agents: snapshotAgents() })); return; }
    if (name === "bus_list_tasks") {
      if (busFailTasks) { errReply("simulated live failure: bus_list_tasks unavailable"); return; }
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_inbox") { done(mcpResult({ messages: [] })); return; }
    if (name === "bus_sync") {
      done(mcpResult({ events: [], headSeq: 4411, truncated: false })); return;
    }
    if (name === "bus_heartbeat") { done(mcpResult({ ok: true })); return; }
    if (name === "bus_send") { done(mcpResult({ ok: true })); return; }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：其余回空列表 ----
const ws = http.createServer((req, res) => {
  req.on("data", () => {});
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-664-review-live-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-review-live.mjs"),
    path.join(HERE, "server-review-live.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-review-live.mjs not found next to tests/");
}
// 版本化基线优先（#661 教训）：先找 server-v72.mjs；找不到再解码同目录
// server-v72.mjs.b64 并核对 sha256；绝不用仓库根 server.mjs（12 月 3 日旧夹具）。
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "server-v72.mjs"),
    path.join(HERE, "server-v72.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  for (const cand of [
    path.join(HERE, "..", "server-v72.mjs.b64"),
    path.join(HERE, "server-v72.mjs.b64"),
  ]) {
    if (fs.existsSync(cand)) {
      const raw = Buffer.from(fs.readFileSync(cand, "utf8").trim(), "base64");
      const sha = createHash("sha256").update(raw).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 .b64 解码后 sha256 不符: " + sha);
      const out = path.join(os.tmpdir(), "task-664-baseline-v72.mjs");
      fs.writeFileSync(out, raw);
      return out;
    }
  }
  throw new Error("versioned baseline server-v72.mjs(.b64) not found; refusing bare server.mjs (see #661)");
}
function isBaselineServer() {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  return !src.includes("buildReviewLive");
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      FLEET_CONSOLE_REVIEWS: reviewsFile,
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-fleet-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus, ws],
    () => ({ PORT, BUS_PORT, WS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(resolveServerSource(), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function setData(tasks, journalMode = "newer") {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 4400, agents: snapshotAgents(), tasks, messages: [], events: [], files: {},
  }));
  if (journalMode === "absent") {
    fs.rmSync(dataFile + ".journal", { force: true });
    return;
  }
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  const nowMs = Date.now();
  fs.utimesSync(dataFile, new Date(nowMs - 65 * MIN), new Date(nowMs - 65 * MIN));
  fs.utimesSync(dataFile + ".journal", new Date(nowMs), new Date(nowMs));
}
function setupReview({ journal = "newer", failLive = false } = {}) {
  resetBus();
  busFailTasks = failLive;
  fs.writeFileSync(reviewsFile, JSON.stringify(REVIEWS));
  setData(snapshotTasks(), journal);
  for (const t of liveTasks()) seedBusTask(t);
}
async function getReview() {
  const r = await req("GET", "/api/review");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r;
}
function idsOf(list) { return list.map((t) => t.id); }

// 1. 快照旧、任务已完成且已有评审记录时 counts 含它
test("1 快照滞后已完成任务：counts.approved 含 662/663（生产 568 变 570 的同款场景）", async () => {
  setupReview();
  const list = await getReview();
  if (isBaselineServer()) {
    assert.equal(list.json.counts.approved, 1, "基线只算快照里的 902: " + JSON.stringify(list.json.counts));
    assert.ok(!idsOf(list.json.decided).includes(662), "基线 decided 不得含 662");
    assert.ok(!idsOf(list.json.decided).includes(663), "基线 decided 不得含 663");
    assert.ok(!busCalls.some((c) => c.name === "bus_list_tasks"),
      "基线评审列表不调中转: " + JSON.stringify(busCalls.map((c) => c.name)));
    return;
  }
  assert.equal(list.json.counts.approved, 3, "应含 662、663、902: " + JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.pending, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.rejected, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.approvedCancelled, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.ownerDecision, 1, JSON.stringify(list.json.counts));
  assert.ok(busCalls.some((c) => c.name === "bus_list_tasks"),
    "改后评审列表应走实时分支调 bus_list_tasks: " + JSON.stringify(busCalls.map((c) => c.name)));
});

// 2. 实时失败回落快照并记可见日志
test("2 实时失败回落快照：bus_list_tasks 失败时返回快照计数并记 falling back 日志", async () => {
  setupReview({ failLive: true });
  const logBefore = childLog.length;
  const list = await getReview();
  assert.equal(list.json.counts.approved, 1, "回落快照只算 902: " + JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.pending, 1, JSON.stringify(list.json.counts));
  assert.ok(!idsOf(list.json.decided).includes(662), "回落快照 decided 不得含 662");
  assert.ok(!idsOf(list.json.decided).includes(663), "回落快照 decided 不得含 663");
  assert.deepEqual(idsOf(list.json.pending), [901], "回落快照 pending 仍为 901: " + JSON.stringify(list.json.pending));
  if (!isBaselineServer()) {
    assert.match(childLog.slice(logBefore), /falling back to snapshot/,
      "实时失败须记可见回落日志: " + JSON.stringify(childLog.slice(logBefore)));
  }
});

// 3. 任务真未完成时 pending 不含它
test("3 真未完成任务：666 排队中，纵有过审记录也不进 pending/decided/计数", async () => {
  setupReview();
  const list = await getReview();
  assert.ok(!idsOf(list.json.pending).includes(666), "pending 不得含 666: " + JSON.stringify(list.json.pending));
  assert.ok(!idsOf(list.json.decided).includes(666), "decided 不得含 666: " + JSON.stringify(list.json.decided));
  assert.ok(!idsOf(list.json.ownerDecision).includes(666), "ownerDecision 不得含 666");
  assert.equal(list.json.counts.approved, isBaselineServer() ? 1 : 3,
    "666 的过审记录不得计入 approved（只算 done 任务）: " + JSON.stringify(list.json.counts));
});

// 4. decided 含新完成任务
test("4 decided 含新完成任务：662/663 以 approved 进 decided", async () => {
  setupReview();
  const list = await getReview();
  if (isBaselineServer()) {
    assert.ok(!idsOf(list.json.decided).includes(662), "基线 decided 不得含 662");
    assert.ok(!idsOf(list.json.decided).includes(663), "基线 decided 不得含 663");
    assert.equal(list.json.decided.length, 3, "基线 decided 只有 902/903/905: " + JSON.stringify(idsOf(list.json.decided)));
    return;
  }
  const d662 = list.json.decided.find((t) => t.id === 662);
  const d663 = list.json.decided.find((t) => t.id === 663);
  assert.ok(d662, "decided 应含 662: " + JSON.stringify(idsOf(list.json.decided)));
  assert.ok(d663, "decided 应含 663: " + JSON.stringify(idsOf(list.json.decided)));
  assert.equal(d662.status, "approved", JSON.stringify(d662));
  assert.equal(d663.status, "approved", JSON.stringify(d663));
  assert.equal(list.json.decided.length, 5, "decided 应为 662/663/902/903/905: " + JSON.stringify(idsOf(list.json.decided)));
});

// 5. 现网行为对照：journal 不比快照新时与现网一致，只读快照
test("5 现网行为对照：无新 journal 时改后与现网一致（662/663 不进计数）", async () => {
  setupReview({ journal: "absent" });
  const list = await getReview();
  assert.equal(list.json.counts.approved, 1, "无新 journal 时只读快照、只算 902: " + JSON.stringify(list.json.counts));
  assert.ok(!idsOf(list.json.decided).includes(662), "无新 journal 时 decided 不得含 662");
  assert.ok(!idsOf(list.json.decided).includes(663), "无新 journal 时 decided 不得含 663");
  assert.deepEqual(idsOf(list.json.pending), [901], "pending 仍为 901: " + JSON.stringify(list.json.pending));
});

// 6. 基线 v72 对照：同场景在基线计数滞后（新行为失败）
test("6 基线 v72 对照：版本化基线 sha 核对通过；同场景基线 approved 为 1、改后为 3", async () => {
  const baselinePath = resolveBaseline();
  assert.match(path.basename(baselinePath), /v72/, "对照基线须是版本化 v72，不得是仓库根 server.mjs: " + baselinePath);
  const baselineBytes = fs.readFileSync(baselinePath);
  assert.equal(createHash("sha256").update(baselineBytes).digest("hex"), BASELINE_SHA256,
    "对照基线 sha256 须为 v72: " + baselinePath);
  setupReview();
  const list = await getReview();
  if (isBaselineServer()) {
    assert.equal(list.json.counts.approved, 1, "基线对照：同场景 approved 仍为 1（新行为失败）: " + JSON.stringify(list.json.counts));
    return;
  }
  assert.equal(list.json.counts.approved, 3, "改后同场景 approved 为 3: " + JSON.stringify(list.json.counts));
});

// 7. pending/decided/counts 形状与现有测试不变
test("7 形状不变：顶层键、counts 键、单项字段与现有评审列表一致", async () => {
  setupReview();
  const list = await getReview();
  assert.deepEqual(Object.keys(list.json).sort(), ["counts", "decided", "ownerDecision", "pending"],
    JSON.stringify(Object.keys(list.json)));
  assert.deepEqual(Object.keys(list.json.counts).sort(),
    ["approved", "approvedCancelled", "ownerDecision", "pending", "rejected"],
    JSON.stringify(list.json.counts));
  const item = list.json.pending[0];
  assert.equal(item.id, 901, JSON.stringify(item));
  assert.deepEqual(Object.keys(item).sort(), ["assignee", "at", "by", "claimedBy", "completedAt",
    "evidence", "history", "id", "note", "outputs", "result", "status", "title", "verifiedBy"],
    JSON.stringify(Object.keys(item).sort()));
  assert.equal(item.status, "pending", JSON.stringify(item));
});

});

// ===== section: test_console_review_owner_decision_server.mjs (script) =====
const __missing1911_test_console_review_owner_decision_server_mjs = ["../server-owner-decision.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_review_owner_decision_server_mjs ? test.skip : test)("test_console_review_owner_decision_server.mjs [#1911 retired: historical fixture missing]", async () => {
/**
 * test_console_review_owner_decision.mjs — #467 待审区「待主人决定」标记验收测试。
 * 对临时目录跑真实 server-owner-decision.mjs（子进程，真实 HTTP 端口），
 * 中转侧用本地桩 MCP（bus_list_tasks / bus_comment_task / bus_heartbeat），
 * ghostbus-data.json 用种子数据（3 个 done 任务 + 1 个 queued 任务）。
 * 覆盖：note 为空回 400、ids 为空回 400、ids 超 50 回 400、正常标记写
 * reviews.json（status owner-decision，含原因与时间）、不向中转写 verdict、
 * 审计有 review.owner-decision、GET /api/review 两列分开、未完成任务逐项
 * 失败不中断整批、完整流程（标记→分列→再决定清除）、重复标记更新原因。
 * 用法：node tests/test_console_review_owner_decision.mjs（在任务目录下跑，
 * 或任意目录跑，服务端文件按相对 tests/ 定位）。不联网、不动现网文件。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.resolve(HERE, "..", "server-owner-decision.mjs");
assert.ok(fs.existsSync(SERVER_SRC), `server file missing: ${SERVER_SRC}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-owner-decision-test-"));
const serverFile = path.join(dir, "server-owner-decision.mjs");
fs.copyFileSync(SERVER_SRC, serverFile);

// 种子数据：101/102/103 已完成（进待审区），104 未完成（逐项失败用）。
const stubTasks = [
  { id: 101, title: "测试任务 A", assignee: "worker-01", status: "done",
    updatedAt: "2026-12-04T00:00:00.000Z", result: "产出 A", comments: [] },
  { id: 102, title: "测试任务 B", assignee: "worker-01", status: "done",
    updatedAt: "2026-12-04T01:00:00.000Z", result: "产出 B", comments: [] },
  { id: 103, title: "测试任务 C", assignee: "worker-01", status: "done",
    updatedAt: "2026-12-04T02:00:00.000Z", result: "产出 C", comments: [] },
  { id: 104, title: "未完成任务 D", assignee: "worker-01", status: "queued",
    updatedAt: "2026-12-04T03:00:00.000Z", result: "", comments: [] },
];
const dataFile = path.join(dir, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify(
  { agents: [], tasks: stubTasks, messages: [], events: [], files: {}, seq: 0 }, null, 2));
// 桩密钥文件（仅测试用假值，不连真实中转）。
fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");

// 桩 MCP：记录每次 tools/call，供断言“不向中转写 verdict”。
const mcpCalls = [];
const mcp = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload = {};
    try { payload = JSON.parse(body || "{}"); } catch {}
    const name = payload?.params?.name;
    const args = payload?.params?.arguments || {};
    mcpCalls.push({ tool: name, args });
    let result = {};
    if (name === "bus_list_tasks") result = { tasks: stubTasks };
    else if (name === "bus_comment_task") {
      const t = stubTasks.find((x) => Number(x.id) === Number(args.id));
      if (t) t.comments.push({ body: args.body });
      result = { ok: true };
    } else if (name === "bus_heartbeat") result = { ok: true };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1,
      result: { content: [{ type: "text", text: JSON.stringify(result) }] } }));
  });
});
await new Promise((r) => mcp.listen(0, "127.0.0.1", r));
const mcpPort = mcp.address().port;

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const port = await freePort();
const child = spawn(process.execPath, [serverFile], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: String(port),
    GHOSTBUS_DATA: dataFile,
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${mcpPort}/mcp`,
    RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
    FLEET_WS_ROOT: dir },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", (c) => { serverLog += c; });
child.stderr.on("data", (c) => { serverLog += c; });

const base = `http://127.0.0.1:${port}`;
async function call(method, p, body) {
  const res = await fetch(base + p, method === "GET" ? {} : {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
async function waitReady() {
  const deadline = Date.now() + 10000;
  for (;;) {
    try { const r = await call("GET", "/api/review"); if (r.status === 200) return; }
    catch {}
    if (Date.now() > deadline) throw new Error(`server did not start in 10s; log: ${serverLog}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
const readReviews = () => JSON.parse(fs.readFileSync(path.join(dir, "reviews.json"), "utf8"));
const commentCalls = () => mcpCalls.filter((c) => c.tool === "bus_comment_task");

let n = 0;
const ok = (label) => { n += 1; console.log(`ok ${n} - ${label}`); };

try {
  await waitReady();

  // 1. note 为空回 400。
  let r = await call("POST", "/api/review/owner-decision", { ids: [101], by: "总管", note: "" });
  assert.equal(r.status, 400);
  ok("note 为空回 400");

  // 2. note 只有空白回 400。
  r = await call("POST", "/api/review/owner-decision", { ids: [101], by: "总管", note: "   " });
  assert.equal(r.status, 400);
  ok("note 只有空白回 400");

  // 3. ids 为空回 400。
  r = await call("POST", "/api/review/owner-decision", { ids: [], by: "总管", note: "等主人定" });
  assert.equal(r.status, 400);
  ok("ids 为空回 400");

  // 4. ids 超 50 回 400。
  r = await call("POST", "/api/review/owner-decision",
    { ids: Array.from({ length: 51 }, (_, i) => 200 + i), by: "总管", note: "等主人定" });
  assert.equal(r.status, 400);
  ok("ids 超 50 回 400");

  // 5. 正常标记 101/102：200，reviews.json 里 status 为 owner-decision，
  //    含原因 note、标记人 by 与 ISO 时间 at。
  const beforeComments = commentCalls().length;
  r = await call("POST", "/api/review/owner-decision",
    { ids: [101, 102], by: "总管", note: "等主人定夺方向" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.results.map((x) => [x.id, x.ok]), [[101, true], [102, true]]);
  const reviews = readReviews();
  for (const id of [101, 102]) {
    assert.equal(reviews[String(id)].status, "owner-decision");
    assert.equal(reviews[String(id)].note, "等主人定夺方向");
    assert.equal(reviews[String(id)].by, "总管");
    assert.match(reviews[String(id)].at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  }
  ok("正常标记：reviews.json status=owner-decision，含原因与时间");

  // 6. 不向中转写 verdict：标记前后 bus_comment_task 调用数不变，
  //    且中转任务 101/102 的 comments 仍为空。
  assert.equal(commentCalls().length, beforeComments);
  assert.deepEqual(stubTasks.find((t) => t.id === 101).comments, []);
  assert.deepEqual(stubTasks.find((t) => t.id === 102).comments, []);
  ok("标记不向中转写 verdict 留言");

  // 7. 审计有 review.owner-decision（逐项 + 汇总），detail 含原因。
  r = await call("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200);
  const odAudits = (r.json.audit || []).filter((a) => a.action === "review.owner-decision");
  assert.ok(odAudits.some((a) => a.target === "task:101" && a.detail.includes("等主人定夺方向")));
  assert.ok(odAudits.some((a) => a.target === "task:102"));
  assert.ok(odAudits.some((a) => a.target === "review:owner-decision"));
  ok("审计有 review.owner-decision（逐项与汇总）");

  // 8. GET /api/review 两列分开：pending 只剩 103，ownerDecision 有
  //    101/102 且带原因，decided 为空，counts.ownerDecision=2。
  r = await call("GET", "/api/review");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.pending.map((t) => t.id), [103]);
  assert.deepEqual(r.json.ownerDecision.map((t) => t.id).sort(), [101, 102]);
  assert.equal(r.json.ownerDecision.find((t) => t.id === 101).note, "等主人定夺方向");
  assert.equal(r.json.ownerDecision.find((t) => t.id === 101).status, "owner-decision");
  assert.deepEqual(r.json.decided, []);
  assert.equal(r.json.counts.pending, 1);
  assert.equal(r.json.counts.ownerDecision, 2);
  assert.equal(r.json.counts.approved, 0);
  assert.equal(r.json.counts.rejected, 0);
  ok("GET /api/review：pending 与 owner-decision 两列分开");

  // 9. 未完成任务逐项失败不中断整批：103 成功标记，104 报 task not done。
  r = await call("POST", "/api/review/owner-decision",
    { ids: [103, 104], by: "总管", note: "等主人定夺方向" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.results, [
    { id: 103, ok: true, error: null }, { id: 104, ok: false, error: "task not done" }]);
  assert.equal(readReviews()["103"].status, "owner-decision");
  assert.equal(readReviews()["104"], undefined);
  ok("未完成任务逐项失败不中断整批");

  // 10. 完整流程：103 已标记→分列显示→再决定过审清除标记。
  //     标记后分列确认，再 POST /api/review approved。
  r = await call("GET", "/api/review");
  assert.deepEqual(r.json.ownerDecision.map((t) => t.id).sort(), [101, 102, 103]);
  assert.deepEqual(r.json.pending.map((t) => t.id), []);
  const commentsBeforeDecide = commentCalls().length;
  r = await call("POST", "/api/review", { id: 103, decision: "approved", by: "总管", note: "" });
  assert.equal(r.status, 200);
  assert.equal(r.json.status, "approved");
  // 再决定走了正常写回通道：中转收到一条「评审：过审」verdict。
  assert.equal(commentCalls().length, commentsBeforeDecide + 1);
  assert.match(stubTasks.find((t) => t.id === 103).comments[0].body, /^评审：过审/);
  // 标记已清除：ownerDecision 不再含 103，decided 含 103 且为 approved；
  // reviews.json 里 status 已改，history 保留 owner-decision 旧记录。
  r = await call("GET", "/api/review");
  assert.deepEqual(r.json.ownerDecision.map((t) => t.id).sort(), [101, 102]);
  assert.equal(r.json.decided.find((t) => t.id === 103).status, "approved");
  assert.equal(readReviews()["103"].status, "approved");
  assert.ok(readReviews()["103"].history.some((h) => h.status === "owner-decision"));
  ok("完整流程：标记→分列→再决定清除");

  // 11. 重复标记更新原因与时间：101 再次标记新原因，旧记录进 history。
  const prevAt = readReviews()["101"].at;
  await new Promise((res2) => setTimeout(res2, 5));
  r = await call("POST", "/api/review/owner-decision",
    { ids: [101], by: "总管", note: "主人改主意了，再等等" });
  assert.equal(r.status, 200);
  assert.equal(readReviews()["101"].note, "主人改主意了，再等等");
  assert.notEqual(readReviews()["101"].at, prevAt);
  assert.equal(readReviews()["101"].history.length, 1);
  assert.equal(readReviews()["101"].history[0].status, "owner-decision");
  assert.equal(readReviews()["101"].history[0].note, "等主人定夺方向");
  ok("重复标记更新原因与时间，旧记录进 history");

  console.log(`\nPASS: ${n}/11 tests passed`);
} finally {
  child.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 300));
  if (!child.killed) child.kill("SIGKILL");
  mcp.close();
  fs.rmSync(dir, { recursive: true, force: true });
}

});

// ===== section: test_console_review_owner_decision_ui.mjs (framework) =====
const __missing1911_test_console_review_owner_decision_ui_mjs = ["../console-owner-decision.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_review_owner_decision_ui_mjs ? describe.skip : describe)("test_console_review_owner_decision_ui.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_review_owner_decision.mjs — 待审区「待主人决定」标记·界面（任务 #468）。
// 用桩服务 + headless Chromium（Playwright 缓存的 stock chrome-headless-shell，
// 非 Meta 定制版，故无 WebGL 策略检查）跑真实页面断言：
// 覆盖：待审行有「待主人决定」按钮、原因框必填（空不提交）、填原因标记后
// POST /api/review/owner-decision 且两列刷新、待主人决定行可决定（决定后两列
// 刷新）、待审计数只计 pending、页面高度不回归（1600x900：总览 ≤1080px，其余
// ≤1350px；空待主人决定时与 v47 基线差 ≤80px）、服务端字段名兼容
// （ownerDecision / 'owner-decision'）、原有过审/驳回回归。
// 运行：node --test tests/test_console_review_owner_decision.mjs
// （与 console-owner-decision.html、console-v47.html 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const CHROME = process.env.OD_CHROME ||
  path.join(os.homedir(), ".cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell");
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let PORT = pickPort(23100, 900);
let CDP_PORT = pickPort(24100, 900);
let BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 桩数据 ---------- */
function mkTask(id, title, by, result = "") {
  return { id, title, status: "pending", claimedBy: by, assignee: by, completedAt: "2026-12-03T20:00:00.000Z", result, outputs: [] };
}
function freshReview(odCount = 1, pendingCount = 3) {
  const all = [mkTask(101, "测试任务 A", "worker-01", "完成说明 A"), mkTask(102, "测试任务 B", "worker-02", "完成说明 B"), mkTask(103, "测试任务 C", "worker-01", "")];
  const od = odCount ? [{ id: 100, title: "测试任务 OD", status: "owner-decision", claimedBy: "worker-01", assignee: "worker-01", completedAt: "2026-12-03T19:00:00.000Z", result: "完成说明 OD", outputs: [], ownerDecisionNote: "等主人确认口径", ownerDecidedAt: "2026-12-03T21:00:00.000Z", by: "总管" }] : [];
  return {
    pending: all.slice(0, pendingCount),
    ownerDecision: od,
    decided: [{ id: 99, title: "已评审任务", status: "approved", claimedBy: "worker-02", assignee: "worker-02", completedAt: "2026-12-03T18:00:00.000Z", result: "", outputs: [], by: "总管", at: "2026-12-03T20:30:00.000Z", note: "" }],
  };
}
let review = freshReview();
let odKey = "camel"; // 'camel' -> ownerDecision；'dash' -> 'owner-decision'
let posts = []; // 记录发到 /api/review* 的 POST
const STATE = {
  seq: 2946,
  counts: { total: 10, queued: 2, claimed: 3, done: 4, cancelled: 1 },
  agents: [
    { name: "worker-01", displayName: "worker-01", present: true, role: "member", position: "", dispatchPaused: false, avatarUrl: null, currentTasks: [] },
    { name: "worker-02", displayName: "worker-02", present: true, role: "member", position: "", dispatchPaused: false, avatarUrl: null, currentTasks: [] },
  ],
  usage: { members: [{ name: "worker-01", week_pct: 12, extra: "剩余 80%", reset: "2026-12-07 09:00", asof: "2026-12-03 23:00" }], alert_at_pct: 80 },
  wsCurrent: "", events: [], tasks: [],
};
function reviewPayload() {
  const counts = {
    pending: review.pending.length,
    approved: review.decided.filter((t) => t.status === "approved").length,
    rejected: review.decided.filter((t) => t.status === "rejected").length,
  };
  const v = { counts, pending: review.pending, decided: review.decided };
  if (odKey === "camel") v.ownerDecision = review.ownerDecision;
  else v["owner-decision"] = review.ownerDecision;
  return v;
}
function readBody(req) {
  return new Promise((resolve) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => { try { resolve(JSON.parse(s || "{}")); } catch { resolve({}); } }); });
}
function send(res, code, obj) { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); }

/* ---------- 桩服务 ---------- */
let server;
async function startServer() {
  // 端口随机碰撞重试（任务 #740）：桩服务 listen 失败 EADDRINUSE 时重选再试，最多 5 次。
  server = http.createServer(async (req, res) => {
      const u = new URL(req.url, BASE);
      const p = u.pathname;
      if (req.method === "GET" && (p === "/console-owner-decision.html" || p === "/console-v47.html" || p === "/")) {
        const file = p === "/console-v47.html" ? "console-v47.html" : "console-owner-decision.html";
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fs.readFileSync(path.join(ROOT, file)));
        return;
      }
      if (req.method === "GET" && p === "/api/review") { send(res, 200, reviewPayload()); return; }
      if (req.method === "POST" && p === "/api/review/owner-decision") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 50) { send(res, 400, { error: "ids 为空或超过 50" }); return; }
        if (!String(b.note || "").trim()) { send(res, 400, { error: "note 必填" }); return; }
        const results = [];
        for (const id of b.ids) {
          const i = review.pending.findIndex((t) => t.id === id);
          if (i < 0) { results.push({ id, ok: false, error: "不在待审列" }); continue; }
          const t = review.pending.splice(i, 1)[0];
          t.status = "owner-decision"; t.ownerDecisionNote = b.note.trim(); t.ownerDecidedAt = new Date().toISOString(); t.by = b.by || "";
          review.ownerDecision.push(t);
          results.push({ id, ok: true });
        }
        send(res, 200, { ok: true, results });
        return;
      }
      if (req.method === "POST" && p === "/api/review") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        const src = review.pending.findIndex((t) => t.id === b.id) >= 0 ? review.pending : review.ownerDecision;
        const i = src.findIndex((t) => t.id === b.id);
        if (i < 0) { send(res, 400, { error: "任务不在待审/待主人决定列" }); return; }
        const t = src.splice(i, 1)[0];
        t.status = b.decision; t.by = b.by || ""; t.at = new Date().toISOString(); t.note = b.note || "";
        review.decided.unshift(t);
        send(res, 200, { ok: true });
        return;
      }
      if (req.method === "POST" && p === "/api/review/bulk") {
        const b = await readBody(req);
        posts.push({ path: p, body: b });
        send(res, 200, { results: (b.ids || []).map((id) => ({ id, ok: true })) });
        return;
      }
      if (req.method === "GET" && p === "/api/state") { send(res, 200, STATE); return; }
      if (req.method === "GET" && p === "/__test__/reset") {
        review = freshReview(Number(u.searchParams.get("od") ?? 1), Number(u.searchParams.get("pending") ?? 3));
        posts = [];
        send(res, 200, { ok: true });
        return;
      }
      if (req.method === "GET" && p === "/__test__/posts") { send(res, 200, { posts }); return; }
      if (req.method === "GET" && p === "/__test__/review") { send(res, 200, reviewPayload()); return; }
      if (req.method === "GET" && p === "/__test__/odkey") { odKey = u.searchParams.get("key") === "dash" ? "dash" : "camel"; send(res, 200, { ok: true, odKey }); return; }
      if (p.startsWith("/api/")) { send(res, 200, {}); return; } // 其余接口桩：空对象，各 loader 自带 try/catch
      res.writeHead(404); res.end("not found");
    });
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await listenAsync(server, PORT);
      return;
    } catch (e) {
      await closeServer(server);
      if (e?.code !== "EADDRINUSE" || attempt === 4) throw e;
      PORT = pickPort(23100, 900);
      BASE = `http://127.0.0.1:${PORT}`;
    }
  }
}

/* ---------- CDP ---------- */
let chrome, ws, msgId = 0;
const cdpPending = new Map();
const pageErrors = [];
function cdp(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    cdpPending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJs(expression, awaitPromise = false) {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
  if (r.exceptionDetails) throw new Error("页面 JS 异常：" + JSON.stringify(r.exceptionDetails).slice(0, 600));
  return r.result ? r.result.value : undefined;
}
async function waitFor(expression, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { if (await evalJs(expression)) return true; } catch { /* 再试 */ }
    await sleep(200);
  }
  throw new Error("等待超时：" + expression);
}
async function loadPage(file) {
  await cdp("Page.navigate", { url: BASE + "/" + file });
  await waitFor(`document.readyState === 'complete' && document.querySelectorAll('#review-pending .review-card').length >= 1`);
  // 桩掉弹窗，避免 headless 下 alert/prompt 阻塞脚本
  await evalJs(`window.__alerts = []; window.alert = (m) => { window.__alerts.push(String(m)); }; window.prompt = () => (window.__promptValue || '');`);
  await sleep(300);
}
async function testReset(query = "") {
  await fetch(BASE + "/__test__/reset" + query);
  await fetch(BASE + "/__test__/odkey?key=camel");
}
async function measureHeights() {
  const panes = ["overview", "alerts", "audit", "board", "review", "inbox", "project", "outputs", "workspace", "usage", "diagnosis"];
  const out = {};
  for (const name of panes) {
    out[name] = await evalJs(`switchTab(${JSON.stringify(name)}); document.querySelector('.page[data-pane="${name}"]').scrollHeight`);
  }
  return out;
}

before(async () => {
  await startServer();
  CDP_PORT = await pickFreePort(24100, 900); // CDP 端口先探查，撞车即重选（任务 #740）。
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "od-chrome-"));
  chrome = spawn(CHROME, ["--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
    `--remote-debugging-port=${CDP_PORT}`, "--window-size=1600,900", `--user-data-dir=${profile}`, "about:blank"],
    { stdio: "ignore" });
  const t0 = Date.now();
  let targets;
  while (Date.now() - t0 < 30000) {
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); break; }
    catch { await sleep(300); }
  }
  assert.ok(targets, "CDP 未启动");
  const page = targets.find((t) => t.type === "page");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && cdpPending.has(m.id)) { cdpPending.get(m.id).resolve(m.result || {}); cdpPending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") pageErrors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300));
  };
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
});

after(async () => {
  try { ws && ws.close(); } catch {}
  try { chrome && chrome.kill(); } catch {}
  await new Promise((r) => server.close(r));
});

test("待审行有「待主人决定」按钮，待主人决定区单独列出", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.querySelectorAll('[data-owner-decide]').length`), 3);
  assert.match(await evalJs(`document.querySelector('[data-owner-decide="101"]').textContent`), /待主人决定/);
  assert.equal(await evalJs(`document.querySelectorAll('#review-owner-decision .review-card').length`), 1);
  assert.match(await evalJs(`document.getElementById('review-owner-decision').textContent`), /#100/);
});

test("原因框必填：空原因不提交，取消不标记", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('[data-owner-decide="101"]').click()`);
  assert.notEqual(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none");
  await evalJs(`document.getElementById('rv-od-note-ok').click()`);
  await sleep(500);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  assert.equal(posts.posts.filter((p) => p.path === "/api/review/owner-decision").length, 0, "空原因不应发 POST");
  assert.match((await evalJs(`window.__alerts.join(' ')`)), /原因/);
  assert.notEqual(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none", "空原因提交后原因框应仍打开");
  await evalJs(`document.getElementById('rv-od-note-cancel').click()`);
  assert.equal(await evalJs(`document.getElementById('rv-od-note-box').style.display`), "none");
  assert.equal(await evalJs(`document.querySelectorAll('#review-pending .review-card').length`), 3);
});

test("填原因标记：POST /api/review/owner-decision，两列刷新", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('[data-owner-decide="102"]').click()`);
  await evalJs(`document.getElementById('rv-od-note').value = '等主人拍板'; document.getElementById('rv-od-note-ok').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 2 && document.querySelectorAll('#review-owner-decision .review-card').length === 2`);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const mark = posts.posts.find((p) => p.path === "/api/review/owner-decision");
  assert.ok(mark, "应 POST /api/review/owner-decision");
  assert.deepEqual(mark.body.ids, [102]);
  assert.equal(mark.body.note, "等主人拍板");
  assert.equal(mark.body.by, "总管");
  const odText = await evalJs(`document.getElementById('review-owner-decision').textContent`);
  assert.match(odText, /#102/);
  assert.match(odText, /等主人拍板/);
  assert.match(odText, /标记/);
  assert.match(await evalJs(`document.getElementById('review-counts').textContent`), /待主人决定 2/);
});

test("待主人决定行可决定：过审后两列刷新", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('#review-owner-decision [data-decide="approved"]').click()`);
  await waitFor(`document.querySelectorAll('#review-owner-decision .review-card').length === 0`);
  assert.match(await evalJs(`document.getElementById('review-decided').textContent`), /#100/);
  assert.equal(await evalJs(`document.querySelectorAll('#review-pending .review-card').length`), 3, "决定待主人决定项不应动 pending 列");
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const d = posts.posts.find((p) => p.path === "/api/review");
  assert.ok(d && d.body.id === 100 && d.body.decision === "approved");
});

test("待审计数只计 pending，不含待主人决定", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.getElementById('review-bdg').textContent`), "3");
  assert.match(await evalJs(`document.getElementById('review-counts').textContent`), /待审 3 · 待主人决定 1/);
  const kpi = await evalJs(`[...document.querySelectorAll('.kpi-card')].find(c => c.textContent.includes('待审')).querySelector('.kpi-card__value').textContent`);
  assert.equal(kpi, "3");
});

test("页面高度不回归（1600x900）：总览 ≤1080px，其余 ≤1350px；空待主人决定时与 v47 基线差 ≤80px", { timeout: 120000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  const h = await measureHeights();
  assert.ok(h.overview <= 1080, `总览高度 ${h.overview} 超过 1080`);
  for (const [k, v] of Object.entries(h)) {
    if (k === "overview") continue;
    assert.ok(v <= 1350, `${k} 高度 ${v} 超过 1350`);
  }
  // 空待主人决定时，与 v47 基线同数据对比
  await testReset("?od=0");
  await loadPage("console-owner-decision.html");
  const hNew = await evalJs(`switchTab('review'); document.querySelector('.page[data-pane="review"]').scrollHeight`);
  await loadPage("console-v47.html");
  const hOld = await evalJs(`switchTab('review'); document.querySelector('.page[data-pane="review"]').scrollHeight`);
  assert.ok(hNew - hOld <= 80, `空待主人决定时待审页比基线高 ${hNew - hOld}px（新 ${hNew}，基线 ${hOld}），超过 80px`);
});

test("字段名兼容：服务端用 'owner-decision' 键返回时同样渲染", { timeout: 60000 }, async () => {
  await testReset();
  await fetch(BASE + "/__test__/odkey?key=dash");
  await loadPage("console-owner-decision.html");
  assert.equal(await evalJs(`document.querySelectorAll('#review-owner-decision .review-card').length`), 1);
  assert.match(await evalJs(`document.getElementById('review-owner-decision').textContent`), /#100/);
});

test("回归：原有过审/驳回仍可用", { timeout: 60000 }, async () => {
  await testReset();
  await loadPage("console-owner-decision.html");
  await evalJs(`document.querySelector('#review-pending [data-decide="approved"][data-id="101"]').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 2`);
  assert.match(await evalJs(`document.getElementById('review-decided').textContent`), /#101/);
  await evalJs(`window.__promptValue = '数据口径不对'; document.querySelector('#review-pending [data-decide="rejected"][data-id="102"]').click()`);
  await waitFor(`document.querySelectorAll('#review-pending .review-card').length === 1`);
  const posts = await (await fetch(BASE + "/__test__/posts")).json();
  const rej = posts.posts.filter((p) => p.path === "/api/review").find((p) => p.body.decision === "rejected");
  assert.ok(rej && rej.body.id === 102 && rej.body.note === "数据口径不对");
});

});

// ===== section: test_console_scan_alerts.mjs (framework) =====
const __missing1911_test_console_scan_alerts_mjs = ["../server-scan-alerts-716.patch"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_scan_alerts_mjs ? describe.skip : describe)("test_console_scan_alerts.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_scan_alerts.mjs — 控制台扫描告警与审计（任务 #716，返工 #714）。
// 隔离实例：把 server-scan-alerts-716.patch 打到一份 v82 server.mjs 副本上，
// 在临时目录起真控制台进程（假 GHOSTBUS_DATA、假 WS_ROOT），走 HTTP 查
// /api/alerts 与 /api/audit；不碰现网、不联网、不动真实密钥与令牌。
// 运行：node --test tests/test_console_scan_alerts.mjs
// （与 server-scan-alerts-716.patch 保持同一相对布局：测试在 tests/ 下，
//  补丁在上一级；被测 server.mjs 取自任务目录的 v82 基线副本，见下 SERVER_SRC。
//  v82 server.mjs 另 import ./server-usage-nudge-writeback.mjs，测试会把它
//  一并拷进临时控制台目录——该文件也在任务目录里，与共享区现网版一致。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PATCH_FILE = path.join(HERE, "..", "server-scan-alerts-716.patch");
// 被测 server.mjs 的来源（按顺序取第一个存在的文件）：
//   1）环境变量 FLEET_CONSOLE_SERVER_SRC；
//   2）补丁同目录的 server-v82.mjs（任务目录的 v82 基线副本，
//      293683 字节，sha256 0c6c96c7…，与共享区 server-v82.mjs.b64 解码一致）；
//   3）补丁同目录的 server.mjs（复跑时把现网控制台 server.mjs 放到任务目录即可）。
// 不再回退旧仓库副本：#714 的教训——旧版基线能让补丁试打通过却与现网不符。
function resolveServerSrc() {
  const candidates = [
    process.env.FLEET_CONSOLE_SERVER_SRC || "",
    path.join(HERE, "..", "server-v82.mjs"),
    path.join(HERE, "..", "server.mjs"),
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error("server.mjs not found: set FLEET_CONSOLE_SERVER_SRC or place " +
    "the v82 console server.mjs (shared area server-v82.mjs.b64, decoded) " +
    "next to server-scan-alerts-716.patch");
}
const SERVER_SRC = resolveServerSrc();
// v82 server.mjs 依赖的同目录模块（任务 #690）：
//   1）环境变量 FLEET_CONSOLE_NUDGE_SRC；
//   2）补丁同目录的 server-usage-nudge-writeback.mjs（任务目录，与共享区现网版一致）。
function resolveNudgeSrc() {
  const candidates = [
    process.env.FLEET_CONSOLE_NUDGE_SRC || "",
    path.join(HERE, "..", "console", "server-usage-nudge-writeback.mjs"),
    path.join(HERE, "..", "server-usage-nudge-writeback.mjs"),
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error("server-usage-nudge-writeback.mjs not found: set " +
    "FLEET_CONSOLE_NUDGE_SRC or place the file next to " +
    "server-scan-alerts-716.patch");
}
const NUDGE_SRC = resolveNudgeSrc();

const FAKE_DATA = { agents: [], tasks: [], messages: [], events: [], files: {}, seq: 0 };
const HITS = [
  { at: "2026-12-09T07:00:00.000Z", path: "keys.txt", features: ["aws-access-key"], size: 40 },
  { at: "2026-12-09T07:05:00.000Z", path: "sub/token.txt", features: ["github-token", "slack-token"], size: 120 },
];

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

// 新隔离控制台：server.mjs 副本 + 补丁 + 假数据 + 假 WS_ROOT；hitsText 为
// null 时不写 .scan-secret-hits.json（模拟无命中），为字符串时原样写入。
async function startConsole(t, hitsText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "console-scan-"));
  const consoleDir = path.join(dir, "console");
  const wsRoot = path.join(dir, "ws");
  fs.mkdirSync(consoleDir, { recursive: true });
  fs.mkdirSync(wsRoot, { recursive: true });
  fs.copyFileSync(SERVER_SRC, path.join(consoleDir, "server.mjs"));
  fs.copyFileSync(NUDGE_SRC, path.join(consoleDir, "server-usage-nudge-writeback.mjs"));
  const patched = spawnSync("patch", ["-p1", "--quiet", "-i", PATCH_FILE],
    { cwd: consoleDir });
  assert.equal(patched.status, 0, `patch failed: ${patched.stderr.toString()}`);
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(FAKE_DATA));
  if (hitsText !== null) {
    fs.writeFileSync(path.join(wsRoot, ".scan-secret-hits.json"), hitsText);
  }
  const port = await freePort();
  const proc = spawn(process.execPath, ["server.mjs"], {
    cwd: consoleDir,
    env: { ...process.env, GHOSTBUS_DATA: dataFile, FLEET_WS_ROOT: wsRoot,
      FLEET_CONSOLE_PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => {
    try { proc.kill("SIGTERM"); } catch { /* already gone */ }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      const r = await fetch(`${base}/api/alerts`);
      if (r.ok) break;
    } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error("console did not start in 15s");
    await new Promise((r) => setTimeout(r, 150));
  }
  return { base };
}

const scanAlerts = (doc) => (doc.alerts || []).filter((a) => a.kind === "scan.secret-hit");
const scanAudit = (doc) => (doc.audit || []).filter((e) => e.action === "scan.secret-hit");

test("/api/alerts：命中出 warning，含路径与特征名", async (t) => {
  const { base } = await startConsole(t, JSON.stringify(HITS, null, 2));
  const doc = await (await fetch(`${base}/api/alerts`)).json();
  const found = scanAlerts(doc);
  assert.equal(found.length, 2);
  for (const a of found) assert.equal(a.level, "warning");
  const byPath = Object.fromEntries(found.map((a) => [a.title.match(/文件 (\S+) 疑似/)?.[1], a]));
  assert.ok(byPath["keys.txt"].title.includes("aws-access-key"));
  assert.ok(byPath["keys.txt"].detail.includes("aws-access-key"));
  assert.ok(byPath["sub/token.txt"].title.includes("github-token"));
  assert.ok(byPath["sub/token.txt"].title.includes("slack-token"));
  assert.equal(byPath["keys.txt"].agent, "fleet-ws");
});

test("/api/alerts：不同命中的 fingerprint 各不相同", async (t) => {
  const { base } = await startConsole(t, JSON.stringify(HITS, null, 2));
  const doc = await (await fetch(`${base}/api/alerts`)).json();
  const fps = scanAlerts(doc).map((a) => a.fingerprint);
  assert.equal(new Set(fps).size, 2);
  assert.ok(fps[0].startsWith("warning:scan.secret-hit:keys.txt:"));
  assert.ok(fps[1].startsWith("warning:scan.secret-hit:sub/token.txt:"));
});

test("/api/audit：每条命中记一条 scan.secret-hit", async (t) => {
  const { base } = await startConsole(t, JSON.stringify(HITS, null, 2));
  const doc = await (await fetch(`${base}/api/audit`)).json();
  const found = scanAudit(doc);
  assert.equal(found.length, 2);
  const byTarget = Object.fromEntries(found.map((e) => [e.target, e]));
  assert.equal(byTarget["keys.txt"].actor, "fleet-ws");
  assert.ok(byTarget["keys.txt"].detail.includes("aws-access-key"));
  assert.ok(byTarget["sub/token.txt"].detail.includes("github-token"));
});

test("无命中文件时：无扫描告警、无扫描审计", async (t) => {
  const { base } = await startConsole(t, null);
  const alerts = await (await fetch(`${base}/api/alerts`)).json();
  assert.equal(scanAlerts(alerts).length, 0);
  const audit = await (await fetch(`${base}/api/audit`)).json();
  assert.equal(scanAudit(audit).length, 0);
});

test("命中文件损坏时：/api/alerts 仍 200 且无扫描告警", async (t) => {
  const { base } = await startConsole(t, "{not json!!!");
  const res = await fetch(`${base}/api/alerts`);
  assert.equal(res.status, 200);
  const doc = await res.json();
  assert.equal(scanAlerts(doc).length, 0);
});

});

// ===== section: test_console_scrollbar_870.mjs (script) =====
const __missing1911_test_console_scrollbar_870_mjs = ["../console-v114.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_scrollbar_870_mjs ? test.skip : test)("test_console_scrollbar_870.mjs [#1911 retired: historical fixture missing]", async () => {
// 任务 #870：滚动条样式与主色调一致。
// 用法：node tests/test_console_scrollbar_870.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v113 基线路径可做对照（应至少 3 项失败）。

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v114.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

const rules = new Map();
for (const m of cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (!sel) continue;
  rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
}
const rule = sel => rules.get(sel) || "";
const decl = (sel, prop) => {
  const m = rule(sel).match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  return m ? m[1].trim() : null;
};

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// Firefox 等价规则：全站细滚动条 + 滑块/轨道同色口径
check("Firefox：* scrollbar-width 为 thin", decl("*", "scrollbar-width") === "thin");
check("Firefox：* scrollbar-color 为 var(--text-3) transparent",
  decl("*", "scrollbar-color") === "var(--text-3) transparent");

// WebKit 伪元素齐全：尺寸/轨道/滑块/悬停/拐角
check("WebKit：*::-webkit-scrollbar 宽高均为 8px（细滚动条）",
  decl("*::-webkit-scrollbar", "width") === "8px" &&
  decl("*::-webkit-scrollbar", "height") === "8px");
check("WebKit：轨道透明", decl("*::-webkit-scrollbar-track", "background") === "transparent");
check("WebKit：滑块用已有雾蓝灰令牌 var(--text-3)",
  decl("*::-webkit-scrollbar-thumb", "background") === "var(--text-3)");
check("WebKit：滑块圆角 + 透明边框收细（padding-box 裁剪）",
  decl("*::-webkit-scrollbar-thumb", "border-radius") === "999px" &&
  decl("*::-webkit-scrollbar-thumb", "border") === "2px solid transparent" &&
  decl("*::-webkit-scrollbar-thumb", "background-clip") === "padding-box");
check("WebKit：滑块悬停加深一档 var(--text-2)",
  decl("*::-webkit-scrollbar-thumb:hover", "background") === "var(--text-2)" &&
  decl("*::-webkit-scrollbar-thumb:hover", "background-clip") === "padding-box");
check("WebKit：拐角透明", decl("*::-webkit-scrollbar-corner", "background") === "transparent");

// 全站覆盖：实际存在的 overflow:auto 容器都在，靠 * 统一规则覆盖，无专属滚动条规则
const CONTAINERS = [".nav-list", ".content", ".table-scroll", "pre.plain",
  ".ws-trash-list", ".drawer-body", ".board-column", ".cmdk-list"];
check("盘点容器均存在且为 overflow auto（纵/横）",
  CONTAINERS.every(s => /overflow(-[xy])?\s*:\s*auto/.test(rule(s))));
check("无容器专属 ::-webkit-scrollbar 规则（统一走 *）",
  [...rules.keys()].filter(s => s.includes("::-webkit-scrollbar"))
    .every(s => s.startsWith("*::")));
check("scrollbar 声明只出现在统一集合与既有 thin 声明内",
  [...rules.entries()].every(([sel, body]) => {
    if (!/scrollbar/.test(body)) return true;
    if (sel === "*" || sel.startsWith("*::")) return true;
    // 基线既有：.table-scroll / 移动端 .nav-list / .board-column 的 scrollbar-width:thin
    return /(?:^|;)\s*scrollbar-width\s*:\s*thin\s*(;|$)/.test(body) &&
      !/scrollbar-color|::-webkit-scrollbar/.test(sel + body);
  }));

// 颜色只用已有令牌、无新色值、令牌未改
check("滚动条颜色只用已有令牌（--text-3/--text-2/transparent，无十六进制）",
  ["*", "*::-webkit-scrollbar-track", "*::-webkit-scrollbar-thumb",
   "*::-webkit-scrollbar-thumb:hover", "*::-webkit-scrollbar-corner"]
    .every(s => !/#[0-9a-fA-F]{3,8}\b/.test(rule(s))));
const BASE_HEX = new Set(["#f3f5f7", "#ffffff", "#eef1f5", "#fcfdfe", "#dbe1e9", "#242b34",
  "#5f6d7e", "#8b96a5", "#3f6188", "#3e7a5f", "#2f6b4f", "#a87f35", "#8a6420", "#ac4b3e",
  "#9c4234", "#000", "#fff", "#222", "#ccc"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
check("令牌本身未改（--text-2/--text-3/--surface-2）",
  css.includes("--text-2:#5f6d7e") && css.includes("--text-3:#8b96a5") &&
  css.includes("--surface-2:#eef1f5"));

// 布局口径不变：不预留 gutter、页面高度口径不变
check("不加 scrollbar-gutter（不常驻预留槽宽，保布局尺寸）",
  !/scrollbar-gutter/.test(cssNoComments));
check("页面高度口径不变（html,body 100% / .app-shell 100dvh）",
  decl("html,body", "height") === "100%" &&
  (rule(".app-shell").includes("height:100vh") && rule(".app-shell").includes("height:100dvh")));

// 内联 JS 可编译
let jsOk = true, jsCount = 0;
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  if (!m[1].trim()) continue;
  jsCount++;
  try { new vm.Script(m[1]); } catch { jsOk = false; }
}
check(`内联 JS 可编译（${jsCount} 段）`, jsOk && jsCount > 0);

console.log(`\n${pass} 通过 / ${fail} 失败`);
assert.equal((fail ? 1 : 0), 0, "[#1911 harness] process.exit adapted to assert");

});

// ===== section: test_console_search_highlight_850.mjs (script) =====
const __missing1911_test_console_search_highlight_850_mjs = ["../console-v107.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_search_highlight_850_mjs ? test.skip : test)("test_console_search_highlight_850.mjs [#1911 retired: historical fixture missing]", async () => {
// #850 搜索关键词高亮测试：node test_console_search_highlight_850.mjs <console.html>
// 抽取页面内 esc + hl 定义实测，并静态核对四处搜索渲染接线与 mark.hl 令牌样式。
const path = process.argv[2] || 'console-v107.html';
const html = fs.readFileSync(path, 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const escM = html.match(/const esc = [^\n]+/);
const hlM = html.match(/function hl\(text, q\)\{[\s\S]*?\n\}/);
ok('hl 函数存在', !!hlM);
let hl = null, esc = null;
if (escM && hlM) {
  ({ esc, hl } = new Function(escM[0] + '\n' + hlM[0] + '\nreturn { esc, hl };')());
}
const count = s => (String(s).match(/<mark class="hl">/g) || []).length;
if (hl) {
  ok('已知词高亮且计数正确', hl('搜索高亮搜索', '搜索') === '<mark class="hl">搜索</mark>高亮<mark class="hl">搜索</mark>' && count(hl('搜索高亮搜索', '搜索')) === 2, hl('搜索高亮搜索', '搜索'));
  ok('大小写不敏感多处全标', count(hl('Foo foo FOO bar', 'foo')) === 3 && hl('Foo', 'foo') === '<mark class="hl">Foo</mark>');
  ok('正则特殊字符不报错且字面命中', hl('a+b (c) [d] .*', '.*') === 'a+b (c) [d] <mark class="hl">.*</mark>' && hl('a+b', 'a+b') === '<mark class="hl">a+b</mark>' && hl('x(y', '(') === 'x<mark class="hl">(</mark>y');
  ok('空/空白关键词不高亮且与 esc 一致', hl('<b>&"', '') === esc('<b>&"') && hl('abc', '   ') === 'abc' && hl('abc', null) === 'abc' && hl('abc', undefined) === 'abc');
  ok('HTML 转义不被破坏（先转义再标、防注入）',
    hl('<script>alert(1)</script>', 'script') === '&lt;<mark class="hl">script</mark>&gt;alert(1)&lt;/<mark class="hl">script</mark>&gt;' &&
    !hl('<img src=x onerror=1>', 'img').includes('<img') &&
    hl('a & b', '&') === 'a <mark class="hl">&amp;</mark> b');
  ok('无命中与基线渲染一致', hl('标题 <x>', '不存在') === esc('标题 <x>'));
  ok('关键词首尾空白忽略、相邻命中全标', count(hl('abab', ' ab ')) === 2);
} else {
  for (const n of ['已知词高亮且计数正确', '大小写不敏感多处全标', '正则特殊字符不报错且字面命中', '空/空白关键词不高亮且与 esc 一致', 'HTML 转义不被破坏（先转义再标、防注入）', '无命中与基线渲染一致', '关键词首尾空白忽略、相邻命中全标'])
    ok(n, false, 'hl 缺失');
}
ok('看板筛选三列传 boardFilter.q 高亮标题',
  (html.match(/taskLine\(t, boardMeta\(t\), undefined, (?:true|false), boardFilter\.q\)/g) || []).length === 3 &&
  html.includes('${hl(t.title, hlQ)}'));
ok('待审区待审列表传 review-q 高亮标题与结果',
  html.includes("slice.map(t => reviewItem(t, $('review-q').value))") &&
  html.includes('${hl(t.result, hlQ)}'));
ok('工作区搜索高亮路径且记住查询词',
  (html.match(/\$\{hl\(rel, wsSearchQ\)\}/g) || []).length === 2 && html.includes('wsSearchQ = q;'));
ok('命令面板高亮标签', html.includes("${hl(it.label, $('cmdk-input') ? $('cmdk-input').value : '')}"));
ok('mark.hl 只用现有令牌（--border/--accent，无新色值）',
  /mark\.hl\{background:var\(--border\);color:var\(--accent\);/.test(html) &&
  !/mark\.hl\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
console.log(`\n${pass} passed, ${fail} failed (${path})`);
assert.equal((fail ? 1 : 0), 0, "[#1911 harness] process.exit adapted to assert");

});

// ===== section: test_console_silence_get_readonly_788.mjs (framework) =====
const __missing1911_test_console_silence_get_readonly_788_mjs = ["../server-788.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_silence_get_readonly_788_mjs ? describe.skip : describe)("test_console_silence_get_readonly_788.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_silence_get_readonly_788.mjs — GET /api/alerts/silence 改纯读（任务 #788）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-788.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；基线对照另起一台
// server-v95.mjs 跑同一断言，应失败（证明测试能抓到读接口写文件）。
// 运行：node --test tests/test_console_silence_get_readonly_788.mjs
//   （被测文件默认取本文件 ../server-788.mjs，可用 SERVER_MJS 覆盖；
//    基线默认取 ../server-v95.mjs，可用 BASELINE_MJS 覆盖；
//    以基线为被测文件时套件应失败：
//    SERVER_MJS=../server-v95.mjs node --test tests/test_console_silence_get_readonly_788.mjs）
// （与 server-788.mjs、server-v95.mjs、server-usage-nudge-writeback.mjs 放同一目录即可；
//  不碰任何令牌，不联网，不动现网文件）。
// 改动（见 README-788.md）：① GET /api/alerts/silence 去掉 writeSilences(live)
// （纯读，不写文件）；② DELETE 改用 listSilences(Date.now())，写路径顺带清过期；
// ③ POST 本就先 listSilences 再写，不用改。任何接口返回内容均不变。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 环境变量给相对路径时按测试文件所在目录解析（与 cwd 无关）。
const resolveFromHere = (p) => path.isAbsolute(p) ? p : path.join(HERE, p);
const SERVER_MJS = resolveFromHere(process.env.SERVER_MJS || "../server-788.mjs");
const BASELINE_MJS = resolveFromHere(process.env.BASELINE_MJS || "../server-v95.mjs");
const NUDGE_MJS = path.join(HERE, "..", "server-usage-nudge-writeback.mjs");
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();

function makeData() {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: [], messages: [], events: [], files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call，心跳等一律返回 ok。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-silence-readonly-788-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const silenceFile = path.join(tmp, "alerts-silence.json");
let child = null;
let childLog = "";

function seedSilences(list) {
  fs.writeFileSync(silenceFile, JSON.stringify(list, null, 2));
  // 把 mtime 钉到 1 小时前：任何写操作都会让 mtime 变大，极易察觉。
  const past = new Date(Date.now() - 3600e3);
  fs.utimesSync(silenceFile, past, past);
}
function readSilenceFile() {
  return JSON.parse(fs.readFileSync(silenceFile, "utf8"));
}
function fileState() {
  const st = fs.statSync(silenceFile);
  const buf = fs.readFileSync(silenceFile);
  return { mtimeMs: st.mtimeMs, sha: crypto.createHash("sha256").update(buf).digest("hex") };
}
const expired = (kind = "member-silent", agent = "worker-01") =>
  ({ kind, agent, until: new Date(Date.now() - 3600e3).toISOString() });
const live = (kind = "member-silent", agent = "worker-01") =>
  ({ kind, agent, until: new Date(Date.now() + 3600e3).toISOString() });

async function req(method, p, body, base = BASE) {
  const r = await fetch(base + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}

async function startServer(serverFile, dir, port) {
  const srvFile = path.join(dir, "server.mjs");
  fs.copyFileSync(serverFile, srvFile);
  fs.copyFileSync(NUDGE_MJS, path.join(dir, "server-usage-nudge-writeback.mjs"));
  fs.writeFileSync(path.join(dir, "ghostbus-data.json"), JSON.stringify(makeData()));
  fs.writeFileSync(path.join(dir, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "fake-console-token");
  fs.writeFileSync(path.join(dir, "fleet-ws-token.txt"), "fake-fleet-ws-token");
  fs.mkdirSync(path.join(dir, "ws"));
  const c = spawn(process.execPath, [srvFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: path.join(dir, "ghostbus-data.json"),
      FLEET_CONSOLE_PORT: String(port),
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_WS_ROOT: path.join(dir, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
      FLEET_WS_TOKEN_FILE: path.join(dir, "fleet-ws-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  c.stdout.on("data", (d) => { log += d; });
  c.stderr.on("data", (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(base + "/api/alerts/silence");
      if (r.ok) return { child: c, base, log: () => log };
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  c.kill("SIGTERM");
  throw new Error("server did not start; log: " + log);
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify(makeData()));
  const s = await startServer(SERVER_MJS, tmp, PORT);
  child = s.child;
  childLog = s.log;
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("1. GET 纯读：已过期静默在文件里，两次 GET 后文件 mtime 与内容均不变", async () => {
  const e = expired();
  const l = live("task-stuck", "worker-02");
  seedSilences([e, l]);
  const before = fileState();
  const r1 = await req("GET", "/api/alerts/silence");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const r2 = await req("GET", "/api/alerts/silence");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  const afterState = fileState();
  assert.equal(afterState.mtimeMs, before.mtimeMs,
    `mtime 变了：${before.mtimeMs} -> ${afterState.mtimeMs}（GET 写了文件）`);
  assert.equal(afterState.sha, before.sha, "文件内容变了（GET 写了文件）");
  assert.deepEqual(readSilenceFile(), [e, l]);
});

test("2. GET 返回仍过滤掉过期项：只返回未过期静默", async () => {
  const r = await req("GET", "/api/alerts/silence");
  assert.equal(r.status, 200);
  assert.equal(r.json.silences.length, 1, JSON.stringify(r.json));
  assert.equal(r.json.silences[0].kind, "task-stuck");
  assert.equal(r.json.silences[0].agent, "worker-02");
});

test("3. POST 行为不变：新建返回 ok 与 until（约 1 小时后），且写路径顺带清掉过期项", async () => {
  seedSilences([expired()]);
  const before = Date.now();
  const r = await req("POST", "/api/alerts/silence",
    { kind: "member-silent", agent: "worker-01", hours: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.silence.kind, "member-silent");
  assert.equal(r.json.silence.agent, "worker-01");
  const until = Date.parse(r.json.silence.until);
  assert.ok(until - before >= 59 * 60 * 1000 && until - before <= 61 * 60 * 1000,
    r.json.silence.until);
  const list = await req("GET", "/api/alerts/silence");
  assert.equal(list.json.silences.length, 1, JSON.stringify(list.json));
  assert.equal(list.json.silences[0].until, r.json.silence.until);
  // 写路径已清过期：文件里只剩新建这一条。
  assert.equal(readSilenceFile().length, 1, JSON.stringify(readSilenceFile()));
  assert.equal(readSilenceFile()[0].kind, "member-silent");
});

test("4. DELETE 行为不变：删未过期条目返回 ok 与 deleted，列表为空，再删 404", async () => {
  const r = await req("DELETE", "/api/alerts/silence?kind=member-silent&agent=worker-01");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.deleted.kind, "member-silent");
  const list = await req("GET", "/api/alerts/silence");
  assert.equal(list.json.silences.length, 0, JSON.stringify(list.json));
  const again = await req("DELETE", "/api/alerts/silence?kind=member-silent&agent=worker-01");
  assert.equal(again.status, 404, JSON.stringify(again.json));
});

test("5. DELETE 写路径清过期：删未过期条目后，文件里的过期项也被清掉", async () => {
  seedSilences([expired("member-silent", "worker-01"), live("task-stuck", "worker-02")]);
  const r = await req("DELETE", "/api/alerts/silence?kind=task-stuck&agent=worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deleted.kind, "task-stuck");
  assert.deepEqual(readSilenceFile(), [], JSON.stringify(readSilenceFile()));
  const list = await req("GET", "/api/alerts/silence");
  assert.equal(list.json.silences.length, 0, JSON.stringify(list.json));
});

test("6. POST 校验不变：缺 kind、hours 非法均 400", async () => {
  const noKind = await req("POST", "/api/alerts/silence", { agent: "worker-01", hours: 1 });
  assert.equal(noKind.status, 400, JSON.stringify(noKind.json));
  const badHours = await req("POST", "/api/alerts/silence",
    { kind: "member-silent", hours: 0 });
  assert.equal(badHours.status, 400, JSON.stringify(badHours.json));
});

test("7. GET 不创建文件：静默文件不存在时 GET 返回空列表，文件仍不存在", async () => {
  fs.rmSync(silenceFile, { force: true });
  assert.equal(fs.existsSync(silenceFile), false);
  const r = await req("GET", "/api/alerts/silence");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { silences: [] }, JSON.stringify(r.json));
  assert.equal(fs.existsSync(silenceFile), false, "GET 创建了 alerts-silence.json");
});

test("8. 基线对照：v95 的 GET 会写文件（一次 GET 后 mtime/内容就变），证明测试能抓到问题", async () => {
  const bTmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-silence-baseline-788-"));
  const bPort = 23000 + Math.floor(Math.random() * 9999);
  let bChild = null;
  try {
    const s = await startServer(BASELINE_MJS, bTmp, bPort);
    bChild = s.child;
    const bSilence = path.join(bTmp, "alerts-silence.json");
    fs.writeFileSync(bSilence, JSON.stringify([expired()], null, 2));
    const past = new Date(Date.now() - 3600e3);
    fs.utimesSync(bSilence, past, past);
    const before = { mtimeMs: fs.statSync(bSilence).mtimeMs,
      sha: crypto.createHash("sha256").update(fs.readFileSync(bSilence)).digest("hex") };
    const r = await req("GET", "/api/alerts/silence", undefined, s.base);
    assert.equal(r.status, 200);
    const afterState = { mtimeMs: fs.statSync(bSilence).mtimeMs,
      sha: crypto.createHash("sha256").update(fs.readFileSync(bSilence)).digest("hex") };
    // 基线 GET 会 writeSilences(live) 清掉过期项：mtime 变大、内容变为空数组。
    assert.ok(afterState.mtimeMs > before.mtimeMs,
      `基线 GET 竟没写文件（mtime ${before.mtimeMs} -> ${afterState.mtimeMs}）——对照失效`);
    assert.notEqual(afterState.sha, before.sha, "基线 GET 竟没改文件内容——对照失效");
    assert.deepEqual(JSON.parse(fs.readFileSync(bSilence, "utf8")), [],
      "基线 GET 应把过期项清出文件");
  } finally {
    if (bChild) bChild.kill("SIGTERM");
    fs.rmSync(bTmp, { recursive: true, force: true });
  }
});

});

// ===== section: test_console_soul.mjs (framework) =====
const __missing1911_test_console_soul_mjs = ["../server-soul.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_soul_mjs ? describe.skip : describe)("test_console_soul.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_soul.mjs — 成员 SOUL 编辑与下发服务端单体测试（任务 #312）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-soul.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假数据文件可改写，
// 用来模拟下发任务完成（回执）与成员静默。不碰令牌、不联网、不动现网文件。
// 运行：node --test tests/test_console_soul.mjs
// （与 server-soul.mjs 配套：共享区里测试放 tests/、服务端放根目录，
// 本地同样是根目录 server-soul.mjs + tests/ 下本文件，相对路径不变。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = fs.existsSync(path.join(HERE, "server-soul.mjs"))
  ? path.join(HERE, "server-soul.mjs")
  : path.join(HERE, "..", "server-soul.mjs");
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();
const OLD = "2026-11-01T00:00:00.000Z"; // 静默成员的 lastSeen：超 30 分钟

const DATA = {
  seq: 5,
  agents: [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: OLD },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
  ],
  tasks: [], messages: [], events: [], files: {},
};

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回新建任务。
const busCalls = [];
let nextTaskId = 601;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    let result;
    if (name === "bus_create_task") {
      result = { content: [{ text: JSON.stringify({
        id: nextTaskId++, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }) }] };
    } else {
      result = { content: [{ text: JSON.stringify({ ok: true }) }] };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-soul-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function readDataFile() {
  return JSON.parse(fs.readFileSync(dataFile, "utf8"));
}
function writeDataFile(d) {
  fs.writeFileSync(dataFile, JSON.stringify(d));
}
function setTaskInData(task) {
  const d = readDataFile();
  const i = d.tasks.findIndex((t) => t.id === task.id);
  if (i >= 0) d.tasks[i] = { ...d.tasks[i], ...task };
  else d.tasks.push(task);
  writeDataFile(d);
}
async function audit(action, target) {
  const r = await req("GET", "/api/audit?limit=50");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return (r.json.audit || []).filter((a) => a.action === action
    && (!target || a.target === target));
}
function createCallsSince(n) {
  return busCalls.slice(n).filter((c) => c.name === "bus_create_task");
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-soul.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const SOUL_01 = "# worker-01 的 SOUL\n\n你是 worker-01，舰队成员。";
const SOUL_02 = "# worker-02 的 SOUL\n\n你是 worker-02，舰队成员。";

test("未保存时 GET 返回空 SOUL 与未下发；POST 保存后 GET 读回一致", async () => {
  const g0 = await req("GET", "/api/soul?name=worker-01");
  assert.equal(g0.status, 200, JSON.stringify(g0.json));
  assert.equal(g0.json.soul, "");
  assert.equal(g0.json.status, "未下发");
  assert.equal(g0.json.taskId, null);
  assert.equal(g0.json.dispatchedAt, null);
  assert.equal(g0.json.effectiveAt, null);

  const s = await req("POST", "/api/soul", { name: "worker-01", soul: SOUL_01, by: "chovy" });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal(s.json.ok, true);
  assert.equal(s.json.soul.soul, SOUL_01);
  assert.equal(s.json.soul.status, "未下发");

  const g1 = await req("GET", "/api/soul?name=worker-01");
  assert.equal(g1.status, 200);
  assert.equal(g1.json.soul, SOUL_01);
  assert.equal(g1.json.status, "未下发");
  // 落盘：souls.json 每成员一份。
  const souls = JSON.parse(fs.readFileSync(path.join(tmp, "souls.json"), "utf8"));
  assert.equal(souls.length, 1);
  assert.equal(souls[0].name, "worker-01");
  assert.equal(souls[0].soul, SOUL_01);
});

test("保存成功记一条审计 soul.updated", async () => {
  const hits = await audit("soul.updated", "member:worker-01");
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.equal(hits[0].actor, "chovy");
  assert.match(hits[0].detail, /字节/);
});

test("保存缺字段、空 SOUL、未知成员回 400，不写 souls.json 新记录", async () => {
  assert.equal((await req("POST", "/api/soul", { soul: SOUL_01 })).status, 400);
  assert.equal((await req("POST", "/api/soul", { name: "worker-01" })).status, 400);
  assert.equal((await req("POST", "/api/soul", { name: "worker-01", soul: "  " })).status, 400);
  const r = await req("POST", "/api/soul", { name: "nobody", soul: SOUL_01 });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, "no member");
  const g = await req("GET", "/api/soul");
  assert.equal(g.status, 400);
  assert.equal(g.json.error, "need name");
  const souls = JSON.parse(fs.readFileSync(path.join(tmp, "souls.json"), "utf8"));
  assert.ok(!souls.some((x) => x.name === "nobody"), "失败保存不应落盘");
});

test("无 SOUL 时 dispatch 回 400 no soul，不建中转任务", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-02", by: "chovy" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "no soul");
  assert.equal(createCallsSince(before).length, 0);
});

test("dispatch 成功：建出中转任务且正文含新 SOUL 全文，状态变待确认", async () => {
  const s = await req("POST", "/api/soul", { name: "worker-02", soul: SOUL_02, by: "chovy" });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-02", by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.status, "待确认");
  assert.ok(Number.isInteger(r.json.taskId), "应返回新建任务 id");
  assert.ok(r.json.dispatchedAt, "应返回下发时间");
  const calls = createCallsSince(before);
  assert.equal(calls.length, 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(calls[0].args.assignee, "worker-02");
  assert.equal(calls[0].args.agent, "console");
  assert.match(calls[0].args.title, /SOUL/);
  assert.ok(calls[0].args.body.includes(SOUL_02), "任务正文须含新 SOUL 全文");
  const g = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g.json.status, "待确认");
  assert.equal(g.json.taskId, r.json.taskId);
  assert.equal(g.json.dispatchedAt, r.json.dispatchedAt);
  assert.equal(g.json.lastDispatchedAt, r.json.dispatchedAt);
  const hits = await audit("soul.dispatched", "member:worker-02");
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.match(hits[0].detail, new RegExp(`#${r.json.taskId}`));
});

test("已有未完成下发任务时重复 dispatch 回 409，不建新任务", async () => {
  const g = await req("GET", "/api/soul?name=worker-02");
  const taskId = g.json.taskId;
  setTaskInData({ id: taskId, title: "SOUL 更新：worker-02", assignee: "worker-02",
    status: "queued", createdAt: NOW, updatedAt: NOW });
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-02", by: "chovy" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "already dispatched");
  assert.equal(r.json.taskId, taskId);
  assert.equal(createCallsSince(before).length, 0);
});

test("回执：任务未完成回 409；完成后 receipt 置已生效并记时间", async () => {
  const g = await req("GET", "/api/soul?name=worker-02");
  const taskId = g.json.taskId;
  const r1 = await req("POST", "/api/soul/receipt", { name: "worker-02", taskId, by: "worker-02" });
  assert.equal(r1.status, 409, JSON.stringify(r1.json));
  assert.equal(r1.json.error, "task not done");
  const doneAt = "2026-12-01T14:30:00.000Z";
  setTaskInData({ id: taskId, status: "done", updatedAt: doneAt });
  const r2 = await req("POST", "/api/soul/receipt", { name: "worker-02", taskId, by: "worker-02" });
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.status, "已生效");
  assert.equal(r2.json.effectiveAt, doneAt);
  const g2 = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g2.json.status, "已生效");
  assert.equal(g2.json.effectiveAt, doneAt);
  const hits = await audit("soul.receipt", "member:worker-02");
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.match(hits[0].detail, new RegExp(`#${taskId}`));
});

test("回执 taskId 不符或无待确认时回 404", async () => {
  const r = await req("POST", "/api/soul/receipt", { name: "worker-02", taskId: 999999 });
  assert.equal(r.status, 404);
  assert.equal(r.json.error, "no pending dispatch");
  const r2 = await req("POST", "/api/soul/receipt", { name: "worker-01", taskId: 601 });
  assert.equal(r2.status, 404);
});

test("GET 自动核对：下发任务已完成时读回即为已生效", async () => {
  const soul = "# chovy 的 SOUL\n\n你是总管 chovy。";
  assert.equal((await req("POST", "/api/soul", { name: "chovy", soul })).status, 200);
  const d = await req("POST", "/api/soul/dispatch", { name: "chovy", by: "chovy" });
  assert.equal(d.status, 200, JSON.stringify(d.json));
  setTaskInData({ id: d.json.taskId, title: "SOUL 更新：chovy", assignee: "chovy",
    status: "done", createdAt: NOW, updatedAt: "2026-12-01T14:40:00.000Z" });
  const g = await req("GET", "/api/soul?name=chovy");
  assert.equal(g.json.status, "已生效");
  assert.equal(g.json.effectiveAt, "2026-12-01T14:40:00.000Z");
  assert.equal(g.json.taskId, d.json.taskId);
});

test("静默成员 dispatch 回 409 member-silent，不建任务并记拒绝审计", async () => {
  const soul = "# worker-03 的 SOUL\n\n你是 worker-03。";
  assert.equal((await req("POST", "/api/soul", { name: "worker-03", soul })).status, 200);
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-03", by: "chovy" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent");
  assert.equal(r.json.agent, "worker-03");
  assert.equal(createCallsSince(before).length, 0);
  const g = await req("GET", "/api/soul?name=worker-03");
  assert.equal(g.json.status, "未下发");
  assert.equal(g.json.taskId, null);
  const hits = await audit("soul.dispatch-refused", "member:worker-03");
  assert.equal(hits.length, 1, JSON.stringify(hits));
});

test("已生效后保存新 SOUL：状态回未下发，最近下发时间保留", async () => {
  const g0 = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g0.json.status, "已生效");
  const dispatchedAt = g0.json.dispatchedAt;
  assert.ok(dispatchedAt, "应有最近下发时间");
  const soul2 = SOUL_02 + "\n\n补充一句新要求。";
  const s = await req("POST", "/api/soul", { name: "worker-02", soul: soul2, by: "chovy" });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal(s.json.soul.status, "未下发");
  assert.equal(s.json.soul.taskId, null);
  assert.equal(s.json.soul.effectiveAt, null);
  assert.equal(s.json.soul.dispatchedAt, dispatchedAt);
  const g1 = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g1.json.soul, soul2);
  assert.equal(g1.json.status, "未下发");
});

test("相同文本重复保存不改状态、不重复记 soul.updated 审计", async () => {
  const before = (await audit("soul.updated", "member:worker-01")).length;
  const g0 = await req("GET", "/api/soul?name=worker-01");
  assert.equal(g0.json.status, "未下发");
  const s = await req("POST", "/api/soul", { name: "worker-01", soul: SOUL_01, by: "chovy" });
  assert.equal(s.status, 200);
  assert.equal(s.json.soul.status, "未下发");
  const afterCount = (await audit("soul.updated", "member:worker-01")).length;
  assert.equal(afterCount, before, "相同文本重复保存不应再记审计");
});

});

// ===== section: test_console_spacing_scale_761.mjs (script) =====
const __missing1911_test_console_spacing_scale_761_mjs = ["../console-v89.html.b64"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_spacing_scale_761_mjs ? test.skip : test)("test_console_spacing_scale_761.mjs [#1911 retired: historical fixture missing]", async () => {
/**
 * test_console_spacing_scale_761.mjs — #761 全站间距刻度统一。
 *
 * 刻度表（8/12/16/24 四档，0 与 auto 不动）：
 *   8  = 紧凑：小卡片内边距、行距、微间距（任务卡片、文件行、表元）
 *   12 = 默认：小卡片内边距、区块标题间距、中等 gap（看板列、通知、抽屉行）
 *   16 = 标准：标准卡片内边距、区块 gap（面板、看板网格、成员卡片）
 *   24 = 大：页面内边距、大区块间距（.content、空态）
 * 值映射（就近刻度）：2,3,4,5,6,7->8；10->12；14->16；18->16；20->16
 * （.empty-state__text margin-bottom 20px 特例 ->24）；28,32,40,48->24。
 * 例外（不在刻度范围内，见 README-761.md）：
 *   控件内部：.btn/.btn--small/.chip/输入框/.badge/.new-tag/.task-dur/.nav-badge
 *   像素定位：.hb-dot/.hb-dot--key/.hb-track/.hb-gaps/.meter/.meter-scale/
 *             .ch-field>label
 *
 * 静态断言（纯 node，不联网）：刻度合规、刻度表抽查、例外未动、
 * 字号与配色未动、diff 只动间距。
 * 渲染断言（有 headless 浏览器时跑 CDP + 本地桩服务，无浏览器时 SKIP）：
 * 1600x900 各页高度在限值内（总览≤1080、其余≤1350），且每页不比同种子
 * 数据的基线高出超过一档（24px）；390 总览与看板均无横向溢出。
 * 高度取两项：documentElement.scrollHeight（验收口径）与 .content
 * scrollHeight（真正滚动的列；文档高被 100dvh 外壳锁死在视口高）。
 * SCREENSHOT_DIR 设置时存截图。
 *
 * 页面定位：CONSOLE_UI_HTML 环境变量优先；否则按仓库布局找
 *   ../task-761/console-ui-761.html.b64 或 ../task-761/console-ui-761.html；
 * 基线：CONSOLE_V89_HTML 环境变量优先，否则 ../console-v89.html.b64。
 *
 * 用法：node tests/test_console_spacing_scale_761.mjs（仓库根目录下跑）
 * 退出码：0 = 全部通过（渲染项无浏览器时记 SKIP）；1 = 有检查失败；
 *   2 = 找不到页面文件或基线文件。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCALE = new Set([0, 8, 12, 16, 24]);
const EXCEPT_SELECTORS = new Set([
  ".btn", ".btn--small", ".chip",
  'input[type="text"],input[type="search"],input[type="number"],select,textarea',
  ".badge", ".new-tag", ".task-dur", ".nav-badge",
  ".hb-dot", ".hb-dot--key", ".hb-track", ".hb-gaps",
  ".meter", ".meter-scale", ".ch-field>label",
]);
const SPACING_PROPS = ["padding", "padding-top", "padding-right",
  "padding-bottom", "padding-left", "margin", "margin-top", "margin-right",
  "margin-bottom", "margin-left", "gap", "row-gap", "column-gap"];

function readMaybeB64(p) {
  const raw = fs.readFileSync(p);
  return p.endsWith(".b64")
    ? Buffer.from(raw.toString("utf8").replace(/\s+/g, ""), "base64").toString("utf8")
    : raw.toString("utf8");
}
function firstExisting(cands) {
  for (const p of cands) if (fs.existsSync(p)) return p;
  return null;
}
const uiPath = firstExisting([
  process.env.CONSOLE_UI_HTML,
  path.resolve(HERE, "..", "task-761", "console-ui-761.html.b64"),
  path.resolve(HERE, "..", "task-761", "console-ui-761.html"),
  path.resolve(HERE, "console-ui-761.html.b64"),
  path.resolve(HERE, "console-ui-761.html"),
].filter(Boolean));
const basePath = firstExisting([
  process.env.CONSOLE_V89_HTML,
  path.resolve(HERE, "..", "console-v89.html.b64"),
  path.resolve(HERE, "..", "console-v89.html"),
  path.resolve(HERE, "console-v89.html.b64"),
].filter(Boolean));
if (!uiPath || !basePath) {
  console.error("找不到页面文件或基线文件：ui=" + uiPath + " base=" + basePath);
  assert.equal((2), 0, "[#1911 harness] process.exit adapted to assert");
}
const html = readMaybeB64(uiPath);
const baseline = readMaybeB64(basePath);
console.log("页面文件：" + uiPath);
console.log("基线文件：" + basePath);

function styleBlock(h) {
  const m = h.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  return m ? m[1] : "";
}
function stripComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ""); }
// {selector: [body, ...]}（去掉注释、空白归一）
function rulesOf(h) {
  const out = new Map();
  for (const m of stripComments(styleBlock(h)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].replace(/\s+/g, " ").trim();
    if (!out.has(sel)) out.set(sel, []);
    out.get(sel).push(m[2]);
  }
  return out;
}
function spacingDecls(body) {
  const out = [];
  for (const m of body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) {
    if (SPACING_PROPS.includes(m[1].trim())) out.push([m[1].trim(), m[2].trim()]);
  }
  return out;
}
function pxNums(v) { return [...v.matchAll(/(-?\d+)px/g)].map((m) => Number(m[1])); }
// 把间距声明里的 px 数值归一为 Npx（其余不动），用于“diff 只动间距”判定
function normalizeSpacing(h) {
  const re = new RegExp(
    `((?:${SPACING_PROPS.join("|")})\\s*:\\s*)([^;}{]+)`, "g");
  return h.replace(re, (m, head, vals) =>
    head + vals.replace(/-?\d+px/g, "Npx"));
}

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

// 1. 刻度合规：除例外选择器外，所有间距 px 值都在 8/12/16/24（或 0/auto）
test("刻度合规：布局间距 px 值全在 8/12/16/24（0/auto 除外，例外选择器除外）", () => {
  const bad = [];
  for (const [sel, bodies] of rulesOf(html)) {
    if (EXCEPT_SELECTORS.has(sel)) continue;
    for (const b of bodies) for (const [, v] of spacingDecls(b)) {
      for (const n of pxNums(v)) if (!SCALE.has(n)) bad.push(`${sel} ${v}`);
    }
  }
  for (const m of html.matchAll(/style="([^"]*)"/g)) {
    for (const [, v] of spacingDecls(m[1])) {
      for (const n of pxNums(v)) if (!SCALE.has(n)) bad.push(`inline ${v}`);
    }
  }
  assert.equal(bad.length, 0, "仍有非刻度值：\n" + bad.slice(0, 10).join("\n"));
});

// 2. 刻度表抽查：四档各有代表、且值符合角色
test("刻度表抽查：页面/标准卡/小卡/行距四档齐全且值符合角色", () => {
  const rules = rulesOf(html);
  const get = (sel, prop) => {
    for (const b of (rules.get(sel) || [])) {
      for (const [p, v] of spacingDecls(b)) if (p === prop) return v;
    }
    return null;
  };
  assert.equal(get(".content", "padding"), "24px 24px 24px");
  assert.equal(get(".panel", "padding"), "16px 16px");
  assert.equal(get(".board-column", "padding"), "12px 16px");
  assert.equal(get(".task-card", "padding"), "8px 12px");
  assert.equal(get(".board-grid", "gap"), "16px");
  assert.equal(get(".review-card__head", "gap"), "12px");
  assert.equal(get(".file-row", "padding"), "8px 8px");
  assert.equal(get(".empty-state", "padding"), "24px 24px");
});

// 3. 例外未动：控件内部与像素定位选择器与基线完全一致
test("例外未动：控件内部与像素定位选择器与基线完全一致", () => {
  const a = rulesOf(baseline), b = rulesOf(html);
  for (const sel of EXCEPT_SELECTORS) {
    assert.deepEqual(b.get(sel) || null, a.get(sel) || null,
      "例外选择器被改动：" + sel);
  }
});

// 4. 字号与配色未动
test("字号与配色未动：font-size 与颜色声明分布与基线一致", () => {
  const dist = (h, re) => {
    const c = new Map();
    for (const m of h.matchAll(re)) c.set(m[1].trim(), (c.get(m[1].trim()) || 0) + 1);
    return c;
  };
  assert.deepEqual(dist(html, /font-size\s*:\s*([^;}{]+)/g),
    dist(baseline, /font-size\s*:\s*([^;}{]+)/g), "font-size 分布变了");
  assert.deepEqual(
    dist(html, /(?:color|background|border-color)\s*:\s*([^;}{]+)/g),
    dist(baseline, /(?:color|background|border-color)\s*:\s*([^;}{]+)/g),
    "颜色分布变了");
});

// 5. diff 只动间距：把间距数值归一后两文件应完全相同
test("diff 只动间距：间距数值归一后改后文件与基线完全相同", () => {
  assert.equal(normalizeSpacing(html), normalizeSpacing(baseline),
    "归一后仍有差异：改动超出间距范围");
});

// 6. 渲染断言（CDP + 桩服务；无浏览器时 SKIP）
test("渲染：1600x900 各页高度在限值内（总览≤1080、其余≤1350），390 无横向溢出", async () => {
  const shell = findShell();
  if (!shell) {
    console.log("  (SKIP：无 headless 浏览器)");
    return "skip";
  }
  const res = await runRenderChecks(shell);
  assert.ok(res.overview <= 1080, "总览高度超限：" + res.overview);
  for (const [tab, h] of Object.entries(res.tabs)) {
    assert.ok(h <= 1350, `${tab} 页高度超限：${h}`);
  }
  for (const [tab, h] of Object.entries(res.tabs)) {
    assert.ok(h <= res.baseTabs[tab] + 24,
      `${tab} 页比基线高出超过一档（24px）：改后 ${h}，基线 ${res.baseTabs[tab]}`);
  }
  // .content 是真正滚动的列：文档高被 100dvh 外壳锁死在视口高，
  // 内容列高度才是各页实际高度；同样断言限值与相对基线增量
  assert.ok(res.overviewContent <= 1080, "总览内容列高度超限：" + res.overviewContent);
  for (const [tab, h] of Object.entries(res.contentTabs)) {
    assert.ok(h <= 1350, `${tab} 页内容列高度超限：${h}`);
    assert.ok(h <= res.baseContentTabs[tab] + 24,
      `${tab} 页内容列比基线高出超过一档（24px）：改后 ${h}，基线 ${res.baseContentTabs[tab]}`);
  }
  assert.ok(res.overflow390 === false, "390 宽有横向溢出");
});

function findShell() {
  const cands = [
    process.env.CHROME_PATH,
    "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell",
    "/opt/meta-chromium/chrome",
  ].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  return null;
}

async function runRenderChecks(chrome) {
  const LONG_TITLE = "这是一个超过六十字的很长很长的任务标题用来验证看板截断行为是否正常工作不会溢出换行在三列与单列下都应单行省略悬停可见全文的";
  const NOW = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const tasks = [
    { id: 901, title: LONG_TITLE, assignee: "worker-02", status: "queued", createdAt: iso(NOW - 3600e3) },
    { id: 902, title: "短标题冒烟", assignee: "worker-01", status: "queued", createdAt: iso(NOW - 7200e3) },
    { id: 903, title: "进行中任务", assignee: "worker-02", status: "claimed", createdAt: iso(NOW - 5400e3), claimedAt: iso(NOW - 3000e3), claimExpiresAt: iso(NOW + 3600e3) },
    { id: 904, title: "已完成任务", assignee: "worker-02", status: "done", createdAt: iso(NOW - 9000e3), completedAt: iso(NOW - 1800e3), result: "完成结果文本", review: "approved", claimSecs: 120, workSecs: 300 },
  ];
  const state = {
    seq: 5900,
    counts: { total: 4, queued: 2, claimed: 1, done: 1, cancelled: 0 },
    agents: [
      { name: "worker-02", role: "worker", present: true, avatarUrl: null, currentTasks: [], displayName: "worker-02" },
      { name: "worker-01", role: "worker", present: true, avatarUrl: null, currentTasks: [], displayName: "worker-01" },
      { name: "chovy", role: "coordinator", present: true, avatarUrl: null, currentTasks: [], displayName: "chovy" },
    ],
    usage: { week_pct: 43, extra: "0% used, 1B tokens left", reset: "2026-12-13 15:46 UTC", alert_at_pct: 80, pause_at_pct: 95, members: [] },
    queued: tasks.filter((t) => t.status === "queued"),
    claimed: tasks.filter((t) => t.status === "claimed"),
    done: tasks.filter((t) => t.status === "done"),
    events: [], messages: [],
  };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    const json = (o) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    if (u.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html); return;
    }
    if (u.pathname === "/base") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(baseline); return;
    }
    if (u.pathname === "/api/state") return json(state);
    if (u.pathname === "/api/tasks") {
      let list = tasks.slice();
      const q = u.searchParams.get("q");
      const agent = u.searchParams.get("agent");
      if (q) list = list.filter((t) => (t.title + (t.result || "")).includes(q));
      if (agent) list = list.filter((t) => (t.claimedBy || t.assignee) === agent);
      return json(list);
    }
    if (u.pathname === "/api/task") {
      const t = tasks.find((x) => String(x.id) === u.searchParams.get("id"));
      if (!t) { res.writeHead(404); res.end("not found"); return; }
      return json({ ...t, events: [], messages: [], comments: [] });
    }
    if (u.pathname.startsWith("/api/")) return json({});
    res.writeHead(404); res.end("not found");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const dbgPort = 19431 + Math.floor(Math.random() * 500);
  const child = spawn(chrome,
    ["--remote-debugging-port=" + dbgPort, "--no-sandbox", "--disable-gpu",
     "--disable-dev-shm-usage", "--no-proxy-server", "about:blank"],
    { stdio: "ignore" });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let target = null;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(300);
      try {
        const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
        target = list.find((t) => t.type === "page");
      } catch { /* 未就绪 */ }
    }
    if (!target) throw new Error("浏览器 DevTools 端点未就绪");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0;
    const pending = new Map();
    const errors = [];
    ws.onmessage = (ev) => {
      const d = JSON.parse(ev.data);
      if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
      if (d.method === "Runtime.exceptionThrown") errors.push("pageerror");
      if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console.error");
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, (d) => (d.error ? reject(new Error(d.error.message)) : resolve(d.result)));
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("CDP 超时：" + method)); } }, 30000);
    });
    const evalJs = async (expr) => {
      const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error("页面 JS 异常");
      return r.result.value;
    };
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    const tabs = ["overview", "alerts", "audit", "board", "review", "inbox",
      "project", "outputs", "workspace", "usage", "diagnosis"];
    const heights = {};
    const contentHeights = {};
    const measureAll = async (store, contentStore) => {
      for (const tab of tabs) {
        await evalJs(`switchTab('${tab}')`);
        await sleep(400);
        const h = await evalJs(`({doc: document.documentElement.scrollHeight, content: document.querySelector('.content').scrollHeight})`);
        store[tab] = h.doc;
        contentStore[tab] = h.content;
      }
    };
    await measureAll(heights, contentHeights);
    console.log("  各页文档高度 1600x900（改后）：" + JSON.stringify(heights));
    console.log("  各页内容列高度 1600x900（改后）：" + JSON.stringify(contentHeights));
    // 同种子数据量基线各页高度：改后每页不得比基线高出超过一档（24px）
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/base` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    const baseHeights = {};
    const baseContentHeights = {};
    await measureAll(baseHeights, baseContentHeights);
    console.log("  各页文档高度 1600x900（基线）：" + JSON.stringify(baseHeights));
    console.log("  各页内容列高度 1600x900（基线）：" + JSON.stringify(baseContentHeights));
    // 回到改后页：总览截图（1600）与看板截图（390）
    await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 50; i++) {
      await sleep(300);
      if (await evalJs(`document.querySelectorAll('.task-card').length`)) break;
    }
    await evalJs(`switchTab('overview')`);
    await sleep(400);
    const shotDir = process.env.SCREENSHOT_DIR;
    if (shotDir) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(shotDir, "shot-1600.png"), Buffer.from(r.data, "base64"));
    }
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(600);
    const overflow390 = await evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
    await evalJs(`switchTab('board')`);
    await sleep(400);
    const overflow390Board = await evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
    if (shotDir) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(shotDir, "shot-390.png"), Buffer.from(r.data, "base64"));
    }
    assert.equal(errors.length, 0, "页面有 JS 异常/console.error：" + errors.join(","));
    ws.close();
    return { overview: heights.overview, tabs: heights, baseTabs: baseHeights,
      overviewContent: contentHeights.overview, contentTabs: contentHeights,
      baseContentTabs: baseContentHeights,
      overflow390: overflow390 || overflow390Board };
  } finally {
    child.kill();
    server.close();
  }
}

let failed = 0, skipped = 0;
for (const [name, fn] of tests) {
  try {
    const r = await fn();
    if (r === "skip") { skipped++; console.log("SKIP " + name); }
    else console.log("PASS " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + "\n  " + String(e.message).split("\n").join("\n  "));
  }
}
console.log(`\n${tests.length - failed - skipped}/${tests.length} 通过，${skipped} 项跳过`);
if (failed) assert.equal((1), 0, "[#1911 harness] process.exit adapted to assert");

});

// ===== section: test_console_state_delta.mjs (framework) =====
const __missing1911_test_console_state_delta_mjs = ["../server-v81.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_state_delta_mjs ? describe.skip : describe)("test_console_state_delta.mjs [#1911 retired: historical fixture missing]", async () => {
// 任务 #705：控制台 /api/state 差量模式服务端测试（桩数据跑，不碰现网）。
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-v81.mjs）：
//   node tests/test_console_state_delta.mjs
// 换被测模块（同套测试跑 v80 基线，应至少 5 项失败——v80 未导出 buildStateDelta）：
//   STATE_MODULE=../server-v80.mjs node tests/test_console_state_delta.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件。被测模块顶层 import 的 server-usage-nudge-writeback.mjs
// 若在模块同目录找不到，测试写一个仅满足 import 的桩（差量测试不调用它）。

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v81.mjs", import.meta.url);
const MODULE_PATH = fileURLToPath(MODULE_URL);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "state-delta-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const REVIEWS_FILE = path.join(TMP, "reviews.json");

const nowISO = (agoMs = 0) => new Date(Date.now() - agoMs).toISOString();
const atMin = (id) => new Date(Date.UTC(2026, 11, 9, 0, 0, 0) + id * 60000).toISOString();

// ---- 桩数据：11 任务（3 queued / 2 claimed / 5 done / 1 cancelled），
// 6 消息（1 urgent），12 事件，seq 3598 ----
function stubData(extra = {}) {
  const agents = [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(30000) },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
  ];
  const tasks = [];
  for (const id of [1, 2, 3])
    tasks.push({ id, title: `queued ${id}`, assignee: "worker-01", status: "queued", createdAt: atMin(id), updatedAt: atMin(id) });
  for (const id of [4, 5])
    tasks.push({ id, title: `claimed ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "claimed",
      createdAt: atMin(id), updatedAt: atMin(id), claimExpiresAt: "2026-12-09T09:00:00.000Z" });
  for (let id = 100; id <= 104; id++)
    tasks.push({ id, title: `done ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "done",
      createdAt: atMin(id), updatedAt: atMin(id), result: `result ${id} ` + "x".repeat(200) });
  tasks.push({ id: 200, title: "cancelled 200", assignee: "worker-01", status: "cancelled", createdAt: atMin(200), updatedAt: atMin(200) });
  const messages = [];
  for (let id = 1; id <= 6; id++)
    messages.push({ id, from: "chovy", to: "worker-01", createdAt: atMin(id),
      body: `msg ${id}`, ...(id === 2 ? { urgency: "urgent" } : {}) });
  const events = [];
  for (let seq = 1; seq <= 10; seq++)
    events.push({ seq, at: atMin(seq), actor: seq % 2 ? "chovy" : "worker-01", type: "message.send", summary: `event ${seq}` });
  events.push({ seq: 11, at: atMin(11), actor: "worker-01", type: "task.claim", summary: "task #4 claimed by worker-01" });
  events.push({ seq: 12, at: atMin(12), actor: "worker-01", type: "task.claim", summary: "task #5 claimed by worker-01" });
  return { agents, tasks, messages, events, files: {}, seq: 3598, workspace: "test-ws", ...extra };
}

const data = stubData();
fs.writeFileSync(DATA_FILE, JSON.stringify(data));
fs.writeFileSync(REVIEWS_FILE, JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
for (const n of ["a.txt", "b.txt"]) fs.writeFileSync(path.join(wsroot, n), "x");
fs.writeFileSync(path.join(TMP, "relay-key.txt"), "stub-relay-key");
fs.writeFileSync(path.join(TMP, "console-agent-token.txt"), "stub-token");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
fs.copyFileSync(MODULE_PATH, path.join(TMP, "server-under-test.mjs"));
// 被测模块顶层 import 的 writeback 模块：模块同目录有就用真的，没有写桩。
const writebackDst = path.join(TMP, "server-usage-nudge-writeback.mjs");
const writebackCandidates = [
  process.env.WRITEBACK_SRC,
  path.join(path.dirname(MODULE_PATH), "server-usage-nudge-writeback.mjs"),
].filter(Boolean);
const writebackSrc = writebackCandidates.find((p) => fs.existsSync(p));
if (writebackSrc) fs.copyFileSync(writebackSrc, writebackDst);
else fs.writeFileSync(writebackDst,
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\n");
const mod = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);
const { buildState, buildStateDelta, parseSinceSeq } = mod;

function needDelta() {
  assert.equal(typeof buildStateDelta, "function",
    "被测模块未导出 buildStateDelta：没有差量模式（v80 基线缺陷）");
}
const stripNow = (st) => { const { now, ...rest } = st; return rest; };
const fullBytes = () => JSON.stringify(stripNow(buildState(null))).length;

test("1 全量调用行为不变：不带 sinceSeq 与 buildState 除 now 外逐字节一致", () => {
  needDelta();
  const a = stripNow(buildStateDelta(null, null));
  const b = stripNow(buildState(null));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.seq, 3598);
  assert.equal("changed" in a, false, "全量响应不应带 changed 字段");
  assert.deepEqual(a.counts, { queued: 3, claimed: 2, done: 5, cancelled: 1, total: 11 });
});

test("2 无新事件：sinceSeq 等于当前 seq 只回小响应", () => {
  needDelta();
  const d = buildStateDelta(3598, null);
  assert.deepEqual(d, { seq: 3598, changed: false });
  assert.ok(JSON.stringify(d).length < fullBytes() / 10,
    `小响应 ${JSON.stringify(d).length} 字节应小于全量 ${fullBytes()} 字节的 1/10`);
});

test("3 旧 seq：sinceSeq 小于当前 seq 回全量", () => {
  needDelta();
  const d = stripNow(buildStateDelta(3597, null));
  assert.equal(d.seq, 3598);
  assert.equal("changed" in d, false);
  assert.deepEqual(d.queued.map((t) => t.id), [1, 2, 3]);
  assert.deepEqual(d.counts, { queued: 3, claimed: 2, done: 5, cancelled: 1, total: 11 });
});

test("4 未来 seq：sinceSeq 大于当前 seq 也只回小响应", () => {
  needDelta();
  assert.deepEqual(buildStateDelta(9999, null), { seq: 3598, changed: false });
});

test("5 非法 sinceSeq：非数字/负数/小数视为未带，回全量", () => {
  needDelta();
  assert.equal(typeof parseSinceSeq, "function", "被测模块未导出 parseSinceSeq（v80 基线缺陷）");
  assert.equal(parseSinceSeq("abc"), null);
  assert.equal(parseSinceSeq("-5"), null);
  assert.equal(parseSinceSeq("3.5"), null);
  assert.equal(parseSinceSeq(""), null);
  assert.equal(parseSinceSeq(null), null);
  assert.equal(parseSinceSeq("3598"), 3598);
  assert.equal(parseSinceSeq("3598.0"), 3598);
  for (const bad of ["abc", "-5", "3.5"]) {
    const d = stripNow(buildStateDelta(parseSinceSeq(bad), null));
    assert.equal(d.seq, 3598);
    assert.equal("changed" in d, false);
    assert.equal(d.counts.total, 11);
  }
});

test("6 有新事件：seq 变大且新增任务，一次刷新即见新任务", () => {
  needDelta();
  const next = stubData({ seq: 3599 });
  next.tasks.push({ id: 99, title: "queued 99", assignee: "worker-01", status: "queued",
    createdAt: atMin(99), updatedAt: atMin(99) });
  next.events.push({ seq: 13, at: atMin(13), actor: "chovy", type: "task.create", summary: "task #99 created" });
  fs.writeFileSync(DATA_FILE, JSON.stringify(next));
  mod.clearStateSlimCache();
  const d = stripNow(buildStateDelta(3598, null));
  assert.equal(d.seq, 3599);
  assert.equal("changed" in d, false);
  assert.deepEqual(d.queued.map((t) => t.id), [1, 2, 3, 99]);
  assert.equal(d.counts.queued, 4);
  // 恢复桩数据，供后续测试用。
  fs.writeFileSync(DATA_FILE, JSON.stringify(data));
  mod.clearStateSlimCache();
});

test("7 新事件后用新 seq 再刷新：又回小响应", () => {
  needDelta();
  const next = stubData({ seq: 3599 });
  fs.writeFileSync(DATA_FILE, JSON.stringify(next));
  mod.clearStateSlimCache();
  assert.deepEqual(buildStateDelta(3599, null), { seq: 3599, changed: false });
  fs.writeFileSync(DATA_FILE, JSON.stringify(data));
  mod.clearStateSlimCache();
});

test("8 urgency 过滤：等 seq 仍小响应，旧 seq 回全量且只含 urgent 消息", () => {
  needDelta();
  assert.deepEqual(buildStateDelta(3598, "urgent"), { seq: 3598, changed: false });
  const d = stripNow(buildStateDelta(3597, "urgent"));
  assert.equal(d.seq, 3598);
  assert.ok(d.messages.length >= 1);
  for (const m of d.messages) assert.equal(m.urgency, "urgent");
});

test("9 小响应不含全量字段：无 agents/queued/claimed/done/messages/counts", () => {
  needDelta();
  const d = buildStateDelta(3598, null);
  for (const k of ["agents", "queued", "claimed", "done", "messages", "counts", "events", "usage", "relayFiles", "wsRoot", "now"])
    assert.equal(k in d, false, `小响应不应含 ${k}`);
  assert.deepEqual(Object.keys(d).sort(), ["changed", "seq"]);
});

test("10 全量 seq 稳定：连续两次全量 seq 相同且无 changed 字段", () => {
  needDelta();
  const a = buildStateDelta(null, null);
  const b = buildStateDelta(null, null);
  assert.equal(a.seq, 3598);
  assert.equal(b.seq, 3598);
  assert.equal("changed" in a, false);
  assert.equal("changed" in b, false);
});

test("11 sinceSeq=0：从头算起，回全量", () => {
  needDelta();
  const d = stripNow(buildStateDelta(0, null));
  assert.equal(d.seq, 3598);
  assert.equal(d.counts.total, 11);
});

});

// ===== section: test_console_state_relayfiles.mjs (framework) =====
const __missing1911_test_console_state_relayfiles_mjs = ["../server-relayfiles-slim.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_state_relayfiles_mjs ? describe.skip : describe)("test_console_state_relayfiles.mjs [#1911 retired: historical fixture missing]", async () => {
// 任务 #564：控制台 /api/state 再瘦身（relayFiles）服务端测试（桩数据跑，不碰现网）。
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-relayfiles-slim.mjs）：
//   node tests/test_console_state_relayfiles.mjs
// 换被测模块（同套测试跑 v61 基线，应在摘要/分页项上红）：
//   STATE_MODULE=../server-v61-export.mjs node tests/test_console_state_relayfiles.mjs
//   （v61 本身不导出 buildState，server-v61-export.mjs = v61 仅追加 export { buildState }；
//    基线对比第 8/9 项另需 BASELINE_MODULE，缺省 ../server-v61-export.mjs，文件不存在时跳过）
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件（v61 与瘦身版都支持该变量）。

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-relayfiles-slim.mjs", import.meta.url);
const BASELINE_URL = new URL(process.env.BASELINE_MODULE || "../server-v61-export.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "state-relayfiles-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const REVIEWS_FILE = path.join(TMP, "reviews.json");

const nowISO = (agoMs = 0) => new Date(Date.now() - agoMs).toISOString();
const atMin = (id) => new Date(Date.UTC(2026, 11, 6, 0, 0, 0) + id * 60000).toISOString();

// ---- 桩数据：31 任务（3 queued / 2 claimed / 25 done / 1 cancelled），
// 12 消息（2 urgent），32 事件，823 文件（贴近现网 823 项），seq 3598 ----
// 文件三态：每 10 个一个纯数字项；每 7 个一个无 bytes 对象项（贴近现网登记项）；
// 其余为带数字 bytes 的对象项。数字 bytes 总和可精确预言。
function stubData() {
  const agents = [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(30000) },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
    { name: "old-bot", role: "worker", archived: true, joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
  ];
  const tasks = [];
  for (const id of [1, 2, 3])
    tasks.push({ id, title: `queued ${id}`, assignee: "worker-01", status: "queued", createdAt: atMin(id), updatedAt: atMin(id) });
  for (const id of [4, 5])
    tasks.push({ id, title: `claimed ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "claimed",
      createdAt: atMin(id), updatedAt: atMin(id), claimExpiresAt: "2026-12-06T09:00:00.000Z" });
  for (let id = 100; id <= 124; id++)
    tasks.push({ id, title: `done ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "done",
      createdAt: atMin(id), updatedAt: atMin(id), result: `result ${id} ` + "x".repeat(200) });
  tasks.push({ id: 200, title: "cancelled 200", assignee: "worker-01", status: "cancelled", createdAt: atMin(200), updatedAt: atMin(200) });
  const messages = [];
  for (let id = 1; id <= 12; id++)
    messages.push({ id, from: "chovy", to: "worker-01", createdAt: atMin(id),
      body: `msg ${id}`, ...(id === 2 || id === 7 ? { urgency: "urgent" } : {}) });
  const events = [];
  for (let seq = 1; seq <= 30; seq++)
    events.push({ seq, at: atMin(seq), actor: seq % 2 ? "chovy" : "worker-01", type: "message.send", summary: `event ${seq}` });
  events.push({ seq: 31, at: atMin(31), actor: "worker-01", type: "task.claim", summary: "task #4 claimed by worker-01" });
  events.push({ seq: 32, at: atMin(32), actor: "worker-01", type: "task.claim", summary: "task #5 claimed by worker-01" });
  const files = {};
  for (let i = 0; i < 823; i++) {
    const name = `file-${String(i).padStart(3, "0")}.txt`;
    if (i % 10 === 0) files[name] = 1000 + i;
    else if (i % 7 === 0) files[name] = { updatedBy: "worker-01", updatedAt: atMin(i) };
    else files[name] = { bytes: 1000 + i, updatedBy: "worker-01", updatedAt: atMin(i) };
  }
  return { agents, tasks, messages, events, files, seq: 3598, workspace: "test-ws" };
}
function expectedTotalBytes() {
  let sum = 0;
  for (let i = 0; i < 823; i++) {
    if (i % 7 === 0 && i % 10 !== 0) continue; // 无 bytes 对象项不计入
    sum += 1000 + i;
  }
  return sum;
}
function stubReviews() {
  return {
    105: { status: "approved", by: "chovy", at: atMin(105), note: "ok", history: [] },
    110: { status: "rejected", by: "chovy", at: atMin(110), note: "no", history: [] },
    124: { status: "owner-decision", by: "chovy", at: atMin(124), note: "hold", history: [] },
  };
}

const data = stubData();
fs.writeFileSync(DATA_FILE, JSON.stringify(data));
fs.writeFileSync(REVIEWS_FILE, JSON.stringify(stubReviews()));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
for (const n of ["a.txt", "b.txt", "c.txt"]) fs.writeFileSync(path.join(wsroot, n), "x");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
const MODULE_COPY = path.join(TMP, "server-under-test.mjs");
fs.copyFileSync(fileURLToPath(MODULE_URL), MODULE_COPY);
const mod = await import(pathToFileURL(MODULE_COPY).href);
const { buildState, relayFilesList, relayFilesSummary, relayFilesPage } = mod;
const stripNow = (st) => { const { now, ...rest } = st; return rest; };

test("1 摘要：/api/state 的 relayFiles 只返 {total, totalBytes}，不再是全量数组", () => {
  assert.equal(typeof relayFilesSummary, "function",
    "被测模块未导出 relayFilesSummary：仍返回全量数组（v61 基线行为）");
  const st = buildState(null);
  assert.ok(!Array.isArray(st.relayFiles), "relayFiles 不应再是数组");
  assert.deepEqual(Object.keys(st.relayFiles).sort(), ["total", "totalBytes"]);
  assert.equal(st.relayFiles.total, 823);
  assert.equal(st.relayFiles.totalBytes, expectedTotalBytes());
});

test("2 列表：relayFilesList 823 项、按名字排序、单项四字段、三种登记形态都保留", () => {
  assert.equal(typeof relayFilesList, "function", "被测模块未导出 relayFilesList");
  const list = relayFilesList(data);
  assert.equal(list.length, 823);
  const names = list.map((f) => f.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)), "应按名字排序");
  for (const f of list) assert.deepEqual(Object.keys(f).sort(), ["bytes", "name", "updatedAt", "updatedBy"]);
  assert.equal(list[0].name, "file-000.txt");
  assert.equal(list[0].bytes, 1000, "纯数字项 bytes 取数字本身");
  const noBytes = list.find((f) => f.name === "file-007.txt");
  assert.equal(noBytes.bytes, null, "无 bytes 对象项 bytes 为 null");
  assert.equal(noBytes.updatedBy, "worker-01");
  const withBytes = list.find((f) => f.name === "file-001.txt");
  assert.equal(withBytes.bytes, 1001);
  assert.equal(list.reduce((a, f) => a + (typeof f.bytes === "number" ? f.bytes : 0), 0), expectedTotalBytes());
});

test("3 摘要边界：登记项全不带 bytes 时 totalBytes 为 null，不编造 0", () => {
  const s = relayFilesSummary({ files: { "a.txt": { updatedBy: "worker-01", updatedAt: atMin(1) },
    "b.txt": { updatedBy: "chovy", updatedAt: atMin(2) } } });
  assert.deepEqual(s, { total: 2, totalBytes: null });
  assert.deepEqual(relayFilesSummary({ files: {} }), { total: 0, totalBytes: null });
  assert.deepEqual(relayFilesSummary({}), { total: 0, totalBytes: null });
});

test("4 分页缺省：relayFilesPage 无参数返回 limit 50、offset 0、前 50 项", () => {
  assert.equal(typeof relayFilesPage, "function", "被测模块未导出 relayFilesPage");
  const p = relayFilesPage(data, null, null);
  assert.deepEqual({ total: p.total, totalBytes: p.totalBytes, limit: p.limit, offset: p.offset },
    { total: 823, totalBytes: expectedTotalBytes(), limit: 50, offset: 0 });
  assert.equal(p.files.length, 50);
  assert.equal(p.files[0].name, "file-000.txt");
  assert.equal(p.files[49].name, "file-049.txt");
});

test("5 分页无缝：limit 200 各页并集等于全量排序列表，无重无漏", () => {
  const full = relayFilesList(data).map((f) => f.name);
  const got = [];
  for (let off = 0; off < 823; off += 200) {
    const p = relayFilesPage(data, 200, off);
    assert.equal(p.limit, 200);
    assert.equal(p.offset, off);
    got.push(...p.files.map((f) => f.name));
  }
  assert.deepEqual(got, full);
  const p50 = relayFilesPage(data, 50, 800);
  assert.equal(p50.files.length, 23, "尾页只剩 23 项");
  assert.equal(p50.files[22].name, "file-822.txt");
});

test("6 分页容错：limit 上限 200、非法回落缺省；offset 非法回落 0、越界返回空页", () => {
  assert.equal(relayFilesPage(data, 500, 0).limit, 200);
  assert.equal(relayFilesPage(data, 500, 0).files.length, 200);
  for (const bad of [0, -3, "abc", NaN]) assert.equal(relayFilesPage(data, bad, 0).limit, 50, `limit=${bad} 应回落 50`);
  for (const bad of [-5, "abc", NaN]) assert.equal(relayFilesPage(data, 10, bad).offset, 0, `offset=${bad} 应回落 0`);
  const over = relayFilesPage(data, 50, 900);
  assert.deepEqual(over.files, []);
  assert.equal(over.total, 823);
  assert.equal(relayFilesPage(data, "25", "100").files.length, 25, "字符串数字应接受");
  assert.equal(relayFilesPage(data, "25", "100").files[0].name, "file-100.txt");
});

test("7 其余数据不变：除 relayFiles 外，state 与桩数据的其余断言与 #554 一致", () => {
  const st = buildState(null);
  assert.deepEqual(st.counts, { queued: 3, claimed: 2, done: 25, cancelled: 1, total: 31 });
  assert.equal(st.seq, 3598);
  assert.equal(st.workspace, "test-ws");
  assert.deepEqual(st.queued.map((t) => t.id), [1, 2, 3]);
  assert.deepEqual(st.claimed.map((t) => t.id), [4, 5]);
  assert.deepEqual(st.done.map((t) => t.id), Array.from({ length: 20 }, (_, i) => 124 - i));
  assert.equal(st.messages.length, 10);
  assert.equal(st.events.length, 25);
  assert.equal(st.wsRoot.length, 3);
  assert.deepEqual(st.agents.map((a) => a.name), ["worker-01", "chovy"]);
  assert.equal(st.done.find((t) => t.id === 105).review, "approved");
});

test("8 基线对比：除 relayFiles 外与 v61 逐字段深相等；v61 的 relayFiles 为 823 项数组", async (t) => {
  if (!fs.existsSync(fileURLToPath(BASELINE_URL))) {
    t.skip("无基线模块 server-v61-export.mjs，跳过基线对比");
    return;
  }
  const basePath = path.join(TMP, "server-baseline.mjs");
  fs.copyFileSync(fileURLToPath(BASELINE_URL), basePath);
  const base = await import(pathToFileURL(basePath).href);
  const a = stripNow(buildState(null));
  const b = stripNow(base.buildState(null));
  const { relayFiles: ra, ...restA } = a;
  const { relayFiles: rb, ...restB } = b;
  assert.deepEqual(restA, restB, "除 relayFiles 外其余字段应与 v61 完全一致");
  assert.ok(Array.isArray(rb) && rb.length === 823, "v61 的 relayFiles 应为 823 项数组");
  assert.deepEqual(rb.map((f) => f.name).sort(),
    relayFilesList(data).map((f) => f.name), "v61 数组与新列表同源同内容");
});

test("9 体积：新 state 小于 80KB；且瘦身量恰好等于旧数组减摘要", async (t) => {
  const st = buildState(null);
  const stateBytes = Buffer.byteLength(JSON.stringify(st));
  assert.ok(stateBytes < 80000, `新 state ${stateBytes} 字节应小于 80000`);
  const summaryBytes = Buffer.byteLength(JSON.stringify(st.relayFiles));
  assert.ok(summaryBytes < 200, `摘要 ${summaryBytes} 字节应小于 200`);
  if (!fs.existsSync(fileURLToPath(BASELINE_URL))) {
    t.skip("无基线模块，跳过瘦身量恒等式");
    return;
  }
  const basePath = path.join(TMP, "server-baseline.mjs");
  if (!fs.existsSync(basePath)) fs.copyFileSync(fileURLToPath(BASELINE_URL), basePath);
  const base = await import(pathToFileURL(basePath).href);
  const bst = base.buildState(null);
  const baseBytes = Buffer.byteLength(JSON.stringify(bst));
  const relayBytes = Buffer.byteLength(JSON.stringify(bst.relayFiles));
  assert.ok(baseBytes > 80000, `同桩 v61 state ${baseBytes} 字节应大于 80000（瘦身前超标）`);
  assert.equal(baseBytes - stateBytes, relayBytes - summaryBytes,
    "瘦身量应恰好等于旧 relayFiles 数组字节减摘要字节");
});

test("10 缓存未坏：两次 buildState 摘要一致，数据只读一次、reviews 各读一次", () => {
  assert.equal(typeof mod.clearStateSlimCache, "function", "被测模块未导出 clearStateSlimCache");
  mod.clearStateSlimCache();
  const a = buildState(null);
  const b = buildState(null);
  assert.deepEqual(stripNow(a), stripNow(b));
  const s = mod.stateSlimStats();
  assert.equal(s.dataReads, 1, "数据文件只应读一次");
  assert.ok(s.dataCacheHits >= 1, "第二次应命中缓存");
  assert.equal(s.reviewsReads, 2, "两次 buildState 各读一次 reviews");
});

test("11 HTTP：GET /api/files 分页正确，缺省 50 项", async () => {
  const { base, close } = await startServer();
  try {
    let r = await fetch(`${base}/api/files?limit=3&offset=2`);
    assert.equal(r.status, 200);
    let p = await r.json();
    assert.deepEqual({ total: p.total, limit: p.limit, offset: p.offset }, { total: 823, limit: 3, offset: 2 });
    assert.deepEqual(p.files.map((f) => f.name), ["file-002.txt", "file-003.txt", "file-004.txt"]);
    r = await fetch(`${base}/api/files`);
    assert.equal(r.status, 200);
    p = await r.json();
    assert.equal(p.files.length, 50);
    assert.equal(p.total, 823);
    r = await fetch(`${base}/api/files?limit=abc&offset=-1`);
    p = await r.json();
    assert.equal(p.limit, 50);
    assert.equal(p.offset, 0);
  } finally { await close(); }
});

test("12 HTTP：GET /api/state 摘要一致、体积小于 80KB、其余键齐全", async () => {
  const { base, close } = await startServer();
  try {
    const r = await fetch(`${base}/api/state`);
    assert.equal(r.status, 200);
    const raw = await r.text();
    assert.ok(Buffer.byteLength(raw) < 80000, `HTTP state ${Buffer.byteLength(raw)} 字节应小于 80000`);
    const st = JSON.parse(raw);
    assert.deepEqual(st.relayFiles, { total: 823, totalBytes: expectedTotalBytes() });
    assert.deepEqual(Object.keys(st).sort(), ["agents", "claimed", "counts", "done", "events",
      "messages", "now", "queued", "relayFiles", "seq", "usage", "workspace", "wsRoot"]);
  } finally { await close(); }
});

test("13 浏览器无回归：工作区浏览器的数据源 /api/ws 仍正常，state 里本就没有 wsCurrent", async () => {
  const src = fs.readFileSync(fileURLToPath(MODULE_URL), "utf8");
  assert.ok(src.includes('if (url.pathname === "/api/ws")'), "服务端 /api/ws 路由应保留");
  const st = buildState(null);
  assert.ok(!("wsCurrent" in st), "state 不应含浏览器自有状态 wsCurrent");
  const { base, close } = await startServer();
  try {
    const r = await fetch(`${base}/api/ws?dir=`);
    assert.equal(r.status, 200);
    const items = await r.json();
    assert.deepEqual(items.map((f) => f.name), ["a.txt", "b.txt", "c.txt"]);
    const bad = await fetch(`${base}/api/ws?dir=../..`);
    assert.equal(bad.status, 404);
  } finally { await close(); }
});

async function startServer() {
  const port = await pickFreePort(18741, 200); // 撞车即重选（任务 #740）。
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [MODULE_COPY], {
    env: { ...process.env, FLEET_CONSOLE_PORT: String(port),
      GHOSTBUS_DATA: DATA_FILE, FLEET_WS_ROOT: wsroot, FLEET_CONSOLE_REVIEWS: REVIEWS_FILE },
    stdio: "ignore",
  });
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      const r = await fetch(`${base}/api/state`);
      if (r.status === 200) break;
    } catch { /* 未起好继续等 */ }
    if (Date.now() > deadline) {
      child.kill("SIGTERM");
      throw new Error("被测服务端 15 秒内未起好");
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return { base, close: async () => {
    child.kill("SIGTERM");
    await new Promise((r) => child.once("exit", r));
  } };
}

});

// ===== section: test_console_state_slim.mjs (framework) =====
const __missing1911_test_console_state_slim_mjs = ["../server-state-slim.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_state_slim_mjs ? describe.skip : describe)("test_console_state_slim.mjs [#1911 retired: historical fixture missing]", async () => {
// 任务 #554：控制台 /api/state 瘦身服务端测试（桩数据跑，不碰现网）。
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-state-slim.mjs）：
//   node tests/test_console_state_slim.mjs
// 换被测模块（同套测试跑 v59 基线，应检出缓存缺陷）：
//   STATE_MODULE=../server-v59-export.mjs node tests/test_console_state_slim.mjs
//   （v59 本身不导出 buildState，server-v59-export.mjs = v59 仅追加 export { buildState }）
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件（v59 与瘦身版都支持该变量）。

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-state-slim.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "state-slim-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const REVIEWS_FILE = path.join(TMP, "reviews.json");
// 测试跑完清临时目录：本文件每次在 /tmp 留一个 15MB 桩文件目录不删，
// 全套反复跑会把 512M tmpfs 占满（2026-12-10 12:49 轮实测 100%）。
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const nowISO = (agoMs = 0) => new Date(Date.now() - agoMs).toISOString();
const atMin = (id) => new Date(Date.UTC(2026, 11, 6, 0, 0, 0) + id * 60000).toISOString();

// ---- 桩数据：31 任务（3 queued / 2 claimed / 25 done / 1 cancelled），
// 12 消息（2 urgent），30 事件，200 文件，seq 3598 ----
function stubData() {
  const agents = [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(30000) },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
    { name: "old-bot", role: "worker", archived: true, joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: nowISO(10000) },
  ];
  const tasks = [];
  for (const id of [1, 2, 3])
    tasks.push({ id, title: `queued ${id}`, assignee: "worker-01", status: "queued", createdAt: atMin(id), updatedAt: atMin(id) });
  for (const id of [4, 5])
    tasks.push({ id, title: `claimed ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "claimed",
      createdAt: atMin(id), updatedAt: atMin(id), claimExpiresAt: "2026-12-06T09:00:00.000Z" });
  for (let id = 100; id <= 124; id++)
    tasks.push({ id, title: `done ${id}`, assignee: "worker-01", claimedBy: "worker-01", status: "done",
      createdAt: atMin(id), updatedAt: atMin(id), result: `result ${id} ` + "x".repeat(200) });
  tasks.push({ id: 200, title: "cancelled 200", assignee: "worker-01", status: "cancelled", createdAt: atMin(200), updatedAt: atMin(200) });
  const messages = [];
  for (let id = 1; id <= 12; id++)
    messages.push({ id, from: "chovy", to: "worker-01", createdAt: atMin(id),
      body: `msg ${id}`, ...(id === 2 || id === 7 ? { urgency: "urgent" } : {}) });
  const events = [];
  for (let seq = 1; seq <= 30; seq++)
    events.push({ seq, at: atMin(seq), actor: seq % 2 ? "chovy" : "worker-01", type: "message.send", summary: `event ${seq}` });
  events.push({ seq: 31, at: atMin(31), actor: "worker-01", type: "task.claim", summary: "task #4 claimed by worker-01" });
  events.push({ seq: 32, at: atMin(32), actor: "worker-01", type: "task.claim", summary: "task #5 claimed by worker-01" });
  const files = {};
  for (let i = 0; i < 200; i++) {
    const v = { bytes: 1000 + i, updatedBy: "worker-01", updatedAt: atMin(i) };
    files[`file-${String(i).padStart(3, "0")}.txt`] = i % 10 === 0 ? 1000 + i : v; // 每 10 个一个纯数字项，走另一分支
  }
  return { agents, tasks, messages, events, files, seq: 3598, workspace: "test-ws" };
}
function stubReviews() {
  return {
    105: { status: "approved", by: "chovy", at: atMin(105), note: "ok", history: [] },
    110: { status: "rejected", by: "chovy", at: atMin(110), note: "no", history: [] },
    124: { status: "owner-decision", by: "chovy", at: atMin(124), note: "hold", history: [] },
  };
}

const data = stubData();
fs.writeFileSync(DATA_FILE, JSON.stringify(data));
fs.writeFileSync(REVIEWS_FILE, JSON.stringify(stubReviews()));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
for (const n of ["a.txt", "b.txt", "c.txt"]) fs.writeFileSync(path.join(wsroot, n), "x");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
const mod = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);
const { buildState } = mod;

function slimStats() {
  // 瘦身版导出 stateSlimStats；v59 基线没有——这本身就是待检出的缺陷。
  assert.equal(typeof mod.stateSlimStats, "function",
    "被测模块未导出 stateSlimStats：没有解析缓存（v59 基线缺陷）");
  return mod.stateSlimStats();
}
const stripNow = (st) => { const { now, ...rest } = st; return rest; };
const expectedDoneIds = Array.from({ length: 20 }, (_, i) => 124 - i); // updatedAt 倒序取 20 条

test("1 数据一致：counts 与队列内容与桩数据完全一致", () => {
  const st = buildState(null);
  assert.deepEqual(st.counts, { queued: 3, claimed: 2, done: 25, cancelled: 1, total: 31 });
  assert.equal(st.seq, 3598);
  assert.equal(st.workspace, "test-ws");
  assert.deepEqual(st.queued.map((t) => t.id), [1, 2, 3]);
  assert.deepEqual(st.claimed.map((t) => t.id), [4, 5]);
  assert.deepEqual(st.done.map((t) => t.id), expectedDoneIds);
  assert.equal(st.messages.length, 10);
  assert.equal(st.events.length, 25);
  assert.equal(st.wsRoot.length, 3);
});

test("2 数据一致：done[].review 取自 reviews.json，无记录为 pending", () => {
  const st = buildState(null);
  const byId = Object.fromEntries(st.done.map((t) => [t.id, t.review]));
  assert.equal(byId[105], "approved");
  assert.equal(byId[110], "rejected");
  assert.equal(byId[124], "owner-decision");
  assert.equal(byId[106], "pending");
  assert.equal(byId[123], "pending");
  for (const t of st.done) assert.ok(t.result.length <= 120, "result 截断到 120 字");
});

test("3 relayFiles 体积：200 项、字段齐全、总字节与桩一致且占响应主体", () => {
  const st = buildState(null);
  assert.equal(st.relayFiles.length, 200);
  for (const f of st.relayFiles)
    assert.deepEqual(Object.keys(f).sort(), ["bytes", "name", "updatedAt", "updatedBy"]);
  const expectedBytes = Array.from({ length: 200 }, (_, i) => 1000 + i).reduce((a, b) => a + b, 0);
  assert.equal(st.relayFiles.reduce((a, f) => a + f.bytes, 0), expectedBytes);
  const relayBytes = Buffer.byteLength(JSON.stringify(st.relayFiles));
  const stateBytes = Buffer.byteLength(JSON.stringify(st));
  assert.ok(relayBytes > stateBytes / 2,
    `relayFiles ${relayBytes} 字节应占 state ${stateBytes} 字节的一半以上`);
});

test("4 成员墙：排除 console 与已归档，在线/在岗与当前任务正确", () => {
  const st = buildState(null);
  assert.deepEqual(st.agents.map((a) => a.name), ["worker-01", "chovy"]);
  const w = st.agents[0];
  assert.equal(w.online, true);
  assert.equal(w.present, true);
  assert.equal(w.dispatchPaused, false);
  assert.deepEqual(w.currentTasks.map((t) => t.id), [4, 5]);
  assert.equal(w.currentTasks[0].claimedAt, atMin(31));
});

test("5 缓存命中：数据文件不变时重复 buildState 不再重读解析", () => {
  const before = slimStats();
  buildState(null);
  const after = slimStats();
  assert.equal(after.dataReads, before.dataReads, "不应新增数据文件读取");
  assert.equal(after.dataCacheHits, before.dataCacheHits + 1, "应命中一次缓存");
});

test("6 缓存失效：改动数据文件后下一次 buildState 读到新数据", () => {
  const d = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  d.tasks.push({ id: 300, title: "queued 300", assignee: "worker-01", status: "queued",
    createdAt: atMin(300), updatedAt: atMin(300) });
  fs.writeFileSync(DATA_FILE, JSON.stringify(d));
  const before = slimStats();
  const st = buildState(null);
  const after = slimStats();
  assert.ok(after.dataReads > before.dataReads, "文件变化后应重新读取");
  assert.equal(st.counts.total, 32);
  assert.ok(st.queued.some((t) => t.id === 300));
});

test("7 reviews 每请求只读一次", () => {
  const before = slimStats();
  buildState(null);
  const after = slimStats();
  assert.equal(after.reviewsReads, before.reviewsReads + 1, "一次 buildState 只读一次 reviews.json");
});

test("8 now 新鲜且重复调用除 now 外深相等", () => {
  const a = buildState(null);
  const b = buildState(null);
  assert.deepEqual(stripNow(a), stripNow(b));
  assert.ok(Math.abs(Date.now() - Date.parse(a.now)) < 10000, "now 应为本次请求时间");
  assert.match(a.now, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});

test("9 大文件计时：缓存命中远快于首次解析", () => {
  const d = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  for (let i = 0; i < 3000; i++)
    d.tasks.push({ id: 1000 + i, title: `filler ${i}`, assignee: "worker-01", status: "done",
      createdAt: atMin(1), updatedAt: atMin(1), result: "y".repeat(5000) });
  fs.writeFileSync(DATA_FILE, JSON.stringify(d));
  assert.ok(fs.statSync(DATA_FILE).size > 10 * 1024 * 1024, "桩数据应大于 10MB");
  assert.equal(typeof mod.clearStateSlimCache, "function",
    "被测模块未导出 clearStateSlimCache：没有解析缓存（v59 基线缺陷）");
  // 2026-12-10 定位（总管）：本项在 12-08/12-09/12-10 三轮全套里偶发失败，
  // 失败形如“缓存命中 51ms 应不到首次 53ms 的一半”。根因不是缓存失效——
  // 隔离实测：15MB 桩文件 read+parse 约 50ms，缓存命中 buildState 约 3ms，
  // 单文件连跑 10 次、加负载并行跑 6 次全部通过；失败只在全套并行跑时出现，
  // 是单次 Date.now() 计时被一次调度/GC 停顿（约 50ms）冲掉：缓存命中本身
  // 只有约 3ms，一次停顿就让 second 追上 first。修法（只改本测试的量法，
  // 不动被测模块）：每轮清缓存后各测一次、共 5 轮取最小值，停顿只抬高个别
  // 样本、最小值过滤掉；另加确定性断言（末轮 dataReads=1、dataCacheHits=1）
  // 证明第二次调用确实命中缓存——若是真的缓存失效，该断言确定性失败。
  const firsts = [];
  const seconds = [];
  for (let r = 0; r < 5; r++) {
    mod.clearStateSlimCache();
    const t0 = Date.now(); buildState(null); firsts.push(Date.now() - t0);
    const t1 = Date.now(); buildState(null); seconds.push(Date.now() - t1);
  }
  const first = Math.min(...firsts);
  const second = Math.min(...seconds);
  const stats = slimStats();
  assert.equal(stats.dataReads, 1, "末轮首次解析应只读一次文件");
  assert.equal(stats.dataCacheHits, 1, "末轮第二次调用应命中一次缓存");
  assert.ok(second < first / 2, `缓存命中 ${second}ms 应不到首次 ${first}ms 的一半（5 轮最小值）`);
  assert.ok(second < 500, `缓存命中 ${second}ms 应小于 500ms`);
});

test("10 urgency 过滤：urgent 只返回紧急消息", () => {
  const urgent = buildState("urgent");
  assert.equal(urgent.messages.length, 2);
  assert.ok(urgent.messages.every((m) => m.urgency === "urgent"));
  assert.equal(buildState(null).messages.length, 10);
});

});

// ===== section: test_console_table_rows_864.mjs (script) =====
const __missing1911_test_console_table_rows_864_mjs = ["../console-v112.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_table_rows_864_mjs ? test.skip : test)("test_console_table_rows_864.mjs [#1911 retired: historical fixture missing]", async () => {
// 任务 #864：表格行高与斑马纹全站统一。
// 用法：node tests/test_console_table_rows_864.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v111 基线路径可做对照（应至少 3 项失败）。

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v112.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

const rules = new Map();
const order = [];
for (const m of cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (!sel) continue;
  rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
  order.push(sel);
}
const rule = sel => rules.get(sel) || "";
const decl = (sel, prop) => {
  const m = rule(sel).match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  return m ? m[1].trim() : null;
};
// padding 简写 -> [top, right, bottom, left]
const pad4 = v => {
  if (!v) return null;
  const p = v.split(/\s+/);
  if (p.length === 1) return [p[0], p[0], p[0], p[0]];
  if (p.length === 2) return [p[0], p[1], p[0], p[1]];
  if (p.length === 3) return [p[0], p[1], p[2], p[1]];
  return p.slice(0, 4);
};

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

const CELL_SELS = [
  "table.data-table th",
  "table.data-table td",
  "table.kv-table th",
  "table.kv-table td",
  ".table-scroll table.data-table.data-table--usage th,.table-scroll table.data-table.data-table--usage td",
];

// 行高统一：各表 td/th 上下内边距一致（8px）
check("各表 td/th 上下内边距一致（均为 8px）",
  CELL_SELS.every(s => { const p = pad4(decl(s, "padding")); return p && p[0] === "8px" && p[2] === "8px"; }));
check("data-table td 内边距为统一组 8px 12px",
  decl("table.data-table td", "padding") === "8px 12px");
check("工作区文件行 .file-row 上下内边距同为 8px",
  (() => { const p = pad4(decl(".file-row", "padding")); return p && p[0] === "8px" && p[2] === "8px"; })());

// 行高统一：各表 td/th line-height 一致且显式写明（1.55，原继承 body 值）
check("各表 td/th line-height 一致且显式为 1.55",
  CELL_SELS.every(s => decl(s, "line-height") === "1.55"));
check("工作区文件行 .file-row line-height 同为 1.55",
  decl(".file-row", "line-height") === "1.55");
check("无其他 td/th 规则偏离统一行高（padding 上下/line-height 全扫描）",
  [...rules.entries()].every(([sel, body]) => {
    if (!/(^|[,\s])(td|th)([,\s.:]|$)/.test(sel)) return true;
    const pad = body.match(/(?:^|;)\s*padding\s*:\s*([^;]+)/);
    const lh = body.match(/(?:^|;)\s*line-height\s*:\s*([^;]+)/);
    const p = pad ? pad4(pad[1].trim()) : null;
    return (!p || (p[0] === "8px" && p[2] === "8px")) && (!lh || lh[1].trim() === "1.55");
  }));

// 斑马纹统一：偶数行同一浅色令牌 --surface-2
check("data-table 偶数行斑马纹为 var(--surface-2)",
  decl("table.data-table tr:nth-child(even) td", "background") === "var(--surface-2)");
check("kv-table 偶数行斑马纹为 var(--surface-2)（th/td 同色）",
  decl("table.kv-table tr:nth-child(even) th,table.kv-table tr:nth-child(even) td", "background") === "var(--surface-2)");
check("工作区文件行偶数行斑马纹为 var(--surface-2)",
  decl(".file-row:nth-child(even)", "background") === "var(--surface-2)");

// 悬停优先：悬停规则存在、与斑马纹不同令牌、且在斑马纹之后（同特异性时后者胜）
check("可点行悬停规则存在且与斑马纹不同令牌（--border）",
  decl("table.data-table tr.is-clickable:hover td", "background") === "var(--border)");
check("可点行悬停规则在斑马纹规则之后（悬停优先）",
  order.indexOf("table.data-table tr.is-clickable:hover td") >
    order.indexOf("table.data-table tr:nth-child(even) td") &&
  order.indexOf("table.data-table tr:nth-child(even) td") >= 0);
check("文件行悬停规则存在、与斑马纹不同令牌且在斑马纹之后",
  decl(".file-row:hover", "background") === "var(--border)" &&
  order.indexOf(".file-row:hover") > order.indexOf(".file-row:nth-child(even)") &&
  order.indexOf(".file-row:nth-child(even)") >= 0);
check("文件行 .is-new 语义底色在斑马纹之后（不被斑马纹盖掉）",
  decl(".file-row.is-new", "background") === "var(--ok-bg)" &&
  order.indexOf(".file-row.is-new") > order.indexOf(".file-row:nth-child(even)") &&
  order.indexOf(".file-row:nth-child(even)") >= 0);

// 表头样式保持现状（只对齐行高）：字号/字重/颜色/不折行不变
check("表头样式保持现状（data th 12px/500/--text-2/nowrap，kv th 500/nowrap）",
  decl("table.data-table th", "font-size") === "12px" &&
  decl("table.data-table th", "font-weight") === "500" &&
  decl("table.data-table th", "color") === "var(--text-2)" &&
  decl("table.data-table th", "white-space") === "nowrap" &&
  decl("table.kv-table th", "font-weight") === "500" &&
  decl("table.kv-table th", "white-space") === "nowrap");

// 无新配色：CSS 十六进制色值集合不超出基线令牌集合；斑马/悬停只用已有令牌
const BASE_HEX = new Set(["#f3f5f7","#ffffff","#eef1f5","#fcfdfe","#dbe1e9","#242b34",
  "#5f6d7e","#8b96a5","#3f6188","#3e7a5f","#2f6b4f","#a87f35","#8a6420","#ac4b3e",
  "#9c4234","#000","#fff","#222","#ccc"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
check("令牌本身未改（--surface-2/--border）",
  css.includes("--surface-2:#eef1f5") && css.includes("--border:#dbe1e9"));

// 内联 JS 可编译
let jsOk = true, jsCount = 0;
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  if (!m[1].trim()) continue;
  jsCount++;
  try { new vm.Script(m[1]); } catch { jsOk = false; }
}
check(`内联 JS 可编译（${jsCount} 段）`, jsOk && jsCount > 0);

console.log(`\n${pass} 通过 / ${fail} 失败`);
assert.equal((fail ? 1 : 0), 0, "[#1911 harness] process.exit adapted to assert");

});

// ===== section: test_console_task_card_durations.mjs (framework) =====
const __missing1911_test_console_task_card_durations_mjs = ["../console-ui-702.html.b64"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_task_card_durations_mjs ? describe.skip : describe)("test_console_task_card_durations.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_task_card_durations.mjs — 任务卡片耗时「排队／执行」两段式显示测试（任务 #702）。
// 测交付件 console-ui-702.html.b64 解码后的真实代码：看板已完成列与成员详情页
// taskHtml 的耗时显示改成「排队 Ns」「执行 Ms」两段带标签独立片段（.task-dur），
// 排队中卡执行段显示“—”；不碰 /api/task 轨迹、不改 claimSecs/workSecs 计算。
// 覆盖：看板已完成卡两段数值与 claimSecs/workSecs 一致、详情页已完成卡同口径
// （有字段与无字段两种来源）、进行中卡执行段随时间走、排队中卡口径、
// 详情页与看板同口径、内联 JS 经 node --check、其他处未动（逆向还原与 v79
// 基线逐字节一致）、CDP 真实浏览器（1600x900 看板 scrollHeight≤1350、
// 已完成卡两段可视、成员详情页两段可视、390 无横向溢出）。
// 运行：node --test tests/test_console_task_card_durations.mjs
// （在 task-702 目录下；与 console-ui-702.html.b64 放同一任务目录即可。
//  也可 CONSOLE_HTML=/path/to/console.html node --test ... 指定另一份 HTML
//  跑同一套用例：跑 v79 基线应至少 4 项失败。
//  高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
//  则该单项跳过并注明，其余项照常跑。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console-ui-702.html.b64");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "console-v79.html");
function loadHtml(p) {
  const raw = fs.readFileSync(p, "utf8");
  if (p.endsWith(".b64")) return Buffer.from(raw.replace(/\s/g, ""), "base64").toString("utf8");
  return raw;
}
const HTML = loadHtml(HTML_PATH);
// 基线只用于“其他处未动”的逆向还原对照：文件不存在时跳过该项（其余项照常跑），
// 避免在只有交付件的目录里独立复跑时加载即崩。基线可用 CONSOLE_BASELINE 指定。
let BASELINE = null;
try { BASELINE = loadHtml(BASELINE_PATH); } catch { /* 基线不在身边时跳过还原对照 */ }

// —— 从交付 HTML 提取函数原文（花括号配对截取），测真实代码 ——
function extractFunction(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `交付 HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", m.index);
  assert.ok(i > 0, `${name} 无函数体`);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(m.index, j + 1);
    }
  }
  throw new Error(`${name} 花括号不配对`);
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}
const SHARED_SRC = [
  extractConst(HTML, "esc"),
  extractConst(HTML, "jst"),
  extractConst(HTML, "ago"),
  extractConst(HTML, "secs"),
  extractFunction(HTML, "fmtDur"),
  extractFunction(HTML, "fmtUptime"),
  extractFunction(HTML, "taskLine"),
].join("\n");
const count = (html, sub) => html.split(sub).length - 1;
// 从一段渲染 HTML 里取某任务卡的 meta 区（.task-card__meta 内 HTML）。
function cardMeta(html, id) {
  const m = new RegExp(`<div class="task-card" data-task="${id}"[\\s\\S]*?<div class="task-card__meta">([\\s\\S]*?)</div>`).exec(html);
  assert.ok(m, `找不到任务 #${id} 的卡片 meta 区`);
  return m[1];
}
// 两段式断言：meta 区里恰好两个 .task-dur 片段，标签与文本如预期。
function assertTwoSegs(meta, queueText, workText) {
  assert.equal(count(meta, 'class="task-dur"'), 2, `meta 区须恰好两个 .task-dur 片段，实测：${meta}`);
  assert.match(meta, new RegExp(`<span class="task-dur">排队 ${queueText}</span>`), `排队段须为“排队 ${queueText}”`);
  assert.match(meta, new RegExp(`<span class="task-dur">执行 ${workText}</span>`), `执行段须为“执行 ${workText}”`);
}

// —— 看板 renderBoard：vm 沙箱跑真实代码 ——
function renderBoardHtml(doneTasks, queuedTasks = [], claimedTasks = []) {
  const cols = {};
  const elFor = (id) => {
    if (!cols[id]) cols[id] = { _html: "", set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; }, textContent: "" };
    return cols[id];
  };
  const ctx = {
    Date, Math,
    state: {
      counts: { queued: queuedTasks.length, claimed: claimedTasks.length, done: doneTasks.length },
      queued: queuedTasks, claimed: claimedTasks, done: doneTasks,
    },
    boardResults: null,
    autoReassignedIds: new Set(),
    $: (id) => elFor(id),
    document: { querySelectorAll: () => [] },
    avatarHtml: () => "",
  };
  vm.createContext(ctx);
  vm.runInContext(SHARED_SRC + "\n" + [
    extractFunction(HTML, "boardMeta"),
    extractFunction(HTML, "setBoardHeader"),
    extractFunction(HTML, "renderBoard"),
  ].join("\n"), ctx);
  vm.runInContext("renderBoard()", ctx);
  return cols;
}
function boardTask(id, overrides = {}) {
  return {
    id, title: "测试任务", status: "done", assignee: "worker-01",
    claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z",
    claimedAt: "2026-12-09T01:00:45.000Z", completedAt: "2026-12-09T01:02:50.000Z",
    claimSecs: 45, workSecs: 125, review: "approved", result: "ok",
    ...overrides,
  };
}

// —— 成员详情 renderMemberDetail：vm 沙箱跑真实代码，可控时钟 ——
let fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z");
class FakeDate extends Date {
  static now() { return fakeNowMs; }
}
function renderMemberDetailHtml(active, done) {
  let detailHtml = "";
  const el = {
    set innerHTML(v) { detailHtml = v; },
    get innerHTML() { return detailHtml; },
    querySelectorAll: () => [],
  };
  const ctx = {
    Date: FakeDate, Math,
    detailMember: "worker-01",
    avatarCache: {},
    autoReassignedIds: new Set(),
    $: () => el,
    avatarHtml: () => "",
    profileEditHtml: () => "",
    avatarUploadHtml: () => "",
    soulEditHtml: () => "",
    heartbeatTimelineHtml: () => "",
    diagnosisSnapshotsHtml: () => "",
    drawUsageChart: () => {},
    historySeries: () => [],
  };
  vm.createContext(ctx);
  vm.runInContext(SHARED_SRC + "\n" + extractFunction(HTML, "renderMemberDetail"), ctx);
  vm.runInContext(`renderMemberDetail({
    member: { name: "worker-01", displayName: "worker-01", role: "member", present: true, lastSeenAt: "2026-12-09T01:59:00.000Z", avatarUrl: null },
    tasks: { active: ${JSON.stringify(active)}, done: ${JSON.stringify(done)} },
    messages: [], usage: {}, browser: {},
  }, null, null)`, ctx);
  return detailHtml;
}
function memberTask(id, overrides = {}) {
  return {
    id, title: "测试任务", status: "done", assignee: "worker-01",
    claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z",
    claimedAt: "2026-12-09T01:00:45.000Z", completedAt: "2026-12-09T01:02:50.000Z",
    ...overrides,
  };
}

test("看板已完成卡两段数值与 claimSecs/workSecs 一致", () => {
  const cols = renderBoardHtml([boardTask(702)]);
  const meta = cardMeta(cols["col-d"].innerHTML, 702);
  // secs(45)="45 秒"，secs(125)="2 分 5 秒"；旧串“· 领取 45 秒 · 执行”须消失。
  assertTwoSegs(meta, "45 秒", "2 分 5 秒");
  assert.doesNotMatch(meta, /领取 45 秒 · 执行/, "旧式一串纯文本须消失");
  assert.match(meta, /完成 /, "完成时间仍保留");
  assert.match(meta, /已过审/, "评审 pill 仍保留");
});

test("详情页已完成卡两段与 claimSecs/workSecs 一致（有字段）", () => {
  const html = renderMemberDetailHtml([], [memberTask(702, { claimSecs: 45, workSecs: 125 })]);
  const meta = cardMeta(html, 702);
  // fmtDur(45s)="45秒"，fmtDur(125s)="2分5秒"；旧串“耗时 …”须消失。
  assertTwoSegs(meta, "45秒", "2分5秒");
  assert.doesNotMatch(meta, /耗时/, "旧式“耗时 总时长”须消失");
  assert.match(meta, /完成 /, "完成时间仍保留");
});

test("详情页已完成卡无 claimSecs/workSecs 时由时间戳推算", () => {
  const html = renderMemberDetailHtml([], [memberTask(703)]);
  const meta = cardMeta(html, 703);
  // created→claimed 45 秒，claimed→completed 125 秒，与有字段时同一口径。
  assertTwoSegs(meta, "45秒", "2分5秒");
});

test("详情页进行中卡执行段随时间走，排队段不动", () => {
  const claimed = memberTask(704, {
    status: "claimed", claimedAt: "2026-12-09T01:58:30.000Z",
    completedAt: undefined, claimSecs: 300,
  });
  delete claimed.completedAt;
  fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z"); // claimed 后 90 秒
  const html1 = renderMemberDetailHtml([claimed], []);
  assertTwoSegs(cardMeta(html1, 704), "5分0秒", "1分30秒");
  fakeNowMs = Date.parse("2026-12-09T02:01:00.000Z"); // 再过 60 秒
  const html2 = renderMemberDetailHtml([claimed], []);
  assertTwoSegs(cardMeta(html2, 704), "5分0秒", "2分30秒");
  assert.doesNotMatch(html2, /已进行/, "旧式“已进行 总时长”须消失");
});

test("详情页排队中卡：排队=created→现在，执行段显示—", () => {
  const queued = memberTask(705, { status: "queued", createdAt: "2026-12-09T01:58:00.000Z", claimedAt: undefined, completedAt: undefined });
  delete queued.claimedAt;
  delete queued.completedAt;
  fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z"); // created 后 120 秒
  const html = renderMemberDetailHtml([queued], []);
  assertTwoSegs(cardMeta(html, 705), "2分0秒", "—");
});

test("详情页与看板同口径：同一任务两处排队／执行秒数相等", () => {
  const cols = renderBoardHtml([boardTask(706, { claimSecs: 45, workSecs: 30 })]);
  const boardMeta = cardMeta(cols["col-d"].innerHTML, 706);
  const html = renderMemberDetailHtml([], [memberTask(706, { claimSecs: 45, workSecs: 30 })]);
  const detailMeta = cardMeta(html, 706);
  const num = (meta, label) => {
    const m = new RegExp(`<span class="task-dur">${label} (\\d+)`).exec(meta);
    assert.ok(m, `${label}段须有秒数，实测：${meta}`);
    return Number(m[1]);
  };
  assert.equal(num(boardMeta, "排队"), 45);
  assert.equal(num(boardMeta, "执行"), 30);
  assert.equal(num(detailMeta, "排队"), 45);
  assert.equal(num(detailMeta, "执行"), 30);
});

test("内联 JS 全部通过 node --check", () => {
  const scripts = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 1, "交付 HTML 须含内联 <script>");
  for (let i = 0; i < scripts.length; i++) {
    const tmp = path.join(os.tmpdir(), `console702-check-${i}.js`);
    fs.writeFileSync(tmp, scripts[i]);
    const r = spawnSync("node", ["--check", tmp], { encoding: "utf8" });
    assert.equal(r.status, 0, `第 ${i + 1} 段内联 JS 未通过 node --check：${r.stderr}`);
  }
});

test("其他处未动：逆向还原三处改动后与 v79 基线逐字节一致", (t) => {
  if (!BASELINE) {
    t.skip("身边无 v79 基线文件（CONSOLE_BASELINE 未指到），跳过逆向还原对照（其余项已覆盖两段式与数值）");
    return;
  }
  let reverted = HTML;
  const revert = (from, to, label) => {
    assert.ok(reverted.includes(from), `交付 HTML 里找不到待还原的改动：${label}`);
    reverted = reverted.replace(from, to);
  };
  revert(
    `/* #702 任务卡片耗时两段式：排队／执行各为一段带标签的独立片段，沿用现有
   边框与圆角变量作分段样式，不引入新颜色。 */
.task-dur{display:inline-block;border:1px solid var(--border);border-radius:8px;padding:0 6px}
`,
    "", "分段样式规则");
  revert(
    ' · 完成 ${jst(t.completedAt)} <span class="task-dur">排队 ${secs(t.claimSecs)}</span> <span class="task-dur">执行 ${secs(t.workSecs)}</span> ${pill}',
    ' · 完成 ${jst(t.completedAt)} · 领取 ${secs(t.claimSecs)} · 执行 ${secs(t.workSecs)} ${pill}', "看板已完成列 meta 行");
  revert(
    `  /* #702 任务卡片耗时两段式：排队（created→claimed）与执行（claimed→
     completed／现在）各为一段带标签的独立片段；排队中卡执行段显示“—”。
     优先用服务端 claimSecs／workSecs，缺失时由时间戳推算；只改显示。 */
  const taskHtml = (t, isDone) => {
    const created = Date.parse(t.createdAt || 0);
    const claimed = t.claimedAt ? Date.parse(t.claimedAt) : NaN;
    const completed = isDone && t.completedAt ? Date.parse(t.completedAt) : NaN;
    const queueMs = t.claimSecs != null ? t.claimSecs * 1000
      : (Number.isFinite(claimed) ? claimed - created : (isDone ? NaN : Date.now() - created));
    const workMs = t.workSecs != null ? t.workSecs * 1000
      : (isDone ? (Number.isFinite(completed) && Number.isFinite(claimed) ? completed - claimed : NaN)
        : (Number.isFinite(claimed) ? Date.now() - claimed : NaN));
    const when = isDone
      ? \`完成 \${t.completedAt ? jst(t.completedAt) : '—'}\`
      : \`领取 \${t.claimedAt ? jst(t.claimedAt) : jst(t.createdAt)}\`;
    return taskLine(t, \`\${when} <span class="task-dur">排队 \${fmtDur(queueMs)}</span> <span class="task-dur">执行 \${fmtDur(workMs)}</span>\`);
  };`,
    `  const taskHtml = (t, isDone) => {
    const start = Date.parse(t.claimedAt || t.createdAt || 0);
    const end = isDone ? Date.parse(t.completedAt || 0) : Date.now();
    const meta = isDone
      ? \`完成 \${t.completedAt ? jst(t.completedAt) : '—'} · 耗时 \${fmtDur(end - start)}\`
      : \`领取 \${t.claimedAt ? jst(t.claimedAt) : jst(t.createdAt)} · 已进行 \${fmtDur(end - start)}\`;
    return taskLine(t, meta);
  };`, "详情页 taskHtml");
  assert.equal(reverted, BASELINE, "除三处耗时显示改动外，交付 HTML 须与 v79 基线逐字节一致");
  // .task-dur 只出现在三处改动里：1 条 CSS 规则 + 看板 2 段 + 详情页 2 段。
  assert.equal(count(HTML, "task-dur"), 5, "task-dur 出现次数须为 5（CSS 规则 1 + 看板 2 + 详情页 2）");
  // claimSecs/workSecs 的计算未动：/api/task 轨迹行与 secs 定义与基线一致。
  assert.equal(extractConst(HTML, "secs"), extractConst(BASELINE, "secs"), "secs 定义须与基线一致");
  for (const line of ["领取耗时", "执行耗时"]) {
    assert.equal(count(HTML, line), count(BASELINE, line), `/api/task 轨迹里的“${line}”行数须与基线一致`);
  }
});

// —— CDP 真实浏览器：无头 chrome 打开交付 HTML（file://），桩掉 window.fetch ——
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("看板与详情页实测：CDP 1600x900 看板 scrollHeight≤1350、两段可视、390 无横向溢出", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（vm 与源码断言已覆盖两段式）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const doneTask = {
    id: 702, title: "UI：任务卡片耗时分段显示", status: "done", assignee: "worker-01",
    claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z",
    claimedAt: "2026-12-09T01:00:45.000Z", completedAt: "2026-12-09T01:02:50.000Z",
    claimSecs: 45, workSecs: 125, review: "approved", result: "ok",
  };
  const STATE = {
    seq: 99, counts: { total: 3, queued: 1, claimed: 1, done: 1, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [{ id: 702, title: "UI：任务卡片耗时分段显示" }], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
      { name: "chovy", role: "coordinator", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "chovy" },
    ],
    usage: { members: [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "chovy", week_pct: 27, extra: "5h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
    ], alert_at_pct: 80 },
    queued: [{ id: 701, title: "排队中的任务", status: "queued", assignee: "worker-01", createdAt: NOW_ISO }],
    claimed: [{ id: 703, title: "进行中的任务", status: "claimed", assignee: "worker-01", claimedBy: "worker-01", claimedAt: NOW_ISO }],
    done: [doneTask],
    events: [], messages: [], wsCurrent: null,
  };
  const MEMBER = {
    member: { name: "worker-01", displayName: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, avatarUrl: null },
    tasks: {
      active: [
        { id: 701, title: "排队中的任务", status: "queued", assignee: "worker-01", createdAt: "2026-12-09T01:58:00.000Z" },
        { id: 703, title: "进行中的任务", status: "claimed", assignee: "worker-01", claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z", claimedAt: "2026-12-09T01:00:45.000Z", claimSecs: 45 },
      ],
      done: [doneTask],
    },
    messages: [], usage: { week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报", history: [] },
    browser: { pilot: false, cdp: null },
  };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const MEMBER = ${JSON.stringify(MEMBER)};
    const routes = {"/api/state": STATE, "/api/member": MEMBER, "/api/soul": {}, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": {messages:[]}, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const POLICY_FILE = path.join(os.tmpdir(), "webgl-policy-702.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  const TMP_HTML = path.join(os.tmpdir(), `console-ui-702.cdp.html`); // #841：运行时写目标（非夹具；模板字符串，免 #719 预检误拦）
  fs.writeFileSync(TMP_HTML, HTML);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=9226", "--window-size=1600,900",
    "--user-data-dir=" + path.join(os.tmpdir(), "chrome-702-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch("http://127.0.0.1:9226/json/list")).json();
        target = list.find((x) => x.type === "page");
        if (target) break;
      } catch { /* 还没起来 */ }
    }
    assert.ok(target, "chrome DevTools endpoint did not come up");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const pending = new Map();
    let idSeq = 0;
    let loadFired = null;
    const loadPromise = new Promise((r) => { loadFired = r; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Page.loadEventFired" && loadFired) { const f = loadFired; loadFired = null; f(); }
      if (msg.id && pending.has(msg.id)) {
        const h = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
      }
    };
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++idSeq;
      const to = setTimeout(() => reject(new Error("CDP timeout " + method)), 30000);
      pending.set(id, { resolve: (v) => { clearTimeout(to); resolve(v); }, reject: (e) => { clearTimeout(to); reject(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error("page JS error: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.enable");
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: stub });
    await cdp("Page.navigate", { url: "file://" + TMP_HTML });
    await Promise.race([loadPromise, sleep(10000)]);
    await sleep(2500);
    assert.ok(!(await evalJs("location.href")).startsWith("chrome-error://"), "导航被浏览器拦掉（chrome-error 页）");
    // 看板：切到 board 页，已完成卡须有两段 .task-dur，排队 45 秒／执行 2 分 5 秒。
    await evalJs("switchTab('board')");
    await sleep(800);
    const boardSegs = await evalJs(`(() => {
      const cards = document.querySelectorAll('#col-d .task-card');
      const segs = document.querySelectorAll('#col-d .task-dur');
      return { cards: cards.length, segs: segs.length,
        texts: [...segs].map((s) => s.textContent),
        meta: cards.length ? cards[0].querySelector('.task-card__meta').textContent : '' };
    })()`);
    assert.equal(boardSegs.cards, 1, "已完成列须有一张卡");
    assert.equal(boardSegs.segs, 2, `已完成卡须有两个 .task-dur 片段，实测 ${boardSegs.segs}`);
    assert.deepEqual(boardSegs.texts, ["排队 45 秒", "执行 2 分 5 秒"], `两段文本须为排队 45 秒／执行 2 分 5 秒，实测 ${JSON.stringify(boardSegs.texts)}`);
    assert.ok(!boardSegs.meta.includes("领取 45 秒"), "看板旧式一串文本须消失");
    const boardH = await evalJs("document.documentElement.scrollHeight");
    assert.ok(boardH <= 1350, `1600x900 看板 scrollHeight ${boardH} 超过 1350px 上限`);
    // 成员详情页：点成员卡打开，排队中／进行中／已完成三张卡各两段。
    await evalJs("switchTab('overview')");
    await sleep(500);
    await evalJs("document.querySelector('[data-member=\"worker-01\"]').click()");
    await sleep(1500);
    const detailSegs = await evalJs(`(() => {
      const box = document.querySelector('#member-detail');
      if (!box) return { cards: 0, segs: 0, texts: [] };
      return { cards: box.querySelectorAll('.task-card').length,
        segs: box.querySelectorAll('.task-dur').length,
        texts: [...box.querySelectorAll('.task-dur')].map((s) => s.textContent) };
    })()`);
    assert.equal(detailSegs.cards, 3, `详情页须有三张任务卡（排队中／进行中／已完成），实测 ${detailSegs.cards}`);
    assert.equal(detailSegs.segs, 6, `详情页三张卡须共六个 .task-dur 片段，实测 ${detailSegs.segs}`);
    assert.ok(detailSegs.texts.includes("执行 —"), `排队中卡执行段须显示“—”，实测 ${JSON.stringify(detailSegs.texts)}`);
    // 390 宽度：无横向溢出。
    await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(1200);
    const sw = await evalJs("document.documentElement.scrollWidth");
    assert.ok(sw <= 390, `390 下横向溢出：scrollWidth ${sw}`);
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});

});

// ===== section: test_console_task_copy_ref_957.mjs (script) =====
__live1911.push(["test_console_task_copy_ref_957.mjs", async () => {
// #957 任务详情一键复制引用测试。缺省 ../console/console.html，可传参指定基线（预期至少 3 项失败）。
// 跑法: node tests/test_console_task_copy_ref_957.mjs [console.html 路径]
const here = path.dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

check('按钮存在且文案为「复制引用」', html.includes('id="task-copy-ref">复制引用</button>'));
check('按钮沿用 .btn（全站三态与焦点环）', /<button type="button" class="btn" id="task-copy-ref">/.test(html));
check('按钮绑定 copyTaskRef(t)', html.includes("$('task-copy-ref').onclick = () => copyTaskRef(t);"));
check('轻提示区 role=status aria-live', html.includes('id="task-copy-ref-msg" role="status" aria-live="polite"'));
check('回退文本框 readonly 且初始 hidden', /id="task-copy-ref-text" readonly hidden/.test(html));

const mText = html.match(/function taskCopyRefText\(t\)\{[\s\S]*?\n\}/);
const mCopy = html.match(/async function copyTaskRef\(t\)\{[\s\S]*?\n\}/);
check('taskCopyRefText 与 copyTaskRef 函数存在', !!mText && !!mCopy);
const taskCopyRefText = mText ? new Function(mText[0] + '; return taskCopyRefText;')() : null;
check('复制文本格式逐字', taskCopyRefText
  ? taskCopyRefText({ id: 957, title: 'UI：任务详情一键复制引用', status: 'claimed', assignee: 'worker-01' })
    === '#957 UI：任务详情一键复制引用（claimed，worker-01）' : false);
check('特殊字符标题原样保留', taskCopyRefText
  ? taskCopyRefText({ id: 12, title: 'a<b> & "c" （x，y） #tag', status: 'done', assignee: 'worker-02' })
    === '#12 a<b> & "c" （x，y） #tag（done，worker-02）' : false);
check('状态与成员取记录原值（不译中文）', taskCopyRefText
  ? taskCopyRefText({ id: 3, title: 't', status: 'queued', assignee: 'chovy' }) === '#3 t（queued，chovy）' : false);

function makeEnv(clipboard) {
  const els = {
    'task-copy-ref-msg': { textContent: '' },
    'task-copy-ref-text': { hidden: true, value: '', focused: false, selected: false,
      focus() { this.focused = true; }, select() { this.selected = true; } },
  };
  const $ = id => els[id] || null;
  const navigator = clipboard === undefined ? {} : { clipboard };
  const fn = mCopy && mText
    ? new Function('$', 'navigator', mText[0] + '\n' + mCopy[0] + '; return copyTaskRef;')($, navigator)
    : null;
  return { els, fn };
}
const task = { id: 957, title: '标题', status: 'claimed', assignee: 'worker-01' };
const expectText = '#957 标题（claimed，worker-01）';

let written = null;
let env = makeEnv({ writeText: async s => { written = s; } });
if (env.fn) await env.fn(task);
check('剪贴板成功写入逐字文本', written === expectText, String(written));
check('剪贴板成功轻提示出现且回退框隐藏',
  env.els['task-copy-ref-msg'].textContent === '引用已复制' && env.els['task-copy-ref-text'].hidden === true);

env = makeEnv({ writeText: async () => { throw new Error('denied'); } });
if (env.fn) await env.fn(task);
check('剪贴板被拒回退：文本框显示、值逐字、已选中',
  env.els['task-copy-ref-text'].hidden === false
  && env.els['task-copy-ref-text'].value === expectText
  && env.els['task-copy-ref-text'].selected === true);
check('剪贴板被拒提示手动复制', env.els['task-copy-ref-msg'].textContent.includes('手动复制'));

env = makeEnv(undefined);
if (env.fn) await env.fn(task);
check('剪贴板不可用回退不报错、内容不丢',
  env.els['task-copy-ref-text'].hidden === false && env.els['task-copy-ref-text'].value === expectText);

// CSS / 390 结构断言
const rowCss = (html.match(/\.copy-ref-row\{[^}]*\}/) || [''])[0];
check('复制行 flex 可换行（390 不溢出）', /display:flex/.test(rowCss) && /flex-wrap:wrap/.test(rowCss), rowCss);
check('回退文本框 min-width:0 可收缩', /\.copy-ref-text\{[^}]*min-width:0/.test(html));
check('copy-ref CSS 无散写十六进制色值', !/\.copy-ref[^{]*\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
check('提示色用现有语义令牌 --ok-ink', /\.copy-ref-msg\{[^}]*color:var\(--ok-ink\)/.test(html));

console.log(`target=${target} pass=${pass} fail=${fail}`);
assert.equal((fail ? 1 : 0), 0, "[#1911 harness] process.exit adapted to assert");

}]);

// ===== section: test_console_task_review_live.mjs (framework) =====
const __missing1911_test_console_task_review_live_mjs = ["../server-v75.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_task_review_live_mjs ? describe.skip : describe)("test_console_task_review_live.mjs [#1911 retired: historical fixture missing]", async () => {
// 任务 #683：评审与任务轨迹读实时数据验证——回归测试。
//
// 背景（PRODUCT.md 缺陷清单 2026-12-08 12:49 轮）：#638 完成 90 秒后
// 评审两次回 400 task not done，当时 /api/task 仍显示 queued；#639 已把
// POST /api/review 的任务状态核对与 GET /api/task 改走 readDataLive，
// 但从未现网验证闭合。本测试用桩数据验证 v75 的实时分支：
//   1）桩快照过期 + journal 含完成事件时 taskTimeline 返回 done（不是 queued）；
//   2）applyReview 对刚完成任务放行；
//   3）实时失败回落快照时行为与旧口径一致；
//   4）其他状态（queued 任务）仍拒绝。
// 只用桩数据，不连现网，不碰真实中转与真实 A7A。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-v75.mjs）：
//   解码基线：console/server-v75.mjs.b64 -> task-683/server-v75.mjs
//   node --test task-683/tests/test_console_task_review_live.mjs
// 换被测模块：STATE_MODULE=/path/to/server-xxx.mjs node --test tests/test_console_task_review_live.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件；journal 桩就是数据文件同目录的 .journal 文件；
// 中转用本地桩 MCP 服务（GHOSTBUS_MCP_URL 指向它），不碰真实 A7A 与真实中转。
// 时间夹具全部相对测试启动时刻（NOW）生成，不依赖固定钟点：快照任务
// #682 为 NOW-10 分钟的 queued（过期快照），实时 #682 为 NOW-90 秒的 done
// （刚完成，复现 #638 缺陷窗口）；#684 两边都是 queued（对照）。
// （node:test，无外部依赖。）

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v75.mjs", import.meta.url);
const NOW = Date.now();
const MIN = 60 * 1000;
const SEC = 1000;
const iso = (ms) => new Date(ms).toISOString();
const SNAP_UPDATED = iso(NOW - 10 * MIN); // 快照 #682：10 分钟前的 queued（过期快照）
const LIVE_UPDATED = iso(NOW - 90 * SEC); // 实时 #682：90 秒前完成（复现 #638 缺陷窗口）
const DONE_681 = iso(NOW - 70 * MIN); // #681 两边都是 done（对照）

// ---- 桩 MCP 服务：记录每次调用，可注入失败、可改实时数据 ----
const stub = {
  calls: {},
  failTool: null,
  failAll: false,
  headSeq: 4900,
  taskStatus: { 682: "done", 684: "queued" },
};
function liveAgents() {
  return [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 5 * MIN) },
    { name: "worker-02", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 5 * MIN) },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 5 * MIN) },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 5 * MIN) },
  ];
}
function liveTasks() {
  const st = (id) => stub.taskStatus[id];
  const doneAt = (id) => (st(id) === "done" ? LIVE_UPDATED : SNAP_UPDATED);
  return [
    { id: 681, title: "t681", assignee: "worker-01", status: "done", createdAt: iso(NOW - 70 * MIN), updatedAt: DONE_681, result: "done 681", comments: [] },
    { id: 682, title: "t682", assignee: "worker-02", status: st(682), createdAt: iso(NOW - 10 * MIN), updatedAt: doneAt(682), claimedBy: "worker-02", result: "done 682", comments: [] },
    { id: 683, title: "t683", assignee: "worker-01", status: "claimed", createdAt: iso(NOW - 2 * MIN), updatedAt: iso(NOW - 2 * MIN), claimedBy: "worker-01", comments: [] },
    { id: 684, title: "t684", assignee: "worker-02", status: st(684), createdAt: iso(NOW - 5 * MIN), updatedAt: iso(NOW - 5 * MIN), comments: [] },
  ];
}
function liveMessages() {
  return [
    { id: 910, from: "chovy", to: "worker-02", createdAt: iso(NOW - 90 * SEC), body: "live msg #682 done" },
  ];
}
function stubPayload(tool) {
  if (tool === "bus_agents") return { agents: liveAgents() };
  if (tool === "bus_list_tasks") return { tasks: liveTasks() };
  if (tool === "bus_inbox") return { messages: liveMessages() };
  // 缺口事件：快照 seq 4880 之后的 task.complete（#682 刚完成），
  // readDataLive 应把它合并进 live.events，供 taskTimeline 展示。
  if (tool === "bus_sync") return { events: [
    { seq: 4891, at: LIVE_UPDATED, actor: "worker-02", type: "task.complete", summary: "task #682 completed" },
  ], headSeq: stub.headSeq, truncated: false };
  if (tool === "bus_comment_task") return { ok: true };
  if (tool === "bus_heartbeat") return { ok: true };
  throw new Error(`stub: unknown tool ${tool}`);
}
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload;
    try {
      const rpc = JSON.parse(body || "{}");
      const tool = rpc?.params?.name;
      stub.calls[tool] = (stub.calls[tool] || 0) + 1;
      const errReply = (text) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
          result: { content: [{ type: "text", text }], isError: true } }));
      };
      if (stub.failAll) { errReply(`Error: stub ${tool} failed`); return; }
      if (stub.failTool === tool) { errReply(`Error: stub ${tool} failed`); return; }
      payload = stubPayload(tool);
    } catch (e) {
      res.writeHead(500); res.end(String(e.message)); return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ type: "text", text: JSON.stringify(payload) }] } }));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const STUB_URL = `http://127.0.0.1:${server.address().port}/mcp`;
after(() => server.close());

// ---- 快照夹具：内容旧（#682 是 queued），文件 mtime 旧（NOW-10 分钟），
// journal 桩 mtime 新（NOW-90 秒），journal 内容含 #682 相关消息 ----
// journal 是 NDJSON：首行 {v:1, base} 头，其后每条 {v:1, gen, a:{messages:{add:[...]}}}。
function snapshotData() {
  return {
    agents: [
      { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 10 * MIN) },
      { name: "worker-02", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 10 * MIN) },
      { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 10 * MIN) },
      { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: iso(NOW - 10 * MIN) },
    ],
    tasks: [
      { id: 681, title: "t681", assignee: "worker-01", status: "done", createdAt: iso(NOW - 70 * MIN), updatedAt: DONE_681, result: "done 681", comments: [] },
      { id: 682, title: "t682", assignee: "worker-02", status: "queued", createdAt: iso(NOW - 10 * MIN), updatedAt: SNAP_UPDATED, comments: [] },
      { id: 683, title: "t683", assignee: "worker-01", status: "claimed", createdAt: iso(NOW - 2 * MIN), updatedAt: iso(NOW - 2 * MIN), claimedBy: "worker-01", comments: [] },
      { id: 684, title: "t684", assignee: "worker-02", status: "queued", createdAt: iso(NOW - 5 * MIN), updatedAt: iso(NOW - 5 * MIN), comments: [] },
    ],
    messages: [
      { id: 900, from: "chovy", to: "worker-02", createdAt: iso(NOW - 10 * MIN), body: "old snapshot msg" },
    ],
    events: [
      { seq: 4887, at: iso(NOW - 10 * MIN), actor: "worker-02", type: "task.claim", summary: "task #682 claimed by worker-02" },
    ],
    files: {},
    workspace: null,
    seq: 4880,
  };
}
function journalText() {
  const lines = [
    JSON.stringify({ v: 1, base: { seq: 4880 } }),
    JSON.stringify({ v: 1, gen: 2, a: { messages: { add: [
      { id: 910, from: "chovy", to: "worker-02", createdAt: LIVE_UPDATED, body: "live msg #682 done" },
    ] } } }),
  ];
  return lines.join("\n") + "\n";
}

// ---- 被测模块：复制进临时目录，DIR 指向临时目录 ----
function makeModuleDir(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `task-review-live-683-${tag}-`));
  fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(dir, "server-v75.mjs"));
  fs.writeFileSync(path.join(dir, "relay-key.txt"), "stub-relay-key");
  fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "stub-token");
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(snapshotData()));
  fs.writeFileSync(dataFile + ".journal", journalText());
  const snapMs = NOW - 10 * MIN, journalMs = NOW - 90 * SEC;
  fs.utimesSync(dataFile, new Date(snapMs), new Date(snapMs));
  fs.utimesSync(dataFile + ".journal", new Date(journalMs), new Date(journalMs));
  fs.writeFileSync(path.join(dir, "reviews.json"), "{}");
  return { dir, dataFile };
}
const main = makeModuleDir("main");
process.env.GHOSTBUS_DATA = main.dataFile;
process.env.GHOSTBUS_MCP_URL = STUB_URL;
process.env.FLEET_CONSOLE_REVIEWS = path.join(main.dir, "reviews.json");
const mod = await import(pathToFileURL(path.join(main.dir, "server-v75.mjs")).href);

function resetStub() {
  stub.failAll = false;
  stub.failTool = null;
  stub.taskStatus = { 682: "done", 684: "queued" };
  stub.headSeq = 4900;
  mod.clearStateSlimCache();
}

// 1. 桩快照过期 + journal 含完成事件时 taskTimeline 返回 done（不是 queued）
test("1 任务轨迹读实时：快照 #682 queued、实时已完成时 taskTimelineLive 返回 done", async () => {
  resetStub();
  assert.equal(mod.journalIsNewer(), true, "journal 应比快照新，触发实时分支");
  const sync = mod.taskTimeline(682);
  assert.equal(sync.status, "queued", "快照时间线应为 queued（对照，复现 #638 缺陷时的旧读数）");
  assert.equal(sync.completedAt, null);
  const live = await mod.taskTimelineLive(682);
  assert.equal(live.status, "done", "实时时间线应为 done");
  assert.equal(live.completedAt, LIVE_UPDATED);
  assert.equal(live.result, "done 682");
  assert.ok(live.events.some((e) => e.type === "task.complete" && e.summary === "task #682 completed"),
    "缺口事件应把刚完成的 task.complete 合并进轨迹 events: " + JSON.stringify(live.events));
});

// 2. applyReview 对刚完成任务放行
test("2 评审放行：快照 #682 未完成、实时已完成时 applyReview 过审", async () => {
  resetStub();
  const before = stub.calls.bus_comment_task || 0;
  const r = await mod.applyReview(682, "approved", "总管", "");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.error, null);
  assert.ok((stub.calls.bus_comment_task || 0) > before, "应写回中转 verdict 留言");
});

// 3. 实时失败回落快照时行为与旧口径一致
test("3 实时失败回落快照：实时调用全失败时评审按快照判 task not done、轨迹回 queued", async () => {
  resetStub();
  stub.failAll = true;
  const r = await mod.applyReview(682, "approved", "总管", "");
  assert.equal(r.ok, false);
  assert.equal(r.error, "task not done");
  const live = await mod.taskTimelineLive(682);
  assert.equal(live.status, "queued", "实时失败时轨迹应回落快照 queued，与旧口径一致");
  assert.equal(live.completedAt, null);
});

// 4. 其他状态（queued 任务）仍拒绝
test("4 排队任务仍拒绝：实时 #684 也是 queued 时评审回 task not done 且不写回留言", async () => {
  resetStub();
  const before = stub.calls.bus_comment_task || 0;
  const r = await mod.applyReview(684, "approved", "总管", "");
  assert.equal(r.ok, false);
  assert.equal(r.error, "task not done");
  assert.equal(stub.calls.bus_comment_task || 0, before, "未完成任务不得写回 verdict");
  const tl = await mod.taskTimelineLive(684);
  assert.equal(tl.status, "queued");
  assert.equal(tl.completedAt, null);
});

// ---- HTTP 端到端：另起一个临时目录跑真服务端（不碰真实 A7A） ----
function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const httpDir = makeModuleDir("http");
const httpPort = await freePort();
let child = null;
async function httpJson(method, p, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: httpPort, path: p, method,
      headers: body ? { "Content-Type": "application/json" } : {} }, (res) => {
      let d = ""; res.on("data", (c) => { d += c; });
      res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(d) }));
    });
    req.on("error", reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}
async function waitUp() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try { const r = await httpJson("GET", "/api/task?id=681"); if (r.status === 200) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("http server did not come up");
}
test("5 HTTP /api/task：GET /api/task?id=682 返回已完成状态", async () => {
  resetStub();
  if (!child) {
    child = spawn(process.execPath, [path.join(httpDir.dir, "server-v75.mjs")], {
      env: { ...process.env, GHOSTBUS_DATA: httpDir.dataFile, GHOSTBUS_MCP_URL: STUB_URL,
        FLEET_CONSOLE_PORT: String(httpPort),
        FLEET_CONSOLE_REVIEWS: path.join(httpDir.dir, "reviews.json") },
      stdio: "ignore",
    });
    await waitUp();
  }
  const r = await httpJson("GET", "/api/task?id=682");
  assert.equal(r.status, 200);
  assert.equal(r.json.status, "done");
  assert.equal(r.json.completedAt, LIVE_UPDATED);
});

test("6 HTTP POST /api/review：刚完成 #682 过审回 200，排队 #684 回 400 task not done", async () => {
  resetStub();
  const ok = await httpJson("POST", "/api/review", { id: 682, decision: "approved", by: "总管" });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.status, "approved");
  const bad = await httpJson("POST", "/api/review", { id: 684, decision: "approved", by: "总管" });
  assert.equal(bad.status, 400, JSON.stringify(bad.json));
  assert.equal(bad.json.error, "task not done");
});
after(() => { if (child) child.kill(); });

});

// ===== section: test_console_template_manual_usage_gate.mjs (framework) =====
const __missing1911_test_console_template_manual_usage_gate_mjs = ["../server-template-manual-usage-gate.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_template_manual_usage_gate_mjs ? describe.skip : describe)("test_console_template_manual_usage_gate.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_template_manual_usage_gate.mjs — 模板派发与手动改派
// 用量守门测试（任务 #536）。
// 基线 server-v58.mjs -> 改后 server-template-manual-usage-gate.mjs。
// 用假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实改后服务端：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言（POST
// /api/templates/:id/dispatch 与 POST /api/tasks/:id/reassign；自动
// 改派定时器用 AUTO_REASSIGN_INTERVAL_MS 压到 1 小时，回归用例经
// POST /api/auto-reassign/run 立刻触发）。usage.json / templates.json /
// audit.json / dispatch-pause.json 桩在临时目录（服务端 DIR 即临时
// 目录），每用例按需写/删；不碰任何真令牌，不联网，不动现网文件。
// 背景：#534 只修了自动改派；模板派发与手动改派建任务前同样只查
// 在岗/停派，不读 usage.json，本周用量 ≥80% 的成员仍能从控制台拿到
// 新任务，与 fleet_send.py 派活守门不一致。
// 修法（只动两处派发目标选择相关处）：两处建任务前与 #534 同口径
// （共用 readUsageGate）拒绝本周用量 ≥ alert_at_pct（usage.json 的
// alert_at_pct，缺省 80）的目标：模板派发回 409（原因写明用量与
// 警戒线，中转上无新任务，不写审计成功记录，只记拒绝审计）；手动
// 改派回 400（与 console/桩号目标同类拒绝口径，不留言、不取消原
// 任务、不建新任务）；usage.json 读失败时按原有行为放行并记一条
// console.error 可见日志，不阻断派发。不改自动改派、不改 95% 自动
// 停派、不改告警计算。
// 覆盖：模板 81% 回 409 无新任务、79% 回 200 建出、usage 缺失放行
// +日志、恰好到线/自定义警戒线；手动 81% 回 400 原任务不取消、
// 79% 正常改派、usage 缺失放行+日志；与在岗预检/停派/console/桩号
// 既有拒绝不冲突回归；自动改派超线排除不回归（共用函数）；diff 范围。
// 运行：node --test tests/test_console_template_manual_usage_gate.mjs
// （server-template-manual-usage-gate.mjs 在上一级目录；
// SERVER_UNDER_TEST 环境变量可指定另一服务端文件，如基线
// server-v58.mjs，用于验证同套测试在基线上能检出缺陷——超线拒绝
// 那几项在基线上应失败。diff 范围检查的基线取 BASELINE_SERVER，或
// 上一级 server-v58.mjs / server-v58.mjs.b64，找不到时跳过该项。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const mins = (m) => new Date(T0 - m * 60000).toISOString();

// 成员：worker-01/worker-02/worker-03 默认心跳新鲜（在岗预检放行）；
// console 服务号、stub-bot-341 测试桩都在册（手动改派既有 400 回归）。
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "console", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "stub-bot-341", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: mins(0) },
  ];
  return base.map((a) => ({ ...a, ...(overrides[a.name] || {}) }));
}
function setData(tasks, agentOverrides = {}, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 12, agents: agents(agentOverrides), tasks, messages: [], events, files: {},
  }));
}
function seedAutoState() {
  fs.writeFileSync(autoFile, JSON.stringify(
    { enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [] }, null, 2));
}
// 桩 usage.json：members 为 {name: week_pct}；alertAt 为 undefined 时
// 不写 alert_at_pct 字段（测缺省 80）。
function setUsage(members, alertAt) {
  const usage = { members: Object.entries(members)
    .map(([name, week_pct]) => ({ name, week_pct })) };
  if (alertAt !== undefined) usage.alert_at_pct = alertAt;
  fs.writeFileSync(usageFile, JSON.stringify(usage, null, 2));
}
function removeUsage() {
  fs.rmSync(usageFile, { force: true });
}
function setDispatchPause(names) {
  fs.writeFileSync(pauseFile, JSON.stringify(
    names.map((name) => ({ name, pausedAt: mins(5), by: "总管" })), null, 2));
}
function seedTemplate() {
  fs.writeFileSync(templatesFile, JSON.stringify([
    { id: 1, name: "冒烟模板", title: "模板任务", body: "模板正文",
      position: null, createdAt: mins(60) },
  ], null, 2));
}
function resetAudit() {
  fs.writeFileSync(auditFile, "[]");
}
function readAudit() {
  try { return JSON.parse(fs.readFileSync(auditFile, "utf8")); } catch { return []; }
}
// 原任务：worker-01 名下排队任务（手动改派对象）。
function queuedTask(id, assignee = "worker-01") {
  return { id, title: "原任务", body: "原正文", assignee,
    status: "queued", createdAt: mins(20), updatedAt: mins(20) };
}

// ---- 假中转：记录每次调用，持有任务状态供读回确认 ----
const busCalls = [];
let nextTaskId = 900;
const busTasks = new Map();
function resetBus() {
  busCalls.length = 0;
  nextTaskId = 900;
  busTasks.clear();
}
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    if (name === "bus_list_tasks") {
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ body: args.body });
      done(mcpResult({ ok: true }));
      return;
    }
    if (name === "bus_cancel_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.status = "cancelled";
      done(mcpResult({ ok: true }));
      return;
    }
    if (name === "bus_create_task") {
      const id = nextTaskId;
      nextTaskId += 1;
      busTasks.set(id, { id, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        comments: [] });
      done(mcpResult({ id, task: { id }, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }));
      return;
    }
    done(mcpResult({ ok: true }));
  });
});

// ---- 假 fleet-ws：只记录 PUT（诊断快照），其余回空列表 ----
const wsPuts = [];
const ws = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => { chunks.push(c); });
  req.on("end", () => {
    if (req.method === "PUT" && req.url.startsWith("/files/")) {
      wsPuts.push({ path: req.url.slice("/files/".length),
        body: Buffer.concat(chunks).toString("utf8") });
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, files: [] }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-536-usage-gate-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const usageFile = path.join(tmp, "usage.json");
const pauseFile = path.join(tmp, "dispatch-pause.json");
const templatesFile = path.join(tmp, "templates.json");
const auditFile = path.join(tmp, "audit.json");
const serverFile = path.join(tmp, "server-under-test.mjs");

const WRITE_TOOLS = new Set(["bus_comment_task", "bus_cancel_task", "bus_create_task"]);
function writeCallsSince(n) {
  return busCalls.slice(n).filter((c) => WRITE_TOOLS.has(c.name));
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
function dispatchTemplate(agent) {
  return req("POST", "/api/templates/1/dispatch", { agent, by: "总管" });
}
function reassign(id, agent) {
  return req("POST", `/api/tasks/${id}/reassign`,
    { agent, reason: "总管手动指定", by: "总管" });
}
// 等子进程日志里出现某段文字（console.error 经管道异步到达）。
async function waitLogSince(n, needle) {
  for (let i = 0; i < 50; i++) {
    if (childLog.slice(n).includes(needle)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return childLog.slice(n).includes(needle);
}
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-template-manual-usage-gate.mjs"),
    path.join(HERE, "server-template-manual-usage-gate.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-template-manual-usage-gate.mjs not found next to tests/");
}
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
}
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  c.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus, ws],
    () => ({ PORT, BUS_PORT, WS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(resolveServerSource(), serverFile);
  startServer();
  await waitReady();
});
after(async () => {
  await stopServer();
  bus.close();
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// 每用例准备：重置假中转/模板/审计/停派表，本地与中转各放一份
// worker-01 名下排队任务；usage 由各用例自己桩。
function setup(id, agentOverrides = {}) {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  seedTemplate();
  resetAudit();
  const t = queuedTask(id);
  setData([t], agentOverrides);
  seedBusTask(t);
}

test("1 模板派发给本周用量 81% 的成员回 409，无新任务、无审计成功记录", async () => {
  setup(701);
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-usage-over-limit", JSON.stringify(r.json));
  assert.equal(r.json.agent, "worker-02", JSON.stringify(r.json));
  assert.equal(r.json.week_pct, 81, JSON.stringify(r.json));
  assert.equal(r.json.alert_at_pct, 80, JSON.stringify(r.json));
  assert.match(r.json.reason, /81%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /80%/, JSON.stringify(r.json));
  // 中转上无新任务：不建任务（也不留言/取消）。
  assert.deepEqual(writeCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.size, 1, "只有原任务，无新任务");
  // 不写审计成功记录；只记一条拒绝审计。
  const audit = readAudit();
  assert.ok(!audit.some((a) => a.action === "template.dispatch"), JSON.stringify(audit));
  assert.ok(audit.some((a) => a.action === "task.dispatch-refused"
    && /81%/.test(a.detail) && /80%/.test(a.detail)), JSON.stringify(audit));
});

test("2 模板派发给本周用量 79% 的成员回 200 建出", async () => {
  setup(702);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  const create = writeCallsSince(before).find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(busCalls.slice(before)));
  assert.equal(create.args.assignee, "worker-02", JSON.stringify(create));
  assert.ok(readAudit().some((a) => a.action === "template.dispatch"),
    JSON.stringify(readAudit()));
});

test("3 模板派发 usage.json 缺失时按原有行为放行，并记一条可见日志", async () => {
  setup(703);
  removeUsage();
  const logBefore = childLog.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(await waitLogSince(logBefore, "template dispatch usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("4 模板派发恰好到线/自定义警戒线：80%=线回 409，线 50 时 60% 回 409、49% 放行", async () => {
  setup(704);
  setUsage({ "worker-01": 10, "worker-02": 80, "worker-03": 10 }, 80);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  setup(705);
  setUsage({ "worker-01": 10, "worker-02": 60, "worker-03": 10 }, 50);
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.match(r.json.reason, /60%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /50%/, JSON.stringify(r.json));
  setup(706);
  setUsage({ "worker-01": 10, "worker-02": 49, "worker-03": 10 }, 50);
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // alert_at_pct 缺失缺省 80：81% 仍拒绝。
  setup(707);
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 });
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.alert_at_pct, 80, JSON.stringify(r.json));
});

test("5 手动改派给本周用量 81% 的成员回 400，原任务不取消、无新任务", async () => {
  setup(708);
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await reassign(708, "worker-02");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-usage-over-limit", JSON.stringify(r.json));
  assert.equal(r.json.week_pct, 81, JSON.stringify(r.json));
  assert.equal(r.json.alert_at_pct, 80, JSON.stringify(r.json));
  assert.match(r.json.reason, /81%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /80%/, JSON.stringify(r.json));
  // 不留言、不取消原任务、不建新任务。
  assert.deepEqual(writeCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(708).status, "queued", "原任务未取消");
  assert.equal(busTasks.size, 1, "无新任务");
  assert.ok(!readAudit().some((a) => a.action === "task.reassigned"),
    JSON.stringify(readAudit()));
});

test("6 手动改派给本周用量 79% 的成员正常改派", async () => {
  setup(709);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await reassign(709, "worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.deepEqual(writeCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(709).status, "cancelled", "原任务已取消");
});

test("7 手动改派 usage.json 缺失时按原有行为放行，并记一条可见日志", async () => {
  setup(710);
  removeUsage();
  const logBefore = childLog.length;
  const r = await reassign(710, "worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(await waitLogSince(logBefore, "manual reassign usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("8 既有拒绝不冲突回归：停派成员两处仍回 409 member-dispatch-paused", async () => {
  setup(711);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80);
  setDispatchPause(["worker-02"]);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-dispatch-paused", JSON.stringify(r.json));
  r = await reassign(711, "worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-dispatch-paused", JSON.stringify(r.json));
  assert.equal(busTasks.get(711).status, "queued", "原任务未取消");
});

test("9 既有拒绝不冲突回归：静默成员两处仍回 409 member-silent（在岗预检）", async () => {
  setup(712, { "worker-02": { lastSeenAt: mins(50) } });
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  r = await reassign(712, "worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  assert.equal(busTasks.get(712).status, "queued", "原任务未取消");
});

test("10 既有拒绝不冲突回归：手动改派给 console/桩号仍回 400", async () => {
  setup(713);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10,
    console: 10, "stub-bot-341": 10 }, 80);
  let r = await reassign(713, "console");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "service-account", JSON.stringify(r.json));
  r = await reassign(713, "stub-bot-341");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "stub-member", JSON.stringify(r.json));
  assert.equal(busTasks.get(713).status, "queued", "原任务未取消");
});

test("11 自动改派超线排除不回归：共用 readUsageGate 后 81% 仍被排除", async () => {
  // 原指派 worker-01 静默 50 分钟、排队 20 分钟（member-silent）；
  // worker-02 用量 81%、worker-03 用量 10%，自动改派应选 worker-03。
  setup(714, { "worker-01": { lastSeenAt: mins(50) } });
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 }, 80);
  const r = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.reassigned, 1, JSON.stringify(r.json));
  assert.equal(r.json.results[0].to, "worker-03", JSON.stringify(r.json));
});

test("12 diff 范围：相对 v58 基线只动两处派发目标选择相关处", async (t) => {
  const baseline = resolveBaseline();
  if (!baseline) {
    t.skip("找不到 v58 基线（BASELINE_SERVER / ../server-v58.mjs[.b64]），跳过 diff 检查");
    return;
  }
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  const { added, deleted } = diffLines(baseline, current);
  // 被测文件就是基线本身时无 diff，范围检查平凡通过（缺陷检出靠
  // 上面的超线拒绝用例在基线上失败）。
  if (added.length === 0 && deleted.length === 0) return;
  // 删除的基线行只允许落在基线 autoReassignUsageExcluded 函数体内
  // （抽共用 readUsageGate 时改写的日志/集合构造行）。
  const baseLines = baseline.split("\n");
  const baseGateStart = baseLines.findIndex(
    (l) => l.startsWith("function autoReassignUsageExcluded"));
  assert.ok(baseGateStart >= 0, "基线应含 autoReassignUsageExcluded");
  let baseGateEnd = baseGateStart;
  while (baseGateEnd < baseLines.length && baseLines[baseGateEnd] !== "}") baseGateEnd += 1;
  for (const d of deleted) {
    assert.ok(d.line - 1 >= baseGateStart && d.line - 1 <= baseGateEnd,
      `基线第 ${d.line} 行被删改，超出两处派发相关范围: ${d.text}`);
  }
  // 新增行只允许是注释，或落在共用用量守门函数区（readUsageGate 到
  // onDutyWorkers 之前）、模板派发 handler、手动改派 handler 内
  // （自动改派选择、95% 自动停派、告警计算均未动）。
  const lines = current.split("\n");
  const gateStart = lines.findIndex((l) => l.startsWith("function readUsageGate"));
  const dutyStart = lines.findIndex((l) => l.startsWith("function onDutyWorkers"));
  assert.ok(gateStart >= 0 && dutyStart > gateStart,
    "改后服务端应含 readUsageGate 且在 onDutyWorkers 之前");
  const tplStart = lines.findIndex((l) => l.includes("match(/^\\/api\\/templates\\/(\\d+)\\/dispatch$/)"));
  const tplEnd = lines.findIndex((l, i) => i > tplStart && l.includes('url.pathname === "/api/tasks"'));
  const manStart = lines.findIndex((l) => l.includes("match(/^\\/api\\/tasks\\/(\\d+)\\/reassign$/)"));
  const manEnd = lines.findIndex((l, i) => i > manStart && l.includes("/api/ws/upload"));
  assert.ok(tplStart >= 0 && tplEnd > tplStart, "应能定位模板派发 handler");
  assert.ok(manStart >= 0 && manEnd > manStart, "应能定位手动改派 handler");
  const inRange = (line) => {
    const i = line - 1;
    return (i >= gateStart && i < dutyStart)
      || (i >= tplStart && i < tplEnd)
      || (i >= manStart && i < manEnd);
  };
  for (const a of added) {
    if (a.text.trim().startsWith("//")) continue;
    assert.ok(inRange(a.line),
      `新增第 ${a.line} 行超出两处派发相关范围: ${a.text}`);
  }
});

function resolveBaseline() {
  const candidates = [];
  if (process.env.BASELINE_SERVER) candidates.push(process.env.BASELINE_SERVER);
  candidates.push(path.join(HERE, "..", "server-v58.mjs"));
  candidates.push(path.join(HERE, "server-v58.mjs"));
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");
  }
  for (const cand of [path.join(HERE, "..", "server-v58.mjs.b64"),
    path.join(HERE, "server-v58.mjs.b64")]) {
    if (fs.existsSync(cand)) {
      return Buffer.from(fs.readFileSync(cand, "utf8").trim(), "base64").toString("utf8");
    }
  }
  return null;
}

// 行级 diff（LCS）：返回 added/deleted，每条 {line（1 起）, text}。
function diffLines(oldText, newText) {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const n = a.length;
  const m = b.length;
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * (m + 1) + j] = a[i] === b[j]
        ? dp[(i + 1) * (m + 1) + j + 1] + 1
        : Math.max(dp[(i + 1) * (m + 1) + j], dp[i * (m + 1) + j + 1]);
    }
  }
  const added = [];
  const deleted = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++; }
    else if (dp[(i + 1) * (m + 1) + j] >= dp[i * (m + 1) + j + 1]) {
      deleted.push({ line: i + 1, text: a[i] }); i++;
    } else {
      added.push({ line: j + 1, text: b[j] }); j++;
    }
  }
  while (i < n) { deleted.push({ line: i + 1, text: a[i] }); i++; }
  while (j < m) { added.push({ line: j + 1, text: b[j] }); j++; }
  return { added, deleted };
}

});

// ===== section: test_console_theme_light_373.mjs (framework) =====
const __missing1911_test_console_theme_light_373_mjs = ["../console-v31.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_theme_light_373_mjs ? describe.skip : describe)("test_console_theme_light_373.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_theme_light_373.mjs — 桩测试（任务 #373，全站改浅色主题）。
// 对 console-v31.html 做纯字符串样式断言，不联网、不起服务、不碰现网文件。
// 规范：docs/ui-design.md 第二节令牌表（中转共享区，5959 字节，
// sha256 98c8fdb7c0fec0bf776ca5be5395df21183c7cc9398702cc32a70988bff63575）。
// 1）:root 令牌逐项等于新规范值（浅色「雾蓝灰」B）；旧变量名保留为同值别名。
// 2）状态色一律浅色调底加深同色文字：告警条、徽标、pill、评审按钮、KPI 数字；
//    用量页突增警告条（.alert.warning）为 warn 浅底 rgba(168,127,53,.13)。
// 3）外壳（顶栏、左侧导航）底 #fcfdfe；硬编码深色值清零，全走令牌。
// 4）图表线条与进度条颜色随令牌走。
// 5）只换颜色：行数与布局结构不变（与 v30 基线逐行 diff 只有颜色行）。
// 运行：node --test tests/test_console_theme_light_373.mjs

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = fs.readFileSync(path.join(HERE, "..", "console-v31.html"), "utf8");
const BASE = fs.readFileSync(path.join(HERE, "..", "console-v30-baseline.html"), "utf8");

const style = HTML.match(/<style>([\s\S]*?)<\/style>/)[1];
const root = style.match(/:root\s*\{([^}]*)\}/)[1];
const noComment = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "");
const rule = (sel) => {
  const m = style.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}", "s"));
  assert.ok(m, `缺少样式规则 ${sel}`);
  return m[1];
};
const token = (name) => {
  const m = root.match(new RegExp("--" + name + "\\s*:\\s*([^;]+);"));
  assert.ok(m, `:root 缺少 --${name}`);
  return m[1].trim();
};

// ---- 1) :root 令牌值与新规范第二节一致 ----
test("#373 :root 令牌逐项等于新规范值（浅色雾蓝灰）", () => {
  const expected = {
    "bg": "#f3f5f7", "surface-1": "#ffffff", "surface-2": "#eef1f5",
    "surface-3": "#ffffff", "border": "#dbe1e9",
    "text-1": "#242b34", "text-2": "#5f6d7e", "text-3": "#8b96a5",
    "accent": "#3f6188", "ok": "#3e7a5f", "ok-bg": "rgba(62,122,95,.12)",
    "ok-text": "#2f6b4f", "warn": "#a87f35", "warn-bg": "rgba(168,127,53,.13)",
    "warn-text": "#8a6420", "bad": "#ac4b3e", "bad-bg": "rgba(172,75,62,.11)",
    "bad-text": "#9c4234", "shell": "#fcfdfe",
  };
  for (const [k, v] of Object.entries(expected)) assert.equal(token(k), v, `--${k} 应为 ${v}`);
  assert.ok(/color-scheme\s*:\s*light/.test(root), ":root 应写 color-scheme:light");
  assert.ok(/--maxw\s*:\s*1560px/.test(root), "--maxw 仍为 1560px（规范第三节，不动）");
  assert.ok(!/color-scheme\s*:\s*dark/.test(noComment(HTML)), "全站不应再有 color-scheme:dark");
});

test("#373 旧变量名保留为同值别名", () => {
  const alias = {
    "panel": "#ffffff", "panel2": "#eef1f5", "line": "#dbe1e9",
    "text": "#242b34", "muted": "#5f6d7e", "violet": "#3f6188",
    "green": "#3e7a5f", "amber": "#a87f35", "red": "#ac4b3e",
  };
  for (const [k, v] of Object.entries(alias)) assert.equal(token(k), v, `--${k} 别名应为 ${v}`);
});

// ---- 2) 状态色：浅色调底 + 深同色文字 ----
test("#373 用量突增警告条为 warn 浅底加深同色文字", () => {
  const w = rule(".alert.warning");
  assert.ok(/background\s*:\s*var\(--warn-bg\)/.test(w), ".alert.warning 背景应为 var(--warn-bg)");
  assert.ok(/border\s*:\s*1px solid rgba\(168,127,53,.35\)/.test(w), ".alert.warning 边框应为 warn 色弱化");
  assert.ok(/\.alert\.warning \.lvl\s*\{\s*color\s*:\s*var\(--warn-text\)/.test(style), "警告标题应为 warn 深同色文字");
  assert.ok(/\.alert\.critical \.lvl\s*\{\s*color\s*:\s*var\(--bad-text\)/.test(style), "严重标题应为 bad 深同色文字");
  const c = rule(".alert.critical");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(c), ".alert.critical 背景应为 var(--bad-bg)");
  assert.ok(/border\s*:\s*1px solid rgba\(172,75,62,.35\)/.test(c), ".alert.critical 边框应为 bad 色弱化");
  const spikeFn = HTML.match(/function usageSpikeHtml\([\s\S]*?\n\}/);
  assert.ok(spikeFn, "缺少 usageSpikeHtml 函数");
  assert.ok(spikeFn[0].includes("alert warning"), "用量突增渲染应走 .alert.warning（即 warn 浅底条）");
});

test("#373 徽标与 pill 一律浅底加深同色文字", () => {
  const bdg = rule(".tab .bdg");
  assert.ok(/background\s*:\s*var\(--warn-bg\)/.test(bdg), "导航角标背景应为 warn 浅底");
  assert.ok(/color\s*:\s*var\(--warn-text\)/.test(bdg), "导航角标文字应为 warn 深同色");
  const pill = style.match(/\.pill\.green\s*\{([^}]*)\} \.pill\.amber\s*\{([^}]*)\} \.pill\.red\s*\{([^}]*)\}/);
  assert.ok(pill, "缺少三色 pill 规则");
  assert.ok(/background\s*:\s*var\(--ok-bg\)/.test(pill[1]) && /color\s*:\s*var\(--ok-text\)/.test(pill[1]), "pill.green 应为 ok 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--warn-bg\)/.test(pill[2]) && /color\s*:\s*var\(--warn-text\)/.test(pill[2]), "pill.amber 应为 warn 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(pill[3]) && /color\s*:\s*var\(--bad-text\)/.test(pill[3]), "pill.red 应为 bad 浅底加深同色");
  const urg = rule(".badge-urgent");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(urg) && /color\s*:\s*var\(--bad-text\)/.test(urg), "紧急徽标应为 bad 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--ok-bg\)/.test(rule(".rbtn.ok")) && /color\s*:\s*var\(--ok-text\)/.test(rule(".rbtn.ok")), "过审按钮应为 ok 浅底加深同色");
  assert.ok(/background\s*:\s*var\(--bad-bg\)/.test(rule(".rbtn.no")) && /color\s*:\s*var\(--bad-text\)/.test(rule(".rbtn.no")), "驳回按钮应为 bad 浅底加深同色");
  assert.ok(/\.ev\.urgent\s*\{[^}]*background\s*:\s*var\(--bad-bg\)/.test(style), "紧急消息行应为 bad 浅底");
});

test("#373 KPI 数字与报错文字用深同色", () => {
  assert.ok(/\.kpi\.warn \.num\s*\{\s*color\s*:\s*var\(--warn-text\)/.test(style), "KPI warn 数字应走 warn-text");
  assert.ok(/\.kpi\.bad \.num\s*\{\s*color\s*:\s*var\(--bad-text\)/.test(style), "KPI bad 数字应走 bad-text");
  assert.ok(/\.kpi\.good \.num\s*\{\s*color\s*:\s*var\(--ok-text\)/.test(style), "KPI good 数字应走 ok-text");
  for (const sel of ["#ws-upload-msg.err", ".report-msg.err", ".ar-msg.err"]) {
    assert.ok(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{[^}]*color\\s*:\\s*var\\(--bad-text\\)").test(style),
      `${sel} 应为 bad-text 色文字`);
  }
});

// ---- 3) 外壳与硬编码深色清零 ----
test("#373 外壳顶栏与导航底为 #fcfdfe", () => {
  const header = rule("header");
  assert.ok(/background\s*:\s*var\(--shell\)/.test(header), "顶栏背景应为 var(--shell)");
  const nav = rule("nav.tabs");
  assert.ok(/background\s*:\s*var\(--shell\)/.test(nav), "导航栏背景应为 var(--shell)");
  assert.ok(/--shell\s*:\s*#fcfdfe/.test(root), "--shell 应为 #fcfdfe（规范第二节）");
});

test("#373 旧深色值全站清零（去注释后）", () => {
  const old = ["#0c0c15", "#14141f", "#1c1c2a", "#262638", "#eceaf4", "#a5a1bd",
    "#6d6a86", "#7c6cf0", "#43b581", "#d9a441", "#e05d6f",
    "rgba(255,255,255,.08)", "rgba(12,12,21", "rgba(224,93,111", "rgba(217,164,65",
    "rgba(67,181,129", "color-scheme:dark"];
  for (const h of old) assert.ok(!noComment(HTML).includes(h), `旧深色值不应残留：${h}`);
  // 唯一允许的 #fff 是主按钮强调色底上的白字（规范第四节）；其余白字不得出现。
  const whites = [...noComment(HTML).matchAll(/#fff\b/g)].length;
  assert.equal(whites, 1, "只允许一处 #fff（.fbtn.on 主按钮白字）");
  assert.ok(/\.fbtn\.on\s*\{[^}]*color\s*:\s*#fff/.test(style), "唯一的 #fff 应在 .fbtn.on（主按钮强调色底白字）");
});

// ---- 4) 图表与进度条随令牌走 ----
test("#373 图表线条与进度条颜色随令牌走", () => {
  assert.ok(/CHART_COLORS = \{ 'worker-01': '#3f6188', 'worker-02': '#3e7a5f' \}/.test(HTML),
    "图表主线色应为 accent/ok");
  assert.ok(/CHART_FALLBACK = \['#a87f35', '#ac4b3e', '#3f6188'\]/.test(HTML),
    "图表备用线色只许用令牌色（warn/bad/accent）");
  assert.ok(/ctx\.fillStyle = '#5f6d7e'/.test(HTML), "图表文字应随 --text-2");
  assert.ok(/ctx\.strokeStyle = '#dbe1e9'/.test(HTML), "图表网格线应随 --border");
  assert.ok(/ctx\.fillStyle = '#242b34'/.test(HTML), "图例文字应随 --text-1");
  assert.ok(/\.bar i\s*\{[^}]*background\s*:\s*var\(--accent\)/.test(style), "进度条填充应随强调色");
  assert.ok(/\.bar\s*\{[^}]*background\s*:\s*var\(--surface-2\)/.test(style), "进度条轨道应为 surface-2");
  assert.ok(/\$\('dot'\)\.style\.background = '#3e7a5f'/.test(HTML), "在线指示点应随 --ok");
  assert.ok(/\$\('dot'\)\.style\.background = '#ac4b3e'/.test(HTML), "断开指示点应随 --bad");
});

// ---- 5) 只换颜色：结构不变 ----
test("#373 不动布局结构：与 v30 基线同行数、关键结构规则仍在", () => {
  assert.equal(HTML.split("\n").length, BASE.split("\n").length, "行数应与 v30 基线相同");
  assert.ok(/--maxw\s*:\s*1560px/.test(style), "限宽 1560px 不变");
  assert.ok(/header\s*\{[^}]*height\s*:\s*56px/.test(style), "顶部栏 56px 不变");
  assert.ok(/flex\s*:\s*0 0 232px/.test(style), "左侧导航 232px 不变");
  assert.ok(/\.tab\.on\s*\{[^}]*border-left-color\s*:\s*var\(--accent\)/.test(style),
    "桌面选中标签左侧强调色仍走 --accent");
  assert.ok(/id="usage-spike"[^>]*>/.test(HTML) && !/id="usage-spike"[^>]*max-height/.test(HTML),
    "#usage-spike 仍无定高（#371 成果保留）");
  assert.ok(/\.task \.ttl \.t\s*\{[^}]*-webkit-line-clamp\s*:\s*2/.test(style), "任务标题两行截断仍在（#368）");
  assert.ok(/@media \(min-width:1200px\)\{\s*\.kpis\s*\{\s*grid-template-columns:repeat\(4,1fr\)/.test(style),
    "KPI 宽屏 4 列仍在（#369）");
  // 逐行 diff：变化的行只含颜色相关改动（令牌值、色值、color-scheme、注释里的 #373 标记）。
  const a = HTML.split("\n"), b = BASE.split("\n");
  const changed = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed.push(i + 1);
  assert.ok(changed.length > 0 && changed.length <= 40, `变化行数应在合理范围，实际 ${changed.length} 行：${changed.join(",")}`);
  for (const ln of changed) {
    const line = a[ln - 1];
    assert.ok(/color|background|border|fillStyle|strokeStyle|CHART|#373|rgba?\(|#[0-9a-f]{6}/i.test(line),
      `第 ${ln} 行变化应只涉及颜色：${line.slice(0, 120)}`);
  }
});

});

// ===== section: test_console_thread_stale.mjs (framework) =====
const __missing1911_test_console_thread_stale_mjs = ["../server-v87.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_thread_stale_mjs ? describe.skip : describe)("test_console_thread_stale.mjs [#1911 retired: historical fixture missing]", async () => {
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

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v87.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "console-thread-stale-741-"));
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
fs.writeFileSync(path.join(TMP, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\n");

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

});

// ===== section: test_console_thread_stale_ui.mjs (framework) =====
__live1911.push(["test_console_thread_stale_ui.mjs", async (__t1911) => { const __q1911=[]; const test=(__n,__f)=>__q1911.push([__n,__f]); test.skip=(__n)=>__q1911.push([__n,async(__tt1911)=>{__tt1911.skip();}]); const describe=(__n,__f)=>__f(); describe.skip=()=>{}; // [#1911 harness] framework section queued as subtests, assertions verbatim
// test_console_thread_stale_ui.mjs — 任务 #747 频道讨论串停滞提醒（界面）。
// 测交付件 console.html（基线 work/console-v86.html + #747 改动）：频道视图里
// stale 的串显示「停滞」标记（文字＋静默时长，如“停滞 26 小时”，复用既有
// .badge--warn 琥珀徽标，不用大面积红色）；标记只以服务端 stale 字段为准，
// 前端不自己判停滞，有新回复后 stale 变假标记即消失；告警页 thread-stale
// 告警正常列出（告警行按 kind 通用渲染，无需改代码）。
// 覆盖：stale 串显示标记与静默时长、非 stale 串无标记、新回复后标记消失、
// 时间非法只显「停滞」、无 lastActivityAt 时用 lastAt 回退、告警页列出
// thread-stale、列表渲染挂标记、串详情标题挂标记、页面高度不回归、内联 JS
// 语法通过、基线对照。
// 运行（在 task-747 目录下）：node --test tests/test_console_thread_stale_ui.mjs
// 仓库布局下默认测 console/console.html（现行控制台源码）；共享区布局可用
// CONSOLE_HTML 指回另一份 HTML。跑 v86 基线应在抽取处失败（基线无停滞标记函数）。
// CONSOLE_HTML / CONSOLE_BASELINE 可指定另一份 HTML 跑同一套用例：
// 注意：仓库根 console.html 是 2026-12-02 的旧副本，不要再用它当默认路径
// （2026-12-10 00:49 轮全套测试因此红过一次）。
// 与本地桩，不连现网、不读真实凭证文件。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console", "console.html");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "work", "console-v86.html");
const HTML = fs.readFileSync(HTML_PATH, "utf8");
let BASELINE = null;
try { BASELINE = fs.readFileSync(BASELINE_PATH, "utf8"); } catch { /* 基线不在身边时跳过对照 */ }

const scriptMatch = HTML.match(/<script>\n([\s\S]*?)\n<\/script>/);
assert.ok(scriptMatch, "内联 script 块可抽出");
const script = scriptMatch[1];

function extractFn(src, name) {
  let start = src.indexOf("function " + name + "(");
  if (start < 0) return null;
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith("const " + name + " = "));
  return line || null;
}

// #958：#951 时间显示统一后 jst/fmtTs 改走 timeHtml（fmtTimeAbs/
// fmtTimeRel/timeHtml 一组多行 const），alertRowHtml 另依赖
// alertKindLabel（#954 前后告警 kind 中文标签）与 alertLevelHtml
// （#954 等级呈现）及 ALERT_KIND_ZH；抽取清单须随被测代码补齐，
// 断言口径不变（仍查 thread-stale 文案与 warning「注意」）。
const FN_NAMES = ["staleHoursSince", "staleThreadMark", "alertKindLabel",
  "alertLevelHtml", "alertRowHtml", "renderChannelThreads"];
const CONST_NAMES = ["esc"];
function extractTimeHelpers(src) {
  const a = src.indexOf("const fmtTimeAbs = ");
  const b = src.indexOf("const fmtTs = ");
  if (a < 0 || b < 0 || b <= a) return null;
  const end = src.indexOf("\n", b);
  return src.slice(a, end < 0 ? undefined : end);
}
function extractAlertKindZh(src) {
  const a = src.indexOf("const ALERT_KIND_ZH = ");
  if (a < 0) return null;
  const end = src.indexOf("};", a);
  return end < 0 ? null : src.slice(a, end + 2);
}
const fnParts = FN_NAMES.map((n) => extractFn(script, n));
const constParts = CONST_NAMES.map((n) => extractConst(script, n));
const timeHelpers = extractTimeHelpers(script);
const alertKindZh = extractAlertKindZh(script);
assert.ok(fnParts.every(Boolean), "待测函数均可抽出：" + FN_NAMES.filter((n, i) => !fnParts[i]).join("、"));
assert.ok(constParts.every(Boolean), "待测常量均可抽出");
assert.ok(timeHelpers, "#951 时间 helper 组（fmtTimeAbs..fmtTs）可抽出");
assert.ok(alertKindZh, "ALERT_KIND_ZH 可抽出");

// 沙箱：$ 桩只服务 ch-threads 盒子；chThreads / chThreadId 为 renderChannelThreads 的全局量。
function build() {
  let boxHtml = "";
  const box = {
    set innerHTML(v) { boxHtml = v; },
    get innerHTML() { return boxHtml; },
    querySelectorAll() { return []; },
  };
  const $ = (id) => (id === "ch-threads" ? box : { innerHTML: "", querySelectorAll() { return []; } });
  const factory = new Function("$", "box", [
    ...constParts,
    timeHelpers,
    alertKindZh,
    ...fnParts,
    "let chThreads = [];",
    "let chThreadId = null;",
    "return { staleHoursSince, staleThreadMark, alertRowHtml, renderChannelThreads,",
    "  setThreads(t, sel) { chThreads = t; chThreadId = sel == null ? null : sel; },",
    "  boxHtml() { return box.innerHTML; } };",
  ].join("\n"));
  return factory($, box);
}

const NOW = Date.parse("2026-12-09T15:00:00.000Z");
const hoursAgo = (h) => new Date(NOW - h * 3600000).toISOString();
const STALE_ALERT = {
  kind: "thread-stale", agent: "console", level: "warning", taskId: null,
  count: 1, firstSeen: hoursAgo(30), lastSeen: hoursAgo(26),
  channel: "algorithms", thread: 806,
};

test("stale 串显示「停滞 26 小时」＋既有告警徽标", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastActivityAt: hoursAgo(26) }, NOW);
  assert.match(mark, /停滞 26 小时/);
  assert.match(mark, /class="badge badge--warn"/);
  assert.equal(s.staleHoursSince(hoursAgo(26), NOW), 26);
});

test("非 stale 串无标记", () => {
  const s = build();
  assert.equal(s.staleThreadMark({ stale: false, lastActivityAt: hoursAgo(26) }, NOW), "");
  assert.equal(s.staleThreadMark({ lastActivityAt: hoursAgo(26) }, NOW), "");
  assert.equal(s.staleThreadMark(null, NOW), "");
});

test("新回复后标记消失：只以 stale 字段为准", () => {
  const s = build();
  const thread = { stale: true, lastActivityAt: hoursAgo(30) };
  assert.match(s.staleThreadMark(thread, NOW), /停滞 30 小时/);
  thread.stale = false; // 服务端有新回复后 stale 变假
  assert.equal(s.staleThreadMark(thread, NOW), "");
  // 即便最后活动是很久以前，stale 为假也不显示：前端不自己算时间判停滞。
  assert.equal(s.staleThreadMark({ stale: false, lastActivityAt: hoursAgo(100) }, NOW), "");
});

test("时间非法时只显「停滞」不带时长", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastActivityAt: "not-a-date" }, NOW);
  assert.match(mark, /停滞/);
  assert.doesNotMatch(mark, /小时/);
  assert.equal(s.staleHoursSince("not-a-date", NOW), null);
});

test("无 lastActivityAt 时用 lastAt 回退", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastAt: hoursAgo(30) }, NOW);
  assert.match(mark, /停滞 30 小时/);
});

test("告警页列出 thread-stale 告警", () => {
  const s = build();
  const row = s.alertRowHtml(STALE_ALERT, "已持续 26 小时", "");
  assert.match(row, /thread-stale/);
  assert.match(row, /注意/); // level warning 的中文级别
  assert.match(row, /已持续 26 小时/);
});

test("列表渲染：stale 串挂标记，非 stale 串不挂", () => {
  const s = build();
  s.setThreads([
    { thread: 806, title: "算法讨论", stale: true, lastActivityAt: hoursAgo(26), firstAt: hoursAgo(50), lastAt: hoursAgo(26), count: 3 },
    { thread: 807, title: "新鲜串", stale: false, lastActivityAt: hoursAgo(1), firstAt: hoursAgo(2), lastAt: hoursAgo(1), count: 2 },
  ]);
  s.renderChannelThreads();
  const html = s.boxHtml();
  // renderChannelThreads 内部用真实 Date.now()，不以固定 NOW 为准：
  // 期望小时数按真实时钟算，不写死 26，避免 15:00Z 之后跑就漂移变红。
  const want = Math.floor((Date.now() - Date.parse(hoursAgo(26))) / 3600000);
  assert.match(html, new RegExp("#806.*停滞 " + want + " 小时", "s"));
  assert.doesNotMatch(html, /#807.*停滞/s);
});

test("串详情标题也挂标记（源码级）", () => {
  assert.ok(HTML.includes("staleThreadMark(d)"), "串详情标题调用 staleThreadMark(d)");
  assert.ok(HTML.includes("staleThreadMark(t)"), "串列表调用 staleThreadMark(t)");
});

test("页面高度不回归：标记是行内 span，且无新增 CSS", () => {
  const s = build();
  const mark = s.staleThreadMark({ stale: true, lastActivityAt: hoursAgo(26) }, NOW);
  assert.match(mark, /^ <span class="badge badge--warn">停滞 26 小时<\/span>$/);
  assert.doesNotMatch(mark, /<div|<p|<br/);
  if (BASELINE) {
    const styleOf = (h) => (h.match(/<style>([\s\S]*?)<\/style>/) || [null, null])[1];
    assert.equal(styleOf(HTML), styleOf(BASELINE), "style 块与基线完全一致，无新增样式");
  }
});

test("内联 JS 语法通过 node --check", () => {
  const tmp = path.join(os.tmpdir(), "console-747-check-" + process.pid + ".js");
  fs.writeFileSync(tmp, script);
  try {
    const r = spawnSync("node", ["--check", tmp], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  } finally { fs.unlinkSync(tmp); }
});

test("基线对照：v86 基线无停滞标记函数", () => {
  if (!BASELINE) { test.skip("基线文件不在身边"); return; }
  const baseScript = (BASELINE.match(/<script>\n([\s\S]*?)\n<\/script>/) || [null, ""])[1];
  assert.equal(extractFn(baseScript, "staleThreadMark"), null);
  assert.equal(extractFn(baseScript, "staleHoursSince"), null);
  assert.doesNotMatch(BASELINE, /停滞 \d+ 小时/);
});

for (const [__n,__f] of __q1911) await __t1911.test(__n,__f); }]);

// ===== section: test_console_thumb_831.mjs (framework) =====
const __missing1911_test_console_thumb_831_mjs = ["../console-v104.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1911 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1911_test_console_thumb_831_mjs ? describe.skip : describe)("test_console_thumb_831.mjs [#1911 retired: historical fixture missing]", async () => {
// test_console_thumb_831.mjs — 产出库缩略图前端接线（任务 #831）。
// 不联网、不调服务端；用桩 DOM 直接调用从 console.html 抽取的真实 renderOutputs / previewInto。
// 运行：node --test tests/test_console_thumb_831.mjs
// 对基线复跑：THUMB_HTML=console-v103.html node --test tests/test_console_thumb_831.mjs
// （基线应至少 2 项失败：列表图片不用 thumb、diff 不只动这一行）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_FILE = process.env.THUMB_HTML
  ? path.resolve(process.env.THUMB_HTML)
  : path.join(HERE, "..", "console-v104.html");
const BASE_HTML = path.join(HERE, "..", "console-v103.html");
const html = fs.readFileSync(HTML_FILE, "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function grab(re, label) {
  const m = script.match(re);
  assert.ok(m, `抽取 ${label} 失败`);
  return m[0];
}

// 桩 DOM：renderOutputs 只用 $(id)、innerHTML、querySelector(All)、onclick。
function makeOutputs() {
  const els = {};
  const el = (id) => {
    if (!els[id]) {
      els[id] = {
        id, innerHTML: "", textContent: "", value: "",
        style: {}, dataset: {}, onclick: null,
        querySelector: () => null,
        querySelectorAll: () => [],
      };
    }
    return els[id];
  };
  const document = { getElementById: (id) => el(id) };
  const drawerCalls = [];
  const src = [
    `const document = ${"__DOC__"};`, // 占位，下面替换为真实桩对象
    grab(/const \$ = [^\n]+\n/, "$"),
    grab(/const esc = [^\n]+\n/, "esc"),
    grab(/const jst = [^\n]+\n/, "jst"),
    grab(/const OUTPUT_SHOW_STEP = \d+;/, "OUTPUT_SHOW_STEP"),
    grab(/let outputsList = null;/, "outputsList"),
    grab(/let outputsShown = OUTPUT_SHOW_STEP;/, "outputsShown"),
    grab(/function renderOutputs\(\)\{[\s\S]*?\n\}\n(?=async function loadOutputs)/, "renderOutputs"),
    grab(/function previewInto\(box, relPath, name\)\{[\s\S]*?\n\}\n(?=function preview\()/,
      "previewInto"),
    grab(/function preview\(relPath, name\)\{[\s\S]*?\n\}/, "preview"),
  ].join("\n");
  // openDrawer 与 document 桩：preview() 会调用 openDrawer(name, html)。
  const prelude = [
    "const document = __DOC__;",
    "function openDrawer(title, h) { __DRAWER__.push({ title, html: h }); }",
  ].join("\n");
  const api = eval(
    `(function(__DOC__, __DRAWER__){\n${prelude}\n${src
      .split("\n")
      .slice(1)
      .join("\n")}\n;return {\n` +
      `  setOutputs(list) { outputsList = list; outputsShown = OUTPUT_SHOW_STEP; },\n` +
      `  renderOutputs,\n` +
      `  previewInto,\n` +
      `  preview,\n` +
      `  box: () => document.getElementById("outputs"),\n` +
      `  drawerBody: () => document.getElementById("drawer-body"),\n` +
      `};\n})`
  )(document, drawerCalls);
  // 渲染后把卡片 onclick 绑到桩卡片上，供点击放大测试使用。
  const bindCards = () => {
    const boxHtml = api.box().innerHTML;
    const cards = [...boxHtml.matchAll(/data-file="([^"]+)" data-name="([^"]+)"/g)]
      .map((m) => {
        const card = {
          dataset: { file: m[1], name: m[2] },
          onclick: null,
          querySelector: () => null,
        };
        return card;
      });
    api.box().querySelectorAll = (sel) =>
      sel === ".output-card" ? cards : [];
    return cards;
  };
  const imgSrcs = () =>
    [...api.box().innerHTML.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]);
  return { ...api, els, drawerCalls, bindCards, imgSrcs };
}

const IMG_A = {
  kind: "image", path: "task-1/a.png", name: "a.png",
  size: 1234, mtime: "2026-12-10T06:00:00Z",
  thumb: "/api/ws/thumb?path=task-1%2Fa.png",
};
const IMG_B = {
  kind: "image", path: "task-1/b.png", name: "b.png",
  size: 2345, mtime: "2026-12-10T06:00:00Z",
};

test("内联 JS 抽出：node --check 通过", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "thumb-831-"));
  try {
    const f = path.join(tmp, "console-inline.js");
    fs.writeFileSync(f, script);
    execFileSync(process.execPath, ["--check", f], { encoding: "utf8" });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("列表图片用 thumb：有 thumb 的图片项 img src 走 thumb", () => {
  const t = makeOutputs();
  t.setOutputs([IMG_A]);
  t.renderOutputs();
  assert.deepEqual(t.imgSrcs(), [IMG_A.thumb]);
});

test("无 thumb 时回退原图：无 thumb 字段的图片项 img src 走 /api/ws/file", () => {
  const t = makeOutputs();
  t.setOutputs([IMG_B]);
  t.renderOutputs();
  assert.deepEqual(t.imgSrcs(), [
    "/api/ws/file?path=" + encodeURIComponent(IMG_B.path),
  ]);
});

test("混合列表：有 thumb 用 thumb、无 thumb 回退原图", () => {
  const t = makeOutputs();
  t.setOutputs([IMG_A, IMG_B]);
  t.renderOutputs();
  assert.deepEqual(t.imgSrcs(), [
    IMG_A.thumb,
    "/api/ws/file?path=" + encodeURIComponent(IMG_B.path),
  ]);
});

test("放大仍走原图：点开卡片 preview() 后放大图走 /api/ws/file，不含 thumb", () => {
  const t = makeOutputs();
  t.setOutputs([IMG_A]);
  t.renderOutputs();
  const cards = t.bindCards();
  // 重新渲染一次以绑定 onclick（renderOutputs 内调用 querySelectorAll）。
  t.renderOutputs();
  assert.equal(cards.length, 1);
  assert.equal(typeof cards[0].onclick, "function");
  cards[0].onclick();
  const bodyHtml = t.drawerBody().innerHTML;
  assert.match(bodyHtml, /\/api\/ws\/file\?path=task-1%2Fa\.png/);
  assert.doesNotMatch(bodyHtml, /thumb/);
});

test("diff 只动这一行：与 v103 基线相比仅 1 行不同，且改动为 f.thumb || url", () => {
  const base = fs.readFileSync(BASE_HTML, "utf8");
  const baseLines = base.split("\n");
  const newLines = html.split("\n");
  assert.equal(newLines.length, baseLines.length, "行数应与基线一致");
  const changed = baseLines
    .map((l, i) => (l === newLines[i] ? -1 : i))
    .filter((i) => i >= 0);
  assert.deepEqual(changed, [2820], "应只改第 2821 行（0 起 2820）");
  assert.match(newLines[2820], /f\.thumb \|\| url/);
  assert.match(newLines[2820], /<img src="\$\{f\.thumb \|\| url\}"/);
  // preview() 不动：放大仍走 /api/ws/file。
  assert.match(script, /function previewInto\(box, relPath, name\)\{[\s\S]*?\/api\/ws\/file\?path=/);
});

});
test("batch1911 live sections sequential", async (__t1911) => { for (const [__n,__f] of __live1911) await __t1911.test(__n,__f); });
