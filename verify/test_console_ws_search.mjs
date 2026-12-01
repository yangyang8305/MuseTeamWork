// test_console_ws_search.mjs — 工作区文件搜索单体测试（任务 #315）。
// 用假中转（fake bus MCP）加假 fleet-ws 桩与临时工作区目录跑真实
// server-ws-search.mjs：起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 假 fleet-ws 桩：GET /files 返回同一临时工作区的递归 listing，
//   GET /files/<名> 返回原始字节；搜索结果与桩的 listing 交叉核对
//   （桩是独立的第二来源，不是被测服务自己的 wsWalk）。
// 搜索：GET /api/ws/search?q= 按文件名全局搜（跨目录、大小写不敏感），
//   文本文件再按内容搜；返回匹配文件（路径、大小、时间）；.versions/
//   下的旧版文件不混进结果；空结果返回空列表不报错。
// 覆盖：搜 smoke 返回全部冒烟文件（与桩 listing 交叉核对）、大小写不敏感、
//   内容搜只命中文本文件（不含二进制与超 1MB 文本）、搜一段已知文本、
//   .versions/ 旧版不出现、空结果为空列表、缺 q 为空列表、空白 q 为空列表、
//   返回字段与磁盘一致、match 字段 name/content 正确。
// 运行：node --test tests/test_console_ws_search.mjs
// （server-ws-search.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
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
const WS_PORT = 23000 + Math.floor(Math.random() * 9999);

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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-ws-search-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const wsRoot = path.join(tmp, "ws");
const serverFile = path.join(tmp, "server-ws-search.mjs");

function writeWs(rel, content) {
  const full = path.join(wsRoot, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}
// 假 fleet-ws 桩：与被测服务读同一临时工作区目录，但走独立的 listing
// 实现（GET /files 递归列出 {path, size, mtime}；GET /files/<名> 返回
// 原始字节），作搜索结果的交叉核对来源。
function stubWalk(dir, prefix = "") {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const rp = prefix ? prefix + "/" + e.name : e.name;
    if (e.isDirectory()) out.push(...stubWalk(full, rp));
    else if (e.isFile()) {
      const st = fs.statSync(full);
      out.push({ path: rp, size: st.size, mtime: st.mtime.toISOString() });
    }
  }
  return out;
}
const fleetWs = http.createServer((req, res) => {
  const u = new URL(req.url, "http://127.0.0.1");
  if (req.method === "GET" && u.pathname === "/files") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(stubWalk(wsRoot)));
  }
  if (req.method === "GET" && u.pathname.startsWith("/files/")) {
    const name = decodeURIComponent(u.pathname.slice("/files/".length));
    const full = path.join(wsRoot, name);
    if (!full.startsWith(wsRoot) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
      res.writeHead(404); return res.end("not found");
    }
    res.writeHead(200, { "Content-Type": "application/octet-stream" });
    return fs.createReadStream(full).pipe(res);
  }
  res.writeHead(404); res.end("no route");
});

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
async function search(q) {
  const p = q === undefined ? "/api/ws/search" : `/api/ws/search?q=${encodeURIComponent(q)}`;
  const r = await req("GET", p);
  assert.equal(r.status, 200, `${p}: ${r.text}`);
  return r.json;
}
async function stubList() {
  const r = await fetch(`http://127.0.0.1:${WS_PORT}/files`);
  assert.equal(r.status, 200);
  return r.json();
}
function diskStat(rel) {
  const st = fs.statSync(path.join(wsRoot, rel));
  return { size: st.size, mtime: st.mtime.toISOString() };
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
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}`,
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
  await new Promise((resolve) => fleetWs.listen(WS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  // 冒烟文件：两个顶层 + 一个子目录 + 一个大写文件名（大小写用）。
  writeWs("smoke-20261201a.txt", "fleet smoke a 2026-12-01 coordinator");
  writeWs("smoke-20261202a.txt", "fleet smoke a 2026-12-02 coordinator");
  writeWs("sub/smoke-deep.txt", "deep smoke file here");
  writeWs("SMOKE-Upper.TXT", "upper case name");
  // 内容搜：notes.txt 只按内容命中 fleet；unique.txt 只按内容命中 zanzibar；
  // data.json 只按内容命中一段已知文本。
  writeWs("notes.txt", "hello fleet world");
  writeWs("unique.txt", "zanzibar quokka");
  writeWs("data.json", '{"note": "fleet smoke inside json"}');
  writeWs("plain.txt", "nothing special");
  // 二进制与超大文本：内容里含 zanzibar，但内容搜必须跳过。
  writeWs("blob.bin", Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.from("zanzibar-binary")]));
  writeWs("big.txt", "x".repeat(1024 * 1024 + 10) + "zanzibar");
  // 旧版：.versions/ 下的文件名与内容都命中 smoke/zanzibar，必须不出现。
  writeWs(".versions/smoke-20261201a.txt", "fleet smoke old version");
  writeWs(".versions/old-only.txt", "quokka old version");
  fs.copyFileSync(path.join(HERE, "..", "server-ws-search.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fleetWs.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("搜 smoke 返回全部冒烟文件，与假 fleet-ws 桩 listing 交叉核对", async () => {
  const r = await search("smoke");
  assert.equal(r.q, "smoke", JSON.stringify(r));
  // 桩 listing 独立算期望：basename 含 smoke、排除 .versions/；再加内容命中：
  // data.json 内容含 smoke，应以 match=content 出现（文本文件按内容搜）。
  const listing = await stubList();
  const expected = listing
    .filter((f) => !f.path.split("/").includes(".versions"))
    .filter((f) => path.basename(f.path).toLowerCase().includes("smoke"))
    .map((f) => f.path);
  expected.push("data.json");
  expected.sort((a, b) => a.localeCompare(b));
  const got = r.results.map((f) => f.path);
  assert.deepEqual(got, expected, JSON.stringify(r));
  assert.equal(r.count, r.results.length, JSON.stringify(r));
  assert.equal(r.count, 5, JSON.stringify(r));
  assert.equal(r.results.find((f) => f.path === "data.json").match, "content", JSON.stringify(r));
  assert.ok(r.results.filter((f) => f.path !== "data.json")
    .every((f) => f.match === "name"), JSON.stringify(r));
  assert.ok(!got.some((p) => p.split("/").includes(".versions")), "旧版不混进结果");
});

test("大小写不敏感：SMOKE 与 smoke 结果相同", async () => {
  const a = await search("smoke");
  const b = await search("SMOKE");
  assert.deepEqual(b.results, a.results, JSON.stringify(b));
  const c = await search("SmOkE");
  assert.deepEqual(c.results, a.results, JSON.stringify(c));
});

test("内容搜只命中文本文件：zanzibar 只返回 unique.txt", async () => {
  const r = await search("zanzibar");
  assert.deepEqual(r.results.map((f) => f.path), ["unique.txt"], JSON.stringify(r));
  assert.equal(r.results[0].match, "content", JSON.stringify(r));
  // blob.bin 与 big.txt 内容里也有 zanzibar，但一个是二进制、一个超 1MB，
  // 内容搜跳过；且都不按名命中。
  assert.ok(!r.results.some((f) => f.path === "blob.bin"), JSON.stringify(r));
  assert.ok(!r.results.some((f) => f.path === "big.txt"), JSON.stringify(r));
});

test("搜一段已知文本内容返回含该文本的文件", async () => {
  const r = await search("fleet smoke a 2026-12-02");
  assert.deepEqual(r.results.map((f) => f.path), ["smoke-20261202a.txt"], JSON.stringify(r));
  // 交叉核对：假 fleet-ws 桩取回该文件原始字节，确实含这段文本。
  const raw = await (await fetch(`http://127.0.0.1:${WS_PORT}/files/smoke-20261202a.txt`)).text();
  assert.ok(raw.includes("fleet smoke a 2026-12-02"), raw);
  const r2 = await search("fleet smoke inside json");
  assert.deepEqual(r2.results.map((f) => f.path), ["data.json"], JSON.stringify(r2));
  assert.equal(r2.results[0].match, "content", JSON.stringify(r2));
});

