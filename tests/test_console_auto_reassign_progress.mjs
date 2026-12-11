// test_console_auto_reassign_progress.mjs — 自动改派前核对原成员近期进度（任务 #661）。
// 基线 server-v70.mjs -> 改后 server-auto-reassign-progress.mjs。
// 复用 #647 的桩 harness：假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实
// 改后服务端，起临时端口真实服务，发真实 HTTP 请求断言（POST
// /api/auto-reassign/run 立刻触发，定时器压到 1 小时）。
// 背景：#656 领取后 30 分钟无完成被自动改派，但 worker-01 其实已在改派前把实现
// 传上共享区，只是完成回报晚了约 3 分钟。修法：runAutoReassign 候选处理循环里、
// 留言→取消→建任务之前，对 task-stuck / lease-expiry 候选再查一次原成员最近
// 10 分钟内的事件（file.put、message.send、task.claim、task.complete 任一）；有
// 近期进度时不取消、不建新任务，只发一条问询消息、记审计 auto-reassign.deferred，
// 下一次定时器再判；无近期进度时照常改派。另：readDataLive 本就调 bus_sync 取
// headSeq，返回的 events 是快照 seq 之后的缺口事件，此前被丢弃；#661 把它按 seq
// 去重合并进 live.events，供 #599 关卡与本次核查共用。
// 时间夹具全部相对测试启动时刻（T0）生成，不依赖固定钟点。
// 覆盖：1 租约到期 + 近期 file.put（快照事件）=> 暂缓、不取消不建任务、只发问询、审计有暂缓记录；
// 2 租约到期 + 近期 message.send（只在 bus_sync 缺口事件里，快照无）=> 暂缓（事件合并生效）；
// 3 task-stuck + 问询已过期 + 近期 task.claim（他任务，#599 关卡不认 claim）=> 暂缓；
// 4 租约到期 + 无近期事件 => 照常改派；
// 5 租约到期 + 15 分钟前 file.put（出窗口）=> 照常改派；
// 6 task-stuck + 问询已过期 + 近期 task.complete => 暂缓；
// 7 暂缓后下一轮再判：第一轮暂缓，第二轮事件老出窗口后照常改派；
// 8 暂缓问询发送失败时仍暂缓、不取消不建任务；
// 9 暂缓不写 inquiries/progress、不记 reassigned（下一轮重新核对）；
// 10 diff 范围（相对 v70 基线只动近期进度核查与实时事件合并相关处）。
// 运行：node --test tests/test_console_auto_reassign_progress.mjs
// （server-auto-reassign-progress.mjs 在上一级目录；SERVER_UNDER_TEST
// 环境变量可指定另一服务端文件，如基线 server-v70.mjs：同套测试是差分式
// 的——用例 1/2/3/6/7/8 在基线分支中断言照常改派（旧行为），在改后服务端
// 断言暂缓（新行为），两边都应全绿；用例 4/5 两边都断言照常改派（行为不变）；
// 用例 9 只在改后服务端断言；用例 10 在基线文件自身上运行时跳过。
// 实测：改后服务端 10/10 通过；基线 v70 9 通过、1 跳过（用例 10）。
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
  syncEvents: [], // bus_sync 返回的缺口事件（快照 seq 之后），#661 合并用
  failBusSend: false, // 让 bus_send 失败（暂缓问询发送失败用例）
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
  stub.syncEvents = [];
  stub.failBusSend = false;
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
      done(mcpResult({ events: stub.syncEvents, headSeq: stub.headSeq, truncated: false })); return;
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
      if (stub.failBusSend) { errReply("Error: stub bus_send failed"); return; }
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-661-progress-"));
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
    path.join(HERE, "..", "server-auto-reassign-progress.mjs"),
    path.join(HERE, "server-auto-reassign-progress.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-auto-reassign-progress.mjs not found next to tests/");
}
function isBaselineServer() {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  return !src.includes("auto-reassign.deferred");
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
// ---- #661 夹具 ----
// 租约到期候选：claimed 的改派产物，领取 35 分钟、持有人静默、租约 5 分钟前已到期。
function leaseTask(id, overrides = {}) {
  return { id, title: "卡住任务", body: "卡住正文", assignee: "worker-01",
    claimedBy: "worker-01", status: "claimed",
    createdAt: mins(60), updatedAt: mins(35),
    claimExpiresAt: mins(-5), ...overrides };
}
let eventSeq = 5000;
function memberEvent(type, atMinsAgo, summary, actor = "worker-01") {
  eventSeq += 1;
  return { seq: eventSeq, at: mins(atMinsAgo), actor, type, summary };
}
function filePutEvent(atMinsAgo, file = "task-656/run_tests.py") {
  return memberEvent("file.put", atMinsAgo, `worker-01 wrote ${file}`);
}
function messageSendEvent(atMinsAgo) {
  return memberEvent("message.send", atMinsAgo, "worker-01 -> chovy (#900)");
}
function taskClaimEvent(taskId, atMinsAgo) {
  return memberEvent("task.claim", atMinsAgo, `task #${taskId} claimed by worker-01`);
}
function taskCompleteEvent(taskId, atMinsAgo) {
  return memberEvent("task.complete", atMinsAgo, `task #${taskId} completed by worker-01`);
}
function setupLease(id, events = [], syncEvents = []) {
  setupBase();
  stub.liveSeen["worker-01"] = SILENT_SEEN; // 持有人静默，租约到期路径才成立
  const t = leaseTask(id);
  setData([t], [claimEvent(id), ...events]);
  seedBusTask(t);
  seedAutoState({ enabled: true, reassigned: {}, autoCreated: [id],
    alerted: {}, history: [], inquiries: {}, progress: {} });
  stub.syncEvents = syncEvents;
  return t;
}
// task-stuck 候选 + 问询已过期：#599 关卡会放行（等满 10 分钟无 file.put/message.send
// 进度）。#952 注：#819 起关卡同 tick 判 proceed 后不再做预取消暂缓核查（单次
// 原子判定，防同 tick 两条相反结论），故 task.claim/task.complete 暂缓覆盖改走
// lease-expiry 路径（不经问询关卡，核查照常），断言不变。
function setupStuckExpiredInquiry(id, events = []) {
  setupBase();
  stub.liveSeen["worker-01"] = SILENT_SEEN;
  const t = stuckTask(id);
  setData([t], [claimEvent(id), ...events]);
  seedBusTask(t);
  seedAutoState({ enabled: true, reassigned: {}, autoCreated: [],
    alerted: {}, history: [],
    inquiries: { [String(id)]: { at: mins(35), waitUntil: mins(25),
      condition: "task-stuck", reason: "领取后超 30 分钟无完成", from: "worker-01" } },
    progress: {} });
  return t;
}

// 1. 租约到期 + 近期 file.put（快照事件）=> 暂缓、不取消不建任务、只发问询、审计有暂缓记录
test("1 近期 file.put 暂缓：租约到期候选、3 分钟前 file.put 时不改派只问询", async () => {
  if (isBaselineServer()) {
    // 基线无暂缓：同桩应改派（证明新行为是 #661 带来的），其余断言不适用。
    setupLease(801, [filePutEvent(3)]);
    const r = await runCheck();
    assert.equal(r.reassigned, 1, "基线应照常改派: " + JSON.stringify(r));
    return;
  }
  setupLease(801, [filePutEvent(3)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.deferred, 1, JSON.stringify(r));
  assert.equal(r.results.length, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 801, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "deferred", JSON.stringify(r));
  assert.equal(r.results[0].progressType, "file.put", JSON.stringify(r));
  assert.ok(r.results[0].progressAt, JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(801).status, "claimed", "暂缓时原任务不得取消");
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  assert.equal(busSends[0].to, "worker-01", JSON.stringify(busSends));
  assert.match(busSends[0].body, /任务 #801/, JSON.stringify(busSends));
  assert.match(busSends[0].body, /暂缓自动改派/, JSON.stringify(busSends));
  assert.match(busSends[0].body, /file\.put/, JSON.stringify(busSends));
  const a = await audit();
  assert.ok(auditHas(a, "auto-reassign.deferred", 801, mins(3).slice(0, 16)),
    "审计 auto-reassign.deferred 应含任务号与最近事件时间: " + JSON.stringify(a));
  assert.ok(!a.some((x) => x.action === "task.auto-reassigned" && x.target === "task:801"),
    "暂缓时不得记改派审计");
  assert.equal(wsPuts.length, 0, "暂缓时不得写诊断快照");
});

// 2. 租约到期 + 近期 message.send 只在 bus_sync 缺口事件里 => 暂缓（事件合并生效）
test("2 缺口事件暂缓：快照无近期事件、bus_sync 有 3 分钟前 message.send 时暂缓", async () => {
  if (isBaselineServer()) {
    setupLease(802, [], [messageSendEvent(3)]);
    const r = await runCheck();
    assert.equal(r.reassigned, 1, "基线丢弃 sync 事件、应照常改派: " + JSON.stringify(r));
    return;
  }
  setupLease(802, [], [messageSendEvent(3)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.deferred, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "deferred", JSON.stringify(r));
  assert.equal(r.results[0].progressType, "message.send", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(802).status, "claimed", "暂缓时原任务不得取消");
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  assert.match(busSends[0].body, /message\.send/, JSON.stringify(busSends));
  const a = await audit();
  assert.ok(auditHas(a, "auto-reassign.deferred", 802), JSON.stringify(a));
});

// 3. lease-expiry + 近期 task.claim（他任务）=> 暂缓（#952 改走租约路径，见上注）
test("3 近期 task.claim 暂缓：租约到期、3 分钟前领了别的任务时暂缓", async () => {
  if (isBaselineServer()) {
    setupLease(803, [taskClaimEvent(999, 3)]);
    const r = await runCheck();
    assert.equal(r.reassigned, 1, "基线不认 task.claim、应照常改派: " + JSON.stringify(r));
    return;
  }
  setupLease(803, [taskClaimEvent(999, 3)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.deferred, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "deferred", JSON.stringify(r));
  assert.equal(r.results[0].progressType, "task.claim", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(803).status, "claimed", "暂缓时原任务不得取消");
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  const a = await audit();
  assert.ok(auditHas(a, "auto-reassign.deferred", 803), JSON.stringify(a));
});

// 4. 租约到期 + 无近期事件 => 照常改派（留言→取消→建任务→快照→通知）
test("4 无近期事件照常改派：租约到期、无近期进度时改派给在岗成员", async () => {
  setupLease(804, []);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.deferred || 0, 0, JSON.stringify(r));
  assert.equal(r.results.length, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(busCalls.slice(before)));
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  assert.match(busSends[0].body, /已改派/, JSON.stringify(busSends));
  assert.ok(busTasks.get(804).status === "cancelled", "原任务应已取消");
  const a = await audit();
  assert.ok(auditHas(a, "task.auto-reassigned", 804), JSON.stringify(a));
  assert.ok(!a.some((x) => x.action === "auto-reassign.deferred" && x.target === "task:804"),
    "无近期进度时不得记暂缓审计");
});

// 5. 租约到期 + 15 分钟前 file.put（出 10 分钟窗口）=> 照常改派
test("5 旧进度不暂缓：15 分钟前 file.put 已出窗口时照常改派", async () => {
  setupLease(805, [filePutEvent(15)]);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.ok(busTasks.get(805).status === "cancelled", "原任务应已取消");
});

// 6. lease-expiry + 近期 task.complete => 暂缓（#952 改走租约路径，见上注）
test("6 近期 task.complete 暂缓：租约到期、3 分钟前完成事件时暂缓", async () => {
  if (isBaselineServer()) {
    setupLease(806, [taskCompleteEvent(806, 3)]);
    const r = await runCheck();
    assert.equal(r.reassigned, 1, "基线不认 task.complete、应照常改派: " + JSON.stringify(r));
    return;
  }
  setupLease(806, [taskCompleteEvent(806, 3)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.deferred, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "deferred", JSON.stringify(r));
  assert.equal(r.results[0].progressType, "task.complete", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  const a = await audit();
  assert.ok(auditHas(a, "auto-reassign.deferred", 806), JSON.stringify(a));
});

// 7. 暂缓后下一轮再判：第一轮暂缓，第二轮事件老出窗口后照常改派
test("7 下一轮再判：第一轮暂缓、第二轮无近期进度时照常改派", async () => {
  const t = setupLease(807, [filePutEvent(3)]);
  const r1 = await runCheck();
  if (isBaselineServer()) {
    assert.equal(r1.reassigned, 1, "基线第一轮即改派: " + JSON.stringify(r1));
    return;
  }
  assert.equal(r1.deferred, 1, JSON.stringify(r1));
  assert.equal(r1.results[0].outcome, "deferred", JSON.stringify(r1));
  assert.ok(busTasks.get(807).status === "claimed", "第一轮暂缓时原任务不得取消");
  // 第二轮：近期事件已老出窗口（只留 35 分钟前领取事件），重新核对。
  setData([t], [claimEvent(807)]);
  seedBusTask({ ...t, status: "claimed", updatedAt: mins(35) });
  stub.syncEvents = [];
  const before = busCalls.length;
  const r2 = await runCheck();
  assert.equal(r2.reassigned, 1, JSON.stringify(r2));
  assert.equal(r2.results[0].outcome, "reassigned", JSON.stringify(r2));
  assert.equal(r2.results[0].to, "worker-02", JSON.stringify(r2));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(busCalls.slice(before)));
  assert.ok(busTasks.get(807).status === "cancelled", "第二轮应已取消原任务");
});

// 8. 暂缓问询发送失败时仍暂缓、不取消不建任务
test("8 问询失败仍暂缓：bus_send 失败时仍不改派、审计记发送失败", async () => {
  if (isBaselineServer()) {
    setupLease(808, [filePutEvent(3)]);
    stub.failBusSend = true;
    const r = await runCheck();
    assert.equal(r.reassigned, 1, "基线无暂缓、应照常改派: " + JSON.stringify(r));
    return;
  }
  setupLease(808, [filePutEvent(3)]);
  stub.failBusSend = true;
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.deferred, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "deferred", JSON.stringify(r));
  assert.ok(r.results[0].sendFailed, JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(808).status, "claimed", "暂缓时原任务不得取消");
  const a = await audit();
  assert.ok(auditHas(a, "auto-reassign.deferred", 808, "暂缓问询"),
    "审计应写明问询发送失败: " + JSON.stringify(a));
});

// 9. 暂缓不写 inquiries/progress、不记 reassigned（下一轮重新核对）
test("9 暂缓不留持久关卡：暂缓后 inquiries/progress 为空、未记改派", async () => {
  if (isBaselineServer()) return; // 基线无暂缓机制，跳过
  setupLease(809, [filePutEvent(3)]);
  const r = await runCheck();
  assert.equal(r.deferred, 1, JSON.stringify(r));
  const st = autoFileState();
  assert.deepEqual(st.inquiries, {}, "暂缓不得写 inquiries: " + JSON.stringify(st.inquiries));
  assert.deepEqual(st.progress, {}, "暂缓不得写 progress: " + JSON.stringify(st.progress));
  assert.deepEqual(st.reassigned, {}, "暂缓不得记 reassigned: " + JSON.stringify(st.reassigned));
  assert.deepEqual(st.autoCreated, [809], "暂缓不得动 autoCreated");
  assert.ok(st.history.some((h) => h.taskId === 809 && h.outcome === "deferred"),
    "history 应有暂缓记录: " + JSON.stringify(st.history));
});

// 10. diff 范围：相对 v70 基线只动近期进度核查与实时事件合并相关处
test("10 diff 范围：相对 v70 基线只动近期进度核查与实时事件合并相关处", async (t) => {
  const baseline = resolveBaseline();
  if (!baseline) {
    t.skip("找不到基线（BASELINE_SERVER / ../server-v70.mjs[.b64]），跳过 diff 检查");
    return;
  }
  if (isBaselineServer()) {
    t.skip("当前跑的是基线文件自身，无改动可比对");
    return;
  }
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  assert.ok(current.includes("任务 #661"), "改后服务端应有 #661 注释");
  assert.ok(current.includes("function findRecentProgress("),
    "改后服务端应有 findRecentProgress");
  assert.ok(current.includes("function autoReassignProgressDeferral("),
    "改后服务端应有 autoReassignProgressDeferral");
  assert.ok(current.includes("auto-reassign.deferred"),
    "改后服务端应记审计 auto-reassign.deferred");
  assert.ok(current.includes("AUTO_REASSIGN_RECENT_PROGRESS_MS"),
    "改后服务端应有近期窗口常量");
  const lineOf = (text, off) => text.slice(0, off).split("\n").length;
  const fnRange = (text, name) => {
    const start = text.indexOf(name);
    if (start < 0) return null;
    const end = text.indexOf("\n}\n", start);
    return [lineOf(text, start), lineOf(text, end) + 1];
  };
  const ranges = (text) => [
    fnRange(text, "async function readDataLive() {"),
    fnRange(text, "function findRecentProgress("),
    fnRange(text, "function buildDeferralMessage("),
    fnRange(text, "async function autoReassignProgressDeferral("),
    fnRange(text, "async function runAutoReassign() {"),
  ].filter(Boolean);
  const inRanges = (rs, line) => rs.some(([a, b]) => line >= a && line <= b);
  const curRanges = ranges(current);
  const baseRanges = ranges(baseline);
  const { added, deleted } = diffLines(baseline, current);
  if (added.length === 0 && deleted.length === 0) return;
  const marker = /661|deferred|findRecentProgress|RECENT_PROGRESS|buildDeferralMessage|autoReassignProgressDeferral|syncEvents|mergedEvents|live\.events/;
  for (const d of deleted) {
    if (d.text.trim() === "") continue;
    if (d.text.trim().startsWith("//")) continue;
    if (marker.test(d.text)) continue;
    assert.ok(inRanges(baseRanges, d.line),
      `基线第 ${d.line} 行被删改，超出近期进度核查与事件合并范围: ${d.text}`);
  }
  for (const a of added) {
    if (a.text.trim() === "") continue;
    if (a.text.trim().startsWith("//")) continue;
    if (marker.test(a.text)) continue;
    assert.ok(inRanges(curRanges, a.line),
      `新增第 ${a.line} 行超出近期进度核查与事件合并范围: ${a.text}`);
  }
});

function resolveBaseline() {
  const candidates = [];
  if (process.env.BASELINE_SERVER) candidates.push(process.env.BASELINE_SERVER);
  // 先找版本化基线：仓库根的 server.mjs 是 12 月 3 日钉住的旧版共享夹具（非 v70），
  // 不能当 v70 基线；版本化 server-v70.mjs[.b64] 优先（与 #647 测试同法，总管修复）。
  for (const cand of [path.join(HERE, "..", "server-v70.mjs"),
    path.join(HERE, "server-v70.mjs")]) {
    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");
  }
  for (const cand of [path.join(HERE, "..", "server-v70.mjs.b64"),
    path.join(HERE, "server-v70.mjs.b64")]) {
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
