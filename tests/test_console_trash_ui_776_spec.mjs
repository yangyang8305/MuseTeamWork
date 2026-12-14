// #1362 重写 tests/test_console_trash_ui_776.mjs（B 类，15）。
// 规格（#776/#855）：回收站保留 7 天——超期标“已超 7 天 ·
// 待清理”，未超标几天后清理，删除时间未知单独标；空态/
// 读取中/计数；条目路径转义、恢复与彻底清除按钮；读取
// 失败/格式错进错误态；恢复先危险确认、取消不发请求、
// 确认后 POST 恢复并刷新；彻底清除只提示需管理令牌、
// 浏览器不发清除请求。
// 原测试绑交付件 work/console-ui-776（html）与 CDP 高度/溢出
// （现行无此文件、CDP 超时失败）；本重写抽取 v191 同名
// 函数测判定/流程规格，整页高度/溢出未搬运（明说）。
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

const ttl = html.match(/const WS_TRASH_TTL_MS = ([^;]+);/);
assert.ok(ttl, "WS_TRASH_TTL_MS 应存在");
function makeEnv(opts = {}) {
  const calls = [], errors = [], alerts = [];
  const els = {};
  const el = (id) => els[id] ??= { innerHTML: "", textContent: "",
    classList: { add() {}, remove() {} },
    querySelectorAll(sel) {
      const key = sel.includes("restore") ? "trashRestore" : "trashPurge";
      const attr = sel.includes("restore") ? "data-trash-restore" : "data-trash-purge";
      const re = new RegExp(attr + '="([^"]*)"', "g");
      return [...this.innerHTML.matchAll(re)]
        .map(m => ({ dataset: { [key]: m[1] }, onclick: null }));
    } };
  const env = { calls, errors, alerts, els, confirm: opts.confirm !== false,
    loadWsCount: 0 };
  const apiFetch = async (url, init) => {
    calls.push({ url, init });
    return opts.fetch(url, init);
  };
  const src = escLine[0] + "\n"
    + "const fmtBytes = n => n + 'B';\n"
    + "const jst = iso => 'JST(' + iso + ')';\n"
    + "const dangerConfirmText = o => o.action + ':' + o.title;\n"
    + "const WS_TRASH_TTL_MS = " + ttl[1] + ";\n"
    + "let wsTrash = null;\n"
    + extractFn("wsTrashStatus") + "\n"
    + extractFn("renderWsTrash") + "\n"
    + extractFn("loadWsTrash") + "\n"
    + extractFn("restoreWsTrash") + "\n"
    + extractFn("purgeWsTrash") + "\n"
    + "return { wsTrashStatus, renderWsTrash, loadWsTrash, restoreWsTrash,"
    + " purgeWsTrash, WS_TRASH_TTL_MS,"
    + " setTrash: v => { wsTrash = v; }, getTrash: () => wsTrash };";
  const fns = new Function("apiFetch", "$", "showErrorState",
    "dangerConfirm", "loadWs", "alert", src)(
    apiFetch, el, (id, o) => errors.push([id, o]),
    () => env.confirm, async () => { env.loadWsCount++; },
    (m) => alerts.push(m));
  return { ...env, ...fns, el, getLoadWsCount: () => env.loadWsCount };
}
const jsonRes = (body, ok = true, status = 200) =>
  ({ ok, status, json: async () => body });
const DAY = 24 * 3600 * 1000;
const ago = (ms) => new Date(Date.now() - ms).toISOString();

test("保留期规格：7 天量级，未超/恰到期/超期/未知", () => {
  const e = makeEnv({ fetch: async () => jsonRes([]) });
  assert.ok(e.WS_TRASH_TTL_MS >= 6 * DAY && e.WS_TRASH_TTL_MS <= 8 * DAY);
  assert.deepEqual(e.wsTrashStatus({ deletedAt: ago(2 * DAY) }),
    { over: false, label: "5 天后清理" });
  assert.equal(e.wsTrashStatus({ deletedAt: ago(7 * DAY - 60000) }).over, false,
    "未满 7 天不算超期");
  assert.equal(e.wsTrashStatus({ deletedAt: ago(7 * DAY + 60000) }).over, true);
  assert.match(e.wsTrashStatus({ deletedAt: ago(8 * DAY) }).label, /已超 7 天/);
  for (const bad of [null, undefined, {}, { deletedAt: "" },
      { deletedAt: "不是时间" }])
    assert.equal(e.wsTrashStatus(bad).label, "删除时间未知", String(bad));
});

