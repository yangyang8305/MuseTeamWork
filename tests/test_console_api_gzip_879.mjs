// 任务 #879：控制台 /api JSON 响应 gzip 传输测试。
// 用法：node tests/test_console_api_gzip_879.mjs
//   SERVER_879_PATH=/path/to/server.mjs node tests/test_console_api_gzip_879.mjs
// 默认被测路径为仓库 console/server.mjs（沿 #874 写法）；环境变量
// SERVER_879_PATH（或 SERVER_UNDER_TEST）可覆盖，基线对照时指向
// v109 解码版。动态导入：基线缺新导出时逐项 FAIL，不整文件崩。
// 阈值口径：正文超过 1024 字节才压缩，恰好 1024 不压缩。
import path from "node:path";
import zlib from "node:zlib";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = process.env.SERVER_879_PATH || process.env.SERVER_UNDER_TEST
  ? path.resolve(process.env.SERVER_879_PATH || process.env.SERVER_UNDER_TEST)
  : path.join(here, "..", "console", "server.mjs");
const mod = await import(pathToFileURL(serverPath).href);
const { API_JSON_GZIP_MIN_BYTES, isApiJsonContentType, shouldGzipApiJson,
  encodeApiJsonBody, sendApiJson, installApiJsonGzip } = mod;

function mockRes() {
  return {
    status: null, statusMessage: null, headers: null, chunks: [], body: null,
    statusCode: 200, headersSent: false, _set: {},
    setHeader(name, value) { this._set[String(name).toLowerCase()] = value; return this; },
    getHeader(name) { return this._set[String(name).toLowerCase()]; },
    writeHead(status, reasonOrHeaders, maybeHeaders) {
      this.status = status; this.headersSent = true;
      if (typeof reasonOrHeaders === "string") {
        this.statusMessage = reasonOrHeaders; this.headers = maybeHeaders || {};
      } else this.headers = reasonOrHeaders || {};
      return this;
    },
    write(chunk, encoding, callback) {
      const cb = typeof encoding === "function" ? encoding : callback;
      if (chunk !== undefined && chunk !== null)
        this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      if (typeof cb === "function") cb();
      return true;
    },
    end(chunk, encoding, callback) {
      const cb = typeof chunk === "function" ? chunk
        : typeof encoding === "function" ? encoding : callback;
      if (chunk !== undefined && chunk !== null && typeof chunk !== "function")
        this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      this.body = Buffer.concat(this.chunks);
      if (typeof cb === "function") cb();
      return this;
    },
  };
}
function header(res, name) {
  const key = Object.keys(res.headers || {}).find((k) => k.toLowerCase() === name);
  return key ? res.headers[key] : undefined;
}
function need(fn, name) { assert.equal(typeof fn, "function", name + " 未导出"); }
// 造恰好 n 字节的 JSON 文本：{"d":"xxx..."}
function jsonOfBytes(n) {
  const head = '{"d":"', tail = '"}';
  return head + "x".repeat(n - head.length - tail.length) + tail;
}
const LARGE = JSON.stringify({ items: Array.from({ length: 200 },
  (_, i) => ({ id: i, title: "任务标题示例", status: "done" })) });
assert.ok(Buffer.byteLength(LARGE) > 1024);

