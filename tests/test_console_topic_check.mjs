// test_console_topic_check.mjs — 控制台主题查重预检接口（任务 #729）。
// 基线 server-v84.mjs -> 改后 server.mjs（只加 GET /api/topic-check）。
// 覆盖（13 项）：纯函数 5 项（提词、通用词-only、真重复、仓库文件名 token、
// 近 30 天过滤）+ 真实服务 8 项（假中转 MCP + 临时共享区目录跑真实改后服务端，
// 起临时端口发真实 HTTP 请求断言）。
// 运行：node --test tests/test_console_topic_check.mjs
// 默认被测文件为仓库根 server-v85.mjs（总管部署 v85 时按 #722 惯例适配；
// 仓库根 server.mjs 是 12 月 3 日钉住的旧版共享夹具，不可作被测文件）。
// （SERVER_UNDER_TEST 环境变量可指定另一服务端文件，如基线：
// SERVER_UNDER_TEST=../server-v84.mjs node --test tests/test_console_topic_check.mjs
// 换基线跑时纯函数 5 项因导出缺失失败，before() 就绪探针 15 秒内等不到 200
// 而抛错、真实服务 8 项随之失败——负对照成立（测试能检出接口缺失）。
// 注意：不碰真实中转、不联网、不动现网文件；桩中转只认本地回环地址。）
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pickPorts, listenStubsWithRetry } from "./stub_ports.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const T0 = Date.now();
const MIN = 60 * 1000;
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const BASELINE_SHA256 = "fefb06aa8f761b860479fee43837e094536541370005fb00cb618eb20905f72b";
const TITLE_701 = "UI：总览页告警摘要区只留最高等级＋计数，其余折叠";

function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-v85.mjs"),
    path.join(HERE, "server-v85.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server.mjs not found next to tests/");
}
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "server-v84.mjs"),
    path.join(HERE, "server-v84.mjs"),
  ]) {
    if (fs.existsSync(cand)) {
      const sha = createHash("sha256").update(fs.readFileSync(cand)).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 sha256 不符: " + sha);
      return cand;
    }
  }
  return null; // 共享区交付件里不含基线：无基线时第 13 项只做自查，不抛错。
}
function isBaselineServer() {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  return !src.includes("buildTopicCheckLive");
}

