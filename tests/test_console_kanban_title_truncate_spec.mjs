// #1313 重写 tests/test_console_kanban_title_truncate.mjs（B 类，src_asserts 21）。
// 规格（#756）：看板任务卡片长标题单行截断加省略号，悬停 title 属性
// 显示完整标题（#id＋全文）；截断只压标题，徽章/改派按钮不参与压缩；
// 标题含引号等特殊字符不得冲破 title 属性；项目页相关任务同款；
// 结果区多行 clamp 与 meta 换行不被截断改动。原测试对 v191 8/8 绿，
// 但除沙箱实跑 taskLine 一项外，逐字断言模板字符串、CSS 声明文本与
// esc 源码字面量，属性换序/声明换序即红，属变更探测器。本重写实跑
// taskLine 与 loadProject（桩 apiFetch/DOM 出口），CSS 按选择器语义
// 解析有效声明（合并同选择器多规则、后写覆盖），期望手算构造
// （新长标题、注入样本），不抄实现输出，不绑历史文件名。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML, process.env.CONSOLE_UI_HTML,
    path.join(HERE, "..", "console", "console.html"),
    path.join(HERE, "..", "console-v191.html"),
    path.join(HERE, "console-v191.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
const html = loadHtml();
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  const asyncStart = src.indexOf(`async function ${name}(`);
  const s = asyncStart >= 0 && (start < 0 || asyncStart < start) ? asyncStart : start;
  assert.ok(s >= 0, `函数 ${name} 应存在`);
  let i = src.indexOf("{", s), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(s, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `常量 ${name} 应存在`);
  let depth = 0, seenBrace = false;
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") { depth++; seenBrace = true; }
    else if (src[i] === "}") depth--;
    else if (src[i] === ";" && depth === 0) return src.slice(start, i + 1);
    if (seenBrace && depth === 0 && src[i] === "}") {
      return src.slice(start, src.indexOf(";", i) + 1);
    }
  }
  throw new Error(`常量 ${name} 抽取失败`);
}
const esc = new Function(extractConst(html, "esc") + "; return esc;")();

// CSS 语义解析：收集全部 <style>，按选择器合并声明（后写覆盖先写）。
function effectiveDecls(selector) {
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const decls = {};
  for (const m of styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1].split(",").map((s) => s.trim());
    if (!sels.includes(selector)) continue;
    for (const d of m[2].split(";")) {
      const idx = d.indexOf(":");
      if (idx > 0) decls[d.slice(0, idx).trim()] = d.slice(idx + 1).trim();
    }
  }
  return decls;
}

const LONG = "新构造的超长任务标题".repeat(8); // 80 字，远超单行
assert.ok([...LONG].length >= 60);

function makeTaskLine(autoIds = new Set()) {
  return new Function("avatarHtml", "autoReassignedIds", "bdBulkSelected", "hl",
    [extractConst(html, "esc"), extractFn(html, "taskLine"), "return taskLine;"].join("\n"))(
    () => '<span class="avatar"></span>', autoIds, new Set(), (t) => esc(t));
}

test("渲染：长标题全文同时进 title 属性与可见文本，卡片可点开", () => {
  const taskLine = makeTaskLine();
  const out = taskLine({ id: 4242, title: LONG, assignee: "alpha" }, "指派 alpha", undefined, true);
  assert.ok(out.includes(`title="#4242 ${LONG}"`), "悬停应见完整标题");
  assert.ok(out.includes(`>#4242 ${LONG}</span>`), "可见文本不预截断（截断靠 CSS）");
  assert.ok(out.includes('data-task="4242"'), "卡片保留任务 id 可点开");
  assert.ok(out.includes('data-reassign="4242"'), "改派入口保留");
  const short = taskLine({ id: 7, title: "短活", assignee: "alpha" }, "指派 alpha", undefined, false);
  assert.ok(short.includes('title="#7 短活"') && short.includes(">#7 短活</span>"), "短标题照常");
  assert.ok(!short.includes("data-reassign"), "未要求改派不渲染改派按钮");
});

