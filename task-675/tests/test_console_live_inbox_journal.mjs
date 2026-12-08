// 任务 #675：控制台实时收件箱改读 journal 合并，不再调 bus_inbox。
//
// 背景（已核实）：控制台 server.mjs 的 readDataLive 每 4 分钟调 bus_inbox
// （agent chovy），因 console 号令牌调不动 chovy 的收件箱必定抛
// AGENT_AUTH，messages 只能回落快照 base.messages；快照只在压实才重写，
// 安静期可滞后数小时（总管实测：快照 16:55Z，journal 里消息 #778/#779
// 已有全文）；journal 每 4 分钟还写两条 console.error（12:00–17:51Z
// 共 218 条）。journal 文件里有 messages.add 全文记录。
//
// 修法：readDataLive 不再调 bus_inbox；改为直接读 ghostbus-data.json.journal
// （与 journalIsNewer 同一文件、控制台同机可读），把 messages.add 的消息
// 按 id 去重合并进 base.messages（按 createdAt/id 排序，取最新 50 条，
// 与现有形状一致）；journal 缺失/解析失败时回落快照 messages 并记一条
// 可见日志；合并走现有 _liveCache（journal mtime/size 未变不重复解析）；
// 其余三路（agents/tasks/sync）与回落口径不变；绝不把 chovy 的令牌给
// console，也不改 bus_inbox 的 agent。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-live-inbox-journal.mjs）：
//   node --test tests/test_console_live_inbox_journal.mjs
// 换被测模块（同套测试跑 v73 基线，真新鲜度那条应失败）：
//   STATE_MODULE=../server-v73.mjs node --test tests/test_console_live_inbox_journal.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件；journal 桩就是数据文件同目录的 .journal 文件；
// 中转用本地桩 MCP 服务（GHOSTBUS_MCP_URL 指向它），不碰真实 A7A 与真实中转。
// 桩模拟令牌规则：bus_inbox 在 agent 为 chovy 且令牌不是 chovy 号时抛
// AGENT_AUTH（与生产中转 _requireAgent 一致）；测试用的 console 号令牌
// 是桩值 "stub-token"，chovy 号桩值 "chovy-token" 只是桩内占位符，
// 不是真实凭证，绝不用于生产。新实现根本不调 bus_inbox，所以桩里
// bus_inbox 永远不应被调用；v73 基线调它时按生产规则被拒，messages
// 回落快照——这正是基线对照里新鲜度失败的原因。
// （node:test，无外部依赖。）
import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-live-inbox-journal.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "live-inbox-675-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const JOURNAL_FILE = DATA_FILE + ".journal";
const REVIEWS_FILE = path.join(TMP, "reviews.json");
const SNAP_TIME = new Date(Date.UTC(2026, 11, 8, 2, 3, 43, 0));

const OLD_SEEN = "2026-12-08T02:02:00.000Z";
const NEW_SEEN = "2026-12-08T02:50:00.000Z";

// ---- 桩 MCP 服务：记录每次调用，可注入失败、可改 headSeq / 实时数据 ----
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
function stubPayload(tool) {
  if (tool === "bus_agents") return { agents: liveAgents() };
  if (tool === "bus_list_tasks") return { tasks: liveTasks() };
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
      // 令牌规则（与生产中转 _requireAgent 一致）：bus_inbox 读 chovy
      // 收件箱必须持 chovy 号令牌，console 号令牌（桩值 "stub-token"）
      // 调用时抛 AGENT_AUTH。新实现不调 bus_inbox，此分支只在跑 v73
      // 基线时被命中。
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
      { id: 2, from: "worker-01", to: "chovy", createdAt: "2026-12-08T02:01:00.000Z", body: "second snapshot msg" },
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
// ---- journal 桩：按生产 JournalStore 格式写 NDJSON 记录 ----
// 首行 {v:1, base} 头；每条记录 {v:1, gen, a:{...}, sum}，sum 为
// sha256(JSON.stringify({v, gen, a})).slice(0, 16)。
function journalSum(payload) {
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 16);
}
function journalRecord(gen, a) {
  const payload = { v: 1, gen, a };
  return JSON.stringify({ ...payload, sum: journalSum(payload) });
}
function writeJournal(records) {
  const lines = [JSON.stringify({ v: 1, base: 4325 }), ...records];
  fs.writeFileSync(JOURNAL_FILE, lines.join("\n") + "\n");
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs > fs.statSync(DATA_FILE).mtimeMs,
    "journal 桩的 mtime 必须晚于快照，即 journal 比快照新");
}
function msg(id, createdAt, body) {
  return { id, from: "chovy", to: "worker-01", createdAt, body };
}
function totalCalls() {
  return Object.values(stub.calls).reduce((a, b) => a + b, 0);
}
function agentOf(state, name) { return state.agents.find((a) => a.name === name); }
function idsOf(list) { return list.map((m) => m.id); }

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

