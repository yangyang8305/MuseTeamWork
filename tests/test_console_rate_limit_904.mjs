// 任务 #904 新测试：控制台写接口尝试限速（429＋审计）
// 用法（总管独立复跑）：在 task-904/ 目录下执行
//   node tests/test_console_rate_limit_904.mjs
// 基线对照：CONSOLE_SERVER_FILE=<基线 server.mjs 路径> node tests/test_console_rate_limit_904.mjs
//   （同一套测试对基线 v112 应至少 3 项失败：限速导出缺失、第 11 次不回 429、
//    无 write.rate-limit 审计等。交付版应全过。）
// 只依赖同目录上级 server.mjs；服务端在临时目录中以随机空闲端口启动
// （127.0.0.1），数据/审计/工作区均为夹具，不碰现网、不连中转
// （中转/fleet-ws 地址指向 127.0.0.1:9 立即拒绝），不用现网令牌
// （写鉴权 CONSOLE_WRITE_AUTH=off，限速在鉴权之前判定、不依赖令牌）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TASK_DIR = path.dirname(HERE);
const CONSOLE_SERVER = path.join(TASK_DIR, "console", "server.mjs");
const SERVER_FILE = process.env.CONSOLE_SERVER_FILE
  ? path.resolve(process.env.CONSOLE_SERVER_FILE)
  : (fs.existsSync(CONSOLE_SERVER) ? CONSOLE_SERVER : path.join(TASK_DIR, "server.mjs"));

const STUB_WRITEBACK = `export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }
export function writeUsageFile() {}
export function isUsageStale(){return false}
export function parseUsageResetMs(){return NaN}
`;
const NOW_ISO = new Date().toISOString();
const FIXTURE_DATA = JSON.stringify({ agents: [{ name: "worker-01", role: "worker",
  lastSeenAt: NOW_ISO, joinedAt: NOW_ISO }],
  tasks: [], messages: [], events: [], files: {}, seq: 0 });

// 全部 34 个写接口（方法＋路径）：W1–W29（WRITE_ROUTES，W29=/api/message/send，#945 新增）
// ＋ #998 终端 /api/terminal/run、#999 文件删除/重命名两条（均入 WRITE_ROUTES 自动进限速清单）
// ＋ ws/trash 两条。#1007 同步：旧期望 31 过期，现网 routes=34。
const WRITE_ROUTES_34 = [
  ["POST", "/api/review"], ["POST", "/api/review/bulk"],
  ["POST", "/api/review/owner-decision"], ["POST", "/api/gate/1/release"],
  ["POST", "/api/channel/send"], ["POST", "/api/channel/x/thread/1/reply"],
  ["POST", "/api/auto-reassign/toggle"], ["POST", "/api/auto-reassign/run"],
  ["POST", "/api/usage/nudge"], ["POST", "/api/usage/auto-nudge/run"],
  ["POST", "/api/claim-silence-nudge/run"], ["POST", "/api/alerts/silence"],
  ["DELETE", "/api/alerts/silence"], ["POST", "/api/alerts/clear"],
  ["POST", "/api/member/dispatch-pause"], ["POST", "/api/profiles"],
  ["POST", "/api/soul"], ["POST", "/api/soul/dispatch"],
  ["POST", "/api/soul/receipt"], ["POST", "/api/avatar"],
  ["POST", "/api/templates"], ["DELETE", "/api/templates"],
  ["PATCH", "/api/templates/1"], ["POST", "/api/templates/1/dispatch"],
  ["POST", "/api/tasks/bulk"], ["POST", "/api/tasks/1/reassign"],
  ["POST", "/api/ws/upload"], ["POST", "/api/ws/cleanup"],
  ["POST", "/api/message/send"], ["POST", "/api/terminal/run"],
  ["POST", "/api/ws/delete"], ["POST", "/api/ws/rename"],
  ["POST", "/api/ws/trash/restore"], ["DELETE", "/api/ws/trash"],
];

let failures = 0, passes = 0;
function check(name, ok, detail) {
  if (ok) { passes++; console.log(`PASS ${name}`); }
  else { failures++; console.log(`FAIL ${name}${detail ? " — " + detail : ""}`); }
}

