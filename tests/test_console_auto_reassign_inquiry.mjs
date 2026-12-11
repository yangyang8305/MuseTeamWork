// test_console_auto_reassign_inquiry.mjs — 控制台自动改派前进度问询测试（任务 #599）。
// 基线 server-v64.mjs -> 改后 server-auto-reassign-inquiry.mjs。
// 用假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实改后服务端：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言（POST
// /api/auto-reassign/run 立刻触发，定时器用 AUTO_REASSIGN_INTERVAL_MS
// 压到 1 小时，避免测试中途触发）。不碰任何真令牌，不联网，不动
// 现网文件。
// 背景：任务到 stuck 阈值（领取后 30 分钟无完成）时，旧行为直接走
// 留言→取消→建任务改派，成员可能只是在写长任务、还没来得及完成。
// 修法（只动 task-stuck 候选）：先经 bus_send 给被指派成员发一条进度
// 问询消息（不是任务），再等 10 分钟；问询后成员回了进度（问询发出后、
// 成员名下的 message.send 或 file.put 中转事件）就不改派、只把 stuck
// 阈值顺延（从最近一次进度起再算 30 分钟）；10 分钟内仍无任何动静才
// 改派；问询发出、等到回复、等满无回应、问询发送失败都记进审计
// auto-reassign.inquiry；问询失败不阻塞改派（直接走原改派流程）。
// member-silent 排队任务、SOUL 专属任务、租约到期路径与用量守门、
// 停派/桩号排除、同一 lineage 只改派一次等现有行为一律不动。
// 覆盖：1 问询发出且不改派、2 等待中不改派且不重复问询、
// 3 回进度（message.send）不改派且阈值顺延、4 回进度（file.put）不改派、
// 5 等满 10 分钟无回应改派、6 问询发送失败不阻塞改派、7 SOUL 跳过不问询、
// 8 用量守门不回归（超线成员仍排除）、9 member-silent 排队任务不问询直接改派、
// 10 diff 范围（相对 server-v64.mjs 基线只动问询相关处）。
// 运行：node --test tests/test_console_auto_reassign_inquiry.mjs
// （server-auto-reassign-inquiry.mjs 在上一级目录；SERVER_UNDER_TEST
// 环境变量可指定另一服务端文件，如基线 server-v64.mjs：同套测试在
// v64 上用例 1/2/3/4/5/6 应失败、用例 7/8/9 应通过。diff 范围检查的
// 基线取 BASELINE_SERVER，或上一级 server-v64.mjs[.b64]，找不到时跳过该项。）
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

