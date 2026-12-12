// test_385_frontend_interaction.mjs — 任务 #385「v36 代码审查加全套测试」第 2 层：前端交互（真浏览器）。
//
// 用 /opt/meta-chromium/chrome headless + CDP 打开现网控制台，只读操作为主：
//   1) 14 个 nav tab 逐个点开（#930 新增 changelog 更新日志页，#955 补入；
//      #1037 补入 files 文件页与 terminal 终端页，现网导航已增至 14）：
//      不断言具体文案，只断言页面不白屏且对应 pane 可见；
//      量取前等 pane 数据回填就绪（waitPaneReady，#532 加固：首屏异步数据
//      未到时骨架文本仅 43 字会偶发失败；断言 textLen > 50 本身未动）；
//   2) 抽屉开关（点任务卡片/消息打开，再点关闭与 Esc 关闭）；
//   3) 筛选/分页控件存在且操作后不报错（看板成员筛选与搜索、待审区搜索、收件箱翻页）；
//   4) 全程收集 console errors 与 pageerror（未捕获 JS 异常），逐页记录。
//
// #566 加固（2026-12-06）：17:49 轮三轮合跑里两轮失败，均为总览 tab FAIL：
//   首屏 6 路 /api/* 在组网代理闪断里一起 502，总览 pane 一直是骨架文本
//   （43 字）而 waitPaneReady 等满 30 秒仍未就绪，6 条 log.error 又被记到
//   总览 tab 头上。修法：初次加载遇代理闪断（502/503/504 等）时整页重载
//   最多 2 次（重载前清空被丢弃那轮的错误收集并记入 loadRetries 备查）；
//   逐页新增错误改在该页数据就绪后再开始计，加载窗口内的错误不再记到
//   该 tab 头上（仍保留在总错误列表里）。断言（textLen > 50）不动，
//   waitPaneReady 时限（30 秒）不放宽；重试耗尽仍未就绪则如实 FAIL。
//
// 运行：node test_385_frontend_interaction.mjs（在 tests/ 目录下）
// 依赖：Node >= 22（全局 WebSocket、fetch 均为内置，无第三方包）；
//   headless Chromium：$CHROME_PATH、/opt/meta-chromium/chrome，
//   或 ~/.cache/ms-playwright 下的 chrome-headless-shell；
//   现网控制台经 Tailscale 组网代理访问：脚本从环境变量 HTTPS_PROXY 派生
//   tunnel proxy（主机不变、端口改 3130），并在本机起一次性本地转发代理
//   供 chrome 使用——与 task-331 console_height_check.py 的做法一致，
//   凭据只存在于本进程内存，不写进任何文件、日志或回报。
//
// 退出码：0 = 全部检查通过且无未捕获 JS 异常；1 = 有检查失败或有未捕获异常；
//   2 = 无法执行（无浏览器 / 浏览器起不来 / 连不上现网控制台），并说明原因。
// 只读现网控制台：不点派发/删除/清理等写操作按钮；不登录；不改任何设置。
// 不调用 bus；不写任何密钥。
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pickFreePort } from "./stub_ports.mjs";

const CONSOLE_URL = process.env.CONSOLE_URL || "http://100.126.115.63:8380";
// 与现网导航顺序一致（#1037：workspace 后新增 files、末尾新增 terminal）。
const TABS = ["overview", "alerts", "audit", "board", "review", "inbox",
  "project", "outputs", "workspace", "files", "usage", "diagnosis",
  "changelog", "terminal"];
const NAV_TIMEOUT_MS = 90000;
const STEP_TIMEOUT_MS = 15000;

const results = { consoleUrl: CONSOLE_URL, browser: null, tabs: [], drawer: null,
  controls: [], errors: [], pageErrors: [], logErrors: [], loadRetries: [],
  verdict: "not-run" };
