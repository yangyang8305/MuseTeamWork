// #1346 重写 tests/test_console_cleanup_preview_873.mjs
// （B 类，src_asserts 17）。
// 规格（#873）：清理计划只读预览——汇总候选总数/总字节/三类
// 计数/生成时间；无汇总字段时由 candidates 推导；缺失/坏数据
// 显示无计划不抛错；渲染只读（无删除/执行按钮）。原测试缺省
// 绑 console-v115 历史文件、抽取漏 fmtNum 依赖（对 v191
// ReferenceError exit 1），且含页面 id/接线源码断言；本重写
// 补齐桩依赖、只测汇总与渲染规格。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html，tests/ 下直接可跑。）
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
  throw new Error("console html not found; set CONSOLE_HTML");
}
const html = loadHtml();
const m = html.match(
  /\/\* cleanup-plan-873:start \*\/([\s\S]*?)\/\* cleanup-plan-873:end \*\//);
assert.ok(m, "cleanup-plan 纯函数块应存在");
const ctx = {
  esc: (s) => String(s ?? "").replace(/[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])),
  jst: (iso) => iso ? "JST(" + iso + ")" : "—",
  fmtBytes: (n) => n + " B",
  fmtNum: (n) => String(n),
};
vm.createContext(ctx);
vm.runInContext(m[1] +
  "\nthis.__api = { cleanupPlanSummary, cleanupPlanHtml };", ctx);
const api = ctx.__api;
const plan = { generated_at: "2027-01-01T00:00:00Z",
  candidate_count: 10, candidate_bytes: 1000,
  by_category: { "expired-baseline": { count: 2, bytes: 900 },
    "smoke-old": { count: 5, bytes: 100 },
    "old-task-dir": { count: 3, bytes: 0 } }, candidates: [] };

test("汇总：总数/总字节/三类计数/生成时间如实反映", () => {
  const s = api.cleanupPlanSummary(plan);
  assert.equal(s.count, 10); assert.equal(s.bytes, 1000);
  assert.equal(s.generatedAt, "2027-01-01T00:00:00Z");
  const byKey = Object.fromEntries(s.cats.map((c) => [c.key, c]));
  assert.equal(byKey["expired-baseline"].count, 2);
  assert.equal(byKey["smoke-old"].bytes, 100);
  assert.equal(byKey["old-task-dir"].count, 3);
  assert.equal(s.cats.reduce((a, c) => a + c.count, 0), s.count);
});

test("渲染只读：含总数/字节/生成时间，无按钮无执行入口", () => {
  const out = api.cleanupPlanHtml(plan);
  assert.match(out, /10/); assert.match(out, /1000/);
  assert.ok(out.includes("2027-01-01T00:00:00Z"));
  assert.doesNotMatch(out, /<button/i);
  assert.doesNotMatch(out, /执行清理|确认清理/);
});

test("无汇总字段时由 candidates 推导，未知类别不计入三类", () => {
  const s = api.cleanupPlanSummary({ candidates: [
    { path: "a", category: "smoke-old", bytes: 10 },
    { path: "b", category: "smoke-old", bytes: 5 },
    { path: "c", category: "old-task-dir", bytes: 0 },
    { path: "d", category: "unknown-x", bytes: 7 },
  ] });
  assert.equal(s.count, 4);
  const byKey = Object.fromEntries(s.cats.map((c) => [c.key, c]));
  assert.equal(byKey["smoke-old"].count, 2);
  assert.equal(byKey["smoke-old"].bytes, 15);
  assert.equal(byKey["old-task-dir"].count, 1);
});

test("负面：缺失/坏数据/非对象显示无计划不抛错", () => {
  for (const bad of [null, undefined, {}, "x", 42, []]) {
    assert.doesNotThrow(() => api.cleanupPlanHtml(bad));
    assert.match(api.cleanupPlanHtml(bad), /无计划/, String(bad));
  }
  assert.equal(api.cleanupPlanSummary(null), null);
});

test("边界：零候选计划汇总为零，负字节不放大总数", () => {
  const zero = api.cleanupPlanSummary(
    { candidate_count: 0, candidate_bytes: 0, by_category: {} });
  assert.equal(zero.count, 0); assert.equal(zero.bytes, 0);
  const s = api.cleanupPlanSummary({ candidates: [
    { category: "smoke-old", bytes: -50 },
    { category: "smoke-old", bytes: "x" },
  ] });
  assert.ok(s.bytes >= 0, `字节不应为负：${s.bytes}`);
});