/* ---------- 纯函数：导入被测模块（临时目录 + 桩数据文件） ---------- */
const TMP_PURE = fs.mkdtempSync(path.join(os.tmpdir(), "task-729-topic-pure-"));
const PURE_DATA = path.join(TMP_PURE, "ghostbus-data.json");
const PURE_SERVER = path.join(TMP_PURE, "server-under-test.mjs");
const WRITEBACK_STUB = "export function runUsageNudgeWriteback() { return { ok: true, results: []}; }\nexport function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n";
fs.copyFileSync(resolveServerSource(), PURE_SERVER);
fs.writeFileSync(path.join(TMP_PURE, "server-usage-nudge-writeback.mjs"), WRITEBACK_STUB);
fs.writeFileSync(PURE_DATA, JSON.stringify({ agents: [], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
process.env.GHOSTBUS_DATA = PURE_DATA;
const mod = await import(pathToFileURL(PURE_SERVER).href);

const STUB_FILES = [
  "console-overview.html",
  "snapshot-heartbeat-drill.mjs",
  "test_console_alert_summary_collapse.mjs",
  "usage-weekly-report.mjs",
];
function stubTasks() {
  return [
    { id: 701, title: TITLE_701, createdAt: mins(60) },
    { id: 702, title: "控制台用量总览周报", createdAt: mins(120) },
    { id: 703, title: "告警摘要折叠方式调整", createdAt: mins(180) },
    { id: 704, title: "总览页告警摘要折叠", createdAt: mins(40 * 24 * 60) },
    { id: 705, title: "总览页告警摘要折叠重做", status: "cancelled", createdAt: mins(30) },
    { id: 706, title: "看门狗心跳超时告警", createdAt: mins(240) },
  ];
}

// 1. 提词：与 fleet_send.py extract_topic_words 逐字一致（见差分核对）。
test("1 提词：#701 标题提词与 Python 版一致，版本号与停用词跳过", () => {
  assert.equal(typeof mod.extractTopicWords, "function", "被测模块未导出 extractTopicWords（v84 基线缺陷）");
  assert.deepEqual([...mod.extractTopicWords(TITLE_701)].sort(), [
    "alert", "collapse", "count", "overview", "summary", "ui",
    "区只留最高等级", "告警", "总览", "折叠", "摘要", "计数",
  ]);
  const v = mod.extractTopicWords("控制台 v84 冒烟测试");
  assert.ok(v.has("console") && v.has("控制台") && v.has("smoke") && v.has("冒烟"));
  assert.ok(!v.has("v84") && !v.has("test") && !v.has("测试"), "版本号 v84 与测试/停用词须跳过");
  assert.ok(!mod.extractTopicWords(TITLE_701).has("其余"), "停用词“其余”须跳过，只留“折叠”定位主题");
  assert.deepEqual([...mod.extractTopicWords("")], []);
});

// 2. 通用词-only 不构成命中（纯函数）。
test("2 通用词-only 不构成命中：全通用词标题放行，只进 generic_only", () => {
  assert.equal(typeof mod.buildTopicCheck, "function", "被测模块未导出 buildTopicCheck（v84 基线缺陷）");
  // 先过近 30 天过滤（与服务端 buildTopicCheckLive 同一步），再算命中。
  const recent = mod.listRecentTasks(stubTasks());
  const r = mod.buildTopicCheck("控制台用量总览", STUB_FILES, recent);
  assert.equal(r.decision, "allow");
  assert.deepEqual(r.repo_hits, []);
  assert.deepEqual(r.task_hits, []);
  assert.equal(r.repo_total, 0);
  assert.equal(r.task_total, 0);
  assert.equal(r.generic_only.repo_count, 3, "console-overview / test_console_alert_summary_collapse / usage-weekly 只含通用词");
  assert.equal(r.generic_only.task_count, 2, "#701 与 #702 只含通用词");
});

// 3. 真重复仍拦截（纯函数）。
test("3 真重复仍拦截：改述标题共享核心词“折叠”即拦截", () => {
  const recent = mod.listRecentTasks(stubTasks());
  const r = mod.buildTopicCheck("总览页告警折叠方式调整", STUB_FILES, recent);
  assert.equal(r.decision, "block");
  assert.deepEqual(r.task_hits.map((h) => h.id), [701, 703]);
  assert.deepEqual(r.repo_hits.map((h) => h.path), ["test_console_alert_summary_collapse.mjs"]);
  assert.ok(r.task_hits[0].matched.includes("折叠") && r.task_hits[0].matched.includes("collapse"));
});

// 4. 仓库文件名 token（纯函数）。
test("4 仓库命中只比文件名 token：含 collapse 的文件命中，通用词-only 文件不命中", () => {
  const terms = mod.extractTopicWords(TITLE_701);
  assert.deepEqual(
    mod.checkTopicRepo(terms, STUB_FILES).map((c) => c.path),
    ["test_console_alert_summary_collapse.mjs"]);
  assert.deepEqual(
    mod.checkTopicRepo(terms, STUB_FILES)[0].matched,
    ["alert", "collapse", "summary"]);
  assert.deepEqual(
    mod.checkTopicRepoGenericOnly(terms, STUB_FILES).map((c) => c.path),
    ["console-overview.html"]);
  // .b64 后缀不影响 token 切分。
  assert.deepEqual(
    mod.checkTopicRepo(terms, ["test_console_alert_summary_collapse.mjs.b64"]).map((c) => c.path),
    ["test_console_alert_summary_collapse.mjs.b64"]);
});

// 5. 近 30 天过滤（纯函数）。
test("5 近 30 天过滤：30 天外、已取消、非法 createdAt 排除", () => {
  const tasks = [
    { id: 1, title: "折叠", createdAt: mins(10), status: "done" },
    { id: 2, title: "折叠", createdAt: mins(31 * 24 * 60), status: "done" },
    { id: 3, title: "折叠", createdAt: mins(10), status: "cancelled" },
    { id: 4, title: "折叠", createdAt: "not-a-date", status: "done" },
    { id: 5, title: "折叠", createdAt: mins(29 * 24 * 60), status: "queued" },
  ];
  assert.deepEqual(mod.listRecentTasks(tasks).map((t) => t.id), [1, 5]);
});

/* ---------- 真实服务：假中转 + 临时共享区目录 ---------- */
const busCalls = [];
const busTasks = new Map();
let busListFail = false;
function resetBus() {
  busCalls.length = 0; busTasks.clear(); busListFail = false;
}
function seedBusTask(t) {
  busTasks.set(Number(t.id), JSON.parse(JSON.stringify({ ...t, status: t.status || "done", comments: [] })));
}
function mcpResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    const done = (result) => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
    };
    const errReply = (text) => done(
      { content: [{ type: "text", text }], isError: true });
    if (name === "bus_list_tasks") {
      if (busListFail) { errReply("simulated bus_list_tasks failure"); return; }
      done(mcpResult({ tasks: [...busTasks.values()]
        .map((t) => JSON.parse(JSON.stringify(t))) }));
      return;
    }
    if (name === "bus_heartbeat") { done(mcpResult({ ok: true })); return; }
    done(mcpResult({ ok: true }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-729-topic-live-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
const wsRoot = path.join(tmp, "ws");
fs.mkdirSync(wsRoot, { recursive: true });
for (const f of STUB_FILES) fs.writeFileSync(path.join(wsRoot, f), "// stub\n");

async function req(method, p) {
  const r = await fetch(BASE + p, { method });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, text, json };
}
const topicCheck = (title) => req("GET", "/api/topic-check?title=" + encodeURIComponent(title));

before(async () => {
  resetBus();
  for (const t of stubTasks()) seedBusTask(t);
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  fs.copyFileSync(resolveServerSource(), serverFile);
  fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"), WRITEBACK_STUB);
  fs.writeFileSync(dataFile, JSON.stringify({ agents: [], tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  fs.writeFileSync(path.join(tmp, "console.html"), "<html></html>");
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "stub-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-agent-token");
  child = spawn("node", [serverFile], {
    cwd: tmp,
    env: {
      ...process.env,
      FLEET_CONSOLE_PORT: String(PORT),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      GHOSTBUS_DATA: dataFile,
      FLEET_WS_ROOT: wsRoot,
      FLEET_WS_URL: "http://127.0.0.1:9/",
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      AUTO_REASSIGN_INTERVAL_MS: "3600000",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      const r = await topicCheck("hello world");
      if (r.status === 200) break;
    } catch {}
    if (Date.now() > deadline) throw new Error("server did not start in 15s; log:\n" + childLog);
    await new Promise((r) => setTimeout(r, 200));
  }
});
after(async () => {
  if (child) { child.kill("SIGTERM"); await new Promise((r) => setTimeout(r, 300)); }
  await new Promise((resolve) => bus.close(resolve));
});

// 6. #701 同款标题报拦截且命中含 #701 自身。
test("6 #701 同款标题报拦截，任务命中含 #701 自身，30 天外与已取消不进命中", async () => {
  const r = await topicCheck(TITLE_701);
  assert.equal(r.status, 200);
  assert.equal(r.json.decision, "block");
  assert.equal(r.json.title, TITLE_701);
  assert.deepEqual(r.json.task_hits.map((h) => h.id), [701, 703]);
  assert.deepEqual(r.json.repo_hits.map((h) => h.path), ["test_console_alert_summary_collapse.mjs"]);
  assert.equal(r.json.repo_total, 1);
  assert.equal(r.json.task_total, 2);
  const hit701 = r.json.task_hits.find((h) => h.id === 701);
  assert.ok(hit701.matched.includes("折叠") && hit701.matched.includes("collapse"));
  assert.equal(hit701.title, TITLE_701);
  assert.ok(!r.json.task_hits.some((h) => h.id === 704), "40 天前的 #704 不进命中");
  assert.ok(!r.json.task_hits.some((h) => h.id === 705), "已取消的 #705 不进命中");
  assert.deepEqual(
    { repo: r.json.generic_only.repo_count, task: r.json.generic_only.task_count },
    { repo: 1, task: 2 });
  assert.ok(r.json.topic_terms.includes("折叠"));
});

// 7. 新标题报放行。
test("7 新标题报放行：无仓库命中、无任务命中、无通用词候选", async () => {
  const r = await topicCheck("舰队成员头像裁剪圆角");
  assert.equal(r.status, 200);
  assert.equal(r.json.decision, "allow");
  assert.deepEqual(r.json.repo_hits, []);
  assert.deepEqual(r.json.task_hits, []);
  assert.equal(r.json.repo_total, 0);
  assert.equal(r.json.task_total, 0);
  assert.deepEqual(r.json.generic_only, { repo_count: 0, task_count: 0, examples: [] });
});

// 8. 真重复仍拦截（改述标题）。
test("8 改述重复仍拦截：共享核心词“折叠”即拦截", async () => {
  const r = await topicCheck("总览页告警折叠方式调整");
  assert.equal(r.status, 200);
  assert.equal(r.json.decision, "block");
  assert.deepEqual(r.json.task_hits.map((h) => h.id), [701, 703]);
  assert.equal(r.json.repo_total, 1);
  assert.equal(r.json.task_total, 2);
});

// 9. 通用词-only 不构成命中。
test("9 通用词-only 不构成命中：放行且 generic_only 计数正确", async () => {
  const r = await topicCheck("控制台用量总览");
  assert.equal(r.status, 200);
  assert.equal(r.json.decision, "allow");
  assert.equal(r.json.repo_total, 0);
  assert.equal(r.json.task_total, 0);
  assert.deepEqual(
    { repo: r.json.generic_only.repo_count, task: r.json.generic_only.task_count },
    { repo: 3, task: 2 });
});

// 10. 非法标题 400。
test("10 非法标题 400：缺参、空串、空白、超 500 字", async () => {
  const missing = await req("GET", "/api/topic-check");
  assert.equal(missing.status, 400);
  const empty = await topicCheck("");
  assert.equal(empty.status, 400);
  const blank = await topicCheck("   ");
  assert.equal(blank.status, 400);
  const long = await topicCheck("x".repeat(501));
  assert.equal(long.status, 400);
  assert.equal(long.json.error, "title too long");
  const ok501 = await topicCheck("x".repeat(500));
  assert.equal(ok501.status, 200, "500 字整应放行处理，不回 400");
});

// 11. 中转读失败 502。
test("11 中转读失败 502：bus_list_tasks 报错时不按“无命中”误放行", async () => {
  busListFail = true;
  try {
    const r = await topicCheck(TITLE_701);
    assert.equal(r.status, 502);
    assert.equal(r.json.error, "relay_unavailable");
  } finally {
    busListFail = false;
  }
  const r2 = await topicCheck(TITLE_701);
  assert.equal(r2.status, 200, "中转恢复后接口恢复");
});

// 12. 不建任务。
test("12 不建任务：全部 topic-check 调用均未调 bus_create_task", async () => {
  assert.ok(busCalls.length > 0, "桩中转应已收到调用");
  assert.ok(busCalls.some((c) => c.name === "bus_list_tasks"), "应读过中转任务表");
  assert.ok(!busCalls.some((c) => c.name === "bus_create_task"), "topic-check 只读不建任务");
  assert.ok(!busCalls.some((c) => c.name === "bus_send"), "topic-check 不发消息");
});

// 13. 基线对照：路由集合差集仅为 /api/topic-check。
test("13 基线对照：除 topic-check 外无其他路由增减", () => {
  const src = fs.readFileSync(resolveServerSource(), "utf8");
  assert.ok(src.includes("任务 #729"));
  const routesOf = (s) => new Set(
    [...s.matchAll(/url\.pathname === "(\/api\/[^"]+)"/g)].map((m) => m[1]));
  const newRoutes = routesOf(src);
  assert.ok(newRoutes.has("/api/topic-check"), "新版应有 topic-check");
  assert.equal([...newRoutes].filter((r) => r === "/api/topic-check").length, 1);
  const baseline = resolveBaseline();
  if (!baseline) return; // 共享区交付件里不含基线：无基线时只做自查。
  const baseRoutes = routesOf(fs.readFileSync(baseline, "utf8"));
  assert.ok(!baseRoutes.has("/api/topic-check"), "基线不应已有 topic-check");
  const added = [...newRoutes].filter((r) => !baseRoutes.has(r));
  const removed = [...baseRoutes].filter((r) => !newRoutes.has(r));
  assert.deepEqual(added, ["/api/topic-check"]);
  assert.deepEqual(removed, []);
});
