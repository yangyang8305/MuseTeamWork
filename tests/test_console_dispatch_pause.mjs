// test_console_dispatch_pause.mjs — 任务 #363 成员暂停派活开关桩测试。
// 两部分：A) 纯函数桩测试——读 console-v27.html 抽出内联 <script> 里的
// isDispatchPausedMember / memberOptionLabel / reassignTargetLabel /
// tplDefaultMember 等纯函数，在沙箱里跑桩数据断言；另做结构、接线、
// 语法与 diff 范围检查。B) 真实服务端测试——假中转（fake bus MCP）加
// 临时目录跑真实 server-v27.mjs，发真实 HTTP 请求断言：停派设置/取消
// 持久化、/api/state 与 /api/member 带 dispatchPaused、模板派发与手动
// 改派对停派成员回 409 且不建任务、自动改派候选排除停派成员。
// 运行：node --test tests/test_console_dispatch_pause.mjs（在 task-363 目录下）
// （仓库根目录的 server-v27-pause.mjs / console-v27-pause.html 是 #363 交付，
// server-v27-base.mjs / console-v27-base.html 是 #363 基线；不碰任何令牌，不联网，不动现网文件）。
// 注：仓库根已有的 server-v27.mjs / console-v27.html 是 #362 版（头像修复），不是 #363 交付，
// 故 #363 交付与基线另存为 -pause / -base 文件，测试按下述四处取值（总管 2026-12-02 修）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pickPorts, listenStubsWithRetry } from "./stub_ports.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, "..");
const UI_FILE = path.join(WORK, "console-v27-pause.html"); // #363 交付（中转共享区取回，143806 字节，sha256 2d8cadac…）
const BASE_FILE = path.join(WORK, "console-v27-base.html"); // #363 基线 = 仓库 console-v27.html（#362 版，sha256 1a15b454…）
const SERVER_FILE = path.join(WORK, "server-v27-pause.mjs"); // #363 交付（142923 字节，sha256 ea37b219…）
const SERVER_BASE_FILE = path.join(WORK, "server-v27-base.mjs"); // #363 基线 = 仓库 server-v27.mjs（#362 版，sha256 6592e964…）

const html = fs.readFileSync(UI_FILE, "utf8");
const baseHtml = fs.readFileSync(BASE_FILE, "utf8");
const serverSrc = fs.readFileSync(SERVER_FILE, "utf8");
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
assert.ok(scriptMatch, "内联 script 块可抽出");
const script = scriptMatch[1];

// ---------- A. 抽纯函数进沙箱 ----------
function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith("const " + name + " = "));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf("function " + name + "(");
  if (start < 0) return null;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const constParts = ["TPL_MEMBERS", "LIVENESS_SILENT_MS"].map((n) => extractConst(script, n));
const fnParts = ["isDispatchPausedMember", "isSilentMember", "memberOptionLabel",
  "reassignTargetLabel", "tplMemberPosition", "tplVisibleMembers", "tplDefaultMember"]
  .map((n) => extractFn(script, n));
assert.ok(constParts.every(Boolean) && fnParts.every(Boolean),
  "纯函数可抽出（isDispatchPausedMember/isSilentMember/memberOptionLabel/reassignTargetLabel/tplMemberPosition/tplVisibleMembers/tplDefaultMember）");
const sandbox = new Function([
  "let state = null;",
  "let tplProfiles = null;",
  "let tplFilter = {};",
  'let profilePositions = ["财务", "技术", "管理", "秘书", "宣发"];',
  ...constParts, ...fnParts,
  "return { isDispatchPausedMember, isSilentMember, memberOptionLabel, reassignTargetLabel, tplMemberPosition, tplVisibleMembers, tplDefaultMember, setState(v){ state = v; }, setProfiles(p){ tplProfiles = p; } };",
].join("\n"))();

