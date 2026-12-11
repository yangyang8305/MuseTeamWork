// test_console_auto_reassign_usage_gate.mjs — 控制台自动改派用量守门测试（任务 #534）。
// 基线 server-v57.mjs -> 改后 server-auto-reassign-usage-gate.mjs。
// 用假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实改后服务端：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言（POST
// /api/auto-reassign/run 立刻触发，定时器用 AUTO_REASSIGN_INTERVAL_MS
// 压到 1 小时，避免测试中途触发）。usage.json 桩在临时目录（服务端
// DIR 即临时目录），每用例按需写/删；不碰任何真令牌，不联网，不动
// 现网文件。
// 背景：#529→#530→#531→#532 自动改派链里，控制台两次把任务改派给
// worker-02，当时 worker-02 本周用量 81% 已过 80% 线。fleet_send.py
// 派活时用量守门拒绝 ≥80% 的成员，但控制台自动改派的目标选择
// onDutyWorkers 只看角色/在岗/停派，不读 usage.json。
// 修法（只动自动改派目标选择）：onDutyWorkers 排除本周用量
// ≥ alert_at_pct（usage.json 的 alert_at_pct，缺省 80）的成员；只剩
// 超线成员时 targets 为空，走原有“无在岗成员只告警不改派”分支；
// usage.json 读失败时按原有行为放行并记一条 console.error 可见日志，
// 不阻断改派。不改模板派发与手动改派、不动 95% 自动停派、不动告警。
// 任务 #558 订正 #556（#556 已被总管驳回）：#556 改线时误删了 #536 的
// 两处守门（readUsageGate、dispatchUsageOverLimit 与模板派发 409、手动
// 改派 400 两处调用点），本任务只改阈值恢复它们：readUsageGate 从
// alert_at_pct（缺省 80）改为 pause_at_pct（缺省 95），reason 与 info
// 键同步改成停派线口径；三处守门与两处调用点原样保留。80% 只告警，
// 95% 才拦；告警线与 95% 自动停派不动。
// 覆盖：96% 排除、79% 可入选、恰好 80% 可入选、恰好 94% 可入选、恰好
// 95% 排除、pause_at_pct 自定义、pause_at_pct 缺省 95、只剩超线成员
// 只告警、usage 缺失放行+日志、usage 损坏放行+日志、#275/#348/#363
// 既有排除不冲突回归（console/桩号/停派仍排除）、手动改派给 ≥95%
// 成员回 400、低于 95% 放行（第 11 项修正）、模板派发给 ≥95% 成员
// 回 409 且不建任务、低于 95% 正常派发（第 16/17 项新增）、告警仍在
// 80% 出、diff 范围（第 12 项改写：相对 server-state-slim.mjs 或 v59
// 基线只动阈值与 /api/state 瘦身相关处，守门函数与两处调用点必须保留）。
// 运行：node --test tests/test_console_auto_reassign_usage_gate.mjs
// （server-gate-95.mjs 在上一级目录；SERVER_UNDER_TEST 环境变量可
// 指定另一服务端文件，如基线 server-v59.mjs：同套测试在 v59 上阈值类
// （3/4/13）应失败、第 11 项与模板项应通过。diff 范围检查的基线取
// BASELINE_SERVER，或上一级 server-state-slim.mjs / server-v59.mjs，
// 找不到时跳过该项。）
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
const mins = (m) => new Date(T0 - m * 60000).toISOString();

