// #1343 重写 tests/test_console_danger_confirm_995.mjs
// （B 类，src_asserts 18）。
// 规格（#995）：危险写操作确认摘要统一拼装——含动作、对象号与
// 标题、后果、不可逆点，并写明取消则不发请求/审计无新记录；
// 无标题用占位、超长标题截断、批量逐项列对象。原测试后半为
// 源码正则断言各入口调用点/守卫位置/裸 confirm 计数（对 v191
// 31/31 过，脆在实现文本）；本重写只测摘要拼装规格。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html，tests/ 下直接可跑。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
const html = loadHtml();
function extractFn(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = html.indexOf("{", start), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === "{") depth++;
    else if (html[i] === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
const { dangerTitle, dangerConfirmText } = new Function(
  extractFn("dangerTitle") + "\n" + extractFn("dangerConfirmText") +
  "\nreturn { dangerTitle, dangerConfirmText };")();
const base = { action: "驳回", id: 42, title: "示例任务",
  consequence: "记为已驳回。", irreversible: "无撤销入口。" };

test("单对象摘要：动作/对象号/标题/后果/不可逆点/取消说明齐全", () => {
  const t = dangerConfirmText(base);
  assert.match(t, /驳回/);
  assert.ok(t.includes("#42") && t.includes("示例任务"));
  assert.ok(t.includes("记为已驳回") && t.includes("无撤销入口"));
  assert.match(t, /取消/); assert.match(t, /不发请求/);
  assert.match(t, /审计无新记录/);
});

test("无标题/空白/空值归一为占位，仍含对象号", () => {
  for (const title of ["", "   ", null, undefined]) {
    const t = dangerConfirmText({ ...base, title });
    assert.ok(t.includes("#42"), String(title));
    assert.match(t, /无标题/);
  }
  assert.match(dangerTitle("  "), /无标题/);
  assert.equal(dangerTitle("  甲  "), "甲", "标题去首尾空白");
});

test("超长标题截断：摘要总长受控且带省略号", () => {
  const t = dangerConfirmText({ ...base, title: "长".repeat(500) });
  assert.ok(t.length < 300, `总长 ${t.length} 应受控`);
  assert.ok(t.includes("…"));
  assert.ok(t.includes("#42"), "截断不丢对象号");
});

test("批量摘要逐项列对象号与标题，含无标题项", () => {
  const t = dangerConfirmText({ action: "批量驳回",
    items: [{ id: 1, title: "甲" }, { id: 2, title: "" },
      { id: 3, title: "丙" }],
    consequence: "c。", irreversible: "i。" });
  for (const s of ["#1", "甲", "#2", "#3", "丙"]) assert.ok(t.includes(s), s);
  assert.match(t, /无标题/);
  assert.match(t, /不发请求/);
});

test("边界：空批量/缺字段不抛错，仍给出可读摘要", () => {
  const empty = dangerConfirmText({ action: "批量取消", items: [],
    consequence: "c。", irreversible: "i。" });
  assert.match(empty, /批量取消/);
  assert.doesNotThrow(() => dangerConfirmText({ action: "放行" }));
  assert.doesNotThrow(() => dangerTitle(undefined));
});
