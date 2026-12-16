// #1875 merged candidate test_fragments_batch1875.mjs: 40 alphabetical next fragments batch1875, original filenames as section names, assertions verbatim.
// Closure isolation per section, import union, script sections wrapped in single test,
// process.exit adapted to assert.equal(...,0) with [#1875 harness] note. Candidate only, not merged into repo.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs, { existsSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test, { after, before, describe } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// ===== section: test_fleet_ws_host_810.mjs (script) =====
test("test_fleet_ws_host_810.mjs", async () => {
// #810 tests: fleet-ws 8378 binds the tailnet IP by default (HOST), not 0.0.0.0.
// Usage: node test_fleet_ws_host_810.mjs [path-to-fleet-ws.mjs]
// Defaults to ./fleet-ws.mjs next to this file. Exits non-zero on any failure.
// The same file run against the v98 baseline (fleet-ws-base.mjs) must FAIL
// (items 1, 2, 3, 5 fail there) — that is the old-version control.

const target = process.argv[2] || path.join(path.dirname(new URL(import.meta.url).pathname), "fleet-ws.mjs");
const src = fs.readFileSync(target, "utf8");
let pass = 0, fail = 0;
function check(name, ok, extra = "") {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${extra ? " — " + extra : ""}`); }
}

// 1. HOST const: env override first, default is the tailnet IP.
check("1 HOST const defined with env priority and tailnet default",
  /const HOST = process\.env\.FLEET_WS_HOST \|\| "100\.126\.115\.63";/.test(src));
// 2. listen() uses HOST, not a literal address.
check("2 server.listen uses HOST",
  /\.listen\(PORT, HOST,/.test(src));
// 3. No remaining 0.0.0.0 anywhere in the file.
check("3 no 0.0.0.0 remains", !src.includes("0.0.0.0"));
// 4. Exactly one .listen( call.
check("4 exactly one listen call", (src.match(/\.listen\(/g) || []).length === 1);
// 5. PORT const untouched (still env-or-8378).
check("5 PORT const untouched",
  /const PORT = Number\(process\.env\.FLEET_WS_PORT \|\| 8378\);/.test(src));

function startServer(envExtra) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-810-"));
  const env = { ...process.env, FLEET_WS_TOKEN: "test-token-810",
    FLEET_WS_ROOT: root, ...envExtra };
  const child = spawn(process.execPath, [target], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  return { child, getOut: () => out, root };
}
function waitFor(fn, timeoutMs = 5000) {
  const start = Date.now();
  return new Promise((resolve) => {
    const tick = () => { if (fn()) return resolve(true); if (Date.now() - start > timeoutMs) return resolve(false); setTimeout(tick, 100); };
    tick();
  });
}
function tcpConnect(host, port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const timer = setTimeout(() => { s.destroy(); resolve(false); }, timeoutMs);
    s.once("connect", () => { clearTimeout(timer); s.end(); resolve(true); });
    s.once("error", () => { clearTimeout(timer); resolve(false); });
  });
}
function otherLoopback() {
  // 127.0.0.2 is loopback but a different address from 127.0.0.1:
  // a server bound to 127.0.0.1 refuses it, a server bound to 0.0.0.0
  // accepts it. (The VM's non-loopback IP hairpins to loopback here, so
  // it cannot be used as the negative control.)
  return "127.0.0.2";
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 6. Runtime: FLEET_WS_HOST=127.0.0.1 is honoured — reachable on loopback,
//    NOT reachable on another loopback address (proves it did not bind 0.0.0.0).
{
  const PORT_T = 18981;
  const srv = startServer({ FLEET_WS_HOST: "127.0.0.1", FLEET_WS_PORT: String(PORT_T) });
  const up = await waitFor(() => srv.getOut().includes("fleet-ws on"));
  let loopOk = false, otherRefused = false, logOk = false;
  if (up) {
    loopOk = await tcpConnect("127.0.0.1", PORT_T);
    logOk = srv.getOut().includes(`127.0.0.1:${PORT_T}`);
    otherRefused = !(await tcpConnect(otherLoopback(), PORT_T));
  }
  check("6 runtime HOST=127.0.0.1: reachable on loopback, log shows HOST:PORT",
    up && loopOk && logOk, srv.getOut().slice(0, 200));
  check("7 runtime HOST=127.0.0.1: NOT reachable on another loopback address",
    up && otherRefused);
  srv.child.kill("SIGTERM");
  await sleep(300);
  fs.rmSync(srv.root, { recursive: true, force: true });
}

// 8. Runtime: default HOST is the tailnet IP — on a box without that address
//    the server must fail to bind (EADDRNOTAVAIL) instead of silently
//    listening on 0.0.0.0. (On A7A itself it would start and log the tailnet IP.)
{
  const PORT_T = 18982;
  const srv = startServer({ FLEET_WS_PORT: String(PORT_T) }); // no FLEET_WS_HOST
  const exited = await waitFor(() => srv.child.exitCode !== null, 5000);
  const out = srv.getOut();
  const bindFailed = /EADDRNOTAVAIL/.test(out) || /EADDRNOTAVAIL/.test(String(srv.child.exitCode));
  const startedOnAll = out.includes("fleet-ws on") && !out.includes("100.126.115.63");
  // Accept either: bind error (this box has no 100.126.115.63), or a start
  // log naming the tailnet IP (a box that does own it). Reject a start that
  // logs any other host — that would mean the default is not the tailnet IP.
  check("8 runtime default HOST: binds tailnet IP or fails EADDRNOTAVAIL, never 0.0.0.0",
    (exited && bindFailed) || (out.includes("fleet-ws on 100.126.115.63:")),
    `exit=${srv.child.exitCode} out=${out.slice(0, 200)}`);
  if (!startedOnAll) { /* baseline would log "fleet-ws on 18982" (no host) */ }
  try { srv.child.kill("SIGTERM"); } catch {}
  await sleep(300);
  fs.rmSync(srv.root, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed (target: ${target})`);
assert.equal((fail ? 1 : 0), 0, "[#1875 harness] process.exit adapted to assert");

});

// ===== section: test_fleet_ws_ifrange_892.mjs (script) =====
test("test_fleet_ws_ifrange_892.mjs", async () => {
// Task #892: fleet-ws If-Range conditional range tests (black-box).
// Default target: ../fleet-ws.mjs next to this tests/ dir. Override with
// FLEET_WS_892_PATH (or SERVER_UNDER_TEST) to run against the #884
// baseline: ETag/If-Range cases then fail while plain Range still works.

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = process.env.FLEET_WS_892_PATH || process.env.SERVER_UNDER_TEST
  || path.join(HERE, "..", "fleet-ws.mjs");
const TOKEN = "test-token-892";
const CONTENT = "0123456789ABCDEF"; // 16 bytes

let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  if (cond) { passed++; console.log(`ok - ${name}`); }
  else { failed++; console.log(`FAIL - ${name} ${extra}`); }
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-892-"));
const onboard = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-892-onboard-"));
fs.writeFileSync(path.join(root, "data.txt"), CONTENT);
fs.mkdirSync(path.join(root, ".versions"), { recursive: true });
fs.writeFileSync(path.join(root, ".versions", "data.txt.20260101-000000"), CONTENT);
fs.writeFileSync(path.join(onboard, "join.txt"), CONTENT);

const port = await new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
});

const child = spawn(process.execPath, [SERVER], {
  env: {
    ...process.env,
    FLEET_WS_ROOT: root,
    FLEET_WS_ONBOARD_DIR: onboard,
    FLEET_WS_HOST: "127.0.0.1",
    FLEET_WS_PORT: String(port),
    FLEET_WS_TOKEN: TOKEN,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let childErr = "";
child.stderr.on("data", (d) => { childErr += d; });

function req(method, urlPath, { headers = {}, token = TOKEN } = {}) {
  return new Promise((resolve, reject) => {
    const h = { ...headers };
    if (token) h["x-fleet-token"] = token;
    const r = http.request(
      { host: "127.0.0.1", port, method, path: urlPath, headers: h },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({
          status: res.statusCode, headers: res.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        }));
      });
    r.on("error", reject);
    r.end();
  });
}

try {
  for (let i = 0; ; i++) {
    try { await req("GET", "/list"); break; }
    catch { if (i > 50) throw new Error("server did not start: " + childErr);
      await new Promise((r) => setTimeout(r, 100)); }
  }

  let r = await req("GET", "/files/data.txt");
  const etag = r.headers.etag || '"0-0"';
  check("200 carries strong ETag \"<size>-<mtimeMs>\"",
    r.status === 200 && r.body === CONTENT
    && /^"16-\d+"$/.test(r.headers.etag || ""), JSON.stringify(r));

  r = await req("GET", "/files/data.txt", { headers: { Range: "bytes=4-7" } });
  check("206 carries same ETag",
    r.status === 206 && r.body === "4567" && r.headers.etag === etag
    && r.headers["content-range"] === "bytes 4-7/16", JSON.stringify(r));

  r = await req("GET", "/files/data.txt",
    { headers: { Range: "bytes=4-7", "If-Range": etag } });
  check("If-Range match: 206 with correct segment bytes",
    r.status === 206 && r.body === "4567" && r.headers.etag === etag
    && r.headers["content-range"] === "bytes 4-7/16"
    && r.headers["content-length"] === "4", JSON.stringify(r));

  r = await req("GET", "/files/data.txt",
    { headers: { Range: "bytes=4-7", "If-Range": '"999-1"' } });
  check("If-Range mismatch: Range ignored, 200 full body with ETag",
    r.status === 200 && r.body === CONTENT && r.headers.etag === etag
    && !r.headers["content-range"], JSON.stringify(r));

  r = await req("GET", "/files/data.txt", { headers: { Range: "bytes=10-" } });
  check("no If-Range: Range still 206 (unchanged)",
    r.status === 206 && r.body === "ABCDEF", JSON.stringify(r));

  r = await req("GET", "/files/data.txt", { headers: { "If-Range": etag } });
  check("If-Range without Range: 200 full body",
    r.status === 200 && r.body === CONTENT && r.headers.etag === etag,
    JSON.stringify(r));

  r = await req("GET", "/files/data.txt", { headers: {
    Range: "bytes=4-7",
    "If-Range": "Wed, 21 Oct 2015 07:28:00 GMT",
  } });
  check("date-form If-Range treated as mismatch: 200 full body",
    r.status === 200 && r.body === CONTENT && !r.headers["content-range"],
    JSON.stringify(r));

  r = await req("GET", "/files/data.txt",
    { headers: { Range: "bytes=4-7", "If-Range": "W/" + etag } });
  check("weak-form If-Range does not match strong ETag: 200",
    r.status === 200 && r.body === CONTENT, JSON.stringify(r));

  r = await req("GET", "/files/data.txt",
    { headers: { Range: "bytes=99-", "If-Range": etag } });
  check("If-Range match + unsatisfiable Range still 416",
    r.status === 416 && r.headers["content-range"] === "bytes */16",
    JSON.stringify(r));

  r = await req("GET", "/files/data.txt",
    { headers: { Range: "bytes=99-", "If-Range": '"999-1"' } });
  check("If-Range mismatch + unsatisfiable Range: 200, not 416",
    r.status === 200 && r.body === CONTENT, JSON.stringify(r));

  // /version and /onboard/ share serveFileBytes: same ETag/If-Range rules.
  r = await req("GET", "/version?path=data.txt&name=data.txt.20260101-000000");
  const vEtag = r.headers.etag || '"0-0"';
  check("/version 200 carries ETag",
    r.status === 200 && /^"16-\d+"$/.test(r.headers.etag || ""),
    JSON.stringify(r));
  r = await req("GET", "/version?path=data.txt&name=data.txt.20260101-000000",
    { headers: { Range: "bytes=2-5", "If-Range": vEtag } });
  check("/version If-Range match: 206",
    r.status === 206 && r.body === "2345" && r.headers.etag === vEtag,
    JSON.stringify(r));

  r = await req("GET", "/onboard/join.txt", { token: null });
  const oEtag = r.headers.etag || '"0-0"';
  check("/onboard 200 carries ETag",
    r.status === 200 && /^"16-\d+"$/.test(r.headers.etag || ""),
    JSON.stringify(r));
  r = await req("GET", "/onboard/join.txt", { token: null,
    headers: { Range: "bytes=0-3", "If-Range": '"999-1"' } });
  check("/onboard If-Range mismatch: 200 full body",
    r.status === 200 && r.body === CONTENT && r.headers.etag === oEtag,
    JSON.stringify(r));

  // Overwrite (same size, newer mtime): old ETag must no longer match.
  const dataPath = path.join(root, "data.txt");
  const before = fs.statSync(dataPath);
  const NEW = "FEDCBA9876543210"; // also 16 bytes
  fs.writeFileSync(dataPath, NEW);
  const later = new Date(before.mtimeMs + 10000);
  fs.utimesSync(dataPath, later, later);
  r = await req("GET", "/files/data.txt",
    { headers: { Range: "bytes=4-7", "If-Range": etag } });
  check("after overwrite, old ETag If-Range: 200 new full body, new ETag",
    r.status === 200 && r.body === NEW
    && /^"16-\d+"$/.test(r.headers.etag || "") && r.headers.etag !== etag,
    JSON.stringify(r));
} finally {
  child.kill();
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(onboard, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed (server: ${SERVER})`);
assert.equal((failed ? 1 : 0), 0, "[#1875 harness] process.exit adapted to assert");

});

// ===== section: test_fleet_ws_list_etag_846.mjs (script) =====
test("test_fleet_ws_list_etag_846.mjs", async () => {
// Task #846: GET /list ETag conditional request (If-None-Match -> 304).
// Usage: node tests/test_fleet_ws_list_etag_846.mjs [path-to-fleet-ws.mjs]
// Defaults to ../fleet-ws.mjs relative to this file. Pass the baseline
// fleet-ws.mjs to get the baseline comparison (expected: >=4 failures).

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(here, "..", "fleet-ws.mjs");
const TOKEN = "test-token-846";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-846-"));
for (let i = 0; i < 5; i++) {
  fs.writeFileSync(path.join(root, `f${i}.txt`), "x".repeat(i + 1));
}
fs.mkdirSync(path.join(root, "sub"));
fs.writeFileSync(path.join(root, "sub", "inner.txt"), "inner");

const port = await new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once("error", reject);
  s.listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => resolve(p));
  });
});

const child = spawn(process.execPath, [serverPath], {
  env: {
    ...process.env,
    FLEET_WS_ROOT: root,
    FLEET_WS_PORT: String(port),
    FLEET_WS_HOST: "127.0.0.1",
    FLEET_WS_TOKEN: TOKEN,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let childErr = "";
child.stderr.on("data", (d) => { childErr += d; });

async function get(qs, headers = {}) {
  const r = await fetch(`http://127.0.0.1:${port}/list${qs}`, {
    headers: { "x-fleet-token": TOKEN, ...headers },
  });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* keep null */ }
  return { status: r.status, body, text, etag: r.headers.get("etag") };
}
const cond = (qs, etag) => get(qs, { "if-none-match": String(etag) });

