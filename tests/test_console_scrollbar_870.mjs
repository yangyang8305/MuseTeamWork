// 任务 #870：滚动条样式与主色调一致。
// 用法：node tests/test_console_scrollbar_870.mjs [console.html 路径]
// 缺省测仓库 ../console.html（现行版，#1015 改指；原缺省 console-v114.html 已删）。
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
  if (!sel) continue;
  rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
}
const rule = sel => rules.get(sel) || "";
const decl = (sel, prop) => {
  const m = rule(sel).match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  return m ? m[1].trim() : null;
};

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// Firefox 等价规则：全站细滚动条 + 滑块/轨道同色口径
check("Firefox：* scrollbar-width 为 thin", decl("*", "scrollbar-width") === "thin");
check("Firefox：* scrollbar-color 为 var(--text-3) transparent",
  decl("*", "scrollbar-color") === "var(--text-3) transparent");

// WebKit 伪元素齐全：尺寸/轨道/滑块/悬停/拐角
check("WebKit：*::-webkit-scrollbar 宽高均为 8px（细滚动条）",
  decl("*::-webkit-scrollbar", "width") === "8px" &&
  decl("*::-webkit-scrollbar", "height") === "8px");
check("WebKit：轨道透明", decl("*::-webkit-scrollbar-track", "background") === "transparent");
check("WebKit：滑块用已有雾蓝灰令牌 var(--text-3)",
  decl("*::-webkit-scrollbar-thumb", "background") === "var(--text-3)");
check("WebKit：滑块圆角 + 透明边框收细（padding-box 裁剪）",
  decl("*::-webkit-scrollbar-thumb", "border-radius") === "999px" &&
  decl("*::-webkit-scrollbar-thumb", "border") === "2px solid transparent" &&
  decl("*::-webkit-scrollbar-thumb", "background-clip") === "padding-box");
check("WebKit：滑块悬停加深一档 var(--text-2)",
  decl("*::-webkit-scrollbar-thumb:hover", "background") === "var(--text-2)" &&
  decl("*::-webkit-scrollbar-thumb:hover", "background-clip") === "padding-box");
check("WebKit：拐角透明", decl("*::-webkit-scrollbar-corner", "background") === "transparent");

// 全站覆盖：实际存在的 overflow:auto 容器都在，靠 * 统一规则覆盖，无专属滚动条规则
const CONTAINERS = [".nav-list", ".content", ".table-scroll", "pre.plain",
  ".ws-trash-list", ".drawer-body", ".board-column", ".cmdk-list"];
check("盘点容器均存在且为 overflow auto（纵/横）",
  CONTAINERS.every(s => /overflow(-[xy])?\s*:\s*auto/.test(rule(s))));
// #1140 待审代码块横滚提示给 .review-card pre 专属细滚动条（8px/令牌色，与 * 统一口径一致），其余容器仍统一走 *
check("无容器专属 ::-webkit-scrollbar 规则（统一走 *，#1140 待审代码块除外）",
  [...rules.keys()].filter(s => s.includes("::-webkit-scrollbar"))
    .every(s => s.startsWith("*::") || s.startsWith(".review-card pre::")));
check("scrollbar 声明只出现在统一集合与既有 thin 声明内",
  [...rules.entries()].every(([sel, body]) => {
    if (!/scrollbar/.test(body)) return true;
    if (sel === "*" || sel.startsWith("*::")) return true;
    if (sel.startsWith(".review-card pre")) return true; // #1140 同上
    // 基线既有：.table-scroll / 移动端 .nav-list / .board-column 的 scrollbar-width:thin
    return /(?:^|;)\s*scrollbar-width\s*:\s*thin\s*(;|$)/.test(body) &&
      !/scrollbar-color|::-webkit-scrollbar/.test(sel + body);
  }));

// 颜色只用已有令牌、无新色值、令牌未改
check("滚动条颜色只用已有令牌（--text-3/--text-2/transparent，无十六进制）",
  ["*", "*::-webkit-scrollbar-track", "*::-webkit-scrollbar-thumb",
   "*::-webkit-scrollbar-thumb:hover", "*::-webkit-scrollbar-corner"]
    .every(s => !/#[0-9a-fA-F]{3,8}\b/.test(rule(s))));
// #1015：色值快照更新为 console-v145 现行版全集（v141-v145 设计刷新新增色值），
// 仍为精确集合：后续再引入新色值仍会红。
const BASE_HEX = new Set(["#000", "#111418", "#1f2833", "#222", "#242b34", "#2f6b4f",
  "#33587f", "#3e7a5f", "#3f6188", "#54657a", "#5f6d7e", "#7e8fa3", "#8a6420", "#8b96a5",
  "#8fd0ff", "#9c4234", "#9fb2c8", "#a87f35", "#ac4b3e", "#ccc", "#d7e0ea", "#d8e0ea",
  "#dbe1e9", "#e3ebf4", "#e4eaf1", "#edf0f4", "#eef1f5", "#eef3f9", "#f2f5f8", "#f3f5f7",
  "#f7f9fb", "#fcfdfe", "#fdfaf3", "#ff9d9d", "#fff", "#ffffff"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
check("令牌本身未改（--text-2/--text-3/--surface-2）",
  css.includes("--text-2:#5f6d7e") && css.includes("--text-3:#8b96a5") &&
  css.includes("--surface-2:#eef1f5"));

// 布局口径不变：不预留 gutter、页面高度口径不变
check("不加 scrollbar-gutter（不常驻预留槽宽，保布局尺寸）",
  !/scrollbar-gutter/.test(cssNoComments));
check("页面高度口径不变（html,body 100% / .app-shell 100dvh）",
  decl("html,body", "height") === "100%" &&
  (rule(".app-shell").includes("height:100vh") && rule(".app-shell").includes("height:100dvh")));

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