function makeRunDir(serverSrc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "console-904-"));
  fs.writeFileSync(path.join(dir, "server.mjs"), serverSrc);
  fs.writeFileSync(path.join(dir, "server-usage-nudge-writeback.mjs"), STUB_WRITEBACK);
  fs.writeFileSync(path.join(dir, "console.html"), "<!doctype html><html><body>stub</body></html>");
  fs.writeFileSync(path.join(dir, "ghostbus-data.json"), FIXTURE_DATA);
  fs.mkdirSync(path.join(dir, "wsroot"));
  fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
  fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");
  fs.writeFileSync(path.join(dir, "fleet-ws-token.txt"), "test-fleet-ws-token");
  return dir;
}
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
async function startServer(dir, extraEnv = {}) {
  const port = await freePort();
  const logFile = fs.openSync(path.join(dir, "server.log"), "w");
  const child = spawn("node", ["server.mjs"], { cwd: dir, stdio: ["ignore", logFile, logFile],
    env: { ...process.env,
      FLEET_CONSOLE_PORT: String(port), FLEET_CONSOLE_HOST: "127.0.0.1",
      GHOSTBUS_DATA: path.join(dir, "ghostbus-data.json"),
      FLEET_WS_ROOT: path.join(dir, "wsroot"),
      FLEET_WS_URL: "http://127.0.0.1:9",
      GHOSTBUS_MCP_URL: "http://127.0.0.1:9/mcp",
      RELAY_KEY_FILE: path.join(dir, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(dir, "console-agent-token.txt"),
      FLEET_WS_TOKEN_FILE: path.join(dir, "fleet-ws-token.txt"),
      FLEET_CONSOLE_REVIEWS: path.join(dir, "reviews.json"),
      FLEET_CONSOLE_GATE_RELEASES: path.join(dir, "gate-releases.json"),
      CONSOLE_WRITE_AUTH: "off", ...extraEnv } });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try { const r = await fetch(base + "/", { signal: AbortSignal.timeout(2000) });
      if (r.status === 200) return { child, base, dir }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  const log = fs.readFileSync(path.join(dir, "server.log"), "utf8").slice(-2000);
  child.kill("SIGKILL");
  throw new Error(`server did not start: ${log}`);
}
async function stopServer(srv) {
  if (!srv) return;
  srv.child.kill("SIGTERM");
  await new Promise((r) => { srv.child.once("exit", r); setTimeout(r, 3000); });
}
async function req(base, method, p, body) {
  const headers = {};
  let b;
  if (body !== undefined) { headers["Content-Type"] = "application/json"; b = JSON.stringify(body); }
  const r = await fetch(base + p, { method, headers, body: b, signal: AbortSignal.timeout(10000) });
  return { status: r.status, text: await r.text(), retryAfter: r.headers.get("retry-after") };
}
function readAudit(dir) {
  try { const v = JSON.parse(fs.readFileSync(path.join(dir, "audit.json"), "utf8"));
    return Array.isArray(v) ? v : []; } catch { return []; }
}

// ---------- 单元检查（纯函数，不起服） ----------
const serverSrc = fs.readFileSync(SERVER_FILE, "utf8");
const unitDir = makeRunDir(serverSrc);
const unit = await import(path.join(unitDir, "server.mjs"));
const has = (n) => typeof unit[n] === "function";

check("U1 限速清单覆盖全部 34 个写接口、排除读接口",
  has("isRateLimitedWriteRoute")
  && WRITE_ROUTES_34.every(([m, p]) => unit.isRateLimitedWriteRoute(m, p))
  && unit.RATE_LIMIT_WRITE_ROUTES.length === 34
  && !unit.isRateLimitedWriteRoute("GET", "/api/review")
  && !unit.isRateLimitedWriteRoute("GET", "/api/alerts/silence")
  && !unit.isRateLimitedWriteRoute("GET", "/api/ws/trash")
  && !unit.isRateLimitedWriteRoute("GET", "/api/message/send")
  && !unit.isRateLimitedWriteRoute("POST", "/api/unknown")
  && !unit.isRateLimitedWriteRoute("OPTIONS", "/api/review"),
  has("isRateLimitedWriteRoute") ? `routes=${unit.RATE_LIMIT_WRITE_ROUTES?.length}` : "导出缺失");

check("U2 常量 RATE_LIMIT_MAX=30、RATE_LIMIT_WINDOW_MS=60000（#1495规格：实测峰值14/分钟，默认10改30）",
  unit.RATE_LIMIT_MAX === 30 && unit.RATE_LIMIT_WINDOW_MS === 60000,
  `${unit.RATE_LIMIT_MAX}/${unit.RATE_LIMIT_WINDOW_MS}`);

{
  // 第 10 次放行、第 11 次拒绝、429 判定带 retryAfterSec
  let ok = false, detail = "导出缺失";
  if (has("checkWriteRateLimit")) {
    const store = new Map(); const t0 = 1_000_000;
    const rs = Array.from({ length: 11 }, (_, i) =>
      unit.checkWriteRateLimit(store, "1.2.3.4", t0 + i * 1000, { max: 10, windowMs: 60000 }));
    ok = rs.slice(0, 10).every((r) => r.allowed) && rs[9].count === 10
      && !rs[10].allowed && rs[10].count === 11
      && Number.isInteger(rs[10].retryAfterSec) && rs[10].retryAfterSec >= 1
      && rs[10].retryAfterSec <= 60;
    detail = JSON.stringify(rs[10]);
  }
  check("U3 第 10 次放行、第 11 次拒绝且 retryAfterSec 为 1–60 整数秒", ok, detail);
}
{
  // 窗口过期后恢复放行（滑动窗口：最旧一条过期即腾位）
  let ok = false, detail = "导出缺失";
  if (has("checkWriteRateLimit")) {
    const store = new Map(); const t0 = 2_000_000;
    for (let i = 0; i < 10; i++)
      unit.checkWriteRateLimit(store, "1.2.3.4", t0 + i * 1000, { max: 10, windowMs: 60000 });
    const blocked = unit.checkWriteRateLimit(store, "1.2.3.4", t0 + 10000, { max: 10, windowMs: 60000 });
    const after = unit.checkWriteRateLimit(store, "1.2.3.4", t0 + 60001, { max: 10, windowMs: 60000 });
    ok = !blocked.allowed && after.allowed;
    detail = `blocked=${blocked.allowed} after=${after.allowed}`;
  }
  check("U4 窗口过期后恢复放行", ok, detail);
}
{
  // 不同地址互不影响；IPv4-mapped IPv6 与 IPv4 同桶
  let ok = false, detail = "导出缺失";
  if (has("checkWriteRateLimit") && has("normalizeRateLimitIp")) {
    const store = new Map(); const t0 = 3_000_000;
    for (let i = 0; i < 10; i++)
      unit.checkWriteRateLimit(store, "::ffff:1.2.3.4", t0 + i, { max: 10, windowMs: 60000 });
    const sameBucket = unit.checkWriteRateLimit(store, "1.2.3.4", t0 + 20, { max: 10, windowMs: 60000 });
    const other = unit.checkWriteRateLimit(store, "5.6.7.8", t0 + 20, { max: 10, windowMs: 60000 });
    ok = !sameBucket.allowed && other.allowed && other.count === 1
      && unit.normalizeRateLimitIp(" ::FFFF:1.2.3.4 ") === "1.2.3.4";
    detail = `same=${sameBucket.allowed} other=${other.allowed}`;
  }
  check("U5 不同地址互不影响、::ffff: 与 IPv4 同桶", ok, detail);
}
{
  // 环境变量覆盖阈值、非法值回退默认
  let ok = false, detail = "导出缺失";
  if (has("resolveRateLimitConfig")) {
    const a = unit.resolveRateLimitConfig({ CONSOLE_RATE_LIMIT_MAX: "3", CONSOLE_RATE_LIMIT_WINDOW_MS: "5000" });
    const b = unit.resolveRateLimitConfig({ CONSOLE_RATE_LIMIT_MAX: "abc", CONSOLE_RATE_LIMIT_WINDOW_MS: "-1" });
    const c = unit.resolveRateLimitConfig({ CONSOLE_RATE_LIMIT_MAX: "2.5", CONSOLE_RATE_LIMIT_WINDOW_MS: "" });
    const d = unit.resolveRateLimitConfig({});
    ok = a.max === 3 && a.windowMs === 5000 && b.max === 30 && b.windowMs === 60000
      && c.max === 30 && c.windowMs === 60000 && d.max === 30 && d.windowMs === 60000;
    detail = JSON.stringify({ a, b, c, d });
  }
  check("U6 环境变量覆盖阈值、非法值回退默认", ok, detail);
}
{
  // 审计记录被调用（桩）：超限时 enforce 调 audit，动作含 rate-limit，
  // 记来源/路径/次数，不记令牌；响应 429 体含 error 与 retryAfterSec
  let ok = false, detail = "导出缺失";
  if (has("enforceWriteRateLimit")) {
    const audits = [];
    const mkRes = () => ({ status: null, headers: null, body: "",
      writeHead(s, h) { this.status = s; this.headers = h; },
      end(b) { this.body = b || ""; } });
    const store = new Map(); const t0 = 4_000_000;
    const reqStub = { method: "POST", socket: { remoteAddress: "::ffff:9.9.9.9" },
      headers: { "x-console-token": "secret-token-value" } };
    let allowedCount = 0;
    for (let i = 0; i < 10; i++) {
      if (unit.enforceWriteRateLimit(reqStub, mkRes(), "/api/review",
        { now: t0 + i, store, config: { max: 10, windowMs: 60000 },
          audit: (...a) => audits.push(a) })) allowedCount++;
    }
    const res11 = mkRes();
    const r11 = unit.enforceWriteRateLimit(reqStub, res11, "/api/review",
      { now: t0 + 10, store, config: { max: 10, windowMs: 60000 },
        audit: (...a) => audits.push(a) });
    const body = JSON.parse(res11.body || "{}");
    ok = allowedCount === 10 && r11 === false && res11.status === 429
      && typeof body.error === "string" && body.error.includes("rate limit")
      && Number.isInteger(body.retryAfterSec)
      && audits.length === 1 && String(audits[0][0]).includes("rate-limit")
      && String(audits[0][2]).includes("9.9.9.9")
      && String(audits[0][2]).includes("/api/review")
      && String(audits[0][2]).includes("11")
      && !JSON.stringify(audits).includes("secret-token-value");
    detail = `allowed=${allowedCount} status=${res11.status} audits=${JSON.stringify(audits)}`;
  }
  check("U7 超限调审计（桩）记来源/路径/次数不记令牌、429 体含 retryAfterSec", ok, detail);
}
{
  // 过期条目清理：窗口全过期后旧桶被删，不无限涨
  let ok = false, detail = "导出缺失";
  if (has("checkWriteRateLimit")) {
    const store = new Map(); const t0 = 5_000_000;
    unit.checkWriteRateLimit(store, "1.1.1.1", t0, { max: 10, windowMs: 60000 });
    unit.checkWriteRateLimit(store, "2.2.2.2", t0 + 120000, { max: 10, windowMs: 60000 });
    ok = !store.has("1.1.1.1") && store.get("2.2.2.2").length === 1;
    detail = `keys=${[...store.keys()].join(",")}`;
  }
  check("U8 过期条目清理（旧桶删除）", ok, detail);
}

// ---------- 集成检查（真实起服，随机端口） ----------
{
  const dir = makeRunDir(serverSrc);
  const srv = await startServer(dir);
  try {
    // 读请求不计数：先连打 15 次读，再打写，前 30 次写仍放行到业务（400）
    let readsOk = true;
    for (let i = 0; i < 15; i++) {
      const r = await req(srv.base, "GET", "/api/alerts/silence");
      if (r.status !== 200) readsOk = false;
    }
    const writes = [];
    for (let i = 0; i < 31; i++) writes.push(await req(srv.base, "POST", "/api/review", {}));
    check("T1 读请求不计数（15 次读后写仍可打满 30 次）且第 30 次写放行到业务 400",
      readsOk && writes.slice(0, 30).every((r) => r.status === 400),
      writes.map((r) => r.status).join(","));
    let body11 = {};
    try { body11 = JSON.parse(writes[30].text); } catch { /* not json */ }
    check("T2 第 31 次写回 429，体含 error 与 retryAfterSec、带 Retry-After 头",
      writes[30].status === 429 && typeof body11.error === "string"
      && body11.error.includes("rate limit")
      && Number.isInteger(body11.retryAfterSec) && body11.retryAfterSec >= 1
      && writes[30].retryAfter === String(body11.retryAfterSec),
      `${writes[30].status} ${writes[30].text}`);
    const readAfter = await req(srv.base, "GET", "/api/alerts/silence");
    check("T3 超限后读请求仍不受限（200）", readAfter.status === 200, `${readAfter.status}`);
    const audit = readAudit(dir).filter((e) => String(e.action).includes("rate-limit"));
    check("T4 超限记审计 write.rate-limit（来源/路径/次数齐全）",
      audit.length === 1 && audit[0].action === "write.rate-limit"
      && String(audit[0].detail).includes("127.0.0.1")
      && String(audit[0].detail).includes("/api/review")
      && String(audit[0].detail).includes("31"),
      JSON.stringify(audit));
  } finally { await stopServer(srv); }
}
{
  // 环境变量覆盖（集成）：MAX=2 时第 3 次写 429；未进鉴权清单的
  // DELETE /api/ws/trash 同样计数（与 POST /api/review 同桶累计）
  const dir = makeRunDir(serverSrc);
  const srv = await startServer(dir, { CONSOLE_RATE_LIMIT_MAX: "2" });
  try {
    const r1 = await req(srv.base, "POST", "/api/review", {});
    const r2 = await req(srv.base, "DELETE", "/api/ws/trash?id=nonexistent-904");
    const r3 = await req(srv.base, "POST", "/api/review", {});
    check("T5 环境变量 MAX=2 生效且 ws/trash 写接口同桶计数（第 3 次 429）",
      r1.status !== 429 && r2.status !== 429 && r3.status === 429,
      `${r1.status},${r2.status},${r3.status}`);
  } finally { await stopServer(srv); }
}

console.log(`\n结果：${passes} 通过，${failures} 失败。`);
process.exit(failures ? 1 : 0);
