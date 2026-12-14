// #1276 重写 tests/test_console_channels_ui_712.mjs（B 类，src_asserts 41）。
// 规格（#712 频道发送）：广播全体 invite 为空、指定成员按逗号拆分
// 去空白；缺频道名/标题/正文或指定成员为空必须拒绝且不出确认框；
// 合法输入先出确认摘要（转义）再发送；频道列表空态与转义。原测试
// 钉死基线 sha256 与 id/data 字面量，换基线即红。本重写抽现行
// console 频道函数 + 桩 DOM 实跑构造输入，期望由规格推导。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console-v191.html"),
    path.join(HERE, "..", "console", "console.html"),
    path.join(HERE, "console-v191.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
function makeUi() {
  const html = loadHtml();
  const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
  assert.ok(escLine, "esc 应存在");
  const els = {};
  const el = (id) => els[id] ||= { value: "", checked: false,
    innerHTML: "", textContent: "", hidden: true,
    querySelectorAll: () => [] };
  const code = [escLine,
    "let chSendPending = null; let chChannels = []; let chSelected = '';",
    "const selectChannel = () => {};",
    extractFn(html, "renderChannelList"),
    extractFn(html, "buildChannelSend"),
    extractFn(html, "validateChannelSend"),
    extractFn(html, "previewChannelSend"),
    "return { buildChannelSend, validateChannelSend, previewChannelSend," +
    " renderChannelList, setChannels: c => { chChannels = c; } };",
  ].join("\n");
  const api = new Function("$", code)(el);
  return { els, el, ...api };
}
function fill(ui, { name = "频道甲", title = "议题乙", body = "正文丙",
  some = false, invite = "" } = {}) {
  ui.el("ch-new-name").value = name;
  ui.el("ch-new-title").value = title;
  ui.el("ch-new-body").value = body;
  ui.el("ch-invite-some").checked = some;
  ui.el("ch-new-invite").value = invite;
}

test("发送组装：广播 invite 空；指定成员逗号拆分去空白去空项", () => {
  const ui = makeUi();
  fill(ui);
  assert.deepEqual(ui.buildChannelSend(),
    { name: "频道甲", title: "议题乙", body: "正文丙", invite: [], mode: "all" });
  fill(ui, { some: true, invite: " worker-01, worker-02， ,worker-03 " });
  const p = ui.buildChannelSend();
  assert.equal(p.mode, "some");
  assert.deepEqual(p.invite, ["worker-01", "worker-02", "worker-03"]);
});

test("校验负面：缺名/标题/正文/指定成员为空逐项拒绝", () => {
  const ui = makeUi();
  const base = { name: "n", title: "t", body: "b", invite: [], mode: "all" };
  assert.equal(ui.validateChannelSend(base), "");
  assert.ok(ui.validateChannelSend({ ...base, name: "" }));
  assert.ok(ui.validateChannelSend({ ...base, title: "" }));
  assert.ok(ui.validateChannelSend({ ...base, body: "" }));
  assert.ok(ui.validateChannelSend({ ...base, mode: "some", invite: [] }));
  assert.equal(ui.validateChannelSend(
    { ...base, mode: "some", invite: ["worker-01"] }), "");
});

test("确认流：非法不出确认框；合法出摘要且转义", () => {
  const ui = makeUi();
  fill(ui, { name: "  " });
  ui.previewChannelSend();
  assert.equal(ui.el("ch-new-confirm").hidden, true);
  assert.ok(ui.el("ch-new-receipt").textContent.length > 0);
  fill(ui, { title: "<b>议题</b>" });
  ui.previewChannelSend();
  assert.equal(ui.el("ch-new-confirm").hidden, false);
  const sum = ui.el("ch-new-confirm-summary").innerHTML;
  assert.ok(sum.includes("&lt;b&gt;议题&lt;/b&gt;"), "标题转义");
  assert.ok(!sum.includes("<b>议题</b>"));
  assert.ok(sum.includes("广播全体"));
});

test("频道列表：空态、条数、频道名转义", () => {
  const ui = makeUi();
  ui.setChannels([]);
  ui.renderChannelList();
  assert.ok(ui.el("ch-list").innerHTML.includes("暂无频道"));
  ui.setChannels([{ name: "<x>", count: 3 }, { name: "乙", count: 0 }]);
  ui.renderChannelList();
  const out = ui.el("ch-list").innerHTML;
  assert.ok(out.includes("&lt;x&gt;") && !out.includes("<strong>#<x>"));
  assert.ok(out.includes("3 条") && out.includes("0 条"));
});
