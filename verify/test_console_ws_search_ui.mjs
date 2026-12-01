// test_console_ws_search_ui.mjs — 工作区搜索界面解包回归（总管集成修）。
// 缺陷：服务端 GET /api/ws/search 返回 {q, count, results} 对象（任务 #315），
// 界面 runWsSearch（任务 #316）只接受裸数组，搜什么都报“搜索结果格式错误”。
// 修法：界面解包 d.results，裸数组也接受。本测试从 console-v21.html 抽出搜索
// 相关函数（wsSearchRel/renderWsSearch/runWsSearch/clearWsSearch），用桩
// DOM 与桩 fetch 跑真实逻辑断言。
// 运行：node --test verify/test_console_ws_search_ui.mjs
// （console-v21.html 在上一级目录；不联网，不动现网文件）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = path.join(HERE, "..", "console-v21.html");

function extractFn(src, sig) {
  const i = src.indexOf(sig);
  assert.ok(i >= 0, "missing " + sig);
  let j = src.indexOf("{", i);
  assert.ok(j >= 0, "no body " + sig);
  let depth = 0;
  for (let k = j; k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") { depth--; if (depth === 0) return src.slice(i, k + 1); }
  }
  throw new Error("unbalanced braces " + sig);
}

function loadSearchFns(fetchStub) {
  const html = fs.readFileSync(HTML, "utf8");
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m, "no inline script");
  const src = m[1];
  const fns = [
    extractFn(src, "function wsSearchRel"),
    extractFn(src, "function renderWsSearch"),
    extractFn(src, "async function runWsSearch"),
    extractFn(src, "function clearWsSearch"),
  ].join("\n");
  const box = { style: {}, innerHTML: "", querySelectorAll: () => [] };
  const msg = { textContent: "" };
  const input = { value: "smoke" };
  const els = { "ws-search-results": box, "ws-search-msg": msg, "ws-search-q": input };
  const $ = (id) => els[id];
  const esc = (s) => String(s);
  const jst = (v) => String(v);
  const previewInto = () => {};
  let curDir = "";
  const loadWs = () => {};
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchStub;
  const setup = "let wsSearchResults = null;\n" + fns +
    "\n;globalThis.__wsTest = { runWsSearch, renderWsSearch, clearWsSearch, getResults: () => wsSearchResults, box, msg, input };";
  eval(setup); // 直接 eval：读得到外层桩变量（$、esc、fetch 桩）
  const handle = globalThis.__wsTest;
  delete globalThis.__wsTest;
  // fetch 桩由调用方在 await 跑完后经 restore() 还原（runWsSearch 是异步的，
  // 不能在 eval 一返回就还原，否则它取到的就是真 fetch）。
  handle.restore = () => { globalThis.fetch = realFetch; };
  return handle;
}

const OBJ = { q: "smoke", count: 2, results: [
  { path: "demo/smoke-20261202a.txt", name: "smoke-20261202a.txt", size: 36, mtime: "2026-12-02T00:00:00Z", match: "name" },
  { path: "demo/other.txt", name: "other.txt", size: 10, mtime: "2026-12-02T00:00:00Z", match: "content" },
] };

test("服务端对象 {q,count,results} 被解包，结果区显示两条", async () => {
  const t = loadSearchFns(async () => ({ ok: true, json: async () => OBJ }));
  try { await t.runWsSearch(); } finally { t.restore(); }
  assert.deepEqual(t.getResults(), OBJ.results);
  assert.match(t.box.innerHTML, /demo\/smoke-20261202a\.txt/);
  assert.match(t.box.innerHTML, /demo\/other\.txt/);
  assert.equal(t.msg.textContent, "共 2 个结果");
});

test("裸数组仍接受", async () => {
  const t = loadSearchFns(async () => ({ ok: true, json: async () => OBJ.results }));
  try { await t.runWsSearch(); } finally { t.restore(); }
  assert.deepEqual(t.getResults(), OBJ.results);
});

test("对象里 results 为空数组显示空态，不报错", async () => {
  const t = loadSearchFns(async () => ({ ok: true, json: async () => ({ q: "zzz", count: 0, results: [] }) }));
  try { await t.runWsSearch(); } finally { t.restore(); }
  assert.deepEqual(t.getResults(), []);
  assert.match(t.box.innerHTML, /未找到匹配的文件/);
});

test("既非数组又无 results 的响应报格式错误", async () => {
  const t = loadSearchFns(async () => ({ ok: true, json: async () => ({ q: "smoke" }) }));
  try { await t.runWsSearch(); } finally { t.restore(); }
  assert.equal(t.getResults(), null);
  assert.match(t.box.innerHTML, /搜索结果格式错误/);
});
