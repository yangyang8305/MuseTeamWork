// 任务 #889：控制台 /api/ws/file 文件读取 Range 分段测试。
// 用法：node tests/test_console_ws_file_range_889.mjs
//   SERVER_889_PATH=/path/to/server.mjs node tests/test_console_ws_file_range_889.mjs
// 默认被测路径（#949 核对）：优先仓库 ../console/server.mjs，
// 否则同级交付布局 ../server.mjs；环境变量 SERVER_889_PATH（或
// SERVER_UNDER_TEST）可覆盖，基线对照时指向 v110 解码版。动态导入：
// 基线缺新导出时逐项 FAIL，不整文件崩。临时文件走 os.tmpdir() 下
// mkdtemp，不写死固定名；不连现网、不用现网令牌。
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const envPath = process.env.SERVER_889_PATH || process.env.SERVER_UNDER_TEST;
const sibling = path.join(here, "..", "server.mjs");
const consoleServer = path.join(here, "..", "console", "server.mjs");
// 仓库根有旧 server.mjs（无 serveWsFile 导出）会遮蔽 console 版：
// console 版存在时优先它，同级交付布局（无 console/）才用 sibling。
const serverPath = envPath ? path.resolve(envPath)
  : (fs.existsSync(consoleServer) ? consoleServer : sibling);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws-file-range-889-"));
const CONTENT = "0123456789ABCDEF"; // 16 字节
fs.writeFileSync(path.join(tmp, "data.txt"), CONTENT);
fs.writeFileSync(path.join(tmp, "empty.txt"), "");
process.env.FLEET_WS_ROOT = tmp;

const mod = await import(pathToFileURL(serverPath).href);
const { parseWsFileRange, serveWsFile } = mod;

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
async function get(relPath, range) {
  await ensureServer();
  const headers = range === undefined ? {} : { Range: range };
  const res = await fetch(`${base}/api/ws/file?path=${encodeURIComponent(relPath)}`,
    { headers });
  return { status: res.status, headers: res.headers, body: await res.text() };
}

const tests = [
  ["无 Range 全文 200 + Accept-Ranges/Content-Length/Content-Type", async () => {
    const r = await get("data.txt");
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("accept-ranges"), "bytes");
    assert.equal(r.headers.get("content-length"), "16");
    assert.equal(r.headers.get("content-type"), "text/plain; charset=utf-8");
  }],
  ["闭区间 bytes=2-5 回 206 恰为该段", async () => {
    const r = await get("data.txt", "bytes=2-5");
    assert.equal(r.status, 206);
    assert.equal(r.body, "2345");
    assert.equal(r.headers.get("content-range"), "bytes 2-5/16");
    assert.equal(r.headers.get("content-length"), "4");
    assert.equal(r.headers.get("accept-ranges"), "bytes");
  }],
  ["bytes=start- 回 206 到文件尾", async () => {
    const r = await get("data.txt", "bytes=12-");
    assert.equal(r.status, 206);
    assert.equal(r.body, "CDEF");
    assert.equal(r.headers.get("content-range"), "bytes 12-15/16");
  }],
  ["bytes=-N 回 206 末尾 N 字节", async () => {
    const r = await get("data.txt", "bytes=-4");
    assert.equal(r.status, 206);
    assert.equal(r.body, "CDEF");
    assert.equal(r.headers.get("content-range"), "bytes 12-15/16");
    assert.equal(r.headers.get("content-length"), "4");
  }],
  ["end 超出文件尾截断到 size-1", async () => {
    const r = await get("data.txt", "bytes=14-999");
    assert.equal(r.status, 206);
    assert.equal(r.body, "EF");
    assert.equal(r.headers.get("content-range"), "bytes 14-15/16");
    assert.equal(r.headers.get("content-length"), "2");
  }],
  ["后缀长超过文件大小回 206 全文段", async () => {
    const r = await get("data.txt", "bytes=-100");
    assert.equal(r.status, 206);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("content-range"), "bytes 0-15/16");
  }],
  ["start>=size 回 416 + Content-Range bytes */size", async () => {
    const r = await get("data.txt", "bytes=16-20");
    assert.equal(r.status, 416);
    assert.equal(r.headers.get("content-range"), "bytes */16");
    assert.equal(r.body, "");
  }],
  ["空文件带 Range 回 416 + bytes */0", async () => {
    const r = await get("empty.txt", "bytes=0-");
    assert.equal(r.status, 416);
    assert.equal(r.headers.get("content-range"), "bytes */0");
  }],
  ["非法 Range 忽略回 200 全文", async () => {
    const r = await get("data.txt", "bytes=abc-def");
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("content-range"), null);
  }],
  ["多段 Range 忽略回 200 全文", async () => {
    const r = await get("data.txt", "bytes=0-3,8-11");
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
    assert.equal(r.headers.get("content-range"), null);
  }],
  ["start>end 忽略回 200 全文", async () => {
    const r = await get("data.txt", "bytes=10-5");
    assert.equal(r.status, 200);
    assert.equal(r.body, CONTENT);
  }],
  ["文件不存在仍 404 形状不变", async () => {
    const r = await get("nope.txt", "bytes=0-3");
    assert.equal(r.status, 404);
    assert.equal(r.body, '{"error":"not found"}');
  }],
  ["纯函数 parseWsFileRange 口径", async () => {
    assert.equal(typeof parseWsFileRange, "function", "parseWsFileRange 未导出");
    assert.equal(parseWsFileRange(undefined, 16), null);
    assert.equal(parseWsFileRange("items=0-3", 16), null);
    assert.equal(parseWsFileRange("bytes=-", 16), null);
    assert.equal(parseWsFileRange("bytes=-0", 16), null);
    assert.deepEqual(parseWsFileRange("bytes=0-0", 16), { start: 0, end: 0 });
    assert.deepEqual(parseWsFileRange("bytes=15-", 16), { start: 15, end: 15 });
    assert.deepEqual(parseWsFileRange("bytes=99-", 16), { unsatisfiable: true });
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
