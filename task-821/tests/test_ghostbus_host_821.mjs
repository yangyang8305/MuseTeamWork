// 任务 #821 新测试：GhostBus 8377 改绑组网 IP
// 用法（总管独立复跑）：在 task-821/ 目录下执行
//   node tests/test_ghostbus_host_821.mjs
// 只依赖同目录的 http-server.mjs（交付物）、http-server-orig.mjs.b64
// （基线对照）与 tests/fixtures/{core,handler,tools}.mjs + board.html
// （A7A 原文件逐字节副本，仅供测试跑真服务端，未改动）；服务端在临时运行
// 目录启动（127.0.0.1 随机端口、--store :memory:、不设 GHOSTBUS_KEY），用
// /health 与 ss 核对实际绑定地址，不碰现网 ghostbus、不重启任何服务。
// 退出码：全部通过 0；任一检查失败 1。
// 覆盖：T1–T6 在修复版上应全部通过；B1–B3 在现行版上复现旧行为
// （对照通过＝缺陷存在：环境变量被忽略、仍绑所有网卡）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TASK_DIR = path.dirname(HERE);
const SERVER_FILE = path.join(TASK_DIR, "http-server.mjs");
const BASELINE_B64 = path.join(TASK_DIR, "http-server-orig.mjs.b64");
const FIXTURES = ["core.mjs", "handler.mjs", "tools.mjs", "board.html"];

let failures = 0;
let passes = 0;
function check(name, ok, detail) {
  if (ok) { passes++; console.log(`PASS ${name}`); }
  else { failures++; console.log(`FAIL ${name}${detail ? " — " + detail : ""}`); }
}
function randPort() { return 21000 + Math.floor(Math.random() * 8000); }

function makeRunDir(serverSrc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "task-821-"));
  fs.writeFileSync(path.join(dir, "http-server.mjs"), serverSrc);
  for (const f of FIXTURES) {
    fs.copyFileSync(path.join(TASK_DIR, "tests", "fixtures", f), path.join(dir, f));
  }
  return dir;
}
function startServer(dir, port, hostEnv) {
  const env = { ...process.env };
  if (hostEnv === undefined) delete env.GHOSTBUS_HOST;
  else env.GHOSTBUS_HOST = hostEnv;
  delete env.GHOSTBUS_PORT;
  delete env.GHOSTBUS_KEY;
  const child = spawn(process.execPath,
    [path.join(dir, "http-server.mjs"), "--port", String(port), "--store", ":memory:"],
    { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stdout.on("data", (c) => { out += c; });
  child.stderr.on("data", (c) => { err += c; });
  return { child, get out() { return out; }, get err() { return err; } };
}
async function stopServer(srv) {
  if (!srv || !srv.child) return;
  const c = srv.child;
  if (c.exitCode === null) {
    c.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 500));
    if (c.exitCode === null) c.kill("SIGKILL");
  }
}
async function waitHealth(host, port, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://${host}:${port}/health`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return { ok: true, body: await r.json() };
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  return { ok: false };
}
async function waitExit(srv, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (srv.child.exitCode !== null) return srv.child.exitCode;
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}
function listenAddrs(port) {
  try {
    const out = execFileSync("ss", ["-tln"], { encoding: "utf8", timeout: 5000 });
    const addrs = [];
    for (const line of out.split("\n")) {
      const f = line.trim().split(/\s+/);
      if (f.length >= 4 && f[0] === "LISTEN") {
        const local = f[3] || "";
        if (local.endsWith(":" + port)) addrs.push(local.slice(0, -String(port).length - 1));
      }
    }
    return addrs;
  } catch { return null; }
}
const isWildcard = (a) => a === "*" || a === "0.0.0.0";

