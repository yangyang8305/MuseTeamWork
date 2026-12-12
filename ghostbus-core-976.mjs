/**
 * GhostBus core — transport-agnostic agent-to-agent message bus + shared workspace.
 *
 * One workspace holds: registered agents, direct/broadcast messages, claimable
 * tasks (with leases + an approval gate), shared files, a shared context object,
 * and an append-only provenance event log. Every mutation is stamped with the
 * acting agent and a timestamp — nothing enters the workspace anonymously.
 *
 * Storage: any object with async load() -> state|null and async save(state).
 * Ships with MemoryStore, FileStore (atomic JSON file, multi-process
 * sharing semantics) and JournalStore (owning single-process store:
 * snapshot + append-only delta journal — the production hosted store).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';

export const GHOSTBUS_VERSION = '0.7.0';
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
// Timing-safe equality for hex digests (v0.5.3): secret comparisons must not
// short-circuit on the first differing character the way === does.
const hashEqHex = (aHex, bHex) => {
  const a = Buffer.from(String(aHex)); const b = Buffer.from(String(bHex));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
export const TASK_STATUSES = ['queued', 'claimed', 'needs-approval', 'done', 'cancelled'];
const CLAIM_LEASE_MS = Number(process.env.GHOSTBUS_CLAIM_LEASE_MS || 2 * 60 * 60 * 1000);
// Shared-file names are keys in one plain object, never filesystem paths —
// but three names are special to the object itself (v0.5.4): assigning
// files['__proto__'] invokes the prototype setter and silently replaces the
// map's prototype (the "file" then enumerates nowhere and the store is
// corrupted), while reading files['constructor'] / files['__proto__'] on a
// fresh map returns inherited members instead of "not found". Writes refuse
// the three outright; reads treat them as absent; snapshots may not carry
// them either (validateSnapshot below).
const RESERVED_FILE_NAMES = new Set(['__proto__', 'constructor', 'prototype']);

const now = () => new Date().toISOString();
// Coded errors (v0.6.0): the HTTP layer maps `code` to a status (401 AGENT_AUTH,
// 404 NOT_FOUND, 409 CONFLICT, 413 TOO_LARGE, 507 QUOTA). Uncoded = validation = 400.
const fail = (message, code) => Object.assign(new Error(message), { code });
// HTTP status for a bus error (v0.6.0). Before this every failure was a 400, so clients could not
// tell "fix your request" from "not found", "conflict", "quota" or "the server is broken".
export function statusForError(e) {
  const c = e && e.code;
  if (c === 'AGENT_AUTH') return 401;
  if (c === 'FORBIDDEN') return 403;
  if (c === 'NOT_FOUND') return 404;
  if (c === 'CONFLICT' || c === 'ALREADY_CLAIMED' || c === 'BLOCKED') return 409;
  if (c === 'TOO_LARGE') return 413;
  if (c === 'QUOTA') return 507;
  if (typeof c === 'string' && (c.startsWith('STORE_') || c.startsWith('SIDECAR_') || /^E[A-Z0-9]{2,}$/.test(c))) return 500; // storage/OS faults
  return 400;
}
const envInt = (name, def) => { const n = Number(process.env[name]); return Number.isFinite(n) && n >= 1 ? Math.floor(n) : def; };
// Server-side per-call timing log (v0.7.1): every MCP tool call records one
// entry { tool, ms, at } into an in-memory ring buffer (see _recordTiming /
// slowCalls). The buffer is bounded (oldest entries drop off) and the query
// entry is read-only; it never enters the persisted state format.
// Persistence (task #633, v0.7.2): each recorded entry is also appended to
// a JSONL file next to the store's data file (see _persistTiming /
// _loadSlowCalls), so the history survives a restart. The file is an
// append-only log of the same entries — one JSON object per line. Deleting
// it returns the bus to pure in-memory mode. A failed log write is
// swallowed and never blocks the timed call.
const MAX_CALL_TIMINGS = envInt('GHOSTBUS_TIMING_MAX_ENTRIES', 1000);
const SLOW_CALLS_FILE_NAME = 'ghostbus-slow-calls.jsonl';
// Where the slow-call JSONL log lives: an explicit opts.slowCallsFile wins;
// otherwise the file sits next to the store's data file. Returns null when
// there is no data file (MemoryStore) — persistence is then off.
function resolveSlowCallsFile(store, opts) {
  if (opts && typeof opts.slowCallsFile === 'string' && opts.slowCallsFile) return opts.slowCallsFile;
  if (store && typeof store.file === 'string' && store.file) return path.join(path.dirname(store.file), SLOW_CALLS_FILE_NAME);
  return null;
}
// Where migrated files' sidecar texts live (task #641): an explicit
// opts.sidecarsDir wins; otherwise <dirname of the store's data file>/sidecars.
// Derived from the data file path, never a hardcoded absolute path — the
// same convention resolveSlowCallsFile uses. Returns null when there is no
// data file (MemoryStore): a ref record there can still be listed and
// validated, but its text cannot be read back.
const SIDECARS_DIR_NAME = 'sidecars';
function resolveSidecarsDir(store, opts) {
  if (opts && typeof opts.sidecarsDir === 'string' && opts.sidecarsDir) return opts.sidecarsDir;
  if (store && typeof store.file === 'string' && store.file) return path.join(path.dirname(store.file), SIDECARS_DIR_NAME);
  return null;
}
// A migrated file record (task #641, written by #637's archive-cold-data.py):
// {ref, sha256, bytes, migratedAt} in place of text. `ref` is a bare sidecar
// filename — never a path — so a hostile snapshot cannot walk out of the
// sidecars directory via `../` or an absolute path. sha256 is the hex digest
// of the migrated UTF-8 bytes; bytes is their count; migratedAt is a string
// timestamp (optional: older writers may omit it).
const SIDECAR_REF_RE = /^[A-Za-z0-9._-]+$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;
function isFileRefRecord(f) {
  return !!f && typeof f === 'object' && !Array.isArray(f)
    && typeof f.ref === 'string' && SIDECAR_REF_RE.test(f.ref) && !f.ref.includes('..') && f.ref !== '.'
    && typeof f.sha256 === 'string' && SHA256_HEX_RE.test(f.sha256)
    && typeof f.bytes === 'number' && Number.isInteger(f.bytes) && f.bytes >= 0
    && (f.migratedAt === undefined || typeof f.migratedAt === 'string');
}
// A file entry as a history snapshot: the entry itself, without its own
// nested history. A migrated ref record is preserved as-is (not converted
// to a text entry or dropped); a plain text record yields exactly the
// {text, updatedBy, updatedAt} shape the history entries always had.
const asHistoryEntry = (f) => { const { history: _h, ...entry } = f; return entry; };
// Per-workspace quotas (v0.6.0). Operator knobs via env; `opts.limits` overrides per bus.
export const defaultLimits = () => ({
  maxTasks: envInt('GHOSTBUS_MAX_TASKS', 5000),
  maxFiles: envInt('GHOSTBUS_MAX_FILES', 1000),
  maxCommentsPerTask: envInt('GHOSTBUS_MAX_COMMENTS_PER_TASK', 500),
  maxAgents: envInt('GHOSTBUS_MAX_AGENTS', 200),
  maxFileBytes: envInt('GHOSTBUS_MAX_FILE_BYTES', 1_000_000),
  maxContextBytes: envInt('GHOSTBUS_MAX_CONTEXT_BYTES', 262_144),
});
const clone = (v) => JSON.parse(JSON.stringify(v));
// Untrusted numeric inputs (HTTP query params, MCP arguments, direct API
// callers) arrive as NaN, negatives, and absurd magnitudes, and raw
// slice(-n) arithmetic turns them into nonsense: limit=0 or NaN returned
// EVERYTHING (slice(-0) / slice(NaN) both mean "from the start"), limit=-1
// returned all-but-one (v0.5.5). Every list/read path clamps through here:
// non-finite -> the default, fractional -> floored, out-of-range -> the
// [0, max] bound; a clamped limit of 0 honestly means "return none".
// limit/offset strictness (task #644, bus_list_tasks pagination): clampLimit
// silently reinterprets bad input (limit=0/NaN used to mean "everything",
// v0.5.5), which is wrong for a paging API — a caller asking for page 2
// must never silently get page 1. pageInt therefore fails loudly: null /
// undefined means "absent" (the caller's default applies); anything else
// must be a finite integer >= 0. limit=0 is valid and means "return none".
const pageInt = (v, name, def) => {
  if (v === null || v === undefined) return def;
  if (typeof v !== 'number' || !Number.isFinite(v) || !Number.isInteger(v) || v < 0) {
    throw new Error(`${name} must be a non-negative integer (got ${String(v).slice(0, 40)})`);
  }
  return v;
};
const clampLimit = (v, def, max) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(0, Math.min(Math.floor(n), max));
};
const tailSlice = (arr, lim) => (lim > 0 ? arr.slice(-lim) : []);

function emptyState(workspace = {}) {
  return {
    workspace: {
      id: workspace.id || 'default',
      name: workspace.name || 'GhostBus Workspace',
      createdAt: now(),
    },
    seq: 0,          // event sequence
    msgSeq: 0,
    taskSeq: 0,
    agents: [],      // {name, role, capabilities, joinedAt, lastSeenAt, archived, archivedAt}
    messages: [],    // {id, from, to, channel, body, threadId, createdAt, readBy[]}
    tasks: [],       // {id, title, body, from, assignee, status, priority, ...}
    files: {},       // path -> {text, updatedBy, updatedAt}
    context: null,   // arbitrary shared object (must have .projects? no — free-form)
    events: [],      // {seq, type, actor, at, summary}
  };
}

export class MemoryStore {
  constructor() { this.state = null; }
  async load() { return this.state ? clone(this.state) : null; }
  async save(state) { this.state = clone(state); }
}

export class FileStore {
  constructor(file) { this.file = file; this.shared = true; this._chain = Promise.resolve(); }
  async load() {
    // v0.6.0: only "file does not exist" (or empty) means "no state yet". Any other
    // failure used to return null, so a corrupt/unreadable store was silently replaced
    // by an empty workspace on the next save — data loss. Now it fails loudly instead.
    let text;
    try { text = await fs.promises.readFile(this.file, 'utf8'); }
    catch (e) {
      if (e && e.code === 'ENOENT') return null;
      throw fail(`store unreadable: ${e && e.message}`, 'STORE_UNREADABLE');
    }
    if (!text.trim()) return null;
    try { return JSON.parse(text); }
    catch (e) { throw fail(`store is corrupt (not valid JSON): ${this.file} — refusing to overwrite it; restore from a backup or move the file aside`, 'STORE_CORRUPT'); }
  }
  async save(state) {
    // Serialize saves within this process, and give every save its own temp
    // file: two writers (this process or another sharing the same store
    // file) must never collide on one fixed '.tmp' name — the first rename
    // moves it away and the second save then fails ENOENT.
    const run = async () => {
      await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp.' + process.pid + '.' + Math.random().toString(36).slice(2, 10);
      try {
        // State files hold token hashes — owner-only (0600) from birth
        // (v0.5.3). The mode rides through the atomic rename; the chmod
        // covers filesystems/umasks that would otherwise widen it.
        await fs.promises.writeFile(tmp, JSON.stringify(state), { mode: 0o600 });
        await fs.promises.chmod(tmp, 0o600).catch(() => {});
        await fs.promises.rename(tmp, this.file); // atomic replace
      } finally {
        await fs.promises.unlink(tmp).catch(() => {});
      }
    };
    const p = this._chain.then(run, run);
    this._chain = p.catch(() => {});
    return p;
  }
}

// ---------- JournalStore (v0.7.0): the production-scale store ----------
//
// Why it exists: FileStore re-reads, re-parses, re-stringifies and rewrites
// the WHOLE state on every operation, so per-op cost is O(state size) and
// throughput collapses as a workspace grows. JournalStore is an OWNING
// store — exactly one process serves the workspace (the hosted server's
// model) — so it loads once, keeps state in memory, and makes each save
// O(change size) instead of O(state size):
//
// - `<file>` holds a full-state snapshot in the SAME raw JSON format
//   FileStore writes (plus one bookkeeping key, `_journalGen`, stripped
//   on load), so existing data files are valid snapshots as-is: pointing
//   JournalStore at a FileStore file migrates it in place, no conversion.
// - `<file>.journal` is an append-only log of per-save DELTA records
//   (added/patched/removed items by identity, changed scalars, file
//   put/del), each with a generation number and a checksum. A save
//   appends one small record instead of rewriting the state.
// - Load = snapshot + replay of the records after it. Replay stops at
//   the first torn, gapped or checksum-failing record — a crash mid-
//   append can only ever cost the in-flight operation, never earlier
//   acknowledged work (the same clean-prefix property the SIGKILL drill
//   pins for FileStore) — and the store then compacts to heal the tail.
// - Compaction rewrites the snapshot and restarts the journal when the
//   journal outgrows ~1 MB or ~1000 records. A crash between the two
//   renames is safe: replay skips records already folded into the
//   snapshot by generation number.
// - How a save stays cheap: the bus reports which top-level sections it
//   touched (GhostBus._touch, threaded into save() as a hint), and the
//   store caches the last durable state's per-section JSON — never a
//   second object tree — so a save serializes only the sections that
//   changed. Every 200 saves the hint is ignored and EVERYTHING is
//   diffed, so a section the bus ever failed to report still lands
//   within 200 operations; the suite's round-trip checks pin the hint
//   coverage directly. Events — append-only and never edited in place
//   in the core — take a shape-checked fast path inside hinted saves.
// - Durability: an append survives a process kill (page cache) exactly
//   like FileStore's rename survives it; surviving POWER loss needs the
//   fsync option (GHOSTBUS_JOURNAL_FSYNC=1), one fsync per save — the
//   same caveat class as FileStore, which never fsynced either.
// The trade, stated plainly: JournalStore is NOT multi-process. Two
// processes pointed at one workspace through it will diverge. Sharing a
// workspace file between processes stays FileStore's job (stdio + CLI +
// relay); the hosted server, which already serializes each workspace
// through one process, is the JournalStore deployment.
const JOURNAL_ARRAY_KEYS = { agents: 'name', messages: 'id', tasks: 'id', events: 'seq' };

/** Per-section JSON cache of one durable state: scalars by key, array
 *  items as parallel keys/JSON lists, files by key. Strings, not objects:
 *  diffing never re-serializes the old side, and there is no second state
 *  tree to keep in sync. */
