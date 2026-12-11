// test_console_auto_reassign_live.mjs — 控制台自动改派定时器读实时数据测试（任务 #647）。
// 基线 server.mjs（v69）-> 改后 server-auto-reassign-live.mjs。
// 用假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实改后服务端：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言（POST
// /api/auto-reassign/run 立刻触发，定时器用 AUTO_REASSIGN_INTERVAL_MS
// 压到 1 小时，避免测试中途触发）。不碰任何真令牌，不联网，不动
// 现网文件。
// 背景：runAutoReassign 用 readData() 直接读快照文件；/api/state、/api/task、
// /api/review、/api/alerts 四处 HTTP 口径已在 #639 走 readDataLive，定时器没改。
// 快照旧、journal 新时，定时器会把已完成任务误判为卡住（发问询/改派），或把已
// 恢复的成员误判为静默（误改派）。修法：runAutoReassign 经新增的
// readDataForAutoReassign() 读数（内调与 #639 同一 readDataLive 实时分支；
// journal 新且回落快照时，凭返回对象与快照对象的同一性再记一条定时器级可见
// 日志，不静默用过期数据继续判断）；问询关卡与 onDutyWorkers 用同一份实时
// 数据；另导出 runAutoReassign 供导入断言（沿用 #580 导出 runUsageAutoNudge 口径）。
// 快照夹具：成员 lastSeen 均为 NOW-65 分钟（已静默），快照文件 mtime 为
// NOW-65 分钟；journal 桩 mtime 为当前（比快照新），触发实时分支。
// 实时桩：bus_agents / bus_list_tasks / bus_sync 返回实时数据（可按用例改
// 成员 lastSeen 与任务状态）；bus_inbox(agent chovy) 用 console 号令牌时
// 抛 AGENT_AUTH（与生产中转 _requireAgent 一致，见 #634/#639），messages
// 回落快照——本任务的改派判断不用 messages，故不影响断言。
// 时间夹具全部相对测试启动时刻（T0）生成，不依赖固定钟点。
// 覆盖：1 快照旧、任务已在实时里完成时不判卡住、不发问询；
// 2 快照旧、任务真卡住超 30 分钟时仍判卡住（发问询）；
// 3 快照旧、成员实际在岗时不判 member-silent、不改派；
// 4 成员真实静默超 40 分钟、任务排队超 15 分钟时仍改派；
// 5 onDutyWorkers 用实时数据挑目标（快照里全员静默、实时里 worker-02 在岗）；
// 6 实时调用失败回落快照并记一条可见日志（子进程 stderr 含 falling back to snapshot）；
// 7 问询发出后、任务在实时里已完成时不再问询、不改派；
// 8 SOUL 专属任务只告警（既有规则不动）；
// 9 同一任务只自动改派一次（既有规则不动）；
// 10 diff 范围（相对 v69 基线只动定时器读数相关处：runAutoReassign 内读数、
// 新增的定时器读数辅助 readDataForAutoReassign、runAutoReassign 导出）。
// 运行：node --test tests/test_console_auto_reassign_live.mjs
// （server-auto-reassign-live.mjs 在上一级目录；SERVER_UNDER_TEST
// 环境变量可指定另一服务端文件，如基线 server.mjs：同套测试在
// v69 上用例 1/3/4/5/6/7/9/10 应失败（新鲜度、回落日志与新代码缺失），
// 用例 2/8 应通过。diff 范围检查的基线取 BASELINE_SERVER，或上一级 server.mjs[.b64]，
// 找不到时跳过该项。）
// （node:test，无外部依赖。）
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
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
const SNAP_SEEN = mins(65); // 快照成员 lastSeen：65 分钟前（已静默）
const LIVE_SEEN = mins(5); // 实时成员 lastSeen：5 分钟前（在岗）
const SILENT_SEEN = mins(50); // 真实静默：50 分钟前（超 40 分钟线）