let passed = 0, failed = 0;
function check(name, condOk, detail = "") {
  if (condOk) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}${detail ? " :: " + detail : ""}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isEtag = (v) => typeof v === "string" && /^"[^"]+"$/.test(v);

try {
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    try { up = (await get("")).status === 200; } catch { /* not yet */ }
    if (!up) await new Promise((r) => setTimeout(r, 50));
  }
  if (!up) throw new Error(`server did not start: ${childErr}`);

  // No If-None-Match: legacy bodies unchanged, ETag present.
  const full = await get("");
  check("full list 200 carries quoted ETag",
    full.status === 200 && isEtag(full.etag),
    `status=${full.status} etag=${full.etag}`);
  check("no If-None-Match full body unchanged (array of name/type/size)",
    Array.isArray(full.body) && full.body.length === 6 &&
    full.body.every((e) => eq(Object.keys(e), ["name", "type", "size"])),
    `body=${full.text.slice(0, 200)}`);

  const again = await get("");
  check("ETag stable while directory unchanged",
    again.status === 200 && again.etag === full.etag && again.text === full.text,
    `etag=${again.etag} vs ${full.etag}`);

  const hit = await cond("", full.etag);
  check("matching If-None-Match returns 304 with empty body and same ETag",
    hit.status === 304 && hit.text === "" && hit.etag === full.etag,
    `status=${hit.status} text=${JSON.stringify(hit.text)} etag=${hit.etag}`);

  const miss = await cond("", '"no-such-etag"');
  check("non-matching If-None-Match returns 200 with body",
    miss.status === 200 && miss.text === full.text && miss.etag === full.etag,
    `status=${miss.status}`);

  // Paginated form: separate ETag, conditional request works there too.
  const page = await get("?limit=2");
  check("paginated list 200 carries ETag, body shape unchanged",
    page.status === 200 && isEtag(page.etag) && page.body &&
    !Array.isArray(page.body) && page.body.total === 6 &&
    eq(page.body.items, full.body.slice(0, 2)),
    `status=${page.status} etag=${page.etag} body=${page.text.slice(0, 200)}`);
  check("paginated ETag differs from full-form ETag for same directory",
    isEtag(page.etag) && page.etag !== full.etag,
    `page=${page.etag} full=${full.etag}`);
  const pageHit = await cond("?limit=2", page.etag);
  check("paginated matching If-None-Match returns 304 empty body",
    pageHit.status === 304 && pageHit.text === "" && pageHit.etag === page.etag,
    `status=${pageHit.status} text=${JSON.stringify(pageHit.text)}`);
  const pageCross = await cond("?limit=2", full.etag);
  check("full-form ETag does not 304 the paginated form",
    pageCross.status === 200 && pageCross.etag === page.etag,
    `status=${pageCross.status}`);
  const otherPage = await get("?limit=2&offset=2");
  check("different page (offset) has different ETag",
    isEtag(otherPage.etag) && otherPage.etag !== page.etag,
    `other=${otherPage.etag} page=${page.etag}`);

  // Illegal pagination params still 400, even with a matching validator.
  const bad = await cond("?limit=abc", full.etag);
  check("illegal limit still 400 (no 304 shortcut)",
    bad.status === 400 && bad.body && typeof bad.body.error === "string",
    `status=${bad.status} body=${bad.text.slice(0, 200)}`);
  const bad2 = await get("?offset=-1");
  check("illegal offset still 400", bad2.status === 400, `status=${bad2.status}`);

  // Mutations: add / resize / rename / delete each change the ETag and a
  // request carrying the old ETag gets a fresh 200.
  let prevEtag = full.etag;
  const mutations = [
    ["add entry", () => fs.writeFileSync(path.join(root, "added.txt"), "new")],
    ["resize entry", () => fs.writeFileSync(path.join(root, "f0.txt"), "much longer content")],
    ["rename entry", () => fs.renameSync(path.join(root, "added.txt"), path.join(root, "renamed.txt"))],
    ["delete entry", () => fs.unlinkSync(path.join(root, "renamed.txt"))],
  ];
  for (const [name, mutate] of mutations) {
    mutate();
    const r = await cond("", prevEtag);
    check(`${name}: old ETag gets 200 and ETag changed`,
      r.status === 200 && isEtag(r.etag) && r.etag !== prevEtag && r.text !== "",
      `status=${r.status} etag=${r.etag} prev=${prevEtag}`);
    prevEtag = r.etag;
  }
  const finalHit = await cond("", prevEtag);
  check("current ETag 304s again after mutations settle",
    finalHit.status === 304 && finalHit.text === "",
    `status=${finalHit.status}`);
} finally {
  child.kill();
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`RESULT server=${serverPath} passed=${passed} failed=${failed} total=${passed + failed}`);
assert.equal((failed === 0 ? 0 : 1), 0, "[#1875 harness] process.exit adapted to assert");

});

// ===== section: test_fleet_ws_list_pagination_843.mjs (script) =====
test("test_fleet_ws_list_pagination_843.mjs", async () => {
// Task #843: GET /list pagination (limit/offset + total).
// Usage: node tests/test_fleet_ws_list_pagination_843.mjs [path-to-fleet-ws.mjs]
// Defaults to ../fleet-ws.mjs relative to this file. Pass the baseline
// fleet-ws.mjs to get the baseline comparison (expected: >=4 failures).

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(here, "..", "fleet-ws.mjs");
const TOKEN = "test-token-843";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-843-"));
for (let i = 0; i < 5; i++) {
  fs.writeFileSync(path.join(root, `f${i}.txt`), "x".repeat(i + 1));
}
fs.mkdirSync(path.join(root, "sub"));
fs.writeFileSync(path.join(root, "sub", "inner.txt"), "inner");

const port = await new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once("error", reject);
  s.listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => resolve(p));
  });
});

