// tests/stub_ports.mjs — 桩测试共用端口分配（任务 #740，统一修法 b）。
//
// 背景：十余个 tests/*.mjs 桩测试文件共用 21000–32999 随机端口段
// （PORT/BUS_PORT/WS_PORT 各取 21000/22000/23000 + random*9999），
// 合跑 4 并发下两个文件随机到同一端口即 EADDRINUSE，整文件全灭
// （2026-12-09 19:49 轮 test_console_review_cancelled.mjs 的 WS_PORT
// 撞车，11 项全灭）。此前各文件自写随机端口逻辑，总管只在
// test_console_review_cancelled.mjs 内临时修了重试；本模块统一写法，
// 各文件只改端口分配相关处，不留两套写法。
//
// 修法（二选一之 b）：监听失败 EADDRINUSE 时重选全部端口再试，
// 最多 5 次；非 EADDRINUSE 错误直接抛。listen(0) 不适用：PORT 由
// 被测服务端子进程绑定，测试进程无法代占端口，只能先探查、再
// spawn（探查到 spawn 的窗口极小，合跑实测可接受）；桩服务
// （bus/ws）在本进程监听，EADDRINUSE 由 listen 直接捕获。
// （node:test，无外部依赖；只用 node:http 标准库。）
import http from "node:http";

export const PORT_BASE = 21000;
export const BUS_PORT_BASE = 22000;
export const WS_PORT_BASE = 23000;
export const PORT_SPAN = 9999;
export const PORT_RETRY_ATTEMPTS = 5;

// 随机取一组端口（与旧写法同一区段：PORT 21000–30998、
// BUS_PORT 22000–31998、WS_PORT 23000–32998）。
export function pickPorts() {
  const PORT = PORT_BASE + Math.floor(Math.random() * PORT_SPAN);
  const BUS_PORT = BUS_PORT_BASE + Math.floor(Math.random() * PORT_SPAN);
  const WS_PORT = WS_PORT_BASE + Math.floor(Math.random() * PORT_SPAN);
  return { PORT, BASE: `http://127.0.0.1:${PORT}`, BUS_PORT, WS_PORT };
}

// 单个随机端口（供文件内临时 spawn 的第二/第三服务端、CDP 端口等用）。
export function pickPort(base, span = PORT_SPAN) {
  return base + Math.floor(Math.random() * span);
}

// 探查端口是否空闲：短暂 listen，能绑上即空闲；EADDRINUSE 即占用。
export function probeFree(port) {
  return new Promise((resolve) => {
    const probe = http.createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => {
      probe.close(() => resolve(true));
    });
  });
}

// 探查循环取一个空闲端口（最多 attempts 次；全占用则抛错）。
export async function pickFreePort(base, span = PORT_SPAN, attempts = PORT_RETRY_ATTEMPTS) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const port = pickPort(base, span);
    if (await probeFree(port)) return port;
  }
  throw new Error(`EADDRINUSE: ${attempts} 次重选均撞上占用端口（基址 ${base}）`);
}

// 带 error 拒绝的 listen（旧写法无 error 处理，EADDRINUSE 会直接炸进程）。
export function listenAsync(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
}

// 关闭一台桩服务（未监听时直接返回，不抛 ERR_SERVER_NOT_RUNNING）。
export function closeServer(server) {
  if (!server.listening) return Promise.resolve();
  return new Promise((resolve) => server.close(() => resolve()));
}

// 统一重试：起一组桩服务（bus、ws…），任一 EADDRINUSE 即关闭已起的、
// 重选全部端口再试，最多 attempts 次；非 EADDRINUSE 错误直接抛。
// 调用方以 let 持有 PORT/BASE/BUS_PORT/WS_PORT：
//   await listenStubsWithRetry(
//     [bus, ws],
//     () => ({ PORT, BUS_PORT, WS_PORT }),
//     (p) => { PORT = p.PORT; BASE = p.BASE; BUS_PORT = p.BUS_PORT; WS_PORT = p.WS_PORT; });
// 桩服务按 [BUS_PORT, WS_PORT] 顺序取端口（只传 bus 时只用 BUS_PORT）。
// 每次尝试前先探查 PORT：PORT 由随后 spawn 的被测服务端绑定，
// 本进程无法代占，先探查可把撞车提前到重选循环里。
export async function listenStubsWithRetry(stubServers, getPorts, applyPorts, attempts = PORT_RETRY_ATTEMPTS) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const ports = getPorts();
    const wanted = [ports.BUS_PORT, ports.WS_PORT].slice(0, stubServers.length);
    try {
      if (!(await probeFree(ports.PORT))) {
        throw Object.assign(
          new Error(`listen EADDRINUSE: address already in use 127.0.0.1:${ports.PORT}`),
          { code: "EADDRINUSE" });
      }
      for (let i = 0; i < stubServers.length; i++) {
        await listenAsync(stubServers[i], wanted[i]);
      }
      return;
    } catch (e) {
      for (const s of stubServers) await closeServer(s);
      if (e?.code !== "EADDRINUSE" || attempt === attempts - 1) throw e;
      applyPorts(pickPorts());
    }
  }
}