function journalCacheOf(state) {
  const cache = { scalars: new Map(), arrays: new Map(), files: new Map() };
  if (!state) return cache;
  for (const k of Object.keys(state)) {
    if (k === 'files' || k in JOURNAL_ARRAY_KEYS) continue;
    cache.scalars.set(k, JSON.stringify(state[k]));
  }
  for (const [k, keyName] of Object.entries(JOURNAL_ARRAY_KEYS)) {
    const arr = Array.isArray(state[k]) ? state[k] : [];
    cache.arrays.set(k, {
      keys: arr.map(it => (it && typeof it === 'object' ? it[keyName] : undefined)),
      elems: arr.map(it => JSON.stringify(it)),
    });
  }
  for (const [k, v] of Object.entries(state.files || {})) cache.files.set(k, JSON.stringify(v));
  return cache;
}

function journalDiffArray(oldC, newArr, keyName, { fastPath = false } = {}) {
  const newKeys = newArr.map(it => (it && typeof it === 'object' ? it[keyName] : undefined));
  const newElems = newArr.map(it => JSON.stringify(it));
  const cache = { keys: newKeys, elems: newElems };
  const oldKeys = oldC.keys;
  const oldElems = oldC.elems;
  if (oldKeys.length === newKeys.length && oldElems.every((e, i) => e === newElems[i])) return { rec: null, cache };
  // Events fast path (hinted saves only): events are append-only and
  // never edited in place in the core, so a save may only trim a prefix
  // and append a tail. Shape-check by identity keys plus the boundary
  // elements; full diffs (restore, the periodic audit) never take it.
  if (fastPath && keyName === 'seq' && newKeys.length) {
    const t = oldKeys.indexOf(newKeys[0]);
    if (t >= 0) {
      const appended = newKeys.length - (oldKeys.length - t);
      if (appended >= 0) {
        const surv = oldKeys.length - t;
        let ok = true;
        for (let i = 0; i < surv && ok; i++) if (newKeys[i] !== oldKeys[t + i]) ok = false;
        if (ok && surv > 0 && (newElems[0] !== oldElems[t] || newElems[surv - 1] !== oldElems[oldKeys.length - 1])) ok = false;
        if (ok) {
          const d = {};
          if (t > 0) d.del = oldKeys.slice(0, t);
          if (appended > 0) d.add = newArr.slice(surv).map(clone);
          return { rec: Object.keys(d).length ? d : null, cache };
        }
      }
    }
  }
  const usable = (ks) => ks.every(k => k !== undefined && k !== null) && new Set(ks.map(String)).size === ks.length;
  if (!usable(oldKeys) || !usable(newKeys)) return { rec: { set: clone(newArr) }, cache };
  const newKeySet = new Set(newKeys.map(String));
  const oldIdx = new Map(oldKeys.map((k, i) => [String(k), i]));
  const del = oldKeys.filter(k => !newKeySet.has(String(k)));
  const add = [];
  const patch = {};
  for (let i = 0; i < newArr.length; i++) {
    const oi = oldIdx.get(String(newKeys[i]));
    if (oi === undefined) add.push(clone(newArr[i]));
    else if (oldElems[oi] !== newElems[i]) patch[String(newKeys[i])] = clone(newArr[i]);
  }
  // Reconstruction check: survivors in old order, then additions, must
  // reproduce the new order exactly — anything else (a reorder, a
  // restore with different shape) falls back to a full set.
  const expected = oldKeys.filter(k => newKeySet.has(String(k))).concat(add.map(it => it[keyName]));
  if (expected.map(String).join('\u0001') !== newKeys.map(String).join('\u0001')) return { rec: { set: clone(newArr) }, cache };
  const d = {};
  if (del.length) d.del = del;
  if (Object.keys(patch).length) d.patch = patch;
  if (add.length) d.add = add;
  return { rec: Object.keys(d).length ? d : null, cache };
}

function journalDiffFiles(oldMap, newFiles) {
  const cache = new Map();
  const put = {};
  const del = [];
  const newKeys = Object.keys(newFiles);
  for (const k of newKeys) {
    const j = JSON.stringify(newFiles[k]);
    cache.set(k, j);
    if (!oldMap.has(k) || oldMap.get(k) !== j) put[k] = clone(newFiles[k]);
  }
  for (const k of oldMap.keys()) if (!Object.prototype.hasOwnProperty.call(newFiles, k)) del.push(k);
  const changed = Object.keys(put).length + del.length;
  if (!changed) return { rec: null, cache };
  // Wholesale change (a restore, a mass delete): one set beats 500 puts.
  if (changed * 2 > Math.max(oldMap.size, newKeys.length, 1) + 2) return { rec: { set: clone(newFiles) }, cache };
  const d = {};
  if (del.length) d.del = del;
  if (Object.keys(put).length) d.put = put;
  return { rec: d, cache };
}

/** Scalars = every top-level key that is not an array section or files
 *  (workspace, the seq counters, context, any extra keys a restore
 *  carried). Always diffed: they are small, and the counters move on
 *  every operation. */
function journalDiffScalars(oldMap, state) {
  const cache = new Map();
  const s = {};
  const unset = [];
  const keys = new Set(oldMap.keys());
  for (const k of Object.keys(state)) if (k !== 'files' && !(k in JOURNAL_ARRAY_KEYS)) keys.add(k);
  for (const k of keys) {
    if (!Object.prototype.hasOwnProperty.call(state, k)) { unset.push(k); continue; }
    const j = JSON.stringify(state[k]);
    cache.set(k, j);
    if (oldMap.get(k) !== j) s[k] = clone(state[k]);
  }
  const rec = {};
  if (Object.keys(s).length) rec.s = s;
  if (unset.length) rec.unset = unset;
  return { rec: Object.keys(rec).length ? rec : null, cache };
}

function journalApplyRecord(state, rec) {
  if (Array.isArray(rec.unset)) for (const k of rec.unset) delete state[k];
  if (rec.s) for (const [k, v] of Object.entries(rec.s)) state[k] = clone(v);
  if (rec.a) {
    for (const [k, d] of Object.entries(rec.a)) {
      const keyName = JOURNAL_ARRAY_KEYS[k];
      if (!keyName || !Array.isArray(state[k])) continue;
      if (d.set) { state[k] = clone(d.set); continue; }
      let arr = state[k];
      if (Array.isArray(d.del)) { const delSet = new Set(d.del.map(String)); arr = arr.filter(it => !delSet.has(String(it && it[keyName]))); }
      if (d.patch) {
        const idx = new Map(arr.map((it, i) => [String(it && it[keyName]), i]));
        for (const [pk, v] of Object.entries(d.patch)) { const i = idx.get(pk); if (i !== undefined) arr[i] = clone(v); }
      }
      if (Array.isArray(d.add)) arr.push(...clone(d.add));
      state[k] = arr;
    }
  }
  if (rec.f) {
    if (rec.f.set) state.files = clone(rec.f.set);
    else {
      if (!state.files || typeof state.files !== 'object') state.files = {};
      if (Array.isArray(rec.f.del)) for (const k of rec.f.del) delete state.files[k];
      if (rec.f.put) for (const [k, v] of Object.entries(rec.f.put)) state.files[k] = clone(v);
    }
  }
}

const journalRecordSum = (payload) => sha256(JSON.stringify(payload)).slice(0, 16);
function journalRecordPayload(rec) {
  const payload = { v: 1, gen: rec.gen };
  if (rec.s) payload.s = rec.s;
  if (rec.unset) payload.unset = rec.unset;
  if (rec.a) payload.a = rec.a;
  if (rec.f) payload.f = rec.f;
  return payload;
}

export class JournalStore {
  constructor(file, opts = {}) {
    this.file = file;
    this.journalFile = file + '.journal';
    this.shared = false; // owning store: state is loaded once, never re-read per op
    this._chain = Promise.resolve();
    this._cache = null;        // per-section JSON of the last durable state (null until first load/save)
    this._loadedState = null;  // the state as loaded (repeat loads return clones of it)
    this._gen = 0;             // generation of the last durable state
    this._loaded = false;
    this._journalStarted = false;
    this._journalBytes = 0;    // journal bytes since the last snapshot
    this._records = 0;         // records since the last snapshot
    this._sinceAudit = 0;      // saves since the last full (hint-free) diff
    this._auditEvery = opts.auditEvery || 200;
    this._fsync = !!opts.fsync || process.env.GHOSTBUS_JOURNAL_FSYNC === '1';
    this._compactBytes = opts.compactBytes || 1_000_000;
    this._compactRecords = opts.compactRecords || 1000;
  }

