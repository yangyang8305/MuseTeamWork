/**
 * test_console_kanban_title_truncate.mjs — #756 任务看板长标题截断＋悬停全文。
 *
 * 看板任务卡片标题过长时单行截断加省略号，悬停显示完整标题（title 属性，
 * 与 #410 #17 项目文件名单行省略同款做法）；截断不影响筛选、排序与点击；
 * 390 宽移动端同样截断、无横向溢出。
 *
 * 纯静态 + 沙箱渲染断言：不联网、不起浏览器、不动现网文件。
 * 页面文件定位：CONSOLE_UI_HTML 环境变量优先；否则按仓库布局找
 *   ../console/console.html（现行控制台源码）
 *   或交付布局的 ../task-756/console-ui-756.html.b64（base64 解码后断言）
 *   或同目录 / 上级的 console-ui-756.html（.b64）明文。
 * 真实浏览器下的截断/溢出/悬停量测见任务 README（CDP 探针 + 截图）。
 *
 * 用法：node tests/test_console_kanban_title_truncate.mjs（仓库根目录下跑）
 * 退出码：0 = 全部通过；1 = 有检查失败；2 = 找不到页面文件。
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

function loadHtml() {
  const cands = [];
  if (process.env.CONSOLE_UI_HTML) cands.push(process.env.CONSOLE_UI_HTML);
  // 候选数组（同一解析器二选一；夹具预检按组算，任一存在即通过）：
  const CANDS = [
    path.resolve(HERE, "..", "console", "console.html"),
    path.resolve(HERE, "..", "task-756", "console-ui-756.html.b64"),
    path.resolve(HERE, "..", "task-756", "console-ui-756.html"),
    path.resolve(HERE, "console-ui-756.html.b64"),
    path.resolve(HERE, "console-ui-756.html"),
    path.resolve(HERE, "..", "console-ui-756.html"),
  ];
  cands.push(...CANDS);
  for (const p of cands) {
    if (!fs.existsSync(p)) continue;
    const raw = fs.readFileSync(p);
    const text = p.endsWith(".b64")
      ? Buffer.from(raw.toString("utf8").replace(/\s+/g, ""), "base64").toString("utf8")
      : raw.toString("utf8");
    if (text.includes("task-card__title")) return { file: p, html: text };
  }
  console.error("找不到页面文件， tried: " + cands.join(", "));
  process.exit(2);
}

const { file, html } = loadHtml();
console.log("页面文件：" + file);

const LONG_TITLE =
  "这是一个超过六十字的很长很长的任务标题用来验证看板截断行为是否正常工作不会溢出换行在三列与单列下都应单行省略悬停可见全文的";
assert.ok([...LONG_TITLE].length >= 60, "测试用长标题须 ≥60 字");
const SHORT_TITLE = "短标题冒烟";

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

// 1. 标题单行省略的 CSS 四件套齐全
test("CSS：.task-card__title .t 单行省略（nowrap + hidden + ellipsis + min-width:0）", () => {
  const m = html.match(/\.task-card__title\s+\.t\{([^}]*)\}/);
  assert.ok(m, "找不到 .task-card__title .t 规则");
  const rule = m[1];
  for (const decl of ["white-space:nowrap", "overflow:hidden", "text-overflow:ellipsis", "min-width:0"]) {
    assert.ok(rule.includes(decl), "缺少声明：" + decl + "，实际规则：" + rule);
  }
  assert.ok(!rule.includes("overflow-wrap:anywhere"), "旧的多行换行声明应已去掉");
});

// 2. 标题行仍是 flex 横排（截断不破坏行结构）
test("CSS：.task-card__title 仍为 flex 横排", () => {
  const m = html.match(/\.task-card__title\{([^}]*)\}/);
  assert.ok(m && m[1].includes("display:flex"), "标题行 display:flex 丢失");
});

// 3. 徽章与改派按钮不参与压缩（只压标题）
test("CSS：标题行内的徽章与改派按钮 flex-shrink:0", () => {
  const m = html.match(/\.task-card__title\s+\.btn,\s*\.task-card__title\s+\.badge\{([^}]*)\}/);
  assert.ok(m && m[1].includes("flex-shrink:0"), "缺少徽章/按钮不压缩规则");
});

// 4. taskLine：标题 span 带完整标题的 title 属性；卡片仍可点
test("JS：taskLine 的标题 span 有完整标题 title 属性，卡片保留 data-task 与点开提示", () => {
  assert.ok(
    html.includes('<span class="t" title="#${t.id} ${esc(t.title)}">#${t.id} ${esc(t.title)}</span>'),
    "taskLine 未给标题 span 加完整标题 title 属性",
  );
  assert.ok(html.includes('class="task-card" data-task="${t.id}" title="点开看轨迹"'),
    "任务卡片的 data-task / 点开看轨迹 title 丢失");
});

// 5. 项目页任务列表同款标题 span 也带 title（共用 .t 截断样式，不留无全文的截断）
test("JS：项目页任务列表的标题 span 同样带完整标题 title 属性", () => {
  const m = html.match(/const tasksHtml = p\.tasks\.length[\s\S]{0,400}?<span class="t"[^>]*>/);
  assert.ok(m && m[0].includes('title="#${t.id} ${esc(t.title)}"'),
    "项目页任务列表标题 span 未加完整标题 title 属性");
});

// 6. esc 转义双引号（title 属性值安全）
test("JS：esc 转义双引号，标题含引号也不会冲破 title 属性", () => {
  const m = html.match(/const esc = s => [^\n]*;/);
  assert.ok(m && m[0].includes(`'"':'&quot;'`), "esc 未转义双引号");
});

// 7. 未动其他卡片样式：结果仍 clamp 3 行，meta 仍可换行
test("CSS 回归：结果区仍 3 行 clamp，meta 区仍 flex-wrap", () => {
  assert.ok(html.includes(".task-card__result{") && html.includes("-webkit-line-clamp:3"),
    "结果区 3 行 clamp 被动了");
  const m = html.match(/\.task-card__meta\{([^}]*)\}/);
  assert.ok(m && m[1].includes("flex-wrap:wrap"), "meta 区 flex-wrap 丢失");
});

// 8. 沙箱实跑 taskLine：长标题全文同时出现在 title 属性与可见文本里，短标题不受影响
test("渲染：沙箱执行 taskLine，长/短标题全文都在 title 属性与文本里", () => {
  const start = html.indexOf("function taskLine(");
  const end = html.indexOf("function reassignTargets(");
  assert.ok(start > 0 && end > start, "找不到 taskLine 源码");
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const avatarHtml = () => "";
  const autoReassignedIds = new Set();
  // #784 起 taskLine 引用页级 bdBulkSelected（多选勾选集合）；沙箱里先定义
  // 一个同名空集合再求值，否则 ReferenceError（生产页上该变量始终在位）。
  // #850 起 taskLine 引用 hl/hlQ（搜索高亮）；沙箱给同义桩（无关键词时 hl=esc）
  const hl = (text) => esc(text);
  const taskLine = new Function("esc", "avatarHtml", "autoReassignedIds", "hl",
    "var bdBulkSelected = new Set(); var hlQ = '';" + html.slice(start, end) + "; return taskLine;")(esc, avatarHtml, autoReassignedIds, hl);
  const quoted = '带"引号"的' + LONG_TITLE;
  const outLong = taskLine({ id: 999, title: quoted, assignee: "worker-02" }, "指派 worker-02", undefined, true);
  assert.ok(outLong.includes('title="#999 ' + esc(quoted) + '"'),
    "长标题的 title 属性不是全文：\n" + outLong);
  assert.ok(outLong.includes("#999 " + esc(quoted) + "</span>"),
    "长标题可见文本被改动");
  assert.ok(outLong.includes("&quot;"), "标题里的双引号未转义");
  assert.ok(outLong.includes('data-reassign="999"'), "改派按钮丢失");
  const outShort = taskLine({ id: 1000, title: SHORT_TITLE, assignee: "worker-02" }, "指派 worker-02", undefined, false);
  assert.ok(outShort.includes('title="#1000 ' + SHORT_TITLE + '"'),
    "短标题 title 属性异常");
  assert.ok(outShort.includes("#1000 " + SHORT_TITLE + "</span>"), "短标题文本异常");
  assert.ok(!outShort.includes("data-reassign"), "未要求改派时不应出现改派按钮");
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log("PASS " + name); }
  catch (e) { failed++; console.log("FAIL " + name + "\n  " + String(e.message).split("\n").join("\n  ")); }
}
console.log(`\n${tests.length - failed}/${tests.length} 通过`);
if (failed) process.exit(1);
