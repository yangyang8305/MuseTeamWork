// test_console_task_reassign.mjs — 控制台手动改派接口单体测试（任务 #256）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-reassign.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 改派顺序：bus_comment_task（留言原因）→ bus_cancel_task（取消原任务）→
// bus_create_task（同标题同正文建新任务）；任一步中转失败回 502 且不建新任务；
// 成功后记一条审计 task.reassigned（GET /api/audit 可查）。
// 运行：node --test tests/test_console_task_reassign.mjs
// （server-reassign.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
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
const NOW = new Date().toISOString();
const REASON = "worker-01 请假，改派接手";

const DATA = {
  seq: 12,
  agents: [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
  ],
  tasks: [
    { id: 11, title: "待改派任务", body: "改派正文：从共享工作区读 smoke.txt 算 sha256 写回",
      assignee: "worker-01", claimedBy: null, status: "queued",
      createdAt: "2026-11-30T09:00:00.000Z", updatedAt: "2026-11-30T09:00:00.000Z" },
    { id: 12, title: "已完成任务", body: "已完成正文",
      assignee: "worker-01", claimedBy: "worker-01", status: "done",
      createdAt: "2026-11-30T08:00:00.000Z", updatedAt: "2026-11-30T08:30:00.000Z" },
    { id: 13, title: "已取消任务", body: "已取消正文",
      assignee: "worker-01", claimedBy: null, status: "cancelled",
      createdAt: "2026-11-30T07:00:00.000Z", updatedAt: "2026-11-30T07:10:00.000Z" },
  ],
  messages: [],
  events: [],
  files: {},
};

// 假中转：只认 JSON-RPC tools/call，记录每次调用。bus_create_task 返回
// 自增的新任务 id（从 99 起）；failTool 命中的工具返回 isError（模拟中转失败）。
const busCalls = [];
let failTool = null;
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
    if (failTool && name === failTool) {
      result = { isError: true, content: [{ text: "fake bus down" }] };
    } else if (name === "bus_create_task") {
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-reassign-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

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
async function auditList() {
  const r = await req("GET", "/api/audit");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(Array.isArray(r.json.audit), JSON.stringify(r.json));
  return r.json.audit;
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
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-reassign.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-reassign.mjs"), serverFile);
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

test("成功改派：200，新任务 id 与目标成员、原任务 id 齐全", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/11/reassign",
    { agent: "worker-02", reason: REASON, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.taskId, 99);
  assert.equal(r.json.id, 99);
  assert.equal(r.json.assignee, "worker-02");
  assert.equal(r.json.fromAssignee, "worker-01");
  assert.equal(r.json.oldTaskId, 11);
  assert.equal(r.json.title, "待改派任务");
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(calls));
});

test("原任务已取消：bus_cancel_task 收到原任务 id，且在建新任务之前", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/11/reassign",
    { agent: "worker-02", reason: REASON, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const calls = reassignCallsSince(before);
  const cancel = calls.find((c) => c.name === "bus_cancel_task");
  assert.ok(cancel, JSON.stringify(calls));
  assert.equal(cancel.args.id, 11);
  assert.equal(cancel.args.agent, "console");
  assert.ok(calls.findIndex((c) => c.name === "bus_cancel_task")
    < calls.findIndex((c) => c.name === "bus_create_task"));
});

test("新任务标题正文一致：bus_create_task 的 title/body 与原任务相同", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/11/reassign",
    { agent: "worker-02", reason: REASON, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const calls = reassignCallsSince(before);
  const create = calls.find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(calls));
  assert.equal(create.args.title, "待改派任务");
  assert.equal(create.args.body, "改派正文：从共享工作区读 smoke.txt 算 sha256 写回");
  assert.equal(create.args.assignee, "worker-02");
  assert.equal(create.args.agent, "console");
});

test("原因留言：bus_comment_task 在原任务上留言，含改派原因与目标成员", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/11/reassign",
    { agent: "worker-02", reason: REASON, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const calls = reassignCallsSince(before);
  const comment = calls.find((c) => c.name === "bus_comment_task");
  assert.ok(comment, JSON.stringify(calls));
  assert.equal(comment.args.id, 11);
  assert.equal(comment.args.agent, "console");
  assert.ok(comment.args.body.includes(REASON), JSON.stringify(comment.args));
  assert.ok(comment.args.body.includes("worker-02"), JSON.stringify(comment.args));
  assert.ok(comment.args.body.includes("worker-01"), JSON.stringify(comment.args));
  assert.ok(calls.findIndex((c) => c.name === "bus_comment_task")
    < calls.findIndex((c) => c.name === "bus_cancel_task"));
});