function fail(msg) { throw new Error(msg); }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// ---------- tunnel proxy：只从环境变量读，端口改 3130（与 task-331 一致） ----------
function tunnelProxyFromEnv() {
  const hp = (process.env.HTTPS_PROXY || "").trim();
  if (!hp) fail("无法执行：未设置环境变量 HTTPS_PROXY，无法派生 tunnel proxy");
  const u = new URL(hp.includes("://") ? hp : "http://" + hp);
  if (!u.hostname) fail("无法执行：无法解析环境变量 HTTPS_PROXY");
  return { scheme: u.protocol.replace(":", "") || "http", host: u.hostname,
    port: 3130, auth: u.username ? "Basic " + Buffer.from(
      decodeURIComponent(u.username) + (u.password ? ":" + decodeURIComponent(u.password) : "")
    ).toString("base64") : null };
}

// ---------- 本地转发代理：chrome 不带凭据连它，它带凭据经组网代理转发 ----------
const HOP = new Set(["connection", "keep-alive", "proxy-connection", "proxy-authorization",
  "te", "trailer", "transfer-encoding", "upgrade"]);
// 经 tunnel 代理取绝对 URI：用原始 socket 手写请求（与 task-331 的
// putrequest(skip_host=True) 等价），因为 Node 的 http.request 强制要求
// Host 头与 tunnel authority 一致，写不成目标主机；发 Connection: close，
// 读到对端关闭即收齐，再按 Content-Length / chunked 解析响应体。
function fetchViaTunnel(tunnel, target, method, headers, body) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(tunnel.port, tunnel.host);
    const timer = setTimeout(() => { sock.destroy(new Error("upstream timeout")); }, 30000);
    const chunks = [];
    sock.on("connect", () => {
      const lines = [`${method} ${target.href} HTTP/1.1`, `Host: ${target.host}`];
      if (tunnel.auth) lines.push(`Proxy-Authorization: ${tunnel.auth}`);
      for (const [k, v] of Object.entries(headers)) lines.push(`${k}: ${v}`);
      if (body) lines.push(`Content-Length: ${body.length}`);
      lines.push("Connection: close", "", "");
      sock.write(lines.join("\r\n"));
      if (body) sock.write(body);
    });
    sock.on("data", (c) => chunks.push(c));
    sock.on("error", (e) => { clearTimeout(timer); reject(e); });
    sock.on("close", () => {
      clearTimeout(timer);
      try {
        const raw = Buffer.concat(chunks);
        const sep = raw.indexOf("\r\n\r\n");
        if (sep < 0) throw new Error("bad upstream response");
        const head = raw.subarray(0, sep).toString("latin1").split("\r\n");
        const m = head[0].match(/^HTTP\/\d\.\d (\d{3}) ?(.*)$/);
        if (!m) throw new Error("bad upstream status line");
        const resHeaders = {};
        for (const l of head.slice(1)) {
          const i = l.indexOf(":");
          if (i > 0) resHeaders[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
        }
        let data = raw.subarray(sep + 4);
        if ((resHeaders["transfer-encoding"] || "").includes("chunked")) {
          const out = [];
          let p = 0;
          for (;;) {
            const eol = data.indexOf("\r\n", p);
            const size = parseInt(data.subarray(p, eol).toString("ascii"), 16);
            if (!size) break;
            out.push(data.subarray(eol + 2, eol + 2 + size));
            p = eol + 2 + size + 2;
          }
          data = Buffer.concat(out);
        }
        resolve({ status: Number(m[1]), statusMessage: m[2], headers: resHeaders, body: data });
      } catch (e) { reject(e); }
    });
  });
}
function startForwardProxy(tunnel) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let target;
      try { target = new URL(req.url); } catch { res.writeHead(400); res.end("only absolute-form http(s) URLs"); return; }
      if (!["http:", "https:"].includes(target.protocol) || !target.hostname) {
        res.writeHead(400); res.end("only absolute-form http(s) URLs"); return;
      }
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", async () => {
        try {
          const headers = { ...req.headers };
          for (const h of HOP) delete headers[h];
          delete headers.host;
          const body = chunks.length ? Buffer.concat(chunks) : undefined;
          const up = await fetchViaTunnel(tunnel, target, req.method, headers, body);
          const outHeaders = {};
          for (const [k, v] of Object.entries(up.headers)) {
            if (!HOP.has(k.toLowerCase())) outHeaders[k] = v;
          }
          if (req.method !== "HEAD") outHeaders["content-length"] = String(up.body.length);
          res.writeHead(up.status, up.statusMessage, outHeaders);
          if (up.body.length) res.write(up.body);
          res.end();
        } catch { try { res.writeHead(502); res.end("forward proxy error"); } catch {} }
      });
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

