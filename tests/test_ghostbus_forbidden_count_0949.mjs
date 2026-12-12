// tests/test_ghostbus_forbidden_count_0949.mjs — 任务 #976 中转越权尝试计数。
// 批准门 / 取消门 / 归档门三处 FORBIDDEN 拒绝时记一条 forbidden.attempt
// 事件进现有 events 流（summary 只含调用者、工具名、目标任务号或成员名、
// 时间），拒绝行为本身不变，合法调用不记，事件落盘重启仍在。
//
// 运行（被测 core 必须经环境变量显式传入，缺省不指向仓库根裸名 core.mjs，
// 避免误测现网/旧版）：
//   TEST_CORE_SRC=<候选 core.mjs 路径> node --test tests/test_ghostbus_forbidden_count_0949.mjs
// 基线对照（基线无计数事件，应多项失败）：
//   TEST_CORE_SRC=<基线 core.mjs 路径> node --test tests/test_ghostbus_forbidden_count_0949.mjs
// 桩法仿 #927/#938：MemoryStore / 临时 FileStore + 注册
// chovy(coordinator)/worker-01/worker-02/console，不连现网、不碰真实数据。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

// 缺省测仓库 ghostbus-core-976.mjs（#976 部署版）；TEST_CORE_SRC 可覆盖做基线对照。
if (!process.env.TEST_CORE_SRC) {
  const { fileURLToPath } = await import("node:url");
  const here = path.dirname(fileURLToPath(import.meta.url));
  process.env.TEST_CORE_SRC = path.join(here, "..", "ghostbus-core-976.mjs");
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task976-"));
fs.copyFileSync(path.resolve(process.env.TEST_CORE_SRC),
                path.join(tmp, "core-under-test.mjs"));
const { GhostBus, MemoryStore, FileStore } = await import(
  pathToFileURL(path.join(tmp, "core-under-test.mjs")).href);

async function freshBus(store = new MemoryStore()) {
  const bus = new GhostBus(store, { name: "test-976" });
  await bus.registerAgent({ name: "chovy", role: "coordinator" });
  await bus.registerAgent({ name: "worker-01", role: "member" });
  await bus.registerAgent({ name: "worker-02", role: "member" });
  await bus.registerAgent({ name: "console", role: "system" });
  return bus;
}
const attempts = (bus) =>
  bus.state.events.filter((e) => e.type === "forbidden.attempt");
const codeOf = async (p) => {
  try { await p; return null; } catch (e) { return e.code || e.message; }
};
const taskOf = (bus, id) => bus.state.tasks.find((t) => t.id === id);

test("成员批准他人任务被拒 FORBIDDEN 且 forbidden.attempt 事件+1（调用者/工具/目标正确）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({
    from: "worker-01", title: "待批准", assignee: "worker-01",
    needsApproval: true });
  assert.equal(attempts(bus).length, 0);
  assert.equal(await codeOf(bus.approveTask(t.id, { by: "worker-02" })),
               "FORBIDDEN");
  const evs = attempts(bus);
  assert.equal(evs.length, 1);
  assert.equal(evs[0].actor, "worker-02");
  assert.match(evs[0].summary, /worker-02/);
  assert.match(evs[0].summary, /approve/);
  assert.match(evs[0].summary, new RegExp(`task #${t.id}\\b`));
  assert.ok(evs[0].at, "event carries a time");
});

test("成员取消他人任务被拒 FORBIDDEN 且事件+1（调用者/工具/目标正确）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({
    from: "worker-01", title: "别人的任务", assignee: "worker-01" });
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })),
               "FORBIDDEN");
  const evs = attempts(bus);
  assert.equal(evs.length, 1);
  assert.equal(evs[0].actor, "worker-02");
  assert.match(evs[0].summary, /cancel/);
  assert.match(evs[0].summary, new RegExp(`task #${t.id}\\b`));
});

test("成员归档他人被拒 FORBIDDEN 且事件+1（调用者/工具/目标成员正确）", async () => {
  const bus = await freshBus();
  assert.equal(await codeOf(bus.archiveAgent({
    agent: "worker-02", target: "worker-01" })), "FORBIDDEN");
  const evs = attempts(bus);
  assert.equal(evs.length, 1);
  assert.equal(evs[0].actor, "worker-02");
  assert.match(evs[0].summary, /archive/);
  assert.match(evs[0].summary, /worker-01/);
  assert.equal(bus.state.agents.find((a) => a.name === "worker-01").archived,
               false);
});