  async load() {
    const p = this._chain.then(() => this._load(), () => this._load());
    this._chain = p.catch(() => {});
    return p;
  }

  async _load() {
    if (this._loaded) return this._loadedState ? clone(this._loadedState) : null;
    // Snapshot: same posture as FileStore — only a missing/empty file
    // means "no state yet"; a corrupt one fails loudly, never resets.
    let snapState = null;
    let snapGen = 0;
    let snapText = null;
    try { snapText = await fs.promises.readFile(this.file, 'utf8'); }
    catch (e) {
      if (!(e && e.code === 'ENOENT')) throw fail(`store unreadable: ${e && e.message}`, 'STORE_UNREADABLE');
    }
    if (snapText && snapText.trim()) {
      try { snapState = JSON.parse(snapText); }
      catch { throw fail(`store is corrupt (not valid JSON): ${this.file} — refusing to overwrite it; restore from a backup or move the file aside`, 'STORE_CORRUPT'); }
      if (snapState && typeof snapState._journalGen === 'number') { snapGen = snapState._journalGen; delete snapState._journalGen; }
    }
    let journalText = '';
    try { journalText = await fs.promises.readFile(this.journalFile, 'utf8'); }
    catch (e) {
      if (!(e && e.code === 'ENOENT')) throw fail(`store unreadable: ${e && e.message}`, 'STORE_UNREADABLE');
    }
    let state = snapState;
    let gen = snapGen;
    let torn = false;
    if (journalText) {
      const lines = journalText.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim()) continue;
        let rec;
        try { rec = JSON.parse(line); } catch { torn = true; break; }
        if (i === 0 && rec && rec.v === 1 && typeof rec.base === 'number' && rec.gen === undefined) continue; // journal header
        if (!rec || typeof rec.gen !== 'number') { torn = true; break; }
        if (rec.gen <= gen) continue; // already folded into the snapshot (crash mid-compaction)
        if (rec.gen !== gen + 1) { torn = true; break; } // a gap: stop at the last whole record
        if (rec.sum !== journalRecordSum(journalRecordPayload(rec))) { torn = true; break; }
        if (!state) throw fail(`store is corrupt (journal has records but no snapshot): ${this.file} — restore from a backup`, 'STORE_CORRUPT');
        journalApplyRecord(state, rec);
        gen = rec.gen;
      }
    }
    this._loadedState = state ? clone(state) : null;
    this._cache = state ? journalCacheOf(state) : null;
    this._gen = gen;
    this._loaded = true;
    this._journalStarted = journalText.length > 0;
    this._journalBytes = Buffer.byteLength(journalText);
    this._records = Math.max(0, gen - snapGen);
    // Heal a torn tail immediately: fold the replayed prefix into a fresh
    // snapshot so the bad bytes are gone before the next save appends.
    if (torn && state) await this._compact(state);
    return state ? clone(state) : null;
  }

  async _compact(state) {
    await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
    const snapTmp = this.file + '.tmp.' + process.pid + '.' + Math.random().toString(36).slice(2, 10);
    try {
      await fs.promises.writeFile(snapTmp, JSON.stringify({ ...clone(state), _journalGen: this._gen }), { mode: 0o600 });
      await fs.promises.chmod(snapTmp, 0o600).catch(() => {});
      await fs.promises.rename(snapTmp, this.file);
    } finally { await fs.promises.unlink(snapTmp).catch(() => {}); }
    const jTmp = this.journalFile + '.tmp.' + process.pid + '.' + Math.random().toString(36).slice(2, 10);
    try {
      await fs.promises.writeFile(jTmp, JSON.stringify({ v: 1, base: this._gen }) + '\n', { mode: 0o600 });
      await fs.promises.chmod(jTmp, 0o600).catch(() => {});
      await fs.promises.rename(jTmp, this.journalFile);
    } finally { await fs.promises.unlink(jTmp).catch(() => {}); }
    this._journalStarted = true;
    this._journalBytes = 0;
    this._records = 0;
  }

  /** save(state, hint?) — hint = {dirty: Set<section>, full: bool} from
   *  the bus (see GhostBus._touch). Stores without a hinting caller (a
   *  direct API user) simply get a full diff every save. */
  async save(state, hint) {
    const run = async () => {
      if (!this._loaded) await this._load();
      if (!this._cache) {
        // First durable write for a fresh workspace: lay down the
        // snapshot; deltas journal from the next save on.
        this._cache = journalCacheOf(state);
        this._gen = 0;
        await this._compact(state);
        return;
      }
      this._sinceAudit += 1;
      const full = !hint || !(hint.dirty instanceof Set) || !!hint.full || this._sinceAudit >= this._auditEvery;
      if (full) this._sinceAudit = 0;
      const dirty = full ? null : hint.dirty;
      const rec = {};
      const sc = journalDiffScalars(this._cache.scalars, state);
      if (sc.rec) { if (sc.rec.s) rec.s = sc.rec.s; if (sc.rec.unset) rec.unset = sc.rec.unset; }
      const a = {};
      const newArrayCaches = new Map();
      for (const [k, keyName] of Object.entries(JOURNAL_ARRAY_KEYS)) {
        if (!full && !dirty.has(k)) continue;
        const d = journalDiffArray(this._cache.arrays.get(k) || { keys: [], elems: [] }, Array.isArray(state[k]) ? state[k] : [], keyName, { fastPath: !full });
        newArrayCaches.set(k, d.cache);
        if (d.rec) a[k] = d.rec;
      }
      if (Object.keys(a).length) rec.a = a;
      let newFilesCache = null;
      if (full || dirty.has('files')) {
        const d = journalDiffFiles(this._cache.files, state.files || {});
        newFilesCache = d.cache;
        if (d.rec) rec.f = d.rec;
      }
      const commitCaches = () => {
        this._cache.scalars = sc.cache;
        for (const [k, c] of newArrayCaches) this._cache.arrays.set(k, c);
        if (newFilesCache) this._cache.files = newFilesCache;
      };
      if (!Object.keys(rec).length) { commitCaches(); return; } // nothing durable changed — append nothing
      this._gen += 1;
      const payload = { v: 1, gen: this._gen, ...rec };
      const line = JSON.stringify({ ...payload, sum: journalRecordSum(payload) }) + '\n';
      let out = line;
      if (!this._journalStarted) out = JSON.stringify({ v: 1, base: this._gen - 1 }) + '\n' + line;
      await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
      await fs.promises.appendFile(this.journalFile, out, { mode: 0o600 });
      if (!this._journalStarted) await fs.promises.chmod(this.journalFile, 0o600).catch(() => {});
      this._journalStarted = true;
      if (this._fsync) {
        const fh = await fs.promises.open(this.journalFile, 'a');
        try { await fh.sync(); } finally { await fh.close(); }
      }
      commitCaches();
      this._journalBytes += Buffer.byteLength(out);
      this._records += 1;
      if (this._journalBytes > this._compactBytes || this._records > this._compactRecords) {
        await this._compact(state);
        this._cache = journalCacheOf(state);
      }
    };
    const p = this._chain.then(run, run);
    this._chain = p.catch(() => {});
    return p;
  }
}

export class GhostBus {
  constructor(store, workspace = {}, opts = {}) {
    this.store = store;
    this.workspaceInfo = workspace;
    this.state = null;
    // When true, every act by an agent that holds a token must present it.
    // Registration issues the token once; only its sha256 is stored.
    this.requireTokens = !!opts.requireTokens;
    this.limits = { ...defaultLimits(), ...(opts.limits || {}) };
    this.listeners = new Set(); // live event subscribers (SSE relay)
    // Sections mutated since the last save (v0.7.0): reported to the
    // store as a save hint so a diffing store (JournalStore) only
    // serializes what changed. Stores that ignore the hint (MemoryStore,
    // FileStore) are unaffected. _restore sets _dirtyFull: its save must
    // diff everything. A failed save restores the hint (see _save).
    this._dirty = new Set();
    this._dirtyFull = false;
    // Read indexes (v0.7.0): id -> object maps for messages and tasks,
    // so hot lookups (thread root, task claim/complete, blockedBy
    // checks) are O(1) instead of array scans as history accumulates.
    // Derived state only: rebuilt wholesale by _init whenever a shared
    // store reloads the state tree (local transports) and by _restore;
    // maintained incrementally on the owning-store path (hosted), where
    // _init never reloads. The arrays remain the source of truth.
    this._msgById = new Map();
    this._taskById = new Map();
    // Mutation mutex (v0.5.1): a promise chain serializing every public
    // operation's load -> mutate -> save cycle on THIS instance. Without it,
    // concurrent calls interleave their cycles against the shared store and
    // silently lose each other's updates (one op's reload discards another's
    // not-yet-saved state). The AsyncLocalStorage marker makes the chain
    // reentrant: public methods that call other public methods (updateCapsule
    // -> getCapsule, restore -> status, heartbeat -> listAgents) run inline
    // instead of deadlocking on their own queue.
    this._chain = Promise.resolve();
    this._als = new AsyncLocalStorage();
    // In-memory ring buffer of per-MCP-call timings (v0.7.1). Process-local
    // only: never persisted, never part of the state/snapshot format.
    this._callTimings = [];
    // Persistence for the timing ring (task #633, v0.7.2): the same entries
    // are appended to a JSONL file and reloaded at startup, so the history
    // survives a restart. opts.maxCallTimings is a test seam (the env var
    // above is the operator knob); opts.slowCallsFile overrides the log
    // location. No file path (e.g. MemoryStore) means memory-only mode.
    this._maxCallTimings = Number.isFinite(opts.maxCallTimings) && opts.maxCallTimings >= 1 ? Math.floor(opts.maxCallTimings) : MAX_CALL_TIMINGS;
    this._slowCallsFile = resolveSlowCallsFile(store, opts);
    this._slowCallsLoaded = false;
    this._slowCallsFileLines = 0;
    // Sidecar directory for migrated (ref) file records (task #641).
    this._sidecarsDir = resolveSidecarsDir(store, opts);
  }

  /**
   * Run `fn` inside this bus's serialized section. Callers queue FIFO on the
   * promise chain; a throwing operation still releases the chain (finally),
   * so one failure can never wedge the bus. Scope: per Bus instance, in this
   * process — it cannot span processes sharing one store file (each op there
   * is still a single atomic read-modify-write) nor serverless invocations.
   */
  async _serialized(fn, tool = null) {
    // Reentrant call (a public method calling another public method, e.g.
    // updateCapsule -> getCapsule): runs inline, untimed — the outermost
    // timed call already covers the whole operation, so nested calls are
    // never double-counted.
    if (this._als.getStore() === this) return fn();
    const prev = this._chain;
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    this._chain = prev.then(() => gate);
    await prev;
    const start = tool ? performance.now() : 0;
    try {
      return await this._als.run(this, fn);
    } finally {
      if (tool) this._recordTiming(tool, performance.now() - start);
      release();
    }
  }

