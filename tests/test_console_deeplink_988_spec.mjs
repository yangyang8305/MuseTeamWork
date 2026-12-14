// #1382 重写 deeplink_988 原测试（B 类 13）。
// 规格（#988）：控制台深链——#<页签> 直达页签、
// #board/task/<正整数> 直达任务；无/空 hash 为 none；
// 未知页签回总览、坏任务号回看板，均带不存在/无法
// 识别提示；格式损坏判 invalid 不抛；复制链接只含
// origin+path+hash 不带令牌参数；hash 同步只走
// replaceState 且同值不重复写。
// 原测试含复制按钮/hashchange 等精确文本查；本重写
// 抽取现行 console 深链逻辑块测行为，DOM 接线与
// 404 提示文本未搬运（明说）。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html。）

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
  throw new Error("console.html not found; set CONSOLE_HTML");
}
const html = loadHtml();
const mBlock = html.match(
  /\/\* deeplink-988:start \*\/([\s\S]*?)\/\* deeplink-988:end \*\//);
assert.ok(mBlock, "深链逻辑块应存在");
const api = new Function(mBlock[1]
  + "; return { parseDeepLink, deepLinkHashForTab,"
  + " deepLinkHashForTask, deepLinkFallback,"
  + " taskDeepLinkUrl, syncDeepLinkHash };")();
const tabs = [...new Set([...html.matchAll(
  /class="page[^"]*" data-pane="([^"]+)"/g)].map((x) => x[1]))];

test("页签集合非空且全部可深链直达", () => {
  assert.ok(tabs.length >= 10, tabs.join(","));
  for (const t of tabs) {
    assert.deepEqual(api.parseDeepLink("#" + t, tabs),
      { kind: "tab", tab: t });
  }
});

test("任务深链与 hash 往返", () => {
  assert.deepEqual(api.parseDeepLink("#board/task/988", tabs),
    { kind: "task", tab: "board", taskId: 988 });
  assert.equal(api.deepLinkHashForTab("board"), "#board");
  assert.equal(api.parseDeepLink(
    api.deepLinkHashForTask(42), tabs).taskId, 42);
});

test("无/空 hash 为 none", () => {
  for (const h of ["", "#", null, undefined]) {
    assert.equal(api.parseDeepLink(h, tabs).kind, "none");
  }
});

test("坏任务号 invalid 并回看板", () => {
  for (const h of ["#board/task/abc", "#board/task/0",
    "#board/task/-1", "#board/task/1.5", "#board/task/",
    "#board/task/01"]) {
    const r = api.parseDeepLink(h, tabs);
    assert.equal(r.kind, "invalid", h);
    const fb = api.deepLinkFallback(r);
    assert.equal(fb.tab, "board", h);
    assert.ok(fb.message.includes("不存在/无法识别"), h);
  }
});

test("未知页签与损坏格式 invalid 并回总览", () => {
  const unknown = api.parseDeepLink("#no-such-tab", tabs);
  assert.equal(unknown.kind, "invalid");
  assert.equal(api.deepLinkFallback(unknown).tab, "overview");
  for (const h of ["#/board", "#board/xyz",
    "#board/task/1/extra", "board", "#/"]) {
    assert.equal(api.parseDeepLink(h, tabs).kind, "invalid", h);
  }
  // 页签表缺失/非数组不抛
  assert.equal(api.parseDeepLink("#board", null).kind, "invalid");
});

test("复制链接不含令牌参数", () => {
  const url = api.taskDeepLinkUrl(
    { origin: "http://console.example:8380",
      pathname: "/console.html", search: "?token=SECRET&x=1" }, 988);
  assert.equal(url,
    "http://console.example:8380/console.html#board/task/988");
  assert.ok(!url.includes("SECRET") && !url.includes("?"));
  // origin 缺失时只拼 path+hash
  assert.equal(api.taskDeepLinkUrl({ pathname: "/c.html" }, 7),
    "/c.html#board/task/7");
});

test("hash 同步 replaceState、同值不写、无 hist 不抛", () => {
  const calls = [];
  const hist = { replaceState: (...a) => calls.push(a) };
  assert.equal(api.syncDeepLinkHash("#board/task/988", hist,
    { pathname: "/console.html", search: "", hash: "#overview" }), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][2], "/console.html#board/task/988");
  assert.equal(api.syncDeepLinkHash("#board", hist,
    { pathname: "/console.html", search: "", hash: "#board" }), false);
  assert.equal(calls.length, 1);
  assert.equal(api.syncDeepLinkHash("#board", null,
    { pathname: "/", hash: "" }), false);
  assert.equal(api.syncDeepLinkHash("#board", hist, null), false);
});