const NOW = new Date().toISOString();
const SILENT_AGO = new Date(Date.now() - 45 * 60 * 1000).toISOString();
function agentsState(pausedNames) {
  return { agents: [
    { name: "worker-01", lastSeenAt: NOW, dispatchPaused: pausedNames.includes("worker-01") },
    { name: "worker-02", lastSeenAt: NOW, dispatchPaused: pausedNames.includes("worker-02") },
    { name: "worker-03", lastSeenAt: SILENT_AGO, dispatchPaused: pausedNames.includes("worker-03") },
  ] };
}

// ---------- A1. 停派判断 ----------
test("A1 停派判断：读 state.agents 的 dispatchPaused，缺失/未知成员按未停派", () => {
  sandbox.setState(agentsState(["worker-02"]));
  assert.equal(sandbox.isDispatchPausedMember("worker-02"), true);
  assert.equal(sandbox.isDispatchPausedMember("worker-01"), false);
  assert.equal(sandbox.isDispatchPausedMember("nobody"), false);
  sandbox.setState(null);
  assert.equal(sandbox.isDispatchPausedMember("worker-02"), false);
  sandbox.setState({ agents: [{ name: "worker-01" }] }); // 老数据无该字段
  assert.equal(sandbox.isDispatchPausedMember("worker-01"), false);
});

// ---------- A2. 派发下拉标注 ----------
test("A2 派发下拉标注：停派成员注「停派中」，静默成员注「离线」，在岗成员无后缀", () => {
  sandbox.setState(agentsState(["worker-02"]));
  assert.equal(sandbox.memberOptionLabel("worker-02"), "worker-02（停派中）");
  assert.equal(sandbox.memberOptionLabel("worker-01"), "worker-01");
  assert.equal(sandbox.memberOptionLabel("worker-03"), "worker-03（离线）");
  sandbox.setState({ agents: [
    { name: "worker-02", lastSeenAt: SILENT_AGO, dispatchPaused: true },
  ] });
  assert.equal(sandbox.memberOptionLabel("worker-02"), "worker-02（停派中）"); // 停派优先于离线
});

// ---------- A3. 改派下拉标注 ----------
test("A3 改派下拉标注：停派成员注「停派中」，其余只显示名字", () => {
  sandbox.setState(agentsState(["worker-02"]));
  assert.equal(sandbox.reassignTargetLabel("worker-02"), "worker-02（停派中）");
  assert.equal(sandbox.reassignTargetLabel("worker-01"), "worker-01");
});

// ---------- A4. 默认派发目标跳过停派成员 ----------
test("A4 默认派发目标：无职位模板默认首位未停派成员，全停派返回 null", () => {
  sandbox.setState(agentsState(["worker-02"]));
  sandbox.setProfiles(null);
  assert.equal(sandbox.tplDefaultMember(null, ["worker-01", "worker-02"]), "worker-01");
  assert.equal(sandbox.tplDefaultMember({ position: "" }, ["worker-02", "worker-01"]), "worker-01");
  sandbox.setState(agentsState(["worker-01", "worker-02"]));
  assert.equal(sandbox.tplDefaultMember(null, ["worker-01", "worker-02"]), null);
});
test("A4b 默认派发目标：带职位模板优先该职位未停派成员，该职位全停派返回 null", () => {
  sandbox.setState(agentsState(["worker-02"]));
  sandbox.setProfiles([
    { name: "worker-01", position: "技术" },
    { name: "worker-02", position: "技术" },
  ]);
  assert.equal(
    sandbox.tplDefaultMember({ position: "技术" }, ["worker-01", "worker-02"]), "worker-01");
  sandbox.setState(agentsState(["worker-01", "worker-02"]));
  assert.equal(
    sandbox.tplDefaultMember({ position: "技术" }, ["worker-01", "worker-02"]), null);
  // 全员里没有该职位成员时同样返回 null（原有行为不变）
  sandbox.setState(agentsState([]));
  sandbox.setProfiles([{ name: "worker-01", position: "财务" }]);
  assert.equal(
    sandbox.tplDefaultMember({ position: "技术" }, ["worker-01"]), null);
});

