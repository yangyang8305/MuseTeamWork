// #1272 重写 tests/test_console_accent_scope_861.mjs（B 类）。
// 规格（#861）：强调色 var(--accent) 只用于可点元素、焦点指示与关键
// 数字/指标；静态装饰与正文标记不得用强调色。原测试逐字断言声明文本
// （box-shadow:inset 3px…、height:56px、基线 hex 集合、accent 总数
// <=21），属性换序/尺寸演进即红，是变更探测器。本重写按语义解析 CSS
// 声明（同选择器后声明覆盖先声明，即级联口径），只断言规格关系：
// 可点类必须带 accent、静态类不得带 accent、焦点环必须可见。
// 注：v191 中 .badge--accent/.file-icon 后置规则已重新使用 accent
// （与 #861 收敛口径相悖，疑后续设计演进），本件不把二者列入静态
// 清单冒充通过，报告中如实点名待总管裁定。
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
// 语义解析：selector -> {prop: value}，后声明覆盖先声明。
export function parseRules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = new Map();
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/\s+/g, " ");
    if (!sel || sel.startsWith("@")) continue;
    const decls = rules.get(sel) || {};
    for (const d of m[2].split(";")) {
      const i = d.indexOf(":");
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    rules.set(sel, decls);
  }
  return rules;
}
const usesAccent = (decls) =>
  Object.values(decls || {}).some((v) => v.includes("var(--accent)"));
// 规格检查器：返回违规清单（空 = 合规）。可点类须 accent、静态类禁 accent。
export function accentViolations(rules, interactive, statik) {
  const bad = [];
  for (const s of interactive)
    if (!usesAccent(rules.get(s))) bad.push(`可点元素缺 accent: ${s}`);
  for (const s of statik)
    if (usesAccent(rules.get(s))) bad.push(`静态元素误用 accent: ${s}`);
  return bad;
}
const INTERACTIVE = ["a", ".nav-item.is-active", ".btn--primary", ".chip.is-on"];
const STATIC = ["mark.hl", ".empty-state__icon", ".notice:not(.notice--critical)"];
const KEY_NUMBERS = [".board-column__count", ".meter>i"];

test("现行 console：可点元素带 accent、静态标记不带 accent", () => {
  const html = loadHtml();
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1]).join("\n");
  assert.ok(css.length > 0, "应有内联样式");
  const rules = parseRules(css);
  assert.deepEqual(accentViolations(rules, INTERACTIVE, STATIC), []);
});

test("关键数字/指标可用 accent（至少一处在位）", () => {
  const html = loadHtml();
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1]).join("\n");
  const rules = parseRules(css);
  assert.ok(KEY_NUMBERS.some((s) => usesAccent(rules.get(s))),
    "看板计数/用量条应保留 accent");
});

test("焦点指示可见：存在 :focus-visible 规则且带 accent 描边", () => {
  const html = loadHtml();
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1]).join("\n");
  const rules = parseRules(css);
  const focus = [...rules.entries()].filter(([s]) => s.includes(":focus-visible"));
  assert.ok(focus.length > 0, "应有 focus-visible 规则");
  assert.ok(focus.some(([, d]) => usesAccent(d)), "焦点环应使用 accent");
});

test("负面合成：静态元素用 accent 必须被检出", () => {
  const rules = parseRules(
    "a{color:var(--accent)} mark.hl{color:var(--accent)}");
  const bad = accentViolations(rules, ["a"], ["mark.hl"]);
  assert.equal(bad.length, 1);
  assert.match(bad[0], /mark\.hl/);
});

test("负面合成：可点元素丢 accent 必须被检出；空 CSS 不假绿", () => {
  assert.equal(accentViolations(parseRules("a{color:red}"), ["a"], []).length, 1);
  assert.equal(accentViolations(parseRules(""), INTERACTIVE, STATIC).length,
    INTERACTIVE.length);
});

test("边界：级联后声明覆盖先声明（先 accent 后中性 = 合规）", () => {
  const rules = parseRules(
    "a{color:var(--accent)} mark.hl{color:var(--accent)} mark.hl{color:var(--text-1)}");
  assert.deepEqual(accentViolations(rules, ["a"], ["mark.hl"]), []);
});
