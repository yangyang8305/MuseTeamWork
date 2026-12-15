// 任务 #858：按钮三态（默认/悬停/禁用）样式统一。
// 用法：node tests/test_console_button_states_858.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v109 基线路径可做对照（应至少 3 项失败）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console", "console.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");

// 解析 CSS 规则：selector -> 声明体（同名后者覆盖）
const rules = new Map();
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim().replace(/\s+/g, " ");
  if (!sel) continue;
  // 同名选择器按层叠合并（基础层 + 设计层），合并选择器列表逐个登记
  for (const part of sel.split(",").map(x => x.trim()).filter(Boolean))
    rules.set(part, ((rules.get(part) || "") + ";" + m[2].trim()));
  rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
}
const rule = sel => rules.get(sel) || "";
const eff = (sel, prop) => { // 有效值：层叠后最后一处声明
  const ds = [...rule(sel).matchAll(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)", "g"))];
  return ds.length ? ds[ds.length - 1][1].trim() : "";
};
const GUARD = ":not(:disabled):not([disabled]):hover";

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 1. 默认态：浅色雾蓝灰底 + 边框 + pointer，尺寸与基线一致
check("默认态 .btn：surface 令牌底/border 边框/cursor:pointer/现行 padding 与字号行高",
  ["var(--surface-1)", "var(--surface-2)"].includes(eff(".btn", "background")) &&
  eff(".btn", "border") === "1px solid var(--border)" &&
  eff(".btn", "cursor") === "pointer" &&
  eff(".btn", "padding") === "6px 14px" &&
  eff(".btn", "font-size") === "13.5px" &&
  eff(".btn", "line-height") === "1.45");

// 2. 悬停态：可见但克制——底色切已有雾蓝灰令牌 --border，边框/字色 accent
check("悬停态 .btn：底色 accent-soft 令牌族 + accent 边框/字色",
  ["var(--accent-softer)", "var(--accent-soft)", "var(--border)"].includes(eff(".btn" + GUARD, "background")) &&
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
check("变体 small：padding/字号与基线一致",
  eff(".btn--small", "padding") === "3px 10px" &&
  ["var(--fs-note)", "12px"].includes(eff(".btn--small", "font-size")));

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
  .map(([, b]) => b).join(";").replace(/box-shadow:[^;]+/g, "");
check("按钮规则不新增配色：无 hex/rgba/hsla/black 字面量，只用已有令牌",
  btnBodies.length > 0 &&
  !/#[0-9a-fA-F]{3,8}\b/.test(btnBodies) &&
  !/rgba?\(|hsla?\(/.test(btnBodies) &&
  !/\bblack\b/.test(btnBodies));

// 11. 键盘焦点环：.btn:focus-visible 与既有 fold-toggle/input 焦点环同口径且未破坏
check("键盘焦点环：.btn:focus-visible accent 描边，既有焦点规则保留",
  rule(".btn:focus-visible").includes("outline:2px solid var(--accent)") &&
  rule(".btn:focus-visible").includes("outline-offset:2px") &&
  rule(".fold-toggle:focus-visible").includes("outline:2px solid var(--accent)") &&
  (css.includes("input:focus,select:focus,textarea:focus") || css.includes("input:not(.cmdk-input):focus-visible,select:focus-visible,textarea:focus-visible")));

// 12. link-button 同口径：悬停守卫 + 禁用降不透明度/not-allowed
check("link-button：悬停守卫下划线，禁用 opacity:.5/cursor:not-allowed",
  rule(".link-button" + GUARD).includes("text-decoration:underline") &&
  rule(".link-button:disabled,.link-button[disabled]").includes("opacity:.5") &&
  rule(".link-button:disabled,.link-button[disabled]").includes("cursor:not-allowed"));

// 13. 页面高度不增（结构性）：按钮规则不新增 height/margin，尺寸声明与基线一致
check("高度不增（结构）：.btn/.btn--small 无 height/margin 声明，尺寸不变",
  !/(^|;)\s*(height|margin)/.test(rule(".btn")) &&
  !/(^|;)\s*(height|margin)/.test(rule(".btn--small")) &&
  eff(".btn", "padding") === "6px 14px" &&
  eff(".btn--small", "padding") === "3px 10px");

// 14. 三态过渡克制：.btn 有 background/border/color 过渡（无尺寸动画）
check("三态过渡：.btn transition 只含颜色/不透明度，不含尺寸属性",
  eff(".btn", "transition").includes("background-color") &&
  !/(width|height|padding|margin)/.test(eff(".btn", "transition")));

// 15. 负面/边界：悬停不改尺寸、默认非 primary 不冒充 accent 底、焦点环不许抹掉
check("负面：各变体悬停规则不含 padding/margin/height/font-size（不增高不跳动）",
  [".btn", ".btn--primary", ".btn--danger", ".btn--ok"].every(v =>
    !/(padding|margin|height|font-size)\s*:/.test(rule(v + GUARD))));
check("负面：默认 .btn 不是 accent 实心底（只有 primary 是）",
  eff(".btn", "background") !== "var(--accent)" && eff(".btn--primary", "background") === "var(--accent)");
check("负面：.btn:focus-visible 不许 outline:none/0",
  !/outline\s*:\s*(none|0)\b/.test(rule(".btn:focus-visible")));
check("边界：禁用态不透明度在 (0,1) 且 cursor 非 pointer",
  (() => { const o = parseFloat(eff(".btn:disabled", "opacity"));
    return o > 0 && o < 1 && eff(".btn:disabled", "cursor") === "not-allowed"; })());

// 19. 内联 JS 可编译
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
