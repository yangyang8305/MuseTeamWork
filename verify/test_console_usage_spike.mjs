// test_console_usage_spike.mjs — 用量突增告警单体测试（任务 #351）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-usage-spike.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；用量台账一律用假
// usage.json（members 与 history 均由测试写），不碰现网文件与令牌。
// 规则：usage.json 的 history 里，任一成员最新记录点较上一记录点上涨超
// 10 个百分点时，/api/alerts 出一条 warning（kind 用量突增，含成员名、
// 上涨点数、起止值）；不上涨不报警；critical 逻辑与 alert_push 去重不动。
// 运行：node --test verify/test_console_usage_spike.mjs（随全套跑）
// （server-usage-spike.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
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
const T0 = Date.now();
const mins = (m) => new Date(T0 - m * 60000).toISOString();
const NOW = mins(0);
const OLD = mins(50); // 超 40 分钟没动静，触发 member-silent（critical 对照）

// 假台账：members 用量都远低于警戒线（80%）与接近线（70%），
// 这样 /api/alerts 里只有用量突增（与第 8 项的 member-silent）出现。
function writeUsage(history, members) {
  fs.writeFileSync(path.join(tmp, "usage.json"), JSON.stringify({
    alert_at_pct: 80,
    members: members || [
      { name: "worker-01", week_pct: 10, asof: "2026-12-02 假台账", reset: "2026-12-06" },
      { name: "worker-02", week_pct: 12, asof: "2026-12-02 假台账", reset: "2026-12-06" },
    ],
    history: history === undefined ? [] : history,
  }));
}
function hist(member, pct, minsAgo, asof) {
  return { member, week_pct: pct, asof: asof || `2026-12-02 假记录 ${pct}%`,
    recorded_at: mins(minsAgo) };
}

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

