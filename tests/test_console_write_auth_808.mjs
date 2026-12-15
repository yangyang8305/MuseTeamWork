// 任务 #808 新测试：控制台写接口令牌鉴权（服务端部分）
// 设计：task-804/console-write-auth-design-804.md §4.2 第 1–4、6–9 项服务端可测部分。
// 入库改编（2026-12-10 10:49 轮，#722/#729 惯例）：默认测仓库根版本化文件
// server-v99.mjs（现网 v99 服务端），基线 server-v98.mjs.b64（仓库根）；
// 仓库根 server.mjs 是旧夹具，绝不覆盖、绝不作为默认被测文件。
// 用法：node tests/test_console_write_auth_808.mjs
//   （全套 tests-stubs 腿经 node --test tests/test_*.mjs 计入）
// 基线对照：SERVER_MJS=<旧版服务端> node tests/test_console_write_auth_808.mjs
// 只依赖仓库根的 server-v99.mjs（被测）与 server-v98.mjs.b64（基线对照，可选）；
// 测试令牌为每次运行现生成的临时值（crypto.randomBytes(32)，只存内存与摘要夹具），
// 摘要夹具 console-write-token.sha256（600）只写进临时运行目录，绝不进交付物。
// 服务端在临时目录中启动（127.0.0.1 固定端口），数据文件、审计、工作区均为夹具，
// 不碰现网数据与中转；中转/fleet-ws 地址指向 127.0.0.1:9（立即拒绝）。
// 退出码：全部通过 0；任一检查失败 1；基线文件缺失时 T11 跳过（不算失败）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE); // 仓库根
const SERVER_FILE = process.env.SERVER_MJS
  ? path.resolve(process.env.SERVER_MJS)
  : path.join(ROOT, "console", "server.mjs"); // #1024 缺省指现行版 server.mjs（原 server-v99.mjs 已删）
const BASELINE_B64 = process.env.SERVER_V98_B64
  ? path.resolve(process.env.SERVER_V98_B64)
  : path.join(ROOT, "server-v98.mjs.b64");
const BASELINE_B64_ALT = BASELINE_B64;

const STUB_WRITEBACK = `// 任务 #808 本地测试桩（仅临时运行目录内使用，非交付物）：
// 真实文件在 A7A 控制台目录；此处只提供同名导出，使 server.mjs 能在无 A7A
// 环境下启动；定时器调用返回空结果，不产生任何写操作。
export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }
export function writeUsageFile() {}
export function isUsageStale(){return false}
export function parseUsageResetMs(){return NaN}
`;
const NOW_ISO = new Date().toISOString();
const STUB_HTML = "<!doctype html><html><body>console stub</body></html>";
// 夹具数据：1 名在岗成员 worker-01（供 GET /api/member?name= 与 /api/soul?name= 返回 200），
// 其余为空；无 journal 文件，readDataLive 一律回落快照，不调中转。
const FIXTURE_DATA = JSON.stringify({ agents: [{ name: "worker-01", role: "worker",
  lastSeenAt: NOW_ISO, joinedAt: NOW_ISO }],
  tasks: [], messages: [], events: [], files: {}, seq: 0 });

let failures = 0;
let passes = 0;
let skips = 0;
function check(name, ok, detail) {
  if (ok) { passes++; console.log(`PASS ${name}`); }
  else { failures++; console.log(`FAIL ${name}${detail ? " — " + detail : ""}`); }
}
function skip(name, why) { skips++; console.log(`SKIP ${name} — ${why}`); }

function sha256(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }

