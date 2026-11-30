// CDP 只读探针（浏览器级连接 + attachToTarget 平面会话，和能用的 cdp.mjs 同一条路）。
// 读 muse.ai 页面的标题、地址、正文前 400 字和按钮文字。全程带超时。
// 用法: node --experimental-websocket cdp-eval.mjs <port>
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
const page = infos.filter(t => t.type === 'page' && /muse\.ai/.test(t.url)).pop() || infos.filter(t => t.type === 'page').pop();
if (!page) { console.log('NO_PAGE_TARGET', JSON.stringify(infos).slice(0, 200)); process.exit(0); }
const att = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
const sid = att.result && att.result.sessionId;
if (!sid) { console.log('ATTACH_FAIL', JSON.stringify(att).slice(0, 200)); process.exit(0); }
const expr = `JSON.stringify({t: document.title, u: location.href, txt: (document.body ? document.body.innerText.slice(0,400) : ''), btns: Array.from(document.querySelectorAll('button, a')).map(e => (e.innerText||'').trim()).filter(x => x && x.length < 40).slice(0,15)})`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }, sid);
if (r.timeout) console.log('EVAL_TIMEOUT');
else if (r.result && r.result.result && r.result.result.value) console.log(r.result.result.value);
else console.log('EVAL_ODD', JSON.stringify(r).slice(0, 300));
ws.close();
process.exit(0);
