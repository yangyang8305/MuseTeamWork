// test_console_auto_reassign_fix.mjs — 控制台自动改派修缺陷单体测试（任务 #275）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-auto-reassign-fix.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 缺陷背景：console 服务号角色是 worker、每 4 分钟发心跳、进行中任务 0 个，
// onDutyWorkers 按“在岗、任务最少”把它排第一；但它只发心跳、永远不会领取任务，
// 实测 #269 改派给 console 后新任务 #273 一直排队。
// 修复：onDutyWorkers 按名字排除 console；手动改派 POST /api/tasks/:id/reassign
// 目标为 console 时回 400 并说明原因；候选只剩 console 时 targets 为空，
// 走原有“无在岗成员只告警不改派”分支。
// 覆盖：console 心跳新鲜也不被选中、只剩 console 时不改派只告警、
// 手动改派目标 console 拒绝 400、原有条件一/条件二回归、
// 手动改派正常成员仍成功、已归档成员仍被排除。
// 运行：node --test tests/test_console_auto_reassign_fix.mjs
// （server-auto-reassign-fix.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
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
const T0 = Date.now();
const mins = (m) => new Date(T0 - m * 60000).toISOString();

// 成员：worker-01 默认静默 50 分钟；worker-02/worker-03 默认在岗；
// console 默认角色 worker、心跳新鲜、进行中任务 0 个——正是 #269 实测的
// 缺陷形态：不排除时按名字排序它会排在 worker-02 前面。
// overrides 按名字覆盖字段（如 { "worker-02": { archived: true } }）。
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(50) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "console", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
  ];
  return base.map((a) => ({ ...a, ...(overrides[a.name] || {}) }));
}
function setData(tasks, agentOverrides = {}, events = []) {
  fs.writeFileSync(dataFile, JSON.stringify({
    seq: 12, agents: agents(agentOverrides), tasks, messages: [], events, files: {},
  }));
}
function claimEvent(id, by, minsAgo) {
  return { seq: id, at: mins(minsAgo), actor: by, type: "task.claim",
    summary: `task #${id} claimed by ${by}` };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用。bus_create_task 返回
// 自增的新任务 id（从 99 起）。
const busCalls = [];
let nextTaskId = 99;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    let result;
    if (name === "bus_create_task") {
      result = { content: [{ text: JSON.stringify({
        id: nextTaskId, task: { id: nextTaskId },
        title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }) }] };
      nextTaskId += 1;
    } else {
      result = { content: [{ text: JSON.stringify({ ok: true }) }] };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-auto-reassign-fix-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const serverFile = path.join(tmp, "server-auto-reassign-fix.mjs");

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
      FLEET_WS_ROOT: path.join(tmp, "ws"),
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

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(path.join(HERE, "..", "server-auto-reassign-fix.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("console 心跳新鲜、角色 worker、任务 0 个也不被自动改派选中", async () => {
  // 缺陷形态：console 与 worker-02/worker-03 都是 0 个进行中任务，
  // 按名字排序 console 会排第一；修复后应改派给 worker-02。
  setData([{ id: 41, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 41, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  assert.notEqual(r.results[0].to, "console", JSON.stringify(r));
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(calls));
  assert.equal(calls[2].args.assignee, "worker-02", JSON.stringify(calls));
});

test("只剩 console 在岗时不改派只告警", async () => {
  // worker-02/worker-03 也静默，只剩 console 心跳新鲜：视为无在岗成员。
  setData([{ id: 42, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }],
    { "worker-02": { lastSeenAt: mins(50) }, "worker-03": { lastSeenAt: mins(50) } });
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 0, JSON.stringify(r));
  assert.equal(r.alerted, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 42, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "alert-only", JSON.stringify(r));
  assert.equal(r.results[0].reason, "no on-duty member", JSON.stringify(r));
  // 不留言、不取消、不建任务。
  assert.deepEqual(reassignCallsSince(before), [], JSON.stringify(busCalls.slice(before)));
  const s = await autoState();
  const h = s.history.find((x) => x.taskId === 42 && x.outcome === "alert-only");
  assert.ok(h, JSON.stringify(s.history));
  assert.equal(h.to, null, JSON.stringify(h));
});

test("手动改派目标 console 拒绝 400 并说明原因", async () => {
  setData([{ id: 43, title: "待改派任务", body: "待改派正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }]);
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/43/reassign",
    { agent: "console", reason: "测试改派", by: "总管" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "service-account", JSON.stringify(r.json));
  assert.ok(String(r.json.reason).includes("服务号"), JSON.stringify(r.json));
  // 拒绝时不留言、不取消、不建任务。
  assert.equal(busCalls.length, before, JSON.stringify(busCalls.slice(before)));
});

test("条件一回归：成员静默且任务排队，自动改派给在岗成员", async () => {
  setData([{ id: 44, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 44, JSON.stringify(r));
  assert.equal(r.results[0].outcome, "reassigned", JSON.stringify(r));
  assert.equal(r.results[0].condition, "member-silent", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(calls));
});

test("条件二回归：任务领取 40 分钟无完成，自动改派", async () => {
  setData([{ id: 45, title: "卡住任务", body: "卡住正文", assignee: "worker-01",
    claimedBy: "worker-01", status: "claimed",
    createdAt: mins(50), updatedAt: mins(40) }],
    {}, [claimEvent(45, "worker-01", 40)]);
  const before = busCalls.length;
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 45, JSON.stringify(r));
  assert.equal(r.results[0].condition, "task-stuck", JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-02", JSON.stringify(r));
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(calls));
  const comment = calls.find((c) => c.name === "bus_comment_task");
  assert.ok(comment.args.body.includes("领取后超 30 分钟"), JSON.stringify(comment.args));
});

test("手动改派给正常成员仍成功", async () => {
  setData([{ id: 46, title: "待改派任务", body: "待改派正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }]);
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/46/reassign",
    { agent: "worker-02", reason: "测试改派", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02", JSON.stringify(r.json));
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"], JSON.stringify(calls));
  assert.equal(calls[2].args.assignee, "worker-02", JSON.stringify(calls));
});

test("已归档成员仍被排除在改派目标之外", async () => {
  setData([{ id: 47, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) }],
    { "worker-02": { archived: true } });
  const r = await runCheck();
  assert.equal(r.reassigned, 1, JSON.stringify(r));
  assert.equal(r.results[0].taskId, 47, JSON.stringify(r));
  assert.equal(r.results[0].to, "worker-03", JSON.stringify(r));
});