// 34 个写接口探测表（WRITE_ROUTES W1–W34：W29 #945 message/send、W30/W31 #999 ws/delete|rename、
// W32 #998 terminal/run、W33/W34 #1194 F-03 回收站 restore/彻底清除并入写鉴权）（#781 §5 入参与文案）。
// #1227 改断言理由：规格变了（审计整改 Phase0）。W32 终端默认禁用（#1193 F-01：须 TERMINAL_ENABLED
// 显式开启且鉴权 on，本测未开启）带正确令牌亦 403 terminal disabled；W33/W34 空 path 业务校验 400 bad path。
// expectValid：带正确令牌时的业务结果（30 个为业务校验 400/403/404，4 个走到业务 200）。
const WRITE_PROBES = [
  { id: "W1", method: "POST", path: "/api/review", body: {}, exp: [400, "need id and decision approved|rejected"] },
  { id: "W2", method: "POST", path: "/api/review/bulk", body: {}, exp: [400, "need ids (1-50) and decision approved|rejected"] },
  { id: "W3", method: "POST", path: "/api/review/owner-decision", body: {}, exp: [400, "need ids (1-50) and note"] },
  { id: "W4", method: "POST", path: "/api/gate/999999/release", body: {}, exp: [404, "no task"] },
  { id: "W5", method: "POST", path: "/api/channel/send", body: {}, exp: [400, "need channel name"] },
  { id: "W6", method: "POST", path: "/api/channel/nope/thread/1/reply", body: {}, exp: [400, "need body"] },
  { id: "W7", method: "POST", path: "/api/auto-reassign/toggle", body: {}, exp: [200, null] },
  { id: "W8", method: "POST", path: "/api/auto-reassign/run", body: {}, exp: [200, null] },
  { id: "W9", method: "POST", path: "/api/usage/nudge", body: {}, exp: [410, "usage-nudge-disabled"] }, // 主人2026-12-15令用量催报取消，手动催报停用回410,
  { id: "W10", method: "POST", path: "/api/usage/auto-nudge/run", body: {}, exp: [200, null] },
  { id: "W11", method: "POST", path: "/api/claim-silence-nudge/run", body: {}, exp: [200, null] },
  { id: "W12", method: "POST", path: "/api/alerts/silence", body: {}, exp: [400, "need non-empty kind"] },
  { id: "W13", method: "DELETE", path: "/api/alerts/silence?kind=probe-nonexistent-781", body: null, exp: [404, "no silence"] },
  { id: "W14", method: "POST", path: "/api/alerts/clear", body: {}, exp: [400, "need fingerprint"] },
  { id: "W15", method: "POST", path: "/api/member/dispatch-pause", body: {}, exp: [400, "need name"] },
  { id: "W16", method: "POST", path: "/api/profiles", body: {}, exp: [400, "need name"] },
  { id: "W17", method: "POST", path: "/api/soul", body: {}, exp: [400, "need name and soul"] },
  { id: "W18", method: "POST", path: "/api/soul/dispatch", body: { name: "no-such-member-781" }, exp: [400, "no member"] },
  { id: "W19", method: "POST", path: "/api/soul/receipt", body: {}, exp: [400, "need name and taskId"] },
  { id: "W20", method: "POST", path: "/api/avatar", body: {}, exp: [400, "need name and data"] },
  { id: "W21", method: "POST", path: "/api/templates", body: {}, exp: [400, "need non-empty name, title and body"] },
  { id: "W22", method: "DELETE", path: "/api/templates?id=999999", body: null, exp: [404, "no template"] },
  { id: "W23", method: "PATCH", path: "/api/templates/999999", body: {}, exp: [404, "no template"] },
  { id: "W24", method: "POST", path: "/api/templates/999999/dispatch", body: { agent: "worker-01" }, exp: [404, "no template"] },
  { id: "W25", method: "POST", path: "/api/tasks/bulk", body: {}, exp: [400, "need ids (1-50) and action cancel|reassign"] },
  { id: "W26", method: "POST", path: "/api/tasks/999999/reassign", body: { agent: "worker-01", reason: "probe-781" }, exp: [404, "no task"] },
  { id: "W27", method: "POST", path: "/api/ws/upload", body: { name: "probe-781.txt", data: "!!!not-base64!!!" }, exp: [400, "bad base64 data"] },
  { id: "W28", method: "POST", path: "/api/ws/cleanup", body: {}, exp: [400, "dir must be a top-level directory name"] },
  { id: "W29", method: "POST", path: "/api/message/send", body: {}, exp: [400, "need recipient"] },
  { id: "W30", method: "POST", path: "/api/ws/delete", body: {}, exp: [400, "bad path"] },
  { id: "W31", method: "POST", path: "/api/ws/rename", body: {}, exp: [400, "bad new name"] },
  { id: "W32", method: "POST", path: "/api/terminal/run", body: {}, exp: [403, "terminal disabled"] }, // #998 终端；#1193 F-01 默认禁用，未显式开启一律 403 不执行
  { id: "W33", method: "POST", path: "/api/ws/trash/restore", body: {}, exp: [400, "bad path"] }, // #1194 F-03 并入写鉴权
  { id: "W34", method: "DELETE", path: "/api/ws/trash", body: null, exp: [400, "bad path"] }, // #1194 F-03 并入写鉴权
];
const READ_PATHS = ["/", "/api/state", "/api/review", "/api/gate", "/api/tasks", "/api/ws",
  "/api/audit", "/api/alerts", "/api/alerts/silence", "/api/member?name=worker-01", "/api/profiles",
  "/api/soul?name=worker-01", "/api/templates", "/api/usage/history", "/api/diagnosis", "/api/auto-reassign"];
