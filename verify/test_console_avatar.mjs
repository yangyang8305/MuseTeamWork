// test_console_avatar.mjs — 成员头像服务端单体测试（任务 #310）。
// 隔离实例：假数据文件（GHOSTBUS_DATA）+ 真实起服务（子进程，随机端口），
// 不碰令牌、不联网、不动现网文件；被测服务端每次拷进全新临时目录再起，
// 头像只写进该临时目录的 avatars/，跑完删除。
// 运行：node --test tests/test_console_avatar.mjs
// （与 server-avatar.mjs 保持同一相对布局：测试在 tests/ 下，
//  import 起 ../server-avatar.mjs；交付到中转共享区后同样是根目录
//  server-avatar.mjs + tests/ 下本文件，相对路径不变。）
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SRC = path.join(HERE, "..", "server-avatar.mjs");

// 最小合法文件头图片（只验嗅探，不求可渲染）：png / jpeg / gif / webp。
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("fake-png-body")]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("fake-jpeg-body")]);
const GIF = Buffer.concat([Buffer.from("GIF89a", "ascii"), Buffer.from("fake-gif-body")]);
const WEBP = Buffer.concat([Buffer.from("RIFF", "ascii"), Buffer.from([0x10, 0, 0, 0]), Buffer.from("WEBP"), Buffer.from("fake-webp")]);
const NOT_IMAGE = Buffer.from("hello, this is plain text, not an image");

function fakeData() {
  const now = new Date().toISOString();
  return { agents: [
      { name: "worker-01", role: "worker", lastSeenAt: now },
      { name: "worker-02", role: "worker", lastSeenAt: now },
      { name: "chovy", role: "coordinator", lastSeenAt: now },
    ], tasks: [], messages: [], events: [], files: {}, seq: 0 };
}

// 起一个隔离服务：拷服务端进临时目录，写假数据文件，随机端口 spawn。
// 返回 { dir, base }；测试结束自动杀进程、删目录。
async function startServer(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "avatar-srv-"));
  const serverFile = path.join(dir, "server-avatar.mjs");
  fs.copyFileSync(SERVER_SRC, serverFile);
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(fakeData()));
  const port = 21000 + Math.floor(Math.random() * 8000);
  const child = spawn("node", [serverFile], {
    env: { ...process.env, GHOSTBUS_DATA: dataFile, FLEET_CONSOLE_PORT: String(port) },
    stdio: "ignore",
  });
  t.after(() => {
    child.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${base}/api/member?name=worker-01`);
      if (r.status === 200) return { dir, base };
    } catch { /* 未起好继续等 */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server did not start");
}

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
async function postAvatar(base, body) {
  return fetch(`${base}/api/avatar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
async function member(base, name) {
  const r = await fetch(`${base}/api/member?name=${encodeURIComponent(name)}`);
  assert.equal(r.status, 200, "取成员详情应 200");
  return r.json();
}

test("未设头像时 /api/member 的 avatarUrl 为空串，GET 头像回 404", async (t) => {
  const { base } = await startServer(t);
  const md = await member(base, "worker-01");
  assert.equal(md.member.avatarUrl, "");
  const r = await fetch(`${base}/api/avatar?name=worker-01`);
  assert.equal(r.status, 404);
  assert.equal((await r.json()).error, "no avatar");
});

test("上传 png 成功：返回 avatarUrl/size/sha256，GET 原字节与类型一致", async (t) => {
  const { base, dir } = await startServer(t);
  const r = await postAvatar(base, { name: "worker-01", data: PNG.toString("base64") });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.ok, true);
  assert.equal(body.name, "worker-01");
  assert.equal(body.avatarUrl, "/api/avatar?name=worker-01");
  assert.equal(body.size, PNG.length);
  assert.equal(body.sha256, sha256(PNG));
  assert.equal(body.contentType, "image/png");
  const got = await fetch(`${base}/api/avatar?name=worker-01`);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), PNG);
  const md = await member(base, "worker-01");
  assert.equal(md.member.avatarUrl, "/api/avatar?name=worker-01");
  const files = fs.readdirSync(path.join(dir, "avatars"));
  assert.deepEqual(files, ["worker-01.png"]);
});

