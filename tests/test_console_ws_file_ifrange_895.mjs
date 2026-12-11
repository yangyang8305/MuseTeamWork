// 任务 #895：控制台 /api/ws/file 文件读取 If-Range 条件分段测试。
// 用法：node tests/test_console_ws_file_ifrange_895.mjs
//   SERVER_895_PATH=/path/to/server.mjs node tests/test_console_ws_file_ifrange_895.mjs
// 默认被测路径：优先仓库 ../console/server.mjs（总管入库时适配：
// 仓库根旧 server.mjs 会遮蔽，#889 教训），否则同级 ../server.mjs；
// 环境变量 SERVER_895_PATH（或
// SERVER_UNDER_TEST）可覆盖，基线对照时指向 v111 解码版。
// 临时文件走 os.tmpdir() 下 mkdtemp，不写死固定名；不连现网、
// 不用现网令牌。
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const envPath = process.env.SERVER_895_PATH || process.env.SERVER_UNDER_TEST;
const consoleServer = path.join(here, "..", "console", "server.mjs");
const sibling = path.join(here, "..", "server.mjs");
const serverPath = envPath ? path.resolve(envPath)
  : (fs.existsSync(consoleServer) ? consoleServer : sibling);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws-file-ifrange-895-"));
const CONTENT = "0123456789ABCDEF"; // 16 字节
fs.writeFileSync(path.join(tmp, "data.txt"), CONTENT);
fs.writeFileSync(path.join(tmp, "change.txt"), CONTENT);
process.env.FLEET_WS_ROOT = tmp;

function expectedEtag(name) {
  const st = fs.statSync(path.join(tmp, name));
  return '"' + st.size + "-" + Math.floor(st.mtimeMs) + '"';
}

const mod = await import(pathToFileURL(serverPath).href);
const { serveWsFile } = mod;

let server = null;
let base = null;
async function ensureServer() {
  assert.equal(typeof serveWsFile, "function", "serveWsFile 未导出");
  if (server) return;
  server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    return serveWsFile(req, res, url.searchParams.get("path") || "");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}
async function get(relPath, headers = {}) {
  await ensureServer();
  const res = await fetch(`${base}/api/ws/file?path=${encodeURIComponent(relPath)}`,
    { headers });
  return { status: res.status, headers: res.headers, body: await res.text() };
}

const tests = [
  ["无 Range 回 200 全文并带强 ETag \"<size>-<mtimeMs>\"", async () => {
    const r = await get("data.txt");
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("etag"), expectedEtag("data.txt"));
    assert.match(r.headers.get("etag"), /^"16-\d+"$/);
    assert.equal(r.headers.get("content-length"), "16");
  }],
  ["无 If-Range 带 Range 回 206 并带同一 ETag", async () => {
    const r = await get("data.txt", { Range: "bytes=2-5" });
    assert.equal(r.status, 206);
    assert.equal(r.body, "2345");
    assert.equal(r.headers.get("content-range"), "bytes 2-5/16");
    assert.equal(r.headers.get("etag"), expectedEtag("data.txt"));
  }],
  ["If-Range 逐字命中回 206 段字节正确并带 ETag", async () => {
    const etag = expectedEtag("data.txt");
    const r = await get("data.txt", { Range: "bytes=12-", "If-Range": etag });
    assert.equal(r.status, 206);
    assert.equal(r.body, "CDEF");
    assert.equal(r.headers.get("content-range"), "bytes 12-15/16");
    assert.equal(r.headers.get("etag"), etag);
  }],
  ["If-Range 不命中忽略 Range 回 200 全文并带当前 ETag", async () => {
    const r = await get("data.txt",
      { Range: "bytes=2-5", "If-Range": '"16-1"' });
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("content-range"), null);
    assert.equal(r.headers.get("etag"), expectedEtag("data.txt"));
  }],
  ["日期形式 If-Range 回 200 全文", async () => {
    const r = await get("data.txt",
      { Range: "bytes=0-3", "If-Range": "Wed, 21 Oct 2015 07:28:00 GMT" });
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("content-range"), null);
    assert.equal(r.headers.get("etag"), expectedEtag("data.txt"));
  }],
  ["弱形式 If-Range 不逐字相等回 200 全文", async () => {
    const r = await get("data.txt",
      { Range: "bytes=0-3", "If-Range": "W/" + expectedEtag("data.txt") });
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
  }],
  ["If-Range 不命中 + 不可满足 Range 先回 200 全文不回 416", async () => {
    const r = await get("data.txt",
      { Range: "bytes=99-100", "If-Range": '"16-1"' });
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("etag"), expectedEtag("data.txt"));
  }],
  ["If-Range 命中 + 不可满足 Range 仍回 416", async () => {
    const r = await get("data.txt",
      { Range: "bytes=16-20", "If-Range": expectedEtag("data.txt") });
    assert.equal(r.status, 416);
    assert.equal(r.headers.get("content-range"), "bytes */16");
    assert.equal(r.body, "");
  }],
  ["无 If-Range 不可满足 Range 仍回 416（现行不变）", async () => {
    const r = await get("data.txt", { Range: "bytes=16-20" });
    assert.equal(r.status, 416);
    assert.equal(r.headers.get("content-range"), "bytes */16");
  }],
  ["文件覆盖后旧 ETag 不命中回 200 新全文与新 ETag", async () => {
    const before = await get("change.txt");
    const oldEtag = before.headers.get("etag");
    assert.equal(oldEtag, expectedEtag("change.txt"));
    const next = "fedcba9876543210XYZ"; // 19 字节，大小也变
    fs.writeFileSync(path.join(tmp, "change.txt"), next);
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(path.join(tmp, "change.txt"), later, later);
    const r = await get("change.txt",
      { Range: "bytes=0-3", "If-Range": oldEtag });
    assert.equal(r.status, 200);
    assert.equal(r.body, next);
    assert.equal(r.headers.get("etag"), expectedEtag("change.txt"));
    assert.notEqual(r.headers.get("etag"), oldEtag);
  }],
  ["覆盖后新 ETag 命中回 206 新段字节", async () => {
    const etag = expectedEtag("change.txt");
    const r = await get("change.txt",
      { Range: "bytes=16-", "If-Range": etag });
    assert.equal(r.status, 206);
    assert.equal(r.body, "XYZ");
    assert.equal(r.headers.get("content-range"), "bytes 16-18/19");
    assert.equal(r.headers.get("etag"), etag);
  }],
  ["文件不存在仍 404 形状不变", async () => {
    const r = await get("nope.txt",
      { Range: "bytes=0-3", "If-Range": '"1-1"' });
    assert.equal(r.status, 404);
    assert.equal(r.body, '{"error":"not found"}');
  }],
];

let pass = 0, fail = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL - ${name}: ${e && e.message ? e.message : e}`);
  }
}
if (server) await new Promise((resolve) => server.close(resolve));
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`# ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
