// test_console_gate_release.mjs — 高风险任务执行前审批门·服务端（任务 #706）。
// 基线 server-v80.mjs -> 改后 server-v81-gate.mjs。
// 覆盖（10 项）：纯函数 4 项（标记判定、列表过滤、放行留言判定、
// 放行记录持久化往返）+ 真实服务 6 项（假中转 MCP + 假 fleet-ws +
// 临时目录跑真实改后服务端，起临时端口发真实 HTTP 请求断言）。
// 运行：node --test tests/test_console_gate_release.mjs
// （server-v81-gate.mjs 在 tests/ 上一级，即 out/ 布局；
// SERVER_UNDER_TEST 环境变量可指定另一服务端文件，如基线：
// SERVER_UNDER_TEST=../work/server-v80.mjs node --test tests/test_console_gate_release.mjs
// 换基线跑时纯函数 4 项因导出缺失失败、真实服务 6 项中 5 项因接口
// 404 失败（第 10 项基线对照在两边都按各自预期通过），共 9/10 失败。
// 注意：v80/v81 都 import./server-usage-nudge-writeback.mjs（任务 #690，
// 真实模块只在 A7A 控制台目录，不在共享区）；测试在临时目录放一个仅
// 导出 runUsageNudgeWriteback / writeUsageFile 的惰性桩模块供 import，
// 审批门代码路径不调用它，AUTO_REASSIGN_INTERVAL_MS=3600000 让定时器
// 在测试期间不触发；不碰任何真实密钥，不联网，不动现网文件。）
import test, { before, after} from "node:test";
import assert from "node:assert/strict";
import { spawn} from "node:child_process";
import { createHash} from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL} from "node:url";
import { pickPorts, listenStubsWithRetry } from "./stub_ports.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
const T0 = Date.now();
const MIN = 60 * 1000;
const mins = (m) => new Date(T0 - m * MIN).toISOString();
const BASELINE_SHA256 = "64a3e88320c3fa74f66b603f44c8a2868460425eedf617daefe30ba6bd5e6e54";
const MARK = "【高风险·待放行】";

function resolveServerSource() {
if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
for (const cand of [
path.join(HERE, "..", "server-v81-gate.mjs"),
path.join(HERE, "server-v81-gate.mjs"),
]) {
if (fs.existsSync(cand)) return cand;
}
throw new Error("server-v81-gate.mjs not found next to tests/");
}
// 版本化基线优先（#661 教训）：先找 work/server-v80.mjs；找不到再解码
// 同目录 server-v80.mjs.b64 并核对 sha256；绝不用仓库根 server.mjs。
function resolveBaseline() {
for (const cand of [
path.join(HERE, "..", "..", "work", "server-v80.mjs"),
path.join(HERE, "..", "server-v80.mjs"),
path.join(HERE, "server-v80.mjs"),
]) {
if (fs.existsSync(cand)) {
const sha = createHash("sha256").update(fs.readFileSync(cand)).digest("hex");
assert.equal(sha, BASELINE_SHA256, "基线 sha256 不符: " + sha);
return cand;
}
}
throw new Error("versioned baseline server-v80.mjs not found; refusing bare server.mjs (see #661)");
}
function isBaselineServer() {
const src = fs.readFileSync(resolveServerSource(), "utf8");
return!src.includes("buildGateListLive");
}

/* ---------- 纯函数：导入被测模块（临时目录 + 桩数据文件） ---------- */
const TMP_PURE = fs.mkdtempSync(path.join(os.tmpdir(), "task-706-gate-pure-"));
const PURE_DATA = path.join(TMP_PURE, "ghostbus-data.json");
const PURE_GATE = path.join(TMP_PURE, "gate-releases.json");
const PURE_SERVER = path.join(TMP_PURE, "server-under-test.mjs");
const WRITEBACK_STUB = "export function runUsageNudgeWriteback() { return { ok: true, results: []};}\nexport function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n";
fs.copyFileSync(resolveServerSource(), PURE_SERVER);
fs.writeFileSync(path.join(TMP_PURE, "server-usage-nudge-writeback.mjs"), WRITEBACK_STUB);
fs.writeFileSync(PURE_DATA, JSON.stringify({ agents: [], tasks: [], messages: [], events: [], files: {}, seq: 0}));
process.env.GHOSTBUS_DATA = PURE_DATA;
process.env.FLEET_CONSOLE_GATE_RELEASES = PURE_GATE;
const mod = await import(pathToFileURL(PURE_SERVER).href);