  /** Append one timing entry; drop the oldest once the buffer is full.
   *  Every entry is also appended to the JSONL log (task #633) so the
   *  history survives a restart. A failed log write must never break or
   *  delay the timed call — _persistTiming swallows all errors. */
  _recordTiming(tool, ms) {
    const entry = { tool, ms: Math.round(ms * 1000) / 1000, at: new Date().toISOString() };
    this._callTimings.push(entry);
    if (this._callTimings.length > this._maxCallTimings) {
      this._callTimings.splice(0, this._callTimings.length - this._maxCallTimings);
    }
    this._persistTiming(entry);
  }

  /** Append one entry to the JSONL log. Best-effort by design: any failure
   *  (missing directory, permissions, a path that is a directory) is
   *  swallowed — the in-memory record already happened and the call that
   *  is being timed must not fail because its log line could not be
   *  written. The file is rotated back down to the buffer when it grows
   *  past twice the cap, so it stays bounded between restarts. */
  _persistTiming(entry) {
    if (!this._slowCallsFile) return;
    try {
      fs.appendFileSync(this._slowCallsFile, JSON.stringify(entry) + '\n');
      this._slowCallsFileLines += 1;
      if (this._slowCallsFileLines > this._maxCallTimings * 2) this._rewriteSlowCallsFile();
    } catch { /* never block the timed call */ }
  }

