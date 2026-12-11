// fleet-ws: shared workspace file service for the Muse fleet.
// Runs on the user's always-on device (same box as GhostBus).
// All fleet members reach it over the tailnet with a shared token.
// API:
//   GET    /list?dir=<rel>      -> JSON [{name, type, size}]
//   GET    /files/<rel path>    -> raw bytes
//   PUT    /files/<rel path>    -> write raw body (creates dirs)
//   DELETE /files/<rel path>    -> move file to trash (see Trash below)
//   GET    /versions?path=<rel> -> JSON [{name, mtime, size}] of kept old versions
//          （即使原文件已被 DELETE，仍列出 .versions/ 里保留的旧版，见任务 #305 修法 (a)）
//   GET    /version?path=<rel>&name=<version file> -> raw bytes of one old version
// Trash (task #774): DELETE /files/ no longer unlinks directly. The file is
// moved to ".trash/<original rel path>" (a deletion-time suffix is added
// when that name is already taken) and one entry {path, deletedAt, size,
// sha256, trash} is appended to ".trash/index.json". Endpoints:
//   GET    /trash               -> JSON [{path, deletedAt, size, sha256, trash}]
//   POST   /trash/restore?path=<rel> -> move the newest entry for <rel>
//          back to its original path; the restored bytes must hash to the
//          recorded sha256, else the restore is refused and the entry kept.
//   DELETE /trash?path=<rel>    -> permanently delete the newest entry for
//          <rel> (trash file + index record).
//   POST   /trash/cleanup       -> remove entries older than 7 days and
//          append one line per removed entry to ".trash/cleanup.log".
// Files under ".trash/" are managed only through the /trash endpoints:
// PUT/DELETE /files/.trash/... are rejected (400).
// Files under ".versions/" (and ".versions" itself, at any depth) are
// likewise write-protected (task #849): PUT/DELETE /files/.../.versions/...
// are rejected (400), including URL-encoded and ".." spellings; reads and
// the automatic version snapshots are unaffected. Permanently purging the
// trash (DELETE /trash, POST /trash/cleanup) additionally requires the
// admin token: header x-fleet-admin-token must match the
// FLEET_WS_ADMIN_TOKEN environment variable, and when that variable is
// unset the purge routes always answer 403. Listing/restoring trash only
// needs the normal member token, as before.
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
// Range downloads (task #884): single-range GET on the raw-bytes routes
// (/files/, /version, /onboard/) answers 206 with Content-Range /
// Accept-Ranges / Content-Length; unsatisfiable start answers 416 with
// Content-Range: bytes */total (empty files included). Invalid or
// multi-range Range headers are ignored and the full 200 body is sent,
// exactly as without a Range header. Auth and path protections run
// before any range handling, unchanged.
// If-Range (task #892): 200/206 file responses carry a strong ETag
// derived from size+mtime; a Range is honored only when If-Range is
// absent or exactly equals the current ETag. A mismatched (or date-form)
// If-Range ignores Range and serves the full 200 body with the ETag.
// Auth: header x-fleet-token must match FLEET_WS_TOKEN. Trash purge routes
// also require x-fleet-admin-token matching FLEET_WS_ADMIN_TOKEN (#849).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.env.FLEET_WS_ROOT || "/home/radxa/fleet-workspace";
const PORT = Number(process.env.FLEET_WS_PORT || 8378);
const HOST = process.env.FLEET_WS_HOST || "100.126.115.63";
const TOKEN = process.env.FLEET_WS_TOKEN || "";
if (!TOKEN) { console.error("FLEET_WS_TOKEN required"); process.exit(1); }
// Admin token for permanently purging the trash (task #849). Unset/empty
// means purge is disabled entirely (403), never implicitly allowed.
const ADMIN_TOKEN = process.env.FLEET_WS_ADMIN_TOKEN || "";

