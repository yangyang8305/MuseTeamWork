// #1404 重写 scrollbar_870 原测试（B 类 6）。
// 规格：全站细滚动条与主色调一致——Firefox
// scrollbar-width thin、颜色滑块 var(--text-3)
// 轨道透明；WebKit 宽高细、轨道/拐角透明、滑块
// var(--text-3) 圆角透明边框收细、悬停加深
// var(--text-2)；颜色只用已有令牌不引入十六进制
// 新色；不加 scrollbar-gutter 预留槽宽；实际
// overflow:auto 容器存在并被 * 统一规则覆盖。
// 原测试绑 v114 基线与全 CSS 十六进制白名单；
// 本重写只断言滚动条规格本身，基线色表/高度
// 口径未搬运（明说）。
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
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
  .map((m) => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = new Map();
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (sel) rules.set(sel, (rules.get(sel) || "") + ";" + m[2].trim());
}
const decl = (sel, prop) => {
  const m = (rules.get(sel) || "")
    .match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  return m ? m[1].trim() : null;
};
const px = (v) => Number.parseFloat(v);

test("Firefox：全站细滚动条、滑块令牌色轨道透明", () => {
  assert.equal(decl("*", "scrollbar-width"), "thin");
  assert.equal(decl("*", "scrollbar-color"), "var(--text-3) transparent");
});

test("WebKit：细尺寸、轨道与拐角透明", () => {
  const w = px(decl("*::-webkit-scrollbar", "width"));
  const h = px(decl("*::-webkit-scrollbar", "height"));
  assert.ok(w > 0 && w <= 10 && h === w, `细滚动条 ${w}x${h}`);
  assert.equal(decl("*::-webkit-scrollbar-track", "background"), "transparent");
  assert.equal(decl("*::-webkit-scrollbar-corner", "background"), "transparent");
});

test("WebKit 滑块：令牌色、圆角、透明边框收细", () => {
  assert.equal(decl("*::-webkit-scrollbar-thumb", "background"), "var(--text-3)");
  assert.ok(px(decl("*::-webkit-scrollbar-thumb", "border-radius")) >= 100);
  assert.match(decl("*::-webkit-scrollbar-thumb", "border"),
    /solid transparent$/);
  assert.equal(decl("*::-webkit-scrollbar-thumb", "background-clip"),
    "padding-box");
});

test("悬停加深一档且保持裁剪", () => {
  assert.equal(decl("*::-webkit-scrollbar-thumb:hover", "background"),
    "var(--text-2)");
  assert.equal(decl("*::-webkit-scrollbar-thumb:hover", "background-clip"),
    "padding-box");
});

test("只用已有令牌、无十六进制新色、令牌已定义", () => {
  for (const sel of ["*", "*::-webkit-scrollbar-track",
    "*::-webkit-scrollbar-thumb", "*::-webkit-scrollbar-thumb:hover",
    "*::-webkit-scrollbar-corner"]) {
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(rules.get(sel) || ""), sel);
  }
  assert.match(css, /--text-2\s*:/);
  assert.match(css, /--text-3\s*:/);
});

test("不预留 gutter；滚动容器存在靠 * 覆盖", () => {
  assert.ok(!/scrollbar-gutter/.test(css));
  const containers = [".nav-list", ".content", ".table-scroll",
    ".drawer-body", ".board-column", ".cmdk-list"];
  for (const sel of containers) {
    assert.match(rules.get(sel) || "", /overflow(-[xy])?\s*:\s*auto/, sel);
  }
});
