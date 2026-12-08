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
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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
