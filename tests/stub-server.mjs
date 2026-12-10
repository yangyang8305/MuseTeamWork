// 轻量桩服务端（任务 #809 测试用，只放 tests/，不进交付的 console.html）。
// 模拟控制台写接口的鉴权行为：写接口（POST/PATCH/DELETE 到 /api/*）无正确
// X-Console-Token 头一律 401；读接口（GET）不鉴权，一律 200。
// 正确令牌由测试进程运行时随机生成后传入，绝不写进文件。
import http from 'node:http';

export function startStubServer(validToken) {
  const requests = []; // { method, path, tokenPresent, tokenOk, at }
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const token = req.headers['x-console-token'] ?? null;
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const isWrite = req.method !== 'GET' && req.method !== 'HEAD';
      requests.push({
        method: req.method,
        path: url.pathname,
        tokenPresent: token != null,
        tokenOk: token === validToken,
        at: Date.now(),
      });
      const send = (status, obj) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(obj));
      };
      if (!url.pathname.startsWith('/api/')) return send(404, { error: 'not found' });
      if (isWrite) {
        if (token !== validToken) return send(401, { error: 'unauthorized' });
        return send(200, { ok: true, path: url.pathname });
      }
      return send(200, { ok: true, seq: 1, counts: { total: 0, queued: 0, claimed: 0, done: 0, cancelled: 0 }, agents: [], usage: { members: [] }, events: [], wsCurrent: null });
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        server,
        base: `http://127.0.0.1:${server.address().port}`,
        requests,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}
