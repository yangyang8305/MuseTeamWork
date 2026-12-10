// test_console_usage_forecast_824.mjs — 任务 #824：用量预测服务端测试。
//
// 新增 GET /api/usage/forecast：对 usage.json 里每位成员，取 history 中
// 同一成员最近 24 小时内两点算增速（week_pct 涨点/小时），从当前 week_pct
// 线性推算到该成员重置时间（members[].reset）时的 week_pct，并判断重置前
// 是否触 80%/95% 线。阈值取 usage.json 的 alert_at_pct（缺省 80）与
// pause_at_pct（缺省 95）。
//
// 做法：单测直接 import 服务端导出的 computeUsageForecast(usage, nowMs)
// 断言；另有一项端到端测试起真实服务发真实 HTTP 请求断言
// GET /api/usage/forecast。被测服务端文件可指定：
//   SERVER_FILE=./server.mjs node --test tests/test_console_usage_forecast_824.mjs
// 缺省为 tests/ 上一级的 server-v102.mjs。同一套测试跑 v101 基线时，
// computeUsageForecast 未导出、/api/usage/forecast 不存在，至少 3 项失败。
// 服务端 import 同目录的 server-usage-nudge-writeback.mjs（与 server.mjs
// 同目录放一份即可，沿 #788 同款做法），测试每次拷服务端时一并拷它。
// 用法：node --test tests/test_console_usage_forecast_824.mjs
// 全过 exit 0。不碰任何令牌，不联网，不动现网文件。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argServer = process.argv.slice(2).find((a) => a.endsWith(".mjs") && fs.existsSync(a));
const SERVER_SRC = path.resolve(process.env.SERVER_FILE || argServer || path.join(HERE, "..", "server-v102.mjs"));
const NUDGE_MJS = path.join(HERE, "..", "server-usage-nudge-writeback.mjs");
const H = 3600 * 1000;
const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);

const tmpDirs = [];
let counter = 0;

function pt(member, week_pct, msAgo) {
  return { member, week_pct, recorded_at: iso(NOW - msAgo), asof: iso(NOW - msAgo) };
}
function usageDoc(members, history) {
  return { alert_at_pct: 80, pause_at_pct: 95, members, history };
}

// 每项单测把被测服务端拷进一个全新临时目录，写桩 usage.json 与中转
// 数据文件（GHOSTBUS_DATA 指向桩数据），再动态 import；usage.json 落在
// 服务端同目录（USAGE_FILE 口径），不碰真实控制台数据。
async function loadServer({ members, history }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-forecast-824-"));
  tmpDirs.push(dir);
  counter += 1;
  const serverFile = path.join(dir, `server-${counter}.mjs`);
  fs.copyFileSync(SERVER_SRC, serverFile);
  fs.copyFileSync(NUDGE_MJS, path.join(dir, "server-usage-nudge-writeback.mjs"));
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents: [{ name: "worker-02" }, { name: "worker-01" }], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  fs.writeFileSync(path.join(dir, "usage.json"), JSON.stringify(usageDoc(members, history)));
  process.env.GHOSTBUS_DATA = dataFile;
  const srv = await import(pathToFileURL(serverFile).href);
  return { srv, dir };
}

function getForecast(srv, usage, nowMs) {
  assert.equal(typeof srv.computeUsageForecast, "function", "服务端未导出 computeUsageForecast");
  return srv.computeUsageForecast(usage, nowMs);
}
function one(result, name) {
  const m = result.members.find((x) => x.member === name);
  assert.ok(m, `forecast 缺少成员 ${name}：` + JSON.stringify(result));
  return m;
}

test("1. 增速为正推算正确：16 小时涨 16 点，重置时 66% + 24 点 = 90%，触 80% 不触 95%", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 66, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 66, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.current, 66);
  assert.equal(f.ratePerHour, 1);
  assert.equal(f.forecast, 90);
  assert.equal(f.reset, iso(NOW + 24 * H));
  assert.equal(f.willHit80, true);
  assert.equal(f.willHit95, false);
});

