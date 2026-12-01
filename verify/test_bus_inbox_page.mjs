// test_bus_inbox_page.mjs — bus_inbox 分页（since / limit）单体测试（任务 #299）。
// 隔离实例：GhostBus + MemoryStore，不碰任何令牌，不联网，不动现网文件。
// 运行：node --test tests/test_bus_inbox_page.mjs
// （与 core-inbox-page.mjs、tools-inbox-page.mjs 保持同一相对布局：
//  测试在 tests/ 下，import ../core-inbox-page.mjs；交付到中转共享区后
//  同样是根目录两份 .mjs + tests/ 下本文件，相对路径不变。）
import test from 'node:test';
import assert from 'node:assert/strict';
import { GhostBus, MemoryStore } from '../core-inbox-page.mjs';
import { TOOLS, callTool } from '../tools-inbox-page.mjs';

// 新隔离 bus：alice（读者）、bob（普通发送方）、chovy（总管，唯一可发 urgent）。
async function makeBus() {
  const bus = new GhostBus(new MemoryStore());
  await bus.registerAgent({ name: 'alice', role: 'worker' });
  await bus.registerAgent({ name: 'bob', role: 'worker' });
  await bus.registerAgent({ name: 'chovy', role: 'coordinator' });
  return bus;
}

// 发 n 条发给 alice 的消息；urgentAt 中的序号发 urgent（只能由 chovy 发）。
// 返回按发送顺序的 id 数组。
async function seed(bus, n, urgentAt = new Set()) {
  const ids = [];
  for (let i = 1; i <= n; i++) {
    const urgent = urgentAt.has(i);
    const m = await bus.sendMessage({
      from: urgent ? 'chovy' : 'bob',
      to: 'alice',
      body: `msg ${i}`,
      urgency: urgent ? 'urgent' : 'normal',
    });
    ids.push(m.id);
  }
  return ids;
}

const idsOf = (msgs) => msgs.map((m) => m.id);

test('since 只返回 id 大于 since 的消息', async () => {
  const bus = await makeBus();
  const ids = await seed(bus, 5);
  const msgs = await bus.inbox('alice', { since: ids[1], markRead: false });
  assert.deepEqual(idsOf(msgs), [ids[4], ids[3], ids[2]]);
  assert.ok(msgs.every((m) => m.id > ids[1]));
});

test('since+limit 翻页：取 since 之后最新的 N 条，追上最新后为空', async () => {
  const bus = await makeBus();
  const ids = await seed(bus, 10);
  const page = await bus.inbox('alice', { since: ids[1], limit: 3, markRead: false });
  assert.deepEqual(idsOf(page), [ids[9], ids[8], ids[7]]);
  const caughtUp = await bus.inbox('alice', { since: ids[9], markRead: false });
  assert.deepEqual(caughtUp, []);
});

test('limit 生效：只取最新 limit 条', async () => {
  const bus = await makeBus();
  const ids = await seed(bus, 10);
  const msgs = await bus.inbox('alice', { limit: 3, markRead: false });
  assert.equal(msgs.length, 3);
  assert.deepEqual(idsOf(msgs), [ids[9], ids[8], ids[7]]);
});

test('默认行为不变：不传 since 返回全部，紧急在前、同级最新在前', async () => {
  const bus = await makeBus();
  const ids = await seed(bus, 6, new Set([2, 5]));
  const msgs = await bus.inbox('alice', { markRead: false });
  assert.deepEqual(idsOf(msgs), [ids[4], ids[1], ids[5], ids[3], ids[2], ids[0]]);
});

test('默认 limit 50 不变', async () => {
  const bus = await makeBus();
  const ids = await seed(bus, 60);
  const msgs = await bus.inbox('alice', { markRead: false });
  assert.equal(msgs.length, 50);
  assert.deepEqual(idsOf(msgs), ids.slice(10).reverse());
});

test('urgentOnly 与 since 组合：只取 since 之后的 urgent 消息', async () => {
  const bus = await makeBus();
  const ids = await seed(bus, 8, new Set([3, 7]));
  const msgs = await bus.inbox('alice', { since: ids[3], urgentOnly: true, markRead: false });
  assert.deepEqual(idsOf(msgs), [ids[6]]);
});

test('markRead 不变：since 返回的消息被标已读，未返回的不变', async () => {
  const bus = await makeBus();
  const ids = await seed(bus, 5);
  await bus.inbox('alice', { since: ids[2] }); // 默认 markRead: true
  const unread = await bus.inbox('alice', { unreadOnly: true, markRead: false });
  assert.deepEqual(idsOf(unread), [ids[2], ids[1], ids[0]]);
});

test('markRead:false + since 不改变已读状态', async () => {
  const bus = await makeBus();
  const ids = await seed(bus, 5);
  await bus.inbox('alice', { since: ids[2], markRead: false });
  const unread = await bus.inbox('alice', { unreadOnly: true, markRead: false });
  assert.deepEqual(idsOf(unread), [ids[4], ids[3], ids[2], ids[1], ids[0]]);
});

test('返回的消息带 id 字段', async () => {
  const bus = await makeBus();
  await seed(bus, 3);
  const msgs = await bus.inbox('alice', { markRead: false });
  assert.equal(msgs.length, 3);
  assert.ok(msgs.every((m) => Number.isInteger(m.id) && m.id >= 1));
});

test('工具层 callTool 透传 since/limit，schema 声明 since', async () => {
  const bus = await makeBus();
  const ids = await seed(bus, 5);
  const schema = TOOLS.find((t) => t.name === 'bus_inbox');
  assert.equal(schema.inputSchema.properties.since.type, 'number');
  const { messages } = await callTool(bus, 'bus_inbox', { agent: 'alice', since: ids[2], limit: 2, markRead: false });
  assert.deepEqual(idsOf(messages), [ids[4], ids[3]]);
});

test('since 越界/非法值：超过最新 id 返回空，0 与非数字按缺省处理', async () => {
  const bus = await makeBus();
  const ids = await seed(bus, 3);
  assert.deepEqual(await bus.inbox('alice', { since: 999, markRead: false }), []);
  assert.deepEqual(idsOf(await bus.inbox('alice', { since: 0, markRead: false })), [ids[2], ids[1], ids[0]]);
  assert.deepEqual(idsOf(await bus.inbox('alice', { since: 'not-a-number', markRead: false })), [ids[2], ids[1], ids[0]]);
});
