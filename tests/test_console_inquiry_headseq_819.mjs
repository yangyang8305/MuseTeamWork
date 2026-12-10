// 任务 #819 新测试：问询关卡事件窗口改走 headSeq 锚定＋单次原子判定
// 用法（总管独立复跑）：在 task-819/ 目录下执行
//   node tests/test_console_inquiry_headseq_819.mjs
// 仓库内适配（总管，沿 #808/#794 口径）：默认被测模块改为仓库根 server-v101.mjs，
// 基线对照为仓库根 server-v100.mjs.b64；仓库根 server.mjs 是 12 月 3 日钉住的旧夹具，绝不覆盖。
// 只依赖仓库根的 server-v101.mjs（交付物）与 server-v100.mjs.b64（基线对照）；
// 假中转（127.0.0.1 随机端口）实现 bus_sync 分页（sinceSeq/limit、truncated、
// headSeq）与 bus_agents/bus_list_tasks/bus_send/改派三件套；服务端在临时运行
// 目录中启动（127.0.0.1 随机端口），数据文件、审计、工作区均为夹具，
// 中转/fleet-ws 指向 127.0.0.1:9（立即拒绝），不碰现网数据与真实中转。
// 退出码：全部通过 0；任一检查失败 1。
// 覆盖：T1–T8 在修复版上应全部通过；B1–B3 在 v100 基线上复现旧缺陷
// （对照通过＝缺陷存在：T1/T8 场景基线误改派、T5 场景基线同 tick 双结论）。
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TASK_DIR = path.dirname(HERE);
const SERVER_FILE = path.join(TASK_DIR, "server-v101.mjs");
const BASELINE_B64 = path.join(TASK_DIR, "server-v100.mjs.b64");
const PORT = 21000 + Math.floor(Math.random() * 9000);
const BUS_PORT = 22000 + Math.floor(Math.random() * 9000);
const BASE = `http://127.0.0.1:${PORT}`;
const T0 = Date.now();
const mins = (m) => new Date(T0 - m * 60000).toISOString();

const STUB_WRITEBACK = `// 任务 #819 本地测试桩（仅临时运行目录内使用，非交付物）：
// 真实文件在 A7A 控制台目录；此处只提供同名导出，使 server.mjs 能在无 A7A
// 环境下启动；定时器调用返回空结果，不产生任何写操作。
export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }
export function writeUsageFile() {}
`;
const STUB_HTML = "<!doctype html><html><body>console stub</body></html>";

// 写接口令牌（#808 鉴权）：每次运行现生成临时值，只存内存与临时目录摘要夹具，
// 摘要文件 console-write-token.sha256（600）只写进临时运行目录，绝不进交付物。
const WRITE_TOKEN = crypto.randomBytes(32).toString("base64url");
const WRITE_TOKEN_DIGEST = crypto.createHash("sha256").update(Buffer.from(WRITE_TOKEN, "utf8")).digest("hex");

let failures = 0;
let passes = 0;
function check(name, ok, detail) {
  if (ok) { passes++; console.log(`PASS ${name}`); }
  else { failures++; console.log(`FAIL ${name}${detail ? " — " + detail : ""}`); }
}

// ---------- 假中转 ----------
const fixture = { agents: [], tasks: [], events: [], headSeq: 0 };
const busCalls = [];
let nextTaskId = 900;
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    const name = rpc?.params?.name;
    const args = rpc?.params?.arguments || {};
    busCalls.push({ name, args });
    let result;
    if (name === "bus_agents") {
      result = { agents: fixture.agents };
    } else if (name === "bus_list_tasks") {
      result = { tasks: fixture.tasks };
    } else if (name === "bus_sync") {
      // 与真实中转同款语义：seq > sinceSeq、升序、limit 截断、回 headSeq 与 truncated。
      const since = typeof args.sinceSeq === "number" ? args.sinceSeq : 0;
      const limit = typeof args.limit === "number" ? args.limit : 25;
      const rest = fixture.events.filter((e) => e.seq > since);
      result = { events: rest.slice(0, limit), headSeq: fixture.headSeq,
        truncated: rest.length > limit };
    } else if (name === "bus_create_task") {
      const id = nextTaskId++;
      result = { id, task: { id }, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" };
    } else {
      result = { ok: true };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify(result) }] } }));
  });
});