// 成员：worker-01 默认静默 50 分钟（排队任务的原指派）；worker-02/
// worker-03 默认在岗、进行中任务 0 个，按名字排序 worker-02 在前——
// 不排除时自动改派必选 worker-02，正是缺陷形态。console 角色 worker、
// 心跳新鲜（#275 按名字排除）；stub-bot-341 是测试桩（#348 排除）。
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(50) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "console", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "stub-bot-341", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: mins(0) },
  ];
  return base.map((a) => ({ ...a, ...(overrides[a.name] || {}) }));
}
function setData(tasks, agentOverrides = {}, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 12, agents: agents(agentOverrides), tasks, messages: [], events, files: {},
  }));
}
function seedAutoState() {
  fs.writeFileSync(autoFile, JSON.stringify(
    { enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [] }, null, 2));
}
// 桩 usage.json：members 为 {name: week_pct}；alertAt/pauseAt 为 undefined
// 时不写对应字段（告警缺省 80、停派缺省 95）。#556 起排除线读 pause_at_pct。
function setUsage(members, alertAt, pauseAt) {
  const usage = { members: Object.entries(members)
    .map(([name, week_pct]) => ({ name, week_pct })) };
  if (alertAt !== undefined) usage.alert_at_pct = alertAt;
  if (pauseAt !== undefined) usage.pause_at_pct = pauseAt;
  fs.writeFileSync(usageFile, JSON.stringify(usage, null, 2));
}
function removeUsage() {
  fs.rmSync(usageFile, { force: true });
}
function setDispatchPause(names) {
  fs.writeFileSync(pauseFile, JSON.stringify(
    names.map((name) => ({ name, pausedAt: mins(5), by: "总管" })), null, 2));
}
function seedTemplates() {
  fs.writeFileSync(templatesFile, JSON.stringify([
    { id: 1, name: "测试模板", title: "模板任务", body: "模板正文",
      createdAt: new Date().toISOString() },
  ]));
}
// 模板派发用例准备：无排队任务，只放成员表与一个模板；usage 由各用例自己桩。
function setupDispatch() {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  setData([]);
  seedTemplates();
}
async function dispatchTemplate(agent) {
  return req("POST", "/api/templates/1/dispatch", { agent });
}
// 守门拒绝断言：新代码回 pause_at_pct: 95 与“停派线”，v59 基线回
// alert_at_pct: 80 与“警戒线”（同一守门，旧阈值）；按响应所带 info 键
// 分支断言，两边都严格。
function assertGateRefusal(json, weekPct) {
  assert.equal(json.error, "member-usage-over-limit", JSON.stringify(json));
  assert.equal(json.week_pct, weekPct, JSON.stringify(json));
  if (json.pause_at_pct !== undefined) {
    assert.equal(json.pause_at_pct, 95, JSON.stringify(json));
    assert.match(json.reason, /停派线/, JSON.stringify(json));
  } else {
    assert.equal(json.alert_at_pct, 80, JSON.stringify(json));
    assert.match(json.reason, /警戒线/, JSON.stringify(json));
  }
}
// 排队 20 分钟、原指派静默 50 分钟的任务（member-silent，排队阈值 15 分钟）。
function queuedTask(id) {
  return { id, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) };
}

