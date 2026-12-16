// #1830 merged candidate test_console_auth_server.mjs: 13 fragments split 6/7, original filenames as section names, assertions verbatim.
// Merge method (#1810): closure isolation per section, import union, script sections wrapped in single test,
// process.exit adapted to assert.equal(...,0) with [#1830 harness] note. Candidate only, not merged into repo.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs, { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path, { dirname, resolve } from "node:path";
import test, { after, before, describe } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// ===== section: test_console_auth_modal_light_822.mjs (script) =====
const __missing1830_auth_modal_light_822 = ["../console-v102.html", "../console-v99.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1830 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1830_auth_modal_light_822 ? test.skip : test)("test_console_auth_modal_light_822.mjs [#1830 retired: historical fixture missing]", async () => {
// tests/test_console_auth_modal_light_822.mjs
// 任务 #822：写接口令牌弹层（.auth-modal）遮罩改浅色。
// 用法：
//   node tests/test_console_auth_modal_light_822.mjs [目标HTML] [基线HTML]
//   默认目标：与 tests 同级的 console-v102.html；默认基线：同级的 console-v99.html。
// 预期：改后 console.html 全过；v99 基线至少 3 项失败（遮罩色值、
// rgba(0,0,0) 残留、浅色亮度三项）。

const here = dirname(fileURLToPath(import.meta.url));
const targetPath = resolve(process.argv[2] ?? `${here}/../console-v102.html`);
const baselinePath = resolve(process.argv[3] ?? `${here}/../console-v99.html`);

const html = readFileSync(targetPath, 'utf8');
const baseline = readFileSync(baselinePath, 'utf8');

const results = [];
function test(name, fn) {
  try {
    const ok = fn();
    results.push({ name, ok: !!ok });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  } catch (e) {
    results.push({ name, ok: false });
    console.log(`FAIL  ${name}  (${e.message})`);
  }
}

// 取 .auth-modal 整条规则
const modalRule = (html.match(/\.auth-modal\{[^}]*\}/) ?? [])[0] ?? '';
const modalBoxRule = (html.match(/\.auth-modal__box\{[^}]*\}/) ?? [])[0] ?? '';
const baselineModalRule = (baseline.match(/\.auth-modal\{[^}]*\}/) ?? [])[0] ?? '';
const baselineBoxRule = (baseline.match(/\.auth-modal__box\{[^}]*\}/) ?? [])[0] ?? '';

// 1. 遮罩为浅色雾蓝灰
test('1. 遮罩背景为浅色雾蓝灰 rgba(63,97,136,.18)', () => {
  const m = modalRule.match(/background:rgba\(63,97,136,\.18\)/);
  return !!m;
});

// 2. 全文件无 rgba(0,0,0 残留（基线全文件仅遮罩一处用黑色）
test('2. 全文件无 rgba(0,0,0 / rgba(0, 0, 0 残留', () => {
  return !/rgba\(0,\s*0,\s*0/.test(html);
});

// 3. 遮罩仍全屏覆盖、居中、置顶（只改颜色，不改定位）
test('3. 遮罩仍全屏 fixed + inset:0 + flex 居中 + z-index:200', () => {
  return /position:fixed/.test(modalRule)
    && /inset:0/.test(modalRule)
    && /display:flex/.test(modalRule)
    && /align-items:center/.test(modalRule)
    && /justify-content:center/.test(modalRule)
    && /z-index:200/.test(modalRule);
});

// 4. 弹层 HTML 结构与基线完全一致
test('4. 弹层 HTML 结构与 v99 基线一致', () => {
  const grab = (s) => {
    const m = s.match(/<div id="auth-modal"[\s\S]*?<\/div>\n<\/div>/);
    return m ? m[0] : '';
  };
  const a = grab(html);
  const b = grab(baseline);
  return a.length > 0 && a === b;
});

// 5. 弹层文案与基线完全一致（标题/提示/占位/按钮/说明）
test('5. 弹层文案与 v99 基线一致', () => {
  const texts = ['写接口令牌', '请输入写接口令牌（会话内首次写操作）：',
    '粘贴令牌', '确定', '取消',
    '令牌只保存在当前页面内存中，关闭标签页即清除；不会写入文件或网址。'];
  return texts.every((t) => html.includes(t) && baseline.includes(t));
});

// 6. 弹层本身样式（.auth-modal__box 及子元素）与基线一致
test('6. 弹层本身样式规则与 v99 基线一致', () => {
  const rules = (s) => (s.match(/\.auth-modal__[a-z-]+\{[^}]*\}/g) ?? []).sort().join('\n');
  return modalBoxRule.length > 0 && modalBoxRule === baselineBoxRule
    && rules(html) === rules(baseline);
});

// 7. 390px 宽视口下无横向溢出：弹层盒 width:min(420px,92vw)，
//    390*0.92=358.8px < 390px，且弹层内无固定 px 宽度超过 390 的规则
test('7. 390px 视口下弹层无横向溢出', () => {
  const m = modalBoxRule.match(/width:min\(420px,92vw\)/);
  if (!m) return false;
  const boxWidthAt390 = Math.min(420, 0.92 * 390);
  if (boxWidthAt390 >= 390) return false;
  const modalCss = (html.match(/\.auth-modal[^{]*\{[^}]*\}/g) ?? []).join('\n');
  const fixedWidths = [...modalCss.matchAll(/width:(\d+)px/g)].map((x) => +x[1]);
  return fixedWidths.every((w) => w <= 390);
});

