#!/usr/bin/env node
// journal_compaction_check.mjs — JournalStore 快照压实触发只读核对（任务 #986）
//
// 用法：
//   node journal_compaction_check.mjs [core 路径]
//   core 路径缺省为与本脚本同目录的 ./ghostbus-core-1249.mjs
//   （即共享区 ghostbus-core-1249.mjs.b64 解码后的文件放在脚本旁）。
//
// 核对对象（基线 ghostbus-core-1249.mjs，JournalStore）：
//   - 默认阈值：_compactBytes = opts.compactBytes || 1_000_000（430 行）、
//     _compactRecords = opts.compactRecords || 1000（431 行）；
//   - 触发判定：save() 追加 journal 记录后，
//     if (this._journalBytes > this._compactBytes ||
//         this._records > this._compactRecords) await this._compact(state)
//     （571 行，严格大于：恰好 1000 条记录不压实，第 1001 条才压实）；
//   - 压实动作 _compact()（494 行）：全量快照（含 _journalGen）先写
//     <file>.tmp.<pid>.<rand>（0600）再 rename 到 <file>；随后 journal
//     临时文件只写一行头 {"v":1,"base":<gen>} 再 rename 覆盖
//     <file>.journal；两个 rename 各自原子、合起来非原子，靠重放时
//     跳过 gen <= 快照 _journalGen 的记录兜底崩溃窗口。
//
// 本脚本只在临时目录里实例化 JournalStore，不碰现网数据、不连中转、
// 零第三方依赖。逐项输出 PASS/FAIL 与关键数字；全过退出 0，任一
// 失败退出 1 并指出哪项。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const coreArg = process.argv[2];
const corePath = coreArg
  ? path.resolve(coreArg)
  : new URL('./ghostbus-core-1249.mjs', import.meta.url).pathname;

