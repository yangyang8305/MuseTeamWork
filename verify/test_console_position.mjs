// test_console_position.mjs — 任务模板 position 字段单体测试（任务 #322）。
// 用假中转（fake bus MCP）与临时工作区目录跑真实 server-position.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// position：POST /api/templates 建模板时可选（字符串，空或缺失为不绑定，
//   超 20 字符回 400）；GET /api/templates 返回时带上（未绑定为 null）；
//   PATCH /api/templates/:id 改模板，不带 position 时保持原值；
//   dispatch 接口不变。
// 覆盖：绑定「技术」创建与 GET 回显、不带 position 为 null、空串为不绑定、
//   超长回 400 且不建模板、非字符串回 400、PATCH 不带 position 保持原值、
//   PATCH 改 position 与清空、PATCH 超长回 400 且原值不变、老模板（无
//   position 字段）GET 补 null 且 dispatch 行为不变、绑定模板 dispatch
//   成功且 title/body 与模板一致。
// 运行：node --test tests/test_console_position.mjs
// （server-position.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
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

// 假中转：只认 JSON-RPC tools/call。bus_create_task 回一个新建任务 id，
// 并记下入参供 dispatch 断言；其余工具一律回 ok。
let lastCreate = null;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    let payload = { ok: true };
    if (name === "bus_create_task") {
      lastCreate = rpc?.params?.arguments || null;
      payload = { id: 999, task: { id: 999 } };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(payload) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-position-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const wsRoot = path.join(tmp, "ws");
const serverFile = path.join(tmp, "server-position.mjs");
const templatesFile = path.join(tmp, "templates.json");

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
async function listTemplates() {
  const r = await req("GET", "/api/templates");
  assert.equal(r.status, 200, `/api/templates: ${r.text}`);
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

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.mkdirSync(wsRoot, { recursive: true });
  // worker-01 在岗（lastSeen 为当前时间），dispatch 的在岗预检才能通过。
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0,
    agents: [{ name: "worker-01", lastSeenAt: new Date().toISOString() }],
    tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.copyFileSync(path.join(HERE, "..", "server-position.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("建绑定「技术」的模板：POST 与 GET 返回都带 position 技术", async () => {
  const r = await req("POST", "/api/templates",
    { name: "tpl-tech", title: "技术任务", body: "做技术活", position: "技术" });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.json.position, "技术", JSON.stringify(r));
  assert.equal(r.json.name, "tpl-tech", JSON.stringify(r));
  const list = await listTemplates();
  const found = list.find((t) => t.name === "tpl-tech");
  assert.ok(found, JSON.stringify(list));
  assert.equal(found.position, "技术", JSON.stringify(found));
});

test("不带 position 创建：返回 position 为 null，行为与旧模板一致", async () => {
  const r = await req("POST", "/api/templates",
    { name: "tpl-plain", title: "普通任务", body: "做普通活" });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.json.position, null, JSON.stringify(r));
  const list = await listTemplates();
  assert.equal(list.find((t) => t.name === "tpl-plain").position, null, JSON.stringify(list));
});

test("position 为空字符串视作不绑定，存为 null", async () => {
  const r = await req("POST", "/api/templates",
    { name: "tpl-empty", title: "空绑定", body: "body", position: "" });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.json.position, null, JSON.stringify(r));
  const r2 = await req("POST", "/api/templates",
    { name: "tpl-blank", title: "空白绑定", body: "body", position: "   " });
  assert.equal(r2.status, 200, JSON.stringify(r2));
  assert.equal(r2.json.position, null, JSON.stringify(r2));
});

test("position 超 20 字符回 400，且不建模板", async () => {
  const before = await listTemplates();
  const r = await req("POST", "/api/templates",
    { name: "tpl-long", title: "超长", body: "body", position: "一二三四五六七八九十一二三四五六七八九十一" });
  assert.equal(r.status, 400, JSON.stringify(r));
  const after = await listTemplates();
  assert.equal(after.length, before.length, JSON.stringify(after));
  assert.ok(!after.some((t) => t.name === "tpl-long"), JSON.stringify(after));
  // 正好 20 字符可以通过。
  const ok = await req("POST", "/api/templates",
    { name: "tpl-20", title: "二十字", body: "body", position: "一二三四五六七八九十1234567890" });
  assert.equal(ok.status, 200, JSON.stringify(ok));
  assert.equal(ok.json.position, "一二三四五六七八九十1234567890", JSON.stringify(ok));
});

