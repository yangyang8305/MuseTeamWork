// #1309 重写 tests/test_console_empty_state_963.mjs（B 类，src_asserts 22）。
// 规格（#963）：空状态统一模板——图标＋标题＋一句说明＋下一步动作
// （actions 可空，每项 {label, goto, primary}，goto 走全局 [data-goto]
// 跳转，目标须为真实页签）；compact 用于看板列内等窄处（更紧凑：
// 图标更小、不占满宽、只用现有令牌不散写色值）；所有插值走 esc()
// 防注入。原测试除实跑模板外，逐字断言各页调用文案、钉死调用处数
// （看板三列恰 6 处）、逐字断言 CSS 声明——文案/处数/声明换序演进
// 即红，与规格无关。本重写只实跑 emptyStateHtml 并语义解析 CSS
// 关系，期望手算构造（新标题/新动作/注入样本），不抄实现输出。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html"),
    path.join(HERE, "..", "console-v191.html"),
    path.join(HERE, "console-v191.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
const html = loadHtml();
const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
assert.ok(escLine, "esc 应存在");
const emptyStateHtml = new Function(
  escLine + "\n" + extractFn(html, "emptyStateHtml") + "; return emptyStateHtml;")();
const buttons = (s) => [...s.matchAll(/<button class="([^"]*)" data-goto="([^"]*)">([^<]*)<\/button>/g)]
  .map((m) => ({ cls: m[1], goto: m[2], label: m[3] }));

test("正常：大模板含图标/标题/说明，动作按序渲染且仅 primary 标主按钮", () => {
  const s = emptyStateHtml({ icon: "▦", title: "货架还空着", text: "上架后会出现在这里。",
    actions: [{ label: "去上架", goto: "workspace", primary: true },
              { label: "看任务", goto: "board" }] });
  assert.match(s, /class="empty-state"/);
  assert.ok(!s.includes("empty-state--compact"), "大模板不带 compact");
  assert.ok(s.includes('aria-hidden="true">▦<'), "图标装饰性隐藏于读屏");
  assert.ok(s.includes(">货架还空着<") && s.includes(">上架后会出现在这里。<"));
  assert.deepEqual(buttons(s), [
    { cls: "btn btn--primary", goto: "workspace", label: "去上架" },
    { cls: "btn", goto: "board", label: "看任务" },
  ]);
  // goto 目标必须是页面真实存在的页签，否则按钮点了没反应
  const tabs = new Set([...html.matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]));
  for (const b of buttons(s)) assert.ok(tabs.has(b.goto), `goto ${b.goto} 应为真实页签`);
});

test("边界：compact 标记、无动作不渲染动作区、空说明省略、缺省不崩", () => {
  const c = emptyStateHtml({ compact: true, title: "这一列没活", text: "派活后出现。" });
  assert.match(c, /class="empty-state empty-state--compact"/);
  assert.ok(!c.includes("empty-state__actions"), "无 actions 不渲染空动作区");
  const emptyActions = emptyStateHtml({ title: "只有标题", actions: [] });
  assert.ok(!emptyActions.includes("empty-state__actions"), "空数组同无动作");
  assert.ok(!emptyActions.includes("empty-state__text"), "无 text 省略说明段");
  for (const opts of [undefined, null, {}]) {
    const s = emptyStateHtml(opts);
    assert.match(s, /class="empty-state"/);
    assert.ok(s.includes("◎"), "缺图标给缺省图标，不留空白块");
  }
  const noTitle = emptyStateHtml({ text: "只剩说明" });
  assert.ok(noTitle.includes(">只剩说明<"), "缺标题时说明照常");
});

test("负面：标题/说明/图标/按钮文案与 goto 全部转义，注入不落地", () => {
  const s = emptyStateHtml({
    icon: "<i>x</i>", title: "<script>alert(1)</script>",
    text: `a & "b" 'c'`,
    actions: [{ label: "<点我>", goto: 'x" onmouseover="evil()' }] });
  assert.ok(!s.includes("<script>") && !s.includes("<i>x</i>"), "原始标签不得出现");
  assert.ok(s.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "标题手算转义");
  assert.ok(s.includes("a &amp; &quot;b&quot; &#39;c&#39;"), "说明手算转义");
  assert.ok(s.includes("&lt;点我&gt;"), "按钮文案转义");
  assert.ok(!s.includes('onmouseover="evil()"'), "goto 引号不得破出属性");
  assert.ok(s.includes("x&quot; onmouseover=&quot;evil()"), "goto 手算转义");
  assert.equal(buttons(s).length, 1, "注入样本仍只生成一个按钮");
});

test("回归：compact 样式语义——比大模板更紧凑且不散写色值", () => {
  const rule = (sel) => {
    const m = html.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{([^}]*)\\}"));
    assert.ok(m, `样式 ${sel} 应存在`);
    return Object.fromEntries(m[1].split(";").filter(Boolean)
      .map((d) => d.split(":").map((x) => x.trim())));
  };
  const compact = rule(".empty-state--compact");
  const compactIcon = rule(".empty-state--compact .empty-state__icon");
  const baseIcon = rule(".empty-state__icon");
  assert.equal(compact["max-width"], "none", "compact 不占满宽上限");
  const px = (v) => Number.parseFloat(v);
  assert.ok(px(compactIcon.width) < px(baseIcon.width),
    `compact 图标应小于大模板（${compactIcon.width} < ${baseIcon.width}）`);
  assert.equal(compactIcon.width, compactIcon.height, "图标保持正圆");
  for (const [sel, decls] of [["compact", compact], ["compactIcon", compactIcon]])
    for (const v of Object.values(decls))
      assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(v) && !/rgba?\(/.test(v),
        `${sel} 不散写色值，只用令牌/继承：${v}`);
});