  /** Read the JSONL log back into the ring buffer (once, at startup).
   *  Malformed lines are skipped, never fatal: a torn last line from a
   *  crash mid-append, or a hand-edited file, must not stop the bus from
   *  starting. Only the most recent entries up to the cap are kept; when
   *  the file held more, it is compacted back down to them. A missing or
   *  unreadable file simply means memory-only mode — start empty. */
  _loadSlowCalls() {
    if (!this._slowCallsFile) return;
    let text;
    try { text = fs.readFileSync(this._slowCallsFile, 'utf8'); } catch { return; }
    const entries = [];
    let lines = 0;
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      lines += 1;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (!e || typeof e !== 'object') continue;
      if (typeof e.tool !== 'string' || !e.tool) continue;
      if (typeof e.ms !== 'number' || !Number.isFinite(e.ms)) continue;
      if (typeof e.at !== 'string' || Number.isNaN(Date.parse(e.at))) continue;
      entries.push({ tool: e.tool, ms: e.ms, at: e.at });
    }
    this._slowCallsFileLines = lines;
    this._callTimings = entries.slice(-this._maxCallTimings);
    if (entries.length > this._callTimings.length) this._rewriteSlowCallsFile();
  }

  /** Rewrite the JSONL log from the current buffer (compaction/rotation).
   *  Best-effort: any failure is swallowed, the buffer is unaffected.
   *  Assumes a single owning process for this file — the same assumption
   *  JournalStore makes for its data file. */
  _rewriteSlowCallsFile() {
    if (!this._slowCallsFile) return;
    try {
      const text = this._callTimings.map((e) => JSON.stringify(e)).join('\n');
      fs.writeFileSync(this._slowCallsFile, text ? text + '\n' : '');
      this._slowCallsFileLines = this._callTimings.length;
    } catch { /* best-effort only */ }
  }

  /** Read-only query: the slowest recent MCP calls, slowest first.
   *  Pure in-memory read — deliberately NOT run through _serialized and
   *  never timed itself, so it stays available (and adds no entries) even
   *  while the bus is busy with slow calls. Returns copies; mutating the
   *  result cannot corrupt the buffer. `minMs` filters to slow calls only.
   *  Wire as an MCP tool with one line in the server's callTool switch
   *  (e.g. case 'bus_slow_calls': return { calls: bus.slowCalls(args) }).
   *  Task #633: the buffer read here is restored from the JSONL log at
   *  startup, so entries recorded before a restart are included; the
   *  ordering (slowest first) and limit/minMs behaviour are unchanged. */
  slowCalls({ limit = 10, minMs = 0 } = {}) {
    const lim = clampLimit(limit, 10, 100);
    const floor = Number.isFinite(Number(minMs)) ? Math.max(0, Number(minMs)) : 0;
    return this._callTimings
      .filter((e) => e.ms >= floor)
      .sort((a, b) => b.ms - a.ms)
      .slice(0, lim)
      .map((e) => ({ ...e }));
  }

  /** Subscribe to provenance events as they happen. Returns an unsubscribe fn. */
  onEvent(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  async init() { return this._serialized(() => this._init()); }
  async _init() {
    // Task #633: restore the slow-call history from the JSONL log once per
    // process, before anything else — a fresh bus after a restart then sees
    // the same history the previous process recorded.
    if (!this._slowCallsLoaded) { this._slowCallsLoaded = true; this._loadSlowCalls(); }
    // Shared (file) stores are re-read on every call: several processes
    // (stdio servers, the CLI, a relay) can then share ONE workspace file
    // and actually see each other's writes. Each mutation is a fresh
    // read-modify-write with an atomic replace, so the race window is a
    // single operation. Memory stores skip the reload.
    if (this.state && !this.store.shared) return this;
    const loaded = await this.store.load();
    if (loaded) { this.state = loaded; this._rebuildIndexes(); }
    else if (!this.state) { this.state = emptyState(this.workspaceInfo); this._rebuildIndexes(); }
    return this;
  }

  _rebuildIndexes() {
    this._msgById = new Map(this.state.messages.map(m => [m.id, m]));
    this._taskById = new Map(this.state.tasks.map(t => [t.id, t]));
  }

  _touch(...sections) { for (const s of sections) this._dirty.add(s); }

  async _save() {
    const hint = { dirty: new Set(this._dirty), full: this._dirtyFull };
    this._dirty.clear();
    this._dirtyFull = false;
    try { await this.store.save(this.state, hint); }
    catch (e) {
      // The mutation did not land durably: hand the hint back so the next
      // save still knows these sections changed.
      for (const s of hint.dirty) this._dirty.add(s);
      if (hint.full) this._dirtyFull = true;
      throw e;
    }
  }

  _event(type, actor, summary, meta = {}) {
    this._touch('events');
    this.state.seq += 1;
    const ev = { seq: this.state.seq, type, actor: actor || 'system', at: now(), summary, ...meta };
    this.state.events.push(ev);
    if (this.state.events.length > 5000) this.state.events.splice(0, this.state.events.length - 5000);
    for (const fn of this.listeners) { try { fn(clone(ev)); } catch { /* a dead listener never breaks the bus */ } }
  }

  _agent(name) { return this.state.agents.find(a => a.name === name) || null; }

  // Forbidden-attempt counting (task #976): the approve / cancel / archive
  // gates record one 'forbidden.attempt' event in the existing events stream
  // before refusing, so the console overview can count overreach attempts.
  // The summary carries ONLY the caller, the tool name (approve / cancel /
  // archive), the target task id or member name, and the time — never a task
  // title/body or any token. The event is persisted through the normal
  // _touch('events') (inside _event) + _save() path, like every other event,
  // so it survives a restart. Recording is best-effort by design: if
  // recording or saving fails, the original FORBIDDEN is still thrown —
  // a counting failure must never mask the refusal, change its error, or
  // let the call through. The refusal itself is unchanged: the target task
  // is not mutated and no task is created. This method always throws.
  async _rejectForbidden(caller, tool, target, message) {
    try {
      const at = now();
      // The approve/archive gates run before target lookup, so the target
      // string is caller-supplied: only a plain task id / member name may
      // enter the summary, anything else is recorded as unknown.
      const safeTarget = /^(task #\d+|agent [a-zA-Z0-9][a-zA-Z0-9._-]{0,63})$/.test(target)
        ? target : 'unknown target';
      this._event('forbidden.attempt', caller,
        `${caller} forbidden ${tool} attempt on ${safeTarget} at ${at}`,
        { tool, target: safeTarget, at });
      await this._save();
    } catch { /* counting failure: still throw the original FORBIDDEN below */ }
    throw fail(message, 'FORBIDDEN');
  }

  // ---- direct-message visibility (v0.6.0) ----
  // With tokens enforced, an agent's identity is only proven by its token. Read paths that
  // return message content (search, thread, sync, events, SSE, long-poll) used to ignore
  // identity and exposed every agent's direct messages to any key-holder. When enforced,
  // `viewer` is the verified agent name, or null (unproven: broadcasts only). When tokens
  // are NOT enforced there is no identity to protect, so viewer is undefined = no filtering.
  _viewerOf(agent, token) {
    if (!this.requireTokens) return undefined;
    const a = agent ? this._agent(String(agent)) : null;
    if (!a) return null;
    if (!a.tokenHash) return a.name;
    return token && hashEqHex(sha256(token), a.tokenHash) ? a.name : null;
  }
  _canSee(m, viewer) { return viewer === undefined || m.to === '*' || m.to === viewer || m.from === viewer; }
  _redactEvent(ev, viewer) {
    if (viewer === undefined || ev.type !== 'message.send' || ev.to === '*' || ev.to === viewer || ev.actor === viewer) return ev;
    const { excerpt, ...rest } = ev; return rest;
  }
  /** True when `token` proves `name` (always true on a non-enforcing bus). */
  async verifyAgent(name, token = null) { await this.init(); return this._viewerOf(name, token) !== null; }
  /** Strip DM excerpts the agent may not read (no-op unless tokens are enforced). Sync; for SSE/long-poll. */
  redactEvent(ev, agent) { return this.requireTokens ? this._redactEvent(ev, agent) : ev; }

  _publicAgent(a) {
    const { tokenHash, ...pub } = a;
    // archived/archivedAt are normalised here so records written before
    // archiving existed (no such fields) still read as not archived.
    return { ...pub, archived: !!a.archived, archivedAt: a.archivedAt ?? null, online: Date.now() - Date.parse(a.lastSeenAt) < 120_000, hasToken: !!tokenHash };
  }

  _existsAgent(name) {
    const a = this._agent(name);
    if (!a) throw Object.assign(new Error(`agent not registered: ${name}`), { code: 'UNKNOWN_AGENT' });
    return a;
  }

  _requireAgent(name, token) {
    const a = this._agent(name);
    if (!a) throw Object.assign(new Error(`agent not registered: ${name}`), { code: 'UNKNOWN_AGENT' });
    if (this.requireTokens && a.tokenHash) {
      if (!token || !hashEqHex(sha256(token), a.tokenHash)) {
        throw Object.assign(new Error(`agent token required or wrong for: ${name}`), { code: 'AGENT_AUTH' });
      }
    }
    a.lastSeenAt = now();
    this._touch('agents'); // presence is state too: a diffing store must see it
    return a;
  }

  // ---------- agents ----------
  async registerAgent(...args) { return this._serialized(() => this._registerAgent(...args), 'bus_register'); }
  async _registerAgent({ name, role = '', capabilities = [], token = null }) {
    await this.init();
    if (!name || typeof name !== 'string') throw new Error('agent name required');
    name = name.trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(name)) throw new Error('agent name: letters, digits, . _ - only (max 64)');
    const existing = this._agent(name);
    if (existing) {
      // In token mode, changing a registered identity requires its token.
      if (this.requireTokens && existing.tokenHash && (role || (Array.isArray(capabilities) && capabilities.length))) {
        this._requireAgent(name, token);
      }
      existing.role = role ? String(role).slice(0, 200) : existing.role;
      if (Array.isArray(capabilities) && capabilities.length) existing.capabilities = capabilities.map(String).slice(0, 32);
      existing.lastSeenAt = now();
      this._touch('agents');
      this._event('agent.rejoin', name, `${name} rejoined`);
      await this._save();
      return { agent: this._publicAgent(existing), rejoined: true };
    }
    if (this.state.agents.length >= this.limits.maxAgents) throw fail(`agent quota reached (max ${this.limits.maxAgents} per workspace)`, 'QUOTA');
    const rawToken = crypto.randomBytes(24).toString('hex');
    const agent = { name, role: String(role).slice(0, 200), capabilities: Array.isArray(capabilities) ? capabilities.map(String).slice(0, 32) : [], joinedAt: now(), lastSeenAt: now(), archived: false, archivedAt: null, tokenHash: sha256(rawToken) };
    this.state.agents.push(agent);
    this._touch('agents');
    this._event('agent.join', name, `${name} joined (${agent.role || 'no role'})`);
    await this._save();
    // The raw token is returned ONCE, here. Only its hash is ever stored.
    return { agent: this._publicAgent(agent), rejoined: false, token: rawToken, tokenNote: 'Store this token — it is shown once and only its hash is kept. Present it as `token` (tools) or x-agent-token (HTTP) when the bus runs with requireTokens.' };
  }

  async rotateAgentToken(...args) { return this._serialized(() => this._rotateAgentToken(...args), 'bus_rotate_token'); }
  async _rotateAgentToken({ name, token = null }) {
    await this.init();
    const a = this._requireAgent(name, token);
    const rawToken = crypto.randomBytes(24).toString('hex');
    a.tokenHash = sha256(rawToken);
    this._event('agent.token_rotate', name, `${name} rotated its agent token`);
    await this._save();
    return { agent: this._publicAgent(a), token: rawToken, tokenNote: 'New token — the old one no longer works. Shown once.' };
  }

  /**
   * Operator recovery (v0.6.0): issue a fresh token for an agent WITHOUT presenting the old
   * one — for an agent that lost its token on an enforcing bus. Deliberately not an MCP tool
   * and not on the agent-facing REST surface: reachable only by the CLI (store-file access)
   * and the hosted admin API (admin key). The old token dies immediately; the event is logged.
   */
  async operatorResetAgentToken(...args) { return this._serialized(() => this._operatorResetAgentToken(...args)); }
  async _operatorResetAgentToken({ name }) {
    await this.init();
    const a = this._agent(String(name || ''));
    if (!a) throw Object.assign(new Error(`agent not registered: ${name}`), { code: 'UNKNOWN_AGENT' });
    const rawToken = crypto.randomBytes(24).toString('hex');
    a.tokenHash = sha256(rawToken);
    this._touch('agents'); // no _requireAgent on this path — name the section explicitly
    this._event('agent.token_reset', 'operator', `operator reset the agent token for ${a.name}`);
    await this._save();
    return { agent: this._publicAgent(a), token: rawToken, tokenNote: 'New token — the old one no longer works. Shown once.' };
  }

  async heartbeat(...args) { return this._serialized(() => this._heartbeat(...args), 'bus_heartbeat'); }
  async _heartbeat({ name, token = null }) {
    await this.init();
    const a = this._requireAgent(name, token);
    await this._save(); // heartbeats must persist lastSeenAt, or presence never lands on disk
    return { agent: this._publicAgent(a), agents: await this.listAgents() };
  }

  async listAgents(...args) { return this._serialized(() => this._listAgents(...args), 'bus_agents'); }
  async _listAgents({ includeArchived = false } = {}) {
    await this.init();
    const agents = includeArchived ? this.state.agents : this.state.agents.filter(a => !a.archived);
    return agents.map(a => this._publicAgent(a));
  }

  // ---------- agent archiving ----------
  // Archiving hides a member from the default roster; it deletes nothing:
  // tasks and messages that name the member stay readable. Only the
  // coordinator (role 'coordinator') may archive / unarchive.
  async archiveAgent(...args) { return this._serialized(() => this._archiveAgent(...args)); }
  async _archiveAgent({ agent, target, archived = true, token = null }) {
    await this.init();
    const caller = this._requireAgent(agent, token);
    if (caller.role !== 'coordinator') await this._rejectForbidden(agent, 'archive', `agent ${target}`, `only the coordinator can archive agents (caller ${agent} has role ${caller.role || 'agent'})`);
    const a = this._existsAgent(target);
    const want = !!archived;
    a.archived = want;
    a.archivedAt = want ? now() : null;
    this._touch('agents');
    this._event(want ? 'agent.archive' : 'agent.unarchive', agent, want ? `${a.name} archived` : `${a.name} unarchived`);
    await this._save();
    return { agent: this._publicAgent(a) };
  }

  // ---------- messages ----------
  async sendMessage(...args) { return this._serialized(() => this._sendMessage(...args), 'bus_send'); }
  async _sendMessage({ from, to = '*', body, channel = 'general', threadId = null, urgency = null, token = null }) {
    await this.init();
    this._requireAgent(from, token);
    if (to !== '*') this._existsAgent(to);
    if (!body || !String(body).trim()) throw new Error('message body required');
    // Urgency is optional and defaults to 'normal'. An illegal value is
    // rejected here, before any state is touched, so it never lands on disk.
    const urg = urgency == null ? 'normal' : String(urgency).toLowerCase();
    if (urg !== 'normal' && urg !== 'urgent') throw new Error(`urgency must be "normal" or "urgent" (got ${JSON.stringify(String(urgency).slice(0, 40))})`);
    // Urgency privilege (#210): only the coordinator (chovy) may send
    // urgent messages. Anyone else sending urgent is downgraded to
    // normal (not rejected), so the message still lands.
    const effectiveUrg = from !== 'chovy' && urg === 'urgent' ? 'normal' : urg;
    this.state.msgSeq += 1;
    // threadId names a message id; anything that isn't a positive finite
    // number (an object used to land here as NaN, invisible to thread()
    // until a reload quietly rewrote it to null) is simply "no thread".
    const tid = Number(threadId);
    const msg = {
      id: this.state.msgSeq, from, to, channel: String(channel).slice(0, 64),
      body: String(body), threadId: Number.isFinite(tid) && tid >= 1 ? Math.floor(tid) : null,
      urgency: effectiveUrg,
      createdAt: now(), readBy: [from],
    };
    this.state.messages.push(msg);
    this._msgById.set(msg.id, msg);
    this._touch('messages');
    if (this.state.messages.length > 10000) {
      const removed = this.state.messages.splice(0, this.state.messages.length - 10000);
      for (const m of removed) this._msgById.delete(m.id);
    }
    this._event('message.send', from, `${from} -> ${to} (#${msg.id})`, { to, channel: msg.channel, messageId: msg.id, urgency: msg.urgency, excerpt: msg.body.slice(0, 280) });
    await this._save();
    return clone(msg);
  }

  /** Messages visible to `agent`: addressed to it, broadcast, or sent by it. Unread-first filtering optional. */
  async inbox(...args) { return this._serialized(() => this._inbox(...args), 'bus_inbox'); }
  async _inbox(agentName, { unreadOnly = false, limit = 50, markRead = true, urgentOnly = false, since = null, token = null } = {}) {
    await this.init();
    this._requireAgent(agentName, token);
    // The inbox is the latest `limit` matching messages: scan from the
    // newest end and stop once the page is full, instead of filtering
    // the whole history on every read (v0.7.0). The collected set is
    // exactly filter(...)+tailSlice(...) — same messages, same order.
    // `since` (a message id) narrows the scan to messages with an id
    // greater than it, so a client can poll/page for what arrived after
    // its last read; without it the scan is exactly as before. A
    // non-numeric or < 1 `since` is treated as absent.
    const lim = clampLimit(limit, 50, 500);
    const sinceId = since == null ? null : Math.floor(Number(since));
    const hasSince = Number.isFinite(sinceId) && sinceId >= 1;
    const all = this.state.messages;
    const picked = [];
    for (let i = all.length - 1; i >= 0 && picked.length < lim; i--) {
      const m = all[i];
      if (!(m.to === agentName || m.to === '*' || m.from === agentName)) continue;
      if (unreadOnly && m.readBy.includes(agentName)) continue;
      if (hasSince && m.id <= sinceId) continue;
      picked.push(m);
    }
    let msgs = picked.reverse();
    // Urgency ordering: urgent messages first, newest first inside each
    // urgency group. Messages stored before urgency existed have no field
    // and count as 'normal'; they are never backfilled on disk.
    const urgOf = (m) => (m.urgency === 'urgent' ? 'urgent' : 'normal');
    if (urgentOnly) msgs = msgs.filter((m) => urgOf(m) === 'urgent');
    msgs.sort((a, b) => (urgOf(a) === urgOf(b) ? 0 : urgOf(a) === 'urgent' ? -1 : 1)
      || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));
    if (markRead) {
      let changed = false;
      for (const m of msgs) if (!m.readBy.includes(agentName)) { m.readBy.push(agentName); changed = true; }
      if (changed) { this._touch('messages'); await this._save(); }
    }
    // Every returned message carries urgency; legacy ones read as 'normal'.
    return clone(msgs).map((m) => ({ ...m, urgency: urgOf(m) }));
  }

  async thread(...args) { return this._serialized(() => this._thread(...args), 'bus_thread'); }
  async _thread(id, { agent = null, token = null } = {}) {
    await this.init();
    const viewer = this._viewerOf(agent, token);
    const root = this._msgById.get(Number(id));
    if (!root || !this._canSee(root, viewer)) throw fail(`message not found: ${id}`, 'NOT_FOUND');
    return clone(this.state.messages.filter(m => (m.id === root.id || m.threadId === root.id) && this._canSee(m, viewer)));
  }

  // ---------- tasks ----------
  async createTask(...args) { return this._serialized(() => this._createTask(...args), 'bus_create_task'); }
  async _createTask({ from, title, body = '', assignee = null, priority = 'normal', needsApproval = false, blockedBy = [], token = null }) {
    await this.init();
    this._requireAgent(from, token);
    if (assignee) this._existsAgent(assignee);
    if (!title || !String(title).trim()) throw new Error('task title required');
    // Reject unknown priorities instead of silently downgrading them (e.g. "high" used to become "normal").
    const prio = priority == null ? 'normal' : String(priority).toLowerCase();
    if (prio !== 'normal' && prio !== 'urgent') throw new Error(`priority must be "normal" or "urgent" (got ${JSON.stringify(String(priority).slice(0, 40))})`);
    const deps = Array.isArray(blockedBy) ? blockedBy.map(Number).filter(n => n >= 1) : [];
    for (const b of deps) if (!this.state.tasks.some(t => t.id === b)) throw new Error(`blocker task not found: ${b}`);
    this._makeRoomForTask(deps);
    this.state.taskSeq += 1;
    const task = {
      id: this.state.taskSeq, title: String(title).slice(0, 300), body: String(body),
      from, assignee: assignee || null, priority: prio,
      status: needsApproval ? 'needs-approval' : 'queued',
      needsApproval: !!needsApproval, approvedBy: null,
      claimedBy: null, claimExpiresAt: null, result: null, comments: [], blockedBy: deps,
      createdAt: now(), updatedAt: now(),
      history: [{ at: now(), by: from, action: needsApproval ? 'created (awaiting approval)' : 'created' }],
    };
    this.state.tasks.push(task);
    this._taskById.set(task.id, task);
    this._touch('tasks');
    this._event('task.create', from, `task #${task.id}: ${task.title}`);
    await this._save();
    return clone(task);
  }

  // Task quota (v0.6.0): at the cap, the oldest finished (done/cancelled) tasks that no live
  // task still names in blockedBy are pruned (5% headroom, one provenance event); if every
  // task is live the create is refused with QUOTA instead of growing without bound.
  _makeRoomForTask(protect = []) {
    const max = this.limits.maxTasks; const tasks = this.state.tasks;
    if (tasks.length < max) return;
    const terminal = (t) => t.status === 'done' || t.status === 'cancelled';
    const keep = new Set(protect);
    for (const t of tasks) if (!terminal(t)) for (const b of t.blockedBy || []) keep.add(b);
    const evictable = tasks.filter(t => terminal(t) && !keep.has(t.id));
    const need = tasks.length - max + 1 + Math.floor(max * 0.05);
    const drop = new Set(evictable.slice(0, need).map(t => t.id));
    if (tasks.length - drop.size >= max) throw fail(`task quota reached (max ${max} per workspace, all still active)`, 'QUOTA');
    this.state.tasks = tasks.filter(t => !drop.has(t.id));
    for (const id of drop) this._taskById.delete(id);
    this._event('task.prune', 'system', `pruned ${drop.size} finished task(s) at the ${max}-task quota`, { pruned: drop.size });
  }

  _expireClaims() {
    const t = Date.now();
    let changed = false;
    for (const task of this.state.tasks) {
      if (task.status === 'claimed' && task.claimExpiresAt && Date.parse(task.claimExpiresAt) < t) {
        changed = true;
        task.status = 'queued'; task.claimedBy = null; task.claimExpiresAt = null; task.updatedAt = now();
        task.history.push({ at: now(), by: 'system', action: 'claim lease expired — returned to queue' });
        this._touch('tasks');
        this._event('task.claim_expired', 'system', `task #${task.id} claim expired`);
      }
    }
    return changed;
  }

  async listTasks(...args) { return this._serialized(() => this._listTasks(...args), 'bus_list_tasks'); }
  // Pagination (task #644): optional limit/offset page through the list,
  // newest first. Without them the full list is returned exactly as before.
  // limit=null means "no limit"; offset defaults to 0. An offset past the
  // end returns []. Invalid values throw before any state is touched, so a
  // bad page never persists a claim-expiry side effect or returns a wrong
  // page. Sorting is unchanged (id descending) — pages tile the full list.
  async _listTasks({ status = null, assignee = null, limit = null, offset = null } = {}) {
    const lim = pageInt(limit, 'limit', null);
    const off = pageInt(offset, 'offset', 0);
    await this.init();
    // Persist only when a lease actually expired — polling listTasks must not rewrite the whole store each call.
    if (this._expireClaims()) await this._save();
    let tasks = this.state.tasks;
    if (status) tasks = tasks.filter(t => t.status === status);
    if (assignee) tasks = tasks.filter(t => t.assignee === assignee || t.claimedBy === assignee);
    const sorted = clone(tasks.sort((a, b) => b.id - a.id));
    return lim === null ? sorted.slice(off) : sorted.slice(off, off + lim);
  }

  async approveTask(...args) { return this._serialized(() => this._approveTask(...args), 'bus_approve_task'); }
  async _approveTask(id, { by, token = null }) {
    await this.init();
    const caller = this._requireAgent(by, token);
    // Approval gate (task #927): only the coordinator may approve tasks,
    // mirroring _archiveAgent. The role check runs before the task lookup
    // and status check, so a non-coordinator gets FORBIDDEN for every task
    // (own, assigned-to-self, or another member's) and learns nothing about
    // its existence or status; the task itself is not mutated and gains no
    // history — the only trace is the forbidden.attempt counting event (#976),
    // whose summary names only caller/tool/target id/time, never the title.
    if (caller.role !== 'coordinator') await this._rejectForbidden(by, 'approve', `task #${id}`, `only the coordinator can approve tasks (caller ${by} has role ${caller.role || 'agent'})`);
    const task = this._task(id);
    if (task.status !== 'needs-approval') throw fail(`task #${id} is not awaiting approval (status: ${task.status})`, 'CONFLICT');
    task.status = 'queued'; task.approvedBy = by; task.updatedAt = now();
    this._touch('tasks');
    task.history.push({ at: now(), by, action: 'approved' });
    this._event('task.approve', by, `task #${id} approved`);
    await this._save();
    return clone(task);
  }

  /** Claim is exclusive: a second claim while a lease is live fails loudly. */
  async claimTask(...args) { return this._serialized(() => this._claimTask(...args), 'bus_claim_task'); }
  async _claimTask(id, { by, token = null }) {
    await this.init();
    this._requireAgent(by, token);
    this._expireClaims();
    const task = this._task(id);
    if (task.status === 'claimed') throw Object.assign(new Error(`task #${id} already claimed by ${task.claimedBy}`), { code: 'ALREADY_CLAIMED' });
    if (task.status !== 'queued') throw fail(`task #${id} cannot be claimed (status: ${task.status})`, 'CONFLICT');
    if (task.assignee && task.assignee !== by) throw fail(`task #${id} is assigned to ${task.assignee}`, 'CONFLICT');
    const openBlockers = (task.blockedBy || []).filter(bid => { const b = this._taskById.get(bid); return b && !['done', 'cancelled'].includes(b.status); });
    if (openBlockers.length) throw Object.assign(new Error(`task #${id} is blocked by unfinished task(s): ${openBlockers.join(', ')}`), { code: 'BLOCKED' });
    task.status = 'claimed'; task.claimedBy = by;
    this._touch('tasks');
    task.claimExpiresAt = new Date(Date.now() + CLAIM_LEASE_MS).toISOString();
    task.updatedAt = now();
    task.history.push({ at: now(), by, action: 'claimed' });
    this._event('task.claim', by, `task #${id} claimed by ${by}`);
    await this._save();
    return clone(task);
  }

  async completeTask(...args) { return this._serialized(() => this._completeTask(...args), 'bus_complete_task'); }
  async _completeTask(id, { by, result = '', token = null }) {
    await this.init();
    this._requireAgent(by, token);
    const task = this._task(id);
    if (task.status !== 'claimed') throw fail(`task #${id} is not claimed (status: ${task.status})`, 'CONFLICT');
    if (task.claimedBy !== by) throw fail(`task #${id} is claimed by ${task.claimedBy}, not ${by}`, 'CONFLICT');
    task.status = 'done'; task.result = String(result); task.claimExpiresAt = null; task.updatedAt = now();
    this._touch('tasks');
    task.history.push({ at: now(), by, action: 'completed' });
    this._event('task.complete', by, `task #${id} completed`);
    await this._save();
    return clone(task);
  }

  async cancelTask(...args) { return this._serialized(() => this._cancelTask(...args), 'bus_cancel_task'); }
  async _cancelTask(id, { by, token = null }) {
    await this.init();
    const caller = this._requireAgent(by, token);
    const task = this._task(id);
    // Cancel ownership gate (task #938): only the task's creator
    // (task.from), the coordinator, or the console system identity may
    // cancel. The console exception is required because auto-reassign and
    // the console cancel button both call bus_cancel_task as 'console';
    // blocking it would break live reassign. The gate runs before the
    // status check (same footing as the #927 approval gate): a refused
    // cancel mutates nothing on the task — no status change, no history;
    // the only trace is the forbidden.attempt counting event (#976).
    // Being the assignee alone does not grant cancel rights.
    if (caller.role !== 'coordinator' && by !== task.from && by !== 'console')
      await this._rejectForbidden(by, 'cancel', `task #${id}`, `only the task creator, the coordinator, or the console can cancel task #${id} (caller ${by}, creator ${task.from})`);
    if (['done', 'cancelled'].includes(task.status)) throw fail(`task #${id} already ${task.status}`, 'CONFLICT');
    task.status = 'cancelled'; task.updatedAt = now();
    this._touch('tasks');
    task.history.push({ at: now(), by, action: 'cancelled' });
    this._event('task.cancel', by, `task #${id} cancelled`);
    await this._save();
    return clone(task);
  }

  _task(id) {
    const task = this._taskById.get(Number(id));
    if (!task) throw fail(`task not found: ${id}`, 'NOT_FOUND');
    return task;
  }

  // ---------- shared workspace: files + context + board ----------
  async putFile(...args) { return this._serialized(() => this._putFile(...args), 'workspace_put_file'); }
  async _putFile({ by, path: p, text, token = null }) {
    await this.init();
    this._requireAgent(by, token);
    if (typeof p !== 'string' || !p || typeof text !== 'string') throw new Error('path and text required');
    if (p.length > 256) throw new Error('path too long (max 256 chars)');
    if (String(p).includes('..')) throw new Error('path may not contain ..');
    if (RESERVED_FILE_NAMES.has(p)) throw new Error('path is a reserved name');
    if (Buffer.byteLength(text) > this.limits.maxFileBytes) throw fail(`file too large (max ${this.limits.maxFileBytes} bytes)`, 'TOO_LARGE');
    if (!Object.prototype.hasOwnProperty.call(this.state.files, p) && Object.keys(this.state.files).length >= this.limits.maxFiles) throw fail(`file quota reached (max ${this.limits.maxFiles} files per workspace)`, 'QUOTA');
    const prev = this.state.files[p];
    // Task #498: same-name upload guard (same rule as fleet_file.py #470).
    // An existing path may only be rewritten with byte-identical content
    // (idempotent re-upload); different content is refused with 409
    // CONFLICT naming the existing file's sha256, so a stale worker can
    // no longer silently overwrite a file another task already verified.
    // Comparison uses sha256 of the stored text, the same value
    // workspace_list_files reports. New paths are unaffected.
    if (prev) {
      // Task #641: a migrated (ref) record has no text; its stored sha256
      // is the "existing sha256" listFiles reports, so the same-name guard
      // compares the new text against it — a byte-identical re-upload is
      // still idempotent, different content still conflicts.
      const existingSha = typeof prev.text === 'string' ? sha256(prev.text)
        : isFileRefRecord(prev) ? prev.sha256 : null;
      if (existingSha === null) throw fail(`file ${p} has neither text nor a valid migrated reference`, 'BAD_FILE');
      if (sha256(text) !== existingSha) throw fail(`CONFLICT: ${p} already exists with different content; existing sha256 ${existingSha}`, 'CONFLICT');
    }
    // Task #641: the previous entry is snapshotted as-is (a ref record
    // stays a ref record in history); the new record is plain text only —
    // ref/sha256/bytes/migratedAt are dropped, leaving no orphan reference.
    const history = prev ? [...(prev.history || []), asHistoryEntry(prev)].slice(-10) : [];
    this.state.files[p] = { text, updatedBy: by, updatedAt: now(), history };
    this._touch('files');
    this._event('file.put', by, `${by} wrote ${p} (${text.length} chars)`);
    await this._save();
    return { path: p, bytes: Buffer.byteLength(text) };
  }

  /** Resolve a file entry to its text (task #641). Plain text records
   *  return f.text untouched. A migrated (ref) record is read back from
   *  the sidecars directory next to the store's data file and its sha256
   *  (and byte count) is verified against the stored values — a mismatch
   *  or a missing sidecar fails loudly and returns no content. When both
   *  text and ref are present, text wins and the sidecar is never
   *  touched. No sha match can be faked by a shorter/longer file: the
   *  digest covers the exact bytes, so a sha match also guarantees the
   *  content is byte-identical to what was migrated (hence valid UTF-8). */
  async _resolveFileText(f, p) {
    if (typeof f.text === 'string') return f.text;
    if (!isFileRefRecord(f)) throw fail(`file ${p} has neither text nor a valid migrated reference`, 'BAD_FILE');
    if (!this._sidecarsDir) throw fail(`migrated file ${p} cannot be read: this workspace has no data file, so there is no sidecars directory`, 'SIDECAR_UNAVAILABLE');
    const sidecarPath = path.join(this._sidecarsDir, f.ref);
    let raw;
    try { raw = await fs.promises.readFile(sidecarPath); }
    catch (e) {
      if (e && e.code === 'ENOENT') throw fail(`sidecar missing for migrated file ${p}: ${f.ref}`, 'SIDECAR_MISSING');
      throw fail(`sidecar unreadable for migrated file ${p}: ${e && e.message}`, 'SIDECAR_UNREADABLE');
    }
    const actual = crypto.createHash('sha256').update(raw).digest('hex');
    if (!hashEqHex(actual, f.sha256)) throw fail(`sidecar sha256 mismatch for migrated file ${p}: stored ${f.sha256}, sidecar ${actual}`, 'SIDECAR_CHECKSUM');
    if (raw.length !== f.bytes) throw fail(`sidecar byte count mismatch for migrated file ${p}: stored ${f.bytes}, sidecar ${raw.length}`, 'SIDECAR_CHECKSUM');
    return raw.toString('utf8');
  }

  async getFile(...args) { return this._serialized(() => this._getFile(...args), 'workspace_get_file'); }
  async _getFile(p, { withHistory = false } = {}) {
    await this.init();
    const f = Object.prototype.hasOwnProperty.call(this.state.files, p) ? this.state.files[p] : undefined;
    if (!f) throw fail(`file not found: ${p}`, 'NOT_FOUND');
    // Task #641: a ref record resolves to its sidecar text; the response
    // is the resolved view (text + migrated marker + stored digest), not
    // the raw storage record — the sidecar filename stays server-side.
    const text = await this._resolveFileText(f, p);
    const { history } = f;
    const migrated = typeof f.text !== 'string' && isFileRefRecord(f);
    return { path: p, text, updatedBy: f.updatedBy, updatedAt: f.updatedAt, versions: (history || []).length + 1, ...(migrated ? { migrated: true, sha256: f.sha256, bytes: f.bytes } : {}), ...(withHistory ? { history: clone(history || []) } : {}) };
  }

  async fileHistory(...args) { return this._serialized(() => this._fileHistory(...args), 'workspace_file_history'); }
  async _fileHistory(p) {
    await this.init();
    const f = Object.prototype.hasOwnProperty.call(this.state.files, p) ? this.state.files[p] : undefined;
    if (!f) throw fail(`file not found: ${p}`, 'NOT_FOUND');
    // Task #641: a ref record's current entry is marked migrated:true with
    // its stored sha256/bytes and NO text key — the text is never faked.
    // History entries are returned as stored (a ref entry stays a ref entry).
    if (typeof f.text !== 'string' && !isFileRefRecord(f)) throw fail(`file ${p} has neither text nor a valid migrated reference`, 'BAD_FILE');
    const migrated = typeof f.text !== 'string' && isFileRefRecord(f);
    const current = migrated
      ? { migrated: true, sha256: f.sha256, bytes: f.bytes, updatedBy: f.updatedBy, updatedAt: f.updatedAt }
      : { text: f.text, updatedBy: f.updatedBy, updatedAt: f.updatedAt };
    return { path: p, current, history: clone(f.history || []) };
  }

  async listFiles(...args) { return this._serialized(() => this._listFiles(...args), 'workspace_list_files'); }
  async _listFiles() {
    await this.init();
    // Task #391: each entry carries sha256 of the file content (UTF-8 bytes
    // of the stored text), the same value used when files are exchanged by
    // reference (name + bytes + sha256). Existing fields are unchanged.
    // Task #641: a ref record reports its STORED sha256/bytes without ever
    // reading the sidecar, and is marked migrated:true.
    return Object.entries(this.state.files).map(([p, f]) => {
      if (typeof f.text === 'string') return { path: p, bytes: Buffer.byteLength(f.text), sha256: sha256(f.text), updatedBy: f.updatedBy, updatedAt: f.updatedAt };
      if (isFileRefRecord(f)) return { path: p, bytes: f.bytes, sha256: f.sha256, migrated: true, updatedBy: f.updatedBy, updatedAt: f.updatedAt };
      throw fail(`file ${p} has neither text nor a valid migrated reference`, 'BAD_FILE');
    });
  }

  async putContext(...args) { return this._serialized(() => this._putContext(...args), 'workspace_put_context'); }
  async _putContext({ by, context, token = null }) {
    await this.init();
    this._requireAgent(by, token);
    if (!context || typeof context !== 'object' || Array.isArray(context)) throw new Error('context must be an object');
    if (Buffer.byteLength(JSON.stringify(context)) > this.limits.maxContextBytes) throw fail(`context too large (max ${this.limits.maxContextBytes} bytes)`, 'TOO_LARGE');
    this.state.context = clone(context);
    this._touch('context');
    this._event('context.put', by, `${by} published context`);
    await this._save();
    return { ok: true };
  }

  async getContext(...args) { return this._serialized(() => this._getContext(...args), 'workspace_get_context'); }
  async _getContext() {
    await this.init();
    if (!this.state.context) throw fail('no context published yet', 'NOT_FOUND');
    return clone(this.state.context);
  }

  async addTaskComment(...args) { return this._serialized(() => this._addTaskComment(...args), 'bus_comment_task'); }
  async _addTaskComment(id, { by, body, token = null }) {
    await this.init();
    this._requireAgent(by, token);
    if (!body || !String(body).trim()) throw new Error('comment body required');
    const task = this._task(id);
    task.comments = task.comments || [];
    if (task.comments.length >= this.limits.maxCommentsPerTask) throw fail(`comment quota reached for task #${task.id} (max ${this.limits.maxCommentsPerTask})`, 'QUOTA');
    const comment = { by, body: String(body), at: now() };
    task.comments.push(comment);
    this._touch('tasks');
    task.updatedAt = now();
    task.history.push({ at: now(), by, action: 'commented' });
    this._event('task.comment', by, `${by} commented on task #${id}`, { taskId: task.id });
    await this._save();
    return clone(task);
  }

  async deleteFile(...args) { return this._serialized(() => this._deleteFile(...args), 'workspace_delete_file'); }
  async _deleteFile({ by, path: p, token = null }) {
    await this.init();
    this._requireAgent(by, token);
    if (!Object.prototype.hasOwnProperty.call(this.state.files, p)) throw fail(`file not found: ${p}`, 'NOT_FOUND');
    delete this.state.files[p];
    this._touch('files');
    this._event('file.delete', by, `${by} deleted ${p}`);
    await this._save();
    return { path: p, deleted: true };
  }

  async listChannels(...args) { return this._serialized(() => this._listChannels(...args), 'bus_channels'); }
  async _listChannels() {
    await this.init();
    // Channel names are attacker-chosen strings; a null-prototype map counts
    // '__proto__' like any other channel instead of dropping it (v0.5.4).
    const counts = Object.create(null);
    for (const m of this.state.messages) counts[m.channel] = (counts[m.channel] || 0) + 1;
    return Object.entries(counts).map(([channel, messages]) => ({ channel, messages })).sort((a, b) => b.messages - a.messages);
  }

  /** Full-text search across messages, tasks, and shared files. */
  async search(...args) { return this._serialized(() => this._search(...args), 'bus_search'); }
  async _search(query, { limit = 20, agent = null, token = null } = {}) {
    await this.init();
    const viewer = this._viewerOf(agent, token);
    const q = String(query || '').toLowerCase().trim();
    if (q.length < 2) throw new Error('search query needs at least 2 characters');
    const hit = (text) => String(text || '').toLowerCase().includes(q);
    const lim = clampLimit(limit, 20, 500);
    return {
      query,
      messages: clone(tailSlice(this.state.messages.filter(m => this._canSee(m, viewer) && hit(m.body)), lim)),
      tasks: clone(tailSlice(this.state.tasks.filter(t => hit(t.title) || hit(t.body) || hit(t.result)), lim)),
      // Task #641: a migrated (ref) record has no text to search or
      // excerpt — it matches on its path only, and no excerpt is faked.
      files: Object.entries(this.state.files).filter(([p, f]) => hit(p) || (typeof f.text === 'string' && hit(f.text))).slice(0, lim)
        .map(([p, f]) => ({ path: p, updatedBy: f.updatedBy, updatedAt: f.updatedAt, ...(typeof f.text === 'string' ? { excerpt: f.text.slice(0, 200) } : {}) })),
    };
  }


  _capsulePath(slug) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(String(slug))) throw new Error('capsule slug: lowercase letters, digits, - only');
    return `capsules/${slug}.md`;
  }

  _capsuleTemplate(slug, title) {
    return `# Capsule: ${title || slug}\n\n## State\n\n## Decisions (locked)\n\n## Next\n\n## Session log\n`;
  }

  /** Read a project capsule, creating it from the template on first touch when create=true. */
  async getCapsule(...args) { return this._serialized(() => this._getCapsule(...args), 'workspace_get_capsule'); }
  async _getCapsule(slug, { create = false, title = '', by = null, token = null } = {}) {
    await this.init();
    const pth = this._capsulePath(slug);
    if (!this.state.files[pth]) {
      if (!create) throw fail(`capsule not found: ${slug}`, 'NOT_FOUND');
      if (by) this._requireAgent(by, token);
      this.state.files[pth] = { text: this._capsuleTemplate(slug, title), updatedBy: by || 'system', updatedAt: now(), history: [] };
      this._touch('files');
      this._event('capsule.create', by || 'system', `capsule ${slug} created`);
      await this._save();
    }
    return this.getFile(pth);
  }

  /** Replace one capsule section (State / Decisions / Next) or append to the Session log. */
  async updateCapsule(...args) { return this._serialized(() => this._updateCapsule(...args), 'workspace_update_capsule'); }
  async _updateCapsule(slug, { by, section, text, token = null }) {
    await this.init();
    this._requireAgent(by, token);
    await this.getCapsule(slug, { create: true, by, token });
    const pth = this._capsulePath(slug);
    // Task #641: resolve through the ref-aware reader, so a migrated
    // capsule stays editable instead of crashing on undefined .text.
    const cur = await this._resolveFileText(this.state.files[pth], pth);
    const SECTIONS = ['State', 'Decisions (locked)', 'Next', 'Session log'];
    if (!SECTIONS.includes(section)) throw new Error(`section must be one of: ${SECTIONS.join(' | ')}`);
    const marker = `## ${section}`;
    const start = cur.indexOf(marker);
    if (start < 0) throw new Error(`capsule ${slug} is missing section ${section}`);
    const afterHead = start + marker.length;
    const rest = cur.slice(afterHead);
    const nextIdx = rest.indexOf('\n## ');
    const tail = nextIdx >= 0 ? rest.slice(nextIdx) : '';
    const entry = section === 'Session log'
      ? `${rest.trimEnd() ? rest.replace(/\s+$/, '') + '\n' : '\n'}- ${now()} · ${by} — ${String(text).trim()}\n`
      : `\n\n${String(text).trim()}\n`;
    const updated = cur.slice(0, afterHead) + entry + tail.replace(/^\n+/, tail ? '\n' : '');
    const prev = this.state.files[pth];
    // Task #641: snapshot the previous entry as-is (a ref record stays a
    // ref record in history); the new record is plain text only.
    this.state.files[pth] = { text: updated.endsWith('\n') ? updated : updated + '\n', updatedBy: by, updatedAt: now(), history: [...(prev.history || []), asHistoryEntry(prev)].slice(-10) };
    this._touch('files');
    this._event('capsule.update', by, `${by} updated capsule ${slug} [${section}]`, { capsule: slug });
    await this._save();
    return this.getFile(pth);
  }

  async listCapsules(...args) { return this._serialized(() => this._listCapsules(...args)); }
  async _listCapsules() {
    await this.init();
    return Object.keys(this.state.files).filter(p => p.startsWith('capsules/') && p.endsWith('.md')).map(p => p.slice('capsules/'.length, -3)).sort();
  }

  /** A human-readable board rendered from live state — the shared picture at a glance. */
  async board(...args) { return this._serialized(() => this._board(...args), 'workspace_board'); }
  async _board() {
    await this.init();
    this._expireClaims();
    const s = this.state;
    const lines = [
      `# ${s.workspace.name} — Board`,
      `Updated: ${now()} · GhostBus v${GHOSTBUS_VERSION}`,
      '',
      `## Agents (${s.agents.length})`,
      ...(s.agents.length ? s.agents.map(a => `- **${a.name}** — ${a.role || 'agent'}${a.capabilities.length ? ` · ${a.capabilities.join(', ')}` : ''} · last seen ${a.lastSeenAt}`) : ['- (none registered)']),
      '',
      `## Open tasks (${s.tasks.filter(t => !['done', 'cancelled'].includes(t.status)).length})`,
      ...(s.tasks.filter(t => !['done', 'cancelled'].includes(t.status)).length
        ? s.tasks.filter(t => !['done', 'cancelled'].includes(t.status)).map(t => `- #${t.id} [${t.status}] ${t.title}${t.claimedBy ? ` — claimed by ${t.claimedBy}` : ''}${t.assignee ? ` — for ${t.assignee}` : ''}`)
        : ['- (none)']),
      '',
      `## Files (${Object.keys(s.files).length})`,
      ...(Object.keys(s.files).length ? Object.keys(s.files).sort().map(p => `- ${p} (${s.files[p].updatedBy}, ${s.files[p].updatedAt})`) : ['- (none)']),
      '',
      `## Recent activity`,
      ...s.events.slice(-10).reverse().map(e => `- ${e.at} · ${e.actor} · ${e.summary}`),
      '',
    ];
    return lines.join('\n');
  }

  /** Catch-up sync: every event after `sinceSeq`, plus the current head seq.
   *  An agent that was offline replays exactly what it missed — nothing more. */
  async sync(...args) { return this._serialized(() => this._sync(...args), 'bus_sync'); }
  async _sync({ sinceSeq = 0, limit = 500, agent = null, token = null } = {}) {
    await this.init();
    const viewer = this._viewerOf(agent, token);
    // A garbage cursor (NaN from a non-numeric query param) used to match
    // NOTHING and report truncated:false — an offline agent would believe
    // itself caught up while missing everything (v0.5.5). It now means
    // what a missing cursor means: replay from the start, limit-bounded.
    const since = Number.isFinite(Number(sinceSeq)) ? Math.max(0, Math.floor(Number(sinceSeq))) : 0;
    const lim = clampLimit(limit, 500, 1000);
    // Events are stored in ascending seq order (appended, trimmed from
    // the front), so the replay window is a slice, found by binary
    // search — not a scan of the whole log on every catch-up (v0.7.0).
    const all = this.state.events;
    let lo = 0, hi = all.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (all[mid].seq <= since) lo = mid + 1; else hi = mid; }
    const total = all.length - lo;
    return { events: clone(all.slice(lo, lo + lim)).map(e => this._redactEvent(e, viewer)), headSeq: this.state.seq, truncated: total > lim };
  }

  async events(...args) { return this._serialized(() => this._events(...args), 'bus_events'); }
  async _events({ limit = 50, agent = null, token = null } = {}) {
    await this.init();
    const viewer = this._viewerOf(agent, token);
    return clone(tailSlice(this.state.events, clampLimit(limit, 50, 500))).map(e => this._redactEvent(e, viewer));
  }

  /** Current head sequence number (seq of the latest event, 0 when empty).
   *  Same value sync() reports as headSeq; kept as a separate method so
   *  _events() keeps returning a plain event array (MCP bus_events shape). */
  async headSeq(...args) { return this._serialized(() => this._headSeq(...args)); }
  async _headSeq() {
    await this.init();
    return this.state.seq;
  }

  async status(...args) { return this._serialized(() => this._status(...args), 'bus_status'); }
  async _status() {
    await this.init();
    this._expireClaims();
    const s = this.state;
    return {
      server: 'ghostbus', version: GHOSTBUS_VERSION, workspace: s.workspace,
      agents: s.agents.length,
      messages: s.messages.length,
      tasks: { total: s.tasks.length, queued: s.tasks.filter(t => t.status === 'queued').length, claimed: s.tasks.filter(t => t.status === 'claimed').length, needsApproval: s.tasks.filter(t => t.status === 'needs-approval').length, done: s.tasks.filter(t => t.status === 'done').length },
      files: Object.keys(s.files).length,
      hasContext: !!s.context,
      events: s.events.length,
    };
  }

  /** Full-state snapshot for backup / migration. The state holds agent token
   *  HASHES only, never plaintext secrets; workspace keys live outside the
   *  state (hosted registry) and are never part of a snapshot. */
  async snapshot(...args) { return this._serialized(() => this._snapshot(...args)); }
  async _snapshot() {
    await this.init();
    return clone(this.state);
  }

  /** Replace this workspace's state with a snapshot (restore / import).
   *  The snapshot is shape-validated, the workspace identity is preserved
   *  unless the snapshot carries one, and the restore itself is recorded
   *  in the provenance log. Returns the post-restore status. */
  async restore(...args) { return this._serialized(() => this._restore(...args)); }
  async _restore(snapshot, { by = 'operator' } = {}) {
    await this.init();
    const bad = validateSnapshot(snapshot);
    if (bad) throw Object.assign(new Error(`invalid snapshot: ${bad}`), { code: 'BAD_SNAPSHOT' });
    const next = clone(snapshot);
    next.workspace = { ...next.workspace, id: this.state.workspace.id, name: next.workspace.name || this.state.workspace.name };
    this.state = next;
    this._rebuildIndexes();
    this._touch('agents', 'messages', 'tasks', 'files', 'context', 'events');
    this._dirtyFull = true; // a restore can change anything, including section shapes
    this._event('workspace.restore', by, `workspace restored from snapshot (${next.agents.length} agents, ${next.tasks.length} tasks, ${next.messages.length} messages)`);
    await this._save();
    return this.status();
  }
}