test(".versions/ 下旧版不出现", async () => {
  const r = await search("quokka old");
  assert.deepEqual(r.results, [], JSON.stringify(r));
  const r2 = await search("old version");
  assert.deepEqual(r2.results, [], JSON.stringify(r2));
  const r3 = await search("smoke");
  assert.ok(!r3.results.some((f) => f.path.startsWith(".versions/")), JSON.stringify(r3));
});

test("空结果返回空列表不报错", async () => {
  const r = await search("no-such-word-xyz");
  assert.deepEqual(r.results, [], JSON.stringify(r));
  assert.equal(r.count, 0, JSON.stringify(r));
});

test("缺 q 参数返回空列表，不报错", async () => {
  const r = await search(undefined);
  assert.deepEqual(r.results, [], JSON.stringify(r));
  assert.equal(r.count, 0, JSON.stringify(r));
});

test("空白 q 返回空列表，不报错", async () => {
  const r = await search("   ");
  assert.deepEqual(r.results, [], JSON.stringify(r));
  assert.equal(r.count, 0, JSON.stringify(r));
});

test("返回字段与磁盘一致：路径、大小、时间", async () => {
  const r = await search("smoke");
  for (const f of r.results) {
    const st = diskStat(f.path);
    assert.equal(f.size, st.size, JSON.stringify(f));
    assert.equal(f.mtime, st.mtime, JSON.stringify(f));
    assert.equal(typeof f.path, "string", JSON.stringify(f));
    assert.ok(!f.path.startsWith("/"), JSON.stringify(f));
  }
  const one = r.results.find((f) => f.path === "smoke-20261201a.txt");
  assert.equal(one.size, 36, JSON.stringify(one));
});

test("match 字段：按名命中记 name，按内容命中记 content", async () => {
  const byName = await search("notes");
  assert.deepEqual(byName.results.map((f) => f.path), ["notes.txt"], JSON.stringify(byName));
  assert.equal(byName.results[0].match, "name", JSON.stringify(byName));
  const byContent = await search("hello fleet");
  assert.deepEqual(byContent.results.map((f) => f.path), ["notes.txt"], JSON.stringify(byContent));
  assert.equal(byContent.results[0].match, "content", JSON.stringify(byContent));
});