function gateStubData() {
return {
agents: [], messages: [], events: [], files: {}, seq: 1,
tasks: [
{ id: 701, title: "高风险排队", body: MARK + "\n\n删库操作", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(60), updatedAt: mins(60), comments: []},
{ id: 702, title: "高风险进行中", body: MARK + "\n\n改生产配置", assignee: "worker-01", claimedBy: "worker-01", status: "claimed", createdAt: mins(50), updatedAt: mins(50), comments: []},
{ id: 703, title: "普通排队", body: "普通正文", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(40), updatedAt: mins(40), comments: []},
{ id: 704, title: "高风险已完成", body: MARK + "\n\n已做完", assignee: "worker-02", claimedBy: "worker-02", status: "done", createdAt: mins(30), updatedAt: mins(30), comments: []},
{ id: 705, title: "标记在中间", body: "前面有字\n" + MARK + "\n\n后面", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(20), updatedAt: mins(20), comments: []},
{ id: 706, title: "无正文", body: "", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(10), updatedAt: mins(10), comments: []},
],
};
}

// 1. 标记判定：只认正文开头
test("1 标记判定：正文开头带标记为高风险，其余一律不算", () => {
assert.equal(typeof mod.isHighRiskTask, "function", "被测模块未导出 isHighRiskTask（v80 基线缺陷）");
assert.equal(mod.HIGH_RISK_MARK, MARK);
assert.equal(mod.isHighRiskTask({ body: MARK + "\n\n正文"}), true);
assert.equal(mod.isHighRiskTask({ body: MARK}), true);
assert.equal(mod.isHighRiskTask({ body: "普通正文"}), false);
assert.equal(mod.isHighRiskTask({ body: "前面有字\n" + MARK}), false, "标记在正文中间不算");
assert.equal(mod.isHighRiskTask({ body: " " + MARK}), false, "标记前有空格不算开头");
assert.equal(mod.isHighRiskTask({ body: ""}), false);
assert.equal(mod.isHighRiskTask({}), false, "无正文不算");
assert.equal(mod.isHighRiskTask(null), false);
});

// 2. 列表过滤
test("2 列表过滤：pending 只含未放行的 queued/claimed 打标任务，released 只含已放行", () => {
assert.equal(typeof mod.buildGateListFromData, "function", "被测模块未导出 buildGateListFromData（v80 基线缺陷）");
fs.rmSync(PURE_GATE, { force: true});
const g0 = mod.buildGateListFromData(gateStubData());
assert.deepEqual(g0.pending.map((t) => t.id), [701, 702]);
assert.deepEqual(g0.released, []);
assert.deepEqual(g0.counts, { pending: 2, released: 0});
// 701 放行后：pending 只剩 702，released 含 701；704 已完成即使打标也不进 pending
fs.writeFileSync(PURE_GATE, JSON.stringify({ 701: { by: "总管", at: mins(5)}}));
const g1 = mod.buildGateListFromData(gateStubData());
assert.deepEqual(g1.pending.map((t) => t.id), [702]);
assert.deepEqual(g1.released.map((t) => t.id), [701]);
assert.deepEqual(g1.counts, { pending: 1, released: 1});
assert.equal(g1.released[0].releasedBy, "总管");
assert.equal(g1.pending[0].body, MARK + "\n\n改生产配置");
});