// 8. 遮罩颜色确实是浅色：解析 rgba，亮度高且不透明度低
test('8. 遮罩颜色为浅色（RGB 亮度高、透明度 ≤ 0.25、非黑色系）', () => {
  const m = modalRule.match(/background:rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);
  if (!m) return false;
  const [, r, g, b, a] = m.map(Number);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 80 && a <= 0.25 && !(r < 30 && g < 30 && b < 30);
});

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} passed — ${targetPath}`);
assert.equal((passed === results.length ? 0 : 1), 0, "[#1830 harness] process.exit adapted to assert");

});

// ===== section: test_console_bind_host_786.mjs (script) =====
const __missing1830_bind_host_786 = ["../server-bind-786.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1830 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1830_bind_host_786 ? test.skip : test)("test_console_bind_host_786.mjs [#1830 retired: historical fixture missing]", async () => {
// tests/test_console_bind_host_786.mjs — 任务 #786：控制台监听只绑组网 IP
// 用法：node tests/test_console_bind_host_786.mjs [目标 server 文件路径]
//   目标缺省：tests/ 目录的上级目录下的 server-bind-786.mjs
//   （即中转共享区 task-786/server-bind-786.mjs.b64 解码后与 tests/ 同级存放时）。
//   也可指向基线 v93 文件做对照：基线应在静态断言与功能断言上失败。
// 功能断言会把目标文件复制到临时目录后真实启动（FLEET_CONSOLE_HOST=127.0.0.1，
// 临时端口），只验证监听行为，不改目标文件、不部署、不动现网。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 本机 NODE_USE_ENV_PROXY=1 且 no_proxy 只含 127.0.0.1：http.get 到 127.0.0.2
// 会被误走出口代理（Node 在启动时已按该变量启用代理，事后删变量无效；
// 实测 env -u 掉代理变量的全新进程即 200）。故 HTTP 探测改用 net 直连，
// 完全不走代理逻辑，在任何机器上都直连回环。
function httpGet(host, port) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    const timer = setTimeout(() => { sock.destroy(); resolve(0); }, 3000);
    let buf = "";
    sock.on("connect", () => sock.write(`GET / HTTP/1.0\r\nHost: ${host}:${port}\r\n\r\n`));
    sock.on("data", (d) => {
      buf += d;
      const m = buf.match(/^HTTP\/\d(?:\.\d)? (\d{3})/);
      if (m) { clearTimeout(timer); sock.destroy(); resolve(Number(m[1])); }
    });
    sock.on("error", () => { clearTimeout(timer); resolve(0); });
    sock.on("close", () => { clearTimeout(timer); resolve(0); });
  });
}
const target = path.resolve(process.argv[2] || path.join(HERE, "..", "server-bind-786.mjs"));
const src = fs.readFileSync(target, "utf8");

let passed = 0;
let failed = 0;
const failures = [];
function test(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === "function") return r.then(
      () => { passed++; console.log(`ok   - ${name}`); },
      (e) => { failed++; failures.push(name); console.log(`FAIL - ${name}: ${e.message}`); });
    passed++;
    console.log(`ok   - ${name}`);
  } catch (e) {
    failed++;
    failures.push(name);
    console.log(`FAIL - ${name}: ${e.message}`);
  }
  return Promise.resolve();
}

// ---- 静态断言 ----
await test("1. 默认绑组网 IP：HOST 默认值为 100.126.115.63", () => {
  assert.match(src, /const HOST = process\.env\.FLEET_CONSOLE_HOST \|\| "100\.126\.115\.63"/);
});

await test("2. 环境变量覆盖：HOST 取自 FLEET_CONSOLE_HOST", () => {
  assert.ok(src.includes("process.env.FLEET_CONSOLE_HOST"),
    "源码中找不到 process.env.FLEET_CONSOLE_HOST");
});

await test("3. listen 调用使用 HOST 变量而非 0.0.0.0 字面量", () => {
  const m = src.match(/server\.listen\([^)]*\)/);
  assert.ok(m, "源码中找不到 server.listen 调用");
  assert.match(m[0], /server\.listen\(PORT, HOST,/);
  assert.ok(!m[0].includes("0.0.0.0"), `listen 调用仍含 0.0.0.0：${m[0]}`);
});

await test("4. 0.0.0.0 不再出现：改后文件全文不含 0.0.0.0", () => {
  assert.ok(!src.includes("0.0.0.0"), "文件仍含 0.0.0.0");
});

await test("5. PORT 默认 8380 不变", () => {
  assert.match(src, /const PORT = Number\(process\.env\.FLEET_CONSOLE_PORT \|\| 8380\)/);
});

await test("6. PORT 定义行与 v93 基线完全一致（只改监听，不动端口口径）", () => {
  const portLines = src.split("\n").filter((l) => l.startsWith("const PORT ="));
  assert.equal(portLines.length, 1, `PORT 定义行应恰好 1 行，实得 ${portLines.length}`);
  assert.equal(portLines[0], "const PORT = Number(process.env.FLEET_CONSOLE_PORT || 8380);");
});

// ---- 功能断言：真实启动 ----
async function bootServer(host, port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bind786-"));
  const serverFile = path.join(dir, "server.mjs");
  fs.copyFileSync(target, serverFile);
  // 服务端 import 的同级模块：有真实文件就用真实的，缺失则用同名桩（只为能启动；
  // 该模块与监听无关，桩不影响 listen 行为）。
  const realMod = path.join(path.dirname(target), "server-usage-nudge-writeback.mjs");
  const modFile = path.join(dir, "server-usage-nudge-writeback.mjs");
  if (fs.existsSync(realMod)) fs.copyFileSync(realMod, modFile);
  else fs.writeFileSync(modFile,
    "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
    "export function writeUsageFile() {}\n");
  fs.writeFileSync(path.join(dir, "console.html"), "<!doctype html><title>stub</title>\n");
  const child = spawn(process.execPath, [serverFile], {
    cwd: dir,
    env: { ...process.env, FLEET_CONSOLE_HOST: host, FLEET_CONSOLE_PORT: String(port),
           GHOSTBUS_DATA: path.join(dir, "data.json") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const started = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 8000);
    const iv = setInterval(() => {
      if (out.includes(`fleet-console on ${host}:${port}`)) { clearTimeout(timer); clearInterval(iv); resolve(true); }
    }, 100);
    child.on("exit", () => { clearTimeout(timer); clearInterval(iv); resolve(false); });
  });
  return { dir, child, out: () => out, started };
}

function ssListenLines(port) {
  try {
    return execFileSync("ss", ["-ltn"], { encoding: "utf8" })
      .split("\n").filter((l) => l.includes(`:${port}`));
  } catch {
    return null; // 本机无 ss：跳过该子断言
  }
}

async function runBootChecks() {
  const port = 18786 + Math.floor(Math.random() * 100);
  const { dir, child, out, started } = await bootServer("127.0.0.1", port);
  try {
    assert.ok(started, `服务端未在 8 秒内输出 fleet-console on 127.0.0.1:${port}；输出：${out().slice(0, 500)}`);
    const status = await httpGet("127.0.0.1", port);
    assert.equal(status, 200, `GET / 应返回 200，实得 ${status}`);
    const lines = ssListenLines(port);
    if (lines !== null) {
      assert.ok(lines.length >= 1, `ss 未找到监听端口 ${port}`);
      // ss 列：State Recv-Q Send-Q Local Address:Port Peer Address:Port；
      // 只看本地地址列（对端列恒为 0.0.0.0:*，不作数）。
      const locals = lines.map((l) => l.trim().split(/\s+/)[3]);
      assert.ok(locals.every((a) => a === `127.0.0.1:${port}`),
        `ss 本地监听地址不是仅 127.0.0.1:${port}：${locals.join(", ")}`);
    } else {
      console.log("     (本机无 ss，跳过 ss 监听地址子断言)");
    }
  } finally {
    child.kill("SIGKILL");
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

await test("7. 功能：默认启动只监听指定 host，HTTP 可达", runBootChecks);

await test("8. 功能：FLEET_CONSOLE_HOST 环境变量覆盖生效", async () => {
  const port = 18786 + Math.floor(Math.random() * 100);
  const { dir, child, out, started } = await bootServer("127.0.0.2", port);
  try {
    assert.ok(started, `服务端未在 8 秒内输出 fleet-console on 127.0.0.2:${port}；输出：${out().slice(0, 500)}`);
    const status = await httpGet("127.0.0.2", port);
    assert.equal(status, 200, `GET / (127.0.0.2) 应返回 200，实得 ${status}`);
  } finally {
    child.kill("SIGKILL");
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`\n${passed} passed, ${failed} failed` + (failures.length ? ` — 失败：${failures.join("；")}` : ""));
assert.equal((failed ? 1 : 0), 0, "[#1830 harness] process.exit adapted to assert");

});

// ===== section: test_console_write_auth_808.mjs (script) =====
const __missing1830_write_auth_808 = ["../server-v99.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1830 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1830_write_auth_808 ? test.skip : test)("test_console_write_auth_808.mjs [#1830 retired: historical fixture missing]", async () => {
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

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE); // 仓库根
const SERVER_FILE = process.env.SERVER_MJS
  ? path.resolve(process.env.SERVER_MJS)
  : path.join(ROOT, "server-v99.mjs");
const BASELINE_B64 = process.env.SERVER_V98_B64
  ? path.resolve(process.env.SERVER_V98_B64)
  : path.join(ROOT, "server-v98.mjs.b64");
const BASELINE_B64_ALT = BASELINE_B64;

const STUB_WRITEBACK = `// 任务 #808 本地测试桩（仅临时运行目录内使用，非交付物）：
// 真实文件在 A7A 控制台目录；此处只提供同名导出，使 server.mjs 能在无 A7A
// 环境下启动；定时器调用返回空结果，不产生任何写操作。
export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }
export function writeUsageFile() {}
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

