// test_console_ws.mjs — console ws 子域合并候选 v4（任务 #1744，只出候选未合入；
// v1 为 #1719 候选，v2 为 #1722 候选（779 节写请求带测试注入假令牌）；
// v3 为 #1733 候选（779 节 DELETE 一例按现行规格改断言，见该例注释）；
// v4 仅 779 节被测 server 缺省改绑 console/server.mjs，见该节注释）。
// 来源五件（原文件名作节名，断言/check/test 名原文不改语义）：
//   tests/test_console_ws_file_ifrange_895.mjs（7193B）
//   tests/test_console_ws_file_range_889.mjs（6758B）
//   tests/test_console_ws_pagination_etag_852.mjs（8285B）
//   tests/test_console_ws_trash_routes_779.mjs（9955B）
//   task-1362/rewritten/test_console_ws_versions_spec.mjs（6624B，
//     仓库口径第五件；共享区 tests/ 下尚无此件，#1680 只计前四件 32191B）
// 内分单体/结合/系统三组（coding-discipline 第十二章）。
// 运行：node --test tests/test_console_ws.mjs
// 被测路径沿用各原件既有环境变量，不新设：SERVER_895_PATH /
// SERVER_889_PATH / SERVER_UNDER_TEST（server.mjs）、CONSOLE_HTML
// （console.html）、TEST_SERVER_SRC（779 节覆盖，相对 tests/ 上一级
// 或绝对路径；不设时缺省同下行口径）。
// 缺省 server 优先 ../console/server.mjs 否则 ../server.mjs；
// 缺省 console 优先 ../console/console.html 否则 ../console.html。
// harness 适配（非断言）：852 节原 argv 路径在 node --test 下不可用，
// 改用上述既有 env/缺省；852/779 节自写 server-usage-nudge-writeback
// 桩补 isUsageStale/parseUsageResetMs 两导出（现行 server 导入四名，
// 原两导出桩对现行 server 起不来）；895/889 节以 query 区分模块实例，
// 各节 FLEET_WS_ROOT 临时目录互不串扰。同名顶层符号以 describe
// 闭包隔离（强于后缀改名），节内名字与断言逐字保留。
import test, { describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import vm from "node:vm";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const HERE = here;
function defaultServerPath() {
  const consoleServer = path.join(here, "..", "console", "server.mjs");
  const sibling = path.join(here, "..", "server.mjs");
  return fs.existsSync(consoleServer) ? consoleServer : sibling;
}
function serverPathFor(envNames) {
  for (const n of envNames) {
    if (process.env[n]) return path.resolve(process.env[n]);
  }
  return defaultServerPath();
}
function consoleHtmlPath() {
  if (process.env.CONSOLE_HTML) return path.resolve(process.env.CONSOLE_HTML);
  const nested = path.join(here, "..", "console", "console.html");
  const sibling = path.join(here, "..", "console.html");
  return fs.existsSync(nested) ? nested : sibling;
}

describe("单体组", () => {
describe("test_console_ws_file_range_889.mjs 纯函数节", () => {
let parseWsFileRange;
before(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws-file-range-889-unit-"));
  process.env.FLEET_WS_ROOT = tmp;
  const serverPath = serverPathFor(["SERVER_889_PATH", "SERVER_UNDER_TEST"]);
  const mod = await import(pathToFileURL(serverPath).href + "?section=889-unit");
  parseWsFileRange = mod.parseWsFileRange;
});
const tests = [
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
for (const [name, fn] of tests) test(name, fn);
});
describe("test_console_ws_versions_spec.mjs", () => {
let html = null;
let escLine = null;
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html"),
    path.join(HERE, "..", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
function extractFn(name) {
  const re = new RegExp("(async\\s+)?function\\s+" + name + "\\s*\\(");
  const m = html.match(re);
  assert.ok(m, "函数 " + name + " 应存在");
  const start = m.index;
  let i = html.indexOf("{", start), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === "{") depth++;
    else if (html[i] === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error("函数 " + name + " 抽取失败");
}
before(() => {
  html = loadHtml();
  escLine = html.match(/const esc = [^\n]+/);
  assert.ok(escLine, "esc 应存在");
});
function makeEnv(opts = {}) {
  const calls = [], errors = [], drawer = { innerHTML: "", buttons: [] };
  drawer.querySelectorAll = (sel) => {
    const attr = sel.includes("data-restore") ? "data-restore" : null;
    drawer.buttons = [...drawer.innerHTML.matchAll(/data-restore="([^"]*)"/g)]
      .map(m => ({ dataset: { restore: m[1] }, onclick: null }));
    return drawer.buttons;
  };
  const env = { calls, errors, drawer, confirm: opts.confirm !== false,
    loadWsCount: 0, opened: [] };
  const apiFetch = async (url, init) => {
    calls.push({ url, init });
    return opts.fetch(url, init);
  };
  const src = escLine[0] + "\n"
    + "const fmtBytes = n => n + 'B';\n"
    + "const jst = iso => 'JST(' + iso + ')';\n"
    + "let wsNewFile = null;\n"
    + extractFn("arrayBufferToBase64") + "\n"
    + extractFn("showWsVersions") + "\n"
    + extractFn("restoreWsVersion") + "\n"
    + "return { showWsVersions, restoreWsVersion, getWsNewFile: () => wsNewFile };";
  const fns = new Function("apiFetch", "$", "openDrawer", "showErrorState",
    "dangerConfirm", "loadWs", src)(
    apiFetch, () => drawer,
    (t, b) => env.opened.push([t, b]),
    (box, o) => errors.push(o),
    () => env.confirm,
    async () => { env.loadWsCount++; });
  return { ...env, ...fns, getLoadWsCount: () => env.loadWsCount };
}
const jsonRes = (body, ok = true, status = 200) =>
  ({ ok, status, json: async () => body });

test("空列表显示无旧版本，路径经编码", async () => {
  const e = makeEnv({ fetch: async () => jsonRes([]) });
  await e.showWsVersions("a b/笔记.txt", "笔记.txt");
  assert.match(e.drawer.innerHTML, /无旧版本/);
  assert.equal(e.calls[0].url,
    "/api/ws/versions?path=" + encodeURIComponent("a b/笔记.txt"));
  assert.equal(e.errors.length, 0);
});

test("有版本列名字/大小/时间/取回按钮，已恢复标出，畸形字段不崩", async () => {
  const list = [
    { name: "notes.txt.20261201-100000", size: 5, mtime: "2026-12-01T10:00:00Z" },
    { name: "<b>x</b>", size: null, mtime: null }];
  const e = makeEnv({ fetch: async () => jsonRes(list) });
  await e.showWsVersions("notes.txt", "notes.txt", list[0].name);
  assert.match(e.drawer.innerHTML, /共 2 个旧版本/);
  assert.match(e.drawer.innerHTML, /已恢复/);
  assert.match(e.drawer.innerHTML, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(e.drawer.innerHTML, /<b>x<\/b>/);
  assert.equal(e.drawer.buttons.length, 2);
  assert.equal(typeof e.drawer.buttons[0].onclick, "function");
});

test("读取失败与格式错误进错误态（负面）", async () => {
  const e1 = makeEnv({ fetch: async () => jsonRes({ error: "bad path" }, false, 400) });
  await e1.showWsVersions("bad", "bad");
  assert.equal(e1.errors.length, 1);
  assert.match(e1.errors[0].title, /版本列表没加载出来/);
  assert.match(String(e1.errors[0].error.message), /bad path/);
  const e2 = makeEnv({ fetch: async () => jsonRes({ not: "array" }) });
  await e2.showWsVersions("x.txt", "x.txt");
  assert.equal(e2.errors.length, 1);
  assert.match(String(e2.errors[0].error.message), /格式错误/);
});

test("取回取消确认不发任何请求", async () => {
  const e = makeEnv({ confirm: false,
    fetch: async () => { throw new Error("不应被调用"); } });
  await e.restoreWsVersion("notes.txt", "notes.txt", "v1");
  assert.equal(e.calls.length, 0);
});

test("取回确认后取字节经上传写回、刷新并标已恢复", async () => {
  const e = makeEnv({ fetch: async (url) => {
    if (url.startsWith("/api/ws/version?"))
      return { ok: true, status: 200,
        arrayBuffer: async () => new TextEncoder().encode("hello").buffer };
    if (url === "/api/ws/upload") return jsonRes({ ok: true });
    if (url.startsWith("/api/ws/versions?"))
      return jsonRes([{ name: "v1", size: 5, mtime: "2026-12-01T10:00:00Z" }]);
    throw new Error("unexpected " + url);
  }});
  await e.restoreWsVersion("notes.txt", "notes.txt", "v1");
  const up = e.calls.find(c => c.url === "/api/ws/upload");
  assert.ok(up, "应调上传口写回");
  const body = JSON.parse(up.init.body);
  assert.equal(body.name, "notes.txt");
  assert.equal(Buffer.from(body.data, "base64").toString(), "hello");
  assert.equal(e.getLoadWsCount(), 1);
  assert.equal(e.getWsNewFile(), "notes.txt");
  assert.match(e.drawer.innerHTML, /已恢复/);
});

test("取回失败如实提示且不写回（负面边界）", async () => {
  const e = makeEnv({ fetch: async () =>
    ({ ok: false, status: 404, json: async () => ({}) }) });
  await e.restoreWsVersion("notes.txt", "notes.txt", "gone");
  assert.match(e.drawer.innerHTML, /取回失败/);
  assert.equal(e.calls.filter(c => c.url === "/api/ws/upload").length, 0);
  assert.equal(e.getLoadWsCount(), 0);
});
});
});

describe("结合组", () => {
describe("test_console_ws_file_ifrange_895.mjs", () => {
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws-file-ifrange-895-"));
const CONTENT = "0123456789ABCDEF"; // 16 字节
fs.writeFileSync(path.join(tmp, "data.txt"), CONTENT);
fs.writeFileSync(path.join(tmp, "change.txt"), CONTENT);
let serveWsFile;
before(async () => {
  process.env.FLEET_WS_ROOT = tmp;
  const serverPath = serverPathFor(["SERVER_895_PATH", "SERVER_UNDER_TEST"]);
  const mod = await import(pathToFileURL(serverPath).href + "?section=895");
  serveWsFile = mod.serveWsFile;
});
function expectedEtag(name) {
  const st = fs.statSync(path.join(tmp, name));
  return '"' + st.size + "-" + Math.floor(st.mtimeMs) + '"';
}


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
for (const [name, fn] of tests) test(name, fn);
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmp, { recursive: true, force: true });
});
});
describe("test_console_ws_file_range_889.mjs", () => {
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws-file-range-889-"));
const CONTENT = "0123456789ABCDEF"; // 16 字节
fs.writeFileSync(path.join(tmp, "data.txt"), CONTENT);
fs.writeFileSync(path.join(tmp, "empty.txt"), "");
let serveWsFile;
before(async () => {
  process.env.FLEET_WS_ROOT = tmp;
  const serverPath = serverPathFor(["SERVER_889_PATH", "SERVER_UNDER_TEST"]);
  const mod = await import(pathToFileURL(serverPath).href + "?section=889");
  serveWsFile = mod.serveWsFile;
});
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
];
for (const [name, fn] of tests) test(name, fn);
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmp, { recursive: true, force: true });
});
});
});

