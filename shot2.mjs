import { writeFileSync } from 'fs';
const [W, H, tab, out] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4], process.argv[5]];
const CDP = 'http://127.0.0.1:9222';
const ver = await (await fetch(CDP + '/json/version')).json();
const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let idc = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
function send(method, params = {}, sessionId) { const id = ++idc; return new Promise(res => { pending.set(id, res); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); }); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const created = await send('Target.createTarget', { url: 'about:blank' });
const targetId = created.result.targetId;
const att = await send('Target.attachToTarget', { targetId, flatten: true });
const sid = att.result.sessionId;
await send('Page.enable', {}, sid);
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, sid);
await send('Page.navigate', { url: 'http://100.126.115.63:8380/' }, sid);
await sleep(5000);
async function ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }, sid); return r.result && r.result.result ? r.result.result.value : null; }
if (tab && tab !== 'overview') { await ev(`document.querySelector('[data-tab="${tab}"]').click()`); await sleep(3000); }
const info = await ev(`JSON.stringify({sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight})`);
console.log('metrics', info);
const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72 }, sid);
writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log('saved', out);
await send('Target.closeTarget', { targetId });
ws.close();