// 28 个写接口探测表（#781 §5 P1–P24 的入参与文案；W7/W8/W10/W11 见 §5 未探测说明）。
// expectValid：带正确令牌时的业务结果（24 个为业务校验 400/404，4 个走到业务 200）。
const WRITE_PROBES = [
  { id: "W1", method: "POST", path: "/api/review", body: {}, exp: [400, "need id and decision approved|rejected"] },
  { id: "W2", method: "POST", path: "/api/review/bulk", body: {}, exp: [400, "need ids (1-50) and decision approved|rejected"] },
  { id: "W3", method: "POST", path: "/api/review/owner-decision", body: {}, exp: [400, "need ids (1-50) and note"] },
  { id: "W4", method: "POST", path: "/api/gate/999999/release", body: {}, exp: [404, "no task"] },
  { id: "W5", method: "POST", path: "/api/channel/send", body: {}, exp: [400, "need channel name"] },
  { id: "W6", method: "POST", path: "/api/channel/nope/thread/1/reply", body: {}, exp: [400, "need body"] },
  { id: "W7", method: "POST", path: "/api/auto-reassign/toggle", body: {}, exp: [200, null] },
  { id: "W8", method: "POST", path: "/api/auto-reassign/run", body: {}, exp: [200, null] },
  { id: "W9", method: "POST", path: "/api/usage/nudge", body: {}, exp: [400, "need member"] },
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
    CONSOLE_WRITE_AUTH: mode };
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
check("U1 isConsoleWriteRoute 覆盖全部 28 个写接口",
  WRITE_PROBES.every((p) => unit.isConsoleWriteRoute(p.method, p.path.split("?")[0]))
  && unit.WRITE_ROUTES.length === 28,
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
check("U4 写接口只一处 ACAO 设置（读接口保留 *，写接口与预检不带）",
  (serverSrc.match(/setHeader\("Access-Control-Allow-Origin", "\*"\)/g) || []).length === 1);
check("U5 临时运行目录 server.mjs 与交付物字节一致",
  sha256(fs.readFileSync(path.join(runDir, "server.mjs"))) === sha256(serverSrc));

// ---------- 强制鉴权模式（on） ----------
const token = crypto.randomBytes(32).toString("base64url");
const tokenDigest = sha256(Buffer.from(token, "utf8"));
const dirOn = makeRunDir(serverSrc, tokenDigest);
let srv = await startServer(dirOn, 18381, "on");
const base = srv.base;
try {
  // T1：28 个写接口无令牌均为 401，且无业务副作用
  const auditBefore = readAudit(dirOn);
  const snapBefore = snapshotBusiness(dirOn);
  const noTokenRes = [];
  for (const p of WRITE_PROBES) {
    const r = await req(base, p.method, p.path, { body: p.body ?? undefined });
    noTokenRes.push({ id: p.id, status: r.status, text: r.text, acao: r.acao });
  }
  const all401 = noTokenRes.every((r) => r.status === 401 && r.text === '{"error":"unauthorized"}' && r.acao === null);
  check("T1 28 个写接口无令牌均为 401 {\"error\":\"unauthorized\"} 且无 ACAO 头",
    all401, noTokenRes.filter((r) => !(r.status === 401 && r.text === '{"error":"unauthorized"}' && r.acao === null)).map((r) => r.id).join(","));
  const auditAfter = readAudit(dirOn);
  const snapAfter = snapshotBusiness(dirOn);
  const newNonAuth = auditAfter.slice(auditBefore.length).filter((e) => !String(e.action).startsWith("auth."));
  check("T1 无写副作用：业务文件不变、审计无新增业务条目、28 条 auth.denied",
    snapshotDiff(snapBefore, snapAfter).length === 0 && newNonAuth.length === 0
    && countAction(auditAfter, "auth.denied") - countAction(auditBefore, "auth.denied") === 28,
    `diff=${snapshotDiff(snapBefore, snapAfter).join(",")} nonAuth=${newNonAuth.map((e) => e.action).join(",")} deniedDelta=${countAction(auditAfter, "auth.denied") - countAction(auditBefore, "auth.denied")}`);
  check("T1 审计 auth.denied 不含令牌值",
    auditAfter.slice(auditBefore.length).every((e) => !JSON.stringify(e).includes(token)));

  // T2：带正确令牌走业务校验（24 个 400/404 文案与 #781 §5 一致；W7/W8/W10/W11 到业务 200）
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
  check("T2 带正确令牌 28 个写接口走到业务（24 个 400/404 文案与 #781 §5 一致，W7/W8/W10/W11 为 200）",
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
  check("T3 错误令牌与无令牌返回完全一致（28 个状态码与正文相同）", t3ok, t3bad.join(", "));

  // T4：读接口抽查 16 个无令牌均为 200
  const readRes = [];
  for (const p of READ_PATHS) readRes.push({ p, ...(await req(base, "GET", p)) });
  check("T4 读接口抽查 16 个无令牌均为 200",
    readRes.every((r) => r.status === 200), readRes.filter((r) => r.status !== 200).map((r) => `${r.p}=${r.status}`).join(", "));

  // T5：CORS——写接口响应无 ACAO:*，读接口保留 *
  const write400 = await req(base, "POST", "/api/review", { token, body: {} });
  const opt = await fetch(base + "/api/review", { method: "OPTIONS", signal: AbortSignal.timeout(10000) });
  check("T5 写接口响应无 Access-Control-Allow-Origin（401/400/OPTIONS 预检均无），读接口保留 *",
    write400.acao === null && opt.headers.get("access-control-allow-origin") === null
    && readRes.every((r) => r.acao === "*"),
    `write400=${write400.acao} options=${opt.headers.get("access-control-allow-origin")}`);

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
    check("T7 影子模式：28 个写接口无令牌均不拒绝、走到业务（0 个 401）", ok && shadowRes.every((r) => r.status !== 401), bad.join(", "));
    // 三种令牌状态各记一条 auth.shadow
    await req(srvShadow.base, "POST", "/api/review", { token, body: {} });
    await req(srvShadow.base, "POST", "/api/review", { token: "wrong-token", body: {} });
    await req(srvShadow.base, "POST", "/api/review", { body: {} });
    const auditAfter = readAudit(dirShadow);
    const added = auditAfter.slice(auditBefore.length);
    const shadowCount = countAction(added, "auth.shadow");
    const states = ["收到有效令牌", "收到错误令牌", "未收到令牌"].every((s) => added.some((e) => e.action === "auth.shadow" && String(e.detail).includes(s)));
    check("T7 影子模式审计：28+3 条 auth.shadow，覆盖收到/缺失/错误三种状态",
      shadowCount === 31 && states, `shadowCount=${shadowCount} states=${states}`);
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
assert.equal((failures ? 1 : 0), 0, "[#1830 harness] process.exit adapted to assert");

});

// ===== section: test_console_inquiry_headseq_819.mjs (script) =====
const __missing1830_inquiry_headseq_819 = ["../server-v101.mjs", "../server-v100.mjs.b64"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1830 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1830_inquiry_headseq_819 ? test.skip : test)("test_console_inquiry_headseq_819.mjs [#1830 retired: historical fixture missing]", async () => {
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
  assert.equal((failures ? 1 : 0), 0, "[#1830 harness] process.exit adapted to assert");
}

main().catch((e) => {
  console.error("测试运行失败：", e);
  assert.equal((1), 0, "[#1830 harness] process.exit adapted to assert");
});

});