describe("系统组", () => {
describe("test_console_ws_pagination_etag_852.mjs", () => {
test("pagination_etag check 汇总", async () => {
const serverSrc = serverPathFor(["SERVER_UNDER_TEST"]);
const consoleSrc = consoleHtmlPath();
let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, extra); }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws852-"));
const wsRoot = path.join(tmp, "ws");
fs.mkdirSync(path.join(wsRoot, "d", "aa-dir"), { recursive: true });
for (let i = 1; i <= 7; i++)
  fs.writeFileSync(path.join(wsRoot, "d", `f0${i}.txt`), "x".repeat(i));
fs.copyFileSync(serverSrc, path.join(tmp, "server.mjs"));
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback(){return {ok:true,results:[]};}\n" +
  "export function writeUsageFile(){}\n" +
  "export function isUsageStale(){return false;}\n" +
  "export function parseUsageResetMs(){return null;}\n");
fs.writeFileSync(path.join(tmp, "console.html"), "<html></html>");

const port = await new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, [path.join(tmp, "server.mjs")], {
  env: { ...process.env, FLEET_CONSOLE_HOST: "127.0.0.1", FLEET_CONSOLE_PORT: String(port),
    FLEET_WS_ROOT: wsRoot, GHOSTBUS_DATA: path.join(tmp, "no-data.json"),
    RELAY_KEY_FILE: path.join(tmp, "no-relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "no-console-token.txt") },
  stdio: ["ignore", "pipe", "pipe"],
});
let childLog = "";
child.stdout.on("data", (d) => { childLog += d; });
child.stderr.on("data", (d) => { childLog += d; });

async function get(qs, headers = {}) {
  const r = await fetch(`${base}/api/ws${qs}`, { headers });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, etag: r.headers.get("etag"), text, json };
}

try {
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    try { up = (await get("?dir=d")).status === 200; } catch {}
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  check("server up", up, childLog.slice(-500));

  // 全量兼容形态（旧调用）：不带分页参数仍是数组。
  const full = await get("?dir=d");
  check("no page params -> full array compat",
    full.status === 200 && Array.isArray(full.json) && full.json.length === 8,
    `status=${full.status} body=${full.text.slice(0, 200)}`);
  const fullNames = Array.isArray(full.json) ? full.json.map((f) => f.name) : [];

  // 分页切片：无重无漏、total 正确。
  const p1 = await get("?dir=d&limit=3&offset=0");
  const p2 = await get("?dir=d&limit=3&offset=3");
  const p3 = await get("?dir=d&limit=3&offset=6");
  const pagedNames = [p1, p2, p3].flatMap((p) =>
    p.json && Array.isArray(p.json.items) ? p.json.items.map((f) => f.name) : []);
  check("paged shape {items,total,limit,offset}",
    p1.status === 200 && p1.json && Array.isArray(p1.json.items) &&
    p1.json.total === 8 && p1.json.limit === 3 && p1.json.offset === 0,
    `status=${p1.status} body=${p1.text.slice(0, 200)}`);
  check("paged slices no dup no gap, same order as full",
    JSON.stringify(pagedNames) === JSON.stringify(fullNames) &&
    new Set(pagedNames).size === 8,
    `paged=${pagedNames} full=${fullNames}`);

  // 缺省值：只带 offset 时 limit 缺省 200；只带 limit 时 offset 缺省 0。
  const onlyOffset = await get("?dir=d&offset=5");
  check("offset only -> default limit=200",
    onlyOffset.json && onlyOffset.json.limit === 200 && onlyOffset.json.offset === 5 &&
    onlyOffset.json.total === 8 && (onlyOffset.json.items||[]).length === 3,
    onlyOffset.text.slice(0, 200));
  const onlyLimit = await get("?dir=d&limit=2");
  check("limit only -> default offset=0",
    onlyLimit.json && onlyLimit.json.offset === 0 && (onlyLimit.json.items||[]).length === 2,
    onlyLimit.text.slice(0, 200));

  // offset 越界：空 items、total 照常、不报错。
  const beyond = await get("?dir=d&limit=10&offset=999");
  check("offset beyond -> empty items, total correct",
    beyond.status === 200 && beyond.json && (beyond.json.items||[]).length === 0 &&
    beyond.json.total === 8, beyond.text.slice(0, 200));

  // 非法参数一律 400。
  for (const qs of ["limit=0", "limit=-1", "limit=1.5", "limit=abc", "limit=",
                    "offset=-1", "offset=abc", "offset=2.5", "limit=3&offset=-2"]) {
    const r = await get(`?dir=d&${qs}`);
    check(`illegal ${qs} -> 400`, r.status === 400, `status=${r.status}`);
  }

  // ETag：分页与全量形态都带强 ETag。
  check("paged response carries quoted ETag",
    !!p1.etag && /^"[^"]+"$/.test(p1.etag), `etag=${p1.etag}`);
  check("full-array response carries quoted ETag",
    !!full.etag && /^"[^"]+"$/.test(full.etag), `etag=${full.etag}`);

  // If-None-Match 未变 -> 304 空正文（两种形态）。
  const nm1 = await get("?dir=d&limit=3&offset=0",
    p1.etag ? { "If-None-Match": p1.etag } : {});
  check("If-None-Match paged -> 304 empty body",
    nm1.status === 304 && nm1.text === "" && nm1.etag === p1.etag,
    `status=${nm1.status} body=${nm1.text.slice(0, 100)}`);
  const nm2 = await get("?dir=d",
    full.etag ? { "If-None-Match": full.etag } : {});
  check("If-None-Match full -> 304 empty body",
    nm2.status === 304 && nm2.text === "", `status=${nm2.status}`);
  const nm3 = await get("?dir=d&limit=3&offset=0",
    { "If-None-Match": '"stale-etag"' });
  check("stale If-None-Match -> 200 with body",
    nm3.status === 200 && nm3.text.length > 0, `status=${nm3.status}`);

  // 目录变化 -> ETag 变、旧 ETag 不再 304、total 更新。
  fs.writeFileSync(path.join(wsRoot, "d", "f08.txt"), "new");
  const after = await get("?dir=d&limit=3&offset=0",
    p1.etag ? { "If-None-Match": p1.etag } : {});
  check("dir change -> 200, ETag differs, total updated",
    after.status === 200 && !!after.etag && after.etag !== p1.etag &&
    after.json && after.json.total === 9,
    `status=${after.status} etag=${after.etag} body=${after.text.slice(0, 200)}`);

  // 前端：翻页控件与总数、按页取数、ETag 刷新与 304 复用。
  const html = fs.readFileSync(consoleSrc, "utf8");
  check("frontend has prev/next/total controls",
    html.includes('id="ws-prev"') && html.includes('id="ws-next"') &&
    html.includes('id="ws-total"') && html.includes("上一页") && html.includes("下一页"));
  check("frontend loadWs fetches by page (limit/offset)",
    /loadWs[\s\S]{0,1200}limit=/.test(html) && html.includes("offset=") &&
    html.includes("WS_PAGE_SIZE"));
  check("frontend refresh sends If-None-Match and handles 304",
    html.includes("If-None-Match") && html.includes("304"));
  // 内联脚本语法可编译（等价 node --check 对页面脚本的检查）。
  let scriptsOk = true, scriptCount = 0;
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    scriptCount++;
    try { new vm.Script(m[1]); } catch (e) { scriptsOk = false; console.log("script error", e.message); }
  }
  check("frontend inline scripts compile", scriptsOk && scriptCount > 0,
    `scripts=${scriptCount}`);
} finally {
  child.kill("SIGTERM");
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (fail) throw new Error(`${fail} pagination items failed`);
});
});
describe("test_console_ws_trash_routes_779.mjs", () => {
// 被测服务端：缺省同其余各节口径 defaultServerPath()，即优先
// ../console/server.mjs（现行版）、否则 ../server.mjs，不再绑历史
// 快照 server-trash-779.mjs（#1742 缺省复跑 37/39 红 2 例即此因：
// 快照无写鉴权、仍透传彻底删除）。TEST_SERVER_SRC 仍可覆盖跑
// 基线对照（如 server-v92-relay.mjs，相对 tests/ 上一级或绝对路径）。
const SERVER_SRC = process.env.TEST_SERVER_SRC || defaultServerPath();
const PORT = 21000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const BUS_PORT = 22000 + Math.floor(Math.random() * 9999);
const WS_PORT = 23000 + Math.floor(Math.random() * 9999);
const WS_BASE = `http://127.0.0.1:${WS_PORT}`;
const NOW = new Date().toISOString();
// #1722/#808 口径：写路由（W33/W34）须 x-console-token。测试注入假令牌：
// 每次运行现生成，只存内存；子进程 server 经 CONSOLE_WRITE_TOKEN_FILE
// 指向临时目录内摘要文件（sha256 hex，600）以同一假令牌启动，
// CONSOLE_WRITE_AUTH 显式 on（不继承外部 off/shadow，不绕鉴权）。
const WRITE_TOKEN = crypto.randomBytes(32).toString("hex");
const WRITE_HEADERS = { "x-console-token": WRITE_TOKEN };

// 桩 fleet-ws：记录每次调用；/trash 系列按夹具回包；missing.txt 恢复回 404。
const wsCalls = [];
const TRASH_ITEM = { path: "a.txt", deletedAt: NOW, size: 44,
  sha256: "6881b56a000000000000000000000000000000000000000000000000000002c541",
  trash: ".trash/a.txt.20261209" };
const stub = http.createServer((req, res) => {
  const u = new URL(req.url, WS_BASE);
  wsCalls.push({ method: req.method, path: u.pathname, query: u.search });
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET" && u.pathname === "/trash") {
    res.writeHead(200); return res.end(JSON.stringify([TRASH_ITEM]));
  }
  if (req.method === "POST" && u.pathname === "/trash/restore") {
    if (u.searchParams.get("path") === "missing.txt") {
      res.writeHead(404); return res.end(JSON.stringify({ error: "not found" }));
    }
    res.writeHead(200);
    return res.end(JSON.stringify({ restored: u.searchParams.get("path"),
      size: 44, sha256: TRASH_ITEM.sha256 }));
  }
  if (req.method === "DELETE" && u.pathname === "/trash") {
    res.writeHead(200);
    return res.end(JSON.stringify({ purged: u.searchParams.get("path"),
      trash: ".trash/a.txt.20261209" }));
  }
  res.writeHead(404); res.end(JSON.stringify({ error: "no route" }));
});

// 假中转：只认 JSON-RPC tools/call，一律回 ok。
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task-console-trash-779-"));
const dataFile = path.join(tmp, "ghostbus-data.json");

function writeData() {
  fs.writeFileSync(dataFile, JSON.stringify({ seq: 5,
    agents: [{ name: "chovy", role: "coordinator", joinedAt: NOW, lastSeenAt: NOW },
      { name: "worker-02", role: "worker", joinedAt: NOW, lastSeenAt: NOW },
      { name: "console", role: "console", joinedAt: NOW, lastSeenAt: NOW }],
    tasks: [], messages: [], events: [], files: {} }));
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
async function stopStub() {
  await new Promise((resolve) => stub.close(resolve));
}
async function startStub() {
  await new Promise((resolve) => stub.listen(WS_PORT, "127.0.0.1", resolve));
}

before(async () => {
  await new Promise((resolve) => bus.listen(BUS_PORT, "127.0.0.1", resolve));
  await startStub();
  writeData();
  fs.writeFileSync(path.join(tmp, "usage.json"),
    JSON.stringify({ members: [{ name: "worker-02", week_pct: 10 }], pause_at_pct: 95 }));
  fs.writeFileSync(path.join(tmp, "dispatch-pause.json"), "[]");
  fs.writeFileSync(path.join(tmp, "relay-key.txt"), "fake-relay-key");
  fs.writeFileSync(path.join(tmp, "console-agent-token.txt"), "fake-console-token");
  const writeTokenFile = path.join(tmp, "console-write-token.sha256");
  fs.writeFileSync(writeTokenFile,
    crypto.createHash("sha256").update(WRITE_TOKEN, "utf8").digest("hex") + "\n");
  fs.chmodSync(writeTokenFile, 0o600);
  fs.mkdirSync(path.join(tmp, "ws"));
  const serverFile = path.join(tmp, "server-under-test.mjs");
  fs.copyFileSync(path.resolve(HERE, "..", SERVER_SRC), serverFile);
  // 服务端 import ./server-usage-nudge-writeback.mjs（与 #762 同法放同款桩）。
  fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
    "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n"
    + "export function writeUsageFile() {}\n"
    + "export function isUsageStale() { return false; }\n"
    + "export function parseUsageResetMs() { return null; }\n");
  child = spawn(process.execPath, [serverFile], {
    env: { ...process.env,
      GHOSTBUS_DATA: dataFile,
      FLEET_CONSOLE_PORT: String(PORT),
      FLEET_WS_ROOT: path.join(tmp, "ws"),
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
      RELAY_KEY_FILE: path.join(tmp, "relay-key.txt"),
      CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "console-agent-token.txt"),
      CONSOLE_WRITE_TOKEN_FILE: writeTokenFile,
      CONSOLE_WRITE_AUTH: "on",
      // 本节写尝试共 14 次（负面1+restore1+delete1+非法10+missing1），
      // 现行限速默认 10 次/60 秒（#904）会把后段打成 429 掩盖断言；
      // 经既有 env 按本节实际尝试数注入上限（harness 适配，非改断言）。
      CONSOLE_RATE_LIMIT_MAX: "14",
      FLEET_WS_URL: WS_BASE,
      FLEET_WS_TOKEN: "fake-fleet-ws-token" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  await waitReady();
});

after(() => {
  if (child) child.kill("SIGTERM");
  bus.close();
  stub.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("GET /api/ws/trash 透传到 fleet-ws GET /trash，列表原样回", async () => {
  const before = wsCalls.length;
  const r = await fetch(BASE + "/api/ws/trash");
  assert.equal(r.status, 200, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(), [TRASH_ITEM]);
  assert.deepEqual(wsCalls.slice(before), [{ method: "GET", path: "/trash", query: "" }]);
});

test("POST /api/ws/trash/restore?path= 透传，恢复结果原样回", async () => {
  const before = wsCalls.length;
  // #1722 负面断言：无令牌写请求回 401 且不透传（下方 wsCalls 断言只见带令牌一笔）。
  const rNoToken = await fetch(BASE + "/api/ws/trash/restore?path=a.txt", { method: "POST" });
  assert.equal(rNoToken.status, 401, "无令牌写请求应回 401，实际 " + rNoToken.status);
  const r = await fetch(BASE + "/api/ws/trash/restore?path=a.txt",
    { method: "POST", headers: WRITE_HEADERS });
  assert.equal(r.status, 200, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(),
    { restored: "a.txt", size: 44, sha256: TRASH_ITEM.sha256 });
  assert.deepEqual(wsCalls.slice(before),
    [{ method: "POST", path: "/trash/restore", query: "?path=a.txt" }]);
});

test("DELETE /api/ws/trash?path= 合法 path 回 403 purge disabled 且不透传", async () => {
  // #1733 规格变更（非凑绿）：#1195 F-05 禁用控制台彻底清除为现行规格，
  // 合法 path 回 403 purge disabled 且不透传 fleet-ws；非法 path 仍先回 400
  // （见下一例）。桩的 DELETE /trash 回包保留作陷阱：误透传即被 wsCalls 断言抓住。
  const before = wsCalls.length;
  const r = await fetch(BASE + "/api/ws/trash?path=a.txt",
    { method: "DELETE", headers: WRITE_HEADERS });
  assert.equal(r.status, 403, "status " + r.status + "; log: " + childLog);
  assert.match((await r.json()).error, /purge disabled/);
  assert.deepEqual(wsCalls.slice(before), []);
});

test("非法 path 回 400 且不透传（穿越、绝对路径、空）", async () => {
  const before = wsCalls.length;
  for (const bad of ["../x.txt", "/abs.txt", "", "..", "a/../b.txt"]) {
    const r = await fetch(
      BASE + "/api/ws/trash/restore?path=" + encodeURIComponent(bad),
      { method: "POST", headers: WRITE_HEADERS });
    assert.equal(r.status, 400, `path=${bad} status ` + r.status);
    assert.deepEqual(await r.json(), { error: "bad path" });
    const r2 = await fetch(
      BASE + "/api/ws/trash?path=" + encodeURIComponent(bad),
      { method: "DELETE", headers: WRITE_HEADERS });
    assert.equal(r2.status, 400, `DELETE path=${bad} status ` + r2.status);
    assert.deepEqual(await r2.json(), { error: "bad path" });
  }
  assert.equal(wsCalls.length, before, "非法 path 不应透传到 fleet-ws");
});

test("fleet-ws 不可达回 502", async () => {
  await stopStub();
  try {
    const r = await fetch(BASE + "/api/ws/trash");
    assert.equal(r.status, 502, "status " + r.status + "; log: " + childLog);
    assert.deepEqual(await r.json(), { error: "workspace unavailable" });
  } finally {
    await startStub();
  }
});

test("fleet-ws 的 404 状态码与正文原样回传", async () => {
  const r = await fetch(BASE + "/api/ws/trash/restore?path=missing.txt",
    { method: "POST", headers: WRITE_HEADERS });
  assert.equal(r.status, 404, "status " + r.status + "; log: " + childLog);
  assert.deepEqual(await r.json(), { error: "not found" });
});

test("基线对照：新路由在基线不存在", async () => {
  // 基线 server-v92 回 {"error":"no route"}；新版若也如此，说明改动未生效。
  // 本项只在 TEST_SERVER_SRC=server-v92-relay.mjs 时有意义（其余项应全过）；
  // 新版上跑时本项预期失败——用环境变量区分，见下方。
  if (SERVER_SRC === "server-v92-relay.mjs") {
    const r = await fetch(BASE + "/api/ws/trash");
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { error: "no route" });
  } else {
    const r = await fetch(BASE + "/api/ws/trash");
    assert.equal(r.status, 200);
  }
});
});
});
