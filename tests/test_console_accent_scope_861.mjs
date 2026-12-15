// 任务 #861：强调色 var(--accent) 使用范围收敛（只用于可点元素与关键数字）。
// 用法：node tests/test_console_accent_scope_861.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v110 基线路径可做对照（应至少 3 项失败）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console", "console.html");
const html = readFileSync(target, "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n");
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

const rules = new Map();
for (const m of cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (sel) rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
}
const rule = sel => {
  let out = rules.get(sel) || "";
  for (const [k, v] of rules) {
    if (k !== sel && k.split(",").map(x => x.trim()).includes(sel)) out += ";" + v;
  }
  return out;
};

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 保留处：可点元素仍 accent
check("保留-链接 a 仍 accent", rule("a").includes("color:var(--accent)"));
check("保留-导航选中 .nav-item.is-active 仍 accent 字色+指示条",
  rule(".nav-item.is-active").includes("color:var(--accent)") &&
  rule(".nav-item.is-active").includes("box-shadow:inset 3px 0 0 var(--accent)"));
check("保留-按钮 primary/悬停仍 accent",
  rule(".btn--primary").includes("background:var(--accent)") &&
  rule(".btn:not(:disabled):not([disabled]):hover").includes("border-color:var(--accent)"));
check("保留-chip 选中态 .chip.is-on 仍 accent 底",
  rule(".chip.is-on").includes("background:var(--accent)"));
check("保留-焦点环（btn/fold-toggle/表单）仍 accent（选择器合并写法亦认）",
  rule(".btn:focus-visible").includes("outline:2px solid var(--accent)") &&
  rule(".fold-toggle:focus-visible").includes("outline:2px solid var(--accent)") &&
  rule("select:focus-visible").includes("outline:2px solid var(--accent)"));
check("负面-焦点环不许被 outline:none 抹掉（:focus-visible 规则内）",
  ![...rules.entries()].some(([sel, body]) =>
    sel.includes(":focus-visible") && /outline\s*:\s*none/.test(body)));
check("保留-可点行/成员名/link-button 仍 accent",
  rule(".task-card:hover").includes("border-color:var(--accent)") &&
  rule(".member-card__name").includes("color:var(--accent)") &&
  rule(".member-card__name").includes("cursor:pointer") &&
  rule(".link-button").includes("color:var(--accent)"));
// 保留处：关键数字
check("保留-看板计数 .board-column__count 仍 accent（关键数字）",
  rule(".board-column__count").includes("color:var(--accent)"));
check("保留-用量条 .meter>i 仍 accent（关键指标可视化）",
  rule(".meter>i").includes("background:var(--accent)"));

// 收敛处：不再 accent，改已有中性/语义令牌
check("收敛-静态标签 .badge--accent 只用 accent-soft 底+accent 字（现行设计层），不许实心 accent 底冒充可点",
  rule(".badge--accent").includes("background:var(--accent-soft)") &&
  rule(".badge--accent").includes("color:var(--accent)") &&
  !/background:\s*var\(--accent\)/.test(rule(".badge--accent")));
check("负面-语义标签 badge--ok/warn/bad 不沾 accent（语义色不被强调色污染）",
  [".badge--ok", ".badge--warn", ".badge--bad"].every(sel =>
    rule(sel) && !rule(sel).includes("var(--accent)")));
check("文件图标 .file-icon 按 #1053 主色描边（color accent 供 currentColor，16px 对齐）",
  rule(".file-icon").includes("color:var(--accent)") &&
  rule(".file-icon svg").includes("width:16px") &&
  rule(".file-icon svg").includes("height:16px"));
check("收敛-通知边线改 --text-3、警告级别改语义 --warn-ink，均无 accent",
  rule(".notice:not(.notice--critical)").includes("border-left-color:var(--text-3)") &&
  !rule(".notice:not(.notice--critical)").includes("var(--accent)") &&
  rule(".notice--warning .notice-level").includes("color:var(--warn-ink)") &&
  !rule(".notice--warning .notice-level").includes("var(--accent)"));
check("收敛-空态装饰图标 .empty-state__icon 改 --text-2 且无 accent",
  rule(".empty-state__icon").includes("color:var(--text-2)") &&
  !rule(".empty-state__icon").includes("var(--accent)"));
check("收敛-搜索高亮 mark.hl 改 --text-1 且无 accent，--border 底保留",
  rule("mark.hl").includes("color:var(--text-1)") &&
  rule("mark.hl").includes("background:var(--border)") &&
  !rule("mark.hl").includes("var(--accent)"));
check("收敛-静态装饰集合不沾 accent（空态图标/通知边线/搜索高亮/语义标签）",
  [".empty-state__icon", ".notice:not(.notice--critical)", "mark.hl",
   ".badge--ok", ".badge--warn", ".badge--bad"].every(sel =>
    !rule(sel).includes("var(--accent)")));
check("边界-accent 令牌族齐全（--accent/--accent-soft/--accent-ink 均有定义）",
  /--accent\s*:/.test(css) && /--accent-soft\s*:/.test(css) && /--accent-ink\s*:/.test(css));

// 无新配色：CSS 中十六进制色值集合不超出基线令牌集合
// 色值纪律：十六进制只许出现在 :root 令牌定义，或既有例外（滚动遮罩 #000、
// 登录弹窗遗留、终端主题、kpi 警告底）；组件规则应走 var() 令牌，不许随手加新色。
const HEX_EXEMPT = sel => sel === ":root" || sel.includes(".is-scrollable") || sel.includes(".is-at-end") ||
  sel.startsWith(".auth-modal") || sel.startsWith(".term-out") || sel === ".kpi-card.is-warn";
const strayHex = [...rules.entries()].filter(([sel, body]) =>
  !HEX_EXEMPT(sel) && /#[0-9a-fA-F]{3,8}\b/.test(body)).map(([sel]) => sel);
check("无新配色：组件规则十六进制色值只在令牌/既有例外内（" + strayHex.join(",") + "）",
  strayHex.length === 0);
check("强调色令牌本身未改 --accent:#3f6188", css.includes("--accent:#3f6188"));

// 高度/布局结构不变（关键尺寸声明与基线一致）
check("高度结构不变：top-bar 56px/content padding 24px/空态图标 64px/badge 行高 20px",
  rule(".top-bar").includes("height:56px") &&
  rule(".content").includes("padding:24px 24px 24px") &&
  rule(".empty-state__icon").includes("width:64px") &&
  rule(".empty-state__icon").includes("height:64px") &&
  rule(".badge").includes("line-height:20px") &&
  rule("mark.hl").includes("padding:0 1px"));

// 内联 JS 可编译
let jsOk = true, jsCount = 0;
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  if (!m[1].trim()) continue;
  jsCount++;
  try { new vm.Script(m[1]); } catch { jsOk = false; }
}
check(`内联 JS 可编译（${jsCount} 段）`, jsOk && jsCount > 0);

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
