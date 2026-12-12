#!/usr/bin/env node
// test_journal_compaction_check.mjs — JournalStore 压实核对新测试（任务 #986）
//
// 用法：
//   node test_journal_compaction_check.mjs [core 路径] [check 脚本路径]
//   缺省 core 为仓库根 ../ghostbus-core-976.mjs、check 脚本为仓库根
//   ../journal_compaction_check.mjs（总管入库时改默认路径）。
//
// 覆盖：阈值下不压实、阈值上压实、字节阈值、压实后完整性、重启恢复、
// 空 store、损坏 journal 行的现有行为、核对脚本退出码，以及基线对照
// （故意改坏触发阈值的 core 副本上核对脚本必须变红）。
// 只用临时目录，不碰现网数据、不连中转、零第三方依赖。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const here = path.dirname(new URL(import.meta.url).pathname);
const corePath = process.argv[2] ? path.resolve(process.argv[2]) : path.join(here, '..', 'ghostbus-core-976.mjs');
const checkPath = process.argv[3] ? path.resolve(process.argv[3]) : path.join(here, '..', 'journal_compaction_check.mjs');

const { JournalStore } = await import(pathToFileURL(corePath).href);

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name} — ${err && err.message ? err.message : err}`);
  }
}

function freshState() {
  return {
    workspace: { name: 'compaction-test' },
    agents: [], messages: [], tasks: [], events: [], files: {},
    counter: 0,
  };
}

function journalStats(journalFile) {
  const text = fs.readFileSync(journalFile, 'utf8');
  return { bytes: Buffer.byteLength(text), lines: text.split('\n').filter((l) => l.trim()).length };
}

function snapshotGen(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))._journalGen;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-compaction-test-'));
let seq = 0;
function tmpFile() {
  seq += 1;
  return path.join(tmp, `case-${seq}`, 'state.json');
}

async function writeMessages(store, state, from, to, pad = 0) {
  for (let i = from; i <= to; i += 1) {
    state.messages.push({ id: i, body: `rec-${i}${pad ? `-${'x'.repeat(pad)}` : ''}` });
    state.counter = i;
    await store.save(state);
  }
}

try {
  await test('below record threshold: no compaction (records == limit does not trigger)', async () => {
    const file = tmpFile();
    const store = new JournalStore(file, { compactRecords: 3, compactBytes: 1_000_000 });
    const state = freshState();
    await store.save(state);
    await writeMessages(store, state, 1, 3);
    assert.equal(snapshotGen(file), 0, 'snapshot must still be gen 0 at exactly 3 records');
    assert.equal(journalStats(`${file}.journal`).lines, 4, 'journal = header + 3 records');
  });

  await test('above record threshold: compaction triggers and journal falls back to header', async () => {
    const file = tmpFile();
    const store = new JournalStore(file, { compactRecords: 3, compactBytes: 1_000_000 });
    const state = freshState();
    await store.save(state);
    await writeMessages(store, state, 1, 3);
    const bytesBefore = journalStats(`${file}.journal`).bytes;
    await writeMessages(store, state, 4, 4); // 4th record: _records(4) > 3
    assert.equal(snapshotGen(file), 4);
    const after = journalStats(`${file}.journal`);
    assert.equal(after.lines, 1, 'journal restarted to header only');
    assert.ok(after.bytes < bytesBefore, `journal bytes fell back ${bytesBefore} -> ${after.bytes}`);
  });

  await test('byte threshold branch: compaction triggers on journal bytes', async () => {
    const file = tmpFile();
    const store = new JournalStore(file, { compactRecords: 1_000_000, compactBytes: 1024 });
    const state = freshState();
    await store.save(state);
    let triggerAt = 0;
    for (let i = 1; i <= 50 && !triggerAt; i += 1) {
      await writeMessages(store, state, i, i, 180);
      if (snapshotGen(file) > 0) triggerAt = i;
    }
    assert.ok(triggerAt > 1, `expected byte-triggered compaction after a few writes, got triggerAt=${triggerAt}`);
    assert.equal(snapshotGen(file), triggerAt);
    assert.equal(journalStats(`${file}.journal`).lines, 1);
  });

  await test('post-compaction integrity: snapshot + reload hold every record item-for-item', async () => {
    const file = tmpFile();
    const store = new JournalStore(file, { compactRecords: 5, compactBytes: 1_000_000 });
    const state = freshState();
    await store.save(state);
    await writeMessages(store, state, 1, 6); // compacts at 6
    const snap = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete snap._journalGen;
    assert.deepEqual(snap.messages, state.messages);
    assert.equal(snap.counter, 6);
    const reloaded = await new JournalStore(file).load();
    assert.deepEqual(reloaded, state);
  });

  await test('restart recovery: reopen after compaction plus further appends stays complete', async () => {
    const file = tmpFile();
    const store = new JournalStore(file, { compactRecords: 3, compactBytes: 1_000_000 });
    const state = freshState();
    await store.save(state);
    await writeMessages(store, state, 1, 4); // compacts at 4
    await writeMessages(store, state, 5, 6); // journaled on top of snapshot
    const reopened = await new JournalStore(file).load();
    assert.deepEqual(reopened, state);
    assert.equal(reopened.messages.length, 6);
    assert.equal(reopened.counter, 6);
  });

  await test('empty store: load() of a missing file returns null', async () => {
    const file = tmpFile();
    const loaded = await new JournalStore(file).load();
    assert.equal(loaded, null);
  });

  await test('corrupt journal line: existing behavior replays the clean prefix and heals by compacting', async () => {
    // 现有行为（按实现如实断言）：重放遇不可解析行即停（torn），只保留
    // 坏行之前的完整前缀；load 随即压实自愈，坏字节被清掉——不抛错、
    // 不重置为全空。
    const file = tmpFile();
    const store = new JournalStore(file, { compactRecords: 1000, compactBytes: 1_000_000 });
    const state = freshState();
    await store.save(state);
    await writeMessages(store, state, 1, 3);
    fs.appendFileSync(`${file}.journal`, 'this is not json{{{\n');
    const loaded = await new JournalStore(file).load();
    assert.deepEqual(loaded, state, 'prefix before the corrupt line must survive');
    assert.equal(snapshotGen(file), 3, 'healing compaction folds prefix into snapshot gen 3');
    assert.equal(journalStats(`${file}.journal`).lines, 1, 'corrupt bytes gone after heal');
  });

  await test('check script exit code: 0 and all PASS on the baseline core', async () => {
    const run = spawnSync(process.execPath, [checkPath, corePath], { encoding: 'utf8', timeout: 180_000 });
    assert.equal(run.status, 0, `expected exit 0, got ${run.status}\n${run.stdout}\n${run.stderr}`);
    assert.match(run.stdout, /summary: \d+ passed, 0 failed/);
    assert.doesNotMatch(run.stdout, /^FAIL /m);
  });

  await test('baseline contrast: check script turns red on a core copy with a broken record threshold', async () => {
    const coreText = fs.readFileSync(corePath, 'utf8');
    const needle = 'opts.compactRecords || 1000';
    assert.ok(coreText.includes(needle), `baseline must contain ${JSON.stringify(needle)} to break it`);
    const brokenPath = path.join(tmp, 'ghostbus-core-broken-threshold.mjs');
    fs.writeFileSync(brokenPath, coreText.replace(needle, 'opts.compactRecords || 100000000'));
    const run = spawnSync(process.execPath, [checkPath, brokenPath], { encoding: 'utf8', timeout: 180_000 });
    assert.notEqual(run.status, 0, `expected non-zero exit on broken threshold\n${run.stdout}\n${run.stderr}`);
    assert.match(run.stdout, /^FAIL A record threshold crossed/m);
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`summary: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
