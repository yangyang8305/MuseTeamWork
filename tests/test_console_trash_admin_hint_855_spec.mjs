// #1305 重写 tests/test_console_trash_admin_hint_855.mjs（B 类，src_asserts 23）。
// 规格（#855）：回收站「彻底清除」是提示型入口——彻底清除需总管侧
// 工具带管理令牌执行，浏览器不保存管理令牌，故点击只明确提示、
// 绝不发出无令牌清除请求、不触碰本地存储；恢复与列表刷新照常
// 工作（恢复须确认、路径编码、失败有提示）。原测试逐字断言文案/
// 源码字面量并钉死 localStorage 出现次数基线 2（现网写令牌等功能
// 演进后必红，与本规格无关）。本重写以桩 DOM/接口实跑
// purgeWsTrash/renderWsTrash/restoreWsTrash/loadWsTrash，期望手算
// 构造（新路径/新条目），只保留一条安全规格负面：页面不得出现
// 管理令牌头名/环境变量名（更无令牌值）。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html"),
    path.join(HERE, "..", "console-v191.html"),
    path.join(HERE, "console-v191.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
function makeApi() {
  const html = loadHtml();
  const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
  assert.ok(escLine, "esc 应存在");
  const stub = { apiCalls: [], alerts: [], confirms: [], storage: [],
    confirmOk: true, apiResult: { ok: true, status: 200, json: async () => [] },
    loadedWs: 0, errors: [] };
  const els = {};
  const mkEl = () => ({ innerHTML: "", textContent: "",
    classList: { add() {}, remove() {} },
    querySelectorAll: () => stub.buttons || [] });
  const code = [escLine,
    "let wsTrash = null;",
    "const $ = (id) => els[id] || (els[id] = mkEl());",
    "const jst = (t) => 'JST(' + t + ')';",
    "const fmtBytes = (n) => n + 'B';",
    "const wsTrashStatus = () => ({ over: false, label: '3 天后清理' });",
    "const apiFetch = async (url, opt) => { stub.apiCalls.push([url, opt]); return stub.apiResult; };",
    "const fetch = async (...a) => { stub.apiCalls.push(['FETCH', a]); throw new Error('不应直连 fetch'); };",
    "const alert = (t) => stub.alerts.push(String(t));",
    "const dangerConfirm = (o) => { stub.confirms.push(o); return stub.confirmOk; };",
    "const dangerConfirmText = (o) => [o.action, o.title, o.consequence, o.irreversible].join('|');",
    "const loadWs = async () => { stub.loadedWs++; };",
    "const showErrorState = (id, o) => stub.errors.push([id, o.title]);",
    "const localStorage = { getItem: (k) => { stub.storage.push(['get', k]); return null; },",
    "  setItem: (k) => stub.storage.push(['set', k]),",
    "  removeItem: (k) => stub.storage.push(['remove', k]) };",
    extractFn(html, "renderWsTrash"),
    extractFn(html, "loadWsTrash"),
    extractFn(html, "restoreWsTrash"),
    extractFn(html, "purgeWsTrash"),
    "return { renderWsTrash, loadWsTrash, restoreWsTrash, purgeWsTrash,",
    "  setTrash(v) { wsTrash = v; }, getTrash() { return wsTrash; } };",
  ].join("\n");
  const api = new Function("stub", "els", "mkEl", code)(stub, els, mkEl);
  api.stub = stub; api.els = els; api.html = html;
  return api;
}

test("提示型清除：只提示不发请求、不碰存储，任意路径皆然", () => {
  const api = makeApi();
  for (const p of ["old/report.md", "", "a b&c=<script>.txt"]) {
    api.purgeWsTrash(p);
    const msg = api.els["ws-trash-msg"].textContent;
    assert.match(msg, /管理令牌/, "提示须说明需管理令牌");
    assert.match(msg, /浏览器不保存管理令牌/);
    assert.match(msg, /未发送清除请求/, "须明说未发送请求");
    const last = api.stub.alerts.at(-1);
    assert.ok(last.includes(p), "确认框须带目标路径");
    assert.match(last, /不可恢复/, "须说明彻底清除不可恢复");
  }
  assert.equal(api.stub.apiCalls.length, 0, "清除入口绝不发任何请求");
  assert.deepEqual(api.stub.storage, [], "清除入口不读不写本地存储");
  // 安全规格负面：页面不出现管理令牌头名/环境变量名
  assert.ok(!api.html.includes("x-fleet-admin-token"));
  assert.ok(!api.html.includes("FLEET_WS_ADMIN_TOKEN"));
});

test("列表渲染：恢复与清除同行、清除标明需令牌、路径转义、空/未载状态", () => {
  const api = makeApi();
  api.setTrash(null); api.renderWsTrash();
  assert.match(api.els["ws-trash-list"].innerHTML, /读取中/);
  api.setTrash([]); api.renderWsTrash();
  assert.match(api.els["ws-trash-list"].innerHTML, /空/);
  assert.equal(api.els["ws-trash-count"].textContent, "");
  api.setTrash([{ path: 'x/"><script>alert(1)</script>', deletedAt: "2026-12-10T00:00:00Z", size: 42, sha256: "abc" },
                { path: "plain.txt", deletedAt: null, size: null, sha256: null }]);
  api.renderWsTrash();
  const h = api.els["ws-trash-list"].innerHTML;
  assert.equal(api.els["ws-trash-count"].textContent, "共 2 条");
  assert.ok(!h.includes("<script>alert"), "路径必须转义");
  assert.ok(h.includes("&lt;script&gt;"));
  assert.equal((h.match(/data-trash-restore=/g) || []).length, 2);
  assert.equal((h.match(/data-trash-purge=/g) || []).length, 2);
  assert.match(h, /彻底清除（需管理令牌）/, "清除按钮须标明需管理令牌");
  assert.match(h, /title="[^"]*管理令牌[^"]*"/, "清除按钮须带令牌提示 title");
  // 同一行内恢复在清除之前（同一操作行，不新增行）
  const row = h.slice(h.indexOf("trash-row__actions"));
  assert.ok(row.indexOf("data-trash-restore") < row.indexOf("data-trash-purge"));
  assert.ok(h.includes("42B") && h.includes("大小未知"), "大小已知/未知两态");
});

test("恢复：取消确认不发请求；确认后编码路径 POST 并刷新；失败有提示", async () => {
  const api = makeApi();
  api.stub.confirmOk = false;
  await api.restoreWsTrash("dir/a b&c.txt");
  assert.equal(api.stub.apiCalls.length, 0, "取消确认不得发请求");
  api.stub.confirmOk = true;
  api.stub.apiResult = { ok: true, status: 200, json: async () => [] };
  await api.restoreWsTrash("dir/a b&c.txt");
  // 手算编码：空格 %20、& %26、/ %2F
  assert.deepEqual(api.stub.apiCalls[0],
    ["/api/ws/trash/restore?path=dir%2Fa%20b%26c.txt", { method: "POST" }]);
  assert.equal(api.stub.loadedWs, 1, "恢复成功刷新文件列表");
  assert.match(api.els["ws-trash-msg"].textContent, /已恢复/);
  api.stub.apiResult = { ok: false, status: 500, json: async () => ({ error: "boom-xyz" }) };
  await api.restoreWsTrash("plain.txt");
  assert.match(api.els["ws-trash-msg"].textContent, /恢复失败：boom-xyz/);
});

test("列表刷新：成功渲染条目；非数组/HTTP 失败进错误态不假绿", async () => {
  const api = makeApi();
  api.stub.apiResult = { ok: true, status: 200,
    json: async () => [{ path: "keep.md", deletedAt: null, size: 1, sha256: "s" }] };
  await api.loadWsTrash();
  assert.deepEqual(api.stub.apiCalls[0], ["/api/ws/trash", undefined]);
  assert.ok(api.els["ws-trash-list"].innerHTML.includes("keep.md"));
  api.stub.apiResult = { ok: true, status: 200, json: async () => ({ nope: 1 }) };
  await api.loadWsTrash();
  assert.equal(api.getTrash(), null, "格式错误不得当空列表");
  assert.equal(api.stub.errors.length, 1, "格式错误进错误态");
  api.stub.apiResult = { ok: false, status: 503, json: async () => ({ error: "down" }) };
  await api.loadWsTrash();
  assert.equal(api.stub.errors.length, 2, "HTTP 失败进错误态");
});