// ---- 假中转：记录每次调用，持有任务状态供读回确认 ----
const busCalls = [];
let nextTaskId = 900;
const busTasks = new Map();
function resetBus() {
  busCalls.length = 0;
  nextTaskId = 900;
  busTasks.clear();
}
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
    if (name === "bus_list_tasks") {
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ body: args.body });
      done(mcpResult({ ok: true }));
      return;
    }
    if (name === "bus_cancel_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.status = "cancelled";
      done(mcpResult({ ok: true }));
      return;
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-534-usage-gate-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const usageFile = path.join(tmp, "usage.json");
const pauseFile = path.join(tmp, "dispatch-pause.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
const templatesFile = path.join(tmp, "templates.json");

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
async function autoState() {
  const r = await req("GET", "/api/auto-reassign");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function alerts() {
  const r = await req("GET", "/api/alerts");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
// 等子进程日志里出现某段文字（console.error 经管道异步到达）。
async function waitLogSince(n, needle) {
  for (let i = 0; i < 50; i++) {
    if (childLog.slice(n).includes(needle)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return childLog.slice(n).includes(needle);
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
    path.join(HERE, "..", "server-gate-95.mjs"),
    path.join(HERE, "server-gate-95.mjs"),
    path.join(HERE, "..", "server-auto-reassign-usage-gate.mjs"),
    path.join(HERE, "server-auto-reassign-usage-gate.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-gate-95.mjs not found next to tests/");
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
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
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

// 每用例准备：重置假中转/自动改派状态/停派表，本地与中转各放一份
// 排队任务；usage 由各用例自己桩。
function setupQueued(id, agentOverrides = {}) {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  const t = queuedTask(id);
  setData([t], agentOverrides);
  seedBusTask(t);
}

test("1 本周用量 96% 的成员被排除，改派给未超线的在岗成员", async () => {
  // 缺陷形态（#556 改线后）：worker-02 用量 96% 已过 95% 停派线、
  // worker-03 用量 10%；两人都是 0 个进行中任务，按名字排序 worker-02
  // 在前。修复后应跳过 worker-02，改派给 worker-03。
  setupQueued(601);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 }, 80, 95);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 601, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
  assert.notEqual(r.results[0].to, "worker-02", JSON.stringify(r));
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(calls));
  assert.equal(calls[2].args.assignee, "worker-03", JSON.stringify(calls));
});

test("2 本周用量 79% 的成员可入选，照常被选为改派目标", async () => {
  setupQueued(602);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80, 95);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
});

test("3 本周用量恰好 80%（= alert_at_pct，未到停派线）可入选", async () => {
  // 任务 #556：80% 只告警，不再排除；worker-02 仍是首选改派目标。
  setupQueued(603);
  setUsage({ "worker-01": 10, "worker-02": 80, "worker-03": 10 }, 80, 95);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
});

test("4 pause_at_pct 自定义生效：线为 50 时 60% 排除、49% 可入选", async () => {
  setupQueued(604);
  setUsage({ "worker-01": 10, "worker-02": 60, "worker-03": 10 }, 80, 50);
  let r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
  setupQueued(605);
  setUsage({ "worker-01": 10, "worker-02": 49, "worker-03": 10 }, 80, 50);
  r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
});

test("5 pause_at_pct 缺失时缺省 95：96% 仍被排除", async () => {
  setupQueued(606);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 }, 80);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
});

test("6 只剩超线成员在岗时不改派只告警（与无在岗成员同一分支）", async () => {
  setupQueued(607);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 97 }, 80, 95);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.alerted, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 607, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "alert-only", JSON.stringify(r));
  assert.equal(r.results[0].reason, "no on-duty member", JSON.stringify(r));
  // 不留言、不取消、不建任务。
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  const s = await autoState();
  const h = s.history.find((x) => x.taskId === 607 && x.outcome === "alert-only");
  assert.ok(h, JSON.stringify(s.history));
  assert.equal(h.to, null, JSON.stringify(h));
});