// ---------- 场景夹具 ----------
function agents(overrides = {}) {
  const base = [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(50) },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
    { name: "console", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(0) },
  ];
  return base.map((a) => ({ ...a, ...(overrides[a.name] || {}) }));
}
function stuckTask() {
  return { id: 808, title: "卡住任务", body: "卡住正文", assignee: "worker-01",
    claimedBy: "worker-01", status: "claimed", createdAt: mins(50), updatedAt: mins(40) };
}
function queuedTask() {
  return { id: 808, title: "排队任务", body: "排队正文", assignee: "worker-01",
    status: "queued", createdAt: mins(20), updatedAt: mins(20) };
}
function ev(seq, type, actor, minsAgo, summary) {
  return { seq, type, actor, at: mins(minsAgo), summary: summary || `${type} by ${actor}` };
}
// 缺口填充事件：全部由他人发出，不含 worker-01 的 message.send/file.put，
// 避免误触问询关卡；时间均匀散在过去 50 分钟内。
function fillerEvents(fromSeq, count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const actor = i % 3 === 2 ? "chovy" : "worker-02";
    const type = i % 2 === 0 ? "file.put" : "task.complete";
    out.push(ev(fromSeq + i, type, actor, 50 - Math.floor((40 * i) / Math.max(count, 1))));
  }
  return out;
}
function expiredInquiry() {
  return { 808: { at: mins(12), waitUntil: mins(2), condition: "task-stuck",
    reason: "测试问询", from: "worker-01" } };
}

// ---------- 运行目录与服务端 ----------
let journalCounter = 0;
function makeRunDir(serverSrc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "task-819-"));
  fs.writeFileSync(path.join(dir, "server.mjs"), serverSrc);
  fs.writeFileSync(path.join(dir, "server-usage-nudge-writeback.mjs"), STUB_WRITEBACK);
  fs.writeFileSync(path.join(dir, "console.html"), STUB_HTML);
  fs.writeFileSync(path.join(dir, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "fake-console-token");
  const digestFile = path.join(dir, "console-write-token.sha256");
  fs.writeFileSync(digestFile, WRITE_TOKEN_DIGEST + "\n");
  fs.chmodSync(digestFile, 0o600);
  fs.mkdirSync(path.join(dir, "ws"));
  fs.writeFileSync(path.join(dir, "ghostbus-data.json"),
    JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  return dir;
}
let child = null;
let childLog = "";
function startServer(dir, port) {
  childLog = "";
  child = spawn(process.execPath, [path.join(dir, "server.mjs")], {
    env: { ...process.env,
      GHOSTBUS_DATA: path.join(dir, "ghostbus-data.json"),
      FLEET_CONSOLE_PORT: String(port),
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_WS_ROOT: path.join(dir, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "fake-test-token-819",
      FLEET_WS_URL: "http://127.0.0.1:9",
      CONSOLE_WRITE_TOKEN_FILE: path.join(dir, "console-write-token.sha256"),
      CONSOLE_WRITE_AUTH: "on",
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
async function waitReady() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + "/api/templates");
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start; log: " + childLog.slice(-2000));
}
async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json", "x-console-token": WRITE_TOKEN },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function runCheck() {
  const r = await req("POST", "/api/auto-reassign/run", {});
  if (r.status !== 200) throw new Error("run failed: " + JSON.stringify(r.json));
  return r.json;
}
function readAudit(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, "audit.json"), "utf8")); }
  catch { return []; }
}