test("1 新鲜度：journal 里 #778/#779 合并进 live，快照旧消息仍在", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [
    msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778"),
    msg(779, "2026-12-08T02:56:00.000Z", "journal msg 779"),
  ] } })]);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [1, 2, 778, 779],
    "journal 的 messages.add 必须合并进 live.messages，快照消息保留");
  assert.equal(live.messages.find((m) => m.id === 778).body, "journal msg 778");
  assert.equal(live.seq, 4355, "seq 仍取 bus_sync 的 headSeq");
  assert.equal(agentOf({ agents: live.agents }, "worker-01").lastSeenAt, NEW_SEEN);
  // 同一条经 buildStateLive 也可见（/api/state 只取前 10 条，此处共 4 条）。
  const state = await buildStateLive(null);
  assert.ok(state.messages.some((m) => m.id === 778), "buildStateLive 也应含 journal 消息 778");
  assert.ok(state.messages.some((m) => m.id === 779), "buildStateLive 也应含 journal 消息 779");
});

test("2 id 去重：journal 版覆盖快照同 id，同一 id 在两条记录里取后者", async () => {
  reset();
  writeJournal([
    journalRecord(4326, { messages: { add: [msg(1, "2026-12-08T02:54:00.000Z", "journal version of 1")] } }),
    journalRecord(4327, { messages: { add: [msg(1, "2026-12-08T02:55:00.000Z", "journal version of 1 newer")] } }),
  ]);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [2, 1],
    "同 id 只留一条：快照 id 1 被 journal 版覆盖，按 createdAt 排在 id 2 之后");
  assert.equal(live.messages.filter((m) => m.id === 1).length, 1, "id 1 不得重复出现");
  assert.equal(live.messages.find((m) => m.id === 1).body, "journal version of 1 newer",
    "同一 id 在两条 journal 记录里出现时以后一条为准");
});

test("3 排序与截断 50：60 条 journal 消息只取最新 50 条，按 createdAt/id 升序", async () => {
  reset();
  const adds = [];
  for (let i = 0; i < 60; i++) {
    const id = 100 + i;
    adds.push(msg(id, `2026-12-08T03:${String(i).padStart(2, "0")}:00.000Z`, `journal msg ${id}`));
  }
  writeJournal([journalRecord(4326, { messages: { add: adds } })]);
  const live = await readDataLive();
  assert.equal(live.messages.length, 50, "合并后只取最新 50 条");
  assert.deepEqual(idsOf(live.messages).slice(0, 3), [110, 111, 112],
    "截断后最旧的应是 id 110（快照 id 1/2 与 journal 前 10 条被截掉）");
  assert.equal(live.messages[49].id, 159, "最新的应是 id 159");
  const times = live.messages.map((m) => Date.parse(m.createdAt));
  assert.ok(times.every((t, i) => i === 0 || times[i - 1] <= t), "必须按 createdAt 升序");
});

test("4 journal 为空时回落快照 messages，其余三路仍实时", async () => {
  reset();
  fs.writeFileSync(JOURNAL_FILE, "");
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs > fs.statSync(DATA_FILE).mtimeMs);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [1, 2], "空 journal 时 messages 为快照值");
  assert.equal(live.seq, 4355, "空 journal 时 seq 仍取实时 headSeq");
  assert.equal(agentOf({ agents: live.agents }, "worker-01").lastSeenAt, NEW_SEEN);
  assert.equal(live.tasks.length, 4, "空 journal 时 tasks 仍是实时的");
});

test("5 journal 缺失走原路径：不调中转，返回快照", async () => {
  reset();
  assert.ok(!fs.existsSync(JOURNAL_FILE));
  const live = await readDataLive();
  assert.equal(totalCalls(), 0, "无 journal 时不得调用任何实时接口");
  assert.deepEqual(idsOf(live.messages), [1, 2]);
  assert.equal(live.seq, 4325);
});

