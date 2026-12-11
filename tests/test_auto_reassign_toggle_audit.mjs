// test_auto_reassign_toggle_audit.mjs — 自动改派开关切换记审计测试（任务 #795）。
// 基线 server-v96.mjs -> 改后 server-audit-toggle.mjs（只加 toggle 审计、
// GET /api/auto-reassign 只读 mtime 字段与轮检开关状态项，见 README-795.md）。
// 用临时目录跑真实改后服务端：起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 不碰真中转（GHOSTBUS_MCP_URL 指一个无监听端口，心跳失败只记日志）、
// 不碰真 fleet-ws、不联网、不动现网文件；定时器用 AUTO_REASSIGN_INTERVAL_MS
// 压到 1 小时，避免测试中途触发改派。
// 轮检两项（开关关时 FAIL、开时 PASS）用内联 Python 驱动调改后 round_check2.py
// 的 check_auto_reassign_toggle（桩 transport 只 GET 真实服务端的
// /api/auto-reassign，不跑其余九项、不碰真中转/A7A）。
// 覆盖：1 toggle 成功后 audit.json 出现条目（含 actor、新值、时间）；
// 2 条目经 GET /api/audit 可见；3 指定 enabled 切回开记新值 true，
//   且 GET /api/auto-reassign 的 mtime 与磁盘 auto_reassign.json 一致；
// 4 toggle 失败（非法 JSON，400）不记审计；
// 5 开关关时轮检该项 FAIL 且输出含 auto_reassign.json 的 mtime；
// 6 开关开时轮检该项 PASS；7 审计条目字段齐全（at/actor/action/target/detail）；
// 8 连续两次 toggle 各记一条审计，不互相覆盖。
// 运行：node --test tests/test_auto_reassign_toggle_audit.mjs
// （服务端默认取 tests/ 上一级的 server-audit-toggle.mjs，
//   SERVER_UNDER_TEST 环境变量可指定另一服务端文件，如基线 server-v96.mjs：
//   同套测试在 v96 上用例 1/2/3/5/7/8 应失败（无 toggle 审计、无 mtime 字段）；
//   轮检脚本默认取 tests/ 上一级的 round_check2-toggle-check.py，
//   ROUND_CHECK2_PY 环境变量可指定另一轮检文件，如基线 round_check2.py：
//   用例 5/6 应失败（无 check_auto_reassign_toggle）。）
// （node:test，无外部依赖；轮检驱动用系统 python3。）
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---- 端口分配（stub_ports.mjs 同款做法的内联版：随机取、探查空闲再用） ----
function pickPort(base, span = 9999) {
  return base + Math.floor(Math.random() * span);
}
function probeFree(port) {
  return new Promise((resolve) => {
    const probe = http.createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });
}
async function pickFreePort(base, attempts = 5) {
  for (let i = 0; i < attempts; i++) {
    const port = pickPort(base);
    if (await probeFree(port)) return port;
  }
  throw new Error(`EADDRINUSE: ${attempts} 次重选均撞上占用端口（基址 ${base}）`);
}

let PORT = 0;
let BUS_PORT = 0;
let WS_PORT = 0;
let BASE = "";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-795-toggle-audit-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const autoFile = path.join(tmp, "auto_reassign.json");
const auditFile = path.join(tmp, "audit.json");
const serverFile = path.join(tmp, "server-under-test.mjs");
const driverFile = path.join(tmp, "toggle_check_driver.py");
let child = null;
let childLog = "";

