// fleet-ws: shared workspace file service for the Muse fleet.
// Runs on the user's always-on device (same box as GhostBus).
// All fleet members reach it over the tailnet with a shared token.
// API:
//   GET    /list?dir=<rel>      -> JSON [{name, type, size}]
//   GET    /files/<rel path>    -> raw bytes
//   PUT    /files/<rel path>    -> write raw body (creates dirs)
//   DELETE /files/<rel path>    -> delete file
//   GET    /versions?path=<rel> -> JSON [{name, mtime, size}] of kept old versions
//          （即使原文件已被 DELETE，仍列出 .versions/ 里保留的旧版，见任务 #305 修法 (a)）
//   GET    /version?path=<rel>&name=<version file> -> raw bytes of one old version
// Versioning: PUT over an existing file first snapshots the old content
// into a ".versions/" subdir next to the file, named
// "<name>.YYYYMMDD-HHMMSS" (UTC); only the newest 5 versions per file are
// kept, older ones are pruned. New files create no version, and files
// inside a ".versions/" dir are never versioned themselves.
// Secret scan on PUT (task #714): every PUT /files/ body is scanned for
// secret/PII patterns (see SCAN_PATTERNS); a hit only raises an alert,
// never blocks the write. Hit records persist to SCAN_HITS_FILE below
// (JSON array of {at, path, features, size}; feature names and path only,
// never the matched secret value or file content). The console reads the
// same file (WS_ROOT == FLEET_WS_ROOT on the box) and surfaces a warning
// on /api/alerts plus a scan.secret-hit audit entry (see the server patch
// delivered with this task). Scan/record failures are logged only and
// never fail the write itself.
// Auth: header x-fleet-token must match FLEET_WS_TOKEN.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.env.FLEET_WS_ROOT || "/home/radxa/fleet-workspace";
const PORT = Number(process.env.FLEET_WS_PORT || 8378);
const TOKEN = process.env.FLEET_WS_TOKEN || "";
if (!TOKEN) { console.error("FLEET_WS_TOKEN required"); process.exit(1); }
fs.mkdirSync(ROOT, { recursive: true });

function resolveSafe(rel) {
  const p = path.resolve(ROOT, "." + path.sep + rel);
  if (p !== ROOT && !p.startsWith(ROOT + path.sep)) return null;
  return p;
}

// ---- file versions (kept next to the file, in a ".versions/" subdir) ----
const MAX_VERSIONS = 5;

