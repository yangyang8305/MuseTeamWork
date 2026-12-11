// Task #892: fleet-ws If-Range conditional range tests (black-box).
// Default target: ../fleet-ws.mjs next to this tests/ dir. Override with
// FLEET_WS_892_PATH (or SERVER_UNDER_TEST) to run against the #884
// baseline: ETag/If-Range cases then fail while plain Range still works.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
process.exit(failed ? 1 : 0);