function resolveServerSource() {
  if (process.env.SERVER_UNDER_TEST) return process.env.SERVER_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "server-audit-toggle.mjs"),
    path.join(HERE, "server-audit-toggle.mjs"),
    path.join(HERE, "..", "server.mjs"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("server-audit-toggle.mjs not found next to tests/");
}
function resolveRoundCheck() {
  if (process.env.ROUND_CHECK2_PY) return process.env.ROUND_CHECK2_PY;
  for (const cand of [
    path.join(HERE, "..", "round_check2-toggle-check.py"),
    path.join(HERE, "round_check2-toggle-check.py"),
    path.join(HERE, "..", "round_check2.py"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("round_check2-toggle-check.py not found next to tests/");
}

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
}
async function reqRaw(method, p, rawBody) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: rawBody,
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON 体 */ }
  return { status: r.status, text, json };
}
async function auditViaApi() {
  const r = await req("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.audit;
}
function auditFromFile() {
  try {
    const v = JSON.parse(fs.readFileSync(auditFile, "utf8"));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function toggleEntries() {
  return auditFromFile().filter((e) => e.action === "auto-reassign.toggle");
}
function fileMtime() {
  return fs.statSync(autoFile).mtime.toISOString();
}
function runToggleCheck() {
  return new Promise((resolve, reject) => {
    execFile("python3",
      [driverFile, resolveRoundCheck(), `http://127.0.0.1:${BUS_PORT}`,
        BASE, `http://127.0.0.1:${WS_PORT}`],
      { timeout: 30000 },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(`轮检驱动失败: ${err.message}\nstdout: ${stdout}\nstderr: ${stderr}`));
          return;
        }
        try { resolve(JSON.parse(stdout)); }
        catch (e) { reject(new Error(`轮检驱动输出非 JSON: ${stdout} / ${stderr}`)); }
      });
  });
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
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_CONSOLE_HOST: "127.0.0.1",
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      FLEET_WS_TOKEN: "stub-ws-token",
      FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}/`,
      AUTO_REASSIGN_INTERVAL_MS: "3600000",
      CONSOLE_WRITE_AUTH: "off",
      CONSOLE_RATE_LIMIT_MAX: "100000" /* #952: 写限速(#904)默认 10/min 会把夹具连打的 run 挡成 429，限速本身由 904 件专测 */ /* #952: 写鉴权(#808)后旧夹具未带令牌会 401，与被测逻辑无关，仿 904 关鉴权 */ },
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

before(async () => {
  PORT = await pickFreePort(21000);
  BUS_PORT = await pickFreePort(22000);
  WS_PORT = await pickFreePort(23000);
  BASE = `http://127.0.0.1:${PORT}`;
  fs.writeFileSync(dataFile, JSON.stringify(
    { seq: 0, agents: [], tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "stub-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  fs.writeFileSync(autoFile, JSON.stringify({
    enabled: true, reassigned: {}, autoCreated: [], alerted: {}, history: [],
    inquiries: {}, progress: {},
  }, null, 2));
  // v96 起服务端 import 同目录的 server-usage-nudge-writeback.mjs，须一并拷入。
  const serverSrc = resolveServerSource();
  const sibling = path.join(path.dirname(serverSrc),
    "server-usage-nudge-writeback.mjs");
  if (!fs.existsSync(sibling)) {
    throw new Error(`server-usage-nudge-writeback.mjs 缺失：${sibling}（与服务端同目录）`);
  }
  fs.copyFileSync(serverSrc, serverFile);
  fs.copyFileSync(sibling, path.join(tmp, "server-usage-nudge-writeback.mjs"));
  // 轮检驱动：只调 check_auto_reassign_toggle，桩 transport 只 GET 真实服务端。
  fs.writeFileSync(driverFile, `import importlib.util, json, sys, urllib.request
spec = importlib.util.spec_from_file_location("rc2", sys.argv[1])
rc2 = importlib.util.module_from_spec(spec); spec.loader.exec_module(rc2)
class T:
    def get_json(self, url, headers=None):
        req = urllib.request.Request(url, headers=headers or {})
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read().decode())
    def mcp(self, *a, **k):
        raise rc2.CannotRun("stub mcp unused")
    def tcp_connect(self, *a, **k):
        return (True, 0)
c = rc2.Checker(T(), sys.argv[2], sys.argv[3], sys.argv[4], "k", "t", "w")
ok, detail = c.check_auto_reassign_toggle()
print(json.dumps({"ok": ok, "detail": detail}, ensure_ascii=False))
`);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("1 toggle 成功（空 body 翻转）后 audit.json 出现条目：actor、新值、时间俱全", async () => {
  const before = toggleEntries().length;
  const r = await req("POST", "/api/auto-reassign/toggle", { by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.enabled, false);
  const entries = toggleEntries();
  assert.equal(entries.length, before + 1, "只多一条 toggle 审计");
  const e = entries[entries.length - 1];
  assert.equal(e.action, "auto-reassign.toggle");
  assert.equal(e.target, "auto-reassign");
  assert.equal(e.actor, "chovy");
  assert.match(String(e.detail), /enabled=false/);
  assert.match(String(e.detail), /关闭/);
  const at = Date.parse(e.at);
  assert.ok(Number.isFinite(at), `at 须为 ISO 时间：${e.at}`);
  assert.ok(Math.abs(Date.now() - at) < 120000, `at 须为当前时间附近：${e.at}`);
});

test("2 toggle 审计条目经 GET /api/audit 可见", async () => {
  const list = await auditViaApi();
  const found = list.filter((a) => a.action === "auto-reassign.toggle");
  assert.ok(found.length >= 1, "审计接口里应有 toggle 条目");
  const e = found[0];
  assert.equal(e.target, "auto-reassign");
  assert.equal(e.actor, "chovy");
  assert.match(String(e.detail), /enabled=false/);
  assert.ok(Number.isFinite(Date.parse(e.at)), `at 须为 ISO 时间：${e.at}`);
});

test("3 指定 enabled=true 切回开：审计记新值 true；GET mtime 与磁盘一致", async () => {
  const r = await req("POST", "/api/auto-reassign/toggle",
    { enabled: true, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.enabled, true);
  const entries = toggleEntries();
  const e = entries[entries.length - 1];
  assert.equal(e.actor, "chovy");
  assert.match(String(e.detail), /enabled=true/);
  assert.match(String(e.detail), /开启/);
  const g = await req("GET", "/api/auto-reassign");
  assert.equal(g.status, 200, JSON.stringify(g.json));
  assert.equal(g.json.enabled, true);
  assert.equal(g.json.mtime, fileMtime(), "GET mtime 须等于磁盘文件 mtime");
});

test("4 toggle 失败（非法 JSON，400）不记审计", async () => {
  const before = toggleEntries().length;
  const r = await reqRaw("POST", "/api/auto-reassign/toggle", "{not json");
  assert.equal(r.status, 400, `非法 JSON 应回 400，实得 ${r.status}：${r.text}`);
  assert.equal(toggleEntries().length, before, "失败 toggle 不得多审计条目");
  const g = await req("GET", "/api/auto-reassign");
  assert.equal(g.json.enabled, true, "失败 toggle 不得改开关");
});

test("5 开关关时轮检该项 FAIL 且输出含 auto_reassign.json 的 mtime", async () => {
  const r = await req("POST", "/api/auto-reassign/toggle",
    { enabled: false, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.enabled, false);
  const mtime = fileMtime();
  const out = await runToggleCheck();
  assert.equal(out.ok, false, `开关关时轮检应 FAIL：${JSON.stringify(out)}`);
  assert.equal(out.detail["auto_reassign.json_mtime"], mtime,
    "FAIL 输出的 mtime 须等于 auto_reassign.json 的 mtime");
  assert.match(JSON.stringify(out), /auto_reassign\.json/,
    "FAIL 输出须写明 auto_reassign.json");
});

test("6 开关开时轮检该项 PASS", async () => {
  const r = await req("POST", "/api/auto-reassign/toggle",
    { enabled: true, by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.enabled, true);
  const out = await runToggleCheck();
  assert.equal(out.ok, true, `开关开时轮检应 PASS：${JSON.stringify(out)}`);
  assert.equal(out.detail.enabled, true);
  assert.equal(out.detail["auto_reassign.json_mtime"], fileMtime());
});

test("7 审计条目字段齐全（at/actor/action/target/detail）", () => {
  const entries = toggleEntries();
  assert.ok(entries.length >= 3, `至少应有 3 条 toggle 审计，实得 ${entries.length}`);
  for (const e of entries) {
    for (const f of ["at", "actor", "action", "target", "detail"]) {
      assert.equal(typeof e[f], "string", `条目缺字段 ${f}：${JSON.stringify(e)}`);
      assert.ok(e[f].length > 0, `条目字段 ${f} 为空：${JSON.stringify(e)}`);
    }
    assert.ok(Number.isFinite(Date.parse(e.at)), `at 须为 ISO 时间：${e.at}`);
    assert.match(e.detail, /enabled=(true|false)/, "detail 须写开关新值");
  }
});

test("8 连续两次 toggle 各记一条审计，不互相覆盖", async () => {
  const before = toggleEntries();
  const r1 = await req("POST", "/api/auto-reassign/toggle",
    { enabled: false, by: "chovy" });
  assert.equal(r1.json.enabled, false);
  const r2 = await req("POST", "/api/auto-reassign/toggle",
    { enabled: true, by: "chovy" });
  assert.equal(r2.json.enabled, true);
  const afterEntries = toggleEntries();
  assert.equal(afterEntries.length, before.length + 2, "两次 toggle 应多两条审计");
  const [e1, e2] = afterEntries.slice(-2);
  assert.match(String(e1.detail), /enabled=false/);
  assert.match(String(e2.detail), /enabled=true/);
  assert.notEqual(e1.at, e2.at, "两条审计时间应不同");
});
