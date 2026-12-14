// #1387 重写 inbox_dedup 原测试（B 类 13）。
// 规格（#588）：收件箱相邻连续的同发送人、同正文、
// 与组内最新一条间隔 ≤10 分钟的消息折成一组；一字
// 之差/不同发送人/超窗/时间解析不到/非相邻都不折；
// 徽标文案「重复 ×N」。输入为时间倒序。
// 原测试绑历史交付件 console-inbox-dedup.html、真实
// 三连发实例与 CDP 高度检查；本重写抽取现行 console
// 同名纯函数测规格，renderInbox DOM 与高度未搬运。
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
function extractFn(name) {
  const re = new RegExp("function\\s+" + name + "\\s*\\(");
  const m = html.match(re);
  assert.ok(m, name + " 应存在");
  let i = html.indexOf("{", m.index), depth = 0;
  for (let j = i; j < html.length; j++) {
    if (html[j] === "{") depth++;
    else if (html[j] === "}" && --depth === 0)
      return html.slice(m.index, j + 1);
  }
  throw new Error(name + " 抽取失败");
}
const win = html.match(/const INBOX_DEDUP_WINDOW_MS = [^;]+;/);
assert.ok(win, "窗口常量应存在");
const api = new Function(win[0] + "\n" + extractFn("inboxMsgTime")
  + "\n" + extractFn("foldInboxMessages")
  + "\n" + extractFn("inboxDedupBadge")
  + "\nreturn { foldInboxMessages, inboxDedupBadge,"
  + " INBOX_DEDUP_WINDOW_MS };")();
const T0 = Date.parse("2026-12-15T00:00:00Z");
const msg = (id, from, body, offsetMs) => ({ id, from, body,
  at: new Date(T0 + offsetMs).toISOString() });
const MIN = 60 * 1000;

test("窗口为 10 分钟", () => {
  assert.equal(api.INBOX_DEDUP_WINDOW_MS, 10 * MIN);
});

test("三连发折成一组、顺序保留", () => {
  const groups = api.foldInboxMessages([
    msg(3, "a", "x", 2 * MIN), msg(2, "a", "x", MIN),
    msg(1, "a", "x", 0)]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].messages.map((m) => m.id), [3, 2, 1]);
});

test("恰 10 分钟折、超 1 秒不折（锚最新一条）", () => {
  assert.equal(api.foldInboxMessages([
    msg(2, "a", "x", 10 * MIN), msg(1, "a", "x", 0)]).length, 1);
  assert.equal(api.foldInboxMessages([
    msg(2, "a", "x", 10 * MIN + 1000),
    msg(1, "a", "x", 0)]).length, 2);
  // 链式相邻各 9 分钟但距最新 18 分钟：第三条不并入
  const g = api.foldInboxMessages([
    msg(3, "a", "x", 18 * MIN), msg(2, "a", "x", 9 * MIN),
    msg(1, "a", "x", 0)]);
  assert.deepEqual(g.map((x) => x.messages.length), [2, 1]);
});

test("不同正文/一字之差/不同发送人不折", () => {
  assert.equal(api.foldInboxMessages([
    msg(2, "a", "y", MIN), msg(1, "a", "x", 0)]).length, 2);
  assert.equal(api.foldInboxMessages([
    msg(2, "a", "x!", MIN), msg(1, "a", "x", 0)]).length, 2);
  assert.equal(api.foldInboxMessages([
    msg(2, "b", "x", MIN), msg(1, "a", "x", 0)]).length, 2);
});

test("非相邻同文不折、坏时间不折、空输入", () => {
  assert.equal(api.foldInboxMessages([
    msg(3, "a", "x", 2 * MIN), msg(2, "a", "y", MIN),
    msg(1, "a", "x", 0)]).length, 3);
  assert.equal(api.foldInboxMessages([
    msg(2, "a", "x", MIN),
    { id: 1, from: "a", body: "x", at: "bad" }]).length, 2);
  assert.deepEqual(api.foldInboxMessages([]), []);
  assert.deepEqual(api.foldInboxMessages(null), []);
});

test("createdAt 回落与徽标文案", () => {
  const g = api.foldInboxMessages([
    { id: 2, from: "a", body: "x",
      createdAt: new Date(T0 + MIN).toISOString() },
    { id: 1, from: "a", body: "x",
      createdAt: new Date(T0).toISOString() }]);
  assert.equal(g.length, 1);
  assert.ok(api.inboxDedupBadge(3).includes("重复 ×3"));
});
