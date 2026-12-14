// #1351 重写 tests/test_auth_809.mjs（B 类，src_asserts 16）。
// 规格（#809/#1052/#1202）：写调用（非 GET/HEAD 的 /api/）
// 经 apiFetch 加 X-Console-Token 头；读接口不加头不弹框；
// 未输入令牌取消则合成 401 不发请求；401 清旧令牌弹框重输、
// 新令牌只重试一次，再 401 清新令牌不循环；业务 403 不清
// 令牌不弹框。原测试绑 console-v99 历史文件、apiFetch 调用
// 处数恰为 65 等源码计数（对 v191 失败）；本重写抽取鉴权块
// 用桩 fetch/localStorage/document 测行为规格，令牌为桩值。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html，tests/ 下直接可跑。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
const html = loadHtml();
const m = html.match(/\/\* __AUTH809_BEGIN__ \*\/([\s\S]*?)\/\* __AUTH809_END__ \*\//);
assert.ok(m, "鉴权块应存在");
// 去掉块内立即执行初始化（绑 DOM 事件），只取函数与状态
const block = m[1].replace(/\(function __initConsoleAuth\(\)\{[\s\S]*?\}\)\(\);/, "");
function makeApi({ stored = null, statuses = [200] } = {}) {
  const calls = [];
  const store = new Map(stored ? [["fleet-console-write-token", stored]] : []);
  const localStorage = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const els = {};
  const document = { getElementById: (id) => els[id] ||
    (els[id] = { style: {}, textContent: "", value: "",
      focus() {}, addEventListener() {} }) };
  let i = 0;
  const fetchStub = async (url, options = {}) => {
    const headers = options.headers instanceof Headers
      ? Object.fromEntries(options.headers.entries()) : (options.headers || {});
    calls.push({ url, method: options.method || "GET", headers });
    const status = statuses[Math.min(i++, statuses.length - 1)];
    return new Response("{}", { status,
      headers: { "Content-Type": "application/json" } });
  };
  const factory = new Function("fetch", "localStorage", "document", "alert",
    block + "\nreturn { apiFetch, isAuthed, __closeTokenPrompt };");
  const api = factory(fetchStub, localStorage, document, () => {});
  api.calls = calls; api.store = store;
  return api;
}
const write = { method: "POST", headers: { "Content-Type": "application/json" },
  body: "{}" };

test("读接口不加令牌头、不弹框；写接口加头", async () => {
  const api = makeApi({ stored: "stub-token-a" });
  assert.equal(api.isAuthed(), true);
  await api.apiFetch("/api/state");
  assert.equal(api.calls[0].headers["x-console-token"], undefined);
  const r = await api.apiFetch("/api/review", write);
  assert.equal(r.status, 200);
  assert.equal(api.calls[1].headers["x-console-token"], "stub-token-a");
  await api.apiFetch("/other", write);
  assert.equal(api.calls[2].headers["x-console-token"], undefined,
    "非 /api/ 不加头");
});

test("未输入令牌且取消：合成 401，不发请求", async () => {
  const api = makeApi({});
  const p = api.apiFetch("/api/review", write);
  await new Promise((r) => setTimeout(r, 10));
  api.__closeTokenPrompt(null);
  const r = await p;
  assert.equal(r.status, 401);
  assert.equal(api.calls.length, 0);
});

test("首次输入令牌后写成功并记住（localStorage）", async () => {
  const api = makeApi({});
  const p = api.apiFetch("/api/review", write);
  await new Promise((r) => setTimeout(r, 10));
  api.__closeTokenPrompt("stub-token-b");
  const r = await p;
  assert.equal(r.status, 200);
  assert.equal(api.calls[0].headers["x-console-token"], "stub-token-b");
  assert.equal(api.store.get("fleet-console-write-token"), "stub-token-b");
});

test("401 清旧令牌重输，只重试一次；再 401 清新令牌不循环", async () => {
  const api = makeApi({ stored: "stub-old", statuses: [401, 200] });
  const p = api.apiFetch("/api/review", write);
  await new Promise((r) => setTimeout(r, 10));
  api.__closeTokenPrompt("stub-new");
  const r = await p;
  assert.equal(r.status, 200);
  assert.equal(api.calls.length, 2);
  assert.equal(api.calls[1].headers["x-console-token"], "stub-new");

  const api2 = makeApi({ stored: "stub-old", statuses: [401, 401, 200] });
  const p2 = api2.apiFetch("/api/review", write);
  await new Promise((r) => setTimeout(r, 10));
  api2.__closeTokenPrompt("stub-wrong");
  const r2 = await p2;
  assert.equal(r2.status, 401);
  assert.equal(api2.calls.length, 2, "只重试一次");
  assert.equal(api2.isAuthed(), false, "错令牌清除");
  assert.equal(api2.store.has("fleet-console-write-token"), false);
});

test("业务 403 不清令牌不弹框；小写 method 也算写", async () => {
  const api = makeApi({ stored: "stub-token-a", statuses: [403] });
  const r = await api.apiFetch("/api/review",
    { method: "post", body: "{}" });
  assert.equal(r.status, 403);
  assert.equal(api.calls.length, 1);
  assert.equal(api.calls[0].headers["x-console-token"], "stub-token-a");
  assert.equal(api.isAuthed(), true);
});
