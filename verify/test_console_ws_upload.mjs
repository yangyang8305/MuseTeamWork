// test_console_ws_upload.mjs — 控制台上传文件到共享工作区单体测试（任务 #261 返工）。
// 用假 fleet-ws（本地 HTTP 服务，PUT /files/<名> 存原始字节、GET /files/<名>
// 读回、GET /list 列目录）加临时目录跑真实 server-ws-upload.mjs：起一个
// 临时端口的真实服务，发真实 HTTP 请求断言。
// 上传方式为 base64 JSON {name, data}（非 multipart，见服务端注释）：
// data 是文件内容的 base64；服务端解码后直接向 fleet-ws PUT 原始字节写进
// WS_ROOT，限 10MB、防路径穿越，成功返回 {ok, name, size, sha256} 并记审计
// ws.upload；失败回 400/502 不写文件。二进制内容不再受限（返工改动）。
// 假 fleet-ws 把收到的原始字节按名存进内存 Map（重名覆盖），同时写进与服务
// 同一临时 WS_ROOT 目录，使真实服务的 GET /api/ws 列表能看到上传的文件；
// failPut 为真时 PUT 回 500（模拟 fleet-ws 失败）。
// 运行：node --test tests/test_console_ws_upload.mjs
// （server-ws-upload.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const WS_PORT = 23000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();
const MAX_BYTES = 10 * 1024 * 1024;
// 一张真实的 1x1 透明 PNG（68 字节），用于二进制上传用例。
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64");

const DATA = {
  seq: 3,
  agents: [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
  ],
  tasks: [],
  messages: [],
  events: [],
  files: {},
};

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");

// 假中转：只认 JSON-RPC tools/call，一律回 ok（供控制台启动心跳等基线调用）。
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

// 假 fleet-ws：PUT /files/<名> 存原始字节（内存 Map + 同一临时 WS_ROOT 目录，
// 重名覆盖），GET /files/<名> 读回，GET /list?dir= 列目录；failPut 为真时
// PUT 回 500。每次 PUT 都记一条 {name, size, token}（token 为请求头原值）。
const wsFiles = new Map(); // name -> Buffer
const putCalls = [];
let failPut = false;
let tmp = null; // before() 里赋值，假 fleet-ws 写进 path.join(tmp, "ws")
const fleetWs = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const chunks = [];
  req.on("data", (c) => { chunks.push(c); });
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    if (req.method === "PUT" && u.pathname.startsWith("/files/")) {
      const name = decodeURIComponent(u.pathname.slice("/files/".length));
      putCalls.push({ name, size: body.length,
        token: req.headers["x-fleet-token"] || null });
      if (failPut) {
        res.writeHead(500, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: "fake fleet-ws down" }));
      }
      wsFiles.set(name, body);
      fs.writeFileSync(path.join(tmp, "ws", name), body);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: true, path: name, size: body.length }));
    }
    if (req.method === "GET" && u.pathname.startsWith("/files/")) {
      const name = decodeURIComponent(u.pathname.slice("/files/".length));
      const buf = wsFiles.get(name);
      if (!buf) { res.writeHead(404); return res.end(JSON.stringify({ error: "not found" })); }
      res.writeHead(200, { "Content-Type": "application/octet-stream" });
      return res.end(buf);
    }
    if (req.method === "GET" && u.pathname === "/list") {
      const dir = path.join(tmp, "ws", u.searchParams.get("dir") || "");
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
        res.writeHead(404); return res.end(JSON.stringify({ error: "no dir" }));
      }
      const items = fs.readdirSync(dir, { withFileTypes: true }).map((e) => {
        const st = fs.statSync(path.join(dir, e.name));
        return { name: e.name, type: e.isDirectory() ? "dir" : "file",
          size: e.isFile() ? st.size : null };
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(items));
    }
    res.writeHead(404);
    res.end(JSON.stringify({ error: "no route" }));
  });
});

