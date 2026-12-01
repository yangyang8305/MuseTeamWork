// test_console_soul.mjs — 成员 SOUL 编辑与下发服务端单体测试（任务 #312）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-soul.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假数据文件可改写，
// 用来模拟下发任务完成（回执）与成员静默。不碰令牌、不联网、不动现网文件。
// 运行：node --test tests/test_console_soul.mjs
// （与 server-soul.mjs 配套：共享区里测试放 tests/、服务端放根目录，
// 本地同样是根目录 server-soul.mjs + tests/ 下本文件，相对路径不变。）
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = fs.existsSync(path.join(HERE, "server-soul.mjs"))
  ? path.join(HERE, "server-soul.mjs")
  : path.join(HERE, "..", "server-soul.mjs");
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();
const OLD = "2026-11-01T00:00:00.000Z"; // 静默成员的 lastSeen：超 30 分钟

const DATA = {
  seq: 5,
  agents: [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: OLD },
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-soul-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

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
function readDataFile() {
  return JSON.parse(fs.readFileSync(dataFile, "utf8"));
}
function writeDataFile(d) {
  fs.writeFileSync(dataFile, JSON.stringify(d));
}
function setTaskInData(task) {
  const d = readDataFile();
  const i = d.tasks.findIndex((t) => t.id === task.id);
  if (i >= 0) d.tasks[i] = { ...d.tasks[i], ...task };
  else d.tasks.push(task);
  writeDataFile(d);
}
async function audit(action, target) {
  const r = await req("GET", "/api/audit?limit=50");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return (r.json.audit || []).filter((a) => a.action === action
    && (!target || a.target === target));
}
function createCallsSince(n) {
  return busCalls.slice(n).filter((c) => c.name === "bus_create_task");
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-soul.mjs");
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

const SOUL_01 = "# worker-01 的 SOUL\n\n你是 worker-01，舰队成员。";
const SOUL_02 = "# worker-02 的 SOUL\n\n你是 worker-02，舰队成员。";

test("未保存时 GET 返回空 SOUL 与未下发；POST 保存后 GET 读回一致", async () => {
  const g0 = await req("GET", "/api/soul?name=worker-01");
  assert.equal(g0.status, 200, JSON.stringify(g0.json));
  assert.equal(g0.json.soul, "");
  assert.equal(g0.json.status, "未下发");
  assert.equal(g0.json.taskId, null);
  assert.equal(g0.json.dispatchedAt, null);
  assert.equal(g0.json.effectiveAt, null);

  const s = await req("POST", "/api/soul", { name: "worker-01", soul: SOUL_01, by: "chovy" });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal(s.json.ok, true);
  assert.equal(s.json.soul.soul, SOUL_01);
  assert.equal(s.json.soul.status, "未下发");

  const g1 = await req("GET", "/api/soul?name=worker-01");
  assert.equal(g1.status, 200);
  assert.equal(g1.json.soul, SOUL_01);
  assert.equal(g1.json.status, "未下发");
  // 落盘：souls.json 每成员一份。
  const souls = JSON.parse(fs.readFileSync(path.join(tmp, "souls.json"), "utf8"));
  assert.equal(souls.length, 1);
  assert.equal(souls[0].name, "worker-01");
  assert.equal(souls[0].soul, SOUL_01);
});

test("保存成功记一条审计 soul.updated", async () => {
  const hits = await audit("soul.updated", "member:worker-01");
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.equal(hits[0].actor, "chovy");
  assert.match(hits[0].detail, /字节/);
});

test("保存缺字段、空 SOUL、未知成员回 400，不写 souls.json 新记录", async () => {
  assert.equal((await req("POST", "/api/soul", { soul: SOUL_01 })).status, 400);
  assert.equal((await req("POST", "/api/soul", { name: "worker-01" })).status, 400);
  assert.equal((await req("POST", "/api/soul", { name: "worker-01", soul: "  " })).status, 400);
  const r = await req("POST", "/api/soul", { name: "nobody", soul: SOUL_01 });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, "no member");
  const g = await req("GET", "/api/soul");
  assert.equal(g.status, 400);
  assert.equal(g.json.error, "need name");
  const souls = JSON.parse(fs.readFileSync(path.join(tmp, "souls.json"), "utf8"));
  assert.ok(!souls.some((x) => x.name === "nobody"), "失败保存不应落盘");
});

test("无 SOUL 时 dispatch 回 400 no soul，不建中转任务", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-02", by: "chovy" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "no soul");
  assert.equal(createCallsSince(before).length, 0);
});

test("dispatch 成功：建出中转任务且正文含新 SOUL 全文，状态变待确认", async () => {
  const s = await req("POST", "/api/soul", { name: "worker-02", soul: SOUL_02, by: "chovy" });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-02", by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.status, "待确认");
  assert.ok(Number.isInteger(r.json.taskId), "应返回新建任务 id");
  assert.ok(r.json.dispatchedAt, "应返回下发时间");
  const calls = createCallsSince(before);
  assert.equal(calls.length, 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(calls[0].args.assignee, "worker-02");
  assert.equal(calls[0].args.agent, "console");
  assert.match(calls[0].args.title, /SOUL/);
  assert.ok(calls[0].args.body.includes(SOUL_02), "任务正文须含新 SOUL 全文");
  const g = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g.json.status, "待确认");
  assert.equal(g.json.taskId, r.json.taskId);
  assert.equal(g.json.dispatchedAt, r.json.dispatchedAt);
  assert.equal(g.json.lastDispatchedAt, r.json.dispatchedAt);
  const hits = await audit("soul.dispatched", "member:worker-02");
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.match(hits[0].detail, new RegExp(`#${r.json.taskId}`));
});

