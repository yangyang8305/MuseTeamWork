// test_console_task_templates.mjs — 任务模板接口单体测试（任务 #240）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-templates.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 运行：node --test test_console_task_templates.mjs
// （与 server-templates.mjs 放同一目录即可；不碰任何令牌，不联网）。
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

const TPL = { name: "冒烟模板", title: "冒烟：读文件算 sha256 回写", body: "从共享工作区读 smoke.txt 算 sha256 写回" };

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回新建任务，
// failCreate 为 true 时返回 isError（模拟中转派发失败）。
const busCalls = [];
let failCreate = false;
let nextTaskId = 501;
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
    if (name === "bus_create_task" && failCreate) {
      result = { isError: true, content: [{ text: "fake bus down" }] };
    } else if (name === "bus_create_task") {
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-templates-"));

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

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  const dataFile = path.join(tmp, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-templates.mjs");
  fs.copyFileSync(path.join(HERE, "server-templates.mjs"), serverFile);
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

test("建模板：返回模板且字段齐全", async () => {
  const r = await req("POST", "/api/templates", TPL);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.id, 1);
  assert.equal(r.json.name, TPL.name);
  assert.equal(r.json.title, TPL.title);
  assert.equal(r.json.body, TPL.body);
  assert.equal(typeof r.json.createdAt, "string");
});

test("重名模板：400", async () => {
  const r = await req("POST", "/api/templates", TPL);
  assert.equal(r.status, 400, JSON.stringify(r.json));
});

test("缺字段：400（缺 body；空 name）", async () => {
  const noBody = await req("POST", "/api/templates", { name: "缺正文", title: "t" });
  assert.equal(noBody.status, 400, JSON.stringify(noBody.json));
  const emptyName = await req("POST", "/api/templates", { name: "   ", title: "t", body: "b" });
  assert.equal(emptyName.status, 400, JSON.stringify(emptyName.json));
});

test("列出模板：GET 返回已建模板", async () => {
  const r = await req("GET", "/api/templates");
  assert.equal(r.status, 200);
  assert.equal(r.json.length, 1);
  assert.equal(r.json[0].name, TPL.name);
  assert.equal(r.json[0].title, TPL.title);
  assert.equal(r.json[0].body, TPL.body);
});

test("按模板派发：假中转收到 bus_create_task 且 title/body 与模板一致", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/templates/1/dispatch", { agent: "worker-01" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.id, 501);
  assert.equal(r.json.assignee, "worker-01");
  const calls = busCalls.slice(before).filter((c) => c.name === "bus_create_task");
  assert.equal(calls.length, 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(calls[0].args.title, TPL.title);
  assert.equal(calls[0].args.body, TPL.body);
  assert.equal(calls[0].args.assignee, "worker-01");
  assert.equal(calls[0].args.agent, "console");
});

test("不存在的模板派发：404", async () => {
  const r = await req("POST", "/api/templates/999/dispatch", { agent: "worker-01" });
  assert.equal(r.status, 404, JSON.stringify(r.json));
});

test("不存在的成员派发：400", async () => {
  const r = await req("POST", "/api/templates/1/dispatch", { agent: "nobody" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
});

test("派发失败：502 且不写本地（模板仍在）", async () => {
  failCreate = true;
  try {
    const before = busCalls.length;
    const r = await req("POST", "/api/templates/1/dispatch", { agent: "worker-02" });
    assert.equal(r.status, 502, JSON.stringify(r.json));
    assert.equal(busCalls.slice(before).filter((c) => c.name === "bus_create_task").length, 1);
  } finally {
    failCreate = false;
  }
  const list = await req("GET", "/api/templates");
  assert.equal(list.json.length, 1);
  assert.equal(list.json[0].id, 1);
});

test("删除模板：200 且列表为空", async () => {
  const r = await req("DELETE", "/api/templates?id=1");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deleted, 1);
  const list = await req("GET", "/api/templates");
  assert.equal(list.json.length, 0);
});

test("删除后派发：404", async () => {
  const r = await req("POST", "/api/templates/1/dispatch", { agent: "worker-01" });
  assert.equal(r.status, 404, JSON.stringify(r.json));
});

test("删除不存在的模板：404", async () => {
  const r = await req("DELETE", "/api/templates?id=999");
  assert.equal(r.status, 404, JSON.stringify(r.json));
});
