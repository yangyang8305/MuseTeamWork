// 任务 #874：控制台首页 gzip 传输与 ETag 缓存测试。
// 用法：node tests/test_console_gzip_etag_874.mjs
//   SERVER_874_PATH=/path/to/server.mjs node tests/test_console_gzip_etag_874.mjs
// 动态导入被测 server.mjs：基线 v108 没有新导出时逐项报 FAIL 计数，
// 不会因命名导入缺失整文件崩掉，便于改后/基线两组数字对照。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = process.env.SERVER_874_PATH
  ? path.resolve(process.env.SERVER_874_PATH)
  : path.join(here, "..", "console", "server.mjs");
const mod = await import(pathToFileURL(serverPath).href);
const { acceptsGzip, homeHtmlEtag, getHomeHtml, clearHomeHtmlCache, serveHomeHtml } = mod;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gzip-etag-874-"));
const htmlFile = path.join(tmp, "console.html");
const HTML = "<!doctype html><html><head><title>console</title></head><body>"
  + "<div>fleet console 首页</div>".repeat(2000) + "</body></html>\n";
fs.writeFileSync(htmlFile, HTML);

function mockRes() {
  return { status: null, headers: null, body: null,
    writeHead(status, headers) { this.status = status; this.headers = headers || {}; },
    end(body) { this.body = body === undefined ? Buffer.alloc(0)
      : Buffer.isBuffer(body) ? body : Buffer.from(String(body)); return this; } };
}
function serve(headers = {}, method = "GET") {
  assert.equal(typeof serveHomeHtml, "function", "serveHomeHtml 未导出");
  const res = mockRes();
  serveHomeHtml({ method, headers }, res, htmlFile);
  return res;
}
function header(res, name) {
  const key = Object.keys(res.headers).find((k) => k.toLowerCase() === name);
  return key ? res.headers[key] : undefined;
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("gzip 请求回 Content-Encoding: gzip 与 Vary，解压与原文逐字节一致", () => {
  const res = serve({ "accept-encoding": "gzip" });
  assert.equal(res.status, 200);
  assert.equal(header(res, "content-encoding"), "gzip");
  assert.match(String(header(res, "vary")), /Accept-Encoding/i);
  assert.ok(zlib.gunzipSync(res.body).equals(Buffer.from(HTML)));
  assert.ok(res.body.length < Buffer.byteLength(HTML));
  assert.equal(Number(header(res, "content-length")), res.body.length);
});

test("不接受 gzip 回原文、无 Content-Encoding，带 ETag 与 no-cache", () => {
  const res = serve({});
  assert.equal(res.status, 200);
  assert.equal(header(res, "content-encoding"), undefined);
  assert.ok(res.body.equals(Buffer.from(HTML)));
  assert.match(String(header(res, "etag")), /^"[0-9a-f]{64}"$/);
  assert.equal(header(res, "cache-control"), "no-cache");
  assert.match(String(header(res, "content-type")), /text\/html/);
});

test("Accept-Encoding 只有 deflate 时回原文", () => {
  const res = serve({ "accept-encoding": "deflate" });
  assert.equal(res.status, 200);
  assert.equal(header(res, "content-encoding"), undefined);
  assert.ok(res.body.equals(Buffer.from(HTML)));
});

test("gzip;q=0 明确拒绝时回原文（哪怕同时有 *）", () => {
  for (const ae of ["gzip;q=0", "*, gzip;q=0", "br, gzip;q=0.0"]) {
    const res = serve({ "accept-encoding": ae });
    assert.equal(header(res, "content-encoding"), undefined, ae);
    assert.ok(res.body.equals(Buffer.from(HTML)), ae);
  }
});

test("ETag 稳定：内容不变多次请求 ETag 相同", () => {
  const a = header(serve({}), "etag");
  const b = header(serve({ "accept-encoding": "gzip" }), "etag");
  assert.equal(a, b);
});

test("If-None-Match 命中回 304 空体且带 ETag", () => {
  const etag = header(serve({}), "etag");
  const res = serve({ "if-none-match": etag, "accept-encoding": "gzip" });
  assert.equal(res.status, 304);
  assert.equal(res.body.length, 0);
  assert.equal(header(res, "etag"), etag);
});

test("If-None-Match 不命中回 200 全文", () => {
  const res = serve({ "if-none-match": '"0000000000000000000000000000000000000000000000000000000000000000"' });
  assert.equal(res.status, 200);
  assert.ok(res.body.equals(Buffer.from(HTML)));
});

test("If-None-Match 弱前缀 W/ 与逗号列表命中回 304", () => {
  const etag = header(serve({}), "etag");
  assert.equal(serve({ "if-none-match": "W/" + etag }).status, 304);
  assert.equal(serve({ "if-none-match": '"other", ' + etag }).status, 304);
  assert.equal(serve({ "if-none-match": "*" }).status, 304);
});

test("homeHtmlEtag 为原文 sha256 的强 ETag 字面量", () => {
  assert.equal(typeof homeHtmlEtag, "function", "homeHtmlEtag 未导出");
  const want = '"' + crypto.createHash("sha256").update(HTML).digest("hex") + '"';
  assert.equal(homeHtmlEtag(Buffer.from(HTML)), want);
  assert.notEqual(homeHtmlEtag(Buffer.from(HTML + "x")), want);
});

test("acceptsGzip 解析：大小写、列表、*、空头", () => {
  assert.equal(typeof acceptsGzip, "function", "acceptsGzip 未导出");
  assert.equal(acceptsGzip("gzip"), true);
  assert.equal(acceptsGzip("br, GZIP"), true);
  assert.equal(acceptsGzip("gzip;q=0.5"), true);
  assert.equal(acceptsGzip("*"), true);
  assert.equal(acceptsGzip("deflate"), false);
  assert.equal(acceptsGzip(""), false);
  assert.equal(acceptsGzip(undefined), false);
});

test("压缩缓存复用：文件未变 getHomeHtml 返回同一缓存对象", () => {
  assert.equal(typeof getHomeHtml, "function", "getHomeHtml 未导出");
  clearHomeHtmlCache();
  const a = getHomeHtml(htmlFile);
  const b = getHomeHtml(htmlFile);
  assert.equal(a, b);
  assert.ok(zlib.gunzipSync(a.gzip).equals(Buffer.from(HTML)));
});

test("HEAD 带 gzip 头与长度但空体", () => {
  const res = serve({ "accept-encoding": "gzip" }, "HEAD");
  assert.equal(res.status, 200);
  assert.equal(header(res, "content-encoding"), "gzip");
  assert.equal(res.body.length, 0);
  assert.ok(Number(header(res, "content-length")) > 0);
});

test("内容变化后 ETag 变化且缓存失效（新 gzip 解压为新内容）", () => {
  const before = header(serve({}), "etag");
  const HTML2 = HTML + "<!-- v2 -->\n";
  fs.writeFileSync(htmlFile, HTML2);
  const future = new Date(Date.now() + 5000);
  fs.utimesSync(htmlFile, future, future);
  try {
    const res = serve({ "accept-encoding": "gzip" });
    assert.notEqual(header(res, "etag"), before);
    assert.ok(zlib.gunzipSync(res.body).equals(Buffer.from(HTML2)));
    // 旧 ETag 不再命中
    assert.equal(serve({ "if-none-match": before }).status, 200);
    // 新 ETag 命中
    assert.equal(serve({ "if-none-match": header(res, "etag") }).status, 304);
  } finally {
    fs.writeFileSync(htmlFile, HTML);
    const later = new Date(Date.now() + 10000);
    fs.utimesSync(htmlFile, later, later);
    if (typeof clearHomeHtmlCache === "function") clearHomeHtmlCache();
  }
});

test("文件缺失回 404 不崩", () => {
  assert.equal(typeof serveHomeHtml, "function", "serveHomeHtml 未导出");
  const res = mockRes();
  // 故意指向不存在的文件验 404；文件名不带 .html 后缀，避免 run_tests
  // 夹具预检把这个故意缺失的名字当成缺夹具拦下整套（2026-12-11 06:49 轮）。
  serveHomeHtml({ method: "GET", headers: {} }, res, path.join(tmp, "nope-missing-home"));
  assert.equal(res.status, 404);
});

let pass = 0, fail = 0;
for (const [name, fn] of tests) {
  try { fn(); pass++; console.log("PASS", name); }
  catch (e) { fail++; console.log("FAIL", name, "-", e.message); }
}
console.log(`\n${pass} passed, ${fail} failed, ${tests.length} total`);
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
