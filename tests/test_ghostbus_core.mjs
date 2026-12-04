/**
 * tests/test_ghostbus_core.mjs — GhostBus 中转核心单体测试（任务 #483）
 *
 * 跑法（在中转共享区根目录，先把基线解开）：
 *   base64 -d core-live-20261204.mjs.b64 > core-live-20261204.mjs
 *   node --test tests/test_ghostbus_core.mjs        # 全部通过，exit 0
 *
 * 基线来源：中转共享区 core-live-20261204.mjs.b64，A7A 现网 core.mjs 原样
 * （70904 字节，sha256 bb844ffb102c02b7e2035fd5bfaa1ba6b15f85e85a34f0a18464995391bff25a，
 * node --check 已过）。测试只读基线文件，绝不改现网、不改基线文件。
 *
 * 隔离方式：每项测试在自己的临时目录里用 FileStore 起一个全新实例
 * （createBus + FileStore），不联网，不动现网与仓库其他文件。
 *
 * 变异验证：用环境变量 GHOSTBUS_CORE_UNDER_TEST 指向另一份 core 实现
 * （如故意改坏的基线）再跑同一套测试，至少 1 项应失败，证明测试能
 * 检出缺陷。例如去掉 _heartbeat 里的 await this._save()（心跳不落盘版）：
 *   GHOSTBUS_CORE_UNDER_TEST=/tmp/core-mutant.mjs node --test tests/test_ghostbus_core.mjs
 *   # “心跳后 lastSeen 落盘”一项失败，其余通过
 *
 * 注意（与任务原文 ⑤ 的出入，已如实记录）：
 * 现网 core v0.7.0 里 cancelTask 把任务置为 cancelled 终态，没有任何
 * 路径能让 cancelled 任务回到 queued 再被领取——回排队的是租约过期
 * （⑥，见“租约过期后任务回排队”一项）。本套测试按实际行为断言：
 * 取消后任务不可再领；需要重新派活时应新建任务（舰队实际做法，见
 * #149 取消后改派 #152）。如需“取消即回排队”，请另派任务改核心。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CORE_PATH = process.env.GHOSTBUS_CORE_UNDER_TEST
  || path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'core-live-20261204.mjs');
const core = await import(pathToFileURL(CORE_PATH).href);
const { createBus, FileStore } = core;

const LEASE_MS = Number(process.env.GHOSTBUS_CLAIM_LEASE_MS || 2 * 60 * 60 * 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 全新隔离实例：临时目录 + FileStore，返回 bus 与数据文件路径。 */
async function newBus() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghostbus-core-test-'));
  const storeFile = path.join(dir, 'state.json');
  const bus = await createBus(new FileStore(storeFile), { id: 'test', name: 'GhostBus Core Test' });
  await bus.registerAgent({ name: 'chovy', role: 'coordinator' });
  await bus.registerAgent({ name: 'worker-01', role: 'worker' });
  await bus.registerAgent({ name: 'worker-02', role: 'worker' });
  return { bus, storeFile, dir };
}

/** 不经过 bus 内存，直接读回落盘的数据文件（心跳回归项的关键）。 */
function readStoreOnDisk(storeFile) {
  return JSON.parse(fs.readFileSync(storeFile, 'utf8'));
}

async function makeTask(bus, { assignee = 'worker-01', title = '单体测试任务' } = {}) {
  return bus.createTask({ from: 'chovy', title, assignee });
}

test('① 领取后租约 2 小时（claimExpiresAt 与领取时刻差 2 小时）', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  const claimed = await bus.claimTask(task.id, { by: 'worker-01' });
  assert.equal(claimed.status, 'claimed');
  assert.equal(claimed.claimedBy, 'worker-01');
  assert.ok(claimed.claimExpiresAt, '领取后应有 claimExpiresAt');
  const lease = Date.parse(claimed.claimExpiresAt) - Date.parse(claimed.updatedAt);
  assert.ok(Math.abs(lease - LEASE_MS) < 5000, `租约应为 ${LEASE_MS}ms，实测 ${lease}ms`);
});

test('② 同一任务被第二人领取时拒绝', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  await assert.rejects(
    bus.claimTask(task.id, { by: 'worker-02' }),
    (e) => e.code === 'ALREADY_CLAIMED' && /already claimed by worker-01/.test(e.message),
  );
  const [still] = await bus.listTasks({ status: 'claimed' });
  assert.equal(still.id, task.id);
  assert.equal(still.claimedBy, 'worker-01');
});