test("已有未完成下发任务时重复 dispatch 回 409，不建新任务", async () => {
  const g = await req("GET", "/api/soul?name=worker-02");
  const taskId = g.json.taskId;
  setTaskInData({ id: taskId, title: "SOUL 更新：worker-02", assignee: "worker-02",
    status: "queued", createdAt: NOW, updatedAt: NOW });
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-02", by: "chovy" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "already dispatched");
  assert.equal(r.json.taskId, taskId);
  assert.equal(createCallsSince(before).length, 0);
});

test("回执：任务未完成回 409；完成后 receipt 置已生效并记时间", async () => {
  const g = await req("GET", "/api/soul?name=worker-02");
  const taskId = g.json.taskId;
  const r1 = await req("POST", "/api/soul/receipt", { name: "worker-02", taskId, by: "worker-02" });
  assert.equal(r1.status, 409, JSON.stringify(r1.json));
  assert.equal(r1.json.error, "task not done");
  const doneAt = "2026-12-01T14:30:00.000Z";
  setTaskInData({ id: taskId, status: "done", updatedAt: doneAt });
  const r2 = await req("POST", "/api/soul/receipt", { name: "worker-02", taskId, by: "worker-02" });
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.status, "已生效");
  assert.equal(r2.json.effectiveAt, doneAt);
  const g2 = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g2.json.status, "已生效");
  assert.equal(g2.json.effectiveAt, doneAt);
  const hits = await audit("soul.receipt", "member:worker-02");
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.match(hits[0].detail, new RegExp(`#${taskId}`));
});

test("回执 taskId 不符或无待确认时回 404", async () => {
  const r = await req("POST", "/api/soul/receipt", { name: "worker-02", taskId: 999999 });
  assert.equal(r.status, 404);
  assert.equal(r.json.error, "no pending dispatch");
  const r2 = await req("POST", "/api/soul/receipt", { name: "worker-01", taskId: 601 });
  assert.equal(r2.status, 404);
});

test("GET 自动核对：下发任务已完成时读回即为已生效", async () => {
  const soul = "# chovy 的 SOUL\n\n你是总管 chovy。";
  assert.equal((await req("POST", "/api/soul", { name: "chovy", soul })).status, 200);
  const d = await req("POST", "/api/soul/dispatch", { name: "chovy", by: "chovy" });
  assert.equal(d.status, 200, JSON.stringify(d.json));
  setTaskInData({ id: d.json.taskId, title: "SOUL 更新：chovy", assignee: "chovy",
    status: "done", createdAt: NOW, updatedAt: "2026-12-01T14:40:00.000Z" });
  const g = await req("GET", "/api/soul?name=chovy");
  assert.equal(g.json.status, "已生效");
  assert.equal(g.json.effectiveAt, "2026-12-01T14:40:00.000Z");
  assert.equal(g.json.taskId, d.json.taskId);
});

test("静默成员 dispatch 回 409 member-silent，不建任务并记拒绝审计", async () => {
  const soul = "# worker-03 的 SOUL\n\n你是 worker-03。";
  assert.equal((await req("POST", "/api/soul", { name: "worker-03", soul })).status, 200);
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-03", by: "chovy" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent");
  assert.equal(r.json.agent, "worker-03");
  assert.equal(createCallsSince(before).length, 0);
  const g = await req("GET", "/api/soul?name=worker-03");
  assert.equal(g.json.status, "未下发");
  assert.equal(g.json.taskId, null);
  const hits = await audit("soul.dispatch-refused", "member:worker-03");
  assert.equal(hits.length, 1, JSON.stringify(hits));
});

test("已生效后保存新 SOUL：状态回未下发，最近下发时间保留", async () => {
  const g0 = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g0.json.status, "已生效");
  const dispatchedAt = g0.json.dispatchedAt;
  assert.ok(dispatchedAt, "应有最近下发时间");
  const soul2 = SOUL_02 + "\n\n补充一句新要求。";
  const s = await req("POST", "/api/soul", { name: "worker-02", soul: soul2, by: "chovy" });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal(s.json.soul.status, "未下发");
  assert.equal(s.json.soul.taskId, null);
  assert.equal(s.json.soul.effectiveAt, null);
  assert.equal(s.json.soul.dispatchedAt, dispatchedAt);
  const g1 = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g1.json.soul, soul2);
  assert.equal(g1.json.status, "未下发");
});

test("相同文本重复保存不改状态、不重复记 soul.updated 审计", async () => {
  const before = (await audit("soul.updated", "member:worker-01")).length;
  const g0 = await req("GET", "/api/soul?name=worker-01");
  assert.equal(g0.json.status, "未下发");
  const s = await req("POST", "/api/soul", { name: "worker-01", soul: SOUL_01, by: "chovy" });
  assert.equal(s.status, 200);
  assert.equal(s.json.soul.status, "未下发");
  const afterCount = (await audit("soul.updated", "member:worker-01")).length;
  assert.equal(afterCount, before, "相同文本重复保存不应再记审计");
});