// ---------- A5. 结构与接线 ----------
test("A5 总览卡片：停派成员加 amber「停派中」标记，成员照常显示不隐藏", () => {
  assert.ok(script.includes("const pauseTag = a.dispatchPaused ? '<span class=\"pill amber\">停派中</span>' : '';"),
    "renderAgents 有 pauseTag");
  assert.ok(script.includes("${posTag}${pauseTag}<br>"), "pauseTag 接在职位徽标后");
  assert.ok(!script.includes("filter((a) => !a.dispatchPaused)"), "总览不过滤停派成员");
});
test("A5b 详情页开关：页头有停派标记与暂停/恢复按钮，点按钮调开关接口", () => {
  assert.ok(script.includes("${m.dispatchPaused ? ' <span class=\"pill amber\">停派中</span>' : ''}"),
    "详情页头有停派标记");
  assert.ok(script.includes('<button class="pbtn" id="dp-toggle">'), "详情页有开关按钮");
  assert.ok(script.includes("${m.dispatchPaused ? '恢复派活' : '暂停派活'}"), "按钮文案随状态切换");
  assert.ok(script.includes("fetch('/api/member/dispatch-pause'"), "开关调 POST /api/member/dispatch-pause");
  assert.ok(script.includes("body: JSON.stringify({ name, paused, by: 'console' })"), "开关入参含 name/paused");
  assert.ok(script.includes("dpBtn.onclick = () => toggleDispatchPause(m.name || detailMember, !m.dispatchPaused);"),
    "开关按钮翻转当前状态");
});
test("A5c 派发界面置灰：模板与改派下拉的停派选项带 disabled，陈旧选择提交前拦截", () => {
  const disabled = "isDispatchPausedMember(m) ? ' disabled' : ''";
  assert.ok(script.includes(disabled), "模板下拉停派选项 disabled");
  assert.ok(script.includes("isDispatchPausedMember(n) ? ' disabled' : ''"), "改派下拉停派选项 disabled");
  assert.ok(script.includes("if (sel && isDispatchPausedMember(sel)) { sel = ''; delete tplMember[t.id]; }"),
    "已选成员停派后清除选择");
  assert.ok(script.includes("if (isDispatchPausedMember(member)) { setMsg('该成员已暂停派活，无法派发'); return; }"),
    "模板派发提交前拦截停派成员");
  assert.ok(script.includes("if (isDispatchPausedMember(target)) { msg.textContent = '该成员已暂停派活，无法改派。'; return; }"),
    "手动改派提交前拦截停派成员");
});

// ---------- A6. 语法 ----------
test("A6 内联 JS 与服务端 JS 语法通过", () => {
  const tmpJs = path.join(HERE, ".inline-check.dispatch-pause.tmp.js");
  fs.writeFileSync(tmpJs, script);
  try {
    const chk = spawnSync("node", ["--check", tmpJs], { encoding: "utf8" });
    assert.equal(chk.status, 0, chk.stderr || "");
  } finally { fs.unlinkSync(tmpJs); }
  const chkSrv = spawnSync("node", ["--check", SERVER_FILE], { encoding: "utf8" });
  assert.equal(chkSrv.status, 0, chkSrv.stderr || "");
});