// 3. 放行留言判定
test("3 放行留言判定：首行「放行：」命中，其他留言不命中", () => {
assert.equal(typeof mod.hasGateReleaseComment, "function", "被测模块未导出 hasGateReleaseComment（v80 基线缺陷）");
assert.equal(mod.hasGateReleaseComment({ comments: [{ body: "放行：任务 #701 已放行，可以执行\n总管 2026-12-09"}]}), true);
assert.equal(mod.hasGateReleaseComment({ comments: [{ body: "改派：原因\n总管"}]}), false);
assert.equal(mod.hasGateReleaseComment({ comments: [{ body: "前面\n放行：任务 #701"}]}), false, "放行须在留言首行");
assert.equal(mod.hasGateReleaseComment({ comments: []}), false);
assert.equal(mod.hasGateReleaseComment({}), false);
});

// 4. 放行记录持久化往返
test("4 放行记录持久化：写入 gate-releases.json 后读回一致，脏文件视为空", () => {
assert.equal(typeof mod.readGateReleases, "function", "被测模块未导出 readGateReleases（v80 基线缺陷）");
fs.rmSync(PURE_GATE, { force: true});
assert.deepEqual(mod.readGateReleases(), {});
fs.writeFileSync(PURE_GATE, JSON.stringify({ 702: { by: "主人", at: mins(1)}}));
assert.deepEqual(mod.readGateReleases(), { 702: { by: "主人", at: mins(1)}});
fs.writeFileSync(PURE_GATE, "not json{{{");
assert.deepEqual(mod.readGateReleases(), {}, "脏文件应视为空对象，不抛错");
fs.writeFileSync(PURE_GATE, JSON.stringify([1, 2]));
assert.deepEqual(mod.readGateReleases(), {}, "数组形状应视为空对象");
});

