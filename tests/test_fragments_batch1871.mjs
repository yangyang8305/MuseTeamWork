// #1871 merged candidate test_fragments_batch1871.mjs: 40 alphabetical next fragments batch1871, original filenames as section names, assertions verbatim.
// Closure isolation per section, import union, script sections wrapped in single test,
// process.exit adapted to assert.equal(...,0) with [#1871 harness] note. Candidate only, not merged into repo.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs, { existsSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test, { after, before, describe } from "node:test";
import { fileURLToPath } from "node:url";

// ===== section: test_fleet_ws_bind_810.mjs (script) =====
const __missing1871_test_fleet_ws_bind_810_mjs = ["../fleet-ws-bind-810.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1871 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1871_test_fleet_ws_bind_810_mjs ? test.skip : test)("test_fleet_ws_bind_810.mjs [#1871 retired: historical fixture missing]", async () => {
// tests/test_fleet_ws_bind_810.mjs — 任务 #810：fleet-ws 8378 只绑组网 IP
// 用法：node tests/test_fleet_ws_bind_810.mjs [目标 fleet-ws 文件路径]
//   目标缺省：tests/ 目录的上级目录下的 fleet-ws-bind-810.mjs
//   （即中转共享区 task-810/fleet-ws-bind-810.mjs.b64 解码后与 tests/ 同级存放时）。
//   也可指向基线 v98 文件做对照：基线应在静态断言与功能断言上失败。
// 功能断言会把目标文件复制到临时目录后真实启动（FLEET_WS_HOST=127.0.0.1，
// 临时端口、临时 ROOT、临时 token），只验证监听行为与 PUT/GET 回归，不改目标文件、
// 不部署、不动现网。

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 本机 NODE_USE_ENV_PROXY=1 且 no_proxy 只含 127.0.0.1：http.get 到 127.0.0.2
// 会被误走出口代理（Node 在启动时已按该变量启用代理，事后删变量无效；
// 实测 env -u 掉代理变量的全新进程即 200）。故 HTTP 探测改用 net 直连，
// 完全不走代理逻辑，在任何机器上都直连回环。
function rawRequest(host, port, method, reqPath, headers = {}, body = "") {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    const timer = setTimeout(() => { sock.destroy(); resolve({ status: 0, body: "" }); }, 5000);
    let buf = Buffer.alloc(0);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const text = buf.toString("utf8");
      const m = text.match(/^HTTP\/\d(?:\.\d)? (\d{3})/);
      const hdrEnd = text.indexOf("\r\n\r\n");
      if (!m || hdrEnd === -1) { sock.destroy(); resolve({ status: 0, body: "" }); return; }
      const head = text.slice(0, hdrEnd);
      let payload = text.slice(hdrEnd + 4);
      const clen = Number((head.match(/content-length:\s*(\d+)/i) || [0, -1])[1]);
      if (clen >= 0) payload = payload.slice(0, clen);
      // chunked 传输：去掉块大小行
      if (/transfer-encoding:\s*chunked/i.test(head)) {
        let out = "";
        let rest = payload;
        for (;;) {
          const nl = rest.indexOf("\r\n");
          if (nl === -1) break;
          const n = parseInt(rest.slice(0, nl), 16);
          if (!n) break;
          out += rest.slice(nl + 2, nl + 2 + n);
          rest = rest.slice(nl + 2 + n + 2);
        }
        payload = out;
      }
      sock.destroy();
      resolve({ status: Number(m[1]), body: payload });
    };
    const head = `${method} ${reqPath} HTTP/1.0\r\nHost: ${host}:${port}\r\n` +
      Object.entries(headers).map(([k, v]) => `${k}: ${v}\r\n`).join("") +
      `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n`;
    sock.on("connect", () => sock.write(head + body));
    sock.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      const text = buf.toString("utf8");
      const hdrEnd = text.indexOf("\r\n\r\n");
      if (hdrEnd === -1) return;
      const clen = Number((text.slice(0, hdrEnd).match(/content-length:\s*(\d+)/i) || [0, -1])[1]);
      // 有 Content-Length 且正文已到齐：可提前结束；无则等连接关闭（服务端用 Connection: close）
      if (clen >= 0 && text.slice(hdrEnd + 4).length >= clen) finish();
    });
    sock.on("error", () => finish());
    sock.on("close", () => finish());
  });
}

function tcpConnectable(host, port) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    const timer = setTimeout(() => { sock.destroy(); resolve(false); }, 3000);
    sock.on("connect", () => { clearTimeout(timer); sock.destroy(); resolve(true); });
    sock.on("error", () => { clearTimeout(timer); resolve(false); });
  });
}

const target = path.resolve(process.argv[2] || path.join(HERE, "..", "fleet-ws-bind-810.mjs"));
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
  assert.match(src, /const HOST = process\.env\.FLEET_WS_HOST \|\| "100\.126\.115\.63"/);
});

