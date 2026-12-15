// tests/test_ghostbus_cancel_guard_938.mjs — 任务 #938 取消归属门。
// 运行：node --test tests/test_ghostbus_cancel_guard_938.mjs
// 基线对照：TEST_CORE_SRC=<core-2249.mjs> 同命令（基线无门，应多项失败）
// #1653 第八十九批补强候选（原件保留、不直接合入）：#976 起被拒取消留
// forbidden.attempt 计数事件，原件「事件不变」断言已绑旧规格，改断言
// 状态/history 不变、恰增一条 forbidden.attempt、无 task.cancel；
// 另补未知身份/任务不存在/创建者取消 claimed/总管与 console 取消 done。
// 桩法仿 #927 批准门：MemoryStore + 注册 chovy(coordinator)/worker-01/
// worker-02/console，不连现网、不碰真实数据。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
// #949 缺省路径守卫：版本化真源优先（ghostbus-core-976.mjs 与现行
// core.mjs 同 sha afe55549），仓库根裸名 core.mjs 仅作回落。
const core976Path = path.join(HERE, "..", "ghostbus-core-976.mjs");
const siblingCorePath = path.join(HERE, "..", "core.mjs");
const CORE_SRC = process.env.TEST_CORE_SRC
  || (fs.existsSync(core976Path) ? core976Path : siblingCorePath);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task938-"));
fs.copyFileSync(path.resolve(CORE_SRC), path.join(tmp, "core-under-test.mjs"));
const { GhostBus, MemoryStore } = await import(
  pathToFileURL(path.join(tmp, "core-under-test.mjs")).href);

async function freshBus() {
  const bus = new GhostBus(new MemoryStore(), { name: "test-938" });
  await bus.registerAgent({ name: "chovy", role: "coordinator" });
  await bus.registerAgent({ name: "worker-01", role: "member" });
  await bus.registerAgent({ name: "worker-02", role: "member" });
  await bus.registerAgent({ name: "console", role: "system" });
  return bus;
}
async function snapshot(bus, id) {
  const t = (await bus.listTasks({})).find((x) => x.id === id)
    || bus.state.tasks.find((x) => x.id === id);
  return { status: t.status, history: t.history.length,
           events: bus.state.events.length,
           seq: bus.state.events.at(-1)?.seq ?? 0 };
}
const codeOf = async (p) => { try { await p; return null; } catch (e) { return e.code || e.message; } };

test("成员取消他人创建的 queued 任务被拒 FORBIDDEN 且状态/history 不变、仅留 forbidden.attempt", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "w1 的任务", assignee: "worker-01" });
  const before = await snapshot(bus, t.id);
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
  const after = await snapshot(bus, t.id);
  assert.equal(after.status, before.status);
  assert.equal(after.history, before.history);
  // #976 规格演进：被拒恰增一条计数事件，不得冒充 task.cancel。
  assert.equal(after.events, before.events + 1);
  assert.equal(bus.state.events.at(-1).type, "forbidden.attempt");
  assert.ok(!bus.state.events.slice(before.events)
    .some((e) => e.type === "task.cancel"));
});

test("成员取消他人 claimed 任务被拒", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "chovy", title: "派给 w1", assignee: "worker-01" });
  await bus.claimTask(t.id, { by: "worker-01" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
  assert.equal((await snapshot(bus, t.id)).status, "claimed");
});

test("被派成员（assignee）但非创建者取消被拒", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "chovy", title: "派给 w2", assignee: "worker-02" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
});

test("创建者取消自己 queued 成功", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "自建", assignee: "worker-02" });
  const r = await bus.cancelTask(t.id, { by: "worker-01" });
  assert.equal(r.status, "cancelled");
  assert.ok(r.history.some((h) => h.action === "cancelled"));
});

test("总管取消成员创建的任务成功", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "成员建", assignee: "worker-01" });
  assert.equal((await bus.cancelTask(t.id, { by: "chovy" })).status, "cancelled");
});

test("console 系统身份取消成功（自动改派/控制台按钮例外）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "chovy", title: "改派取消", assignee: "worker-01" });
  await bus.claimTask(t.id, { by: "worker-01" });
  assert.equal((await bus.cancelTask(t.id, { by: "console" })).status, "cancelled");
});

