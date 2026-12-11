// test_server_claim_silence_nudge.mjs — 领取静默催报测试（任务 #757）。
// 用假中转（fake bus MCP）加临时目录跑真实 server.mjs：起一个临时端口的
// 真实服务，发真实 HTTP 请求断言；bus_send 可按需模拟失败。覆盖：静默满
// 15 分钟触发一次（正文含任务号与静默时长、审计 task.nudge 含
// claim-silence、催报标记持久化）、未满 15 分钟不触发、14/16 分钟边界、
// 同一任务不催第二次、成员回复/写文件后不再催、已完成/已取消任务不催、
// 总管（chovy 与 role coordinator）领取的任务不催、bus_send 失败下轮
// 再试、4 分钟定时器节拍自动触发；同套测试跑 v87 基线能检出缺失
// （基线无 /api/claim-silence-nudge/run 路由，静默也不发催报）。
// 运行：node --test tests/test_server_claim_silence_nudge.mjs
// （与 server.mjs 放同一任务目录即可；不碰任何令牌，不联网，
// 不动现网文件）。
// v99 写接口鉴权适配（2026-12-10 10:49 轮）：服务端默认
// CONSOLE_WRITE_AUTH=on，写接口无正确 X-Console-Token 一律 401；
// 测试令牌运行时随机生成，摘要只写进临时目录（600），绝不进仓库。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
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
const NOW = new Date().toISOString();
const MIN = 60 * 1000;
const isoAgo = (ms) => new Date(Date.now() - ms).toISOString();

// v99 写接口鉴权测试令牌：运行时随机生成，只存内存；摘要写临时目录。
const WRITE_TOKEN = crypto.randomBytes(32).toString("base64url");
function writeTokenDigest(dir) {
  const p = path.join(dir, "console-write-token.sha256");
  fs.writeFileSync(p, crypto.createHash("sha256").update(WRITE_TOKEN, "utf8").digest("hex") + "\n");
  fs.chmodSync(p, 0o600);
  return p;
}

function makeData(tasks, events, extraAgents) {
  return {
    seq: 5,
    agents: [
      { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
      ...(extraAgents || []),
    ],
    tasks: tasks || [], messages: [], events: events || [], files: {},
  };
}
function claimedTask(id, holder, claimedAgoMs, status) {
  return { id, title: `测试任务 ${id}`, assignee: holder, claimedBy: holder,
    status: status || "claimed", createdAt: isoAgo(claimedAgoMs + 5 * MIN),
    updatedAt: isoAgo(claimedAgoMs) };
}
function claimEvent(id, holder, claimedAgoMs, seq) {
  return { seq: seq || 1, at: isoAgo(claimedAgoMs), actor: holder,
    type: "task.claim", summary: `task #${id} claimed by ${holder}` };
}

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_send 在 failSend
// 为真时返回 isError，模拟中转发送失败。
const busCalls = [];
let failSend = false;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    res.writeHead(200, { "Content-Type": "application/json" });
    if (name === "bus_send" && failSend) {
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
        result: { isError: true, content: [{ text: "send failed" }] } }));
      return;
    }
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true, id: 9000 + busCalls.length }) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-claim-silence-nudge-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData(tasks, events, extraAgents) {
  fs.writeFileSync(dataFile, JSON.stringify(makeData(tasks, events, extraAgents)));
}
function clearNudgeState() {
  fs.rmSync(path.join(tmp, "claim-silence-nudge.json"), { force: true });
}
function readNudgeState() {
  try { return JSON.parse(fs.readFileSync(path.join(tmp, "claim-silence-nudge.json"), "utf8")); }
  catch { return null; }
}
function sendCalls() {
  return busCalls.filter((c) => c.name === "bus_send");
}
async function audit() {
  const r = await fetch(BASE + "/api/audit?limit=100");
  return (await r.json()).audit;
}
function nudgeAudits(list) {
  return list.filter((a) => a.action === "task.nudge");
}