const child = spawn(process.execPath, [serverPath], {
  env: {
    ...process.env,
    FLEET_WS_ROOT: root,
    FLEET_WS_PORT: String(port),
    FLEET_WS_HOST: "127.0.0.1",
    FLEET_WS_TOKEN: TOKEN,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let childErr = "";
child.stderr.on("data", (d) => { childErr += d; });

async function get(qs) {
  const r = await fetch(`http://127.0.0.1:${port}/list${qs}`, {
    headers: { "x-fleet-token": TOKEN },
  });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* keep null */ }
  return { status: r.status, body, text };
}

let passed = 0, failed = 0;
function check(name, cond, detail = "") {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}${detail ? " :: " + detail : ""}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

try {
  // Wait for the server to accept requests.
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    try { up = (await get("")).status === 200; } catch { /* not yet */ }
    if (!up) await new Promise((r) => setTimeout(r, 50));
  }
  if (!up) throw new Error(`server did not start: ${childErr}`);

  const full = await get("");
  check("no params returns full array (legacy shape)",
    full.status === 200 && Array.isArray(full.body) && full.body.length === 6 &&
    full.body.every((e) => "name" in e && "type" in e && "size" in e),
    `status=${full.status} body=${full.text.slice(0, 200)}`);
  const all = Array.isArray(full.body) ? full.body : [];

  const sub = await get("?dir=sub");
  check("no params with dir returns that dir as array",
    sub.status === 200 && Array.isArray(sub.body) && sub.body.length === 1 &&
    sub.body[0].name === "inner.txt",
    `status=${sub.status} body=${sub.text.slice(0, 200)}`);

  const lim = await get("?limit=2");
  check("limit slices in existing order, object shape",
    lim.status === 200 && lim.body && !Array.isArray(lim.body) &&
    eq(lim.body.items, all.slice(0, 2)) && lim.body.limit === 2 && lim.body.offset === 0,
    `status=${lim.status} body=${lim.text.slice(0, 200)}`);

  const combo = await get("?offset=2&limit=2");
  check("offset+limit combination",
    combo.status === 200 && combo.body && eq(combo.body.items, all.slice(2, 4)) &&
    combo.body.limit === 2 && combo.body.offset === 2,
    `status=${combo.status} body=${combo.text.slice(0, 200)}`);

  const tot = await get("?limit=1");
  check("total is full entry count, not page size",
    tot.status === 200 && tot.body && tot.body.total === 6 &&
    Array.isArray(tot.body.items) && tot.body.items.length === 1,
    `status=${tot.status} body=${tot.text.slice(0, 200)}`);

  const beyond = await get("?offset=999&limit=10");
  check("offset beyond total returns empty items with correct total",
    beyond.status === 200 && beyond.body && eq(beyond.body.items, []) &&
    beyond.body.total === 6 && beyond.body.offset === 999,
    `status=${beyond.status} body=${beyond.text.slice(0, 200)}`);

  for (const [name, qs] of [
    ["limit non-integer 400", "?limit=abc"],
    ["limit fractional 400", "?limit=1.5"],
    ["limit negative 400", "?limit=-1"],
    ["limit zero 400", "?limit=0"],
    ["limit over 2000 400", "?limit=2001"],
    ["offset non-integer 400", "?offset=abc"],
    ["offset negative 400", "?offset=-1"],
  ]) {
    const r = await get(qs);
    check(name, r.status === 400 && r.body && typeof r.body.error === "string",
      `status=${r.status} body=${r.text.slice(0, 200)}`);
  }

  const offOnly = await get("?offset=2");
  check("offset only defaults limit to 200, object shape",
    offOnly.status === 200 && offOnly.body && !Array.isArray(offOnly.body) &&
    offOnly.body.limit === 200 && offOnly.body.offset === 2 &&
    offOnly.body.total === 6 && eq(offOnly.body.items, all.slice(2)),
    `status=${offOnly.status} body=${offOnly.text.slice(0, 200)}`);

  const maxLim = await get("?limit=2000");
  check("limit=2000 boundary accepted",
    maxLim.status === 200 && maxLim.body && maxLim.body.total === 6 &&
    eq(maxLim.body.items, all),
    `status=${maxLim.status} body=${maxLim.text.slice(0, 200)}`);
} finally {
  child.kill();
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`RESULT server=${serverPath} passed=${passed} failed=${failed} total=${passed + failed}`);
assert.equal((failed === 0 ? 0 : 1), 0, "[#1875 harness] process.exit adapted to assert");

});

// ===== section: test_fleet_ws_range_884.mjs (script) =====
test("test_fleet_ws_range_884.mjs", async () => {
// Task #884: fleet-ws Range download tests (black-box, spawns the server).
// Default target: ../fleet-ws.mjs next to this tests/ dir. Override with
// FLEET_WS_884_PATH (or SERVER_UNDER_TEST) to run against the baseline:
// the range cases then fail while legacy-behavior cases still pass.

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = process.env.FLEET_WS_884_PATH || process.env.SERVER_UNDER_TEST
  || path.join(HERE, "..", "fleet-ws.mjs");
const TOKEN = "test-token-884";
const CONTENT = "0123456789ABCDEF"; // 16 bytes

let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  if (cond) { passed++; console.log(`ok - ${name}`); }
  else { failed++; console.log(`FAIL - ${name} ${extra}`); }
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-884-"));
const onboard = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-884-onboard-"));
fs.writeFileSync(path.join(root, "data.txt"), CONTENT);
fs.writeFileSync(path.join(root, "empty.txt"), "");
fs.mkdirSync(path.join(root, ".versions"), { recursive: true });
fs.writeFileSync(path.join(root, ".versions", "data.txt.20260101-000000"), CONTENT);
fs.writeFileSync(path.join(onboard, "join.txt"), CONTENT);

const port = await new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
});

