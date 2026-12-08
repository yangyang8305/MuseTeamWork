/**
 * Tests for bus_list_tasks pagination (task #644): optional limit/offset.
 *
 * Run with the PATCHED core.mjs + tools.mjs in the parent directory:
 *   node --test tests/test_list_tasks_pagination.mjs
 * (node:test only — no GhostBus process, no network. Each test uses a fresh
 * in-memory bus; nothing is written elsewhere. To run the same suite
 * against different builds, set GB_CORE / GB_TOOLS to their paths, e.g.
 *   GB_CORE=./core-live-20261208-641.mjs GB_TOOLS=./tools-live-20261205.mjs
 * for the baseline — the new-behaviour tests (2-7, 11-13) fail there while
 * the no-param / filter control tests (1, 8, 10) still pass. That split is
 * the baseline negative control: it proves the suite pins the old behaviour
 * where it must not change, and the new behaviour where it must appear.)
 *
 * What is covered (13 tests):
 *  1. no params: full list, newest first (id descending) — baseline control
 *  2. limit: first N newest; limit larger than the list returns the full list
 *  3. offset: skips from the newest end; offset == count returns []
 *  4. limit + offset pages tile the full list with no gaps or overlap
 *  5. limit=0 returns []; offset=0 behaves like absent
 *  6. invalid limit (-1, 1.5, NaN, Infinity, '2', true, {}) throws
 *  7. invalid offset (-1, 0.5, NaN, '1') throws
 *  8. filters still compose: status + limit, assignee + offset, order kept
 *  9. a rejected call is side-effect free: the list is unchanged afterwards
 * 10. empty workspace: no params, limit and offset all return []
 * 11. tools.mjs: bus_list_tasks declares limit/offset in inputSchema and
 *     the description mentions paging
 * 12. tools.mjs: callTool passes limit/offset through to bus.listTasks
 * 13. tools.mjs: a string limit is refused by the tools layer, a fractional
 *     limit by the core — both before any list is returned
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CORE_PATH = process.env.GB_CORE
  ? path.resolve(process.env.GB_CORE)
  : fileURLToPath(new URL('../core.mjs', import.meta.url));
const TOOLS_PATH = process.env.GB_TOOLS
  ? path.resolve(process.env.GB_TOOLS)
  : fileURLToPath(new URL('../tools.mjs', import.meta.url));
const { createBus, MemoryStore } = await import(CORE_PATH);
const { TOOLS, callTool } = await import(TOOLS_PATH);

const ids = (tasks) => tasks.map((t) => t.id);

/** Fresh bus with `n` tasks (ids 1..n, created oldest-first). Odd ids are
 * assigned to worker-02; task 1 waits in needs-approval, task 2 is claimed. */
const seededBus = async (n = 7) => {
  const bus = await createBus(new MemoryStore(), {}, {});
  await bus.registerAgent({ name: 'chovy', role: 'coordinator' });
  await bus.registerAgent({ name: 'worker-02', role: 'worker' });
  for (let i = 1; i <= n; i++) {
    await bus.createTask({
      from: 'chovy', title: `task ${i}`,
      assignee: i % 2 === 1 ? 'worker-02' : null,
      needsApproval: i === 1,
    });
  }
  if (n >= 2) await bus.claimTask(2, { by: 'worker-02' });
  return bus;
};