async function runNudge(base) {
  const r = await fetch((base || BASE) + "/api/claim-silence-nudge/run", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Console-Token": WRITE_TOKEN },
    body: "{}",
  });
  return { status: r.status, json: await r.json() };
}
async function waitReady(base) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch((base || BASE) + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog);
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  writeData([], []);
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const digestFile = writeTokenDigest(tmp);
  const serverFile = path.join(tmp, "server.mjs");
  fs.copyFileSync(path.join(HERE, "..", "console", "server.mjs"), serverFile);
  // server.mjs 顶层 import 同目录的 server-usage-nudge-writeback.mjs
  //（#690 模块，现网控制台目录已有；测试夹具见任务目录同名文件）。
  fs.copyFileSync(path.join(HERE, "..", "server-usage-nudge-writeback.mjs"),
    path.join(tmp, "server-usage-nudge-writeback.mjs"));
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env, CONSOLE_RATE_LIMIT_MAX: "1000", // #904 限速适配：本套测催报不测限速，写请求多次同址
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      CONSOLE_WRITE_TOKEN_FILE: digestFile },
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

test("触发：领取 20 分钟无动作——发一次 bus_send，正文含任务号与静默时长", async () => {
  writeData([claimedTask(701, "worker-01", 20 * MIN)],
    [claimEvent(701, "worker-01", 20 * MIN)]);
  clearNudgeState();
  const beforeAudit = nudgeAudits(await audit()).length;
  const before = sendCalls().length;
  const r = await runNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before + 1, JSON.stringify(busCalls));
  const call = sendCalls().at(-1);
  assert.equal(call.args.agent, "console");
  assert.equal(call.args.to, "worker-01");
  assert.match(call.args.body, /任务 #701/);
  assert.match(call.args.body, /20 分钟/);
  assert.equal(r.json.results.find((x) => x.taskId === 701)?.silentMinutes, 20);
  // 催报标记已持久化。
  const state = readNudgeState();
  assert.ok(state && state.nudgedAt["701"], JSON.stringify(state));
  assert.ok(Date.now() - Date.parse(state.nudgedAt["701"]) < 60 * 1000);
  // 审计记一条 task.nudge，含触发原因 claim-silence。
  const hits = nudgeAudits(await audit())
    .filter((a) => a.target === "task:701");
  assert.equal(hits.length, beforeAudit + 1, JSON.stringify(await audit()));
  assert.equal(hits[0].actor, "系统");
  assert.match(hits[0].detail, /claim-silence/);
  assert.match(hits[0].detail, /20 分钟/);
});

test("不触发：领取 10 分钟未满 15 分钟——不发催报", async () => {
  writeData([claimedTask(702, "worker-01", 10 * MIN)],
    [claimEvent(702, "worker-01", 10 * MIN)]);
  clearNudgeState();
  const before = sendCalls().length;
  const r = await runNudge();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before, "未满 15 分钟不得发 bus_send");
  assert.ok(r.json.results.some((x) => x.taskId === 702 && x.skipped === "not-yet"),
    JSON.stringify(r.json));
});

test("边界：领取 14 分钟不触发，16 分钟触发", async () => {
  writeData([claimedTask(703, "worker-01", 14 * MIN)],
    [claimEvent(703, "worker-01", 14 * MIN)]);
  clearNudgeState();
  const before = sendCalls().length;
  let r = await runNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before);
  writeData([claimedTask(703, "worker-01", 16 * MIN)],
    [claimEvent(703, "worker-01", 16 * MIN)]);
  r = await runNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before + 1);
  assert.match(sendCalls().at(-1).args.body, /任务 #703/);
});

test("只催一次：同一任务跑两次，第二次不再发", async () => {
  writeData([claimedTask(704, "worker-01", 20 * MIN)],
    [claimEvent(704, "worker-01", 20 * MIN)]);
  clearNudgeState();
  const before = sendCalls().length;
  let r = await runNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before + 1);
  // 立刻再跑一次：已催过，不重复。
  r = await runNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before + 1, "同一任务不得催第二次");
  assert.ok(r.json.results.some((x) => x.taskId === 704 && x.skipped === "already-nudged"),
    JSON.stringify(r.json));
  // 审计兜底：删掉状态文件、只留审计记录，仍不得重复催。
  fs.rmSync(path.join(tmp, "claim-silence-nudge.json"), { force: true });
  r = await runNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before + 1, "审计有 task.nudge 也不得重复催");
});