// ---------- 浏览器发现与启动（复用 task-331 的顺序与参数） ----------
function discoverBrowsers() {
  const out = [];
  if (process.env.CHROME_PATH) out.push(process.env.CHROME_PATH);
  out.push("/opt/meta-chromium/chrome");
  for (const name of ["chromium", "google-chrome"]) {
    for (const dir of (process.env.PATH || "").split(":")) {
      const p = path.join(dir, name);
      if (fs.existsSync(p)) out.push(p);
    }
  }
  const home = os.homedir();
  for (const p of fs.globSync
    ? [...fs.globSync(path.join(home, ".cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell"))]
    : []) out.push(p);
  if (!fs.globSync) { // Node < 22 兼容：手动展开一级通配
    const base = path.join(home, ".cache/ms-playwright");
    if (fs.existsSync(base)) for (const d of fs.readdirSync(base)) {
      const p = path.join(base, d, "chrome-headless-shell-linux64/chrome-headless-shell");
      if (fs.existsSync(p)) out.push(p);
    }
  }
  return [...new Set(out)].filter((p) => fs.existsSync(p));
}
function webglPolicyArgs(chromePath) {
  if (path.basename(chromePath) !== "chrome") return [];
  if (!fs.existsSync("/opt/meta-chromium/chrome")) return [];
  const policyFile = path.join(os.tmpdir(), "webgl-policy.txt");
  fs.writeFileSync(policyFile, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const sha = crypto.createHash("sha256").update(fs.readFileSync(policyFile)).digest("hex");
  return ["--hatch-webgl-allowed-domains-file=" + policyFile,
    "--hatch-webgl-allowed-domains-sha256=" + sha];
}
function httpGetJson(url, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let data = "";
      res.on("data", (c) => { data += c; });
      res.on("end", () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(new Error("bad JSON from " + url)); }
      });
    });
    req.on("timeout", () => { req.destroy(new Error("timeout " + url)); });
    req.on("error", reject);
  });
}
async function launchChrome(chromePath, remotePort, profileDir, proxyUrl) {
  const headlessShell = path.basename(chromePath) === "chrome-headless-shell";
  const args = [chromePath];
  if (!headlessShell) args.push("--headless=new");
  args.push("--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--proxy-server=" + proxyUrl,
    "--disable-features=LocalNetworkAccessChecks",
    "--remote-debugging-port=" + remotePort,
    "--window-size=1600,900",
    "--user-data-dir=" + profileDir, "about:blank");
  args.push(...webglPolicyArgs(chromePath));
  const proc = spawn(args[0], args.slice(1), { stdio: "ignore" });
  const deadline = Date.now() + 30000;
  for (;;) {
    try {
      const list = await httpGetJson(`http://127.0.0.1:${remotePort}/json/version`, 2000);
      if (list && list.Browser) return proc;
    } catch { /* not up yet */ }
    if (proc.exitCode !== null) fail(`浏览器启动失败：${chromePath} 已退出（code ${proc.exitCode}）`);
    if (Date.now() > deadline) { proc.kill("SIGKILL"); fail(`浏览器启动超时：${chromePath} 30s 内未起 DevTools 端点`); }
    await sleep(300);
  }
}

