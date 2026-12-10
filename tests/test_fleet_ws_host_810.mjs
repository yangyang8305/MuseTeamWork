// #810 tests: fleet-ws 8378 binds the tailnet IP by default (HOST), not 0.0.0.0.
// Usage: node test_fleet_ws_host_810.mjs [path-to-fleet-ws.mjs]
// Defaults to ./fleet-ws.mjs next to this file. Exits non-zero on any failure.
// The same file run against the v98 baseline (fleet-ws-base.mjs) must FAIL
// (items 1, 2, 3, 5 fail there) — that is the old-version control.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";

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
process.exit(fail ? 1 : 0);
