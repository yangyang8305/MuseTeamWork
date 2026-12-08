/**
 * Tests for the v0.7.1 server-side per-MCP-call timing log in core.mjs.
 *
 * Run with the PATCHED core.mjs in this same directory:
 *   node --test test-timing.mjs
 * (node:test only — no external dependencies.)
 *
 * What is covered:
 *  - every MCP-backed public method records one entry { tool, ms, at }
 *  - entries are recorded even when the call throws
 *  - slowCalls() returns the slowest calls first, honours limit / minMs,
 *    returns copies, and never records itself
 *  - the ring buffer is bounded and drops the oldest entries
 *  - nested public calls (updateCapsule -> getCapsule) count once
 *  - timings include the _save() cost (slow-store check)
 *  - non-MCP methods stay untimed and original behaviour is unchanged
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBus, MemoryStore } from './core.mjs';

const agent = async (bus, name = 'alice') => {
  await bus.registerAgent({ name, role: 'tester' });
  return name;
};

test('slowCalls starts empty on a fresh bus', async () => {
  const bus = await createBus(new MemoryStore(), {});
  assert.deepEqual(bus.slowCalls(), []);
});

test('one MCP call records one entry with tool, ms and ISO timestamp', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await bus.status();
  const calls = bus.slowCalls();
  assert.equal(calls.length, 1);
  const [e] = calls;
  assert.equal(e.tool, 'bus_status');
  assert.equal(typeof e.ms, 'number');
  assert.ok(e.ms >= 0);
  assert.equal(typeof e.at, 'string');
  assert.ok(!Number.isNaN(Date.parse(e.at)), `at must parse as a date: ${e.at}`);
  assert.ok(e.at.endsWith('Z'), 'at must be an ISO UTC timestamp');
});

test('each MCP tool is logged under its real MCP tool name', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await agent(bus);
  await bus.sendMessage({ from: 'alice', to: '*', body: 'hello' });
  await bus.inbox('alice', {});
  await bus.putFile({ by: 'alice', path: 'notes/a.txt', text: 'x' });
  const tools = bus.slowCalls({ limit: 100 }).map((e) => e.tool);
  for (const t of ['bus_register', 'bus_send', 'bus_inbox', 'workspace_put_file']) {
    assert.ok(tools.includes(t), `missing timing entry for ${t}`);
  }
});

test('a throwing call is still timed and logged', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await agent(bus);
  await assert.rejects(() => bus.claimTask('no-such-task', { by: 'alice' }));
  const calls = bus.slowCalls({ limit: 100 });
  assert.ok(calls.some((e) => e.tool === 'bus_claim_task'), 'failed call must still be logged');
});

test('slowCalls returns slowest first', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await agent(bus);
  await bus.sendMessage({ from: 'alice', to: '*', body: 'slow-ish' });
  await bus.status();
  await bus.listAgents();
  const calls = bus.slowCalls({ limit: 100 });
  const ms = calls.map((e) => e.ms);
  assert.deepEqual(ms, [...ms].sort((a, b) => b - a), 'must be sorted slowest-first');
});

test('minMs filters to slow calls only', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await bus.status();
  assert.equal(bus.slowCalls({ minMs: 10_000 }).length, 0);
  assert.equal(bus.slowCalls({ minMs: 0 }).length, 1);
});

test('limit is honoured and clamped (0 returns none)', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await bus.status();
  await bus.status();
  await bus.status();
  assert.equal(bus.slowCalls({ limit: 1 }).length, 1);
  assert.equal(bus.slowCalls({ limit: 0 }).length, 0);
  assert.equal(bus.slowCalls({ limit: 1000 }).length, 3);
});

test('ring buffer is bounded and drops the oldest entries', async () => {
  process.env.GHOSTBUS_TIMING_MAX_ENTRIES = '5';
  const { createBus: createCappedBus, MemoryStore: CappedStore } =
    await import('./core.mjs?cap-test');
  const bus = await createCappedBus(new CappedStore(), {});
  // 7 timed calls; only the newest 5 may survive.
  await bus.status();       // #1 — must be dropped
  await bus.listAgents();   // #2 — must be dropped
  await bus.listTasks();    // #3
  await bus.listFiles();    // #4
  await bus.listChannels(); // #5
  await bus.search('hello');  // #6
  await bus.board();        // #7
  const calls = bus.slowCalls({ limit: 100 });
  assert.equal(calls.length, 5);
  const tools = new Set(calls.map((e) => e.tool));
  assert.ok(!tools.has('bus_status'), 'oldest entry must have been dropped');
  assert.ok(!tools.has('bus_agents'), 'second-oldest entry must have been dropped');
  assert.ok(tools.has('workspace_board'), 'newest entry must be kept');
  delete process.env.GHOSTBUS_TIMING_MAX_ENTRIES;
});

test('slowCalls returns copies: mutating the result cannot corrupt the buffer', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await bus.status();
  const first = bus.slowCalls();
  first[0].tool = 'tampered';
  first[0].ms = -1;
  const again = bus.slowCalls();
  assert.equal(again[0].tool, 'bus_status');
  assert.ok(again[0].ms >= 0);
});

test('slowCalls itself adds no timing entries', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await bus.status();
  const before = bus.slowCalls({ limit: 100 }).length;
  bus.slowCalls();
  bus.slowCalls({ limit: 1, minMs: 999 });
  assert.equal(bus.slowCalls({ limit: 100 }).length, before);
});

test('non-MCP methods (snapshot / headSeq) stay untimed', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await bus.snapshot();
  await bus.headSeq();
  assert.deepEqual(bus.slowCalls(), []);
});

test('nested public call counts once (updateCapsule -> getCapsule)', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await agent(bus);
  await bus.getCapsule('demo', { create: true, by: 'alice' });
  const before = bus.slowCalls({ limit: 100 }).length;
  await bus.updateCapsule('demo', { by: 'alice', section: 'State', text: 'v1' });
  const after = bus.slowCalls({ limit: 100 });
  assert.equal(after.length - before, 1, 'exactly one entry for the whole operation');
  assert.ok(after.some((e) => e.tool === 'workspace_update_capsule'));
});

test('timing includes the _save() cost (slow store)', async () => {
  class SlowStore extends MemoryStore {
    async save(state) {
      await new Promise((r) => setTimeout(r, 40));
      return super.save(state);
    }
  }
  const bus = await createBus(new SlowStore(), {});
  await agent(bus);
  await bus.sendMessage({ from: 'alice', to: '*', body: 'timed save' });
  const entry = bus.slowCalls({ limit: 100 }).find((e) => e.tool === 'bus_send');
  assert.ok(entry, 'bus_send must be logged');
  assert.ok(entry.ms >= 20, `bus_send must include the ~40ms save, got ${entry.ms}ms`);
  assert.ok(entry.ms < 5000, `sanity upper bound, got ${entry.ms}ms`);
});

test('original behaviour is unchanged: messages, tasks, files, status shape', async () => {
  const bus = await createBus(new MemoryStore(), {});
  await agent(bus);
  await bus.sendMessage({ from: 'alice', to: '*', body: 'ping' });
  const inbox = await bus.inbox('alice', {});
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].body, 'ping');
  const task = await bus.createTask({ from: 'alice', title: 't1', assignee: 'alice' });
  await bus.claimTask(task.id, { by: 'alice' });
  const done = await bus.completeTask(task.id, { by: 'alice', result: 'ok' });
  assert.equal(done.status, 'done');
  await bus.putFile({ by: 'alice', path: 'f.txt', text: 'data' });
  assert.equal((await bus.getFile('f.txt')).text, 'data');
  const st = await bus.status();
  assert.equal(st.server, 'ghostbus');
  assert.equal(typeof st.version, 'string');
  assert.equal(st.messages, 1);
  assert.equal(st.tasks.done, 1);
  assert.equal(st.files, 1);
});
