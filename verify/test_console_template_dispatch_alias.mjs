// test_console_template_dispatch_alias.mjs — 模板派发字段别名单体测试（任务 #367）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-template-alias.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 修法：POST /api/templates/:id/dispatch 同时接受 agent 与 assignee，
// assignee 是 agent 的别名，agent 优先；两者都空（或非字符串）仍 400
// need agent；其余行为不变（未知成员 400、停派 409、在岗预检 409、
// 审计 template.dispatch 记派发成员）。
// 验收覆盖：agent、assignee、两字段齐发（agent 优先）、都不发（仍 400）
// 四种情况，另加空白/非字符串与未知成员；其中 assignee 一例为真派验证
// （真实 HTTP 派发、假中转返回新建任务 id）。
// 运行：node --test tests/test_console_template_dispatch_alias.mjs
// （server-template-alias.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = fs.existsSync(path.join(HERE, "server-template-alias.mjs"))
  ? path.join(HERE, "server-template-alias.mjs")
  : path.join(HERE, "..", "server-template-alias.mjs");
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();

const DATA = {
  seq: 5,
  agents: [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
  ],
  tasks: [], messages: [], events: [], files: {},
};

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回新建任务。
const busCalls = [];
let nextTaskId = 701;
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
        id: nextTaskId++, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }) }] };
    } else {
      result = { content: [{ text: JSON.stringify({ ok: true }) }] };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-template-alias-"));

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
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
async function makeTemplate(name, body) {
  const r = await req("POST", "/api/templates",
    { name, title: `模板：${name}`, body });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.id;
}
function createCallsSince(n) {
  return busCalls.slice(n).filter((c) => c.name === "bus_create_task");
}
async function latestDispatchAudit() {
  const r = await req("GET", "/api/audit?limit=5");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return (r.json.audit || []).find((a) => a.action === "template.dispatch");
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  const dataFile = path.join(tmp, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-template-alias.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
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
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("agent 仍可用：旧调用方 {agent} 原样派发", async () => {
  const id = await makeTemplate("旧字段", "读 smoke.txt 算 sha256 写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-01");
  assert.ok(typeof r.json.taskId === "number", JSON.stringify(r.json));
  const calls = createCallsSince(before);
  assert.equal(calls.length, 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(calls[0].args.assignee, "worker-01");
  const audit = await latestDispatchAudit();
  assert.ok(audit, "应有一条 template.dispatch 审计");
  assert.match(audit.detail, /派发任务 #\d+ 给 worker-01/);
});

test("assignee 可用：控制台实际发的 {assignee} 真派建任务", async () => {
  const id = await makeTemplate("新字段", "读 smoke.txt 算 sha256 写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { assignee: "worker-02" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02");
  assert.ok(typeof r.json.taskId === "number", JSON.stringify(r.json));
  const calls = createCallsSince(before);
  assert.equal(calls.length, 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(calls[0].args.assignee, "worker-02");
  assert.equal(calls[0].args.title, "模板：新字段");
  const audit = await latestDispatchAudit();
  assert.ok(audit, "应有一条 template.dispatch 审计");
  assert.match(audit.detail, new RegExp(`派发任务 #${r.json.taskId} 给 worker-02`));
});

test("两字段齐发：agent 优先，assignee 被忽略", async () => {
  const id = await makeTemplate("齐发", "读 smoke.txt 算 sha256 写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01", assignee: "worker-02" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-01");
  const calls = createCallsSince(before);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].args.assignee, "worker-01");
});

test("都不发：仍 400 need agent，不建任务", async () => {
  const id = await makeTemplate("都不发", "读 smoke.txt 算 sha256 写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`, {});
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "need agent");
  assert.equal(createCallsSince(before).length, 0);
});

test("空白与非字符串：只发空白 assignee 或数字 assignee 仍 400", async () => {
  const id = await makeTemplate("空白字段", "读 smoke.txt 算 sha256 写回");
  const before = busCalls.length;
  const blank = await req("POST", `/api/templates/${id}/dispatch`,
    { assignee: "   " });
  assert.equal(blank.status, 400, JSON.stringify(blank.json));
  assert.equal(blank.json.error, "need agent");
  const num = await req("POST", `/api/templates/${id}/dispatch`,
    { assignee: 123 });
  assert.equal(num.status, 400, JSON.stringify(num.json));
  assert.equal(num.json.error, "need agent");
  assert.equal(createCallsSince(before).length, 0);
});

test("空白 agent 回退到 assignee，前后空白被 trim", async () => {
  const id = await makeTemplate("回退", "读 smoke.txt 算 sha256 写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "   ", assignee: "  worker-02  " });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.assignee, "worker-02");
  const calls = createCallsSince(before);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].args.assignee, "worker-02");
});

test("assignee 未知成员：400 unknown agent，不建任务", async () => {
  const id = await makeTemplate("未知成员", "读 smoke.txt 算 sha256 写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { assignee: "nobody" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "unknown agent");
  assert.equal(createCallsSince(before).length, 0);
});

test("停派守门仍走解析后的成员：assignee 指停派成员回 409，不建任务", async () => {
  const id = await makeTemplate("停派成员", "读 smoke.txt 算 sha256 写回");
  const pause = await req("POST", "/api/member/dispatch-pause",
    { name: "worker-02", paused: true, by: "总管" });
  assert.equal(pause.status, 200, JSON.stringify(pause.json));
  assert.equal(pause.json.dispatchPaused, true);
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { assignee: "worker-02" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-dispatch-paused");
  assert.equal(createCallsSince(before).length, 0);
  const resume = await req("POST", "/api/member/dispatch-pause",
    { name: "worker-02", paused: false, by: "总管" });
  assert.equal(resume.status, 200, JSON.stringify(resume.json));
});
