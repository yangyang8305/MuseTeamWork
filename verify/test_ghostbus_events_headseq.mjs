/**
 * test_ghostbus_events_headseq.mjs — #378 /api/events 返回 headSeq 验收测试。
 * 照 verify/test_archive.mjs 的做法：对临时数据目录跑真实 core-headseq.mjs
 * （FileStore 落盘），另用真实 handler-headseq.mjs（createBusHandler，配
 * 最小 tools.mjs / board.html 桩——/api/events 路由不走 MCP 工具层）验
 * GET /api/events 返回 {events, headSeq}。
 * 用法：node --test verify/test_ghostbus_events_headseq.mjs
 *   或：node verify/test_ghostbus_events_headseq.mjs（node:test 也会跑）
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createBus, FileStore } from '../core-headseq.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORE_SRC = path.join(HERE, '..', 'core-headseq.mjs');
const HANDLER_SRC = path.join(HERE, '..', 'handler-headseq.mjs');

function tmpBus(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghostbus-headseq-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, file: path.join(dir, 'state.json') };
}

async function freshBus(t) {
  const { dir, file } = tmpBus(t);
  const bus = await createBus(new FileStore(file), { id: 'test', name: 'HeadSeq Test' });
  return { dir, bus };
}

/** 发 N 个事件：注册 1 名成员 + 建任务 + 发消息，返回最新事件 seq。 */
async function emitEvents(bus, n) {
  await bus.registerAgent({ name: 'chovy', role: 'coordinator' });
  await bus.registerAgent({ name: 'worker-01', role: 'worker' });
  let made = 0;
  for (let i = 0; made < n; i += 1) {
    const task = await bus.createTask({ from: 'chovy', title: `t${i}`, assignee: 'worker-01' });
    made += 1;
    if (made >= n) return task;
    await bus.sendMessage({ from: 'chovy', to: 'worker-01', body: `m${i}` });
    made += 1;
  }
  return null;
}

test('空事件：headSeq() 为 0，events() 为空数组', async (t) => {
  const { bus } = await freshBus(t);
  assert.equal(await bus.headSeq(), 0);
  assert.deepEqual(await bus.events(), []);
  assert.equal((await bus.sync({})).headSeq, 0);
});

test('注册后发事件：headSeq() 等于最新事件 seq', async (t) => {
  const { bus } = await freshBus(t);
  await emitEvents(bus, 3);
  const events = await bus.events();
  const head = await bus.headSeq();
  assert.ok(events.length >= 3);
  assert.equal(head, events[events.length - 1].seq);
  assert.equal(head, (await bus.sync({})).headSeq);
});

test('每发一个事件 headSeq 恰好 +1', async (t) => {
  const { bus } = await freshBus(t);
  await bus.registerAgent({ name: 'chovy', role: 'coordinator' });
  await bus.registerAgent({ name: 'worker-01', role: 'worker' });
  const before = await bus.headSeq();
  await bus.createTask({ from: 'chovy', title: 'one more', assignee: 'worker-01' });
  assert.equal(await bus.headSeq(), before + 1);
  await bus.sendMessage({ from: 'chovy', to: 'worker-01', body: 'hello' });
  assert.equal(await bus.headSeq(), before + 2);
});

test('headSeq() 与 sync().headSeq 始终一致', async (t) => {
  const { bus } = await freshBus(t);
  await emitEvents(bus, 5);
  assert.equal(await bus.headSeq(), (await bus.sync({})).headSeq);
  assert.equal(await bus.headSeq(), (await bus.sync({ sinceSeq: 2 })).headSeq);
});

test('limit 边界：events({limit:2}) 只回 2 条，headSeq 仍为全量 seq', async (t) => {
  const { bus } = await freshBus(t);
  await emitEvents(bus, 6);
  const head = await bus.headSeq();
  const page = await bus.events({ limit: 2 });
  assert.equal(page.length, 2);
  assert.equal(page[page.length - 1].seq, head);
  assert.equal(await bus.headSeq(), head);
  const one = await bus.events({ limit: 1 });
  assert.equal(one.length, 1);
  assert.equal(one[0].seq, head);
});

test('只读调用不推进 headSeq', async (t) => {
  const { bus } = await freshBus(t);
  await emitEvents(bus, 2);
  const head = await bus.headSeq();
  await bus.events();
  await bus.sync({});
  await bus.status();
  assert.equal(await bus.headSeq(), head);
});