test("成员有动作后不再催：领取后回消息 / 写文件都算动作", async () => {
  writeData(
    [claimedTask(705, "worker-01", 20 * MIN), claimedTask(706, "worker-02", 20 * MIN)],
    [claimEvent(705, "worker-01", 20 * MIN, 1),
      claimEvent(706, "worker-02", 20 * MIN, 2),
      { seq: 3, at: isoAgo(5 * MIN), actor: "worker-01",
        type: "message.send", summary: "worker-01 回了进度" },
      { seq: 4, at: isoAgo(2 * MIN), actor: "worker-02",
        type: "file.put", summary: "worker-02 写了文件" }]);
  clearNudgeState();
  const before = sendCalls().length;
  const r = await runNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before, "领取后有动作不得催报");
  assert.ok(r.json.results.some((x) => x.taskId === 705 && x.skipped === "active" && x.via === "message.send"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.taskId === 706 && x.skipped === "active" && x.via === "file.put"),
    JSON.stringify(r.json));
});

test("已完成 / 已取消任务不催", async () => {
  writeData(
    [claimedTask(707, "worker-01", 20 * MIN, "done"),
      claimedTask(708, "worker-01", 20 * MIN, "cancelled")],
    [claimEvent(707, "worker-01", 20 * MIN, 1),
      claimEvent(708, "worker-01", 20 * MIN, 2)]);
  clearNudgeState();
  const before = sendCalls().length;
  const r = await runNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before, "done/cancelled 任务不得催报");
  assert.ok(!r.json.results.some((x) => x.taskId === 707 || x.taskId === 708),
    JSON.stringify(r.json));
});

test("总管任务不催：chovy 领取与 role coordinator 成员领取都跳过", async () => {
  writeData(
    [claimedTask(709, "chovy", 20 * MIN),
      claimedTask(710, "worker-03", 20 * MIN)],
    [claimEvent(709, "chovy", 20 * MIN, 1),
      claimEvent(710, "worker-03", 20 * MIN, 2)],
    [{ name: "worker-03", role: "coordinator",
      joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW }]);
  clearNudgeState();
  const before = sendCalls().length;
  const r = await runNudge();
  assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before, "总管领取的任务不得催报");
  assert.ok(r.json.results.some((x) => x.taskId === 709 && x.skipped === "coordinator"),
    JSON.stringify(r.json));
  assert.ok(r.json.results.some((x) => x.taskId === 710 && x.skipped === "coordinator"),
    JSON.stringify(r.json));
});

test("失败重试：bus_send 失败不记标记、不记审计，下轮成功可催", async () => {
  writeData([claimedTask(711, "worker-01", 20 * MIN)],
    [claimEvent(711, "worker-01", 20 * MIN)]);
  clearNudgeState();
  const beforeAudit = nudgeAudits(await audit()).length;
  const before = sendCalls().length;
  failSend = true;
  try {
    const r = await runNudge();
    assert.equal(r.json.nudged, 0, JSON.stringify(r.json));
    assert.ok(r.json.results.some((x) => x.taskId === 711 && x.skipped === "send-failed"),
      JSON.stringify(r.json));
  } finally {
    failSend = false;
  }
  assert.equal(sendCalls().length, before + 1, "失败调用仍记一次 bus_send 尝试");
  assert.equal(nudgeAudits(await audit()).length, beforeAudit, "失败不得记成功审计");
  assert.equal(readNudgeState(), null, "失败不得记催报标记");
  const r = await runNudge();
  assert.equal(r.json.nudged, 1, JSON.stringify(r.json));
  assert.equal(sendCalls().length, before + 2);
  assert.equal(nudgeAudits(await audit()).length, beforeAudit + 1);
});

