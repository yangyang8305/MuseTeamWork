/**
 * Tests for migrated-reference ("ref") file reads (task #641) in core.mjs.
 *
 * Run with the PATCHED core.mjs in the parent directory:
 *   node --test tests/test_ref_read.mjs
 * (node:test only — no GhostBus process, no network. Each test uses a fresh
 * temporary directory for the data file + sidecars/; nothing is written
 * elsewhere. To run the same suite against a different core build, set
 * GB_CORE to its path, e.g. GB_CORE=./core-live-20261208-633.mjs for the
 * baseline — the ref tests fail there, the plain-text tests still pass.)
 *
 * Fixture: tests/fixtures/state-with-refs.json (a minimal state with two
 * ref records, one plain text file, one text+ref file) plus
 * tests/fixtures/sidecars/ (the sidecar texts the ref records point at).
 *
 * What is covered (15 tests):
 *  1. validateSnapshot accepts a state with ref records, rejects malformed ones
 *  2. getFile on a ref record returns the original sidecar text
 *  3. getFile on a ref record with a tampered sidecar fails (sha mismatch, no content leaked)
 *  4. getFile on a ref record with a missing sidecar fails (SIDECAR_MISSING)
 *  5. listFiles on a ref record returns the STORED sha256/bytes without reading the sidecar
 *  6. fileHistory on a ref record marks current migrated:true with sha256/bytes and no text
 *  7. putFile with byte-identical text converts a ref record to plain text (history keeps the ref entry)
 *  8. putFile with different text on a ref record is refused (CONFLICT, #498 guard vs stored sha)
 *  9. text + ref coexistence: text wins, sidecar never touched; putFile drops the stale ref fields
 * 10. plain text files behave exactly as before (put/get/list/history round-trip)
 * 11. JournalStore round-trip + compaction keeps ref records intact and readable
 * 12. search does not crash on ref records; matches on path only, never fakes an excerpt
 * 13. restore() accepts a snapshot containing ref records
 * 14. getFile withHistory preserves ref entries inside history as-is
 * 15. MemoryStore (no data file): ref records list/validate, but text cannot be read back
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CORE_PATH = process.env.GB_CORE
  ? path.resolve(process.env.GB_CORE)
  : fileURLToPath(new URL('../core.mjs', import.meta.url));
const { createBus, JournalStore, MemoryStore, validateSnapshot } = await import(CORE_PATH);

const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url));
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const BIG_TEXT = fs.readFileSync(path.join(FIXTURES, 'sidecars', 'f6031820ac3f9d9b_big-report.md'), 'utf8');
const AGAIN_TEXT = fs.readFileSync(path.join(FIXTURES, 'sidecars', '748a33204c843e28_migrated-again.md'), 'utf8');

const tmpdir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't641-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

/** Fresh bus on a copy of the fixture state (data file + sidecars/). */
const fixtureBus = async (t, storeOpts) => {
  const dir = tmpdir(t);
  fs.copyFileSync(path.join(FIXTURES, 'state-with-refs.json'), path.join(dir, 'state.json'));
  fs.cpSync(path.join(FIXTURES, 'sidecars'), path.join(dir, 'sidecars'), { recursive: true });
  const store = new JournalStore(path.join(dir, 'state.json'), storeOpts);
  const bus = await createBus(store, {}, {});
  return { dir, bus };
};

const loadFixtureState = () => JSON.parse(fs.readFileSync(path.join(FIXTURES, 'state-with-refs.json'), 'utf8'));

