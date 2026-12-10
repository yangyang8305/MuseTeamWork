// check829.mjs — 读 ui-design.md 附录 JSON，与 console-v102.html 实际引用数逐项核对。
// 用法：node check829.mjs <ui-design.md> <console-v102.html>
// 全过 exit 0；任一不一致 exit 1 并打印差异。
import fs from "node:fs";
const [docPath, htmlPath] = process.argv.slice(2);
if (!docPath || !htmlPath) {
  console.error("用法：node check829.mjs <ui-design.md> <console-v102.html>");
  process.exit(2);
}
const doc = fs.readFileSync(docPath, "utf8");
const html = fs.readFileSync(htmlPath, "utf8");
const m = doc.match(/```json\n([\s\S]*?)\n```/);
if (!m) { console.error("附录 JSON 代码块未找到"); process.exit(1); }
const appendix = JSON.parse(m[1]);
const failures = [];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const countVar = (name) => (html.match(new RegExp("var\\(" + esc(name) + "\\)", "g")) || []).length;
const root = html.slice(html.indexOf(":root{"), html.indexOf("}", html.indexOf(":root{")));
for (const t of appendix.tokens.colors) {
  const def = root.match(new RegExp(esc(t.name) + "\\s*:\\s*([^;}]+)"));
  if (!def) failures.push(`${t.name}：:root 里未定义`);
  else if (def[1].trim() !== t.value) failures.push(`${t.name}：值不一致，附录 ${t.value}，实际 ${def[1].trim()}`);
  const actual = countVar(t.name);
  if (actual !== t.refs) failures.push(`${t.name}：引用数不一致，附录 ${t.refs}，实际 ${actual}`);
}
const total = appendix.tokens.colors.reduce((s, t) => s + countVar(t.name), 0)
  + countVar("--radius-card") + countVar("--radius-ctl") + countVar("--font");
if (total !== appendix.totals.varRefs)
  failures.push(`var() 引用总数不一致，附录 ${appendix.totals.varRefs}，实际 ${total}`);
if (appendix.tokens.colors.length !== appendix.totals.colorTokens)
  failures.push("颜色令牌数与 totals.colorTokens 不一致");
const style = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
for (const s of appendix.tokens.font.sizes) {
  const actual = (style.match(new RegExp("font-size:" + s.size, "g")) || []).length;
  if (actual !== s.refs) failures.push(`字号 ${s.size}：引用数不一致，附录 ${s.refs}，实际 ${actual}`);
}
for (const c of appendix.components) {
  const cls = c.class.split(",")[0].trim().replace(/^\./, "");
  if (cls && !html.includes(cls)) failures.push(`组件 ${c.name}：class ${c.class} 在 console.html 里未出现`);
}
if (failures.length) { console.error("校验失败（" + failures.length + " 项）：\n" + failures.join("\n")); process.exit(1); }
console.log(`校验通过：${appendix.tokens.colors.length} 个颜色令牌、var() 引用 ${appendix.totals.varRefs} 次、`
  + `${appendix.tokens.font.sizes.length} 档字号、${appendix.components.length} 个组件全部一致。`);