function hasAdminToken(req) {
  if (!ADMIN_TOKEN) return false;
  const given = req.headers["x-fleet-admin-token"];
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(ADMIN_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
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

// ---- trash (task #774) ----
// Deleted files land in ".trash/<original rel path>" under ROOT, with one
// index entry {path, deletedAt, size, sha256, trash} in ".trash/index.json"
// ("trash" is the rel path of the trashed file inside ".trash/"; it equals
// "path" unless a deletion-time suffix was needed for a name collision).
// Entries older than TRASH_TTL_MS are removed by POST /trash/cleanup, which
// appends one line per removed entry to ".trash/cleanup.log".
const TRASH_DIR = path.join(ROOT, ".trash");
const TRASH_INDEX_FILE = path.join(TRASH_DIR, "index.json");
const TRASH_CLEANUP_LOG = path.join(TRASH_DIR, "cleanup.log");
const TRASH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function isTrashPath(rel) {
  return rel.split(/[\\/]/).includes(".trash");
}

// Task #849: ".versions" itself or anything under a ".versions/" dir, at
// any depth, is write-protected. rel has already been URL-decoded by the
// /files/ handler, so encoded spellings (%2eversions, .versions%2f..) show
// up as plain segments here; the resolved-path check additionally catches
// ".." spellings whose final location lands inside a ".versions/" dir even
// if the literal rel segments were obscured. Same conservative shape as
// isTrashPath: a rel merely passing through ".versions/.." is rejected too.
function isVersionsPath(rel, resolved) {
  if (rel.split(/[\\/]/).includes(".versions")) return true;
  if (resolved) {
    const relResolved = path.relative(ROOT, resolved);
    if (relResolved && relResolved.split(path.sep).includes(".versions")) return true;
  }
  return false;
}

function readTrashIndex() {
  try {
    const v = JSON.parse(fs.readFileSync(TRASH_INDEX_FILE, "utf8"));
    if (Array.isArray(v)) return v;
  } catch { /* missing or corrupt: start fresh */ }
  return [];
}

function writeTrashIndex(list) {
  fs.mkdirSync(TRASH_DIR, { recursive: true });
  const tmp = TRASH_INDEX_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, TRASH_INDEX_FILE);
}

// UTC stamp "YYYYMMDD-HHMMSS", same shape as version stamps.
function trashStamp(d) {
  return d.toISOString().slice(0, 19).replace(/[-:T]/g, (c) => (c === "T" ? "-" : ""));
}

// Unique trash destination for rel: ".trash/<rel>", with a deletion-time
// suffix when that name is already taken (same-second repeat gets "-N").
function trashDestFor(rel, now) {
  const dest = path.join(TRASH_DIR, rel);
  if (!fs.existsSync(dest)) return dest;
  const stamp = trashStamp(now);
  const base = path.basename(dest);
  let name = `${base}.${stamp}`;
  let candidate = path.join(path.dirname(dest), name);
  let n = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(path.dirname(dest), `${name}-${n}`);
    n++;
  }
  return candidate;
}

// Move a file to trash and record the index entry. Returns the entry.
function trashFile(rel, filePath) {
  const now = new Date();
  const size = fs.statSync(filePath).size;
  const sha256 = sha256File(filePath);
  const dest = trashDestFor(rel, now);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(filePath, dest);
  const entry = {
    path: rel,
    deletedAt: now.toISOString(),
    size,
    sha256,
    trash: path.relative(TRASH_DIR, dest).split(path.sep).join("/"),
  };
  const list = readTrashIndex();
  list.push(entry);
  writeTrashIndex(list);
  return entry;
}

// Newest entry for rel (last appended wins), or null.
function newestTrashEntry(rel) {
  const list = readTrashIndex();
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].path === rel) return { entry: list[i], index: i };
  }
  return null;
}

function removeTrashEntryAt(index) {
  const list = readTrashIndex();
  list.splice(index, 1);
  writeTrashIndex(list);
}

// Remove entries older than TRASH_TTL_MS (their trash files too) and log
// one line per removed entry to .trash/cleanup.log. Returns the removed
// entries and how many were kept.
function cleanupTrash(now = new Date()) {
  const list = readTrashIndex();
  const removed = [];
  const kept = [];
  for (const e of list) {
    if (now - new Date(e.deletedAt) > TRASH_TTL_MS) removed.push(e);
    else kept.push(e);
  }
  if (removed.length > 0) {
    writeTrashIndex(kept);
    fs.mkdirSync(TRASH_DIR, { recursive: true });
    const lines = removed.map((e) =>
      `${now.toISOString()} removed path=${e.path} trash=${e.trash} ` +
      `deletedAt=${e.deletedAt} size=${e.size} sha256=${e.sha256}\n`);
    fs.appendFileSync(TRASH_CLEANUP_LOG, lines.join(""));
    for (const e of removed) {
      try { fs.unlinkSync(path.join(TRASH_DIR, e.trash)); } catch { /* already gone */ }
    }
  }
  return { removed, kept: kept.length };
}

// Onboarding files: Tailscale-only, GET-only, no token. Serves ONLY files
// placed by the coordinator in ONBOARD_DIR (e.g. join-setup.sh). No secrets
// live here; the script takes the workspace key as an argument.
const ONBOARD_DIR = process.env.FLEET_WS_ONBOARD_DIR || "/home/radxa/onboard";