test('_events 仍返回 plain 数组（MCP bus_events 形状不变）', async (t) => {
  const { bus } = await freshBus(t);
  await emitEvents(bus, 2);
  const events = await bus.events();
  assert.ok(Array.isArray(events));
  assert.equal(typeof events, 'object');
  assert.ok(!('headSeq' in events));
  assert.ok(events.every((e) => typeof e.seq === 'number'));
});

test('headSeq 落盘后重读一致', async (t) => {
  const { dir, file } = tmpBus(t);
  const bus = await createBus(new FileStore(file), { id: 'test', name: 'HeadSeq Test' });
  await emitEvents(bus, 4);
  const head = await bus.headSeq();
  const bus2 = await createBus(new FileStore(file), { id: 'test', name: 'HeadSeq Test' });
  assert.equal(await bus2.headSeq(), head);
  assert.equal((await bus2.events()).at(-1).seq, head);
  void dir;
});

test('handler：GET /api/events 返回 {events, headSeq}，headSeq 等于最新 seq', async (t) => {
  const { dir } = tmpBus(t);
  const bus = await createBus(new FileStore(path.join(dir, 'state.json')), { id: 'test', name: 'HeadSeq Test' });
  await emitEvents(bus, 3);
  const head = await bus.headSeq();
  // handler-headseq.mjs 引用 ./core.mjs、./tools.mjs、./board.html：
  // 在临时目录搭一份（core 用本次交付件，tools/board 用最小桩；
  // /api/events 路由不走 MCP 工具层、不渲染 board）。
  const hdir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghostbus-headseq-handler-'));
  t.after(() => fs.rmSync(hdir, { recursive: true, force: true }));
  fs.copyFileSync(CORE_SRC, path.join(hdir, 'core.mjs'));
  fs.copyFileSync(HANDLER_SRC, path.join(hdir, 'handler.mjs'));
  fs.writeFileSync(path.join(hdir, 'tools.mjs'),
    'export const TOOLS = [];\nexport async function callTool() { throw new Error("stub tools.mjs"); }\n');
  fs.writeFileSync(path.join(hdir, 'board.html'), '<!doctype html><title>stub</title>\n');
  const { createBusHandler } = await import(pathToFileURL(path.join(hdir, 'handler.mjs')).href);
  const handle = createBusHandler({ id: 'test', bus, key: '' });
  const res = fakeRes();
  const req = { method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' }, on() {} };
  await handle(req, res, new URL('http://x/api/events?limit=50'));
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.ok(Array.isArray(body.events));
  assert.equal(body.headSeq, head);
  assert.equal(body.events.at(-1).seq, head);
  // limit 参数仍生效，headSeq 不受 limit 影响。
  const res2 = fakeRes();
  await handle(req, res2, new URL('http://x/api/events?limit=1'));
  const body2 = JSON.parse(res2.body);
  assert.equal(body2.events.length, 1);
  assert.equal(body2.headSeq, head);
});

test('handler：空事件时 GET /api/events 的 headSeq 为当前 seq（0）', async (t) => {
  const { dir } = tmpBus(t);
  const bus = await createBus(new FileStore(path.join(dir, 'state.json')), { id: 'test', name: 'HeadSeq Test' });
  const hdir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghostbus-headseq-handler-'));
  t.after(() => fs.rmSync(hdir, { recursive: true, force: true }));
  fs.copyFileSync(CORE_SRC, path.join(hdir, 'core.mjs'));
  fs.copyFileSync(HANDLER_SRC, path.join(hdir, 'handler.mjs'));
  fs.writeFileSync(path.join(hdir, 'tools.mjs'),
    'export const TOOLS = [];\nexport async function callTool() { throw new Error("stub tools.mjs"); }\n');
  fs.writeFileSync(path.join(hdir, 'board.html'), '<!doctype html><title>stub</title>\n');
  const { createBusHandler } = await import(pathToFileURL(path.join(hdir, 'handler.mjs')).href);
  const handle = createBusHandler({ id: 'test', bus, key: '' });
  const res = fakeRes();
  const req = { method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' }, on() {} };
  await handle(req, res, new URL('http://x/api/events'));
  assert.equal(res.status, 200);
  const body = JSON.parse(res.body);
  assert.deepEqual(body.events, []);
  assert.equal(body.headSeq, 0);
});

function fakeRes() {
  return {
    status: null, body: '', headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    writeHead(status) { this.status = status; },
    end(body) { this.body = String(body); },
    on() {},
  };
}

function pathToFileURL(p) {
  return new URL(`file://${p}`);
}
