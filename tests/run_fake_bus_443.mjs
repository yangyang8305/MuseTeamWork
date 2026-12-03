// 任务 #443 验收：假中转（本地 mock）下触发一次 task-stuck 自动改派，
// 原成员收件箱出现通知（三要素齐全）；另验手动改派同样通知原成员。
// 用法：node tests/run_fake_bus_443.mjs（在 work-443/ 下运行）。
// 只跑本地（127.0.0.1 端口 18443/18444/18445），不碰现网。
// 假中转实现 bus_heartbeat / bus_comment_task / bus_cancel_task /
// bus_create_task / bus_send（bus_send 记进各成员“收件箱”）；
// 假 fleet-ws 只接 PUT /files/*（诊断快照）返回 200。
// 夹具：worker-01 静默 60 分钟，worker-02 在岗；任务 #501 被 worker-01
// 领取 40 分钟无完成（task-stuck，STUCK_MS=30 分钟）；任务 #502 派给
// worker-01、刚建 5 分钟（不满足自动改派条件，留给手动改派验）。
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const live = join(root, 'live');
// FAIL_SEND=1：假中转的 bus_send 报错，验通知失败不阻断改派、记 notify-failed 审计。
const FAIL_SEND = process.env.FAIL_SEND === '1';
const BUS_PORT = 18443, WS_PORT = 18444, CONSOLE_PORT = 18445;

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

// ---- 夹具 ----
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const data = {
  agents: [
    { name: 'worker-01', role: 'worker', lastSeenAt: iso(now - 60 * 60 * 1000) },
    { name: 'worker-02', role: 'worker', lastSeenAt: iso(now) },
    { name: 'console', role: 'service', lastSeenAt: iso(now) },
  ],
  tasks: [
    { id: 501, title: '测试停滞任务', body: '停滞任务正文', status: 'claimed',
      assignee: 'worker-01', claimedBy: 'worker-01',
      createdAt: iso(now - 2 * 60 * 60 * 1000), updatedAt: iso(now - 40 * 60 * 1000) },
    { id: 502, title: '手动改派测试任务', body: '手动任务正文', status: 'queued',
      assignee: 'worker-01', claimedBy: null,
      createdAt: iso(now - 5 * 60 * 1000), updatedAt: iso(now - 5 * 60 * 1000) },
  ],
  messages: [],
  events: [
    { seq: 1, at: iso(now - 40 * 60 * 1000), actor: 'worker-01',
      type: 'task.claim', summary: 'task #501 claimed by worker-01' },
  ],
  files: {}, seq: 1,
};

// ---- 假中转 ----
const inbox = {}; // to -> [body]
const busCalls = [];
let nextTaskId = 602;
const bus = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    let out = { ok: true };
    try {
      const rpc = JSON.parse(body || '{}');
      const tool = rpc?.params?.name;
      const args = rpc?.params?.arguments || {};
      busCalls.push({ tool, args: { agent: args.agent, to: args.to, id: args.id, assignee: args.assignee } });
      if (tool === 'bus_create_task') out = { id: nextTaskId++, title: args.title };
      else if (tool === 'bus_send' && process.env.FAIL_SEND === '1') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id ?? 1,
          result: { isError: true, content: [{ type: 'text', text: 'fake bus_send down' }] } }));
      }
      else if (tool === 'bus_send') {
        (inbox[args.to] = inbox[args.to] || []).push(args.body);
        out = { ok: true, id: 900 + Object.keys(inbox).length };
      } else if (tool === 'bus_heartbeat' || tool === 'bus_comment_task' || tool === 'bus_cancel_task') {
        out = { ok: true };
      } else { res.writeHead(400); return res.end(JSON.stringify({ error: 'unknown tool ' + tool })); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id ?? 1,
        result: { content: [{ type: 'text', text: JSON.stringify(out) }] } }));
    } catch (e) {
      res.writeHead(500); res.end(JSON.stringify({ error: String(e) }));
    }
  });
});

// ---- 假 fleet-ws（只接诊断快照 PUT）----
const wsPuts = [];
const ws = createServer((req, res) => {
  let chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    if (req.method === 'PUT' && req.url.startsWith('/files/')) {
      wsPuts.push({ url: req.url, bytes: Buffer.concat(chunks).length });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end('{}');
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{}');
  });
});

