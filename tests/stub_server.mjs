// stub_server.mjs — 任务 #401 本地桩控制台服务（只读桩数据，不连现网），
// 任务 #408 沿用并新增 /api/member（成员详情夹具）。
//
// 用法：node stub_server.mjs --html <console html 路径> --port <端口>
//   供 tests/height_401.py 起两个实例（基线 / 修复后）做页面高度对比。
//   /api/* 返回 tests/fixtures/live/ 下 2026-12-02 13:13 从现网
//   http://100.126.115.63:8380 只读抓取的快照；未覆盖的 GET 返回 {}，
//   POST 返回 {ok:true}。不写现网、不写凭证。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIVE = path.join(HERE, 'fixtures', 'live');
const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) =>
  a.startsWith('--') ? [a.slice(2), arr[i + 1]] : []).filter(([, v]) => v !== undefined));
const HTML = path.resolve(args.html || path.join(HERE, '..', 'console-v39-fix401.html'));
const PORT = Number(args.port || 18701);

const FILES = {
  '/api/state': 'state.json',
  '/api/templates': 'templates.json',
  '/api/inbox': 'inbox.json',
  '/api/review': 'review.json',
  '/api/projects': 'projects.json',
  '/api/outputs': 'outputs-all.json',
  '/api/usage/history': 'usage-history.json',
  '/api/ws/usage': 'ws-usage.json',
  '/api/ws': 'ws-root.json',
  '/api/auto-reassign': 'auto-reassign.json',
  '/api/audit': 'audit.json',
  '/api/alerts': 'alerts.json',
  '/api/alerts/history': 'alerts-history.json',
  '/api/alerts/silence': 'alerts-silence.json',
  '/api/diagnosis': 'diagnosis.json',
  '/api/profiles': 'profiles.json',
};

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/' || u.pathname === '/index.html') {
    return send(res, 200, fs.readFileSync(HTML, 'utf8'), 'text/html; charset=utf-8');
  }
// 任务 #408 新增：/api/member?name=worker-02 返回成员详情夹具
  // （tests/fixtures/member-worker-02.json，成员/任务/用量/浏览器字段
  // 按 renderMemberDetail 的取用形状拼，数值取自 live/state.json 快照）；
  // 其他成员名返回同形空详情（member 只有名字），/api/soul 未覆盖返回 {}。
  if (u.pathname === '/api/member') {
    const name = u.searchParams.get('name');
    const f = path.join(HERE, 'fixtures', `member-${name}.json`);
    if (fs.existsSync(f)) return send(res, 200, fs.readFileSync(f, 'utf8'));
    return send(res, 200, JSON.stringify({
      member: { name: name || '', displayName: name || '', role: 'worker',
        position: null, avatarUrl: null, dispatchPaused: false, present: true,
        lastSeenAt: '2026-12-02T13:10:26.800Z' },
      tasks: { active: [], done: [] }, messages: [],
      usage: { week_pct: 0, extra: '—', reset: '—', asof: '—', history: [] },
      browser: { pilot: false, cdp: null, note: '', vncUrl: null },
    }));
  }
  if (u.pathname === '/api/project') {
    const name = u.searchParams.get('name');
    const f = path.join(HERE, 'fixtures', `project-${name}.json`);
    if (fs.existsSync(f)) return send(res, 200, fs.readFileSync(f, 'utf8'));
    return send(res, 200, JSON.stringify({ name, files: [], tasks: [], messages: [] }));
  }
  if (u.pathname === '/api/task') {
    const id = u.searchParams.get('id');
    const f = path.join(LIVE, `task-${id}.json`);
    if (fs.existsSync(f)) return send(res, 200, fs.readFileSync(f, 'utf8'));
    return send(res, 200, JSON.stringify({
      id: Number(id), title: '桩任务', assignee: 'worker-02', status: 'queued',
      createdAt: '2026-12-02T13:00:00.000Z', claimedAt: null, completedAt: null,
      claimExpiresAt: null, claimSecs: null, workSecs: null, result: null,
      comments: [], events: [], messages: [],
    }));
  }
  if (req.method === 'POST') return send(res, 200, JSON.stringify({ ok: true }));
  const file = FILES[u.pathname];
  if (file && fs.existsSync(path.join(LIVE, file))) {
    return send(res, 200, fs.readFileSync(path.join(LIVE, file), 'utf8'));
  }
  if (u.pathname.startsWith('/api/')) return send(res, 200, '{}');
  return send(res, 404, 'not found', 'text/plain');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`stub listening 127.0.0.1:${PORT} html=${HTML}`);
});
