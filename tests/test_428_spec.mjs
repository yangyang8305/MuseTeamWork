// #1272 重写 tests/test_428.mjs（B 类，源码断言 41 处）。
// 规格（#428 之 #28 横幅合并）：多条告警只渲染一条汇总条，含总条数、
// 严重/注意分级计数与最高级别标题；详情默认折叠，点展开显示全部、
// 再点收起；无告警不渲染；告警文本转义。原测试逐字断言 CSS 声明与
// 摘要逻辑源码行（max-width:90ch、slice(0,140) 原文等），格式演进
// 即红。本重写抽 renderAlertbar 实跑构造告警，期望由构造推导。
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
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
// 桩 DOM：alertbar 容器 + 展开按钮；currentAlerts/alertbarOpen 为被测状态。
function makeBar(alerts) {
  const html = loadHtml();
  const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
  assert.ok(escLine, "esc 应存在");
  const elements = { alertbar: { innerHTML: "" },
    "alertbar-toggle": { onclick: null } };
  const code = [escLine, "let alertbarOpen = false;",
    "let currentAlerts = [];",
    extractFn(html, "alertLevelHtml"),
    extractFn(html, "renderAlertbar"),
    "return { renderAlertbar, setAlerts: a => { currentAlerts = a; } };"]
    .join("\n");
  const api = new Function("$", code)((id) => elements[id] || null);
  api.setAlerts(alerts);
  return { elements, render: api.renderAlertbar };
}
const count = (s, sub) => s.split(sub).length - 1;
const A = (level, title) => ({ level, title, detail: title + "详情" });

test("多条告警合并为一条汇总：计数、分级、最高级别标题、默认折叠", () => {
  const { elements, render } = makeBar([
    A("warning", "注意甲"), A("critical", "严重乙"), A("warning", "注意丙")]);
  render();
  const out = elements.alertbar.innerHTML;
  assert.equal(count(out, "notice--summary"), 1, "只一条汇总条");
  assert.ok(out.includes("当前告警 3 条"), "总条数=构造条数");
  assert.ok(out.includes("严重 1") && out.includes("注意 2"), "分级计数");
  assert.ok(out.includes("严重乙"), "标题取最高级别");
  assert.ok(out.includes("hidden"), "详情默认折叠");
  assert.ok(out.includes("展开全部"));
});

test("展开显示全部、再点收起（状态切换）", () => {
  const { elements, render } = makeBar([A("critical", "严重乙"), A("warning", "注意甲")]);
  render();
  assert.ok(elements.alertbar.innerHTML.includes("hidden"));
  elements["alertbar-toggle"].onclick();
  const open = elements.alertbar.innerHTML;
  assert.ok(!open.includes("alertbar-all\" hidden"), "展开后详情可见");
  assert.ok(open.includes("收起"));
  assert.ok(open.includes("注意甲详情") && open.includes("严重乙详情"));
  elements["alertbar-toggle"].onclick();
  assert.ok(elements.alertbar.innerHTML.includes("hidden"), "再点收起");
});

test("边界：无告警不渲染；单条注意告警计数正确", () => {
  const empty = makeBar([]);
  empty.render();
  assert.equal(empty.elements.alertbar.innerHTML, "");
  const one = makeBar([A("warning", "唯一注意")]);
  one.render();
  assert.ok(one.elements.alertbar.innerHTML.includes("当前告警 1 条"));
  assert.ok(one.elements.alertbar.innerHTML.includes("注意 1"));
  assert.ok(!one.elements.alertbar.innerHTML.includes("严重 1"));
});

test("负面：告警标题/详情必须转义", () => {
  const evil = '<img src=x onerror=alert(1)>';
  const { elements, render } = makeBar([{ level: "critical",
    title: evil, detail: evil }]);
  render();
  assert.ok(!elements.alertbar.innerHTML.includes(evil));
  assert.ok(elements.alertbar.innerHTML.includes("&lt;img"));
});
