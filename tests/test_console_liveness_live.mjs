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
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
