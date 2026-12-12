// 任务 #858：按钮三态（默认/悬停/禁用）样式统一。
// 用法：node tests/test_console_button_states_858.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v109 基线路径可做对照（应至少 3 项失败）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, '..', 'console', 'console.html');
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");

// 解析 CSS 规则：selector -> 声明体（同名合并，与级联一致；#1007 修）
const rules = new Map();
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim().replace(/\s+/g, " ");
  if (sel) rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
}
const rule = sel => rules.get(sel) || "";
const GUARD = ":not(:disabled):not([disabled]):hover";

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 1. 默认态：浅色雾蓝灰底 + 边框 + pointer，尺寸与基线一致
// #1007 同步 v144 设计刷新后置规则：surface-1 底、padding 6px 14px、13.5px/1.45
check("默认态 .btn：surface-1 底/border 边框/cursor:pointer/v144 padding 与字号行高",
  rule(".btn").includes("background:var(--surface-1)") &&
  rule(".btn").includes("border:1px solid var(--border)") &&
  rule(".btn").includes("cursor:pointer") &&
  rule(".btn").includes("padding:6px 14px") &&
  rule(".btn").includes("font-size:13.5px") &&
  rule(".btn").includes("line-height:1.45"));

// 2. 悬停态：可见但克制——底色切已有雾蓝灰令牌 --border，边框/字色 accent
check("悬停态 .btn：底色 var(--accent-softer) 令牌 + accent 边框/字色（v144）",
  rule(".btn" + GUARD).includes("background:var(--accent-softer)") &&
  rule(".btn" + GUARD).includes("border-color:var(--accent)") &&
  rule(".btn" + GUARD).includes("color:var(--accent)"));

// 3. 悬停守卫：禁用（:disabled 与 [disabled]）不触发悬停高亮
check("悬停守卫：.btn 悬停规则带 :not(:disabled):not([disabled])",
  rules.has(".btn" + GUARD));

// 4. primary 变体三态：默认 accent 底，悬停守卫且保持 accent-ink
check("变体 primary：默认 accent 底，悬停守卫且保持 accent 底/accent-ink 字",
  rule(".btn--primary").includes("background:var(--accent)") &&
  rule(".btn--primary" + GUARD).includes("background:var(--accent)") &&
  rule(".btn--primary" + GUARD).includes("color:var(--accent-ink)"));

// 5. danger 变体悬停：语义底色 bad-bg + bad-ink，不被通用 accent 覆盖
check("变体 danger：悬停守卫，底色 var(--bad-bg)/字色 var(--bad-ink)",
  rule(".btn--danger" + GUARD).includes("background:var(--bad-bg)") &&
  rule(".btn--danger" + GUARD).includes("color:var(--bad-ink)") &&
  !rule(".btn--danger" + GUARD).includes("var(--accent)"));

// 6. ok 变体悬停：语义底色 ok-bg + ok-ink
check("变体 ok：悬停守卫，底色 var(--ok-bg)/字色 var(--ok-ink)",
  rule(".btn--ok" + GUARD).includes("background:var(--ok-bg)") &&
  rule(".btn--ok" + GUARD).includes("color:var(--ok-ink)") &&
  !rule(".btn--ok" + GUARD).includes("var(--accent)"));

// 7. small 变体：尺寸不变，三态经 .btn 继承（无单独三态规则打架）
check("变体 small：padding/字号与 v144 一致",
  rule(".btn--small").includes("padding:3px 10px") &&
  rule(".btn--small").includes("font-size:var(--fs-note)"));

// 8. 禁用态：:disabled 与 [disabled] 同规则，降不透明度 + not-allowed
check("禁用态 .btn:disabled,.btn[disabled]：opacity:.5 且 cursor:not-allowed",
  rule(".btn:disabled,.btn[disabled]").includes("opacity:.5") &&
  rule(".btn:disabled,.btn[disabled]").includes("cursor:not-allowed"));

