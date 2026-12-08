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
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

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
