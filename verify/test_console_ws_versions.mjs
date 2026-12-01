// test_console_ws_versions.mjs — 工作区文件版本保留单体测试（任务 #296）。
// 服务端：用假 fleet-ws（/versions、/version、PUT /files）加假中转跑真实
//   server-ws-versions.mjs，发真实 HTTP 请求断言透传行为。
// 界面：直接在 Node vm 里跑 console-ws-versions.html 的内联 JS，用假 DOM
//   + 可控 fetch/confirm 桩验证版本按钮、版本列表与取回流程。真实执行，
//   非静态检查。
// 覆盖（服务端）：版本列表透传、取回原始字节透传、404 原样回、400 原样回、
//   非法路径/版本名在控制台侧拦 400 且不透传、缺参数 400、fleet-ws 不可达
//   502、其余接口（用量、列表、上传）不受影响。
// 覆盖（界面）：文件行有版本按钮、目录行没有、点开列出版本（名字/时间/
//   大小）与取回按钮、无版本显示“无旧版本”、读取失败显示错误、取回前
//   取消不调接口、确认后调取回接口并经上传口写回、刷新列表并标出已恢复、
//   取回失败显示错误。
// 运行：node --test tests/test_console_ws_versions.mjs
// （server-ws-versions.mjs 与 console-ws-versions.html 在上一级目录；
//   不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const WS_PORT = 23000 + Math.floor(Math.random() * 9999);

// ---------- 假 fleet-ws ----------
const fleetCalls = [];
const fleetUploads = [];
const versionsFixture = [
  { name: "notes.txt.20261201-100000", mtime: "2026-12-01T10:00:00.000Z", size: 5 },
  { name: "notes.txt.20261201-090000", mtime: "2026-12-01T09:00:00.000Z", size: 4 },
];
const fleetWs = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  fleetCalls.push({ method: req.method, path: u.pathname, query: Object.fromEntries(u.searchParams) });
  if (req.method === "GET" && u.pathname === "/versions") {
    const p = u.searchParams.get("path");
    if (p === "notes.txt") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(versionsFixture));
    }
    if (p === "empty.txt") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end("[]");
    }
    if (p === "bad") {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "bad path" }));
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "no versions" }));
  }
  if (req.method === "GET" && u.pathname === "/version") {
    const p = u.searchParams.get("path");
    const n = u.searchParams.get("name");
    if (p === "notes.txt" && n === "notes.txt.20261201-100000") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("hello");
    }
    if (p === "notes.txt" && n === "bad") {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "bad name" }));
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "no such version" }));
  }
  if (req.method === "PUT" && u.pathname.startsWith("/files/")) {
    let body = Buffer.alloc(0);
    req.on("data", (c) => { body = Buffer.concat([body, c]); });
    req.on("end", () => {
      fleetUploads.push({ name: decodeURIComponent(u.pathname.slice(7)), bytes: body });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "no route" }));
});

// ---------- 假中转：只认 JSON-RPC tools/call，一律回 ok（心跳只用它） ----------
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-ws-versions-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const wsRoot = path.join(tmp, "ws");
const serverFile = path.join(tmp, "server-ws-versions.mjs");