/** Shape-check a candidate workspace snapshot. Returns null when valid,
 *  otherwise a short description of the first problem found.
 *
 *  v0.5.4 deepened this from "the collections exist" to "the collections are
 *  usable": a snapshot is untrusted input (hosted import, CLI import,
 *  restore), and the shallow check waved through states that then crashed
 *  the bus on first use — agents:[null] (agent lookups destructure entries),
 *  a file whose text is not a string (search/sizing throw), a negative seq
 *  counter, a '__proto__' file name (see RESERVED_FILE_NAMES). Entries must
 *  be objects, agents need string names (they are lookup keys), files need
 *  string text, counters must be finite and non-negative, and counts get
 *  sanity caps set far above anything the bus itself can produce (stored
 *  messages trim at 10k, events at 5k), so every export made by v0.5.0–0.5.3
 *  still validates. Unknown EXTRA top-level keys stay allowed on purpose:
 *  rejecting them would break forward compatibility with newer exports for
 *  no safety gain — the known keys are all typed here.
 *
 *  Task #641: a file entry may instead be a migrated reference record
 *  {ref, sha256, bytes, migratedAt?} (see isFileRefRecord) — no text, but
 *  a bare sidecar filename, a 64-hex sha256 of the migrated bytes, and
 *  their byte count. A record carrying BOTH text and ref fields validates
 *  as text: text wins everywhere, the ref is ignored. History entries are
 *  NOT validated here (they never were): a ref entry inside a file's
 *  history is preserved as-is by putFile/updateCapsule. */
