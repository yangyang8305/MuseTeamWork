// test_stub_ports_retry_740.mjs — 桩测试共用端口分配重试（任务 #740）。
//
// 覆盖 tests/stub_ports.mjs（统一修法 b：EADDRINUSE 重选重试）：
// 1 占用 BUS_PORT 后 listenStubsWithRetry 重选成功（确定性复现碰撞后重试成功）；
// 2 占用 WS_PORT 后第二台监听失败也重选成功（已起的 bus 被关闭重起）；
// 3 占用 PORT 后探查失败即重选成功；
// 4 端口全空闲时一次即成、不重选；
// 5 非 EADDRINUSE 错误直接抛、不重试；
// 6 pickFreePort 取到空闲端口、占满时抛错；
// 7 probeFree / listenAsync / pickPorts 口径。
// 运行：node --test tests/test_stub_ports_retry_740.mjs
// （node:test，无外部依赖；不 spawn 被测服务端、不碰现网。）
import test, { after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
  pickPorts, pickPort, probeFree, pickFreePort,
  listenAsync, closeServer, listenStubsWithRetry,
} from "./stub_ports.mjs";

const servers = [];
function track(s) { servers.push(s); return s; }
after(async () => {
  for (const s of servers) await closeServer(s);
});

// 占住一个端口的 holder（确定性制造 EADDRINUSE）。
async function occupy(port) {
  const holder = track(http.createServer((req, res) => { res.end("{}"); }));
  await listenAsync(holder, port);
  return holder;
}

test("占用 BUS_PORT：listenStubsWithRetry 重选端口后两台桩都起好", async () => {
  let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
  const takenBus = BUS_PORT;
  const holder = await occupy(takenBus);
  const bus = track(http.createServer((req, res) => { res.end("{}"); }));
  const ws = track(http.createServer((req, res) => { res.end("{}"); }));
  let repicks = 0;
  try {
    await listenStubsWithRetry([bus, ws],
      () => ({ PORT, BUS_PORT, WS_PORT }),
      (p) => { repicks++; PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  } finally {
    await closeServer(holder);
  }
  assert.ok(repicks >= 1, "至少重选一次");
  assert.ok(bus.listening && ws.listening, "两台桩都应监听中");
  assert.notEqual(BUS_PORT, takenBus, "重选后 BUS_PORT 不应再是被占端口");
  assert.equal(BASE, `http://127.0.0.1:${PORT}`, "BASE 随 PORT 同步重选");
});

test("占用 WS_PORT：第二台监听失败，已起的 bus 也关闭重起", async () => {
  let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
  const takenWs = WS_PORT;
  const holder = await occupy(takenWs);
  const bus = track(http.createServer((req, res) => { res.end("{}"); }));
  const ws = track(http.createServer((req, res) => { res.end("{}"); }));
  let repicks = 0;
  try {
    await listenStubsWithRetry([bus, ws],
      () => ({ PORT, BUS_PORT, WS_PORT }),
      (p) => { repicks++; PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  } finally {
    await closeServer(holder);
  }
  assert.ok(repicks >= 1, "至少重选一次");
  assert.ok(bus.listening && ws.listening, "两台桩都应监听中");
  assert.notEqual(WS_PORT, takenWs, "重选后 WS_PORT 不应再是被占端口");
});

test("占用 PORT：探查失败即重选，spawn 前撞车也被提前处理", async () => {
  let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
  const takenPort = PORT;
  const holder = await occupy(takenPort);
  const bus = track(http.createServer((req, res) => { res.end("{}"); }));
  let repicks = 0;
  try {
    await listenStubsWithRetry([bus],
      () => ({ PORT, BUS_PORT }),
      (p) => { repicks++; PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; });
  } finally {
    await closeServer(holder);
  }
  assert.ok(repicks >= 1, "至少重选一次");
  assert.ok(bus.listening, "桩应监听中");
  assert.notEqual(PORT, takenPort, "重选后 PORT 不应再是被占端口");
});

test("端口全空闲：一次即成，不重选", async () => {
  let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
  const bus = track(http.createServer((req, res) => { res.end("{}"); }));
  const ws = track(http.createServer((req, res) => { res.end("{}"); }));
  let repicks = 0;
  await listenStubsWithRetry([bus, ws],
    () => ({ PORT, BUS_PORT, WS_PORT }),
    (p) => { repicks++; PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
  assert.equal(repicks, 0, "空闲时不应重选");
  assert.ok(bus.listening && ws.listening);
});

test("非 EADDRINUSE 错误直接抛、不重试", async () => {
  // 非法端口 -1：listen 报 ERR_SOCKET_BAD_PORT，不是 EADDRINUSE。
  let { PORT, BASE, BUS_PORT, WS_PORT } = pickPorts();
  BUS_PORT = -1;
  const bus = track(http.createServer((req, res) => { res.end("{}"); }));
  let repicks = 0;
  await assert.rejects(
    listenStubsWithRetry([bus],
      () => ({ PORT, BUS_PORT }),
      (p) => { repicks++; PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; }),
    (e) => e?.code !== "EADDRINUSE");
  assert.equal(repicks, 0, "非 EADDRINUSE 不应重选");
  assert.equal(bus.listening, false, "失败后桩不应处于监听态");
});

test("pickFreePort：取到空闲端口；占满区段时抛错", async () => {
  const free = await pickFreePort(21000);
  assert.ok(free >= 21000 && free <= 30998, `端口应在区段内：${free}`);
  assert.equal(await probeFree(free), true, "取到的端口应空闲");
  // span=1 且该端口被占：5 次重选全撞，应抛错。
  const holder = await occupy(free);
  try {
    await assert.rejects(pickFreePort(free, 1), /EADDRINUSE/);
  } finally {
    await closeServer(holder);
  }
});

test("probeFree / listenAsync / pickPorts 口径", async () => {
  const p = pickPorts();
  assert.ok(p.PORT >= 21000 && p.PORT <= 30998, "PORT 区段 21000–30998");
  assert.ok(p.BUS_PORT >= 22000 && p.BUS_PORT <= 31998, "BUS_PORT 区段 22000–31998");
  assert.ok(p.WS_PORT >= 23000 && p.WS_PORT <= 32998, "WS_PORT 区段 23000–32998");
  assert.equal(p.BASE, `http://127.0.0.1:${p.PORT}`);
  assert.ok(pickPort(23100, 900) >= 23100 && pickPort(23100, 900) < 24000);

  const port = await pickFreePort(21000);
  assert.equal(await probeFree(port), true, "空闲端口探查为 true");
  const holder = await occupy(port);
  assert.equal(await probeFree(port), false, "被占端口探查为 false");
  await assert.rejects(listenAsync(track(http.createServer()), port),
    (e) => e?.code === "EADDRINUSE");
  await closeServer(holder);
  assert.equal(await probeFree(port), true, "释放后探查又为 true");

  // 未监听的 server 关闭不抛错。
  await closeServer(http.createServer());
});