test("上传 jpeg/gif/webp 各自被接受，Content-Type 与扩展名对应", async (t) => {
  const { base, dir } = await startServer(t);
  const cases = [
    ["worker-01", JPEG, "image/jpeg", "worker-01.jpg"],
    ["worker-02", GIF, "image/gif", "worker-02.gif"],
    ["chovy", WEBP, "image/webp", "chovy.webp"],
  ];
  for (const [name, buf, ctype, file] of cases) {
    const r = await postAvatar(base, { name, data: buf.toString("base64") });
    assert.equal(r.status, 200, `${name} 应 200`);
    assert.equal((await r.json()).contentType, ctype);
    const got = await fetch(`${base}/api/avatar?name=${name}`);
    assert.equal(got.headers.get("content-type"), ctype);
    assert.deepEqual(Buffer.from(await got.arrayBuffer()), buf);
    assert.ok(fs.existsSync(path.join(dir, "avatars", file)), `应存 ${file}`);
  }
});

test("覆盖即换：同成员换类型上传后只留一份新头像", async (t) => {
  const { base, dir } = await startServer(t);
  assert.equal((await postAvatar(base, { name: "worker-01", data: PNG.toString("base64") })).status, 200);
  const r = await postAvatar(base, { name: "worker-01", data: JPEG.toString("base64") });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).contentType, "image/jpeg");
  assert.deepEqual(fs.readdirSync(path.join(dir, "avatars")), ["worker-01.jpg"]);
  const got = await fetch(`${base}/api/avatar?name=worker-01`);
  assert.equal(got.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), JPEG);
  const md = await member(base, "worker-01");
  assert.equal(md.member.avatarUrl, "/api/avatar?name=worker-01");
});

test("非图片回 400 bad image type，非法 base64 回 400，不写文件", async (t) => {
  const { base, dir } = await startServer(t);
  const r1 = await postAvatar(base, { name: "worker-01", data: NOT_IMAGE.toString("base64") });
  assert.equal(r1.status, 400);
  assert.equal((await r1.json()).error, "bad image type");
  const r2 = await postAvatar(base, { name: "worker-01", data: "!!!not-base64!!!" });
  assert.equal(r2.status, 400);
  assert.equal((await r2.json()).error, "bad base64 data");
  assert.ok(!fs.existsSync(path.join(dir, "avatars")), "失败不应建 avatars 目录");
});

test("超 512KB 回 413 avatar too big，不写文件", async (t) => {
  const { base, dir } = await startServer(t);
  const big = Buffer.concat([PNG, Buffer.alloc(512 * 1024)]);
  assert.ok(big.length > 512 * 1024);
  const r = await postAvatar(base, { name: "worker-01", data: big.toString("base64") });
  assert.equal(r.status, 413);
  assert.equal((await r.json()).error, "avatar too big");
  assert.ok(!fs.existsSync(path.join(dir, "avatars")), "超大不应写文件");
});

test("缺字段、未知成员回 400；GET 缺 name 回 400", async (t) => {
  const { base } = await startServer(t);
  assert.equal((await postAvatar(base, { data: PNG.toString("base64") })).status, 400);
  assert.equal((await postAvatar(base, { name: "worker-01" })).status, 400);
  const r = await postAvatar(base, { name: "nobody", data: PNG.toString("base64") });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, "no member");
  const g = await fetch(`${base}/api/avatar`);
  assert.equal(g.status, 400);
  assert.equal((await g.json()).error, "need name");
});

test("上传成功记一条审计 avatar.updated", async (t) => {
  const { base, dir } = await startServer(t);
  assert.equal((await postAvatar(base, { name: "worker-02", data: GIF.toString("base64"), by: "chovy" })).status, 200);
  const audit = JSON.parse(fs.readFileSync(path.join(dir, "audit.json"), "utf8"));
  const hit = audit.find((a) => a.action === "avatar.updated");
  assert.ok(hit, "应有 avatar.updated 审计");
  assert.equal(hit.target, "member:worker-02");
  assert.equal(hit.actor, "chovy");
  assert.match(hit.detail, /image\/gif/);
  assert.match(hit.detail, new RegExp(sha256(GIF)));
});
