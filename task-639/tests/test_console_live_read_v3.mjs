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
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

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
