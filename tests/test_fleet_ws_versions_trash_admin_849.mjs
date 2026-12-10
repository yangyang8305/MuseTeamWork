// Task #849: .versions write protection + admin token for trash purge.
// Usage: node tests/test_fleet_ws_versions_trash_admin_849.mjs [path-to-fleet-ws.mjs]
// Defaults to ../fleet-ws.mjs relative to this file. Pass the baseline
// fleet-ws.mjs to get the baseline comparison (expected: >=3 failures).
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
process.exit(failed === 0 ? 0 : 1);