test("定时器：4 分钟节拍（环境变量加速）自动触发，无需手动跑", async () => {
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), "task-claim-silence-nudge-tick-"));
  const port2 = 21000 + Math.floor(Math.random() * 9999);
  const base2 = `http://127.0.0.1:${port2}`;
  const dataFile2 = path.join(tmp2, "ghostbus-data.json");
  fs.writeFileSync(dataFile2, JSON.stringify(makeData(
    [claimedTask(712, "worker-01", 20 * MIN)],
    [claimEvent(712, "worker-01", 20 * MIN)])));
  fs.writeFileSync(path.join(tmp2, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp2, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp2, "ws"));
  const digestFile2 = writeTokenDigest(tmp2);
  const serverFile2 = path.join(tmp2, "server.mjs");
  fs.copyFileSync(path.join(HERE, "..", "console", "server.mjs"), serverFile2);
  fs.copyFileSync(path.join(HERE, "..", "server-usage-nudge-writeback.mjs"),
    path.join(tmp2, "server-usage-nudge-writeback.mjs"));
  const child2 = spawn(process.execPath, [serverFile2], {
    env: { ...process.env, CONSOLE_RATE_LIMIT_MAX: "1000", // #904 限速适配：本套测催报不测限速，写请求多次同址
      GHOSTBUS_DATA: dataFile2,
      FLEET_CONSOLE_PORT: String(port2),
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_WS_ROOT: path.join(tmp2, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp2, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp2, "console-agent-token.txt"),
      CONSOLE_WRITE_TOKEN_FILE: digestFile2,
      AUTO_REASSIGN_INTERVAL_MS: "800" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log2 = "";
  child2.stdout.on("data", (c) => { log2 += c; });
  child2.stderr.on("data", (c) => { log2 += c; });
  try {
    await waitReady(base2);
    const before = sendCalls().length;
    // 只等节拍，不调 /run：3 秒内至少一次节拍应自动发催报。
    for (let i = 0; i < 30; i++) {
      if (sendCalls().length > before) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(sendCalls().length > before,
      "定时器节拍应自动发催报；log: " + log2);
    assert.ok(sendCalls().slice(before).some((c) => c.args.to === "worker-01"
      && /任务 #712/.test(c.args.body)));
  } finally {
    child2.kill("SIGTERM");
    fs.rmSync(tmp2, { recursive: true, force: true });
  }
});

test("基线检出：同套检查跑 v87 基线——无催报路由，静默也不发催报", async () => {
  const b64Path = path.join(HERE, "..", "server-v87.mjs.b64");
  if (!fs.existsSync(b64Path)) { test.skip("基线文件不在身边"); return; }
  const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), "task-claim-silence-nudge-base-"));
  const port3 = 21000 + Math.floor(Math.random() * 9999);
  const base3 = `http://127.0.0.1:${port3}`;
  const dataFile3 = path.join(tmp3, "ghostbus-data.json");
  fs.writeFileSync(dataFile3, JSON.stringify(makeData(
    [claimedTask(713, "worker-01", 20 * MIN)],
    [claimEvent(713, "worker-01", 20 * MIN)])));
  fs.writeFileSync(path.join(tmp3, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp3, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp3, "ws"));
  const serverFile3 = path.join(tmp3, "server-v87.mjs");
  const b64 = fs.readFileSync(b64Path, "utf8");
  fs.writeFileSync(serverFile3, Buffer.from(b64, "base64").toString("utf8"));
  fs.copyFileSync(path.join(HERE, "..", "server-usage-nudge-writeback.mjs"),
    path.join(tmp3, "server-usage-nudge-writeback.mjs"));
  const child3 = spawn(process.execPath, [serverFile3], {
    env: { ...process.env, CONSOLE_RATE_LIMIT_MAX: "1000", // #904 限速适配：本套测催报不测限速，写请求多次同址
      GHOSTBUS_DATA: dataFile3,
      FLEET_CONSOLE_PORT: String(port3),
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_WS_ROOT: path.join(tmp3, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp3, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp3, "console-agent-token.txt") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log3 = "";
  child3.stdout.on("data", (c) => { log3 += c; });
  child3.stderr.on("data", (c) => { log3 += c; });
  try {
    await waitReady(base3);
    const before = sendCalls().length;
    const r = await runNudge(base3);
    assert.equal(r.status, 404, "基线无 /api/claim-silence-nudge/run 路由，应 404；log: " + log3);
    assert.equal(sendCalls().length, before, "基线静默也不应发催报");
  } finally {
    child3.kill("SIGTERM");
    fs.rmSync(tmp3, { recursive: true, force: true });
  }
});