test("空态/读取中/计数与条目渲染转义、超期徽标、双按钮", () => {
  const e = makeEnv({ fetch: async () => jsonRes([]) });
  e.renderWsTrash();
  assert.match(e.el("ws-trash-list").innerHTML, /读取中/);
  e.setTrash([]);
  e.renderWsTrash();
  assert.match(e.el("ws-trash-list").innerHTML, /回收站是空的/);
  assert.equal(e.el("ws-trash-count").textContent, "");
  e.setTrash([
    { path: "<x>.txt", deletedAt: ago(DAY), size: 3, sha256: "ab" },
    { path: "old.txt", deletedAt: ago(9 * DAY), size: null, sha256: null }]);
  e.renderWsTrash();
  const box = e.el("ws-trash-list").innerHTML;
  assert.equal(e.el("ws-trash-count").textContent, "共 2 条");
  assert.match(box, /&lt;x&gt;\.txt/);
  assert.doesNotMatch(box, /<x>\.txt/);
  assert.match(box, /badge--warn/);
  assert.match(box, /大小未知/);
  assert.equal(e.el("ws-trash-list").querySelectorAll("[data-trash-restore]").length, 2);
  assert.equal(e.el("ws-trash-list").querySelectorAll("[data-trash-purge]").length, 2);
});

test("读取成功渲染，失败/格式错误进错误态（负面）", async () => {
  const item = { path: "a.txt", deletedAt: ago(DAY), size: 1, sha256: "cd" };
  const e = makeEnv({ fetch: async () => jsonRes([item]) });
  await e.loadWsTrash();
  assert.equal(e.getTrash().length, 1);
  assert.match(e.el("ws-trash-list").innerHTML, /a\.txt/);
  const e2 = makeEnv({ fetch: async () => jsonRes({ error: "boom" }, false, 500) });
  await e2.loadWsTrash();
  assert.equal(e2.getTrash(), null);
  assert.match(e2.errors[0][1].title, /回收站没加载出来/);
  const e3 = makeEnv({ fetch: async () => jsonRes({ not: "array" }) });
  await e3.loadWsTrash();
  assert.match(String(e3.errors[0][1].error.message), /格式错误/);
});

test("恢复取消不发请求；确认后 POST 编码路径并刷新", async () => {
  const e0 = makeEnv({ confirm: false,
    fetch: async () => { throw new Error("不应被调用"); } });
  await e0.restoreWsTrash("a b.txt");
  assert.equal(e0.calls.length, 0);
  const e = makeEnv({ fetch: async (url) =>
    url === "/api/ws/trash" ? jsonRes([]) : jsonRes({ ok: true }) });
  await e.restoreWsTrash("a b/笔记.txt");
  assert.equal(e.calls[0].url, "/api/ws/trash/restore?path="
    + encodeURIComponent("a b/笔记.txt"));
  assert.equal(e.calls[0].init.method, "POST");
  assert.equal(e.getLoadWsCount(), 1);
  assert.match(e.el("ws-trash-msg").textContent, /已恢复/);
});

test("恢复失败如实提示；彻底清除只提示不发请求", async () => {
  const e = makeEnv({ fetch: async () => jsonRes({ error: "no" }, false, 404) });
  await e.restoreWsTrash("gone.txt");
  assert.match(e.el("ws-trash-msg").textContent, /恢复失败/);
  const e2 = makeEnv({ fetch: async () => { throw new Error("不应被调用"); } });
  e2.purgeWsTrash("x.txt");
  assert.equal(e2.calls.length, 0);
  assert.match(e2.el("ws-trash-msg").textContent, /未发送清除请求/);
  assert.equal(e2.alerts.length, 1);
  assert.match(e2.alerts[0], /彻底清除/);
});
