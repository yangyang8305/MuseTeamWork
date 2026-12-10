// 任务 #554：控制台 /api/state 瘦身服务端测试（桩数据跑，不碰现网）。
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-state-slim.mjs）：
//   node tests/test_console_state_slim.mjs
// 换被测模块（同套测试跑 v59 基线，应检出缓存缺陷）：
//   STATE_MODULE=../server-v59-export.mjs node tests/test_console_state_slim.mjs
//   （v59 本身不导出 buildState，server-v59-export.mjs = v59 仅追加 export { buildState }）
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件（v59 与瘦身版都支持该变量）。
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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