// ---- Range downloads (task #884) ----
// Parse a single Range header against total bytes. Returns:
//   null                  -> ignore the header, serve the full 200 body
//                            (absent, malformed, multi-range, empty suffix,
//                            or end before start)
//   { unsatisfiable: true } -> 416 (start at/past EOF, or any valid range
//                            on an empty file)
//   { start, end }        -> inclusive byte span, end clamped to EOF
function parseRangeHeader(header, total) {
  if (typeof header !== "string") return null;
  const value = header.trim();
  if (value.includes(",")) return null; // multi-range: not supported, ignore
  const m = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!m || (m[1] === "" && m[2] === "")) return null;
  if (m[1] === "") {
    // Suffix form bytes=-N: last N bytes (whole file when N >= total).
    const n = Number(m[2]);
    if (n === 0) return null;
    if (total === 0) return { unsatisfiable: true };
    return { start: Math.max(total - n, 0), end: total - 1 };
  }
  const start = Number(m[1]);
  if (m[2] !== "" && Number(m[2]) < start) return null;
  if (total === 0 || start >= total) return { unsatisfiable: true };
  const end = m[2] === "" ? total - 1 : Math.min(Number(m[2]), total - 1);
  return { start, end };
}

// Strong ETag for a file stat: "<size>-<mtimeMs>" (decimal, quoted).
function fileETag(st) {
  return '"' + st.size + "-" + Math.floor(st.mtimeMs) + '"';
}