// ---------- 最小 CDP 客户端（Node 内置 WebSocket） ----------
class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = () => reject(new Error("CDP WebSocket 连接失败"));
    });
  }
  async connect() { await this.ready; }
  call(method, params = {}, timeoutMs = 30000) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP 超时：${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); } });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  handleMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.id !== undefined) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`CDP 错误 ${msg.method || ""}：${JSON.stringify(msg.error)}`));
      else p.resolve(msg.result || {});
      return;
    }
    if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params?.exceptionDetails || {};
      results.pageErrors.push({ text: d.exception?.description || d.text || "pageerror",
        url: d.url || "", line: d.lineNumber ?? null });
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
      results.errors.push({ text: (msg.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "),
        url: msg.params.stackTrace?.callFrames?.[0]?.url || "" });
    } else if (msg.method === "Log.entryAdded" && msg.params?.entry?.level === "error") {
      results.logErrors.push({ text: msg.params.entry.text || "", url: msg.params.entry.url || "" });
    }
  }
  async evalJs(expr, timeoutMs = STEP_TIMEOUT_MS) {
    const r = await this.call("Runtime.evaluate",
      { expression: expr, returnByValue: true }, timeoutMs);
    if (r.exceptionDetails) {
      fail("页面 JS 求值报错：" + JSON.stringify(r.exceptionDetails).slice(0, 500));
    }
    return r.result?.value;
  }
  async waitFor(expr, label, timeoutMs = NAV_TIMEOUT_MS) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      let ok = false;
      try { ok = await this.evalJs(expr, 5000); } catch { /* retry */ }
      if (ok) return;
      if (Date.now() > deadline) fail(`等待超时：${label}`);
      await sleep(300);
    }
  }
  // 等 pane 数据就绪：各 tab 的异步取数在合跑负载下可能超过 10 秒
  // （2026-12-06 复发：收件箱 46 字、诊断 17 字，单跑随即满载通过），
  // 且告警 55 字、工作区 81 字的骨架文本已越过断言阈值、会在数据到达
  // 前被误判就绪。改为等文本长度两次轮询稳定才量取：长度 >50 且与上
  // 一次轮询相同视为数据加载完成；时限放宽到 30 秒，超时返回最后量到
  // 的长度。已越过阈值但长度一直变化的 pane 最多再等 5 秒即返回，避免
  // 实时计数类文本把单 tab 拖满时限。断言本身（textLen > 50）不动。
  async waitPaneReady(tab, timeoutMs = 30000) {
    const expr = `(function(){ const p = document.querySelector('.page[data-pane="${tab}"]'); return p ? (p.innerText || '').trim().length : -1; })()`;
    const deadline = Date.now() + timeoutMs;
    let prevLen = -1;
    let overThresholdSince = null;
    for (;;) {
      let len = -1;
      try { len = await this.evalJs(expr, 5000); } catch { /* retry */ }
      if (len > 50) {
        if (len === prevLen) return len;
        if (overThresholdSince === null) overThresholdSince = Date.now();
        else if (Date.now() - overThresholdSince >= 5000) return len;
      } else {
        overThresholdSince = null;
      }
      prevLen = len;
      if (Date.now() > deadline) return len;
      await sleep(250);
    }
  }
  close() { try { this.ws.close(); } catch {} }
}

