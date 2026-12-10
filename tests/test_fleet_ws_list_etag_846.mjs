// Task #846: GET /list ETag conditional request (If-None-Match -> 304).
// Usage: node tests/test_fleet_ws_list_etag_846.mjs [path-to-fleet-ws.mjs]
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
process.exit(failed === 0 ? 0 : 1);