const child = spawn(process.execPath, [SERVER], {
  env: {
    ...process.env,
    FLEET_WS_ROOT: root,
    FLEET_WS_ONBOARD_DIR: onboard,
    FLEET_WS_HOST: "127.0.0.1",
    FLEET_WS_PORT: String(port),
    FLEET_WS_TOKEN: TOKEN,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let childErr = "";
child.stderr.on("data", (d) => { childErr += d; });

function req(method, urlPath, { headers = {}, body = null, token = TOKEN } = {}) {
  return new Promise((resolve, reject) => {
    const h = { ...headers };
    if (token) h["x-fleet-token"] = token;
    const r = http.request(
      { host: "127.0.0.1", port, method, path: urlPath, headers: h },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({
          status: res.statusCode, headers: res.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        }));
      });
    r.on("error", reject);
    if (body) r.write(body);
    r.end();
  });
}

try {
  // Wait for the server to accept requests.
  for (let i = 0; ; i++) {
    try { await req("GET", "/list"); break; }
    catch { if (i > 50) throw new Error("server did not start: " + childErr);
      await new Promise((r) => setTimeout(r, 100)); }
  }

  let r = await req("GET", "/files/data.txt", { headers: { Range: "bytes=4-7" } });
  check("middle range 206 + headers + body",
    r.status === 206 && r.body === "4567"
    && r.headers["content-range"] === "bytes 4-7/16"
    && r.headers["accept-ranges"] === "bytes"
    && r.headers["content-length"] === "4"
    && r.headers["content-type"] === "application/octet-stream",
    JSON.stringify(r));

  r = await req("GET", "/files/data.txt", { headers: { Range: "bytes=10-" } });
  check("start- range to EOF",
    r.status === 206 && r.body === "ABCDEF"
    && r.headers["content-range"] === "bytes 10-15/16"
    && r.headers["content-length"] === "6", JSON.stringify(r));

  r = await req("GET", "/files/data.txt", { headers: { Range: "bytes=-4" } });
  check("-N suffix range",
    r.status === 206 && r.body === "CDEF"
    && r.headers["content-range"] === "bytes 12-15/16", JSON.stringify(r));

  r = await req("GET", "/files/data.txt", { headers: { Range: "bytes=-100" } });
  check("-N larger than file returns whole file as 206",
    r.status === 206 && r.body === CONTENT
    && r.headers["content-range"] === "bytes 0-15/16", JSON.stringify(r));

  r = await req("GET", "/files/data.txt", { headers: { Range: "bytes=14-999" } });
  check("end past EOF clamped",
    r.status === 206 && r.body === "EF"
    && r.headers["content-range"] === "bytes 14-15/16"
    && r.headers["content-length"] === "2", JSON.stringify(r));

  r = await req("GET", "/files/data.txt", { headers: { Range: "bytes=16-" } });
  check("start at EOF is 416 with bytes */total",
    r.status === 416 && r.headers["content-range"] === "bytes */16",
    JSON.stringify(r));

  r = await req("GET", "/files/empty.txt", { headers: { Range: "bytes=0-" } });
  check("any valid range on empty file is 416 bytes */0",
    r.status === 416 && r.headers["content-range"] === "bytes */0",
    JSON.stringify(r));

  for (const bad of ["bytes=abc", "items=0-3", "bytes=-0", "bytes=9-4", "bytes=-"]) {
    r = await req("GET", "/files/data.txt", { headers: { Range: bad } });
    check(`invalid Range ignored, full 200 (${bad})`,
      r.status === 200 && r.body === CONTENT
      && !r.headers["content-range"], JSON.stringify(r));
  }

  r = await req("GET", "/files/data.txt", { headers: { Range: "bytes=0-3,8-11" } });
  check("multi-range ignored, full 200",
    r.status === 200 && r.body === CONTENT && !r.headers["content-range"],
    JSON.stringify(r));

  r = await req("GET", "/files/data.txt");
  check("no Range: legacy full 200, no range headers",
    r.status === 200 && r.body === CONTENT
    && r.headers["content-type"] === "application/octet-stream"
    && !r.headers["content-range"] && !r.headers["accept-ranges"]
    && !r.headers["content-length"], JSON.stringify(r));

  r = await req("GET", "/files/data.txt",
    { headers: { Range: "bytes=0-3" }, token: null });
  check("range request without token still 403",
    r.status === 403 && r.body !== "0123", JSON.stringify(r));

  r = await req("GET", "/files/%2e%2e%2fsecret.txt",
    { headers: { Range: "bytes=0-3" } });
  check("path traversal with Range still 400", r.status === 400, JSON.stringify(r));

  r = await req("PUT", "/files/.versions/data.txt.20260101-000000",
    { headers: { Range: "bytes=0-3" }, body: "x" });
  check("PUT into .versions still 400 (write-protected)",
    r.status === 400, JSON.stringify(r));

  r = await req("GET", "/files/nope.txt", { headers: { Range: "bytes=0-3" } });
  check("missing file with Range still 404", r.status === 404, JSON.stringify(r));

  r = await req("GET",
    "/version?path=data.txt&name=data.txt.20260101-000000",
    { headers: { Range: "bytes=2-5" } });
  check("/version range 206",
    r.status === 206 && r.body === "2345"
    && r.headers["content-range"] === "bytes 2-5/16", JSON.stringify(r));

  r = await req("GET", "/onboard/join.txt",
    { headers: { Range: "bytes=0-3" }, token: null });
  check("/onboard range 206, text/plain kept",
    r.status === 206 && r.body === "0123"
    && r.headers["content-type"] === "text/plain; charset=utf-8"
    && r.headers["content-range"] === "bytes 0-3/16", JSON.stringify(r));
} finally {
  child.kill();
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(onboard, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed (server: ${SERVER})`);
assert.equal((failed ? 1 : 0), 0, "[#1875 harness] process.exit adapted to assert");

});

// ===== section: test_fleet_ws_scan.mjs (framework) =====
const __missing1875_test_fleet_ws_scan_mjs = ["../fleet-ws-v82-scan.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1875 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1875_test_fleet_ws_scan_mjs ? describe.skip : describe)("test_fleet_ws_scan.mjs [#1875 retired: historical fixture missing]", async () => {
// test_fleet_ws_scan.mjs — fleet-ws PUT /files/ 密钥扫描（任务 #716，返工 #714）。
// 隔离实例：每个测试起一个真 fleet-ws-v82-scan.mjs 进程（临时 FLEET_WS_ROOT
// 与随机端口、假令牌），走 HTTP PUT/GET 验证，不碰现网、不联网。
// 文中密钥全是公开示例/假值（AKIAIOSFODNN7EXAMPLE 为 AWS 文档示例）。
// 运行：node --test tests/test_fleet_ws_scan.mjs
// （与 fleet-ws-v82-scan.mjs 保持同一相对布局：测试在 tests/ 下，
//  被测文件在上一级。fleet-ws 一半 #716 不动：本文件与 #714 交付的
//  fleet-ws-v82-scan.mjs 逐字节一致（12347 字节，sha256 5519c96e…），
//  随任务目录一并交付，只为让本测试能独立跑；现网已部署上线。）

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

});

// ===== section: test_fleet_ws_versions_trash_admin_849.mjs (script) =====
test("test_fleet_ws_versions_trash_admin_849.mjs", async () => {
// Task #849: .versions write protection + admin token for trash purge.
// Usage: node tests/test_fleet_ws_versions_trash_admin_849.mjs [path-to-fleet-ws.mjs]
// Defaults to ../fleet-ws.mjs relative to this file. Pass the baseline
// fleet-ws.mjs to get the baseline comparison (expected: >=3 failures).

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(here, "..", "fleet-ws.mjs");
const TOKEN = "test-token-849";
const ADMIN = "test-admin-849";

let passed = 0, failed = 0;
function check(name, condOk, detail = "") {
  if (condOk) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}${detail ? " :: " + detail : ""}`); }
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

async function startServer(root, adminToken) {
  const port = await freePort();
  const env = {
    ...process.env,
    FLEET_WS_ROOT: root,
    FLEET_WS_PORT: String(port),
    FLEET_WS_HOST: "127.0.0.1",
    FLEET_WS_TOKEN: TOKEN,
  };
  if (adminToken === null) delete env.FLEET_WS_ADMIN_TOKEN;
  else env.FLEET_WS_ADMIN_TOKEN = adminToken;
  const child = spawn(process.execPath, [serverPath], {
    env, stdio: ["ignore", "pipe", "pipe"],
  });
  let childErr = "";
  child.stderr.on("data", (d) => { childErr += d; });

  // Raw http.request so ".." and %-encoded path spellings reach the
  // server verbatim (fetch/URL would normalize them away client-side).
  function req(method, rawPath, { body = null, headers = {} } = {}) {
    return new Promise((resolve, reject) => {
      const r = http.request({
        host: "127.0.0.1", port, method, path: rawPath,
        headers: { "x-fleet-token": TOKEN, ...headers },
      }, (resp) => {
        const chunks = [];
        resp.on("data", (c) => chunks.push(c));
        resp.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json = null;
          try { json = JSON.parse(text); } catch { /* keep null */ }
          resolve({ status: resp.statusCode, text, json });
        });
      });
      r.on("error", reject);
      if (body !== null) r.write(body);
      r.end();
    });
  }

  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    try { up = (await req("GET", "/list")).status === 200; } catch { /* not yet */ }
    if (!up) await new Promise((r) => setTimeout(r, 50));
  }
  if (!up) throw new Error(`server did not start: ${childErr}`);
  return { child, req };
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-849-"));
let server = null;
try {
  // ---- instance A: FLEET_WS_ADMIN_TOKEN set ----
  server = await startServer(root, ADMIN);
  const req = server.req;
  const admin = { "x-fleet-admin-token": ADMIN };

  // Normal write/read/overwrite + automatic snapshot unaffected.
  let r = await req("PUT", "/files/a.txt", { body: "v1" });
  check("normal PUT 200", r.status === 200, `status=${r.status}`);
  r = await req("PUT", "/files/a.txt", { body: "v2-longer" });
  check("normal overwrite PUT 200", r.status === 200, `status=${r.status}`);
  r = await req("GET", "/files/a.txt");
  check("normal GET returns new content", r.status === 200 && r.text === "v2-longer",
    `status=${r.status} text=${JSON.stringify(r.text)}`);
  const versionsDir = path.join(root, ".versions");
  const snaps = fs.existsSync(versionsDir) ? fs.readdirSync(versionsDir) : [];
  check("overwrite auto-snapshot created in .versions/",
    snaps.length === 1 && fs.readFileSync(path.join(versionsDir, snaps[0]), "utf8") === "v1",
    `snaps=${JSON.stringify(snaps)}`);
  r = await req("GET", "/versions?path=a.txt");
  check("GET /versions still lists snapshot",
    r.status === 200 && Array.isArray(r.json) && r.json.length === 1,
    `status=${r.status} body=${r.text.slice(0, 120)}`);
  if (snaps.length === 1) {
    r = await req("GET", `/files/.versions/${snaps[0]}`);
    check("read of .versions file unaffected (GET 200)",
      r.status === 200 && r.text === "v1", `status=${r.status}`);
  }

  // .versions write protection: direct, nested, itself, encoded, "..".
  r = await req("PUT", "/files/.versions/x.txt", { body: "evil" });
  check("PUT .versions/x rejected 400 and not written",
    r.status === 400 && !fs.existsSync(path.join(versionsDir, "x.txt")),
    `status=${r.status}`);
  r = await req("PUT", "/files/sub/.versions/y.txt", { body: "evil" });
  check("PUT sub/.versions/y rejected 400 and not written",
    r.status === 400 && !fs.existsSync(path.join(root, "sub", ".versions", "y.txt")),
    `status=${r.status}`);
  r = await req("PUT", "/files/%2eversions/z.txt", { body: "evil" });
  check("PUT %2eversions/z (URL-encoded) rejected 400",
    r.status === 400 && !fs.existsSync(path.join(versionsDir, "z.txt")),
    `status=${r.status}`);
  r = await req("PUT", "/files/sub/%2e%2e/.versions/w.txt", { body: "evil" });
  check("PUT sub/%2e%2e/.versions/w (.. bypass) rejected 400",
    r.status === 400 && !fs.existsSync(path.join(versionsDir, "w.txt")),
    `status=${r.status}`);
  r = await req("PUT", "/files/.versions%5cback.txt", { body: "evil" });
  check("PUT .versions%5cback (backslash) rejected 400",
    r.status === 400, `status=${r.status}`);
  if (snaps.length === 1) {
    r = await req("DELETE", `/files/.versions/${snaps[0]}`);
    check("DELETE .versions/<snapshot> rejected 400 and snapshot kept",
      r.status === 400 && fs.existsSync(path.join(versionsDir, snaps[0])),
      `status=${r.status}`);
  }
  r = await req("DELETE", "/files/.versions");
  check("DELETE .versions itself rejected 400", r.status === 400, `status=${r.status}`);
  r = await req("PUT", "/files/.trash/x.txt", { body: "evil" });
  check("PUT .trash/x still rejected 400 (regression)", r.status === 400,
    `status=${r.status}`);

  // Trash list/restore with member token only: unaffected.
  await req("PUT", "/files/b.txt", { body: "bee" });
  r = await req("DELETE", "/files/b.txt");
  check("normal DELETE moves to trash", r.status === 200 && r.json && r.json.trashed === "b.txt",
    `status=${r.status} body=${r.text.slice(0, 120)}`);
  r = await req("GET", "/trash");
  check("GET /trash with member token lists entry",
    r.status === 200 && Array.isArray(r.json) && r.json.some((e) => e.path === "b.txt"),
    `status=${r.status}`);
  r = await req("POST", "/trash/restore?path=b.txt");
  check("POST /trash/restore with member token still works",
    r.status === 200 && fs.readFileSync(path.join(root, "b.txt"), "utf8") === "bee",
    `status=${r.status}`);

  // Permanent purge DELETE /trash requires admin token.
  await req("PUT", "/files/c.txt", { body: "cee" });
  await req("DELETE", "/files/c.txt");
  r = await req("DELETE", "/trash?path=c.txt");
  check("DELETE /trash without admin token 403",
    r.status === 403, `status=${r.status}`);
  r = await req("DELETE", "/trash?path=c.txt",
    { headers: { "x-fleet-admin-token": "wrong-admin" } });
  check("DELETE /trash with wrong admin token 403", r.status === 403,
    `status=${r.status}`);
  r = await req("DELETE", "/trash?path=c.txt",
    { headers: { "x-fleet-admin-token": TOKEN } });
  check("DELETE /trash with member token as admin header 403", r.status === 403,
    `status=${r.status}`);
  r = await req("GET", "/trash");
  check("trash entry kept after refused purges",
    Array.isArray(r.json) && r.json.some((e) => e.path === "c.txt"),
    `body=${r.text.slice(0, 160)}`);
  r = await req("DELETE", "/trash?path=c.txt", { headers: admin });
  check("DELETE /trash with correct admin token purges",
    r.status === 200 && r.json && r.json.purged === "c.txt",
    `status=${r.status} body=${r.text.slice(0, 120)}`);

  // Cleanup (permanent removal of old entries) requires admin token.
  await req("PUT", "/files/d.txt", { body: "dee" });
  await req("DELETE", "/files/d.txt");
  const indexFile = path.join(root, ".trash", "index.json");
  const index = JSON.parse(fs.readFileSync(indexFile, "utf8"));
  for (const e of index) {
    if (e.path === "d.txt") e.deletedAt = new Date(Date.now() - 8 * 864e5).toISOString();
  }
  fs.writeFileSync(indexFile, JSON.stringify(index, null, 2));
  r = await req("POST", "/trash/cleanup");
  check("POST /trash/cleanup without admin token 403", r.status === 403,
    `status=${r.status}`);
  r = await req("GET", "/trash");
  check("old trash entry kept after refused cleanup",
    Array.isArray(r.json) && r.json.some((e) => e.path === "d.txt"),
    `body=${r.text.slice(0, 160)}`);
  r = await req("POST", "/trash/cleanup", { headers: admin });
  check("POST /trash/cleanup with correct admin token removes old entry",
    r.status === 200 && r.json && Array.isArray(r.json.removed) &&
    r.json.removed.some((e) => e.path === "d.txt"),
    `status=${r.status} body=${r.text.slice(0, 160)}`);

  server.child.kill();
  server = null;

  // ---- instance B: FLEET_WS_ADMIN_TOKEN unset -> purge always 403 ----
  server = await startServer(root, null);
  const req2 = server.req;
  await req2("PUT", "/files/e.txt", { body: "ee" });
  await req2("DELETE", "/files/e.txt");
  r = await req2("DELETE", "/trash?path=e.txt", { headers: admin });
  check("admin env unset: DELETE /trash 403 even with admin header",
    r.status === 403, `status=${r.status}`);
  r = await req2("POST", "/trash/cleanup", { headers: admin });
  check("admin env unset: POST /trash/cleanup 403 even with admin header",
    r.status === 403, `status=${r.status}`);
  r = await req2("POST", "/trash/restore?path=e.txt");
  check("admin env unset: restore with member token still works",
    r.status === 200 && fs.readFileSync(path.join(root, "e.txt"), "utf8") === "ee",
    `status=${r.status}`);
  // Last: on the unpatched baseline this PUT hits a directory and can
  // crash the server, so it runs after every other check.
  r = await req2("PUT", "/files/.versions", { body: "evil" })
    .catch(() => ({ status: 0, text: "", json: null }));
  check("PUT .versions itself rejected 400", r.status === 400, `status=${r.status}`);
} finally {
  if (server) server.child.kill();
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
assert.equal((failed === 0 ? 0 : 1), 0, "[#1875 harness] process.exit adapted to assert");

});

