// 任务 #864：表格行高与斑马纹全站统一。
// 用法：node tests/test_console_table_rows_864.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html（现行版，#1019 改指；原缺省 console-v112.html 已删）。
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
const order = [];
for (const m of cssNoComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].trim().replace(/\s+/g, " ");
  if (!sel) continue;
  rules.set(sel, ((rules.get(sel) || "") + ";" + m[2].trim()));
  order.push(sel);
}
const rule = sel => rules.get(sel) || "";
const decl = (sel, prop) => {
  const m = rule(sel).match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  return m ? m[1].trim() : null;
};
// padding 简写 -> [top, right, bottom, left]
const pad4 = v => {
  if (!v) return null;
  const p = v.split(/\s+/);
  if (p.length === 1) return [p[0], p[0], p[0], p[0]];
  if (p.length === 2) return [p[0], p[1], p[0], p[1]];
  if (p.length === 3) return [p[0], p[1], p[2], p[1]];
  return p.slice(0, 4);
};

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

const CELL_SELS = [
  "table.data-table th",
  "table.data-table td",
  "table.kv-table th",
  "table.kv-table td",
  ".table-scroll table.data-table.data-table--usage th,.table-scroll table.data-table.data-table--usage td",
];

// 行高统一：各表 td/th 上下内边距一致（8px）
check("各表 td/th 上下内边距一致（均为 8px）",
  CELL_SELS.every(s => { const p = pad4(decl(s, "padding")); return p && p[0] === "8px" && p[2] === "8px"; }));
check("data-table td 内边距为统一组 8px 12px",
  decl("table.data-table td", "padding") === "8px 12px");
check("工作区文件行 .file-row 上下内边距同为 8px",
  (() => { const p = pad4(decl(".file-row", "padding")); return p && p[0] === "8px" && p[2] === "8px"; })());

// 行高统一：各表 td/th line-height 一致且显式写明（1.55，原继承 body 值）
check("各表 td/th line-height 一致且显式为 1.55",
  CELL_SELS.every(s => decl(s, "line-height") === "1.55"));
check("工作区文件行 .file-row line-height 同为 1.55",
  decl(".file-row", "line-height") === "1.55");
check("无其他 td/th 规则偏离统一行高（padding 上下/line-height 全扫描）",
  [...rules.entries()].every(([sel, body]) => {
    if (!/(^|[,\s])(td|th)([,\s.:]|$)/.test(sel)) return true;
    if (/\.badge(\s|,|$)/.test(sel)) return true; // #1093 台账窄屏徽标内距 0 6px，非单元格行高
    const pad = body.match(/(?:^|;)\s*padding\s*:\s*([^;]+)/);
    const lh = body.match(/(?:^|;)\s*line-height\s*:\s*([^;]+)/);
    const p = pad ? pad4(pad[1].trim()) : null;
    return (!p || (p[0] === "8px" && p[2] === "8px")) && (!lh || lh[1].trim() === "1.55");
  }));

// 斑马纹统一：偶数行同一浅色令牌 --surface-2
check("data-table 偶数行斑马纹为 var(--surface-2)",
  decl("table.data-table tr:nth-child(even) td", "background") === "var(--surface-2)");
check("kv-table 偶数行斑马纹为 var(--surface-2)（th/td 同色）",
  decl("table.kv-table tr:nth-child(even) th,table.kv-table tr:nth-child(even) td", "background") === "var(--surface-2)");
check("工作区文件行偶数行斑马纹为 var(--surface-2)",
  decl(".file-row:nth-child(even)", "background") === "var(--surface-2)");

// 悬停优先：悬停规则存在、与斑马纹不同令牌、且在斑马纹之后（同特异性时后者胜）
check("可点行悬停规则存在且与斑马纹不同令牌（--border）",
  decl("table.data-table tr.is-clickable:hover td", "background") === "var(--border)");
check("可点行悬停规则在斑马纹规则之后（悬停优先）",
  order.indexOf("table.data-table tr.is-clickable:hover td") >
    order.indexOf("table.data-table tr:nth-child(even) td") &&
  order.indexOf("table.data-table tr:nth-child(even) td") >= 0);
check("文件行悬停规则存在、与斑马纹不同令牌且在斑马纹之后",
  decl(".file-row:hover", "background") === "var(--border)" &&
  order.indexOf(".file-row:hover") > order.indexOf(".file-row:nth-child(even)") &&
  order.indexOf(".file-row:nth-child(even)") >= 0);
check("文件行 .is-new 语义底色在斑马纹之后（不被斑马纹盖掉）",
  decl(".file-row.is-new", "background") === "var(--ok-bg)" &&
  order.indexOf(".file-row.is-new") > order.indexOf(".file-row:nth-child(even)") &&
  order.indexOf(".file-row:nth-child(even)") >= 0);

// 表头样式保持现状（只对齐行高）：字号/字重/颜色/不折行不变
check("表头样式保持现状（data th 12px/500/--text-2/nowrap，kv th 500/nowrap）",
  decl("table.data-table th", "font-size") === "12px" &&
  decl("table.data-table th", "font-weight") === "500" &&
  decl("table.data-table th", "color") === "var(--text-2)" &&
  decl("table.data-table th", "white-space") === "nowrap" &&
  decl("table.kv-table th", "font-weight") === "500" &&
  decl("table.kv-table th", "white-space") === "nowrap");

// 无新配色：CSS 十六进制色值集合不超出基线令牌集合；斑马/悬停只用已有令牌
const BASE_HEX = new Set(["#000","#111418","#1f2833","#222","#242b34","#2f6b4f",
  "#33587f","#3e7a5f","#3f6188","#54657a","#5f6d7e","#7e8fa3","#8a6420","#8b96a5",
  "#8fd0ff","#9c4234","#9fb2c8","#a87f35","#ac4b3e","#ccc","#d7e0ea","#d8e0ea",
  "#dbe1e9","#e3ebf4","#e4eaf1","#edf0f4","#eef1f5","#eef3f9","#f2f5f8","#f3f5f7",
  "#f7f9fb","#fcfdfe","#fdfaf3","#ff9d9d","#fff","#ffffff"]); // #1019：v146 色值全集 36 个（精确集合，后续新色仍红）
const hexes = new Set([...cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0].toLowerCase()));
check("无新配色：CSS 十六进制色值均为基线已有", [...hexes].every(h => BASE_HEX.has(h)));
check("令牌本身未改（--surface-2/--border）",
  css.includes("--surface-2:#eef1f5") && css.includes("--border:#dbe1e9"));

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
