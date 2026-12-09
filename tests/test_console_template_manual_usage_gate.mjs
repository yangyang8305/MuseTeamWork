// test_console_template_manual_usage_gate.mjs — 模板派发与手动改派
// 用量守门测试（任务 #536）。
// 基线 server-v58.mjs -> 改后 server-template-manual-usage-gate.mjs。
// 用假中转（fake bus MCP）+ 假 fleet-ws + 临时目录跑真实改后服务端：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言（POST
// /api/templates/:id/dispatch 与 POST /api/tasks/:id/reassign；自动
// 改派定时器用 AUTO_REASSIGN_INTERVAL_MS 压到 1 小时，回归用例经
// POST /api/auto-reassign/run 立刻触发）。usage.json / templates.json /
// audit.json / dispatch-pause.json 桩在临时目录（服务端 DIR 即临时
// 目录），每用例按需写/删；不碰任何真令牌，不联网，不动现网文件。
// 背景：#534 只修了自动改派；模板派发与手动改派建任务前同样只查
// 在岗/停派，不读 usage.json，本周用量 ≥80% 的成员仍能从控制台拿到
// 新任务，与 fleet_send.py 派活守门不一致。
// 修法（只动两处派发目标选择相关处）：两处建任务前与 #534 同口径
// （共用 readUsageGate）拒绝本周用量 ≥ alert_at_pct（usage.json 的
// alert_at_pct，缺省 80）的目标：模板派发回 409（原因写明用量与
// 警戒线，中转上无新任务，不写审计成功记录，只记拒绝审计）；手动
// 改派回 400（与 console/桩号目标同类拒绝口径，不留言、不取消原
// 任务、不建新任务）；usage.json 读失败时按原有行为放行并记一条
// console.error 可见日志，不阻断派发。不改自动改派、不改 95% 自动
// 停派、不改告警计算。
// 覆盖：模板 81% 回 409 无新任务、79% 回 200 建出、usage 缺失放行
// +日志、恰好到线/自定义警戒线；手动 81% 回 400 原任务不取消、
// 79% 正常改派、usage 缺失放行+日志；与在岗预检/停派/console/桩号
// 既有拒绝不冲突回归；自动改派超线排除不回归（共用函数）；diff 范围。
// 运行：node --test tests/test_console_template_manual_usage_gate.mjs
// （server-template-manual-usage-gate.mjs 在上一级目录；
// SERVER_UNDER_TEST 环境变量可指定另一服务端文件，如基线
// server-v58.mjs，用于验证同套测试在基线上能检出缺陷——超线拒绝
// 那几项在基线上应失败。diff 范围检查的基线取 BASELINE_SERVER，或
// 上一级 server-v58.mjs / server-v58.mjs.b64，找不到时跳过该项。）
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

