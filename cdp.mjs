// Minimal CDP driver: node --experimental-websocket cdp.mjs <port> <url> <shotpath>
const [port, url, shot] = process.argv.slice(2);
const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
const page = list.find(t => t.type === "page");
if (!page) { console.log("NO_PAGE"); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await new Promise(r => ws.onopen = r);
await send("Page.enable");
await send("Page.navigate", { url });
await new Promise(r => setTimeout(r, 6000));
const title = await send("Runtime.evaluate", { expression: "document.title + ' | ' + location.href", returnByValue: true });
console.log("PAGE:", JSON.stringify(title.result && title.result.result && title.result.result.value));
const s = await send("Page.captureScreenshot", { format: "png" });
const fs = await import("node:fs");
fs.writeFileSync(shot, Buffer.from(s.result.data, "base64"));
console.log("SHOT_SAVED", shot);
ws.close(); process.exit(0);
