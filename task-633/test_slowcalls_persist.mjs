/**
 * Tests for slow-call history persistence (task #633) in core.mjs.
 *
 * Run with the PATCHED core.mjs in this same directory:
 *   cp <patched core.mjs> ./core.mjs && node --test test_slowcalls_persist.mjs
 * (node:test only — no GhostBus process, no network. Each test uses a fresh
 * temporary directory for the JSONL log; nothing is written elsewhere.)
 *
 * What is covered (12 tests):
 *  - every MCP call appends one JSONL line next to the store's data file
 *  - a new bus on the same store file reads the history back (restart)
 *  - the cap rotates: only the most recent entries survive (memory + file)
 *  - the file itself is rotated back down once it grows past twice the cap
 *  - minMs filters fast calls out of the slow list (non-slow not listed)
 *  - slowCalls() itself and non-MCP methods record nothing
 *  - corrupted JSONL lines are tolerated on reload
 *  - a failed log write never blocks the timed call
 *  - MemoryStore without a log path stays in pure memory mode
 *  - deleting the JSONL returns to memory mode (rollback)
 *  - a throwing call is still recorded and persisted
 *
 * On the UNPATCHED baseline these tests fail: core.mjs there has no
 * slowCalls() at all (task #625's timing log is not in the baseline
 * snapshot), so every test that touches the timing log fails.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBus, MemoryStore, FileStore } from './core.mjs';

const SLOW_FILE = 'ghostbus-slow-calls.jsonl';

const tmpdir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't633-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

/** Compare histories independent of slowCalls()' slowest-first order. */
const byTime = (calls) => [...calls].sort((a, b) =>
  a.at < b.at ? -1 : a.at > b.at ? 1 : a.tool < b.tool ? -1 : a.tool > b.tool ? 1 : a.ms - b.ms);

const readLines = (file) =>
  fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim());

test('each MCP call appends one JSONL line next to the data file', async (t) => {
  const dir = tmpdir(t);
  const bus = await createBus(new FileStore(path.join(dir, 'state.json')), {}, {});
  await bus.status();
  await bus.registerAgent({ name: 'alice', role: 'tester' });
  await bus.sendMessage({ from: 'alice', to: '*', body: 'hello' });

  const file = path.join(dir, SLOW_FILE);
  assert.ok(fs.existsSync(file), 'JSONL log sits next to the data file');
  const lines = readLines(file);
  assert.equal(lines.length, 3);
  const entries = lines.map((l) => JSON.parse(l));
  assert.deepEqual(entries.map((e) => e.tool), ['bus_status', 'bus_register', 'bus_send']);
  for (const e of entries) {
    assert.equal(typeof e.ms, 'number');
    assert.ok(e.ms >= 0);
    assert.ok(!Number.isNaN(Date.parse(e.at)), `at must parse as a date: ${e.at}`);
  }
});

test('history survives a restart: a new bus reads the log back', async (t) => {
  const dir = tmpdir(t);
  const storeFile = path.join(dir, 'state.json');
  const bus1 = await createBus(new FileStore(storeFile), {}, {});
  await bus1.registerAgent({ name: 'alice', role: 'tester' });
  await bus1.sendMessage({ from: 'alice', to: '*', body: 'hello' });
  await bus1.status();
  const before = bus1.slowCalls({ limit: 100 });

  // A fresh bus on the same store file = the process after a restart.
  const bus2 = await createBus(new FileStore(storeFile), {}, {});
  assert.deepEqual(byTime(bus2.slowCalls({ limit: 100 })), byTime(before));
  assert.equal(bus2.slowCalls({ limit: 100 }).length, 3);
});

test('rotation at the cap keeps only the most recent entries', async (t) => {
  const dir = tmpdir(t);
  const file = path.join(dir, SLOW_FILE);
  const bus1 = await createBus(new MemoryStore(), {}, { slowCallsFile: file, maxCallTimings: 5 });
  for (let i = 0; i < 8; i++) await bus1.status();
  assert.equal(bus1.slowCalls({ limit: 100 }).length, 5, 'memory ring drops the oldest');
  assert.equal(readLines(file).length, 8, 'file still holds all 8 appended lines');

  // Reload: only the last 5 survive, and the file is compacted down to them.
  const bus2 = await createBus(new MemoryStore(), {}, { slowCallsFile: file, maxCallTimings: 5 });
  assert.equal(bus2.slowCalls({ limit: 100 }).length, 5);
  assert.deepEqual(byTime(bus2.slowCalls({ limit: 100 })), byTime(bus1.slowCalls({ limit: 100 })));
  assert.equal(readLines(file).length, 5, 'startup compaction rewrites the file to the kept entries');
});

test('the file is rotated back down once it grows past twice the cap', async (t) => {
  const dir = tmpdir(t);
  const file = path.join(dir, SLOW_FILE);
  const bus = await createBus(new MemoryStore(), {}, { slowCallsFile: file, maxCallTimings: 5 });
  for (let i = 0; i < 12; i++) await bus.status();
  assert.ok(readLines(file).length <= 10, `file must stay bounded, has ${readLines(file).length} lines`);
  const reloaded = await createBus(new MemoryStore(), {}, { slowCallsFile: file, maxCallTimings: 5 });
  assert.equal(reloaded.slowCalls({ limit: 100 }).length, 5);
  assert.deepEqual(byTime(reloaded.slowCalls({ limit: 100 })), byTime(bus.slowCalls({ limit: 100 })));
});

