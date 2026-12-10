# 任务 #829：ui-design.md 机器可读令牌附录

只改 `docs/ui-design.md`（基线：共享区 `docs/ui-design.md.b64`，解码后 15115 字节，#816 交付版）。不部署。

## 做法

文档末尾追加“附录 A：机器可读令牌与组件清单（v102）”一个 JSON 代码块；**正文其余内容一字不动**（diff 只加附录，构建脚本已校验新文件以原文开头、新增部分只在末尾）。

附录取值以现网 `console-v102.html`（233847 字节，共享区 `console-v102.html.b64`）为准：

- **颜色令牌 20 个**：`:root` 里定义的全部颜色令牌（正文 v99 表里的 12 个之外，v102 新增 `--shell`、`--accent-ink`、`--ok-bg`、`--ok-ink`、`--warn-bg`、`--warn-ink`、`--bad-bg`、`--bad-ink` 共 8 个；附录 `note` 字段写明了这一差异）。
- **圆角**：`--radius-card: 12px`、`--radius-ctl: 8px`，另加字面量 `999px`（徽标全圆）、`50%`（圆形）。
- **字体**：`--font` 字体栈；字号三档 12/14/16。
- **间距**：主档 4/8/12/16/24/32（32px 未在样式中出现，属规范档位、实现未用）。
- **组件 17 个**：名称、用途、所在页（`class` 均在 `console-v102.html` 里实际出现；页名用 `data-pane` 的页标识，全站外壳/全站另标）。

## 计数方法

- 令牌 `refs`：`var(--令牌)` 在 `console-v102.html` 全文出现的次数（`grep -o` 逐个计数求和）。
- `totals.varRefs`：全部 23 个 `:root` 令牌的 `var()` 引用数之和，本次为 **204**。
- 字号 `refs`：`font-size:<n>px` 在 `<style>` 内出现的次数（12px×24、14px×23、16px×11）。
- 间距 `refs`：该数值（如 `8px`）在 `<style>` 内出现的次数（全部属性，不只 padding/margin/gap；如 `8px`×97）。
- 组件：`class` 字符串在 `console-v102.html` 里出现即算存在。

## 示例断言：读附录做令牌一致性校验

把下面脚本存为 `check829.mjs`，在放有 `ui-design.md`（本任务交付版）与 `console-v102.html`（v102 现网版）的目录运行：

```js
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
```

本次实测结果：`校验通过：20 个颜色令牌、var() 引用 204 次、3 档字号、17 个组件全部一致。`

## 验收对照

- 附录 JSON 可解析：构建脚本解析通过，示例断言解析通过。
- 令牌数与 console.html 实际引用数一致：20 个颜色令牌逐项核对值与引用数，总数 204 次一致。
- 正文其余内容不动：diff 只加附录（构建脚本断言新文件以原文开头）。
- 示例断言：见上，实测通过。
