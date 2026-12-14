// #1382 重写 alert_level_dual_954 原测试（B 类 13）。
// 规格（#954）：告警等级色点＋文字双编码——critical
// 为「严重」、其余（含未知/空）回落「注意」；色点
// aria-hidden、文字常显非 title-only；样式只用现有
// 变量无散写色值、单行不换行不撑高。
// 原测试精确文本查覆盖位置与 CSS 字面；本重写抽取
// 现行 console 同名函数测行为＋样式语义，横幅/表
// 等覆盖位置清单未搬运（明说）。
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
const m = html.match(/function alertLevelHtml\(level\)\{[\s\S]*?\n\}/);
assert.ok(m, "alertLevelHtml 应存在");
const fn = new Function(m[0] + "; return alertLevelHtml;")();

test("严重级：色点＋文字双编码", () => {
  const out = fn("critical");
  assert.ok(out.includes("alert-level--critical"));
  assert.ok(out.includes("alert-level__dot"));
  assert.ok(out.includes('aria-hidden="true"'));
  assert.ok(out.includes(">严重<"));
});

test("注意级：色点＋文字双编码", () => {
  const out = fn("warning");
  assert.ok(out.includes("alert-level--warning"));
  assert.ok(out.includes("alert-level__dot"));
  assert.ok(out.includes(">注意<"));
});

test("未知/空/大小写不符回落注意级", () => {
  for (const level of ["other", "", null, undefined, "CRITICAL", 0]) {
    const out = fn(level);
    assert.ok(out.includes("alert-level--warning"), String(level));
    assert.ok(out.includes(">注意<"), String(level));
    assert.ok(!out.includes("alert-level--critical"), String(level));
  }
});

test("文字常显非 title-only", () => {
  for (const level of ["critical", "warning"]) {
    assert.ok(!/title=/.test(fn(level)), level);
  }
});

test("样式语义：变量色、无散写色值、单行对齐", () => {
  const css = (html.match(/\.alert-level\{[^}]*\}/) || [""])[0];
  assert.ok(/display:inline-flex/.test(css));
  assert.ok(/align-items:center/.test(css));
  assert.ok(/white-space:nowrap/.test(css));
  assert.ok(/\.alert-level--critical \.alert-level__dot\{background:var\(--bad\)\}/.test(html));
  assert.ok(/\.alert-level--warning \.alert-level__dot\{background:var\(--warn\)\}/.test(html));
  assert.ok(!/\.alert-level[^{]*\{[^}]*#[0-9a-fA-F]{3,8}/.test(html));
  assert.ok(/\.alert-level__dot\{[^}]*flex:none/.test(html));
});