await test("2. 环境变量覆盖：HOST 取自 FLEET_WS_HOST", () => {
  assert.ok(src.includes("process.env.FLEET_WS_HOST"),
    "源码中找不到 process.env.FLEET_WS_HOST");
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

await test("5. PORT 默认 8378 不变", () => {
  assert.match(src, /const PORT = Number\(process\.env\.FLEET_WS_PORT \|\| 8378\)/);
});

await test("6. PORT 定义行与 v98 基线完全一致（只改监听，不动端口口径）", () => {
  const portLines = src.split("\n").filter((l) => l.startsWith("const PORT ="));
  assert.equal(portLines.length, 1, `PORT 定义行应恰好 1 行，实得 ${portLines.length}`);
  assert.equal(portLines[0], "const PORT = Number(process.env.FLEET_WS_PORT || 8378);");
});

// ---- 功能断言：真实启动 ----
const TOKEN = "test-token-810";
async function bootServer(host, port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bind810-"));
  const serverFile = path.join(dir, "fleet-ws.mjs");
  fs.copyFileSync(target, serverFile);
  const child = spawn(process.execPath, [serverFile], {
    cwd: dir,
    env: { ...process.env, FLEET_WS_HOST: host, FLEET_WS_PORT: String(port),
           FLEET_WS_ROOT: path.join(dir, "ws"), FLEET_WS_TOKEN: TOKEN },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const started = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 8000);
    const iv = setInterval(() => {
      if (out.includes(`fleet-ws on ${host}:${port}`)) { clearTimeout(timer); clearInterval(iv); resolve(true); }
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
  const port = 18378 + Math.floor(Math.random() * 100);
  const { dir, child, out, started } = await bootServer("127.0.0.1", port);
  try {
    assert.ok(started, `服务端未在 8 秒内输出 fleet-ws on 127.0.0.1:${port}；输出：${out().slice(0, 500)}`);
    // 7a. 只绑指定 host：127.0.0.1 可达且 /list 正常返回
    const list = await rawRequest("127.0.0.1", port, "GET", "/list?dir=", { "x-fleet-token": TOKEN });
    assert.equal(list.status, 200, `GET /list 应返回 200，实得 ${list.status}：${list.body.slice(0, 200)}`);
    assert.deepEqual(JSON.parse(list.body), [], "空工作区 /list 应返回 []");
    // 7b. 拒绝非组网 IP：127.0.0.2 上同一端口应连不上（未监听该地址）
    const other = await tcpConnectable("127.0.0.2", port);
    assert.equal(other, false, "127.0.0.2 仍能连上，说明未只绑 127.0.0.1");
    // 7c. ss 佐证（如有 ss）：本地监听地址只含 127.0.0.1:port
    const lines = ssListenLines(port);
    if (lines !== null) {
      assert.ok(lines.length >= 1, `ss 未找到监听端口 ${port}`);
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

await test("7. 功能：默认启动只监听指定 host、非组网 IP 连不上、/list 可达", runBootChecks);

await test("8. 功能：FLEET_WS_HOST 环境变量覆盖生效", async () => {
  const port = 18378 + Math.floor(Math.random() * 100);
  const { dir, child, out, started } = await bootServer("127.0.0.2", port);
  try {
    assert.ok(started, `服务端未在 8 秒内输出 fleet-ws on 127.0.0.2:${port}；输出：${out().slice(0, 500)}`);
    const list = await rawRequest("127.0.0.2", port, "GET", "/list?dir=", { "x-fleet-token": TOKEN });
    assert.equal(list.status, 200, `GET /list (127.0.0.2) 应返回 200，实得 ${list.status}`);
    const refused = await tcpConnectable("127.0.0.1", port);
    assert.equal(refused, false, "127.0.0.1 仍能连上，说明未只绑 127.0.0.2");
  } finally {
    child.kill("SIGKILL");
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await test("9. 功能回归：PUT/GET 文件往返与 /list 正常", async () => {
  const port = 18378 + Math.floor(Math.random() * 100);
  const { dir, child, out, started } = await bootServer("127.0.0.1", port);
  try {
    assert.ok(started, `服务端未启动；输出：${out().slice(0, 500)}`);
    const put = await rawRequest("127.0.0.1", port, "PUT", "/files/hello-810.txt",
      { "x-fleet-token": TOKEN }, "hello bind 810");
    assert.equal(put.status, 200, `PUT 应返回 200，实得 ${put.status}：${put.body.slice(0, 200)}`);
    const get = await rawRequest("127.0.0.1", port, "GET", "/files/hello-810.txt",
      { "x-fleet-token": TOKEN });
    assert.equal(get.status, 200, `GET 应返回 200，实得 ${get.status}`);
    assert.equal(get.body, "hello bind 810", "GET 回读内容与 PUT 不一致");
    const list = await rawRequest("127.0.0.1", port, "GET", "/list?dir=", { "x-fleet-token": TOKEN });
    const names = JSON.parse(list.body).map((e) => e.name);
    assert.ok(names.includes("hello-810.txt"), `/list 未列出 hello-810.txt：${list.body}`);
    // 无 token 应 403（bad token）
    const noAuth = await rawRequest("127.0.0.1", port, "GET", "/list?dir=", {});
    assert.equal(noAuth.status, 403, `无 token 应返回 403，实得 ${noAuth.status}`);
  } finally {
    child.kill("SIGKILL");
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`\n${passed} passed, ${failed} failed` + (failures.length ? ` — 失败：${failures.join("；")}` : ""));
assert.equal((failed ? 1 : 0), 0, "[#1871 harness] process.exit adapted to assert");

});
