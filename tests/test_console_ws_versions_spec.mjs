// #1362 重写 tests/test_console_ws_versions.mjs（B 类，16）。
// 规格（#296）：文件旧版本列表——空显示“无旧版本”；有版本
// 列名字/大小/时间与取回按钮、已恢复标出；读取失败/格式错
// 进错误态；取回先危险确认，取消不发请求，确认后取原始
// 字节经上传口写回并刷新、标已恢复，取回失败如实提示。
// 原测试绑交付件 console-ws-versions.html 与 server 件
// （现行无此文件，ENOENT 失败）；本重写抽取 v191 同名函数
// 测判定/流程规格，服务端透传不在本件范围（明说未搬运）。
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
function extractFn(name) {
  const re = new RegExp("(async\\s+)?function\\s+" + name + "\\s*\\(");
  const m = html.match(re);
  assert.ok(m, "函数 " + name + " 应存在");
  const start = m.index;
  let i = html.indexOf("{", start), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === "{") depth++;
    else if (html[i] === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error("函数 " + name + " 抽取失败");
}
const escLine = html.match(/const esc = [^\n]+/);
assert.ok(escLine, "esc 应存在");

function makeEnv(opts = {}) {
  const calls = [], errors = [], drawer = { innerHTML: "", buttons: [] };
  drawer.querySelectorAll = (sel) => {
    const attr = sel.includes("data-restore") ? "data-restore" : null;
    drawer.buttons = [...drawer.innerHTML.matchAll(/data-restore="([^"]*)"/g)]
      .map(m => ({ dataset: { restore: m[1] }, onclick: null }));
    return drawer.buttons;
  };
  const env = { calls, errors, drawer, confirm: opts.confirm !== false,
    loadWsCount: 0, opened: [] };
  const apiFetch = async (url, init) => {
    calls.push({ url, init });
    return opts.fetch(url, init);
  };
  const src = escLine[0] + "\n"
    + "const fmtBytes = n => n + 'B';\n"
    + "const jst = iso => 'JST(' + iso + ')';\n"
    + "let wsNewFile = null;\n"
    + extractFn("arrayBufferToBase64") + "\n"
    + extractFn("showWsVersions") + "\n"
    + extractFn("restoreWsVersion") + "\n"
    + "return { showWsVersions, restoreWsVersion, getWsNewFile: () => wsNewFile };";
  const fns = new Function("apiFetch", "$", "openDrawer", "showErrorState",
    "dangerConfirm", "loadWs", src)(
    apiFetch, () => drawer,
    (t, b) => env.opened.push([t, b]),
    (box, o) => errors.push(o),
    () => env.confirm,
    async () => { env.loadWsCount++; });
  return { ...env, ...fns, getLoadWsCount: () => env.loadWsCount };
}
const jsonRes = (body, ok = true, status = 200) =>
  ({ ok, status, json: async () => body });

test("空列表显示无旧版本，路径经编码", async () => {
  const e = makeEnv({ fetch: async () => jsonRes([]) });
  await e.showWsVersions("a b/笔记.txt", "笔记.txt");
  assert.match(e.drawer.innerHTML, /无旧版本/);
  assert.equal(e.calls[0].url,
    "/api/ws/versions?path=" + encodeURIComponent("a b/笔记.txt"));
  assert.equal(e.errors.length, 0);
});

test("有版本列名字/大小/时间/取回按钮，已恢复标出，畸形字段不崩", async () => {
  const list = [
    { name: "notes.txt.20261201-100000", size: 5, mtime: "2026-12-01T10:00:00Z" },
    { name: "<b>x</b>", size: null, mtime: null }];
  const e = makeEnv({ fetch: async () => jsonRes(list) });
  await e.showWsVersions("notes.txt", "notes.txt", list[0].name);
  assert.match(e.drawer.innerHTML, /共 2 个旧版本/);
  assert.match(e.drawer.innerHTML, /已恢复/);
  assert.match(e.drawer.innerHTML, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(e.drawer.innerHTML, /<b>x<\/b>/);
  assert.equal(e.drawer.buttons.length, 2);
  assert.equal(typeof e.drawer.buttons[0].onclick, "function");
});

test("读取失败与格式错误进错误态（负面）", async () => {
  const e1 = makeEnv({ fetch: async () => jsonRes({ error: "bad path" }, false, 400) });
  await e1.showWsVersions("bad", "bad");
  assert.equal(e1.errors.length, 1);
  assert.match(e1.errors[0].title, /版本列表没加载出来/);
  assert.match(String(e1.errors[0].error.message), /bad path/);
  const e2 = makeEnv({ fetch: async () => jsonRes({ not: "array" }) });
  await e2.showWsVersions("x.txt", "x.txt");
  assert.equal(e2.errors.length, 1);
  assert.match(String(e2.errors[0].error.message), /格式错误/);
});

test("取回取消确认不发任何请求", async () => {
  const e = makeEnv({ confirm: false,
    fetch: async () => { throw new Error("不应被调用"); } });
  await e.restoreWsVersion("notes.txt", "notes.txt", "v1");
  assert.equal(e.calls.length, 0);
});

test("取回确认后取字节经上传写回、刷新并标已恢复", async () => {
  const e = makeEnv({ fetch: async (url) => {
    if (url.startsWith("/api/ws/version?"))
      return { ok: true, status: 200,
        arrayBuffer: async () => new TextEncoder().encode("hello").buffer };
    if (url === "/api/ws/upload") return jsonRes({ ok: true });
    if (url.startsWith("/api/ws/versions?"))
      return jsonRes([{ name: "v1", size: 5, mtime: "2026-12-01T10:00:00Z" }]);
    throw new Error("unexpected " + url);
  }});
  await e.restoreWsVersion("notes.txt", "notes.txt", "v1");
  const up = e.calls.find(c => c.url === "/api/ws/upload");
  assert.ok(up, "应调上传口写回");
  const body = JSON.parse(up.init.body);
  assert.equal(body.name, "notes.txt");
  assert.equal(Buffer.from(body.data, "base64").toString(), "hello");
  assert.equal(e.getLoadWsCount(), 1);
  assert.equal(e.getWsNewFile(), "notes.txt");
  assert.match(e.drawer.innerHTML, /已恢复/);
});

test("取回失败如实提示且不写回（负面边界）", async () => {
  const e = makeEnv({ fetch: async () =>
    ({ ok: false, status: 404, json: async () => ({}) }) });
  await e.restoreWsVersion("notes.txt", "notes.txt", "gone");
  assert.match(e.drawer.innerHTML, /取回失败/);
  assert.equal(e.calls.filter(c => c.url === "/api/ws/upload").length, 0);
  assert.equal(e.getLoadWsCount(), 0);
});
