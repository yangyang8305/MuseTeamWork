// Task #884: fleet-ws Range download tests (black-box, spawns the server).
// Default target: ../fleet-ws.mjs next to this tests/ dir. Override with
// FLEET_WS_884_PATH (or SERVER_UNDER_TEST) to run against the baseline:
// the range cases then fail while legacy-behavior cases still pass.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
process.exit(failed ? 1 : 0);