// ===== section: test_console_soul.mjs (framework) =====
const __missing1830_soul = ["../server-soul.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1830 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1830_soul ? describe.skip : describe)("test_console_soul.mjs [#1830 retired: historical fixture missing]", async () => {
// test_console_soul.mjs — 成员 SOUL 编辑与下发服务端单体测试（任务 #312）。
// 用假中转（fake bus MCP）加临时目录跑真实 server-soul.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言；假数据文件可改写，
// 用来模拟下发任务完成（回执）与成员静默。不碰令牌、不联网、不动现网文件。
// 运行：node --test tests/test_console_soul.mjs
// （与 server-soul.mjs 配套：共享区里测试放 tests/、服务端放根目录，
// 本地同样是根目录 server-soul.mjs + tests/ 下本文件，相对路径不变。）

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = fs.existsSync(path.join(HERE, "server-soul.mjs"))
  ? path.join(HERE, "server-soul.mjs")
  : path.join(HERE, "..", "server-soul.mjs");
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const NOW = new Date().toISOString();
const OLD = "2026-11-01T00:00:00.000Z"; // 静默成员的 lastSeen：超 30 分钟

const DATA = {
  seq: 5,
  agents: [
    { name: "chovy", role: "coordinator", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-01", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-02", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
    { name: "worker-03", role: "worker", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: OLD },
    { name: "console", role: "console", joinedAt: "2026-11-29T00:00:00.000Z", lastSeenAt: NOW },
  ],
  tasks: [], messages: [], events: [], files: {},
};

// 假中转：只认 JSON-RPC tools/call，记录每次调用；bus_create_task 返回新建任务。
const busCalls = [];
let nextTaskId = 601;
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
        id: nextTaskId++, title: args.title, body: args.body,
        assignee: args.assignee, status: "queued" }) }] };
    } else {
      result = { content: [{ text: JSON.stringify({ ok: true }) }] };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1, result }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-soul-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

