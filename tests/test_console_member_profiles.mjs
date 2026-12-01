// test_console_member_profiles.mjs — 成员档案服务端测试（任务 #288）。
// 用假中转（fake bus MCP）加临时端口跑真实 server-member-profiles.mjs：
// 起一个临时端口的真实服务，发真实 HTTP 请求断言。
// 档案：profiles.json 存成员档案（显示名、职位、职责一句话）；
//   GET/POST /api/profiles（改名与改职位记审计 profile.updated）；
//   成员墙与 /api/member 返回显示名与职位，系统名 worker-NN 保留；
//   职位预设财务/技术/管理/秘书/宣发，可自定义；未设档案时显示系统名。
// 覆盖：初始为空与职位预设、新建档案、改名记审计、改职位记审计、
//   只改职责不记审计、无变化不记审计、成员墙显示名与职位、详情显示名与职位、
//   职位可自定义、不存在成员回 400 与落盘内容一致。
// 运行：node --test tests/test_console_member_profiles.mjs
// （server-member-profiles.mjs 在上一级目录；不碰任何令牌，不联网，不动现网文件）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MIN_MS;

// 假中转：只认 JSON-RPC tools/call，一律回 ok（心跳只用它）。
const bus = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let rpc = {};
    try { rpc = JSON.parse(body || "{}"); } catch {}
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id ?? 1,
      result: { content: [{ text: JSON.stringify({ ok: true }) }] } }));
  });
});

let child = null;
let childLog = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-member-profiles-"));
const dataFile = path.join(tmp, "ghostbus-data.json");
const wsRoot = path.join(tmp, "ws");
const serverFile = path.join(tmp, "server-member-profiles.mjs");
const profilesFile = path.join(tmp, "profiles.json");

const T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const AGENTS = [
  { name: "chovy", role: "coordinator", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0) },
  { name: "worker-01", role: "worker", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0 - 45 * MIN_MS) },
  { name: "worker-02", role: "worker", joinedAt: iso(T0 - 30 * DAY_MS), lastSeenAt: iso(T0) },
];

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
function startServer() {
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: wsRoot,
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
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
async function getProfiles() {
  const r = await req("GET", "/api/profiles");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json;
}
async function postProfile(body) {
  return req("POST", "/api/profiles", body);
}
async function profileUpdatedCount() {
  const r = await req("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.audit.filter((a) => a.action === "profile.updated").length;
}
async function profileUpdatedEntries() {
  const r = await req("GET", "/api/audit?limit=100");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.audit.filter((a) => a.action === "profile.updated");
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 0, agents: AGENTS, tasks: [], messages: [], events: [], files: {} }));
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  fs.mkdirSync(wsRoot, { recursive: true });
  fs.copyFileSync(path.join(HERE, "..", "server-member-profiles.mjs"), serverFile);
  startServer();
  await waitReady();
});

after(async () => {
  await stopServer();
  bus.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("GET /api/profiles 初始为空，并返回职位预设列表", async () => {
  const d = await getProfiles();
  assert.deepEqual(d.profiles, [], JSON.stringify(d));
  assert.deepEqual(d.positions, ["财务", "技术", "管理", "秘书", "宣发"], JSON.stringify(d));
});

test("POST 新建档案成功，GET 能看到", async () => {
  const r = await postProfile({ name: "worker-01", displayName: "阿强", position: "技术", duty: "负责服务端开发" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true, JSON.stringify(r.json));
  assert.equal(r.json.profile.name, "worker-01", JSON.stringify(r.json));
  assert.equal(r.json.profile.displayName, "阿强", JSON.stringify(r.json));
  assert.equal(r.json.profile.position, "技术", JSON.stringify(r.json));
  assert.equal(r.json.profile.duty, "负责服务端开发", JSON.stringify(r.json));
  assert.ok(r.json.profile.updatedAt, JSON.stringify(r.json));
  const d = await getProfiles();
  assert.equal(d.profiles.length, 1, JSON.stringify(d));
  assert.equal(d.profiles[0].displayName, "阿强", JSON.stringify(d));
});

test("改名记一条审计 profile.updated", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", displayName: "阿强二号" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.displayName, "阿强二号", JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before + 1, "改名应多一条审计");
  const entries = await profileUpdatedEntries();
  const last = entries[entries.length - 1];
  assert.equal(last.target, "member:worker-01", JSON.stringify(last));
  assert.ok(last.detail.includes("显示名"), JSON.stringify(last));
});

test("改职位记一条审计 profile.updated", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", position: "管理" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.position, "管理", JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before + 1, "改职位应多一条审计");
  const entries = await profileUpdatedEntries();
  const last = entries[entries.length - 1];
  assert.equal(last.target, "member:worker-01", JSON.stringify(last));
  assert.ok(last.detail.includes("职位"), JSON.stringify(last));
});

test("只改职责不记审计", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", duty: "改职责：负责服务端与测试" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.duty, "改职责：负责服务端与测试", JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before, "只改职责不应记审计");
});

test("无变化的 POST 不记审计", async () => {
  const before = await profileUpdatedCount();
  const r = await postProfile({ name: "worker-01", displayName: "阿强二号", position: "管理", duty: "改职责：负责服务端与测试" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(await profileUpdatedCount(), before, "无变化不应记审计");
});

test("成员墙返回显示名与职位，未设档案显示系统名", async () => {
  const r = await req("GET", "/api/state");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const w1 = r.json.agents.find((a) => a.name === "worker-01");
  assert.equal(w1.displayName, "阿强二号", JSON.stringify(w1));
  assert.equal(w1.position, "管理", JSON.stringify(w1));
  assert.equal(w1.role, "worker", JSON.stringify(w1));
  const w2 = r.json.agents.find((a) => a.name === "worker-02");
  assert.equal(w2.displayName, "worker-02", JSON.stringify(w2));
  assert.equal(w2.position, null, JSON.stringify(w2));
});

test("/api/member 返回显示名与职位，系统名保留", async () => {
  const r = await req("GET", "/api/member?name=worker-01");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.member.name, "worker-01", JSON.stringify(r.json));
  assert.equal(r.json.member.displayName, "阿强二号", JSON.stringify(r.json));
  assert.equal(r.json.member.position, "管理", JSON.stringify(r.json));
});

test("职位可自定义：非预设值也能存", async () => {
  const r = await postProfile({ name: "worker-02", position: "运营" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.profile.position, "运营", JSON.stringify(r.json));
  const d = await getProfiles();
  assert.equal(d.profiles.find((p) => p.name === "worker-02").position, "运营", JSON.stringify(d));
});

test("不存在成员 POST 回 400；profiles.json 落盘内容与返回一致", async () => {
  const r = await postProfile({ name: "nobody", displayName: "幽灵" });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  const onDisk = JSON.parse(fs.readFileSync(profilesFile, "utf8"));
  const viaApi = (await getProfiles()).profiles;
  assert.deepEqual(onDisk.sort((a, b) => a.name.localeCompare(b.name)),
    viaApi.sort((a, b) => a.name.localeCompare(b.name)), "落盘内容应与接口返回一致");
  assert.equal(onDisk.find((p) => p.name === "worker-01").displayName, "阿强二号", JSON.stringify(onDisk));
  assert.equal(onDisk.find((p) => p.name === "worker-02").position, "运营", JSON.stringify(onDisk));
});