// 假中转：只认 JSON-RPC tools/call，心跳等一律返回 ok。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-usage-spike-"));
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
async function getAlerts() {
  const r = await req("GET", "/api/alerts");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
function spikes(json) {
  return json.alerts.filter((a) => a.kind === "用量突增");
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  writeData(NOW);
  writeUsage([
    hist("worker-01", 4, 120), hist("worker-01", 10, 60),
    hist("worker-02", 1, 120), hist("worker-02", 12, 60),
  ]);
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-usage-spike.mjs");
  fs.copyFileSync(path.join(HERE, "..", "server-usage-spike.mjs"), serverFile);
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

test("上涨 11 点报警：worker-02（1% → 12%）出一条 warning 用量突增", async () => {
  const json = await getAlerts();
  const s = spikes(json);
  assert.equal(s.length, 1, JSON.stringify(json.alerts));
  assert.equal(s[0].level, "warning");
  assert.equal(s[0].kind, "用量突增");
  assert.equal(s[0].agent, "worker-02");
  assert.ok(s[0].title.includes("11"), s[0].title);
  assert.ok(s[0].title.includes("1% → 12%"), s[0].title);
  assert.ok(s[0].detail.includes("1%"), s[0].detail);
  assert.ok(s[0].detail.includes("12%"), s[0].detail);
  assert.equal(typeof s[0].at, "string");
});

test("计数一致：只有这一条 warning，没有 critical", async () => {
  const json = await getAlerts();
  assert.equal(json.count, 1, JSON.stringify(json.alerts));
  assert.equal(json.warning, 1);
  assert.equal(json.critical, 0);
  assert.equal(json.alert_at_pct, 80);
});

test("上涨 6 点不报警：worker-01（4% → 10%）没有用量突增", async () => {
  const json = await getAlerts();
  assert.ok(!json.alerts.some((a) => a.kind === "用量突增" && a.agent === "worker-01"),
    JSON.stringify(json.alerts));
});

test("边界恰好 10 点不报警：上涨超 10 点才是突增", async () => {
  writeUsage([
    hist("worker-01", 4, 120), hist("worker-01", 10, 60),
    hist("worker-02", 2, 120), hist("worker-02", 12, 60),
  ]);
  const json = await getAlerts();
  assert.equal(spikes(json).length, 0, JSON.stringify(json.alerts));
});

test("下降不报警：worker-02（20% → 5%）没有用量突增", async () => {
  writeUsage([
    hist("worker-01", 4, 120), hist("worker-01", 10, 60),
    hist("worker-02", 20, 120), hist("worker-02", 5, 60),
  ]);
  const json = await getAlerts();
  assert.equal(spikes(json).length, 0, JSON.stringify(json.alerts));
});

test("单个记录点不报警：只有一个 history 点的成员不触发", async () => {
  writeUsage([hist("worker-02", 12, 60)]);
  const json = await getAlerts();
  assert.equal(spikes(json).length, 0, JSON.stringify(json.alerts));
});

test("多成员各报一条：worker-01（0% → 15%）与 worker-02（1% → 12%）各一条", async () => {
  writeUsage([
    hist("worker-01", 0, 120), hist("worker-01", 15, 60),
    hist("worker-02", 1, 120), hist("worker-02", 12, 60),
  ]);
  const json = await getAlerts();
  const s = spikes(json);
  assert.equal(s.length, 2, JSON.stringify(json.alerts));
  assert.deepEqual(s.map((a) => a.agent).sort(), ["worker-01", "worker-02"]);
  assert.ok(s.every((a) => a.level === "warning" && a.kind === "用量突增"));
  const w1 = s.find((a) => a.agent === "worker-01");
  assert.ok(w1.title.includes("15"), w1.title);
  assert.ok(w1.title.includes("0% → 15%"), w1.title);
});

test("消失后历史记 clearedAt：突增解除后两条记录都标清除", async () => {
  // 上一轮仍在报的指纹先清掉：先算一次无突增的告警
  writeUsage([
    hist("worker-01", 9, 120), hist("worker-01", 10, 60),
    hist("worker-02", 11, 120), hist("worker-02", 12, 60),
  ]);
  await getAlerts();
  const h = await req("GET", "/api/alerts/history");
  assert.equal(h.status, 200);
  const recs = h.json.history.filter((r) => r.kind === "用量突增");
  assert.equal(recs.length, 2, JSON.stringify(h.json.history));
  assert.ok(recs.every((r) => typeof r.clearedAt === "string"), JSON.stringify(recs));
  assert.ok(recs.every((r) => r.level === "warning"));
  assert.deepEqual(recs.map((r) => r.fingerprint).sort(),
    ["warning:用量突增:worker-01", "warning:用量突增:worker-02"]);
});

test("critical 不受影响：成员静默仍报 critical，且与突增共存", async () => {
  writeUsage([
    hist("worker-01", 0, 120), hist("worker-01", 15, 60),
    hist("worker-02", 1, 120), hist("worker-02", 12, 60),
  ]);
  writeData(OLD); // worker-01 超 40 分钟没动静
  const json = await getAlerts();
  assert.ok(json.alerts.some((a) => a.level === "critical" && a.kind === "member-silent"
    && a.agent === "worker-01"), JSON.stringify(json.alerts));
  assert.equal(spikes(json).length, 2, JSON.stringify(json.alerts));
  assert.equal(json.critical, 1, JSON.stringify(json.alerts));
  assert.equal(json.warning, 2, JSON.stringify(json.alerts));
  writeData(NOW); // 恢复，避免影响后续用例
});

test("history 缺失不报错：usage.json 没有 history 时 /api/alerts 正常", async () => {
  fs.writeFileSync(path.join(tmp, "usage.json"), JSON.stringify({
    alert_at_pct: 80,
    members: [{ name: "worker-01", week_pct: 10 }],
  }));
  const json = await getAlerts();
  assert.equal(spikes(json).length, 0, JSON.stringify(json.alerts));
});

test("脏记录跳过不报错：week_pct 非数字与空记录被忽略", async () => {
  writeUsage([
    { member: "worker-02", week_pct: "12", recorded_at: mins(60) },
    null,
    { member: "worker-02" },
    hist("worker-01", 4, 120), hist("worker-01", 10, 60),
  ]);
  const json = await getAlerts();
  assert.equal(spikes(json).length, 0, JSON.stringify(json.alerts));
});