test("负面：标题含引号/标签/& 全转义，不冲破 title 属性", () => {
  const taskLine = makeTaskLine();
  const evil = 'a"b<c>&\'d';
  const out = taskLine({ id: 9, title: evil, assignee: "beta" }, "指派 beta", undefined, false);
  const hand = "a&quot;b&lt;c&gt;&amp;&#39;d"; // 手算转义
  assert.ok(out.includes(`title="#9 ${hand}"`), "title 属性内手算转义");
  assert.ok(out.includes(`>#9 ${hand}</span>`), "可见文本手算转义");
  assert.ok(!out.includes("<c>"), "原始标签不得落地");
  const empty = taskLine({ id: 10, title: "", assignee: "beta" }, "指派 beta", undefined, false);
  assert.ok(empty.includes('title="#10 "'), "空标题不崩");
});

test("回归：自动改派徽章与结果区渲染不受截断影响", () => {
  const taskLine = makeTaskLine(new Set([55]));
  const out = taskLine({ id: 55, title: LONG, assignee: "gamma" }, "指派 gamma", "结果文本", true);
  assert.ok(out.includes("已自动改派"), "徽章照常");
  assert.ok(out.includes("结果文本"), "结果区照常");
});

test("CSS 语义：标题单行省略四件套、只压标题、结果 clamp 与 meta 换行保留", () => {
  const t = effectiveDecls(".task-card__title .t");
  assert.equal(t["white-space"], "nowrap", "单行");
  assert.equal(t["overflow"], "hidden", "溢出隐藏");
  assert.equal(t["text-overflow"], "ellipsis", "省略号");
  assert.equal(t["min-width"], "0", "flex 内可收缩到 0");
  assert.notEqual(t["overflow-wrap"], "anywhere", "不得多行换行");
  assert.equal(effectiveDecls(".task-card__title")["display"], "flex", "标题行横排");
  assert.equal(effectiveDecls(".task-card__title .btn")["flex-shrink"], "0", "改派按钮不压缩");
  assert.equal(effectiveDecls(".task-card__title .badge")["flex-shrink"], "0", "徽章不压缩");
  assert.equal(effectiveDecls(".task-card__result")["-webkit-line-clamp"], "3", "结果仍 3 行 clamp");
  assert.equal(effectiveDecls(".task-card__meta")["flex-wrap"], "wrap", "meta 仍可换行");
});

test("结合：项目页相关任务长标题同款 title 全文，空项目不崩", async () => {
  const els = {};
  const mk = () => ({ innerHTML: "", querySelectorAll: () => [] });
  const $ = (id) => (els[id] ??= mk());
  const payload = { files: [], messages: [],
    tasks: [{ id: 3131, title: LONG, status: "queued", assignee: "alpha",
              createdAt: "2027-01-15T03:00:00Z", result: null }] };
  const loadProject = new Function("$", "apiFetch", "emptyStateHtml", "jst",
    "urgencyBadge", "showErrorState", "preview", "showTask",
    [extractConst(html, "esc"), extractConst(html, "fmtNum"),
     extractConst(html, "fmtBytes"), extractFn(html, "loadProject"),
     "return loadProject;"].join("\n"))(
    $, async () => ({ ok: true, json: async () => payload }),
    () => "<empty>", () => "2027-01-15 12:00", () => "", () => {}, () => {}, () => {});
  await loadProject("demo");
  assert.ok(els.project.innerHTML.includes(`title="#3131 ${LONG}"`),
    "项目页悬停见完整标题");
  assert.ok(els.project.innerHTML.includes(`>#3131 ${LONG}</span>`),
    "项目页可见文本不预截断");
  await loadProject("");
  assert.ok(els.project.innerHTML.includes("<empty>"), "未选项目显空状态不崩");
});
