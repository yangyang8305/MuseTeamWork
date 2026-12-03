// test_console_usage_spike_refix.mjs — 用量突增告警清除后复现（任务 #425）。
// 用假中转（fake bus MCP）加临时目录跑真实 server.mjs：起一个临时端口的
// 真实服务，发真实 HTTP 请求断言；alert_push 部分用 FLEET_CONSOLE_URL
// 指向同一临时服务跑真实 alert_push.py（中转共享区取回的当前版）。
// 运行：node --test tests/test_console_usage_spike_refix.mjs
// （与改后 server.mjs、alert_push.py 放同一目录即可；不碰任何令牌，
//  不联网，不动现网文件）。
// 背景：旧指纹 warning:用量突增:worker-01 与数值无关，2026-12-02 18:10
// 总管手动清掉上一跳（10%→31%）后，新一跳（31%→51%）指纹相同也被
// visibleAlerts 隐藏、永不复现。修法：突增指纹带起止值
// warning:用量突增:worker-01:31-51（见 alertFingerprint）。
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

const FP1 = "warning:用量突增:worker-01:10-31";
const FP2 = "warning:用量突增:worker-01:31-51";
const FP3 = "warning:用量突增:worker-01:51-62";
const FP_SILENT = "critical:member-silent:worker-01";

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-425-spike-refix-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const usageFile = path.join(tmp, "usage.json");
const clearsFile = path.join(tmp, "alerts-cleared.json");

function makeData(extraTasks = [], worker01Seen = NOW) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: worker01Seen },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    ],
    tasks: extraTasks, messages: [], events: [], files: {},
  };
}
function writeData(extraTasks = [], worker01Seen = NOW) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(extraTasks, worker01Seen)));
}

