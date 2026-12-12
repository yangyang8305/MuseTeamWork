// 任务 #861：强调色 var(--accent) 使用范围收敛（只用于可点元素与关键数字）。
// 用法：node tests/test_console_accent_scope_861.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v110 基线路径可做对照（应至少 3 项失败）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, '..', 'console', 'console.html');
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
// #1007 同步 v144：设计刷新后 .badge--accent 用 accent-soft 底+accent 字（后置规则生效）
check("静态标签 .badge--accent 为 accent-soft 底+accent 字（v144 设计刷新）",
  rule(".badge--accent").includes("background:var(--accent-soft);color:var(--accent)"));
check("收敛-装饰图标 .file-icon 改 --text-2 且无 accent",
  rule(".file-icon").includes("color:var(--text-2)") &&
  !rule(".file-icon").includes("var(--accent)"));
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
check("总量：CSS（去注释）var(--accent) 使用处 <=45（v144 实测 45，含文件管理/终端新页签）",
  (cssNoComments.match(/var\(--accent\)/g) || []).length <= 45);

// 无新配色：CSS 中十六进制色值集合不超出基线令牌集合
// #1007 同步：v144 现网色值快照（含终端深色区），新增色值仍会红
const BASE_HEX = new Set(["#000","#111418","#1f2833","#222","#242b34","#2f6b4f","#33587f","#3e7a5f","#3f6188","#54657a","#5f6d7e","#7e8fa3","#8a6420","#8b96a5","#8fd0ff","#9c4234","#9fb2c8","#a87f35","#ac4b3e","#ccc","#d7e0ea","#d8e0ea","#dbe1e9","#e3ebf4","#e4eaf1","#edf0f4","#eef1f5","#eef3f9","#f2f5f8","#f3f5f7","#f7f9fb","#fcfdfe","#fdfaf3","#ff9d9d","#fff","#ffffff"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为 v144 快照已有", [...hexes].every(h => BASE_HEX.has(h)));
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
