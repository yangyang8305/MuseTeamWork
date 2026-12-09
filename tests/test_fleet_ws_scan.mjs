// test_fleet_ws_scan.mjs — fleet-ws PUT /files/ 密钥扫描（任务 #716，返工 #714）。
// 隔离实例：每个测试起一个真 fleet-ws-v82-scan.mjs 进程（临时 FLEET_WS_ROOT
// 与随机端口、假令牌），走 HTTP PUT/GET 验证，不碰现网、不联网。
// 文中密钥全是公开示例/假值（AKIAIOSFODNN7EXAMPLE 为 AWS 文档示例）。
// 运行：node --test tests/test_fleet_ws_scan.mjs
// （与 fleet-ws-v82-scan.mjs 保持同一相对布局：测试在 tests/ 下，
//  被测文件在上一级。fleet-ws 一半 #716 不动：本文件与 #714 交付的
//  fleet-ws-v82-scan.mjs 逐字节一致（12347 字节，sha256 5519c96e…），
//  随任务目录一并交付，只为让本测试能独立跑；现网已部署上线。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_FILE = path.join(HERE, "..", "fleet-ws-v82-scan.mjs");
const TOKEN = "test-token-714";
const HITS_FILE = ".scan-secret-hits.json";

// 假密钥：AKIAIOSFODNN7EXAMPLE 是 AWS 文档里的示例 key；其余为随机假串。
const FAKE_AKIA = "AKIAIOSFODNN7EXAMPLE";
const FAKE_GHP = "ghp_" + "a".repeat(36);
const FAKE_RSA_KEY = "-----BEGIN RSA PRIVATE KEY-----\nMIIEogIBAAKCAQEAFAKEFAKEFAKE\n-----END RSA PRIVATE KEY-----";
const FAKE_OPENSSH_KEY = "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAFAKE\n-----END OPENSSH PRIVATE KEY-----";
const FAKE_XOXB = "xoxb-" + "123456789012-1234567890123-AbCdEfGhIjKlMnOpQrStUvWx";
const FAKE_XOXP = "xoxp-" + "123456789012-1234567890123-abcdefghij0123456789";

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

