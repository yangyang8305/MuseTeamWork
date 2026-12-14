// 任务 #711 路由冒烟：起真服务端（GHOSTBUS_MCP_URL 指本地桩中转），
// 对四条频道路由做端到端 HTTP 调用。只用桩数据，不碰真实中转。
// 用法：node tests/test_console_channels_routes.mjs
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "channels-smoke-711-"));
fs.copyFileSync(path.join(DIR, "..", "server-v82.mjs"),
  path.join(WORK, "server-under-test.mjs"));
fs.writeFileSync(path.join(WORK, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback() { return { ok: true, results: [] }; }\n" +
  "export function writeUsageFile() {}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");
fs.writeFileSync(path.join(WORK, "relay-key.txt"), "smoke-key");
fs.writeFileSync(path.join(WORK, "console-agent-token.txt"), "smoke-token");

let sendSeq = 900;
const seen = [];
const stub = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    const d = JSON.parse(body || "{}");
    const tool = d?.params?.name;
    const args = d?.params?.arguments || {};
    seen.push({ tool, args });
    let out;
    if (tool === "bus_heartbeat") out = {};
    else if (tool === "bus_channels") out = { channels: [
      { channel: "general", messages: 829 }, { channel: "algorithms", messages: 3 } ] };
    else if (tool === "bus_thread") {
      if (args.id === 999) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
          result: { content: [{ type: "text", text: "Error: message not found: 999" }], isError: true } }));
      }
      out = { messages: [
        { id: 10, from: "chovy", to: null, channel: "algorithms", body: "新算法讨论",
          threadId: null, urgency: "normal", createdAt: "2026-12-09T02:00:00.000Z", readBy: [] },
        { id: 11, from: "worker-01", to: null, channel: "algorithms", body: "我先看一眼",
          threadId: 10, urgency: "normal", createdAt: "2026-12-09T02:00:05.000Z", readBy: [] },
      ] };
    } else if (tool === "bus_send") out = { id: sendSeq++ };
    else out = {};
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: 1,
      result: { content: [{ type: "text", text: JSON.stringify(out) }] } }));
  });
});
await new Promise((r) => stub.listen(0, "127.0.0.1", r));
const stubPort = stub.address().port;

const srv = spawn(process.execPath, [path.join(WORK, "server-under-test.mjs")], {
  env: { ...process.env,
    FLEET_CONSOLE_PORT: "8399",
    GHOSTBUS_MCP_URL: `http://127.0.0.1:${stubPort}/mcp`,
    RELAY_KEY_FILE: path.join(WORK, "relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(WORK, "console-agent-token.txt"),
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let srvOut = "";
srv.stdout.on("data", (c) => { srvOut += c; });
srv.stderr.on("data", (c) => { srvOut += c; });
await new Promise((r) => setTimeout(r, 1200));

async function call(method, p, body) {
  const res = await fetch(`http://127.0.0.1:8399${p}`, {
    method, headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const results = [];
function check(name, cond, extra) {
  results.push({ name, ok: !!cond, extra });
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra !== undefined ? " " + JSON.stringify(extra) : ""}`);
}
try {
  const c1 = await call("GET", "/api/channels");
  check("GET /api/channels 200 且形状正确", c1.status === 200
    && JSON.stringify(c1.json) === JSON.stringify({ channels: [
      { name: "general", count: 829 }, { name: "algorithms", count: 3 } ] }), c1.json);
  const c2 = await call("GET", "/api/channel?name=algorithms&thread=10");
  check("GET /api/channel 读整串", c2.status === 200 && c2.json.messages.length === 2
    && c2.json.messages[0].id === 10 && c2.json.messages[1].id === 11
    && c2.json.messages[0].at === "2026-12-09T02:00:00.000Z", c2.json);
  const c3 = await call("GET", "/api/channel?name=algorithms&thread=999");
  check("GET /api/channel 串不存在回 404", c3.status === 404, c3.json);
  const c4 = await call("GET", "/api/channel?name=general&thread=10");
  check("GET /api/channel 根消息不在该频道回 404", c4.status === 404, c4.json);
  const c5 = await call("POST", "/api/channel/send",
    { name: "algorithms", title: "新算法讨论", body: "请大家看一眼", invite: ["worker-01"] });
  check("POST /api/channel/send 回 {ok, threadId}", c5.status === 200
    && c5.json.ok === true && typeof c5.json.threadId === "number"
    && c5.json.invited === 1 && c5.json.inviteFailed.length === 0, c5.json);
  const c6 = await call("POST", "/api/channel/send", { name: "", body: "x" });
  check("POST /api/channel/send 非法入参回 400", c6.status === 400, c6.json);
  const c7 = await call("POST", "/api/channel/algorithms/thread/10/reply", { body: "收到" });
  check("POST reply 200 且回 {ok}", c7.status === 200 && c7.json.ok === true, c7.json);
  const c8 = await call("POST", "/api/channel/algorithms/thread/999/reply", { body: "收到" });
  check("POST reply 串不存在回 404", c8.status === 404, c8.json);
  const replyCall = seen.find((s) => s.tool === "bus_send" && s.args.threadId === 10);
  check("reply 经 bus_send 带 threadId 且发言为 console",
    !!replyCall && replyCall.args.agent === "console" && replyCall.args.body === "收到", replyCall?.args);
} finally {
  srv.kill("SIGTERM");
  stub.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`smoke: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