test('1. validateSnapshot accepts ref records and rejects malformed ones', () => {
  const s = loadFixtureState();
  assert.equal(validateSnapshot(s), null, 'fixture state with ref records must validate');
  assert.equal(validateSnapshot({ ...s, files: {} }), null, 'empty files still validate');

  const badRef = (mut) => {
    const c = loadFixtureState();
    mut(c.files['docs/big-report.md']);
    return validateSnapshot(c);
  };
  assert.match(badRef((f) => { f.sha256 = 'not-a-digest'; }), /big-report/, 'non-hex sha256 rejected');
  assert.match(badRef((f) => { delete f.sha256; }), /big-report/, 'missing sha256 rejected');
  assert.match(badRef((f) => { f.ref = '../escape.md'; }), /big-report/, 'path-traversal ref rejected');
  assert.match(badRef((f) => { f.ref = '/abs/path.md'; }), /big-report/, 'absolute ref rejected');
  assert.match(badRef((f) => { f.bytes = '339'; }), /big-report/, 'string bytes rejected');
  assert.match(badRef((f) => { delete f.bytes; }), /big-report/, 'missing bytes rejected');
  assert.match(badRef((f) => { delete f.ref; delete f.text; }), /big-report/, 'neither text nor ref rejected');
});

test('2. getFile on a ref record returns the original sidecar text', async (t) => {
  const { bus } = await fixtureBus(t);
  const got = await bus.getFile('docs/big-report.md');
  assert.equal(got.text, BIG_TEXT);
  assert.equal(got.migrated, true);
  assert.equal(got.sha256, sha256(Buffer.from(BIG_TEXT, 'utf8')));
  assert.equal(got.bytes, Buffer.byteLength(BIG_TEXT));
  assert.equal(got.versions, 2); // one history entry + current
  assert.equal(got.ref, undefined, 'raw sidecar filename is not exposed');
});

test('3. getFile on a tampered sidecar fails sha check and leaks no content', async (t) => {
  const { dir, bus } = await fixtureBus(t);
  fs.appendFileSync(path.join(dir, 'sidecars', 'f6031820ac3f9d9b_big-report.md'), 'TAMPERED');
  await assert.rejects(bus.getFile('docs/big-report.md'), (e) => {
    assert.equal(e.code, 'SIDECAR_CHECKSUM');
    assert.ok(!e.message.includes('TAMPERED'), 'error must not carry sidecar content');
    assert.ok(!e.message.includes('sidecar file now'), 'error must not carry original content either');
    return true;
  });
});

test('4. getFile on a ref record with a missing sidecar fails SIDECAR_MISSING', async (t) => {
  const { dir, bus } = await fixtureBus(t);
  fs.unlinkSync(path.join(dir, 'sidecars', 'f6031820ac3f9d9b_big-report.md'));
  await assert.rejects(bus.getFile('docs/big-report.md'), (e) => e.code === 'SIDECAR_MISSING');
});

test('5. listFiles on a ref record returns stored sha256/bytes without reading the sidecar', async (t) => {
  const { dir, bus } = await fixtureBus(t);
  // Delete the sidecar first: if listFiles read it, this test would fail.
  fs.unlinkSync(path.join(dir, 'sidecars', 'f6031820ac3f9d9b_big-report.md'));
  const files = await bus.listFiles();
  const entry = files.find((f) => f.path === 'docs/big-report.md');
  assert.equal(entry.sha256, sha256(Buffer.from(BIG_TEXT, 'utf8')));
  assert.equal(entry.bytes, Buffer.byteLength(BIG_TEXT));
  assert.equal(entry.migrated, true);
  const todo = files.find((f) => f.path === 'notes/todo.md');
  assert.equal(todo.sha256, sha256('- buy milk\n- file task 641\n'));
  assert.equal(todo.bytes, Buffer.byteLength('- buy milk\n- file task 641\n'));
  assert.equal(todo.migrated, undefined);
});

test('6. fileHistory on a ref record marks current migrated:true, no faked text', async (t) => {
  const { bus } = await fixtureBus(t);
  const h = await bus.fileHistory('docs/big-report.md');
  assert.equal(h.current.migrated, true);
  assert.equal(h.current.sha256, sha256(Buffer.from(BIG_TEXT, 'utf8')));
  assert.equal(h.current.bytes, Buffer.byteLength(BIG_TEXT));
  assert.ok(!('text' in h.current), 'current must not fake a text field');
  assert.equal(h.history.length, 1);
  assert.equal(h.history[0].text, 'old version\n');
});