test("position 非字符串回 400，且不建模板", async () => {
  const before = await listTemplates();
  const r = await req("POST", "/api/templates",
    { name: "tpl-num", title: "数字职位", body: "body", position: 123 });
  assert.equal(r.status, 400, JSON.stringify(r));
  const after = await listTemplates();
  assert.equal(after.length, before.length, JSON.stringify(after));
});

test("PATCH 改 title 不带 position 时，position 保持原值「技术」", async () => {
  const list = await listTemplates();
  const tpl = list.find((t) => t.name === "tpl-tech");
  const r = await req("PATCH", `/api/templates/${tpl.id}`, { title: "技术任务改名" });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.json.position, "技术", JSON.stringify(r));
  assert.equal(r.json.title, "技术任务改名", JSON.stringify(r));
  const again = await listTemplates();
  assert.equal(again.find((t) => t.id === tpl.id).position, "技术", JSON.stringify(again));
});

test("PATCH 改 position 生效，再 PATCH 空串清除为 null", async () => {
  const list = await listTemplates();
  const tpl = list.find((t) => t.name === "tpl-tech");
  const r = await req("PATCH", `/api/templates/${tpl.id}`, { position: "管理" });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.json.position, "管理", JSON.stringify(r));
  const r2 = await req("PATCH", `/api/templates/${tpl.id}`, { position: "" });
  assert.equal(r2.status, 200, JSON.stringify(r2));
  assert.equal(r2.json.position, null, JSON.stringify(r2));
});

test("PATCH position 超长回 400，且原值不变", async () => {
  const list = await listTemplates();
  const tpl = list.find((t) => t.name === "tpl-plain");
  const before = tpl.position;
  const r = await req("PATCH", `/api/templates/${tpl.id}`,
    { position: "一二三四五六七八九十一二三四五六七八九十一" });
  assert.equal(r.status, 400, JSON.stringify(r));
  const after = await listTemplates();
  assert.equal(after.find((t) => t.id === tpl.id).position, before, JSON.stringify(after));
});

test("老模板（磁盘上无 position 字段）：GET 返回 position null，dispatch 仍可用", async () => {
  // 直接往 templates.json 写一条无 position 字段的老模板，模拟升级前数据。
  const disk = JSON.parse(fs.readFileSync(templatesFile, "utf8"));
  disk.push({ id: 9001, name: "tpl-legacy", title: "老模板", body: "老正文",
    createdAt: new Date().toISOString() });
  fs.writeFileSync(templatesFile, JSON.stringify(disk, null, 2));
  const list = await listTemplates();
  const legacy = list.find((t) => t.name === "tpl-legacy");
  assert.ok(legacy, JSON.stringify(list));
  assert.equal(legacy.position, null, JSON.stringify(legacy));
  assert.equal(legacy.title, "老模板", JSON.stringify(legacy));
  const d = await req("POST", "/api/templates/9001/dispatch", { agent: "worker-01" });
  assert.equal(d.status, 200, JSON.stringify(d));
  assert.equal(d.json.taskId, 999, JSON.stringify(d));
  assert.equal(d.json.title, "老模板", JSON.stringify(d));
  assert.equal(d.json.body, "老正文", JSON.stringify(d));
});

test("绑定模板 dispatch 不变：派发成功，title/body 与模板一致", async () => {
  const list = await listTemplates();
  const tpl = list.find((t) => t.name === "tpl-tech");
  lastCreate = null;
  const d = await req("POST", `/api/templates/${tpl.id}/dispatch`, { agent: "worker-01" });
  assert.equal(d.status, 200, JSON.stringify(d));
  assert.equal(d.json.taskId, 999, JSON.stringify(d));
  assert.equal(d.json.title, "技术任务改名", JSON.stringify(d));
  assert.equal(d.json.body, "做技术活", JSON.stringify(d));
  assert.ok(lastCreate, "假中转应收到 bus_create_task");
  assert.equal(lastCreate.title, "技术任务改名", JSON.stringify(lastCreate));
  assert.equal(lastCreate.body, "做技术活", JSON.stringify(lastCreate));
  assert.equal(lastCreate.assignee, "worker-01", JSON.stringify(lastCreate));
});