test('minMs filters fast calls out: non-slow calls are not listed as slow', async (t) => {
  const dir = tmpdir(t);
  const bus = await createBus(new MemoryStore(), {}, { slowCallsFile: path.join(dir, SLOW_FILE) });
  await bus.status();
  assert.equal(bus.slowCalls().length, 1, 'the fast call is recorded in the history');
  assert.deepEqual(bus.slowCalls({ minMs: 60_000 }), [], 'but it is not a slow call');
});

test('slowCalls itself records nothing', async (t) => {
  const dir = tmpdir(t);
  const bus = await createBus(new MemoryStore(), {}, { slowCallsFile: path.join(dir, SLOW_FILE) });
  await bus.status();
  const n = bus.slowCalls().length;
  bus.slowCalls(); bus.slowCalls({ limit: 5 }); bus.slowCalls({ minMs: 1000 });
  assert.equal(bus.slowCalls().length, n);
});

test('non-MCP methods (headSeq / listCapsules) stay untimed', async (t) => {
  const dir = tmpdir(t);
  const bus = await createBus(new MemoryStore(), {}, { slowCallsFile: path.join(dir, SLOW_FILE) });
  await bus.status();
  const n = bus.slowCalls().length;
  await bus.headSeq();
  await bus.listCapsules();
  assert.equal(bus.slowCalls().length, n);
});

test('corrupted JSONL lines are tolerated on reload', async (t) => {
  const dir = tmpdir(t);
  const file = path.join(dir, SLOW_FILE);
  const bus1 = await createBus(new MemoryStore(), {}, { slowCallsFile: file });
  await bus1.registerAgent({ name: 'alice', role: 'tester' });
  await bus1.status();
  fs.appendFileSync(file, 'this is not json\n');
  fs.appendFileSync(file, '{"tool": "bus_sta\n');
  fs.appendFileSync(file, '{"tool":123,"ms":"x","at":"bad"}\n');
  fs.appendFileSync(file, '\n');
  fs.appendFileSync(file, '{"tool":"bus_status","ms":42,"at":"2026-12-08T00:00:00.000Z"}\n');

  const bus2 = await createBus(new MemoryStore(), {}, { slowCallsFile: file });
  const calls = bus2.slowCalls({ limit: 100 });
  assert.equal(calls.length, 3, 'two recorded entries plus the one valid hand-written line');
  assert.ok(calls.some((e) => e.ms === 42 && e.tool === 'bus_status'));
});

test('a failed log write never blocks the timed call', async (t) => {
  const dir = tmpdir(t);
  // Point the log at a directory: every append fails with EISDIR.
  const bus = await createBus(new MemoryStore(), {}, { slowCallsFile: dir });
  await bus.status();
  await bus.registerAgent({ name: 'alice', role: 'tester' });
  const calls = bus.slowCalls();
  assert.equal(calls.length, 2, 'in-memory history still works when the log is unwritable');
  assert.deepEqual(calls.map((e) => e.tool).sort(), ['bus_register', 'bus_status']);
});

test('MemoryStore without a log path works in pure memory mode', async (t) => {
  const bus = await createBus(new MemoryStore(), {}, {});
  assert.equal(bus._slowCallsFile, null);
  await bus.status();
  assert.equal(bus.slowCalls().length, 1);
  assert.equal(bus.slowCalls()[0].tool, 'bus_status');
});

test('deleting the JSONL returns to memory mode (rollback)', async (t) => {
  const dir = tmpdir(t);
  const storeFile = path.join(dir, 'state.json');
  const bus1 = await createBus(new FileStore(storeFile), {}, {});
  await bus1.registerAgent({ name: 'alice', role: 'tester' });
  await bus1.status();
  assert.equal(bus1.slowCalls().length, 2);

  fs.unlinkSync(path.join(dir, SLOW_FILE));
  const bus2 = await createBus(new FileStore(storeFile), {}, {});
  assert.deepEqual(bus2.slowCalls(), [], 'no log file means an empty history, not an error');
  await bus2.status();
  assert.equal(bus2.slowCalls().length, 1, 'the bus keeps working and records new calls in memory');
});

test('a throwing call is still recorded and persisted', async (t) => {
  const dir = tmpdir(t);
  const file = path.join(dir, SLOW_FILE);
  const bus1 = await createBus(new MemoryStore(), {}, { slowCallsFile: file });
  await assert.rejects(bus1.sendMessage({ from: 'ghost', to: '*', body: 'x' }));
  assert.ok(bus1.slowCalls().some((e) => e.tool === 'bus_send'));

  const bus2 = await createBus(new MemoryStore(), {}, { slowCallsFile: file });
  assert.ok(bus2.slowCalls().some((e) => e.tool === 'bus_send'), 'the failed call survived the restart too');
});
