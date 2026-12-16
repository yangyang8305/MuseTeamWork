// test_console_scan_alerts.mjs — 控制台扫描告警与审计（任务 #716，现行规格版 #1903）。
// #1903 判定：原件绑 v82 基线 + server-scan-alerts-716.patch 历史快照，补丁与
// v82 基线不在现行布局时 5/5 在 patch 步红（本地基线实跑），与现行功能无关；
// 扫描告警功能已合入现行 console/server.mjs（scan.secret-hit 现行源码实查），
// 故退役 patch 快照、改测现行服务端，5 项活规格断言原文保留，不为过期快照修红。
// 隔离实例：现行 server.mjs 副本 + 假数据 + 假 WS_ROOT；走 HTTP 查
// /api/alerts 与 /api/audit；不碰现网、不联网、不动真实密钥与令牌。
// 运行：node --test tests/test_console_scan_alerts.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被测 server.mjs 来源（#1903）：环境变量显式指定时指错响亮失败、不回落；
// 缺省依次找现行布局 console/server.mjs、仓库根 server.mjs，全缺失抛明示错误。
export function resolveServerSrc(env = process.env) {
  const explicit = env.FLEET_CONSOLE_SERVER_SRC || "";
  if (explicit) {
    if (!fs.existsSync(explicit)) {
      throw new Error(`FLEET_CONSOLE_SERVER_SRC 指错（不回落）：${explicit}`);
    }
    return explicit;
  }
  const candidates = [
    path.join(HERE, "..", "console", "server.mjs"),
    path.join(HERE, "..", "server.mjs"),
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error("现行 server.mjs 未找到：设 FLEET_CONSOLE_SERVER_SRC 或把现行控制台 server.mjs 放到 console/ 下");
}
const SERVER_SRC = resolveServerSrc();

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

// 新隔离控制台：现行 server.mjs 副本 + 假数据 + 假 WS_ROOT；hitsText 为
// null 时不写 .scan-secret-hits.json（模拟无命中），为字符串时原样写入。
async function startConsole(t, hitsText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "console-scan-"));
  const consoleDir = path.join(dir, "console");
  const wsRoot = path.join(dir, "ws");
  fs.mkdirSync(consoleDir, { recursive: true });
  fs.mkdirSync(wsRoot, { recursive: true });
  fs.copyFileSync(SERVER_SRC, path.join(consoleDir, "server.mjs"));
  // 相对 import 依赖逐件补拷（#1903）：按被测源码 ./ 相对 import 逐个找同目录
  // 文件，缺失响亮报错不凑绿；新增依赖自动跟上。
  const serverText = fs.readFileSync(SERVER_SRC, "utf8");
  const deps = [...serverText.matchAll(/from\s+["']\.\/([^"']+)["']/g)].map((m) => m[1]);
  for (const dep of new Set(deps)) {
    const depSrc = path.join(path.dirname(SERVER_SRC), dep);
    if (!fs.existsSync(depSrc)) {
      throw new Error(`被测 server 相对依赖缺失：${dep}（同目录 ${path.dirname(SERVER_SRC)}）`);
    }
    fs.copyFileSync(depSrc, path.join(consoleDir, dep));
  }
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

test("负面边界：显式指错服务端响亮失败、不回落现行版（#1903 新增）", () => {
  assert.throws(
    () => resolveServerSrc({ FLEET_CONSOLE_SERVER_SRC: "/nonexistent/server.mjs" }),
    /指错（不回落）/);
  // 显式指对时用显式路径本身（不被缺省候选覆盖）。
  assert.equal(resolveServerSrc({ FLEET_CONSOLE_SERVER_SRC: SERVER_SRC }), SERVER_SRC);
});