test('③ 心跳后 lastSeen 落盘（读回数据文件确认，不只是内存值）', async () => {
  const { bus, storeFile } = await newBus();
  const before = readStoreOnDisk(storeFile).agents.find((a) => a.name === 'worker-01');
  assert.ok(before.lastSeenAt, '注册后落盘应有 lastSeenAt');
  await sleep(1200); // 让时间戳必然前进，避免同毫秒误判
  await bus.heartbeat({ name: 'worker-01' });
  // 关键：不经过 bus 内存，直接读回落盘文件 —— 2026-11-30 真实缺陷
  // （_heartbeat 只改内存不落盘）的回归项，内存值正常也会失败。
  const after = readStoreOnDisk(storeFile).agents.find((a) => a.name === 'worker-01');
  assert.ok(
    Date.parse(after.lastSeenAt) > Date.parse(before.lastSeenAt),
    `落盘 lastSeenAt 应前进：${before.lastSeenAt} -> ${after.lastSeenAt}`,
  );
});

test('④ 完成只能由领取者标（他人完成拒绝）', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  await assert.rejects(
    bus.completeTask(task.id, { by: 'worker-02', result: '冒领' }),
    (e) => e.code === 'CONFLICT' && /claimed by worker-01/.test(e.message),
  );
  const [still] = await bus.listTasks({ status: 'claimed' });
  assert.equal(still.id, task.id);
  assert.equal(still.status, 'claimed');
});

test('⑤ 取消后任务进终态、不可再领（见文件头：与任务原文 ⑤ 的出入说明）', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  const cancelled = await bus.cancelTask(task.id, { by: 'chovy' });
  assert.equal(cancelled.status, 'cancelled');
  // 已取消的任务不在待领队列里，也不能再被领取
  const queued = await bus.listTasks({ status: 'queued' });
  assert.ok(!queued.some((t) => t.id === task.id), '已取消任务不应在 queued 队列里');
  await assert.rejects(
    bus.claimTask(task.id, { by: 'worker-01' }),
    (e) => e.code === 'CONFLICT' && /cannot be claimed/.test(e.message),
  );
  // 同名工作重新派活：新建任务可正常领取（舰队实际做法）
  const redo = await makeTask(bus, { title: '单体测试任务（改派）' });
  const reclaimed = await bus.claimTask(redo.id, { by: 'worker-01' });
  assert.equal(reclaimed.status, 'claimed');
});

test('⑥ 租约过期后任务回排队（落盘亦确认）', async () => {
  const { bus, storeFile } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  // 不等 2 小时：直接把落盘的 claimExpiresAt 改到过去，驱动过期检查
  const state = readStoreOnDisk(storeFile);
  state.tasks.find((t) => t.id === task.id).claimExpiresAt =
    new Date(Date.now() - 60 * 60 * 1000).toISOString();
  fs.writeFileSync(storeFile, JSON.stringify(state));
  const queued = await bus.listTasks({ status: 'queued' });
  const back = queued.find((t) => t.id === task.id);
  assert.ok(back, '过期任务应回排队');
  assert.equal(back.claimedBy, null);
  assert.equal(back.claimExpiresAt, null);
  // 回排队已落盘：重读数据文件确认
  const onDisk = readStoreOnDisk(storeFile).tasks.find((t) => t.id === task.id);
  assert.equal(onDisk.status, 'queued');
  // 回排队后可再被领取（仍限原指派人 worker-01 领取）
  const reclaimed = await bus.claimTask(task.id, { by: 'worker-01' });
  assert.equal(reclaimed.claimedBy, 'worker-01');
});

test('⑦ 领取者可完成任务（完成路径正向对照）', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  const done = await bus.completeTask(task.id, { by: 'worker-01', result: '做完了' });
  assert.equal(done.status, 'done');
  assert.equal(done.result, '做完了');
  assert.equal(done.claimExpiresAt, null);
});

test('⑧ 租约未过期时 listTasks 不会误回收', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  await bus.listTasks(); // 轮询类读取不应改写租约
  const [still] = await bus.listTasks({ status: 'claimed' });
  assert.equal(still.id, task.id);
  assert.equal(still.claimedBy, 'worker-01');
  assert.ok(still.claimExpiresAt);
});

test('⑨ 完成未领取的任务被拒绝', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await assert.rejects(
    bus.completeTask(task.id, { by: 'worker-01', result: '没领就想交' }),
    (e) => e.code === 'CONFLICT' && /is not claimed/.test(e.message),
  );
});

test('⑩ 已完成任务不可再取消', async () => {
  const { bus } = await newBus();
  const task = await makeTask(bus);
  await bus.claimTask(task.id, { by: 'worker-01' });
  await bus.completeTask(task.id, { by: 'worker-01', result: '做完了' });
  await assert.rejects(
    bus.cancelTask(task.id, { by: 'chovy' }),
    (e) => e.code === 'CONFLICT' && /already done/.test(e.message),
  );
});

test('⑪ 心跳后成员列表可见更新的 lastSeen（内存侧对照）', async () => {
  const { bus } = await newBus();
  const before = (await bus.listAgents()).find((a) => a.name === 'worker-01');
  await sleep(1200);
  await bus.heartbeat({ name: 'worker-01' });
  const after = (await bus.listAgents()).find((a) => a.name === 'worker-01');
  assert.ok(Date.parse(after.lastSeenAt) > Date.parse(before.lastSeenAt));
  assert.equal(after.online, true);
});
