// CDP helper for the member-browser pilot: type a message into the member's
// Muse chat through its own browser (A7A localhost CDP 9223), or send it.
// Usage: node --experimental-websocket cdp_type.mjs type|send|read
const mode = process.argv[2] || 'read';
const MSG = '试点测试：这是总管 chovy 通过你的浏览器发进你对话的消息。看到后请在这个对话里回复一行：试点收到 1201。再通过中转 bus_send 给 chovy 发一条确认，内容同样是：试点收到 1201。';

const list = await (await fetch('http://127.0.0.1:9223/json/list')).json();
const page = list.find(t => t.type === 'page' && (t.url || '').includes('muse.ai'));
if (!page) { console.log('NO_PAGE'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let seq = 0; const pending = new Map();
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
await new Promise(r => { ws.onopen = r; });
function call(method, params = {}) {
  return new Promise(res => {
    const i = ++seq; pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
}
async function evaluate(expression) {
  const r = await call('Runtime.evaluate', { expression, returnByValue: true });
  if (r.result?.exceptionDetails) return 'EXC: ' + (r.result.exceptionDetails.text || '');
  return r.result?.result?.value;
}
const FIND_INPUT = `[...document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]')].filter(e => e.offsetParent !== null)`;

if (mode === 'read') {
  const inputs = await evaluate(`(() => { const els = ${FIND_INPUT}; return els.map(e => ({tag: e.tagName, ph: e.getAttribute('placeholder') || '', cls: String(e.className || '').slice(0, 50)})); })()`);
  console.log('INPUTS', JSON.stringify(inputs));
  const tail = await evaluate(`(() => document.body.innerText.slice(-600))()`);
  console.log('BODY_TAIL', JSON.stringify(tail));
} else if (mode === 'type') {
  const focus = await evaluate(`(() => { const els = ${FIND_INPUT}; if (!els.length) return 'NONE'; const el = els[els.length - 1]; el.focus(); return 'FOCUSED ' + el.tagName; })()`);
  console.log('FOCUS', JSON.stringify(focus));
  await call('Input.insertText', { text: MSG });
  const back = await evaluate(`(() => { const els = ${FIND_INPUT}; if (!els.length) return 'NONE'; const el = els[els.length - 1]; return (el.value !== undefined ? el.value : (el.innerText || '')).slice(0, 300); })()`);
  console.log('READBACK', JSON.stringify(back));
} else if (mode === 'send') {
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await new Promise(r => setTimeout(r, 2500));
  const state = await evaluate(`(() => { const els = ${FIND_INPUT}; const el = els[els.length - 1]; const val = el ? (el.value !== undefined ? el.value : (el.innerText || '')) : 'NOINPUT'; return { inputNow: String(val).slice(0, 80), sent: document.body.innerText.includes('试点收到 1201') || document.body.innerText.includes('试点测试'), tail: document.body.innerText.slice(-400) }; })()`);
  console.log('AFTER_SEND', JSON.stringify(state));
}
ws.close();
process.exit(0);