// ---- 成员与任务夹具 ----
// 快照成员：全员 lastSeen 65 分钟前（静默），worker-02/worker-03 在快照里
// 也静默——快照口径下 onDutyWorkers 为空，任何改派都只能走“无在岗成员只告警”。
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
// 领取 35 分钟无完成的任务（快照口径 task-stuck，阈值 30 分钟）。
function stuckTask(id, overrides = {}) {
  return { id, title: "卡住任务", body: "卡住正文", assignee: "worker-01",
    claimedBy: "worker-01", status: "claimed",
    createdAt: mins(60), updatedAt: mins(35), ...overrides };
}
function claimEvent(id, atMinsAgo = 35) {
  return { seq: 1, at: mins(atMinsAgo), actor: "worker-01",
    type: "task.claim", summary: `task #${id} claimed by worker-01` };
}
// 排队 20 分钟、原指派静默的任务（快照口径 member-silent，排队阈值 15 分钟）。
function queuedTask(id, overrides = {}) {
  return { id, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20), ...overrides };
}

// ---- 假中转：实时数据唯一来源（busTasks 即实时任务表），可注入实时失败 ----
const CHOVY_TOKEN = "chovy-token"; // 桩内占位符，不是真实凭证，绝不用于生产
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
    // 实时读数三路必需调用可注入失败（回落快照用例）。
    if (stub.failLive && (name === "bus_agents" || name === "bus_list_tasks" || name === "bus_sync")) {
      errReply(`Error: stub ${name} failed`); return;
    }
    // 令牌规则：bus_inbox 读 chovy 收件箱必须持 chovy 号令牌，
    // console 号令牌（桩值 "stub-token"）调用时抛 AGENT_AUTH，与生产一致。
    if (name === "bus_inbox" && args.agent === "chovy" && args.token !== CHOVY_TOKEN) {
      errReply("Error: agent token required or wrong for: chovy (AGENT_AUTH)"); return;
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-647-live-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const usageFile = path.join(tmp, "usage.json");
const pauseFile = path.join(tmp, "dispatch-pause.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

const REASSIGN_TOOLS = new Set(["bus_comment_task", "bus_cancel_task", "bus_create_task"]);
function reassignCallsSince(n) {
  return busCalls.slice(n).filter((c) => REASSIGN_TOOLS.has(c.name));
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function runCheck() {
  const r = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function audit() {
  const r = await req("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.audit;
}
function auditHas(list, action, taskId, needle) {
  return list.some((a) => a.action === action && a.target === `task:${taskId}`
    && (!needle || String(a.detail || "").includes(needle)));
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
    path.join(HERE, "..", "server-auto-reassign-live.mjs"),
    path.join(HERE, "server-auto-reassign-live.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-auto-reassign-live.mjs not found next to tests/");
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
      FLEET_WS_TOKEN: "fake-fleet-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000",
      FLEET_CONSOLE_HOST: "127.0.0.1", /* #952: 服务端默认绑定组网地址(#786)，夹具须绑回环 */
      CONSOLE_WRITE_AUTH: "off",
      CONSOLE_RATE_LIMIT_MAX: "100000" /* #952: 写限速(#904)默认 10/min 会把夹具连打的 run 挡成 429，限速本身由 904 件专测 */ /* #952: 写鉴权(#808)后旧夹具未带令牌会 401，与被测逻辑无关，仿 904 关鉴权 */ },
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
  const serverSrc952 = resolveServerSource();
  fs.copyFileSync(serverSrc952, serverFile);
  // #952: 现行服务端 import 同目录 server-usage-nudge-writeback.mjs，
  // 旧夹具只拷服务端本体会在临时目录 ERR_MODULE_NOT_FOUND（仿 toggle_audit）。
  const sibling952 = path.join(path.dirname(serverSrc952), "server-usage-nudge-writeback.mjs");
  if (fs.existsSync(sibling952)) fs.copyFileSync(sibling952, path.join(tmp, "server-usage-nudge-writeback.mjs"));
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  ws.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// 每用例准备：重置假中转/自动改派状态/停派表/用量（全员低用量），
// 快照与实时各放一份任务。写快照与 journal 时都用当前时间设 mtime，
// 使 readDataCached 与 readDataLive 的缓存失效、每用例重新读实时数据。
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
function seedAutoState(state) {
  fs.writeFileSync(autoFile, JSON.stringify(state || {
    enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [],
    inquiries: {}, progress: {},
  }, null, 2));
}
function autoFileState() {
  return JSON.parse(fs.readFileSync(autoFile, "utf8"));
}
function setUsage(members, alertAt, pauseAt) {
  const usage = { members: Object.entries(members)
    .map(([name, week_pct]) => ({ name, week_pct })) };
  if (alertAt !== undefined) usage.alert_at_pct = alertAt;
  if (pauseAt !== undefined) usage.pause_at_pct = pauseAt;
  fs.writeFileSync(usageFile, JSON.stringify(usage, null, 2));
}
function setDispatchPause(names) {
  fs.writeFileSync(pauseFile, JSON.stringify(
    names.map((name) => ({ name, pausedAt: mins(5), by: "总管" })), null, 2));
}
function setupBase() {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80, 95);
}
function setupStuck(id, liveStatus = "claimed") {
  setupBase();
  const t = stuckTask(id);
  setData([t], [claimEvent(id)]);
  seedBusTask({ ...t, status: liveStatus,
    updatedAt: liveStatus === "done" ? mins(5) : mins(35) });
  return t;
}
function setupQueued(id) {
  setupBase();
  const t = queuedTask(id);
  setData([t], []);
  seedBusTask(t);
  return t;
}

// 1. 真新鲜度：快照 #701 claimed 35 分钟、实时已完成时不判卡住、不发问询、不改派
test("1 不误判已完成：快照卡住、实时已完成时不发问询、不改派", async () => {
  setupStuck(701, "done");
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.deepEqual(r.results, [], JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busSends.length, 0, "已完成任务不得发问询或通知");
  assert.ok((stub.calls.bus_agents || 0) >= 1, "定时器应调实时读数");
});

// 2. 真卡住仍判：实时 #701 仍 claimed、领取 35 分钟前时发问询（第一轮只问询不改派）
test("2 真卡住仍判：实时仍领取超 30 分钟时发进度问询", async () => {
  setupStuck(702, "claimed");
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.results.length, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 702, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "inquiry-sent", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  assert.equal(busSends[0].to, "worker-01", JSON.stringify(busSends));
  assert.match(busSends[0].body, /任务 #702/, JSON.stringify(busSends));
  assert.match(busSends[0].body, /10 分钟/, JSON.stringify(busSends));
  assert.ok(autoFileState().inquiries["702"], JSON.stringify(autoFileState().inquiries));
});

// 3. 真新鲜度：快照 worker-01 静默 65 分钟、#703 排队 20 分钟，实时 worker-01
// 在岗 5 分钟前时不判 member-silent、不改派
test("3 不误判已恢复：快照静默、实时在岗时不改派排队任务", async () => {
  setupQueued(703);
  stub.liveSeen["worker-01"] = LIVE_SEEN;
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.deepEqual(r.results, [], JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busSends.length, 0, "在岗成员的排队任务不得改派、不得通知");
});

// 4. 真静默仍改派：实时 worker-01 仍静默 50 分钟、#704 排队 20 分钟、
// worker-02/worker-03 在岗时改派给 worker-02（留言→取消→建任务→快照→通知）
test("4 真静默仍改派：实时静默超 40 分钟、排队超 15 分钟时改派给在岗成员", async () => {
  setupQueued(704);
  stub.liveSeen["worker-01"] = SILENT_SEEN;
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results.length, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 704, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(busCalls.slice(before)));
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  assert.match(busSends[0].body, /已改派/, JSON.stringify(busSends));
  assert.ok(busTasks.get(704).status === "cancelled", "原任务应已取消");
  assert.ok(wsPuts.some((p) => p.path.startsWith("diagnosis/diagnosis-")
    && p.path.endsWith("-704.json")), JSON.stringify(wsPuts.map((p) => p.path)));
  const st = autoFileState();
  assert.ok(st.reassigned["704"], JSON.stringify(st.reassigned));
  assert.ok(st.autoCreated.length >= 1, JSON.stringify(st.autoCreated));
});

// 5. onDutyWorkers 用实时数据：快照里 worker-02/worker-03 全静默，实时里
// worker-02 在岗、worker-03 静默时，改派目标是 worker-02（不是“无在岗成员只告警”）
test("5 在岗挑人用实时：快照全员静默、实时 worker-02 在岗时改派给 worker-02", async () => {
  setupQueued(705);
  stub.liveSeen["worker-01"] = SILENT_SEEN;
  stub.liveSeen["worker-02"] = LIVE_SEEN;
  stub.liveSeen["worker-03"] = SILENT_SEEN;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
});

// 6. 实时失败回落快照并记可见日志：三路实时调用失败时按快照判（#706 卡住→问询），
// 且子进程 stderr 含回落日志（readDataLive 内部一条、定时器级一条）
test("6 实时失败回落：实时调用失败时按快照判卡住并记可见日志", async () => {
  setupStuck(706, "claimed");
  stub.failLive = true;
  const logBefore = childLog.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.results.length, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "inquiry-sent", JSON.stringify(r));
  const newLog = childLog.slice(logBefore);
  assert.ok(newLog.includes("falling back to snapshot"),
    "回落快照时应记可见日志: " + JSON.stringify(newLog));
  assert.ok(newLog.includes("auto-reassign live read failed, falling back to snapshot data"),
    "定时器级回落日志应出现: " + JSON.stringify(newLog));
});

// 7. 问询关卡用实时数据：问询发出后、任务在实时里已完成时，第二轮不再问询、不改派
test("7 问询后已完成：问询发出后实时任务已完成时不再问询、不改派", async () => {
  const t = setupStuck(707, "claimed");
  const r1 = await runCheck();
  assert.equal(r1.results[0].outcome, "inquiry-sent", JSON.stringify(r1));
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  // 任务在实时里已完成（快照仍是 claimed 35 分钟）。
  seedBusTask({ ...t, status: "done", updatedAt: mins(5) });
  setData([t], [claimEvent(707)]);
  const before = busCalls.length;
  const r2 = await runCheck();
  assert.equal(r2.reassigned, 0, JSON.stringify(r2));
  assert.deepEqual(r2.results, [], JSON.stringify(r2));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busSends.length, 1, "已完成任务不得再发问询");
});

// 8. SOUL 专属任务只告警（既有规则不动）：实时仍 claimed 也不问询、不改派
test("8 SOUL 只告警：实时仍卡住的 SOUL 任务只告警、不问询不改派", async () => {
  setupBase();
  const t = stuckTask(708, { title: "SOUL 更新：worker-01" });
  setData([t], [claimEvent(708)]);
  seedBusTask(t);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.results.length, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "alert-only", JSON.stringify(r));
  assert.equal(r.results[0].soulSkipped, true, JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busSends.length, 0, "SOUL 任务不得发问询");
});

// 9. 同一任务只自动改派一次（既有规则不动）：#709 改派成功后再跑，不再改派
test("9 只改派一次：改派成功后再跑不再重复改派", async () => {
  setupQueued(709);
  stub.liveSeen["worker-01"] = SILENT_SEEN;
  const r1 = await runCheck();
  assert.equal(r1.reassigned, 1, JSON.stringify(r1));
  assert.equal(r1.results[0].outcome, "reassigned", JSON.stringify(r1));
  const createsBefore = stub.calls.bus_create_task || 0;
  const r2 = await runCheck();
  assert.equal(r2.reassigned, 0, JSON.stringify(r2));
  assert.ok(!r2.results.some((x) => x.taskId === 709 && x.outcome === "reassigned"),
    JSON.stringify(r2));
  assert.equal(stub.calls.bus_create_task || 0, createsBefore, "不得重复建新任务");
});

// 10. diff 范围：相对 v69 基线只动定时器读数相关处
test("10 diff 范围：相对 v69 基线只动定时器读数相关处", async (t) => {
  const baseline = resolveBaseline();
  if (!baseline) {
    t.skip("找不到基线（BASELINE_SERVER / ../server.mjs[.b64]），跳过 diff 检查");
    return;
  }
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  assert.ok(current.includes("async function readDataForAutoReassign() {"),
    "改后服务端应有定时器读数辅助 readDataForAutoReassign");
  assert.ok(current.includes("const d = await readDataLive();"),
    "readDataForAutoReassign 内应调 readDataLive");
  assert.ok(current.includes("const d = await readDataForAutoReassign();"),
    "改后服务端 runAutoReassign 内应走 readDataForAutoReassign");
  assert.ok(current.includes("export { runAutoReassign };"),
    "改后服务端应导出 runAutoReassign 供导入断言");
  assert.ok(current.includes("任务 #647"), "改后服务端应有 #647 注释");
  // runAutoReassign 函数体：其内不应再有同步读快照。
  const fnStart = current.indexOf("async function runAutoReassign() {");
  assert.ok(fnStart >= 0, "找不到 runAutoReassign");
  const fnEnd = current.indexOf("\n}\n", fnStart);
  assert.ok(fnEnd > fnStart, "找不到 runAutoReassign 结束");
  const fnBody = current.slice(fnStart, fnEnd);
  assert.ok(!fnBody.includes("const d = readData();"),
    "runAutoReassign 内不应再同步读快照");
  const lineOf = (text, off) => text.slice(0, off).split("\n").length;
  const fnStartLine = lineOf(current, fnStart);
  const fnEndLine = lineOf(current, fnEnd) + 1; // 含闭合 } 行
  // 定时器读数辅助函数区间（新增函数本身也在定时器读数范围内）。
  const helperStart = current.indexOf("async function readDataForAutoReassign() {");
  const helperEnd = current.indexOf("\n}\n", helperStart);
  const helperStartLine = helperStart >= 0 ? lineOf(current, helperStart) : -1;
  const helperEndLine = helperStart >= 0 ? lineOf(current, helperEnd) + 1 : -1; // 含闭合 } 行
  const inTimerRead = (line) =>
    (line >= fnStartLine && line <= fnEndLine)
    || (line >= helperStartLine && line <= helperEndLine);
  // 被删行用基线坐标核对：基线里 runAutoReassign 的行区间另算
  // （改后文件在函数前加了注释，行号已偏移）。
  const baseFnStart = baseline.indexOf("async function runAutoReassign() {");
  const baseFnEnd = baseline.indexOf("\n}\n", baseFnStart);
  const baseFnStartLine = lineOf(baseline, baseFnStart);
  const baseFnEndLine = lineOf(baseline, baseFnEnd) + 1; // 含闭合 } 行
  const { added, deleted } = diffLines(baseline, current);
  if (added.length === 0 && deleted.length === 0) return;
  const marker = /647|readDataLive|实时|readDataForAutoReassign/;
  for (const d of deleted) {
    if (d.text.trim() === "") continue;
    if (d.text.trim().startsWith("//")) continue;
    if (marker.test(d.text)) continue;
    assert.ok(d.line >= baseFnStartLine && d.line <= baseFnEndLine,
      `基线第 ${d.line} 行被删改，超出定时器读数范围: ${d.text}`);
  }
  for (const a of added) {
    if (a.text.trim() === "") continue;
    if (a.text.trim().startsWith("//")) continue;
    if (marker.test(a.text)) continue;
    if (a.text.trim() === "export { runAutoReassign };") continue;
    assert.ok(inTimerRead(a.line),
      `新增第 ${a.line} 行超出定时器读数范围: ${a.text}`);
  }
});

function resolveBaseline() {
  const candidates = [];
  if (process.env.BASELINE_SERVER) candidates.push(process.env.BASELINE_SERVER);
  // 先找版本化基线：仓库根的 server.mjs 是旧版共享夹具（非 v69），
  // 不能当 v69 基线；版本化 server-v69.mjs.b64 优先。
  for (const cand of [path.join(HERE, "..", "server-v69.mjs.b64"),
    path.join(HERE, "server-v69.mjs.b64")]) {
    if (fs.existsSync(cand)) {
      return Buffer.from(fs.readFileSync(cand, "utf8").trim(), "base64").toString("utf8");
    }
  }
  candidates.push(path.join(HERE, "..", "server.mjs"));
  candidates.push(path.join(HERE, "server.mjs"));
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");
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