async function req(method, p, body) {
  const r = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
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
function readDataFile() {
  return JSON.parse(fs.readFileSync(dataFile, "utf8"));
}
function writeDataFile(d) {
  fs.writeFileSync(dataFile, JSON.stringify(d));
}
function setTaskInData(task) {
  const d = readDataFile();
  const i = d.tasks.findIndex((t) => t.id === task.id);
  if (i >= 0) d.tasks[i] = { ...d.tasks[i], ...task };
  else d.tasks.push(task);
  writeDataFile(d);
}
async function audit(action, target) {
  const r = await req("GET", "/api/audit?limit=50");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return (r.json.audit || []).filter((a) => a.action === action
    && (!target || a.target === target));
}
function createCallsSince(n) {
  return busCalls.slice(n).filter((c) => c.name === "bus_create_task");
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify(DATA));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-soul.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt") },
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

const SOUL_01 = "# worker-01 的 SOUL\n\n你是 worker-01，舰队成员。";
const SOUL_02 = "# worker-02 的 SOUL\n\n你是 worker-02，舰队成员。";

test("未保存时 GET 返回空 SOUL 与未下发；POST 保存后 GET 读回一致", async () => {
  const g0 = await req("GET", "/api/soul?name=worker-01");
  assert.equal(g0.status, 200, JSON.stringify(g0.json));
  assert.equal(g0.json.soul, "");
  assert.equal(g0.json.status, "未下发");
  assert.equal(g0.json.taskId, null);
  assert.equal(g0.json.dispatchedAt, null);
  assert.equal(g0.json.effectiveAt, null);

  const s = await req("POST", "/api/soul", { name: "worker-01", soul: SOUL_01, by: "chovy" });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal(s.json.ok, true);
  assert.equal(s.json.soul.soul, SOUL_01);
  assert.equal(s.json.soul.status, "未下发");

  const g1 = await req("GET", "/api/soul?name=worker-01");
  assert.equal(g1.status, 200);
  assert.equal(g1.json.soul, SOUL_01);
  assert.equal(g1.json.status, "未下发");
  // 落盘：souls.json 每成员一份。
  const souls = JSON.parse(fs.readFileSync(path.join(tmp, "souls.json"), "utf8"));
  assert.equal(souls.length, 1);
  assert.equal(souls[0].name, "worker-01");
  assert.equal(souls[0].soul, SOUL_01);
});

test("保存成功记一条审计 soul.updated", async () => {
  const hits = await audit("soul.updated", "member:worker-01");
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.equal(hits[0].actor, "chovy");
  assert.match(hits[0].detail, /字节/);
});

test("保存缺字段、空 SOUL、未知成员回 400，不写 souls.json 新记录", async () => {
  assert.equal((await req("POST", "/api/soul", { soul: SOUL_01 })).status, 400);
  assert.equal((await req("POST", "/api/soul", { name: "worker-01" })).status, 400);
  assert.equal((await req("POST", "/api/soul", { name: "worker-01", soul: "  " })).status, 400);
  const r = await req("POST", "/api/soul", { name: "nobody", soul: SOUL_01 });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, "no member");
  const g = await req("GET", "/api/soul");
  assert.equal(g.status, 400);
  assert.equal(g.json.error, "need name");
  const souls = JSON.parse(fs.readFileSync(path.join(tmp, "souls.json"), "utf8"));
  assert.ok(!souls.some((x) => x.name === "nobody"), "失败保存不应落盘");
});

test("无 SOUL 时 dispatch 回 400 no soul，不建中转任务", async () => {
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-02", by: "chovy" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, "no soul");
  assert.equal(createCallsSince(before).length, 0);
});

test("dispatch 成功：建出中转任务且正文含新 SOUL 全文，状态变待确认", async () => {
  const s = await req("POST", "/api/soul", { name: "worker-02", soul: SOUL_02, by: "chovy" });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-02", by: "chovy" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.status, "待确认");
  assert.ok(Number.isInteger(r.json.taskId), "应返回新建任务 id");
  assert.ok(r.json.dispatchedAt, "应返回下发时间");
  const calls = createCallsSince(before);
  assert.equal(calls.length, 1, JSON.stringify(busCalls.slice(before)));
  assert.equal(calls[0].args.assignee, "worker-02");
  assert.equal(calls[0].args.agent, "console");
  assert.match(calls[0].args.title, /SOUL/);
  assert.ok(calls[0].args.body.includes(SOUL_02), "任务正文须含新 SOUL 全文");
  const g = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g.json.status, "待确认");
  assert.equal(g.json.taskId, r.json.taskId);
  assert.equal(g.json.dispatchedAt, r.json.dispatchedAt);
  assert.equal(g.json.lastDispatchedAt, r.json.dispatchedAt);
  const hits = await audit("soul.dispatched", "member:worker-02");
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.match(hits[0].detail, new RegExp(`#${r.json.taskId}`));
});

test("已有未完成下发任务时重复 dispatch 回 409，不建新任务", async () => {
  const g = await req("GET", "/api/soul?name=worker-02");
  const taskId = g.json.taskId;
  setTaskInData({ id: taskId, title: "SOUL 更新：worker-02", assignee: "worker-02",
    status: "queued", createdAt: NOW, updatedAt: NOW });
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-02", by: "chovy" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "already dispatched");
  assert.equal(r.json.taskId, taskId);
  assert.equal(createCallsSince(before).length, 0);
});

test("回执：任务未完成回 409；完成后 receipt 置已生效并记时间", async () => {
  const g = await req("GET", "/api/soul?name=worker-02");
  const taskId = g.json.taskId;
  const r1 = await req("POST", "/api/soul/receipt", { name: "worker-02", taskId, by: "worker-02" });
  assert.equal(r1.status, 409, JSON.stringify(r1.json));
  assert.equal(r1.json.error, "task not done");
  const doneAt = "2026-12-01T14:30:00.000Z";
  setTaskInData({ id: taskId, status: "done", updatedAt: doneAt });
  const r2 = await req("POST", "/api/soul/receipt", { name: "worker-02", taskId, by: "worker-02" });
  assert.equal(r2.status, 200, JSON.stringify(r2.json));
  assert.equal(r2.json.status, "已生效");
  assert.equal(r2.json.effectiveAt, doneAt);
  const g2 = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g2.json.status, "已生效");
  assert.equal(g2.json.effectiveAt, doneAt);
  const hits = await audit("soul.receipt", "member:worker-02");
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.match(hits[0].detail, new RegExp(`#${taskId}`));
});

test("回执 taskId 不符或无待确认时回 404", async () => {
  const r = await req("POST", "/api/soul/receipt", { name: "worker-02", taskId: 999999 });
  assert.equal(r.status, 404);
  assert.equal(r.json.error, "no pending dispatch");
  const r2 = await req("POST", "/api/soul/receipt", { name: "worker-01", taskId: 601 });
  assert.equal(r2.status, 404);
});