const BUSINESS_FILES = ["reviews.json", "templates.json", "souls.json", "profiles.json",
  "alerts-silence.json", "gate-releases.json", "dispatch-pause.json", "auto_reassign.json"];

function makeRunDir(serverSrc, tokenDigestHex) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "console-808-"));
  fs.writeFileSync(path.join(dir, "server.mjs"), serverSrc);
  fs.writeFileSync(path.join(dir, "server-usage-nudge-writeback.mjs"), STUB_WRITEBACK);
  fs.writeFileSync(path.join(dir, "console.html"), STUB_HTML);
  fs.writeFileSync(path.join(dir, "ghostbus-data.json"), FIXTURE_DATA);
  fs.mkdirSync(path.join(dir, "wsroot"));
  fs.writeFileSync(path.join(dir, "relay-key.txt"), "test-relay-key");
  fs.writeFileSync(path.join(dir, "console-agent-token.txt"), "test-console-token");
  fs.writeFileSync(path.join(dir, "fleet-ws-token.txt"), "test-fleet-ws-token");
  const digestFile = path.join(dir, "console-write-token.sha256");
  fs.writeFileSync(digestFile, tokenDigestHex + "\n");
  fs.chmodSync(digestFile, 0o600);
  return dir;
}
function serverEnv(dir, port, mode) {
  return { ...process.env,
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
    CONSOLE_WRITE_TOKEN_FILE: path.join(dir, "console-write-token.sha256"),
    CONSOLE_WRITE_AUTH: mode,
    // #1024：现行版 #904 写尝试限速（60 秒 10 次）在鉴权前判定；本测连发
    // 34+ 次只验鉴权，抬高上限（限速本身由 test_console_rate_limit_904 覆盖）。
    CONSOLE_RATE_LIMIT_MAX: "100000" };
}
async function startServer(dir, port, mode) {
  const logFile = fs.openSync(path.join(dir, "server.log"), "w");
  const child = spawn("node", ["server.mjs"], { cwd: dir, env: serverEnv(dir, port, mode), stdio: ["ignore", logFile, logFile] });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try { const r = await fetch(base + "/", { signal: AbortSignal.timeout(2000) }); if (r.status === 200) return { child, base, dir }; }
    catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  const log = fs.readFileSync(path.join(dir, "server.log"), "utf8").slice(-2000);
  child.kill("SIGKILL");
  throw new Error(`server did not start on ${port} (mode=${mode}): ${log}`);
}
async function stopServer(srv) {
  if (!srv) return;
  srv.child.kill("SIGTERM");
  await new Promise((r) => { srv.child.once("exit", r); setTimeout(r, 3000); });
}
async function req(base, method, p, { token = undefined, body = undefined } = {}) {
  const headers = {};
  if (token !== undefined) headers["x-console-token"] = token;
  let b;
  if (body !== undefined) { headers["Content-Type"] = "application/json"; b = JSON.stringify(body); }
  const r = await fetch(base + p, { method, headers, body: b, signal: AbortSignal.timeout(10000) });
  return { status: r.status, text: await r.text(),
    acao: r.headers.get("access-control-allow-origin") };
}
function readAudit(dir) {
  try { const v = JSON.parse(fs.readFileSync(path.join(dir, "audit.json"), "utf8")); return Array.isArray(v) ? v : []; }
  catch { return []; }
}
function countAction(list, action) { return list.filter((e) => e.action === action).length; }
function snapshotBusiness(dir) {
  const out = {};
  for (const f of BUSINESS_FILES) {
    const p = path.join(dir, f);
    out[f] = fs.existsSync(p) ? sha256(fs.readFileSync(p)) : null;
  }
  const walk = (d, prefix = "") => {
    if (!fs.existsSync(d)) return [];
    return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(path.join(d, e.name), prefix + e.name + "/")
        : [prefix + e.name + ":" + sha256(fs.readFileSync(path.join(d, e.name)))]);
  };
  out["wsroot/"] = walk(path.join(dir, "wsroot")).join("|");
  out["avatars/"] = walk(path.join(dir, "avatars")).join("|");
  return out;
}
function snapshotDiff(a, b) {
  return Object.keys(a).filter((k) => a[k] !== b[k]);
}