test('7. putFile with byte-identical text converts a ref record to plain text', async (t) => {
  const { bus } = await fixtureBus(t);
  const res = await bus.putFile({ by: 'worker-02', path: 'docs/big-report.md', text: BIG_TEXT });
  assert.equal(res.bytes, Buffer.byteLength(BIG_TEXT));
  const snap = await bus.snapshot();
  const entry = snap.files['docs/big-report.md'];
  assert.equal(entry.text, BIG_TEXT);
  for (const k of ['ref', 'sha256', 'bytes', 'migratedAt']) assert.ok(!(k in entry), `ref field ${k} must be gone`);
  assert.equal(entry.history.length, 2);
  const refEntry = entry.history[1];
  assert.equal(refEntry.ref, 'f6031820ac3f9d9b_big-report.md', 'history keeps the ref entry as-is');
  assert.equal(refEntry.sha256, sha256(Buffer.from(BIG_TEXT, 'utf8')));
  assert.ok(!('text' in refEntry), 'ref history entry must not gain a text field');
  const listed = (await bus.listFiles()).find((f) => f.path === 'docs/big-report.md');
  assert.equal(listed.migrated, undefined, 'no longer migrated after conversion');
});

test('8. putFile with different text on a ref record is refused (CONFLICT vs stored sha)', async (t) => {
  const { bus } = await fixtureBus(t);
  const storedSha = sha256(Buffer.from(BIG_TEXT, 'utf8'));
  await assert.rejects(
    bus.putFile({ by: 'worker-02', path: 'docs/big-report.md', text: 'something else\n' }),
    (e) => {
      assert.equal(e.code, 'CONFLICT');
      assert.ok(e.message.includes(storedSha), 'conflict names the stored sha256');
      return true;
    },
  );
  // The record is untouched by the refused write.
  const got = await bus.getFile('docs/big-report.md');
  assert.equal(got.text, BIG_TEXT);
  assert.equal(got.migrated, true);
});

test('9. text + ref coexistence: text wins, sidecar never touched', async (t) => {
  const { dir, bus } = await fixtureBus(t);
  fs.rmSync(path.join(dir, 'sidecars'), { recursive: true, force: true }); // no sidecar at all
  const got = await bus.getFile('docs/mixed.md');
  assert.equal(got.text, 'text wins\n');
  assert.equal(got.migrated, undefined);
  const listed = (await bus.listFiles()).find((f) => f.path === 'docs/mixed.md');
  assert.equal(listed.sha256, sha256('text wins\n'), 'list reports the TEXT sha, not the stale ref sha');
  assert.equal(listed.bytes, Buffer.byteLength('text wins\n'));
  // A byte-identical re-upload drops the stale ref fields from the record.
  await bus.putFile({ by: 'worker-02', path: 'docs/mixed.md', text: 'text wins\n' });
  const entry = (await bus.snapshot()).files['docs/mixed.md'];
  for (const k of ['ref', 'sha256', 'bytes', 'migratedAt']) assert.ok(!(k in entry), `stale ref field ${k} must be gone`);
});

test('10. plain text files behave exactly as before', async (t) => {
  // Deliberately NOT the ref fixture: a ref-free workspace, so this test
  // must pass on the baseline too — it pins "plain text unchanged".
  const dir = tmpdir(t);
  const bus = await createBus(new JournalStore(path.join(dir, 'state.json')), {}, {});
  await bus.registerAgent({ name: 'worker-02', role: 'worker' });
  const text = 'hello plain text\nsecond line\n';
  const put = await bus.putFile({ by: 'worker-02', path: 'notes/new.md', text });
  assert.equal(put.bytes, Buffer.byteLength(text));
  const got = await bus.getFile('notes/new.md');
  assert.equal(got.text, text);
  assert.equal(got.migrated, undefined);
  assert.equal(got.versions, 1);
  const listed = (await bus.listFiles()).find((f) => f.path === 'notes/new.md');
  assert.equal(listed.sha256, sha256(text));
  assert.equal(listed.bytes, Buffer.byteLength(text));
  const h = await bus.fileHistory('notes/new.md');
  assert.equal(h.current.text, text);
  assert.deepEqual(h.history, []);
  // A second write keeps history and bumps versions, as before.
  await bus.putFile({ by: 'worker-02', path: 'notes/new.md', text });
  assert.equal((await bus.getFile('notes/new.md')).versions, 2, 'identical re-upload still records a history entry');
});

