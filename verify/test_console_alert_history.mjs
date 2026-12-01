// test_console_alert_history.mjs — 告警历史与静默接口单体测试（任务 #245）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-alert-history.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；alert_push 部分
// 用 FLEET_CONSOLE_URL 指向同一临时服务跑真实 alert_push-silence.py。
// 运行：node --test test_console_alert_history.mjs
// （与 server-alert-history.mjs、alert_push-silence.py 放同一目录即可；
//  不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();
const OLD = "2026-11-01T00:00:00.000Z"; // 超 40 分钟没动静，触发 member-silent

const FP = "critical:member-silent:worker-01";

function makeData(worker01Seen) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: worker01Seen },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: [], messages: [], events: [], files: {},
  };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用；心跳等一律返回 ok。
const busCalls = [];
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    busCalls.push({ name: rpc?.params?.name, args: rpc?.params?.arguments || {} });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-alert-history-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(worker01Seen) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(worker01Seen)));
}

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
async function runPush() {
  const { stdout } = await execFileAsync(process.execPath === "node" ? "python3" : "python3",
    [path.join(tmp, "alert_push-silence.py"), "--check"], {
      cwd: tmp,
      env: { ...process.env, HTTPS_PROXY: "", https_proxy: "",
        FLEET_CONSOLE_URL: BASE },
    });
  return JSON.parse(stdout);
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  writeData(OLD);
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-alert-history.mjs");
  fs.copyFileSync(path.join(HERE, "server-alert-history.mjs"), serverFile);
  fs.copyFileSync(path.join(HERE, "alert_push-silence.py"),
    path.join(tmp, "alert_push-silence.py"));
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

test("历史首次记入：算一次 /api/alerts 就有指纹记录", async () => {
  const alerts = await req("GET", "/api/alerts");
  assert.equal(alerts.status, 200, JSON.stringify(alerts.json));
  assert.ok(alerts.json.alerts.some((a) => a.kind === "member-silent" && a.agent === "worker-01"),
    JSON.stringify(alerts.json.alerts));
  const h = await req("GET", "/api/alerts/history");
  assert.equal(h.status, 200);
  assert.equal(h.json.history.length, 1, JSON.stringify(h.json));
  const rec = h.json.history[0];
  assert.equal(rec.fingerprint, FP);
  assert.equal(rec.level, "critical");
  assert.equal(rec.kind, "member-silent");
  assert.equal(rec.agent, "worker-01");
  assert.equal(rec.taskId, null);
  assert.equal(rec.count, 1);
  assert.equal(rec.clearedAt, null);
  assert.equal(typeof rec.firstSeen, "string");
  assert.equal(rec.firstSeen, rec.lastSeen);
});

test("重复出现只更新不重复记：count 加 1，firstSeen 不变", async () => {
  const before = await req("GET", "/api/alerts/history");
  const firstSeen = before.json.history[0].firstSeen;
  await req("GET", "/api/alerts");
  const h = await req("GET", "/api/alerts/history");
  assert.equal(h.json.history.length, 1, JSON.stringify(h.json));
  assert.equal(h.json.history[0].fingerprint, FP);
  assert.equal(h.json.history[0].count, 2);
  assert.equal(h.json.history[0].firstSeen, firstSeen);
  assert.ok(h.json.history[0].lastSeen >= firstSeen);
  assert.equal(h.json.history[0].clearedAt, null);
});

test("清除写 clearedAt：成员恢复后记录保留且 clearedAt 非空", async () => {
  writeData(NOW); // worker-01 恢复动静，member-silent 消失
  await req("GET", "/api/alerts");
  const h = await req("GET", "/api/alerts/history");
  assert.equal(h.json.history.length, 1, JSON.stringify(h.json));
  assert.equal(h.json.history[0].count, 2);
  assert.equal(typeof h.json.history[0].clearedAt, "string");
});

test("静默建：POST 返回 ok 与 until（约 1 小时后）", async () => {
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
});

test("静默列：GET 只返回未过期的静默", async () => {
  const r = await req("GET", "/api/alerts/silence");
  assert.equal(r.status, 200);
  assert.equal(r.json.silences.length, 1, JSON.stringify(r.json));
  assert.equal(r.json.silences[0].kind, "member-silent");
  assert.equal(r.json.silences[0].agent, "worker-01");
});

test("静默缺字段：400（缺 kind；hours 不合法）", async () => {
  const noKind = await req("POST", "/api/alerts/silence", { agent: "worker-01", hours: 1 });
  assert.equal(noKind.status, 400, JSON.stringify(noKind.json));
  const badHours = await req("POST", "/api/alerts/silence",
    { kind: "member-silent", hours: 0 });
  assert.equal(badHours.status, 400, JSON.stringify(badHours.json));
});

test("静默取消：DELETE 后列表为空，再删 404", async () => {
  const r = await req("DELETE", "/api/alerts/silence?kind=member-silent&agent=worker-01");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.deleted.kind, "member-silent");
  const list = await req("GET", "/api/alerts/silence");
  assert.equal(list.json.silences.length, 0, JSON.stringify(list.json));
  const again = await req("DELETE", "/api/alerts/silence?kind=member-silent&agent=worker-01");
  assert.equal(again.status, 404, JSON.stringify(again.json));
});

test("静默中告警不进 pending：alert_push --check 排除静默的 critical", async () => {
  writeData(OLD); // member-silent 重新出现
  const s = await req("POST", "/api/alerts/silence",
    { kind: "member-silent", agent: "worker-01", hours: 1 });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const out = await runPush();
  assert.ok(!out.pending.some((a) => a.fingerprint === FP),
    JSON.stringify(out.pending));
  assert.ok(out.silenced.some((a) => a.fingerprint === FP),
    JSON.stringify(out.silenced));
});

test("过期静默失效：过期后列表为空，告警重新进 pending", async () => {
  await req("DELETE", "/api/alerts/silence?kind=member-silent&agent=worker-01");
  const s = await req("POST", "/api/alerts/silence",
    { kind: "member-silent", agent: "worker-01", hours: 0.00001 });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  await new Promise((r) => setTimeout(r, 200));
  const list = await req("GET", "/api/alerts/silence");
  assert.equal(list.json.silences.length, 0, JSON.stringify(list.json));
  const out = await runPush();
  assert.ok(out.pending.some((a) => a.fingerprint === FP),
    JSON.stringify(out.pending));
  assert.equal(out.silenced.length, 0, JSON.stringify(out.silenced));
});
