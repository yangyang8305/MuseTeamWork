// 关掉崩溃的旧标签，新开一个 muse.ai 标签并探针读正文。
// 用法: node --experimental-websocket cdp-newtab.mjs <port>
const port = process.argv[2] || '9223';
const ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const ws = new WebSocket(ver.webSocketDebuggerUrl);
let seq = 0; const waiters = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } };
const send = (method, params = {}, sessionId) => Promise.race([
  new Promise(res => { const id = ++seq; waiters.set(id, res); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); }),
  new Promise(res => setTimeout(() => res({ timeout: true }), 10000)),
]);
await Promise.race([new Promise(r => ws.onopen = r), new Promise(r => setTimeout(r, 8000))]);
const targets = await send('Target.getTargets');
const infos = (targets.result && targets.result.targetInfos) || [];
for (const t of infos.filter(t => t.type === 'page')) {
  await send('Target.closeTarget', { targetId: t.targetId });
}
await new Promise(r => setTimeout(r, 1000));
const created = await send('Target.createTarget', { url: 'https://muse.ai' });
const tid = created.result && created.result.targetId;
console.log('NEW_TARGET', tid || JSON.stringify(created).slice(0, 150));
await new Promise(r => setTimeout(r, 12000));
const att = await send('Target.attachToTarget', { targetId: tid, flatten: true });
const sid = att.result && att.result.sessionId;
if (!sid) { console.log('ATTACH_FAIL', JSON.stringify(att).slice(0, 200)); process.exit(0); }
const expr = `JSON.stringify({t: document.title, u: location.href, txt: (document.body ? document.body.innerText.slice(0,400) : ''), btns: Array.from(document.querySelectorAll('button, a')).map(e => (e.innerText||'').trim()).filter(x => x && x.length < 40).slice(0,15)})`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }, sid);
if (r.timeout) console.log('EVAL_TIMEOUT');
else if (r.result && r.result.result && r.result.result.value) console.log(r.result.result.value);
else console.log('EVAL_ODD', JSON.stringify(r).slice(0, 300));
ws.close();
process.exit(0);