const EXPECTED_COMPACT_RECORDS = 1000;
const EXPECTED_COMPACT_BYTES = 1_000_000;

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed += 1; console.log(`PASS ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
}

function freshState() {
  return {
    workspace: { name: 'compaction-check' },
    agents: [], messages: [], tasks: [], events: [], files: {},
    counter: 0,
  };
}

function journalStats(journalFile) {
  const text = fs.readFileSync(journalFile, 'utf8');
  const lines = text.split('\n').filter((l) => l.trim()).length;
  return { bytes: Buffer.byteLength(text), lines };
}

function snapshotOf(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function sameState(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function messagesMatch(state, expected) {
  if (!state || !Array.isArray(state.messages)) return false;
  if (state.messages.length !== expected.length) return false;
  return state.messages.every((m, i) => JSON.stringify(m) === JSON.stringify(expected[i]));
}

async function main() {
  console.log(`core: ${corePath}`);
  console.log(`expected defaults: compactRecords=${EXPECTED_COMPACT_RECORDS} compactBytes=${EXPECTED_COMPACT_BYTES} (strict >, checked at save-append)`);
  const { JournalStore } = await import(pathToFileURL(corePath).href);
  if (typeof JournalStore !== 'function') {
    check('core exports JournalStore', false, 'export missing');
    return;
  }
  check('core exports JournalStore', true);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-compaction-check-'));
  try {
    // ---- 场景 A：默认记录数阈值（不传 opts，用真实默认值 1000）----
    const fileA = path.join(tmp, 'a', 'state.json');
    const journalA = `${fileA}.journal`;
    const storeA = new JournalStore(fileA);
    const stateA = freshState();
    await storeA.save(stateA); // 首写：落快照（gen 0），journal 只剩头行
    const snap0 = snapshotOf(fileA);
    const j0 = journalStats(journalA);
    check('A initial save lays snapshot gen=0, journal header only',
      snap0._journalGen === 0 && j0.lines === 1,
      `snapshotGen=${snap0._journalGen} journalLines=${j0.lines} journalBytes=${j0.bytes}`);

    const expectedA = [];
    for (let i = 1; i <= EXPECTED_COMPACT_RECORDS; i += 1) {
      const msg = { id: i, body: `rec-${i}` };
      expectedA.push(msg);
      stateA.messages.push(msg);
      stateA.counter = i;
      await storeA.save(stateA);
    }
    const snapAt = snapshotOf(fileA);
    const jAt = journalStats(journalA);
    check(`A at threshold (${EXPECTED_COMPACT_RECORDS} journal records) no compaction yet`,
      snapAt._journalGen === 0 && jAt.lines === EXPECTED_COMPACT_RECORDS + 1,
      `writes=${EXPECTED_COMPACT_RECORDS} snapshotGen=${snapAt._journalGen} journalLines=${jAt.lines} journalBytes=${jAt.bytes}`);

    // 压实前可读性：新实例 load = 快照 + journal 重放，逐条一致。
    const preState = await new JournalStore(fileA).load();
    check('A pre-compaction reload replays all records item-for-item',
      messagesMatch(preState, expectedA) && preState.counter === EXPECTED_COMPACT_RECORDS,
      `reloadedMessages=${preState ? preState.messages.length : 'null'} counter=${preState && preState.counter}`);

    // 第 1001 条记录跨过阈值（_records > 1000）→ 压实。
    const triggerMsg = { id: EXPECTED_COMPACT_RECORDS + 1, body: `rec-${EXPECTED_COMPACT_RECORDS + 1}` };
    expectedA.push(triggerMsg);
    stateA.messages.push(triggerMsg);
    stateA.counter = EXPECTED_COMPACT_RECORDS + 1;
    await storeA.save(stateA);
    const snapAfter = snapshotOf(fileA);
    const jAfter = journalStats(journalA);
    check('A record threshold crossed: compaction triggered, journal falls back to header',
      snapAfter._journalGen === EXPECTED_COMPACT_RECORDS + 1 && jAfter.lines === 1 && jAfter.bytes < jAt.bytes,
      `writes=${EXPECTED_COMPACT_RECORDS + 1} snapshotGen=${snapAfter._journalGen} journalBytes ${jAt.bytes} -> ${jAfter.bytes} journalLines ${jAt.lines} -> ${jAfter.lines}`);
    const { _journalGen, ...snapState } = snapAfter;
    check('A snapshot after compaction holds every record item-for-item',
      messagesMatch(snapState, expectedA) && snapState.counter === EXPECTED_COMPACT_RECORDS + 1,
      `snapshotMessages=${Array.isArray(snapState.messages) ? snapState.messages.length : 'n/a'}`);

    // 重启重开：新实例 load 后记录仍完整且与压实前逐条一致。
    const reopenedA = await new JournalStore(fileA).load();
    check('A reopen after compaction: all records intact',
      messagesMatch(reopenedA, expectedA) && reopenedA.counter === EXPECTED_COMPACT_RECORDS + 1 && sameState(reopenedA, stateA),
      `reloadedMessages=${reopenedA ? reopenedA.messages.length : 'null'} counter=${reopenedA && reopenedA.counter}`);

    // ---- 场景 B：字节阈值分支（opts 缩小阈值，只验 > compactBytes 这一支）----
    const byteLimit = 2048;
    const fileB = path.join(tmp, 'b', 'state.json');
    const journalB = `${fileB}.journal`;
    const storeB = new JournalStore(fileB, { compactBytes: byteLimit, compactRecords: 1_000_000 });
    const stateB = freshState();
    await storeB.save(stateB);
    const expectedB = [];
    let preTriggerBytes = 0;
    let belowOk = false;
    let triggerAt = 0;
    for (let i = 1; i <= 100; i += 1) {
      const msg = { id: i, body: `pad-${i}-${'x'.repeat(180)}` };
      expectedB.push(msg);
      stateB.messages.push(msg);
      stateB.counter = i;
      const beforeBytes = journalStats(journalB).bytes;
      await storeB.save(stateB);
      const snap = snapshotOf(fileB);
      if (snap._journalGen === 0) {
        // 头行 {"v":1,"base":0}\n 共 17 字节不计入 _journalBytes；
        // 计数字节 = journal 文件字节 - 17，未压实即应 <= compactBytes。
        if (journalStats(journalB).bytes - 17 <= byteLimit) belowOk = true;
        preTriggerBytes = journalStats(journalB).bytes;
      } else {
        triggerAt = i;
        preTriggerBytes = beforeBytes;
        break;
      }
    }
    const snapB = snapshotOf(fileB);
    const jB = journalStats(journalB);
    check('B below byte threshold no compaction', belowOk,
      `compactBytes=${byteLimit} journalFileBytesBeforeTrigger=${preTriggerBytes} countedBytesBeforeTrigger=${preTriggerBytes - 17} (17B header excluded from counter)`);
    check('B byte threshold crossed: compaction triggered, journal falls back to header',
      triggerAt > 0 && snapB._journalGen === triggerAt && jB.lines === 1,
      `triggerWrite=${triggerAt} snapshotGen=${snapB._journalGen} journalBytesAfter=${jB.bytes} journalLinesAfter=${jB.lines}`);
    const reopenedB = await new JournalStore(fileB).load();
    check('B reopen after byte-triggered compaction: all records intact',
      messagesMatch(reopenedB, expectedB) && reopenedB.counter === triggerAt,
      `reloadedMessages=${reopenedB ? reopenedB.messages.length : 'null'} counter=${reopenedB && reopenedB.counter}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main()
  .then(() => {
    console.log(`summary: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  })
  .catch((err) => {
    console.log(`FAIL check script crashed — ${err && err.stack ? err.stack : err}`);
    console.log(`summary: ${passed} passed, ${failed + 1} failed`);
    process.exit(1);
  });
