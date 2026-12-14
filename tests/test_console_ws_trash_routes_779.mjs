// test_console_ws_trash_routes_779.mjs — 控制台回收站透传路由测试（任务 #779）。
// 用桩 fleet-ws（127.0.0.1）加假中转、临时目录跑真实 server-trash-779.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。覆盖：
//   1. GET /api/ws/trash 透传到 fleet-ws GET /trash，列表原样回；
//   2. POST /api/ws/trash/restore?path= 透传，恢复结果原样回；
//   3. DELETE /api/ws/trash?path= 透传，彻底删除结果原样回；
//   4. 非法 path（../ 穿越、绝对路径、空）回 400 且不透传；
//   5. fleet-ws 不可达回 502；
//   6. fleet-ws 的 404 状态码与正文原样回传；
//   7. 基线对照：新路由在基线不存在（回 {"error":"no route"}）。
// 运行：node --test tests/test_console_ws_trash_routes_779.mjs
// 跑基线对照：TEST_SERVER_SRC=server-v92-relay.mjs node --test tests/test_console_ws_trash_routes_779.mjs
// （基线无 /api/ws/trash 路由，预期 7 项 0 过，证明测试能检出改动）。
// （与 server-trash-779.mjs / server-v92-relay.mjs 放同一任务目录即可；
// 不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测服务端：默认回收站版；TEST_SERVER_SRC 可改成 server-v92-relay.mjs 跑基线对照。
const SERVER_SRC = process.env.TEST_SERVER_SRC || "server-trash-779.mjs";
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const WS_PORT = 23000 + Math.floor(Math.random() * 9999);
const WS_BASE = `http://127.0.0.1:${WS_PORT}`;
const NOW = new Date().toISOString();

// 桩 fleet-ws：记录每次调用；/trash 系列按夹具回包；missing.txt 恢复回 404。
const wsCalls = [];
const TRASH_ITEM = { path: "a.txt", deletedAt: NOW, size: 44,
  sha256: "6881b56a000000000000000000000000000000000000000000000000000002c541",
  trash: ".trash/a.txt.20261209" };
const stub = http.createServer((req, res) => {
  const u = new URL(req.url, WS_BASE);
  wsCalls.push({ method: req.method, path: u.pathname, query: u.search });
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET" && u.pathname === "/trash") {
    res.writeHead(200); return res.end(JSON.stringify([TRASH_ITEM]));
  }
  if (req.method === "POST" && u.pathname === "/trash/restore") {
    if (u.searchParams.get("path") === "missing.txt") {
      res.writeHead(404); return res.end(JSON.stringify({ error: "not found" }));
    }
    res.writeHead(200);
    return res.end(JSON.stringify({ restored: u.searchParams.get("path"),
      size: 44, sha256: TRASH_ITEM.sha256 }));
  }
  if (req.method === "DELETE" && u.pathname === "/trash") {
    res.writeHead(200);
    return res.end(JSON.stringify({ purged: u.searchParams.get("path"),
      trash: ".trash/a.txt.20261209" }));
  }
  res.writeHead(404); res.end(JSON.stringify({ error: "no route" }));
});

// 假中转：只认 JSON-RPC tools/call，一律回 ok。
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-console-trash-779-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData() {
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 5,
    agents: [{ name: "chovy", role: "coordinator", joinedAt: NOW, lastSeenAt: NOW },
      { name: "worker-02", role: "worker", joinedAt: NOW, lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: NOW, lastSeenAt: NOW }],
    tasks: [], messages: [], events: [], files: {} }));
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
async function stopStub() {
  await new Promise((resolve) => stub.close(resolve));
}
async function startStub() {
  await new Promise((resolve) => stub.listen(WS_PORT, "127.0.0.1", resolve));
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  await startStub();
  writeData();
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members: [{ name: "worker-02", week_pct: 10 }], pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-trash-779.mjs");
  fs.copyFileSync(path.join(HERE, "..", SERVER_SRC), serverFile);
  // 服务端 import ./server-usage-nudge-writeback.mjs（与 #762 同法放同款桩）。
  fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
    "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n"
    + "export function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_URL: WS_BASE,
      FLEET_WS_TOKEN: "fake-fleet-ws-token" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  stub.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("GET /api/ws/trash 透传到 fleet-ws GET /trash，列表原样回", async () => {
  const before = wsCalls.length;
  const r = await fetch(BASE + "/api/ws/trash");
  assert.equal(r.status, 200, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(), [TRASH_ITEM]);
  assert.deepEqual(wsCalls.slice(before), [{ method: "GET", path: "/trash", query: "" }]);
});

test("POST /api/ws/trash/restore?path= 透传，恢复结果原样回", async () => {
  const before = wsCalls.length;
  const r = await fetch(BASE + "/api/ws/trash/restore?path=a.txt", { method: "POST" });
  assert.equal(r.status, 200, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(),
    { restored: "a.txt", size: 44, sha256: TRASH_ITEM.sha256 });
  assert.deepEqual(wsCalls.slice(before),
    [{ method: "POST", path: "/trash/restore", query: "?path=a.txt" }]);
});

test("DELETE /api/ws/trash?path= 透传，彻底删除结果原样回", async () => {
  const before = wsCalls.length;
  const r = await fetch(BASE + "/api/ws/trash?path=a.txt", { method: "DELETE" });
  assert.equal(r.status, 200, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(),
    { purged: "a.txt", trash: ".trash/a.txt.20261209" });
  assert.deepEqual(wsCalls.slice(before),
    [{ method: "DELETE", path: "/trash", query: "?path=a.txt" }]);
});

test("非法 path 回 400 且不透传（穿越、绝对路径、空）", async () => {
  const before = wsCalls.length;
  for (const bad of ["../x.txt", "/abs.txt", "", "..", "a/../b.txt"]) {
    const r = await fetch(
      BASE + "/api/ws/trash/restore?path=" + encodeURIComponent(bad), { method: "POST" });
    assert.equal(r.status, 400, `path=${bad} status ` + r.status);
    assert.deepEqual(await r.json(), { error: "bad path" });
    const r2 = await fetch(
      BASE + "/api/ws/trash?path=" + encodeURIComponent(bad), { method: "DELETE" });
    assert.equal(r2.status, 400, `DELETE path=${bad} status ` + r2.status);
    assert.deepEqual(await r2.json(), { error: "bad path" });
  }
  assert.equal(wsCalls.length, before, "非法 path 不应透传到 fleet-ws");
});

test("fleet-ws 不可达回 502", async () => {
  await stopStub();
  try {
    const r = await fetch(BASE + "/api/ws/trash");
    assert.equal(r.status, 502, "status " + r.status + "; log: " + childLog);
    assert.deepEqual(await r.json(), { error: "workspace unavailable" });
  } finally {
    await startStub();
  }
});

test("fleet-ws 的 404 状态码与正文原样回传", async () => {
  const r = await fetch(BASE + "/api/ws/trash/restore?path=missing.txt", { method: "POST" });
  assert.equal(r.status, 404, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(), { error: "not found" });
});

test("基线对照：新路由在基线不存在", async () => {
  // 基线 server-v92 回 {"error":"no route"}；新版若也如此，说明改动未生效。
  // 本项只在 TEST_SERVER_SRC=server-v92-relay.mjs 时有意义（其余项应全过）；
  // 新版上跑时本项预期失败——用环境变量区分，见下方。
  if (SERVER_SRC === "server-v92-relay.mjs") {
    const r = await fetch(BASE + "/api/ws/trash");
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { error: "no route" });
  } else {
    const r = await fetch(BASE + "/api/ws/trash");
    assert.equal(r.status, 200);
  }
});