async function req(method, p, body, raw) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : (raw ? body : JSON.stringify(body)),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text,
    contentType: r.headers.get("content-type") || "" };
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
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}`,
      FLEET_WS_TOKEN_FILE: path.join(tmp, "fleet-ws-token.txt"),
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
const fleetCallsTo = (p) => fleetCalls.filter((c) => c.path === p).length;

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  await new Promise((resolve) => fleetWs.listen(WS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.writeFileSync(path.join(tmp, "fleet-ws-token.txt"), "fake-fleet-token");
  fs.mkdirSync(path.join(wsRoot, "proj-a"), { recursive: true });
  fs.writeFileSync(path.join(wsRoot, "proj-a", "keep.txt"), "123");
  fs.writeFileSync(path.join(wsRoot, "root.txt"), "1234");
  fs.copyFileSync(path.join(HERE, "..", "server-ws-versions.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  try { fleetWs.close(); } catch {}
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ---------- 服务端：透传 ----------
test("服务端：版本列表原样透传（状态码与正文一致）", async () => {
  const before = fleetCallsTo("/versions");
  const r = await req("GET", "/api/ws/versions?path=notes.txt");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json, versionsFixture, JSON.stringify(r.json));
  assert.equal(fleetCallsTo("/versions"), before + 1);
  assert.equal(fleetCalls.at(-1).query.path, "notes.txt");
});

test("服务端：取回旧版原样透传原始字节与 Content-Type", async () => {
  const r = await req("GET", "/api/ws/version?path=notes.txt&name=notes.txt.20261201-100000");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.text, "hello", JSON.stringify(r.text));
  assert.match(r.contentType, /text\/plain/, r.contentType);
});

test("服务端：fleet-ws 的 404 原样回（列表与取回）", async () => {
  const a = await req("GET", "/api/ws/versions?path=gone.txt");
  assert.equal(a.status, 404, JSON.stringify(a.json));
  assert.deepEqual(a.json, { error: "no versions" }, JSON.stringify(a.json));
  const b = await req("GET", "/api/ws/version?path=notes.txt&name=nope");
  assert.equal(b.status, 404, JSON.stringify(b.json));
  assert.deepEqual(b.json, { error: "no such version" }, JSON.stringify(b.json));
});

test("服务端：fleet-ws 的 400 原样回", async () => {
  const a = await req("GET", "/api/ws/versions?path=bad");
  assert.equal(a.status, 400, JSON.stringify(a.json));
  assert.deepEqual(a.json, { error: "bad path" }, JSON.stringify(a.json));
  const b = await req("GET", "/api/ws/version?path=notes.txt&name=bad");
  assert.equal(b.status, 400, JSON.stringify(b.json));
  assert.deepEqual(b.json, { error: "bad name" }, JSON.stringify(b.json));
});

test("服务端：非法路径在控制台侧拦 400，不透传到 fleet-ws", async () => {
  const beforeV = fleetCallsTo("/versions");
  for (const bad of ["../etc/passwd", "..", "/abs/path", "a/../b", "", "a\\b"]) {
    const r = await req("GET", "/api/ws/versions?path=" + encodeURIComponent(bad));
    assert.equal(r.status, 400, `${bad}: ${JSON.stringify(r.json)}`);
  }
  assert.equal(fleetCallsTo("/versions"), beforeV, "非法路径不应透传");
});

test("服务端：非法版本名在控制台侧拦 400，不透传到 fleet-ws", async () => {
  const beforeV = fleetCallsTo("/version");
  for (const bad of ["../x", "a/b", "", ".", "..", "a\\b"]) {
    const r = await req("GET", "/api/ws/version?path=notes.txt&name=" + encodeURIComponent(bad));
    assert.equal(r.status, 400, `${bad}: ${JSON.stringify(r.json)}`);
  }
  assert.equal(fleetCallsTo("/version"), beforeV, "非法版本名不应透传");
});

test("服务端：缺 path/name 参数回 400", async () => {
  const a = await req("GET", "/api/ws/versions");
  assert.equal(a.status, 400, JSON.stringify(a.json));
  const b = await req("GET", "/api/ws/version?path=notes.txt");
  assert.equal(b.status, 400, JSON.stringify(b.json));
  const c = await req("GET", "/api/ws/version?name=x");
  assert.equal(c.status, 400, JSON.stringify(c.json));
});

test("服务端：其余接口不受影响（用量、列表、上传仍走原路）", async () => {
  const u = await req("GET", "/api/ws/usage");
  assert.equal(u.status, 200, JSON.stringify(u.json));
  assert.equal(u.json.totalFiles, 2, JSON.stringify(u.json));
  assert.equal(u.json.totalBytes, 7, JSON.stringify(u.json));
  const list = await req("GET", "/api/ws?dir=");
  assert.equal(list.status, 200, JSON.stringify(list.json));
  assert.equal(list.json.find((f) => f.name === "root.txt").size, 4, JSON.stringify(list.json));
  const up = await req("POST", "/api/ws/upload",
    { name: "up.txt", data: Buffer.from("abc").toString("base64") });
  assert.equal(up.status, 200, JSON.stringify(up.json));
  assert.equal(up.json.ok, true, JSON.stringify(up.json));
  assert.equal(up.json.size, 3, JSON.stringify(up.json));
  assert.equal(fleetUploads.at(-1).name, "up.txt");
  assert.equal(fleetUploads.at(-1).bytes.toString(), "abc");
});

test("服务端：fleet-ws 不可达回 502", async () => {
  await new Promise((resolve) => fleetWs.close(resolve));
  const a = await req("GET", "/api/ws/versions?path=notes.txt");
  assert.equal(a.status, 502, JSON.stringify(a.json));
  const b = await req("GET", "/api/ws/version?path=notes.txt&name=notes.txt.20261201-100000");
  assert.equal(b.status, 502, JSON.stringify(b.json));
});

// ---------- 界面：假 DOM + 桩 fetch ----------
process.on("unhandledRejection", () => { /* 顶层加载器在桩环境下的残留拒绝与被测行为无关 */ });

const html = fs.readFileSync(path.join(HERE, "..", "console-ws-versions.html"), "utf8");
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
if (!js) throw new Error("no inline script found");

const DAY = 24 * 3600 * 1000;
const now = Date.now();
const isoAgo = (d) => new Date(now - d * DAY).toISOString();

class ClassList {
  constructor() { this.s = new Set(); }
  add(c) { this.s.add(c); }
  remove(c) { this.s.delete(c); }
  toggle(c, f) { if (f === undefined) f = !this.s.has(c); if (f) this.s.add(c); else this.s.delete(c); return f; }
  contains(c) { return this.s.has(c); }
}
const ctxStub = new Proxy({}, {
  get(t, k) {
    if (k === "measureText") return () => ({ width: 10 });
    if (typeof k === "symbol") return undefined;
    return () => {};
  },
  set() { return true; },
});
class El {
  constructor(id) {
    this.id = id; this._html = ""; this.textContent = ""; this.value = "";
    this.style = {}; this.dataset = {}; this.classList = new ClassList();
    this.disabled = false; this.clientWidth = 600; this.width = 0; this.height = 0;
    this.files = null; this.onclick = null; this.onchange = null;
    this._listeners = {};
  }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
  getContext() { return ctxStub; }
  click() { if (typeof this.onclick === "function") return this.onclick(); }
}
const elements = new Map();
const tabs = ["overview", "board", "review", "inbox", "project", "outputs", "workspace", "usage"].map((name) => {
  const el = new El("tab-" + name);
  el.dataset.tab = name;
  return el;
});
const documentStub = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, new El(id));
    return elements.get(id);
  },
  querySelector() { return null; },
  querySelectorAll(sel) { return sel === ".tab" ? tabs : []; },
  addEventListener() {},
  createElement() { return new El("created"); },
};
const localStorageStub = { _m: new Map(), getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }, setItem(k, v) { this._m.set(k, v); } };

const uiCalls = [];
const uiFixtures = {
  wsFiles: [
    { name: "notes.txt", type: "file", size: 5, mtime: isoAgo(0) },
    { name: "sub", type: "dir", size: null, mtime: isoAgo(0) },
  ],
  versions: [
    { name: "notes.txt.20261201-100000", mtime: isoAgo(0), size: 5 },
    { name: "notes.txt.20261201-090000", mtime: isoAgo(1), size: 4 },
  ],
  versionsError: null, // 设为 HTTP 状态码时 /api/ws/versions 失败
  versionError: null, // 设为 HTTP 状态码时 /api/ws/version 失败
  uploadError: null, // 设为 {status, error} 时 POST /api/ws/upload 失败
  versionBytes: "hello",
};
let confirmResult = true;
const confirmCalls = [];
function routeUi(url, opts) {
  const u = new URL(url, "http://x");
  const method = (opts && opts.method) || "GET";
  if (u.pathname === "/api/state") return { ok: true, status: 200, json: {
    seq: 1, counts: { total: 0, queued: 0, claimed: 0, done: 0, cancelled: 0 },
    agents: [], messages: [], queued: [], claimed: [], done: [], events: [],
    usage: { members: [], alert_at_pct: 80 } } };
  if (u.pathname === "/api/ws" && !u.searchParams.get("dir")) return { ok: true, status: 200, json: uiFixtures.wsFiles };
  if (u.pathname === "/api/ws") return { ok: true, status: 200, json: uiFixtures.wsFiles };
  if (u.pathname === "/api/ws/versions") {
    if (uiFixtures.versionsError) return { ok: false, status: uiFixtures.versionsError, json: { error: "boom" } };
    return { ok: true, status: 200, json: uiFixtures.versions };
  }
  if (u.pathname === "/api/ws/version") {
    if (uiFixtures.versionError) return { ok: false, status: uiFixtures.versionError, json: { error: "boom" } };
    return { ok: true, status: 200, bytes: uiFixtures.versionBytes };
  }
  if (u.pathname === "/api/ws/upload" && method === "POST") {
    if (uiFixtures.uploadError) return { ok: false, status: uiFixtures.uploadError.status, json: { error: uiFixtures.uploadError.error } };
    return { ok: true, status: 200, json: { ok: true, name: "notes.txt", size: 5, sha256: "deadbeef" } };
  }
  if (u.pathname === "/api/ws/usage") return { ok: true, status: 200, json: { totalBytes: 0, totalFiles: 0, dirs: [] } };
  if (u.pathname === "/api/project") return { ok: true, status: 200, json: { name: "", files: [], tasks: [], messages: [] } };
  if (u.pathname === "/api/ws/cleanup" && method === "POST") return { ok: true, status: 200, json: { ok: true, deleted: [] } };
  if (u.pathname === "/api/usage/history") return { ok: true, status: 200, json: [] };
  if (u.pathname === "/api/review") return { ok: true, status: 200, json: { counts: { pending: 0, approved: 0, rejected: 0 }, pending: [], decided: [] } };
  if (u.pathname === "/api/alerts") return { ok: true, status: 200, json: { alerts: [] } };
  if (u.pathname === "/api/alerts/history") return { ok: true, status: 200, json: { history: [] } };
  if (u.pathname === "/api/audit") return { ok: true, status: 200, json: { audit: [] } };
  if (u.pathname === "/api/templates") return { ok: true, status: 200, json: [] };
  if (u.pathname === "/api/auto-reassign") return { ok: true, status: 200, json: { enabled: true, history: [] } };
  if (u.pathname === "/api/projects") return { ok: true, status: 200, json: [] };
  if (u.pathname === "/api/outputs") return { ok: true, status: 200, json: [] };
  return { ok: true, status: 200, json: {} };
}
async function fetchStub(url, opts) {
  uiCalls.push({ url, method: (opts && opts.method) || "GET", body: opts && opts.body });
  const r = routeUi(url, opts);
  const bytes = r.bytes !== undefined ? Buffer.from(r.bytes) : null;
  return {
    ok: r.ok, status: r.status,
    json: async () => r.json,
    text: async () => (bytes ? bytes.toString() : JSON.stringify(r.json)),
    arrayBuffer: async () => (bytes ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : new ArrayBuffer(0)),
  };
}

const sandbox = {
  console, document: documentStub, localStorage: localStorageStub,
  fetch: fetchStub, setInterval: () => 1, setTimeout, clearTimeout,
  URL, btoa, confirm: (msg) => { confirmCalls.push(msg); return confirmResult; },
  window: { devicePixelRatio: 1, scrollTo() {} },
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(js, sandbox, { filename: "console-ws-versions-inline.js" });

const $ = (id) => documentStub.getElementById(id);
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const countUiCalls = (path, method) => uiCalls.filter((c) => c.url.startsWith(path) && (!method || c.method === method)).length;

test("界面：文件行带版本按钮，目录行没有", async () => {
  await vm.runInContext("loadWs()", sandbox);
  await tick();
  const h = $("wslist").innerHTML;
  assert.match(h, /data-versions="notes\.txt"/);
  assert.match(h, />版本</);
  assert.doesNotMatch(h, /data-versions="sub"/);
});

test("界面：点开版本列出版本（名字、时间、大小）与取回按钮", async () => {
  await vm.runInContext("showWsVersions('notes.txt','notes.txt')", sandbox);
  await tick();
  assert.equal($("drawer-title").textContent, "版本：notes.txt");
  const h = $("drawer-body").innerHTML;
  assert.match(h, /notes\.txt\.20261201-100000/);
  assert.match(h, /notes\.txt\.20261201-090000/);
  assert.match(h, /5 字节/);
  assert.match(h, /4 字节/);
  assert.match(h, /取回/);
  assert.match(h, /共 2 个旧版本/);
});

test("界面：无版本时显示“无旧版本”", async () => {
  uiFixtures.versions = [];
  await vm.runInContext("showWsVersions('notes.txt','notes.txt')", sandbox);
  await tick();
  assert.match($("drawer-body").innerHTML, /无旧版本/);
  uiFixtures.versions = [
    { name: "notes.txt.20261201-100000", mtime: isoAgo(0), size: 5 },
    { name: "notes.txt.20261201-090000", mtime: isoAgo(1), size: 4 },
  ];
});

test("界面：版本读取失败显示错误", async () => {
  uiFixtures.versionsError = 500;
  await vm.runInContext("showWsVersions('notes.txt','notes.txt')", sandbox);
  await tick();
  assert.match($("drawer-body").innerHTML, /版本读取失败/);
  uiFixtures.versionsError = null;
});

test("界面：取回前取消不调任何接口", async () => {
  confirmResult = false;
  confirmCalls.length = 0;
  const vBefore = countUiCalls("/api/ws/version?");
  const uBefore = countUiCalls("/api/ws/upload", "POST");
  await vm.runInContext("showWsVersions('notes.txt','notes.txt')", sandbox);
  await tick();
  await vm.runInContext("restoreWsVersion('notes.txt','notes.txt','notes.txt.20261201-100000')", sandbox);
  await tick();
  assert.equal(confirmCalls.length, 1, "应弹窗确认一次");
  assert.match(confirmCalls[0], /覆盖/);
  assert.equal(countUiCalls("/api/ws/version?"), vBefore, "取消后不应调取回接口");
  assert.equal(countUiCalls("/api/ws/upload", "POST"), uBefore, "取消后不应调上传接口");
  confirmResult = true;
});

test("界面：确认取回后调取回接口、经上传口写回、刷新列表并标出已恢复", async () => {
  const vBefore = countUiCalls("/api/ws/version?");
  const uBefore = countUiCalls("/api/ws/upload", "POST");
  const wBefore = countUiCalls("/api/ws?");
  await vm.runInContext("restoreWsVersion('notes.txt','notes.txt','notes.txt.20261201-100000')", sandbox);
  await tick(80);
  assert.equal(countUiCalls("/api/ws/version?"), vBefore + 1);
  const vCall = uiCalls.filter((c) => c.url.startsWith("/api/ws/version?")).at(-1);
  assert.match(vCall.url, /name=notes\.txt\.20261201-100000/);
  assert.equal(countUiCalls("/api/ws/upload", "POST"), uBefore + 1);
  const uCall = uiCalls.filter((c) => c.url === "/api/ws/upload").at(-1);
  const upBody = JSON.parse(uCall.body);
  assert.equal(upBody.name, "notes.txt");
  assert.equal(upBody.data, Buffer.from("hello").toString("base64"), "上传的应是旧版原始字节的 base64");
  assert.ok(countUiCalls("/api/ws?") > wBefore, "成功后应刷新工作区列表");
  assert.match($("drawer-body").innerHTML, /已恢复/, "版本列表应标出已恢复的版本");
  assert.match($("wslist").innerHTML, /新上传/, "列表应标出新文件");
});

test("界面：取回失败显示错误且不调上传接口", async () => {
  uiFixtures.versionError = 404;
  const uBefore = countUiCalls("/api/ws/upload", "POST");
  await vm.runInContext("restoreWsVersion('notes.txt','notes.txt','notes.txt.20261201-100000')", sandbox);
  await tick();
  assert.match($("drawer-body").innerHTML, /取回失败/);
  assert.equal(countUiCalls("/api/ws/upload", "POST"), uBefore, "取回失败不应调上传接口");
  uiFixtures.versionError = null;
});
