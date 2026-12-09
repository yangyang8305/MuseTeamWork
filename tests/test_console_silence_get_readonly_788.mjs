// test_console_silence_get_readonly_788.mjs — GET /api/alerts/silence 改纯读（任务 #788）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-788.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；基线对照另起一台
// server-v95.mjs 跑同一断言，应失败（证明测试能抓到读接口写文件）。
// 运行：node --test tests/test_console_silence_get_readonly_788.mjs
//   （被测文件默认取本文件 ../server-788.mjs，可用 SERVER_MJS 覆盖；
//    基线默认取 ../server-v95.mjs，可用 BASELINE_MJS 覆盖；
//    以基线为被测文件时套件应失败：
//    SERVER_MJS=../server-v95.mjs node --test tests/test_console_silence_get_readonly_788.mjs）
// （与 server-788.mjs、server-v95.mjs、server-usage-nudge-writeback.mjs 放同一目录即可；
//  不碰任何令牌，不联网，不动现网文件）。
// 改动（见 README-788.md）：① GET /api/alerts/silence 去掉 writeSilences(live)
// （纯读，不写文件）；② DELETE 改用 listSilences(Date.now())，写路径顺带清过期；
// ③ POST 本就先 listSilences 再写，不用改。任何接口返回内容均不变。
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
// 环境变量给相对路径时按测试文件所在目录解析（与 cwd 无关）。
const resolveFromHere = (p) => path.isAbsolute(p) ? p : path.join(HERE, p);
const SERVER_MJS = resolveFromHere(process.env.SERVER_MJS || "../server-788.mjs");
const BASELINE_MJS = resolveFromHere(process.env.BASELINE_MJS || "../server-v95.mjs");
const NUDGE_MJS = path.join(HERE, "..", "server-usage-nudge-writeback.mjs");
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();

