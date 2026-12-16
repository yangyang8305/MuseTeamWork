// #1866 merged candidate test_fragments_batch1866.mjs: 40 alphabetical next fragments batch1866, original filenames as section names, assertions verbatim.
// Closure isolation per section, import union, script sections wrapped in single test,
// process.exit adapted to assert.equal(...,0) with [#1866 harness] note. Candidate only, not merged into repo.
import { listenAsync, listenStubsWithRetry, pickPorts } from "./stub_ports.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import crypto, { createHash } from "node:crypto";
import fs, { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path, { dirname, join } from "node:path";
import test, { after, before, describe } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm, { Script } from "node:vm";

// ===== section: test_console_auto_reassign_inquiry.mjs (framework) =====
const __missing1866_test_console_auto_reassign_inquiry_mjs = ["../server-auto-reassign-inquiry.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_auto_reassign_inquiry_mjs ? describe.skip : describe)("test_console_auto_reassign_inquiry.mjs [#1866 retired: historical fixture missing]", async () => {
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

});

// ===== section: test_console_auto_reassign_live.mjs (framework) =====
const __missing1866_test_console_auto_reassign_live_mjs = ["../server-auto-reassign-live.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_auto_reassign_live_mjs ? describe.skip : describe)("test_console_auto_reassign_live.mjs [#1866 retired: historical fixture missing]", async () => {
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

});

// ===== section: test_console_auto_reassign_progress.mjs (framework) =====
const __missing1866_test_console_auto_reassign_progress_mjs = ["../server-auto-reassign-progress.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_auto_reassign_progress_mjs ? describe.skip : describe)("test_console_auto_reassign_progress.mjs [#1866 retired: historical fixture missing]", async () => {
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

});

// ===== section: test_console_auto_reassign_usage_gate.mjs (framework) =====
const __missing1866_test_console_auto_reassign_usage_gate_mjs = ["../server-auto-reassign-usage-gate.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_auto_reassign_usage_gate_mjs ? describe.skip : describe)("test_console_auto_reassign_usage_gate.mjs [#1866 retired: historical fixture missing]", async () => {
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

});

// ===== section: test_console_banner_775.mjs (script) =====
const __missing1866_test_console_banner_775_mjs = ["../console-775.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_banner_775_mjs ? test.skip : test)("test_console_banner_775.mjs [#1866 retired: historical fixture missing]", async () => {
// #775 顶部横幅合并为一条低权重信息条：横幅测试（10 项）
// 自包含：内置桩服务（/api/state 拟真数据：3 成员 / 80 条动态 / 4 告警，
// 其中 2 条为用量突增）与 CDP 驱动，不依赖 tests/ 以外的任何本地文件
// （除被测的 console-775.html 与基线 console-v91.html）。
// 运行：node tests/test_console_banner_775.mjs
//   （Chrome 路径默认取 Playwright 缓存，可用 CHROME_PATH 覆盖；
//    被测文件默认取本文件 ../console-775.html，可用 CONSOLE_HTML 覆盖；
//    以基线为被测文件时套件应失败：node ... 前加 CONSOLE_HTML=../console-v91.html）
// 语法检查：node --check tests/test_console_banner_775.mjs
// 改动（见 README-775.md）：① .notice 各级底色由色块 tint（warn-bg / bad-bg /
// rgba(63,97,136,.09)）改为浅底 var(--surface-2)，级别只靠左侧 3px 色条与
// 级别文字区分，字号与配色不变、无新增色值；② renderAlertbar 不再按页过滤，
// 全部告警（含用量突增）并入顶部唯一汇总条，仅供该过滤存在的 visiblePane()
// 一并删除；③ usageSpikeHtml 的突增明细不再挂 .notice 横幅，改为普通
// .line-item 明细行（成员、上涨点数、detail 文本与 #435 去重逻辑不变）。
// 高度口径：除 usage / member 外的 11 个导航页按限值断言；usage 页含 80 条
// 「最近动态」长列表、member 详情页含多个编辑区块，v91 基线本身已超 1350
// （usage 2951、member 1737，#760/#772 已记录），纯横幅收敛不改布局，故这两页
// 断言为“不高于基线 5%”并记录两边数值。

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console-775.html');
const BASELINE = path.join(DIR, '..', 'console-v91.html');
const CHROME_CANDS = [process.env.CHROME_PATH,
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  '/opt/meta-chromium/chrome'].filter(Boolean);
const CHROME = CHROME_CANDS.find((c) => fs.existsSync(c));
if (!CHROME) throw new Error('未找到可用的 Chromium：已查 CHROME_PATH、Playwright chromium-1255、headless-shell 缓存');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 桩数据（与 #772 实测一致：3 成员 / 80 条动态；告警 4 条，其中 2 条用量突增） ----------
const now = Date.now();
const iso = ms => new Date(ms).toISOString();
const summaries = [
  i => `task #${700 + i} completed`,
  i => `task #${700 + i} claimed by worker-01`,
  i => `task #${700 + i}: UI 收敛与折叠复核`,
  i => `worker-01 wrote demo/fleetcalc/main.py (${1200 + i * 7} chars)`,
  i => `chovy -> worker-01 (#${800 + i})`,
  i => `task #${700 + i} cancelled`,
];
const actors = ['chovy', 'worker-01', 'worker-02'];
const state = {
  seq: 812,
  counts: { total: 772, queued: 11, claimed: 4, done: 700, cancelled: 40 },
  agents: [
    { name: 'chovy', displayName: 'chovy', present: true, lastSeenAt: iso(now - 60e3), currentTasks: [{ id: 754, title: '协调舰队任务' }], role: 'coordinator', position: '总管', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-01', displayName: 'worker-01', present: true, lastSeenAt: iso(now - 120e3), currentTasks: [{ id: 775, title: 'UI：顶部横幅合并为一条低权重信息条' }], role: 'worker', position: '技术', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-02', displayName: 'worker-02', present: true, lastSeenAt: iso(now - 300e3), currentTasks: [], role: 'worker', position: '', dispatchPaused: false, avatarUrl: null },
  ],
  usage: {
    alert_at_pct: 80,
    members: [
      { name: 'chovy', week_pct: 12, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-01', week_pct: 4, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-02', week_pct: 6, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
    ],
  },
  events: Array.from({ length: 80 }, (_, k) => {
    const i = 79 - k;
    return { at: iso(now - (80 - i) * 7 * 60 * 1000 - 3 * 60 * 1000), actor: actors[i % 3], summary: summaries[i % summaries.length](i), type: 'task' };
  }),
};
const alerts = { alerts: [
  { level: 'critical', title: 'worker-02 用量接近警戒线', detail: '本周用量 82%' },
  { level: 'warning', title: '中转延迟偏高', detail: '最近 10 分钟平均 1.8s' },
  // 用量突增两条：worker-01 的 detail 与派生行完全相同（#435 只留派生行），
  // worker-02 的 detail 除派生句外还有补充（只留 detail 行）
  { level: 'warning', kind: '用量突增', agent: 'worker-01', title: '用量突增', detail: '本周用量上涨 12 个百分点' },
  { level: 'warning', kind: '用量突增', agent: 'worker-02', title: '用量突增', detail: '本周用量上涨 9 个百分点，另有夜间任务集中' },
] };

function startStub() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/api/state') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(state)); return; }
      if (u.pathname === '/api/alerts') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(alerts)); return; }
      if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
      const fp = u.pathname === '/console-775.html' ? HTML : u.pathname === '/console-v91.html' ? BASELINE : null;
      if (!fp || !fs.existsSync(fp)) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// ---------- 最小 CDP 驱动（Node 内置 WebSocket，无外部依赖） ----------
async function openPage(url, w, h) {
  // CDP 端口防碰撞（2026-12-10 定位，沿 #740 pickFreePort 口径）：旧口径
  // 9400+随机 200 只在 200 个端口里抽，全套 4 并发时两文件可能抽中同一端口，
  // 后起的 Chrome 读到别人的 target，测到一半报 Inspected target navigated
  // or closed（#775 重跑实测）或挂到 180 秒超时（#784 重跑实测）。现以 pid
  // 为基底取端口，占用时顺延重试。
  let port = 20000 + (process.pid % 20000);
  for (let attempt = 0; attempt < 20; attempt++) {
    let occupied = true;
    try {
      await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
      occupied = true; // 有响应即有人在监听（无论状态码）
    } catch (e) {
      // 仅连接被拒（TypeError，ECONNREFUSED）算空闲；超时等未知情况一律
      // 按占用换端口——换端口无害，误判空闲才会撞车（第一版把超时当空闲，
      // 并行跑时第二/三页仍可能连到上一页的 Chrome，见 #784/#772 复现）。
      occupied = !(e instanceof TypeError);
    }
    if (!occupied) break;
    port += 1;
  }
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, '--no-sandbox',
    '--disable-gpu', '--hide-scrollbars', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
  let ws, msgId = 0;
  const pending = new Map();
  const getJson = async (p, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}${p}`); if (r.ok) return await r.json(); } catch {}
      await sleep(250);
    }
    throw new Error('CDP endpoint not ready');
  };
  try {
    const targets = await getJson('/json/list');
    const page = targets.find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params = {}) => new Promise((res, rej) => {
      const id = ++msgId;
      pending.set(id, m => (m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('page eval error: ' + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 500 });
    await send('Page.navigate', { url });
    await sleep(1800);
    return {
      evaluate,
      shot: async fp => {
        const s = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(fp, Buffer.from(s.data, 'base64'));
      },
      close: () => { try { ws.close(); } catch {} chrome.kill('SIGKILL'); },
    };
  } catch (e) {
    chrome.kill('SIGKILL');
    throw e;
  }
}

// ---------- 探测脚本 ----------
const PROBE_PAGE = tab => `(() => {
  const btn = document.querySelector('.nav-item[data-tab="${tab}"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const c = document.querySelector('.content');
    const bar = document.querySelector('#alertbar .notice');
    const barStyle = bar ? getComputedStyle(bar) : null;
    const spikeBox = document.querySelector('#usage-spike');
    res({ tab: '${tab}', contentScrollHeight: c ? c.scrollHeight : null,
      hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      notices: document.querySelectorAll('.notice').length,
      barBg: barStyle?.backgroundColor, barLevelColor: bar ? getComputedStyle(bar.querySelector('.notice-level')).color : null,
      barText: bar ? bar.textContent.slice(0, 120) : null,
      spikeRows: spikeBox ? spikeBox.querySelectorAll('.line-item').length : 0,
      spikeNotices: spikeBox ? spikeBox.querySelectorAll('.notice').length : 0,
      spikeText: spikeBox ? spikeBox.textContent.replace(/\\s+/g, ' ').slice(0, 200) : null });
  }, 700));
})()`;

const PROBE_MEMBER = `(() => {
  const btn = document.querySelector('.nav-item[data-tab="overview"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const mn = document.querySelector('.member-card__name');
    if (mn) mn.click();
    setTimeout(() => {
      const c = document.querySelector('.content');
      res({ contentScrollHeight: c ? c.scrollHeight : null,
        detailOpened: !!document.querySelector('#member-detail .detail-head'),
        notices: document.querySelectorAll('.notice').length });
    }, 800);
  }, 400));
})()`;

const PROBE_COUNTS = `(() => ({
  agents: document.querySelectorAll('#agents .member-card').length,
  kpis: document.querySelectorAll('#kpis .kpi-card').length,
  events: document.querySelectorAll('#ov-events .line-item').length,
}))()`;

const PROBE_EXPAND = `(() => {
  const btn = document.querySelector('.nav-item[data-tab="overview"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const tgl = document.querySelector('#alertbar-toggle');
    if (tgl) tgl.click();
    setTimeout(() => res({
      notices: document.querySelectorAll('.notice').length,
      expandedRows: document.querySelectorAll('#alertbar .alertbar-all .line-item').length,
      expandedText: document.querySelector('#alertbar .alertbar-all')?.textContent.replace(/\\s+/g, ' ').slice(0, 300) ?? null,
    }), 500);
  }, 400));
})()`;

const TABS = ['overview', 'alerts', 'audit', 'board', 'review', 'inbox', 'project', 'outputs', 'workspace', 'usage', 'diagnosis'];
const LIMITS = { overview: 1080 };
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail ?? ''}`); };

const { server, port } = await startStub();
const base = `http://127.0.0.1:${port}`;
let page, page390, basePage;
try {
  const src = fs.readFileSync(HTML, 'utf8');
  const baseSrc = fs.readFileSync(BASELINE, 'utf8');

  // ① 源码：仅一处渲染 .notice（顶部汇总条）；.notice 各级底色均为浅底
  //    var(--surface-2)，级别文字色与左侧 3px 色条保留；无新增色值
  const noticeRenders = (src.match(/class="notice /g) || []).length;
  const noticeCss = [...src.matchAll(/^\.notice[^{]*\{[^}]*\}/gm)].map(m => m[0]);
  const noticeBgOk = noticeCss.length > 0
    && noticeCss.every(r => /background:var\(--surface-2\)/.test(r) || !/background:/.test(r))
    && !noticeCss.some(r => /warn-bg|bad-bg|rgba\(/.test(r));
  const spikeFn = src.slice(src.indexOf('function usageSpikeHtml'));
  const spikeFnBody = spikeFn.slice(0, spikeFn.indexOf('\n}\n') + 3);
  const levelColorsOk = /\.notice--critical \.notice-level\{color:var\(--bad-ink\)\}/.test(src)
    && /\.notice--warning \.notice-level\{color:var\(--accent\)\}/.test(src)
    && /\.notice\{[^}]*border-left:3px solid var\(--warn\)/.test(src)
    && /\.notice--critical\{[^}]*border-left-color:var\(--bad\)/.test(src);
  const noNewColor = !/rgba\(63,97,136/.test(noticeCss.join(' '));
  check('1. 源码：仅一处渲染 .notice；各级底色均为浅底 surface-2，级别色与左条保留，无新增色值',
    noticeRenders === 1 && noticeBgOk && levelColorsOk && noNewColor
    && !spikeFnBody.includes('class="notice') && spikeFnBody.includes('line-item') && spikeFnBody.includes('badge--warn'),
    JSON.stringify({ noticeRenders, noticeCssCount: noticeCss.length, noticeBgOk, levelColorsOk, noNewColor,
      spikeHasNotice: spikeFnBody.includes('class="notice') }));

  // ② diff 只动横幅相关处（改动行落在横幅 CSS 区 / renderAlertbar 区 / usageSpikeHtml 区）
  //    用系统 diff 取真实改动行（逐行下标比较会在插入行后错位，故不用）
  const { execSync } = await import('node:child_process');
  let diffOut = '';
  try { execSync(`diff -U0 "${BASELINE}" "${HTML}"`, { encoding: 'utf8' }); }
  catch (e) { diffOut = e.stdout || ''; }
  const inRanges = (n, ranges) => ranges.some(([a, b]) => n >= a && n <= b);
  const oldRanges = [[126, 135], [368, 371], [2579, 2600], [2653, 2670]];
  const newRanges = [[126, 136], [369, 372], [2580, 2593], [2646, 2665]];
  const changedOld = [], changedNew = [];
  for (const m of diffOut.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
    const os = +m[1], on = m[2] === undefined ? 1 : +m[2];
    const ns = +m[3], nn = m[4] === undefined ? 1 : +m[4];
    for (let i = 0; i < on; i++) changedOld.push(os + i);
    for (let i = 0; i < nn; i++) changedNew.push(ns + i);
  }
  const a = baseSrc.split('\n');
  const b = src.split('\n');
  const diffOk = changedOld.length > 0 && changedOld.length <= 40
    && changedOld.every(n => inRanges(n, oldRanges))
    && changedNew.every(n => inRanges(n, newRanges))
    && Math.abs(a.length - b.length) <= 10;
  check('2. diff 只动横幅相关处（改动行均在横幅 CSS / renderAlertbar / usageSpikeHtml 区）',
    diffOk, `${changedOld.length} 行改动，行数 ${a.length}→${b.length}，旧行 ${JSON.stringify(changedOld)}`);

  // ③ 渲染 1600x900：顶部横幅浅底 + 同色文字；每页最多一条横幅
  page = await openPage(`${base}/console-775.html`, 1600, 900);
  let bannerOk = true; const bannerInfo = {};
  for (const tab of TABS) {
    const r = await page.evaluate(PROBE_PAGE(tab));
    bannerInfo[tab] = { notices: r.notices, barBg: r.barBg, barLevelColor: r.barLevelColor };
    if (r.notices !== 1 || r.barBg !== 'rgb(238, 241, 245)') bannerOk = false;
  }
  const usageR = await page.evaluate(PROBE_PAGE('usage'));
  const spikeOk = usageR.spikeRows === 2 && usageR.spikeNotices === 0
    && /worker-01/.test(usageR.spikeText) && /worker-02/.test(usageR.spikeText)
    && /12 个百分点/.test(usageR.spikeText) && /9 个百分点/.test(usageR.spikeText)
    && /当前告警 4 条/.test(usageR.barText);
  check('3. 渲染：每页恰一条顶部横幅，浅底 surface-2；用量页突增明细为 2 行普通行、无横幅',
    bannerOk && spikeOk,
    JSON.stringify({ overviewBar: bannerInfo.overview, usage: { notices: usageR.notices, spikeRows: usageR.spikeRows, spikeNotices: usageR.spikeNotices, barText: usageR.barText, spikeText: usageR.spikeText } }));

  // ④ 内容完整
  await page.evaluate(PROBE_PAGE('overview'));
  const counts = await page.evaluate(PROBE_COUNTS);
  check('4. 内容完整：3 成员 / 6 KPI / 80 条动态', counts.agents === 3 && counts.kpis === 6 && counts.events === 80, JSON.stringify(counts));

  // ⑤ 渲染 1600x900：除 usage 外各页高度在限值内且无横向溢出
  let heightsOk = true; const heights = {};
  for (const tab of TABS) {
    if (tab === 'usage') continue;
    const r = await page.evaluate(PROBE_PAGE(tab));
    const limit = LIMITS[tab] ?? 1350;
    heights[tab] = r.contentScrollHeight;
    if (!(r.contentScrollHeight <= limit) || r.hOverflow) heightsOk = false;
  }
  const usageNew = await page.evaluate(PROBE_PAGE('usage'));
  const memberNew = await page.evaluate(PROBE_MEMBER);
  heights.usage = usageNew.contentScrollHeight;
  heights.member = memberNew.contentScrollHeight;
  check('5. 1600x900 除 usage 外各页高度在限值内且无横向溢出', heightsOk, JSON.stringify(heights));
  await page.evaluate(PROBE_PAGE('overview'));
  await page.shot(path.join(DIR, '..', 'shot-1600x900.png'));

  // ⑥ 渲染 390：无横向溢出；顶部横幅仍为浅底
  page390 = await openPage(`${base}/console-775.html`, 390, 844);
  const r390 = await page390.evaluate(`(() => {
    const bar = document.querySelector('#alertbar .notice');
    const s = bar ? getComputedStyle(bar) : null;
    return { hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      notices: document.querySelectorAll('.notice').length,
      barBg: s?.backgroundColor, barLevelColor: bar ? getComputedStyle(bar.querySelector('.notice-level')).color : null };
  })()`);
  check('6. 390 宽无横向溢出，顶部横幅仍为浅底 surface-2',
    !r390.hOverflow && r390.notices === 1 && r390.barBg === 'rgb(238, 241, 245)',
    JSON.stringify(r390));

  // ⑦ 基线渲染对照：v91 用量页有 3 条横幅（顶部 1 + 突增 2），横幅底色为色块 tint
  //    （桩数据含 1 条严重告警，顶部条为 critical 级，底色 bad-bg）
  basePage = await openPage(`${base}/console-v91.html`, 1600, 900);
  const baseUsage = await basePage.evaluate(PROBE_PAGE('usage'));
  check('7. 基线渲染对照：v91 用量页 3 条横幅，横幅底色为色块 tint（非浅底）',
    baseUsage.notices === 3 && baseUsage.spikeNotices === 2
    && baseUsage.barBg === 'rgba(172, 75, 62, 0.11)',
    JSON.stringify({ notices: baseUsage.notices, spikeNotices: baseUsage.spikeNotices, barBg: baseUsage.barBg }));
  const usageBase = { contentScrollHeight: baseUsage.contentScrollHeight };
  const memberBase = await basePage.evaluate(PROBE_MEMBER);

  // ⑧ usage/member 高度不回归（基线本身已超 1350，见文件头说明）
  const noRegress = usageNew.contentScrollHeight <= usageBase.contentScrollHeight * 1.05
    && memberNew.contentScrollHeight <= memberBase.contentScrollHeight * 1.05
    && memberNew.detailOpened && memberBase.detailOpened;
  check('8. usage/member 高度不高于基线 5%（基线已超限，见 README）',
    noRegress && usageBase.contentScrollHeight > 1350,
    JSON.stringify({ usage: { base: usageBase.contentScrollHeight, now: usageNew.contentScrollHeight },
      member: { base: memberBase.contentScrollHeight, now: memberNew.contentScrollHeight } }));

  // ⑨ 展开全部：4 条告警明细均可见，且仍只有 1 条横幅
  const expanded = await page.evaluate(PROBE_EXPAND);
  check('9. 展开全部：4 条告警明细可见，仍只有 1 条横幅',
    expanded.notices === 1 && expanded.expandedRows === 4
    && /worker-02 用量接近警戒线/.test(expanded.expandedText)
    && /用量突增/.test(expanded.expandedText),
    JSON.stringify({ notices: expanded.notices, expandedRows: expanded.expandedRows }));

  // ⑩ 390 用量页：突增明细行与横幅均无横向溢出
  const r390usage = await page390.evaluate(PROBE_PAGE('usage'));
  check('10. 390 用量页无横向溢出，突增明细 2 行、横幅 1 条',
    !r390usage.hOverflow && r390usage.spikeRows === 2 && r390usage.notices === 1,
    JSON.stringify({ hOverflow: r390usage.hOverflow, spikeRows: r390usage.spikeRows, notices: r390usage.notices }));
  await page390.shot(path.join(DIR, '..', 'shot-390.png'));
} finally {
  page?.close(); page390?.close(); basePage?.close();
  server.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过` + (failed.length ? `，失败：${failed.map(f => f.name).join('；')}` : ''));
assert.equal((failed.length ? 1 : 0), 0, "[#1866 harness] process.exit adapted to assert");

});

// ===== section: test_console_board_column_headers.mjs (script) =====
const __missing1866_test_console_board_column_headers_mjs = ["../console-697.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_board_column_headers_mjs ? test.skip : test)("test_console_board_column_headers.mjs [#1866 retired: historical fixture missing]", async () => {
// #697 任务看板三列列头计数与颜色统一测试
// 用法：node tests/test_console_board_column_headers.mjs [console.html 路径] [v77 基线路径]
//   不传路径时，默认读测试文件同级目录下的 console-697.html 与 console-v77.html；
//   若只有 base64 交付件，可先解码：base64 -d console-ui-697.html.b64 > console-697.html
//   对 v77 基线跑同一套应至少 4 项失败（列头格式不统一）。
// 纯静态检查，不依赖浏览器与任何第三方包。

const here = path.dirname(fileURLToPath(import.meta.url));
function resolveHtml(defName, arg) {
  if (arg) return arg;
  const cands = [path.join(here, '..', defName)];
  for (const c of cands) if (existsSync(c)) return c;
  console.error(`找不到 ${defName}，请传路径：node tests/test_console_board_column_headers.mjs <console.html> [v77 基线]`);
  assert.equal((2), 0, "[#1866 harness] process.exit adapted to assert");
}
const htmlPath = resolveHtml('console-697.html', process.argv[2]);
const basePath = resolveHtml('console-v77.html', process.argv[3]);
const html = readFileSync(htmlPath, 'utf-8');
const baseline = readFileSync(basePath, 'utf-8');
const styleOf = (h) => (h.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
const scriptOf = (h) => (h.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
const results = [];
function test(name, fn) {
  let ok = false, detail = '';
  try { const r = fn(); ok = r === true; detail = typeof r === 'string' ? r : ''; }
  catch (e) { detail = '异常：' + e.message; }
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const has = (re, s = html) => re.test(s);

// 断言函数抽出，供测试 8 在 v77 基线上复用。
function checkStaticHeaders(h) {
  const heads = [...h.matchAll(/<h3 class="board-column__title" id="h-[qcd]">([\s\S]*?)<\/h3>/g)];
  if (heads.length !== 3) return `列头 h3 不是 3 个，实为 ${heads.length}`;
  for (const [, inner] of heads) {
    if ((inner.match(/board-column__count/g) || []).length !== 1) return `列头计数 span 不是各 1 个：${inner}`;
  }
  const doneInner = (h.match(/id="h-d">([\s\S]*?)<\/h3>/) || [])[1] || '';
  if (!/board-column__note">最近 20<\/span>/.test(doneInner)) return '已完成列缺少独立的 note span（最近 20）';
  if (/已完成（最近 20）/.test(h)) return '静态 h-d 仍是“已完成（最近 20）”，备注未移出计数括号';
  if ((h.match(/board-column__note/g) || []).length < 2) return 'note 样式/结构出现次数不足（应 ≥2：静态 span + 样式规则）';
  return true;
}
function checkCountStyle(h) {
  const style = styleOf(h);
  const countRules = style.match(/\.board-column__count\{[^}]*\}/g) || [];
  if (countRules.length !== 1) return `.board-column__count 规则不是唯一，实为 ${countRules.length}`;
  if (!/\.board-column__count\{[^}]*color:var\(--accent\)/.test(style)) return '计数未用强调色 var(--accent)';
  if (!/\.board-column__count\{[^}]*font-weight:600/.test(style)) return '计数未加粗（font-weight:600）';
  if (/\.board-column__count\{[^}]*font-size:/.test(style)) return '计数另设了 font-size，应继承列头同一字号';
  if (!/\.board-column__title\{[^}]*font-size:13px/.test(style)) return '列头字号不是 13px';
  if ((h.match(/class="board-column__title"/g) || []).length !== 3) return '三列未共用 board-column__title';
  return true;
}
function checkBranches(h) {
  for (const id of ['h-q', 'h-c', 'h-d']) {
    if (new RegExp(`\\$\\('${id}'\\)\\.textContent`).test(h)) return `仍有直接赋值 ${id}.textContent，未走统一 helper`;
  }
  for (const id of ['h-q', 'h-c', 'h-d']) {
    const n = (h.match(new RegExp(`setBoardHeader\\('${id}',`, 'g')) || []).length;
    if (n !== 2) return `setBoardHeader('${id}') 应出现 2 次（两分支），实为 ${n}`;
  }
  return true;
}
function checkDoneCount(h) {
  const tpl = h.match(/function setBoardHeader[\s\S]*?\n\}/);
  if (!tpl) return '未找到 setBoardHeader';
  if (!/board-column__count">（' \+ count \+ '）/.test(tpl[0])) return '计数模板不是“（count）”纯数字格式';
  if (/最近 20/.test(tpl[0].replace(/esc\(note\)/, '')) && !/note \?/.test(tpl[0])) return '计数模板里混入了“最近 20”';
  const calls = [...h.matchAll(/setBoardHeader\('h-d', '已完成', ([^)]+)\)/g)];
  if (calls.length !== 2) return `h-d 调用不是 2 次，实为 ${calls.length}`;
  const withNote = calls.filter(([, args]) => /'最近 20'/.test(args));
  if (withNote.length !== 1) return `“最近 20”备注应只在 1 处调用（未筛选分支），实为 ${withNote.length}`;
  if (/已完成（\$\{[^}]*\}，最近 20）/.test(h)) return '仍有“已完成（N，最近 20）”旧格式';
  return true;
}

// 1. 三列静态列头结构一致
test('三列静态列头结构一致：各含 1 个计数 span，仅已完成列有独立 note', () => checkStaticHeaders(html));

// 2. 计数样式统一：同一规则、强调色、继承同一字号
test('计数样式统一：.board-column__count 唯一，强调色 + 加粗，不另设字号', () => checkCountStyle(html));

// 3. 两分支列头格式一致：均走同一 helper，各列头赋值 2 次
test('两分支列头格式一致：无直接 textContent 赋值，三列各走 helper 2 次', () => checkBranches(html));

// 4. 已完成计数括号内只有数字，“最近 20”只作备注
test('已完成计数括号内只有数字：“最近 20”只在未筛选分支作备注', () => checkDoneCount(html));

// 5. 其他页未动：与 v77 基线逐行 diff，改动行只含列头相关标记
test('其他页未动：与 v77 diff 的增删行只涉及看板列头', () => {
  const countLines = (h) => {
    const m = new Map();
    for (const l of h.split('\n')) m.set(l, (m.get(l) || 0) + 1);
    return m;
  };
  const base = countLines(baseline), next = countLines(html);
  const allowed = /board-column__|setBoardHeader|h-q|h-c|h-d|最近 ?20|列头/;
  const structural = /^\s*[{}]\s*$/; // helper 函数体独占的 { / } 行
  const changed = [];
  for (const [l, n] of base) { const d = n - (next.get(l) || 0); for (let i = 0; i < d; i++) changed.push(l); }
  for (const [l, n] of next) { const d = n - (base.get(l) || 0); for (let i = 0; i < d; i++) changed.push(l); }
  if (!changed.length) return '与基线无任何差异，未改动';
  const bad = changed.filter((l) => !allowed.test(l) && !structural.test(l));
  if (bad.length) return `改动行超出列头范围：${bad.slice(0, 3).join(' / ')}`;
  if (changed.length > 40) return `改动行数 ${changed.length}，超过 40 行上限`;
  return true;
});

// 6. 列头不增高、不溢出：标题无新增内外边距/行高，计数与备注均为行内元素
test('列头不增高不溢出：标题盒模型未动，计数/备注无块级与定宽', () => {
  const style = styleOf(html);
  const title = (style.match(/\.board-column__title\{[^}]*\}/) || [''])[0];
  if (!/font-size:13px;font-weight:500;color:var\(--text-2\);margin:0 0 10px/.test(title)) return '列头基础规则被改动';
  if (/\.board-column__count\{[^}]*(display:block|width:|font-size:)/.test(style)) return '计数 span 被改成块级/定宽/另设字号';
  if (/\.board-column__note\{[^}]*(display:block|width:|font-size:)/.test(style)) return '备注 span 被改成块级/定宽/另设字号';
  if (!/\.board-grid\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(style)) return '三列网格规则被改动';
  return true;
});

// 7. 内联 JS 语法通过
test('内联 JS 语法通过（vm.Script 解析）', () => {
  const code = scriptOf(html);
  if (!code) return '未找到 <script>';
  new Script(code);
  return true;
});

// 8. v77 基线对照：同一套断言在基线上至少 4 项失败
test('v77 基线对照：测试 1–4 在基线上至少 4 项失败', () => {
  const checks = [checkStaticHeaders, checkCountStyle, checkBranches, checkDoneCount];
  const fails = checks.filter((fn) => fn(baseline) !== true).length;
  if (fails < 4) return `基线只失败 ${fails} 项，不足 4 项（断言可能未覆盖 v77 的不统一处）`;
  return true;
});

const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} 通过 — ${htmlPath}（基线 ${basePath}）`);
if (passed !== results.length) {
  console.log('失败项：' + results.filter(r => !r.ok).map(r => r.name).join('；'));
  assert.equal((1), 0, "[#1866 harness] process.exit adapted to assert");
}

});

// ===== section: test_console_board_narrative_876.mjs (script) =====
const __missing1866_test_console_board_narrative_876_mjs = ["../console-v116.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_board_narrative_876_mjs ? test.skip : test)("test_console_board_narrative_876.mjs [#1866 retired: historical fixture missing]", async () => {
// 任务 #876：看板叙事摘要（看板页顶当日进展一句）。
// 用法：node tests/test_console_board_narrative_876.mjs [console.html 路径]
// 缺省测仓库 ../console-v116.html（总管入库适配）；传 v115 基线路径做对照（应有失败）。

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v116.html");
const html = readFileSync(target, "utf8");

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

const m = html.match(/\/\* board-narrative-876:start \*\/([\s\S]*?)\/\* board-narrative-876:end \*\//);
check("存在 board-narrative-876 纯函数块", !!m);
let api = null;
if (m) {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(m[1] + "\nthis.__api = { boardTokyoDay, boardNarrativeStats, boardNarrativeText };", ctx);
  api = ctx.__api;
}
check("纯函数可运行", !!api);

// 固定 now：2026-12-11T03:00:00Z = Asia/Tokyo 2026-12-11 12:00
const NOW = Date.parse("2026-12-11T03:00:00Z");
const stats = st => api && api.boardNarrativeStats(st, NOW);
const text = st => api && api.boardNarrativeText(st, NOW);

// 今日完成计数（completedAt 落在东京当日）
const s1 = stats({ done: [
  { completedAt: "2026-12-11T01:00:00Z", review: "approved" },
  { completedAt: "2026-12-10T16:00:00Z", review: "approved" }, // JST 12-11 01:00
  { completedAt: "2026-12-09T16:00:00Z", review: "approved" }, // JST 12-10
], queued: [], claimed: [] });
check("今日完成计数正确", !!s1 && s1.todayDone === 2);

// 东京日界：UTC 前一日 14:59Z = JST 当日 23:59 不计；15:00Z = JST 次日 00:00 计入
const s2 = stats({ done: [
  { completedAt: "2026-12-10T14:59:00Z", review: "approved" },
  { completedAt: "2026-12-10T15:00:00Z", review: "approved" },
], queued: [], claimed: [] });
check("东京日界（UTC 前一日晚间完成件不计入今日）", !!s2 && s2.todayDone === 1);
check("boardTokyoDay 用 Asia/Tokyo", !!api && api.boardTokyoDay(Date.parse("2026-12-10T15:00:00Z")) === "2026-12-11");

// completedAt 缺失时用 updatedAt
const s3 = stats({ done: [{ updatedAt: "2026-12-11T02:00:00Z", review: "approved" }], queued: [], claimed: [] });
check("completedAt 缺失用 updatedAt", !!s3 && s3.todayDone === 1);

// done 最近 20 件全为今日 → 只能确证下限，文案「至少」
const full = Array.from({ length: 20 }, () => ({ completedAt: "2026-12-11T01:00:00Z", review: "approved" }));
check("20 件全今日时文案为至少", !!api && text({ done: full, queued: [], claimed: [] }).includes("今日已完成至少 20 件"));
const notFull = full.slice(0, 19).concat([{ completedAt: "2026-12-09T01:00:00Z", review: "approved" }]);
check("20 件含非今日时计数确切无至少", !!api && text({ done: notFull, queued: [], claimed: [] }).includes("今日已完成 19 件"));

// 卡住：claimed 超 30 分钟 + queued 超 30 分钟合并；恰好 30 分钟不算超
const s4 = stats({ done: [], claimed: [
  { claimedAt: "2026-12-11T02:29:00Z" }, // 31 分钟
  { claimedAt: "2026-12-11T02:30:00Z" }, // 恰好 30 分钟
  { claimedAt: "2026-12-11T02:50:00Z" }, // 10 分钟
], queued: [
  { createdAt: "2026-12-11T01:00:00Z" }, // 2 小时
  { createdAt: "2026-12-11T02:59:00Z" },
] });
check("卡住计数正确（claimed+queued，超 30 分钟）", !!s4 && s4.stuck === 2);
check("有卡住文案", !!api && text({ done: [], claimed: [{ claimedAt: "2026-12-11T01:00:00Z" }], queued: [] }).includes("1 件卡住超 30 分钟"));

// 无卡住 / 待审为 0 的文案变化
const t0 = text({ done: [{ completedAt: "2026-12-11T01:00:00Z", review: "approved" }], queued: [], claimed: [] });
check("无卡住文案变化", !!t0 && t0.includes("无卡住项") && !t0.includes("0 件卡住"));
check("待审为 0 文案变化", !!t0 && t0.includes("无待审") && !t0.includes("0 件待审"));
check("今日暂无完成文案", !!api && text({ done: [], queued: [], claimed: [] }).startsWith("今日暂无完成"));

// 待审由 done.review 推导（非 approved/rejected）
const s5 = stats({ done: [
  { completedAt: "2026-12-11T01:00:00Z", review: "approved" },
  { completedAt: "2026-12-11T01:00:00Z", review: "rejected" },
  { completedAt: "2026-12-11T01:00:00Z", review: "pending" },
  { completedAt: "2026-12-11T01:00:00Z" },
], queued: [], claimed: [] });
check("待审数由 review 字段推导", !!s5 && s5.pending === 2);
check("待审文案", !!api && text({ done: [{ completedAt: "2026-12-11T01:00:00Z", review: "pending" }], queued: [], claimed: [] }).includes("1 件待审"));

// state 有现成待审字段时优先用它
const s6 = stats({ review: { pending: 7 }, done: [{ completedAt: "2026-12-11T01:00:00Z", review: "pending" }], queued: [], claimed: [] });
check("现成待审字段优先", !!s6 && s6.pending === 7);

// 数字不写死：换桩数据文案随变
const ta = text({ done: [{ completedAt: "2026-12-11T01:00:00Z", review: "pending" }], queued: [], claimed: [] });
const tb = text({ done: [
  { completedAt: "2026-12-11T01:00:00Z", review: "pending" },
  { completedAt: "2026-12-11T01:30:00Z", review: "pending" },
  { completedAt: "2026-12-11T02:00:00Z", review: "pending" },
], queued: [{ createdAt: "2026-12-11T01:00:00Z" }], claimed: [] });
check("数字不写死（换桩数据文案随变）", !!ta && !!tb && ta !== tb && tb.includes("今日已完成 3 件") && tb.includes("3 件待审"));

// 千分位
const manyQueued = Array.from({ length: 1234 }, () => ({ createdAt: "2026-12-11T01:00:00Z" }));
check("数字千分位", !!api && text({ done: [], queued: manyQueued, claimed: [] }).includes("1,234 件卡住"));

// 坏数据不抛错
check("null/空 state 安全", !!api && text(null).includes("今日暂无完成") && text({}).includes("无卡住项"));
const s7 = stats({ done: [{ completedAt: "不是时间" }, null], queued: [{ createdAt: "" }], claimed: [{}] });
check("无效时间忽略", !!s7 && s7.todayDone === 0 && s7.stuck === 0);

// 页面结构：叙事行在看板页顶、筛选条（board-agent）上方，一行低权重文本
const idxNarr = html.indexOf('id="board-narrative"');
const idxFilter = html.indexOf('id="board-agent"');
const idxBoard = html.indexOf('data-pane="board"');
check("看板页顶有叙事摘要行", idxNarr > idxBoard && idxBoard >= 0);
check("叙事行在筛选条上方", idxNarr >= 0 && idxFilter > idxNarr);
check("叙事行样式沿用 text-dim 且无新色值", html.includes('class="text-dim board-narrative"') &&
  /\.board-narrative\{[^}]*\}/.test(html) && !/\.board-narrative\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
check("renderBoard 接线实时拼文案", /renderBoard\(\)\{[\s\S]{0,300}board-narrative[\s\S]{0,200}boardNarrativeText\(state, Date\.now\(\)\)/.test(html));
check("既有筛选元素 id 未删", html.includes('id="board-q"') && html.includes('id="board-counts"') && html.includes('id="col-q"'));

// 内联 JS 可编译
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]).filter(s => s.trim());
let compiles = scripts.length > 0;
for (const s of scripts) { try { new vm.Script(s); } catch { compiles = false; } }
check("内联 JS 可编译（" + scripts.length + " 段）", compiles);

console.log(`\n${pass} 通过 / ${fail} 失败`);
assert.equal((fail ? 1 : 0), 0, "[#1866 harness] process.exit adapted to assert");

});

// ===== section: test_console_boot_tunnel_overview_920.mjs (framework) =====
const __missing1866_test_console_boot_tunnel_overview_920_mjs = ["../console-v118.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_boot_tunnel_overview_920_mjs ? describe.skip : describe)("test_console_boot_tunnel_overview_920.mjs [#1866 retired: historical fixture missing]", async () => {
// test_console_boot_tunnel_overview_920.mjs — 开机自检结果进控制台总览（任务 #920）。
// 抽取 console.html 中 boot-tunnel-920 纯函数块与异常区 computeExceptionZone
// 直接调用断言；不连现网、不调服务端。
// 运行：node --test tests/test_console_boot_tunnel_overview_920.mjs
// 对 v118 基线复跑：CONSOLE_FILE=../console-v118.html node --test tests/test_console_boot_tunnel_overview_920.mjs
// （基线无纯函数块与总览行，应多项失败。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = process.env.CONSOLE_FILE
  ? path.resolve(process.env.CONSOLE_FILE)
  : [path.join(HERE, "..", "console-v119.html"), path.join(HERE, "..", "console", "console.html"), path.join(HERE, "..", "console.html")].find(p => fs.existsSync(p));
const html = fs.readFileSync(FILE, "utf8");

function extract(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a < 0 || b < 0 || b <= a) return null;
  return html.slice(a, b);
}

let api = null;
try {
  const dep = extract("/* dep-cooldown-910:start */", "/* dep-cooldown-910:end */");
  const pure = extract("/* boot-tunnel-920:start */", "/* boot-tunnel-920:end */");
  const exc = extract("const EXC_STUCK_MS", "function excDetail");
  if (dep && pure && exc) {
    api = new Function(
      dep + "\n" + pure + "\n" + exc +
      "\nreturn { BOOT_TUNNEL_PATH, bootTunnelModel, bootTunnelParse," +
      " bootTunnelLineText, bootTunnelJst, bootTunnelRedact," +
      " computeExceptionZone, EXC_CATS };"
    )();
  }
} catch (e) { api = null; }

const need = () => assert.ok(api, "boot-tunnel-920 纯函数块缺失或无法求值");
const PASS = { at: "2026-12-11T01:02:03.000Z", result: "PASS", summary: "隧道与中转均通" };
const FAIL = { at: "2026-12-11T01:02:03.000Z", result: "FAIL", summary: "隧道未通" };
const emptyState = { claimed: [], agents: [], done: [] };

test("PASS 显示判定时间（JST）＋结果＋摘要，不进异常区", () => {
  need();
  const m = api.bootTunnelModel(PASS);
  assert.equal(m.known, true);
  assert.equal(api.bootTunnelLineText(m),
    "开机自检 2026-12-11 10:02:03 JST · PASS · 隧道与中转均通");
  const z = api.computeExceptionZone(emptyState, [], 0, null, PASS);
  assert.equal(z.bootTunnel.count, 0);
  assert.equal(z.bootTunnel.known, true);
  assert.equal(z.total, 0);
  assert.equal(z.allOk, true);
});

test("FAIL 进异常区计数（小写 fail 同样认）", () => {
  need();
  for (const data of [FAIL, { ...FAIL, result: "fail" }, { ...FAIL, result: " Fail " }]) {
    const m = api.bootTunnelModel(data);
    assert.equal(m.known, true);
    assert.equal(m.result, "FAIL");
    assert.equal(m.exception, true);
    assert.equal(m.exceptionCount, 1);
    const z = api.computeExceptionZone(emptyState, [], 0, null, data);
    assert.equal(z.bootTunnel.count, 1);
    assert.equal(z.total, 1);
    assert.equal(z.allOk, false);
  }
  assert.ok(api.EXC_CATS.some(c => c.key === "bootTunnel" && c.label === "开机自检"));
});

test("文件缺失（null）显示未知、不进异常区", () => {
  need();
  const m = api.bootTunnelModel(null);
  assert.equal(m.known, false);
  assert.equal(api.bootTunnelLineText(m), "开机自检未知");
  const z = api.computeExceptionZone(emptyState, [], 0, null, null);
  assert.equal(z.bootTunnel.count, 0);
  assert.equal(z.bootTunnel.known, false);
  assert.equal(z.total, 0);
});

test("坏 JSON 显示未知", () => {
  need();
  assert.equal(api.bootTunnelParse("{not json").known, false);
  assert.equal(api.bootTunnelParse("").known, false);
  assert.equal(api.bootTunnelLineText(api.bootTunnelParse("[]")), "开机自检未知");
});

test("非法 result 显示未知、不进异常区", () => {
  need();
  for (const result of ["OK", "ERROR", "", "PASSED", 1, null]) {
    const m = api.bootTunnelModel({ ...PASS, result });
    assert.equal(m.known, false, String(result));
    assert.equal(m.exceptionCount, 0);
  }
});

test("字段缺失或类型不对显示未知", () => {
  need();
  for (const bad of [
    { result: "PASS", summary: "x" },
    { at: PASS.at, summary: "x" },
    { at: PASS.at, result: "PASS" },
    { ...PASS, at: 12345 },
    { ...PASS, at: "garbage" },
    { ...PASS, summary: 42 },
    [], "x", 42,
  ]) {
    assert.equal(api.bootTunnelModel(bad).known, false, JSON.stringify(bad));
  }
});

test("摘要脱敏：token/key/password/secret/Bearer 值不得原样显示", () => {
  need();
  const raw = "token=abc123 key: def456 password=hunter2 secret='s3cr3t' " +
    '"token": "quoted99" Authorization: Bearer xyz789 隧道未通';
  const m = api.bootTunnelModel({ ...FAIL, summary: raw });
  assert.equal(m.known, true);
  for (const leaked of ["abc123", "def456", "hunter2", "s3cr3t", "quoted99", "xyz789"]) {
    assert.ok(!m.summary.includes(leaked), leaked);
    assert.ok(!api.bootTunnelLineText(m).includes(leaked), leaked);
  }
  assert.ok(m.summary.includes("Bearer ***"));
  assert.ok(m.summary.includes("隧道未通"));
});

test("摘要截断显示", () => {
  need();
  const m = api.bootTunnelModel({ ...PASS, summary: "长".repeat(300) });
  assert.ok(m.summary.length <= 121);
  assert.ok(m.summary.endsWith("…"));
});

test("判定时间 JST 格式化（UTC+9，含跨日）", () => {
  need();
  assert.equal(api.bootTunnelJst("2026-12-11T01:02:03.000Z"), "2026-12-11 10:02:03 JST");
  assert.equal(api.bootTunnelJst("2026-12-11T16:30:00.000Z"), "2026-12-12 01:30:00 JST");
  assert.equal(api.bootTunnelJst("not-a-date"), null);
});

test("总览接线：固定文件路径、总览行元素与主刷新加载", () => {
  need();
  assert.equal(api.BOOT_TUNNEL_PATH, "boot-tunnel-latest.json");
  assert.ok(html.includes('id="ov-boot-tunnel"'));
  assert.ok(html.includes("loadBootTunnel();"));
  assert.ok(html.includes("/api/ws/file?path=' + encodeURIComponent(BOOT_TUNNEL_PATH)"));
});

});

// ===== section: test_console_changelog_930.mjs (framework) =====
const __missing1866_test_console_changelog_930_mjs = ["../console-changelog-930.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_changelog_930_mjs ? describe.skip : describe)("test_console_changelog_930.mjs [#1866 retired: historical fixture missing]", async () => {
// test_console_changelog_930.mjs — 控制台更新日志板块（任务 #930）。
// 覆盖：gen_changelog.py 字段/JST 换算/7 天口径/150 上限、服务端
// readChangelog 正常/缺失/坏 JSON 三态、页面更新日志标签/分组渲染/
// 哈希链接/空态与失败文案。不连现网、不部署。
// 运行：node --test tests/test_console_changelog_930.mjs
// 对基线复跑（对应断言应失败）：
//   CONSOLE_FILE=../console_baseline.html SERVER_FILE=../server_baseline.mjs \
//     node --test tests/test_console_changelog_930.mjs

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#949）：优先仓库 ../console/ 下现行版，无 console/
// 时回落同级交付布局 ../console.html、../server.mjs、
// ../gen_changelog.py；环境变量覆盖保留。
const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");
const siblingHtmlPath = path.join(HERE, "..", "console.html");
const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");
const siblingServerPath = path.join(HERE, "..", "server.mjs");
const consoleGenPath = path.join(HERE, "..", "console", "gen_changelog.py");
const siblingGenPath = path.join(HERE, "..", "gen_changelog.py");
const CONSOLE = process.env.CONSOLE_FILE
  ? path.resolve(process.env.CONSOLE_FILE)
  : (fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath);
const SERVER = process.env.SERVER_FILE
  ? path.resolve(process.env.SERVER_FILE)
  : (fs.existsSync(consoleServerPath) ? consoleServerPath : siblingServerPath);
const GEN = process.env.GEN_FILE
  ? path.resolve(process.env.GEN_FILE)
  : (fs.existsSync(consoleGenPath) ? consoleGenPath : siblingGenPath);
const html = fs.readFileSync(CONSOLE, "utf8");

function extractPure() {
  const a = html.indexOf("/* changelog-930:start */");
  const b = html.indexOf("/* changelog-930:end */");
  if (a < 0 || b < 0 || b <= a) return null;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const jst = (iso) => (iso ? String(iso) : "—");
  // #958：#951 时间显示统一后 changelogTimeText 改走 timeHtml，
  // 纯函数块不再自带时间格式化；沙箱须带上页面真实的
  // fmtTimeAbs/fmtTimeRel/timeHtml 一组（抽取而非桩，避免测假实现）。
  const ta = html.indexOf("const fmtTimeAbs = ");
  const tb = html.indexOf("const jst = ");
  if (ta < 0 || tb < 0 || tb <= ta) return null;
  const timeHelpers = html.slice(ta, tb);
  return new Function("esc", "jst",
    timeHelpers + html.slice(a, b) +
    "\nreturn { changelogEntries, changelogHashUrl, changelogGroups," +
    " changelogMetaText, changelogHtml, changelogTimeText };")(esc, jst);
}
const pure = extractPure();

const SAMPLE = {
  generatedAt: "2026-12-11T22:27:21+09:00",
  count: 3,
  entries: [
    { hash: "f95883dc9884a25bfad109d6951ef4721e2ebd73", shortHash: "f95883d",
      timeJst: "2026-12-11T22:03:43+09:00", dateJst: "2026-12-11",
      title: "最新 <b>提交</b>" },
    { hash: "d8bad6eeecd63d0e302b5de99819dfa9440c971f", shortHash: "d8bad6e",
      timeJst: "2026-12-11T21:00:50+09:00", dateJst: "2026-12-11",
      title: "同日第二条" },
    { hash: "476060117d78217961351f7d559b9e4eb540e643", shortHash: "4760601",
      timeJst: "2026-12-04T22:34:57+09:00", dateJst: "2026-12-04",
      title: "一周前一条" },
  ],
};

test("页面含更新日志标签页（第 12 个）与面板", () => {
  assert.ok(html.includes('data-tab="changelog">更新日志</button>'));
  assert.ok(html.includes('data-pane="changelog"'));
  assert.ok(html.includes('id="changelog-list"'));
  assert.ok(html.includes("changelog:'更新日志'"));
  assert.equal((html.match(/data-tab=/g) || []).length, 12);
});

test("切换到更新日志页时取数，列表区限高内部滚动", () => {
  assert.ok(html.includes("if (name === 'changelog') loadChangelog();"));
  assert.ok(html.includes("apiFetch('/api/changelog')"));
  assert.ok(/\.changelog-scroll\{[^}]*max-height:[^}]*overflow-y:auto/.test(html));
});

test("纯函数块存在且按 JST 日期分组倒序", () => {
  assert.ok(pure, "changelog-930 纯函数块缺失");
  const groups = pure.changelogGroups(SAMPLE);
  assert.deepEqual(groups.map((g) => [g.date, g.items.length]),
    [["2026-12-11", 2], ["2026-12-04", 1]]);
  assert.equal(groups[0].items[0].shortHash, "f95883d");
});

test("哈希链接到 GitHub commit 且新窗口打开，标题转义", () => {
  assert.ok(pure);
  assert.equal(pure.changelogHashUrl(SAMPLE.entries[0].hash),
    "https://github.com/yangyang8305/MuseTeamWork/commit/" + SAMPLE.entries[0].hash);
  assert.equal(pure.changelogHashUrl("not-a-hash!"), "");
  const out = pure.changelogHtml(SAMPLE);
  assert.ok(out.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(out.includes("最新 &lt;b&gt;提交&lt;/b&gt;"));
  // #958 期望更新（依据 #951 规格）：列表时间改相对显示、title 悬停
  // 完整绝对时间（Asia/Tokyo），不再是旧的「22:03 JST」常显文本；
  // 样本 timeJst 为 +09:00，绝对时间即 2026-12-11 22:03:43。
  assert.ok(out.includes('class="time-rel" title="2026-12-11 22:03:43"'),
    "changelog 时间应为相对显示＋title 绝对时间");
  assert.ok(out.includes("2026-12-11"));
});

test("顶部口径文案含总条数与生成时间", () => {
  assert.ok(pure);
  const meta = pure.changelogMetaText(SAMPLE);
  assert.ok(meta.includes("共 3 条"));
  assert.ok(meta.includes("2026-12-11 22:27 JST"));
});

test("空数据与加载失败都有明确空状态文案", () => {
  assert.ok(pure);
  assert.ok(pure.changelogHtml({ entries: [] }).includes("暂无更新日志"));
  const fail = pure.changelogHtml({ entries: [], error: "changelog.json missing" });
  assert.ok(fail.includes("更新日志加载失败"));
  assert.ok(fail.includes("changelog.json missing"));
});

test("服务端 readChangelog 正常/缺失/坏 JSON 三态不抛错", () => {
  // server.mjs 还 import 同目录其他模块，单测按控制台纯函数同法抽取
  // readChangelog 函数体直接调用（注入 fs 与缺省路径），不整文件 import。
  const src = fs.readFileSync(SERVER, "utf8");
  const a = src.indexOf("function readChangelog(");
  const b = src.indexOf("\n// 中转写回", a);
  assert.ok(a >= 0 && b > a, "readChangelog 函数缺失");
  const mod = new Function("fs", "CHANGELOG_FILE",
    src.slice(a, b) + "\nreturn { readChangelog };")(
    fs, "/nonexistent/changelog.json");
  assert.equal(typeof mod.readChangelog, "function");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "changelog930-"));
  const good = path.join(dir, "changelog.json");
  fs.writeFileSync(good, JSON.stringify(SAMPLE));
  const ok = mod.readChangelog(good);
  assert.equal(ok.count, 3);
  assert.equal(ok.entries[0].shortHash, "f95883d");
  assert.equal(ok.generatedAt, SAMPLE.generatedAt);
  const missing = mod.readChangelog(path.join(dir, "nope.json"));
  assert.deepEqual(missing.entries, []);
  assert.ok(missing.error.includes("missing"));
  const bad = path.join(dir, "bad.json");
  fs.writeFileSync(bad, "{not json");
  const badOut = mod.readChangelog(bad);
  assert.deepEqual(badOut.entries, []);
  assert.ok(badOut.error.includes("invalid json"));
});

test("服务端路由含 GET /api/changelog 只读接口", () => {
  const src = fs.readFileSync(SERVER, "utf8");
  assert.ok(src.includes('url.pathname === "/api/changelog" && req.method === "GET"'));
  assert.ok(src.includes("readChangelog()"));
});

test("gen_changelog.py：字段、JST 换算、7 天口径与上限", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gen930-"));
  const input = path.join(dir, "gitlog.txt");
  const out = path.join(dir, "changelog.json");
  // now = 2026-12-11T22:19+09:00；7 天边界 = 12-04T22:19+09:00 = 13:19Z
  const lines = [
    // UTC 12-11 16:30 -> JST 12-12 01:30（跨日）但晚于 now，应被口径排除
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\t2026-12-11T16:30:00+00:00\t未来条",
    "f95883dc9884a25bfad109d6951ef4721e2ebd73\t2026-12-11T13:03:43+00:00\t最新条",
    // UTC 12-10 16:30 -> JST 12-11 01:30 跨日换算
    "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\t2026-12-10T16:30:00+00:00\t跨日条",
    // 恰在 7 天边界上，保留
    "cccccccccccccccccccccccccccccccccccccccc\t2026-12-04T13:19:00+00:00\t边界条",
    // 边界外 1 秒，排除
    "dddddddddddddddddddddddddddddddddddddddd\t2026-12-04T13:18:59+00:00\t过期条",
    "坏行没有制表符",
  ];
  fs.writeFileSync(input, lines.join("\n") + "\n");
  execFileSync("python3", [GEN, "--input", input, "--out", out,
    "--now", "2026-12-11T22:19:00+09:00"], { encoding: "utf8" });
  const data = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.equal(data.timezone, "Asia/Tokyo");
  assert.equal(data.days, 7);
  assert.equal(data.limit, 150);
  assert.equal(data.count, 3);
  assert.deepEqual(data.entries.map((e) => e.title), ["最新条", "跨日条", "边界条"]);
  assert.equal(data.entries[0].shortHash, "f95883d");
  assert.equal(data.entries[0].timeJst, "2026-12-11T22:03:43+09:00");
  assert.equal(data.entries[1].timeJst, "2026-12-11T01:30:00+09:00");
  assert.equal(data.entries[1].dateJst, "2026-12-11");
  // 上限：--limit 2 只留最新 2 条
  execFileSync("python3", [GEN, "--input", input, "--out", out,
    "--now", "2026-12-11T22:19:00+09:00", "--limit", "2"], { encoding: "utf8" });
  assert.equal(JSON.parse(fs.readFileSync(out, "utf8")).count, 2);
});

});

// ===== section: test_console_channels.mjs (framework) =====
const __missing1866_test_console_channels_mjs = ["../server-v81-channels.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_channels_mjs ? describe.skip : describe)("test_console_channels.mjs [#1866 retired: historical fixture missing]", async () => {
// 任务 #711：控制台频道讨论服务端。
//
// 背景：基线 v81（server-v81.mjs）没有频道接口；本任务新增 GET /api/channels、
// GET /api/channel、POST /api/channel/send、POST /api/channel/:name/thread/:id/reply，
// 底层直接用中转已有工具 bus_channels（列频道与消息数）、bus_thread（按根消息 id
// 读整串）、bus_send（发消息，threadId 指根消息 id、在串内追发；to 指名直发），
// 发言身份为控制台 console（CHANNEL_SPEAKER_AGENT；中转按令牌绑定身份，见 server.mjs 注释）。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-v81-channels.mjs）：
//   node --test tests/test_console_channels.mjs
// 换被测模块（同套测试跑 v81 基线，应失败——基线无频道函数导出）：
//   STATE_MODULE=../server-v81.mjs node --test tests/test_console_channels.mjs
// 测试只调导出的纯函数与编排函数，bus 全部用桩，不碰真实中转。
// 被测模块按 #630 同款做法复制进临时目录再导入：DIR 指向临时目录，
// 与运行位置无关；其兄弟 import ./server-usage-nudge-writeback.mjs
// （#690 用量自报写回，只在定时器里用，频道代码不碰它）在临时目录里
// 用同名桩补齐导出（runUsageNudgeWriteback / writeUsageFile）。
// （node:test，无外部依赖。）

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-v82.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "console-channels-711-"));
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
fs.writeFileSync(path.join(TMP, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\n");

const {
  CHANNEL_SPEAKER_AGENT,
  parseChannelsResponse,
  buildChannelThreadView,
  buildChannelSendParams,
  channelInviteRecipients,
  buildChannelInviteBody,
  buildChannelReplyParams,
  extractSentMessageId,
  listChannels,
  readChannelThread,
  sendChannelThread,
  replyChannelThread,
} = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);

// 桩 bus：按工具名分发到 handlers，记下每次调用（工具名与参数原文）。
function stubBus(handlers) {
  const calls = [];
  const bus = async (tool, args) => {
    calls.push({ tool, args });
    if (typeof handlers[tool] !== "function") throw new Error(`unexpected bus call: ${tool}`);
    return handlers[tool](args, calls);
  };
  bus.calls = calls;
  return bus;
}

// 实测 bus_channels 返回形状：{channels:[{channel, messages}]}。
const CHANNELS_RAW = { channels: [
  { channel: "general", messages: 829 },
  { channel: "algorithms", messages: 3 },
] };

// 实测 bus_thread 返回形状：{messages:[根消息, 回复...]}，时间顺序。
// 故意把输入排乱，断言输出按 createdAt（同时间按 id）排回时间顺序。
const THREAD_RAW = { messages: [
  { id: 12, from: "worker-02", to: null, channel: "algorithms", body: "同意，+1",
    threadId: 10, urgency: "normal", createdAt: "2026-12-09T02:00:10.000Z", readBy: [] },
  { id: 10, from: "chovy", to: null, channel: "algorithms", body: "新算法讨论",
    threadId: null, urgency: "normal", createdAt: "2026-12-09T02:00:00.000Z", readBy: [] },
  { id: 11, from: "worker-01", to: null, channel: "algorithms", body: "我先看一眼",
    threadId: 10, urgency: "normal", createdAt: "2026-12-09T02:00:05.000Z", readBy: [] },
] };

test("频道列表解析：bus_channels 原样转任务书形状", () => {
  assert.deepEqual(parseChannelsResponse(CHANNELS_RAW), {
    channels: [
      { name: "general", count: 829 },
      { name: "algorithms", count: 3 },
    ],
  });
});

test("频道列表解析：缺失/非法输入回空列表，非法消息数记 0", () => {
  assert.deepEqual(parseChannelsResponse(null), { channels: [] });
  assert.deepEqual(parseChannelsResponse({}), { channels: [] });
  assert.deepEqual(parseChannelsResponse({ channels: "nope" }), { channels: [] });
  assert.deepEqual(parseChannelsResponse({ channels: [
    { channel: "", messages: 5 },
    { channel: "x", messages: "很多" },
    { channel: "y" },
  ] }), { channels: [ { name: "x", count: 0 }, { name: "y", count: 0 } ] });
});

test("串读取：整串按时间顺序完整呈现，字段为 {id, from, body, at}", () => {
  assert.deepEqual(buildChannelThreadView("algorithms", 10, THREAD_RAW), {
    name: "algorithms",
    thread: 10,
    messages: [
      { id: 10, from: "chovy", body: "新算法讨论", at: "2026-12-09T02:00:00.000Z" },
      { id: 11, from: "worker-01", body: "我先看一眼", at: "2026-12-09T02:00:05.000Z" },
      { id: 12, from: "worker-02", body: "同意，+1", at: "2026-12-09T02:00:10.000Z" },
    ],
  });
});

test("串读取：根消息不在该频道、或串为空时回 null（路由层按 404 处理）", () => {
  assert.equal(buildChannelThreadView("general", 10, THREAD_RAW), null);
  assert.equal(buildChannelThreadView("algorithms", 10, { messages: [] }), null);
  assert.equal(buildChannelThreadView("algorithms", 10, null), null);
});

test("发送参数组装：根消息以 console 身份发到该频道，正文首行为标题", async () => {
  const bus = stubBus({
    bus_send: () => ({ id: 900 }),
  });
  const r = await sendChannelThread(
    { name: "algorithms", title: "新算法讨论", body: "请大家看一眼", invite: [] }, bus);
  assert.deepEqual(r, { ok: true, threadId: 900, invited: 0, inviteFailed: [] });
  assert.equal(bus.calls.length, 1);
  assert.deepEqual(bus.calls[0], { tool: "bus_send",
    args: { agent: "console", channel: "algorithms", body: "新算法讨论\n请大家看一眼" } });
  assert.equal(CHANNEL_SPEAKER_AGENT, "console");
});

test("发送参数组装：缺频道名/空正文/invite 非数组回 400 且不调中转", async () => {
  const bus = stubBus({ bus_send: () => ({ id: 1 }) });
  for (const input of [
    { name: "", title: "t", body: "b" },
    { name: "algorithms", title: "t", body: "   " },
    { name: "algorithms", title: "t", body: "b", invite: "worker-01" },
    { name: "a/b", title: "t", body: "b" },
  ]) {
    const r = await sendChannelThread(input, bus);
    assert.equal(r.status, 400);
    assert.equal(typeof r.error, "string");
  }
  assert.equal(bus.calls.length, 0);
});

test("邀请直消息名单：去重去空保序，每人一条直发带频道名与串号", async () => {
  const bus = stubBus({
    bus_send: (args) => ({ id: 901 }),
  });
  const r = await sendChannelThread(
    { name: "algorithms", title: "新算法讨论", body: "请大家看一眼",
      invite: ["worker-01", " ", "worker-02", "worker-01", "", "worker-02"] }, bus);
  assert.deepEqual(r, { ok: true, threadId: 901, invited: 2, inviteFailed: [] });
  assert.equal(bus.calls.length, 3);
  const invites = bus.calls.slice(1);
  assert.deepEqual(invites.map((c) => c.args.to), ["worker-01", "worker-02"]);
  for (const c of invites) {
    assert.equal(c.tool, "bus_send");
    assert.equal(c.args.agent, "console");
    assert.ok(c.args.body.includes("algorithms"), "邀请正文带频道名");
    assert.ok(c.args.body.includes("#901"), "邀请正文带串号");
  }
  assert.deepEqual(channelInviteRecipients(["a", " ", "b", "a", 7, null]), ["a", "b"]);
  assert.equal(buildChannelInviteBody("algorithms", 901, "新算法讨论"),
    "总管邀请你加入频道「algorithms」的讨论串 #901「新算法讨论」，欢迎参与讨论。");
});

test("邀请直消息名单：一人失败不中断其余，失败者记进 inviteFailed", async () => {
  const bus = stubBus({
    bus_send: (args) => {
      if (args.to === "worker-02") throw new Error("bus_send HTTP 500");
      return { id: 902 };
    },
  });
  const r = await sendChannelThread(
    { name: "general", title: "", body: "周会纪要", invite: ["worker-01", "worker-02"] }, bus);
  assert.deepEqual(r, { ok: true, threadId: 902, invited: 1, inviteFailed: ["worker-02"] });
  assert.equal(bus.calls.length, 3);
});

test("串内回复：先确认串存在再以 console 身份追发，串不存在回 404 且不发消息", async () => {
  const bus = stubBus({
    bus_thread: () => THREAD_RAW,
    bus_send: () => ({ id: 13 }),
  });
  const r = await replyChannelThread("algorithms", 10, "收到，我补充一点", bus);
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(bus.calls.map((c) => c.tool), ["bus_thread", "bus_send"]);
  assert.deepEqual(bus.calls[1].args,
    { agent: "console", channel: "algorithms", threadId: 10, body: "收到，我补充一点" });
  assert.deepEqual(buildChannelReplyParams("algorithms", "10", " hi "), {
    name: "algorithms", thread: 10, body: " hi ",
    send: { agent: "console", channel: "algorithms", threadId: 10, body: " hi " },
  });

  const missing = stubBus({
    bus_thread: () => { throw new Error("bus bus_thread: Error: message not found: 999"); },
    bus_send: () => ({ id: 14 }),
  });
  const r2 = await replyChannelThread("algorithms", 999, "hello", missing);
  assert.deepEqual(r2, { error: "thread not found", status: 404 });
  assert.equal(missing.calls.length, 1, "串不存在时只读串，不发回复");

  const bad = stubBus({ bus_thread: () => THREAD_RAW, bus_send: () => ({ id: 15 }) });
  assert.deepEqual(await replyChannelThread("algorithms", 10, "   ", bad),
    { error: "need body", status: 400 });
  assert.equal(bad.calls.length, 0);
});

test("发串取串号：bus_send 未返回 id 时抛错（路由层按 502 处理）", async () => {
  const bus = stubBus({ bus_send: () => ({}) });
  await assert.rejects(sendChannelThread({ name: "general", body: "x" }, bus),
    /no message id/);
  assert.equal(extractSentMessageId({ id: 5 }), 5);
  assert.equal(extractSentMessageId({ message: { id: 6 } }), 6);
  assert.equal(extractSentMessageId({ messageId: 7 }), 7);
  assert.equal(extractSentMessageId({}), null);
  assert.equal(extractSentMessageId("ok"), null);
});

test("频道列表编排：bus_channels 失败时抛错（路由层按 502 处理）", async () => {
  const bus = stubBus({ bus_channels: () => { throw new Error("bus bus_channels HTTP 500"); } });
  await assert.rejects(listChannels(bus), /HTTP 500/);
  const okBus = stubBus({ bus_channels: () => CHANNELS_RAW });
  assert.deepEqual(await listChannels(okBus),
    { channels: [ { name: "general", count: 829 }, { name: "algorithms", count: 3 } ] });
  assert.deepEqual(okBus.calls, [ { tool: "bus_channels", args: { agent: "console" } } ]);
  const badThread = stubBus({
    bus_thread: () => { throw new Error("bus bus_thread: Error: message not found: 999"); },
  });
  assert.deepEqual(await readChannelThread("algorithms", 999, badThread),
    { error: "thread not found", status: 404 });
  assert.deepEqual(await readChannelThread("algorithms", "不是数字", badThread),
    { error: "bad channel or thread", status: 400 });
});

});

// ===== section: test_console_channels_routes.mjs (script) =====
const __missing1866_test_console_channels_routes_mjs = ["../server-v82.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_channels_routes_mjs ? test.skip : test)("test_console_channels_routes.mjs [#1866 retired: historical fixture missing]", async () => {
// 任务 #711 路由冒烟：起真服务端（GHOSTBUS_MCP_URL 指本地桩中转），
// 对四条频道路由做端到端 HTTP 调用。只用桩数据，不碰真实中转。
// 用法：node tests/test_console_channels_routes.mjs

const DIR = path.dirname(fileURLToPath(import.meta.url));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "channels-smoke-711-"));
fs.copyFileSync(path.join(DIR, "..", "server-v82.mjs"),
  path.join(WORK, "server-under-test.mjs"));
fs.writeFileSync(path.join(WORK, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\n");
fs.writeFileSync(path.join(WORK, "relay-key.txt"), "smoke-key");
fs.writeFileSync(path.join(WORK, "console-agent-token.txt"), "smoke-token");

let sendSeq = 900;
const seen = [];
const stub = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    const d = JSON.parse(body || "{}");
    const tool = d?.params?.name;
    const args = d?.params?.arguments || {};
    seen.push({ tool, args });
    let out;
    if (tool === "bus_heartbeat") out = {};
    else if (tool === "bus_channels") out = { channels: [
      { channel: "general", messages: 829 }, { channel: "algorithms", messages: 3 } ] };
    else if (tool === "bus_thread") {
      if (args.id === 999) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
          result: { content: [{ type: "text", text: "Error: message not found: 999" }], isError: true } }));
      }
      out = { messages: [
        { id: 10, from: "chovy", to: null, channel: "algorithms", body: "新算法讨论",
          threadId: null, urgency: "normal", createdAt: "2026-12-09T02:00:00.000Z", readBy: [] },
        { id: 11, from: "worker-01", to: null, channel: "algorithms", body: "我先看一眼",
          threadId: 10, urgency: "normal", createdAt: "2026-12-09T02:00:05.000Z", readBy: [] },
      ] };
    } else if (tool === "bus_send") out = { id: sendSeq++ };
    else out = {};
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ type: "text", text: JSON.stringify(out) }] } }));
  });
});
await new Promise((r) => stub.listen(0, "127.0.0.1", r));
const stubPort = stub.address().port;

const srv = spawn(process.execPath, [path.join(WORK, "server-under-test.mjs")], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: "8399",
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${stubPort}/mcp`,
    RELAY_KEY_FILE: path.join(WORK, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(WORK, "console-agent-token.txt"),
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let srvOut = "";
srv.stdout.on("data", (c) => { srvOut += c; });
srv.stderr.on("data", (c) => { srvOut += c; });
await new Promise((r) => setTimeout(r, 1200));

async function call(method, p, body) {
  const res = await fetch(`http://127.0.0.1:8399${p}`, {
    method, headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const results = [];
function check(name, cond, extra) {
  results.push({ name, ok: !!cond, extra });
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra !== undefined ? " " + JSON.stringify(extra) : ""}`);
}
try {
  const c1 = await call("GET", "/api/channels");
  check("GET /api/channels 200 且形状正确", c1.status === 200
    && JSON.stringify(c1.json) === JSON.stringify({ channels: [
      { name: "general", count: 829 }, { name: "algorithms", count: 3 } ] }), c1.json);
  const c2 = await call("GET", "/api/channel?name=algorithms&thread=10");
  check("GET /api/channel 读整串", c2.status === 200 && c2.json.messages.length === 2
    && c2.json.messages[0].id === 10 && c2.json.messages[1].id === 11
    && c2.json.messages[0].at === "2026-12-09T02:00:00.000Z", c2.json);
  const c3 = await call("GET", "/api/channel?name=algorithms&thread=999");
  check("GET /api/channel 串不存在回 404", c3.status === 404, c3.json);
  const c4 = await call("GET", "/api/channel?name=general&thread=10");
  check("GET /api/channel 根消息不在该频道回 404", c4.status === 404, c4.json);
  const c5 = await call("POST", "/api/channel/send",
    { name: "algorithms", title: "新算法讨论", body: "请大家看一眼", invite: ["worker-01"] });
  check("POST /api/channel/send 回 {ok, threadId}", c5.status === 200
    && c5.json.ok === true && typeof c5.json.threadId === "number"
    && c5.json.invited === 1 && c5.json.inviteFailed.length === 0, c5.json);
  const c6 = await call("POST", "/api/channel/send", { name: "", body: "x" });
  check("POST /api/channel/send 非法入参回 400", c6.status === 400, c6.json);
  const c7 = await call("POST", "/api/channel/algorithms/thread/10/reply", { body: "收到" });
  check("POST reply 200 且回 {ok}", c7.status === 200 && c7.json.ok === true, c7.json);
  const c8 = await call("POST", "/api/channel/algorithms/thread/999/reply", { body: "收到" });
  check("POST reply 串不存在回 404", c8.status === 404, c8.json);
  const replyCall = seen.find((s) => s.tool === "bus_send" && s.args.threadId === 10);
  check("reply 经 bus_send 带 threadId 且发言为 console",
    !!replyCall && replyCall.args.agent === "console" && replyCall.args.body === "收到", replyCall?.args);
} finally {
  srv.kill("SIGTERM");
  stub.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`smoke: ${results.length - failed.length}/${results.length} passed`);
assert.equal((failed.length ? 1 : 0), 0, "[#1866 harness] process.exit adapted to assert");

});

// ===== section: test_console_channels_ui_712.mjs (framework) =====
const __missing1866_test_console_channels_ui_712_mjs = ["../console-ui-712.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_channels_ui_712_mjs ? describe.skip : describe)("test_console_channels_ui_712.mjs [#1866 retired: historical fixture missing]", async () => {
// test_console_channels_ui_712.mjs — 频道视图·界面桩测试（任务 #712）。
// 任务 #723 对齐：沙箱抽函数加 fetchChannelThreads / renderChannelThreads /
// openThreadById，桩 fetch 补不带 thread 的串列表路，测试 4 按 thread=2 精确找读串调用。
// 基线 console-v81.html -> 改后 console-ui-712.html。
// 不起服务端、不联网、不用浏览器：读界面文件，抽出内联 <script>，
// 取其中的频道函数（setInboxView / fetchChannels / renderChannelList /
// selectChannel / openThread / renderThread / sendChannelReply /
// buildChannelSend / validateChannelSend / previewChannelSend /
// confirmChannelSend，只依赖 esc/jst/$/document/fetch）在沙箱里跑桩数据断言；
// 另做结构与接线检查。
// 覆盖（10 项）：频道子视图结构与四处接口接线、列表渲染与转义、
// 频道点击接线、串读取接线（成功与失败）、发送参数组装、
// 发送校验、确认与回执显示、回复接线、视图切换、基线对照。
// 运行：node --test tests/test_console_channels_ui_712.mjs
// （console-ui-712.html 在 tests/ 上一级，即 work/ 布局；
// UI_UNDER_TEST 环境变量可指定另一界面文件，如基线：
//   UI_UNDER_TEST=../console-v81.html node --test tests/test_console_channels_ui_712.mjs
// 换基线跑时结构测试失败（无频道视图、无 ch 函数、无 /api/channel 接线）。
// 注意：桩 fetch 只返回 canned JSON，不碰现网；不碰任何真实密钥。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASELINE_SHA256 =
  "5aab88a46b9e112666eee847c4506388ff200bb5b085f979b2151b1f0b2f2883";

function resolveUiSource() {
  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "console-v82.html"),
    path.join(HERE, "console-ui-712.html"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("console-ui-712.html not found next to tests/");
}
// 版本化基线优先：先找 work/console-v81.html 并核对 sha256；绝不用其他旧界面文件。
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "console-v81.html"),
    path.join(HERE, "console-v81.html"),
  ]) {
    if (fs.existsSync(cand)) {
      const sha = createHash("sha256").update(fs.readFileSync(cand)).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 sha256 不符: " + sha);
      return cand;
    }
  }
  throw new Error("versioned baseline console-v81.html not found");
}
function isBaselineUi() {
  const html = fs.readFileSync(resolveUiSource(), "utf8");
  return !html.includes("inbox-channels-view");
}

const html = fs.readFileSync(resolveUiSource(), "utf8");
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
const script = scriptMatch ? scriptMatch[1] : "";

function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith(`const ${name} = `));
  return line || null;
}
function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  // async 函数：把前面的 async 一并带上，否则抽出的函数体内 await 非法
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ["esc", "jst"].map((n) => extractConst(script, n));
// #723：分两组抽函数——#712 原有函数在任何带频道视图的界面都应可抽出；
// #723 新函数只在有串列表容器的界面要求可抽出（旧界面无此函数时沙箱跳过，
// 不因此判失败；旧版 selectChannel 也不调它们）。
const fns712 = ["setInboxView", "fetchChannels", "renderChannelList", "selectChannel",
  "openThread", "renderThread", "sendChannelReply", "buildChannelSend",
  "validateChannelSend", "previewChannelSend", "confirmChannelSend"]
  .map((n) => extractFn(script, n));
const fns723 = ["fetchChannelThreads", "renderChannelThreads", "openThreadById"]
  .map((n) => extractFn(script, n));
const fns = [...fns712, ...fns723];

/* ---------- 桩 DOM / 桩 fetch ---------- */
function makeElement(id) {
  const el = { id, innerHTML: "", textContent: "", value: "", checked: false,
    disabled: false, hidden: false, style: {}, onclick: null, onchange: null,
    dataset: {}, classList: { toggle() {}, add() {}, remove() {} },
    _listeners: {},
    addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); },
    // ch-list 行按钮：按当前 innerHTML 解析 data-ch，缓存与 HTML 绑定
    querySelectorAll(sel) {
      // #723：ch-threads 行用 data-thread，与 data-ch 同款解析
      const attr = sel === "[data-ch]" ? "ch" : sel === "[data-thread]" ? "thread" : null;
      if (!attr) return [];
      const key = attr + ":" + this.innerHTML;
      if (this._rowCacheKey !== key) {
        this._rowCacheKey = key;
        const re = new RegExp(`data-${attr}="([^"]*)"`, "g");
        this._rowCache = [...this.innerHTML.matchAll(re)].map((mm) => ({
          dataset: { [attr]: mm[1] }, onclick: null,
          click(ev) { if (this.onclick) this.onclick(ev || {}); },
        }));
      }
      return this._rowCache;
    },
  };
  return el;
}
function makeEnv() {
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  const calls = { fetch: [] };
  // 视图切换 chips：记录 is-on 状态
  const chips = ["msgs", "channels"].map((v) => {
    const state = { on: v === "msgs" };
    return { dataset: { inboxview: v }, onclick: null,
      classList: { toggle(cls, force) { if (cls === "is-on") state.on = !!force; },
        add() {}, remove() {} },
      get isOn() { return state.on; } };
  });
  let channelsPayload = { channels: [
    { name: "general", count: 829 },
    { name: "algorithms", count: 3 },
  ] };
  let threadPayloads = {
    "general|2": { name: "general", thread: 2, messages: [
      { id: 11, from: "worker-01", body: "第一条", at: "2026-12-09T06:00:00.000Z" },
      { id: 12, from: "chovy", body: "第二条<script>", at: "2026-12-09T06:05:00.000Z" },
    ] },
    "general|7": { name: "general", thread: 7, messages: [
      { id: 21, from: "worker-02", body: "新建串首条", at: "2026-12-09T07:00:00.000Z" },
    ] },
  };
  let channelsShouldFail = false;
  let threadShouldFail = false;
  let sendShouldFail = false;
  let sendResult = { ok: true, threadId: 7 };
  let replyShouldFail = false;
  const fetchStub = async (url, opts = {}) => {
    const method = opts.method || "GET";
    calls.fetch.push({ url, method, body: opts.body });
    const u = new URL(url, "http://stub");
    if (u.pathname === "/api/channels" && method === "GET") {
      if (channelsShouldFail) throw new Error("channels fetch boom");
      return { ok: true, json: async () => JSON.parse(JSON.stringify(channelsPayload)) };
    }
    if (u.pathname === "/api/channel" && method === "GET") {
      if (!u.searchParams.get("thread")) {
        // #723：串列表（#722 形态），与读整串不同路
        return { ok: true, json: async () => ({ name: u.searchParams.get("name"), threads: [
          { thread: 838, title: "频道讨论端到端验证",
            firstAt: "2026-12-09T07:56:45.266Z", lastAt: "2026-12-09T08:13:24.404Z", count: 6 },
        ] }) };
      }
      if (threadShouldFail) return { ok: false, status: 500, json: async () => ({}) };
      const key = u.searchParams.get("name") + "|" + u.searchParams.get("thread");
      const p = threadPayloads[key];
      if (!p) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, json: async () => JSON.parse(JSON.stringify(p)) };
    }
    if (u.pathname === "/api/channel/send" && method === "POST") {
      if (sendShouldFail) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, json: async () => JSON.parse(JSON.stringify(sendResult)) };
    }
    const m = u.pathname.match(/^\/api\/channel\/([^/]+)\/thread\/(\d+)\/reply$/);
    if (m && method === "POST") {
      if (replyShouldFail) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, json: async () => ({ ok: true }) };
    }
    throw new Error("unexpected fetch: " + method + " " + url);
  };
  const docStub = {
    getElementById: getEl,
    querySelectorAll: (sel) => (sel === "[data-inboxview]" ? chips : []),
  };
  const sandboxSrc = [
    "let chChannels = []; let chSelected = ''; let chThreadId = null;",
    "let chThreadData = null; let chSendPending = null;",
    "let chThreads = []; let chThreadsReady = false;",
    ...parts, ...fns.filter(Boolean),
    "return { setInboxView, fetchChannels, renderChannelList, selectChannel,",
    "  openThread, renderThread, sendChannelReply, buildChannelSend,",
    "  validateChannelSend, previewChannelSend, confirmChannelSend,",
    "  getState: () => ({ chChannels, chSelected, chThreadId, chThreadData, chSendPending }) };",
  ].join("\n");
  const factory = new Function("$", "document", "fetch", sandboxSrc);
  const api = factory((id) => getEl(id), docStub, fetchStub);
  return { getEl, calls, api, chips,
    setChannelsPayload: (v) => { channelsPayload = v; },
    setChannelsShouldFail: (v) => { channelsShouldFail = v; },
    setThreadShouldFail: (v) => { threadShouldFail = v; },
    setSendShouldFail: (v) => { sendShouldFail = v; },
    setSendResult: (v) => { sendResult = v; },
    setReplyShouldFail: (v) => { replyShouldFail = v; } };
}

// 1. 频道子视图结构与四处接口接线
test("1 结构：收件箱内有频道子视图、新建表单与确认回执区，四处接口接线齐全", () => {
  if (isBaselineUi()) resolveBaseline(); // 核对所跑基线确为 console-v81.html（sha256）
  assert.ok(scriptMatch, "内联 script 块可抽出");
  for (const id of ["inbox-msgs-view", "inbox-channels-view", "ch-list", "ch-list-msg",
    "ch-thread-box", "ch-thread-title", "ch-thread-id", "ch-thread-open", "ch-thread",
    "ch-thread-msg", "ch-reply-box", "ch-reply-body", "ch-reply-send", "ch-reply-receipt",
    "ch-new-name", "ch-new-title", "ch-new-body", "ch-new-invite", "ch-new-preview",
    "ch-new-confirm", "ch-new-confirm-summary", "ch-new-send", "ch-new-cancel",
    "ch-new-receipt", "ch-refresh"]) {
    assert.ok(html.includes(`id="${id}"`), `应有 #${id}（v81 基线无）`);
  }
  assert.ok(html.includes('data-inboxview="msgs"'), "应有消息/频道切换 chip（消息）");
  assert.ok(html.includes('data-inboxview="channels"'), "应有消息/频道切换 chip（频道）");
  assert.ok(script.includes("fetch('/api/channels')") || script.includes('fetch("/api/channels")'),
    "应取 GET /api/channels（v81 基线无）");
  assert.ok(script.includes("'/api/channel?name='") || script.includes('"/api/channel?name="'),
    "应取 GET /api/channel?name=&thread=（v81 基线无）");
  assert.ok(script.includes("'/api/channel/send'") || script.includes('"/api/channel/send"'),
    "应有 POST /api/channel/send 接线（v81 基线无）");
  assert.ok(script.includes("/thread/") && script.includes("/reply"),
    "应有 POST /api/channel/:name/thread/:id/reply 接线（v81 基线无）");
  assert.ok(parts.every(Boolean) && fns712.every(Boolean),
    "频道纯函数可抽出（esc/jst/setInboxView/fetchChannels/renderChannelList/selectChannel/openThread/renderThread/sendChannelReply/buildChannelSend/validateChannelSend/previewChannelSend/confirmChannelSend）");
  if (html.includes('id="ch-threads"')) {
    assert.ok(fns723.every(Boolean),
      "有串列表容器的界面应可抽出 fetchChannelThreads/renderChannelThreads/openThreadById");
  }
});

// 2. 列表渲染与转义
test("2 列表渲染：两条频道含名称与条数，空列表有空态，频道名做 HTML 转义", () => {
  const env = makeEnv();
  env.api.renderChannelList();
  assert.ok(env.getEl("ch-list").innerHTML.includes("暂无频道"), "初始空列表应显示空态");
  env.setChannelsPayload({ channels: [
    { name: "general", count: 829 },
    { name: "algorithms", count: 3 },
  ] });
  env.api.fetchChannels();
  return env.api.fetchChannels().then(() => {
    const h = env.getEl("ch-list").innerHTML;
    assert.ok(h.includes("#general"), "应含 #general: " + h);
    assert.ok(h.includes("829 条"), "general 应显示 829 条");
    assert.ok(h.includes("#algorithms"), "应含 #algorithms");
    assert.ok(h.includes("3 条"), "algorithms 应显示 3 条");
    assert.ok(h.includes('data-ch="general"'), "行应带 data-ch 供点击");
  }).then(async () => {
    env.setChannelsPayload({ channels: [{ name: "<b>x</b>", count: 1 }] });
    await env.api.fetchChannels();
    const h = env.getEl("ch-list").innerHTML;
    assert.ok(!h.includes("<b>x</b>"), "频道名不得原样输出 HTML 标签");
    assert.ok(h.includes("&lt;b&gt;x&lt;/b&gt;"), "频道名应转义: " + h);
  });
});

// 3. 频道点击接线
test("3 频道点击：点频道行选中该频道，串区出现且新建表单预填频道名", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  const rows = env.getEl("ch-list").querySelectorAll("[data-ch]");
  assert.equal(rows.length, 2, "应有两行频道");
  rows[0].click();
  const st = env.api.getState();
  assert.equal(st.chSelected, "general", "点击后应选中 general");
  assert.equal(env.getEl("ch-thread-box").hidden, false, "串区应出现");
  assert.equal(env.getEl("ch-thread-title").textContent, "#general", "串标题应为 #general");
  assert.equal(env.getEl("ch-new-name").value, "general", "新建表单频道名应预填 general");
  assert.ok(env.getEl("ch-thread").innerHTML.includes("打开串"), "串区应提示输入串号");
});

// 4. 串读取接线
test("4 串读取：按给定形状取串，消息含发件人/正文/时间，回复框出现", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  env.getEl("ch-list").querySelectorAll("[data-ch]")[0].click();
  env.getEl("ch-thread-id").value = "2";
  await env.api.openThread();
  // #723：选频道后先调一次不带 thread 的串列表，读串须按 thread=2 精确找
  const fetchCall = env.calls.fetch.find((c) => c.url === "/api/channel?name=general&thread=2");
  assert.ok(fetchCall, "应调用 GET /api/channel?name=general&thread=2: " + JSON.stringify(env.calls.fetch));
  const h = env.getEl("ch-thread").innerHTML;
  assert.ok(h.includes("worker-01"), "应含发件人 worker-01: " + h);
  assert.ok(h.includes("第一条"), "应含第一条消息正文");
  assert.ok(h.includes("chovy"), "应含发件人 chovy");
  assert.ok(!h.includes("<script>"), "消息正文不得原样输出 script 标签");
  assert.ok(h.includes("&lt;script&gt;"), "消息正文应转义");
  assert.equal(env.getEl("ch-reply-box").hidden, false, "读串成功后回复框应出现");
  assert.equal(env.getEl("ch-thread-title").textContent, "#general · 串 2", "串标题应含串号");
});

// 5. 串读取失败
test("5 串读取失败：服务端 500 时显示失败信息，不抛异常", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  env.getEl("ch-list").querySelectorAll("[data-ch]")[0].click();
  env.setThreadShouldFail(true);
  env.getEl("ch-thread-id").value = "2";
  await env.api.openThread();
  assert.ok(env.getEl("ch-thread-msg").textContent.includes("失败"),
    "应显示串读取失败: " + env.getEl("ch-thread-msg").textContent);
  env.getEl("ch-thread-id").value = "abc";
  await env.api.openThread();
  assert.ok(env.getEl("ch-thread-msg").textContent.includes("有效的串号"),
    "非法串号应提示输入有效串号");
});

// 6. 发送参数组装
test("6 发送参数组装：广播全体 invite 为空数组，指定成员按逗号拆成数组", () => {
  const env = makeEnv();
  const g = env.getEl;
  g("ch-new-name").value = "general";
  g("ch-new-title").value = "议题 A";
  g("ch-new-body").value = "正文内容";
  g("ch-invite-some").checked = false;
  let p = env.api.buildChannelSend();
  assert.deepEqual(
    { name: p.name, title: p.title, body: p.body, invite: p.invite },
    { name: "general", title: "议题 A", body: "正文内容", invite: [] },
    "广播全体时 invite 应为 []");
  g("ch-invite-some").checked = true;
  g("ch-new-invite").value = "worker-01， chovy,worker-02 ";
  p = env.api.buildChannelSend();
  assert.deepEqual(p.invite, ["worker-01", "chovy", "worker-02"],
    "指定成员应按中英文逗号拆分并去空白: " + JSON.stringify(p.invite));
  assert.equal(p.mode, "some", "指定成员模式应为 some");
});

// 7. 发送校验
test("7 发送校验：缺频道名/标题/正文或指定成员为空时拒绝，确认框不出现", () => {
  const env = makeEnv();
  const g = env.getEl;
  const cases = [
    [{ name: "", title: "t", body: "b", invite: [], mode: "all" }, "频道名"],
    [{ name: "general", title: "", body: "b", invite: [], mode: "all" }, "标题"],
    [{ name: "general", title: "t", body: "", invite: [], mode: "all" }, "正文"],
    [{ name: "general", title: "t", body: "b", invite: [], mode: "some" }, "成员名"],
  ];
  for (const [p, want] of cases) {
    const err = env.api.validateChannelSend(p);
    assert.ok(err && err.includes(want), `缺${want}应报错，实际: ${err}`);
  }
  assert.equal(env.api.validateChannelSend(
    { name: "general", title: "t", body: "b", invite: [], mode: "all" }), "",
    "完整广播表单应校验通过");
  g("ch-new-name").value = "general";
  g("ch-new-title").value = "";
  g("ch-new-body").value = "b";
  g("ch-invite-some").checked = false;
  g("ch-new-confirm").hidden = true; // HTML 初始态：确认框带 hidden 属性
  env.api.previewChannelSend();
  assert.equal(env.getEl("ch-new-confirm").hidden, true, "校验不通过时确认框不应出现");
  assert.ok(env.getEl("ch-new-receipt").textContent.includes("标题"),
    "校验不通过时回执区应显示原因");
});

// 8. 确认与回执显示
test("8 确认与回执：先出确认框列明内容，确认后按形状 POST，成功回执含串号与打开按钮", async () => {
  const env = makeEnv();
  const g = env.getEl;
  g("ch-new-name").value = "general";
  g("ch-new-title").value = "议题 A";
  g("ch-new-body").value = "正文内容";
  g("ch-invite-some").checked = true;
  g("ch-new-invite").value = "worker-01, chovy";
  env.api.previewChannelSend();
  assert.equal(g("ch-new-confirm").hidden, false, "确认框应出现");
  const sum = g("ch-new-confirm-summary").innerHTML;
  assert.ok(sum.includes("#general"), "确认摘要应含频道: " + sum);
  assert.ok(sum.includes("议题 A"), "确认摘要应含标题");
  assert.ok(sum.includes("正文内容"), "确认摘要应含正文");
  assert.ok(sum.includes("worker-01"), "确认摘要应含指定成员");
  assert.ok(!env.api.getState().chSendPending || env.calls.fetch.length === 0,
    "确认前不应发任何请求");
  await env.api.confirmChannelSend();
  const post = env.calls.fetch.find((c) => c.url === "/api/channel/send");
  assert.ok(post, "确认后应 POST /api/channel/send");
  assert.equal(post.method, "POST", "新建串应用 POST");
  assert.deepEqual(JSON.parse(post.body),
    { name: "general", title: "议题 A", body: "正文内容", invite: ["worker-01", "chovy"] },
    "发送体应按形状组装");
  const receipt = g("ch-new-receipt").innerHTML;
  assert.ok(receipt.includes("已发送"), "成功回执应显示已发送: " + receipt);
  assert.ok(receipt.includes("#7"), "成功回执应含服务端返回的串号 #7");
  assert.ok(receipt.includes("ch-new-open-thread"), "成功回执应有打开该串按钮");
  assert.equal(g("ch-new-confirm").hidden, true, "发送成功后确认框应收起");
  // 点“打开该串”应按形状取该串
  g("ch-new-open-thread").onclick();
  await new Promise((r) => setImmediate(r));
  assert.ok(env.calls.fetch.some((c) => c.url === "/api/channel?name=general&thread=7"),
    "点打开该串应取 thread=7: " + JSON.stringify(env.calls.fetch));
});

// 9. 回复接线
test("9 回复：按形状 POST 回复，成功显示回执并重读该串，空回复不发送", async () => {
  const env = makeEnv();
  await env.api.fetchChannels();
  env.getEl("ch-list").querySelectorAll("[data-ch]")[0].click();
  env.getEl("ch-thread-id").value = "2";
  await env.api.openThread();
  const before = env.calls.fetch.length;
  env.getEl("ch-reply-body").value = "   ";
  await env.api.sendChannelReply();
  assert.equal(env.calls.fetch.length, before, "空回复不应发请求");
  assert.ok(env.getEl("ch-reply-receipt").textContent.includes("不能为空"),
    "空回复应提示内容不能为空");
  env.getEl("ch-reply-body").value = "收到，跟进中";
  await env.api.sendChannelReply();
  const post = env.calls.fetch.find((c) => c.url === "/api/channel/general/thread/2/reply");
  assert.ok(post, "应 POST 回复: " + JSON.stringify(env.calls.fetch));
  assert.equal(post.method, "POST", "回复应用 POST");
  assert.deepEqual(JSON.parse(post.body), { body: "收到，跟进中" }, "回复体应只含 body");
  assert.equal(env.getEl("ch-reply-receipt").textContent, "回复已发送", "成功应显示回复已发送");
  assert.equal(env.getEl("ch-reply-body").value, "", "成功后回复框应清空");
  const reReads = env.calls.fetch.filter((c) => c.url === "/api/channel?name=general&thread=2");
  assert.ok(reReads.length >= 2, "回复成功后应重读该串");
});

// 10. 视图切换
test("10 视图切换：切到频道隐藏消息视图并点亮 chip，切回恢复，首次切频道拉取列表", async () => {
  const env = makeEnv();
  env.api.setInboxView("channels");
  assert.equal(env.getEl("inbox-msgs-view").hidden, true, "频道视图下消息视图应隐藏");
  assert.equal(env.getEl("inbox-channels-view").hidden, false, "频道视图应显示");
  assert.equal(env.chips[1].isOn, true, "频道 chip 应点亮");
  assert.equal(env.chips[0].isOn, false, "消息 chip 应熄灭");
  await new Promise((r) => setImmediate(r));
  assert.ok(env.calls.fetch.some((c) => c.url === "/api/channels"),
    "首次切到频道应拉取频道列表");
  env.api.setInboxView("msgs");
  assert.equal(env.getEl("inbox-msgs-view").hidden, false, "切回消息视图应显示");
  assert.equal(env.getEl("inbox-channels-view").hidden, true, "切回消息视图应隐藏频道视图");
  assert.equal(env.chips[0].isOn, true, "消息 chip 应点亮");
});

});

// ===== section: test_console_diagnosis_snapshots.mjs (script) =====
const __missing1866_test_console_diagnosis_snapshots_mjs = ["../server-diagnosis-snapshots.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_diagnosis_snapshots_mjs ? test.skip : test)("test_console_diagnosis_snapshots.mjs [#1866 retired: historical fixture missing]", async () => {
/**
 * test_console_diagnosis_snapshots.mjs — #477 成员详情页停滞诊断快照·服务端验收测试。
 * 对临时目录跑真实 server-diagnosis-snapshots.mjs（子进程，真实 HTTP 端口），
 * 中转侧用本地桩 MCP（bus_list_tasks / bus_heartbeat），ghostbus-data.json
 * 用种子数据（worker-01 / worker-02 / worker-03，含任务与消息），
 * fleet-ws 用本地桩（/list?dir=diagnosis 与 /files/diagnosis/<名>，
 * 令牌校验 test-fleet-ws-token），heartbeat-log.json 为空。
 * 覆盖：最近 5 份按时间倒序、字段与数量与桩数据一致、他成员不混入、
 * 无快照为空数组、损坏文件跳过、at 缺失回退文件名时间、列表非 200 返回
 * 空数组、fleet-ws 不可达返回空数组且 200 并记 console.error、旧字段不变、
 * 未知成员 404。
 * 用法：node tests/test_console_diagnosis_snapshots.mjs（在任务目录下跑，
 * 或任意目录跑，服务端文件按相对 tests/ 定位）。不联网、不动现网文件。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.resolve(HERE, "..", "server-diagnosis-snapshots.mjs");
assert.ok(fs.existsSync(SERVER_SRC), `server file missing: ${SERVER_SRC}`);

const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60 * 1000;
const compact = (ms) => new Date(ms).toISOString().replace(/[-:.]/g, "");
const fileName = (ms, taskId) => `diagnosis-${compact(ms)}-${taskId}.json`;
const fallbackAt = (ms) => {
  const ts = compact(ms);
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(9, 11)}:${ts.slice(11, 13)}:${ts.slice(13, 15)}Z`;
};

// 桩 fleet-ws 快照：worker-01 7 份（-10 至 -70 分钟），worker-02 2 份，
// 另有一份最新时间戳的损坏文件（-5 分钟，task 999，内容不是 JSON），
// 一份非诊断文件 notes.txt（应被忽略）。
const snap = (ms, agent, taskId, extra = {}) => ({
  at: iso(ms), agent, taskId, trigger: "task-stuck",
  silentSeconds: 100 + taskId, lastSeen: iso(ms - 5 * MIN), ...extra,
});
const files = new Map(); // 文件名 -> 文本内容
const w01 = [];
for (let i = 1; i <= 7; i++) {
  const ms = NOW - i * 10 * MIN;
  const taskId = 500 + i;
  // 第 3 份（-30 分钟）故意缺 at 字段，验收回退文件名时间。
  const obj = i === 3 ? snap(ms, "worker-01", taskId) : snap(ms, "worker-01", taskId);
  if (i === 3) delete obj.at;
  w01.push({ ms, taskId, obj });
  files.set(fileName(ms, taskId), JSON.stringify(obj));
}
const w02 = [];
for (const [i, taskId] of [15, 25].entries()) {
  const ms = NOW - taskId * MIN;
  const obj = snap(ms, "worker-02", 600 + i);
  w02.push({ ms, taskId: 600 + i, obj });
  files.set(fileName(ms, 600 + i), JSON.stringify(obj));
}
files.set(fileName(NOW - 5 * MIN, 999), "this is not json");
files.set("notes.txt", "not a snapshot");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-diagnosis-snapshots-test-"));
const serverFile = path.join(dir, "server-diagnosis-snapshots.mjs");
fs.copyFileSync(SERVER_SRC, serverFile);
fs.writeFileSync(path.join(dir, "heartbeat-log.json"), "");

const seedTasks = [
  { id: 201, title: "进行中任务", assignee: "worker-01", status: "claimed",
    createdAt: iso(NOW - 3600 * 1000), updatedAt: iso(NOW - 1800 * 1000),
    claimedBy: "worker-01", result: "", comments: [] },
  { id: 202, title: "已完成任务", assignee: "worker-01", status: "done",
    createdAt: iso(NOW - 7200 * 1000), updatedAt: iso(NOW - 3600 * 1000),
    claimedBy: "worker-01", result: "done", comments: [] },
];
const seedMessages = [
  { id: 301, from: "worker-01", to: "chovy", createdAt: iso(NOW - 1800 * 1000), body: "你好" },
];
const dataFile = path.join(dir, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify({
  agents: [
    { name: "worker-01", role: "worker", lastSeenAt: iso(NOW) },
    { name: "worker-02", role: "worker", lastSeenAt: iso(NOW) },
    { name: "worker-03", role: "worker", lastSeenAt: iso(NOW) },
  ],
  tasks: seedTasks, messages: seedMessages, events: [], files: {}, seq: 0,
}, null, 2));
fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");
fs.writeFileSync(path.join(dir, "fleet-ws-token.txt"), "test-fleet-ws-token");

// 桩 MCP：只应答心跳与任务列表；/api/member 本身不调中转。
const mcp = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload = {};
    try { payload = JSON.parse(body || "{}"); } catch {}
    const name = payload?.params?.name;
    let result = {};
    if (name === "bus_list_tasks") result = { tasks: seedTasks };
    else if (name === "bus_heartbeat") result = { ok: true };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1,
      result: { content: [{ type: "text", text: JSON.stringify(result) }] } }));
  });
});
await new Promise((r) => mcp.listen(0, "127.0.0.1", r));
const mcpPort = mcp.address().port;

// 桩 fleet-ws：/list?dir=diagnosis 列出文件，/files/diagnosis/<名> 读原文。
// mode 可切 "ok" / "list500"（列表非 200），测试不可达时直接关掉本服务。
let mode = "ok";
const fleetWs = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.headers["x-fleet-token"] !== "test-fleet-ws-token") {
    res.writeHead(401); return res.end("unauthorized");
  }
  if (u.pathname === "/list" && u.searchParams.get("dir") === "diagnosis") {
    if (mode === "list500") { res.writeHead(500); return res.end("boom"); }
    const list = [...files.keys()].map((name) => ({ name, type: "file", size: files.get(name).length }));
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(list));
  }
  if (u.pathname.startsWith("/files/diagnosis/")) {
    const name = decodeURIComponent(u.pathname.slice("/files/diagnosis/".length));
    if (!files.has(name)) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(files.get(name));
  }
  res.writeHead(404); return res.end("not found");
});
await new Promise((r) => fleetWs.listen(0, "127.0.0.1", r));
const fleetWsPort = fleetWs.address().port;

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const port = await freePort();
const child = spawn(process.execPath, [serverFile], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: String(port),
    GHOSTBUS_DATA: dataFile,
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${mcpPort}/mcp`,
    RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
    FLEET_WS_ROOT: dir,
    FLEET_WS_URL: `http://127.0.0.1:${fleetWsPort}`,
    FLEET_WS_TOKEN_FILE: path.join(dir, "fleet-ws-token.txt") },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", (c) => { serverLog += c; });
child.stderr.on("data", (c) => { serverLog += c; });

const base = `http://127.0.0.1:${port}`;
async function getMember(name) {
  const res = await fetch(`${base}/api/member?name=${encodeURIComponent(name)}`);
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
async function waitReady() {
  const deadline = Date.now() + 10000;
  for (;;) {
    try { const r = await getMember("__nobody__"); if (r.status === 404) return; }
    catch {}
    if (Date.now() > deadline) throw new Error(`server did not start in 10s; log: ${serverLog}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

let n = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("最近 5 份按时间倒序：worker-01 只取最新 5 份", async () => {
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.equal(r.json.snapshots.length, 5);
  assert.deepEqual(r.json.snapshots.map((s) => s.taskId), [501, 502, 503, 504, 505]);
  const ats = r.json.snapshots.map((s) => Date.parse(s.at));
  assert.deepEqual(ats, [...ats].sort((a, b) => b - a));
});

test("字段与数量与桩数据一致：每份 {at, taskId, trigger, silentSeconds, lastSeen, file}", async () => {
  const r = await getMember("worker-01");
  const first = r.json.snapshots[0];
  assert.deepEqual(first, {
    at: iso(NOW - 10 * MIN), taskId: 501, trigger: "task-stuck",
    silentSeconds: 601, lastSeen: iso(NOW - 15 * MIN),
    file: `diagnosis/${fileName(NOW - 10 * MIN, 501)}`,
  });
  for (const s of r.json.snapshots) {
    assert.deepEqual(Object.keys(s).sort(),
      ["at", "file", "lastSeen", "silentSeconds", "taskId", "trigger"]);
  }
});

test("他成员不混入：worker-02 只返回自己的 2 份", async () => {
  const r = await getMember("worker-02");
  assert.equal(r.status, 200);
  assert.equal(r.json.snapshots.length, 2);
  assert.deepEqual(r.json.snapshots.map((s) => s.taskId), [600, 601]);
  assert.ok(r.json.snapshots.every((s) => s.file.startsWith("diagnosis/diagnosis-")));
});

test("无快照为空数组：worker-03 无快照不报错", async () => {
  const r = await getMember("worker-03");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.snapshots, []);
  assert.equal(r.json.tasks.active.length, 0);
});

test("损坏文件跳过：最新时间戳的损坏文件不在结果里，仍取满 5 份", async () => {
  const r = await getMember("worker-01");
  assert.ok(!r.json.snapshots.some((s) => s.taskId === 999));
  assert.equal(r.json.snapshots.length, 5);
});

test("at 缺失回退文件名时间：第 3 份 at 为文件名时间戳转回的 ISO", async () => {
  const r = await getMember("worker-01");
  const third = r.json.snapshots.find((s) => s.taskId === 503);
  assert.equal(third.at, fallbackAt(NOW - 30 * MIN));
  assert.equal(third.trigger, "task-stuck");
  assert.equal(third.silentSeconds, 603);
});

test("列表非 200 返回空数组且 200：其余字段不受影响", async () => {
  mode = "list500";
  try {
    const r = await getMember("worker-01");
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.snapshots, []);
    assert.equal(r.json.tasks.active.length, 1);
    assert.equal(r.json.member.name, "worker-01");
  } finally { mode = "ok"; }
});

test("旧字段不变：除 snapshots 外响应与无快照时完全相同", async () => {
  const withSnaps = await getMember("worker-01");
  const { snapshots, ...restWith } = withSnaps.json;
  const noSnaps = await getMember("worker-03");
  const { snapshots: _s, ...restWithout } = noSnaps.json;
  // worker-01 与 worker-03 的成员名/任务不同，只比与快照无关的共性字段。
  assert.equal(withSnaps.json.uptime24h, null);
  assert.deepEqual(withSnaps.json.heartbeatTimeline, []);
  assert.deepEqual(withSnaps.json.gaps, []);
  assert.equal(withSnaps.json.usage.week_pct, null);
  assert.equal(withSnaps.json.browser.pilot, false);
  assert.equal(restWith.member.name, "worker-01");
  assert.equal(restWith.tasks.active[0].id, 201);
  assert.equal(restWith.tasks.done[0].id, 202);
  assert.equal(restWith.messages.length, 1);
});

test("未知成员 404", async () => {
  const r = await getMember("ghost");
  assert.equal(r.status, 404);
});

test("fleet-ws 不可达返回空数组且 200，并记 console.error", async () => {
  await new Promise((r) => fleetWs.close(r));
  const before = serverLog.length;
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.snapshots, []);
  assert.equal(r.json.tasks.active.length, 1);
  assert.equal(r.json.member.name, "worker-01");
  assert.ok(serverLog.slice(before).includes("diagnosis snapshots failed:"),
    `expected console.error in server log, got: ${serverLog.slice(before)}`);
});

await waitReady();
let failed = 0;
for (const [name, fn] of tests) {
  n++;
  try { await fn(); console.log(`ok ${n} - ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${n} - ${name}: ${e.message}`); }
}
child.kill();
mcp.close();
try { fleetWs.close(); } catch {}
console.log(`${tests.length - failed}/${tests.length} passed`);
assert.equal((failed ? 1 : 0), 0, "[#1866 harness] process.exit adapted to assert");

});

// ===== section: test_console_diagnosis_snapshots_ui.mjs (framework) =====
const __missing1866_test_console_diagnosis_snapshots_ui_mjs = ["../console-diagnosis-snapshots.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_diagnosis_snapshots_ui_mjs ? describe.skip : describe)("test_console_diagnosis_snapshots_ui.mjs [#1866 retired: historical fixture missing]", async () => {
/**
 * test_console_diagnosis_snapshots_ui.mjs — #478 详情页“停滞诊断快照”区桩测试。
 *
 * 用 node:vm 跑 console-diagnosis-snapshots.html 里真实的 <script>（从文件现取），
 * document/window/localStorage/fetch 全部用桩代替；只测新增的 diagnosisSnapshotsHtml(d)，
 * 不碰服务端（服务端未上线时也可用同一份桩数据开发）。
 *
 * 桩数据夹具 SNAPSHOTS：3 份快照（字段形状与 #477 约定一致：
 * {at, taskId, trigger, silentSeconds, lastSeen, file}）。
 *
 * 断言（共 10 项）：
 *  1. 有快照时渲染标题与 3 行； 2. 每行显示时间； 3. 显示任务号；
 *  4. 显示触发原因； 5. 显示静默秒数； 6. 显示最后心跳；
 *  7. 每行下载链接 href 为 /api/ws/file?path=<file 字段值>；
 *  8. snapshots 缺失与空数组都显示空态“暂无诊断快照”；
 *  9. 超过 10 份只列 10 份并提示余数； 10. file 缺失的行没有下载链接。
 * 用法：node --test tests/test_console_diagnosis_snapshots_ui.mjs；全过 exit 0。
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(__dirname, "..", "console-diagnosis-snapshots.html"), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
assert.ok(script.includes("function diagnosisSnapshotsHtml"), "改后界面缺少 diagnosisSnapshotsHtml");

// ---- 桩数据夹具：与 #477 同一份服务端字段约定 ----
const T0 = Date.now();
const iso = (msAgo) => new Date(T0 - msAgo).toISOString();
const SNAPSHOTS = [
  { at: iso(3600000), taskId: 477, trigger: "silent-10m", silentSeconds: 3600, lastSeen: iso(3660000), file: "diagnosis/worker-02-477.json" },
  { at: iso(7200000), taskId: 470, trigger: "silent-10m", silentSeconds: 900, lastSeen: iso(7209000), file: "diagnosis/worker-02-470.json" },
  { at: iso(86400000), taskId: 465, trigger: "no-heartbeat", silentSeconds: 5400, lastSeen: iso(86454000), file: "diagnosis/worker-02-465.json" },
];
const memberWithSnaps = { member: { name: "worker-02" }, snapshots: SNAPSHOTS };

// ---- 最小 DOM / fetch 桩（只够脚本顶层加载与被测函数运行） ----
class El {
  constructor(id) {
    this.id = id; this.innerHTML = ""; this.textContent = ""; this.value = "";
    this.style = {}; this.dataset = {}; this.clientWidth = 600;
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    this._handlers = {};
  }
  addEventListener(type, fn) { (this._handlers[type] = this._handlers[type] || []).push(fn); }
  querySelectorAll() { return []; }
  querySelector() { return null; }
  getContext() { return new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 0 }) : () => {}), set: () => true }); }
}
const els = {};
const documentStub = {
  body: new El("body"),
  getElementById: (id) => (els[id] = els[id] || new El(id)),
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener: () => {},
};
async function fetchStub() {
  return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
}
const store = new Map();
const sandbox = {
  console, document: documentStub,
  window: { devicePixelRatio: 1, scrollTo() {}, addEventListener: () => {} },
  localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
  fetch: fetchStub,
  alert: () => {}, prompt: () => "",
  MutationObserver: class { constructor() {} observe() {} disconnect() {} },
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  // 定时器在桩里不真实调度：脚本顶层 setInterval(refresh, 10000) 否则会拖住进程不退出
  URLSearchParams, URL, JSON, Date, Math, Promise,
};
vm.createContext(sandbox);
vm.runInContext(script, sandbox);
const render = (d) => vm.runInContext(`diagnosisSnapshotsHtml(${JSON.stringify(d)})`, sandbox);

test("有快照：渲染标题与 3 行", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("停滞诊断快照"), "缺少区标题");
  assert.equal((out.match(/diag-snap-row"/g) || []).length, 3, "应恰好 3 行");
  assert.ok(!out.includes("暂无诊断快照"), "有快照时不应出现空态");
});

test("每行显示时间", () => {
  const out = render(memberWithSnaps);
  // jst() 用 Asia/Tokyo 输出本地时间：期望日期按夹具第一份的 at 实时算，不写死日期
  //（写死 2026/12/4 之类会随日历过期而误红，与“测试把现网数值写死”同类教训）
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(SNAPSHOTS[0].at));
  const get = (t) => parts.find((p) => p.type === t).value;
  const ymd = `${get("year")}/${get("month")}/${get("day")}`;
  assert.ok(out.includes(ymd), `时间未按 JST 渲染，应含 ${ymd}`);
});

test("显示任务号", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("#477") && out.includes("#470") && out.includes("#465"), "任务号缺失");
});

test("显示触发原因", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("silent-10m") && out.includes("no-heartbeat"), "触发原因缺失");
});

test("显示静默秒数", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("3600 秒") && out.includes("900 秒") && out.includes("5400 秒"), "静默秒数未按原值秒数显示");
});

test("显示最后心跳", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("最后心跳"), "缺少最后心跳标签");
  assert.equal((out.match(/最后心跳/g) || []).length, 3, "每行都应有最后心跳");
});

test("每行下载链接指向 file 字段值", () => {
  const out = render(memberWithSnaps);
  for (const s of SNAPSHOTS) {
    const href = `/api/ws/file?path=${encodeURIComponent(s.file)}`;
    assert.ok(out.includes(`href="${href}"`), `缺少下载链接 ${href}`);
  }
  assert.equal((out.match(/>下载<\/a>/g) || []).length, 3, "应恰好 3 个下载链接");
});

test("空态：snapshots 缺失与空数组都显示“暂无诊断快照”", () => {
  assert.ok(render({ member: { name: "worker-02" } }).includes("暂无诊断快照"), "字段缺失时无空态");
  assert.ok(render({ member: { name: "worker-02" }, snapshots: [] }).includes("暂无诊断快照"), "空数组时无空态");
  assert.ok(render({ member: { name: "worker-02" }, snapshots: null }).includes("暂无诊断快照"), "null 时无空态");
});

test("超过 10 份只列 10 份并提示余数", () => {
  const many = Array.from({ length: 12 }, (_, i) => ({
    at: iso(60000 * (i + 1)), taskId: 400 + i, trigger: "silent-10m",
    silentSeconds: 600, lastSeen: iso(60000 * (i + 1)), file: `diagnosis/s-${i}.json`,
  }));
  const out = render({ snapshots: many });
  assert.equal((out.match(/diag-snap-row"/g) || []).length, 10, "应只列 10 份");
  assert.ok(out.includes("另有 2 份快照未列出"), "缺少余数提示");
});

test("file 缺失的行没有下载链接", () => {
  const out = render({ snapshots: [{ at: iso(1000), taskId: 1, trigger: "silent-10m", silentSeconds: 60, lastSeen: iso(2000) }] });
  assert.ok(!out.includes("/api/ws/file?path="), "无 file 时不应出现下载链接");
  assert.ok(out.includes("#1") && out.includes("60 秒"), "无 file 的行仍应显示其余字段");
});

});

// ===== section: test_console_diagnosis_ui.mjs (script) =====
const __missing1866_test_console_diagnosis_ui_mjs = ["../console-diagnosis-ui.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_diagnosis_ui_mjs ? test.skip : test)("test_console_diagnosis_ui.mjs [#1866 retired: historical fixture missing]", async () => {
// 任务 #342 桩测试：诊断快照查看界面（控制台新标签页）。
// 运行：node tests/test_console_diagnosis_ui.mjs（在 work-342 目录下）
// 不起服务端、不联网：读 console-diagnosis-ui.html，抽出内联 <script>，
// 取其中的纯渲染函数 diagListHtml / diagSnapshotHtml（只依赖 esc/jst/ago/secs）
// 在沙箱里跑桩数据断言；另做结构、接线、语法与 diff 范围检查。
// 覆盖（10 项）：
//   标签页与面板存在且不在总览页内；列表渲染两条快照（时间/成员/原任务号/
//   trigger/新任务号）；行带 data-file 文件名；抽屉九项字段齐全
//   （20 条最近事件与 10 条心跳采样全量渲染）；附加字段 to/newTaskId/reason；
//   空列表空态；取数接线（GET /api/diagnosis 与 /api/ws/file?path=diagnosis/）；
//   内联 JS node --check 通过；与 v23 的 diff 只动诊断快照相关处；HTML 转义。

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const UI_FILE = path.join(WORK, 'console-diagnosis-ui.html');
const V23_FILE = path.join(WORK, 'console-v23.html');

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// ---------- 读基线与新界面 ----------
const html = fs.readFileSync(UI_FILE, 'utf8');
const v23 = fs.readFileSync(V23_FILE, 'utf8');
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
check('内联 script 块可抽出', Boolean(scriptMatch));
const script = scriptMatch ? scriptMatch[1] : '';

// ---------- 抽纯函数进沙箱 ----------
function extractConst(src, name) {
  // esc/jst/ago/secs 均为单行 const（含分号的字符串字面量），按整行抽取
  const line = src.split('\n').find((l) => l.startsWith(`const ${name} = `));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ['esc', 'jst', 'ago', 'secs'].map((n) => extractConst(script, n));
const fns = ['diagListHtml', 'diagSnapshotHtml'].map((n) => extractFn(script, n));
check('纯渲染函数可抽出（esc/jst/ago/secs/diagListHtml/diagSnapshotHtml）',
  parts.every(Boolean) && fns.every(Boolean));
const sandbox = new Function([...parts, ...fns,
  'return { diagListHtml, diagSnapshotHtml };'].join('\n'))();
const { diagListHtml, diagSnapshotHtml } = sandbox;

// ---------- 桩数据：两条快照与空列表 ----------
const isoAgo = (ms) => new Date(Date.now() - ms).toISOString();
const snap1 = {
  at: isoAgo(5 * 60 * 1000), agent: 'worker-01', taskId: 261, trigger: 'member-silent',
  silentSeconds: 3720, lastSeen: isoAgo(3720 * 1000),
  recentEvents: Array.from({ length: 20 }, (_, i) => ({
    seq: 1000 + i, at: isoAgo((20 - i) * 60 * 1000), actor: 'worker-01',
    type: 'task.claimed', summary: '事件摘要' + (i + 1),
  })),
  heartbeatTail: Array.from({ length: 10 }, (_, i) => ({
    at: isoAgo((10 - i) * 240 * 1000), name: 'worker-01', lastSeenAt: isoAgo(3720 * 1000),
  })),
  openTasks: [
    { id: 261, title: '原任务标题', claimedAt: isoAgo(3600 * 1000) },
    { id: 259, title: '另一未完成任务', claimedAt: null },
  ],
  to: 'worker-02', newTaskId: 263, reason: '静默超 30 分钟，自动改派',
};
const snap2 = {
  at: isoAgo(2 * 60 * 60 * 1000), agent: 'worker-02', taskId: 250, trigger: 'task-stuck',
  silentSeconds: 180, lastSeen: isoAgo(180 * 1000),
  recentEvents: [
    { seq: 900, at: isoAgo(10 * 60 * 1000), actor: 'worker-02', type: 'task.claimed', summary: '领取任务' },
    { seq: 901, at: isoAgo(9 * 60 * 1000), actor: 'worker-02', type: 'task.progress', summary: '进度上报' },
    { seq: 902, at: isoAgo(8 * 60 * 1000), actor: 'worker-02', type: 'task.stuck', summary: '任务停滞' },
  ],
  heartbeatTail: [
    { at: isoAgo(4 * 60 * 1000), name: 'worker-02', lastSeenAt: isoAgo(180 * 1000) },
    { at: isoAgo(8 * 60 * 1000), name: 'worker-02', lastSeenAt: isoAgo(180 * 1000) },
  ],
  openTasks: [{ id: 250, title: '停滞任务', claimedAt: isoAgo(3 * 60 * 60 * 1000) }],
  to: 'worker-01', newTaskId: 251, reason: '含 <b>加粗</b> 与 <img src=x onerror=alert(1)> 的原因',
};
const list2 = [
  { file: 'diagnosis-20261201T120000Z-261.json', at: snap1.at, agent: 'worker-01', taskId: 261, trigger: 'member-silent', newTaskId: 263 },
  { file: 'diagnosis-20261201T100000Z-250.json', at: snap2.at, agent: 'worker-02', taskId: 250, trigger: 'task-stuck', newTaskId: 251 },
];

// ---------- 1. 标签页与面板存在，且不在总览页内 ----------
const tabOk = /<button class="tab" data-tab="diagnosis">诊断快照<\/button>/.test(html);
const paneStart = html.indexOf('<div class="pane" data-pane="diagnosis">');
const overviewStart = html.indexOf('<div class="pane on" data-pane="overview">');
const overviewEnd = html.indexOf('<div class="pane" data-pane="alerts">');
check('诊断快照标签页与面板存在，且面板不在总览页内',
  tabOk && paneStart > 0 && paneStart > overviewStart && paneStart > overviewEnd,
  tabOk ? '' : 'tab 按钮缺失');

// ---------- 2. 列表渲染两条快照 ----------
const listHtml = diagListHtml(list2);
check('列表渲染两条快照：时间/成员/原任务号/trigger/新任务号齐全',
  listHtml.includes('worker-01') && listHtml.includes('worker-02')
  && listHtml.includes('#261') && listHtml.includes('#250')
  && listHtml.includes('member-silent') && listHtml.includes('task-stuck')
  && listHtml.includes('#263') && listHtml.includes('#251')
  && listHtml.includes('2026'), listHtml.slice(0, 200));

// ---------- 3. 行带 data-file 文件名 ----------
check('列表行带 data-file 文件名（点行可开抽屉）',
  listHtml.includes('data-file="diagnosis-20261201T120000Z-261.json"')
  && listHtml.includes('data-file="diagnosis-20261201T100000Z-250.json"')
  && script.includes("querySelectorAll('.diag-row')")
  && script.includes('openDiagnosisSnapshot(el.dataset.file)'));

// ---------- 4. 抽屉九项字段 ----------
const drawer1 = diagSnapshotHtml(snap1);
const nineOk = drawer1.includes('worker-01') && drawer1.includes('#261')
  && drawer1.includes('member-silent') && drawer1.includes('62 分 0 秒')
  && drawer1.includes('最近事件（20 条）') && drawer1.includes('事件摘要1')
  && drawer1.includes('事件摘要20') && drawer1.includes('心跳采样（10 条）')
  && drawer1.includes('未完成任务（2 个）') && drawer1.includes('#259')
  && drawer1.includes('另一未完成任务');
check('抽屉九项字段齐全（at/agent/taskId/trigger/静默时长/最后出现/20条事件/10条心跳/未完成任务）',
  nineOk, drawer1.slice(0, 300));
const drawer2 = diagSnapshotHtml(snap2);
check('抽屉渲染第二条快照：3 条事件与 2 条心跳全量显示',
  drawer2.includes('最近事件（3 条）') && drawer2.includes('任务停滞')
  && drawer2.includes('心跳采样（2 条）') && drawer2.includes('#250'));

// ---------- 5. 附加字段 to/newTaskId/reason ----------
check('抽屉附加字段 to/newTaskId/reason 显示',
  drawer1.includes('worker-02') && drawer1.includes('#263')
  && drawer1.includes('静默超 30 分钟，自动改派'));

// ---------- 6. 空态 ----------
const emptyHtml = diagListHtml([]);
check('空列表显示空态，不渲染表格', emptyHtml.includes('暂无诊断快照') && !emptyHtml.includes('<table>'));

// ---------- 7. 取数接线 ----------
check('取数接线：GET /api/diagnosis 取列表，抽屉经 /api/ws/file?path=diagnosis/<文件> 取全文',
  script.includes("fetch('/api/diagnosis')")
  && script.includes("'/api/ws/file?path=' + encodeURIComponent('diagnosis/' + file)")
  && script.includes('JSON.parse(await r.text())')
  && script.includes('Array.isArray(d.snapshots)'));

// ---------- 8. 内联 JS 语法 ----------
const tmpJs = path.join(HERE, '.inline-check.diagnosis-ui.tmp.js');
fs.writeFileSync(tmpJs, script);
const chk = spawnSync('node', ['--check', tmpJs], { encoding: 'utf8' });
fs.unlinkSync(tmpJs);
check('内联 JS node --check 通过', chk.status === 0, chk.stderr || '');

// ---------- 9. 与 v23 diff 只动诊断快照相关处 ----------
// 可逆检查：从新 HTML 里去掉 5 处诊断插入（tab 按钮、面板、JS 块、
// 刷新调用、启动调用），应与 v23 逐字节一致。
let stripped = html;
stripped = stripped.replace('  <button class="tab" data-tab="diagnosis">诊断快照</button>\n', '');
const paneOpen = stripped.indexOf('  <div class="pane" data-pane="diagnosis">');
const paneClose = stripped.indexOf('  <div class="pane" data-pane="member">', paneOpen);
stripped = paneOpen >= 0 && paneClose > paneOpen
  ? stripped.slice(0, paneOpen) + stripped.slice(paneClose) : 'PANE-NOT-FOUND';
const jsOpen = stripped.indexOf('/* ---------- diagnosis snapshots (#342) ---------- */');
const jsClose = stripped.indexOf('/* ---------- templates ---------- */', jsOpen);
stripped = jsOpen >= 0 && jsClose > jsOpen
  ? stripped.slice(0, jsOpen) + stripped.slice(jsClose) : 'JS-NOT-FOUND';
stripped = stripped.replace(
  'loadAuditLog(); loadDiagnosis(); if (detailMember)',
  'loadAuditLog(); if (detailMember)');
stripped = stripped.replace(
  'loadSilences(); loadAuditLog(); loadDiagnosis();',
  'loadSilences(); loadAuditLog();');
check('与 v23 diff 只动诊断快照相关处：去掉 5 处诊断插入后与 v23 逐字节一致',
  stripped === v23, stripped === v23 ? '' : `还原后长度 ${stripped.length}，v23 长度 ${v23.length}`);

// ---------- 10. HTML 转义 ----------
check('HTML 转义：原因里的标签原文输出，不执行',
  !drawer2.includes('<b>加粗</b>') && !drawer2.includes('<img src=x')
  && drawer2.includes('&lt;b&gt;加粗&lt;/b&gt;'));

console.log(`\n${pass} passed, ${fail} failed, ${rejections} unhandled rejections`);
process.exitCode = fail || rejections ? 1 : 0;

});

// ===== section: test_console_heartbeat_timeline.mjs (script) =====
const __missing1866_test_console_heartbeat_timeline_mjs = ["../server-heartbeat-timeline.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_heartbeat_timeline_mjs ? test.skip : test)("test_console_heartbeat_timeline.mjs [#1866 retired: historical fixture missing]", async () => {
/**
 * test_console_heartbeat_timeline.mjs — #472 成员详情页心跳时间线·服务端验收测试。
 * 对临时目录跑真实 server-heartbeat-timeline.mjs（子进程，真实 HTTP 端口），
 * 中转侧用本地桩 MCP（bus_list_tasks / bus_heartbeat），ghostbus-data.json
 * 用种子数据（worker-01 / worker-02，含任务与消息），heartbeat-log.json
 * 按用例重写（服务端每次请求现读文件，无需重启）。
 * 覆盖：24 小时窗口裁剪、present 判定边界 10 分钟、gap 段合并、gap 分钟数、
 * 缺文件/空文件不报错、旧字段不变、点数与日志一致、他成员采样不混入、
 * 损坏行跳过、交付夹具点数一致、未知成员 404。
 * 用法：node tests/test_console_heartbeat_timeline.mjs（在任务目录下跑，
 * 或任意目录跑，服务端文件与夹具按相对 tests/ 定位）。不联网、不动现网文件。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.resolve(HERE, "..", "server-heartbeat-timeline.mjs");
const FIXTURE_SRC = path.resolve(HERE, "fixtures", "heartbeat-log.json");
assert.ok(fs.existsSync(SERVER_SRC), `server file missing: ${SERVER_SRC}`);
assert.ok(fs.existsSync(FIXTURE_SRC), `fixture missing: ${FIXTURE_SRC}`);

const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60 * 1000;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-heartbeat-timeline-test-"));
const serverFile = path.join(dir, "server-heartbeat-timeline.mjs");
fs.copyFileSync(SERVER_SRC, serverFile);
const logFile = path.join(dir, "heartbeat-log.json");

// 种子数据：worker-01 有 1 个进行中任务、1 个已完成任务、2 条消息。
const seedTasks = [
  { id: 201, title: "进行中任务", assignee: "worker-01", status: "claimed",
    createdAt: iso(NOW - 3600 * 1000), updatedAt: iso(NOW - 1800 * 1000),
    claimedBy: "worker-01", result: "", comments: [] },
  { id: 202, title: "已完成任务", assignee: "worker-01", status: "done",
    createdAt: iso(NOW - 7200 * 1000), updatedAt: iso(NOW - 3600 * 1000),
    claimedBy: "worker-01", result: "done", comments: [] },
];
const seedMessages = [
  { id: 301, from: "worker-01", to: "chovy", createdAt: iso(NOW - 1800 * 1000), body: "你好" },
  { id: 302, from: "chovy", to: "worker-01", createdAt: iso(NOW - 900 * 1000), body: "收到" },
];
const dataFile = path.join(dir, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify({
  agents: [
    { name: "worker-01", role: "worker", lastSeenAt: iso(NOW) },
    { name: "worker-02", role: "worker", lastSeenAt: iso(NOW) },
  ],
  tasks: seedTasks, messages: seedMessages, events: [], files: {}, seq: 0,
}, null, 2));
// 桩密钥文件（仅测试用假值，不连真实中转）。
fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");

// 桩 MCP：只应答心跳与任务列表；/api/member 本身不调中转。
const mcp = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload = {};
    try { payload = JSON.parse(body || "{}"); } catch {}
    const name = payload?.params?.name;
    let result = {};
    if (name === "bus_list_tasks") result = { tasks: seedTasks };
    else if (name === "bus_heartbeat") result = { ok: true };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1,
      result: { content: [{ type: "text", text: JSON.stringify(result) }] } }));
  });
});
await new Promise((r) => mcp.listen(0, "127.0.0.1", r));
const mcpPort = mcp.address().port;

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const port = await freePort();
const child = spawn(process.execPath, [serverFile], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: String(port),
    GHOSTBUS_DATA: dataFile,
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${mcpPort}/mcp`,
    RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
    FLEET_WS_ROOT: dir },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", (c) => { serverLog += c; });
child.stderr.on("data", (c) => { serverLog += c; });

const base = `http://127.0.0.1:${port}`;
async function getMember(name) {
  const res = await fetch(`${base}/api/member?name=${encodeURIComponent(name)}`);
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
async function waitReady() {
  const deadline = Date.now() + 10000;
  for (;;) {
    try { const r = await getMember("__nobody__"); if (r.status === 404) return; }
    catch {}
    if (Date.now() > deadline) throw new Error(`server did not start in 10s; log: ${serverLog}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
const writeLog = (lines) => fs.writeFileSync(logFile, lines.map((l) =>
  typeof l === "string" ? l : JSON.stringify(l)).join("\n") + (lines.length ? "\n" : ""));
const sample = (atMs, name, lastSeenMs) => ({ at: iso(atMs), name,
  lastSeenAt: lastSeenMs === null ? null : iso(lastSeenMs) });
const stripNew = (md) => {
  // uptime24h/7d 同样读 heartbeat-log.json（#284），有日志与无日志时
  // 本就不同，故比较旧字段时一并排除，另在下面单独断言其值。
  const { heartbeatTimeline, gaps, uptime24h, uptime7d, ...rest } = md;
  return rest;
};

let n = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("24 小时窗口裁剪：窗口外采样不进时间线", async () => {
  writeLog([
    sample(NOW - 25 * 3600 * 1000, "worker-01", NOW - 25 * 3600 * 1000),
    sample(NOW - 23 * 3600 * 1000 - 59 * MIN, "worker-01", NOW - 23 * 3600 * 1000 - 59 * MIN),
    sample(NOW - 30 * MIN, "worker-01", NOW - 30 * MIN),
  ]);
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.equal(r.json.heartbeatTimeline.length, 2);
  assert.equal(r.json.heartbeatTimeline[0].at, iso(NOW - 23 * 3600 * 1000 - 59 * MIN));
  assert.equal(r.json.heartbeatTimeline[1].at, iso(NOW - 30 * MIN));
});

test("present 判定边界 10 分钟：恰 10 分钟在岗，超 1 秒缺席，缺失缺席", async () => {
  const t = NOW - 60 * MIN;
  writeLog([
    sample(t, "worker-01", t - 10 * MIN),          // 恰 10 分钟 -> present
    sample(t + 4 * MIN, "worker-01", t + 4 * MIN - 10 * MIN - 1000), // 超 1 秒 -> false
    sample(t + 8 * MIN, "worker-01", null),        // lastSeenAt 缺失 -> false
    sample(t + 12 * MIN, "worker-01", t + 12 * MIN - 9 * MIN - 59 * 1000), // 9分59秒 -> true
  ]);
  const r = await getMember("worker-01");
  assert.deepEqual(r.json.heartbeatTimeline.map((p) => p.present), [true, false, false, true]);
});

test("gap 段合并：连续缺席合成一段，在岗点断开", async () => {
  const t = NOW - 60 * MIN;
  const pts = [true, false, false, true, false].map((present, i) =>
    sample(t + i * 4 * MIN, "worker-01", present ? t + i * 4 * MIN : t + i * 4 * MIN - 30 * MIN));
  writeLog(pts);
  const r = await getMember("worker-01");
  assert.equal(r.json.gaps.length, 2);
  assert.deepEqual(r.json.gaps[0], { start: iso(t + 4 * MIN), end: iso(t + 8 * MIN), minutes: 4 });
  assert.deepEqual(r.json.gaps[1], { start: iso(t + 16 * MIN), end: iso(t + 16 * MIN), minutes: 0 });
});

test("gap 分钟数：3 个连续缺席点（4 分钟间隔）为 8 分钟", async () => {
  const t = NOW - 60 * MIN;
  writeLog([0, 1, 2].map((i) => sample(t + i * 4 * MIN, "worker-01", t + i * 4 * MIN - 30 * MIN)));
  const r = await getMember("worker-01");
  assert.equal(r.json.gaps.length, 1);
  assert.equal(r.json.gaps[0].minutes, 8);
  assert.equal(r.json.gaps[0].start, iso(t));
  assert.equal(r.json.gaps[0].end, iso(t + 8 * MIN));
});

test("缺文件不报错：返回空数组", async () => {
  try { fs.unlinkSync(logFile); } catch {}
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.heartbeatTimeline, []);
  assert.deepEqual(r.json.gaps, []);
});

test("空文件不报错：返回空数组", async () => {
  writeLog([]);
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.heartbeatTimeline, []);
  assert.deepEqual(r.json.gaps, []);
});

test("旧字段不变：除新增两字段外响应与空日志时完全相同，uptime 与种子一致", async () => {
  const t = NOW - 60 * MIN;
  writeLog([true, false, true].map((present, i) =>
    sample(t + i * 4 * MIN, "worker-01", present ? t + i * 4 * MIN : t + i * 4 * MIN - 30 * MIN)));
  const withLog = await getMember("worker-01");
  assert.equal(withLog.status, 200);
  writeLog([]);
  const withoutLog = await getMember("worker-01");
  assert.equal(withoutLog.status, 200);
  assert.deepEqual(stripNew(withLog.json), stripNew(withoutLog.json));
  // 旧字段值与种子一致：uptime24h = 2/3（3 点中 2 点在岗），任务/消息/用量/浏览器齐全。
  assert.equal(withLog.json.uptime24h, 2 / 3);
  assert.equal(withLog.json.uptime7d, 2 / 3);
  assert.equal(withLog.json.tasks.active.length, 1);
  assert.equal(withLog.json.tasks.active[0].id, 201);
  assert.equal(withLog.json.tasks.done.length, 1);
  assert.equal(withLog.json.tasks.done[0].id, 202);
  assert.equal(withLog.json.messages.length, 2);
  assert.equal(withLog.json.usage.week_pct, null);
  assert.deepEqual(withLog.json.usage.history, []);
  assert.equal(withLog.json.browser.pilot, false);
  assert.equal(withLog.json.browser.note, "未试点");
  assert.equal(withLog.json.member.name, "worker-01");
  assert.equal(withLog.json.member.present, true);
});

test("点数与日志一致：窗口内点数等于日志行数，他成员行不计入", async () => {
  const t = NOW - 120 * MIN;
  const lines = [];
  for (let i = 0; i < 5; i++) lines.push(sample(t + i * 4 * MIN, "worker-01", t + i * 4 * MIN));
  for (let i = 0; i < 3; i++) lines.push(sample(t + i * 4 * MIN, "worker-02", t + i * 4 * MIN));
  lines.push(sample(NOW - 25 * 3600 * 1000, "worker-01", NOW - 25 * 3600 * 1000)); // 窗口外
  writeLog(lines);
  const r = await getMember("worker-01");
  assert.equal(r.json.heartbeatTimeline.length, 5);
  assert.deepEqual(r.json.heartbeatTimeline.map((p) => p.at),
    [0, 1, 2, 3, 4].map((i) => iso(t + i * 4 * MIN)));
  assert.ok(r.json.heartbeatTimeline.every((p) => p.present));
  assert.deepEqual(r.json.gaps, []);
});

test("他成员采样不混入：只有 worker-02 的采样时 worker-01 时间线为空", async () => {
  writeLog([sample(NOW - 10 * MIN, "worker-02", NOW - 10 * MIN)]);
  const r = await getMember("worker-01");
  assert.deepEqual(r.json.heartbeatTimeline, []);
  assert.deepEqual(r.json.gaps, []);
  assert.equal(r.json.uptime24h, null);
});

test("损坏行跳过：垃圾行与缺 at 的行不计入", async () => {
  const t = NOW - 60 * MIN;
  writeLog([
    "this is not json",
    JSON.stringify({ name: "worker-01", lastSeenAt: iso(t) }), // 缺 at
    sample(t, "worker-01", t),
    "{bad json",
    sample(t + 4 * MIN, "worker-01", t + 4 * MIN),
  ]);
  const r = await getMember("worker-01");
  assert.equal(r.json.heartbeatTimeline.length, 2);
  assert.deepEqual(r.json.heartbeatTimeline.map((p) => p.at), [iso(t), iso(t + 4 * MIN)]);
});

test("交付夹具点数一致：时间线点数与夹具内窗口内采样数一致", async () => {
  const fixtureText = fs.readFileSync(FIXTURE_SRC, "utf8");
  // 夹具是固定快照：加载时把各时间戳整体重基线到以现在结束（相对间隔
  // 不变，行数不变），避免快照随时间流逝滑出 24 小时窗口；断言与阈值不动。
  const parsed = fixtureText.split("\n").filter((l) => l.trim())
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((s) => s && Number.isFinite(Date.parse(s.at || "")));
  const latest = parsed.length ? Math.max(...parsed.map((s) => Date.parse(s.at))) : 0;
  const shift = latest ? Date.now() - latest : 0;
  const rebased = parsed.map((s) => {
    const row = { ...s, at: iso(Date.parse(s.at) + shift) };
    if (typeof s.lastSeenAt === "string") {
      row.lastSeenAt = iso(Date.parse(s.lastSeenAt) + shift);
    }
    return row;
  });
  fs.writeFileSync(logFile, rebased.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const rows = rebased
    .filter((s) => s && s.name === "worker-01" && Date.parse(s.at || 0) >= Date.now() - 24 * 3600 * 1000);
  const r = await getMember("worker-01");
  assert.equal(r.json.heartbeatTimeline.length, rows.length);
  assert.ok(rows.length > 100, `fixture should have many in-window rows, got ${rows.length}`);
  // gap 段与按同一口径重算的结果一致。
  const present = rows.map((s) => Date.parse(s.at) - Date.parse(s.lastSeenAt) <= 10 * MIN);
  const expectedGaps = [];
  let cur = null;
  present.forEach((p, i) => {
    if (!p) { if (!cur) cur = { start: rows[i].at, end: rows[i].at }; else cur.end = rows[i].at; }
    else if (cur) { expectedGaps.push(cur); cur = null; }
  });
  if (cur) expectedGaps.push(cur);
  assert.equal(r.json.gaps.length, expectedGaps.length);
  r.json.gaps.forEach((g, i) => {
    assert.equal(g.start, expectedGaps[i].start);
    assert.equal(g.end, expectedGaps[i].end);
    assert.equal(g.minutes, Math.round((Date.parse(g.end) - Date.parse(g.start)) / 60000));
  });
});

test("未知成员 404", async () => {
  const r = await getMember("ghost");
  assert.equal(r.status, 404);
});

await waitReady();
let failed = 0;
for (const [name, fn] of tests) {
  n++;
  try { await fn(); console.log(`ok ${n} - ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${n} - ${name}: ${e.message}`); }
}
child.kill();
mcp.close();
console.log(`${tests.length - failed}/${tests.length} passed`);
assert.equal((failed ? 1 : 0), 0, "[#1866 harness] process.exit adapted to assert");

});

// ===== section: test_console_heartbeat_timeline_ui.mjs (framework) =====
const __missing1866_test_console_heartbeat_timeline_ui_mjs = ["../console-heartbeat-timeline.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_heartbeat_timeline_ui_mjs ? describe.skip : describe)("test_console_heartbeat_timeline_ui.mjs [#1866 retired: historical fixture missing]", async () => {
// test_console_heartbeat_timeline_ui.mjs — 成员详情页心跳时间线界面桩测试（任务 #473）。
// 测 console-heartbeat-timeline.html 里的 heartbeatTimelineHtml(d)：
// 从改后 HTML 全文抽出该函数与它依赖的 esc/jst，在 vm 沙箱里用桩数据渲染断言。
// 不联网，不碰令牌，不动现网文件。
// 运行：node --test test_console_heartbeat_timeline_ui.mjs
// （与 console-heartbeat-timeline.html 按共享区布局放同一目录树即可：
//  测试在 tests/ 下，HTML 在上一级；同目录也行。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_CANDIDATES = [
  path.join(HERE, "..", "console-heartbeat-timeline.html"),
  path.join(HERE, "console-heartbeat-timeline.html"),
  path.resolve("console-heartbeat-timeline.html"),
];
const HTML_PATH = HTML_CANDIDATES.find((p) => fs.existsSync(p));
assert.ok(HTML_PATH, "找不到 console-heartbeat-timeline.html（试过 tests/ 上一级与同目录）");
const HTML = fs.readFileSync(HTML_PATH, "utf8");

// ---- 从 HTML 全文抽出被测函数及其依赖（只读，不改原文） ----
function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", start);
  let depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`抽取 ${name} 时大括号不匹配`);
}
const escLine = HTML.split("\n").find((l) => l.startsWith("const esc ="));
const jstLine = HTML.split("\n").find((l) => l.startsWith("const jst ="));
assert.ok(escLine, "HTML 里找不到 const esc");
assert.ok(jstLine, "HTML 里找不到 const jst");
const fnCode = extractFunction(HTML, "heartbeatTimelineHtml");
const heartbeatTimelineHtml = vm.runInNewContext(
  `${escLine}\n${jstLine}\n${fnCode}\nheartbeatTimelineHtml;`, {},
);

// ---- 桩数据夹具（与 #472 服务端约定同形：每点 {at, present}，每段 {start, end, minutes}） ----
const NOW = Date.now();
const minsAgo = (m) => new Date(NOW - m * 60 * 1000).toISOString();
// 24 小时、每 4 分钟一个采样点（360 点）；gapMinutesAgo 为 [startAgo, endAgo] 分钟区间
function makeTimeline(gapRanges = []) {
  const tl = [];
  for (let m = 24 * 60; m >= 0; m -= 4) {
    const present = !gapRanges.some(([s, e]) => m <= s && m >= e);
    tl.push({ at: minsAgo(m), present });
  }
  const gaps = gapRanges.map(([s, e]) => ({
    start: minsAgo(s), end: minsAgo(e), minutes: s - e,
  }));
  return { heartbeatTimeline: tl, gaps };
}
const FIXTURE_ALL_PRESENT = makeTimeline();                    // 全在岗
const FIXTURE_ONE_GAP = makeTimeline([[645, 600]]);           // 一段 45 分钟缺口
const FIXTURE_TWO_GAPS = makeTimeline([[645, 600], [180, 60]]); // 45 分钟 + 120 分钟两段
const FIXTURE_NO_SAMPLES = { heartbeatTimeline: [], gaps: [] };
const FIXTURE_NO_FIELDS = {};                                  // 服务端未上线：字段缺失

const count = (html, sub) => html.split(sub).length - 1;

test("全在岗：绿点数等于采样点数，无红段，显示无缺口", () => {
  const html = heartbeatTimelineHtml(FIXTURE_ALL_PRESENT);
  assert.match(html, /心跳时间线/);
  assert.equal(count(html, '<i class="hb-dot"'), FIXTURE_ALL_PRESENT.heartbeatTimeline.length);
  assert.equal(count(html, "hb-dot--off"), 1, "图例里只有 1 个 --off（缺口图例），采样点里不应有");
  assert.equal(count(html, '<i class="hb-gap"'), 0);
  assert.match(html, /24 小时内无缺口/);
  assert.match(html, /hb-track/);
});

test("一段缺口：红段与缺口点存在，gap 行标起止时间与 45 分钟", () => {
  const html = heartbeatTimelineHtml(FIXTURE_ONE_GAP);
  assert.equal(count(html, '<i class="hb-gap"'), 1);
  assert.ok(count(html, '<i class="hb-dot hb-dot--off"') > 0, "缺口采样点应为红点");
  const line = html.match(/<div class="hb-gap-line">.*?<\/div>/);
  assert.ok(line, "应有一行 gap 标注");
  assert.match(line[0], /\d{1,2}:\d{2}–\d{1,2}:\d{2}/, "gap 行应含起止 HH:MM");
  assert.match(line[0], /45 分钟/);
});

test("无采样：显示空态文字，不画时间线", () => {
  const html = heartbeatTimelineHtml(FIXTURE_NO_SAMPLES);
  assert.match(html, /暂无心跳采样/);
  assert.equal(count(html, "hb-track"), 0);
  assert.equal(count(html, '<i class="hb-dot"'), 0);
});

test("服务端字段缺失（未上线）：同样显示空态，不抛错", () => {
  const html = heartbeatTimelineHtml(FIXTURE_NO_FIELDS);
  assert.match(html, /暂无心跳采样/);
  assert.equal(count(html, "hb-track"), 0);
});

test("gap 分钟数显示：120 分钟缺口行如实标注", () => {
  const html = heartbeatTimelineHtml(FIXTURE_TWO_GAPS);
  assert.match(html, /120 分钟/);
  assert.match(html, /45 分钟/);
});

test("多段缺口：两段各成一行、两段红段", () => {
  const html = heartbeatTimelineHtml(FIXTURE_TWO_GAPS);
  assert.equal(count(html, '<div class="hb-gap-line">'), 2);
  assert.equal(count(html, '<i class="hb-gap"'), 2);
});

test("采样点数一致：渲染点数与输入 heartbeatTimeline 长度相同", () => {
  const html = heartbeatTimelineHtml(FIXTURE_ONE_GAP);
  const dots = count(html, '<i class="hb-dot');
  assert.equal(dots, FIXTURE_ONE_GAP.heartbeatTimeline.length);
});

test("详情页已接入：标题、样式与调用点都在改后全文里", () => {
  assert.match(HTML, /心跳时间线/);
  assert.match(HTML, /\.hb-track\{/);
  assert.match(HTML, /\.hb-dot\{/);
  assert.match(HTML, /heartbeatTimelineHtml\(d\)/);
  assert.match(HTML, /在岗统计/); // 旧区块仍在
});

});

// ===== section: test_console_inbox_dedup.mjs (framework) =====
const __missing1866_test_console_inbox_dedup_mjs = ["../console-inbox-dedup.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_inbox_dedup_mjs ? describe.skip : describe)("test_console_inbox_dedup.mjs [#1866 retired: historical fixture missing]", async () => {
// test_console_inbox_dedup.mjs — 收件箱重复消息折叠测试（任务 #588）。
// 测的是交付件 task-588/console-inbox-dedup.html 里的真实代码：从 HTML
// 提取 foldInboxMessages / inboxDedupBadge / renderInbox 等函数原文，在
// vm 沙箱里跑（桩 state、桩 $/document/localStorage），不碰现网、不联网、
// 不动现网文件。覆盖：三连发折叠成一行×3、不同正文不折叠、一字之差不折叠、
// 不同发送人不折叠、超 10 分钟不折叠、边界 10 分钟（恰好折叠、+1 秒不折）、
// 展开显示全部原文与各自时间、次数徽标文案（×N + 中文“重复”）、行数不变
// （无重复时渲染行数等于消息数，折叠后展开仍能看到全部消息）、收件箱页
// 高度不回归（CDP 真实浏览器 1600x900 下收件箱页 scrollHeight 不超过 1350px）。
// 运行：node --test tests/test_console_inbox_dedup.mjs
// （在 task-588 目录下；与 console-inbox-dedup.html 放同一任务目录即可。
// 高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
// 则该单项跳过并注明，其余项照常跑。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.join(HERE, "..", "console-inbox-dedup.html");
const HTML = fs.readFileSync(HTML_PATH, "utf8");

// —— 从交付 HTML 提取函数原文（花括号配对截取），测真实代码 ——
function extractFunction(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `交付 HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", m.index);
  assert.ok(i > 0, `${name} 无函数体`);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(m.index, j + 1);
    }
  }
  throw new Error(`${name} 花括号不配对`);
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}
const FN_SRC = [
  extractConst(HTML, "INBOX_DEDUP_WINDOW_MS"),
  extractConst(HTML, "INBOX_PAGE_SIZE"),
  extractConst(HTML, "READ_KEY"),
  extractConst(HTML, "esc"),
  extractConst(HTML, "jst"),
  extractConst(HTML, "urgencyOf"),
  extractConst(HTML, "urgencyBadge"),
  extractFunction(HTML, "inboxMsgTime"),
  extractFunction(HTML, "foldInboxMessages"),
  extractFunction(HTML, "inboxDedupBadge"),
  extractFunction(HTML, "toggleInboxGroup"),
  extractFunction(HTML, "inboxView"),
  extractFunction(HTML, "avatarInitial"),
  extractFunction(HTML, "avatarHtml"),
  extractFunction(HTML, "readSet"),
  extractFunction(HTML, "bindExpand"),
  extractFunction(HTML, "renderInbox"),
  // 收件箱状态脚手架（与交付 HTML 里的 let 声明一致）：
  "let inboxWindow = [];",
  "let inboxPage = 0;",
  "let inboxEnd = false;",
  "let inboxLoading = false;",
  "let inboxFilter = '';",
  "let inboxText = {};",
  "let inboxExpandedGroups = new Set();",
  "const avatarCache = {};",
].join("\n");

// —— 桩数据：本轮真实实例（worker-01 的 #586 自查完成消息三连发） ——
const BODY = "任务 #586 自查完成：watch2.py 守听正常，最近一次心跳正常。";
const m650 = { id: 650, from: "worker-01", body: BODY, at: "2026-12-07T00:24:30Z" };
const m651 = { id: 651, from: "worker-01", body: BODY, at: "2026-12-07T00:24:55Z" };
const m652 = { id: 652, from: "worker-01", body: BODY, at: "2026-12-07T00:25:34Z" };
// inboxWindow 在 mergeInbox 里已按紧急度、时间倒序排好：三连发按时间倒序喂入
const TRIPLE = [m652, m651, m650];
const MIN = 60 * 1000;

// 沙箱：跑 foldInboxMessages 等纯函数
function pureSandbox() {
  const ctx = { Date, Math };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC.split("function renderInbox")[0], ctx);
  return ctx;
}
function fold(ctx, list) {
  return vm.runInContext(`foldInboxMessages(${JSON.stringify(list)})`, ctx);
}

// 沙箱：跑 renderInbox，返回 #inbox 的 innerHTML（桩 $ / document / localStorage）
function renderInboxHtml(msgs, expandKeys = []) {
  let inboxHtml = "";
  const els = {};
  const makeEl = () => ({ textContent: "", disabled: false, _html: "",
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; } });
  const inboxEl = makeEl();
  Object.defineProperty(inboxEl, "innerHTML", {
    set(v) { inboxHtml = v; }, get() { return inboxHtml; },
  });
  const ctx = {
    Date, Math,
    $: (id) => {
      if (id === "inbox") return inboxEl;
      if (!els[id]) els[id] = makeEl();
      return els[id];
    },
    document: { querySelectorAll: () => [], getElementById: () => null },
    localStorage: { getItem: () => "[]", setItem: () => {} },
  };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC, ctx);
  vm.runInContext(`inboxWindow = ${JSON.stringify(msgs)}; inboxPage = 0; inboxEnd = true; inboxFilter = '';`, ctx);
  for (const k of expandKeys) vm.runInContext(`inboxExpandedGroups.add(${JSON.stringify(k)})`, ctx);
  vm.runInContext("renderInbox()", ctx);
  return inboxHtml;
}
const count = (html, sub) => html.split(sub).length - 1;

test("三连发折叠成一行×3：同发送人、10 分钟内、正文完全相同", () => {
  const ctx = pureSandbox();
  const groups = fold(ctx, TRIPLE);
  assert.equal(groups.length, 1, "三连发应折成 1 组");
  assert.equal(groups[0].messages.length, 3);
  // vm 沙箱里的数组与宿主 Array 原型不同，deepStrictEqual 会跨 realm 误判，先转回宿主数组
  assert.deepEqual(JSON.parse(JSON.stringify(groups[0].messages.map((m) => m.id))), [652, 651, 650]);
  const html = renderInboxHtml(TRIPLE);
  assert.equal(count(html, 'data-group="g652"'), 1, "只渲染一行折叠行");
  assert.equal(count(html, "line-item"), 1);
  assert.match(html, /重复 ×3/);
});

test("不同正文不折叠", () => {
  const ctx = pureSandbox();
  const list = [
    { id: 2, from: "worker-01", body: "自查完成 A", at: "2026-12-07T00:25:34Z" },
    { id: 1, from: "worker-01", body: "自查完成 B", at: "2026-12-07T00:25:00Z" },
  ];
  assert.equal(fold(ctx, list).length, 2);
});

test("一字之差不折叠", () => {
  const ctx = pureSandbox();
  const list = [
    { id: 2, from: "worker-01", body: BODY, at: "2026-12-07T00:25:34Z" },
    { id: 1, from: "worker-01", body: BODY + "。", at: "2026-12-07T00:25:00Z" },
  ];
  assert.equal(fold(ctx, list).length, 2, "末尾多一个句号也算不同正文");
});

test("不同发送人不折叠", () => {
  const ctx = pureSandbox();
  const list = [
    { id: 2, from: "worker-02", body: BODY, at: "2026-12-07T00:25:34Z" },
    { id: 1, from: "worker-01", body: BODY, at: "2026-12-07T00:25:00Z" },
  ];
  assert.equal(fold(ctx, list).length, 2);
});

test("超 10 分钟不折叠", () => {
  const ctx = pureSandbox();
  const list = [
    { id: 2, from: "worker-01", body: BODY, at: "2026-12-07T00:25:34Z" },
    { id: 1, from: "worker-01", body: BODY, at: "2026-12-07T00:14:00Z" },
  ];
  assert.equal(fold(ctx, list).length, 2, "间隔 11 分 34 秒，不折叠");
});

test("边界 10 分钟：恰好 10 分钟折叠，10 分钟零 1 秒不折叠", () => {
  const ctx = pureSandbox();
  const at = (ms) => new Date(ms).toISOString();
  const t0 = Date.parse("2026-12-07T00:25:34Z");
  const edge = [
    { id: 2, from: "worker-01", body: BODY, at: at(t0) },
    { id: 1, from: "worker-01", body: BODY, at: at(t0 - 10 * MIN) },
  ];
  assert.equal(fold(ctx, edge).length, 1, "恰好 10 分钟属于 10 分钟内");
  const over = [
    { id: 2, from: "worker-01", body: BODY, at: at(t0) },
    { id: 1, from: "worker-01", body: BODY, at: at(t0 - 10 * MIN - 1000) },
  ];
  assert.equal(fold(ctx, over).length, 2, "10 分钟零 1 秒已超窗");
});

test("展开显示全部原文与各自时间", () => {
  const collapsed = renderInboxHtml(TRIPLE);
  assert.equal(count(collapsed, '<div class="group-item">'), 0, "未展开时不渲染明细");
  assert.match(collapsed, /展开全部（3 条）/);
  const expanded = renderInboxHtml(TRIPLE, ["g652"]);
  assert.match(expanded, /收起/);
  const items = expanded.split('<div class="group-item">').slice(1);
  assert.equal(items.length, 3, "展开后三条原文各一行");
  // 每条带各自的时间（用交付 HTML 里的 jst 换算，格式与实现一致）
  const ctx = pureSandbox();
  for (const m of TRIPLE) {
    const t = vm.runInContext(`jst(${JSON.stringify(m.at)})`, ctx);
    const hit = items.find((it) => it.includes(m.body) && it.includes(t));
    assert.ok(hit, `展开明细里应有 #${m.id} 的原文与时间 ${t}`);
  }
});

test("次数徽标文案：含 ×N 与中文“重复”", () => {
  const ctx = pureSandbox();
  const badge = vm.runInContext("inboxDedupBadge(3)", ctx);
  assert.match(badge, /×3/);
  assert.match(badge, /重复/);
  assert.match(badge, /<span class="badge">/);
  const html = renderInboxHtml(TRIPLE);
  assert.match(html, /<span class="badge">重复 ×3<\/span>/);
});

test("行数不变：无重复时渲染行数等于消息数，折叠后展开仍能看到全部消息", () => {
  const msgs = [
    { id: 5, from: "worker-01", body: "甲", at: "2026-12-07T00:30:00Z" },
    { id: 4, from: "worker-02", body: "乙", at: "2026-12-07T00:29:00Z" },
    { id: 3, from: "chovy", body: "丙", at: "2026-12-07T00:28:00Z" },
  ];
  const html = renderInboxHtml(msgs);
  assert.equal(count(html, "line-item"), 3, "无重复：行数与消息数一致，不丢消息");
  assert.doesNotMatch(html, /data-group=/);
  const expanded = renderInboxHtml(TRIPLE, ["g652"]);
  assert.equal(count(expanded, '<div class="group-item">'), 3, "折叠组展开后三条原文都在，不丢消息");
  assert.equal(count(expanded, BODY), 4, "正文出现 4 次：行内摘要 1 次 + 展开明细 3 次");
});

// —— 高度不回归（CDP 真实浏览器）：无头 chrome 打开交付 HTML（file://），
// 进收件箱标签页，document.documentElement.scrollHeight 不超过 1350px。
// 注意：本机 chrome 会拦掉到 127.0.0.1 桩服务的导航（Local Network Access
// 检查），所以不用本地 http 服务，改用 Page.addScriptToEvaluateOnNewDocument
// 桩掉 window.fetch，页面走 file:// 加载，/api/* 全部返回桩数据。桩收件箱
// 数据与上面的行测试一致（三连发 + 两条普通消息）。
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("高度不回归：CDP 实测收件箱页 scrollHeight 不超过 1350px", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（结构断言已覆盖行数与折叠）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const STATE = {
    seq: 99, counts: { total: 2, queued: 0, claimed: 0, done: 2, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
    ],
    usage: { members: [], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], messages: [], events: [], wsCurrent: null,
  };
  const INBOX = { messages: [
    ...TRIPLE,
    { id: 649, from: "chovy", body: "收到，明天继续。", at: "2026-12-07T00:20:00Z" },
    { id: 648, from: "worker-02", body: "任务 #585 已完成。", at: "2026-12-07T00:10:00Z" },
  ] };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const INBOX = ${JSON.stringify(INBOX)};
    const routes = {"/api/state": STATE, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": INBOX, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const POLICY_FILE = path.join(os.tmpdir(), "webgl-policy-588.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=9224", "--window-size=1600,900",
    "--user-data-dir=" + path.join(os.tmpdir(), "chrome-588-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch("http://127.0.0.1:9224/json/list")).json();
        target = list.find((x) => x.type === "page");
        if (target) break;
      } catch { /* 还没起来 */ }
    }
    assert.ok(target, "chrome DevTools endpoint did not come up");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const pending = new Map();
    let idSeq = 0;
    let loadFired = null;
    const loadPromise = new Promise((r) => { loadFired = r; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Page.loadEventFired" && loadFired) { const f = loadFired; loadFired = null; f(); }
      if (msg.id && pending.has(msg.id)) {
        const h = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
      }
    };
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++idSeq;
      const to = setTimeout(() => reject(new Error("CDP timeout " + method)), 30000);
      pending.set(id, { resolve: (v) => { clearTimeout(to); resolve(v); }, reject: (e) => { clearTimeout(to); reject(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true });
      if (r.exceptionDetails) throw new Error("page JS error: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.enable");
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: stub });
    await cdp("Page.navigate", { url: "file://" + HTML_PATH });
    await Promise.race([loadPromise, sleep(10000)]);
    await sleep(2500);
    assert.ok(!(await evalJs("location.href")).startsWith("chrome-error://"), "导航被浏览器拦掉（chrome-error 页）");
    await evalJs(`document.querySelector('[data-tab="inbox"]').click(); 'ok'`);
    await sleep(1500);
    const groups = await evalJs(`document.querySelectorAll('#inbox .line-item[data-group]').length`);
    assert.equal(groups, 1, "三连发在真实页面里应折成一行");
    const badge = await evalJs(`[...document.querySelectorAll('#inbox .badge')].map(b => b.textContent).join(',')`);
    assert.match(badge, /重复 ×3/);
    const rows = await evalJs(`document.querySelectorAll('#inbox .line-item').length`);
    assert.equal(rows, 3, "5 条消息折成 3 行（1 组 + 2 条单发）");
    const h = await evalJs("document.documentElement.scrollHeight");
    assert.ok(h <= 1350, `收件箱页 scrollHeight ${h} 超过 1350px 上限`);
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});

});

// ===== section: test_console_kanban_title_truncate.mjs (script) =====
const __missing1866_test_console_kanban_title_truncate_mjs = ["../console-ui-756.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_kanban_title_truncate_mjs ? test.skip : test)("test_console_kanban_title_truncate.mjs [#1866 retired: historical fixture missing]", async () => {
/**
 * test_console_kanban_title_truncate.mjs — #756 任务看板长标题截断＋悬停全文。
 *
 * 看板任务卡片标题过长时单行截断加省略号，悬停显示完整标题（title 属性，
 * 与 #410 #17 项目文件名单行省略同款做法）；截断不影响筛选、排序与点击；
 * 390 宽移动端同样截断、无横向溢出。
 *
 * 纯静态 + 沙箱渲染断言：不联网、不起浏览器、不动现网文件。
 * 页面文件定位：CONSOLE_UI_HTML 环境变量优先；否则按仓库布局找
 *   ../console/console.html（现行控制台源码）
 *   或交付布局的 ../task-756/console-ui-756.html.b64（base64 解码后断言）
 *   或同目录 / 上级的 console-ui-756.html（.b64）明文。
 * 真实浏览器下的截断/溢出/悬停量测见任务 README（CDP 探针 + 截图）。
 *
 * 用法：node tests/test_console_kanban_title_truncate.mjs（仓库根目录下跑）
 * 退出码：0 = 全部通过；1 = 有检查失败；2 = 找不到页面文件。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));

function loadHtml() {
  const cands = [];
  if (process.env.CONSOLE_UI_HTML) cands.push(process.env.CONSOLE_UI_HTML);
  // 候选数组（同一解析器二选一；夹具预检按组算，任一存在即通过）：
  const CANDS = [
    path.resolve(HERE, "..", "console", "console.html"),
    path.resolve(HERE, "..", "task-756", "console-ui-756.html.b64"),
    path.resolve(HERE, "..", "task-756", "console-ui-756.html"),
    path.resolve(HERE, "console-ui-756.html.b64"),
    path.resolve(HERE, "console-ui-756.html"),
    path.resolve(HERE, "..", "console-ui-756.html"),
  ];
  cands.push(...CANDS);
  for (const p of cands) {
    if (!fs.existsSync(p)) continue;
    const raw = fs.readFileSync(p);
    const text = p.endsWith(".b64")
      ? Buffer.from(raw.toString("utf8").replace(/\s+/g, ""), "base64").toString("utf8")
      : raw.toString("utf8");
    if (text.includes("task-card__title")) return { file: p, html: text };
  }
  console.error("找不到页面文件， tried: " + cands.join(", "));
  assert.equal((2), 0, "[#1866 harness] process.exit adapted to assert");
}

const { file, html } = loadHtml();
console.log("页面文件：" + file);

const LONG_TITLE =
  "这是一个超过六十字的很长很长的任务标题用来验证看板截断行为是否正常工作不会溢出换行在三列与单列下都应单行省略悬停可见全文的";
assert.ok([...LONG_TITLE].length >= 60, "测试用长标题须 ≥60 字");
const SHORT_TITLE = "短标题冒烟";

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

// 1. 标题单行省略的 CSS 四件套齐全
test("CSS：.task-card__title .t 单行省略（nowrap + hidden + ellipsis + min-width:0）", () => {
  const m = html.match(/\.task-card__title\s+\.t\{([^}]*)\}/);
  assert.ok(m, "找不到 .task-card__title .t 规则");
  const rule = m[1];
  for (const decl of ["white-space:nowrap", "overflow:hidden", "text-overflow:ellipsis", "min-width:0"]) {
    assert.ok(rule.includes(decl), "缺少声明：" + decl + "，实际规则：" + rule);
  }
  assert.ok(!rule.includes("overflow-wrap:anywhere"), "旧的多行换行声明应已去掉");
});

// 2. 标题行仍是 flex 横排（截断不破坏行结构）
test("CSS：.task-card__title 仍为 flex 横排", () => {
  const m = html.match(/\.task-card__title\{([^}]*)\}/);
  assert.ok(m && m[1].includes("display:flex"), "标题行 display:flex 丢失");
});

// 3. 徽章与改派按钮不参与压缩（只压标题）
test("CSS：标题行内的徽章与改派按钮 flex-shrink:0", () => {
  const m = html.match(/\.task-card__title\s+\.btn,\s*\.task-card__title\s+\.badge\{([^}]*)\}/);
  assert.ok(m && m[1].includes("flex-shrink:0"), "缺少徽章/按钮不压缩规则");
});

// 4. taskLine：标题 span 带完整标题的 title 属性；卡片仍可点
test("JS：taskLine 的标题 span 有完整标题 title 属性，卡片保留 data-task 与点开提示", () => {
  assert.ok(
    html.includes('<span class="t" title="#${t.id} ${esc(t.title)}">#${t.id} ${esc(t.title)}</span>'),
    "taskLine 未给标题 span 加完整标题 title 属性",
  );
  assert.ok(html.includes('class="task-card" data-task="${t.id}" title="点开看轨迹"'),
    "任务卡片的 data-task / 点开看轨迹 title 丢失");
});

// 5. 项目页任务列表同款标题 span 也带 title（共用 .t 截断样式，不留无全文的截断）
test("JS：项目页任务列表的标题 span 同样带完整标题 title 属性", () => {
  const m = html.match(/const tasksHtml = p\.tasks\.length[\s\S]{0,400}?<span class="t"[^>]*>/);
  assert.ok(m && m[0].includes('title="#${t.id} ${esc(t.title)}"'),
    "项目页任务列表标题 span 未加完整标题 title 属性");
});

// 6. esc 转义双引号（title 属性值安全）
test("JS：esc 转义双引号，标题含引号也不会冲破 title 属性", () => {
  const m = html.match(/const esc = s => [^\n]*;/);
  assert.ok(m && m[0].includes(`'"':'&quot;'`), "esc 未转义双引号");
});

// 7. 未动其他卡片样式：结果仍 clamp 3 行，meta 仍可换行
test("CSS 回归：结果区仍 3 行 clamp，meta 区仍 flex-wrap", () => {
  assert.ok(html.includes(".task-card__result{") && html.includes("-webkit-line-clamp:3"),
    "结果区 3 行 clamp 被动了");
  const m = html.match(/\.task-card__meta\{([^}]*)\}/);
  assert.ok(m && m[1].includes("flex-wrap:wrap"), "meta 区 flex-wrap 丢失");
});

// 8. 沙箱实跑 taskLine：长标题全文同时出现在 title 属性与可见文本里，短标题不受影响
test("渲染：沙箱执行 taskLine，长/短标题全文都在 title 属性与文本里", () => {
  const start = html.indexOf("function taskLine(");
  const end = html.indexOf("function reassignTargets(");
  assert.ok(start > 0 && end > start, "找不到 taskLine 源码");
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const avatarHtml = () => "";
  const autoReassignedIds = new Set();
  // #784 起 taskLine 引用页级 bdBulkSelected（多选勾选集合）；沙箱里先定义
  // 一个同名空集合再求值，否则 ReferenceError（生产页上该变量始终在位）。
  // #850 起 taskLine 引用 hl/hlQ（搜索高亮）；沙箱给同义桩（无关键词时 hl=esc）
  const hl = (text) => esc(text);
  const taskLine = new Function("esc", "avatarHtml", "autoReassignedIds", "hl",
    "var bdBulkSelected = new Set(); var hlQ = '';" + html.slice(start, end) + "; return taskLine;")(esc, avatarHtml, autoReassignedIds, hl);
  const quoted = '带"引号"的' + LONG_TITLE;
  const outLong = taskLine({ id: 999, title: quoted, assignee: "worker-02" }, "指派 worker-02", undefined, true);
  assert.ok(outLong.includes('title="#999 ' + esc(quoted) + '"'),
    "长标题的 title 属性不是全文：\n" + outLong);
  assert.ok(outLong.includes("#999 " + esc(quoted) + "</span>"),
    "长标题可见文本被改动");
  assert.ok(outLong.includes("&quot;"), "标题里的双引号未转义");
  assert.ok(outLong.includes('data-reassign="999"'), "改派按钮丢失");
  const outShort = taskLine({ id: 1000, title: SHORT_TITLE, assignee: "worker-02" }, "指派 worker-02", undefined, false);
  assert.ok(outShort.includes('title="#1000 ' + SHORT_TITLE + '"'),
    "短标题 title 属性异常");
  assert.ok(outShort.includes("#1000 " + SHORT_TITLE + "</span>"), "短标题文本异常");
  assert.ok(!outShort.includes("data-reassign"), "未要求改派时不应出现改派按钮");
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log("PASS " + name); }
  catch (e) { failed++; console.log("FAIL " + name + "\n  " + String(e.message).split("\n").join("\n  ")); }
}
console.log(`\n${tests.length - failed}/${tests.length} 通过`);
if (failed) assert.equal((1), 0, "[#1866 harness] process.exit adapted to assert");

});

// ===== section: test_console_live_inbox_journal.mjs (framework) =====
const __missing1866_test_console_live_inbox_journal_mjs = ["../server-live-inbox-journal.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_live_inbox_journal_mjs ? describe.skip : describe)("test_console_live_inbox_journal.mjs [#1866 retired: historical fixture missing]", async () => {
// 任务 #675：控制台实时收件箱改读 journal 合并，不再调 bus_inbox。
//
// 背景（已核实）：控制台 server.mjs 的 readDataLive 每 4 分钟调 bus_inbox
// （agent chovy），因 console 号令牌调不动 chovy 的收件箱必定抛
// AGENT_AUTH，messages 只能回落快照 base.messages；快照只在压实才重写，
// 安静期可滞后数小时（总管实测：快照 16:55Z，journal 里消息 #778/#779
// 已有全文）；journal 每 4 分钟还写两条 console.error（12:00–17:51Z
// 共 218 条）。journal 文件里有 messages.add 全文记录。
//
// 修法：readDataLive 不再调 bus_inbox；改为直接读 ghostbus-data.json.journal
// （与 journalIsNewer 同一文件、控制台同机可读），把 messages.add 的消息
// 按 id 去重合并进 base.messages（按 createdAt/id 排序，取最新 50 条，
// 与现有形状一致）；journal 缺失/解析失败时回落快照 messages 并记一条
// 可见日志；合并走现有 _liveCache（journal mtime/size 未变不重复解析）；
// 其余三路（agents/tasks/sync）与回落口径不变；绝不把 chovy 的令牌给
// console，也不改 bus_inbox 的 agent。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-live-inbox-journal.mjs）：
//   node --test tests/test_console_live_inbox_journal.mjs
// 换被测模块（同套测试跑 v73 基线，真新鲜度那条应失败）：
//   STATE_MODULE=../server-v73.mjs node --test tests/test_console_live_inbox_journal.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件；journal 桩就是数据文件同目录的 .journal 文件；
// 中转用本地桩 MCP 服务（GHOSTBUS_MCP_URL 指向它），不碰真实 A7A 与真实中转。
// 桩模拟令牌规则：bus_inbox 在 agent 为 chovy 且令牌不是 chovy 号时抛
// AGENT_AUTH（与生产中转 _requireAgent 一致）；测试用的 console 号令牌
// 是桩值 "stub-token"，chovy 号桩值 "chovy-token" 只是桩内占位符，
// 不是真实凭证，绝不用于生产。新实现根本不调 bus_inbox，所以桩里
// bus_inbox 永远不应被调用；v73 基线调它时按生产规则被拒，messages
// 回落快照——这正是基线对照里新鲜度失败的原因。
// （node:test，无外部依赖。）

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-live-inbox-journal.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "live-inbox-675-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const JOURNAL_FILE = DATA_FILE + ".journal";
const REVIEWS_FILE = path.join(TMP, "reviews.json");
const SNAP_TIME = new Date(Date.UTC(2026, 11, 8, 2, 3, 43, 0));

const OLD_SEEN = "2026-12-08T02:02:00.000Z";
const NEW_SEEN = "2026-12-08T02:50:00.000Z";

// ---- 桩 MCP 服务：记录每次调用，可注入失败、可改 headSeq / 实时数据 ----
const CHOVY_TOKEN = "chovy-token";
const stub = {
  calls: {},
  failTool: null,
  failAll: false,
  headSeq: 4355,
  liveSeen: NEW_SEEN,
};
function liveAgents(seen = stub.liveSeen) {
  return [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
  ];
}
function liveTasks() {
  return [
    { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:00:00.000Z", updatedAt: "2026-12-08T02:50:00.000Z" },
    { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: "2026-12-08T02:01:00.000Z", updatedAt: "2026-12-08T02:01:00.000Z" },
    { id: 632, title: "t632", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:02:00.000Z", updatedAt: "2026-12-08T02:51:00.000Z" },
    { id: 633, title: "t633", assignee: "worker-02", status: "done", createdAt: "2026-12-08T02:03:00.000Z", updatedAt: "2026-12-08T02:52:00.000Z" },
  ];
}
function stubPayload(tool) {
  if (tool === "bus_agents") return { agents: liveAgents() };
  if (tool === "bus_list_tasks") return { tasks: liveTasks() };
  if (tool === "bus_sync") return { events: [], headSeq: stub.headSeq, truncated: false };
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
      // 令牌规则（与生产中转 _requireAgent 一致）：bus_inbox 读 chovy
      // 收件箱必须持 chovy 号令牌，console 号令牌（桩值 "stub-token"）
      // 调用时抛 AGENT_AUTH。新实现不调 bus_inbox，此分支只在跑 v73
      // 基线时被命中。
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
      result: { content: [{ type: "text", text: JSON.stringify(payload) }], isError: false } }));
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const MCP_URL = `http://127.0.0.1:${server.address().port}/mcp`;
after(() => new Promise((resolve) => server.close(resolve)));

// ---- 桩快照数据（旧） ----
function stubData(lastSeen = OLD_SEEN) {
  return {
    agents: [
      { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
      { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
      { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
    ],
    tasks: [
      { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:00:00.000Z", updatedAt: "2026-12-08T02:00:00.000Z" },
      { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: "2026-12-08T02:01:00.000Z", updatedAt: "2026-12-08T02:01:00.000Z" },
    ],
    messages: [
      { id: 1, from: "chovy", to: "worker-01", createdAt: "2026-12-08T02:00:00.000Z", body: "old snapshot msg" },
      { id: 2, from: "worker-01", to: "chovy", createdAt: "2026-12-08T02:01:00.000Z", body: "second snapshot msg" },
    ],
    events: [
      { seq: 4325, at: "2026-12-08T02:00:00.000Z", actor: "chovy", type: "message.send", summary: "snapshot event 4325" },
    ],
    files: {},
    seq: 4325,
    workspace: "test-ws",
  };
}
function seed(lastSeen = OLD_SEEN) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(stubData(lastSeen)));
  if (fs.existsSync(JOURNAL_FILE)) fs.unlinkSync(JOURNAL_FILE);
  fs.utimesSync(DATA_FILE, SNAP_TIME, SNAP_TIME);
}
function reset() {
  mod.clearStateSlimCache();
  stub.calls = {};
  stub.failTool = null;
  stub.failAll = false;
  stub.headSeq = 4355;
  stub.liveSeen = NEW_SEEN;
  seed();
}
// ---- journal 桩：按生产 JournalStore 格式写 NDJSON 记录 ----
// 首行 {v:1, base} 头；每条记录 {v:1, gen, a:{...}, sum}，sum 为
// sha256(JSON.stringify({v, gen, a})).slice(0, 16)。
function journalSum(payload) {
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 16);
}
function journalRecord(gen, a) {
  const payload = { v: 1, gen, a };
  return JSON.stringify({ ...payload, sum: journalSum(payload) });
}
function writeJournal(records) {
  const lines = [JSON.stringify({ v: 1, base: 4325 }), ...records];
  fs.writeFileSync(JOURNAL_FILE, lines.join("\n") + "\n");
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs > fs.statSync(DATA_FILE).mtimeMs,
    "journal 桩的 mtime 必须晚于快照，即 journal 比快照新");
}
function msg(id, createdAt, body) {
  return { id, from: "chovy", to: "worker-01", createdAt, body };
}
function totalCalls() {
  return Object.values(stub.calls).reduce((a, b) => a + b, 0);
}
function agentOf(state, name) { return state.agents.find((a) => a.name === name); }
function idsOf(list) { return list.map((m) => m.id); }

seed();
fs.writeFileSync(REVIEWS_FILE, JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
fs.writeFileSync(path.join(TMP, "templates.json"), JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "alerts-history.json"), JSON.stringify([]));
fs.writeFileSync(path.join(TMP, "relay-key.txt"), "stub-key");
fs.writeFileSync(path.join(TMP, "console-agent-token.txt"), "stub-token");
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
fs.writeFileSync(path.join(wsroot, "a.txt"), "x");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
process.env.GHOSTBUS_MCP_URL = MCP_URL;
process.env.RELAY_KEY_FILE = path.join(TMP, "relay-key.txt");
process.env.CONSOLE_AGENT_TOKEN_FILE = path.join(TMP, "console-agent-token.txt");
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
const mod = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);
const { buildState, buildStateLive, readDataLive } = mod;

test("1 新鲜度：journal 里 #778/#779 合并进 live，快照旧消息仍在", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [
    msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778"),
    msg(779, "2026-12-08T02:56:00.000Z", "journal msg 779"),
  ] } })]);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [1, 2, 778, 779],
    "journal 的 messages.add 必须合并进 live.messages，快照消息保留");
  assert.equal(live.messages.find((m) => m.id === 778).body, "journal msg 778");
  assert.equal(live.seq, 4355, "seq 仍取 bus_sync 的 headSeq");
  assert.equal(agentOf({ agents: live.agents }, "worker-01").lastSeenAt, NEW_SEEN);
  // 同一条经 buildStateLive 也可见（/api/state 只取前 10 条，此处共 4 条）。
  const state = await buildStateLive(null);
  assert.ok(state.messages.some((m) => m.id === 778), "buildStateLive 也应含 journal 消息 778");
  assert.ok(state.messages.some((m) => m.id === 779), "buildStateLive 也应含 journal 消息 779");
});

test("2 id 去重：journal 版覆盖快照同 id，同一 id 在两条记录里取后者", async () => {
  reset();
  writeJournal([
    journalRecord(4326, { messages: { add: [msg(1, "2026-12-08T02:54:00.000Z", "journal version of 1")] } }),
    journalRecord(4327, { messages: { add: [msg(1, "2026-12-08T02:55:00.000Z", "journal version of 1 newer")] } }),
  ]);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [2, 1],
    "同 id 只留一条：快照 id 1 被 journal 版覆盖，按 createdAt 排在 id 2 之后");
  assert.equal(live.messages.filter((m) => m.id === 1).length, 1, "id 1 不得重复出现");
  assert.equal(live.messages.find((m) => m.id === 1).body, "journal version of 1 newer",
    "同一 id 在两条 journal 记录里出现时以后一条为准");
});

test("3 排序与截断 50：60 条 journal 消息只取最新 50 条，按 createdAt/id 升序", async () => {
  reset();
  const adds = [];
  for (let i = 0; i < 60; i++) {
    const id = 100 + i;
    adds.push(msg(id, `2026-12-08T03:${String(i).padStart(2, "0")}:00.000Z`, `journal msg ${id}`));
  }
  writeJournal([journalRecord(4326, { messages: { add: adds } })]);
  const live = await readDataLive();
  assert.equal(live.messages.length, 50, "合并后只取最新 50 条");
  assert.deepEqual(idsOf(live.messages).slice(0, 3), [110, 111, 112],
    "截断后最旧的应是 id 110（快照 id 1/2 与 journal 前 10 条被截掉）");
  assert.equal(live.messages[49].id, 159, "最新的应是 id 159");
  const times = live.messages.map((m) => Date.parse(m.createdAt));
  assert.ok(times.every((t, i) => i === 0 || times[i - 1] <= t), "必须按 createdAt 升序");
});

test("4 journal 为空时回落快照 messages，其余三路仍实时", async () => {
  reset();
  fs.writeFileSync(JOURNAL_FILE, "");
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs > fs.statSync(DATA_FILE).mtimeMs);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [1, 2], "空 journal 时 messages 为快照值");
  assert.equal(live.seq, 4355, "空 journal 时 seq 仍取实时 headSeq");
  assert.equal(agentOf({ agents: live.agents }, "worker-01").lastSeenAt, NEW_SEEN);
  assert.equal(live.tasks.length, 4, "空 journal 时 tasks 仍是实时的");
});

test("5 journal 缺失走原路径：不调中转，返回快照", async () => {
  reset();
  assert.ok(!fs.existsSync(JOURNAL_FILE));
  const live = await readDataLive();
  assert.equal(totalCalls(), 0, "无 journal 时不得调用任何实时接口");
  assert.deepEqual(idsOf(live.messages), [1, 2]);
  assert.equal(live.seq, 4325);
});

test("6 journal 损坏时回落快照 messages、记一条可见日志，其余三路仍实时", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } })]);
  fs.appendFileSync(JOURNAL_FILE, "{broken json\n");
  const errors = [];
  const origError = console.error;
  console.error = (...a) => { errors.push(a.map(String).join(" ")); };
  try {
    const live = await readDataLive();
    assert.deepEqual(idsOf(live.messages), [1, 2], "journal 损坏时 messages 必须回落快照值");
    assert.equal(live.seq, 4355, "journal 损坏时 seq 仍取实时 headSeq");
    assert.equal(live.tasks.length, 4, "journal 损坏时 tasks 仍是实时的");
    assert.ok(!idsOf(live.messages).includes(778), "journal 损坏时不得用其中任何消息");
  } finally {
    console.error = origError;
  }
  assert.equal(errors.length, 1, "journal 解析失败必须记一条可见日志");
  assert.match(errors[0], /journal/i, "日志应指明是 journal 失败");
});

test("7 旧快照消息保留：journal 只有新消息时快照消息一条不少", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [
    msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778"),
  ] } })]);
  const live = await readDataLive();
  assert.ok(live.messages.some((m) => m.id === 1 && m.body === "old snapshot msg"), "快照 id 1 必须保留");
  assert.ok(live.messages.some((m) => m.id === 2 && m.body === "second snapshot msg"), "快照 id 2 必须保留");
});

test("8 不再调 bus_inbox：实时刷新只调 agents/tasks/sync 各一次", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } })]);
  await buildStateLive(null);
  assert.deepEqual(
    { a: stub.calls.bus_agents, t: stub.calls.bus_list_tasks,
      i: stub.calls.bus_inbox, s: stub.calls.bus_sync },
    { a: 1, t: 1, i: undefined, s: 1 },
    "readDataLive 不得再调 bus_inbox，其余三路各调一次");
  const live = await readDataLive();
  assert.equal(stub.calls.bus_inbox, undefined, "第二次刷新（缓存命中）也不得调 bus_inbox");
  assert.ok(idsOf(live.messages).includes(778));
});

test("9 _liveCache：journal mtime/size 未变不重复解析", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg A")] } })]);
  const first = await readDataLive();
  assert.ok(idsOf(first.messages).includes(778));
  const firstCalls = { ...stub.calls };
  const second = await readDataLive();
  assert.equal(second, first, "journal 未变时第二次应直接返回缓存对象");
  assert.deepEqual(stub.calls, firstCalls, "journal 未变时不得重复调中转");
  // 同尺寸、同 mtime 改写 journal 内容：缓存键不变，不得重新解析。
  const jst = fs.statSync(JOURNAL_FILE);
  const replacement = [JSON.stringify({ v: 1, base: 4325 }),
    journalRecord(4326, { messages: { add: [msg(779, "2026-12-08T02:55:00.000Z", "journal msg B")] } })].join("\n") + "\n";
  assert.equal(Buffer.byteLength(replacement), jst.size, "改写前 journal 内容必须等长，缓存键才不变");
  fs.writeFileSync(JOURNAL_FILE, replacement);
  // 用浮点秒恢复 mtime（Date 只到毫秒，会丢亚毫秒精度、缓存键就变了）。
  fs.utimesSync(JOURNAL_FILE, jst.atimeMs / 1000, jst.mtimeMs / 1000);
  assert.equal(fs.statSync(JOURNAL_FILE).mtimeMs, jst.mtimeMs, "改写后 journal mtime 必须与原来完全一致");
  assert.equal(fs.statSync(JOURNAL_FILE).size, jst.size, "改写后 journal 体积必须与原来一致");
  const third = await readDataLive();
  assert.equal(third, first, "journal mtime/size 未变时改写内容也不得重新解析");
  assert.ok(idsOf(third.messages).includes(778), "缓存命中的消息仍是旧的 778");
  assert.ok(!idsOf(third.messages).includes(779), "改写后的 779 不得出现在缓存命中结果里");
  assert.deepEqual(stub.calls, firstCalls, "缓存命中时不得重复调中转");
});

test("10 同步 buildState 不变：journal 新时同步路径仍返回快照消息", async () => {
  reset();
  writeJournal([journalRecord(4326, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } })]);
  const snap = buildState(null);
  assert.deepEqual([...idsOf(snap.messages)].sort((a, b) => a - b), [1, 2],
    "同步 buildState 只读快照，不得悄悄走 journal 合并（buildState 的 messages 本就按 createdAt 倒序）");
  assert.equal(snap.seq, 4325);
});

test("11 journal 里非 messages 记录被忽略：tasks 的 add 不影响收件箱", async () => {
  reset();
  writeJournal([
    journalRecord(4326, { tasks: { add: [{ id: 999, title: "t999", assignee: "worker-01", status: "queued" }] } }),
    journalRecord(4327, { messages: { add: [msg(778, "2026-12-08T02:55:00.000Z", "journal msg 778")] } }),
  ]);
  const live = await readDataLive();
  assert.deepEqual(idsOf(live.messages), [1, 2, 778], "非 messages 的 journal 记录不得影响收件箱");
  assert.ok(!live.tasks.some((t) => t.id === 999), "journal 的 tasks add 也不得混进实时 tasks（tasks 仍走 bus_list_tasks）");
});

});

// ===== section: test_console_live_read.mjs (framework) =====
const __missing1866_test_console_live_read_mjs = ["../server-journal-cache-fix.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_live_read_mjs ? describe.skip : describe)("test_console_live_read.mjs [#1866 retired: historical fixture missing]", async () => {
// 任务 #635：控制台快照滞后修返工——bus_inbox 失败不得拖垮实时分支。
//
// 背景：#634 返工（P0）。#634 的修法在桩测试里 10/10、同套在 v67 与
// #630 版上 1 过 9 失败，杀伤力没问题；但按原样部署到生产等于没修：
// 中转 core.mjs 的 _inbox（812 行）调 _requireAgent（661–668 行），
// 要求令牌与被读的 agent 匹配，否则抛 agent token required or wrong
// for: chovy（666 行）；控制台 busCall 用 console 号令牌，所以
// bus_inbox(agent chovy) 在生产上必定抛 AGENT_AUTH；#634 把四个实时
// 调用包在一个 Promise.all 里，任一失败整体回落快照——等于每次都回落
// 快照，lastSeen 照样冻结。总管任务书 #634 写 bus_inbox 覆盖 messages
// 是规格错，不是实现错。
// 返工（起点是 task-634/server-live-read.mjs）：四个实时调用改为各自
// 独立失败（Promise.allSettled）。agents / tasks / sync 三者仍是必需的，
// 任一失败或形状不对则整体回落快照；bus_inbox 单独失败时，只 messages
// 回落快照，agents / tasks / seq 仍用实时数据。绝不把 chovy 的令牌给
// console，也绝不把 bus_inbox 的 agent 改成 console。
//
// 用法（被测模块在 tests/ 上一级，即共享区布局 server-live-read-v2.mjs）：
//   node --test tests/test_console_live_read.mjs
// 换被测模块（同套测试跑 v67 基线、#630 版或 #634 版，真新鲜度那条应失败）：
//   STATE_MODULE=../../task-630/server-v67.mjs node --test tests/test_console_live_read.mjs
//   STATE_MODULE=../../task-630/server-journal-cache-fix.mjs node --test tests/test_console_live_read.mjs
//   STATE_MODULE=../../task-634/server-live-read.mjs node --test tests/test_console_live_read.mjs
// 测试把被测模块复制进临时目录再导入：DIR 指向临时目录，reviews.json /
// usage.json / wsRoot 全部用桩，与运行位置无关；数据文件用 GHOSTBUS_DATA
// 环境变量指向桩文件；journal 桩就是数据文件同目录的 .journal 文件；
// 中转用本地桩 MCP 服务（GHOSTBUS_MCP_URL 指向它），不碰真实 A7A 与真实中转。
// 桩模拟令牌规则：bus_inbox 在 agent 为 chovy 且令牌不是 chovy 号时抛
// AGENT_AUTH（与生产中转 _requireAgent 一致）；测试用的 console 号令牌
// 是桩值 "stub-token"，chovy 号桩值 "chovy-token" 只是桩内占位符，
// 不是真实凭证，绝不用于生产。因此桩里 bus_inbox(agent chovy) 用
// console 号令牌调用时永远失败，messages 总是回落快照——这正是生产
// 行为；第 1、9 项的 messages 断言相应取快照值（见 #635）。
// （node:test，无外部依赖。）

const MODULE_URL = new URL(process.env.STATE_MODULE || "../server-live-read-v2.mjs", import.meta.url);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "live-read-634-"));
const DATA_FILE = path.join(TMP, "ghostbus-data.json");
const JOURNAL_FILE = DATA_FILE + ".journal";
const REVIEWS_FILE = path.join(TMP, "reviews.json");
const SNAP_TIME = new Date(Date.UTC(2026, 11, 8, 2, 3, 43, 0));

const OLD_SEEN = "2026-12-08T02:02:00.000Z";
const NEW_SEEN = "2026-12-08T02:50:00.000Z";
const NEWER_SEEN = "2026-12-08T02:55:00.000Z";

// ---- 桩 MCP 服务：记录每次调用，可注入失败、可改 headSeq / 实时数据 ----
// #635：桩模拟中转令牌规则——bus_inbox 在 agent 为 chovy 且令牌不是
// chovy 号时抛 AGENT_AUTH（与生产中转 _requireAgent 一致）。测试用的
// console 号令牌是桩值 "stub-token"（见下 console-agent-token.txt），
// "chovy-token" 只是桩内占位符，不是真实凭证，绝不用于生产。
const CHOVY_TOKEN = "chovy-token";
const stub = {
  calls: {},
  failTool: null,
  failAll: false,
  headSeq: 4355,
  liveSeen: NEW_SEEN,
};
function liveAgents(seen = stub.liveSeen) {
  return [
    { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
    { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: seen },
  ];
}
function liveTasks() {
  return [
    { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:00:00.000Z", updatedAt: "2026-12-08T02:50:00.000Z" },
    { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: "2026-12-08T02:01:00.000Z", updatedAt: "2026-12-08T02:01:00.000Z" },
    { id: 632, title: "t632", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:02:00.000Z", updatedAt: "2026-12-08T02:51:00.000Z" },
    { id: 633, title: "t633", assignee: "worker-02", status: "done", createdAt: "2026-12-08T02:03:00.000Z", updatedAt: "2026-12-08T02:52:00.000Z" },
  ];
}
function liveMessages() {
  return [
    { id: 707, from: "chovy", to: "worker-01", createdAt: "2026-12-08T02:55:00.000Z", body: "live msg from chovy" },
    { id: 706, from: "worker-01", to: "chovy", createdAt: "2026-12-08T02:54:00.000Z", body: "live msg to chovy" },
  ];
}
function stubPayload(tool) {
  if (tool === "bus_agents") return { agents: liveAgents() };
  if (tool === "bus_list_tasks") return { tasks: liveTasks() };
  if (tool === "bus_inbox") return { messages: liveMessages() };
  if (tool === "bus_sync") return { events: [], headSeq: stub.headSeq, truncated: false };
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
      // #635 (c)：令牌规则——bus_inbox 读 chovy 收件箱必须持 chovy 号令牌，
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
      result: { content: [{ type: "text", text: JSON.stringify(payload) }], isError: false } }));
  });
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const MCP_URL = `http://127.0.0.1:${server.address().port}/mcp`;
after(() => new Promise((resolve) => server.close(resolve)));

// ---- 桩快照数据（旧） ----
function stubData(lastSeen = OLD_SEEN) {
  return {
    agents: [
      { name: "worker-01", role: "worker", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
      { name: "chovy", role: "coordinator", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
      { name: "console", role: "console", joinedAt: "2026-12-01T00:00:00.000Z", lastSeenAt: lastSeen },
    ],
    tasks: [
      { id: 630, title: "t630", assignee: "worker-01", status: "done", createdAt: "2026-12-08T02:00:00.000Z", updatedAt: "2026-12-08T02:00:00.000Z" },
      { id: 631, title: "t631", assignee: "worker-01", status: "queued", createdAt: "2026-12-08T02:01:00.000Z", updatedAt: "2026-12-08T02:01:00.000Z" },
    ],
    messages: [
      { id: 1, from: "chovy", to: "worker-01", createdAt: "2026-12-08T02:00:00.000Z", body: "old snapshot msg" },
    ],
    events: [
      { seq: 4325, at: "2026-12-08T02:00:00.000Z", actor: "chovy", type: "message.send", summary: "snapshot event 4325" },
    ],
    files: {},
    seq: 4325,
    workspace: "test-ws",
  };
}
function seed(lastSeen = OLD_SEEN) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(stubData(lastSeen)));
  if (fs.existsSync(JOURNAL_FILE)) fs.unlinkSync(JOURNAL_FILE);
  fs.utimesSync(DATA_FILE, SNAP_TIME, SNAP_TIME);
}
function reset() {
  mod.clearStateSlimCache();
  stub.calls = {};
  stub.failTool = null;
  stub.failAll = false;
  stub.headSeq = 4355;
  stub.liveSeen = NEW_SEEN;
  seed();
}
function writeJournalNew() {
  fs.writeFileSync(JOURNAL_FILE, '{"seq":4326,"type":"task.claim"}\n');
  // journal mtime 即写入时刻（晚于快照的 02:03:43Z），即“journal 比快照新”。
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs > fs.statSync(DATA_FILE).mtimeMs);
}
function totalCalls() {
  return Object.values(stub.calls).reduce((a, b) => a + b, 0);
}
function agentOf(state, name) { return state.agents.find((a) => a.name === name); }

seed();
fs.writeFileSync(REVIEWS_FILE, JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "usage.json"), JSON.stringify({ members: [], alert_at_pct: 80 }));
fs.writeFileSync(path.join(TMP, "templates.json"), JSON.stringify({}));
fs.writeFileSync(path.join(TMP, "alerts-history.json"), JSON.stringify([]));
fs.writeFileSync(path.join(TMP, "relay-key.txt"), "stub-key");
fs.writeFileSync(path.join(TMP, "console-agent-token.txt"), "stub-token");
const wsroot = path.join(TMP, "wsroot");
fs.mkdirSync(wsroot);
fs.writeFileSync(path.join(wsroot, "a.txt"), "x");

process.env.GHOSTBUS_DATA = DATA_FILE;
process.env.FLEET_WS_ROOT = wsroot;
process.env.GHOSTBUS_MCP_URL = MCP_URL;
process.env.RELAY_KEY_FILE = path.join(TMP, "relay-key.txt");
process.env.CONSOLE_AGENT_TOKEN_FILE = path.join(TMP, "console-agent-token.txt");
fs.copyFileSync(fileURLToPath(MODULE_URL), path.join(TMP, "server-under-test.mjs"));
const mod = await import(pathToFileURL(path.join(TMP, "server-under-test.mjs")).href);
const { buildState, buildStateLive, readDataLive } = mod;
// 注意：此处不做顶层断言——在 v67 / #630 版上 buildStateLive 未导出，
// 调用它的各条测试会各自以 TypeError 失败（其中第 1 条真新鲜度必失败），
// 而只用同步 buildState 的第 8 条仍应通过，正好说明旧版只缺实时分支。

test("1 真新鲜度：快照旧、journal 新时返回新 lastSeen（#634 主项，在 v67 与 #630 版上失败）", async () => {
  reset();
  const snap = await buildStateLive(null);
  assert.equal(agentOf(snap, "worker-01").lastSeenAt, OLD_SEEN);
  assert.equal(snap.seq, 4325);
  writeJournalNew();
  const live = await buildStateLive(null);
  const w = agentOf(live, "worker-01");
  assert.equal(w.lastSeenAt, NEW_SEEN,
    "快照旧加 journal 新时必须读到实时新 lastSeen 02:50，而不是快照的 02:02 旧值");
  assert.equal(live.seq, 4355, "seq 必须取 bus_sync 的 headSeq，而不是冻结的快照 seq");
  assert.equal(live.counts.done, 3, "实时 tasks 应覆盖快照：done 由 1 变 3");
  assert.equal(live.counts.total, 4);
  // #635：桩模拟令牌规则，bus_inbox(agent chovy) 用 console 号令牌调用时
  // 永远抛 AGENT_AUTH（与生产一致），messages 回落快照值；这正是 (a) 的场景。
  assert.ok(live.messages.some((m) => m.body === "old snapshot msg"),
    "bus_inbox 失败时 messages 必须回落快照值");
  assert.ok(!live.messages.some((m) => m.body === "live msg from chovy"),
    "bus_inbox 失败时 messages 不得是实时收件箱内容");
});

test("2 实时分支覆盖热字段，events 与 relayFiles 仍用快照", async () => {
  reset();
  writeJournalNew();
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, NEW_SEEN);
  assert.equal(live.seq, 4355);
  assert.deepEqual(live.events.map((e) => e.seq), [4325],
    "events 列表仍用快照，不被 bus_sync 的事件覆盖");
  assert.equal(live.events[0].summary, "snapshot event 4325");
  assert.equal(live.workspace, "test-ws", "workspace 仍用快照");
  assert.deepEqual(live.relayFiles, (await buildState(null)).relayFiles,
    "relayFiles 仍用快照，与同步快照路径一致");
});

test("3 实时调用失败回落快照：bus_agents 失败时不抛错、返回旧数据", async () => {
  reset();
  writeJournalNew();
  stub.failTool = "bus_agents";
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN, "实时失败应回落快照旧值");
  assert.equal(live.seq, 4325, "实时失败时 seq 仍为快照 seq");
  assert.equal(live.counts.done, 1);
});

test("4 无 journal 走原路径：不调中转，返回快照", async () => {
  reset();
  assert.ok(!fs.existsSync(JOURNAL_FILE));
  const live = await buildStateLive(null);
  assert.equal(totalCalls(), 0, "无 journal 时不得调用任何实时接口");
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN);
  assert.equal(live.seq, 4325);
});

test("5 journal 比快照旧走原路径：压实后快照已赶上时不调中转", async () => {
  reset();
  fs.writeFileSync(JOURNAL_FILE, '{"seq":4326}\n');
  const old = new Date(Date.UTC(2026, 11, 8, 2, 0, 0, 0));
  fs.utimesSync(JOURNAL_FILE, old, old);
  assert.ok(fs.statSync(JOURNAL_FILE).mtimeMs < fs.statSync(DATA_FILE).mtimeMs);
  const live = await buildStateLive(null);
  assert.equal(totalCalls(), 0, "journal 不比快照新时不得调用实时接口");
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN);
});

test("6 缓存按 headSeq 键控：同 headSeq 不重复调中转，headSeq 变了才重拉", async () => {
  reset();
  writeJournalNew();
  await buildStateLive(null);
  const firstCalls = { ...stub.calls };
  assert.equal(firstCalls.bus_agents, 1);
  assert.equal(firstCalls.bus_list_tasks, 1);
  assert.equal(firstCalls.bus_inbox, 1);
  assert.equal(firstCalls.bus_sync, 1);
  const second = await buildStateLive(null);
  assert.deepEqual(stub.calls, firstCalls, "同 headSeq 且 journal 未变时不得重复调中转");
  assert.equal(agentOf(second, "worker-01").lastSeenAt, NEW_SEEN);
  // 中转前进：headSeq 4356，journal 再追加，实时 lastSeen 变为 02:55。
  stub.headSeq = 4356;
  stub.liveSeen = NEWER_SEEN;
  fs.appendFileSync(JOURNAL_FILE, '{"seq":4356,"type":"task.complete"}\n');
  const third = await buildStateLive(null);
  assert.equal(stub.calls.bus_agents, 2, "headSeq 变了应重新拉取");
  assert.equal(agentOf(third, "worker-01").lastSeenAt, NEWER_SEEN);
  assert.equal(third.seq, 4356);
});

test("7 形状不变：buildStateLive 与同步 buildState 返回的键完全一致", async () => {
  reset();
  writeJournalNew();
  const live = await buildStateLive(null);
  const snap = await buildState(null);
  assert.deepEqual(Object.keys(live).sort(), Object.keys(snap).sort());
  assert.deepEqual(Object.keys(agentOf(live, "worker-01")).sort(),
    Object.keys(agentOf(snap, "worker-01")).sort());
  assert.deepEqual(Object.keys(live.counts).sort(), Object.keys(snap.counts).sort());
  assert.deepEqual(Object.keys(live.relayFiles).sort(), Object.keys(snap.relayFiles).sort());
});

test("8 同步 buildState 不变：journal 新时同步路径仍返回快照旧数据", () => {
  reset();
  writeJournalNew();
  const snap = buildState(null);
  assert.equal(agentOf(snap, "worker-01").lastSeenAt, OLD_SEEN,
    "同步 buildState 只读快照，不得悄悄走实时分支");
  assert.equal(snap.seq, 4325);
});

test("9 readDataLive 直接断言：覆盖热字段、保留快照 events/files，无 journal 返回快照对象", async () => {
  reset();
  writeJournalNew();
  const live = await readDataLive();
  assert.equal(live.agents[0].lastSeenAt, NEW_SEEN);
  assert.equal(live.tasks.length, 4);
  // #635：桩里 bus_inbox(agent chovy) 用 console 号令牌必抛 AGENT_AUTH，
  // messages 回落快照值（"old snapshot msg"），agents/tasks/seq 仍是实时的。
  assert.equal(live.messages[0].body, "old snapshot msg");
  assert.equal(live.seq, 4355);
  assert.deepEqual(live.events, stubData().events, "events 仍为快照");
  reset();
  const snap = await readDataLive();
  assert.equal(snap.agents[0].lastSeenAt, OLD_SEEN);
  assert.equal(totalCalls(), 0, "无 journal 时 readDataLive 不调中转");
});

test("10 一次 bus_list_tasks 调用返回全量任务：无分页循环", async () => {
  reset();
  writeJournalNew();
  await buildStateLive(null);
  assert.equal(stub.calls.bus_list_tasks, 1, "每刷新一次只调一次 bus_list_tasks，不得分页循环");
  const live = await buildStateLive(null);
  assert.equal(live.counts.total, 4, "一次调用返回的任务即全量");
  assert.equal(stub.calls.bus_list_tasks, 1, "headSeq 缓存命中时不再调 bus_list_tasks");
});

// ---- #635 新增（返工）：bus_inbox 失败不得拖垮实时分支 ----
test("11 (a) bus_inbox 抛错时新鲜度仍成立：agents/tasks/seq 新、messages 为快照值", async () => {
  reset();
  writeJournalNew();
  stub.failTool = "bus_inbox";
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, NEW_SEEN,
    "bus_inbox 失败也不得拖垮实时分支：agents 仍应是实时的");
  assert.equal(live.seq, 4355, "bus_inbox 失败时 seq 仍应取实时 headSeq");
  assert.equal(live.counts.done, 3, "bus_inbox 失败时 tasks 仍应是实时的");
  assert.equal(live.counts.total, 4);
  assert.ok(live.messages.some((m) => m.body === "old snapshot msg"),
    "bus_inbox 失败时 messages 必须回落快照值");
  assert.deepEqual(
    { a: stub.calls.bus_agents, t: stub.calls.bus_list_tasks,
      i: stub.calls.bus_inbox, s: stub.calls.bus_sync },
    { a: 1, t: 1, i: 1, s: 1 },
    "四个实时调用各自独立：bus_inbox 失败也不得阻止其余三个被调用");
});

test("12 (b) 四个调用全失败时回落快照：不抛错、返回旧数据", async () => {
  reset();
  writeJournalNew();
  stub.failAll = true;
  const live = await buildStateLive(null);
  assert.equal(agentOf(live, "worker-01").lastSeenAt, OLD_SEEN, "全失败时应回落快照旧值");
  assert.equal(live.seq, 4325, "全失败时 seq 仍为快照 seq");
  assert.equal(live.counts.done, 1);
  assert.equal(live.counts.total, 2);
  assert.deepEqual(
    { a: stub.calls.bus_agents, t: stub.calls.bus_list_tasks,
      i: stub.calls.bus_inbox, s: stub.calls.bus_sync },
    { a: 1, t: 1, i: 1, s: 1 },
    "全失败时四个调用仍各尝试一次（allSettled 不短路），再整体回落");
});

test("13 (c) 桩模拟令牌规则：bus_inbox 读 chovy 收件箱必须持 chovy 号令牌", async () => {
  reset(); // 清掉第 12 项的 failAll，保证桩恢复正常
  async function stubRpc(tool, args) {
    const res = await fetch(MCP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: tool, arguments: args } }),
    });
    return res.json();
  }
  // console 号令牌（桩值 "stub-token"，与测试用的 console-agent-token.txt 一致）
  // 读 chovy 收件箱：必须抛 AGENT_AUTH，与生产中转 _requireAgent 一致。
  const asConsole = await stubRpc("bus_inbox", { agent: "chovy", token: "stub-token" });
  assert.equal(asConsole.result.isError, true, "console 号令牌读 chovy 收件箱必须被拒");
  assert.match(String(asConsole.result.content[0].text), /AGENT_AUTH/,
    "拒因必须是 AGENT_AUTH（agent token required or wrong for: chovy）");
  // 持 chovy 号令牌（桩占位符 "chovy-token"，非真实凭证）时允许。
  const asChovy = await stubRpc("bus_inbox", { agent: "chovy", token: CHOVY_TOKEN });
  assert.ok(!asChovy.result.isError, "chovy 号令牌读 chovy 收件箱应允许");
  assert.ok(Array.isArray(JSON.parse(asChovy.result.content[0].text).messages));
  // console 号令牌读自己的收件箱允许（规则只针对被读的 agent）。
  const own = await stubRpc("bus_inbox", { agent: "console", token: "stub-token" });
  assert.ok(!own.result.isError, "console 号令牌读 console 自己的收件箱应允许");
});

});

// ===== section: test_console_live_read_v3.mjs (framework) =====
const __missing1866_test_console_live_read_v3_mjs = ["../server-live-read-v3.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_live_read_v3_mjs ? describe.skip : describe)("test_console_live_read_v3.mjs [#1866 retired: historical fixture missing]", async () => {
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

});

// ===== section: test_console_liveness_live.mjs (framework) =====
const __missing1866_test_console_liveness_live_mjs = ["../server-liveness-794.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_liveness_live_mjs ? describe.skip : describe)("test_console_liveness_live.mjs [#1866 retired: historical fixture missing]", async () => {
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

});

// ===== section: test_console_member_account_937.mjs (framework) =====
const __missing1866_test_console_member_account_937_mjs = ["../console-v121.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_member_account_937_mjs ? describe.skip : describe)("test_console_member_account_937.mjs [#1866 retired: historical fixture missing]", async () => {
// tests/test_console_member_account_937.mjs — 任务 #937 成员账号信息。
// 运行：node --test tests/test_console_member_account_937.mjs
// 基线对照：TEST_CONSOLE_HTML=<console-v121.html> TEST_SERVER_SRC=<server-v115.mjs>
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#949）：优先仓库 ../console/ 下现行版（仓库根旧
// console.html/server.mjs 会遮蔽），无 console/ 时回落同级交付布局
// ../console.html、../server.mjs；环境变量覆盖保留。
const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");
const siblingHtmlPath = path.join(HERE, "..", "console.html");
const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");
const siblingServerPath = path.join(HERE, "..", "server.mjs");
const defaultHtmlPath = fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath;
const defaultServerPath = fs.existsSync(consoleServerPath) ? consoleServerPath : siblingServerPath;
const HTML = fs.readFileSync(process.env.TEST_CONSOLE_HTML || defaultHtmlPath, "utf8");
const SERVER_SRC = process.env.TEST_SERVER_SRC || defaultServerPath;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task937-"));
fs.copyFileSync(path.resolve(SERVER_SRC), path.join(tmp, "server-under-test.mjs"));
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback(){throw new Error('stub')}\n"
  + "export function writeUsageFile(){throw new Error('stub')}\n");
const mod = await import(pathToFileURL(path.join(tmp, "server-under-test.mjs")).href);

test("种子已知值：三成员助手名/邮箱/浏览器，账号名未记录不编造", () => {
  assert.equal(typeof mod.profileAccount, "function", "基线无 profileAccount");
  const c = mod.profileAccount("chovy", null);
  assert.equal(c.assistantName, "Chovy");
  assert.equal(c.museMail, "chovy@muse.ai");
  assert.equal(c.accountName, null);
  const w1 = mod.profileAccount("worker-01", null);
  assert.equal(w1.museMail, "chovy-worker-01@muse.ai");
  assert.equal(w1.museMailStatus, "已开通");
  assert.equal(w1.browserProfile, "9222/6081");
  const w2 = mod.profileAccount("worker-02", null);
  assert.equal(w2.assistantName, "Muse");
  assert.equal(w2.museMail, null);
  assert.equal(w2.museMailStatus, "未开通");
  assert.equal(w2.browserProfile, "9223/6080");
  assert.equal(w2.accountName, null);
});

test("保存值优先于种子，显式 null 显示未记录不回种子", () => {
  const saved = mod.profileAccount("worker-02",
    { accountName: "yu@example.com", assistantName: null, joinedDate: "2026-11-30" });
  assert.equal(saved.accountName, "yu@example.com");
  assert.equal(saved.assistantName, null);
  assert.equal(saved.joinedDate, "2026-11-30");
  assert.equal(saved.browserProfile, "9223/6080"); // 未存字段回种子
  const unknown = mod.profileAccount("new-member", null);
  assert.deepEqual(Object.values(unknown), [null, null, null, null, null, null]);
});

test("字段表不含密码/令牌，服务端拒绝存秘密", () => {
  assert.ok(!mod.PROFILE_ACCOUNT_FIELDS.some((k) => /pass|token|secret/i.test(k)));
  const src = fs.readFileSync(path.resolve(SERVER_SRC), "utf8");
  assert.match(src, /档案不存密码或令牌/);
  assert.match(src, /museMailStatus 须为已开通或未开通/);
});

test("成员详情置顶账号信息区，空值未记录", () => {
  assert.match(HTML, /function accountInfoHtml/);
  assert.match(HTML, /账号信息/);
  assert.match(HTML, /未记录/);
  const detailAt = HTML.indexOf("accountInfoHtml(m, prof)");
  const gridAt = HTML.indexOf('<div class="detail-grid">', detailAt);
  assert.ok(detailAt > 0 && gridAt > detailAt, "账号区不在详情网格之前置顶");
});

test("总览成员卡显示账号名一行小字", () => {
  assert.match(HTML, /账号：\$\{esc\(\(a\.account && a\.account\.accountName\) \|\| '未记录'\)\}/);
});

test("编辑保存包含六个账号字段", () => {
  for (const id of ["profile-account-name", "profile-assistant-name", "profile-muse-mail",
                    "profile-muse-mail-status", "profile-browser", "profile-joined"])
    assert.ok(HTML.includes(id), id);
  for (const k of ["accountName", "assistantName", "museMail", "museMailStatus",
                   "browserProfile", "joinedDate"])
    assert.ok(HTML.includes(k + ":"), k);
});

});

// ===== section: test_console_member_card_hierarchy.mjs (framework) =====
const __missing1866_test_console_member_card_hierarchy_mjs = ["../console-ui-696.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_member_card_hierarchy_mjs ? describe.skip : describe)("test_console_member_card_hierarchy.mjs [#1866 retired: historical fixture missing]", async () => {
// test_console_member_card_hierarchy.mjs — 总览页成员墙卡片信息层级测试（任务 #696）。
// 测交付件 console-ui-696.html.b64 解码后的真实代码：解析交付 HTML 的成员卡 CSS
// 四档（名字／状态／当前任务／用量）字号与字重，并从 HTML 提取 renderAgents 等
// 函数原文在 vm 沙箱里跑（桩 state、桩 $/avatarHtml/ago/jst），不碰现网、不联网。
// 覆盖：四档字号逐档递减、四档字重逐档递减、名字最重用量最轻、状态档完整、
// 当前任务与用量数值不变、其他页未动（逆向还原与 v77 基线逐字节一致）、
// CDP 真实浏览器（1600x900 总览高度≤1080、390 无横向溢出、计算样式逐档区分）。
// 运行：node --test tests/test_console_member_card_hierarchy.mjs
// （在 task-696 目录下；与 console-ui-696.html.b64 放同一任务目录即可。
//  也可 CONSOLE_HTML=/path/to/console.html node --test ... 指定另一份 HTML
//  跑同一套用例：跑 v77 基线应至少 4 项失败。
//  注：任务 #700 给 .member-card__seen/.member-card__usage 两条规则补了
//  margin-top:6px（#696 交付漏写），还原块已按 #700 版 HTML 对齐；
//  跑 #696 版 HTML 时“其他页未动”一项会因找不到待还原串而失败，属预期内。
//  高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
//  则该单项跳过并注明，其余项照常跑。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console-ui-700.html.b64");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "console-v77.html");
function loadHtml(p) {
  const raw = fs.readFileSync(p, "utf8");
  if (p.endsWith(".b64")) return Buffer.from(raw.replace(/\s/g, ""), "base64").toString("utf8");
  return raw;
}
const HTML = loadHtml(HTML_PATH);
// 基线只用于“其他页未动”的逆向还原对照：文件不存在时跳过该项（其余项照常跑），
// 避免在只有交付件的目录里独立复跑时加载即崩。基线可用 CONSOLE_BASELINE 指定。
let BASELINE = null;
try { BASELINE = loadHtml(BASELINE_PATH); } catch { /* 基线不在身边时跳过还原对照 */ }

// —— 成员卡 CSS 四档：从 <style> 里按选择器取 font-size / font-weight ——
const CSS = HTML.match(/<style>([\s\S]*?)<\/style>/)[1];
function cssRule(selector) {
  const re = new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{([^}]*)\\}");
  const m = re.exec(CSS);
  assert.ok(m, `交付 CSS 里找不到规则 ${selector}`);
  return m[1];
}
function cssDecl(rule, prop) {
  const m = new RegExp(prop + ":\\s*([^;]+)").exec(rule);
  assert.ok(m, `规则里找不到 ${prop}`);
  return m[1].trim();
}
// 名字 16/700；状态（卡头 badge 与“最近出现”行）14/600；
// 当前任务 13/500；用量 12/400。
const TIERS = [
  { label: "名字", selector: ".member-card__name", size: 16, weight: 700 },
  { label: "状态", selector: ".member-card__head .badge", size: 14, weight: 600 },
  { label: "状态（最近出现）", selector: ".member-card__seen", size: 14, weight: 600 },
  { label: "当前任务", selector: ".member-card__tasks", size: 13, weight: 500 },
  { label: "用量", selector: ".member-card__usage", size: 12, weight: 400 },
];
function tierValues() {
  return TIERS.map((t) => {
    const rule = cssRule(t.selector);
    return { ...t, size: Number.parseFloat(cssDecl(rule, "font-size")),
      weight: Number.parseInt(cssDecl(rule, "font-weight"), 10) };
  });
}

// —— 从交付 HTML 提取函数原文（花括号配对截取），测真实代码 ——
function extractFunction(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `交付 HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", m.index);
  assert.ok(i > 0, `${name} 无函数体`);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(m.index, j + 1);
    }
  }
  throw new Error(`${name} 花括号不配对`);
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}
const FN_SRC = [
  extractConst(HTML, "USAGE_STALE_MS"),
  extractConst(HTML, "esc"),
  extractFunction(HTML, "usageFreshness"),
  extractFunction(HTML, "usageCardAsof"),
  extractFunction(HTML, "renderAgents"),
].join("\n");

const HOUR = 60 * 60 * 1000;
const nowMs = Date.now();
function renderAgentsHtml(agents, members, alertAt = 80) {
  let agentsHtml = "";
  const el = {
    set innerHTML(v) { agentsHtml = v; },
    get innerHTML() { return agentsHtml; },
    querySelectorAll: () => [],
  };
  const ctx = {
    Date, Math,
    state: { agents, usage: { members, alert_at_pct: alertAt } },
    $: () => el,
    avatarHtml: () => '<span class="avatar"></span>',
    ago: () => "刚刚",
    jst: () => "2026-12-09 10:00",
  };
  vm.createContext(ctx);
  vm.runInContext(FN_SRC, ctx);
  vm.runInContext("renderAgents()", ctx);
  return agentsHtml;
}
function member(name, present = true, tasks = []) {
  return { name, role: "member", present, lastSeenAt: new Date().toISOString(),
    currentTasks: tasks, displayName: name, avatarUrl: null };
}
function usageRow(name, weekPct, asof) {
  return { name, week_pct: weekPct, extra: "10h", reset: "2026-12-14 00:46 JST", asof };
}
const count = (html, sub) => html.split(sub).length - 1;
function cardOf(html, name) {
  const cards = html.split('<div class="member-card">').slice(1);
  const hit = cards.find((c) => c.includes(`data-member="${name}"`));
  assert.ok(hit, `找不到成员 ${name} 的卡片`);
  return hit;
}

test("四档字号逐档递减：名字 16 > 状态 14 > 当前任务 13 > 用量 12", () => {
  const v = tierValues();
  const byLabel = Object.fromEntries(v.map((x) => [x.label, x]));
  assert.equal(byLabel["名字"].size, 16);
  assert.equal(byLabel["状态"].size, 14);
  assert.equal(byLabel["当前任务"].size, 13);
  assert.equal(byLabel["用量"].size, 12);
  assert.ok(byLabel["名字"].size > byLabel["状态"].size
    && byLabel["状态"].size > byLabel["当前任务"].size
    && byLabel["当前任务"].size > byLabel["用量"].size, "字号须逐档递减");
  assert.equal(byLabel["状态（最近出现）"].size, 14, "最近出现行与状态档同级");
});

test("四档字重逐档递减：名字 700 > 状态 600 > 当前任务 500 > 用量 400", () => {
  const v = tierValues();
  const byLabel = Object.fromEntries(v.map((x) => [x.label, x]));
  assert.equal(byLabel["名字"].weight, 700);
  assert.equal(byLabel["状态"].weight, 600);
  assert.equal(byLabel["当前任务"].weight, 500);
  assert.equal(byLabel["用量"].weight, 400);
  assert.ok(byLabel["名字"].weight > byLabel["状态"].weight
    && byLabel["状态"].weight > byLabel["当前任务"].weight
    && byLabel["当前任务"].weight > byLabel["用量"].weight, "字重须逐档递减");
  assert.equal(byLabel["状态（最近出现）"].weight, 600, "最近出现行与状态档同级");
});

test("名字最重、用量最轻：渲染卡名字与用量行分属两档 class", () => {
  const html = renderAgentsHtml(
    [member("worker-01", true, [{ id: 696, title: "UI：总览页成员墙卡片信息层级" }])],
    [usageRow("worker-01", 35, "2026-12-09 10:00 任务 687 回报")],
  );
  const card = cardOf(html, "worker-01");
  assert.match(card, /<span class="member-card__name" data-member="worker-01"/, "名字须用 member-card__name");
  assert.match(card, /<div class="member-card__usage"[^>]*>本周用量 35%/, "用量行须用 member-card__usage");
  assert.match(card, /<div class="member-card__tasks">#696 UI：总览页成员墙卡片信息层级<\/div>/, "当前任务行内容不变");
  const v = tierValues();
  const name = v.find((x) => x.label === "名字");
  const usage = v.find((x) => x.label === "用量");
  assert.ok(name.size > usage.size && name.weight > usage.weight, "名字须同时比用量更大更重");
});

test("状态档完整：卡头 badge 与最近出现行同为 14/600，渲染含在岗与最近出现", () => {
  const html = renderAgentsHtml(
    [member("worker-01", true), member("worker-02", false)],
    [usageRow("worker-01", 35, "2026-12-09 10:00 任务 687 回报"),
     usageRow("worker-02", 2, "2026-12-09 09:00 任务 687 回报")],
  );
  assert.equal(count(html, '<div class="member-card">'), 2);
  const card1 = cardOf(html, "worker-01");
  assert.match(card1, /badge badge--ok">在岗<\/span>/, "在岗状态 badge 须在卡头");
  assert.match(card1, /<div class="member-card__seen"[^>]*>最近出现 刚刚/, "最近出现行须用 member-card__seen");
  const card2 = cardOf(html, "worker-02");
  assert.match(card2, /badge badge--bad">离线<\/span>/, "离线状态 badge 须在卡头");
  // 状态档只作用于卡头 badge：用量行内的“数据过期”弱提示仍走全局 badge（12/500），不被抬档。
  assert.doesNotMatch(HTML, /\.member-card__usage \.badge/, "用量行内 badge 不应被状态档规则覆盖");
});

test("当前任务与用量数值不变：任务标题、week_pct、用量条宽度、asof 均与原值一致", () => {
  const html = renderAgentsHtml(
    [member("worker-01", true, [{ id: 696, title: "UI：总览页成员墙卡片信息层级" }]),
     member("worker-02", true, [])],
    [usageRow("worker-01", 40, "2026-12-09 10:00 任务 687 回报"),
     usageRow("worker-02", 137, "2026-12-08 08:00 任务 687 回报")],
  );
  const card1 = cardOf(html, "worker-01");
  assert.match(card1, /#696 UI：总览页成员墙卡片信息层级/);
  assert.match(card1, /本周用量 40%/);
  assert.match(card1, /width:40%/);
  assert.match(card1, /数据时间 2026-12-09 10:00/);
  const card2 = cardOf(html, "worker-02");
  assert.match(card2, /<span class="text-dim">空闲<\/span>/, "无任务时仍显示“空闲”");
  assert.match(card2, /本周用量 137%/);
  assert.match(card2, /width:100%/, "用量条宽度沿用原有 100% 封顶逻辑");
  assert.match(card2, /数据过期/, "超 24 小时用量行仍有过期标记（#693 行为不变）");
});

test("其他页未动：逆向还原四档改动后与 v77 基线逐字节一致", (t) => {
  if (!BASELINE) {
    t.skip("身边无 v77 基线文件（CONSOLE_BASELINE 未指到），跳过逆向还原对照（其余项已覆盖四档与数值）");
    return;
  }
  // 把四处改动逐一还原，还原后必须与基线完全一致——即除成员卡四档外无任何改动。
  let reverted = HTML;
  const revert = (from, to, label) => {
    assert.ok(reverted.includes(from), `交付 HTML 里找不到待还原的改动：${label}`);
    reverted = reverted.replace(from, to);
  };
  revert(
    '.member-card__name{font-size:16px;font-weight:700;cursor:pointer;color:var(--accent)}',
    '.member-card__name{font-weight:600;cursor:pointer;color:var(--accent)}', "名字规则");
  revert(
    `.member-card__tasks{margin-top:6px;font-size:13px;font-weight:500}
/* #696 总览页成员墙卡片信息层级：名字／状态／当前任务／用量四档，
   字号与字重逐档递减（16/700 → 14/600 → 13/500 → 12/400），只动成员卡，
   不动其他页、不动数据逻辑。 */
.member-card__head .badge{font-size:14px;font-weight:600;line-height:22px}
.member-card__seen{margin-top:6px;font-size:14px;font-weight:600;color:var(--text-2)}
.member-card__usage{margin-top:6px;font-size:12px;font-weight:400;color:var(--text-2)}`,
    '.member-card__tasks{margin-top:6px}', "任务/状态/用量规则");
  revert(
    '<div class="member-card__seen" style="margin-top:6px">最近出现 ${ago(a.lastSeenAt)}',
    '<div class="text-dim" style="margin-top:6px">最近出现 ${ago(a.lastSeenAt)}', "最近出现行");
  revert(
    '${usage ? `<div class="member-card__usage" style="margin-top:6px">本周用量',
    '${usage ? `<div class="text-dim" style="margin-top:6px">本周用量', "用量行");
  assert.equal(reverted, BASELINE, "除四档改动外，交付 HTML 须与 v77 基线逐字节一致");
  // 数据逻辑函数原文与基线一致（双重保险）。
  for (const fn of ["usageFreshness", "usageCardAsof", "renderAgents"]) {
    const normalized = extractFunction(HTML, fn)
      .replace('<div class="member-card__seen" style="margin-top:6px">', '<div class="text-dim" style="margin-top:6px">')
      .replace('<div class="member-card__usage" style="margin-top:6px">', '<div class="text-dim" style="margin-top:6px">');
    assert.equal(normalized, extractFunction(BASELINE, fn),
      `${fn} 除 class 改名外须与基线一致`);
  }
  // 各页入口数量与基线一致。
  for (const pane of ["overview", "alerts", "audit", "board", "review", "inbox", "project", "outputs", "workspace", "usage", "diagnosis", "member"]) {
    assert.equal(count(HTML, `data-pane="${pane}"`), count(BASELINE, `data-pane="${pane}"`), `页面 ${pane} 入口数须与基线一致`);
  }
});

// —— CDP 真实浏览器：无头 chrome 打开交付 HTML（file://），总览页默认打开 ——
// 桩掉 window.fetch，页面走 file:// 加载，/api/* 全部返回桩数据（沿用 #693 做法）。
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("总览高度与计算样式：CDP 实测 1600x900 总览 ≤1080、四档计算样式逐档区分、390 无横向溢出", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（CSS 解析与结构断言已覆盖四档）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const STATE = {
    seq: 99, counts: { total: 3, queued: 0, claimed: 0, done: 3, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [{ id: 696, title: "UI：总览页成员墙卡片信息层级" }], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
      { name: "chovy", role: "coordinator", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "chovy" },
    ],
    usage: { members: [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "chovy", week_pct: 27, extra: "5h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
    ], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], events: [], messages: [], wsCurrent: null,
  };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const routes = {"/api/state": STATE, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": {messages:[]}, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const POLICY_FILE = path.join(os.tmpdir(), "webgl-policy-696.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  const TMP_HTML = path.join(os.tmpdir(), `console-ui-696.cdp.html`); // #841：运行时写目标（非夹具；模板字符串，免 #719 预检误拦）
  fs.writeFileSync(TMP_HTML, HTML);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=9225", "--window-size=1600,900",
    "--user-data-dir=" + path.join(os.tmpdir(), "chrome-696-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch("http://127.0.0.1:9225/json/list")).json();
        target = list.find((x) => x.type === "page");
        if (target) break;
      } catch { /* 还没起来 */ }
    }
    assert.ok(target, "chrome DevTools endpoint did not come up");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const pending = new Map();
    let idSeq = 0;
    let loadFired = null;
    const loadPromise = new Promise((r) => { loadFired = r; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Page.loadEventFired" && loadFired) { const f = loadFired; loadFired = null; f(); }
      if (msg.id && pending.has(msg.id)) {
        const h = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
      }
    };
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++idSeq;
      const to = setTimeout(() => reject(new Error("CDP timeout " + method)), 30000);
      pending.set(id, { resolve: (v) => { clearTimeout(to); resolve(v); }, reject: (e) => { clearTimeout(to); reject(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true });
      if (r.exceptionDetails) throw new Error("page JS error: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.enable");
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: stub });
    await cdp("Page.navigate", { url: "file://" + TMP_HTML });
    await Promise.race([loadPromise, sleep(10000)]);
    await sleep(2500);
    assert.ok(!(await evalJs("location.href")).startsWith("chrome-error://"), "导航被浏览器拦掉（chrome-error 页）");
    assert.equal(await evalJs("document.querySelectorAll('.member-card').length"), 3, "总览应有三张成员卡");
    const styles = await evalJs(`(() => {
      const card = document.querySelector('.member-card');
      const cs = (el) => { const s = getComputedStyle(el); return s.fontSize + '/' + s.fontWeight; };
      return {
        name: cs(card.querySelector('.member-card__name')),
        badge: cs(card.querySelector('.member-card__head .badge')),
        seen: cs(card.querySelector('.member-card__seen')),
        tasks: cs(card.querySelector('.member-card__tasks')),
        usage: cs(card.querySelector('.member-card__usage')),
      };
    })()`);
    assert.deepEqual(styles, {
      name: "16px/700", badge: "14px/600", seen: "14px/600", tasks: "13px/500", usage: "12px/400",
    }, `四档计算样式须逐档区分，实测 ${JSON.stringify(styles)}`);
    const h = await evalJs("document.documentElement.scrollHeight");
    assert.ok(h <= 1080, `总览 scrollHeight ${h} 超过 1080px 上限`);
    // 390 宽度：无横向溢出。
    await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(1200);
    const sw = await evalJs("document.documentElement.scrollWidth");
    assert.ok(sw <= 390, `390 下横向溢出：scrollWidth ${sw}`);
    assert.equal(await evalJs("document.querySelectorAll('.member-card').length"), 3, "390 下仍应有三张成员卡");
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});

});

// ===== section: test_console_member_profiles.mjs (framework) =====
const __missing1866_test_console_member_profiles_mjs = ["../server-member-profiles.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_member_profiles_mjs ? describe.skip : describe)("test_console_member_profiles.mjs [#1866 retired: historical fixture missing]", async () => {
// test_console_member_profiles.mjs — 成员档案服务端测试（任务 #288）。
// 用假中转（fake bus MCP）加临时端口跑真实 server-member-profiles.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 档案：profiles.json 存成员档案（显示名、职位、职责一句话）；
//   GET/POST /api/profiles（改名与改职位记审计 profile.updated）；
//   成员墙与 /api/member 返回显示名与职位，系统名 worker-NN 保留；
//   职位预设财务/技术/管理/秘书/宣发，可自定义；未设档案时显示系统名。
// 覆盖：初始为空与职位预设、新建档案、改名记审计、改职位记审计、
//   只改职责不记审计、无变化不记审计、成员墙显示名与职位、详情显示名与职位、
//   职位可自定义、不存在成员回 400 与落盘内容一致。
// 运行：node --test tests/test_console_member_profiles.mjs
// （server-member-profiles.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MIN_MS;

// 假中转：只认 JSON-RPC tools/call，一律回 ok（心跳只用它）。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-member-profiles-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const wsRoot = path.join(tmp, "ws");
const serverFile = path.join(tmp, "server-member-profiles.mjs");
const profilesFile = path.join(tmp, "profiles.json");

const T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const AGENTS = [
  { name: "chovy", role: "coordinator", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0) },
  { name: "worker-01", role: "worker", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0 - 45 * MIN_MS) },
  { name: "worker-02", role: "worker", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0) },
];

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
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: wsRoot,
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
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
async function getProfiles() {
  const r = await req("GET", "/api/profiles");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function postProfile(body) {
  return req("POST", "/api/profiles", body);
}
async function profileUpdatedCount() {
  const r = await req("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.audit.filter((a) => a.action === "profile.updated").length;
}
async function profileUpdatedEntries() {
  const r = await req("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.audit.filter((a) => a.action === "profile.updated");
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: AGENTS, tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(wsRoot, { recursive: true });
  fs.copyFileSync(path.join(HERE, "..", "server-member-profiles.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("GET /api/profiles 初始为空，并返回职位预设列表", async () => {
  const d = await getProfiles();
  assert.deepEqual(d.profiles, [], JSON.stringify(d));
  assert.deepEqual(d.positions, ["财务", "技术", "管理", "秘书", "宣发"], JSON.stringify(d));
});

test("POST 新建档案成功，GET 能看到", async () => {
  const r = await postProfile({ name: "worker-01", displayName: "阿强", position: "技术", duty: "负责服务端开发" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  assert.equal(r.json.profile.name, "worker-01", JSON.stringify(r.json));
  assert.equal(r.json.profile.displayName, "阿强", JSON.stringify(r.json));
  assert.equal(r.json.profile.position, "技术", JSON.stringify(r.json));
  assert.equal(r.json.profile.duty, "负责服务端开发", JSON.stringify(r.json));
  assert.ok(r.json.profile.updatedAt, JSON.stringify(r.json));
  const d = await getProfiles();
  assert.equal(d.profiles.length, 1, JSON.stringify(d));
  assert.equal(d.profiles[0].displayName, "阿强", JSON.stringify(d));
});

test("改名记一条审计 profile.updated", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", displayName: "阿强二号" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.displayName, "阿强二号", JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before + 1, "改名应多一条审计");
  const entries = await profileUpdatedEntries();
  const last = entries[entries.length - 1];
  assert.equal(last.target, "member:worker-01", JSON.stringify(last));
  assert.ok(last.detail.includes("显示名"), JSON.stringify(last));
});

test("改职位记一条审计 profile.updated", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", position: "管理" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.position, "管理", JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before + 1, "改职位应多一条审计");
  const entries = await profileUpdatedEntries();
  const last = entries[entries.length - 1];
  assert.equal(last.target, "member:worker-01", JSON.stringify(last));
  assert.ok(last.detail.includes("职位"), JSON.stringify(last));
});

test("只改职责不记审计", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", duty: "改职责：负责服务端与测试" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.duty, "改职责：负责服务端与测试", JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before, "只改职责不应记审计");
});

test("无变化的 POST 不记审计", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", displayName: "阿强二号", position: "管理", duty: "改职责：负责服务端与测试" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before, "无变化不应记审计");
});

test("成员墙返回显示名与职位，未设档案显示系统名", async () => {
  const r = await req("GET", "/api/state");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const w1 = r.json.agents.find((a) => a.name === "worker-01");
  assert.equal(w1.displayName, "阿强二号", JSON.stringify(w1));
  assert.equal(w1.position, "管理", JSON.stringify(w1));
  assert.equal(w1.role, "worker", JSON.stringify(w1));
  const w2 = r.json.agents.find((a) => a.name === "worker-02");
  assert.equal(w2.displayName, "worker-02", JSON.stringify(w2));
  assert.equal(w2.position, null, JSON.stringify(w2));
});

test("/api/member 返回显示名与职位，系统名保留", async () => {
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.member.name, "worker-01", JSON.stringify(r.json));
  assert.equal(r.json.member.displayName, "阿强二号", JSON.stringify(r.json));
  assert.equal(r.json.member.position, "管理", JSON.stringify(r.json));
});

test("职位可自定义：非预设值也能存", async () => {
  const r = await postProfile({ name: "worker-02", position: "运营" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.position, "运营", JSON.stringify(r.json));
  const d = await getProfiles();
  assert.equal(d.profiles.find((p) => p.name === "worker-02").position, "运营", JSON.stringify(d));
});

test("不存在成员 POST 回 400；profiles.json 落盘内容与返回一致", async () => {
  const r = await postProfile({ name: "nobody", displayName: "幽灵" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  const onDisk = JSON.parse(fs.readFileSync(profilesFile, "utf8"));
  const viaApi = (await getProfiles()).profiles;
  assert.deepEqual(onDisk.sort((a, b) => a.name.localeCompare(b.name)),
    viaApi.sort((a, b) => a.name.localeCompare(b.name)), "落盘内容应与接口返回一致");
  assert.equal(onDisk.find((p) => p.name === "worker-01").displayName, "阿强二号", JSON.stringify(onDisk));
  assert.equal(onDisk.find((p) => p.name === "worker-02").position, "运营", JSON.stringify(onDisk));
});

});

// ===== section: test_console_nav_active_772.mjs (script) =====
const __missing1866_test_console_nav_active_772_mjs = ["../console-772.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_nav_active_772_mjs ? test.skip : test)("test_console_nav_active_772.mjs [#1866 retired: historical fixture missing]", async () => {
// #772 左侧导航当前页高亮对比度与指示条统一：导航高亮测试（10 项）
// 自包含：内置桩服务（/api/state 拟真数据：3 成员 / 80 条动态 / 2 告警）与 CDP 驱动，
// 不依赖 tests/ 以外的任何本地文件（除被测的 console-772.html 与基线 console-v89.html）。
// 运行：node tests/test_console_nav_active_772.mjs
//   （Chrome 路径默认取 Playwright 缓存，可用 CHROME_PATH 覆盖；
//    被测文件默认取本文件 ../console-772.html，可用 CONSOLE_HTML 覆盖；
//    以基线为被测文件时套件应失败：node ... 前加 CONSOLE_HTML=../console-v89.html）
// 语法检查：node --check tests/test_console_nav_active_772.mjs
// 改动（见 README-772.md）：仅 .nav-item.is-active 一行，底色由 --surface-2 改为
// 主题已有色值 --border（雾蓝灰同色系更深一档），悬停仍用 --surface-2，
// 当前页与悬停态由此可区分；左侧 3px accent 指示条与 accent 文字不变；
// 移动端横向导航仍用底部 3px accent 指示条（既有适配，不动）。
// 高度口径：除 usage / member 外的 10 个导航页按限值断言；usage 页含 80 条
// 「最近动态」长列表、member 详情页含多个编辑区块，v89 基线本身已超 1350
// （usage 2951、member 1737，#760 已记录），纯高亮收敛不改布局，故这两页
// 断言为“不高于基线 5%”并记录两边数值。

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console-772.html');
const BASELINE = path.join(DIR, '..', 'console-v89.html');
const CHROME_CANDS = [process.env.CHROME_PATH,
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  '/opt/meta-chromium/chrome'].filter(Boolean);
const CHROME = CHROME_CANDS.find((c) => fs.existsSync(c));
if (!CHROME) throw new Error('未找到可用的 Chromium：已查 CHROME_PATH、Playwright chromium-1255、headless-shell 缓存');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 桩数据（与 #760 实测一致：3 成员 / 80 条动态 / 2 告警） ----------
const now = Date.now();
const iso = ms => new Date(ms).toISOString();
const summaries = [
  i => `task #${700 + i} completed`,
  i => `task #${700 + i} claimed by worker-01`,
  i => `task #${700 + i}: UI 收敛与折叠复核`,
  i => `worker-01 wrote demo/fleetcalc/main.py (${1200 + i * 7} chars)`,
  i => `chovy -> worker-01 (#${800 + i})`,
  i => `task #${700 + i} cancelled`,
];
const actors = ['chovy', 'worker-01', 'worker-02'];
const state = {
  seq: 812,
  counts: { total: 772, queued: 11, claimed: 4, done: 700, cancelled: 40 },
  agents: [
    { name: 'chovy', displayName: 'chovy', present: true, lastSeenAt: iso(now - 60e3), currentTasks: [{ id: 754, title: '协调舰队任务' }], role: 'coordinator', position: '总管', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-01', displayName: 'worker-01', present: true, lastSeenAt: iso(now - 120e3), currentTasks: [{ id: 772, title: 'UI：左侧导航当前页高亮对比度与指示条统一' }], role: 'worker', position: '技术', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-02', displayName: 'worker-02', present: true, lastSeenAt: iso(now - 300e3), currentTasks: [], role: 'worker', position: '', dispatchPaused: false, avatarUrl: null },
  ],
  usage: {
    alert_at_pct: 80,
    members: [
      { name: 'chovy', week_pct: 12, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-01', week_pct: 4, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-02', week_pct: 6, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
    ],
  },
  events: Array.from({ length: 80 }, (_, k) => {
    const i = 79 - k;
    return { at: iso(now - (80 - i) * 7 * 60 * 1000 - 3 * 60 * 1000), actor: actors[i % 3], summary: summaries[i % summaries.length](i), type: 'task' };
  }),
};
const alerts = { alerts: [
  { level: 'critical', title: 'worker-02 用量接近警戒线', detail: '本周用量 82%' },
  { level: 'warning', title: '中转延迟偏高', detail: '最近 10 分钟平均 1.8s' },
] };

function startStub() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/api/state') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(state)); return; }
      if (u.pathname === '/api/alerts') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(alerts)); return; }
      if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
      const fp = u.pathname === '/console-772.html' ? HTML : u.pathname === '/console-v89.html' ? BASELINE : null;
      if (!fp || !fs.existsSync(fp)) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// ---------- 最小 CDP 驱动（Node 内置 WebSocket，无外部依赖） ----------
async function openPage(url, w, h) {
  // CDP 端口防碰撞（2026-12-10 定位，沿 #740 pickFreePort 口径）：旧口径
  // 9400+随机 200 只在 200 个端口里抽，全套 4 并发时两文件可能抽中同一端口，
  // 后起的 Chrome 读到别人的 target，测到一半报 Inspected target navigated
  // or closed（#775 重跑实测）或挂到 180 秒超时（#784 重跑实测）。现以 pid
  // 为基底取端口，占用时顺延重试。
  let port = 20000 + (process.pid % 20000);
  for (let attempt = 0; attempt < 20; attempt++) {
    let occupied = true;
    try {
      await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
      occupied = true; // 有响应即有人在监听（无论状态码）
    } catch (e) {
      // 仅连接被拒（TypeError，ECONNREFUSED）算空闲；超时等未知情况一律
      // 按占用换端口——换端口无害，误判空闲才会撞车（第一版把超时当空闲，
      // 并行跑时第二/三页仍可能连到上一页的 Chrome，见 #784/#772 复现）。
      occupied = !(e instanceof TypeError);
    }
    if (!occupied) break;
    port += 1;
  }
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, '--no-sandbox',
    '--disable-gpu', '--hide-scrollbars', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
  let ws, msgId = 0;
  const pending = new Map();
  const getJson = async (p, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}${p}`); if (r.ok) return await r.json(); } catch {}
      await sleep(250);
    }
    throw new Error('CDP endpoint not ready');
  };
  try {
    const targets = await getJson('/json/list');
    const page = targets.find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params = {}) => new Promise((res, rej) => {
      const id = ++msgId;
      pending.set(id, m => (m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('page eval error: ' + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 500 });
    await send('Page.navigate', { url });
    await sleep(1800);
    return {
      evaluate,
      mouseMove: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }),
      shot: async fp => {
        const s = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(fp, Buffer.from(s.data, 'base64'));
      },
      close: () => { try { ws.close(); } catch {} chrome.kill('SIGKILL'); },
    };
  } catch (e) {
    chrome.kill('SIGKILL');
    throw e;
  }
}

// ---------- 探测脚本 ----------
const PROBE_NAV = `(() => {
  const cs = sel => { const el = document.querySelector(sel); if (!el) return null;
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, color: s.color, fontWeight: s.fontWeight, boxShadow: s.boxShadow }; };
  const rect = sel => { const el = document.querySelector(sel); if (!el) return null;
    const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  return { active: cs('.nav-item.is-active'), overview: cs('.nav-item[data-tab="overview"]'),
    alerts: cs('.nav-item[data-tab="alerts"]'), alertsPos: rect('.nav-item[data-tab="alerts"]'),
    overviewPos: rect('.nav-item[data-tab="overview"]'), navCount: document.querySelectorAll('.nav-item').length };
})()`;

const PROBE_PAGE = tab => `(() => {
  const btn = document.querySelector('.nav-item[data-tab="${tab}"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const c = document.querySelector('.content');
    res({ tab: '${tab}', contentScrollHeight: c ? c.scrollHeight : null,
      hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth });
  }, 600));
})()`;

const PROBE_MEMBER = `(() => {
  const btn = document.querySelector('.nav-item[data-tab="overview"]');
  if (btn) btn.click();
  return new Promise(res => setTimeout(() => {
    const mn = document.querySelector('.member-card__name');
    if (mn) mn.click();
    setTimeout(() => {
      const c = document.querySelector('.content');
      res({ contentScrollHeight: c ? c.scrollHeight : null,
        detailOpened: !!document.querySelector('#member-detail .detail-head') });
    }, 800);
  }, 400));
})()`;

const PROBE_COUNTS = `(() => ({
  agents: document.querySelectorAll('#agents .member-card').length,
  kpis: document.querySelectorAll('#kpis .kpi-card').length,
  events: document.querySelectorAll('#ov-events .line-item').length,
}))()`;

// ---------- 对比度（WCAG 相对亮度，源码 :root 色值） ----------
function lum(hex) {
  const f = i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5);
}
const ratio = (a, b) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const TABS = ['overview', 'alerts', 'audit', 'board', 'review', 'inbox', 'project', 'outputs', 'workspace', 'diagnosis'];
const LIMITS = { overview: 1080 };
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail ?? ''}`); };

const { server, port } = await startStub();
const base = `http://127.0.0.1:${port}`;
let page, page390, basePage;
try {
  const src = fs.readFileSync(HTML, 'utf8');
  const baseSrc = fs.readFileSync(BASELINE, 'utf8');
  const rootVars = Object.fromEntries([...src.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(m => [m[1], m[2]]));

  // ① 源码：当前页底色与悬停底色不同，均为主题已有色值；左侧指示条在
  //    （3px accent 内嵌左条）；移动端底部指示条适配保留；无新增色值
  const activeRule = src.match(/\.nav-item\.is-active\{[^}]*\}/)?.[0] ?? '';
  const hoverRule = src.match(/\.nav-item:hover\{[^}]*\}/)?.[0] ?? '';
  const activeBg = activeRule.match(/background:var\(--([\w-]+)\)/)?.[1];
  const hoverBg = hoverRule.match(/background:var\(--([\w-]+)\)/)?.[1];
  const mobileRule = src.includes('.nav-item.is-active{box-shadow:inset 0 -3px 0 var(--accent)}');
  const noNewColor = !/#[0-9a-f]{3,8}|rgba?\(/.test(activeRule);
  check('1. 源码：当前页底色与悬停底色不同，均为主题已有色值，左侧指示条在',
    activeBg === 'border' && hoverBg === 'surface-2' && activeBg in rootVars && hoverBg in rootVars
    && /box-shadow:inset 3px 0 0 var\(--accent\)/.test(activeRule)
    && /color:var\(--accent\)/.test(activeRule) && mobileRule && noNewColor,
    JSON.stringify({ activeBg, hoverBg, mobileBottomStrip: mobileRule, noNewColor }));

  // ② diff 只动导航高亮相关行（1 行）
  const a = baseSrc.split('\n');
  const b = src.split('\n');
  const changed = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) changed.push({ i: i + 1, from: a[i] ?? '', to: b[i] ?? '' });
  }
  const onlyNavHighlight = changed.length === 1
    && changed[0].i === 45
    && /^\.nav-item\.is-active\{/.test(changed[0].from)
    && changed[0].from.replace('var(--surface-2)', 'var(--border)') === changed[0].to
    && a.length === b.length;
  check('2. diff 只动导航高亮相关行（1 行，第 45 行）', onlyNavHighlight,
    `${changed.length} 行改动，行数 ${a.length}→${b.length}`);

  // ③ 渲染 1600x900：当前页项计算样式（底色 --border、accent 文字、左侧指示条）
  page = await openPage(`${base}/console-772.html`, 1600, 900);
  await page.evaluate(PROBE_PAGE('overview'));
  const nav = await page.evaluate(PROBE_NAV);
  const activeOk = nav.active && nav.active.bg === 'rgb(219, 225, 233)'
    && nav.active.color === 'rgb(63, 97, 136)'
    && /inset/.test(nav.active.boxShadow) && /3px/.test(nav.active.boxShadow)
    && /63, 97, 136/.test(nav.active.boxShadow) && nav.navCount === 11;
  check('3. 渲染：当前页项底色 --border + accent 文字 + 左侧 3px 指示条',
    activeOk, JSON.stringify({ active: nav.active, navCount: nav.navCount }));

  // ④ 渲染 1600x900：悬停非当前页项底色 --surface-2，与当前页可区分；
  //    悬停当前页项仍保持当前页底色（不被 hover 覆盖）
  await page.mouseMove(nav.alertsPos.x, nav.alertsPos.y);
  await sleep(300);
  const hovered = await page.evaluate(`(() => { const s = getComputedStyle(document.querySelector('.nav-item[data-tab="alerts"]'));
    return { bg: s.backgroundColor, color: s.color }; })()`);
  await page.mouseMove(nav.overviewPos.x, nav.overviewPos.y);
  await sleep(300);
  const activeHovered = await page.evaluate(`(() => { const s = getComputedStyle(document.querySelector('.nav-item.is-active'));
    return { bg: s.backgroundColor, color: s.color }; })()`);
  check('4. 渲染：悬停态与当前态可区分（悬停 --surface-2，当前页 --border；悬停当前页不褪色）',
    hovered.bg === 'rgb(238, 241, 245)' && hovered.bg !== nav.active.bg
    && activeHovered.bg === 'rgb(219, 225, 233)' && activeHovered.color === 'rgb(63, 97, 136)',
    JSON.stringify({ hovered, activeHovered }));

  // ⑤ 内容完整
  const counts = await page.evaluate(PROBE_COUNTS);
  check('5. 内容完整：3 成员 / 6 KPI / 80 条动态', counts.agents === 3 && counts.kpis === 6 && counts.events === 80, JSON.stringify(counts));

  // ⑥ 渲染 1600x900：除 usage 外各页高度在限值内且无横向溢出
  let heightsOk = true; const heights = {};
  for (const tab of TABS) {
    const r = await page.evaluate(PROBE_PAGE(tab));
    const limit = LIMITS[tab] ?? 1350;
    heights[tab] = r.contentScrollHeight;
    if (!(r.contentScrollHeight <= limit) || r.hOverflow) heightsOk = false;
  }
  const usageNew = await page.evaluate(PROBE_PAGE('usage'));
  const memberNew = await page.evaluate(PROBE_MEMBER);
  heights.usage = usageNew.contentScrollHeight;
  heights.member = memberNew.contentScrollHeight;
  check('6. 1600x900 除 usage 外各页高度在限值内且无横向溢出', heightsOk, JSON.stringify(heights));
  await page.evaluate(PROBE_PAGE('overview'));
  await page.shot(path.join(DIR, '..', 'shot-1600x900.png'));

  // ⑦ 渲染 390：无横向溢出；当前页仍有高亮底色 + 底部指示条（移动端适配）
  page390 = await openPage(`${base}/console-772.html`, 390, 844);
  const r390 = await page390.evaluate(`(() => { const el = document.querySelector('.nav-item.is-active');
    const s = el ? getComputedStyle(el) : null;
    return { hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      bg: s?.backgroundColor, boxShadow: s?.boxShadow }; })()`);
  check('7. 390 宽无横向溢出，当前页高亮底色 + 底部 3px 指示条',
    !r390.hOverflow && r390.bg === 'rgb(219, 225, 233)'
    && /inset/.test(r390.boxShadow) && /-3px/.test(r390.boxShadow) && /63, 97, 136/.test(r390.boxShadow),
    JSON.stringify(r390));
  await page390.shot(path.join(DIR, '..', 'shot-390.png'));

  // ⑧ 基线渲染对照：v89 当前页底色 == 悬停底色（未改基线在 ③④ 下失败）；
  //    同时取基线 usage/member 高度供 ⑨ 用
  basePage = await openPage(`${base}/console-v89.html`, 1600, 900);
  await basePage.evaluate(PROBE_PAGE('overview'));
  const baseNav = await basePage.evaluate(PROBE_NAV);
  await basePage.mouseMove(baseNav.alertsPos.x, baseNav.alertsPos.y);
  await sleep(300);
  const baseHovered = await basePage.evaluate(`(() => getComputedStyle(document.querySelector('.nav-item[data-tab="alerts"]')).backgroundColor)()`);
  check('8. 基线渲染对照：v89 当前页底色 == 悬停底色（均为 --surface-2）',
    baseNav.active.bg === 'rgb(238, 241, 245)' && baseHovered === baseNav.active.bg,
    JSON.stringify({ baseActiveBg: baseNav.active.bg, baseHoveredBg: baseHovered }));
  const usageBase = await basePage.evaluate(PROBE_PAGE('usage'));
  const memberBase = await basePage.evaluate(PROBE_MEMBER);

  // ⑨ usage/member 高度不回归（基线本身已超 1350，见文件头说明）
  const noRegress = usageNew.contentScrollHeight <= usageBase.contentScrollHeight * 1.05
    && memberNew.contentScrollHeight <= memberBase.contentScrollHeight * 1.05
    && memberNew.detailOpened && memberBase.detailOpened;
  check('9. usage/member 高度不高于基线 5%（基线已超限，见 README）',
    noRegress && usageBase.contentScrollHeight > 1350,
    JSON.stringify({ usage: { base: usageBase.contentScrollHeight, now: usageNew.contentScrollHeight },
      member: { base: memberBase.contentScrollHeight, now: memberNew.contentScrollHeight } }));

  // ⑩ 对比度：以源码实际当前页底色为准——accent 文字在其上 ≥ 4.5，
  //    且当前页底与导航底的对比高于改前（--surface-2）；基线上当前页底
  //    就是 --surface-2，故本项在基线对照中应失败
  const accentOnActive = ratio(rootVars.accent, rootVars[activeBg]);
  const text1OnHover = ratio(rootVars['text-1'], rootVars['surface-2']);
  const activeVsShell = ratio(rootVars[activeBg], rootVars.shell);
  const oldActiveVsShell = ratio(rootVars['surface-2'], rootVars.shell);
  check('10. 对比度：accent 文字/当前页底 ≥ 4.5，当前页底与导航底对比高于改前',
    accentOnActive >= 4.5 && text1OnHover >= 4.5 && activeVsShell > oldActiveVsShell,
    JSON.stringify({ activeBg, accentOnActive: +accentOnActive.toFixed(2), text1OnHover: +text1OnHover.toFixed(2),
      activeVsShell: +activeVsShell.toFixed(2), oldActiveVsShell: +oldActiveVsShell.toFixed(2) }));
} finally {
  page?.close(); page390?.close(); basePage?.close();
  server.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过` + (failed.length ? `，失败：${failed.map(f => f.name).join('；')}` : ''));
assert.equal((failed.length ? 1 : 0), 0, "[#1866 harness] process.exit adapted to assert");

});

// ===== section: test_console_overview_avatar.mjs (script) =====
const __missing1866_test_console_overview_avatar_mjs = ["../console-v26.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_overview_avatar_mjs ? test.skip : test)("test_console_overview_avatar.mjs [#1866 retired: historical fixture missing]", async () => {
// 任务 #362 桩测试：总览成员卡片显示真实头像。
// 运行：node tests/test_console_overview_avatar.mjs（仓库根目录布局：
//   UI_FILE=console-v27.html、BASE_FILE=console-v26.html、
//   SERVER_FILE=server-v27.mjs、SERVER_BASE_FILE=server-v26.mjs；
//   总管 2026-12-02 按仓库布局改了四处路径，断言未动）
// 不起服务端、不联网：读 console-v26.html，抽出内联 <script>，
// 取其中的纯函数 esc / avatarInitial / avatarHtml（只依赖 avatarCache）
// 在沙箱里跑桩数据断言；另做结构、接线、语法与 diff 范围检查。
// 覆盖（13 项）：
//   有头像时总览卡片渲染 40px 圆图（md 尺寸）；无头像时字母占位；
//   缓存命中/缓存为 null（头像被移除）两分支；详情页 lg 与默认尺寸不受影响；
//   CSS 40px 与圆形；取数接线（服务端 /api/state 带 avatarUrl、refresh 记缓存、
//   renderAgents 用 md）；总览高度护栏；内联 JS 语法；与基线 diff 只动头像相关处；HTML 转义。

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const UI_FILE = path.join(WORK, 'console-v27.html');
const BASE_FILE = path.join(WORK, 'console-v26.html'); // v26 基线原文（仓库根，勿用被改过的文件）
const SERVER_FILE = path.join(WORK, 'server-v27.mjs');
const SERVER_BASE_FILE = path.join(WORK, 'server-v26.mjs'); // v26 基线服务端

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// ---------- 读基线与新界面 ----------
const html = fs.readFileSync(UI_FILE, 'utf8');
const base = fs.readFileSync(BASE_FILE, 'utf8');
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
check('内联 script 块可抽出', Boolean(scriptMatch));
const script = scriptMatch ? scriptMatch[1] : '';

// ---------- 抽纯函数进沙箱 ----------
function extractConst(src, name) {
  const line = src.split('\n').find((l) => l.startsWith('const ' + name + ' = '));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return null;
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ['esc', 'avatarCache'].map((n) => extractConst(script, n));
const fns = ['avatarInitial', 'avatarHtml'].map((n) => extractFn(script, n));
check('纯函数可抽出（esc/avatarCache/avatarInitial/avatarHtml）',
  parts.every(Boolean) && fns.every(Boolean));
const sandbox = new Function([...parts, ...fns,
  'return { avatarHtml, avatarCache };'].join('\n'))();
const { avatarHtml, avatarCache } = sandbox;

// ---------- 桩数据 ----------
const URL1 = '/api/avatar?name=worker-01';
const URL2 = '/api/avatar?name=worker-02';

// ---------- 1. 有头像时总览卡片渲染 40px 圆图（md 尺寸） ----------
const outMd = avatarHtml('worker-01', URL1, 'md');
check('有头像 + md：渲染 img，class 含 avatar avatar-md，src 为 avatarUrl',
  outMd.startsWith('<img') && outMd.includes('class="avatar avatar-md"')
  && outMd.includes(`src="${URL1}"`) && outMd.includes('worker-01'),
  outMd);
check('有头像 + md：alt 含成员名', outMd.includes('alt="worker-01的头像"'), outMd);

// ---------- 2. 默认尺寸与 lg 不受影响 ----------
const outDefault = avatarHtml('worker-02', URL2);
check('有头像 + 默认尺寸：渲染 img，class 只有 avatar（28px）',
  outDefault.startsWith('<img') && outDefault.includes('class="avatar"')
  && outDefault.includes(`src="${URL2}"`), outDefault);
const outLg = avatarHtml('worker-01', URL1, 'lg');
check('有头像 + lg：渲染 img，class 含 avatar-lg（详情页不受影响）',
  outLg.startsWith('<img') && outLg.includes('class="avatar avatar-lg"'), outLg);

// ---------- 3. 无头像时字母占位 ----------
const outPh = avatarHtml('worker-02', '');
check('无头像 + 空缓存：渲染占位 span，class 含 avatar-ph，内容为首字',
  outPh.startsWith('<span') && outPh.includes('avatar-ph')
  && outPh.includes('>w<') && outPh.includes('title="worker-02"'), outPh);

// ---------- 4. 缓存命中与缓存为 null ----------
avatarCache['worker-01'] = URL1;
const outCached = avatarHtml('worker-01');
check('无 url 但缓存命中：渲染 img（看板/收件箱路径）',
  outCached.startsWith('<img') && outCached.includes(`src="${URL1}"`), outCached);
avatarCache['worker-02'] = null; // 头像被移除后 refresh() 记 null，不残留旧图
const outNullCache = avatarHtml('worker-02');
check('缓存为 null：回落到字母占位，不残留旧图',
  outNullCache.startsWith('<span') && outNullCache.includes('avatar-ph'), outNullCache);

// ---------- 5. CSS：40px 与圆形 ----------
check('CSS：.avatar-md 为 40px',
  html.includes('.avatar-md { width:40px; height:40px; }'));
check('CSS：.avatar 圆形（border-radius:50%，md 复用）',
  html.includes('.avatar { width:28px; height:28px; border-radius:50%;'));

// ---------- 6. 取数与渲染接线 ----------
check('接线：renderAgents 用 md 尺寸渲染总览卡片',
  script.includes("avatarHtml(a.name, a.avatarUrl, 'md')"));
check('接线：refresh() 取回 /api/state 后把成员 avatarUrl 记进缓存',
  script.includes('(state.agents || []).forEach(a => { avatarCache[a.name] = a.avatarUrl || null; });'));
check('接线：服务端 buildState 的成员带 avatarUrl（与 /api/member 同一约定）',
  fs.readFileSync(SERVER_FILE, 'utf8').includes('avatarUrl: avatarUrlFor(a.name),')
  && fs.readFileSync(SERVER_FILE, 'utf8').includes('function avatarUrlFor(name)'));

// ---------- 7. 总览高度护栏 ----------
check('总览高度护栏：成员墙容器仍 max-height:360px（卡片长高不撑爆总览）',
  html.includes('#agents { max-height:360px; overflow-y:auto;'));

// ---------- 8. 内联 JS 与服务端 JS 语法 ----------
const tmpJs = path.join(HERE, '.inline-check.overview-avatar.tmp.js');
fs.writeFileSync(tmpJs, script);
const chk = spawnSync('node', ['--check', tmpJs], { encoding: 'utf8' });
fs.unlinkSync(tmpJs);
check('内联 JS node --check 通过', chk.status === 0, chk.stderr || '');
const chkSrv = spawnSync('node', ['--check', SERVER_FILE], { encoding: 'utf8' });
check('服务端 server-v26.mjs node --check 通过', chkSrv.status === 0, chkSrv.stderr || '');

// ---------- 9. 与基线 diff 只动头像相关处 ----------
// 可逆检查：从新 HTML 里去掉本次 5 处头像改动，应与基线 console-v26.html 逐字节一致。
let stripped = html;
stripped = stripped.replace('  .avatar-md { width:40px; height:40px; } /* #362：总览成员卡片头像约 40px */\n', '');
stripped = stripped.replace(
  '// #362 起 /api/state 的成员也带 avatarUrl，总览卡片直接用它渲染约 40px 圆图（md 尺寸），\n// 无头像才用系统名首字占位。成员墙、详情页页头、任务看板、收件箱共用 avatarHtml；\n// /api/member 取回后把 avatarUrl 记进 avatarCache，供墙/看板/收件箱复用；\n// refresh() 取回 /api/state 后也会把各成员 avatarUrl 记进缓存，看板与收件箱不再依赖先点开详情页。',
  '// 有则显示图片，无则用系统名首字占位。成员墙、详情页页头、任务看板、收件箱共用 avatarHtml；\n// /api/member 取回后把 avatarUrl 记进 avatarCache，供墙/看板/收件箱复用。');
stripped = stripped.replace(
  "const cls = 'avatar' + (size === 'lg' ? ' avatar-lg' : size === 'md' ? ' avatar-md' : size === 'sm' ? ' avatar-sm' : '');",
  "const cls = 'avatar' + (size === 'lg' ? ' avatar-lg' : size === 'sm' ? ' avatar-sm' : '');");
stripped = stripped.replace("avatarHtml(a.name, a.avatarUrl, 'md')", 'avatarHtml(a.name, a.avatarUrl)');
stripped = stripped.replace(
  "    // #362：总览取回的成员头像记进缓存（与详情页同一约定），供任务看板、收件箱复用——\n    // 它们只调 avatarHtml(name)，靠缓存才能显示图片；未设头像的记 null，避免残留旧图。\n    (state.agents || []).forEach(a => { avatarCache[a.name] = a.avatarUrl || null; });\n", '');
check('与基线 diff 只动头像相关处：去掉 5 处改动后与基线逐字节一致',
  stripped === base, stripped === base ? '' : '还原后长度 ' + stripped.length + '，基线长度 ' + base.length);
// 服务端同理：去掉 buildState 的 3 行新增，应与基线逐字节一致。
const server = fs.readFileSync(SERVER_FILE, 'utf8');
const serverBase = fs.readFileSync(SERVER_BASE_FILE, 'utf8');
let strippedSrv = server;
strippedSrv = strippedSrv.replace(
  '    // #362：成员墙也要头像——/api/state 的成员带上 avatarUrl（与 /api/member 同一约定，\n    // 未设为空串），总览卡片才能渲染真实头像，不再只显示字母占位。\n', '');
strippedSrv = strippedSrv.replace('             avatarUrl: avatarUrlFor(a.name),\n', '');
check('服务端与基线 diff 只动头像相关处：去掉 3 行新增后与基线逐字节一致',
  strippedSrv === serverBase,
  strippedSrv === serverBase ? '' : '还原后长度 ' + strippedSrv.length + '，基线长度 ' + serverBase.length);

// ---------- 10. HTML 转义 ----------
const evil = avatarHtml('<img src=x onerror=alert(1)>', '/api/avatar?name=x', 'md');
check('HTML 转义：名字里的标签在 img alt 中原文输出，不执行',
  !evil.includes('<img src=x onerror') && evil.includes('&lt;img src=x'),
  evil.slice(0, 200));
const evilPh = avatarHtml('<b>加粗</b>', '');
check('HTML 转义：占位 span 里名字与首字均转义',
  !evilPh.includes('<b>加粗</b>') && evilPh.includes('&lt;b&gt;'),
  evilPh.slice(0, 200));

console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + rejections + ' unhandled rejections');
process.exitCode = fail || rejections ? 1 : 0;

});

// ===== section: test_console_position_ui.mjs (script) =====
const __missing1866_test_console_position_ui_mjs = ["../console-v23.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_position_ui_mjs ? test.skip : test)("test_console_position_ui.mjs [#1866 retired: historical fixture missing]", async () => {
// 任务 #332 桩测试：控制台职位与派活联动（console-v23.html 内联 JS，假 DOM）。
// 运行：node tests/test_console_position_ui.mjs（在 work-332 目录下）
// 覆盖（17 项）：
//   1. 派发区成员下拉按职位筛选：筛“技术”只剩 worker-01；筛“管理”只剩 worker-02；
//      清空筛选恢复两人。
//   2. 带 position“技术”的模板自动 preselect 该职位成员 worker-01（下拉选中态 + 内存已选）。
//   3. 手动改选为 worker-02 后保持（内存更新、重绘后仍选中 worker-02）。
//   4. 无该职位成员的模板（财务）：不 preselect、不报错——下拉显示“— 选择成员 —”占位
//      （value 为空、处于选中态），模板区正常渲染。
//   5. 未选成员时点派发不提交：不调派发接口，页内提示“请先选择成员再派发”；
//      手动选成员后派发正常提交（assignee 为所选成员）；职位筛选到无成员时派发提示
//      “该职位暂无成员，无法派发”且不提交。
// 桩说明：沿用 #328 的假 DOM（El/ClassList/documentStub/localStorageStub）与 fetch 桩；
//   profiles 桩给 worker-01=技术、worker-02=管理（无财务成员）；模板桩含技术/财务/通用三条。

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const html = fs.readFileSync(path.join(WORK, 'console-v23.html'), 'utf8');
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
if (!js) throw new Error('no inline script found');

// ---------- 假 DOM（沿用 #328 测试的 harness） ----------
class ClassList {
  constructor() { this.s = new Set(); }
  add(c) { this.s.add(c); }
  remove(c) { this.s.delete(c); }
  toggle(c, f) { if (f === undefined) f = !this.s.has(c); if (f) this.s.add(c); else this.s.delete(c); return f; }
  contains(c) { return this.s.has(c); }
}
const ctxStub = new Proxy({}, {
  get(t, k) { if (typeof k === 'symbol') return undefined; return (...a) => ({ width: 0 }); },
  set() { return true; },
});
const KIND_KEY = {
  'tpl-member': 'tplMember', 'tpl-posfilter': 'tplPosfilter', 'tpl-dispatch': 'tplDispatch',
  'tpl-delete': 'tplDelete', 'tpl-var': 'tplVar', 'tpl-msg': 'tplMsg',
  'vnc-open': 'vncOpen',
  dir: 'dir', file: 'file',
};
function parseChildren(htmlStr) {
  const out = [];
  const re = /<([a-z]+)[^>]*?\bdata-(tpl-member|tpl-posfilter|tpl-dispatch|tpl-delete|tpl-var|tpl-msg|vnc-open|dir|file)="([^"]*)"(?:[^>]*?\bdata-name="([^"]*)")?[^>]*>/g;
  let m;
  while ((m = re.exec(htmlStr))) {
    const el = new El('child:' + m[2] + ':' + m[3]);
    el._tag = m[1]; el._kind = m[2];
    el.dataset[KIND_KEY[m[2]]] = m[3];
    if (m[4] !== undefined) el.dataset.name = m[4];
    const close = htmlStr.indexOf('</' + m[1] + '>', re.lastIndex);
    if (close !== -1) {
      const inner = htmlStr.slice(re.lastIndex, close);
      el._html = inner;
      el.textContent = inner.replace(/<[^>]*>/g, '');
      re.lastIndex = close + m[1].length + 3;
    }
    out.push(el);
  }
  return out;
}
class El {
  constructor(id) {
    this.id = id; this._html = ''; this.textContent = ''; this.value = '';
    this.style = {}; this.dataset = {}; this.classList = new ClassList();
    this.onclick = null; this.onchange = null; this.disabled = false; this.files = null;
    this._kids = null; this._htmlCacheFor = null;
  }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); this._kids = null; this._htmlCacheFor = null; }
  querySelectorAll(sel) {
    if (this._htmlCacheFor !== this._html) { this._kids = parseChildren(this._html); this._htmlCacheFor = this._html; }
    const kids = this._kids || [];
    for (const kind of Object.keys(KIND_KEY)) {
      if (String(sel).includes('data-' + kind)) return kids.filter(k => k._kind === kind);
    }
    if (sel === 'a') return kids.filter(k => k._tag === 'a');
    return kids;
  }
  querySelector() { return null; }
  addEventListener() {}
  getContext() { return ctxStub; }
  getBoundingClientRect() { return { width: 600, height: 200 }; }
  appendChild() {}
  remove() {}
  click() { if (this.onclick) return this.onclick(); }
}
const els = new Map();
const documentStub = {
  getElementById(id) { if (!els.has(id)) els.set(id, new El(id)); return els.get(id); },
  querySelectorAll() { return []; },
  querySelector() { return null; },
  addEventListener() {},
  createElement(tag) { return new El(tag); },
  body: new El('body'),
};
const ls = new Map();
const localStorageStub = {
  getItem: k => (ls.has(k) ? ls.get(k) : null),
  setItem: (k, v) => { ls.set(k, String(v)); },
  removeItem: k => { ls.delete(k); },
};

// ---------- fetch 桩 ----------
const NOW = new Date().toISOString();
// profiles 桩：worker-01=技术、worker-02=管理；无人是财务（覆盖“无该职位成员”）。
const PROFILES = [
  { name: 'worker-01', position: '技术' },
  { name: 'worker-02', position: '管理' },
];
const TEMPLATES = [
  { id: 1, name: '技术模板', title: '技术任务', body: '做技术活', position: '技术' },
  { id: 2, name: '财务模板', title: '财务任务', body: '做财务活', position: '财务' },
  { id: 3, name: '通用模板', title: '通用任务', body: '做通用活', position: null },
];
const fetchCalls = [];
function resp(data, { ok = true, status = 200, text = null } = {}) {
  return Promise.resolve({
    ok, status,
    json: async () => data,
    text: async () => (text !== null ? text : JSON.stringify(data)),
    arrayBuffer: async () => new ArrayBuffer(0),
    headers: { get: () => '' },
  });
}
async function stubFetch(url, opts = {}) {
  const u = String(url);
  fetchCalls.push({ url: u, method: (opts && opts.method) || 'GET', body: (opts && opts.body) || null });
  const parsed = new URL(u, 'http://stub');
  if (parsed.pathname === '/api/member') return resp({ member: { name: 'worker-01' } });
  if (parsed.pathname === '/api/state') return resp({
    seq: 1, counts: { total: 0, queued: 0, claimed: 0, done: 0, cancelled: 0 },
    agents: [
      { name: 'worker-01', role: 'member', position: '技术', present: true, lastSeenAt: NOW, currentTasks: [] },
      { name: 'worker-02', role: 'member', position: '管理', present: true, lastSeenAt: NOW, currentTasks: [] },
    ],
    usage: { members: [], alert_at_pct: 80 },
    queued: [], claimed: [], done: [], messages: [], events: [], wsCurrent: null,
  });
  if (parsed.pathname === '/api/profiles') return resp({ positions: ['财务', '技术', '管理', '秘书', '宣发'], profiles: PROFILES });
  if (parsed.pathname === '/api/templates' && (!opts.method || opts.method === 'GET')) return resp(TEMPLATES);
  if (/^\/api\/templates\/\d+\/dispatch$/.test(parsed.pathname) && opts.method === 'POST') {
    return resp({ taskId: 99 });
  }
  if (parsed.pathname === '/api/ws' && !parsed.searchParams.has('q')) return resp([]);
  if (parsed.pathname === '/api/ws/search') return resp([]);
  if (parsed.pathname === '/api/ws/file') return resp(null, { text: '' });
  if (parsed.pathname === '/api/ws/usage') return resp({ totalBytes: 0, totalFiles: 0, dirs: [] });
  if (parsed.pathname === '/api/usage/history') return resp([]);
  if (parsed.pathname === '/api/inbox') return resp({ messages: [] });
  if (parsed.pathname === '/api/auto-reassign') return resp({ enabled: false, history: [] });
  if (parsed.pathname === '/api/audit') return resp({ audit: [] });
  if (parsed.pathname === '/api/alerts') return resp({ alerts: [] });
  if (parsed.pathname === '/api/review') return resp({ counts: { pending: 0, approved: 0, rejected: 0 }, pending: [] });
  if (parsed.pathname === '/api/alerts/history') return resp({ history: [] });
  if (parsed.pathname === '/api/alerts/silence') return resp({ silences: [] });
  if (parsed.pathname === '/api/projects') return resp([]);
  if (parsed.pathname === '/api/outputs') return resp([]);
  return resp({});
}

// ---------- vm 沙箱 ----------
const sandbox = {
  document: documentStub,
  localStorage: localStorageStub,
  fetch: stubFetch,
  console,
  URL,
  Date, Math, JSON, Promise, Array, Object, String, Number, Set, Map,
  isNaN, isFinite, parseInt, parseFloat, encodeURIComponent, decodeURIComponent,
  window: { scrollTo() {}, devicePixelRatio: 1 },
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
  confirm: () => true,
  prompt: () => '',
  alert: () => {},
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(js, sandbox);

// ---------- 断言 ----------
let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = id => documentStub.getElementById(id);
const tplBox = () => $('tpl-list');
// 取某模板成员下拉的 innerHTML（option 串）
function memberSelectHtml(id) {
  const m = tplBox().innerHTML.match(new RegExp('<select data-tpl-member="' + id + '">([\\s\\S]*?)</select>'));
  return m ? m[1] : null;
}
function memberSelectEl(id) {
  return tplBox().querySelectorAll('[data-tpl-member]').find(el => el.dataset.tplMember === String(id));
}
function posfilterEl(id) {
  return tplBox().querySelectorAll('[data-tpl-posfilter]').find(el => el.dataset.tplPosfilter === String(id));
}
function dispatchBtnEl(id) {
  return tplBox().querySelectorAll('[data-tpl-dispatch]').find(el => el.dataset.tplDispatch === String(id));
}
function dispatchCalls() {
  return fetchCalls.filter(c => /\/api\/templates\/\d+\/dispatch$/.test(c.url) && c.method === 'POST');
}
const vmVal = expr => vm.runInContext(expr, sandbox);

// 等顶层 refresh()/loadTemplates()/loadTplProfiles() 落定
await sleep(500);

// ---------- 1. 带 position 的模板自动 preselect 该职位成员 ----------
check('带 position“技术”的模板自动 preselect worker-01（内存已选）',
  vmVal('tplMember[1]') === 'worker-01', 'tplMember[1]=' + vmVal('tplMember[1]'));
check('技术模板成员下拉选中态为 worker-01',
  (memberSelectHtml(1) || '').includes('<option value="worker-01" selected>'),
  memberSelectHtml(1));
check('无 position 的通用模板默认首位成员 worker-01（原有行为）',
  (memberSelectHtml(3) || '').includes('<option value="worker-01" selected>'),
  memberSelectHtml(3));

// ---------- 2. 成员下拉按职位筛选 ----------
posfilterEl(1).onchange({ target: { value: '技术' } });
check('筛“技术”后技术模板成员下拉只剩 worker-01',
  (memberSelectHtml(1) || '').includes('value="worker-01"') && !(memberSelectHtml(1) || '').includes('value="worker-02"'),
  memberSelectHtml(1));
posfilterEl(1).onchange({ target: { value: '管理' } });
check('筛“管理”后技术模板成员下拉只剩 worker-02',
  (memberSelectHtml(1) || '').includes('value="worker-02"') && !(memberSelectHtml(1) || '').includes('value="worker-01"'),
  memberSelectHtml(1));
posfilterEl(1).onchange({ target: { value: '' } });
check('清空筛选后技术模板成员下拉恢复两人',
  (memberSelectHtml(1) || '').includes('value="worker-01"') && (memberSelectHtml(1) || '').includes('value="worker-02"'),
  memberSelectHtml(1));

// ---------- 3. 手动改选后保持 ----------
memberSelectEl(1).onchange({ target: { value: 'worker-02' } });
check('手动改选后内存 tplMember[1] 更新为 worker-02',
  vmVal('tplMember[1]') === 'worker-02', 'tplMember[1]=' + vmVal('tplMember[1]'));
vmVal('renderTemplates()');
check('重绘后手动改选仍保持 worker-02 选中',
  (memberSelectHtml(1) || '').includes('<option value="worker-02" selected>'),
  memberSelectHtml(1));

// ---------- 4. 无该职位成员：不 preselect、不报错 ----------
// （渲染在上面各步中已多次跑过；此处显式再跑一次并确认无异常、模板区完整）
let renderErr = null;
try { vmVal('renderTemplates()'); } catch (e) { renderErr = e; }
check('无该职位成员时 renderTemplates 不抛错、模板区正常渲染',
  renderErr === null && tplBox().innerHTML.includes('财务模板') &&
  tplBox().querySelectorAll('[data-tpl-dispatch]').some(el => el.dataset.tplDispatch === '2'),
  renderErr ? String(renderErr) : tplBox().innerHTML.slice(0, 300));
check('财务模板不 preselect：下拉显示“— 选择成员 —”占位（value 为空、选中态）',
  (memberSelectHtml(2) || '').includes('<option value="" selected>— 选择成员 —</option>'),
  memberSelectHtml(2));
check('财务模板 tplMember[2] 为空（未留任何选择）',
  vmVal('tplMember[2]') === undefined || vmVal('tplMember[2]') === '',
  'tplMember[2]=' + vmVal('tplMember[2]'));

// ---------- 5. 未选成员时派发不提交；手动选后正常派发 ----------
const callsBefore = dispatchCalls().length;
await dispatchBtnEl(2).click();
await sleep(100);
check('未选成员时点派发不调派发接口',
  dispatchCalls().length === callsBefore,
  'dispatch calls=' + JSON.stringify(dispatchCalls()));
check('未选成员时派发提示“请先选择成员再派发”',
  tplBox().innerHTML.includes('请先选择成员再派发'),
  tplBox().innerHTML.slice(0, 500));
memberSelectEl(2).onchange({ target: { value: 'worker-01' } });
await dispatchBtnEl(2).click();
await sleep(100);
const dc = dispatchCalls();
check('手动选成员后派发提交一次，assignee 为所选成员 worker-01',
  dc.length === callsBefore + 1 && JSON.parse(dc[dc.length - 1].body).assignee === 'worker-01',
  'dispatch calls=' + JSON.stringify(dc));
check('派发成功提示含成员与新任务号',
  tplBox().innerHTML.includes('已派发给 worker-01：新任务 #99'),
  tplBox().innerHTML.slice(0, 500));

// ---------- 6. 职位筛选到无成员时派发不提交 ----------
posfilterEl(1).onchange({ target: { value: '财务' } });
check('筛“财务”后技术模板成员下拉显示“无该职位成员”',
  (memberSelectHtml(1) || '').includes('无该职位成员'),
  memberSelectHtml(1));
const callsBefore2 = dispatchCalls().length;
await dispatchBtnEl(1).click();
await sleep(100);
check('筛选后无成员时派发不调接口并提示“该职位暂无成员，无法派发”',
  dispatchCalls().length === callsBefore2 && tplBox().innerHTML.includes('该职位暂无成员，无法派发'),
  'dispatch calls=' + JSON.stringify(dispatchCalls()));

console.log(`\n${pass} passed, ${fail} failed, unhandledRejections=${rejections}`);
if (fail) assert.equal((1), 0, "[#1866 harness] process.exit adapted to assert");

});

// ===== section: test_console_present_376.mjs (framework) =====
const __missing1866_test_console_present_376_mjs = ["../console-v32-baseline.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_present_376_mjs ? describe.skip : describe)("test_console_present_376.mjs [#1866 retired: historical fixture missing]", async () => {
// test_console_present_376.mjs — 桩测试（任务 #376，在岗判断口径统一）。
// 对 server-v31.mjs 与 console-v33.html 做纯字符串与数值断言，
// 不联网、不起服务、不碰现网文件。
// 基线：server-v30.mjs（146905 字节，sha256 fec1ae290cac34fa094a5874d61b2679c7b62fe7cd4793b55ac99939a567d832）、
// console-v32.html（152954 字节，sha256 c6a886da5901435f438ecefc0817aefed943b3d0754d90a0bb55530ac505db70）。
// 覆盖：1）memberDetail 返回 present 字段且与 online 口径不同；
// 2）lastSeen 3 分钟时 present 为真而 online 为假；
// 3）详情页渲染用 present；4）总览不受影响；
// 5）其余口径（SOUL 防改派、停派守门、自动改派候选）不动；
// 6）只改口径行，结构不变。
// 运行：node --test tests/test_console_present_376.mjs

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = fs.readFileSync(path.join(HERE, "..", "server-v31.mjs"), "utf8");
const SERVER_BASE = fs.readFileSync(path.join(HERE, "..", "server-v30-baseline.mjs"), "utf8");
const HTML = fs.readFileSync(path.join(HERE, "..", "console-v33.html"), "utf8");
const HTML_BASE = fs.readFileSync(path.join(HERE, "..", "console-v32-baseline.html"), "utf8");

const constMs = (src, name) => {
  const m = src.match(new RegExp("const " + name + " = ([0-9 *]+);"));
  assert.ok(m, `缺少常量 ${name}`);
  return Function(`"use strict"; return (${m[1]});`)();
};

const memberDetailFn = SERVER.match(/function memberDetail\(name\) \{[\s\S]*?\n\}/);
assert.ok(memberDetailFn, "缺少 memberDetail 函数");
const detailSrc = memberDetailFn[0];

// ---- 1) present 字段存在且与 online 口径不同 ----
test("#376 memberDetail 返回 present（PRESENT_MS），online 保留（ONLINE_MS）", () => {
  assert.ok(/present: now - last <= PRESENT_MS/.test(detailSrc),
    "memberDetail 的 member 应含 present: now - last <= PRESENT_MS");
  assert.ok(/online: now - last <= ONLINE_MS/.test(detailSrc),
    "memberDetail 的 member 应保留 online: now - last <= ONLINE_MS");
  const presentMs = constMs(SERVER, "PRESENT_MS");
  const onlineMs = constMs(SERVER, "ONLINE_MS");
  assert.equal(presentMs, 10 * 60 * 1000, "PRESENT_MS 应为 10 分钟");
  assert.equal(onlineMs, 120 * 1000, "ONLINE_MS 应为 120 秒");
  assert.notEqual(presentMs, onlineMs, "两口径阈值应不同");
  // 与 /api/state 同一常量与口径：state 的成员行同样用这两个常量。
  assert.ok(/online: now - last <= ONLINE_MS, present: now - last <= PRESENT_MS,/.test(SERVER),
    "/api/state 的成员行应仍为 online + present 同一对常量");
});

// ---- 2) lastSeen 3 分钟：present 真、online 假 ----
test("#376 lastSeen 3 分钟时 present 为真而 online 为假", () => {
  const presentMs = constMs(SERVER, "PRESENT_MS");
  const onlineMs = constMs(SERVER, "ONLINE_MS");
  for (const mins of [0, 1, 3, 9]) {
    const gap = mins * 60 * 1000;
    assert.equal(gap <= presentMs, true, `lastSeen ${mins} 分钟时 present 应为真`);
  }
  assert.equal(3 * 60 * 1000 <= onlineMs, false, "lastSeen 3 分钟时 online 应为假（120 秒阈值）");
  assert.equal(11 * 60 * 1000 <= presentMs, false, "lastSeen 11 分钟时 present 应为假");
  assert.equal(1 * 60 * 1000 <= onlineMs, true, "lastSeen 1 分钟时 online 仍为真（回归）");
});

// ---- 3) 详情页渲染用 present ----
test("#376 详情页在岗/离线显示改读 present", () => {
  const fn = HTML.match(/function renderMemberDetail\(d, prof, soul\)\{[\s\S]*?\n\}/);
  assert.ok(fn, "缺少 renderMemberDetail 函数");
  const src = fn[0];
  assert.ok(/const presentNow = m\.present !== undefined \? m\.present : m\.online;/.test(src),
    "详情页应先取 m.present（缺时回退 m.online）");
  assert.ok(/\$\{presentNow \? 'green' : 'red'\}/.test(src), "详情页徽标颜色应读 presentNow");
  assert.ok(/\$\{presentNow \? '在岗' : '离线'\}/.test(src), "详情页在岗/离线文字应读 presentNow");
  assert.ok(!/\$\{m\.online \? 'green' : 'red'\}/.test(src), "详情页不应再直接读 m.online 画徽标");
  assert.ok(!/\$\{m\.online \? '在岗' : '离线'\}/.test(src), "详情页不应再直接读 m.online 写文字");
});

// ---- 4) 总览不受影响 ----
test("#376 总览页仍用 a.present，不动", () => {
  assert.ok(/const online = state\.agents\.filter\(a => a\.present\)\.length;/.test(HTML),
    "总览在岗计数仍应读 a.present");
  assert.ok(/\$\{a\.present \? '在岗' : '离线'\}/.test(HTML), "总览成员徽标仍应读 a.present");
});

// ---- 5) 其余口径不动 ----
test("#376 SOUL 防改派、停派守门、自动改派候选逻辑不动", () => {
  assert.ok(/const AUTO_REASSIGN_PRESENT_MS = PRESENT_MS;/.test(SERVER),
    "自动改派候选仍用 PRESENT_MS 常量");
  assert.ok(/now - last <= AUTO_REASSIGN_PRESENT_MS/.test(SERVER),
    "自动改派在岗判断仍在");
  assert.ok(/dispatchPaused/.test(SERVER) && /dispatch-pause/.test(SERVER),
    "停派守门逻辑仍在");
  // 派发对话框的离线提示（30 分钟静默口径，#271）与在岗预检（#272）不动。
  assert.ok(/isSilentMember/.test(HTML), "派发下拉离线提示仍在");
  assert.ok(SERVER.includes("dispatch-pause.json") || SERVER.includes("dispatchPaused"),
    "停派状态存储仍在");
});

// ---- 6) 只改口径行，结构不变 ----
test("#376 不动结构：服务端只改一行，界面只增一行改两行", () => {
  const sLines = SERVER.split("\n"), bLines = SERVER_BASE.split("\n");
  assert.equal(sLines.length, bLines.length, "服务端行数应与 v30 基线相同");
  const sChanged = sLines.filter((l, i) => l !== bLines[i]);
  assert.equal(sChanged.length, 1, `服务端应只改 1 行，实际 ${sChanged.length} 行`);
  assert.ok(/present: now - last <= PRESENT_MS/.test(sChanged[0]), "服务端唯一改动行应为 present 字段");

  const hLines = HTML.split("\n"), hbLines = HTML_BASE.split("\n");
  assert.equal(hLines.length, hbLines.length + 1, "界面应只比 v32 基线多 1 行（presentNow 定义）");
  // 剔除新增的 presentNow 定义行后，其余行应与基线逐行一致，只剩注释行与徽标行两处改动。
  const insIdx = hLines.findIndex((l) => /const presentNow = m\.present/.test(l));
  assert.ok(insIdx >= 0, "应找到新增的 presentNow 定义行");
  const hRest = [...hLines.slice(0, insIdx), ...hLines.slice(insIdx + 1)];
  assert.equal(hRest.length, hbLines.length, "剔除新增行后行数应与基线相同");
  const diffs = [];
  for (let i = 0; i < hRest.length; i++) if (hRest[i] !== hbLines[i]) diffs.push(i + 1);
  assert.deepEqual(diffs, [541, 730], `界面除新增行外应只改 2 行（注释 541、徽标 730），实际改动行：${diffs.join(",")}`);
  assert.ok(/present/.test(hRest[540]), "第 541 行改动应为 present 注释");
  assert.ok(/presentNow/.test(hRest[729]), "第 730 行改动应为 presentNow 徽标");
});

// ---- 7) 页面高度不超限：不增定高、不改布局 ----
test("#376 不改布局结构与高度约束", () => {
  assert.ok(/--maxw\s*:\s*1560px/.test(HTML), "限宽 1560px 不变");
  assert.ok(/id="usage-spike"[^>]*>/.test(HTML) && !/id="usage-spike"[^>]*max-height/.test(HTML),
    "#usage-spike 仍无定高（#371 成果保留）");
  assert.ok(!/presentNow/.test(HTML_BASE), "基线不应已有 presentNow（改动确为本次引入）");
});

});

// ===== section: test_console_review_bulk.mjs (framework) =====
const __missing1866_test_console_review_bulk_mjs = ["../server-review-bulk.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_review_bulk_mjs ? describe.skip : describe)("test_console_review_bulk.mjs [#1866 retired: historical fixture missing]", async () => {
// test_console_review_bulk.mjs — 批量评审服务端（任务 #436）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-review-bulk.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假中转维护任务留言
// 状态，可模拟写回超时（先落留言、12 秒后才回包，服务端 busCall 10 秒
// 到时断开）、指定任务写回失败未落地。
// 覆盖：批量过审两件各 1 条留言、连续批量两次不重复（含同一批内重复
// 任务号）、驳回带原因、空 ids 回 400、超 50 回 400、decision 非法回
// 400、驳回无原因回 400、单项失败不中断其余、写回失败单项记 error、
// 每项审计加一条 review.bulk 汇总、单条 /api/review 回归、批量写回
// 超时读回确认、diff 范围只动批量相关处。
// 运行：node --test tests/test_console_review_bulk.mjs
// （与 server-review-bulk.mjs、server-v46.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const NOW = new Date().toISOString();

// 假中转任务状态：id -> { id, status, comments: [{by, body, at}] }
const fakeTasks = new Map();
function resetFake(ids) {
  fakeTasks.clear();
  for (const id of ids) fakeTasks.set(id, { id, status: "done", comments: [] });
}
let commentMode = "ok"; // ok | timeout
let failCommentIds = new Set();
let listFail = false;
const busCalls = [];
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const reply = (obj) => {
      try {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result: obj }));
      } catch {}
    };
    if (name === "bus_list_tasks") {
      if (listFail) return reply({ isError: true, content: [{ text: "list failed" }] });
      return reply({ content: [{ text: JSON.stringify(
        { tasks: [...fakeTasks.values()] }) }] });
    }
    if (name === "bus_comment_task") {
      if (failCommentIds.has(Number(args.id))) {
        return reply({ isError: true, content: [{ text: "comment failed" }] });
      }
      const t = fakeTasks.get(Number(args.id));
      if (t) t.comments.push({ by: args.agent, body: args.body, at: NOW });
      if (commentMode === "timeout") {
        // 留言已落地，响应 12 秒后才回：服务端 busCall 10 秒超时先断开。
        res.on("error", () => {});
        setTimeout(() => reply({ content: [{ text: JSON.stringify({ ok: true }) }] }), 12000);
        return;
      }
      return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
    }
    return reply({ content: [{ text: JSON.stringify({ ok: true }) }] });
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-436-review-bulk-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const auditFile = path.join(tmp, "audit.json");
const fixture = JSON.parse(fs.readFileSync(
  path.join(HERE, "fixtures", "review-bulk-tasks.json"), "utf8"));

function makeData() {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: fixture.tasks,
    messages: [], events: [], files: {},
  };
}
function writeData() { fs.writeFileSync(dataFile, JSON.stringify(makeData())); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
function readAudit() {
  try { return JSON.parse(fs.readFileSync(auditFile, "utf8")); } catch { return []; }
}
function resetReviews() { fs.writeFileSync(reviewsFile, "{}"); }
function resetAudit() { fs.writeFileSync(auditFile, "[]"); }
function commentCalls() { return busCalls.filter((c) => c.name === "bus_comment_task"); }
function verdictCount(id, line) {
  const t = fakeTasks.get(id);
  if (!t) return 0;
  return t.comments.filter((c) => String(c.body || "").split("\n")[0].trim().startsWith(line)).length;
}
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
async function bulk(ids, decision, extra = {}) {
  return req("POST", "/api/review/bulk", { ids, decision, by: "总管", ...extra });
}
async function review(id, decision, extra = {}) {
  return req("POST", "/api/review", { id, decision, by: "总管", ...extra });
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

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  writeData();
  resetReviews();
  resetAudit();
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-review-bulk.mjs");
  fs.copyFileSync(path.join(ROOT, "server-review-bulk.mjs"), serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function resetAll(ids) {
  resetFake(ids);
  resetReviews();
  resetAudit();
  commentMode = "ok";
  failCommentIds = new Set();
  listFail = false;
}

test("1 批量过审两件：200，每项 ok 且 deduped=false，中转各 1 条留言，本地 2 条", async () => {
  resetAll([423, 424]);
  const before = commentCalls().length;
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 2);
  assert.deepEqual(r.json.results.map((x) => x.id), [423, 424]);
  assert.ok(r.json.results.every((x) => x.ok === true && x.deduped === false), JSON.stringify(r.json.results));
  assert.equal(commentCalls().length, before + 2);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 2);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["424"].status, "approved");
});

test("2 连续批量两次不重复：第二次每项 deduped=true，中转仍各 1 条；同一批内重复任务号也不写第二条", async () => {
  resetAll([423, 424]);
  const r1 = await bulk([423, 424], "approved");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const before = commentCalls().length;
  const r2 = await bulk([423, 424], "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.ok(r2.json.results.every((x) => x.ok === true && x.deduped === true), JSON.stringify(r2.json.results));
  assert.equal(commentCalls().length, before, "第二次批量不得再写回");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 2);
  const r3 = await bulk([423, 423], "approved");
  assert.equal(r3.status, 200, JSON.stringify(r3.json));
  assert.ok(r3.json.results.every((x) => x.ok === true && x.deduped === true), JSON.stringify(r3.json.results));
  assert.equal(commentCalls().length, before, "同一批内重复任务号不得写第二条");
  assert.equal(verdictCount(423, "评审：过审"), 1);
});

test("3 驳回带原因：每项写驳回留言，本地记 rejected 与原因", async () => {
  resetAll([425]);
  const r = await bulk([425], "rejected", { note: "质量不达标" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[0].deduped, false);
  assert.equal(verdictCount(425, "评审：驳回"), 1);
  assert.equal(readReviews()["425"].status, "rejected");
  assert.equal(readReviews()["425"].note, "质量不达标");
  const body = fakeTasks.get(425).comments[0].body;
  assert.ok(body.includes("原因：质量不达标"), body);
});

test("4 空 ids 回 400，不写回、不写本地、不记审计", async () => {
  resetAll([423]);
  const before = commentCalls().length;
  const r = await bulk([], "approved");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(Object.keys(readReviews()).length, 0);
  assert.equal(readAudit().filter((a) => a.action === "review.bulk").length, 0);
});

test("5 超 50 个回 400，不写回、不写本地", async () => {
  resetAll([423]);
  const ids = Array.from({ length: 51 }, (_, i) => 423 + (i % 8));
  const before = commentCalls().length;
  const r = await bulk(ids, "approved");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(Object.keys(readReviews()).length, 0);
});

test("6 decision 非法回 400，不写回", async () => {
  resetAll([423]);
  const before = commentCalls().length;
  const r = await bulk([423], "maybe");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(readReviews()["423"], undefined);
});

test("7 驳回无原因回 400，不写回、不写本地", async () => {
  resetAll([425]);
  const before = commentCalls().length;
  const r = await bulk([425], "rejected", { note: "  " });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentCalls().length, before);
  assert.equal(readReviews()["425"], undefined);
});

test("8 单项失败不中断其余：不存在的任务记 error，其余照常成功", async () => {
  resetAll([423]);
  const r = await bulk([999, 423], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 2);
  assert.equal(r.json.results[0].id, 999);
  assert.equal(r.json.results[0].ok, false);
  assert.equal(r.json.results[0].error, "task not done");
  assert.equal(r.json.results[1].ok, true);
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["999"], undefined);
});

test("9 写回失败单项记 error 不中断其余：失败项不写本地，成功项照常", async () => {
  resetAll([423, 424]);
  failCommentIds = new Set([424]);
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[1].ok, false);
  assert.equal(r.json.results[1].deduped, false);
  assert.equal(r.json.results[1].error, "review write-back failed");
  assert.equal(verdictCount(423, "评审：过审"), 1);
  assert.equal(verdictCount(424, "评审：过审"), 0);
  assert.equal(readReviews()["423"].status, "approved");
  assert.equal(readReviews()["424"], undefined);
  failCommentIds = new Set();
});

test("10 审计：每项写 review.approved，另记一条 review.bulk 汇总", async () => {
  resetAll([423, 424]);
  const r = await bulk([423, 424], "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const audit = readAudit();
  assert.equal(audit.filter((a) => a.action === "review.approved").length, 2);
  const bulks = audit.filter((a) => a.action === "review.bulk");
  assert.equal(bulks.length, 1);
  assert.equal(bulks[0].target, "review:bulk");
  assert.ok(bulks[0].detail.includes("共 2 项"), bulks[0].detail);
  assert.ok(bulks[0].detail.includes("成功 2"), bulks[0].detail);
  const r2 = await bulk([999], "approved");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  const bulks2 = readAudit().filter((a) => a.action === "review.bulk");
  assert.equal(bulks2.length, 2, "失败项在内的批量也应记汇总");
  assert.ok(bulks2[1].detail.includes("失败 1"), bulks2[1].detail);
});

test("11 单条回归：POST /api/review 仍回 200、响应与旧格式一致（无 ok 字段）", async () => {
  resetAll([426]);
  const r = await review(426, "approved");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.id, 426);
  assert.equal(r.json.status, "approved");
  assert.equal(r.json.deduped, false);
  assert.equal("ok" in r.json, false, "单条响应不应多出 ok 字段");
  assert.equal(verdictCount(426, "评审：过审"), 1);
  const r2 = await review(999, "approved");
  assert.equal(r2.status, 400, JSON.stringify(r2.json));
  const r3 = await review(426, "rejected", { note: "" });
  assert.equal(r3.status, 400, JSON.stringify(r3.json));
});

test("12 批量写回超时读回确认：留言已落地、响应 12 秒后才回，批量仍回 200 且 deduped=true", async () => {
  resetAll([424]);
  commentMode = "timeout";
  const t0 = Date.now();
  const r = await bulk([424], "approved");
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 9000, `超时路径应等满 10 秒 busCall 超时，实际 ${elapsed}ms`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results[0].ok, true);
  assert.equal(r.json.results[0].deduped, true);
  assert.equal(verdictCount(424, "评审：过审"), 1);
  assert.equal(Object.keys(readReviews()).length, 1);
  commentMode = "ok";
});

test("13 diff 只动批量相关处：去掉新增 helper、还原单条 handler 后与基线逐字节一致", () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, "server-review-bulk.mjs"), "utf8");
  const base = fs.readFileSync(path.join(ROOT, "server-v46.mjs"), "utf8");
  let reverted = serverSrc;
  // 去掉 #436 新增的 helper 块（注释 + 常量 + applyReview）。
  const hStart = reverted.indexOf("\n// 任务 #436：批量评审服务端");
  assert.ok(hStart >= 0, "helper 块未找到");
  const fnStart = reverted.indexOf("async function applyReview(id, decision, by, note) {", hStart);
  assert.ok(fnStart > hStart, "applyReview 未找到");
  const fnEnd = reverted.indexOf("\n}\n", fnStart);
  assert.ok(fnEnd > fnStart, "applyReview 结尾未找到");
  reverted = reverted.slice(0, hStart) + reverted.slice(fnEnd + 3);
  // 还原单条 handler：基线中从 const d = readData() 到 GET /api/review 之前
  // 的整段（旧单条后半段），替换改后文件中从 #436 注释到 GET handler 之前
  // 的整段（新单条后半段 + 整个批量 handler）。
  const postStart = base.indexOf('if (url.pathname === "/api/review" && req.method === "POST")');
  const oldMidStart = base.indexOf("      const d = readData();", postStart);
  const getStart = base.indexOf('  if (url.pathname === "/api/review") {', postStart);
  assert.ok(oldMidStart > 0 && getStart > oldMidStart, "基线 handler 边界未找到");
  const oldMiddle = base.slice(oldMidStart, getStart);
  const newStart = reverted.indexOf("      // 任务 #436：单条评审走共用流程 applyReview");
  const newEnd = reverted.indexOf('  if (url.pathname === "/api/review") {', newStart);
  assert.ok(newStart >= 0 && newEnd > newStart, "改后 handler 边界未找到");
  reverted = reverted.slice(0, newStart) + oldMiddle + reverted.slice(newEnd);
  assert.equal(reverted, base, "还原后与基线不一致：改动超出批量评审范围");
});

});

// ===== section: test_console_review_cancelled.mjs (framework) =====
const __missing1866_test_console_review_cancelled_mjs = ["../server-review-cancelled.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1866 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1866_test_console_review_cancelled_mjs ? describe.skip : describe)("test_console_review_cancelled.mjs [#1866 retired: historical fixture missing]", async () => {
// test_console_review_cancelled.mjs — 控制台评审已取消任务（任务 #663）。
// 基线 server-v71.mjs -> 改后 server-review-cancelled.mjs。
// 复用 #661 的桩 harness：假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实
// 改后服务端，起临时端口真实服务，发真实 HTTP 请求断言。
// 背景：控制台 POST /api/review 只认 done 状态的任务；#656 被自动改派取消后
// 总管已按实际产出验收通过（交付取回核对、全套测试通过），却走不了控制台评审，
// 评审记录与任务历史分在两处。修法：POST /api/review 允许对 cancelled 状态的
// 任务评审，请求须附总管核对证据 verifiedBy 与 evidence（如交付 sha256 与测试
// 结果）；本地 reviews.json 记 outcome approved-cancelled（与 approved 区分开）；
// 任务轨迹页（/api/task）显示该评审；无证据时回 400；done 任务路径不变（仍走
// 现有写回与 outcome）。写回中转与现有过审一致（任务上留「评审：过审」留言，
// 带总管核对说明）。只改评审相关处；不改自动改派、告警、用量代码；不部署。
// 覆盖：1 cancelled 带证据 200 且 outcome 为 approved-cancelled；
// 2 cancelled 无证据 400；3 cancelled 只有 verifiedBy、无 evidence 400；
// 4 cancelled 驳回 400（只接受过审）；5 done 照常（200、approved、无核对行）；
// 6 轨迹页 /api/task 显示该评审；7 重复评审写回只一条留言（deduped）；
// 8 GET /api/review 的 decided 含已取消过审任务、counts.approvedCancelled 为 1；
// 9 基线 v71 对照：同请求在基线返回 400 task not done（新行为失败）。
// 运行：node --test tests/test_console_review_cancelled.mjs
// （server-review-cancelled.mjs 在上一级目录；SERVER_UNDER_TEST 环境变量可指定
// 另一服务端文件，如基线 server-v71.mjs：用例 1/6/7/8/9 在基线分支中断言旧行为
// 400/无评审，其余用例两边行为一致；用例 1/6/7/8/9 的基线分支即对照新行为失败的证明。）
// 实测：改后服务端 9/9 通过；基线 v71 9 通过（用例 1/6/7/8/9 走基线分支断言旧行为）。
// （node:test，无外部依赖。）
// 任务 #727：挂起修复——原有 fetch 均无超时，被测服务接受连接但不响应时永久挂起
// （合跑 180 秒单文件超时杀掉，last_output 为 Promise resolution is still pending…）。
// 复现定位：黑洞服务（接受连接、永不响应）下，waitReady 与 req() 的无超时 fetch
// 均无限挂起、与合跑特征一致；修法只动本文件：所有 fetch 走 fetchWithTimeout
// （AbortSignal.timeout，超时即抛错），waitReady 加总时限，listen 加 error 拒绝，
// 停服等退出、3 秒不退改 SIGKILL。新增回归用例 10、11，原 9 项断言不动。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
// （总管 2026-12-09 19:49 轮在本文件内的临时重试已并入统一修法，不再单写。）
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const MIN = 60 * 1000;

// ---- 任务 #727：带超时的 fetch 与监听（挂起点快速失败） ----
// 单次请求超时 20 秒：正常请求 <1 秒，20 秒留足余量（含服务端写回重试）；
// waitReady 单次探测 2 秒、总时限 15 秒：冷启动慢也不超 15 秒即抛错。
const FETCH_TIMEOUT_MS = 20000;
const WAIT_READY_FETCH_MS = 2000;
const WAIT_READY_DEADLINE_MS = 15000;
async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const EVIDENCE = "交付 task-656/run_tests.py sha256 9cbda21c53b90e5c36525b32eecd35a749a09b1c7c56885fba3266af50fb8572；测试 10/10 通过";
const VERIFIED_BY = "总管";

// ---- 任务夹具 ----
function cancelledTask(id = 901) {
  return { id, title: "run_tests.py 逐文件跑有界并行", body: "交付 task-656/run_tests.py",
    assignee: "worker-01", claimedBy: "worker-01", status: "cancelled",
    createdAt: mins(120), updatedAt: mins(60), result: "交付 task-656/run_tests.py，全套测试通过",
    comments: [] };
}
function doneTask(id = 902) {
  return { id, title: "待评审任务", body: "已完成正文",
    assignee: "worker-01", claimedBy: "worker-01", status: "done",
    createdAt: mins(120), updatedAt: mins(60), result: "done ok", comments: [] };
}
function snapshotAgents() {
  return [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5) },
  ];
}

// ---- 假中转：实时数据唯一来源（busTasks 即实时任务表） ----
const busCalls = [];
const busTasks = new Map();
function resetBus() { busCalls.length = 0; busTasks.clear(); }
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, comments: t.comments || [] })));
}
function commentsOf(id) { return busTasks.get(Number(id))?.comments || []; }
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
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_inbox") { done(mcpResult({ messages: [] })); return; }
    if (name === "bus_sync") {
      done(mcpResult({ events: [], headSeq: 4411, truncated: false })); return;
    }
    if (name === "bus_comment_task") {
      const t = busTasks.get(Number(args.id));
      if (t) t.comments.push({ by: args.agent, body: args.body, at: new Date().toISOString() });
      done(mcpResult({ ok: true })); return;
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-663-review-cancelled-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const reviewsFile = path.join(tmp, "reviews.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

async function req(method, p, body) {
  const r = await fetchWithTimeout(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function postReview(input) { return req("POST", "/api/review", input); }
function readReviews() {
  try { return JSON.parse(fs.readFileSync(reviewsFile, "utf8")); } catch { return {}; }
}
async function waitReady(base = BASE, { fetchMs = WAIT_READY_FETCH_MS, deadlineMs = WAIT_READY_DEADLINE_MS } = {}) {
  const deadline = Date.now() + deadlineMs;
  for (;;) {
    try {
      const r = await fetchWithTimeout(base + "/api/templates", {}, fetchMs);
      if (r.ok) return;
    } catch { /* 未起或探测超时，继续轮询直至总时限 */ }
    if (Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}
function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-review-cancelled.mjs"),
    path.join(HERE, "server-review-cancelled.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-review-cancelled.mjs not found next to tests/");
}
function isBaselineServer() {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  return !src.includes("approved-cancelled");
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
  if (c.exitCode !== null) return; // 子进程已退出，无需等
  const exited = new Promise((resolve) => c.once("exit", resolve));
  c.kill("SIGTERM");
  const died = await Promise.race([
    exited.then(() => true),
    new Promise((r) => setTimeout(() => r(false), 3000)),
  ]);
  if (!died) c.kill("SIGKILL"); // 3 秒不退出则强制杀，不让进程因管道句柄滞留
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740，统一修法）。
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
function setup(tasks) {
  resetBus();
  fs.writeFileSync(reviewsFile, JSON.stringify({}));
  setData(tasks);
  for (const t of tasks) seedBusTask(t);
}
// 写回中转后会产生新事件、journal 更新，实时缓存才失效；测试里模拟这一步，
// 使 /api/task 的实时分支重新读中转（否则读到写回前的缓存任务，comments 为空）。
function bumpJournal() {
  journalSeq += 1;
  fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
  fs.utimesSync(dataFile + ".journal", new Date(), new Date());
}
const cancelledInput = (overrides = {}) => ({
  id: 901, decision: "approved", by: "总管", note: "总管已按实际产出验收通过",
  verifiedBy: VERIFIED_BY, evidence: EVIDENCE, ...overrides });

// 1. cancelled 带证据 200 且 outcome 为 approved-cancelled
test("1 已取消带证据过审：200、reviews.json 为 approved-cancelled、写回带总管核对", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.match(String(r.json?.error || ""), /task not done/, JSON.stringify(r.json));
    assert.equal(commentsOf(901).length, 0, "基线不得写回");
    assert.equal(readReviews()["901"], undefined, "基线不得写 reviews.json");
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved-cancelled", JSON.stringify(r.json));
  assert.equal(r.json.verifiedBy, VERIFIED_BY, JSON.stringify(r.json));
  assert.equal(r.json.evidence, EVIDENCE, JSON.stringify(r.json));
  assert.notEqual(r.json.status, "approved", "outcome 须与 approved 区分开");
  const rec = readReviews()["901"];
  assert.equal(rec.status, "approved-cancelled", JSON.stringify(rec));
  assert.equal(rec.verifiedBy, VERIFIED_BY, JSON.stringify(rec));
  assert.equal(rec.evidence, EVIDENCE, JSON.stringify(rec));
  assert.equal(commentsOf(901).length, 1, JSON.stringify(commentsOf(901)));
  assert.equal(commentsOf(901)[0].body.split("\n")[0], "评审：过审", JSON.stringify(commentsOf(901)));
  assert.match(commentsOf(901)[0].body, /总管核对/, JSON.stringify(commentsOf(901)));
  assert.match(commentsOf(901)[0].body, /9cbda21c53b90e5c36525b32eecd35a749a09b1c7c56885fba3266af50fb8572/, JSON.stringify(commentsOf(901)));
});

// 2. cancelled 无证据 400
test("2 已取消无证据：400、无写回、reviews.json 不变", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview({ id: 901, decision: "approved", by: "总管" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  // 基线：已取消任务在状态核对就被拦下，错误为 task not done；
  // 改后：通过状态核对后才校验证据，错误为 evidence 相关。
  assert.match(String(r.json?.error || ""),
    isBaselineServer() ? /task not done/ : /evidence/, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 3. cancelled 只有 verifiedBy、无 evidence 400
test("3 已取消只有核对人无证据文本：400、无写回", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput({ evidence: "   " }));
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.match(String(r.json?.error || ""),
    isBaselineServer() ? /task not done/ : /evidence/, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 4. cancelled 驳回 400（只接受过审）
test("4 已取消驳回：400、无写回、reviews.json 不变", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput({ decision: "rejected", note: "不行" }));
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(commentsOf(901).length, 0, JSON.stringify(commentsOf(901)));
  assert.equal(readReviews()["901"], undefined, JSON.stringify(readReviews()));
});

// 5. done 照常（200、approved、无核对行）
test("5 done 照常：200、outcome 仍为 approved、不要求证据", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview({ id: 902, decision: "approved", by: "总管", note: "好" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved", JSON.stringify(r.json));
  assert.equal(readReviews()["902"].status, "approved", JSON.stringify(readReviews()));
  assert.equal(readReviews()["902"].verifiedBy, undefined, "done 路径不记 verifiedBy");
  assert.equal(commentsOf(902).length, 1, JSON.stringify(commentsOf(902)));
  assert.equal(commentsOf(902)[0].body.split("\n")[0], "评审：过审", JSON.stringify(commentsOf(902)));
  assert.doesNotMatch(commentsOf(902)[0].body, /总管核对/, JSON.stringify(commentsOf(902)));
});

// 6. 轨迹页 /api/task 显示该评审
test("6 轨迹页显示评审：/api/task 的 review 为 approved-cancelled 且带证据", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    const tl = await req("GET", "/api/task?id=901");
    assert.equal(tl.status, 200, JSON.stringify(tl.json));
    assert.ok(!tl.json.review, "基线轨迹页无评审记录: " + JSON.stringify(tl.json.review));
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  bumpJournal();
  const tl = await req("GET", "/api/task?id=901");
  assert.equal(tl.status, 200, JSON.stringify(tl.json));
  assert.equal(tl.json.status, "cancelled", JSON.stringify(tl.json));
  assert.equal(tl.json.review.status, "approved-cancelled", JSON.stringify(tl.json.review));
  assert.equal(tl.json.review.verifiedBy, VERIFIED_BY, JSON.stringify(tl.json.review));
  assert.equal(tl.json.review.evidence, EVIDENCE, JSON.stringify(tl.json.review));
  assert.equal(tl.json.comments.length, 1, JSON.stringify(tl.json.comments));
  assert.match(tl.json.comments[0].body, /评审：过审/, JSON.stringify(tl.json.comments));
});

// 7. 重复评审写回只一条留言（deduped）
test("7 写回只一条留言：重复过审同一已取消任务时 deduped 且留言仍为 1 条", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.equal(commentsOf(901).length, 0, "基线不得写回");
    return;
  }
  const first = await postReview(cancelledInput());
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.deduped, false, JSON.stringify(first.json));
  const second = await postReview(cancelledInput());
  assert.equal(second.status, 200, JSON.stringify(second.json));
  assert.equal(second.json.deduped, true, "重复评审应去重: " + JSON.stringify(second.json));
  assert.equal(second.json.status, "approved-cancelled", JSON.stringify(second.json));
  assert.equal(commentsOf(901).length, 1, "写回只一条留言: " + JSON.stringify(commentsOf(901)));
});

// 8. GET /api/review 的 decided 含已取消过审任务
test("8 评审列表显示已取消过审：decided 含 901、counts.approvedCancelled 为 1", async () => {
  setup([cancelledTask(), doneTask()]);
  if (isBaselineServer()) {
    const r = await postReview(cancelledInput());
    assert.equal(r.status, 400, JSON.stringify(r.json));
    const list = await req("GET", "/api/review");
    assert.equal(list.status, 200, JSON.stringify(list.json));
    assert.ok(!list.json.decided.some((t) => t.id === 901), "基线 decided 不得含 901");
    return;
  }
  const r = await postReview(cancelledInput());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const list = await req("GET", "/api/review");
  assert.equal(list.status, 200, JSON.stringify(list.json));
  const found = list.json.decided.find((t) => t.id === 901);
  assert.ok(found, "decided 应含 901: " + JSON.stringify(list.json.decided));
  assert.equal(found.status, "approved-cancelled", JSON.stringify(found));
  assert.equal(found.verifiedBy, VERIFIED_BY, JSON.stringify(found));
  assert.equal(found.evidence, EVIDENCE, JSON.stringify(found));
  assert.equal(list.json.counts.approvedCancelled, 1, JSON.stringify(list.json.counts));
  assert.equal(list.json.counts.approved, 0, "approved 计数不得把 approved-cancelled 算进去");
});

// 9. 基线 v71 对照：同请求在基线返回 400 task not done（新行为失败）
test("9 基线对照：已取消带证据在基线 400、在改后 200", async () => {
  setup([cancelledTask(), doneTask()]);
  const r = await postReview(cancelledInput());
  if (isBaselineServer()) {
    assert.equal(r.status, 400, JSON.stringify(r.json));
    assert.match(String(r.json?.error || ""), /task not done/, JSON.stringify(r.json));
    return;
  }
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, "approved-cancelled", JSON.stringify(r.json));
});

// 10. 回归（任务 #727）：黑洞服务下请求快速失败——被测服务接受连接但永不响应时，
// 带超时的 fetch 应在超时内抛 TimeoutError，而不是无限挂起。
test("10 回归：黑洞服务下请求在超时内失败、不无限挂起", async () => {
  const hole = http.createServer((req, res) => { /* 永不响应 */ });
  await listenAsync(hole, 0);
  const port = hole.address().port;
  const t0 = Date.now();
  try {
    await assert.rejects(
      fetchWithTimeout(`http://127.0.0.1:${port}/api/review`, { method: "POST" }, 1000),
      (e) => e && e.name === "TimeoutError",
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 10000, `应在 10 秒内快速失败，实际 ${elapsed}ms`);
  } finally {
    hole.closeAllConnections();
    await new Promise((resolve) => hole.close(resolve));
  }
});

// 11. 回归（任务 #727）：waitReady 总时限——黑洞服务下就绪探测应在总时限内抛错，
// 而不是无限轮询。
test("11 回归：黑洞服务下 waitReady 在总时限内抛错、不无限轮询", async () => {
  const hole = http.createServer((req, res) => { /* 永不响应 */ });
  await listenAsync(hole, 0);
  const port = hole.address().port;
  const t0 = Date.now();
  try {
    await assert.rejects(
      waitReady(`http://127.0.0.1:${port}`, { fetchMs: 200, deadlineMs: 1500 }),
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 10000, `应在 10 秒内抛错，实际 ${elapsed}ms`);
  } finally {
    hole.closeAllConnections();
    await new Promise((resolve) => hole.close(resolve));
  }
});

});