// 成员：worker-01 为 stuck 任务的持有人；worker-02/worker-03 默认在岗、
// 进行中任务 0 个，按名字排序 worker-02 在前——不排除时自动改派必选
// worker-02。console 角色 worker、心跳新鲜（#275 按名字排除）；
// stub-bot-341 是测试桩（#348 排除）。
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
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
function seedAutoState(state) {
  fs.writeFileSync(autoFile, JSON.stringify(state || {
    enabled: true, reassigned: {}, autoCreated: [], alerted: [], history: [],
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
// 领取 35 分钟无完成的任务（task-stuck，阈值 30 分钟）：领取事件 35 分钟前。
function stuckTask(id, overrides = {}) {
  return { id, title: "卡住任务", body: "卡住正文", assignee: "worker-01",
    claimedBy: "worker-01", status: "claimed",
    createdAt: mins(60), updatedAt: mins(35), ...overrides };
}
function claimEvent(id, atMinsAgo = 35) {
  return { seq: 1, at: mins(atMinsAgo), actor: "worker-01",
    type: "task.claim", summary: `task #${id} claimed by worker-01` };
}
// 排队 20 分钟、原指派静默 50 分钟的任务（member-silent，排队阈值 15 分钟）。
function queuedTask(id) {
  return { id, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) };
}

// ---- 假中转：记录每次调用，持有任务状态供读回确认；bus_send 可注入失败 ----
const busCalls = [];
const busSends = [];
let failBusSend = false;
let nextTaskId = 900;
const busTasks = new Map();
function resetBus() {
  busCalls.length = 0;
  busSends.length = 0;
  failBusSend = false;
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
    if (name === "bus_send") {
      busSends.push({ ...args });
      if (failBusSend) {
        done({ content: [{ type: "text", text: "Error: bus_send failed (test)" }],
          isError: true });
        return;
      }
      done(mcpResult({ ok: true }));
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-599-inquiry-"));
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
    path.join(HERE, "..", "server-auto-reassign-inquiry.mjs"),
    path.join(HERE, "server-auto-reassign-inquiry.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-auto-reassign-inquiry.mjs not found next to tests/");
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

// 每用例准备：重置假中转/自动改派状态/停派表/用量（全员低用量），
// 本地与中转各放一份领取 35 分钟无完成的任务。
function setupStuck(id, overrides = {}) {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80, 95);
  const t = stuckTask(id, overrides);
  setData([t], {}, [claimEvent(id)]);
  seedBusTask(t);
  return t;
}

test("1 stuck 任务先发进度问询，不改派", async () => {
  setupStuck(701);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.results.length, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 701, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "inquiry-sent", JSON.stringify(r));
  // 只发问询，不留言、不取消、不建任务。
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  assert.equal(busSends[0].to, "worker-01", JSON.stringify(busSends));
  assert.match(busSends[0].body, /任务 #701/, JSON.stringify(busSends));
  assert.match(busSends[0].body, /10 分钟/, JSON.stringify(busSends));
  // 问询记进持久状态与审计。
  const st = autoFileState();
  assert.ok(st.inquiries && st.inquiries["701"], JSON.stringify(st.inquiries));
  assert.ok(auditHas(await audit(), "auto-reassign.inquiry", 701, "问询"),
    JSON.stringify(await audit()));
});

test("2 等待期内再跑不改派，也不重复发问询", async () => {
  setupStuck(702);
  await runCheck();
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.results.length, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "inquiry-waiting", JSON.stringify(r));
  assert.equal(busSends.length, 1, "等待期内不应重复发问询");
  assert.deepEqual(reassignCallsSince(0)
    .filter((c) => REASSIGN_TOOLS.has(c.name)), [], JSON.stringify(busCalls));
});

test("3 问询后成员回消息进度，不改派且阈值顺延", async () => {
  const t = setupStuck(703);
  await runCheck();
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  // 成员在问询后发了一条消息（message.send 事件，问询发出之后）。
  setData([t], {}, [claimEvent(703),
    { seq: 2, at: new Date(Date.now() + 2000).toISOString(), actor: "worker-01",
      type: "message.send", summary: "worker-01 -> chovy (#1)" }]);
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "inquiry-answered", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(0), [], JSON.stringify(busCalls));
  // 问询记录清除、进度记下；审计有“回了进度”记录。
  const st = autoFileState();
  assert.ok(!st.inquiries || !st.inquiries["703"], JSON.stringify(st.inquiries));
  assert.ok(st.progress && st.progress["703"], JSON.stringify(st.progress));
  assert.ok(auditHas(await audit(), "auto-reassign.inquiry", 703, "回了进度"),
    JSON.stringify(await audit()));
  // 再跑一次：阈值已顺延（从进度起算未满 30 分钟），任务不再是 stuck，
  // 不出结果、也不再问询。
  const r2 = await runCheck();
  assert.equal(r2.results.length, 0, JSON.stringify(r2));
  assert.equal(busSends.length, 1, "阈值顺延后不应再发问询");
});

test("4 问询后成员写文件进度，同样不改派", async () => {
  const t = setupStuck(704);
  await runCheck();
  setData([t], {}, [claimEvent(704),
    { seq: 2, at: new Date(Date.now() + 2000).toISOString(), actor: "worker-01",
      type: "file.put", summary: "worker-01 wrote progress.md (100 chars)" }]);
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "inquiry-answered", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(0), [], JSON.stringify(busCalls));
  assert.ok(autoFileState().progress["704"], JSON.stringify(autoFileState().progress));
});

test("5 等满 10 分钟无回应才改派", async () => {
  // 直接种一条已过等待期的问询记录（11 分钟前发出，等到 1 分钟前）。
  setupStuck(705);
  seedAutoState({
    enabled: true, reassigned: {}, autoCreated: [], alerted: [], history: [],
    inquiries: { 705: { at: mins(11), waitUntil: mins(1),
      condition: "task-stuck", reason: "领取后超 30 分钟无完成", from: "worker-01" } },
    progress: {},
  });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 705, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(busCalls.slice(before)));
  // 本轮没有新问询；改派成功后 #443 通知原成员停手发一条 bus_send（不是问询）。
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  assert.match(busSends[0].body, /已改派/, JSON.stringify(busSends));
  assert.doesNotMatch(busSends[0].body, /进度问询/, JSON.stringify(busSends));
  assert.ok(auditHas(await audit(), "auto-reassign.inquiry", 705, "无任何动静"),
    JSON.stringify(await audit()));
});

