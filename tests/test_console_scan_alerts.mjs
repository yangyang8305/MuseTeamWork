// test_console_scan_alerts.mjs — 控制台扫描告警与审计（任务 #716，返工 #714）。
// 隔离实例：把 server-scan-alerts-716.patch 打到一份 v82 server.mjs 副本上，
// 在临时目录起真控制台进程（假 GHOSTBUS_DATA、假 WS_ROOT），走 HTTP 查
// /api/alerts 与 /api/audit；不碰现网、不联网、不动真实密钥与令牌。
// 运行：node --test tests/test_console_scan_alerts.mjs
// （与 server-scan-alerts-716.patch 保持同一相对布局：测试在 tests/ 下，
//  补丁在上一级；被测 server.mjs 取自任务目录的 v82 基线副本，见下 SERVER_SRC。
//  v82 server.mjs 另 import ./server-usage-nudge-writeback.mjs，测试会把它
//  一并拷进临时控制台目录——该文件也在任务目录里，与共享区现网版一致。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PATCH_FILE = path.join(HERE, "..", "server-scan-alerts-716.patch");
// 被测 server.mjs 的来源（按顺序取第一个存在的文件）：
//   1）环境变量 FLEET_CONSOLE_SERVER_SRC；
//   2）补丁同目录的 server-v82.mjs（任务目录的 v82 基线副本，
//      293683 字节，sha256 0c6c96c7…，与共享区 server-v82.mjs.b64 解码一致）；
//   3）补丁同目录的 server.mjs（复跑时把现网控制台 server.mjs 放到任务目录即可）。
// 不再回退旧仓库副本：#714 的教训——旧版基线能让补丁试打通过却与现网不符。
function resolveServerSrc() {
  const candidates = [
    process.env.FLEET_CONSOLE_SERVER_SRC || "",
    path.join(HERE, "..", "server-v82.mjs"),
    path.join(HERE, "..", "server.mjs"),
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error("server.mjs not found: set FLEET_CONSOLE_SERVER_SRC or place " +
    "the v82 console server.mjs (shared area server-v82.mjs.b64, decoded) " +
    "next to server-scan-alerts-716.patch");
}
const SERVER_SRC = resolveServerSrc();
// v82 server.mjs 依赖的同目录模块（任务 #690）：
//   1）环境变量 FLEET_CONSOLE_NUDGE_SRC；
//   2）补丁同目录的 server-usage-nudge-writeback.mjs（任务目录，与共享区现网版一致）。
function resolveNudgeSrc() {
  const candidates = [
    process.env.FLEET_CONSOLE_NUDGE_SRC || "",
    path.join(HERE, "..", "console", "server-usage-nudge-writeback.mjs"),
    path.join(HERE, "..", "server-usage-nudge-writeback.mjs"),
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error("server-usage-nudge-writeback.mjs not found: set " +
    "FLEET_CONSOLE_NUDGE_SRC or place the file next to " +
    "server-scan-alerts-716.patch");
}
const NUDGE_SRC = resolveNudgeSrc();

const FAKE_DATA = { agents: [], tasks: [], messages: [], events: [], files: {}, seq: 0 };
const HITS = [
  { at: "2026-12-09T07:00:00.000Z", path: "keys.txt", features: ["aws-access-key"], size: 40 },
  { at: "2026-12-09T07:05:00.000Z", path: "sub/token.txt", features: ["github-token", "slack-token"], size: 120 },
];

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

// 新隔离控制台：server.mjs 副本 + 补丁 + 假数据 + 假 WS_ROOT；hitsText 为
// null 时不写 .scan-secret-hits.json（模拟无命中），为字符串时原样写入。
async function startConsole(t, hitsText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "console-scan-"));
  const consoleDir = path.join(dir, "console");
  const wsRoot = path.join(dir, "ws");
  fs.mkdirSync(consoleDir, { recursive: true });
  fs.mkdirSync(wsRoot, { recursive: true });
  fs.copyFileSync(SERVER_SRC, path.join(consoleDir, "server.mjs"));
  fs.copyFileSync(NUDGE_SRC, path.join(consoleDir, "server-usage-nudge-writeback.mjs"));
  const patched = spawnSync("patch", ["-p1", "--quiet", "-i", PATCH_FILE],
    { cwd: consoleDir });
  assert.equal(patched.status, 0, `patch failed: ${patched.stderr.toString()}`);
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(FAKE_DATA));
  if (hitsText !== null) {
    fs.writeFileSync(path.join(wsRoot, ".scan-secret-hits.json"), hitsText);
  }
  const port = await freePort();
  const proc = spawn(process.execPath, ["server.mjs"], {
    cwd: consoleDir,
    env: { ...process.env, GHOSTBUS_DATA: dataFile, FLEET_WS_ROOT: wsRoot,
      FLEET_CONSOLE_PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => {
    try { proc.kill("SIGTERM"); } catch { /* already gone */ }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      const r = await fetch(`${base}/api/alerts`);
      if (r.ok) break;
    } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error("console did not start in 15s");
    await new Promise((r) => setTimeout(r, 150));
  }
  return { base };
}

const scanAlerts = (doc) => (doc.alerts || []).filter((a) => a.kind === "scan.secret-hit");
const scanAudit = (doc) => (doc.audit || []).filter((e) => e.action === "scan.secret-hit");

test("/api/alerts：命中出 warning，含路径与特征名", async (t) => {
  const { base } = await startConsole(t, JSON.stringify(HITS, null, 2));
  const doc = await (await fetch(`${base}/api/alerts`)).json();
  const found = scanAlerts(doc);
  assert.equal(found.length, 2);
  for (const a of found) assert.equal(a.level, "warning");
  const byPath = Object.fromEntries(found.map((a) => [a.title.match(/文件 (\S+) 疑似/)?.[1], a]));
  assert.ok(byPath["keys.txt"].title.includes("aws-access-key"));
  assert.ok(byPath["keys.txt"].detail.includes("aws-access-key"));
  assert.ok(byPath["sub/token.txt"].title.includes("github-token"));
  assert.ok(byPath["sub/token.txt"].title.includes("slack-token"));
  assert.equal(byPath["keys.txt"].agent, "fleet-ws");
});

test("/api/alerts：不同命中的 fingerprint 各不相同", async (t) => {
  const { base } = await startConsole(t, JSON.stringify(HITS, null, 2));
  const doc = await (await fetch(`${base}/api/alerts`)).json();
  const fps = scanAlerts(doc).map((a) => a.fingerprint);
  assert.equal(new Set(fps).size, 2);
  assert.ok(fps[0].startsWith("warning:scan.secret-hit:keys.txt:"));
  assert.ok(fps[1].startsWith("warning:scan.secret-hit:sub/token.txt:"));
});

test("/api/audit：每条命中记一条 scan.secret-hit", async (t) => {
  const { base } = await startConsole(t, JSON.stringify(HITS, null, 2));
  const doc = await (await fetch(`${base}/api/audit`)).json();
  const found = scanAudit(doc);
  assert.equal(found.length, 2);
  const byTarget = Object.fromEntries(found.map((e) => [e.target, e]));
  assert.equal(byTarget["keys.txt"].actor, "fleet-ws");
  assert.ok(byTarget["keys.txt"].detail.includes("aws-access-key"));
  assert.ok(byTarget["sub/token.txt"].detail.includes("github-token"));
});

test("无命中文件时：无扫描告警、无扫描审计", async (t) => {
  const { base } = await startConsole(t, null);
  const alerts = await (await fetch(`${base}/api/alerts`)).json();
  assert.equal(scanAlerts(alerts).length, 0);
  const audit = await (await fetch(`${base}/api/audit`)).json();
  assert.equal(scanAudit(audit).length, 0);
});

test("命中文件损坏时：/api/alerts 仍 200 且无扫描告警", async (t) => {
  const { base } = await startConsole(t, "{not json!!!");
  const res = await fetch(`${base}/api/alerts`);
  assert.equal(res.status, 200);
  const doc = await res.json();
  assert.equal(scanAlerts(doc).length, 0);
});
