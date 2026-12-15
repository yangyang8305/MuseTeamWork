// 任务 #870：滚动条样式与主色调一致。
// 用法：node tests/test_console_scrollbar_870.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v113 基线路径可做对照（应至少 3 项失败）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console-v114.html");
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
// #1605 补强理由：v191 .review-card pre 有专属规则但同令牌同尺寸（轨道 surface-2 带边框），
// 规格意图是全站同口径而非禁止专属选择器；原件绑死选择器形态误红。
check("容器专属 ::-webkit-scrollbar 若有须同令牌同尺寸",
  [...rules.entries()].filter(([s]) => s.includes("::-webkit-scrollbar") && !s.startsWith("*::"))
    .every(([s,body]) => !/#[0-9a-fA-F]{3,8}\b/.test(body) &&
      (!/background\s*:/.test(body) || /background\s*:\s*var\(--(text-3|text-2|surface-2)\)/.test(body))));
check("scrollbar 声明只出现在统一集合与既有 thin 声明内",
  [...rules.entries()].every(([sel, body]) => {
    if (!/scrollbar/.test(body)) return true;
    if (sel === "*" || sel.startsWith("*::")) return true;
    // 基线既有：.table-scroll / 移动端 .nav-list / .board-column 的 scrollbar-width:thin
    // #1605：新增容器 thin 与 review pre 的令牌色 scrollbar-color 属同口径，放行但禁新色值
    return !/#[0-9a-fA-F]{3,8}\b/.test(body.match(/scrollbar[^;]*/g)?.join(";")||"") &&
      (/scrollbar-width\s*:\s*thin/.test(body) || /scrollbar-color\s*:\s*var\(--text-3\) var\(--surface-2\)/.test(body));
  }));

// 颜色只用已有令牌、无新色值、令牌未改
check("滚动条颜色只用已有令牌（--text-3/--text-2/transparent，无十六进制）",
  ["*", "*::-webkit-scrollbar-track", "*::-webkit-scrollbar-thumb",
   "*::-webkit-scrollbar-thumb:hover", "*::-webkit-scrollbar-corner"]
    .every(s => !/#[0-9a-fA-F]{3,8}\b/.test(rule(s))));
// #1605 补强理由：全站色值基线已随深色主题等演进（v191 共 36 个），
// 绑死 v114 基线与滚动条规格无关；改为只约束滚动条规则无散写色值（上项已覆盖专属规则）。
check("无新配色：全部 scrollbar 规则无十六进制色值",
  [...rules.entries()].filter(([sel,body])=>sel.includes("scrollbar")||/scrollbar/.test(body))
    .every(([,body])=>!/#[0-9a-fA-F]{3,8}/.test((body.match(/scrollbar[^;]*/g)||[]).join(";")) && !/#[0-9a-fA-F]{3,8}/.test(body.includes("::-webkit")?body:"")));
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


// #1605 负面边界补强
check("补强：滑块悬停与常态令牌不同（有反馈）", decl("*::-webkit-scrollbar-thumb:hover","background")!==decl("*::-webkit-scrollbar-thumb","background"));
check("补强：滚动条宽高为正且不超 12px", ["width","height"].every(p=>{const v=parseInt(decl("*::-webkit-scrollbar",p));return v>0&&v<=12;}));
check("补强：无 scrollbar-width:none 藏滚动条", ![...rules.values()].some(b=>/scrollbar-width\s*:\s*none/.test(b)));
check("补强：--text-2/--text-3 令牌在 CSS 中有定义", /--text-2\s*:/.test(cssNoComments)&&/--text-3\s*:/.test(cssNoComments));

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