test("GET 自动核对：下发任务已完成时读回即为已生效", async () => {
  const soul = "# chovy 的 SOUL\n\n你是总管 chovy。";
  assert.equal((await req("POST", "/api/soul", { name: "chovy", soul })).status, 200);
  const d = await req("POST", "/api/soul/dispatch", { name: "chovy", by: "chovy" });
  assert.equal(d.status, 200, JSON.stringify(d.json));
  setTaskInData({ id: d.json.taskId, title: "SOUL 更新：chovy", assignee: "chovy",
    status: "done", createdAt: NOW, updatedAt: "2026-12-01T14:40:00.000Z" });
  const g = await req("GET", "/api/soul?name=chovy");
  assert.equal(g.json.status, "已生效");
  assert.equal(g.json.effectiveAt, "2026-12-01T14:40:00.000Z");
  assert.equal(g.json.taskId, d.json.taskId);
});

test("静默成员 dispatch 回 409 member-silent，不建任务并记拒绝审计", async () => {
  const soul = "# worker-03 的 SOUL\n\n你是 worker-03。";
  assert.equal((await req("POST", "/api/soul", { name: "worker-03", soul })).status, 200);
  const before = busCalls.length;
  const r = await req("POST", "/api/soul/dispatch", { name: "worker-03", by: "chovy" });
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.error, "member-silent");
  assert.equal(r.json.agent, "worker-03");
  assert.equal(createCallsSince(before).length, 0);
  const g = await req("GET", "/api/soul?name=worker-03");
  assert.equal(g.json.status, "未下发");
  assert.equal(g.json.taskId, null);
  const hits = await audit("soul.dispatch-refused", "member:worker-03");
  assert.equal(hits.length, 1, JSON.stringify(hits));
});

test("已生效后保存新 SOUL：状态回未下发，最近下发时间保留", async () => {
  const g0 = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g0.json.status, "已生效");
  const dispatchedAt = g0.json.dispatchedAt;
  assert.ok(dispatchedAt, "应有最近下发时间");
  const soul2 = SOUL_02 + "\n\n补充一句新要求。";
  const s = await req("POST", "/api/soul", { name: "worker-02", soul: soul2, by: "chovy" });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal(s.json.soul.status, "未下发");
  assert.equal(s.json.soul.taskId, null);
  assert.equal(s.json.soul.effectiveAt, null);
  assert.equal(s.json.soul.dispatchedAt, dispatchedAt);
  const g1 = await req("GET", "/api/soul?name=worker-02");
  assert.equal(g1.json.soul, soul2);
  assert.equal(g1.json.status, "未下发");
});

test("相同文本重复保存不改状态、不重复记 soul.updated 审计", async () => {
  const before = (await audit("soul.updated", "member:worker-01")).length;
  const g0 = await req("GET", "/api/soul?name=worker-01");
  assert.equal(g0.json.status, "未下发");
  const s = await req("POST", "/api/soul", { name: "worker-01", soul: SOUL_01, by: "chovy" });
  assert.equal(s.status, 200);
  assert.equal(s.json.soul.status, "未下发");
  const afterCount = (await audit("soul.updated", "member:worker-01")).length;
  assert.equal(afterCount, before, "相同文本重复保存不应再记审计");
});

});

// ===== section: test_console_cmdk_825.mjs (framework) =====
const __missing1830_cmdk_825 = ["../console-v103.html", "../console-v102.html"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1830 retired obsolete/historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1830_cmdk_825 ? describe.skip : describe)("test_console_cmdk_825.mjs [#1830 retired: historical fixture missing]", async () => {
// test_console_cmdk_825.mjs — 命令面板 Cmd+K：控制台侧界面桩测试（任务 #825）。
// 不联网、不调服务端；用桩 DOM 直接调用从 console.html 抽取的真实命令面板函数。
// 运行：node --test tests/test_console_cmdk_825.mjs
// 对基线复跑：CMDK_HTML=../console-v102.html node --test tests/test_console_cmdk_825.mjs
// （基线应至少 3 项失败：无命令面板代码块、无浮层、无样式）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_FILE = process.env.CMDK_HTML
  ? path.resolve(process.env.CMDK_HTML)
  : path.join(HERE, "..", "console-v103.html");
const BASE_HTML = path.join(HERE, "..", "console-v102.html");
const html = fs.readFileSync(HTML_FILE, "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function grab(re, label) {
  const m = script.match(re);
  assert.ok(m, `抽取 ${label} 失败`);
  return m[0];
}

// 桩 DOM：按 id 取同一对象；cmdk 代码只读写 hidden/value/innerHTML，
// 并用 document.querySelector 找派发按钮、用 document.addEventListener 绑按键。
function makeCmdk({ hasDispatch = true } = {}) {
  const els = {};
  const el = (id) => {
    if (!els[id]) {
      els[id] = {
        id, innerHTML: "", textContent: "", value: "",
        hidden: id === "cmdk-overlay",
        style: {}, dataset: {}, focused: false, clicked: 0, scrolled: false,
        listeners: {},
        classList: { toggle() {}, add() {}, remove() {} },
        querySelectorAll: () => [],
        addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
        focus() { this.focused = true; },
        click() { this.clicked += 1; },
        scrollIntoView() { this.scrolled = true; },
      };
    }
    return els[id];
  };
  const dispatchBtn = hasDispatch ? el("tpl-dispatch-btn") : null;
  const keyHandlers = [];
  const document = {
    querySelector: (sel) => (sel === "[data-tpl-dispatch]" ? dispatchBtn : null),
    querySelectorAll: () => [],
    getElementById: (id) => el(id),
    addEventListener(type, fn) { if (type === "keydown") keyHandlers.push(fn); },
  };
  const switched = [];
  const switchTab = (name) => { switched.push(name); };
  const src = [
    grab(/const \$ = [^\n]+\n/, "$"),
    grab(/const esc = [^\n]+\n/, "esc"),
    grab(/const PAGE_TITLES = \{[^}]*\};/, "PAGE_TITLES"),
    grab(/\/\* ---------- 命令面板 Cmd\+K \(#825\) ---------- \*\/[\s\S]*?\/\* ---------- \/命令面板 \(#825\) ---------- \*\//, "cmdk block"),
  ].join("\n");
  const api = eval(src + `\n;({
    cmdkFilter, cmdkAllItems, cmdkShow, cmdkHide, cmdkMove, cmdkRun,
    getState: () => ({ open: cmdkOpen, selected: cmdkSelected,
      current: cmdkCurrent.slice() }),
  });`);
  const fireKey = (e) => {
    const ev = { key: "", metaKey: false, ctrlKey: false,
      preventDefault() { ev.defaultPrevented = true; }, ...e };
    keyHandlers.forEach((fn) => fn(ev));
    return ev;
  };
  const renderedLabels = () => [...els["cmdk-list"].innerHTML.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
  const input = (v) => {
    els["cmdk-input"].value = v;
    (els["cmdk-input"].listeners.input || []).forEach((fn) => fn());
  };
  return { ...api, els, switched, dispatchBtn, fireKey, renderedLabels, input };
}

test("内联 JS 抽出：node --check 通过", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cmdk-825-"));
  try {
    const f = path.join(tmp, "console-inline.js");
    fs.writeFileSync(f, script);
    execFileSync(process.execPath, ["--check", f], { encoding: "utf8" });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("Cmd+K 打开：浮层显示、输入框聚焦、列出 11 个标签页 + 3 个动作", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  assert.equal(t.getState().open, true);
  assert.equal(t.els["cmdk-overlay"].hidden, false);
  assert.equal(t.els["cmdk-input"].focused, true);
  assert.equal(t.getState().current.length, 14);
  assert.deepEqual(t.renderedLabels().slice(0, 3), ["总览", "告警", "审计"]);
  assert.ok(t.renderedLabels().includes("派发模板任务"));
  assert.ok(t.renderedLabels().includes("刷新数据"));
  assert.ok(t.renderedLabels().includes("跳到待审区"));
});

test("Ctrl+K 也能打开（Windows）", () => {
  const t = makeCmdk();
  t.fireKey({ key: "K", ctrlKey: true });
  assert.equal(t.getState().open, true);
  assert.equal(t.getState().current.length, 14);
});

test("输入过滤：待审命中标签页与动作共 2 项；告警 1 项；无匹配显示空态", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.input("待审");
  assert.deepEqual(t.renderedLabels(), ["待审区", "跳到待审区"]);
  t.input("告警");
  assert.deepEqual(t.renderedLabels(), ["告警"]);
  t.input("不存在的命令");
  assert.equal(t.renderedLabels().length, 0);
  assert.match(t.els["cmdk-list"].innerHTML, /没有匹配的命令/);
  t.input("");
  assert.equal(t.getState().current.length, 14);
});

test("键盘导航：下移/上移换选、回车跳到对应页", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.fireKey({ key: "ArrowDown" });
  t.fireKey({ key: "ArrowDown" });
  assert.equal(t.getState().selected, 2);
  assert.match(t.els["cmdk-list"].innerHTML, /cmdk-item is-selected[^>]*><span>审计<\/span>/);
  t.fireKey({ key: "ArrowUp" });
  assert.equal(t.getState().selected, 1);
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["alerts"]);
  assert.equal(t.getState().open, false);
  assert.equal(t.els["cmdk-overlay"].hidden, true);
});

test("回车执行动作：刷新数据点刷新按钮；派发模板任务跳看板并聚焦派发按钮", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.input("刷新数据");
  t.fireKey({ key: "Enter" });
  assert.equal(t.els["refresh-btn"].clicked, 1);
  assert.deepEqual(t.switched, []);
  t.fireKey({ key: "k", metaKey: true });
  t.input("派发模板任务");
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["board"]);
  assert.equal(t.dispatchBtn.focused, true);
  assert.equal(t.dispatchBtn.scrolled, true);
});