test("创建者取消已 done 回 CONFLICT", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "做完", assignee: "worker-01" });
  await bus.claimTask(t.id, { by: "worker-01" });
  await bus.completeTask(t.id, { by: "worker-01", result: "done" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-01" })), "CONFLICT");
});

test("非授权者取消已 done 先得 FORBIDDEN（门在状态检查之前）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "做完2", assignee: "worker-01" });
  await bus.claimTask(t.id, { by: "worker-01" });
  await bus.completeTask(t.id, { by: "worker-01", result: "done" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
});

test("总管取消已 cancelled 回 CONFLICT（门后原逻辑不变）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "取消两次", assignee: "worker-01" });
  await bus.cancelTask(t.id, { by: "chovy" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "chovy" })), "CONFLICT");
});

test("创建者取消自己 claimed 任务成功", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "自建已领", assignee: "worker-01" });
  await bus.claimTask(t.id, { by: "worker-01" });
  assert.equal((await bus.cancelTask(t.id, { by: "worker-01" })).status, "cancelled");
});

test("未知身份或缺 by 取消回 UNKNOWN_AGENT 且不改状态", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "身份负面", assignee: "worker-01" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "nobody" })), "UNKNOWN_AGENT");
  assert.equal(await codeOf(bus.cancelTask(t.id, {})), "UNKNOWN_AGENT");
  assert.equal((await snapshot(bus, t.id)).status, "queued");
});

test("取消不存在的任务回 NOT_FOUND（总管与成员同口径）", async () => {
  const bus = await freshBus();
  assert.equal(await codeOf(bus.cancelTask(99999, { by: "chovy" })), "NOT_FOUND");
  assert.equal(await codeOf(bus.cancelTask(99999, { by: "worker-02" })), "NOT_FOUND");
});

test("总管与 console 取消已 done 均回 CONFLICT（门通过后状态检查）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "做完3", assignee: "worker-01" });
  await bus.claimTask(t.id, { by: "worker-01" });
  await bus.completeTask(t.id, { by: "worker-01", result: "done" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "chovy" })), "CONFLICT");
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "console" })), "CONFLICT");
});

// #1678 合入补强（#1673 清单 §6.3）：archive 门与 forbidden.attempt 计数
// 正式用例并入本模块 guard 文件（编码纪律十二，不新建碎文件）。
test("成员 archive 他人 FORBIDDEN 且恰增一条 forbidden.attempt、不归档", async () => {
  const bus = await freshBus();
  const ev0 = bus.state.events.length;
  assert.equal(
    await codeOf(bus.archiveAgent({ agent: "worker-01", target: "worker-02" })),
    "FORBIDDEN");
  const evs = bus.state.events.slice(ev0);
  assert.equal(evs.length, 1);
  assert.equal(evs[0].type, "forbidden.attempt");
  assert.equal(evs[0].target, "agent worker-02");
  assert.ok(!bus.state.agents.find((a) => a.name === "worker-02").archived);
});

test("成员 archive 畸形 target 记 unknown target 且注入串不入事件", async () => {
  const bus = await freshBus();
  const ev0 = bus.state.events.length;
  assert.equal(
    await codeOf(bus.archiveAgent({ agent: "worker-01", target: "x y;DROP" })),
    "FORBIDDEN");
  const evs = bus.state.events.slice(ev0);
  assert.equal(evs.length, 1);
  assert.equal(evs[0].target, "unknown target");
  assert.ok(!JSON.stringify(evs).includes("DROP"));
});

test("总管 archive 成功、archive 不存在成员回 UNKNOWN_AGENT", async () => {
  const bus = await freshBus();
  const r = await bus.archiveAgent({ agent: "chovy", target: "worker-02" });
  assert.equal(r.agent.archived, true);
  assert.equal(
    await codeOf(bus.archiveAgent({ agent: "chovy", target: "ghost" })),
    "UNKNOWN_AGENT");
});

test("计数保存失败时拒绝仍 FORBIDDEN、任务不变、事件留内存", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "chovy", title: "t", assignee: "worker-01" });
  const orig = bus.store.save.bind(bus.store);
  let armed = true;
  bus.store.save = async (...a) => {
    if (armed) { armed = false; throw new Error("FAKE save fail"); }
    return orig(...a);
  };
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
  assert.equal(bus.state.tasks[0].status, "queued");
  assert.equal(bus.state.events.at(-1).type, "forbidden.attempt");
});
