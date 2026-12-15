// #1392 重写 cmdk_825 原测试（B 类 12）。
// 规格（#825）：Cmd/Ctrl+K 开关命令面板浮层（打开
// 聚焦输入框）；列出全部标签页（成员详情除外）＋
// 派发模板任务/刷新数据/跳到待审区三动作；输入按
// 标签与关键词过滤、无匹配空态；方向键循环换选、
// 回车执行并关闭、Esc 关闭且关闭后按键不执行；
// 无修饰键的 k 不打开。
// 原测试绑历史 console-v103/v102 基线、固定 11 页
// 计数与 diff hunk 检查；本重写抽取现行 console
// 命令面板块以桩 DOM 测行为，页数由 PAGE_TITLES
// 推导，静态样式/diff 未搬运（明说）。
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
function grab(re, label) {
  const m = html.match(re);
  assert.ok(m, "抽取 " + label + " 失败");
  return m[0];
}
function makeCmdk({ hasDispatch = true } = {}) {
  const els = {};
  const el = (id) => {
    if (!els[id]) {
      els[id] = { id, innerHTML: "", value: "",
        hidden: id === "cmdk-overlay", dataset: {},
        focused: false, clicked: 0, scrolled: false,
        listeners: {},
        querySelectorAll: () => [],
        addEventListener(type, fn) {
          (this.listeners[type] ||= []).push(fn); },
        focus() { this.focused = true; },
        click() { this.clicked += 1; },
        scrollIntoView() { this.scrolled = true; } };
    }
    return els[id];
  };
  const dispatchBtn = hasDispatch ? el("tpl-dispatch-btn") : null;
  const keyHandlers = [];
  const document = {
    querySelector: (sel) =>
      (sel === "[data-tpl-dispatch]" ? dispatchBtn : null),
    querySelectorAll: () => [],
    getElementById: (id) => el(id),
    addEventListener(type, fn) {
      if (type === "keydown") keyHandlers.push(fn); },
  };
  const switched = [];
  const switchTab = (name) => { switched.push(name); };
  const src = [
    grab(/const \$ = [^\n]+\n/, "$"),
    grab(/const esc = [^\n]+\n/, "esc"),
    grab(/const PAGE_TITLES = \{[^}]*\};/, "PAGE_TITLES"),
    "const hl = (text) => esc(text);",
    grab(/\/\* ---------- 命令面板 Cmd\+K \(#825\) ---------- \*\/[\s\S]*?\/\* ---------- \/命令面板 \(#825\) ---------- \*\//,
      "cmdk block"),
  ].join("\n");
  const api = new Function("document", "switchTab",
    src + "\nreturn { cmdkFilter, cmdkAllItems,"
    + " getState: () => ({ open: cmdkOpen,"
    + " selected: cmdkSelected, current: cmdkCurrent.slice() }),"
    + " titles: PAGE_TITLES };")(document, switchTab);
  const fireKey = (e) => {
    const ev = { key: "", metaKey: false, ctrlKey: false,
      preventDefault() { ev.defaultPrevented = true; },
      stopImmediatePropagation() {}, ...e };
    keyHandlers.forEach((fn) => fn(ev));
    return ev;
  };
  const labels = () => [...els["cmdk-list"].innerHTML
    .matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
  const input = (v) => {
    els["cmdk-input"].value = v;
    (els["cmdk-input"].listeners.input || []).forEach((fn) => fn());
  };
  return { ...api, els, switched, dispatchBtn, fireKey, labels, input };
}

test("Cmd+K 打开：聚焦、页签（除成员详情）＋三动作", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  assert.equal(t.getState().open, true);
  assert.equal(t.els["cmdk-overlay"].hidden, false);
  assert.equal(t.els["cmdk-input"].focused, true);
  const tabCount = Object.keys(t.titles)
    .filter((x) => x !== "member").length;
  assert.equal(t.getState().current.length, tabCount + 3);
  assert.ok(!t.labels().includes(t.titles.member));
  for (const a of ["派发模板任务", "刷新数据", "跳到待审区"]) {
    assert.ok(t.labels().includes(a), a);
  }
  // 再按 Cmd+K 关闭（开关语义）
  t.fireKey({ key: "k", metaKey: true });
  assert.equal(t.getState().open, false);
});

test("Ctrl+K 打开、无修饰 k 不打开", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k" });
  assert.equal(t.getState().open, false);
  t.fireKey({ key: "K", ctrlKey: true });
  assert.equal(t.getState().open, true);
});

test("过滤：关键词命中、无匹配空态、清空恢复", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  const total = t.getState().current.length;
  t.input("待审");
  assert.deepEqual(t.labels(), ["待审区", "跳到待审区"]);
  t.input("不存在的命令xyz");
  assert.equal(t.labels().length, 0);
  assert.match(t.els["cmdk-list"].innerHTML, /没有匹配的命令/);
  t.input("");
  assert.equal(t.getState().current.length, total);
  // 英文关键词大小写不敏感
  assert.ok(t.cmdkFilter("REVIEW").length >= 1);
});

test("键盘导航循环与回车跳页", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.fireKey({ key: "ArrowUp" }); // 首项上移循环到末项
  assert.equal(t.getState().selected,
    t.getState().current.length - 1);
  t.fireKey({ key: "ArrowDown" });
  assert.equal(t.getState().selected, 0);
  t.fireKey({ key: "ArrowDown" });
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["alerts"]);
  assert.equal(t.getState().open, false);
});

test("动作执行：刷新/派发（有无模板按钮）", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.input("刷新数据");
  t.fireKey({ key: "Enter" });
  assert.equal(t.els["refresh-btn"].clicked, 1);
  t.fireKey({ key: "k", metaKey: true });
  t.input("派发模板任务");
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["board"]);
  assert.equal(t.dispatchBtn.focused, true);
  const t2 = makeCmdk({ hasDispatch: false });
  t2.fireKey({ key: "k", metaKey: true });
  t2.input("派发模板任务");
  t2.fireKey({ key: "Enter" });
  assert.equal(t2.els["tpl-name"].focused, true);
});

test("Esc 关闭后方向键与回车不执行", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.fireKey({ key: "Escape" });
  assert.equal(t.getState().open, false);
  t.fireKey({ key: "ArrowDown" });
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, []);
});