// ===== section: test_ghostbus_approve_guard_927.mjs (script) =====
const __missing1875_test_ghostbus_approve_guard_927_mjs = ["../ghostbus-core-938.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1875 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1875_test_ghostbus_approve_guard_927_mjs ? test.skip : test)("test_ghostbus_approve_guard_927.mjs [#1875 retired: historical fixture missing]", async () => {
// Task #927: coordinator-only approval gate in GhostBus._approveTask.
//
// Run against the patched core (default ../ghostbus-core-938.mjs,
// falling back to ../core.mjs when absent; #949):
//   node tests/test_ghostbus_approve_guard_927.mjs
// Run against a baseline core copy to see the pre-fix failures:
//   CORE_PATH=/path/to/core-baseline.mjs node tests/test_ghostbus_approve_guard_927.mjs
//
// Each case builds a fresh GhostBus on a temporary FileStore file with
// requireTokens on. No live bus, no live tokens.

const here = path.dirname(fileURLToPath(import.meta.url));
const core938Path = path.join(here, '..', 'ghostbus-core-938.mjs');
const siblingCorePath = path.join(here, '..', 'core.mjs');
const corePath = process.env.CORE_PATH
  ? path.resolve(process.env.CORE_PATH)
  : (fs.existsSync(core938Path) ? core938Path : siblingCorePath);
const { GhostBus, FileStore } = await import(pathToFileURL(corePath).href);

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${e && e.message}`); }
}

async function freshBus() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-approve-927-'));
  const bus = new GhostBus(new FileStore(path.join(dir, 'store.json')), {}, { requireTokens: true });
  await bus.init();
  const coord = await bus.registerAgent({ name: 'boss', role: 'coordinator' });
  const worker = await bus.registerAgent({ name: 'worker-a', role: 'worker' });
  const other = await bus.registerAgent({ name: 'worker-b', role: 'worker' });
  return { bus, dir, tok: { boss: coord.token, 'worker-a': worker.token, 'worker-b': other.token } };
}

async function expectCode(promise, code) {
  try { await promise; } catch (e) {
    assert.equal(e.code, code, `expected code ${code}, got ${e.code} (${e.message})`);
    return e;
  }
  assert.fail(`expected rejection with code ${code}, but call succeeded`);
}

async function getTask(bus, id) {
  const tasks = await bus.listTasks({});
  return tasks.find((t) => t.id === id);
}

// 1. Member self-approving own needs-approval task (assigned to self): FORBIDDEN, unchanged.
await test('member self-approve own needs-approval task is FORBIDDEN, status unchanged', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'self', assignee: 'worker-a', needsApproval: true, token: tok['worker-a'] });
  const e = await expectCode(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
  assert.match(e.message, /only the coordinator can approve tasks/);
  assert.match(e.message, /worker/);
  const after = await getTask(bus, t.id);
  assert.equal(after.status, 'needs-approval');
  assert.equal(after.approvedBy, null);
});

// 2. Member approving another member's needs-approval task: FORBIDDEN, unchanged.
await test('member approving another member task is FORBIDDEN, status unchanged', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-b', title: 'theirs', assignee: 'worker-b', needsApproval: true, token: tok['worker-b'] });
  await expectCode(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
  const after = await getTask(bus, t.id);
  assert.equal(after.status, 'needs-approval');
  assert.equal(after.approvedBy, null);
});

// 3. Coordinator approving needs-approval task: normal release, shape unchanged.
await test('coordinator approve releases task (queued, approvedBy, history, event)', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'please', needsApproval: true, token: tok['worker-a'] });
  const r = await bus.approveTask(t.id, { by: 'boss', token: tok.boss });
  assert.equal(r.id, t.id);
  assert.equal(r.status, 'queued');
  assert.equal(r.approvedBy, 'boss');
  assert.ok(r.history.some((h) => h.action === 'approved' && h.by === 'boss'));
  assert.ok(bus.state.events.some((ev) => ev.type === 'task.approve' && ev.actor === 'boss'));
});

// 4. Coordinator approving a non-needs-approval task: still CONFLICT.
await test('coordinator approving queued task is CONFLICT', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'plain', token: tok['worker-a'] });
  assert.equal(t.status, 'queued');
  await expectCode(bus.approveTask(t.id, { by: 'boss', token: tok.boss }), 'CONFLICT');
});

// 5. Member approving a non-needs-approval task: FORBIDDEN (role gate runs
//    before the status check, so members never see CONFLICT here).
await test('member approving queued task is FORBIDDEN (gate before status check)', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'plain', token: tok['worker-a'] });
  await expectCode(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
  assert.equal((await getTask(bus, t.id)).status, 'queued');
});

// 6. Rejected approval writes no history 'approved' record and no event.
await test('rejected member approval leaves no approved history and no task.approve event', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'self', needsApproval: true, token: tok['worker-a'] });
  const histBefore = (await getTask(bus, t.id)).history.length;
  await expectCode(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
  const after = await getTask(bus, t.id);
  assert.equal(after.history.length, histBefore);
  assert.ok(!after.history.some((h) => h.action === 'approved'));
  assert.ok(!bus.state.events.some((ev) => ev.type === 'task.approve'));
});

// 7. Unregistered caller: original UNKNOWN_AGENT rejection, not masked by role gate.
await test('unregistered caller is UNKNOWN_AGENT', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'x', needsApproval: true, token: tok['worker-a'] });
  await expectCode(bus.approveTask(t.id, { by: 'ghost', token: 'whatever' }), 'UNKNOWN_AGENT');
});

// 8. Wrong token (member and coordinator names alike): AGENT_AUTH, not FORBIDDEN.
await test('wrong token is AGENT_AUTH for member and coordinator names', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'x', needsApproval: true, token: tok['worker-a'] });
  await expectCode(bus.approveTask(t.id, { by: 'worker-a', token: 'wrong-token' }), 'AGENT_AUTH');
  await expectCode(bus.approveTask(t.id, { by: 'boss', token: 'wrong-token' }), 'AGENT_AUTH');
  assert.equal((await getTask(bus, t.id)).status, 'needs-approval');
});

console.log(`\n${passed} passed, ${failed} failed (core: ${corePath})`);
assert.equal((failed ? 1 : 0), 0, "[#1875 harness] process.exit adapted to assert");

});

// ===== section: test_ghostbus_cancel_guard_938.mjs (framework) =====
const __missing1875_test_ghostbus_cancel_guard_938_mjs = ["../ghostbus-core-938.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1875 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1875_test_ghostbus_cancel_guard_938_mjs ? describe.skip : describe)("test_ghostbus_cancel_guard_938.mjs [#1875 retired: historical fixture missing]", async () => {
// tests/test_ghostbus_cancel_guard_938.mjs — 任务 #938 取消归属门。
// 运行：node --test tests/test_ghostbus_cancel_guard_938.mjs
// 基线对照：TEST_CORE_SRC=<core-2249.mjs> 同命令（基线无门，应多项失败）
// 桩法仿 #927 批准门：MemoryStore + 注册 chovy(coordinator)/worker-01/
// worker-02/console，不连现网、不碰真实数据。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORE_SRC = process.env.TEST_CORE_SRC || path.join(HERE, "..", "ghostbus-core-938.mjs");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task938-"));
fs.copyFileSync(path.resolve(CORE_SRC), path.join(tmp, "core-under-test.mjs"));
const { GhostBus, MemoryStore } = await import(
  pathToFileURL(path.join(tmp, "core-under-test.mjs")).href);

async function freshBus() {
  const bus = new GhostBus(new MemoryStore(), { name: "test-938" });
  await bus.registerAgent({ name: "chovy", role: "coordinator" });
  await bus.registerAgent({ name: "worker-01", role: "member" });
  await bus.registerAgent({ name: "worker-02", role: "member" });
  await bus.registerAgent({ name: "console", role: "system" });
  return bus;
}
async function snapshot(bus, id) {
  const t = (await bus.listTasks({})).find((x) => x.id === id)
    || bus.state.tasks.find((x) => x.id === id);
  return { status: t.status, history: t.history.length,
           events: bus.state.events.length,
           seq: bus.state.events.at(-1)?.seq ?? 0 };
}
const codeOf = async (p) => { try { await p; return null; } catch (e) { return e.code || e.message; } };

test("成员取消他人创建的 queued 任务被拒 FORBIDDEN 且状态/history/事件不变", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "w1 的任务", assignee: "worker-01" });
  const before = await snapshot(bus, t.id);
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
  assert.deepEqual(await snapshot(bus, t.id), before);
});

test("成员取消他人 claimed 任务被拒", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "chovy", title: "派给 w1", assignee: "worker-01" });
  await bus.claimTask(t.id, { by: "worker-01" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
  assert.equal((await snapshot(bus, t.id)).status, "claimed");
});

test("被派成员（assignee）但非创建者取消被拒", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "chovy", title: "派给 w2", assignee: "worker-02" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
});

test("创建者取消自己 queued 成功", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "自建", assignee: "worker-02" });
  const r = await bus.cancelTask(t.id, { by: "worker-01" });
  assert.equal(r.status, "cancelled");
  assert.ok(r.history.some((h) => h.action === "cancelled"));
});

test("总管取消成员创建的任务成功", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "成员建", assignee: "worker-01" });
  assert.equal((await bus.cancelTask(t.id, { by: "chovy" })).status, "cancelled");
});

test("console 系统身份取消成功（自动改派/控制台按钮例外）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "chovy", title: "改派取消", assignee: "worker-01" });
  await bus.claimTask(t.id, { by: "worker-01" });
  assert.equal((await bus.cancelTask(t.id, { by: "console" })).status, "cancelled");
});

test("创建者取消已 done 回 CONFLICT", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "做完", assignee: "worker-01" });
  await bus.claimTask(t.id, { by: "worker-01" });
  await bus.completeTask(t.id, { by: "worker-01", result: "done" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-01" })), "CONFLICT");
});

test("非授权者取消已 done 先得 FORBIDDEN（门在状态检查之前）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "做完2", assignee: "worker-01" });
  await bus.claimTask(t.id, { by: "worker-01" });
  await bus.completeTask(t.id, { by: "worker-01", result: "done" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
});

test("总管取消已 cancelled 回 CONFLICT（门后原逻辑不变）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "取消两次", assignee: "worker-01" });
  await bus.cancelTask(t.id, { by: "chovy" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "chovy" })), "CONFLICT");
});

});

// ===== section: test_ghostbus_core.mjs (framework) =====
const __missing1875_test_ghostbus_core_mjs = ["../core-live-20261204.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1875 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1875_test_ghostbus_core_mjs ? describe.skip : describe)("test_ghostbus_core.mjs [#1875 retired: historical fixture missing]", async () => {
/**
 * tests/test_ghostbus_core.mjs — GhostBus 中转核心单体测试（任务 #483）
 *
 * 跑法（在中转共享区根目录，先把基线解开）：
 *   base64 -d core-live-20261204.mjs.b64 > core-live-20261204.mjs
 *   node --test tests/test_ghostbus_core.mjs        # 全部通过，exit 0
 *
 * 基线来源：中转共享区 core-live-20261204.mjs.b64，A7A 现网 core.mjs 原样
 * （70904 字节，sha256 bb844ffb102c02b7e2035fd5bfaa1ba6b15f85e85a34f0a18464995391bff25a，
 * node --check 已过）。测试只读基线文件，绝不改现网、不改基线文件。
 *
 * 隔离方式：每项测试在自己的临时目录里用 FileStore 起一个全新实例
 * （createBus + FileStore），不联网，不动现网与仓库其他文件。
 *
 * 变异验证：用环境变量 GHOSTBUS_CORE_UNDER_TEST 指向另一份 core 实现
 * （如故意改坏的基线）再跑同一套测试，至少 1 项应失败，证明测试能
 * 检出缺陷。例如去掉 _heartbeat 里的 await this._save()（心跳不落盘版）：
 *   GHOSTBUS_CORE_UNDER_TEST=/tmp/core-mutant.mjs node --test tests/test_ghostbus_core.mjs
 *   # “心跳后 lastSeen 落盘”一项失败，其余通过
 *
 * 注意（与任务原文 ⑤ 的出入，已如实记录）：
 * 现网 core v0.7.0 里 cancelTask 把任务置为 cancelled 终态，没有任何
 * 路径能让 cancelled 任务回到 queued 再被领取——回排队的是租约过期
 * （⑥，见“租约过期后任务回排队”一项）。本套测试按实际行为断言：
 * 取消后任务不可再领；需要重新派活时应新建任务（舰队实际做法，见
 * #149 取消后改派 #152）。如需“取消即回排队”，请另派任务改核心。
 */

const CORE_PATH = process.env.GHOSTBUS_CORE_UNDER_TEST
  || path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'core-live-20261204.mjs');
const core = await import(pathToFileURL(CORE_PATH).href);
const { createBus, FileStore } = core;

const LEASE_MS = Number(process.env.GHOSTBUS_CLAIM_LEASE_MS || 2 * 60 * 60 * 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 全新隔离实例：临时目录 + FileStore，返回 bus 与数据文件路径。 */
async function newBus() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghostbus-core-test-'));
  const storeFile = path.join(dir, 'state.json');
  const bus = await createBus(new FileStore(storeFile), { id: 'test', name: 'GhostBus Core Test' });
  await bus.registerAgent({ name: 'chovy', role: 'coordinator' });
  await bus.registerAgent({ name: 'worker-01', role: 'worker' });
  await bus.registerAgent({ name: 'worker-02', role: 'worker' });
  return { bus, storeFile, dir };
}

/** 不经过 bus 内存，直接读回落盘的数据文件（心跳回归项的关键）。 */
function readStoreOnDisk(storeFile) {
  return JSON.parse(fs.readFileSync(storeFile, 'utf8'));
}

async function makeTask(bus, { assignee = 'worker-01', title = '单体测试任务' } = {}) {
  return bus.createTask({ from: 'chovy', title, assignee });
}

test('① 领取后租约 2 小时（claimExpiresAt 与领取时刻差 2 小时）', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  const claimed = await bus.claimTask(task.id, { by: 'worker-01' });
  assert.equal(claimed.status, 'claimed');
  assert.equal(claimed.claimedBy, 'worker-01');
  assert.ok(claimed.claimExpiresAt, '领取后应有 claimExpiresAt');
  const lease = Date.parse(claimed.claimExpiresAt) - Date.parse(claimed.updatedAt);
  assert.ok(Math.abs(lease - LEASE_MS) < 5000, `租约应为 ${LEASE_MS}ms，实测 ${lease}ms`);
});

test('② 同一任务被第二人领取时拒绝', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  await assert.rejects(
    bus.claimTask(task.id, { by: 'worker-02' }),
    (e) => e.code === 'ALREADY_CLAIMED' && /already claimed by worker-01/.test(e.message),
  );
  const [still] = await bus.listTasks({ status: 'claimed' });
  assert.equal(still.id, task.id);
  assert.equal(still.claimedBy, 'worker-01');
});

test('③ 心跳后 lastSeen 落盘（读回数据文件确认，不只是内存值）', async () => {
  const { bus, storeFile } = await newBus();
  const before = readStoreOnDisk(storeFile).agents.find((a) => a.name === 'worker-01');
  assert.ok(before.lastSeenAt, '注册后落盘应有 lastSeenAt');
  await sleep(1200); // 让时间戳必然前进，避免同毫秒误判
  await bus.heartbeat({ name: 'worker-01' });
  // 关键：不经过 bus 内存，直接读回落盘文件 —— 2026-11-30 真实缺陷
  // （_heartbeat 只改内存不落盘）的回归项，内存值正常也会失败。
  const after = readStoreOnDisk(storeFile).agents.find((a) => a.name === 'worker-01');
  assert.ok(
    Date.parse(after.lastSeenAt) > Date.parse(before.lastSeenAt),
    `落盘 lastSeenAt 应前进：${before.lastSeenAt} -> ${after.lastSeenAt}`,
  );
});

test('④ 完成只能由领取者标（他人完成拒绝）', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  await assert.rejects(
    bus.completeTask(task.id, { by: 'worker-02', result: '冒领' }),
    (e) => e.code === 'CONFLICT' && /claimed by worker-01/.test(e.message),
  );
  const [still] = await bus.listTasks({ status: 'claimed' });
  assert.equal(still.id, task.id);
  assert.equal(still.status, 'claimed');
});

test('⑤ 取消后任务进终态、不可再领（见文件头：与任务原文 ⑤ 的出入说明）', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  const cancelled = await bus.cancelTask(task.id, { by: 'chovy' });
  assert.equal(cancelled.status, 'cancelled');
  // 已取消的任务不在待领队列里，也不能再被领取
  const queued = await bus.listTasks({ status: 'queued' });
  assert.ok(!queued.some((t) => t.id === task.id), '已取消任务不应在 queued 队列里');
  await assert.rejects(
    bus.claimTask(task.id, { by: 'worker-01' }),
    (e) => e.code === 'CONFLICT' && /cannot be claimed/.test(e.message),
  );
  // 同名工作重新派活：新建任务可正常领取（舰队实际做法）
  const redo = await makeTask(bus, { title: '单体测试任务（改派）' });
  const reclaimed = await bus.claimTask(redo.id, { by: 'worker-01' });
  assert.equal(reclaimed.status, 'claimed');
});

test('⑥ 租约过期后任务回排队（落盘亦确认）', async () => {
  const { bus, storeFile } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  // 不等 2 小时：直接把落盘的 claimExpiresAt 改到过去，驱动过期检查
  const state = readStoreOnDisk(storeFile);
  state.tasks.find((t) => t.id === task.id).claimExpiresAt =
    new Date(Date.now() - 60 * 60 * 1000).toISOString();
  fs.writeFileSync(storeFile, JSON.stringify(state));
  const queued = await bus.listTasks({ status: 'queued' });
  const back = queued.find((t) => t.id === task.id);
  assert.ok(back, '过期任务应回排队');
  assert.equal(back.claimedBy, null);
  assert.equal(back.claimExpiresAt, null);
  // 回排队已落盘：重读数据文件确认
  const onDisk = readStoreOnDisk(storeFile).tasks.find((t) => t.id === task.id);
  assert.equal(onDisk.status, 'queued');
  // 回排队后可再被领取（仍限原指派人 worker-01 领取）
  const reclaimed = await bus.claimTask(task.id, { by: 'worker-01' });
  assert.equal(reclaimed.claimedBy, 'worker-01');
});

test('⑦ 领取者可完成任务（完成路径正向对照）', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  const done = await bus.completeTask(task.id, { by: 'worker-01', result: '做完了' });
  assert.equal(done.status, 'done');
  assert.equal(done.result, '做完了');
  assert.equal(done.claimExpiresAt, null);
});

test('⑧ 租约未过期时 listTasks 不会误回收', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  await bus.listTasks(); // 轮询类读取不应改写租约
  const [still] = await bus.listTasks({ status: 'claimed' });
  assert.equal(still.id, task.id);
  assert.equal(still.claimedBy, 'worker-01');
  assert.ok(still.claimExpiresAt);
});

test('⑨ 完成未领取的任务被拒绝', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await assert.rejects(
    bus.completeTask(task.id, { by: 'worker-01', result: '没领就想交' }),
    (e) => e.code === 'CONFLICT' && /is not claimed/.test(e.message),
  );
});

test('⑩ 已完成任务不可再取消', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  await bus.completeTask(task.id, { by: 'worker-01', result: '做完了' });
  await assert.rejects(
    bus.cancelTask(task.id, { by: 'chovy' }),
    (e) => e.code === 'CONFLICT' && /already done/.test(e.message),
  );
});

test('⑪ 心跳后成员列表可见更新的 lastSeen（内存侧对照）', async () => {
  const { bus } = await newBus();
  const before = (await bus.listAgents()).find((a) => a.name === 'worker-01');
  await sleep(1200);
  await bus.heartbeat({ name: 'worker-01' });
  const after = (await bus.listAgents()).find((a) => a.name === 'worker-01');
  assert.ok(Date.parse(after.lastSeenAt) > Date.parse(before.lastSeenAt));
  assert.equal(after.online, true);
});

});

// ===== section: test_ghostbus_put_guard.mjs (framework) =====
const __missing1875_test_ghostbus_put_guard_mjs = ["../core-put-guard.mjs"].some((p) => !existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), p))); // [#1875 retired: historical fixture missing -> skip, original retained, runs when fixture present]
(__missing1875_test_ghostbus_put_guard_mjs ? describe.skip : describe)("test_ghostbus_put_guard.mjs [#1875 retired: historical fixture missing]", async () => {
/**
 * test_ghostbus_put_guard.mjs — #498 中转 workspace_put_file 同名上传冲突防护验收测试。
 *
 * 对 core.mjs 的 _putFile 做 7 项检查（任务要求不少于 6 项）：
 *  1. 同名异内容写入被拒绝（409 CONFLICT），且原内容保持不变；
 *  2. 同名同内容写入放行（幂等重传）；
 *  3. 新路径写入放行；
 *  4. 拒绝报错里写明已有文件的 sha256；
 *  5. 空路径仍被拒绝；
 *  6. 含 .. 的路径仍被拒绝；
 *  7. 与现网 core（未修版基线）行为对照：基线会静默覆盖异内容（缺陷），
 *     被测 core 必须拒绝——同一套测试跑基线时本项与第 1、4 项失败，能检出缺陷。
 *
 * 用法（被测 core 路径可传参，默认改后版）：
 *   node tests/test_ghostbus_put_guard.mjs [core-path]
 *   node tests/test_ghostbus_put_guard.mjs ../core-put-guard.mjs   # 改后版：7 项全过
 *   CORE_UNDER_TEST=../core-live-20261205.mjs node --test tests/test_ghostbus_put_guard.mjs # 基线：至少 3 项失败
 * 也可直接用 node --test 跑（node:test 会执行本文件）。
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// 被测 core：环境变量 CORE_UNDER_TEST 优先，其次命令行参数，默认改后版。
// （node --test 会把位置参数当测试文件路径，所以用 --test 跑基线时请用环境变量。）
const CORE_ARG = process.env.CORE_UNDER_TEST || process.argv[2];
const CORE_PATH = CORE_ARG
  ? (path.isAbsolute(CORE_ARG) ? CORE_ARG : path.resolve(HERE, CORE_ARG))
  : path.join(HERE, '..', 'core-put-guard.mjs');
// 未修版基线固定取 tests/../core-live-20261205.mjs（任务 #498 基线，sha 已核对）。
const BASELINE_PATH = path.join(HERE, '..', 'core-live-20261205.mjs');

const { createBus, MemoryStore } = await import(pathToFileURL(CORE_PATH).href);
const baselineMod = await import(pathToFileURL(BASELINE_PATH).href);

async function freshBus(mod = { createBus, MemoryStore }) {
  const bus = await mod.createBus(new mod.MemoryStore(), { id: 'test', name: 'Put Guard Test' });
  await bus.registerAgent({ name: 'worker-01', role: 'worker' });
  return bus;
}

const PATH = 'guard/probe.txt';
const V1 = 'first version\n';
const V2 = 'second version, different content\n';

test('1. 同名异内容写入被拒绝，且原内容保持不变', async () => {
  const bus = await freshBus();
  await bus.putFile({ by: 'worker-01', path: PATH, text: V1 });
  await assert.rejects(
    bus.putFile({ by: 'worker-01', path: PATH, text: V2 }),
    (e) => e.code === 'CONFLICT',
  );
  const after = await bus.getFile(PATH);
  assert.equal(after.text, V1);
});

test('2. 同名同内容写入放行（幂等重传）', async () => {
  const bus = await freshBus();
  await bus.putFile({ by: 'worker-01', path: PATH, text: V1 });
  const res = await bus.putFile({ by: 'worker-01', path: PATH, text: V1 });
  assert.equal(res.path, PATH);
  assert.equal((await bus.getFile(PATH)).text, V1);
});

test('3. 新路径写入放行', async () => {
  const bus = await freshBus();
  const res = await bus.putFile({ by: 'worker-01', path: 'guard/fresh.txt', text: V2 });
  assert.equal(res.path, 'guard/fresh.txt');
  assert.equal((await bus.getFile('guard/fresh.txt')).text, V2);
});

test('4. 拒绝报错里写明已有文件的 sha256', async () => {
  const bus = await freshBus();
  await bus.putFile({ by: 'worker-01', path: PATH, text: V1 });
  const existingSha = sha256(V1);
  let err = null;
  try {
    await bus.putFile({ by: 'worker-01', path: PATH, text: V2 });
  } catch (e) { err = e; }
  assert.ok(err, '异内容写入应抛错');
  assert.equal(err.code, 'CONFLICT');
  assert.ok(err.message.includes(existingSha), `报错应含已有 sha256 ${existingSha}，实际：${err.message}`);
  assert.ok(err.message.includes(PATH), '报错应写明冲突路径');
});

test('5. 空路径仍被拒绝', async () => {
  const bus = await freshBus();
  await assert.rejects(bus.putFile({ by: 'worker-01', path: '', text: V1 }));
});

test('6. 含 .. 的路径仍被拒绝', async () => {
  const bus = await freshBus();
  await assert.rejects(bus.putFile({ by: 'worker-01', path: 'guard/../probe.txt', text: V1 }));
  await assert.rejects(bus.putFile({ by: 'worker-01', path: '../escape.txt', text: V1 }));
});

test('7. 与现网 core（未修版基线）行为对照：基线静默覆盖，被测版拒绝', async () => {
  // 基线：同名异内容写入成功、原内容被覆盖（这就是 #490/#493 事故的根因）。
  const base = await freshBus(baselineMod);
  await base.putFile({ by: 'worker-01', path: PATH, text: V1 });
  await base.putFile({ by: 'worker-01', path: PATH, text: V2 });
  assert.equal((await base.getFile(PATH)).text, V2, '基线应静默覆盖（缺陷行为）');
  // 被测版：同一操作必须拒绝、原内容不变。
  const bus = await freshBus();
  await bus.putFile({ by: 'worker-01', path: PATH, text: V1 });
  await assert.rejects(
    bus.putFile({ by: 'worker-01', path: PATH, text: V2 }),
    (e) => e.code === 'CONFLICT',
  );
  assert.equal((await bus.getFile(PATH)).text, V1);
});

});

// ===== section: test_usage_asof_validation.mjs (framework) =====
describe("test_usage_asof_validation.mjs", async () => {
// tests/test_usage_asof_validation.mjs — 任务 #717 用量台账 asof 时区与格式校验。
//
// 覆盖：写回模块 server-usage-nudge-writeback.mjs 的 validateUsageAsof 与
// 写回入口 runUsageNudgeWriteback 的 invalid-asof 拒绝分支。
//
// 用法：
//   node --test tests/test_usage_asof_validation.mjs
//   TEST_WRITEBACK_SRC=<模块路径> node --test tests/test_usage_asof_validation.mjs
// 默认测同目录上一级的 server-usage-nudge-writeback.mjs；
// TEST_WRITEBACK_SRC 指向基线文件时，同套测试应检出缺陷（多项失败，见 README）。
//
// 固定“当前时间”：2026-12-09 08:49 JST（#690 事故轮次手工更新的时刻），
// 即 2026-12-08T23:49:00Z。UTC 小时写法 "2026-12-09 23:15" 按东京解读
// 比此时晚 14 小时 26 分，必须拒绝——这正是事故写法（把 UTC 钟点 23:15
// 当东京墙钟写进 asof）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.TEST_WRITEBACK_SRC
  || path.join(HERE, "..", "console", "server-usage-nudge-writeback.mjs");
const wb = await import(SRC);

// 固定 now：2026-12-09 08:49 JST。
const NOW = Date.parse("2026-12-09T08:49:00+09:00");

// 基线无 validateUsageAsof 导出时，单测逐项失败（而不是 import 整体炸掉），
// 便于“同套测试跑现行版”数出失败项。
function mustValidate(value, nowMs = NOW) {
  assert.equal(typeof wb.validateUsageAsof, "function",
    "validateUsageAsof 未导出（基线无此校验，缺陷未修）");
  return wb.validateUsageAsof(value, nowMs);
}

test("UTC 小时写法拒绝：23:15 当东京墙钟写，比当前晚 14 小时 26 分", () => {
  const r = mustValidate("2026-12-09 23:15 任务 690 回报");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "future-asof");
});

test("未来 2 小时写法拒绝", () => {
  const r = mustValidate("2026-12-09 10:49");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "future-asof");
});

test("7 天前写法拒绝", () => {
  const r = mustValidate("2026-12-02 08:48");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "too-old-asof");
});

test("正常东京墙钟通过：08:15 任务 690 回报", () => {
  const r = mustValidate("2026-12-09 08:15 任务 690 回报");
  assert.equal(r.ok, true);
  assert.equal(r.asofMs, Date.parse("2026-12-08T23:15:00Z"));
});

test("自由文本后缀保留：后缀不影响校验，通过且解析为同一时刻", () => {
  const plain = mustValidate("2026-12-09 08:15");
  const suffixed = mustValidate("2026-12-09 08:15 任务 690 回报");
  assert.equal(plain.ok, true);
  assert.equal(suffixed.ok, true);
  assert.equal(suffixed.asofMs, plain.asofMs);
});

test("格式错误拒绝：裸日期 / 非日期文本 / 非法月份 / 空串", () => {
  for (const [bad, reason] of [
    ["2026-12-09", "bad-format"],
    ["Dec 9 08:15", "bad-format"],
    ["2026-13-01 08:15", "bad-date"],
    ["", "empty-asof"],
  ]) {
    const r = mustValidate(bad);
    assert.equal(r.ok, false, bad);
    assert.equal(r.reason, reason, bad);
  }
});

test("边界：恰好晚 1 小时通过", () => {
  assert.equal(mustValidate("2026-12-09 09:49").ok, true);
});

test("边界：恰好早 7 天通过", () => {
  assert.equal(mustValidate("2026-12-02 08:49").ok, true);
});

// —— 写回入口集成 ——
function makeDeps(reportText, { nowMs = NOW } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb717-"));
  const usage = {
    members: [{ name: "worker-01", week_pct: 15, extra: "0% 已用，剩 1B",
      reset: "2026-12-13 23:11 JST", asof: "2026-12-09 08:00 任务 690 回报" }],
    history: [],
  };
  let written = null;
  const logs = [];
  return {
    tmp,
    usage,
    get written() { return written; },
    get logs() { return logs; },
    deps: {
      data: { tasks: [{ id: 717, title: "用量自报", status: "done",
        assignee: "worker-01", result: reportText,
        updatedAt: "2026-12-09T08:49:00+09:00" }], messages: [] },
      usage,
      nowMs,
      writeUsage: (u) => { written = JSON.parse(JSON.stringify(u)); },
      stateFile: path.join(tmp, "usage-nudge-writeback.json"),
      logError: (...a) => { logs.push(a.join(" ")); },
      appendAudit: () => {},
    },
  };
}

const REPORT = (asofText) =>
  `#717 用量自报（${asofText}）：本周已用 35%，额外池已用 0%，剩余 1B tokens；重置时间 Dec 13 at 11:11 PM JST`;

test("写回入口：未来 asof 的回报拒绝写入，成员行与 history 不动并记日志", () => {
  const t = makeDeps(REPORT("2026-12-09 10:49 JST 查"));
  const r = wb.runUsageNudgeWriteback(t.deps);
  assert.equal(r.updated, 0);
  assert.equal(t.written, null, "拒绝写入时不得调用 writeUsage");
  assert.equal(t.usage.members[0].asof, "2026-12-09 08:00 任务 690 回报");
  assert.equal(t.usage.members[0].week_pct, 15);
  assert.equal(t.usage.history.length, 0);
  assert.equal(r.results[0].status, "skipped");
  assert.equal(r.results[0].skipped, "invalid-asof");
  assert.equal(r.results[0].reason, "future-asof");
  assert.match(t.logs.join("\n"), /invalid asof/);
});

test("写回入口：正常东京墙钟回报照常写回，asof 含任务后缀原样落盘", () => {
  const t = makeDeps(REPORT("2026-12-09 08:15 JST 查"));
  const r = wb.runUsageNudgeWriteback(t.deps);
  assert.equal(r.updated, 1);
  assert.equal(r.results[0].status, "updated");
  assert.equal(t.usage.members[0].asof, "2026-12-09 08:15 任务 717 回报");
  assert.equal(t.usage.members[0].week_pct, 35);
  assert.equal(t.usage.history.length, 1);
  assert.equal(t.usage.history[0].asof, "2026-12-09 08:15 任务 717 回报");
  assert.notEqual(t.written, null);
});

});

