// tests/test_console_bind_host_786.mjs — 任务 #786：控制台监听只绑组网 IP
// 用法：node tests/test_console_bind_host_786.mjs [目标 server 文件路径]
//   目标缺省：tests/ 目录的上级目录下的 server-bind-786.mjs
//   （即中转共享区 task-786/server-bind-786.mjs.b64 解码后与 tests/ 同级存放时）。
//   也可指向基线 v93 文件做对照：基线应在静态断言与功能断言上失败。
// 功能断言会把目标文件复制到临时目录后真实启动（FLEET_CONSOLE_HOST=127.0.0.1，
// 临时端口），只验证监听行为，不改目标文件、不部署、不动现网。
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
    "export function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");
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
process.exit(failed ? 1 : 0);
