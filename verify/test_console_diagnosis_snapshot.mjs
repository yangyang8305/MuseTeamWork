// 任务 #337 桩测试：停滞自动取证快照。
// 运行：node tests/test_console_diagnosis_snapshot.mjs（在 work-337 目录下）
// 覆盖（14 项），起真实 server-diagnosis-snapshot.mjs，假中转数据文件 +
// 假 GhostBus MCP（bus_comment/cancel/create/heartbeat）+ 假 fleet-ws
// （PUT /files，落盘到与 FLEET_WS_ROOT 相同的临时目录）：
//   member-silent：改派成功、快照 PUT 到 diagnosis/ 子目录、快照含全部九项、
//     各字段取值正确（trigger/静默秒数/最近 20 条事件/最近 10 条心跳采样/
//     未完成任务与领取时间）、审计在列、文件名格式正确、
//     GET /api/diagnosis 列表字段正确；
//   task-stuck：trigger 为 task-stuck、静默秒数小、openTasks 含领取时间；
//   无在岗成员：只告警不改派、不写快照、列表为空；
//   快照写入失败：改派照常成功、记 diagnosis.snapshot-failed、不记
//     diagnosis.snapshot。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let rejections = 0;
process.on('unhandledRejection', () => { rejections++; });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.join(HERE, '..');
const SERVER_FILE = 'server-diagnosis-snapshot.mjs';

// ---------- 断言 ----------
let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isoAgo = (ms) => new Date(Date.now() - ms).toISOString();
const MIN = 60 * 1000;

// ---------- 假 GhostBus MCP ----------
function startFakeBus() {
  const calls = [];
  let nextId = 900;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let tool = '?', args = {};
      try {
        const p = JSON.parse(body || '{}');
        tool = p?.params?.name; args = p?.params?.arguments || {};
      } catch {}
      calls.push({ tool, args });
      let ret = { ok: true };
      if (tool === 'bus_create_task') ret = { id: ++nextId };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: 1,
        result: { content: [{ type: 'text', text: JSON.stringify(ret) }] } }));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({
      port: server.address().port, calls, close: () => server.close(),
    }));
  });
}

// ---------- 假 fleet-ws：PUT /files/<分段路径> 落盘到 wsRoot ----------
// failPut 为 true 时 PUT 一律回 500（模拟快照写入失败），不落盘。
function startFakeWs(wsRoot) {
  const puts = [];
  let failPut = false;
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const u = new URL(req.url, 'http://stub');
      if (req.method === 'PUT' && u.pathname.startsWith('/files/')) {
        const rel = u.pathname.slice('/files/'.length).split('/').map(decodeURIComponent).join('/');
        puts.push({ path: u.pathname, rel, bytes: Buffer.concat(chunks).length,
          token: req.headers['x-fleet-token'] || null });
        if (failPut) { res.writeHead(500); return res.end('{"error":"fake ws down"}'); }
        if (req.headers['x-fleet-token'] !== 'fake-ws-token') {
          res.writeHead(401); return res.end('{"error":"bad token"}');
        }
        const full = path.join(wsRoot, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, Buffer.concat(chunks));
        res.writeHead(200); return res.end('{"ok":true}');
      }
      res.writeHead(404); res.end('{"error":"no route"}');
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({
      port: server.address().port, puts,
      setFailPut: (v) => { failPut = v; },
      close: () => server.close(),
    }));
  });
}

