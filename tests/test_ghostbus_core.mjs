// tests/test_ghostbus_core.mjs — GhostBus core 模块合并候选（任务 #1711，只出候选未合入）
// 来源三件（#1680 ghostbus 组 3 件 / 22124B）：
//   单体组节：test_ghostbus_core.mjs（9956B，11 例）
//   结合组节：test_ghostbus_approve_guard_927.mjs（7072B，8 例，守卫件独立成节不与 core 节混编）
//   结合组节：test_ghostbus_cancel_guard_938.mjs（5096B，9 例，守卫件独立成节不与 core 节混编）
// 系统组：三件原件均不连现网、无系统级用例，本组为空节，不造假用例。
// 断言原文不改语义；同名辅助（freshBus 等）按节后缀隔离；approve 节原脚本型
// test()/process.exit 改为 node:test 注册，断言与用例名不变。
// core 加载沿用各原件环境变量与默认路径：
//   core 节 GHOSTBUS_CORE_UNDER_TEST，默认 ../core-live-20261204.mjs
//   approve 节 CORE_PATH，默认 ../ghostbus-core-938.mjs（缺失回退 ../core.mjs）
//   cancel 节 TEST_CORE_SRC，默认 ../ghostbus-core-938.mjs
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---- 节 test_ghostbus_core.mjs：加载与辅助 ----
const CORE_PATH_core = process.env.GHOSTBUS_CORE_UNDER_TEST
  || path.join(HERE, '..', 'core-live-20261204.mjs');
const { createBus: createBus_core, FileStore: FileStore_core } =
  await import(pathToFileURL(CORE_PATH_core).href);
const LEASE_MS = Number(process.env.GHOSTBUS_CLAIM_LEASE_MS || 2 * 60 * 60 * 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function newBus() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghostbus-core-test-'));
  const storeFile = path.join(dir, 'state.json');
  const bus = await createBus_core(new FileStore_core(storeFile), { id: 'test', name: 'GhostBus Core Test' });
  await bus.registerAgent({ name: 'chovy', role: 'coordinator' });
  await bus.registerAgent({ name: 'worker-01', role: 'worker' });
  await bus.registerAgent({ name: 'worker-02', role: 'worker' });
  return { bus, storeFile, dir };
}
function readStoreOnDisk(storeFile) {
  return JSON.parse(fs.readFileSync(storeFile, 'utf8'));
}
async function makeTask(bus, { assignee = 'worker-01', title = '单体测试任务' } = {}) {
  return bus.createTask({ from: 'chovy', title, assignee });
}

// ---- 节 test_ghostbus_approve_guard_927.mjs：加载与辅助 ----
const core938Path_approve927 = path.join(HERE, '..', 'ghostbus-core-938.mjs');
const siblingCorePath_approve927 = path.join(HERE, '..', 'core.mjs');
const corePath_approve927 = process.env.CORE_PATH
  ? path.resolve(process.env.CORE_PATH)
  : (fs.existsSync(core938Path_approve927) ? core938Path_approve927 : siblingCorePath_approve927);
const { GhostBus: GhostBus_approve927, FileStore: FileStore_approve927 } =
  await import(pathToFileURL(corePath_approve927).href);
async function freshBus_approve927() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-approve-927-'));
  const bus = new GhostBus_approve927(new FileStore_approve927(path.join(dir, 'store.json')), {}, { requireTokens: true });
  await bus.init();
  const coord = await bus.registerAgent({ name: 'boss', role: 'coordinator' });
  const worker = await bus.registerAgent({ name: 'worker-a', role: 'worker' });
  const other = await bus.registerAgent({ name: 'worker-b', role: 'worker' });
  return { bus, dir, tok: { boss: coord.token, 'worker-a': worker.token, 'worker-b': other.token } };
}
async function expectCode_approve927(promise, code) {
  try { await promise; } catch (e) {
    assert.equal(e.code, code, `expected code ${code}, got ${e.code} (${e.message})`);
    return e;
  }
  assert.fail(`expected rejection with code ${code}, but call succeeded`);
}
async function getTask_approve927(bus, id) {
  const tasks = await bus.listTasks({});
  return tasks.find((t) => t.id === id);
}

// ---- 节 test_ghostbus_cancel_guard_938.mjs：加载与辅助 ----
const CORE_SRC_cancel938 = process.env.TEST_CORE_SRC || path.join(HERE, '..', 'ghostbus-core-938.mjs');
const tmp_cancel938 = fs.mkdtempSync(path.join(os.tmpdir(), 'task938-'));
fs.copyFileSync(path.resolve(CORE_SRC_cancel938), path.join(tmp_cancel938, 'core-under-test.mjs'));
const { GhostBus: GhostBus_cancel938, MemoryStore: MemoryStore_cancel938 } = await import(
  pathToFileURL(path.join(tmp_cancel938, 'core-under-test.mjs')).href);