// ===== section: test_usage_autopause.mjs (script) =====
test("test_usage_autopause.mjs", async () => {
// 用量自动停派测试（主人 2026-12-03 定：除总管外，成员本周用量到 95%
// 自动触发停派开关）。把 console/server.mjs 复制到临时目录配夹具后
// import，只测 applyUsageAutoPause 的行为，不碰真实数据文件。
// 覆盖：到线自动停派、总管豁免、线下不触发、幂等、自动停派可自动恢复、
// 手动停派永不自动恢复、审计落笔。
// 改坏验证（2026-12-03 已实测）：把函数内 rec.by === AUTO_PAUSE_BY 反转
// 为 !== → 3 项 FAIL；把 m.week_pct >= pauseAt 改为 > 且成员恰好 95 →
// 2 项 FAIL。两种变异均变红，本测试有杀伤力。

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "autopause-"));
fs.copyFileSync(path.join(here, "..", "console", "server.mjs"), path.join(dir, "server.mjs"));
// 任务 #690：server.mjs  import ./server-usage-nudge-writeback.mjs，
// 临时目录里须与部署布局一致、把同目录模块一起拷过去，否则 import 失败。
fs.copyFileSync(path.join(here, "..", "console", "server-usage-nudge-writeback.mjs"), path.join(dir, "server-usage-nudge-writeback.mjs"));
const write = (f, v) => fs.writeFileSync(path.join(dir, f), JSON.stringify(v, null, 2));
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
write("usage.json", { alert_at_pct: 80, pause_at_pct: 95, members: [
  { name: "chovy", role: "总管", week_pct: 99 },
  { name: "worker-a", role: "成员", week_pct: 96 },
  { name: "worker-b", role: "成员", week_pct: 94 },
  { name: "worker-c", role: "成员", week_pct: 96 },
  { name: "worker-d", role: "成员", week_pct: 30 } ], history: [] });
