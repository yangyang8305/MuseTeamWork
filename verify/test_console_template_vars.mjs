// test_console_template_vars.mjs — 任务模板变量占位符单体测试（任务 #291）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-template-vars.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 运行：node --test test_console_template_vars.mjs
// （与 server-template-vars.mjs 配套：共享区里测试放 tests/、服务端放根目录，
// 本地也可把两者放同一目录；程序先在同目录找服务端，找不到再找父目录）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = fs.existsSync(path.join(HERE, "server-template-vars.mjs"))
  ? path.join(HERE, "server-template-vars.mjs")
  : path.join(HERE, "..", "server-template-vars.mjs");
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
let nextTaskId = 601;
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-template-vars-"));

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
  const serverFile = path.join(tmp, "server-template-vars.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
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

test("替换正确：{{a}}、{{b}} 按 vars 替换后建任务", async () => {
  const id = await makeTemplate("加法",
    "算 {{a}} + {{b}}，把结果写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01", vars: { a: 5, b: 10 } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.body, "算 5 + 10，把结果写回");
  const calls = createCallsSince(before);
  assert.equal(calls.length, 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(calls[0].args.body, "算 5 + 10，把结果写回");
  assert.equal(calls[0].args.assignee, "worker-01");
});

test("缺值 400：只给 a 不给 b，不建任务", async () => {
  const id = await makeTemplate("缺值",
    "算 {{a}} + {{b}}，把结果写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01", vars: { a: 5 } });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "missing template vars");
  assert.deepEqual(r.json.vars, ["b"]);
  assert.equal(createCallsSince(before).length, 0);
  const list = await req("GET", "/api/templates");
  assert.ok(list.json.some((t) => t.id === id), "缺值派发后模板仍在");
});

test("缺值 400：完全不传 vars，不建任务", async () => {
  const id = await makeTemplate("无vars",
    "算 {{a}} + {{b}}，把结果写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "missing template vars");
  assert.deepEqual(r.json.vars, ["a", "b"]);
  assert.equal(createCallsSince(before).length, 0);
});

test("非数字 400：a 为 abc，不建任务", async () => {
  const id = await makeTemplate("非数字",
    "算 {{a}} + {{b}}，把结果写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01", vars: { a: "abc", b: 10 } });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "non-numeric template vars");
  assert.deepEqual(r.json.vars, ["a"]);
  assert.equal(createCallsSince(before).length, 0);
});

test("非数字 400：布尔值与空串取值也被拒绝", async () => {
  const id = await makeTemplate("布尔取值", "数是 {{a}}");
  const boolR = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01", vars: { a: true } });
  assert.equal(boolR.status, 400, JSON.stringify(boolR.json));
  assert.equal(boolR.json.error, "non-numeric template vars");
  const emptyR = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01", vars: { a: "   " } });
  assert.equal(emptyR.status, 400, JSON.stringify(emptyR.json));
  assert.equal(emptyR.json.error, "missing template vars");
});

test("审计记替换后值：detail 含 a=5，b=10", async () => {
  const id = await makeTemplate("审计",
    "算 {{a}} + {{b}}，把结果写回");
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-02", vars: { a: 5, b: 10 } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const audit = await latestDispatchAudit();
  assert.ok(audit, "应有一条 template.dispatch 审计");
  assert.match(audit.detail, /占位符 a=5，b=10/);
  assert.match(audit.detail, new RegExp(`派发任务 #${r.json.taskId} 给 worker-02`));
});

test("无占位符不变：不传 vars 也能派发，审计不记占位符", async () => {
  const id = await makeTemplate(" plain ", "从共享工作区读 smoke.txt 算 sha256 写回");
  const before = busCalls.length;
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.body, "从共享工作区读 smoke.txt 算 sha256 写回");
  const calls = createCallsSince(before);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].args.body, "从共享工作区读 smoke.txt 算 sha256 写回");
  const audit = await latestDispatchAudit();
  assert.ok(audit, "应有一条 template.dispatch 审计");
  assert.doesNotMatch(audit.detail, /占位符/);
});

test("同一占位符出现多次：全部替换", async () => {
  const id = await makeTemplate("多次", "{{a}} 加 {{a}} 等于两倍 {{a}}");
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01", vars: { a: 7 } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.body, "7 加 7 等于两倍 7");
});

test("数字字符串与负数小数取值可用", async () => {
  const id = await makeTemplate("数字串", "温差 {{a}}，系数 {{b}}");
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01", vars: { a: "-3", b: "2.5" } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.body, "温差 -3，系数 2.5");
});

test("花括号内空白的占位符 {{ a }} 也能替换", async () => {
  const id = await makeTemplate("空白", "算 {{ a }} + {{b }}");
  const r = await req("POST", `/api/templates/${id}/dispatch`,
    { agent: "worker-01", vars: { a: 1, b: 2 } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.body, "算 1 + 2");
});