async function post(port, path, obj) {
  const r = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(obj ?? {}),
  });
  return { status: r.status, json: await r.json().catch(() => null) };
}
async function get(port, path) {
  const r = await fetch(`http://127.0.0.1:${port}${path}`);
  return { status: r.status, json: await r.json().catch(() => null) };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await new Promise((r) => bus.listen(BUS_PORT, '127.0.0.1', r));
await new Promise((r) => ws.listen(WS_PORT, '127.0.0.1', r));

// ---- 部署待测服务端到 live/ ----
rmSync(live, { recursive: true, force: true });
mkdirSync(join(live, 'wsroot'), { recursive: true });
copyFileSync(join(root, 'server-auto-reassign-notify.mjs'), join(live, 'server.mjs'));
writeFileSync(join(live, 'ghostbus-data.json'), JSON.stringify(data, null, 2));
writeFileSync(join(live, 'relay-key.txt'), 'test-relay-key', { mode: 0o600 });
writeFileSync(join(live, 'console-agent-token.txt'), 'test-console-token', { mode: 0o600 });

const env = {
  ...process.env,
  FLEET_CONSOLE_PORT: String(CONSOLE_PORT),
  GHOSTBUS_DATA: join(live, 'ghostbus-data.json'),
  GHOSTBUS_MCP_URL: `http://127.0.0.1:${BUS_PORT}/mcp`,
  RELAY_KEY_FILE: join(live, 'relay-key.txt'),
  CONSOLE_AGENT_TOKEN_FILE: join(live, 'console-agent-token.txt'),
  FLEET_WS_URL: `http://127.0.0.1:${WS_PORT}`,
  FLEET_WS_TOKEN: 'test-fleet-ws-token',
  FLEET_WS_ROOT: join(live, 'wsroot'),
  AUTO_REASSIGN_INTERVAL_MS: '3600000',
};
const serverLog = join(live, 'server.log');
const { openSync, writeSync } = await import('node:fs');
const logFd = openSync(serverLog, 'w');
const child = spawn('node', [join(live, 'server.mjs')], { env, stdio: ['ignore', logFd, logFd] });

let code = 0;
try {
  // 等服务端就绪。
  let ready = false;
  for (let i = 0; i < 50 && !ready; i++) {
    await sleep(200);
    try { const r = await get(CONSOLE_PORT, '/api/audit'); ready = r.status === 200; } catch {}
  }
  check('A0 服务端就绪（/api/audit 200）', ready);

  // ---- 自动改派：task-stuck ----
  const run = await post(CONSOLE_PORT, '/api/auto-reassign/run', {});
  check('A1 自动改派跑通：reassigned=1、新任务 #602、条件 task-stuck',
    run.status === 200 && run.json && run.json.reassigned === 1
    && run.json.results?.[0]?.taskId === 501 && run.json.results?.[0]?.condition === 'task-stuck'
    && run.json.results?.[0]?.newTaskId === 602,
    JSON.stringify(run.json));
  const created = busCalls.find((c) => c.tool === 'bus_create_task');
  check('A2 新任务建给在岗成员 worker-02', !!created && created.args.assignee === 'worker-02', JSON.stringify(created));
  const notes01 = inbox['worker-01'] || [];
  if (FAIL_SEND) {
    check('A3F 通知失败时原成员收件箱无通知', notes01.length === 0, JSON.stringify(notes01));
  } else {
    check('A3 原成员 worker-01 收件箱出现 1 条通知', notes01.length === 1, JSON.stringify(notes01));
    const note = notes01[0] || '';
    check('A4 通知含任务号 #501', note.includes('#501'), note);
    check('A5 通知含改派原因（领取后超 30 分钟无完成）', note.includes('领取后超 30 分钟无完成'), note);
    check('A6 通知含新成员 worker-02', note.includes('worker-02'), note);
    check('A7 通知含停手句“请立即停手，不要再做这件；不用回复”',
      note.includes('请立即停手，不要再做这件；不用回复'), note);
  }
  check('A8 通知是消息不是任务：bus_send 调 1 次、bus_create_task 只为新任务调 1 次',
    busCalls.filter((c) => c.tool === 'bus_send').length === 1
    && busCalls.filter((c) => c.tool === 'bus_create_task').length === 1,
    JSON.stringify(busCalls.map((c) => c.tool)));
  // 审计：改派成功有记录；通知失败时记 notify-failed，成功时无此审计；诊断快照写了。
  let audit = [];
  try { audit = JSON.parse(readFileSync(join(live, 'audit.json'), 'utf8')); } catch {}
  check(FAIL_SEND ? 'A9F 审计有 task.auto-reassigned 且有 auto-reassign.notify-failed'
      : 'A9 审计有 task.auto-reassigned（task:501）、无 auto-reassign.notify-failed',
    audit.some((a) => a.action === 'task.auto-reassigned' && a.target === 'task:501')
    && (FAIL_SEND
      ? audit.some((a) => a.action === 'auto-reassign.notify-failed' && a.target === 'task:501')
      : !audit.some((a) => a.action === 'auto-reassign.notify-failed')),
    JSON.stringify(audit.map((a) => a.action)));
  check('A10 诊断快照仍写入（通知不影响 #337 快照）',
    wsPuts.some((p) => p.url.includes('/files/diagnosis/diagnosis-') && p.url.includes('-501.json')),
    JSON.stringify(wsPuts));

  // ---- 手动改派：同样通知原成员 ----
  const manual = await post(CONSOLE_PORT, '/api/tasks/502/reassign',
    { agent: 'worker-02', reason: '手工测试改派', by: '测试' });
  check('A11 手动改派成功：200、新任务 #603、改派给 worker-02',
    manual.status === 200 && manual.json && manual.json.ok === true
    && manual.json.taskId === 603 && manual.json.assignee === 'worker-02',
    JSON.stringify({ status: manual.status, json: manual.json }));
  const notes01b = inbox['worker-01'] || [];
  if (FAIL_SEND) {
    check('A12F 通知失败时手动改派仍成功、收件箱仍无通知', notes01b.length === 0, JSON.stringify(notes01b));
  } else {
    check('A12 手动改派后原成员收件箱新增 1 条通知（共 2 条）', notes01b.length === 2, JSON.stringify(notes01b));
    const note2 = notes01b[1] || '';
    check('A13 手动通知三要素齐全：#502、手工测试改派、worker-02 + 停手句',
      note2.includes('#502') && note2.includes('手工测试改派') && note2.includes('worker-02')
      && note2.includes('请立即停手，不要再做这件；不用回复'), note2);
  }
} finally {
  child.kill('SIGTERM');
  await sleep(500);
  bus.close();
  ws.close();
}
writeFileSync(join(root, 'acceptance-443-result.json'),
  JSON.stringify({ pass, fail, inbox, busCalls: busCalls.map((c) => c.tool), wsPuts }, null, 2));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
