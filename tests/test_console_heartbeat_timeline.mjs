/**
 * test_console_heartbeat_timeline.mjs — #472 成员详情页心跳时间线·服务端验收测试。
 * 对临时目录跑真实 server-heartbeat-timeline.mjs（子进程，真实 HTTP 端口），
 * 中转侧用本地桩 MCP（bus_list_tasks / bus_heartbeat），ghostbus-data.json
 * 用种子数据（worker-01 / worker-02，含任务与消息），heartbeat-log.json
 * 按用例重写（服务端每次请求现读文件，无需重启）。
 * 覆盖：24 小时窗口裁剪、present 判定边界 10 分钟、gap 段合并、gap 分钟数、
 * 缺文件/空文件不报错、旧字段不变、点数与日志一致、他成员采样不混入、
 * 损坏行跳过、交付夹具点数一致、未知成员 404。
 * 用法：node tests/test_console_heartbeat_timeline.mjs（在任务目录下跑，
 * 或任意目录跑，服务端文件与夹具按相对 tests/ 定位）。不联网、不动现网文件。
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.resolve(HERE, "..", "server-heartbeat-timeline.mjs");
const FIXTURE_SRC = path.resolve(HERE, "fixtures", "heartbeat-log.json");
assert.ok(fs.existsSync(SERVER_SRC), `server file missing: ${SERVER_SRC}`);
assert.ok(fs.existsSync(FIXTURE_SRC), `fixture missing: ${FIXTURE_SRC}`);

const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60 * 1000;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ghostbus-heartbeat-timeline-test-"));
const serverFile = path.join(dir, "server-heartbeat-timeline.mjs");
fs.copyFileSync(SERVER_SRC, serverFile);
const logFile = path.join(dir, "heartbeat-log.json");

// 种子数据：worker-01 有 1 个进行中任务、1 个已完成任务、2 条消息。
const seedTasks = [
  { id: 201, title: "进行中任务", assignee: "worker-01", status: "claimed",
    createdAt: iso(NOW - 3600 * 1000), updatedAt: iso(NOW - 1800 * 1000),
    claimedBy: "worker-01", result: "", comments: [] },
  { id: 202, title: "已完成任务", assignee: "worker-01", status: "done",
    createdAt: iso(NOW - 7200 * 1000), updatedAt: iso(NOW - 3600 * 1000),
    claimedBy: "worker-01", result: "done", comments: [] },
];
const seedMessages = [
  { id: 301, from: "worker-01", to: "chovy", createdAt: iso(NOW - 1800 * 1000), body: "你好" },
  { id: 302, from: "chovy", to: "worker-01", createdAt: iso(NOW - 900 * 1000), body: "收到" },
];
const dataFile = path.join(dir, "ghostbus-data.json");
fs.writeFileSync(dataFile, JSON.stringify({
  agents: [
    { name: "worker-01", role: "worker", lastSeenAt: iso(NOW) },
    { name: "worker-02", role: "worker", lastSeenAt: iso(NOW) },
  ],
  tasks: seedTasks, messages: seedMessages, events: [], files: {}, seq: 0,
}, null, 2));
// 桩密钥文件（仅测试用假值，不连真实中转）。
fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");

// 桩 MCP：只应答心跳与任务列表；/api/member 本身不调中转。
const mcp = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let payload = {};
    try { payload = JSON.parse(body || "{}"); } catch {}
    const name = payload?.params?.name;
    let result = {};
    if (name === "bus_list_tasks") result = { tasks: seedTasks };
    else if (name === "bus_heartbeat") result = { ok: true };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id ?? 1,
      result: { content: [{ type: "text", text: JSON.stringify(result) }] } }));
  });
});
await new Promise((r) => mcp.listen(0, "127.0.0.1", r));
const mcpPort = mcp.address().port;

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const port = await freePort();
const child = spawn(process.execPath, [serverFile], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: String(port),
    GHOSTBUS_DATA: dataFile,
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${mcpPort}/mcp`,
    RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
    FLEET_WS_ROOT: dir },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
child.stdout.on("data", (c) => { serverLog += c; });
child.stderr.on("data", (c) => { serverLog += c; });

const base = `http://127.0.0.1:${port}`;
async function getMember(name) {
  const res = await fetch(`${base}/api/member?name=${encodeURIComponent(name)}`);
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
async function waitReady() {
  const deadline = Date.now() + 10000;
  for (;;) {
    try { const r = await getMember("__nobody__"); if (r.status === 404) return; }
    catch {}
    if (Date.now() > deadline) throw new Error(`server did not start in 10s; log: ${serverLog}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
const writeLog = (lines) => fs.writeFileSync(logFile, lines.map((l) =>
  typeof l === "string" ? l : JSON.stringify(l)).join("\n") + (lines.length ? "\n" : ""));
const sample = (atMs, name, lastSeenMs) => ({ at: iso(atMs), name,
  lastSeenAt: lastSeenMs === null ? null : iso(lastSeenMs) });
const stripNew = (md) => {
  // uptime24h/7d 同样读 heartbeat-log.json（#284），有日志与无日志时
  // 本就不同，故比较旧字段时一并排除，另在下面单独断言其值。
  const { heartbeatTimeline, gaps, uptime24h, uptime7d, ...rest } = md;
  return rest;
};

let n = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("24 小时窗口裁剪：窗口外采样不进时间线", async () => {
  writeLog([
    sample(NOW - 25 * 3600 * 1000, "worker-01", NOW - 25 * 3600 * 1000),
    sample(NOW - 23 * 3600 * 1000 - 59 * MIN, "worker-01", NOW - 23 * 3600 * 1000 - 59 * MIN),
    sample(NOW - 30 * MIN, "worker-01", NOW - 30 * MIN),
  ]);
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.equal(r.json.heartbeatTimeline.length, 2);
  assert.equal(r.json.heartbeatTimeline[0].at, iso(NOW - 23 * 3600 * 1000 - 59 * MIN));
  assert.equal(r.json.heartbeatTimeline[1].at, iso(NOW - 30 * MIN));
});

test("present 判定边界 10 分钟：恰 10 分钟在岗，超 1 秒缺席，缺失缺席", async () => {
  const t = NOW - 60 * MIN;
  writeLog([
    sample(t, "worker-01", t - 10 * MIN),          // 恰 10 分钟 -> present
    sample(t + 4 * MIN, "worker-01", t + 4 * MIN - 10 * MIN - 1000), // 超 1 秒 -> false
    sample(t + 8 * MIN, "worker-01", null),        // lastSeenAt 缺失 -> false
    sample(t + 12 * MIN, "worker-01", t + 12 * MIN - 9 * MIN - 59 * 1000), // 9分59秒 -> true
  ]);
  const r = await getMember("worker-01");
  assert.deepEqual(r.json.heartbeatTimeline.map((p) => p.present), [true, false, false, true]);
});

test("gap 段合并：连续缺席合成一段，在岗点断开", async () => {
  const t = NOW - 60 * MIN;
  const pts = [true, false, false, true, false].map((present, i) =>
    sample(t + i * 4 * MIN, "worker-01", present ? t + i * 4 * MIN : t + i * 4 * MIN - 30 * MIN));
  writeLog(pts);
  const r = await getMember("worker-01");
  assert.equal(r.json.gaps.length, 2);
  assert.deepEqual(r.json.gaps[0], { start: iso(t + 4 * MIN), end: iso(t + 8 * MIN), minutes: 4 });
  assert.deepEqual(r.json.gaps[1], { start: iso(t + 16 * MIN), end: iso(t + 16 * MIN), minutes: 0 });
});

test("gap 分钟数：3 个连续缺席点（4 分钟间隔）为 8 分钟", async () => {
  const t = NOW - 60 * MIN;
  writeLog([0, 1, 2].map((i) => sample(t + i * 4 * MIN, "worker-01", t + i * 4 * MIN - 30 * MIN)));
  const r = await getMember("worker-01");
  assert.equal(r.json.gaps.length, 1);
  assert.equal(r.json.gaps[0].minutes, 8);
  assert.equal(r.json.gaps[0].start, iso(t));
  assert.equal(r.json.gaps[0].end, iso(t + 8 * MIN));
});

test("缺文件不报错：返回空数组", async () => {
  try { fs.unlinkSync(logFile); } catch {}
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.heartbeatTimeline, []);
  assert.deepEqual(r.json.gaps, []);
});

test("空文件不报错：返回空数组", async () => {
  writeLog([]);
  const r = await getMember("worker-01");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.heartbeatTimeline, []);
  assert.deepEqual(r.json.gaps, []);
});

test("旧字段不变：除新增两字段外响应与空日志时完全相同，uptime 与种子一致", async () => {
  const t = NOW - 60 * MIN;
  writeLog([true, false, true].map((present, i) =>
    sample(t + i * 4 * MIN, "worker-01", present ? t + i * 4 * MIN : t + i * 4 * MIN - 30 * MIN)));
  const withLog = await getMember("worker-01");
  assert.equal(withLog.status, 200);
  writeLog([]);
  const withoutLog = await getMember("worker-01");
  assert.equal(withoutLog.status, 200);
  assert.deepEqual(stripNew(withLog.json), stripNew(withoutLog.json));
  // 旧字段值与种子一致：uptime24h = 2/3（3 点中 2 点在岗），任务/消息/用量/浏览器齐全。
  assert.equal(withLog.json.uptime24h, 2 / 3);
  assert.equal(withLog.json.uptime7d, 2 / 3);
  assert.equal(withLog.json.tasks.active.length, 1);
  assert.equal(withLog.json.tasks.active[0].id, 201);
  assert.equal(withLog.json.tasks.done.length, 1);
  assert.equal(withLog.json.tasks.done[0].id, 202);
  assert.equal(withLog.json.messages.length, 2);
  assert.equal(withLog.json.usage.week_pct, null);
  assert.deepEqual(withLog.json.usage.history, []);
  assert.equal(withLog.json.browser.pilot, false);
  assert.equal(withLog.json.browser.note, "未试点");
  assert.equal(withLog.json.member.name, "worker-01");
  assert.equal(withLog.json.member.present, true);
});

test("点数与日志一致：窗口内点数等于日志行数，他成员行不计入", async () => {
  const t = NOW - 120 * MIN;
  const lines = [];
  for (let i = 0; i < 5; i++) lines.push(sample(t + i * 4 * MIN, "worker-01", t + i * 4 * MIN));
  for (let i = 0; i < 3; i++) lines.push(sample(t + i * 4 * MIN, "worker-02", t + i * 4 * MIN));
  lines.push(sample(NOW - 25 * 3600 * 1000, "worker-01", NOW - 25 * 3600 * 1000)); // 窗口外
  writeLog(lines);
  const r = await getMember("worker-01");
  assert.equal(r.json.heartbeatTimeline.length, 5);
  assert.deepEqual(r.json.heartbeatTimeline.map((p) => p.at),
    [0, 1, 2, 3, 4].map((i) => iso(t + i * 4 * MIN)));
  assert.ok(r.json.heartbeatTimeline.every((p) => p.present));
  assert.deepEqual(r.json.gaps, []);
});

test("他成员采样不混入：只有 worker-02 的采样时 worker-01 时间线为空", async () => {
  writeLog([sample(NOW - 10 * MIN, "worker-02", NOW - 10 * MIN)]);
  const r = await getMember("worker-01");
  assert.deepEqual(r.json.heartbeatTimeline, []);
  assert.deepEqual(r.json.gaps, []);
  assert.equal(r.json.uptime24h, null);
});

test("损坏行跳过：垃圾行与缺 at 的行不计入", async () => {
  const t = NOW - 60 * MIN;
  writeLog([
    "this is not json",
    JSON.stringify({ name: "worker-01", lastSeenAt: iso(t) }), // 缺 at
    sample(t, "worker-01", t),
    "{bad json",
    sample(t + 4 * MIN, "worker-01", t + 4 * MIN),
  ]);
  const r = await getMember("worker-01");
  assert.equal(r.json.heartbeatTimeline.length, 2);
  assert.deepEqual(r.json.heartbeatTimeline.map((p) => p.at), [iso(t), iso(t + 4 * MIN)]);
});

test("交付夹具点数一致：时间线点数与夹具内窗口内采样数一致", async () => {
  const fixtureText = fs.readFileSync(FIXTURE_SRC, "utf8");
  // 夹具是固定快照：加载时把各时间戳整体重基线到以现在结束（相对间隔
  // 不变，行数不变），避免快照随时间流逝滑出 24 小时窗口；断言与阈值不动。
  const parsed = fixtureText.split("\n").filter((l) => l.trim())
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((s) => s && Number.isFinite(Date.parse(s.at || "")));
  const latest = parsed.length ? Math.max(...parsed.map((s) => Date.parse(s.at))) : 0;
  const shift = latest ? Date.now() - latest : 0;
  const rebased = parsed.map((s) => {
    const row = { ...s, at: iso(Date.parse(s.at) + shift) };
    if (typeof s.lastSeenAt === "string") {
      row.lastSeenAt = iso(Date.parse(s.lastSeenAt) + shift);
    }
    return row;
  });
  fs.writeFileSync(logFile, rebased.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const rows = rebased
    .filter((s) => s && s.name === "worker-01" && Date.parse(s.at || 0) >= Date.now() - 24 * 3600 * 1000);
  const r = await getMember("worker-01");
  assert.equal(r.json.heartbeatTimeline.length, rows.length);
  assert.ok(rows.length > 100, `fixture should have many in-window rows, got ${rows.length}`);
  // gap 段与按同一口径重算的结果一致。
  const present = rows.map((s) => Date.parse(s.at) - Date.parse(s.lastSeenAt) <= 10 * MIN);
  const expectedGaps = [];
  let cur = null;
  present.forEach((p, i) => {
    if (!p) { if (!cur) cur = { start: rows[i].at, end: rows[i].at }; else cur.end = rows[i].at; }
    else if (cur) { expectedGaps.push(cur); cur = null; }
  });
  if (cur) expectedGaps.push(cur);
  assert.equal(r.json.gaps.length, expectedGaps.length);
  r.json.gaps.forEach((g, i) => {
    assert.equal(g.start, expectedGaps[i].start);
    assert.equal(g.end, expectedGaps[i].end);
    assert.equal(g.minutes, Math.round((Date.parse(g.end) - Date.parse(g.start)) / 60000));
  });
});

test("未知成员 404", async () => {
  const r = await getMember("ghost");
  assert.equal(r.status, 404);
});

await waitReady();
let failed = 0;
for (const [name, fn] of tests) {
  n++;
  try { await fn(); console.log(`ok ${n} - ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${n} - ${name}: ${e.message}`); }
}
child.kill();
mcp.close();
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