// 9. 无未守卫的按钮悬停规则残留（禁用悬停不高亮的结构保证）
check("无未守卫悬停规则：不存在裸 .btn:hover/.btn--*:hover/.link-button:hover",
  ![...rules.keys()].some(s =>
    /^\.btn(--[a-z]+)?:hover$/.test(s) || s === ".link-button:hover" ||
    s === ".btn:disabled:hover"));

// 10. 不新增配色/无黑色遮罩：按钮相关规则只用已有 var() 令牌，无色值字面量
const btnBodies = [...rules.entries()]
  .filter(([s]) => s.includes(".btn") || s.includes(".link-button"))
  .map(([, b]) => b).join(";");
// v144 .btn 带 box-shadow:0 1px 1px rgba(31,40,51,.04) 轻影，属设计刷新；除此影外仍禁色值字面量
check("按钮规则不新增配色：无 hex/hsla/black，rgba 仅限 v144 轻影",
  btnBodies.length > 0 &&
  !/#[0-9a-fA-F]{3,8}\b/.test(btnBodies) &&
  !/hsla?\(/.test(btnBodies) &&
  [...btnBodies.matchAll(/rgba?\([^)]*\)/g)].every(m => m[0] === "rgba(31,40,51,.04)") &&
  !/\bblack\b/.test(btnBodies));

// 11. 键盘焦点环：.btn:focus-visible 与既有 fold-toggle/input 焦点环同口径且未破坏
check("键盘焦点环：.btn:focus-visible（分组规则）accent 描边，既有焦点规则保留",
  rule(".btn:focus-visible,.nav-item:focus-visible,.chip:focus-visible,.link-button:focus-visible,.cmdk-item:focus-visible").includes("outline:2px solid var(--accent)") &&
  rule(".btn:focus-visible,.nav-item:focus-visible,.chip:focus-visible,.link-button:focus-visible,.cmdk-item:focus-visible").includes("outline-offset:2px") &&
  rule(".fold-toggle:focus-visible").includes("outline:2px solid var(--accent)") &&
  css.includes("input:not(.cmdk-input):focus,select:focus,textarea:focus"));

// 12. link-button 同口径：悬停守卫 + 禁用降不透明度/not-allowed
check("link-button：悬停守卫下划线，禁用 opacity:.5/cursor:not-allowed",
  rule(".link-button" + GUARD).includes("text-decoration:underline") &&
  rule(".link-button:disabled,.link-button[disabled]").includes("opacity:.5") &&
  rule(".link-button:disabled,.link-button[disabled]").includes("cursor:not-allowed"));

// 13. 页面高度不增（结构性）：按钮规则不新增 height/margin，尺寸声明与基线一致
check("高度不增（结构）：.btn/.btn--small 无 height/margin 声明，尺寸不变",
  !/(^|;)\s*(height|margin)/.test(rule(".btn")) &&
  !/(^|;)\s*(height|margin)/.test(rule(".btn--small")) &&
  rule(".btn").includes("padding:6px 14px") &&
  rule(".btn--small").includes("padding:3px 10px"));

// 14. 三态过渡克制：.btn 有 background/border/color 过渡（无尺寸动画）
check("三态过渡：.btn transition 只含颜色/不透明度，不含尺寸属性",
  /transition:[^;}]*background-color/.test(rule(".btn")) &&
  !/transition:[^;}]*(width|height|padding|margin)/.test(rule(".btn")));

// 15. 内联 JS 可编译
let compiled = false, scriptCount = 0;
try {
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    new vm.Script(m[1]);
    scriptCount++;
  }
  compiled = scriptCount > 0;
} catch { compiled = false; }
check("内联 JS 可编译（" + scriptCount + " 段）", compiled);

console.log(`\n${pass} 通过 / ${fail} 失败（目标：${target}）`);
process.exit(fail ? 1 : 0);