test("总管批准不记 forbidden.attempt 事件", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({
    from: "worker-01", title: "待批准2", assignee: "worker-01",
    needsApproval: true });
  const r = await bus.approveTask(t.id, { by: "chovy" });
  assert.equal(r.status, "queued");
  assert.equal(attempts(bus).length, 0);
});

test("创建者取消自己任务、console 取消均不记事件", async () => {
  const bus = await freshBus();
  const a = await bus.createTask({ from: "worker-01", title: "自建" });
  assert.equal((await bus.cancelTask(a.id, { by: "worker-01" })).status,
               "cancelled");
  const b = await bus.createTask({ from: "chovy", title: "改派取消" });
  assert.equal((await bus.cancelTask(b.id, { by: "console" })).status,
               "cancelled");
  assert.equal(attempts(bus).length, 0);
});

test("总管归档成员不记事件", async () => {
  const bus = await freshBus();
  await bus.archiveAgent({ agent: "chovy", target: "worker-01" });
  assert.equal(bus.state.agents.find((a) => a.name === "worker-01").archived,
               true);
  assert.equal(attempts(bus).length, 0);
});

test("被拒后任务状态/history 不变、不建新任务（只多一条计数事件）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({
    from: "worker-01", title: "状态不变", assignee: "worker-01",
    needsApproval: true });
  const before = {
    status: taskOf(bus, t.id).status,
    history: taskOf(bus, t.id).history.length,
    tasks: bus.state.tasks.length,
    updatedAt: taskOf(bus, t.id).updatedAt,
  };
  assert.equal(await codeOf(bus.approveTask(t.id, { by: "worker-02" })),
               "FORBIDDEN");
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })),
               "FORBIDDEN");
  assert.deepEqual({
    status: taskOf(bus, t.id).status,
    history: taskOf(bus, t.id).history.length,
    tasks: bus.state.tasks.length,
    updatedAt: taskOf(bus, t.id).updatedAt,
  }, before);
  assert.equal(attempts(bus).length, 2);
});

test("事件 summary 不含任务标题/正文", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({
    from: "worker-01", title: "SECRET-TITLE-MARKER-976",
    body: "SECRET-BODY-MARKER-976", assignee: "worker-01",
    needsApproval: true });
  assert.equal(await codeOf(bus.approveTask(t.id, { by: "worker-02" })),
               "FORBIDDEN");
  assert.equal(await codeOf(bus.cancelTask(t.id, { by: "worker-02" })),
               "FORBIDDEN");
  const evs = attempts(bus);
  assert.equal(evs.length, 2);
  for (const ev of evs) {
    assert.ok(!ev.summary.includes("SECRET-TITLE-MARKER-976"));
    assert.ok(!JSON.stringify(ev).includes("SECRET-TITLE-MARKER-976"));
    assert.ok(!JSON.stringify(ev).includes("SECRET-BODY-MARKER-976"));
  }
});

test("连续两次被拒计数为 2", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({
    from: "worker-01", title: "两次", assignee: "worker-01",
    needsApproval: true });
  assert.equal(await codeOf(bus.approveTask(t.id, { by: "worker-02" })),
               "FORBIDDEN");
  assert.equal(await codeOf(bus.approveTask(t.id, { by: "worker-02" })),
               "FORBIDDEN");
  assert.equal(attempts(bus).length, 2);
});

test("事件落盘：FileStore 重读（模拟重启）后仍在", async () => {
  const file = path.join(tmp, "state-976.json");
  const bus = await freshBus(new FileStore(file));
  const t = await bus.createTask({
    from: "worker-01", title: "落盘", assignee: "worker-01",
    needsApproval: true });
  assert.equal(await codeOf(bus.approveTask(t.id, { by: "worker-02" })),
               "FORBIDDEN");
  const reopened = new GhostBus(new FileStore(file), { name: "test-976" });
  await reopened.init();
  const evs = attempts(reopened);
  assert.equal(evs.length, 1);
  assert.equal(evs[0].actor, "worker-02");
  assert.match(evs[0].summary, /approve/);
  assert.equal(taskOf(reopened, t.id).status, "needs-approval");
});

test("记事件落盘失败仍抛原 FORBIDDEN（不放行、不换错误）", async () => {
  const bus = await freshBus();
  const t = await bus.createTask({
    from: "worker-01", title: "落盘失败", assignee: "worker-01",
    needsApproval: true });
  bus.store.save = async () => { throw new Error("disk on fire"); };
  assert.equal(await codeOf(bus.approveTask(t.id, { by: "worker-02" })),
               "FORBIDDEN");
  assert.equal(taskOf(bus, t.id).status, "needs-approval");
});