// Serve a file's raw bytes, honoring a single Range header when present.
// 200 and 206 responses carry the strong ETag above. If-Range, when
// present, must exactly equal the current ETag for Range to apply;
// any other value (including an HTTP-date) ignores Range -> full 200.
function serveFileBytes(req, res, filePath, contentType) {
  let total = null;
  let etag = null;
  try {
    const st = fs.statSync(filePath);
    if (st.isFile()) { total = st.size; etag = fileETag(st); }
  } catch { /* fall through to the legacy full-body path */ }
  let range = null;
  const ifRange = req.headers["if-range"];
  const ifRangeOk = typeof ifRange !== "string" || ifRange === etag;
  if (typeof req.headers.range === "string" && ifRangeOk) {
    if (total !== null) range = parseRangeHeader(req.headers.range, total);
    if (range && range.unsatisfiable) {
      const body = '{"error":"range not satisfiable"}';
      res.writeHead(416, {
        "Content-Type": "application/json",
        "Content-Range": `bytes */${total}`,
        "Accept-Ranges": "bytes",
        "Content-Length": Buffer.byteLength(body),
      });
      return res.end(body);
    }
    if (range) {
      res.writeHead(206, {
        "Content-Type": contentType,
        "Content-Range": `bytes ${range.start}-${range.end}/${total}`,
        "Accept-Ranges": "bytes",
        "Content-Length": range.end - range.start + 1,
        ETag: etag,
      });
      return fs.createReadStream(filePath, { start: range.start, end: range.end }).pipe(res);
    }
  }
  const headers200 = { "Content-Type": contentType };
  if (etag !== null) headers200.ETag = etag;
  res.writeHead(200, headers200);
  return fs.createReadStream(filePath).pipe(res);
}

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
    return serveFileBytes(req, res, p, "text/plain; charset=utf-8");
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
    return serveFileBytes(req, res, vp, "application/octet-stream");
  }
  if (url.pathname === "/trash" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(readTrashIndex()));
  }
  if (url.pathname === "/trash/restore" && req.method === "POST") {
    const rel = url.searchParams.get("path") || "";
    const p = resolveSafe(rel);
    if (!p || isTrashPath(rel)) { res.writeHead(400); return res.end('{"error":"bad path"}'); }
    const found = newestTrashEntry(rel);
    if (!found) { res.writeHead(404); return res.end('{"error":"not found"}'); }
    if (fs.existsSync(p)) { res.writeHead(409); return res.end('{"error":"target exists"}'); }
    const trashPath = path.join(TRASH_DIR, found.entry.trash);
    if (!fs.existsSync(trashPath) || !fs.statSync(trashPath).isFile()) {
      res.writeHead(404); return res.end('{"error":"trash file missing"}');
    }
    // Verify before moving: restored bytes must hash to the recorded sha256.
    if (sha256File(trashPath) !== found.entry.sha256) {
      res.writeHead(409); return res.end('{"error":"sha256 mismatch"}');
    }
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.renameSync(trashPath, p);
    removeTrashEntryAt(found.index);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ restored: rel, size: found.entry.size, sha256: found.entry.sha256 }));
  }
  if (url.pathname === "/trash" && req.method === "DELETE") {
    // Permanent delete: remove the trash file and its index record.
    // Task #849: purging requires the admin token on top of the member
    // token; without FLEET_WS_ADMIN_TOKEN configured this is always 403.
    if (!hasAdminToken(req)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "admin token required" }));
    }
    const rel = url.searchParams.get("path") || "";
    if (!rel || isTrashPath(rel)) { res.writeHead(400); return res.end('{"error":"bad path"}'); }
    const found = newestTrashEntry(rel);
    if (!found) { res.writeHead(404); return res.end('{"error":"not found"}'); }
    try { fs.unlinkSync(path.join(TRASH_DIR, found.entry.trash)); } catch { /* already gone */ }
    removeTrashEntryAt(found.index);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ purged: rel, trash: found.entry.trash }));
  }
  if (url.pathname === "/trash/cleanup" && req.method === "POST") {
    // Task #849: cleanup permanently removes trash entries, so it needs
    // the admin token too (403 when unset or mismatched).
    if (!hasAdminToken(req)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "admin token required" }));
    }
    const { removed, kept } = cleanupTrash();
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ removed, kept }));
  }
  if (url.pathname === "/list" && req.method === "GET") {
    // Pagination (task #843): optional limit/offset. No limit and no offset
    // keeps the legacy full-array response verbatim; offset alone implies
    // limit=200. With pagination the response is {items,total,limit,offset}.
    const parsePageParam = (name) => {
      const raw = url.searchParams.get(name);
      if (raw === null) return null;
      if (!/^-?\d+$/.test(raw)) return NaN;
      return Number(raw);
    };
    let limit = parsePageParam("limit");
    let offset = parsePageParam("offset");
    if ((limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 2000)) ||
        (offset !== null && (!Number.isInteger(offset) || offset < 0))) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "bad limit/offset" }));
    }
    const paginated = limit !== null || offset !== null;
    if (limit === null) limit = 200;
    if (offset === null) offset = 0;
    const dir = resolveSafe(url.searchParams.get("dir") || ".");
    if (!dir || !fs.existsSync(dir)) { res.writeHead(404); return res.end('{"error":"no dir"}'); }
    // ETag conditional request (task #846): the validator digests every
    // entry's name/size/mtime (plus type), so adding, deleting, renaming
    // or resizing an entry changes it. The full-array form and each
    // paginated form (limit/offset/total) digest separately, so the same
    // directory yields a different ETag per representation. Response
    // bodies without If-None-Match are byte-for-byte the legacy ones.
    const meta = [];
    const items = fs.readdirSync(dir, { withFileTypes: true }).map((e) => {
      const full = path.join(dir, e.name);
      const st = fs.statSync(full);
      const size = e.isFile() ? st.size : null;
      meta.push([e.name, e.isDirectory() ? "dir" : "file", size, st.mtimeMs]);
      return { name: e.name, type: e.isDirectory() ? "dir" : "file", size };
    });
    meta.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const form = paginated ? `paginated:${limit}:${offset}:${items.length}` : "full";
    const etag = '"' + crypto.createHash("sha256")
      .update(JSON.stringify([form, url.searchParams.get("dir") || ".", meta]))
      .digest("hex") + '"';
    const ifNoneMatch = req.headers["if-none-match"];
    if (typeof ifNoneMatch === "string" && ifNoneMatch.split(",").some((v) => {
      const tag = v.trim().replace(/^W\//, "");
      return tag === "*" || tag === etag;
    })) {
      res.writeHead(304, { ETag: etag });
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "application/json", ETag: etag });
    if (!paginated) return res.end(JSON.stringify(items));
    return res.end(JSON.stringify({
      items: items.slice(offset, offset + limit),
      total: items.length, limit, offset,
    }));
  }
  if (url.pathname.startsWith("/files/")) {
    const rel = decodeURIComponent(url.pathname.slice("/files/".length));
    const p = resolveSafe(rel);
    if (!p) { res.writeHead(400); return res.end('{"error":"bad path"}'); }
    if (req.method === "GET") {
      if (!fs.existsSync(p)) { res.writeHead(404); return res.end('{"error":"not found"}'); }
      return serveFileBytes(req, res, p, "application/octet-stream");
    }
    if (req.method === "PUT") {
      if (isTrashPath(rel)) { res.writeHead(400); return res.end('{"error":"trash managed via /trash"}'); }
      if (isVersionsPath(rel, p)) { res.writeHead(400); return res.end('{"error":"versions are write-protected"}'); }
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
      // Task #774: no longer unlink directly — move to .trash and index it.
      if (isTrashPath(rel)) { res.writeHead(400); return res.end('{"error":"trash managed via /trash"}'); }
      if (isVersionsPath(rel, p)) { res.writeHead(400); return res.end('{"error":"versions are write-protected"}'); }
      if (!fs.existsSync(p) || !fs.statSync(p).isFile()) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ deleted: rel }));
      }
      const entry = trashFile(rel, p);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ deleted: rel, trashed: entry.trash,
        size: entry.size, sha256: entry.sha256, deletedAt: entry.deletedAt }));
    }
  }
  res.writeHead(404);
  res.end('{"error":"no route"}');
});
server.listen(PORT, HOST, () => console.log("fleet-ws on", HOST + ":" + PORT, "root", ROOT));