async function startServer(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-scan-"));
  const port = await freePort();
  const proc = spawn(process.execPath, [SERVER_FILE], {
    env: { ...process.env, FLEET_WS_ROOT: root, FLEET_WS_TOKEN: TOKEN,
      FLEET_WS_PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => {
    try { proc.kill("SIGTERM"); } catch { /* already gone */ }
    fs.rmSync(root, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 10000;
  for (;;) {
    try {
      const r = await fetch(`${base}/list`, { headers: { "x-fleet-token": TOKEN } });
      if (r.ok) break;
    } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error("fleet-ws did not start in 10s");
    await new Promise((r) => setTimeout(r, 100));
  }
  return { root, port, base, proc };
}

async function putFile(base, rel, body) {
  return fetch(`${base}/files/${rel}`, {
    method: "PUT", headers: { "x-fleet-token": TOKEN }, body,
  });
}

function readHits(root) {
  const f = path.join(root, HITS_FILE);
  if (!fs.existsSync(f)) return null;
  return JSON.parse(fs.readFileSync(f, "utf8"));
}

test("AKIA 命中：写入成功且命中记录持久化", async (t) => {
  const { root, base } = await startServer(t);
  const body = `config:\n  aws_key_id: ${FAKE_AKIA}\n`;
  const res = await putFile(base, "keys.txt", body);
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.size, Buffer.byteLength(body));
  const hits = readHits(root);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].path, "keys.txt");
  assert.deepEqual(hits[0].features, ["aws-access-key"]);
  assert.equal(hits[0].size, Buffer.byteLength(body));
  assert.match(hits[0].at, /^\d{4}-\d{2}-\d{2}T/);
});

test("ghp_ 命中：GitHub token 特征", async (t) => {
  const { root, base } = await startServer(t);
  const res = await putFile(base, "token.txt", `token=${FAKE_GHP}\n`);
  assert.equal(res.status, 200);
  assert.deepEqual(readHits(root)[0].features, ["github-token"]);
});

test("private-key 命中：RSA 私钥头", async (t) => {
  const { root, base } = await startServer(t);
  const res = await putFile(base, "id_rsa", FAKE_RSA_KEY);
  assert.equal(res.status, 200);
  assert.deepEqual(readHits(root)[0].features, ["private-key"]);
});

test("private-key 命中：OPENSSH 私钥头", async (t) => {
  const { root, base } = await startServer(t);
  const res = await putFile(base, "id_ed25519", FAKE_OPENSSH_KEY);
  assert.equal(res.status, 200);
  assert.deepEqual(readHits(root)[0].features, ["private-key"]);
});

test("slack-token 命中：xoxb token", async (t) => {
  const { root, base } = await startServer(t);
  const res = await putFile(base, "slack.txt", `token=${FAKE_XOXB}\n`);
  assert.equal(res.status, 200);
  assert.deepEqual(readHits(root)[0].features, ["slack-token"]);
});

test("正常文件不命中：不写命中记录", async (t) => {
  const { root, base } = await startServer(t);
  const res = await putFile(base, "readme.txt", "hello world\njust a normal file\n");
  assert.equal(res.status, 200);
  assert.equal(readHits(root), null);
});

test("AKIA 短一位不命中：19 位不算", async (t) => {
  const { root, base } = await startServer(t);
  const short = "AKIAIOSFODNN7EXAMPL"; // AKIA + 15 位 = 19 位
  const res = await putFile(base, "short.txt", `key=${short}\n`);
  assert.equal(res.status, 200);
  assert.equal(readHits(root), null);
});

test("ghp_ 短 token 不命中：少于 36 位不算", async (t) => {
  const { root, base } = await startServer(t);
  const res = await putFile(base, "short-ghp.txt", "token=ghp_abc123\n");
  assert.equal(res.status, 200);
  assert.equal(readHits(root), null);
});

test("多特征同一文件：只记一条，features 含两者", async (t) => {
  const { root, base } = await startServer(t);
  const body = `aws=${FAKE_AKIA}\nslack=${FAKE_XOXP}\n`;
  const res = await putFile(base, "multi.txt", body);
  assert.equal(res.status, 200);
  const hits = readHits(root);
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0].features, ["aws-access-key", "slack-token"]);
});

test("命中不拦截写入：PUT 200 且 GET 内容逐字节一致", async (t) => {
  const { base } = await startServer(t);
  const body = `key=${FAKE_AKIA}\n`;
  const res = await putFile(base, "blocked-check.txt", body);
  assert.equal(res.status, 200);
  const got = await fetch(`${base}/files/blocked-check.txt`,
    { headers: { "x-fleet-token": TOKEN } });
  assert.equal(got.status, 200);
  assert.equal(await got.text(), body);
});

test("命中记录不含密钥值本身", async (t) => {
  const { root, base } = await startServer(t);
  await putFile(base, "secret.txt", `key=${FAKE_AKIA}\n`);
  const raw = fs.readFileSync(path.join(root, HITS_FILE), "utf8");
  assert.ok(!raw.includes(FAKE_AKIA), "hits file must not contain the secret value");
  assert.ok(raw.includes("aws-access-key"));
});

test("持久化：重启后命中记录仍在", async (t) => {
  const { root, base, proc } = await startServer(t);
  await putFile(base, "persist.txt", `token=${FAKE_GHP}\n`);
  assert.equal(readHits(root).length, 1);
  proc.kill("SIGTERM");
  await new Promise((r) => proc.on("exit", r));
  // 同一 ROOT 重起，命中文件应原样保留。
  const port = await freePort();
  const proc2 = spawn(process.execPath, [SERVER_FILE], {
    env: { ...process.env, FLEET_WS_ROOT: root, FLEET_WS_TOKEN: TOKEN,
      FLEET_WS_PORT: String(port) },
    stdio: "ignore",
  });
  t.after(() => { try { proc2.kill("SIGTERM"); } catch { /* gone */ } });
  await new Promise((r) => setTimeout(r, 800));
  const hits = readHits(root);
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0].features, ["github-token"]);
  assert.equal(hits[0].path, "persist.txt");
});
