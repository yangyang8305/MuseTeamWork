// #1422 重写 test_console_table_rows_864.mjs（B 类 11）。
// 规格（#864 表格行高与斑马纹全站统一，不变量口径）：
// data/kv 表 th/td 上下内边距对称且四者一致、
// line-height 四者一致；文件行与 usage 表行高同理
// 对称且 line-height 与表格一致；斑马纹与悬停底色
// 不同且悬停规则在斑马纹之后（同特异性后者胜），
// .is-new 语义底色在文件行斑马纹之后且不同；表头
// 不折行；行底色只用令牌/transparent，不写死十六
// 进制色。判定按 CSS 级联取最后一条声明（后覆写胜）。
// 原测试绑 console-v112.html 历史文件名、8px/1.55/
// 令牌名/十六进制集合精确值，且拼接同选择器规则后
// 取首条声明——后覆写规则被无视（对 v191 仍报 8px
// 通过，实为已覆写为 9px）。本重写只断言统一性
// 不变量与级联次序，不绑具体像素/令牌名。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console.html not found; set CONSOLE_HTML");
}
// 解析样式规则，保留次序；同选择器同属性取最后一条（级联）。
function parseCss(html) {
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/\s+/g, " ");
    if (sel) rules.push({ sel, body: m[2] });
  }
  const decl = (sel, prop) => {
    let val = null;
    for (const r of rules) {
      if (r.sel !== sel) continue;
      const m = r.body.match(
        new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
      if (m) val = m[1].trim();
    }
    return val;
  };
  const lastIndex = (sel) => {
    let idx = -1;
    rules.forEach((r, i) => { if (r.sel === sel) idx = i; });
    return idx;
  };
  return { rules, decl, lastIndex };
}
const pad4 = (v) => {
  if (!v) return null;
  const p = v.split(/\s+/);
  if (p.length === 1) return [p[0], p[0], p[0], p[0]];
  if (p.length === 2) return [p[0], p[1], p[0], p[1]];
  if (p.length === 3) return [p[0], p[1], p[2], p[1]];
  return p.slice(0, 4);
};
const html = loadHtml();
const { decl, lastIndex } = parseCss(html);
const CELLS = ["table.data-table th", "table.data-table td",
  "table.kv-table th", "table.kv-table td"];
const vertPad = (sel) => {
  const p = pad4(decl(sel, "padding"));
  assert.ok(p, sel + " 应有 padding");
  assert.equal(p[0], p[2], sel + " 上下内边距应对称");
  return p[0];
};

test("data/kv 表 th/td 行高统一：上下内边距与 line-height 一致", () => {
  const pads = CELLS.map(vertPad);
  assert.ok(pads.every((p) => p === pads[0]),
    "四者上下内边距应一致，实为 " + pads.join("/"));
  const lhs = CELLS.map((s) => decl(s, "line-height"));
  assert.ok(lhs.every((v) => v && v === lhs[0]),
    "四者 line-height 应一致且显式，实为 " + lhs.join("/"));
});

test("文件行/usage 表：内边距对称，line-height 与表格一致", () => {
  vertPad(".file-row");
  const usage = ".table-scroll table.data-table.data-table--usage th," +
    ".table-scroll table.data-table.data-table--usage td";
  vertPad(usage);
  const tableLh = decl("table.data-table td", "line-height");
  assert.equal(decl(".file-row", "line-height"), tableLh);
  assert.equal(decl(usage, "line-height"), tableLh);
});

test("斑马纹/悬停/is-new：底色不同且后者规则在后（级联优先）", () => {
  const pairs = [
    ["table.data-table tr:nth-child(even) td",
     "table.data-table tr.is-clickable:hover td"],
    [".file-row:nth-child(even)", ".file-row:hover"],
    [".file-row:nth-child(even)", ".file-row.is-new"],
  ];
  for (const [base, over] of pairs) {
    const b = decl(base, "background"), o = decl(over, "background");
    assert.ok(b && o, base + " / " + over + " 应有 background");
    assert.notEqual(o, b, over + " 底色应与 " + base + " 不同");
    assert.ok(lastIndex(over) > lastIndex(base) && lastIndex(base) >= 0,
      over + " 应在 " + base + " 之后");
  }
});

test("表头不折行且有字重；行底色只用令牌/transparent 不写死色值", () => {
  for (const s of ["table.data-table th", "table.kv-table th"]) {
    assert.equal(decl(s, "white-space"), "nowrap", s);
    assert.ok(decl(s, "font-weight"), s + " 应有 font-weight");
  }
  const rowSels = ["table.data-table tr:nth-child(even) td",
    "table.data-table tr.is-clickable:hover td",
    ".file-row:nth-child(even)", ".file-row:hover", ".file-row.is-new"];
  for (const s of rowSels) {
    const bg = decl(s, "background");
    assert.ok(bg === "transparent" || /^var\(--[\w-]+\)$/.test(bg),
      s + " 底色应为令牌/transparent，实为 " + bg);
  }
});

test("级联解析负面/边界：后覆写胜首条，padding 简写展开正确", () => {
  const syn = parseCss("<style>" +
    "td{padding:8px 12px;line-height:1.5}" +
    "td{padding:9px 12px}" +
    ".x{padding:1px 2px 3px}</style>");
  assert.equal(syn.decl("td", "padding"), "9px 12px");
  assert.equal(syn.decl("td", "line-height"), "1.5");
  assert.equal(syn.decl(".missing", "padding"), null);
  assert.deepEqual(pad4(syn.decl(".x", "padding")),
    ["1px", "2px", "3px", "2px"]);
  assert.deepEqual(pad4("4px"), ["4px", "4px", "4px", "4px"]);
  assert.equal(pad4(null), null);
});

test("内联 JS 可编译且样式/脚本段存在", () => {
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]).filter((s) => s.trim());
  assert.ok(scripts.length > 0, "应有内联脚本");
  for (const s of scripts) new vm.Script(s);
  assert.ok(/<style[^>]*>/.test(html), "应有样式段");
});