// 每个场景：重写快照（滞后 seq）＋ journal（mtime 晚于快照， bust 实时缓存）
// ＋ auto_reassign.json（可预置已发问询）＋清空审计与 bus 调用记录。
function setScenario(dir, o) {
  fixture.agents = o.liveAgents ?? o.agents;
  fixture.tasks = o.tasks;
  fixture.events = o.liveEvents;
  fixture.headSeq = o.headSeq;
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify({ seq: o.snapSeq, agents: o.agents,
    tasks: o.tasks, messages: [], events: o.snapEvents || [], files: {} }));
  // 快照 mtime 拨早 2 秒，保证 journal 一定比快照新（journalIsNewer）。
  const past = new Date(Date.now() - 2000);
  fs.utimesSync(dataFile, past, past);
  journalCounter += 1;
  fs.writeFileSync(dataFile + ".journal",
    `{"n":${journalCounter},"pad":"${"x".repeat(journalCounter)}"}\n`);
  fs.writeFileSync(path.join(dir, "auto_reassign.json"), JSON.stringify({
    enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [],
    inquiries: o.inquiries || {}, progress: {} }));
  try { fs.unlinkSync(path.join(dir, "audit.json")); } catch {}
  busCalls.length = 0;
}
function busCount(name) { return busCalls.filter((c) => c.name === name).length; }
function auditFor(dir, taskId, actionPrefix) {
  return readAudit(dir).filter((a) => a.target === `task:${taskId}`
    && (!actionPrefix || String(a.action || "").startsWith(actionPrefix)));
}

// ---------- 场景 ----------
// 缺口 40 条（快照 seq 1000，headSeq 1040）：旧 25 条窗口看不到 seq 1035 的回复。
function gap40Scenario(replyType, replyMinsAgo) {
  const live = fillerEvents(1001, 34);
  if (replyType) live.push(ev(1035, replyType, "worker-01", replyMinsAgo));
  live.push(...fillerEvents(1036, 5));
  live.sort((a, b) => a.seq - b.seq);
  return {
    snapSeq: 1000, headSeq: 1040,
    snapEvents: [ev(999, "task.claim", "worker-01", 40, "task #808 claimed by worker-01")],
    liveEvents: live, agents: agents(), tasks: [stuckTask()],
    inquiries: expiredInquiry(),
  };
}

// #810 场景：问询过期、成员 5 分钟前 task.claim（另一任务 #999）。
// claim 事件放在缺口前 25 条内（seq 1010），使 v100 基线也能看到它——
// 否则基线的 25 条窗口连 claim 都看不到，双结论复现不出来。
function claimScenario() {
  const live = fillerEvents(1001, 9);
  live.push(ev(1010, "task.claim", "worker-01", 5, "task #999 claimed by worker-01"));
  live.push(...fillerEvents(1011, 30));
  live.sort((a, b) => a.seq - b.seq);
  return {
    snapSeq: 1000, headSeq: 1040,
    snapEvents: [ev(999, "task.claim", "worker-01", 40, "task #808 claimed by worker-01")],
    liveEvents: live, agents: agents(), tasks: [stuckTask()],
    inquiries: expiredInquiry(),
  };
}

