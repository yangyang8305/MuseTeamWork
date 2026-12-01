// test_console_ws_usage.mjs — 共享工作区用量与清理单体测试（任务 #277）。
// 用假中转（fake bus MCP）加临时工作区目录跑真实 server-ws-usage.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 用量：GET /api/ws/usage 返回总字节数、文件数与各顶层目录占用，
//   数字与 wsWalk("") 递归汇总（即 /api/outputs 同一路 listing）一致；
// 清理：POST /api/ws/cleanup {dir, days} 删除指定顶层目录下超 days 天
//   的文件，返回删除清单并记一条审计 ws.cleanup；days 缺省 30；
//   dir 必须为顶层目录名，穿越回 400。
// 覆盖：用量数字与 listing 一致、超期文件被删且清单正确、未超期文件保留、
//   穿越拒绝 400、清理记审计、days 缺省 30、不存在目录 404、
//   days 非法 400、无超期文件时空清单、清理后用量更新。
// 运行：node --test tests/test_console_ws_usage.mjs
// （server-ws-usage.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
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
const DAY_MS = 24 * 3600 * 1000;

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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-ws-usage-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const wsRoot = path.join(tmp, "ws");
const serverFile = path.join(tmp, "server-ws-usage.mjs");

function writeWs(rel, content, daysAgo) {
  const full = path.join(wsRoot, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  const t = new Date(Date.now() - daysAgo * DAY_MS);
  fs.utimesSync(full, t, t);
}
function walkWs(dir, prefix = "") {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const rp = prefix ? prefix + "/" + e.name : e.name;
    if (e.isDirectory()) out.push(...walkWs(full, rp));
    else if (e.isFile()) out.push({ path: rp, bytes: fs.statSync(full).size });
  }
  return out;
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
async function getUsage() {
  const r = await req("GET", "/api/ws/usage");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function getAudit() {
  const r = await req("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200, JSON.stringify(r.json));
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
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  // proj-a：超期 old.txt(10B,40天前) + 子目录超期 deep.txt(7B,40天前)
  //   + 未超期 new.txt(5B)；proj-b：未超期 keep.txt(3B)；
  //   proj-c：超期 old.txt(6B,40天前) + 未超期 new.txt(2B)；
  //   顶层 root.txt(4B)。合计 37 字节、7 个文件。
  writeWs("proj-a/old.txt", "0123456789", 40);
  writeWs("proj-a/sub/deep.txt", "1234567", 40);
  writeWs("proj-a/new.txt", "12345", 0);
  writeWs("proj-b/keep.txt", "123", 0);
  writeWs("proj-c/old.txt", "123456", 40);
  writeWs("proj-c/new.txt", "12", 0);
  writeWs("root.txt", "1234", 0);
  fs.copyFileSync(path.join(HERE, "..", "server-ws-usage.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("用量数字与 listing 递归汇总一致", async () => {
  const u = await getUsage();
  const files = walkWs(wsRoot);
  const totalBytes = files.reduce((s, f) => s + f.bytes, 0);
  assert.equal(u.totalBytes, totalBytes, JSON.stringify(u));
  assert.equal(u.totalFiles, files.length, JSON.stringify(u));
  assert.equal(u.totalBytes, 37, JSON.stringify(u));
  assert.equal(u.totalFiles, 7, JSON.stringify(u));
  // 各顶层目录占用与本地递归汇总一致；顶层文件只计 total。
  const byDir = {};
  for (const f of files) {
    if (!f.path.includes("/")) continue;
    const top = f.path.split("/")[0];
    byDir[top] = byDir[top] || { name: top, bytes: 0, files: 0 };
    byDir[top].bytes += f.bytes;
    byDir[top].files += 1;
  }
  assert.deepEqual(u.dirs, Object.values(byDir).sort((a, b) => a.name.localeCompare(b.name)),
    JSON.stringify(u));
  assert.deepEqual(u.dirs.find((d) => d.name === "proj-a"),
    { name: "proj-a", bytes: 22, files: 3 }, JSON.stringify(u));
  assert.deepEqual(u.dirs.find((d) => d.name === "proj-b"),
    { name: "proj-b", bytes: 3, files: 1 }, JSON.stringify(u));
  const dirBytes = u.dirs.reduce((s, d) => s + d.bytes, 0);
  assert.equal(dirBytes + 4, u.totalBytes, "顶层文件 4 字节 + 各目录 = 总量");
});

test("超期文件被删且清单正确，未超期文件保留", async () => {
  const r = await req("POST", "/api/ws/cleanup", { dir: "proj-a", days: 30, by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  assert.equal(r.json.dir, "proj-a", JSON.stringify(r.json));
  assert.equal(r.json.days, 30, JSON.stringify(r.json));
  assert.deepEqual(r.json.deleted, [
    { path: "proj-a/old.txt", bytes: 10 },
    { path: "proj-a/sub/deep.txt", bytes: 7 },
  ], JSON.stringify(r.json));
  assert.equal(r.json.deletedFiles, 2, JSON.stringify(r.json));
  assert.equal(r.json.deletedBytes, 17, JSON.stringify(r.json));
  assert.equal(fs.existsSync(path.join(wsRoot, "proj-a/old.txt")), false);
  assert.equal(fs.existsSync(path.join(wsRoot, "proj-a/sub/deep.txt")), false);
  assert.equal(fs.existsSync(path.join(wsRoot, "proj-a/new.txt")), true);
  assert.equal(fs.existsSync(path.join(wsRoot, "proj-b/keep.txt")), true);
  // 清理后用量更新：proj-a 只剩 new.txt。
  const u = await getUsage();
  assert.equal(u.totalFiles, 5, JSON.stringify(u));
  assert.equal(u.totalBytes, 20, JSON.stringify(u));
  assert.deepEqual(u.dirs.find((d) => d.name === "proj-a"),
    { name: "proj-a", bytes: 5, files: 1 }, JSON.stringify(u));
});

test("清理记一条审计 ws.cleanup", async () => {
  const audit = await getAudit();
  const rec = audit.find((a) => a.action === "ws.cleanup" && a.target === "ws:proj-a");
  assert.ok(rec, JSON.stringify(audit));
  assert.ok(String(rec.detail).includes("2"), JSON.stringify(rec));
  assert.ok(String(rec.detail).includes("17"), JSON.stringify(rec));
});

test("穿越与子路径拒绝 400，文件不受影响", async () => {
  for (const bad of ["../proj-b", "..", "proj-a/sub", "/proj-b", "proj-b/keep.txt", ""]) {
    const r = await req("POST", "/api/ws/cleanup", { dir: bad, days: 30 });
    assert.equal(r.status, 400, `${bad}: ${JSON.stringify(r.json)}`);
  }
  assert.equal(fs.existsSync(path.join(wsRoot, "proj-b/keep.txt")), true);
  assert.equal(fs.existsSync(path.join(wsRoot, "proj-c/old.txt")), true);
});

test("days 缺省为 30，只删超期文件", async () => {
  const r = await req("POST", "/api/ws/cleanup", { dir: "proj-c", by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.days, 30, JSON.stringify(r.json));
  assert.deepEqual(r.json.deleted, [{ path: "proj-c/old.txt", bytes: 6 }],
    JSON.stringify(r.json));
  assert.equal(fs.existsSync(path.join(wsRoot, "proj-c/old.txt")), false);
  assert.equal(fs.existsSync(path.join(wsRoot, "proj-c/new.txt")), true);
});

test("不存在的目录回 404", async () => {
  const r = await req("POST", "/api/ws/cleanup", { dir: "no-such-dir", days: 30 });
  assert.equal(r.status, 404, JSON.stringify(r.json));
});

test("days 非法回 400，文件不受影响", async () => {
  for (const days of [-1, "abc"]) {
    const r = await req("POST", "/api/ws/cleanup", { dir: "proj-b", days });
    assert.equal(r.status, 400, `${String(days)}: ${JSON.stringify(r.json)}`);
  }
  assert.equal(fs.existsSync(path.join(wsRoot, "proj-b/keep.txt")), true);
});

test("无超期文件时返回空清单，仍记审计", async () => {
  const before = (await getAudit()).filter((a) => a.action === "ws.cleanup").length;
  const r = await req("POST", "/api/ws/cleanup", { dir: "proj-b", days: 30, by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.deleted, [], JSON.stringify(r.json));
  assert.equal(r.json.deletedFiles, 0, JSON.stringify(r.json));
  assert.equal(r.json.deletedBytes, 0, JSON.stringify(r.json));
  const afterCount = (await getAudit()).filter((a) => a.action === "ws.cleanup").length;
  assert.equal(afterCount, before + 1, "空清理也记一条审计");
  assert.equal(fs.existsSync(path.join(wsRoot, "proj-b/keep.txt")), true);
});

test("清理后用量与 listing 仍一致", async () => {
  const u = await getUsage();
  const files = walkWs(wsRoot);
  assert.equal(u.totalFiles, files.length, JSON.stringify(u));
  assert.equal(u.totalBytes, files.reduce((s, f) => s + f.bytes, 0), JSON.stringify(u));
  // 剩余：proj-a/new.txt(5) + proj-b/keep.txt(3) + proj-c/new.txt(2) + root.txt(4) = 14
  assert.equal(u.totalBytes, 14, JSON.stringify(u));
  assert.equal(u.totalFiles, 4, JSON.stringify(u));
});
