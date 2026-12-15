// #1426 重写 test_console_task_copy_ref_957.mjs（B 类 4）。
// 规格（#957 任务详情一键复制引用）：引用纯文本为
// 「#任务号 标题（状态，成员）」，状态/成员取记录原值
// 不翻译，标题原样保留特殊字符；成员缺 assignee 时
// 回退 claimedBy，再缺为空。剪贴板成功写入逐字文本
// 并轻提示、回退框隐藏；被拒或不可用时不报错、不丢
// 内容：回退框显示逐字文本、聚焦选中、提示手动复制。
// 按钮为全站 .btn、提示区 role=status aria-live、
// 回退框 readonly 且初始 hidden、复制行可换行可收缩、
// 颜色只用语义令牌不散写十六进制。
// 原测试 18 项对 console-v191 全过，但 4 处源码文本
// 断言绑死精确串/令牌名 --ok-ink/属性次序（如
// id="task-copy-ref">复制引用</button>、onclick 精确串、
// 正则 \n\} 截函数），改名/调序即假红，且未测
// assignee 回退与 msg/box 缺失负面。本重写按规格
// 行为与不变量断言，不绑令牌名/属性次序。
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
const HTML = loadHtml();
function extractFunction(src, name) {
  const m = new RegExp(`(?:async\\s+)?function ${name}\\s*\\(`).exec(src);
  assert.ok(m, `找不到 function ${name}`);
  let i = src.indexOf("{", m.index), depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}" && --depth === 0) return src.slice(m.index, j + 1);
  }
  throw new Error(name + " 花括号不配对");
}
function makeEnv(clipboard, { withEls = true } = {}) {
  const els = withEls ? {
    "task-copy-ref-msg": { textContent: "" },
    "task-copy-ref-text": {
      hidden: false, value: "", focused: false, selected: false,
      focus() { this.focused = true; },
      select() { this.selected = true; },
    },
  } : {};
  const ctx = {
    console,
    $: (id) => els[id] || null,
    navigator: clipboard === undefined ? {} : { clipboard },
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractFunction(HTML, "taskCopyRefText"),
    extractFunction(HTML, "copyTaskRef"),
    "globalThis.__api = { taskCopyRefText, copyTaskRef };",
  ].join("\n"), ctx);
  return { els, ...ctx.__api };
}
const TASK = { id: 957, title: "标题", status: "claimed", assignee: "worker-01" };
const TEXT = "#957 标题（claimed，worker-01）"; // 按规格手写

test("引用文本格式：任务号/标题/状态/成员原值不翻译", () => {
  const { taskCopyRefText } = makeEnv(undefined);
  assert.equal(taskCopyRefText(TASK), TEXT);
  assert.equal(
    taskCopyRefText({ id: 3, title: "t", status: "queued", assignee: "chovy" }),
    "#3 t（queued，chovy）");
  assert.equal(
    taskCopyRefText({ id: 0, title: "", status: "done", assignee: "w" }),
    "#0 （done，w）"); // 边界：号 0、空标题不崩
});

test("成员回退 claimedBy 再回退空；标题特殊字符原样保留", () => {
  const { taskCopyRefText } = makeEnv(undefined);
  assert.equal(
    taskCopyRefText({ id: 9, title: "x", status: "claimed", claimedBy: "worker-02" }),
    "#9 x（claimed，worker-02）");
  assert.equal(
    taskCopyRefText({ id: 9, title: "x", status: "queued" }),
    "#9 x（queued，）");
  const weird = 'a<b> & "c" （x，y） #tag';
  assert.equal(
    taskCopyRefText({ id: 12, title: weird, status: "done", assignee: "worker-02" }),
    `#12 ${weird}（done，worker-02）`);
});

test("剪贴板成功：逐字写入、轻提示、回退框隐藏", async () => {
  let written = null;
  const env = makeEnv({ writeText: async (s) => { written = s; } });
  await env.copyTaskRef(TASK);
  assert.equal(written, TEXT);
  assert.ok(env.els["task-copy-ref-msg"].textContent.length > 0,
    "成功应有轻提示");
  assert.equal(env.els["task-copy-ref-text"].hidden, true);
});

test("剪贴板被拒：回退框显示逐字文本、聚焦选中、提示手动", async () => {
  const env = makeEnv({
    writeText: async () => { throw new Error("denied"); },
  });
  await env.copyTaskRef(TASK); // 不许抛
  const box = env.els["task-copy-ref-text"];
  assert.equal(box.hidden, false);
  assert.equal(box.value, TEXT);
  assert.equal(box.focused, true);
  assert.equal(box.selected, true);
  assert.match(env.els["task-copy-ref-msg"].textContent, /手动复制/);
});

test("剪贴板不可用与元素缺失负面：不报错、内容不丢", async () => {
  for (const clip of [undefined, {}, { writeText: null }]) {
    const env = makeEnv(clip);
    await env.copyTaskRef(TASK);
    assert.equal(env.els["task-copy-ref-text"].value, TEXT);
    assert.equal(env.els["task-copy-ref-text"].hidden, false);
  }
  // msg/box 不在 DOM 时成功与失败两路都不崩。
  const okEnv = makeEnv({ writeText: async () => {} }, { withEls: false });
  await okEnv.copyTaskRef(TASK);
  const badEnv = makeEnv(
    { writeText: async () => { throw new Error("x"); } }, { withEls: false });
  await badEnv.copyTaskRef(TASK);
});

test("DOM/CSS 不变量：按钮/无障碍/回退框/换行收缩/令牌色", () => {
  const btn = HTML.match(/<button[^>]*id="task-copy-ref"[^>]*>([^<]*)<\/button>/);
  assert.ok(btn, "应有复制引用按钮");
  assert.match(btn[0], /type="button"/);
  assert.match(btn[0], /class="[^"]*\bbtn\b/);
  assert.equal(btn[1].trim(), "复制引用");
  assert.match(HTML, /id="task-copy-ref-msg"[^>]*role="status"/);
  assert.match(HTML, /id="task-copy-ref-msg"[^>]*aria-live="polite"/);
  const box = HTML.match(/<input[^>]*id="task-copy-ref-text"[^>]*>/);
  assert.ok(box && /\breadonly\b/.test(box[0]) && /\bhidden\b/.test(box[0]),
    "回退框应 readonly 且初始 hidden");
  assert.match(HTML, /task-copy-ref['"]\)\.onclick\s*=/,
    "按钮应绑定点击处理");
  // 级联取最后声明：复制行 flex 可换行、回退框可收缩、
  // 提示色用 var(--*) 令牌且 copy-ref 规则无散写十六进制。
  const css = [...HTML.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((m) => ({ sel: m[1].trim(), body: m[2] }));
  const decl = (sel, prop) => {
    let v = null;
    for (const r of rules) {
      if (r.sel !== sel) continue;
      const m = r.body.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`));
      if (m) v = m[1].trim();
    }
    return v;
  };
  assert.equal(decl(".copy-ref-row", "display"), "flex");
  assert.equal(decl(".copy-ref-row", "flex-wrap"), "wrap");
  assert.equal(decl(".copy-ref-text", "min-width"), "0");
  assert.match(decl(".copy-ref-msg", "color") || "", /^var\(--[\w-]+\)$/);
  for (const r of rules) {
    if (r.sel.includes("copy-ref")) {
      assert.doesNotMatch(r.body, /#[0-9a-fA-F]{3,8}\b/,
        r.sel + " 不应散写十六进制色");
    }
  }
  const scripts = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]);
  assert.ok(scripts.length >= 1);
  for (const s of scripts) new vm.Script(s);
});