function makeData() {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: [], messages: [], events: [], files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call，心跳等一律返回 ok。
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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-silence-readonly-788-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const silenceFile = path.join(tmp, "alerts-silence.json");
let child = null;
let childLog = "";

function seedSilences(list) {
  fs.writeFileSync(silenceFile, JSON.stringify(list, null, 2));
  // 把 mtime 钉到 1 小时前：任何写操作都会让 mtime 变大，极易察觉。
  const past = new Date(Date.now() - 3600e3);
  fs.utimesSync(silenceFile, past, past);
}
function readSilenceFile() {
  return JSON.parse(fs.readFileSync(silenceFile, "utf8"));
}
function fileState() {
  const st = fs.statSync(silenceFile);
  const buf = fs.readFileSync(silenceFile);
  return { mtimeMs: st.mtimeMs, sha: crypto.createHash("sha256").update(buf).digest("hex") };
}
const expired = (kind = "member-silent", agent = "worker-01") =>
  ({ kind, agent, until: new Date(Date.now() - 3600e3).toISOString() });
const live = (kind = "member-silent", agent = "worker-01") =>
  ({ kind, agent, until: new Date(Date.now() + 3600e3).toISOString() });

async function req(method, p, body, base = BASE) {
  const r = await fetch(base + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}

async function startServer(serverFile, dir, port) {
  const srvFile = path.join(dir, "server.mjs");
  fs.copyFileSync(serverFile, srvFile);
  fs.copyFileSync(NUDGE_MJS, path.join(dir, "server-usage-nudge-writeback.mjs"));
  fs.writeFileSync(path.join(dir, "ghostbus-data.json"), JSON.stringify(makeData()));
  fs.writeFileSync(path.join(dir, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "fake-console-token");
  fs.writeFileSync(path.join(dir, "fleet-ws-token.txt"), "fake-fleet-ws-token");
  fs.mkdirSync(path.join(dir, "ws"));
  const c = spawn(process.execPath, [srvFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: path.join(dir, "ghostbus-data.json"),
      FLEET_CONSOLE_PORT: String(port),
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_WS_ROOT: path.join(dir, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
      FLEET_WS_TOKEN_FILE: path.join(dir, "fleet-ws-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  c.stdout.on("data", (d) => { log += d; });
  c.stderr.on("data", (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(base + "/api/alerts/silence");
      if (r.ok) return { child: c, base, log: () => log };
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  c.kill("SIGTERM");
  throw new Error("server did not start; log: " + log);
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify(makeData()));
  const s = await startServer(SERVER_MJS, tmp, PORT);
  child = s.child;
  childLog = s.log;
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("1. GET 纯读：已过期静默在文件里，两次 GET 后文件 mtime 与内容均不变", async () => {
  const e = expired();
  const l = live("task-stuck", "worker-02");
  seedSilences([e, l]);
  const before = fileState();
  const r1 = await req("GET", "/api/alerts/silence");
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  const r2 = await req("GET", "/api/alerts/silence");
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  const afterState = fileState();
  assert.equal(afterState.mtimeMs, before.mtimeMs,
    `mtime 变了：${before.mtimeMs} -> ${afterState.mtimeMs}（GET 写了文件）`);
  assert.equal(afterState.sha, before.sha, "文件内容变了（GET 写了文件）");
  assert.deepEqual(readSilenceFile(), [e, l]);
});

test("2. GET 返回仍过滤掉过期项：只返回未过期静默", async () => {
  const r = await req("GET", "/api/alerts/silence");
  assert.equal(r.status, 200);
  assert.equal(r.json.silences.length, 1, JSON.stringify(r.json));
  assert.equal(r.json.silences[0].kind, "task-stuck");
  assert.equal(r.json.silences[0].agent, "worker-02");
});

test("3. POST 行为不变：新建返回 ok 与 until（约 1 小时后），且写路径顺带清掉过期项", async () => {
  seedSilences([expired()]);
  const before = Date.now();
  const r = await req("POST", "/api/alerts/silence",
    { kind: "member-silent", agent: "worker-01", hours: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.silence.kind, "member-silent");
  assert.equal(r.json.silence.agent, "worker-01");
  const until = Date.parse(r.json.silence.until);
  assert.ok(until - before >= 59 * 60 * 1000 && until - before <= 61 * 60 * 1000,
    r.json.silence.until);
  const list = await req("GET", "/api/alerts/silence");
  assert.equal(list.json.silences.length, 1, JSON.stringify(list.json));
  assert.equal(list.json.silences[0].until, r.json.silence.until);
  // 写路径已清过期：文件里只剩新建这一条。
  assert.equal(readSilenceFile().length, 1, JSON.stringify(readSilenceFile()));
  assert.equal(readSilenceFile()[0].kind, "member-silent");
});

test("4. DELETE 行为不变：删未过期条目返回 ok 与 deleted，列表为空，再删 404", async () => {
  const r = await req("DELETE", "/api/alerts/silence?kind=member-silent&agent=worker-01");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.deleted.kind, "member-silent");
  const list = await req("GET", "/api/alerts/silence");
  assert.equal(list.json.silences.length, 0, JSON.stringify(list.json));
  const again = await req("DELETE", "/api/alerts/silence?kind=member-silent&agent=worker-01");
  assert.equal(again.status, 404, JSON.stringify(again.json));
});

test("5. DELETE 写路径清过期：删未过期条目后，文件里的过期项也被清掉", async () => {
  seedSilences([expired("member-silent", "worker-01"), live("task-stuck", "worker-02")]);
  const r = await req("DELETE", "/api/alerts/silence?kind=task-stuck&agent=worker-02");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.deleted.kind, "task-stuck");
  assert.deepEqual(readSilenceFile(), [], JSON.stringify(readSilenceFile()));
  const list = await req("GET", "/api/alerts/silence");
  assert.equal(list.json.silences.length, 0, JSON.stringify(list.json));
});

test("6. POST 校验不变：缺 kind、hours 非法均 400", async () => {
  const noKind = await req("POST", "/api/alerts/silence", { agent: "worker-01", hours: 1 });
  assert.equal(noKind.status, 400, JSON.stringify(noKind.json));
  const badHours = await req("POST", "/api/alerts/silence",
    { kind: "member-silent", hours: 0 });
  assert.equal(badHours.status, 400, JSON.stringify(badHours.json));
});

test("7. GET 不创建文件：静默文件不存在时 GET 返回空列表，文件仍不存在", async () => {
  fs.rmSync(silenceFile, { force: true });
  assert.equal(fs.existsSync(silenceFile), false);
  const r = await req("GET", "/api/alerts/silence");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { silences: [] }, JSON.stringify(r.json));
  assert.equal(fs.existsSync(silenceFile), false, "GET 创建了 alerts-silence.json");
});

test("8. 基线对照：v95 的 GET 会写文件（一次 GET 后 mtime/内容就变），证明测试能抓到问题", async () => {
  const bTmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-silence-baseline-788-"));
  const bPort = 23000 + Math.floor(Math.random() * 9999);
  let bChild = null;
  try {
    const s = await startServer(BASELINE_MJS, bTmp, bPort);
    bChild = s.child;
    const bSilence = path.join(bTmp, "alerts-silence.json");
    fs.writeFileSync(bSilence, JSON.stringify([expired()], null, 2));
    const past = new Date(Date.now() - 3600e3);
    fs.utimesSync(bSilence, past, past);
    const before = { mtimeMs: fs.statSync(bSilence).mtimeMs,
      sha: crypto.createHash("sha256").update(fs.readFileSync(bSilence)).digest("hex") };
    const r = await req("GET", "/api/alerts/silence", undefined, s.base);
    assert.equal(r.status, 200);
    const afterState = { mtimeMs: fs.statSync(bSilence).mtimeMs,
      sha: crypto.createHash("sha256").update(fs.readFileSync(bSilence)).digest("hex") };
    // 基线 GET 会 writeSilences(live) 清掉过期项：mtime 变大、内容变为空数组。
    assert.ok(afterState.mtimeMs > before.mtimeMs,
      `基线 GET 竟没写文件（mtime ${before.mtimeMs} -> ${afterState.mtimeMs}）——对照失效`);
    assert.notEqual(afterState.sha, before.sha, "基线 GET 竟没改文件内容——对照失效");
    assert.deepEqual(JSON.parse(fs.readFileSync(bSilence, "utf8")), [],
      "基线 GET 应把过期项清出文件");
  } finally {
    if (bChild) bChild.kill("SIGTERM");
    fs.rmSync(bTmp, { recursive: true, force: true });
  }
});