const SNAPSHOT_CAPS = { agents: 10_000, messages: 100_000, tasks: 100_000, events: 100_000, files: 10_000 };
const isStateObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export function validateSnapshot(s) {
  if (!isStateObject(s)) return 'not an object';
  if (!isStateObject(s.workspace)) return 'missing workspace';
  if (s.workspace.id !== undefined && typeof s.workspace.id !== 'string') return 'workspace.id must be a string';
  if (s.workspace.name !== undefined && typeof s.workspace.name !== 'string') return 'workspace.name must be a string';
  for (const k of ['seq', 'msgSeq', 'taskSeq']) {
    if (typeof s[k] !== 'number' || !Number.isFinite(s[k]) || s[k] < 0) return `missing numeric ${k}`;
  }
  for (const k of ['agents', 'messages', 'tasks', 'events']) {
    if (!Array.isArray(s[k])) return `missing array ${k}`;
    if (s[k].length > SNAPSHOT_CAPS[k]) return `${k} exceeds sanity cap ${SNAPSHOT_CAPS[k]}`;
    for (const el of s[k]) if (!isStateObject(el)) return `${k} entries must be objects`;
  }
  for (const a of s.agents) {
    if (typeof a.name !== 'string' || !a.name) return 'agent entries need a string name';
    if (a.archived !== undefined && typeof a.archived !== 'boolean') return 'agent archived must be a boolean';
    if (a.archivedAt !== undefined && a.archivedAt !== null && typeof a.archivedAt !== 'string') return 'agent archivedAt must be a string or null';
  }
  if (!isStateObject(s.files)) return 'missing files object';
  const fileNames = Object.keys(s.files);
  if (fileNames.length > SNAPSHOT_CAPS.files) return `files exceeds sanity cap ${SNAPSHOT_CAPS.files}`;
  for (const name of fileNames) {
    if (RESERVED_FILE_NAMES.has(name)) return `files may not use reserved name: ${name}`;
    const f = s.files[name];
    // Task #641: a migrated reference record is valid without text; a
    // record with both validates as text (text wins, ref ignored).
    if (!isStateObject(f)) return `file ${name} must be an object with string text or a migrated reference`;
    if (typeof f.text === 'string') continue;
    if (isFileRefRecord(f)) continue;
    return `file ${name} must be an object with string text or a migrated reference {ref, sha256, bytes}`;
  }
  if (s.context !== undefined && s.context !== null && !isStateObject(s.context)) return 'context must be an object or null';
  return null;
}

export async function createBus(store, workspace, opts = {}) {
  const bus = new GhostBus(store, workspace, opts);
  await bus.init();
  return bus;
}
