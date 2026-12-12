// 任务 #861：强调色 var(--accent) 使用范围收敛（只用于可点元素与关键数字）。
// 用法：node tests/test_console_accent_scope_861.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html（现行版，#1019 改指；原缺省 console-v111.html 已删）。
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
const rule = sel => rules.get(sel) || "";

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
// #1019：v146 焦点环改为分组选择器（btn/nav/chip/link-button/cmdk 一组，
 // 表单 :focus-visible 与 a/summary/[tabindex] 一组），仍 accent 2px。
check("保留-焦点环（btn/fold-toggle/表单）仍 accent",
  rule(".btn:focus-visible,.nav-item:focus-visible,.chip:focus-visible,.link-button:focus-visible,.cmdk-item:focus-visible").includes("outline:2px solid var(--accent)") &&
  rule(".fold-toggle:focus-visible").includes("outline:2px solid var(--accent)") &&
  rule("input:not(.cmdk-input):focus-visible,select:focus-visible,textarea:focus-visible,a:focus-visible,summary:focus-visible,[tabindex]:focus-visible").includes("outline:2px solid var(--accent)"));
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
// #1019：v146 设计刷新后置规则 .badge--accent 改 accent-soft 底+accent 字
 // （级联覆盖先前 surface-2/text-2），按现行版后置声明为准。
check("收敛-静态标签 .badge--accent 现行 accent-soft 底+accent 字（后置规则）",
  rule(".badge--accent").includes("background:var(--accent-soft)") &&
  rule(".badge--accent").lastIndexOf("color:var(--accent)") > rule(".badge--accent").lastIndexOf("color:var(--text-2)"));
// #1053：v154 文件夹图标改主色调描边（有意变更），.file-icon 现行 accent 字色。
check("收敛-装饰图标 .file-icon 现行 accent 描边（#1053 v154）",
  rule(".file-icon").includes("color:var(--accent)"));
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
// #1019：v146 实测 47；#1053 v154 文件夹图标 accent 化后实测 50，上限同步 50（后续新增仍红）。
check("收敛-总量：CSS（去注释）var(--accent) 使用处 <=50（v154 实测）",
  (cssNoComments.match(/var\(--accent\)/g) || []).length <= 50);

// 无新配色：CSS 中十六进制色值集合不超出基线令牌集合
const BASE_HEX = new Set(["#000","#111418","#1f2833","#222","#242b34","#2f6b4f",
  "#33587f","#3e7a5f","#3f6188","#54657a","#5f6d7e","#7e8fa3","#8a6420","#8b96a5",
  "#8fd0ff","#9c4234","#9fb2c8","#a87f35","#ac4b3e","#ccc","#d7e0ea","#d8e0ea",
  "#dbe1e9","#e3ebf4","#e4eaf1","#edf0f4","#eef1f5","#eef3f9","#f2f5f8","#f3f5f7",
  "#f7f9fb","#fcfdfe","#fdfaf3","#ff9d9d","#fff","#ffffff"]); // #1019：v146 色值全集 36 个（精确集合，后续新色仍红）
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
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