test('1. no params: full list, newest first (id descending)', async () => {
  const bus = await seededBus(7);
  const tasks = await bus.listTasks();
  assert.deepEqual(ids(tasks), [7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(ids(await bus.listTasks({})), [7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(ids(await bus.listTasks({ limit: null, offset: null })), [7, 6, 5, 4, 3, 2, 1],
    'explicit nulls behave like absent params');
});

test('2. limit returns the first N newest; oversized limit returns all', async () => {
  const bus = await seededBus(7);
  assert.deepEqual(ids(await bus.listTasks({ limit: 3 })), [7, 6, 5]);
  assert.deepEqual(ids(await bus.listTasks({ limit: 1 })), [7]);
  assert.deepEqual(ids(await bus.listTasks({ limit: 7 })), [7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(ids(await bus.listTasks({ limit: 100 })), [7, 6, 5, 4, 3, 2, 1],
    'limit above the count is not an error — it returns everything');
});

test('3. offset skips from the newest end; offset == count returns []', async () => {
  const bus = await seededBus(7);
  assert.deepEqual(ids(await bus.listTasks({ offset: 2 })), [5, 4, 3, 2, 1]);
  assert.deepEqual(ids(await bus.listTasks({ offset: 6 })), [1], 'offset count-1 leaves only the oldest task');
  assert.deepEqual(ids(await bus.listTasks({ offset: 7 })), [], 'offset == count is an empty page, not an error');
  assert.deepEqual(ids(await bus.listTasks({ offset: 100 })), [], 'offset past the end returns []');
});

test('4. limit + offset pages tile the full list', async () => {
  const bus = await seededBus(7);
  const full = ids(await bus.listTasks());
  const pages = [];
  for (let off = 0; off < full.length; off += 3) pages.push(ids(await bus.listTasks({ limit: 3, offset: off })));
  assert.deepEqual(pages, [[7, 6, 5], [4, 3, 2], [1]], 'pages of 3 over 7 tasks');
  assert.deepEqual(pages.flat(), full, 'concatenated pages equal the full list — no gaps, no overlap');
  assert.deepEqual(ids(await bus.listTasks({ limit: 2, offset: 5 })), [2, 1], 'a short last page is fine');
  assert.deepEqual(ids(await bus.listTasks({ limit: 5, offset: 5 })), [2, 1], 'limit may overrun the end of the list');
});

test('5. limit=0 returns []; offset=0 behaves like absent', async () => {
  const bus = await seededBus(7);
  assert.deepEqual(await bus.listTasks({ limit: 0 }), []);
  assert.deepEqual(ids(await bus.listTasks({ offset: 0 })), [7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(await bus.listTasks({ limit: 0, offset: 3 }), [], 'limit=0 wins over any offset');
});

test('6. invalid limit throws', async () => {
  const bus = await seededBus(3);
  for (const bad of [-1, 1.5, NaN, Infinity, -Infinity, '2', true, {}, [2]]) {
    await assert.rejects(bus.listTasks({ limit: bad }), /limit must be a non-negative integer/,
      `limit=${String(bad)} must throw`);
  }
});

test('7. invalid offset throws', async () => {
  const bus = await seededBus(3);
  for (const bad of [-1, 0.5, NaN, Infinity, '1', false, {}]) {
    await assert.rejects(bus.listTasks({ offset: bad }), /offset must be a non-negative integer/,
      `offset=${String(bad)} must throw`);
  }
});

test('8. filters still compose with paging, order kept', async () => {
  const bus = await seededBus(7);
  // Task 1 is needs-approval, task 2 is claimed, the rest are queued.
  assert.deepEqual(ids(await bus.listTasks({ status: 'queued', limit: 2 })), [7, 6]);
  assert.deepEqual(ids(await bus.listTasks({ status: 'queued', offset: 4 })), [3]);
  assert.deepEqual(ids(await bus.listTasks({ status: 'needs-approval' })), [1]);
  // Odd ids are assigned to worker-02; task 2 is claimed by worker-02.
  assert.deepEqual(ids(await bus.listTasks({ assignee: 'worker-02' })), [7, 5, 3, 2, 1]);
  assert.deepEqual(ids(await bus.listTasks({ assignee: 'worker-02', limit: 2, offset: 1 })), [5, 3]);
  assert.deepEqual(ids(await bus.listTasks({ assignee: 'worker-02', limit: 2, offset: 5 })), [],
    'paging applies after filtering, not before');
});

test('9. a rejected call is side-effect free', async () => {
  const bus = await seededBus(5);
  const before = ids(await bus.listTasks());
  for (const args of [{ limit: -1 }, { offset: 1.5 }, { limit: '3' }, { offset: NaN }]) {
    await assert.rejects(bus.listTasks(args));
  }
  assert.deepEqual(ids(await bus.listTasks()), before, 'the list is unchanged by rejected calls');
  assert.equal((await bus.listTasks({ status: 'queued' })).length, 3, 'no task changed status either');
});

test('10. empty workspace: no params, limit and offset all return []', async () => {
  const bus = await createBus(new MemoryStore(), {}, {});
  assert.deepEqual(await bus.listTasks(), []);
  assert.deepEqual(await bus.listTasks({ limit: 5 }), []);
  assert.deepEqual(await bus.listTasks({ offset: 2 }), []);
  assert.deepEqual(await bus.listTasks({ limit: 5, offset: 2 }), []);
});

test('11. tools.mjs declares limit/offset for bus_list_tasks', () => {
  const tool = TOOLS.find((t) => t.name === 'bus_list_tasks');
  assert.ok(tool, 'bus_list_tasks must be declared');
  assert.match(tool.description, /limit\/offset/, 'description must mention paging');
  assert.match(tool.description, /newest first/, 'description must state the order');
  const props = tool.inputSchema.properties;
  assert.equal(props.limit.type, 'number');
  assert.match(props.limit.description, /non-negative integer/);
  assert.equal(props.offset.type, 'number');
  assert.match(props.offset.description, /non-negative integer/);
  assert.match(props.offset.description, /empty list/);
  assert.ok(!('limit' in (tool.inputSchema.required || [])), 'limit stays optional');
  assert.ok(!('offset' in (tool.inputSchema.required || [])), 'offset stays optional');
});

test('12. callTool passes limit/offset through to bus.listTasks', async () => {
  let seen = null;
  const stub = { listTasks: async (args) => { seen = args; return [{ id: 9 }]; } };
  const res = await callTool(stub, 'bus_list_tasks', { limit: 2, offset: 3 });
  assert.deepEqual(res, { tasks: [{ id: 9 }] });
  assert.deepEqual(seen, { status: null, assignee: null, limit: 2, offset: 3 });
  const res2 = await callTool(stub, 'bus_list_tasks', { status: 'queued' });
  assert.deepEqual(seen, { status: 'queued', assignee: null, limit: null, offset: null },
    'absent limit/offset reach the core as null (full list)');
});

test('13. bad paging args are refused at the tools layer or the core', async () => {
  const bus = await seededBus(3);
  const stub = { listTasks: async () => { throw new Error('must not be called'); } };
  await assert.rejects(callTool(stub, 'bus_list_tasks', { limit: '2' }), /must be a finite number/,
    'a string limit is refused by the tools-layer type check before dispatch');
  await assert.rejects(callTool(stub, 'bus_list_tasks', { offset: NaN }), /must be a finite number/,
    'a NaN offset is refused by the tools-layer type check before dispatch');
  await assert.rejects(callTool(bus, 'bus_list_tasks', { limit: 1.5 }), /limit must be a non-negative integer/,
    'a fractional limit passes the number check but is refused by the core');
  await assert.rejects(callTool(bus, 'bus_list_tasks', { offset: -1 }), /offset must be a non-negative integer/,
    'a negative offset is refused by the core');
});