// usage history 记录点：按 recorded_at 排序取最后两点算涨幅。
function point(pct, iso) {
  return { member: "worker-01", week_pct: pct, recorded_at: iso, asof: iso.slice(0, 10) };
}
function writeUsage(points) {
  const latest = points[points.length - 1].week_pct;
  fs.writeFileSync(usageFile, JSON.stringify({
    alert_at_pct: 80, pause_at_pct: 95,
    members: [{ name: "worker-01", week_pct: latest }],
    history: points,
  }));
}
function readClears() {
  try { return JSON.parse(fs.readFileSync(clearsFile, "utf8")); } catch { return []; }
}
function readHistoryFile() {
  try { return JSON.parse(fs.readFileSync(path.join(tmp, "alerts-history.json"), "utf8")); }
  catch { return []; }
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
async function getAlerts() {
  const r = await req("GET", "/api/alerts");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.alerts;
}
function spike(alerts) {
  return alerts.filter((a) => a.kind === "用量突增");
}
async function runPush(...args) {
  const { stdout } = await execFileAsync("python3",
    [path.join(tmp, "alert_push.py"), ...args], {
      cwd: tmp,
      env: { ...process.env, HTTPS_PROXY: "", https_proxy: "",
        FLEET_CONSOLE_URL: BASE },
    });
  return JSON.parse(stdout);
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  writeData();
  writeUsage([point(10, "2026-12-03T00:00:00.000Z"), point(31, "2026-12-03T05:00:00.000Z")]);
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server.mjs"), serverFile);
  fs.copyFileSync(path.join(HERE, "..", "alert_push.py"),
    path.join(tmp, "alert_push.py"));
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

test("首跳出现：10%→31% 指纹带起止值", async () => {
  const alerts = await getAlerts();
  const s = spike(alerts);
  assert.equal(s.length, 1, JSON.stringify(alerts));
  assert.equal(s[0].level, "warning");
  assert.equal(s[0].agent, "worker-01");
  assert.equal(s[0].fingerprint, FP1);
  assert.equal(s[0].spikeFrom, 10);
  assert.equal(s[0].spikeTo, 31);
  assert.match(s[0].title, /10% → 31%/);
});

test("同一跳不重复：再算一次仍一条，历史只有一条记录且 count 递增", async () => {
  const alerts = await getAlerts();
  assert.equal(spike(alerts).length, 1, JSON.stringify(alerts));
  const h = await req("GET", "/api/alerts/history");
  assert.equal(h.status, 200);
  const recs = h.json.history.filter((r) => r.fingerprint === FP1);
  assert.equal(recs.length, 1, JSON.stringify(h.json.history));
  assert.equal(recs[0].count, 2);
  assert.equal(recs[0].clearedAt, null);
});

test("手动清除：同一跳不再出现，重复清除幂等", async () => {
  const r = await req("POST", "/api/alerts/clear", { fingerprint: FP1, by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(spike(await getAlerts()).length, 0);
  const again = await req("POST", "/api/alerts/clear", { fingerprint: FP1, by: "总管" });
  assert.equal(again.status, 200, JSON.stringify(again.json));
  assert.equal(again.json.alreadyCleared, true);
  assert.equal(spike(await getAlerts()).length, 0);
});

test("清除后同成员再涨一跳：31%→51% 重新出现，指纹不同", async () => {
  writeUsage([point(10, "2026-12-03T00:00:00.000Z"),
    point(31, "2026-12-03T05:00:00.000Z"), point(51, "2026-12-03T06:00:00.000Z")]);
  const alerts = await getAlerts();
  const s = spike(alerts);
  assert.equal(s.length, 1, JSON.stringify(alerts));
  assert.equal(s[0].fingerprint, FP2);
  assert.equal(s[0].spikeFrom, 31);
  assert.equal(s[0].spikeTo, 51);
});

test("旧清除记录不复活：旧指纹已从清除文件清理，历史旧记录保留 clearedAt", async () => {
  const clears = readClears();
  assert.ok(!clears.some((c) => c.fingerprint === FP1),
    JSON.stringify(clears));
  const h = await req("GET", "/api/alerts/history");
  const oldRec = h.json.history.find((r) => r.fingerprint === FP1);
  assert.ok(oldRec, JSON.stringify(h.json.history));
  assert.equal(typeof oldRec.clearedAt, "string");
  assert.equal(oldRec.clearedHow, "manual");
  const newRec = h.json.history.find((r) => r.fingerprint === FP2);
  assert.ok(newRec, JSON.stringify(h.json.history));
  assert.equal(newRec.clearedAt, null);
});

test("新一跳清除后可再涨：清 31-51，再涨 51%→62% 重新出现", async () => {
  const r = await req("POST", "/api/alerts/clear", { fingerprint: FP2, by: "总管" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(spike(await getAlerts()).length, 0);
  writeUsage([point(10, "2026-12-03T00:00:00.000Z"),
    point(31, "2026-12-03T05:00:00.000Z"), point(51, "2026-12-03T06:00:00.000Z"),
    point(62, "2026-12-03T07:00:00.000Z")]);
  const alerts = await getAlerts();
  const s = spike(alerts);
  assert.equal(s.length, 1, JSON.stringify(alerts));
  assert.equal(s[0].fingerprint, FP3);
});

test("涨幅 ≤10 点不报警：62%→68% 无突增告警，旧清除记录过期清理", async () => {
  writeUsage([point(10, "2026-12-03T00:00:00.000Z"),
    point(31, "2026-12-03T05:00:00.000Z"), point(51, "2026-12-03T06:00:00.000Z"),
    point(62, "2026-12-03T07:00:00.000Z"), point(68, "2026-12-03T08:00:00.000Z")]);
  assert.equal(spike(await getAlerts()).length, 0);
  const clears = readClears();
  assert.ok(!clears.some((c) => c.fingerprint === FP2),
    JSON.stringify(clears));
  const rec = readHistoryFile().find((r) => r.fingerprint === FP3);
  assert.ok(rec, "FP3 history missing");
  assert.equal(typeof rec.clearedAt, "string");
  assert.equal(rec.clearedHow, "auto");
});

test("非突增 kind 指纹不变：排队任务指纹仍为 level:kind:agent", async () => {
  const created = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  writeData([{ id: 7, title: "测试任务", status: "queued", assignee: "worker-01",
    createdAt: created, updatedAt: created }]);
  const alerts = await getAlerts();
  const q = alerts.filter((a) => a.kind === "task-queued-long");
  assert.equal(q.length, 1, JSON.stringify(alerts));
  // 标题含 #7，旧规则本就带 taskId 后缀；#425 未改动非突增 kind，
  // 断言指纹仍为 level:kind:agent:taskId、无数值后缀。
  assert.equal(q[0].fingerprint, "warning:task-queued-long:worker-01:7");
  assert.equal(spike(alerts).length, 0);
  writeData(); // 恢复：排队任务撤掉，不影响后续测试
});

test("alert_push 口径：突增是 warning 不进 pending；critical 去重不受影响", async () => {
  // 先让 worker-01 失联，造一条 critical member-silent，对照 critical 去重。
  writeData([], OLD);
  const out1 = await runPush("--check");
  assert.ok(!out1.pending.some((a) => a.kind === "用量突增"),
    JSON.stringify(out1.pending));
  assert.ok(out1.pending.some((a) => a.fingerprint === FP_SILENT),
    JSON.stringify(out1.pending));
  const marked = await runPush("--mark-sent", FP_SILENT);
  assert.deepEqual(marked.marked, [FP_SILENT]);
  const out2 = await runPush("--check");
  assert.ok(!out2.pending.some((a) => a.fingerprint === FP_SILENT),
    JSON.stringify(out2.pending));
  assert.ok(out2.already_sent.some((a) => a.fingerprint === FP_SILENT),
    JSON.stringify(out2.already_sent));
  assert.ok(!out2.pending.some((a) => a.kind === "用量突增"),
    JSON.stringify(out2.pending));
  writeData(); // 恢复
});

test("清除不存在的突增指纹回 404，缺指纹回 400", async () => {
  const gone = await req("POST", "/api/alerts/clear",
    { fingerprint: "warning:用量突增:worker-01:99-100", by: "总管" });
  assert.equal(gone.status, 404, JSON.stringify(gone.json));
  const noFp = await req("POST", "/api/alerts/clear", { by: "总管" });
  assert.equal(noFp.status, 400, JSON.stringify(noFp.json));
});