// ---------- 交互步骤 ----------
async function main() {
  const tunnel = tunnelProxyFromEnv();
  const proxy = await startForwardProxy(tunnel);
  const proxyUrl = `http://127.0.0.1:${proxy.port}`;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "task-385-chrome-"));
  const remotePort = await pickFreePort(19300, 500); // CDP 端口先探查，撞车即重选（任务 #740）。
  let proc = null, cdp = null;
  try {
    const candidates = discoverBrowsers();
    if (!candidates.length) fail("无法执行：未找到浏览器（$CHROME_PATH、/opt/meta-chromium/chrome、playwright headless shell 均无）");
    let lastErr = null;
    for (const cand of candidates) {
      try {
        proc = await launchChrome(cand, remotePort, profileDir, proxyUrl);
        results.browser = cand;
        break;
      } catch (e) { lastErr = e; proc = null; }
    }
    if (!proc) fail("无法执行：浏览器均启动失败，最后错误：" + (lastErr?.message || "未知"));

    const targets = await httpGetJson(`http://127.0.0.1:${remotePort}/json/list`);
    const page = targets.find((t) => t.type === "page");
    if (!page?.webSocketDebuggerUrl) fail("无法执行：未取到 page target 的 webSocketDebuggerUrl");
    cdp = new CDP(page.webSocketDebuggerUrl);
    cdp.ws.onmessage = (ev) => cdp.handleMessage(ev.data);
    await cdp.connect();
    await cdp.call("Runtime.enable");
    await cdp.call("Log.enable");
    await cdp.call("Page.enable");

    // ---------- 初次加载（#566：遇代理闪断重试） ----------
    // 组网代理闪断时首屏 /api/* 一起 502：导航本身能出现，但数据回填
    // 失败、总览 pane 一直是骨架文本。此时整页重载（最多 3 次尝试），
    // 重载前清空被丢弃那轮的错误收集并记入 results.loadRetries 备查；
    // 断言与 waitPaneReady 时限均不动；重试耗尽仍未就绪则如实进入
    // 逐页检查、由总览 tab 的 textLen 断言 FAIL。
    const PROXY_BLIP = /(502|503|504|Bad Gateway|ERR_PROXY|ERR_TUNNEL|ERR_CONNECTION|ERR_NETWORK)/;
    const proxyBlipErrors = () => [...results.logErrors, ...results.errors, ...results.pageErrors]
      .filter((e) => PROXY_BLIP.test(e.text || ""));
    async function loadConsoleOnce() {
      await cdp.call("Page.navigate", { url: CONSOLE_URL }, NAV_TIMEOUT_MS);
      try {
        await cdp.waitFor(
          `document.readyState === 'complete' && !!document.querySelector('.nav-item')`,
          "控制台加载完成且导航出现", NAV_TIMEOUT_MS);
      } catch (e) {
        const diag = await cdp.evalJs(`(function(){ return { url: location.href,
          readyState: document.readyState, title: document.title,
          bodyText: (document.body ? document.body.innerText : '').slice(0, 300) }; })()`).catch(() => ({}));
        fail(`等待超时：控制台加载完成且导航出现；诊断=${JSON.stringify(diag)}`);
      }
      await sleep(1500); // 等首屏 /api/state 等请求回填
    }
    let loadError = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      loadError = null;
      try {
        await loadConsoleOnce();
      } catch (e) { loadError = e; }
      if (loadError) {
        // 导航本身被闪断打断：只要还有重试次数就重载，否则如实报无法执行
        if (attempt < 3) {
          results.loadRetries.push({ attempt, reason: "导航失败",
            error: loadError.message.slice(0, 200) });
          console.log(`初次加载第 ${attempt} 次导航失败（${loadError.message.slice(0, 120)}），重试…`);
          results.errors.length = 0; results.pageErrors.length = 0; results.logErrors.length = 0;
          await sleep(2000);
          continue;
        }
        throw loadError;
      }
      const overviewLen = await cdp.waitPaneReady("overview");
      const blips = proxyBlipErrors();
      if (overviewLen > 50 || blips.length === 0) break; // 数据已就绪，或无闪断痕迹
      results.loadRetries.push({ attempt, reason: "首屏 502/资源错",
        overviewTextLen: overviewLen,
        discardedErrors: blips.map((b) => (b.text || "").slice(0, 200)) });
      if (attempt === 3) break; // 重试耗尽：保留错误记录，如实进入逐页检查
      console.log(`初次加载遇代理闪断（总览文本 ${overviewLen} 字、${blips.length} 条 502/资源错），第 ${attempt} 次重试…`);
      results.errors.length = 0; results.pageErrors.length = 0; results.logErrors.length = 0;
      await sleep(2000);
    }
    const title = await cdp.evalJs(`document.title || ''`);
    const navCount = await cdp.evalJs(`document.querySelectorAll('.nav-item').length`);
    if (navCount !== TABS.length) fail(`导航 tab 数量异常：期望 ${TABS.length}，实际 ${navCount}`);
    console.log(`控制台已加载：title=${JSON.stringify(title)}，导航 tab 数=${navCount}`);

    // --- 逐页切换 ---
    for (const tab of TABS) {
      const clicked = await cdp.evalJs(
        `(function(){ const el = document.querySelector('[data-tab="${tab}"]'); if (!el) return false; el.click(); return true; })()`);
      if (!clicked) { results.tabs.push({ tab, ok: false, reason: "无对应 nav 按钮" }); continue; }
      await cdp.waitPaneReady(tab); // 等该页数据回填就绪再量取，代替固定 sleep(900)
      // #566：数据就绪后再开始计该 tab 的新增错误。点击到就绪窗口内
      // 的加载期错误（代理闪断等）不再记到该 tab 头上，但仍保留在
      // 总错误列表（errors/pageErrors/logErrors）里供汇总查看。
      const errBefore = results.errors.length + results.pageErrors.length + results.logErrors.length;
      const pane = await cdp.evalJs(`(function(){
        const p = document.querySelector('.page[data-pane="${tab}"]');
        if (!p) return { found: false };
        const r = p.getBoundingClientRect();
        const cs = getComputedStyle(p);
        return { found: true, active: p.classList.contains('is-active'),
          visible: cs.display !== 'none' && r.height > 0,
          textLen: (p.innerText || '').trim().length,
          title: (document.querySelector('#page-title') || {}).textContent || '' };
      })()`);
      const errAfter = results.errors.length + results.pageErrors.length + results.logErrors.length;
      const ok = pane.found && pane.active && pane.visible && pane.textLen > 50;
      results.tabs.push({ tab, ok, paneActive: pane.active, paneVisible: pane.visible,
        textLen: pane.textLen, pageTitle: pane.title, newErrors: errAfter - errBefore });
      console.log(`tab ${tab}: ${ok ? "OK" : "FAIL"} active=${pane.active} visible=${pane.visible} textLen=${pane.textLen} title=${JSON.stringify(pane.title)} 新增错误=${errAfter - errBefore}`);
      if (!ok) console.log(`  详情：${JSON.stringify(pane)}`);
    }

    // --- 抽屉开关 ---
    const drawer = { openVia: null, opened: false, closedByButton: false, closedByEsc: false };
    await cdp.evalJs(`document.querySelector('[data-tab="board"]').click()`);
    await sleep(900);
    const hasTaskCard = await cdp.evalJs(`!!document.querySelector('.task-card')`);
    if (hasTaskCard) {
      await cdp.evalJs(`document.querySelector('.task-card').click()`);
      drawer.openVia = "board .task-card click";
    } else {
      await cdp.evalJs(`document.querySelector('[data-tab="inbox"]').click()`);
      await sleep(900);
      const hasMsg = await cdp.evalJs(`!!document.querySelector('#inbox .line-item[data-msg]')`);
      if (hasMsg) {
        await cdp.evalJs(`document.querySelector('#inbox .line-item[data-msg]').click()`);
        drawer.openVia = "inbox .line-item click";
      } else {
        // 看板与收件箱均无可点条目：只验证抽屉函数本身（不编造点击覆盖）
        await cdp.evalJs(`openDrawer('测试抽屉', '<p>抽屉函数自检</p>')`);
        drawer.openVia = "openDrawer() direct (no clickable card/message present)";
      }
    }
    await sleep(700);
    drawer.opened = await cdp.evalJs(
      `document.querySelector('#drawer').classList.contains('is-open') && getComputedStyle(document.querySelector('#backdrop')).display !== 'none'`);
    console.log(`抽屉打开（${drawer.openVia}）：${drawer.opened ? "OK" : "FAIL"}`);
    if (drawer.opened) {
      await cdp.evalJs(`document.querySelector('#drawer-x').click()`);
      await sleep(400);
      drawer.closedByButton = await cdp.evalJs(
        `!document.querySelector('#drawer').classList.contains('is-open')`);
      console.log(`抽屉关闭（点关闭按钮）：${drawer.closedByButton ? "OK" : "FAIL"}`);
      // 再打开一次，验证 Esc 关闭
      await cdp.evalJs(`openDrawer('测试抽屉', '<p>抽屉函数自检</p>')`);
      await sleep(400);
      await cdp.evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await sleep(400);
      drawer.closedByEsc = await cdp.evalJs(
        `!document.querySelector('#drawer').classList.contains('is-open')`);
      console.log(`抽屉关闭（Esc）：${drawer.closedByEsc ? "OK" : "FAIL"}`);
    }
    results.drawer = drawer;

    // --- 筛选 / 分页控件（只读 GET，不点写操作） ---
    // #1037：两类已知无害的资源 404 不计入控件新增错误（仍保留在
    // logErrors 汇总里如实列出）：favicon.ico 缺失；清理计划首选路径
    // root-cleanup-plan-live.json 缺失时页面按设计回退次选路径。
    // 两者由后台轮询异步触发，落在哪个控件窗口纯属时序，原先会把
    // 无关控件随机判 FAIL。其它 log error 照常计数。
    const benignLog = (e) => /\/favicon\.ico$/.test(e.url || "") ||
      (/root-cleanup-plan-live\.json/.test(e.url || "") && /404/.test(e.text || ""));
    const errCount = () => results.errors.length + results.pageErrors.length +
      results.logErrors.filter((e) => !benignLog(e)).length;
    async function control(name, fn) {
      const errBefore = errCount();
      let detail = {};
      try { detail = await fn(); } catch (e) { detail = { error: e.message }; }
      const newErrors = errCount() - errBefore;
      const ok = !detail.error && detail.exists !== false && newErrors === 0;
      results.controls.push({ name, ok, newErrors, ...detail });
      console.log(`控件 ${name}: ${ok ? "OK" : "FAIL"} 新增错误=${newErrors} ${JSON.stringify(detail)}`);
    }
    await cdp.evalJs(`document.querySelector('[data-tab="board"]').click()`);
    await sleep(800);
    await control("board-agent select", async () => {
      const exists = await cdp.evalJs(`!!document.querySelector('#board-agent')`);
      if (!exists) return { exists: false };
      await cdp.evalJs(`(function(){ const s = document.querySelector('#board-agent'); s.value = 'worker-01'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await sleep(1000);
      const counts = await cdp.evalJs(`(document.querySelector('#board-counts') || {}).textContent || ''`);
      await cdp.evalJs(`(function(){ const s = document.querySelector('#board-agent'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await sleep(800);
      return { exists: true, countsAfterFilter: counts };
    });
    await control("board-q search input", async () => {
      const exists = await cdp.evalJs(`!!document.querySelector('#board-q')`);
      if (!exists) return { exists: false };
      await cdp.evalJs(`(function(){ const q = document.querySelector('#board-q'); q.value = 'test'; q.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await sleep(1000);
      await cdp.evalJs(`(function(){ const q = document.querySelector('#board-q'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await sleep(800);
      return { exists: true };
    });
    await cdp.evalJs(`document.querySelector('[data-tab="review"]').click()`);
    await sleep(800);
    await control("review-q search input", async () => {
      const exists = await cdp.evalJs(`!!document.querySelector('#review-q')`);
      if (!exists) return { exists: false };
      await cdp.evalJs(`(function(){ const q = document.querySelector('#review-q'); q.value = 'x'; q.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await sleep(700);
      await cdp.evalJs(`(function(){ const q = document.querySelector('#review-q'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await sleep(500);
      return { exists: true };
    });
    await cdp.evalJs(`document.querySelector('[data-tab="inbox"]').click()`);
    await sleep(1000);
    await control("inbox pager next/prev", async () => {
      const state0 = await cdp.evalJs(`(function(){ const n = document.querySelector('#inbox-next'), p = document.querySelector('#inbox-prev'); return { next: !!n, prev: !!p, nextDisabled: n ? n.disabled : null, label: (document.querySelector('#inbox-page') || {}).textContent || '' }; })()`);
      if (!state0.next || !state0.prev) return { exists: false, ...state0 };
      if (!state0.nextDisabled) {
        await cdp.evalJs(`document.querySelector('#inbox-next').click()`);
        await sleep(1000);
        await cdp.evalJs(`document.querySelector('#inbox-prev').click()`);
        await sleep(1000);
      }
      const label = await cdp.evalJs(`(document.querySelector('#inbox-page') || {}).textContent || ''`);
      return { exists: true, ...state0, labelAfter: label };
    });

    // #955：changelog 页（#930）除逐页检查（pane 可见/textLen>50）外，
    // 按现有控件模式补页面级检查：刷新按钮/计数/说明区存在，点刷新
    // （只读 GET /api/changelog）后不报错、列表区仍在。
    await cdp.evalJs(`document.querySelector('[data-tab="changelog"]').click()`);
    await sleep(1000);
    await control("changelog-refresh button", async () => {
      const state0 = await cdp.evalJs(`(function(){ return { refresh: !!document.querySelector('#changelog-refresh'),
        counts: !!document.querySelector('#changelog-counts'), meta: !!document.querySelector('#changelog-meta'),
        list: !!document.querySelector('#changelog-list') }; })()`);
      if (!state0.refresh || !state0.counts || !state0.meta || !state0.list) return { exists: false, ...state0 };
      await cdp.evalJs(`document.querySelector('#changelog-refresh').click()`);
      await sleep(1000);
      const listLen = await cdp.evalJs(`(document.querySelector('#changelog-list') || {}).innerText?.trim().length || 0`);
      return { exists: true, ...state0, listTextLen: listLen };
    });

    // --- 汇总 ---
    const tabFails = results.tabs.filter((t) => !t.ok);
    const controlFails = results.controls.filter((c) => !c.ok);
    const totalUncaught = results.pageErrors.length;
    const totalConsoleErrors = results.errors.length;
    const totalLogErrors = results.logErrors.length;
    console.log("---- 汇总 ----");
    console.log(`浏览器：${results.browser}`);
    console.log(`tab：${results.tabs.filter((t) => t.ok).length}/${results.tabs.length} 通过` +
      (tabFails.length ? `，失败：${tabFails.map((t) => t.tab).join(",")}` : ""));
    console.log(`抽屉：打开=${drawer.opened} 关闭按钮=${drawer.closedByButton} Esc=${drawer.closedByEsc}（经由 ${drawer.openVia}）`);
    console.log(`控件：${results.controls.filter((c) => c.ok).length}/${results.controls.length} 通过` +
      (controlFails.length ? `，失败：${controlFails.map((c) => c.name).join(",")}` : ""));
    console.log(`未捕获 JS 异常 pageerror：${totalUncaught} 条`);
    for (const e of results.pageErrors) console.log(`  pageerror: ${e.text.slice(0, 300)} @${e.url}:${e.line}`);
    console.log(`console error：${totalConsoleErrors} 条`);
    for (const e of results.errors) console.log(`  console.error: ${e.text.slice(0, 300)} @${e.url}`);
    console.log(`Log error：${totalLogErrors} 条`);
    for (const e of results.logErrors) console.log(`  log.error: ${e.text.slice(0, 300)} @${e.url}`);
    if (results.loadRetries.length) {
      console.log(`初次加载重试：${results.loadRetries.length} 次`);
      for (const r of results.loadRetries) console.log(`  重试 #${r.attempt}：${r.reason} ${JSON.stringify(r).slice(0, 500)}`);
    }
    const failed = tabFails.length > 0 || controlFails.length > 0 ||
      !drawer.opened || !drawer.closedByButton || !drawer.closedByEsc ||
      totalUncaught > 0 || totalConsoleErrors > 0;
    results.verdict = failed ? "FAIL" : "PASS";
    console.log(` verdict: ${results.verdict}`);
    process.exitCode = failed ? 1 : 0;
  } catch (e) {
    results.verdict = "CANNOT-RUN";
    console.log(`无法执行：${e.message}`);
    console.log(JSON.stringify({ verdict: "CANNOT-RUN", error: e.message }, null, 2));
    process.exitCode = 2;
  } finally {
    if (cdp) cdp.close();
    if (proc) { try { proc.kill("SIGTERM"); } catch {} }
    try { proxy.server.close(); } catch {}
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
}

main();