// ---------- A7. diff 范围：每处新增 hunk 都与停派开关相关 ----------
test("A7 diff 范围：服务端与界面相对基线的新增 hunk 全部含停派开关关键字", () => {
  const kw = /#363|dispatchPaused|dispatch-pause|停派中|member-dispatch-paused|dp-toggle|isDispatchPaused|toggleDispatchPause|reassignTargetLabel|pauseTag|paused/;
  for (const [file, base] of [[UI_FILE, BASE_FILE], [SERVER_FILE, SERVER_BASE_FILE]]) {
    const d = spawnSync("diff", ["-U0", base, file], { encoding: "utf8" });
    assert.ok(d.status === 0 || d.status === 1, "diff 可执行：" + file);
    const hunks = d.stdout.split(/^@@.*$/m).slice(1);
    assert.ok(hunks.length > 0, "相对基线有改动：" + file);
    for (const h of hunks) {
      const added = h.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
      assert.ok(added.length > 0, "hunk 有新增行：" + file);
      assert.ok(added.some((l) => kw.test(l)),
        "新增 hunk 含停派开关关键字：" + file + " —— " + added.slice(0, 3).join(" / "));
    }
  }
});

// ---------- B. 真实服务端 ----------
// 端口分配走共用 helper（任务 #740）：EADDRINUSE 重选重试，见 stub_ports.mjs。
let { PORT, BASE, BUS_PORT } = pickPorts();
const CREATED_AGO = new Date(Date.now() - 20 * 60 * 1000).toISOString();
const DATA = {
  seq: 12,
  agents: [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: SILENT_AGO },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
  ],
  tasks: [
    { id: 11, title: "待改派任务", body: "改派正文", assignee: "worker-01", claimedBy: null,
      status: "queued", createdAt: "2026-11-30T09:00:00.000Z", updatedAt: "2026-11-30T09:00:00.000Z" },
    { id: 12, title: "另一待改派任务", body: "另一正文", assignee: "worker-02", claimedBy: null,
      status: "queued", createdAt: "2026-11-30T09:00:00.000Z", updatedAt: "2026-11-30T09:00:00.000Z" },
    { id: 21, title: "静默成员的排队任务", body: "等改派", assignee: "worker-03", claimedBy: null,
      status: "queued", createdAt: CREATED_AGO, updatedAt: CREATED_AGO },
  ],
  messages: [], events: [], files: {},
};

