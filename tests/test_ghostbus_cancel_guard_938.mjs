// tests/test_ghostbus_cancel_guard_938.mjs — 任务 #938 取消归属门。
// 运行：node --test tests/test_ghostbus_cancel_guard_938.mjs
// 基线对照：TEST_CORE_SRC=<core-2249.mjs> 同命令（基线无门，应多项失败）
// 桩法仿 #927 批准门：MemoryStore + 注册 chovy(coordinator)/worker-01/
// worker-02/console，不连现网、不碰真实数据。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORE_SRC = process.env.TEST_CORE_SRC || path.join(HERE, "..", "ghostbus-core-938.mjs");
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

test("成员取消他人创建的 queued 任务被拒 FORBIDDEN 且状态/history/事件不变", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({ from: "worker-01", title: "w1 的任务", assignee: "worker-01" });
  const before = await snapshot(bus, t.id);
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })), "FORBIDDEN");
  assert.deepEqual(await snapshot(bus, t.id), before);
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