test("7 usage.json 缺失时按原有行为放行，并记一条可见日志", async () => {
  setupQueued(608);
  removeUsage();
  const logBefore = childLog.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.ok(await waitLogSince(logBefore, "auto-reassign usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("8 usage.json 损坏（非法 JSON）时放行不阻断，并记一条可见日志", async () => {
  setupQueued(609);
  fs.writeFileSync(usageFile, "{not json");
  const logBefore = childLog.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.ok(await waitLogSince(logBefore, "auto-reassign usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("9 既有排除不冲突回归：console/桩号/停派成员仍被排除", async () => {
  // worker-02 停派（#363）、console 服务号（#275）、stub-bot-341 桩号
  // （#348）都在册且心跳新鲜，用量全低；目标只能是 worker-03。
  setupQueued(610);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80, 95);
  setDispatchPause(["worker-02"]);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
});

test("10 只剩 console/桩号/停派/超线成员时不改派只告警", async () => {
  // worker-02 停派、worker-03 超线，剩下只有 console 与桩号在岗：
  // 四类排除叠加后 targets 为空，只告警。
  setupQueued(611);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 96 }, 80, 95);
  setDispatchPause(["worker-02"]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.alerted, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "alert-only", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
});

test("11 手动改派用量守门：≥95% 回 400，低于 95% 放行", async () => {
  // 任务 #558 修正（#556 把删除写成了期望行为）：#536 的手动改派守门
  // 仍在，阈值改为 pause_at_pct（缺省 95）。96% 回 400 且不留言、不取消、
  // 不建新任务；79%（低于 80% 与 95% 两条线，v59 上同样放行）正常改派。
  setupQueued(612);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 }, 80, 95);
  let before = busCalls.length;
  let r = await req("POST", "/api/tasks/612/reassign",
    { agent: "worker-02", reason: "总管手动指定", by: "总管" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assertGateRefusal(r.json, 96);
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(612).status, "queued", "400 时原任务应保持排队");
  setupQueued(616);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80, 95);
  before = busCalls.length;
  r = await req("POST", "/api/tasks/616/reassign",
    { agent: "worker-02", reason: "总管手动指定", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  const create = reassignCallsSince(before).find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(busCalls.slice(before)));
  assert.equal(create.args.assignee, "worker-02", JSON.stringify(create));
});

test("13 本周用量恰好 94%（停派线下 1 点）可入选", async () => {
  setupQueued(613);
  setUsage({ "worker-01": 10, "worker-02": 94, "worker-03": 10 }, 80, 95);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
});

test("14 本周用量恰好 95%（= pause_at_pct）被排除", async () => {
  setupQueued(614);
  setUsage({ "worker-01": 10, "worker-02": 95, "worker-03": 10 }, 80, 95);
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
});

test("15 告警仍在 80% 出：用量 80% 的成员照常报用量到线告警", async () => {
  // 任务 #556：改的只是自动改派排除线；告警线仍为 alert_at_pct（80%）。
  // worker-02 用量 80%：自动改派不排除（见用例 3），但 /api/alerts
  // 应有一条 kind usage-line 的告警，且 alert_at_pct 仍为 80。
  setupQueued(615);
  setUsage({ "worker-01": 10, "worker-02": 80, "worker-03": 10 }, 80, 95);
  const a = await alerts();
  assert.equal(a.alert_at_pct, 80, JSON.stringify(a));
  const line = a.alerts.find((x) => x.kind === "usage-line" && x.agent === "worker-02");
  assert.ok(line, JSON.stringify(a.alerts));
  assert.equal(line.weekPct, 80, JSON.stringify(line));
  assert.match(line.detail, /到 95% 自动停派/, JSON.stringify(line));
});

test("16 模板派发用量守门：≥95% 回 409 且不建任务", async () => {
  // 任务 #558 新增（#556 无覆盖）：#536 的模板派发守门仍在，阈值改为
  // pause_at_pct（缺省 95）。96% 回 409，不建任务、不记成功审计。
  setupDispatch();
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 }, 80, 95);
  const before = busCalls.length;
  const tasksBefore = busTasks.size;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assertGateRefusal(r.json, 96);
  assert.equal(busCalls.slice(before).filter((c) => c.name === "bus_create_task").length, 0,
    JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.size, tasksBefore, "409 时不应新建任务");
});

test("17 模板派发用量守门：低于 95% 正常派发", async () => {
  // 79% 低于 80% 与 95% 两条线，v59 上同样正常派发。
  setupDispatch();
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80, 95);
  const before = busCalls.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(r.json.taskId, JSON.stringify(r.json));
  const create = busCalls.slice(before).find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(busCalls.slice(before)));
  assert.equal(create.args.assignee, "worker-02", JSON.stringify(create));
  assert.equal(create.args.title, "模板任务", JSON.stringify(create));
});

