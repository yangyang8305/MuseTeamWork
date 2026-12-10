// Task #843: GET /list pagination (limit/offset + total).
// Usage: node tests/test_fleet_ws_list_pagination_843.mjs [path-to-fleet-ws.mjs]
// Defaults to ../fleet-ws.mjs relative to this file. Pass the baseline
// fleet-ws.mjs to get the baseline comparison (expected: >=4 failures).
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
process.exit(failed === 0 ? 0 : 1);