test("6 问询发送失败不阻塞改派", async () => {
  setupStuck(706);
  failBusSend = true;
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(busCalls.slice(before)));
  // 问询尝试过一次；改派成功后 #443 通知原成员也尝试一次（同样失败但不阻断）。
  assert.equal(busSends.length, 2, JSON.stringify(busSends));
  assert.match(busSends[0].body, /进度问询/, JSON.stringify(busSends));
  assert.match(busSends[1].body, /已改派/, JSON.stringify(busSends));
  assert.ok(auditHas(await audit(), "auto-reassign.inquiry", 706, "不阻塞改派"),
    JSON.stringify(await audit()));
});

test("7 SOUL 专属任务跳过：只告警，不问询不改派", async () => {
  setupStuck(707, { title: "SOUL 更新：worker-01" });
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "alert-only", JSON.stringify(r));
  assert.equal(r.results[0].soulSkipped, true, JSON.stringify(r));
  assert.equal(busSends.length, 0, "SOUL 任务不应发问询");
  assert.deepEqual(reassignCallsSince(0), [], JSON.stringify(busCalls));
});

test("8 用量守门不回归：超线成员仍排除，改派给未超线者", async () => {
  // 问询已过等待期（同用例 5 的种法），worker-02 用量 96% 已过 95% 停派线：
  // 改派目标应跳过 worker-02 选 worker-03。
  setupStuck(708);
  setUsage({ "worker-01": 10, "worker-02": 96, "worker-03": 10 }, 80, 95);
  seedAutoState({
    enabled: true, reassigned: {}, autoCreated: [], alerted: [], history: [],
    inquiries: { 708: { at: mins(11), waitUntil: mins(1),
      condition: "task-stuck", reason: "领取后超 30 分钟无完成", from: "worker-01" } },
    progress: {},
  });
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
  assert.notEqual(r.results[0].to, "worker-02", JSON.stringify(r));
});

test("9 member-silent 排队任务不问询，直接走原改派流程", async () => {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80, 95);
  const t = queuedTask(709);
  // 原指派 worker-01 静默 50 分钟，排队任务走 member-silent 条件。
  setData([t], { "worker-01": { lastSeenAt: mins(50) } });
  seedBusTask(t);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  // 改派成功后 #443 通知原成员停手发一条 bus_send（不是问询）。
  assert.equal(busSends.length, 1, JSON.stringify(busSends));
  assert.match(busSends[0].body, /已改派/, JSON.stringify(busSends));
  assert.doesNotMatch(busSends[0].body, /进度问询/, JSON.stringify(busSends));
  assert.deepEqual(reassignCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(busCalls.slice(before)));
});

test("10 diff 范围：相对 v64 基线只动问询相关处", async (t) => {
  const baseline = resolveBaseline();
  if (!baseline) {
    t.skip("找不到基线（BASELINE_SERVER / ../server-v64.mjs[.b64]），跳过 diff 检查");
    return;
  }
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  for (const sig of ["function buildInquiryMessage(", "function findAutoReassignProgress(",
    "function autoReassignInquiryGate(", "AUTO_REASSIGN_INQUIRY_WAIT_MS",
    "auto-reassign.inquiry"]) {
    assert.ok(current.includes(sig), `改后服务端缺少 ${sig}`);
  }
  const { added, deleted } = diffLines(baseline, current);
  if (added.length === 0 && deleted.length === 0) return;
  const baseLines = baseline.split("\n");
  const curLines = current.split("\n");
  const fns = ["function buildInquiryMessage", "function findAutoReassignProgress",
    "function autoReassignInquiryGate", "function readAutoReassign",
    "function runAutoReassign"];
  const regions = (lines) => {
    const spans = [];
    for (const name of fns) {
      const st = lines.findIndex((l) => l.includes(name));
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
  const marker = /inquiry|问询|进度|progress|599/i;
  for (const d of deleted) {
    if (d.text.trim() === "") continue;
    if (d.text.trim().startsWith("//")) continue;
    if (marker.test(d.text)) continue;
    assert.ok(inRegions(baseRegions, d.line - 1),
      `基线第 ${d.line} 行被删改，超出问询范围: ${d.text}`);
  }
  for (const a of added) {
    if (a.text.trim() === "") continue;
    if (a.text.trim().startsWith("//")) continue;
    if (marker.test(a.text)) continue;
    assert.ok(inRegions(curRegions, a.line - 1),
      `新增第 ${a.line} 行超出问询范围: ${a.text}`);
  }
});

function resolveBaseline() {
  const candidates = [];
  if (process.env.BASELINE_SERVER) candidates.push(process.env.BASELINE_SERVER);
  candidates.push(path.join(HERE, "..", "server-v64.mjs"));
  candidates.push(path.join(HERE, "server-v64.mjs"));
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");
  }
  for (const cand of [path.join(HERE, "..", "server-v64.mjs.b64"),
    path.join(HERE, "server-v64.mjs.b64")]) {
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