async function freshBus_cancel938() {
  const bus = new GhostBus_cancel938(new MemoryStore_cancel938(), { name: "test-938" });
  await bus.registerAgent({ name: "chovy", role: "coordinator" });
  await bus.registerAgent({ name: "worker-01", role: "member" });
  await bus.registerAgent({ name: "worker-02", role: "member" });
  await bus.registerAgent({ name: "console", role: "system" });
  return bus;
}
async function snapshot_cancel938(bus, id) {
  const t = (await bus.listTasks({})).find((x) => x.id === id)
    || bus.state.tasks.find((x) => x.id === id);
  return { status: t.status, history: t.history.length,
           events: bus.state.events.length,
           seq: bus.state.events.at(-1)?.seq ?? 0 };
}
const codeOf_cancel938 = async (p) => { try { await p; return null; } catch (e) { return e.code || e.message; } };

describe('单体', () => {
  describe('test_ghostbus_core.mjs', () => {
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
  });
});

describe('结合', () => {
  describe('test_ghostbus_approve_guard_927.mjs', () => {
    // 1. Member self-approving own needs-approval task (assigned to self): FORBIDDEN, unchanged.
    test('member self-approve own needs-approval task is FORBIDDEN, status unchanged', async () => {
      const { bus, tok } = await freshBus_approve927();
      const t = await bus.createTask({ from: 'worker-a', title: 'self', assignee: 'worker-a', needsApproval: true, token: tok['worker-a'] });
      const e = await expectCode_approve927(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
      assert.match(e.message, /only the coordinator can approve tasks/);
      assert.match(e.message, /worker/);
      const after = await getTask_approve927(bus, t.id);
      assert.equal(after.status, 'needs-approval');
      assert.equal(after.approvedBy, null);
    });

    // 2. Member approving another member's needs-approval task: FORBIDDEN, unchanged.
    test('member approving another member task is FORBIDDEN, status unchanged', async () => {
      const { bus, tok } = await freshBus_approve927();
      const t = await bus.createTask({ from: 'worker-b', title: 'theirs', assignee: 'worker-b', needsApproval: true, token: tok['worker-b'] });
      await expectCode_approve927(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
      const after = await getTask_approve927(bus, t.id);
      assert.equal(after.status, 'needs-approval');
      assert.equal(after.approvedBy, null);
    });

    // 3. Coordinator approving needs-approval task: normal release, shape unchanged.
    test('coordinator approve releases task (queued, approvedBy, history, event)', async () => {
      const { bus, tok } = await freshBus_approve927();
      const t = await bus.createTask({ from: 'worker-a', title: 'please', needsApproval: true, token: tok['worker-a'] });
      const r = await bus.approveTask(t.id, { by: 'boss', token: tok.boss });
      assert.equal(r.id, t.id);
      assert.equal(r.status, 'queued');
      assert.equal(r.approvedBy, 'boss');
      assert.ok(r.history.some((h) => h.action === 'approved' && h.by === 'boss'));
      assert.ok(bus.state.events.some((ev) => ev.type === 'task.approve' && ev.actor === 'boss'));
    });

    // 4. Coordinator approving a non-needs-approval task: still CONFLICT.
    test('coordinator approving queued task is CONFLICT', async () => {
      const { bus, tok } = await freshBus_approve927();
      const t = await bus.createTask({ from: 'worker-a', title: 'plain', token: tok['worker-a'] });
      assert.equal(t.status, 'queued');
      await expectCode_approve927(bus.approveTask(t.id, { by: 'boss', token: tok.boss }), 'CONFLICT');
    });

    // 5. Member approving a non-needs-approval task: FORBIDDEN (role gate runs
    //    before the status check, so members never see CONFLICT here).
    test('member approving queued task is FORBIDDEN (gate before status check)', async () => {
      const { bus, tok } = await freshBus_approve927();
      const t = await bus.createTask({ from: 'worker-a', title: 'plain', token: tok['worker-a'] });
      await expectCode_approve927(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
      assert.equal((await getTask_approve927(bus, t.id)).status, 'queued');
    });

    // 6. Rejected approval writes no history 'approved' record and no event.
    test('rejected member approval leaves no approved history and no task.approve event', async () => {
      const { bus, tok } = await freshBus_approve927();
      const t = await bus.createTask({ from: 'worker-a', title: 'self', needsApproval: true, token: tok['worker-a'] });
      const histBefore = (await getTask_approve927(bus, t.id)).history.length;
      await expectCode_approve927(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
      const after = await getTask_approve927(bus, t.id);
      assert.equal(after.history.length, histBefore);
      assert.ok(!after.history.some((h) => h.action === 'approved'));
      assert.ok(!bus.state.events.some((ev) => ev.type === 'task.approve'));
    });

    // 7. Unregistered caller: original UNKNOWN_AGENT rejection, not masked by role gate.
    test('unregistered caller is UNKNOWN_AGENT', async () => {
      const { bus, tok } = await freshBus_approve927();
      const t = await bus.createTask({ from: 'worker-a', title: 'x', needsApproval: true, token: tok['worker-a'] });
      await expectCode_approve927(bus.approveTask(t.id, { by: 'ghost', token: 'whatever' }), 'UNKNOWN_AGENT');
    });

    // 8. Wrong token (member and coordinator names alike): AGENT_AUTH, not FORBIDDEN.
    test('wrong token is AGENT_AUTH for member and coordinator names', async () => {
      const { bus, tok } = await freshBus_approve927();
      const t = await bus.createTask({ from: 'worker-a', title: 'x', needsApproval: true, token: tok['worker-a'] });
      await expectCode_approve927(bus.approveTask(t.id, { by: 'worker-a', token: 'wrong-token' }), 'AGENT_AUTH');
      await expectCode_approve927(bus.approveTask(t.id, { by: 'boss', token: 'wrong-token' }), 'AGENT_AUTH');
      assert.equal((await getTask_approve927(bus, t.id)).status, 'needs-approval');
    });
  });
  describe('test_ghostbus_cancel_guard_938.mjs', () => {
    test("成员取消他人创建的 queued 任务被拒 FORBIDDEN 且状态/history/事件不变", async () => {
      const bus = await freshBus_cancel938();
      const t = await bus.createTask({ from: "worker-01", title: "w1 的任务", assignee: "worker-01" });
      const before = await snapshot_cancel938(bus, t.id);
      assert.equal(await codeOf_cancel938(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
      assert.deepEqual(await snapshot_cancel938(bus, t.id), before);
    });

    test("成员取消他人 claimed 任务被拒", async () => {
      const bus = await freshBus_cancel938();
      const t = await bus.createTask({ from: "chovy", title: "派给 w1", assignee: "worker-01" });
      await bus.claimTask(t.id, { by: "worker-01" });
      assert.equal(await codeOf_cancel938(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
      assert.equal((await snapshot_cancel938(bus, t.id)).status, "claimed");
    });

    test("被派成员（assignee）但非创建者取消被拒", async () => {
      const bus = await freshBus_cancel938();
      const t = await bus.createTask({ from: "chovy", title: "派给 w2", assignee: "worker-02" });
      assert.equal(await codeOf_cancel938(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
    });

    test("创建者取消自己 queued 成功", async () => {
      const bus = await freshBus_cancel938();
      const t = await bus.createTask({ from: "worker-01", title: "自建", assignee: "worker-02" });
      const r = await bus.cancelTask(t.id, { by: "worker-01" });
      assert.equal(r.status, "cancelled");
      assert.ok(r.history.some((h) => h.action === "cancelled"));
    });

    test("总管取消成员创建的任务成功", async () => {
      const bus = await freshBus_cancel938();
      const t = await bus.createTask({ from: "worker-01", title: "成员建", assignee: "worker-01" });
      assert.equal((await bus.cancelTask(t.id, { by: "chovy" })).status, "cancelled");
    });

    test("console 系统身份取消成功（自动改派/控制台按钮例外）", async () => {
      const bus = await freshBus_cancel938();
      const t = await bus.createTask({ from: "chovy", title: "改派取消", assignee: "worker-01" });
      await bus.claimTask(t.id, { by: "worker-01" });
      assert.equal((await bus.cancelTask(t.id, { by: "console" })).status, "cancelled");
    });

    test("创建者取消已 done 回 CONFLICT", async () => {
      const bus = await freshBus_cancel938();
      const t = await bus.createTask({ from: "worker-01", title: "做完", assignee: "worker-01" });
      await bus.claimTask(t.id, { by: "worker-01" });
      await bus.completeTask(t.id, { by: "worker-01", result: "done" });
      assert.equal(await codeOf_cancel938(bus.cancelTask(t.id, { by: "worker-01" })), "CONFLICT");
    });

    test("非授权者取消已 done 先得 FORBIDDEN（门在状态检查之前）", async () => {
      const bus = await freshBus_cancel938();
      const t = await bus.createTask({ from: "worker-01", title: "做完2", assignee: "worker-01" });
      await bus.claimTask(t.id, { by: "worker-01" });
      await bus.completeTask(t.id, { by: "worker-01", result: "done" });
      assert.equal(await codeOf_cancel938(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
    });

    test("总管取消已 cancelled 回 CONFLICT（门后原逻辑不变）", async () => {
      const bus = await freshBus_cancel938();
      const t = await bus.createTask({ from: "worker-01", title: "取消两次", assignee: "worker-01" });
      await bus.cancelTask(t.id, { by: "chovy" });
      assert.equal(await codeOf_cancel938(bus.cancelTask(t.id, { by: "chovy" })), "CONFLICT");
    });
  });
});

describe('系统', () => {
  // 三件原件均无系统级（连现网/端到端）用例，本组为空，不造假用例。
});
