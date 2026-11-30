// 在当前 muse.ai 标签上点击指定坐标（默认点崩溃页的 Reload 按钮），等页面加载后读正文摘要。
// 用法: node --experimental-websocket cdp-click.mjs <port> <x> <y>
const port = process.argv[2] || '9223';
const x = Number(process.argv[3] || 917), y = Number(process.argv[4] || 480);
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
if (!page) { console.log('NO_PAGE_TARGET'); process.exit(0); }
const att = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
const sid = att.result && att.result.sessionId;
if (!sid) { console.log('ATTACH_FAIL'); process.exit(0); }
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }, sid);
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }, sid);
console.log('CLICKED', x, y);
await new Promise(r => setTimeout(r, 14000));
const expr = `JSON.stringify({t: document.title, u: location.href, txt: (document.body ? document.body.innerText.slice(0,300) : '')})`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }, sid);
if (r.timeout) console.log('EVAL_TIMEOUT');
else if (r.result && r.result.result && r.result.result.value) console.log(r.result.result.value);
else console.log('EVAL_ODD', JSON.stringify(r).slice(0, 300));
ws.close();
process.exit(0);
