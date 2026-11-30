/**
 * test_archive.mjs — #231 成员归档验收测试。
 * 对临时数据目录跑真实 core-archive.mjs（FileStore 落盘）：
 * 注册成员、归档、bus_agents 默认隐藏、includeArchived 可见、
 * 非总管归档被拒、归档前建的任务仍可查；另走 MCP 工具层
 * (tools-archive.mjs 的 callTool) 验 bus_agents / bus_archive_agent。
 * 用法：node test_archive.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBus, FileStore, statusForError } from './core-archive.mjs';
import { TOOLS, callTool } from './tools-archive.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghostbus-archive-test-'));
const bus = await createBus(new FileStore(path.join(dir, 'state.json')), { id: 'test', name: 'Archive Test' });
let n = 0;
const ok = (label) => { n += 1; console.log(`ok ${n} - ${label}`); };

// 1. 注册：总管 chovy（coordinator）、普通成员 worker-01 与 temp-01。
const chovy = await bus.registerAgent({ name: 'chovy', role: 'coordinator' });
assert.equal(chovy.agent.archived, false);
assert.equal(chovy.agent.archivedAt, null);
ok('register coordinator: archived=false, archivedAt=null');
const w1 = await bus.registerAgent({ name: 'worker-01', role: 'worker' });
assert.equal(w1.agent.archived, false);
ok('register worker-01: archived=false');
await bus.registerAgent({ name: 'temp-01', role: 'worker' });
ok('register temp-01');

// 2. 归档前建任务（指派给 temp-01），归档后仍可查。
const task = await bus.createTask({ from: 'chovy', title: 'pre-archive task', assignee: 'temp-01' });
assert.equal(task.status, 'queued');
ok('task created for temp-01 before archiving');

// 3. 非总管归档被拒：worker-01 归档 temp-01 应报错 FORBIDDEN（HTTP 403）。
await assert.rejects(
  bus.archiveAgent({ agent: 'worker-01', target: 'temp-01' }),
  (e) => e.code === 'FORBIDDEN' && /only the coordinator/.test(e.message),
);
assert.equal(statusForError(Object.assign(new Error('x'), { code: 'FORBIDDEN' })), 403);
ok('non-coordinator archive rejected with FORBIDDEN (403)');

// 4. 总管归档 temp-01：archived=true 且 archivedAt 有时间戳，落盘后重读仍在。
const archived = await bus.archiveAgent({ agent: 'chovy', target: 'temp-01' });
assert.equal(archived.agent.archived, true);
assert.match(archived.agent.archivedAt, /^\d{4}-\d{2}-\d{2}T/);
ok('coordinator archives temp-01: archived=true, archivedAt set');
const bus2 = await createBus(new FileStore(path.join(dir, 'state.json')), { id: 'test', name: 'Archive Test' });
const reloaded = (await bus2.listAgents({ includeArchived: true })).find((a) => a.name === 'temp-01');
assert.equal(reloaded.archived, true);
assert.equal(reloaded.archivedAt, archived.agent.archivedAt);
ok('archived flag survives reload from disk');

// 5. 默认名单隐藏已归档成员，includeArchived=true 可见；_publicAgent 带 archived 字段。
const def = await bus.listAgents();
assert.deepEqual(def.map((a) => a.name).sort(), ['chovy', 'worker-01']);
assert.ok(def.every((a) => a.archived === false && a.archivedAt === null));
ok('listAgents() default hides archived temp-01');
const all = await bus.listAgents({ includeArchived: true });
assert.deepEqual(all.map((a) => a.name).sort(), ['chovy', 'temp-01', 'worker-01']);
assert.equal(all.find((a) => a.name === 'temp-01').archived, true);
ok('listAgents({includeArchived:true}) shows temp-01 with archived=true');

// 6. 归档不删不改任务与消息历史：归档前建的任务仍可查。
const tasks = await bus.listTasks({ assignee: 'temp-01' });
assert.equal(tasks.length, 1);
assert.equal(tasks[0].id, task.id);
assert.equal(tasks[0].status, 'queued');
ok('task created before archiving is still listable');

// 7. MCP 工具层：bus_agents 默认隐藏 / includeArchived 可见；bus_archive_agent
//    非总管被拒、总管解归档成功；工具已注册。
assert.ok(TOOLS.some((t) => t.name === 'bus_archive_agent'));
assert.ok(TOOLS.find((t) => t.name === 'bus_agents').inputSchema.properties.includeArchived);
ok('TOOLS registers bus_archive_agent; bus_agents has includeArchived');
const viaTools = await callTool(bus, 'bus_agents', {});
assert.deepEqual(viaTools.agents.map((a) => a.name).sort(), ['chovy', 'worker-01']);
const viaToolsAll = await callTool(bus, 'bus_agents', { includeArchived: true });
assert.equal(viaToolsAll.agents.length, 3);
ok('callTool bus_agents honours includeArchived');
await assert.rejects(callTool(bus, 'bus_archive_agent', { agent: 'worker-01', target: 'temp-01' }));
ok('callTool bus_archive_agent rejects non-coordinator');
const unarchived = await callTool(bus, 'bus_archive_agent', { agent: 'chovy', target: 'temp-01', archived: false });
assert.equal(unarchived.agent.archived, false);
assert.equal(unarchived.agent.archivedAt, null);
assert.deepEqual((await bus.listAgents()).map((a) => a.name).sort(), ['chovy', 'temp-01', 'worker-01']);
ok('callTool bus_archive_agent unarchives (archived=false, archivedAt=null)');

// 8. 归档不存在的成员报错；归档后重注册（rejoin）不自动解归档。
await bus.archiveAgent({ agent: 'chovy', target: 'temp-01' });
await assert.rejects(bus.archiveAgent({ agent: 'chovy', target: 'no-such-agent' }), /agent not registered/);
ok('archiving unknown agent errors');
const rejoined = await bus.registerAgent({ name: 'temp-01', role: 'worker' });
assert.equal(rejoined.agent.archived, true);
ok('rejoin does not silently unarchive');

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\nALL ${n} ASSERTIONS PASSED`);
