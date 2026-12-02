// probe-shots.mjs — 终验截图探针（在 A7A 上跑，经成员浏览器 CDP 新标签页，测完只关新建标签）。
// 用法：node probe-shots.mjs <cdpPort> <width> <height> <outDir> <tab1,tab2,...>
// 每个 tab 一张 JPEG（quality 72），另打印每页 scrollWidth/innerWidth/scrollHeight。
import { writeFileSync, mkdirSync } from 'node:fs';
const [port, W, H, outDir, tabsArg] = process.argv.slice(2);
const tabs = tabsArg.split(',');
mkdirSync(outDir, { recursive: true });
const CDP = `http://127.0.0.1:${port}`;
const ver = await (await fetch(CDP + '/json/version')).json();
const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let idc = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
function send(method, params = {}, sessionId) { const id = ++idc; return new Promise(res => { pending.set(id, res); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); }); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (const tab of tabs) {
  const created = await send('Target.createTarget', { url: 'about:blank' });
  const targetId = created.result.targetId;
  const att = await send('Target.attachToTarget', { targetId, flatten: true });
  const sid = att.result.sessionId;
  await send('Page.enable', {}, sid);
  await send('Emulation.setDeviceMetricsOverride', { width: Number(W), height: Number(H), deviceScaleFactor: 1, mobile: false }, sid);
  await send('Page.navigate', { url: 'http://100.126.115.63:8380/' }, sid);
  await sleep(6000);
  async function ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }, sid); return r.result && r.result.result ? r.result.result.value : null; }
  if (tab !== 'overview') { await ev(`document.querySelector('[data-tab="${tab}"]').click()`); await sleep(3500); }
  const info = await ev(`JSON.stringify({sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight})`);
  console.log(tab, 'metrics', info);
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72 }, sid);
  const out = `${outDir}/${tab}_${W}x${H}.jpg`;
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out);
  await send('Target.closeTarget', { targetId });
  await sleep(500);
}
ws.close();
console.log('DONE');