async function main() {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  const fixedDir = makeRunDir(fs.readFileSync(SERVER_FILE, "utf8"));
  startServer(fixedDir, PORT);
  try {
    await waitReady();

    // T1：缺口超 25 条，问询后 8 分钟 message.send 回复在窗口外——应认出、不改派。
    setScenario(fixedDir, gap40Scenario("message.send", 8));
    {
      const r = await runCheck();
      check("T1 缺口 40 条、问询后 message.send 回复：认出进度、不改派",
        r.reassigned === 0 && r.results.length === 1
        && r.results[0].outcome === "inquiry-answered"
        && busCount("bus_cancel_task") === 0 && busCount("bus_create_task") === 0,
        JSON.stringify(r));
    }

    // T2：同 T1，回复为 file.put——应认出、不改派。
    setScenario(fixedDir, gap40Scenario("file.put", 8));
    {
      const r = await runCheck();
      check("T2 缺口 40 条、问询后 file.put 回复：认出进度、不改派",
        r.reassigned === 0 && r.results.length === 1
        && r.results[0].outcome === "inquiry-answered"
        && busCount("bus_cancel_task") === 0 && busCount("bus_create_task") === 0,
        JSON.stringify(r));
    }

    // T3：缺口 40 条、无任何回复、问询已过期——应继续改派给 worker-02。
    setScenario(fixedDir, gap40Scenario(null, 0));
    {
      const r = await runCheck();
      const calls = busCalls.filter((c) => ["bus_comment_task", "bus_cancel_task", "bus_create_task"].includes(c.name));
      check("T3 缺口 40 条、无回复、问询过期：继续改派给 worker-02",
        r.reassigned === 1 && r.results.length === 1
        && r.results[0].outcome === "reassigned" && r.results[0].to === "worker-02"
        && calls.map((c) => c.name).join(",") === "bus_comment_task,bus_cancel_task,bus_create_task",
        JSON.stringify(r));
    }

    // T4：回复在问询发出之前（15 分钟前、问询 12 分钟前发出）——不算本次回复，照常改派。
    setScenario(fixedDir, gap40Scenario("message.send", 15));
    {
      const r = await runCheck();
      check("T4 问询前 15 分钟的回复不算本次回复：照常改派",
        r.reassigned === 1 && r.results.length === 1
        && r.results[0].outcome === "reassigned"
        && auditFor(fixedDir, 808, "auto-reassign.inquiry").some((a) => a.detail.includes("继续改派")),
        JSON.stringify(r));
    }

    // T5（#810）：问询过期、成员 5 分钟前 task.claim（另一任务）——同 tick 只记一条结论。
    {
      setScenario(fixedDir, claimScenario());
      const r = await runCheck();
      const inqAudits = auditFor(fixedDir, 808, "auto-reassign");
      check("T5 同 tick 单结论：问询过期＋近期 task.claim，只记“继续改派”、不另记“暂缓”",
        r.reassigned === 1 && r.results.length === 1
        && r.results[0].outcome === "reassigned"
        && inqAudits.length === 1 && inqAudits[0].action === "auto-reassign.inquiry"
        && !r.results.some((x) => x.outcome === "deferred"),
        `results=${JSON.stringify(r.results)} audits=${JSON.stringify(inqAudits.map((a) => a.action))}`);
    }

    // T6：未问询的卡住任务——只发一次问询、本轮等待，不改派、不重复结论。
    {
      const live = fillerEvents(1001, 10);
      setScenario(fixedDir, {
        snapSeq: 1000, headSeq: 1010,
        snapEvents: [ev(999, "task.claim", "worker-01", 40, "task #808 claimed by worker-01")],
        liveEvents: live, agents: agents(), tasks: [stuckTask()],
        inquiries: {},
      });
      const r = await runCheck();
      const sends = busCalls.filter((c) => c.name === "bus_send");
      const state = JSON.parse(fs.readFileSync(path.join(fixedDir, "auto_reassign.json"), "utf8"));
      check("T6 未问询卡住任务：只发一次问询、本轮等待、不改派",
        r.reassigned === 0 && r.results.length === 1
        && r.results[0].outcome === "inquiry-sent"
        && sends.length === 1 && String(sends[0].args.body || "").includes("任务 #808 进度问询")
        && state.inquiries && state.inquiries["808"] && typeof state.inquiries["808"].waitUntil === "string",
        JSON.stringify(r));
    }

    // T7：实时在岗不误判——快照里 worker-01 静默 50 分钟，实时 bus_agents 显示刚活动：
    // 排队任务不应按 member-silent 改派。
    {
      const liveAgents = agents({ "worker-01": { lastSeenAt: mins(0) } });
      setScenario(fixedDir, {
        snapSeq: 1000, headSeq: 1000, snapEvents: [], liveEvents: [],
        agents: agents(), liveAgents, tasks: [queuedTask()], inquiries: {},
      });
      const r = await runCheck();
      check("T7 实时在岗不误判：快照静默但实时刚活动，排队任务不改派",
        r.reassigned === 0 && r.results.length === 0
        && busCount("bus_cancel_task") === 0 && busCount("bus_create_task") === 0,
        JSON.stringify(r));
    }

    // T8：缺口 250 条（超 200 条上限），回复在 headSeq 前 5 条——尾部锚定应认出、不改派。
    {
      const live = fillerEvents(1001, 244);
      live.push(ev(1245, "message.send", "worker-01", 8));
      live.push(...fillerEvents(1246, 5));
      live.sort((a, b) => a.seq - b.seq);
      setScenario(fixedDir, {
        snapSeq: 1000, headSeq: 1250,
        snapEvents: [ev(999, "task.claim", "worker-01", 40, "task #808 claimed by worker-01")],
        liveEvents: live, agents: agents(), tasks: [stuckTask()],
        inquiries: expiredInquiry(),
      });
      const r = await runCheck();
      check("T8 缺口 250 条、回复在 headSeq 前 5 条：尾部锚定认出进度、不改派",
        r.reassigned === 0 && r.results.length === 1
        && r.results[0].outcome === "inquiry-answered"
        && busCount("bus_cancel_task") === 0 && busCount("bus_create_task") === 0,
        JSON.stringify(r));
    }
  } finally {
    await stopServer();
  }

  // ---------- v100 基线对照：同一场景在基线上应复现旧缺陷 ----------
  const baselineSrc = Buffer.from(fs.readFileSync(BASELINE_B64, "utf8"), "base64").toString("utf8");
  const baseDir = makeRunDir(baselineSrc);
  startServer(baseDir, PORT);
  try {
    await waitReady();

    // B1：T1 场景在基线上——回复在 25 条窗口外，关卡看不到，误改派（缺陷复现）。
    setScenario(baseDir, gap40Scenario("message.send", 8));
    {
      const r = await runCheck();
      check("B1 基线对照：T1 场景在 v100 上误改派（reassigned=1，缺陷复现）",
        r.reassigned === 1 && r.results.some((x) => x.outcome === "reassigned"),
        JSON.stringify(r));
    }

    // B2：T5 场景在基线上——同 tick 两条相反结论（“继续改派”＋“暂缓”），缺陷复现。
    {
      setScenario(baseDir, claimScenario());
      const r = await runCheck();
      const inqAudits = auditFor(baseDir, 808, "auto-reassign");
      check("B2 基线对照：T5 场景在 v100 上同 tick 双结论（继续改派＋暂缓，缺陷复现）",
        r.deferred === 1 && r.results.some((x) => x.outcome === "deferred")
        && inqAudits.some((a) => a.action === "auto-reassign.inquiry")
        && inqAudits.some((a) => a.action === "auto-reassign.deferred"),
        `results=${JSON.stringify(r.results)} audits=${JSON.stringify(inqAudits.map((a) => a.action))}`);
    }

    // B3：T8 场景在基线上——回复在尾部、超 25 条窗口，误改派（缺陷复现）。
    {
      const live = fillerEvents(1001, 244);
      live.push(ev(1245, "message.send", "worker-01", 8));
      live.push(...fillerEvents(1246, 5));
      live.sort((a, b) => a.seq - b.seq);
      setScenario(baseDir, {
        snapSeq: 1000, headSeq: 1250,
        snapEvents: [ev(999, "task.claim", "worker-01", 40, "task #808 claimed by worker-01")],
        liveEvents: live, agents: agents(), tasks: [stuckTask()],
        inquiries: expiredInquiry(),
      });
      const r = await runCheck();
      check("B3 基线对照：T8 场景在 v100 上误改派（reassigned=1，缺陷复现）",
        r.reassigned === 1 && r.results.some((x) => x.outcome === "reassigned"),
        JSON.stringify(r));
    }
  } finally {
    await stopServer();
  }
  bus.close();
  console.log(`\n结果：${passes} 通过，${failures} 失败。`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error("测试运行失败：", e);
  process.exit(1);
});
