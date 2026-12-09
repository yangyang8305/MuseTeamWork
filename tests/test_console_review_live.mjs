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
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pickPorts, listenStubsWithRetry } from "./stub_ports.mjs";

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