test("派发模板任务：无模板时聚焦新建模板输入框", () => {
  const t = makeCmdk({ hasDispatch: false });
  t.fireKey({ key: "k", metaKey: true });
  t.input("派发模板任务");
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["board"]);
  assert.equal(t.els["tpl-name"].focused, true);
});

test("Esc 关闭；关闭后方向键与回车不再执行", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.fireKey({ key: "Escape" });
  assert.equal(t.getState().open, false);
  assert.equal(t.els["cmdk-overlay"].hidden, true);
  t.fireKey({ key: "ArrowDown" });
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, []);
});

test("静态检查：浮层在各页之外、position:fixed；样式只用现有令牌，无新增配色", () => {
  assert.ok(html.includes('id="cmdk-overlay"'), "缺少 #cmdk-overlay");
  assert.ok(html.includes('id="cmdk-input"'), "缺少 #cmdk-input");
  assert.ok(html.includes('id="cmdk-list"'), "缺少 #cmdk-list");
  assert.ok(html.includes('class="cmdk-overlay" id="cmdk-overlay" hidden'), "浮层默认应 hidden");
  // 浮层在全部 data-pane 页之后（不在任何一页内部），且为 fixed 定位，不占文档流
  assert.ok(html.indexOf('id="cmdk-overlay"') > html.lastIndexOf("data-pane="),
    "浮层应在各页标记之后");
  const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const cmdkCss = style.slice(style.indexOf("/* #825")).replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(cmdkCss, /\.cmdk-overlay\{position:fixed/);
  assert.ok(!/#[0-9a-fA-F]{3,8}/.test(cmdkCss), "命令面板样式不应含新增十六进制配色：" + cmdkCss.slice(0, 200));
  assert.ok(!/box-shadow/.test(cmdkCss), "命令面板样式不应新增阴影配色");
  // 各页数量与基线一致：只加浮层，不动页面
  assert.equal((html.match(/data-pane="/g) || []).length,
    (fs.readFileSync(BASE_HTML, "utf8").match(/data-pane="/g) || []).length);
});

// ---- diff 范围：只改命令面板相关处（每个增删 hunk 至少含一处命令面板关键词） ----
test("diff 范围：相对基线 console-v102.html，每个 hunk 都属命令面板相关", () => {
  let diffOut = "";
  try { execFileSync("diff", ["-U3", BASE_HTML, HTML_FILE], { encoding: "utf8" }); }
  catch (e) { diffOut = e.stdout || ""; }
  const hunks = diffOut.split(/^@@/m).slice(1).map((h) => "@@" + h);
  assert.ok(hunks.length > 0, "应有改动");
  const badHunks = hunks.filter((h) => !/cmdk|命令面板|825/i.test(h));
  assert.deepEqual(badHunks, [], JSON.stringify(badHunks).slice(0, 500));
});

});

// ===== section: test_console_fix_batch1_936.mjs (framework) =====
describe("test_console_fix_batch1_936.mjs", async () => {
// tests/test_console_fix_batch1_936.mjs — 任务 #936 修复批一。
// 运行：node --test tests/test_console_fix_batch1_936.mjs
// 基线对照：TEST_CONSOLE_HTML=<console-v120.html> TEST_SERVER_SRC=<server-v114.mjs> 同命令（应多项失败）
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#949）：优先仓库 ../console/ 下现行版（仓库根旧
// console.html/server.mjs 会遮蔽），无 console/ 时回落同级交付布局
// ../console.html、../server.mjs；环境变量覆盖保留。
const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");
const siblingHtmlPath = path.join(HERE, "..", "console.html");
const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");
const siblingServerPath = path.join(HERE, "..", "server.mjs");
const defaultHtmlPath = fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath;
const defaultServerPath = fs.existsSync(consoleServerPath) ? consoleServerPath : siblingServerPath;
const HTML = fs.readFileSync(process.env.TEST_CONSOLE_HTML || defaultHtmlPath, "utf8");
const SERVER_SRC = process.env.TEST_SERVER_SRC || defaultServerPath;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task936-"));
fs.copyFileSync(path.resolve(SERVER_SRC), path.join(tmp, "server-under-test.mjs"));
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback(){throw new Error('stub')}\n"
  + "export function writeUsageFile(){throw new Error('stub')}\n"
  + "export function parseUsageReport(){return null}\n"
  + "export function findReportText(){return null}\n"
  + "export function isUsageStale(){return false}\n" // [#1830 harness] stub exports added for current server import, assertions unchanged
  + "export function parseUsageResetMs(){return NaN}\n");
const mod = await import(pathToFileURL(path.join(tmp, "server-under-test.mjs")).href);

test("问题1 reset 三格式都能解析（JST/UTC/ISO），垃圾回 NaN", () => {
  assert.equal(typeof mod.parseUsageResetMs, "function", "基线无 parseUsageResetMs");
  const jst = mod.parseUsageResetMs("2026-12-14 00:46 JST");
  assert.equal(new Date(jst).toISOString(), "2026-12-13T15:46:00.000Z");
  assert.equal(mod.parseUsageResetMs("2026-12-13 15:46 UTC"), jst);
  assert.equal(mod.parseUsageResetMs("2026-12-13T15:46:00.000Z"), jst);
  assert.equal(mod.parseUsageResetMs("2026-12-14 00:46"), jst);
  assert.ok(Number.isNaN(mod.parseUsageResetMs("下周一")));
  assert.ok(Number.isNaN(mod.parseUsageResetMs("")));
});

test("问题1 forecast：台账三成员 JST reset 不再全是 no-reset", () => {
  const now = Date.parse("2026-12-11T09:00:00.000Z");
  const usage = { alert_at_pct: 80, pause_at_pct: 95,
    members: ["chovy", "worker-01", "worker-02"].map((name, i) => ({
      name, week_pct: 60 + i * 5, reset: "2026-12-14 00:46 JST",
      asof: "2026-12-11 18:00 任务 1 回报" })),
    history: ["chovy", "worker-01", "worker-02"].flatMap((name, i) => [
      { member: name, week_pct: 50 + i * 5, recorded_at: "2026-12-11T10:00:00+09:00" },
      { member: name, week_pct: 60 + i * 5, recorded_at: "2026-12-11T18:00:00+09:00" }]) };
  const out = mod.computeUsageForecast(usage, now);
  for (const m of out.members) {
    assert.notEqual(m.status, "no-reset", m.member);
    assert.notEqual(m.status, "reset-unparseable", m.member);
    assert.equal(typeof m.forecast, "number", m.member);
  }
  const bad = mod.computeUsageForecast({ members: [{ name: "x", week_pct: 10, reset: "下周一" }],
    history: [{ member: "x", week_pct: 5, recorded_at: "2026-12-11T10:00:00+09:00" },
              { member: "x", week_pct: 10, recorded_at: "2026-12-11T18:00:00+09:00" }] }, now);
  assert.equal(bad.members[0].status, "reset-unparseable");
});

test("问题1 前端文案区分无重置/无法解析/已过", () => {
  assert.match(HTML, /reset-unparseable/);
  assert.match(HTML, /重置时间格式无法解析/);
  assert.match(HTML, /台账无重置时间/);
  assert.match(HTML, /重置时间已过/);
});

test("问题5/D2 总览告警面板改一句话摘要，列表已删", () => {
  assert.ok(!HTML.includes('id="ov-alert-list"'), "总览告警列表仍在");
  assert.match(HTML, /详情只在告警页/);
});

test("问题19/D3 左下只留连接状态，seq 只留顶栏一处且换主人语言", () => {
  assert.ok(!HTML.includes("中转 seq"), "中转 seq 术语仍在");
  assert.match(HTML, /数据序号/);
  assert.match(HTML, /\$\('ws'\)\.textContent = '已连接'/);
});

test("D4 最近动态只留总览，用量页该面板已删", () => {
  assert.ok(!HTML.includes('id="events"'), "用量页最近动态仍在");
  assert.ok(HTML.includes('id="ov-events"'));
});

test("问题8/D6 导出报表只留用量页，看板改链接注明内容", () => {
  assert.ok(!HTML.includes('id="report-btn-board"'));
  assert.ok(HTML.includes('id="report-btn-usage"'));
  assert.match(HTML, /周报表（任务与用量汇总）在用量页导出/);
});

test("问题13 用量表合并时间列+固定布局，催报列在", () => {
  assert.match(HTML, /重置 \/ 数据时间/);
  assert.match(HTML, /data-table--usage\{width:100%;table-layout:fixed\}/);
  assert.ok(!HTML.includes("<th>重置时间</th><th>数据时间</th>"));
});

test("问题18 告警 kind 中文映射，英文作小字", () => {
  assert.match(HTML, /ALERT_KIND_ZH/);
  assert.match(HTML, /'usage-near': '用量接近警戒线'/);
  assert.match(HTML, /'task-queued-long': '任务排队过久'/);
  assert.match(HTML, /alertKindLabel\(h\.kind\)/);
});

test("问题4 总览裸术语换主人语言并解释未知影响", () => {
  assert.ok(!HTML.includes("依赖冷却判定未知"));
  assert.ok(!HTML.includes("开机自检未知"));
  assert.match(HTML, /旧文件清理核查：暂无判定结果（不影响派活/);
  assert.match(HTML, /开机自检：暂无结果/);
});

test("告警线 80/95 未改", () => {
  const src = fs.readFileSync(path.resolve(SERVER_SRC), "utf8");
  assert.match(src, /USAGE_FORECAST_WARN_PCT = 80/);
  assert.match(src, /USAGE_FORECAST_STOP_PCT = 95/);
});

});