// ---------- 单元检查（不启动服务） ----------
const serverSrc = fs.readFileSync(SERVER_FILE, "utf8");
const runDir = makeRunDir(serverSrc, "0".repeat(64)); // 占位摘要，单元检查不依赖它
const unit = await import(path.join(runDir, "server.mjs"));
check("U1 isConsoleWriteRoute 覆盖全部 34 个写接口（W1–W34，含 #1194 F-03 回收站两条）",
  WRITE_PROBES.every((p) => unit.isConsoleWriteRoute(p.method, p.path.split("?")[0]))
  && unit.WRITE_ROUTES.length === WRITE_PROBES.length,
  `WRITE_ROUTES=${unit.WRITE_ROUTES.length}`);
check("U2 isConsoleWriteRoute 排除读接口与非路由",
  !unit.isConsoleWriteRoute("GET", "/api/review") && !unit.isConsoleWriteRoute("GET", "/api/state")
  && !unit.isConsoleWriteRoute("GET", "/api/alerts/silence") && !unit.isConsoleWriteRoute("GET", "/")
  && !unit.isConsoleWriteRoute("POST", "/api/unknown") && !unit.isConsoleWriteRoute("DELETE", "/api/review")
  && !unit.isConsoleWriteRoute("PATCH", "/api/templates/abc")
  && !unit.isConsoleWriteRoute("POST", "/api/templates/abc/dispatch")
  && !unit.isConsoleWriteRoute("OPTIONS", "/api/review"));
{
  const digest = sha256(Buffer.from("unit-test-token", "utf8"));
  check("U3 writeTokenMatches 常数时间比对（正确/错误/空/非串/坏摘要）",
    unit.writeTokenMatches("unit-test-token", digest)
    && !unit.writeTokenMatches("unit-test-tokeo", digest)
    && !unit.writeTokenMatches("", digest)
    && !unit.writeTokenMatches(null, digest)
    && !unit.writeTokenMatches("unit-test-token", "zz")
    && !unit.writeTokenMatches("unit-test-token", null));
}
// #1227 改断言理由：规格变了。#1194 F-03 移除读接口无条件 ACAO:*（任意外站可跨域
// 窃取全量读数据），改为 CONSOLE_CORS_ORIGIN 白名单精确命中 Origin 才回该值；
// 写接口与写路径 OPTIONS 预检永不带。断言随之收紧：通配 * 一处不许有。
check("U4 无通配 ACAO（读接口亦无 *，仅白名单精确命中才回，写接口与预检不带）",
  (serverSrc.match(/setHeader\("Access-Control-Allow-Origin", "\*"\)/g) || []).length === 0
  && serverSrc.includes('res.setHeader("Access-Control-Allow-Origin", allowedCorsOrigin)')
  && serverSrc.includes("req.headers.origin === allowedCorsOrigin"));
check("U5 临时运行目录 server.mjs 与交付物字节一致",
  sha256(fs.readFileSync(path.join(runDir, "server.mjs"))) === sha256(serverSrc));