test("非法目标：400 且不调任何中转写接口", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/11/reassign",
    { agent: "nobody", reason: REASON, by: "chovy" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});

test("原任务已完成：400 且不调任何中转写接口", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/12/reassign",
    { agent: "worker-02", reason: REASON, by: "chovy" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});

test("中转取消失败不建新任务：502，无 bus_create_task，且不记审计", async () => {
  const auditBefore = await auditList();
  const before = busCalls.length;
  failTool = "bus_cancel_task";
  try {
    const r = await req("POST", "/api/tasks/11/reassign",
      { agent: "worker-02", reason: REASON, by: "chovy" });
    assert.equal(r.status, 502, JSON.stringify(r.json));
  } finally {
    failTool = null;
  }
  const calls = reassignCallsSince(before);
  assert.ok(calls.some((c) => c.name === "bus_comment_task"), JSON.stringify(calls));
  assert.ok(calls.some((c) => c.name === "bus_cancel_task"), JSON.stringify(calls));
  assert.equal(calls.filter((c) => c.name === "bus_create_task").length, 0,
    JSON.stringify(calls));
  const auditAfter = await auditList();
  assert.equal(auditAfter.length, auditBefore.length,
    `取消失败不应记审计：${auditBefore.length} -> ${auditAfter.length}`);
});

test("审计有记录：成功改派后最新一条为 task.reassigned，字段齐全", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/11/reassign",
    { agent: "worker-02", reason: REASON, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(reassignCallsSince(before).some((c) => c.name === "bus_create_task"));
  const list = await auditList();
  assert.ok(list.length > 0, JSON.stringify(list));
  const e = list[0]; // 最新在前
  assert.equal(e.action, "task.reassigned");
  assert.equal(e.target, "task:11");
  assert.equal(e.actor, "chovy");
  assert.ok(e.detail.includes(`#${r.json.taskId}`), JSON.stringify(e));
  assert.ok(e.detail.includes("worker-02"), JSON.stringify(e));
  assert.ok(e.detail.includes(REASON), JSON.stringify(e));
  assert.equal(typeof e.at, "string");
});

test("原任务不存在：404 且不调任何中转写接口", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/999/reassign",
    { agent: "worker-02", reason: REASON, by: "chovy" });
  assert.equal(r.status, 404, JSON.stringify(r.json));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});

test("中转留言失败不取消不建新任务：502，只有 comment 调用", async () => {
  const before = busCalls.length;
  failTool = "bus_comment_task";
  try {
    const r = await req("POST", "/api/tasks/11/reassign",
      { agent: "worker-02", reason: REASON, by: "chovy" });
    assert.equal(r.status, 502, JSON.stringify(r.json));
  } finally {
    failTool = null;
  }
  const calls = reassignCallsSince(before);
  assert.equal(calls.filter((c) => c.name === "bus_comment_task").length, 1,
    JSON.stringify(calls));
  assert.equal(calls.filter((c) => c.name === "bus_cancel_task").length, 0,
    JSON.stringify(calls));
  assert.equal(calls.filter((c) => c.name === "bus_create_task").length, 0,
    JSON.stringify(calls));
});

test("中转建任务失败：502，已留言已取消但不记审计", async () => {
  const auditBefore = await auditList();
  const before = busCalls.length;
  failTool = "bus_create_task";
  try {
    const r = await req("POST", "/api/tasks/11/reassign",
      { agent: "worker-02", reason: REASON, by: "chovy" });
    assert.equal(r.status, 502, JSON.stringify(r.json));
  } finally {
    failTool = null;
  }
  const calls = reassignCallsSince(before);
  assert.deepEqual(calls.map((c) => c.name),
    ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(calls));
  const auditAfter = await auditList();
  assert.equal(auditAfter.length, auditBefore.length,
    `建任务失败不应记审计：${auditBefore.length} -> ${auditAfter.length}`);
});

test("缺字段：400（缺 reason；空 agent）且不调任何中转写接口", async () => {
  const before = busCalls.length;
  const noReason = await req("POST", "/api/tasks/11/reassign",
    { agent: "worker-02", by: "chovy" });
  assert.equal(noReason.status, 400, JSON.stringify(noReason.json));
  const emptyAgent = await req("POST", "/api/tasks/11/reassign",
    { agent: "   ", reason: REASON, by: "chovy" });
  assert.equal(emptyAgent.status, 400, JSON.stringify(emptyAgent.json));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});

test("原任务已取消状态：400 且不调任何中转写接口", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/tasks/13/reassign",
    { agent: "worker-02", reason: REASON, by: "chovy" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(reassignCallsSince(before).length, 0, JSON.stringify(busCalls.slice(before)));
});
