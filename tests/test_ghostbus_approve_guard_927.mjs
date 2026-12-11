// Task #927: coordinator-only approval gate in GhostBus._approveTask.
//
// Run against the patched core (default ../ghostbus-core-938.mjs,
// falling back to ../core.mjs when absent; #949):
//   node tests/test_ghostbus_approve_guard_927.mjs
// Run against a baseline core copy to see the pre-fix failures:
//   CORE_PATH=/path/to/core-baseline.mjs node tests/test_ghostbus_approve_guard_927.mjs
//
// Each case builds a fresh GhostBus on a temporary FileStore file with
// requireTokens on. No live bus, no live tokens.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const core938Path = path.join(here, '..', 'ghostbus-core-938.mjs');
const siblingCorePath = path.join(here, '..', 'core.mjs');
const corePath = process.env.CORE_PATH
  ? path.resolve(process.env.CORE_PATH)
  : (fs.existsSync(core938Path) ? core938Path : siblingCorePath);
const { GhostBus, FileStore } = await import(pathToFileURL(corePath).href);

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${e && e.message}`); }
}

async function freshBus() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-approve-927-'));
  const bus = new GhostBus(new FileStore(path.join(dir, 'store.json')), {}, { requireTokens: true });
  await bus.init();
  const coord = await bus.registerAgent({ name: 'boss', role: 'coordinator' });
  const worker = await bus.registerAgent({ name: 'worker-a', role: 'worker' });
  const other = await bus.registerAgent({ name: 'worker-b', role: 'worker' });
  return { bus, dir, tok: { boss: coord.token, 'worker-a': worker.token, 'worker-b': other.token } };
}

async function expectCode(promise, code) {
  try { await promise; } catch (e) {
    assert.equal(e.code, code, `expected code ${code}, got ${e.code} (${e.message})`);
    return e;
  }
  assert.fail(`expected rejection with code ${code}, but call succeeded`);
}

async function getTask(bus, id) {
  const tasks = await bus.listTasks({});
  return tasks.find((t) => t.id === id);
}

// 1. Member self-approving own needs-approval task (assigned to self): FORBIDDEN, unchanged.
await test('member self-approve own needs-approval task is FORBIDDEN, status unchanged', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'self', assignee: 'worker-a', needsApproval: true, token: tok['worker-a'] });
  const e = await expectCode(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
  assert.match(e.message, /only the coordinator can approve tasks/);
  assert.match(e.message, /worker/);
  const after = await getTask(bus, t.id);
  assert.equal(after.status, 'needs-approval');
  assert.equal(after.approvedBy, null);
});

// 2. Member approving another member's needs-approval task: FORBIDDEN, unchanged.
await test('member approving another member task is FORBIDDEN, status unchanged', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-b', title: 'theirs', assignee: 'worker-b', needsApproval: true, token: tok['worker-b'] });
  await expectCode(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
  const after = await getTask(bus, t.id);
  assert.equal(after.status, 'needs-approval');
  assert.equal(after.approvedBy, null);
});

// 3. Coordinator approving needs-approval task: normal release, shape unchanged.
await test('coordinator approve releases task (queued, approvedBy, history, event)', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'please', needsApproval: true, token: tok['worker-a'] });
  const r = await bus.approveTask(t.id, { by: 'boss', token: tok.boss });
  assert.equal(r.id, t.id);
  assert.equal(r.status, 'queued');
  assert.equal(r.approvedBy, 'boss');
  assert.ok(r.history.some((h) => h.action === 'approved' && h.by === 'boss'));
  assert.ok(bus.state.events.some((ev) => ev.type === 'task.approve' && ev.actor === 'boss'));
});

// 4. Coordinator approving a non-needs-approval task: still CONFLICT.
await test('coordinator approving queued task is CONFLICT', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'plain', token: tok['worker-a'] });
  assert.equal(t.status, 'queued');
  await expectCode(bus.approveTask(t.id, { by: 'boss', token: tok.boss }), 'CONFLICT');
});

// 5. Member approving a non-needs-approval task: FORBIDDEN (role gate runs
//    before the status check, so members never see CONFLICT here).
await test('member approving queued task is FORBIDDEN (gate before status check)', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'plain', token: tok['worker-a'] });
  await expectCode(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
  assert.equal((await getTask(bus, t.id)).status, 'queued');
});

// 6. Rejected approval writes no history 'approved' record and no event.
await test('rejected member approval leaves no approved history and no task.approve event', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'self', needsApproval: true, token: tok['worker-a'] });
  const histBefore = (await getTask(bus, t.id)).history.length;
  await expectCode(bus.approveTask(t.id, { by: 'worker-a', token: tok['worker-a'] }), 'FORBIDDEN');
  const after = await getTask(bus, t.id);
  assert.equal(after.history.length, histBefore);
  assert.ok(!after.history.some((h) => h.action === 'approved'));
  assert.ok(!bus.state.events.some((ev) => ev.type === 'task.approve'));
});

// 7. Unregistered caller: original UNKNOWN_AGENT rejection, not masked by role gate.
await test('unregistered caller is UNKNOWN_AGENT', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'x', needsApproval: true, token: tok['worker-a'] });
  await expectCode(bus.approveTask(t.id, { by: 'ghost', token: 'whatever' }), 'UNKNOWN_AGENT');
});

// 8. Wrong token (member and coordinator names alike): AGENT_AUTH, not FORBIDDEN.
await test('wrong token is AGENT_AUTH for member and coordinator names', async () => {
  const { bus, tok } = await freshBus();
  const t = await bus.createTask({ from: 'worker-a', title: 'x', needsApproval: true, token: tok['worker-a'] });
  await expectCode(bus.approveTask(t.id, { by: 'worker-a', token: 'wrong-token' }), 'AGENT_AUTH');
  await expectCode(bus.approveTask(t.id, { by: 'boss', token: 'wrong-token' }), 'AGENT_AUTH');
  assert.equal((await getTask(bus, t.id)).status, 'needs-approval');
});

console.log(`\n${passed} passed, ${failed} failed (core: ${corePath})`);
process.exit(failed ? 1 : 0);