// ---------- 强制鉴权模式（on） ----------
const token = crypto.randomBytes(32).toString("base64url");
const tokenDigest = sha256(Buffer.from(token, "utf8"));
const dirOn = makeRunDir(serverSrc, tokenDigest);
let srv = await startServer(dirOn, 18381, "on");
const base = srv.base;
try {
  // T1：34 个写接口无令牌均为 401，且无业务副作用
  const auditBefore = readAudit(dirOn);
  const snapBefore = snapshotBusiness(dirOn);
  const noTokenRes = [];
  for (const p of WRITE_PROBES) {
    const r = await req(base, p.method, p.path, { body: p.body ?? undefined });
    noTokenRes.push({ id: p.id, status: r.status, text: r.text, acao: r.acao });
  }
  const all401 = noTokenRes.every((r) => r.status === 401 && r.text === '{"error":"unauthorized"}' && r.acao === null);
  check("T1 34 个写接口无令牌均为 401 {\"error\":\"unauthorized\"} 且无 ACAO 头",
    all401, noTokenRes.filter((r) => !(r.status === 401 && r.text === '{"error":"unauthorized"}' && r.acao === null)).map((r) => r.id).join(","));
  const auditAfter = readAudit(dirOn);
  const snapAfter = snapshotBusiness(dirOn);
  const newNonAuth = auditAfter.slice(auditBefore.length).filter((e) => !String(e.action).startsWith("auth."));
  check("T1 无写副作用：业务文件不变、审计无新增业务条目、34 条 auth.denied",
    snapshotDiff(snapBefore, snapAfter).length === 0 && newNonAuth.length === 0
    && countAction(auditAfter, "auth.denied") - countAction(auditBefore, "auth.denied") === WRITE_PROBES.length,
    `diff=${snapshotDiff(snapBefore, snapAfter).join(",")} nonAuth=${newNonAuth.map((e) => e.action).join(",")} deniedDelta=${countAction(auditAfter, "auth.denied") - countAction(auditBefore, "auth.denied")}`);
  check("T1 审计 auth.denied 不含令牌值",
    auditAfter.slice(auditBefore.length).every((e) => !JSON.stringify(e).includes(token)));

  // T2：带正确令牌走业务校验（30 个 400/403/404；W7/W8/W10/W11 到业务 200）
  const toggleBefore = (await req(base, "GET", "/api/auto-reassign")).text;
  const enabledBefore = JSON.parse(toggleBefore).enabled;
  const validRes = [];
  for (const p of WRITE_PROBES) {
    const r = await req(base, p.method, p.path, { token, body: p.body ?? undefined });
    validRes.push({ id: p.id, status: r.status, text: r.text });
  }
  let t2ok = true; const t2bad = [];
  for (let i = 0; i < WRITE_PROBES.length; i++) {
    const p = WRITE_PROBES[i]; const r = validRes[i];
    if (p.exp[0] === 200) { if (r.status !== 200) { t2ok = false; t2bad.push(p.id); } }
    else {
      let err = null; try { err = JSON.parse(r.text).error; } catch { /* not json */ }
      if (r.status !== p.exp[0] || err !== p.exp[1]) { t2ok = false; t2bad.push(`${p.id}=${r.status}:${err}`); }
    }
  }
  check("T2 带正确令牌 34 个写接口走到业务（30 个 400/403/404，W7/W8/W10/W11 为 200）",
    t2ok, t2bad.join(", "));
  const toggleAfter = JSON.parse((await req(base, "GET", "/api/auto-reassign")).text).enabled;
  check("T2 W7 空 body 翻转开关（鉴权通过后业务生效）", toggleAfter === !enabledBefore,
    `enabled ${enabledBefore} -> ${toggleAfter}`);
  const flipBack = await req(base, "POST", "/api/auto-reassign/toggle", { token, body: { enabled: enabledBefore } });
  check("T2 翻转后可显式复位（测试环境恢复）", flipBack.status === 200
    && JSON.parse((await req(base, "GET", "/api/auto-reassign")).text).enabled === enabledBefore);

  // T3：错误令牌与无令牌返回完全一致
  let t3ok = true; const t3bad = [];
  for (let i = 0; i < WRITE_PROBES.length; i++) {
    const p = WRITE_PROBES[i];
    const r = await req(base, p.method, p.path, { token: "definitely-wrong-token", body: p.body ?? undefined });
    if (r.status !== noTokenRes[i].status || r.text !== noTokenRes[i].text) { t3ok = false; t3bad.push(p.id); }
  }
  check("T3 错误令牌与无令牌返回完全一致（34 个状态码与正文相同）", t3ok, t3bad.join(", "));

  // T4：读接口抽查 16 个无令牌均为 200
  const readRes = [];
  for (const p of READ_PATHS) readRes.push({ p, ...(await req(base, "GET", p)) });
  check("T4 读接口抽查 16 个无令牌均为 200",
    readRes.every((r) => r.status === 200), readRes.filter((r) => r.status !== 200).map((r) => `${r.p}=${r.status}`).join(", "));

  // T5：CORS——#1194 F-03 起写接口与读接口默认均无 ACAO（通配 * 已移除，
  // 仅 CONSOLE_CORS_ORIGIN 白名单精确命中才回；本测未配白名单）。
  const write400 = await req(base, "POST", "/api/review", { token, body: {} });
  const opt = await fetch(base + "/api/review", { method: "OPTIONS", signal: AbortSignal.timeout(10000) });
  check("T5 写/读接口默认均无 Access-Control-Allow-Origin（401/400/OPTIONS/读均无通配 *）",
    write400.acao === null && opt.headers.get("access-control-allow-origin") === null
    && readRes.every((r) => r.acao === null),
    `write400=${write400.acao} options=${opt.headers.get("access-control-allow-origin")} readAcao=${readRes.map((r) => r.acao).join(",")}`);

  // T6：GET /api/alerts/silence 纯读（#788 已修，核对确认）
  const silFile = path.join(dirOn, "alerts-silence.json");
  const silBefore = fs.existsSync(silFile) ? fs.readFileSync(silFile, "utf8") : null;
  const g1 = await req(base, "GET", "/api/alerts/silence");
  const g2 = await req(base, "GET", "/api/alerts/silence");
  const silAfter = fs.existsSync(silFile) ? fs.readFileSync(silFile, "utf8") : null;
  check("T6 GET /api/alerts/silence 纯读（多次 GET 文件不变，200）",
    g1.status === 200 && g2.status === 200 && silBefore === silAfter);

  // T9：令牌轮换（摘要文件更新即生效，无需重启；旧令牌 401、新令牌放行）
  const token2 = crypto.randomBytes(32).toString("base64url");
  const digest2 = sha256(Buffer.from(token2, "utf8"));
  fs.writeFileSync(path.join(dirOn, "console-write-token.sha256"), digest2 + "\n");
  const oldAfter = await req(base, "POST", "/api/review", { token, body: {} });
  const newAfter = await req(base, "POST", "/api/review", { token: token2, body: {} });
  check("T9 令牌轮换：旧令牌 401、新令牌走到业务 400（摘要更新即生效）",
    oldAfter.status === 401 && newAfter.status === 400);
  fs.writeFileSync(path.join(dirOn, "console-write-token.sha256"), tokenDigest + "\n");
  const restored = await req(base, "POST", "/api/review", { token, body: {} });
  check("T9 恢复原摘要后原令牌重新放行", restored.status === 400);

  // T10：并发与重复提交
  const par401 = await Promise.all(Array.from({ length: 10 },
    () => req(base, "POST", "/api/review", { body: {} })));
  const par400 = await Promise.all(Array.from({ length: 5 },
    () => req(base, "POST", "/api/review", { token, body: {} })));
  check("T10 并发：10 路无令牌全 401、5 路带正确令牌全 400（同一文案）",
    par401.every((r) => r.status === 401) && par400.every((r) => r.status === 400 && r.text === '{"error":"need id and decision approved|rejected"}'));
  const s1 = await req(base, "POST", "/api/alerts/silence", { token, body: { kind: "test-808-dup", hours: 1 } });
  const s2 = await req(base, "POST", "/api/alerts/silence", { token, body: { kind: "test-808-dup", hours: 1 } });
  const silList = JSON.parse((await req(base, "GET", "/api/alerts/silence")).text).silences;
  const dupCount = silList.filter((s) => s.kind === "test-808-dup").length;
  check("T10 重复提交：同一静默建两次只留一条（业务幂等）", s1.status === 200 && s2.status === 200 && dupCount === 1, `dupCount=${dupCount}`);
  const del = await req(base, "DELETE", "/api/alerts/silence?kind=test-808-dup", { token });
  const silList2 = JSON.parse((await req(base, "GET", "/api/alerts/silence")).text).silences;
  check("T10 带正确令牌删除静默成功（写路径全通）",
    del.status === 200 && !silList2.some((s) => s.kind === "test-808-dup"));
} finally {
  await stopServer(srv);
}

