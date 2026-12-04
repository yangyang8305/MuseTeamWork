/**
 * test_ghostbus_put_guard.mjs — #498 中转 workspace_put_file 同名上传冲突防护验收测试。
 *
 * 对 core.mjs 的 _putFile 做 7 项检查（任务要求不少于 6 项）：
 *  1. 同名异内容写入被拒绝（409 CONFLICT），且原内容保持不变；
 *  2. 同名同内容写入放行（幂等重传）；
 *  3. 新路径写入放行；
 *  4. 拒绝报错里写明已有文件的 sha256；
 *  5. 空路径仍被拒绝；
 *  6. 含 .. 的路径仍被拒绝；
 *  7. 与现网 core（未修版基线）行为对照：基线会静默覆盖异内容（缺陷），
 *     被测 core 必须拒绝——同一套测试跑基线时本项与第 1、4 项失败，能检出缺陷。
 *
 * 用法（被测 core 路径可传参，默认改后版）：
 *   node tests/test_ghostbus_put_guard.mjs [core-path]
 *   node tests/test_ghostbus_put_guard.mjs ../core-put-guard.mjs   # 改后版：7 项全过
 *   CORE_UNDER_TEST=../core-live-20261205.mjs node --test tests/test_ghostbus_put_guard.mjs # 基线：至少 3 项失败
 * 也可直接用 node --test 跑（node:test 会执行本文件）。
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// 被测 core：环境变量 CORE_UNDER_TEST 优先，其次命令行参数，默认改后版。
// （node --test 会把位置参数当测试文件路径，所以用 --test 跑基线时请用环境变量。）
const CORE_ARG = process.env.CORE_UNDER_TEST || process.argv[2];
const CORE_PATH = CORE_ARG
  ? (path.isAbsolute(CORE_ARG) ? CORE_ARG : path.resolve(HERE, CORE_ARG))
  : path.join(HERE, '..', 'core-put-guard.mjs');
// 未修版基线固定取 tests/../core-live-20261205.mjs（任务 #498 基线，sha 已核对）。
const BASELINE_PATH = path.join(HERE, '..', 'core-live-20261205.mjs');

const { createBus, MemoryStore } = await import(pathToFileURL(CORE_PATH).href);
const baselineMod = await import(pathToFileURL(BASELINE_PATH).href);

async function freshBus(mod = { createBus, MemoryStore }) {
  const bus = await mod.createBus(new mod.MemoryStore(), { id: 'test', name: 'Put Guard Test' });
  await bus.registerAgent({ name: 'worker-01', role: 'worker' });
  return bus;
}

const PATH = 'guard/probe.txt';
const V1 = 'first version\n';
const V2 = 'second version, different content\n';

test('1. 同名异内容写入被拒绝，且原内容保持不变', async () => {
  const bus = await freshBus();
  await bus.putFile({ by: 'worker-01', path: PATH, text: V1 });
  await assert.rejects(
    bus.putFile({ by: 'worker-01', path: PATH, text: V2 }),
    (e) => e.code === 'CONFLICT',
  );
  const after = await bus.getFile(PATH);
  assert.equal(after.text, V1);
});

test('2. 同名同内容写入放行（幂等重传）', async () => {
  const bus = await freshBus();
  await bus.putFile({ by: 'worker-01', path: PATH, text: V1 });
  const res = await bus.putFile({ by: 'worker-01', path: PATH, text: V1 });
  assert.equal(res.path, PATH);
  assert.equal((await bus.getFile(PATH)).text, V1);
});

test('3. 新路径写入放行', async () => {
  const bus = await freshBus();
  const res = await bus.putFile({ by: 'worker-01', path: 'guard/fresh.txt', text: V2 });
  assert.equal(res.path, 'guard/fresh.txt');
  assert.equal((await bus.getFile('guard/fresh.txt')).text, V2);
});

test('4. 拒绝报错里写明已有文件的 sha256', async () => {
  const bus = await freshBus();
  await bus.putFile({ by: 'worker-01', path: PATH, text: V1 });
  const existingSha = sha256(V1);
  let err = null;
  try {
    await bus.putFile({ by: 'worker-01', path: PATH, text: V2 });
  } catch (e) { err = e; }
  assert.ok(err, '异内容写入应抛错');
  assert.equal(err.code, 'CONFLICT');
  assert.ok(err.message.includes(existingSha), `报错应含已有 sha256 ${existingSha}，实际：${err.message}`);
  assert.ok(err.message.includes(PATH), '报错应写明冲突路径');
});

test('5. 空路径仍被拒绝', async () => {
  const bus = await freshBus();
  await assert.rejects(bus.putFile({ by: 'worker-01', path: '', text: V1 }));
});

test('6. 含 .. 的路径仍被拒绝', async () => {
  const bus = await freshBus();
  await assert.rejects(bus.putFile({ by: 'worker-01', path: 'guard/../probe.txt', text: V1 }));
  await assert.rejects(bus.putFile({ by: 'worker-01', path: '../escape.txt', text: V1 }));
});

test('7. 与现网 core（未修版基线）行为对照：基线静默覆盖，被测版拒绝', async () => {
  // 基线：同名异内容写入成功、原内容被覆盖（这就是 #490/#493 事故的根因）。
  const base = await freshBus(baselineMod);
  await base.putFile({ by: 'worker-01', path: PATH, text: V1 });
  await base.putFile({ by: 'worker-01', path: PATH, text: V2 });
  assert.equal((await base.getFile(PATH)).text, V2, '基线应静默覆盖（缺陷行为）');
  // 被测版：同一操作必须拒绝、原内容不变。
  const bus = await freshBus();
  await bus.putFile({ by: 'worker-01', path: PATH, text: V1 });
  await assert.rejects(
    bus.putFile({ by: 'worker-01', path: PATH, text: V2 }),
    (e) => e.code === 'CONFLICT',
  );
  assert.equal((await bus.getFile(PATH)).text, V1);
});