async function main() {
  const fixedSrc = fs.readFileSync(SERVER_FILE, "utf8");

  // ---------- 修复版 ----------
  // T1：环境变量覆盖为 127.0.0.1——/health 通，启动日志印该 host。
  {
    const dir = makeRunDir(fixedSrc);
    const port = randPort();
    const srv = startServer(dir, port, "127.0.0.1");
    try {
      const h = await waitHealth("127.0.0.1", port);
      check("T1 GHOSTBUS_HOST=127.0.0.1：/health 通、日志印该 host",
        h.ok && h.body && h.body.ok === true && srv.err.includes(`http://127.0.0.1:${port}`),
        `health=${JSON.stringify(h)} err=${srv.err.slice(-300)}`);
      // T2：绑定范围——只绑 127.0.0.1，不绑所有网卡。
      const addrs = listenAddrs(port);
      check("T2 GHOSTBUS_HOST=127.0.0.1：ss 只见 127.0.0.1，不见通配",
        Array.isArray(addrs) && addrs.length === 1 && addrs[0] === "127.0.0.1",
        `addrs=${JSON.stringify(addrs)}`);
    } finally { await stopServer(srv); }
  }

  // T3：环境变量覆盖为 0.0.0.0——显式通配仍可用（opt-in），/health 通、ss 见通配。
  {
    const dir = makeRunDir(fixedSrc);
    const port = randPort();
    const srv = startServer(dir, port, "0.0.0.0");
    try {
      const h = await waitHealth("127.0.0.1", port);
      const addrs = listenAddrs(port);
      check("T3 GHOSTBUS_HOST=0.0.0.0：显式通配仍可用，/health 通、ss 见通配",
        h.ok && Array.isArray(addrs) && addrs.some(isWildcard),
        `health=${h.ok} addrs=${JSON.stringify(addrs)} err=${srv.err.slice(-200)}`);
    } finally { await stopServer(srv); }
  }

  // T4：缺省 host——本机无组网 IP 时应以 EADDRNOTAVAIL 退出（指明
  // 100.126.115.63）；在 A7A 上则应起在 100.126.115.63、不用通配。
  {
    const dir = makeRunDir(fixedSrc);
    const port = randPort();
    const srv = startServer(dir, port, undefined);
    try {
      const code = await waitExit(srv, 6000);
      if (code !== null) {
        check("T4 缺省 host：本机无组网 IP，EADDRNOTAVAIL 指明 100.126.115.63",
          code !== 0 && srv.err.includes("EADDRNOTAVAIL") && srv.err.includes("100.126.115.63"),
          `exit=${code} err=${srv.err.slice(-300)}`);
      } else {
        const h = await waitHealth("100.126.115.63", port);
        const addrs = listenAddrs(port);
        check("T4 缺省 host：在组网 IP 本机起在 100.126.115.63、不用通配",
          h.ok && Array.isArray(addrs) && addrs.length === 1 && addrs[0] === "100.126.115.63",
          `health=${h.ok} addrs=${JSON.stringify(addrs)}`);
      }
    } finally { await stopServer(srv); }
  }

  // T5/T6：源码静态检查（HOST 为交付实现所用的常量名）。
  check("T5 源码：读 GHOSTBUS_HOST、listen 带 host、旧无 host 调用已消失",
    fixedSrc.includes("process.env.GHOSTBUS_HOST")
    && /server\.listen\(port, (HOST|host),/.test(fixedSrc)
    && !fixedSrc.includes("server.listen(port, () =>"),
    "");
  check("T6 源码：0.0.0.0 字面量不再出现",
    !fixedSrc.includes("0.0.0.0"), "");

  // ---------- 现行版基线对照 ----------
  const baselineSrc = Buffer.from(fs.readFileSync(BASELINE_B64, "utf8"), "base64").toString("utf8");

  // B1：基线忽略 GHOSTBUS_HOST=127.0.0.1，仍绑所有网卡。
  {
    const dir = makeRunDir(baselineSrc);
    const port = randPort();
    const srv = startServer(dir, port, "127.0.0.1");
    try {
      const h = await waitHealth("127.0.0.1", port);
      const addrs = listenAddrs(port);
      check("B1 基线对照：GHOSTBUS_HOST=127.0.0.1 在现行版上被忽略、仍绑通配（缺陷复现）",
        h.ok && Array.isArray(addrs) && addrs.some(isWildcard),
        `health=${h.ok} addrs=${JSON.stringify(addrs)}`);
    } finally { await stopServer(srv); }
  }

  // B2：基线缺省仍绑所有网卡（*:8377 现状）。
  {
    const dir = makeRunDir(baselineSrc);
    const port = randPort();
    const srv = startServer(dir, port, undefined);
    try {
      const h = await waitHealth("127.0.0.1", port);
      const addrs = listenAddrs(port);
      check("B2 基线对照：缺省在现行版上绑通配（缺陷复现）",
        h.ok && Array.isArray(addrs) && addrs.some(isWildcard),
        `health=${h.ok} addrs=${JSON.stringify(addrs)}`);
    } finally { await stopServer(srv); }
  }

  // B3：基线源码仍是无 host 的 listen 调用。
  check("B3 基线对照：现行版源码仍是 server.listen(port, () =>（缺陷复现）",
    baselineSrc.includes("server.listen(port, () =>")
    && !baselineSrc.includes("process.env.GHOSTBUS_HOST"),
    "");

  console.log(`\n结果：${passes} 通过，${failures} 失败。`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error("测试运行失败：", e);
  process.exit(1);
});
