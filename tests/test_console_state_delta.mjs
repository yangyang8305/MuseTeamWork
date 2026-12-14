// 任务 #705：控制台 /api/state 差量模式服务端测试（桩数据跑，不碰现网）。
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-v81.mjs）：
//   node tests/test_console_state_delta.mjs
// 换被测模块（同套测试跑 v80 基线，应至少 5 项失败——v80 未导出 buildStateDelta）：
//   STATE_MODULE=../server-v80.mjs node tests/test_console_state_delta.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件。被测模块顶层 import 的 server-usage-nudge-writeback.mjs
// 若在模块同目录找不到，测试写一个仅满足 import 的桩（差量测试不调用它）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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
  "export function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");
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