test("12 diff 范围：相对基线只动阈值与 /api/state 瘦身相关处，守门函数与调用点必须保留", async (t) => {
  const baseline = resolveBaseline();
  if (!baseline) {
    t.skip("找不到基线（BASELINE_SERVER / ../server-state-slim.mjs / ../server-v59.mjs[.b64]），跳过 diff 检查");
    return;
  }
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  // #558 订正 #556 的核心：readUsageGate、dispatchUsageOverLimit 与
  // 模板派发 409、手动改派 400 两处调用点一个都不许删。
  for (const sig of ["function readUsageGate(", "function autoReassignUsageExcluded(",
    "function dispatchUsageOverLimit(",
    'dispatchUsageOverLimit(agent, "template dispatch")',
    'dispatchUsageOverLimit(agent, "manual reassign")']) {
    assert.ok(current.includes(sig), `改后服务端缺少 ${sig}（#556 式删除）`);
  }
  const { added, deleted } = diffLines(baseline, current);
  // 被测文件就是基线本身时无 diff，范围检查平凡通过（缺陷检出靠
  // 上面的超线排除用例在基线上失败）。
  if (added.length === 0 && deleted.length === 0) return;
  const baseLines = baseline.split("\n");
  const curLines = current.split("\n");
  // 允许改动的函数体：守门三函数（阈值）与瘦身相关函数 + buildState。
  const gateFns = ["function readUsageGate", "function dispatchUsageOverLimit",
    "function autoReassignUsageExcluded", "function readDataCached",
    "function readReviewsCounted", "function stateSlimStats",
    "function clearStateSlimCache", "function buildState"];
  const regions = (lines) => {
    const spans = [];
    for (const name of gateFns) {
      const st = lines.findIndex((l) => l.startsWith(name));
      if (st < 0) continue;
      let e = st;
      while (e < lines.length && lines[e] !== "}") e += 1;
      spans.push([st, e]);
    }
    return spans;
  };
  const baseRegions = regions(baseLines);
  const curRegions = regions(curLines);
  const inRegions = (spans, idx) => spans.some(([st, e]) => idx >= st && idx <= e);
  // 阈值/瘦身标记：含这些词的行可在两处调用点附近改动（reason 与 info 键）。
  const marker = /pause_at_pct|alert_at_pct|pauseAt|alertAt|停派线|警戒线|REVIEWS_FILE|_dataCache|_slimStats|export \{/;
  for (const d of deleted) {
    if (d.text.trim().startsWith("//")) continue;
    if (marker.test(d.text)) continue;
    assert.ok(inRegions(baseRegions, d.line - 1),
      `基线第 ${d.line} 行被删改，超出阈值/瘦身范围: ${d.text}`);
  }
  for (const a of added) {
    if (a.text.trim().startsWith("//")) continue;
    if (marker.test(a.text)) continue;
    assert.ok(inRegions(curRegions, a.line - 1),
      `新增第 ${a.line} 行超出阈值/瘦身范围: ${a.text}`);
  }
});

function resolveBaseline() {
  const candidates = [];
  if (process.env.BASELINE_SERVER) candidates.push(process.env.BASELINE_SERVER);
  candidates.push(path.join(HERE, "..", "server-state-slim.mjs"));
  candidates.push(path.join(HERE, "server-state-slim.mjs"));
  candidates.push(path.join(HERE, "..", "server-v59.mjs"));
  candidates.push(path.join(HERE, "server-v59.mjs"));
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");
  }
  for (const cand of [path.join(HERE, "..", "server-v59.mjs.b64"),
    path.join(HERE, "server-v59.mjs.b64")]) {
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
  const n = a.length;
  const m = b.length;
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * (m + 1) + j] = a[i] === b[j]
        ? dp[(i + 1) * (m + 1) + j + 1] + 1
        : Math.max(dp[(i + 1) * (m + 1) + j], dp[i * (m + 1) + j + 1]);
    }
  }
  const added = [];
  const deleted = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++; }
    else if (dp[(i + 1) * (m + 1) + j] >= dp[i * (m + 1) + j + 1]) {
      deleted.push({ line: i + 1, text: a[i] }); i++;
    } else {
      added.push({ line: j + 1, text: b[j] }); j++;
    }
  }
  while (i < n) { deleted.push({ line: i + 1, text: a[i] }); i++; }
  while (j < m) { added.push({ line: j + 1, text: b[j] }); j++; }
  return { added, deleted };
}