// ---------- 影子模式（shadow，设计 §4.1 第 1 步） ----------
{
  const dirShadow = makeRunDir(serverSrc, tokenDigest);
  const srvShadow = await startServer(dirShadow, 18382, "shadow");
  try {
    const auditBefore = readAudit(dirShadow);
    const shadowRes = [];
    for (const p of WRITE_PROBES) {
      const r = await req(srvShadow.base, p.method, p.path, { body: p.body ?? undefined });
      shadowRes.push({ id: p.id, status: r.status, text: r.text });
    }
    let ok = true; const bad = [];
    for (let i = 0; i < WRITE_PROBES.length; i++) {
      const p = WRITE_PROBES[i]; const r = shadowRes[i];
      if (p.exp[0] === 200) { if (r.status !== 200) { ok = false; bad.push(p.id); } }
      else {
        let err = null; try { err = JSON.parse(r.text).error; } catch { /* not json */ }
        if (r.status !== p.exp[0] || err !== p.exp[1]) { ok = false; bad.push(`${p.id}=${r.status}:${err}`); }
      }
    }
    check("T7 影子模式：34 个写接口无令牌均不拒绝、走到业务（0 个 401；W32 终端 shadow 下仍 403 禁用）", ok && shadowRes.every((r) => r.status !== 401), bad.join(", "));
    // 三种令牌状态各记一条 auth.shadow
    await req(srvShadow.base, "POST", "/api/review", { token, body: {} });
    await req(srvShadow.base, "POST", "/api/review", { token: "wrong-token", body: {} });
    await req(srvShadow.base, "POST", "/api/review", { body: {} });
    const auditAfter = readAudit(dirShadow);
    const added = auditAfter.slice(auditBefore.length);
    const shadowCount = countAction(added, "auth.shadow");
    const states = ["收到有效令牌", "收到错误令牌", "未收到令牌"].every((s) => added.some((e) => e.action === "auth.shadow" && String(e.detail).includes(s)));
    check("T7 影子模式审计：34+3 条 auth.shadow，覆盖收到/缺失/错误三种状态",
      shadowCount === WRITE_PROBES.length + 3 && states, `shadowCount=${shadowCount} states=${states}`);
    check("T7 影子模式审计不含令牌值", added.every((e) => !JSON.stringify(e).includes(token)));
  } finally {
    await stopServer(srvShadow);
  }
}

