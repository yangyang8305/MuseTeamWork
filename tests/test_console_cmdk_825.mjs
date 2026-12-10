// test_console_cmdk_825.mjs — 命令面板 Cmd+K：控制台侧界面桩测试（任务 #825）。
// 不联网、不调服务端；用桩 DOM 直接调用从 console.html 抽取的真实命令面板函数。
// 运行：node --test tests/test_console_cmdk_825.mjs
// 对基线复跑：CMDK_HTML=../console-v102.html node --test tests/test_console_cmdk_825.mjs
// （基线应至少 3 项失败：无命令面板代码块、无浮层、无样式）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_FILE = process.env.CMDK_HTML
  ? path.resolve(process.env.CMDK_HTML)
  : path.join(HERE, "..", "console-v103.html");
const BASE_HTML = path.join(HERE, "..", "console-v102.html");
const html = fs.readFileSync(HTML_FILE, "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function grab(re, label) {
  const m = script.match(re);
  assert.ok(m, `抽取 ${label} 失败`);
  return m[0];
}

// 桩 DOM：按 id 取同一对象；cmdk 代码只读写 hidden/value/innerHTML，
// 并用 document.querySelector 找派发按钮、用 document.addEventListener 绑按键。
function makeCmdk({ hasDispatch = true } = {}) {
  const els = {};
  const el = (id) => {
    if (!els[id]) {
      els[id] = {
        id, innerHTML: "", textContent: "", value: "",
        hidden: id === "cmdk-overlay",
        style: {}, dataset: {}, focused: false, clicked: 0, scrolled: false,
        listeners: {},
        classList: { toggle() {}, add() {}, remove() {} },
        querySelectorAll: () => [],
        addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
        focus() { this.focused = true; },
        click() { this.clicked += 1; },
        scrollIntoView() { this.scrolled = true; },
      };
    }
    return els[id];
  };
  const dispatchBtn = hasDispatch ? el("tpl-dispatch-btn") : null;
  const keyHandlers = [];
  const document = {
    querySelector: (sel) => (sel === "[data-tpl-dispatch]" ? dispatchBtn : null),
    querySelectorAll: () => [],
    getElementById: (id) => el(id),
    addEventListener(type, fn) { if (type === "keydown") keyHandlers.push(fn); },
  };
  const switched = [];
  const switchTab = (name) => { switched.push(name); };
  const src = [
    grab(/const \$ = [^\n]+\n/, "$"),
    grab(/const esc = [^\n]+\n/, "esc"),
    grab(/const PAGE_TITLES = \{[^}]*\};/, "PAGE_TITLES"),
    grab(/\/\* ---------- 命令面板 Cmd\+K \(#825\) ---------- \*\/[\s\S]*?\/\* ---------- \/命令面板 \(#825\) ---------- \*\//, "cmdk block"),
  ].join("\n");
  const api = eval(src + `\n;({
    cmdkFilter, cmdkAllItems, cmdkShow, cmdkHide, cmdkMove, cmdkRun,
    getState: () => ({ open: cmdkOpen, selected: cmdkSelected,
      current: cmdkCurrent.slice() }),
  });`);
  const fireKey = (e) => {
    const ev = { key: "", metaKey: false, ctrlKey: false,
      preventDefault() { ev.defaultPrevented = true; }, ...e };
    keyHandlers.forEach((fn) => fn(ev));
    return ev;
  };
  const renderedLabels = () => [...els["cmdk-list"].innerHTML.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
  const input = (v) => {
    els["cmdk-input"].value = v;
    (els["cmdk-input"].listeners.input || []).forEach((fn) => fn());
  };
  return { ...api, els, switched, dispatchBtn, fireKey, renderedLabels, input };
}

test("内联 JS 抽出：node --check 通过", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cmdk-825-"));
  try {
    const f = path.join(tmp, "console-inline.js");
    fs.writeFileSync(f, script);
    execFileSync(process.execPath, ["--check", f], { encoding: "utf8" });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("Cmd+K 打开：浮层显示、输入框聚焦、列出 11 个标签页 + 3 个动作", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  assert.equal(t.getState().open, true);
  assert.equal(t.els["cmdk-overlay"].hidden, false);
  assert.equal(t.els["cmdk-input"].focused, true);
  assert.equal(t.getState().current.length, 14);
  assert.deepEqual(t.renderedLabels().slice(0, 3), ["总览", "告警", "审计"]);
  assert.ok(t.renderedLabels().includes("派发模板任务"));
  assert.ok(t.renderedLabels().includes("刷新数据"));
  assert.ok(t.renderedLabels().includes("跳到待审区"));
});

test("Ctrl+K 也能打开（Windows）", () => {
  const t = makeCmdk();
  t.fireKey({ key: "K", ctrlKey: true });
  assert.equal(t.getState().open, true);
  assert.equal(t.getState().current.length, 14);
});

test("输入过滤：待审命中标签页与动作共 2 项；告警 1 项；无匹配显示空态", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.input("待审");
  assert.deepEqual(t.renderedLabels(), ["待审区", "跳到待审区"]);
  t.input("告警");
  assert.deepEqual(t.renderedLabels(), ["告警"]);
  t.input("不存在的命令");
  assert.equal(t.renderedLabels().length, 0);
  assert.match(t.els["cmdk-list"].innerHTML, /没有匹配的命令/);
  t.input("");
  assert.equal(t.getState().current.length, 14);
});

test("键盘导航：下移/上移换选、回车跳到对应页", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.fireKey({ key: "ArrowDown" });
  t.fireKey({ key: "ArrowDown" });
  assert.equal(t.getState().selected, 2);
  assert.match(t.els["cmdk-list"].innerHTML, /cmdk-item is-selected[^>]*><span>审计<\/span>/);
  t.fireKey({ key: "ArrowUp" });
  assert.equal(t.getState().selected, 1);
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["alerts"]);
  assert.equal(t.getState().open, false);
  assert.equal(t.els["cmdk-overlay"].hidden, true);
});