test("2. 增速为零不误报：持平 60%，预测值取当前值 60%，不触线", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 60, 20 * H), pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 60, 20 * H), pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "no-growth");
  assert.equal(f.ratePerHour, 0);
  assert.equal(f.forecast, 60);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("3. 增速为负不误报：70% 跌到 60%，预测值取当前值 60%，不触线", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 70, 20 * H), pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 70, 20 * H), pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "no-growth");
  assert.equal(f.ratePerHour, -0.62);
  assert.equal(f.forecast, 60);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("4. 重置时间已过不预测：即使增速为正，forecast 为 null，不触线", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 66, reset: iso(NOW - H) }],
    history: [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 66, reset: iso(NOW - H) }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "reset-passed");
  assert.equal(f.forecast, null);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("5. 历史不足两点不预测：窗口内只有一点，forecast 为 null", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    history: [pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "insufficient-history");
  assert.equal(f.ratePerHour, null);
  assert.equal(f.forecast, null);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("6. 80%/95% 线判断正确：增速 2 点/小时，重置时 70% + 30 点封顶 100%，两线都触", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 70, reset: iso(NOW + 15 * H) }],
    history: [pt("worker-02", 50, 10 * H), pt("worker-02", 70, 0)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 70, reset: iso(NOW + 15 * H) }],
    [pt("worker-02", 50, 10 * H), pt("worker-02", 70, 0)]), NOW), "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.ratePerHour, 2);
  assert.equal(f.forecast, 100);
  assert.equal(f.willHit80, true);
  assert.equal(f.willHit95, true);
});

test("7. 24 小时窗口外旧点不参与：30 小时前 10% 不计，只用 10 小时内 50%→60% 算增速 1 点/小时", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 10 * H) }],
    history: [pt("worker-02", 10, 30 * H), pt("worker-02", 50, 10 * H), pt("worker-02", 60, 0)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60, reset: iso(NOW + 10 * H) }],
    [pt("worker-02", 10, 30 * H), pt("worker-02", 50, 10 * H), pt("worker-02", 60, 0)]), NOW), "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.ratePerHour, 1);
  assert.equal(f.forecast, 70);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

test("8. 无重置时间不预测：成员无 reset 字段，forecast 为 null", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-02", week_pct: 60 }],
    history: [pt("worker-02", 50, 20 * H), pt("worker-02", 60, 4 * H)],
  });
  const f = one(getForecast(srv, usageDoc(
    [{ name: "worker-02", week_pct: 60 }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 60, 4 * H)]), NOW), "worker-02");
  assert.equal(f.status, "no-reset");
  assert.equal(f.forecast, null);
  assert.equal(f.willHit80, false);
  assert.equal(f.willHit95, false);
});

// ---- 端到端：起真实服务，发真实 HTTP 请求 ----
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
const httpDir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-forecast-824-http-"));
tmpDirs.push(httpDir);

async function req(method, p) {
  const r = await fetch(BASE + p, { method });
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

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  const dataFile = path.join(httpDir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents: [{ name: "worker-02" }, { name: "worker-01" }], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  fs.writeFileSync(path.join(httpDir, "usage.json"), JSON.stringify(usageDoc(
    [{ name: "worker-02", week_pct: 66, reset: iso(NOW + 24 * H) }],
    [pt("worker-02", 50, 20 * H), pt("worker-02", 66, 4 * H)])));
  fs.writeFileSync(path.join(httpDir, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(httpDir, "console-agent-token.txt"), "fake-console-token");
  const serverFile = path.join(httpDir, "server.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
  fs.copyFileSync(NUDGE_MJS, path.join(httpDir, "server-usage-nudge-writeback.mjs"));
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(httpDir, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(httpDir, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(httpDir, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(async () => {
  if (child) { child.kill("SIGTERM"); await new Promise((r) => setTimeout(r, 500)); }
  bus.close();
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

test("9. 端到端 GET /api/usage/forecast 返回预测：当前 66%、增速 1 点/小时、预测 90%、触 80% 不触 95%", async () => {
  const r = await req("GET", "/api/usage/forecast");
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.warnPct, 80);
  assert.equal(r.json.stopPct, 95);
  const f = one(r.json, "worker-02");
  assert.equal(f.status, "ok");
  assert.equal(f.current, 66);
  assert.equal(f.ratePerHour, 1);
  assert.equal(f.forecast, 90);
  assert.equal(f.willHit80, true);
  assert.equal(f.willHit95, false);
});