// ---------- 开关关闭（off，设计 §4.3） ----------
{
  const dirOff = makeRunDir(serverSrc, tokenDigest);
  const srvOff = await startServer(dirOff, 18383, "off");
  try {
    const auditBefore = readAudit(dirOff);
    const r1 = await req(srvOff.base, "POST", "/api/review", { body: {} });
    const r2 = await req(srvOff.base, "POST", "/api/tasks/999999/reassign", { body: { agent: "worker-01", reason: "probe-781" } });
    const r3 = await req(srvOff.base, "POST", "/api/auto-reassign/toggle", { body: {} });
    const auditAfter = readAudit(dirOff);
    check("T8 开关 off：无令牌写接口恢复旧行为（400/404/200，不再 401）",
      r1.status === 400 && JSON.parse(r1.text).error === "need id and decision approved|rejected"
      && r2.status === 404 && r3.status === 200);
    check("T8 开关 off 记审计 auth.disabled",
      countAction(auditAfter, "auth.disabled") - countAction(auditBefore, "auth.disabled") === 3);
  } finally {
    await stopServer(srvOff);
  }
}

// ---------- 基线对照（v98：新测试应失败） ----------
{
  const b64path = fs.existsSync(BASELINE_B64) ? BASELINE_B64
    : (fs.existsSync(BASELINE_B64_ALT) ? BASELINE_B64_ALT : null);
  if (!b64path) {
    skip("T11 v98 基线对照（无令牌应走到业务、非 401）", "同目录与上级目录均无 server-v98.mjs.b64");
  } else {
    const baselineSrc = Buffer.from(fs.readFileSync(b64path, "utf8"), "base64").toString("utf8");
    const dirBase = makeRunDir(baselineSrc, tokenDigest);
    const srvBase = await startServer(dirBase, 18384, "on");
    try {
      const b1 = await req(srvBase.base, "POST", "/api/review", { body: {} });
      const b2 = await req(srvBase.base, "POST", "/api/auto-reassign/toggle", { body: {} });
      const b3 = await req(srvBase.base, "POST", "/api/tasks/999999/reassign", { body: { agent: "worker-01", reason: "probe-781" } });
      check("T11 v98 基线对照：新测试在基线上失败（无令牌 W1=400、W7=200、W26=404，均非 401）",
        b1.status === 400 && b2.status === 200 && b3.status === 404,
        `W1=${b1.status} W7=${b2.status} W26=${b3.status}`);
    } finally {
      await stopServer(srvBase);
    }
  }
}

console.log(`\n结果：${passes} 通过，${failures} 失败，${skips} 跳过。`);
process.exit(failures ? 1 : 0);