let child = null;
let childLog = "";
tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-ws-upload-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function putCallsSince(n) {
  return putCalls.slice(n);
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
async function upload(body) {
  return req("POST", "/api/ws/upload", body);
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
  await new Promise((resolve) => fleetWs.listen(WS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.writeFileSync(path.join(tmp, "fleet-ws-token.txt"), "fake-fleet-ws-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-ws-upload.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-ws-upload.mjs"), serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}`,
      FLEET_WS_TOKEN_FILE: path.join(tmp, "fleet-ws-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fleetWs.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("正常上传：200，返回 ok/name/size/sha256，假 fleet-ws 存下原文", async () => {
  const content = "hello fleet workspace\n第二行中文\n";
  const before = putCalls.length;
  const r = await upload({ name: "hello.txt", data: b64(content), by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.name, "hello.txt");
  assert.equal(r.json.size, Buffer.byteLength(content, "utf8"));
  assert.equal(r.json.sha256, sha256(Buffer.from(content, "utf8")));
  assert.ok(wsFiles.get("hello.txt").equals(Buffer.from(content, "utf8")));
  const calls = putCallsSince(before);
  assert.equal(calls.length, 1, JSON.stringify(calls));
  assert.equal(calls[0].name, "hello.txt");
  assert.equal(calls[0].size, Buffer.byteLength(content, "utf8"));
  assert.equal(calls[0].token, "fake-fleet-ws-token");
});

test("重名覆盖：同名再传新内容，假 fleet-ws 只留新内容", async () => {
  const first = await upload({ name: "dup.txt", data: b64("旧内容 v1"), by: "chovy" });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.ok(wsFiles.get("dup.txt").equals(Buffer.from("旧内容 v1", "utf8")));
  const second = await upload({ name: "dup.txt", data: b64("新内容 v2 更长一点"), by: "chovy" });
  assert.equal(second.status, 200, JSON.stringify(second.json));
  assert.equal(second.json.sha256, sha256(Buffer.from("新内容 v2 更长一点", "utf8")));
  assert.ok(wsFiles.get("dup.txt").equals(Buffer.from("新内容 v2 更长一点", "utf8")));
});

test("超大拒绝：10MB+1 字节回 400，不写 fleet-ws", async () => {
  const big = Buffer.alloc(MAX_BYTES + 1, 65); // 10MB+1 字节 'A'
  const before = putCalls.length;
  const r = await upload({ name: "big.bin", data: big.toString("base64"), by: "chovy" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(putCallsSince(before).length, 0, JSON.stringify(putCalls.slice(before)));
  assert.equal(wsFiles.has("big.bin"), false);
});

test("穿越拒绝：..、绝对路径、含 .. 的组合都回 400，不写 fleet-ws", async () => {
  const auditBefore = await auditList();
  const before = putCalls.length;
  for (const bad of ["../evil.txt", "..\\evil.txt", "/abs.txt", "a/../../evil.txt", ".."]) {
    const r = await upload({ name: bad, data: b64("evil"), by: "chovy" });
    assert.equal(r.status, 400, `name=${bad}: ` + JSON.stringify(r.json));
  }
  assert.equal(putCallsSince(before).length, 0, JSON.stringify(putCalls.slice(before)));
  assert.equal(wsFiles.has("evil.txt"), false);
  assert.equal(wsFiles.has("abs.txt"), false);
  const auditAfter = await auditList();
  assert.equal(auditAfter.length, auditBefore.length,
    `穿越拒绝不应记审计：${auditBefore.length} -> ${auditAfter.length}`);
});

test("缺字段 400：缺 name、缺 data、空 name 都不写 fleet-ws", async () => {
  const before = putCalls.length;
  const noName = await upload({ data: b64("x") });
  assert.equal(noName.status, 400, JSON.stringify(noName.json));
  const noData = await upload({ name: "x.txt" });
  assert.equal(noData.status, 400, JSON.stringify(noData.json));
  const emptyName = await upload({ name: "   ", data: b64("x") });
  assert.equal(emptyName.status, 400, JSON.stringify(emptyName.json));
  const emptyData = await upload({ name: "x.txt", data: "" });
  assert.equal(emptyData.status, 400, JSON.stringify(emptyData.json));
  assert.equal(putCallsSince(before).length, 0, JSON.stringify(putCalls.slice(before)));
});

test("fleet-ws 失败 502：不记审计，假 fleet-ws 无此文件", async () => {
  const auditBefore = await auditList();
  const before = putCalls.length;
  failPut = true;
  try {
    const r = await upload({ name: "fail.txt", data: b64("写不进去"), by: "chovy" });
    assert.equal(r.status, 502, JSON.stringify(r.json));
  } finally {
    failPut = false;
  }
  assert.equal(putCallsSince(before).length, 1, JSON.stringify(putCalls.slice(before)));
  assert.equal(wsFiles.has("fail.txt"), false);
  const auditAfter = await auditList();
  assert.equal(auditAfter.length, auditBefore.length,
    `写失败不应记审计：${auditBefore.length} -> ${auditAfter.length}`);
});

test("审计有记录：成功上传后最新一条为 ws.upload，字段齐全", async () => {
  const content = "audit me please";
  const r = await upload({ name: "audit.txt", data: b64(content), by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const list = await auditList();
  assert.ok(list.length > 0, JSON.stringify(list));
  const e = list[0]; // 最新在前
  assert.equal(e.action, "ws.upload");
  assert.equal(e.target, "ws:audit.txt");
  assert.equal(e.actor, "chovy");
  assert.ok(e.detail.includes("audit.txt"), JSON.stringify(e));
  assert.ok(e.detail.includes(String(Buffer.byteLength(content, "utf8"))), JSON.stringify(e));
  assert.ok(e.detail.includes(r.json.sha256), JSON.stringify(e));
  assert.equal(typeof e.at, "string");
});

test("sha256 与内容一致：返回值等于假 fleet-ws 收到内容的哈希", async () => {
  const content = "sha check 12345\n多字节：✓✓\n";
  const r = await upload({ name: "hash.txt", data: b64(content), by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const stored = wsFiles.get("hash.txt");
  assert.ok(stored.equals(Buffer.from(content, "utf8")));
  assert.equal(r.json.sha256, sha256(stored),
    "返回的 sha256 必须等于存入内容的 sha256");
  assert.equal(r.json.size, stored.length);
});

test("只取 basename：带目录的名字存为 basename，不穿越", async () => {
  const before = putCalls.length;
  const r = await upload({ name: "dir/sub/nested.txt", data: b64("nested content"), by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.name, "nested.txt");
  assert.ok(wsFiles.get("nested.txt").equals(Buffer.from("nested content", "utf8")));
  const calls = putCallsSince(before);
  assert.equal(calls.length, 1, JSON.stringify(calls));
  assert.equal(calls[0].name, "nested.txt");
});

test("非法 base64 回 400，不写 fleet-ws", async () => {
  const before = putCalls.length;
  const r = await upload({ name: "bad.txt", data: "!!!not-base64!!!", by: "chovy" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(putCallsSince(before).length, 0, JSON.stringify(putCalls.slice(before)));
  assert.equal(wsFiles.has("bad.txt"), false);
});

test("非 UTF-8/二进制内容现可成功上传：原始字节无损存进 fleet-ws", async () => {
  const raw = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe, 0x00, 0x01]);
  const before = putCalls.length;
  const r = await upload({ name: "bin.dat", data: raw.toString("base64"), by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.size, raw.length);
  assert.equal(r.json.sha256, sha256(raw));
  assert.ok(wsFiles.get("bin.dat").equals(raw));
  assert.equal(putCallsSince(before).length, 1, JSON.stringify(putCalls.slice(before)));
});

test("真实 PNG 字节上传：fleet-ws 存下字节 sha256 一致，/api/ws 列表可见且可预览", async () => {
  const png = PNG_1X1;
  const r = await upload({ name: "test.png", data: png.toString("base64"), by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.size, png.length);
  assert.equal(r.json.sha256, sha256(png));
  // 假 fleet-ws 存下的字节与原文一致
  const stored = wsFiles.get("test.png");
  assert.ok(Buffer.isBuffer(stored) && stored.equals(png), "fleet-ws 存下的 PNG 字节与原文不一致");
  assert.equal(sha256(stored), sha256(png));
  // 假 fleet-ws 的 GET /files 也能读回同样字节
  const got = await fetch(`http://127.0.0.1:${WS_PORT}/files/test.png`);
  assert.equal(got.status, 200);
  assert.ok(Buffer.from(await got.arrayBuffer()).equals(png));
  // 真实服务的 /api/ws 列表能看到该文件（假 fleet-ws 写进了同一 WS_ROOT）
  const list = await req("GET", "/api/ws");
  assert.equal(list.status, 200, JSON.stringify(list.json));
  const entry = list.json.find((e) => e.name === "test.png");
  assert.ok(entry, JSON.stringify(list.json));
  assert.equal(entry.type, "file");
  assert.equal(entry.size, png.length);
  // 预览接口能原样读回
  const preview = await fetch(BASE + "/api/ws/file?path=test.png");
  assert.equal(preview.status, 200);
  assert.ok(String(preview.headers.get("content-type") || "").includes("image/png"));
  assert.ok(Buffer.from(await preview.arrayBuffer()).equals(png));
});