/* ---------- 真实服务：假中转 + 假 fleet-ws + 临时目录 ---------- */
const busCalls = [];
const busTasks = new Map();
let busFailComment = false;
let busFailSend = false;
let busSendOk = 0; // bus_send 成功次数（失败调用也进 busCalls，只计成功）
function resetBus() {
busCalls.length = 0; busTasks.clear();
busFailComment = false; busFailSend = false;
busSendOk = 0;
}
function seedBusTask(t) {
busTasks.set(Number(t.id), JSON.parse(JSON.stringify({...t, comments: t.comments || []})));
}
function mcpResult(payload) {
return { content: [{ type: "text", text: JSON.stringify(payload)}]};
}
function snapshotAgents() {
return [
{ name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5)},
{ name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5)},
{ name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5)},
{ name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: mins(5)},
];
}
const bus = http.createServer((req, res) => {
let body = "";
req.on("data", (c) => { body += c;});
req.on("end", () => {
let rpc = {};
try { rpc = JSON.parse(body || "{}");} catch {}
const name = rpc?.params?.name;
const args = rpc?.params?.arguments || {};
busCalls.push({ name, args});
const done = (result) => {
if (res.destroyed) return;
res.writeHead(200, { "Content-Type": "application/json"});
res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id?? 1, result}));
};
const errReply = (text) => done(
{ content: [{ type: "text", text}], isError: true});
if (name === "bus_agents") { done(mcpResult({ agents: snapshotAgents()})); return;}
if (name === "bus_list_tasks") {
done(mcpResult({ tasks: [...busTasks.values()]
.map((t) => JSON.parse(JSON.stringify(t)))}));
return;
}
if (name === "bus_sync") { done(mcpResult({ events: [], headSeq: 4411, truncated: false})); return;}
if (name === "bus_heartbeat") { done(mcpResult({ ok: true})); return;}
if (name === "bus_comment_task") {
if (busFailComment) { errReply("simulated comment failure"); return;}
const t = busTasks.get(Number(args.id));
if (t) t.comments.push({ by: args.agent, body: args.body, at: new Date().toISOString()});
done(mcpResult({ ok: true}));
return;
}
if (name === "bus_send") {
if (busFailSend) { errReply("simulated send failure"); return;}
busSendOk += 1;
done(mcpResult({ ok: true}));
return;
}
done(mcpResult({ ok: true}));
});
});
const ws = http.createServer((req, res) => {
req.on("data", () => {});
req.on("end", () => {
res.writeHead(200, { "Content-Type": "application/json"});
res.end(JSON.stringify({ ok: true, files: []}));
});
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-706-gate-live-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const gateFile = path.join(tmp, "gate-releases.json");
const auditFile = path.join(tmp, "audit.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
let journalSeq = 0;

async function req(method, p, body) {
const r = await fetch(BASE + p, {
method,
headers: { "Content-Type": "application/json"},
body: body === undefined? undefined: JSON.stringify(body),
});
const text = await r.text();
let json = null;
try { json = JSON.parse(text);} catch {}
return { status: r.status, json, text};
}
async function waitReady() {
for (let i = 0; i < 50; i++) {
try {
const r = await fetch(BASE + "/api/templates");
if (r.ok) return;
} catch { /* not up yet */}
await new Promise((r) => setTimeout(r, 100));
}
throw new Error("server did not start; log: " + childLog);
}
function startServer() {
child = spawn(process.execPath, [serverFile], {
env: {...process.env,
GHOSTBUS_DATA: dataFile,
FLEET_CONSOLE_PORT: String(PORT),
FLEET_WS_ROOT: path.join(tmp, "ws"),
FLEET_CONSOLE_REVIEWS: path.join(tmp, "reviews.json"),
FLEET_CONSOLE_GATE_RELEASES: gateFile,
GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
FLEET_WS_TOKEN: "stub-ws-token",
FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
AUTO_REASSIGN_INTERVAL_MS: "3600000"},
stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (c) => { childLog += c;});
child.stderr.on("data", (c) => { childLog += c;});
}
async function stopServer() {
if (!child) return;
const c = child;
child = null;
c.kill("SIGTERM");
await new Promise((r) => setTimeout(r, 500));
}

function liveTasks() {
return [
{ id: 701, title: "高风险排队", body: MARK + "\n\n删库操作", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(60), updatedAt: mins(60), comments: []},
{ id: 702, title: "高风险进行中", body: MARK + "\n\n改生产配置", assignee: "worker-01", claimedBy: "worker-01", status: "claimed", createdAt: mins(50), updatedAt: mins(50), comments: []},
{ id: 703, title: "普通排队", body: "普通正文", assignee: "worker-02", claimedBy: null, status: "queued", createdAt: mins(40), updatedAt: mins(40), comments: []},
{ id: 704, title: "高风险已完成", body: MARK + "\n\n已做完", assignee: "worker-02", claimedBy: "worker-02", status: "done", createdAt: mins(30), updatedAt: mins(30), comments: []},
];
}
function setData(tasks) {
fs.writeFileSync(dataFile, JSON.stringify({
seq: 4400, agents: snapshotAgents(), tasks, messages: [], events: [], files: {},
}));
journalSeq += 1;
fs.writeFileSync(dataFile + ".journal", `journal-stub-${journalSeq}\n`);
const nowMs = Date.now();
fs.utimesSync(dataFile, new Date(nowMs - 65 * MIN), new Date(nowMs - 65 * MIN));
fs.utimesSync(dataFile + ".journal", new Date(nowMs), new Date(nowMs));
}
function setupGate({ failComment = false, failSend = false} = {}) {
resetBus();
busFailComment = failComment;
busFailSend = failSend;
fs.rmSync(gateFile, { force: true});
fs.rmSync(auditFile, { force: true});
// 快照故意滞后：只有普通任务；实时里才有打标任务（走实时分支的证明）
setData([liveTasks()[2]]);
for (const t of liveTasks()) seedBusTask(t);
}
function readGateFile() {
try { return JSON.parse(fs.readFileSync(gateFile, "utf8"));}
catch { return null;}
}
function readAuditFile() {
try { return JSON.parse(fs.readFileSync(auditFile, "utf8"));}
catch { return null;}
}
function busSends() { return busCalls.filter((c) => c.name === "bus_send");}
function busComments() { return busCalls.filter((c) => c.name === "bus_comment_task");}

before(async () => {
// 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
await listenStubsWithRetry([bus, ws],
  () => ({ PORT, BUS_PORT, WS_PORT }),
  (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: [], tasks: [], messages: [], events: [], files: {}}));
fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-token");
fs.mkdirSync(path.join(tmp, "ws"));
fs.copyFileSync(resolveServerSource(), serverFile);
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"), WRITEBACK_STUB);
startServer();
await waitReady();
});
after(async () => {
await stopServer();
bus.close();
ws.close();
fs.rmSync(tmp, { recursive: true, force: true});
fs.rmSync(TMP_PURE, { recursive: true, force: true});
});

// 5. 待放行列表：打标任务可见，未放行前无放行记录
test("5 待放行列表：打标的 queued/claimed 可见，未放行前无放行记录", async () => {
setupGate();
const r = await req("GET", "/api/gate");
assert.equal(r.status, 200, "GET /api/gate 应 200（v80 基线 404）: " + r.text);
assert.deepEqual(r.json.pending.map((t) => t.id), [701, 702]);
assert.deepEqual(r.json.released, []);
assert.deepEqual(r.json.counts, { pending: 2, released: 0});
assert.equal(readGateFile(), null, "未放行前 gate-releases.json 不应存在");
const audit = readAuditFile();
assert.ok(!audit ||!audit.some((a) => a.action === "gate.released"), "未放行前审计不应有 gate.released");
assert.ok(busCalls.some((c) => c.name === "bus_list_tasks"), "列表应走实时分支调 bus_list_tasks");
});

// 6. 放行：消息 + 留言进 history + 持久化 + 审计 + 列表变化
test("6 放行：成员收到放行消息，留言进任务 history，放行记录持久化并记审计", async () => {
setupGate();
const r = await req("POST", "/api/gate/702/release", { by: "总管"});
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.equal(r.json.ok, true);
assert.equal(r.json.id, 702);
assert.equal(r.json.to, "worker-01", "消息应发给 claimedBy（领取人），不是 assignee 兜底");
const sends = busSends();
assert.equal(sends.length, 1, "应恰好发一条放行消息: " + JSON.stringify(sends));
assert.equal(sends[0].args.to, "worker-01");
assert.equal(sends[0].args.body, "任务 #702 已放行，可以执行");
const comments = busComments();
assert.equal(comments.length, 1, "应恰好留一条放行留言: " + JSON.stringify(comments));
assert.equal(comments[0].args.id, 702);
assert.ok(String(comments[0].args.body).startsWith("放行：任务 #702 已放行，可以执行"),
"放行留言首行应为「放行：任务 #702 已放行，可以执行」: " + comments[0].args.body);
// 读回确认：留言确实落在任务 comments 里（轨迹页 history 可见）
const live = busTasks.get(702);
assert.ok(live.comments.some((c) => String(c.body).startsWith("放行：任务 #702 已放行")),
"放行留言应落在任务 comments（history）里");
const rel = readGateFile();
assert.deepEqual(rel, { 702: { by: "总管", at: r.json.at}}, "gate-releases.json 应持久化放行记录");
const audit = readAuditFile();
assert.ok(audit && audit.some((a) => a.action === "gate.released" && a.target === "task:702"),
"审计应有 gate.released（task:702）: " + JSON.stringify(audit));
const after = await req("GET", "/api/gate");
assert.deepEqual(after.json.pending.map((t) => t.id), [701], "放行后 702 应离开 pending");
assert.deepEqual(after.json.released.map((t) => t.id), [702]);
assert.equal(after.json.released[0].releasedBy, "总管");
});

// 7. 重复放行幂等：不再发消息、不再留言、不重复记审计
test("7 重复放行幂等：第二次回 already，不再发消息/留言/审计", async () => {
setupGate();
const first = await req("POST", "/api/gate/701/release", { by: "总管"});
assert.equal(first.status, 200, JSON.stringify(first.json));
const sendsBefore = busSends().length;
const commentsBefore = busComments().length;
const auditBefore = (readAuditFile() || []).filter((a) => a.action === "gate.released").length;
const second = await req("POST", "/api/gate/701/release", { by: "总管"});
assert.equal(second.status, 200, JSON.stringify(second.json));
assert.equal(second.json.already, true);
assert.equal(busSends().length, sendsBefore, "重复放行不应再发消息");
assert.equal(busComments().length, commentsBefore, "重复放行不应再留言");
assert.equal((readAuditFile() || []).filter((a) => a.action === "gate.released").length,
auditBefore, "重复放行不应重复记审计");
});

// 8. 校验：非高风险 400、不存在 404、已完成 400
test("8 放行校验：非高风险 400、不存在 404、已完成 400，且均不产生副作用", async () => {
setupGate();
const notHigh = await req("POST", "/api/gate/703/release", { by: "总管"});
assert.equal(notHigh.status, 400, JSON.stringify(notHigh.json));
assert.equal(notHigh.json.error, "not-high-risk");
const missing = await req("POST", "/api/gate/999/release", { by: "总管"});
assert.equal(missing.status, 404, JSON.stringify(missing.json));
const done = await req("POST", "/api/gate/704/release", { by: "总管"});
assert.equal(done.status, 400, JSON.stringify(done.json));
assert.equal(busSends().length, 0, "校验失败不应发消息");
assert.equal(busComments().length, 0, "校验失败不应留言");
assert.equal(readGateFile(), null, "校验失败不应写放行记录");
assert.equal(readAuditFile(), null, "校验失败不应记审计");
});

// 9. 留言/发消息失败回 502 且不记放行（fail closed）
test("9 放行写回失败回 502：留言失败与发消息失败均不记放行记录", async () => {
setupGate({ failComment: true});
const cFail = await req("POST", "/api/gate/701/release", { by: "总管"});
assert.equal(cFail.status, 502, JSON.stringify(cFail.json));
assert.equal(readGateFile(), null, "留言失败不应写放行记录");
assert.equal(busSends().length, 0, "留言失败不应发消息");
setupGate({ failSend: true});
const sFail = await req("POST", "/api/gate/701/release", { by: "总管"});
assert.equal(sFail.status, 502, JSON.stringify(sFail.json));
assert.equal(readGateFile(), null, "发消息失败不应写放行记录");
assert.equal(readAuditFile(), null, "发消息失败不应记审计");
// 失败后重试应成功：留言已落地但消息失败时，重试应认领已有留言
// （不重复留言）、补发消息后成功
busFailSend = false;
const commentsBeforeRetry = busComments().length;
assert.equal(commentsBeforeRetry, 1, "失败那次留言已落地一次");
const retry = await req("POST", "/api/gate/701/release", { by: "总管"});
assert.equal(retry.status, 200, JSON.stringify(retry.json));
assert.equal(retry.json.adoptedComment, true, "重试应认领已有放行留言");
assert.equal(busComments().length, commentsBeforeRetry, "认领时不应重复留言");
assert.equal(busSendOk, 1, "重试应补发一次放行消息（失败那次不计）");
assert.ok(readGateFile() && readGateFile()["701"], "重试成功后应写放行记录");
});

// 10. 基线对照：v80 无此接口（404），新服务端有（200）
test("10 基线对照：v80 的 GET /api/gate 为 404，新服务端为 200", async () => {
setupGate();
const r = await req("GET", "/api/gate");
if (isBaselineServer()) {
resolveBaseline(); // 核对所跑基线确为 v80（sha256），不是别的旧文件
assert.equal(r.status, 404, "基线 v80 应无 /api/gate 接口: " + r.text);
return;
}
assert.equal(r.status, 200, "新服务端 GET /api/gate 应 200: " + r.text);
});