test('11. JournalStore round-trip + compaction keeps ref records intact and readable', async (t) => {
  const { dir, bus } = await fixtureBus(t, { compactBytes: 1, compactRecords: 1 });
  // Two mutating saves force a compaction (journal outgrows the tiny caps).
  await bus.putFile({ by: 'worker-02', path: 'notes/a.md', text: 'a\n' });
  await bus.putFile({ by: 'worker-02', path: 'notes/b.md', text: 'b\n' });
  const snapOnDisk = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.equal(typeof snapOnDisk.files['docs/big-report.md'].ref, 'string', 'snapshot still carries the ref record');
  assert.ok(!('text' in snapOnDisk.files['docs/big-report.md']), 'snapshot did not resurrect text');
  // A fresh bus on the same store file (a restart) still resolves the ref.
  const bus2 = await createBus(new JournalStore(path.join(dir, 'state.json')), {}, {});
  assert.equal((await bus2.getFile('docs/big-report.md')).text, BIG_TEXT);
  assert.equal((await bus2.getFile('docs/migrated-again.md')).text, AGAIN_TEXT);
});

test('12. search does not crash on ref records; path matches, no faked excerpt', async (t) => {
  const { bus } = await fixtureBus(t);
  const byPath = await bus.search('big-report');
  const hit = byPath.files.find((f) => f.path === 'docs/big-report.md');
  assert.ok(hit, 'ref file found by path');
  assert.ok(!('excerpt' in hit), 'no excerpt is faked for a ref record');
  const byContent = await bus.search('sidecar file now');
  assert.deepEqual(byContent.files, [], 'words that only exist in sidecar text do not match');
  const plain = await bus.search('milk');
  assert.equal(plain.files[0].path, 'notes/todo.md');
  assert.match(plain.files[0].excerpt, /buy milk/);
});

test('13. restore() accepts a snapshot containing ref records', async (t) => {
  const dir = tmpdir(t);
  fs.cpSync(path.join(FIXTURES, 'sidecars'), path.join(dir, 'sidecars'), { recursive: true });
  const bus = await createBus(new JournalStore(path.join(dir, 'state.json')), {}, {});
  await bus.registerAgent({ name: 'worker-02', role: 'worker' });
  const status = await bus.restore(loadFixtureState());
  assert.equal(status.files, 4);
  assert.equal((await bus.getFile('docs/big-report.md')).text, BIG_TEXT);
});

test('14. getFile withHistory preserves ref entries inside history as-is', async (t) => {
  const { bus } = await fixtureBus(t);
  const got = await bus.getFile('docs/migrated-again.md', { withHistory: true });
  assert.equal(got.text, AGAIN_TEXT);
  assert.equal(got.history.length, 1);
  const refEntry = got.history[0];
  assert.equal(refEntry.ref, '0011223344556677_old-report.md');
  assert.equal(refEntry.sha256, sha256(Buffer.from('# Old report\n\nThe previous generation, also migrated.\n', 'utf8')));
  assert.ok(!('text' in refEntry), 'ref history entry must not gain a text field');
});

test('15. MemoryStore: ref records list and validate, but text cannot be read back', async (t) => {
  const bus = await createBus(new MemoryStore(), {}, {});
  await bus.restore(loadFixtureState());
  const listed = (await bus.listFiles()).find((f) => f.path === 'docs/big-report.md');
  assert.equal(listed.sha256, sha256(Buffer.from(BIG_TEXT, 'utf8')));
  assert.equal(listed.migrated, true);
  await assert.rejects(bus.getFile('docs/big-report.md'), (e) => e.code === 'SIDECAR_UNAVAILABLE');
  // Plain text files are unaffected in a memory workspace.
  assert.equal((await bus.getFile('notes/todo.md')).text, '- buy milk\n- file task 641\n');
});
