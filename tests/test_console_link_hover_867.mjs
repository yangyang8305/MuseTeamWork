// 任务 #867：可点文本悬停反馈统一。
// 用法：node tests/test_console_link_hover_867.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传 v112 基线路径可做对照（应至少 3 项失败）。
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
check("全站 text-decoration 只在统一集合内（基态 none/悬停 underline）",
  [...rules.entries()].every(([sel, body]) => {
    const m = body.match(/(?:^|;)\s*text-decoration\s*:\s*([^;]+)/);
    if (!m) return true;
    if (BASE_SELS.includes(sel)) return m[1].trim() === "none";
    if (HOVER_SELS.includes(sel)) return m[1].trim() === "underline";
    // #1007 同步 v144 文件管理新页签：文件名悬停同口径 underline、操作区按钮基态 none
    if (sel === ".fm-name:hover") return m[1].trim() === "underline";
    if (sel === ".fm-actions .btn") return m[1].trim() === "none";
    // #1089 同步 v163 清理卡目录行：悬停同口径 accent+underline
    if (sel === ".ws-clean-top__row:hover .ws-clean-top__name") return m[1].trim() === "underline";
    return false;
  }));

// 无新配色：CSS 十六进制色值集合不超出基线令牌集合
// #1007 同步：v144 现网色值快照（含终端深色区），新增色值仍会红
const BASE_HEX = new Set(["#000","#111418","#1f2833","#222","#242b34","#2f6b4f","#33587f","#3e7a5f","#3f6188","#54657a","#5f6d7e","#7e8fa3","#8a6420","#8b96a5","#8fd0ff","#9c4234","#9fb2c8","#a87f35","#ac4b3e","#ccc","#d7e0ea","#d8e0ea","#dbe1e9","#e3ebf4","#e4eaf1","#edf0f4","#eef1f5","#eef3f9","#f2f5f8","#f3f5f7","#f7f9fb","#fcfdfe","#fdfaf3","#ff9d9d","#fff","#ffffff"]);
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为 v144 快照已有", [...hexes].every(h => BASE_HEX.has(h)));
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