// 成员：worker-01/worker-02/worker-03 默认心跳新鲜（在岗预检放行）；
// console 服务号、stub-bot-341 测试桩都在册（手动改派既有 400 回归）。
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
function seedAutoState() {
  fs.writeFileSync(autoFile, JSON.stringify(
    { enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [] }, null, 2));
}
// 桩 usage.json：members 为 {name: week_pct}；alertAt 为 undefined 时
// 不写 alert_at_pct 字段（测缺省 80）。
function setUsage(members, alertAt) {
  const usage = { members: Object.entries(members)
    .map(([name, week_pct]) => ({ name, week_pct })) };
  if (alertAt !== undefined) usage.alert_at_pct = alertAt;
  fs.writeFileSync(usageFile, JSON.stringify(usage, null, 2));
}
function removeUsage() {
  fs.rmSync(usageFile, { force: true });
}
function setDispatchPause(names) {
  fs.writeFileSync(pauseFile, JSON.stringify(
    names.map((name) => ({ name, pausedAt: mins(5), by: "总管" })), null, 2));
}
function seedTemplate() {
  fs.writeFileSync(templatesFile, JSON.stringify([
    { id: 1, name: "冒烟模板", title: "模板任务", body: "模板正文",
      position: null, createdAt: mins(60) },
  ], null, 2));
}
function resetAudit() {
  fs.writeFileSync(auditFile, "[]");
}
function readAudit() {
  try { return JSON.parse(fs.readFileSync(auditFile, "utf8")); } catch { return []; }
}
// 原任务：worker-01 名下排队任务（手动改派对象）。
function queuedTask(id, assignee = "worker-01") {
  return { id, title: "原任务", body: "原正文", assignee,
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-536-usage-gate-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const usageFile = path.join(tmp, "usage.json");
const pauseFile = path.join(tmp, "dispatch-pause.json");
const templatesFile = path.join(tmp, "templates.json");
const auditFile = path.join(tmp, "audit.json");
const serverFile = path.join(tmp, "server-under-test.mjs");

const WRITE_TOOLS = new Set(["bus_comment_task", "bus_cancel_task", "bus_create_task"]);
function writeCallsSince(n) {
  return busCalls.slice(n).filter((c) => WRITE_TOOLS.has(c.name));
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
function dispatchTemplate(agent) {
  return req("POST", "/api/templates/1/dispatch", { agent, by: "总管" });
}
function reassign(id, agent) {
  return req("POST", `/api/tasks/${id}/reassign`,
    { agent, reason: "总管手动指定", by: "总管" });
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
    path.join(HERE, "..", "server-template-manual-usage-gate.mjs"),
    path.join(HERE, "server-template-manual-usage-gate.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-template-manual-usage-gate.mjs not found next to tests/");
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
      FLEET_WS_TOKEN: "fake-ws-token",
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
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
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

// 每用例准备：重置假中转/模板/审计/停派表，本地与中转各放一份
// worker-01 名下排队任务；usage 由各用例自己桩。
function setup(id, agentOverrides = {}) {
  resetBus();
  wsPuts.length = 0;
  seedAutoState();
  setDispatchPause([]);
  seedTemplate();
  resetAudit();
  const t = queuedTask(id);
  setData([t], agentOverrides);
  seedBusTask(t);
}

test("1 模板派发给本周用量 81% 的成员回 409，无新任务、无审计成功记录", async () => {
  setup(701);
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-usage-over-limit", JSON.stringify(r.json));
  assert.equal(r.json.agent, "worker-02", JSON.stringify(r.json));
  assert.equal(r.json.week_pct, 81, JSON.stringify(r.json));
  assert.equal(r.json.alert_at_pct, 80, JSON.stringify(r.json));
  assert.match(r.json.reason, /81%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /80%/, JSON.stringify(r.json));
  // 中转上无新任务：不建任务（也不留言/取消）。
  assert.deepEqual(writeCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.size, 1, "只有原任务，无新任务");
  // 不写审计成功记录；只记一条拒绝审计。
  const audit = readAudit();
  assert.ok(!audit.some((a) => a.action === "template.dispatch"), JSON.stringify(audit));
  assert.ok(audit.some((a) => a.action === "task.dispatch-refused"
    && /81%/.test(a.detail) && /80%/.test(a.detail)), JSON.stringify(audit));
});

test("2 模板派发给本周用量 79% 的成员回 200 建出", async () => {
  setup(702);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  const create = writeCallsSince(before).find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(busCalls.slice(before)));
  assert.equal(create.args.assignee, "worker-02", JSON.stringify(create));
  assert.ok(readAudit().some((a) => a.action === "template.dispatch"),
    JSON.stringify(readAudit()));
});

test("3 模板派发 usage.json 缺失时按原有行为放行，并记一条可见日志", async () => {
  setup(703);
  removeUsage();
  const logBefore = childLog.length;
  const r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(await waitLogSince(logBefore, "template dispatch usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("4 模板派发恰好到线/自定义警戒线：80%=线回 409，线 50 时 60% 回 409、49% 放行", async () => {
  setup(704);
  setUsage({ "worker-01": 10, "worker-02": 80, "worker-03": 10 }, 80);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  setup(705);
  setUsage({ "worker-01": 10, "worker-02": 60, "worker-03": 10 }, 50);
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.match(r.json.reason, /60%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /50%/, JSON.stringify(r.json));
  setup(706);
  setUsage({ "worker-01": 10, "worker-02": 49, "worker-03": 10 }, 50);
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // alert_at_pct 缺失缺省 80：81% 仍拒绝。
  setup(707);
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 });
  r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.alert_at_pct, 80, JSON.stringify(r.json));
});

test("5 手动改派给本周用量 81% 的成员回 400，原任务不取消、无新任务", async () => {
  setup(708);
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await reassign(708, "worker-02");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-usage-over-limit", JSON.stringify(r.json));
  assert.equal(r.json.week_pct, 81, JSON.stringify(r.json));
  assert.equal(r.json.alert_at_pct, 80, JSON.stringify(r.json));
  assert.match(r.json.reason, /81%/, JSON.stringify(r.json));
  assert.match(r.json.reason, /80%/, JSON.stringify(r.json));
  // 不留言、不取消原任务、不建新任务。
  assert.deepEqual(writeCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(708).status, "queued", "原任务未取消");
  assert.equal(busTasks.size, 1, "无新任务");
  assert.ok(!readAudit().some((a) => a.action === "task.reassigned"),
    JSON.stringify(readAudit()));
});

test("6 手动改派给本周用量 79% 的成员正常改派", async () => {
  setup(709);
  setUsage({ "worker-01": 10, "worker-02": 79, "worker-03": 10 }, 80);
  const before = busCalls.length;
  const r = await reassign(709, "worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.deepEqual(writeCallsSince(before).map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(busCalls.slice(before)));
  assert.equal(busTasks.get(709).status, "cancelled", "原任务已取消");
});

test("7 手动改派 usage.json 缺失时按原有行为放行，并记一条可见日志", async () => {
  setup(710);
  removeUsage();
  const logBefore = childLog.length;
  const r = await reassign(710, "worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  assert.ok(await waitLogSince(logBefore, "manual reassign usage gate"),
    "usage 读失败应记 console.error 可见日志; log: " + childLog.slice(logBefore));
});

test("8 既有拒绝不冲突回归：停派成员两处仍回 409 member-dispatch-paused", async () => {
  setup(711);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80);
  setDispatchPause(["worker-02"]);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-dispatch-paused", JSON.stringify(r.json));
  r = await reassign(711, "worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-dispatch-paused", JSON.stringify(r.json));
  assert.equal(busTasks.get(711).status, "queued", "原任务未取消");
});

test("9 既有拒绝不冲突回归：静默成员两处仍回 409 member-silent（在岗预检）", async () => {
  setup(712, { "worker-02": { lastSeenAt: mins(50) } });
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10 }, 80);
  let r = await dispatchTemplate("worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  r = await reassign(712, "worker-02");
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent", JSON.stringify(r.json));
  assert.equal(busTasks.get(712).status, "queued", "原任务未取消");
});

test("10 既有拒绝不冲突回归：手动改派给 console/桩号仍回 400", async () => {
  setup(713);
  setUsage({ "worker-01": 10, "worker-02": 10, "worker-03": 10,
    console: 10, "stub-bot-341": 10 }, 80);
  let r = await reassign(713, "console");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "service-account", JSON.stringify(r.json));
  r = await reassign(713, "stub-bot-341");
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "stub-member", JSON.stringify(r.json));
  assert.equal(busTasks.get(713).status, "queued", "原任务未取消");
});