test("6 journal 损坏时回落快照 messages、记一条可见日志，其余三路仍实时", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } })]);
  fs.appendFileSync(JOURNAL_FILE, "{broken json\n");
  const errors = [];
  const origError = console.error;
  console.error = (...a) => { errors.push(a.map(String).join(" ")); };
  try {
    const live = await readDataLive();
    assert.deepEqual(idsOf(live.messages), [1, 2], "journal 损坏时 messages 必须回落快照值");
    assert.equal(live.seq, 4355, "journal 损坏时 seq 仍取实时 headSeq");
    assert.equal(live.tasks.length, 4, "journal 损坏时 tasks 仍是实时的");
    assert.ok(!idsOf(live.messages).includes(778), "journal 损坏时不得用其中任何消息");
  } finally {
    console.error = origError;
  }
  assert.equal(errors.length, 1, "journal 解析失败必须记一条可见日志");
  assert.match(errors[0], /journal/i, "日志应指明是 journal 失败");
});

test("7 旧快照消息保留：journal 只有新消息时快照消息一条不少", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [
    msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778"),
  ] } })]);
  const live = await readDataLive();
  assert.ok(live.messages.some((m) => m.id === 1 && m.body === "old snapshot msg"), "快照 id 1 必须保留");
  assert.ok(live.messages.some((m) => m.id === 2 && m.body === "second snapshot msg"), "快照 id 2 必须保留");
});

test("8 不再调 bus_inbox：实时刷新只调 agents/tasks/sync 各一次", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } })]);
  await buildStateLive(null);
  assert.deepEqual(
    { a: stub.calls.bus_agents, t: stub.calls.bus_list_tasks,
      i: stub.calls.bus_inbox, s: stub.calls.bus_sync },
    { a: 1, t: 1, i: undefined, s: 1 },
    "readDataLive 不得再调 bus_inbox，其余三路各调一次");
  const live = await readDataLive();
  assert.equal(stub.calls.bus_inbox, undefined, "第二次刷新（缓存命中）也不得调 bus_inbox");
  assert.ok(idsOf(live.messages).includes(778));
});

test("9 _liveCache：journal mtime/size 未变不重复解析", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg A")] } })]);
  const first = await readDataLive();
  assert.ok(idsOf(first.messages).includes(778));
  const firstCalls = { ...stub.calls };
  const second = await readDataLive();
  assert.equal(second, first, "journal 未变时第二次应直接返回缓存对象");
  assert.deepEqual(stub.calls, firstCalls, "journal 未变时不得重复调中转");
  // 同尺寸、同 mtime 改写 journal 内容：缓存键不变，不得重新解析。
  const jst = fs.statSync(JOURNAL_FILE);
  const replacement = [JSON.stringify({ v: 1, base: 4325 }),
    journalRecord(4326, { messages: { add: [msg(779, "2026-12-08T02:55:00.000Z", "journal msg B")] } })].join("\n") + "\n";
  assert.equal(Buffer.byteLength(replacement), jst.size, "改写前 journal 内容必须等长，缓存键才不变");
  fs.writeFileSync(JOURNAL_FILE, replacement);
  // 用浮点秒恢复 mtime（Date 只到毫秒，会丢亚毫秒精度、缓存键就变了）。
  fs.utimesSync(JOURNAL_FILE, jst.atimeMs / 1000, jst.mtimeMs / 1000);
  assert.equal(fs.statSync(JOURNAL_FILE).mtimeMs, jst.mtimeMs, "改写后 journal mtime 必须与原来完全一致");
  assert.equal(fs.statSync(JOURNAL_FILE).size, jst.size, "改写后 journal 体积必须与原来一致");
  const third = await readDataLive();
  assert.equal(third, first, "journal mtime/size 未变时改写内容也不得重新解析");
  assert.ok(idsOf(third.messages).includes(778), "缓存命中的消息仍是旧的 778");
  assert.ok(!idsOf(third.messages).includes(779), "改写后的 779 不得出现在缓存命中结果里");
  assert.deepEqual(stub.calls, firstCalls, "缓存命中时不得重复调中转");
});

test("10 同步 buildState 不变：journal 新时同步路径仍返回快照消息", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } })]);
  const snap = buildState(null);
  assert.deepEqual([...idsOf(snap.messages)].sort((a, b) => a - b), [1, 2],
    "同步 buildState 只读快照，不得悄悄走 journal 合并（buildState 的 messages 本就按 createdAt 倒序）");
  assert.equal(snap.seq, 4325);
});

test("11 journal 里非 messages 记录被忽略：tasks 的 add 不影响收件箱", async () => {
  reset();
  writeJournal([
    journalRecord(4326, { tasks: { add: [{ id: 999, title: "t999", assignee: "worker-01", status: "queued" }] } }),
    journalRecord(4327, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } }),
  ]);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [1, 2, 778], "非 messages 的 journal 记录不得影响收件箱");
  assert.ok(!live.tasks.some((t) => t.id === 999), "journal 的 tasks add 也不得混进实时 tasks（tasks 仍走 bus_list_tasks）");
});