write("dispatch-pause.json", [
  { name: "worker-c", pausedAt: "2026-12-01T00:00:00.000Z", by: "总管" },
  { name: "worker-d", pausedAt: "2026-12-01T00:00:00.000Z", by: "auto-usage" } ]);

const srv = await import(path.join(dir, "server.mjs"));
let fails = 0;
const eq = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? "PASS" : "FAIL"), label, ok ? "" : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
};
const ch = srv.applyUsageAutoPause();
eq("changes-1", ch.map(c => c.name + ":" + c.paused).sort(), ["worker-a:true", "worker-d:false"]);
eq("paused-set-1", read("dispatch-pause.json").map(r => r.name).sort(), ["worker-a", "worker-c"]);
eq("a-by-auto", read("dispatch-pause.json").find(r => r.name === "worker-a").by, "auto-usage");
eq("idempotent", srv.applyUsageAutoPause(), []);
let u = read("usage.json"); u.members.find(m => m.name === "worker-c").week_pct = 10; write("usage.json", u);
srv.applyUsageAutoPause();
eq("manual-survives", read("dispatch-pause.json").map(r => r.name).sort(), ["worker-a", "worker-c"]);
u = read("usage.json"); u.members.find(m => m.name === "worker-a").week_pct = 50; write("usage.json", u);
eq("auto-resume", srv.applyUsageAutoPause(), [{ name: "worker-a", paused: false, week_pct: 50 }]);
eq("paused-set-final", read("dispatch-pause.json").map(r => r.name), ["worker-c"]);
const audit = read("audit.json");
eq("audit-has-pause", audit.some(x => x.action === "member.dispatch-paused" && x.target === "member:worker-a" && x.actor === "auto-usage"), true);
eq("audit-has-resume", audit.some(x => x.action === "member.dispatch-resumed" && x.target === "member:worker-a"), true);
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails === 0 ? "ALL-PASS" : `FAILURES=${fails}`);
assert.equal((fails === 0 ? 0 : 1), 0, "[#1875 harness] process.exit adapted to assert");

});