test("回车执行动作：刷新数据点刷新按钮；派发模板任务跳看板并聚焦派发按钮", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.input("刷新数据");
  t.fireKey({ key: "Enter" });
  assert.equal(t.els["refresh-btn"].clicked, 1);
  assert.deepEqual(t.switched, []);
  t.fireKey({ key: "k", metaKey: true });
  t.input("派发模板任务");
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["board"]);
  assert.equal(t.dispatchBtn.focused, true);
  assert.equal(t.dispatchBtn.scrolled, true);
});

test("派发模板任务：无模板时聚焦新建模板输入框", () => {
  const t = makeCmdk({ hasDispatch: false });
  t.fireKey({ key: "k", metaKey: true });
  t.input("派发模板任务");
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, ["board"]);
  assert.equal(t.els["tpl-name"].focused, true);
});

test("Esc 关闭；关闭后方向键与回车不再执行", () => {
  const t = makeCmdk();
  t.fireKey({ key: "k", metaKey: true });
  t.fireKey({ key: "Escape" });
  assert.equal(t.getState().open, false);
  assert.equal(t.els["cmdk-overlay"].hidden, true);
  t.fireKey({ key: "ArrowDown" });
  t.fireKey({ key: "Enter" });
  assert.deepEqual(t.switched, []);
});

test("静态检查：浮层在各页之外、position:fixed；样式只用现有令牌，无新增配色", () => {
  assert.ok(html.includes('id="cmdk-overlay"'), "缺少 #cmdk-overlay");
  assert.ok(html.includes('id="cmdk-input"'), "缺少 #cmdk-input");
  assert.ok(html.includes('id="cmdk-list"'), "缺少 #cmdk-list");
  assert.ok(html.includes('class="cmdk-overlay" id="cmdk-overlay" hidden'), "浮层默认应 hidden");
  // 浮层在全部 data-pane 页之后（不在任何一页内部），且为 fixed 定位，不占文档流
  assert.ok(html.indexOf('id="cmdk-overlay"') > html.lastIndexOf("data-pane="),
    "浮层应在各页标记之后");
  const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const cmdkCss = style.slice(style.indexOf("/* #825")).replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(cmdkCss, /\.cmdk-overlay\{position:fixed/);
  assert.ok(!/#[0-9a-fA-F]{3,8}/.test(cmdkCss), "命令面板样式不应含新增十六进制配色：" + cmdkCss.slice(0, 200));
  assert.ok(!/box-shadow/.test(cmdkCss), "命令面板样式不应新增阴影配色");
  // 各页数量与基线一致：只加浮层，不动页面
  assert.equal((html.match(/data-pane="/g) || []).length,
    (fs.readFileSync(BASE_HTML, "utf8").match(/data-pane="/g) || []).length);
});

// ---- diff 范围：只改命令面板相关处（每个增删 hunk 至少含一处命令面板关键词） ----
test("diff 范围：相对基线 console-v102.html，每个 hunk 都属命令面板相关", () => {
  let diffOut = "";
  try { execFileSync("diff", ["-U3", BASE_HTML, HTML_FILE], { encoding: "utf8" }); }
  catch (e) { diffOut = e.stdout || ""; }
  const hunks = diffOut.split(/^@@/m).slice(1).map((h) => "@@" + h);
  assert.ok(hunks.length > 0, "应有改动");
  const badHunks = hunks.filter((h) => !/cmdk|命令面板|825/i.test(h));
  assert.deepEqual(badHunks, [], JSON.stringify(badHunks).slice(0, 500));
});