// ---------- 起真实服务端 ----------
let portSeq = 18411;
async function runServer(dir, { busPort, wsPort }) {
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(WORK, SERVER_FILE), path.join(dir, SERVER_FILE));
  fs.writeFileSync(path.join(dir, 'relay-key.txt'), 'fake-relay-key');
  fs.writeFileSync(path.join(dir, 'console-agent-token.txt'), 'fake-console-token');
  const port = portSeq++;
  const child = spawn('node', [SERVER_FILE], {
    cwd: dir,
    env: { ...process.env,
      GHOSTBUS_DATA: path.join(dir, 'ghostbus-data.json'),
      FLEET_CONSOLE_PORT: String(port),
      FLEET_WS_URL: `http://127.0.0.1:${wsPort}`,
      FLEET_WS_TOKEN: 'fake-ws-token',
      GHOSTBUS_MCP_URL: `http://127.0.0.1:${busPort}/mcp`,
      RELAY_KEY_FILE: path.join(dir, 'relay-key.txt'),
      CONSOLE_AGENT_TOKEN_FILE: path.join(dir, 'console-agent-token.txt'),
      FLEET_WS_ROOT: path.join(dir, 'ws'),
      AUTO_REASSIGN_INTERVAL_MS: '3600000',
    },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  const t0 = Date.now();
  for (;;) {
    try {
      const r = await fetch(base + '/api/diagnosis');
      if (r.status === 200) break;
    } catch { /* 未起好继续等 */ }
    if (Date.now() - t0 > 10000) throw new Error('server did not start in ' + dir);
    await sleep(100);
  }
  return { child, base };
}
async function stopServer(child) {
  child.kill('SIGTERM');
  await sleep(300);
  if (!child.killed) child.kill('SIGKILL');
}
async function postRun(base) {
  const r = await fetch(base + '/api/auto-reassign/run', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  return { status: r.status, body: await r.json() };
}
async function getDiagnosis(base) {
  const r = await fetch(base + '/api/diagnosis');
  return { status: r.status, body: await r.json() };
}
function readAudit(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'audit.json'), 'utf8')); }
  catch { return []; }
}
function readAutoReassign(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'auto_reassign.json'), 'utf8')); }
  catch { return null; }
}
function writeHeartbeatLog(dir, rows) {
  fs.writeFileSync(path.join(dir, 'heartbeat-log.json'),
    rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}
function scenarioDir(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srv337-' + tag + '-'));
  fs.mkdirSync(path.join(dir, 'ws'), { recursive: true });
  return dir;
}

// ---------- A 组：member-silent ----------
{
  const dir = scenarioDir('a');
  const now = Date.now();
  const silentAt = isoAgo(60 * MIN); // worker-01 静默 60 分钟（>40 分钟阈值）
  const events = [];
  for (let i = 1; i <= 25; i++) {
    events.push({ seq: i, at: isoAgo((26 - i) * MIN), actor: 'worker-01',
      type: 'task.claim', summary: `task #${300 + i} claimed by worker-01` });
  }
  for (let i = 1; i <= 3; i++) {
    events.push({ seq: 25 + i, at: isoAgo((4 - i) * MIN), actor: 'worker-02',
      type: 'task.claim', summary: `task #${200 + i} claimed by worker-02` });
  }
  fs.writeFileSync(path.join(dir, 'ghostbus-data.json'), JSON.stringify({
    agents: [
      { name: 'worker-01', role: 'worker', lastSeenAt: silentAt },
      { name: 'worker-02', role: 'worker', lastSeenAt: new Date(now).toISOString() },
      { name: 'console', role: 'worker', lastSeenAt: new Date(now).toISOString() },
    ],
    tasks: [
      { id: 101, title: '取证目标任务', body: '正文', assignee: 'worker-01',
        claimedBy: null, status: 'queued', createdAt: isoAgo(30 * MIN), updatedAt: isoAgo(30 * MIN), comments: [] },
    ],
    messages: [], events, files: {}, seq: 28,
  }));
  // worker-01 的心跳采样 12 条（取尾 10 条），worker-02 的 2 条。
  const hb = [];
  for (let i = 0; i < 12; i++) {
    hb.push({ at: isoAgo((12 - i) * MIN), name: 'worker-01', lastSeenAt: silentAt });
  }
  hb.push({ at: isoAgo(2 * MIN), name: 'worker-02', lastSeenAt: new Date(now).toISOString() });
  hb.push({ at: isoAgo(1 * MIN), name: 'worker-02', lastSeenAt: new Date(now).toISOString() });
  writeHeartbeatLog(dir, hb);

  const bus = await startFakeBus();
  const ws = await startFakeWs(path.join(dir, 'ws'));
  const srv = await runServer(dir, { busPort: bus.port, wsPort: ws.port });
  try {
    const run = await postRun(srv.base);
    check('member-silent：改派成功给 worker-02',
      run.status === 200 && run.body.reassigned === 1
      && run.body.results[0].outcome === 'reassigned'
      && run.body.results[0].condition === 'member-silent'
      && run.body.results[0].to === 'worker-02',
      JSON.stringify(run.body));
    const diagPuts = ws.puts.filter((p) => p.rel.startsWith('diagnosis/'));
    check('member-silent：快照 PUT 到 diagnosis/ 子目录且带 fleet-ws 令牌',
      diagPuts.length === 1 && diagPuts[0].token === 'fake-ws-token'
      && diagPuts[0].path.startsWith('/files/diagnosis/'),
      JSON.stringify(ws.puts));
    const snapFile = diagPuts.length
      ? path.join(dir, 'ws', diagPuts[0].rel) : null;
    const snap = snapFile && fs.existsSync(snapFile)
      ? JSON.parse(fs.readFileSync(snapFile, 'utf8')) : null;
    const six = ['at', 'agent', 'taskId', 'trigger', 'silentSeconds', 'lastSeen',
      'recentEvents', 'heartbeatTail', 'openTasks'];
    check('member-silent：快照含全部九项字段',
      !!snap && six.every((k) => Object.prototype.hasOwnProperty.call(snap, k)),
      snap ? Object.keys(snap).join(',') : 'no snapshot file');
    check('member-silent：快照取值正确（trigger/agent/taskId/静默秒数/lastSeen）',
      !!snap && snap.trigger === 'member-silent' && snap.agent === 'worker-01'
      && snap.taskId === 101 && snap.silentSeconds >= 2400 && snap.silentSeconds <= 3700
      && snap.lastSeen === silentAt && snap.to === 'worker-02'
      && snap.newTaskId === 901,
      snap ? JSON.stringify({ trigger: snap.trigger, agent: snap.agent, taskId: snap.taskId,
        silentSeconds: snap.silentSeconds, lastSeen: snap.lastSeen, to: snap.to,
        newTaskId: snap.newTaskId }) : 'no snapshot');
    check('member-silent：recentEvents 取该成员最近 20 条、heartbeatTail 取最近 10 条',
      !!snap && snap.recentEvents.length === 20
      && snap.recentEvents.every((e) => e.actor === 'worker-01')
      && snap.recentEvents[0].seq === 6 && snap.recentEvents[19].seq === 25
      && snap.heartbeatTail.length === 10
      && snap.heartbeatTail.every((s) => s.name === 'worker-01'),
      snap ? `events=${snap.recentEvents.length} firstSeq=${snap.recentEvents[0]?.seq} tail=${snap.heartbeatTail.length}` : 'no snapshot');
    check('member-silent：openTasks 含原任务 #101、未领取故 claimedAt 为 null',
      !!snap && snap.openTasks.some((t) => t.id === 101
        && t.title === '取证目标任务' && t.claimedAt === null),
      snap ? JSON.stringify(snap.openTasks) : 'no snapshot');
    const audit = readAudit(dir);
    check('member-silent：审计记一条 diagnosis.snapshot（target task:101）',
      audit.some((a) => a.action === 'diagnosis.snapshot' && a.target === 'task:101'),
      JSON.stringify(audit.map((a) => a.action)));
    const fname = diagPuts.length ? path.basename(diagPuts[0].rel) : '';
    check('快照文件名格式 diagnosis-<UTC时间戳>-<原任务号>.json',
      /^diagnosis-\d{8}T\d{6,9}Z-101\.json$/.test(fname), fname);
    const list = await getDiagnosis(srv.base);
    check('GET /api/diagnosis 返回快照列表（文件名/时间/成员/原任务号）',
      list.status === 200 && Array.isArray(list.body.snapshots)
      && list.body.snapshots.length === 1
      && list.body.snapshots[0].file === fname
      && list.body.snapshots[0].agent === 'worker-01'
      && list.body.snapshots[0].taskId === 101
      && typeof list.body.snapshots[0].at === 'string',
      JSON.stringify(list.body));
  } finally {
    await stopServer(srv.child);
    bus.close(); ws.close();
  }
}

// ---------- B 组：task-stuck ----------
{
  const dir = scenarioDir('b');
  const now = Date.now();
  const claimAt = isoAgo(40 * MIN); // 领取 40 分钟前（>30 分钟阈值）
  fs.writeFileSync(path.join(dir, 'ghostbus-data.json'), JSON.stringify({
    agents: [
      { name: 'worker-01', role: 'worker', lastSeenAt: isoAgo(5 * MIN) },
      { name: 'worker-02', role: 'worker', lastSeenAt: new Date(now).toISOString() },
      { name: 'console', role: 'worker', lastSeenAt: new Date(now).toISOString() },
    ],
    tasks: [
      { id: 102, title: '卡住的任务', body: '正文', assignee: 'worker-01',
        claimedBy: 'worker-01', status: 'claimed', createdAt: isoAgo(50 * MIN),
        updatedAt: isoAgo(40 * MIN), comments: [] },
    ],
    messages: [],
    events: [
      { seq: 1, at: claimAt, actor: 'worker-01', type: 'task.claim',
        summary: 'task #102 claimed by worker-01' },
    ],
    files: {}, seq: 1,
  }));
  writeHeartbeatLog(dir, [
    { at: isoAgo(5 * MIN), name: 'worker-01', lastSeenAt: isoAgo(5 * MIN) },
  ]);
  const bus = await startFakeBus();
  const ws = await startFakeWs(path.join(dir, 'ws'));
  const srv = await runServer(dir, { busPort: bus.port, wsPort: ws.port });
  try {
    const run = await postRun(srv.base);
    check('task-stuck：改派成功、trigger 为 task-stuck',
      run.status === 200 && run.body.reassigned === 1
      && run.body.results[0].outcome === 'reassigned'
      && run.body.results[0].condition === 'task-stuck',
      JSON.stringify(run.body));
    const diagPuts = ws.puts.filter((p) => p.rel.startsWith('diagnosis/'));
    const snap = diagPuts.length
      ? JSON.parse(fs.readFileSync(path.join(dir, 'ws', diagPuts[0].rel), 'utf8')) : null;
    check('task-stuck：快照 trigger 正确、成员近期有动静故静默秒数小、openTasks 含领取时间',
      !!snap && snap.trigger === 'task-stuck' && snap.agent === 'worker-01'
      && snap.taskId === 102
      && Number.isFinite(snap.silentSeconds) && snap.silentSeconds >= 240 && snap.silentSeconds <= 600
      && snap.openTasks.some((t) => t.id === 102 && t.claimedAt === claimAt),
      snap ? JSON.stringify({ trigger: snap.trigger, silentSeconds: snap.silentSeconds,
        openTasks: snap.openTasks }) : 'no snapshot');
  } finally {
    await stopServer(srv.child);
    bus.close(); ws.close();
  }
}

// ---------- C 组：无在岗成员，只告警不改派、不写快照 ----------
{
  const dir = scenarioDir('c');
  fs.writeFileSync(path.join(dir, 'ghostbus-data.json'), JSON.stringify({
    agents: [
      { name: 'worker-01', role: 'worker', lastSeenAt: isoAgo(60 * MIN) },
      { name: 'console', role: 'worker', lastSeenAt: new Date().toISOString() },
    ],
    tasks: [
      { id: 103, title: '无人接手的任务', body: '正文', assignee: 'worker-01',
        claimedBy: null, status: 'queued', createdAt: isoAgo(30 * MIN),
        updatedAt: isoAgo(30 * MIN), comments: [] },
    ],
    messages: [], events: [], files: {}, seq: 0,
  }));
  writeHeartbeatLog(dir, []);
  const bus = await startFakeBus();
  const ws = await startFakeWs(path.join(dir, 'ws'));
  const srv = await runServer(dir, { busPort: bus.port, wsPort: ws.port });
  try {
    const run = await postRun(srv.base);
    const audit = readAudit(dir);
    const list = await getDiagnosis(srv.base);
    check('无在岗成员：只告警不改派、不写快照、不记 diagnosis.snapshot、列表为空',
      run.status === 200 && run.body.reassigned === 0 && run.body.alerted === 1
      && run.body.results[0].outcome === 'alert-only'
      && ws.puts.filter((p) => p.rel.startsWith('diagnosis/')).length === 0
      && !audit.some((a) => a.action === 'diagnosis.snapshot')
      && bus.calls.filter((c) => c.tool === 'bus_create_task').length === 0
      && list.status === 200 && list.body.snapshots.length === 0,
      JSON.stringify({ run: run.body, puts: ws.puts,
        audit: audit.map((a) => a.action), list: list.body }));
  } finally {
    await stopServer(srv.child);
    bus.close(); ws.close();
  }
}

// ---------- D 组：快照写入失败不阻断改派 ----------
{
  const dir = scenarioDir('d');
  fs.writeFileSync(path.join(dir, 'ghostbus-data.json'), JSON.stringify({
    agents: [
      { name: 'worker-01', role: 'worker', lastSeenAt: isoAgo(60 * MIN) },
      { name: 'worker-02', role: 'worker', lastSeenAt: new Date().toISOString() },
      { name: 'console', role: 'worker', lastSeenAt: new Date().toISOString() },
    ],
    tasks: [
      { id: 104, title: '快照失败也要改派', body: '正文', assignee: 'worker-01',
        claimedBy: null, status: 'queued', createdAt: isoAgo(30 * MIN),
        updatedAt: isoAgo(30 * MIN), comments: [] },
    ],
    messages: [], events: [], files: {}, seq: 0,
  }));
  writeHeartbeatLog(dir, []);
  const bus = await startFakeBus();
  const ws = await startFakeWs(path.join(dir, 'ws'));
  ws.setFailPut(true); // 之后全部 PUT 回 500
  const srv = await runServer(dir, { busPort: bus.port, wsPort: ws.port });
  try {
    const run = await postRun(srv.base);
    const audit = readAudit(dir);
    const state = readAutoReassign(dir);
    check('快照写入失败：改派照常成功、新任务已建、改派记录已持久化',
      run.status === 200 && run.body.reassigned === 1
      && run.body.results[0].outcome === 'reassigned'
      && bus.calls.filter((c) => c.tool === 'bus_create_task').length === 1
      && state && state.reassigned['104'] && state.reassigned['104'].newTaskId === 901,
      JSON.stringify({ run: run.body, state }));
    check('快照写入失败：记 diagnosis.snapshot-failed、不记 diagnosis.snapshot',
      audit.some((a) => a.action === 'diagnosis.snapshot-failed' && a.target === 'task:104')
      && audit.some((a) => a.action === 'task.auto-reassigned' && a.target === 'task:104')
      && !audit.some((a) => a.action === 'diagnosis.snapshot'),
      JSON.stringify(audit.map((a) => a.action)));
  } finally {
    await stopServer(srv.child);
    bus.close(); ws.close();
  }
}

console.log(`\n${pass} passed, ${fail} failed, unhandledRejections=${rejections}`);
if (fail) process.exit(1);