function send(headers, status, body, extra) {
  need(sendApiJson, "sendApiJson");
  const res = mockRes();
  sendApiJson({ method: "GET", headers }, res, status, body, extra);
  return res;
}
function viaInstall(headers, pathname, fn) {
  need(installApiJsonGzip, "installApiJsonGzip");
  const req = { method: "GET", headers };
  const res = mockRes();
  const installed = installApiJsonGzip(req, res, pathname);
  fn(res, installed);
  return res;
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("大 JSON+gzip 头→压缩且解压逐字节一致，带编码/长度头且传输更小", () => {
  const res = send({ "accept-encoding": "gzip" }, 200, LARGE);
  assert.equal(res.status, 200);
  assert.equal(header(res, "content-encoding"), "gzip");
  assert.equal(Number(header(res, "content-length")), res.body.length);
  assert.ok(res.body.length < Buffer.byteLength(LARGE));
  assert.ok(zlib.gunzipSync(res.body).equals(Buffer.from(LARGE)));
  assert.equal(header(res, "content-type"), "application/json");
});

test("大 JSON 无 gzip 头→原文逐字节、无 Content-Encoding", () => {
  for (const h of [{}, { "accept-encoding": "deflate" },
      { "accept-encoding": "gzip;q=0" }, { "accept-encoding": "*, gzip;q=0" }]) {
    const res = send(h, 200, LARGE);
    assert.equal(header(res, "content-encoding"), undefined, JSON.stringify(h));
    assert.ok(res.body.equals(Buffer.from(LARGE)), JSON.stringify(h));
  }
});

test("小 JSON+gzip 头→不压缩", () => {
  const small = JSON.stringify({ ok: true });
  const res = send({ "accept-encoding": "gzip" }, 200, small);
  assert.equal(header(res, "content-encoding"), undefined);
  assert.ok(res.body.equals(Buffer.from(small)));
});

test("差量形状 {seq,changed:false}+gzip 头→不压缩", () => {
  const delta = JSON.stringify({ seq: 7236, changed: false });
  const res = send({ "accept-encoding": "gzip" }, 200, delta);
  assert.equal(header(res, "content-encoding"), undefined);
  assert.equal(res.body.toString(), delta);
  assert.deepEqual(JSON.parse(res.body.toString()), { seq: 7236, changed: false });
});

test("Vary: Accept-Encoding 存在（压缩与原文都有），已有 Vary 时合并", () => {
  assert.match(String(header(send({ "accept-encoding": "gzip" }, 200, LARGE), "vary")),
    /Accept-Encoding/i);
  assert.match(String(header(send({}, 200, LARGE), "vary")), /Accept-Encoding/i);
  const merged = send({ "accept-encoding": "gzip" }, 200, LARGE, { Vary: "Origin" });
  assert.match(String(header(merged, "vary")), /Origin/);
  assert.match(String(header(merged, "vary")), /Accept-Encoding/i);
});

test("错误响应形状不变：大错误体压缩后解压状态码与 JSON 结构不变", () => {
  const errBody = JSON.stringify({ error: "workspace unavailable",
    detail: "x".repeat(2000) });
  const res = viaInstall({ "accept-encoding": "gzip" }, "/api/ws", (r) => {
    r.writeHead(502); // 无 Content-Type 的 JSON 错误体（既有路由写法）
    r.end(errBody);
  });
  assert.equal(res.status, 502);
  assert.equal(header(res, "content-encoding"), "gzip");
  assert.deepEqual(JSON.parse(zlib.gunzipSync(res.body).toString()),
    JSON.parse(errBody));
  const small = viaInstall({ "accept-encoding": "gzip" }, "/api/state", (r) => {
    r.writeHead(400); r.end('{"error":"bad json"}');
  });
  assert.equal(small.status, 400);
  assert.equal(header(small, "content-encoding"), undefined);
  assert.equal(small.body.toString(), '{"error":"bad json"}');
});

test("阈值边界：恰好 1024 字节不压缩，1025 字节压缩", () => {
  assert.equal(API_JSON_GZIP_MIN_BYTES, 1024);
  const at = jsonOfBytes(1024), over = jsonOfBytes(1025);
  assert.equal(Buffer.byteLength(at), 1024);
  assert.equal(Buffer.byteLength(over), 1025);
  const rAt = send({ "accept-encoding": "gzip" }, 200, at);
  assert.equal(header(rAt, "content-encoding"), undefined);
  assert.ok(rAt.body.equals(Buffer.from(at)));
  const rOver = send({ "accept-encoding": "gzip" }, 200, over);
  assert.equal(header(rOver, "content-encoding"), "gzip");
  assert.ok(zlib.gunzipSync(rOver.body).equals(Buffer.from(over)));
});

test("非 JSON 响应不受影响：CSV 大正文+gzip 头原文直通、无新增头", () => {
  const csv = "a,b\n" + "1,2\n".repeat(1000);
  const res = viaInstall({ "accept-encoding": "gzip" }, "/api/report", (r) => {
    r.writeHead(200, { "Content-Type": "text/csv; charset=utf-8" });
    // 直通路径 writeHead 立即发出，不被缓冲
    assert.equal(r.headersSent, true);
    r.end(csv);
  });
  assert.equal(header(res, "content-encoding"), undefined);
  assert.equal(header(res, "vary"), undefined);
  assert.equal(res.body.toString(), csv);
});

test("入口包装覆盖既有路由写法：writeHead JSON+end 大正文被压缩，ETag 保留", () => {
  const res = viaInstall({ "accept-encoding": "br, gzip" }, "/api/state", (r) => {
    r.setHeader("Access-Control-Allow-Origin", "*");
    r.writeHead(200, { "Content-Type": "application/json", ETag: '"abc123"' });
    r.end(LARGE);
  });
  assert.equal(res.status, 200);
  assert.equal(header(res, "content-encoding"), "gzip");
  assert.equal(header(res, "etag"), '"abc123"');
  assert.match(String(header(res, "vary")), /Accept-Encoding/i);
  assert.ok(zlib.gunzipSync(res.body).equals(Buffer.from(LARGE)));
});

test("入口包装多段 write 分块大 JSON 拼齐后压缩一致", () => {
  const res = viaInstall({ "accept-encoding": "gzip" }, "/api/files", (r) => {
    r.writeHead(200, { "Content-Type": "application/json" });
    r.write(LARGE.slice(0, 500));
    r.write(LARGE.slice(500));
    r.end();
  });
  assert.equal(header(res, "content-encoding"), "gzip");
  assert.ok(zlib.gunzipSync(res.body).equals(Buffer.from(LARGE)));
});

test("304 空体直通：状态与 ETag 不变、无 Content-Encoding", () => {
  const res = viaInstall({ "accept-encoding": "gzip" }, "/api/ws", (r) => {
    r.writeHead(304, { ETag: '"deadbeef"' });
    r.end();
  });
  assert.equal(res.status, 304);
  assert.equal(header(res, "etag"), '"deadbeef"');
  assert.equal(header(res, "content-encoding"), undefined);
  assert.equal(res.body.length, 0);
});

test("非 /api 路径不安装包装（首页路径不受影响）", () => {
  need(installApiJsonGzip, "installApiJsonGzip");
  const res = mockRes();
  const installed = installApiJsonGzip(
    { method: "GET", headers: { "accept-encoding": "gzip" } }, res, "/console.html");
  assert.equal(installed, false);
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(LARGE);
  assert.equal(header(res, "content-encoding"), undefined);
  assert.ok(res.body.equals(Buffer.from(LARGE)));
});

test("纯函数口径：shouldGzipApiJson/encodeApiJsonBody/isApiJsonContentType", () => {
  need(shouldGzipApiJson, "shouldGzipApiJson");
  need(encodeApiJsonBody, "encodeApiJsonBody");
  need(isApiJsonContentType, "isApiJsonContentType");
  assert.equal(shouldGzipApiJson("gzip", 1025, "application/json"), true);
  assert.equal(shouldGzipApiJson("gzip", 1024, "application/json"), false);
  assert.equal(shouldGzipApiJson("gzip", 5000, "text/csv"), false);
  assert.equal(shouldGzipApiJson(undefined, 5000, "application/json"), false);
  assert.equal(isApiJsonContentType("application/json; charset=utf-8"), true);
  assert.equal(isApiJsonContentType("application/problem+json"), true);
  assert.equal(isApiJsonContentType("image/png"), false);
  const enc = encodeApiJsonBody(LARGE, "gzip", "application/json");
  assert.equal(enc.gzipped, true);
  assert.ok(zlib.gunzipSync(enc.body).equals(Buffer.from(LARGE)));
  const raw = encodeApiJsonBody(LARGE, "deflate", "application/json");
  assert.equal(raw.gzipped, false);
  assert.ok(raw.body.equals(Buffer.from(LARGE)));
});

test("已带 Content-Encoding 的 JSON 不重复压缩", () => {
  const pre = zlib.gzipSync(Buffer.from(LARGE));
  const res = viaInstall({ "accept-encoding": "gzip" }, "/api/state", (r) => {
    r.writeHead(200, { "Content-Type": "application/json",
      "Content-Encoding": "gzip", "Content-Length": pre.length });
    r.end(pre);
  });
  assert.ok(res.body.equals(pre));
  assert.equal(Number(header(res, "content-length")), pre.length);
});

let pass = 0, fail = 0;
for (const [name, fn] of tests) {
  try { fn(); pass++; console.log("PASS", name); }
  catch (e) { fail++; console.log("FAIL", name, "-", e.message); }
}
console.log(`\n${pass} passed, ${fail} failed, ${tests.length} total`);
process.exit(fail ? 1 : 0);