const busCalls = [];
let nextTaskId = 99;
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
    if (name === "bus_create_task") {
      result = { content: [{ text: JSON.stringify({
        id: nextTaskId, task: { id: nextTaskId },
        title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }) }] };
      nextTaskId += 1;
    } else {
      result = { content: [{ text: JSON.stringify({ ok: true }) }] };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-dispatch-pause-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const pauseFile = path.join(tmp, "dispatch-pause.json");

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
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
async function auditList() {
  const r = await req("GET", "/api/audit");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(Array.isArray(r.json.audit), JSON.stringify(r.json));
  return r.json.audit;
}
function auditCount(action) {
  return auditList().then((l) => l.filter((e) => e.action === action).length);
}

before(async () => {
  // 桩服务监听失败 EADDRINUSE 时重选全部端口再试（任务 #740）。
  await listenStubsWithRetry([bus],
    () => ({ PORT, BUS_PORT }),
    (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.writeFileSync(path.join(tmp, "fleet-ws-token.txt"), "fake-fleet-ws-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.copyFileSync(SERVER_FILE, path.join(tmp, "server-v27.mjs"));
  fs.copyFileSync(UI_FILE, path.join(tmp, "console.html"));
  child = spawn(process.execPath, [path.join(tmp, "server-v27.mjs")], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN_FILE: path.join(tmp, "fleet-ws-token.txt"),
      FLEET_WS_URL: "http://127.0.0.1:1/", // 诊断快照写 fleet-ws：指到关闭端口，失败快且不阻断改派
      AUTO_REASSIGN_INTERVAL_MS: "3600000" }, // 关掉 4 分钟定时自动改派，测试手动触发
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

// ---------- B1. 基线：未停派 ----------
test("B1 基线：/api/state 与 /api/member 的 dispatchPaused 初始为 false", async () => {
  const st = await req("GET", "/api/state");
  assert.equal(st.status, 200, JSON.stringify(st.json));
  for (const a of st.json.agents) assert.equal(a.dispatchPaused, false, a.name);
  const m = await req("GET", "/api/member?name=worker-02");
  assert.equal(m.status, 200, JSON.stringify(m.json));
  assert.equal(m.json.member.dispatchPaused, false);
  assert.equal(fs.existsSync(pauseFile), false); // 未操作过，不建文件
});

// ---------- B2. 暂停：持久化 + 两端接口 + 审计 ----------
test("B2 暂停 worker-02：200，dispatch-pause.json 落盘，两端接口带标记，记审计", async () => {
  const r = await req("POST", "/api/member/dispatch-pause",
    { name: "worker-02", paused: true, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.name, "worker-02");
  assert.equal(r.json.dispatchPaused, true);
  assert.ok(r.json.pausedAt, JSON.stringify(r.json));
  assert.equal(r.json.by, "chovy");
  const saved = JSON.parse(fs.readFileSync(pauseFile, "utf8"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, "worker-02");
  assert.equal(saved[0].by, "chovy");
  const st = await req("GET", "/api/state");
  assert.equal(st.json.agents.find((a) => a.name === "worker-02").dispatchPaused, true);
  assert.equal(st.json.agents.find((a) => a.name === "worker-01").dispatchPaused, false);
  assert.ok(st.json.agents.find((a) => a.name === "worker-02"), "停派成员仍在成员墙");
  const m = await req("GET", "/api/member?name=worker-02");
  assert.equal(m.json.member.dispatchPaused, true);
  const audit = await auditList();
  assert.ok(audit.some((e) => e.action === "member.dispatch-paused"
    && e.target === "member:worker-02"), JSON.stringify(audit.slice(0, 3)));
});

// ---------- B3. 幂等：重复暂停不重复记审计 ----------
test("B3 重复暂停同一成员：200 且不重复记审计", async () => {
  const before = await auditCount("member.dispatch-paused");
  const r = await req("POST", "/api/member/dispatch-pause",
    { name: "worker-02", paused: true, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.dispatchPaused, true);
  assert.equal(await auditCount("member.dispatch-paused"), before);
});

// ---------- B4. 校验 ----------
test("B4 开关校验：未知成员、非布尔 paused、缺 name 均回 400", async () => {
  for (const body of [
    { name: "nobody", paused: true },
    { name: "worker-01", paused: "yes" },
    { paused: true },
    { name: "worker-01" },
  ]) {
    const r = await req("POST", "/api/member/dispatch-pause", body);
    assert.equal(r.status, 400, JSON.stringify(body) + " -> " + JSON.stringify(r.json));
  }
});

// ---------- B5. 模板派发：停派 409，不建任务；未停派 200 ----------
test("B5 模板派发：停派成员 409 且不调 bus_create_task，未停派成员 200", async () => {
  const tpl = await req("POST", "/api/templates",
    { name: "tpl-pause", title: "派发测试", body: "正文无占位符" });
  assert.equal(tpl.status, 200, JSON.stringify(tpl.json));
  const tplId = tpl.json.id;
  const mark = busCalls.length;
  const bad = await req("POST", `/api/templates/${tplId}/dispatch`, { agent: "worker-02" });
  assert.equal(bad.status, 409, JSON.stringify(bad.json));
  assert.equal(bad.json.error, "member-dispatch-paused");
  assert.ok(bad.json.reason.includes("已暂停派活"), JSON.stringify(bad.json));
  assert.equal(busCalls.slice(mark).filter((c) => c.name === "bus_create_task").length, 0);
  const audit = await auditList();
  assert.ok(audit.some((e) => e.action === "task.dispatch-refused"
    && e.target === `template:${tplId}`), JSON.stringify(audit.slice(0, 3)));
  const ok = await req("POST", `/api/templates/${tplId}/dispatch`, { agent: "worker-01" });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.assignee, "worker-01");
  assert.ok(Number.isInteger(ok.json.taskId), JSON.stringify(ok.json));
});

// ---------- B6. 手动改派：停派 409，不留言不取消不建任务；未停派 200 ----------
test("B6 手动改派：改派给停派成员 409 且无任何中转写调用，改派给未停派成员 200", async () => {
  const mark = busCalls.length;
  const bad = await req("POST", "/api/tasks/11/reassign",
    { agent: "worker-02", reason: "改派给停派成员应被拒", by: "chovy" });
  assert.equal(bad.status, 409, JSON.stringify(bad.json));
  assert.equal(bad.json.error, "member-dispatch-paused");
  assert.ok(bad.json.reason.includes("已暂停派活"), JSON.stringify(bad.json));
  assert.deepEqual(busCalls.slice(mark).map((c) => c.name), []);
  const ok = await req("POST", "/api/tasks/12/reassign",
    { agent: "worker-01", reason: "改派给未停派成员", by: "chovy" });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.assignee, "worker-01");
  assert.equal(ok.json.oldTaskId, 12);
  const calls = busCalls.slice(mark).map((c) => c.name);
  assert.deepEqual(calls, ["bus_comment_task", "bus_cancel_task", "bus_create_task"],
    JSON.stringify(calls));
});

// ---------- B7. 恢复：取消停派，文件清空，审计 ----------
test("B7 恢复 worker-02：200，dispatch-pause.json 清空，两端标记回 false，记审计", async () => {
  const r = await req("POST", "/api/member/dispatch-pause",
    { name: "worker-02", paused: false, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.dispatchPaused, false);
  assert.equal(r.json.pausedAt, null);
  assert.deepEqual(JSON.parse(fs.readFileSync(pauseFile, "utf8")), []);
  const st = await req("GET", "/api/state");
  assert.equal(st.json.agents.find((a) => a.name === "worker-02").dispatchPaused, false);
  const m = await req("GET", "/api/member?name=worker-02");
  assert.equal(m.json.member.dispatchPaused, false);
  const audit = await auditList();
  assert.ok(audit.some((e) => e.action === "member.dispatch-resumed"
    && e.target === "member:worker-02"), JSON.stringify(audit.slice(0, 3)));
});

// ---------- B8. 自动改派候选排除停派成员 ----------
test("B8 自动改派：仅剩的在岗候选全停派时只告警不改派，恢复一人后改派给该人", async () => {
  // 任务 #21：指派给静默 45 分钟的 worker-03，排队 20 分钟，满足自动改派条件。
  // 在岗候选只有 worker-01 与 worker-02（worker-03 本人排除在外）。
  await req("POST", "/api/member/dispatch-pause", { name: "worker-01", paused: true, by: "chovy" });
  await req("POST", "/api/member/dispatch-pause", { name: "worker-02", paused: true, by: "chovy" });
  const mark = busCalls.length;
  const r1 = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  assert.equal(r1.json.reassigned, 0, JSON.stringify(r1.json));
  assert.ok(r1.json.results.some((x) => x.taskId === 21 && x.outcome === "alert-only"),
    JSON.stringify(r1.json));
  assert.equal(busCalls.slice(mark).filter((c) => c.name === "bus_create_task").length, 0);
  // 恢复 worker-02（worker-01 仍停派）：再跑一次，应改派给 worker-02 而非 worker-01。
  await req("POST", "/api/member/dispatch-pause", { name: "worker-02", paused: false, by: "chovy" });
  const r2 = await req("POST", "/api/auto-reassign/run", {});
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.reassigned, 1, JSON.stringify(r2.json));
  const done = r2.json.results.find((x) => x.taskId === 21);
  assert.ok(done && done.outcome === "reassigned", JSON.stringify(r2.json));
  assert.equal(done.to, "worker-02");
  const create = busCalls.slice(mark).find((c) => c.name === "bus_create_task");
  assert.ok(create, JSON.stringify(busCalls.slice(mark)));
  assert.equal(create.args.assignee, "worker-02");
});
