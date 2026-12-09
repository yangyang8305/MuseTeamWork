#!/usr/bin/env node
/**
 * Regression tests for task #751 — GhostBus MCP large-PUT body limit.
 *
 * What this covers (all against the REAL handler.mjs under test, served
 * locally with a stub tool layer — the bus itself is irrelevant to the
 * transport behaviour under test, so tools.mjs is stubbed in-memory):
 *
 *  1. slow body (> requestMs) gets a readable HTTP 408 JSON error
 *     { error, code: 'BODY_TIMEOUT' } — NOT an empty reply.
 *     FAILS on the baseline handler (socket destroyed, client sees
 *     ECONNRESET / empty reply); PASSES on handler-fixed.mjs.
 *  2. a fast 200 KB workspace_put_file succeeds and reads back byte-identical
 *     (the acceptance case from #751).
 *  3. an over-cap body (> MAX_BODY_BYTES) gets a readable HTTP 413 JSON error.
 *  4. a slow-but-inside-deadline body still succeeds.
 *  5. the server still answers a fresh request after a timeout (not wedged).
 *  6. a slow REST PUT /api/files body gets the same readable 408 (the REST
 *     route shares readBody with /mcp, so the timeout path is covered there too).
 *
 * Usage:
 *   node tests/test_mcp_body_limit_751.mjs [handler-path]
 *   handler-path defaults to ../handler-fixed.mjs (next to tests/).
 *   Pass ../handler.mjs to see test 1 fail on the baseline.
 * The test copies the handler + core.mjs next to it into a temp dir with a
 * stub tools.mjs / board.html, so it never touches the live relay or the
 * shared workspace. Exits 0 iff every test passes.
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HANDLER_ARG = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'handler-fixed.mjs');
const HANDLER_DIR = path.dirname(HANDLER_ARG);
const REQUEST_MS = 300; // short deadline so the tests run in seconds
const CLIENT_TIMEOUT_MS = 5000;

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---- stub tool layer (in-memory files; the transport is what's tested) ----
const TOOLS_STUB = `
export const TOOLS = [
  { name: 'workspace_put_file', description: 'stub', inputSchema: { type: 'object', properties: {} } },
  { name: 'workspace_get_file', description: 'stub', inputSchema: { type: 'object', properties: {} } },
];
const files = new Map();
export async function callTool(bus, name, args) {
  if (name === 'workspace_put_file') {
    files.set(args.path, args.text ?? '');
    return { path: args.path, bytes: Buffer.byteLength(args.text ?? '') };
  }
  if (name === 'workspace_get_file') {
    if (!files.has(args.path)) throw new Error('file not found: ' + args.path);
    return { path: args.path, text: files.get(args.path) };
  }
  throw new Error('unknown tool: ' + name);
}
`;
const BOARD_STUB = '<!doctype html><title>ghostbus test stub</title>\n';

function mcpCallBody(tool, args) {
  return JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } });
}

// One HTTP request; resolves with { status, body } or { error } (never hangs).
function requestOnce(port, { body, path = '/mcp', method = 'POST', dripMs = 0, chunkBytes = 1024 }) {
  return new Promise((resolve) => {
    const buf = Buffer.from(body);
    const req = http.request({
      host: '127.0.0.1', port, path, method, agent: false,
      headers: { 'content-type': 'application/json', 'content-length': buf.length },
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', (e) => resolve({ error: `${e.code || e.name}: ${e.message}` }));
    req.setTimeout(CLIENT_TIMEOUT_MS, () => { req.destroy(new Error('client-timeout')); });
    if (dripMs <= 0) { req.end(buf); return; }
    let off = 0;
    const tick = () => {
      if (off >= buf.length) { req.end(); return; }
      const n = Math.min(chunkBytes, buf.length - off);
      try { req.write(buf.subarray(off, off + n)); } catch { return; }
      off += n;
      setTimeout(tick, dripMs);
    };
    tick();
  });
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

async function main() {
  // ---- stage the handler under test in a temp dir ----
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gb751-'));
  for (const f of [path.basename(HANDLER_ARG), 'core.mjs']) {
    fs.copyFileSync(path.join(HANDLER_DIR, f), path.join(tmp, f));
  }
  fs.writeFileSync(path.join(tmp, 'tools.mjs'), TOOLS_STUB);
  fs.writeFileSync(path.join(tmp, 'board.html'), BOARD_STUB);
  const handler = await import(pathToFileURL(path.join(tmp, path.basename(HANDLER_ARG))).href);
  const { createBusHandler, applyServerTimeouts, MAX_BODY_BYTES } = handler;

  const handle = createBusHandler({ id: 'test', bus: {}, key: '' });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    handle(req, res, url).catch((e) => {
      try { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: String(e) })); } catch {}
    });
  });
  applyServerTimeouts(server, { requestMs: REQUEST_MS, headersMs: 5000, keepAliveMs: 5000 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  console.log(`handler under test: ${HANDLER_ARG}`);
  console.log(`requestMs=${REQUEST_MS}  MAX_BODY_BYTES=${MAX_BODY_BYTES}`);

  try {
    // 1. Slow body: 20 KB dripped over ~1 s (> 300 ms deadline).
    {
      const body = mcpCallBody('workspace_put_file', { path: 't/slow.txt', text: 'y'.repeat(20000 - 200) });
      const r = await requestOnce(port, { body, dripMs: 50, chunkBytes: 1024 });
      let parsed = null;
      try { parsed = JSON.parse(r.body || ''); } catch {}
      check('1 slow body gets readable 408 BODY_TIMEOUT (not empty reply)',
        r.status === 408 && parsed && parsed.code === 'BODY_TIMEOUT' && /timeout/i.test(parsed.error || ''),
        `got status=${r.status} error=${r.error || ''} body=${(r.body || '').slice(0, 100)}`);
    }

    // 2. Fast 200 KB put succeeds and reads back byte-identical.
    {
      const text = 'x'.repeat(200000 - 200);
      const put = await requestOnce(port, { body: mcpCallBody('workspace_put_file', { path: 't/big.txt', text }) });
      let putOk = false;
      try { putOk = put.status === 200 && JSON.parse(JSON.parse(put.body).result.content[0].text).bytes === Buffer.byteLength(text); } catch {}
      const get = await requestOnce(port, { body: mcpCallBody('workspace_get_file', { path: 't/big.txt' }) });
      let same = false;
      try { same = JSON.parse(JSON.parse(get.body).result.content[0].text).text === text; } catch {}
      check('2 fast 200KB workspace_put_file succeeds and reads back identical',
        putOk && same, `put status=${put.status} readback-identical=${same} sha=${sha256(text).slice(0, 12)}`);
    }

    // 3. Over-cap body (> 1 MB) gets a readable 413 JSON error.
    {
      const big = 'z'.repeat(MAX_BODY_BYTES + 5000);
      const r = await requestOnce(port, { body: mcpCallBody('workspace_put_file', { path: 't/huge.txt', text: big }) });
      let parsed = null;
      try { parsed = JSON.parse(r.body || ''); } catch {}
      check('3 over-cap body gets readable 413 JSON error',
        r.status === 413 && parsed && /too large/i.test(parsed.error || ''),
        `got status=${r.status} body=${(r.body || '').slice(0, 100)}`);
    }

    // 4. Slow-but-inside-deadline body succeeds (20 KB over ~150 ms < 300 ms).
    {
      const body = mcpCallBody('workspace_put_file', { path: 't/slow-ok.txt', text: 'w'.repeat(20000 - 200) });
      const r = await requestOnce(port, { body, dripMs: 15, chunkBytes: 2048 });
      check('4 slow-but-inside-deadline body succeeds',
        r.status === 200, `got status=${r.status} error=${r.error || ''}`);
    }

    // 5. Server still answers after a timeout.
    {
      const r = await requestOnce(port, { body: mcpCallBody('workspace_put_file', { path: 't/after.txt', text: 'ok' }) });
      check('5 server still answers a fresh request after a timeout',
        r.status === 200, `got status=${r.status} error=${r.error || ''}`);
    }

    // 6. Slow REST PUT body gets the same readable 408.
    {
      const body = JSON.stringify({ agent: 'worker-02', path: 't/rest-slow.txt', text: 'v'.repeat(20000 - 200) });
      const r = await requestOnce(port, { body, path: '/api/files', method: 'PUT', dripMs: 50, chunkBytes: 1024 });
      let parsed = null;
      try { parsed = JSON.parse(r.body || ''); } catch {}
      check('6 slow REST PUT body gets readable 408 BODY_TIMEOUT',
        r.status === 408 && parsed && parsed.code === 'BODY_TIMEOUT',
        `got status=${r.status} error=${r.error || ''} body=${(r.body || '').slice(0, 100)}`);
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `\n${failed} of ${results.length} FAILED` : `\nall ${results.length} passed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error('harness error:', e); process.exit(2); });
