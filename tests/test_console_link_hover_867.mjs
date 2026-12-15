// 任务 #867：可点文本悬停反馈统一。
// 用法：node tests/test_console_link_hover_867.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v112 基线路径可做对照（应至少 3 项失败）。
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

// 全站实际存在的可点文本选择器（无 .link 类、无页签文字类；
// .crumb a 与 .diag-snap-row__dl 均为 <a>，由 a 规则覆盖）。
const BASE_SELS = ["a", ".link-button", ".member-card__name",
  ".fold-toggle__label", ".exc-row__label"];
const HOVER_SELS = [
  'a:not([aria-disabled="true"]):hover',
  ".link-button:not(:disabled):not([disabled]):hover",
  '.member-card__name:not([aria-disabled="true"]):hover',
  ".fold-toggle:not(:disabled):not([disabled]):hover .fold-toggle__label",
  '.exc-row:not([aria-disabled="true"]):hover .exc-row__label',
];

// 悬停一致：同一颜色令牌 + 同一下划线
check("各可点文本悬停颜色一致（均为 var(--accent)）",
  HOVER_SELS.every(s => decl(s, "color") === "var(--accent)"));
check("各可点文本悬停下划线一致（均为 underline）",
  HOVER_SELS.every(s => decl(s, "text-decoration") === "underline"));
check("悬停规则只动颜色与下划线（无底色/内边距/字号，不增高）",
  HOVER_SELS.every(s => {
    const props = [...rule(s).matchAll(/(?:^|;)\s*([a-z-]+)\s*:/g)].map(m => m[1]);
    return props.length > 0 && props.every(p => p === "color" || p === "text-decoration");
  }));

// 基态一致：无下划线（链接不再靠浏览器默认下划线，与按钮型文本一致）
check("各可点文本基态下划线一致（均为 none）",
  BASE_SELS.every(s => decl(s, "text-decoration") === "none"));
check("链接基态颜色为 var(--accent)（.crumb a/.diag-snap-row__dl 同享）",
  decl("a", "color") === "var(--accent)" && decl(".crumb a", "cursor") === "pointer");
check("无 .crumb a/.diag-snap-row__dl 专属悬停规则（统一走 a 悬停）",
  ![...rules.keys()].some(s => /(\.crumb a|\.diag-snap-row__dl)[^{]*:hover/.test(s)));

// 过渡一致：color .15s ease，与 .btn 既有过渡时长一致
check("各可点文本过渡一致（均为 color .15s ease）",
  BASE_SELS.every(s => decl(s, "transition") === "color .15s ease"));
check("过渡时长与 .btn 一致（.15s ease）",
  (decl(".btn", "transition") || "").includes("color .15s ease") &&
  BASE_SELS.every(s => (decl(s, "transition") || "").includes(".15s ease")));

// 禁用态无悬停：按钮型以 :not(:disabled):not([disabled]) 守卫，
// 非按钮型以 :not([aria-disabled="true"]) 守卫，且无未守卫的同类悬停规则
check("按钮型可点文本悬停带禁用守卫（.link-button/.fold-toggle）",
  HOVER_SELS[1].includes(":not(:disabled):not([disabled])") &&
  HOVER_SELS[3].includes(":not(:disabled):not([disabled])") &&
  decl(HOVER_SELS[1], "text-decoration") === "underline" &&
  decl(HOVER_SELS[3], "text-decoration") === "underline");
check("非按钮型可点文本悬停带 aria-disabled 守卫（a/成员名/异常行标签）",
  [HOVER_SELS[0], HOVER_SELS[2], HOVER_SELS[4]]
    .every(s => s.includes(':not([aria-disabled="true"])') &&
      decl(s, "text-decoration") === "underline"));
check("无未守卫的可点文本悬停规则（旧 .member-card__name:hover 等已清除）",
  ![...rules.keys()].some(s =>
    ["a:hover", ".link-button:hover", ".member-card__name:hover",
     ".fold-toggle:hover .fold-toggle__label",
     ".exc-row:hover .exc-row__label"].includes(s)));
check("禁用态样式保留（.link-button 禁用半透明+not-allowed，a aria-disabled not-allowed）",
  decl(".link-button:disabled,.link-button[disabled]", "opacity") === ".5" &&
  decl(".link-button:disabled,.link-button[disabled]", "cursor") === "not-allowed" &&
  decl('a[aria-disabled="true"]', "cursor") === "not-allowed");

// 全扫描：text-decoration 只出现在统一集合内，取值只有 none/underline
const EXTRA_HOVER = [".fm-name:hover", ".ws-clean-top__row:hover .ws-clean-top__name"];
check("新增可点文本悬停同口径（文件管理 .fm-name/清理榜名称：accent+underline）",
  EXTRA_HOVER.every(sel => decl(sel, "color") === "var(--accent)" &&
    decl(sel, "text-decoration") === "underline"));
check("新增可点文本基态不冒充链接（.fm-name 中性字色+pointer，清理榜名称无下划线）",
  decl(".fm-name", "color") === "var(--text-1)" &&
  decl(".fm-name", "cursor") === "pointer" &&
  decl(".ws-clean-top__name", "text-decoration") === null);
check("负面-悬停不增高（新增悬停规则亦只动颜色与下划线）",
  EXTRA_HOVER.every(sel => {
    const props = [...rule(sel).matchAll(/(?:^|;)\s*([a-z-]+)\s*:/g)].map(m => m[1]);
    return props.length > 0 && props.every(p => p === "color" || p === "text-decoration");
  }));
check("全站 text-decoration 只在统一集合内（基态 none/悬停 underline，含新增可点文本与 .fm-actions .btn）",
  [...rules.entries()].every(([sel, body]) => {
    const m = body.match(/(?:^|;)\s*text-decoration\s*:\s*([^;]+)/);
    if (!m) return true;
    if (BASE_SELS.includes(sel) || sel === ".fm-actions .btn") return m[1].trim() === "none";
    if (HOVER_SELS.includes(sel) || EXTRA_HOVER.includes(sel)) return m[1].trim() === "underline";
    return false;
  }));
check("边界-全站 text-decoration 取值只有 none/underline（无 line-through 等异类）",
  [...rules.values()].every(body => {
    const m = body.match(/(?:^|;)\s*text-decoration\s*:\s*([^;]+)/);
    return !m || ["none", "underline"].includes(m[1].trim());
  }));

// 无新配色：CSS 十六进制色值集合不超出基线令牌集合
const HEX_EXEMPT = sel => sel === ":root" || sel.includes(".is-scrollable") || sel.includes(".is-at-end") ||
  sel.startsWith(".auth-modal") || sel.startsWith(".term-out") || sel === ".kpi-card.is-warn";
const strayHex = [...rules.entries()].filter(([sel, body]) =>
  !HEX_EXEMPT(sel) && /#[0-9a-fA-F]{3,8}\b/.test(body)).map(([sel]) => sel);
check("无新配色：组件规则十六进制色值只在令牌/既有例外内（" + strayHex.join(",") + "）",
  strayHex.length === 0);
check("令牌本身未改（--accent）", css.includes("--accent:#3f6188"));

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