// Version file names look like "<name>.YYYYMMDD-HHMMSS", with an extra
// "-N" suffix only when two overwrites land in the same second.
function versionNameRe(base) {
  const esc = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${esc}\\.(\\d{8}-\\d{6})(?:-(\\d+))?$`);
}

function versionsDirFor(filePath) {
  return path.join(path.dirname(filePath), ".versions");
}

function isVersionedPath(rel) {
  // Files inside a ".versions/" dir are never versioned themselves.
  return !rel.split(/[\\/]/).includes(".versions");
}

function listVersions(filePath) {
  const dir = versionsDirFor(filePath);
  if (!fs.existsSync(dir)) return [];
  const base = path.basename(filePath);
  const re = versionNameRe(base);
  // Sort chronologically: by UTC stamp, then by numeric same-second suffix
  // (plain name counts as suffix 1). Plain string sort would misorder e.g.
  // "…-10" before "…-2" and a reused plain stamp before its "-N" siblings.
  const byAge = (a, b) => {
    const ma = re.exec(a);
    const mb = re.exec(b);
    if (ma[1] !== mb[1]) return ma[1] < mb[1] ? -1 : 1;
    const na = ma[2] ? Number(ma[2]) : 1;
    const nb = mb[2] ? Number(mb[2]) : 1;
    return na - nb;
  };
  return fs.readdirSync(dir)
    .filter((n) => re.test(n))
    .sort(byAge)
    .map((n) => {
      const st = fs.statSync(path.join(dir, n));
      return { name: n, mtime: st.mtime.toISOString(), size: st.size };
    });
}

function snapshotVersion(filePath) {
  // Caller guarantees the file exists and the rel path is versionable.
  const dir = versionsDirFor(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const base = path.basename(filePath);
  const now = new Date();
  const stamp = now.toISOString().slice(0, 19).replace(/[-:T]/g, (c) => (c === "T" ? "-" : ""));
  // Pick a name that always sorts after every existing version of this
  // stamp. (Reusing the bare "<base>.<stamp>" name after it was pruned
  // would sort first and be pruned again at once, losing the snapshot.)
  let name = `${base}.${stamp}`;
  const siblings = fs.readdirSync(dir).filter((n) => n === name || n.startsWith(name + "-"));
  if (siblings.length > 0) {
    let max = 1; // the bare name itself counts as suffix 1
    for (const s of siblings) {
      const m = s.slice(name.length).match(/^-(\d+)$/);
      if (m) max = Math.max(max, Number(m[1]));
    }
    name = `${name}-${max + 1}`;
  }
  fs.copyFileSync(filePath, path.join(dir, name));
  // Prune: keep only the newest MAX_VERSIONS (names sort chronologically).
  const kept = listVersions(filePath);
  for (const v of kept.slice(0, Math.max(0, kept.length - MAX_VERSIONS))) {
    try { fs.unlinkSync(path.join(dir, v.name)); } catch { /* already gone */ }
  }
}

// ---- secret scan on PUT (task #714) ----
// Feature names are stable identifiers used in the persisted hit record,
// the console /api/alerts warning and the scan.secret-hit audit entry.
const SCAN_PATTERNS = [
  // AKIA + 16 uppercase letters/digits = 20 chars total.
  { name: "aws-access-key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  // Classic GitHub personal access token: ghp_ + 36+ alphanumerics.
  { name: "github-token", re: /\bghp_[A-Za-z0-9]{36,}\b/ },
  { name: "private-key", re: /-----BEGIN (?:RSA|OPENSSH|EC|PGP) PRIVATE KEY-----/ },
  { name: "slack-token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
];
// Persistence: workspace root, next to the files it watches. The console
// reads this same file from WS_ROOT (same directory on the box).
const SCAN_HITS_FILE = path.join(ROOT, ".scan-secret-hits.json");
const MAX_SCAN_HITS = 500;

// Returns the matched feature names, in SCAN_PATTERNS order, deduplicated.
function scanSecrets(text) {
  const hit = [];
  for (const p of SCAN_PATTERNS) {
    try { if (p.re.test(text)) hit.push(p.name); } catch { /* ignore */ }
  }
  return hit;
}

// Appends one hit record; never throws (a record failure must not fail
// the file write it reports on). Corrupt/missing file restarts the list.
function recordScanHit(rel, features, size) {
  try {
    let list = [];
    try {
      const v = JSON.parse(fs.readFileSync(SCAN_HITS_FILE, "utf8"));
      if (Array.isArray(v)) list = v;
    } catch { /* missing or corrupt: start fresh */ }
    list.push({ at: new Date().toISOString(), path: rel, features, size });
    if (list.length > MAX_SCAN_HITS) list = list.slice(list.length - MAX_SCAN_HITS);
    fs.writeFileSync(SCAN_HITS_FILE, JSON.stringify(list, null, 2));
  } catch (e) {
    console.error("scan hit record failed:", e.message);
  }
}

// Onboarding files: Tailscale-only, GET-only, no token. Serves ONLY files
// placed by the coordinator in ONBOARD_DIR (e.g. join-setup.sh). No secrets
// live here; the script takes the workspace key as an argument.
const ONBOARD_DIR = process.env.FLEET_WS_ONBOARD_DIR || "/home/radxa/onboard";

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "GET" && url.pathname.startsWith("/onboard/")) {
    const name = decodeURIComponent(url.pathname.slice("/onboard/".length));
    if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "bad name" }));
    }
    const p = path.join(ONBOARD_DIR, name);
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) {
      res.writeHead(404, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "not found" }));
    }
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    return fs.createReadStream(p).pipe(res);
  }
  if (req.headers["x-fleet-token"] !== TOKEN) {
    res.writeHead(403, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "bad token" }));
  }
  if (url.pathname === "/versions" && req.method === "GET") {
    const rel = url.searchParams.get("path") || "";
    const p = resolveSafe(rel);
    if (!p) { res.writeHead(400); return res.end('{"error":"bad path"}'); }
    // 任务 #305 修法 (a)：/versions 不判原文件是否存在，只按 .versions/ 目录列出。
    // 删文件后旧版仍留在磁盘 .versions/ 里，理应仍可查、仍可经 /version 取回；
    // 旧写法（文件不存在即返回 []）等于把旧版埋掉。未选 (b)：DELETE 一并删
    // .versions/ 会销毁可恢复的数据，且改变 DELETE 语义；(a) 是最小改动，
    // DELETE 行为不变，从未存在过的文件仍返回空列表（无 .versions/ 目录）。
    const versions = listVersions(p);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(versions));
  }
  if (url.pathname === "/version" && req.method === "GET") {
    const rel = url.searchParams.get("path") || "";
    const name = url.searchParams.get("name") || "";
    const p = resolveSafe(rel);
    if (!p || !name || name.includes("/") || name.includes("\\") || name.includes("..")) {
      res.writeHead(400); return res.end('{"error":"bad path"}');
    }
    const vp = path.join(versionsDirFor(p), name);
    const dir = versionsDirFor(p);
    if (vp !== dir && !vp.startsWith(dir + path.sep)) {
      res.writeHead(400); return res.end('{"error":"bad path"}');
    }
    if (!versionNameRe(path.basename(p)).test(name) || !fs.existsSync(vp) || !fs.statSync(vp).isFile()) {
      res.writeHead(404); return res.end('{"error":"not found"}');
    }
    res.writeHead(200, { "Content-Type": "application/octet-stream" });
    return fs.createReadStream(vp).pipe(res);
  }
  if (url.pathname === "/list" && req.method === "GET") {
    const dir = resolveSafe(url.searchParams.get("dir") || ".");
    if (!dir || !fs.existsSync(dir)) { res.writeHead(404); return res.end('{"error":"no dir"}'); }
    const items = fs.readdirSync(dir, { withFileTypes: true }).map((e) => {
      const full = path.join(dir, e.name);
      return { name: e.name, type: e.isDirectory() ? "dir" : "file",
               size: e.isFile() ? fs.statSync(full).size : null };
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(items));
  }
  if (url.pathname.startsWith("/files/")) {
    const rel = decodeURIComponent(url.pathname.slice("/files/".length));
    const p = resolveSafe(rel);
    if (!p) { res.writeHead(400); return res.end('{"error":"bad path"}'); }
    if (req.method === "GET") {
      if (!fs.existsSync(p)) { res.writeHead(404); return res.end('{"error":"not found"}'); }
      res.writeHead(200, { "Content-Type": "application/octet-stream" });
      return fs.createReadStream(p).pipe(res);
    }
    if (req.method === "PUT") {
      const chunks = [];
      let size = 0;
      req.on("data", (c) => { size += c.length; if (size > 50 * 1024 * 1024) req.destroy(); chunks.push(c); });
      req.on("end", () => {
        const body = Buffer.concat(chunks);
        // Task #714: scan first, but a hit only alerts, never blocks.
        // Scan/record failures are swallowed here so the write still lands.
        let features = [];
        try { features = scanSecrets(body.toString("utf8")); } catch { features = []; }
        fs.mkdirSync(path.dirname(p), { recursive: true });
        if (isVersionedPath(rel) && fs.existsSync(p) && fs.statSync(p).isFile()) {
          snapshotVersion(p);
        }
        fs.writeFileSync(p, body);
        if (features.length > 0) recordScanHit(rel, features, size);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ written: rel, size }));
      });
      return;
    }
    if (req.method === "DELETE") {
      if (fs.existsSync(p)) fs.unlinkSync(p);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ deleted: rel }));
    }
  }
  res.writeHead(404);
  res.end('{"error":"no route"}');
});
server.listen(PORT, "0.0.0.0", () => console.log("fleet-ws on", PORT, "root", ROOT));