// ===== section: test_usage_line_fingerprint.mjs (framework) =====
describe("test_usage_line_fingerprint.mjs", async () => {
/**
 * test_usage_line_fingerprint.mjs — 任务 #482：用量到线告警指纹带值修复的服务端测试。
 *
 * 缺陷：用量到线告警指纹不带数值（critical:usage-line:<成员>），总管手动清除
 * 一次后该成员用量再涨也不复现（同类问题 #479 只修了接近类、#425 只修了突增类）。
 * 修法参照 #479：用量到线告警指纹带上当前 week_pct（如 critical:usage-line:worker-02:80），
 * 清除记录只屏蔽同一指纹；用量变化后新指纹重新出现；旧清除记录不复活；
 * alert_push 去重不受影响。
 *
 * 做法：每项测试把改后服务端拷进一个全新临时目录，写桩 usage.json 与中转
 * 数据文件（GHOSTBUS_DATA 指向桩数据），再动态 import 该份服务端；
 * alerts-history.json / alerts-cleared.json 等控制台本地文件都落在临时目录，
 * 不碰真实控制台数据。用法：node --test test_usage_line_fingerprint.mjs。
 * 全过 exit 0。
 */

const SERVER_SRC = fileURLToPath(new URL("./server-usage-line-fingerprint.mjs", import.meta.url));
const NOW = new Date().toISOString();
const LONG_AGO = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

let counter = 0;

function worker(name, lastSeenAt = NOW) {
  return { name, role: "worker", lastSeenAt };
}

async function loadServer({ members = [], history = [], agents = [worker("worker-02"), worker("worker-01")] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-line-482-"));
  counter += 1;
  const serverFile = path.join(dir, `server-${counter}.mjs`);
  fs.copyFileSync(SERVER_SRC, serverFile);
  const dataFile = path.join(dir, "ghostbus-data.json");
  fs.writeFileSync(dataFile, JSON.stringify(
    { agents, tasks: [], messages: [], events: [], files: {}, seq: 0 }));
  setUsage(dir, members, history);
  process.env.GHOSTBUS_DATA = dataFile;
  const srv = await import(pathToFileURL(serverFile).href);
  return { srv, dir };
}

function setUsage(dir, members, history = []) {
  fs.writeFileSync(path.join(dir, "usage.json"), JSON.stringify({
    alert_at_pct: 80,
    members: members.map((m) => ({
      name: m.name, week_pct: m.week_pct,
      asof: "2026-12-04T07:00:00.000Z", reset: "2026-12-08T00:00:00.000Z",
    })),
    history,
  }));
}

function lineAlerts(srv) {
  return srv.computeAlerts().alerts.filter((a) => a.kind === "usage-line");
}

function fps(list) {
  return list.map((a) => a.fingerprint);
}

test("1. 用量到线告警指纹带当前 week_pct", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  const alerts = lineAlerts(srv);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].level, "critical");
  assert.equal(alerts[0].fingerprint, "critical:usage-line:worker-02:80");
  assert.equal(alerts[0].weekPct, 80);
});

test("2. 清掉 80% 后同一数值 80% 不复现", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  const cleared = srv.clearAlert("critical:usage-line:worker-02:80", "总管");
  assert.equal(cleared.ok, true);
  const visible = srv.buildAlerts().alerts;
  assert.deepEqual(fps(visible.filter((a) => a.kind === "usage-line")), []);
  // 重复清除同一指纹幂等，不重复记审计、不报错。
  assert.equal(srv.clearAlert("critical:usage-line:worker-02:80", "总管").alreadyCleared, true);
});

test("3. 清掉 80% 后同一成员涨到 85% 时告警重新出现", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  assert.equal(srv.clearAlert("critical:usage-line:worker-02:80", "总管").ok, true);
  assert.deepEqual(fps(srv.buildAlerts().alerts.filter((a) => a.kind === "usage-line")), []);
  setUsage(dir, [{ name: "worker-02", week_pct: 85 }]);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-line");
  assert.equal(visible.length, 1);
  assert.equal(visible[0].fingerprint, "critical:usage-line:worker-02:85");
  assert.equal(visible[0].agent, "worker-02");
});

test("4. 旧清除记录不影响其他成员", async () => {
  const { srv } = await loadServer({ members: [
    { name: "worker-02", week_pct: 80 },
    { name: "worker-01", week_pct: 80 },
  ] });
  assert.equal(srv.clearAlert("critical:usage-line:worker-02:80", "总管").ok, true);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-line");
  assert.deepEqual(fps(visible), ["critical:usage-line:worker-01:80"]);
});

test("5. 旧清除记录不复活：条件消失后记录失效，80% 再触发时重新出现", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  assert.equal(srv.clearAlert("critical:usage-line:worker-02:80", "总管").ok, true);
  // 用量回落到 50%：告警消失，过期清除记录被 visibleAlerts 清理。
  setUsage(dir, [{ name: "worker-02", week_pct: 50 }]);
  assert.deepEqual(fps(srv.buildAlerts().alerts.filter((a) => a.kind === "usage-line")), []);
  const clears = JSON.parse(fs.readFileSync(path.join(dir, "alerts-cleared.json"), "utf8"));
  assert.deepEqual(clears, []);
  // 再涨回 80%：旧清除记录已失效，告警重新出现。
  setUsage(dir, [{ name: "worker-02", week_pct: 80 }]);
  const visible = srv.buildAlerts().alerts.filter((a) => a.kind === "usage-line");
  assert.equal(visible.length, 1);
  assert.equal(visible[0].fingerprint, "critical:usage-line:worker-02:80");
});

test("6. alert_push 去重不受影响：同一数值指纹稳定、不同数值指纹不同", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  const first = lineAlerts(srv);
  const second = lineAlerts(srv);
  assert.equal(first.length, 1);
  assert.equal(second.length, 1);
  // 同一数值两次算出同一指纹：去重键稳定，不会重复推。
  assert.equal(first[0].fingerprint, second[0].fingerprint);
  // 不同数值指纹不同：alert_push 按指纹去重时 85% 是新告警。
  const other = srv.alertFingerprint({ level: "critical", kind: "usage-line", agent: "worker-02", weekPct: 85 });
  assert.notEqual(first[0].fingerprint, other);
  assert.equal(other, "critical:usage-line:worker-02:85");
});

test("7. 用量接近（#479）指纹不变，仍带当前 week_pct", async () => {
  const { srv } = await loadServer({ members: [{ name: "worker-02", week_pct: 71 }] });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "usage-near");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "warning:usage-near:worker-02:71");
});

test("8. 用量突增（#425）指纹不变，仍带起止值", async () => {
  const { srv } = await loadServer({
    members: [{ name: "worker-01", week_pct: 51 }],
    history: [
      { member: "worker-01", week_pct: 31, recorded_at: "2026-12-04T01:00:00.000Z", asof: "01:00" },
      { member: "worker-01", week_pct: 51, recorded_at: "2026-12-04T02:00:00.000Z", asof: "02:00" },
    ],
  });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "用量突增");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "warning:用量突增:worker-01:31-51");
});

test("9. 其他 kind 指纹不变：成员无动静仍为 level:kind:agent", async () => {
  const { srv } = await loadServer({
    members: [],
    agents: [worker("worker-02", LONG_AGO), worker("worker-01")],
  });
  const alerts = srv.computeAlerts().alerts.filter((a) => a.kind === "member-silent");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].fingerprint, "critical:member-silent:worker-02");
});

test("10. 历史按新指纹分别记录：80% 与 85% 是两条记录，同一数值不重复建记录", async () => {
  const { srv, dir } = await loadServer({ members: [{ name: "worker-02", week_pct: 80 }] });
  srv.buildAlerts();
  srv.buildAlerts();
  let history = srv.listAlertsHistory();
  let rec80 = history.filter((h) => h.fingerprint === "critical:usage-line:worker-02:80");
  assert.equal(rec80.length, 1);
  assert.equal(rec80[0].count, 2);
  setUsage(dir, [{ name: "worker-02", week_pct: 85 }]);
  srv.buildAlerts();
  history = srv.listAlertsHistory();
  const rec85 = history.filter((h) => h.fingerprint === "critical:usage-line:worker-02:85");
  assert.equal(rec85.length, 1);
  assert.equal(rec85[0].count, 1);
  assert.equal(history.filter((h) => h.kind === "usage-line").length, 2);
});

});