test("11 自动改派超线排除不回归：共用 readUsageGate 后 81% 仍被排除", async () => {
  // 原指派 worker-01 静默 50 分钟、排队 20 分钟（member-silent）；
  // worker-02 用量 81%、worker-03 用量 10%，自动改派应选 worker-03。
  setup(714, { "worker-01": { lastSeenAt: mins(50) } });
  setUsage({ "worker-01": 10, "worker-02": 81, "worker-03": 10 }, 80);
  const r = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.reassigned, 1, JSON.stringify(r.json));
  assert.equal(r.json.results[0].to, "worker-03", JSON.stringify(r.json));
});

test("12 diff 范围：相对 v58 基线只动两处派发目标选择相关处", async (t) => {
  const baseline = resolveBaseline();
  if (!baseline) {
    t.skip("找不到 v58 基线（BASELINE_SERVER / ../server-v58.mjs[.b64]），跳过 diff 检查");
    return;
  }
  const current = fs.readFileSync(resolveServerSource(), "utf8");
  const { added, deleted } = diffLines(baseline, current);
  // 被测文件就是基线本身时无 diff，范围检查平凡通过（缺陷检出靠
  // 上面的超线拒绝用例在基线上失败）。
  if (added.length === 0 && deleted.length === 0) return;
  // 删除的基线行只允许落在基线 autoReassignUsageExcluded 函数体内
  // （抽共用 readUsageGate 时改写的日志/集合构造行）。
  const baseLines = baseline.split("\n");
  const baseGateStart = baseLines.findIndex(
    (l) => l.startsWith("function autoReassignUsageExcluded"));
  assert.ok(baseGateStart >= 0, "基线应含 autoReassignUsageExcluded");
  let baseGateEnd = baseGateStart;
  while (baseGateEnd < baseLines.length && baseLines[baseGateEnd] !== "}") baseGateEnd += 1;
  for (const d of deleted) {
    assert.ok(d.line - 1 >= baseGateStart && d.line - 1 <= baseGateEnd,
      `基线第 ${d.line} 行被删改，超出两处派发相关范围: ${d.text}`);
  }
  // 新增行只允许是注释，或落在共用用量守门函数区（readUsageGate 到
  // onDutyWorkers 之前）、模板派发 handler、手动改派 handler 内
  // （自动改派选择、95% 自动停派、告警计算均未动）。
  const lines = current.split("\n");
  const gateStart = lines.findIndex((l) => l.startsWith("function readUsageGate"));
  const dutyStart = lines.findIndex((l) => l.startsWith("function onDutyWorkers"));
  assert.ok(gateStart >= 0 && dutyStart > gateStart,
    "改后服务端应含 readUsageGate 且在 onDutyWorkers 之前");
  const tplStart = lines.findIndex((l) => l.includes("match(/^\\/api\\/templates\\/(\\d+)\\/dispatch$/)"));
  const tplEnd = lines.findIndex((l, i) => i > tplStart && l.includes('url.pathname === "/api/tasks"'));
  const manStart = lines.findIndex((l) => l.includes("match(/^\\/api\\/tasks\\/(\\d+)\\/reassign$/)"));
  const manEnd = lines.findIndex((l, i) => i > manStart && l.includes("/api/ws/upload"));
  assert.ok(tplStart >= 0 && tplEnd > tplStart, "应能定位模板派发 handler");
  assert.ok(manStart >= 0 && manEnd > manStart, "应能定位手动改派 handler");
  const inRange = (line) => {
    const i = line - 1;
    return (i >= gateStart && i < dutyStart)
      || (i >= tplStart && i < tplEnd)
      || (i >= manStart && i < manEnd);
  };
  for (const a of added) {
    if (a.text.trim().startsWith("//")) continue;
    assert.ok(inRange(a.line),
      `新增第 ${a.line} 行超出两处派发相关范围: ${a.text}`);
  }
});

function resolveBaseline() {
  const candidates = [];
  if (process.env.BASELINE_SERVER) candidates.push(process.env.BASELINE_SERVER);
  candidates.push(path.join(HERE, "..", "server-v58.mjs"));
  candidates.push(path.join(HERE, "server-v58.mjs"));
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return fs.readFileSync(cand, "utf8");
  }
  for (const cand of [path.join(HERE, "..", "server-v58.mjs.b64"),
    path.join(HERE, "server-v58.mjs.b64")]) {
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
