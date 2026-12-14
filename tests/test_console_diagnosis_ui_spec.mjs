// #1272 重写 tests/test_console_diagnosis_ui.mjs（B 类，源码断言 49 处）。
// 规格（#342 诊断快照抽屉）：快照九项字段齐全渲染；最近事件/心跳采样/
// 未完成任务按实际条数全量渲染并标计数；空数组显示空态不崩；缺字段
// 显示占位不崩；所有外部文本 HTML 转义。原测试含大量源码字符串断言
// 与 v23 diff 范围比对（基线演进即红）。本重写只抽被测渲染函数实跑
// 构造数据，期望由构造推导（条数=输入长度、转义=规格），不抄输出。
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
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
function loadRenderer() {
  const html = loadHtml();
  const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
  assert.ok(escLine, "esc 应存在");
  // jst/secs 用确定性桩：本件测渲染规格，不测时间格式（另有专测）。
  const code = [escLine,
    "const jst = iso => 'T[' + iso + ']';",
    "const secs = n => n + '秒';",
    extractFn(html, "zhSummary"),
    extractFn(html, "diagSnapshotHtml"),
    "return diagSnapshotHtml;"].join("\n");
  return new Function(code)();
}
const count = (s, sub) => s.split(sub).length - 1;

test("九项字段与三组条数按构造渲染", () => {
  const render = loadRenderer();
  const evs = Array.from({ length: 3 }, (_, i) => ({
    at: "2026-01-01T00:00:0" + i + "Z", actor: "worker-0" + i,
    summary: "事件甲" + i, type: "x" }));
  const beats = [{ at: "2026-01-01T00:01:00Z", name: "worker-01",
    lastSeenAt: "2026-01-01T00:00:30Z" }];
  const opens = [{ id: 41, title: "待办甲" }, { id: 42, title: "待办乙" }];
  const out = render({ at: "2026-01-01T00:02:00Z", agent: "worker-01",
    taskId: 41, trigger: "member-silent", silentSeconds: 3720,
    lastSeen: "2026-01-01T00:00:30Z", to: "worker-02", newTaskId: 43,
    reason: "静默改派", recentEvents: evs, heartbeatTail: beats,
    openTasks: opens });
  for (const v of ["worker-01", "#41", "member-silent", "3720秒",
    "worker-02", "#43", "静默改派"]) assert.ok(out.includes(v), v);
  assert.ok(out.includes("最近事件（3 条）"));
  assert.ok(out.includes("心跳采样（1 条）"));
  assert.ok(out.includes("未完成任务（2 个）"));
  for (const e of evs) assert.ok(out.includes(e.summary), e.summary);
  assert.equal(count(out, "待办"), 2);
});

test("空数组与缺字段：空态在位、不崩、占位显示", () => {
  const render = loadRenderer();
  const out = render({ recentEvents: [], heartbeatTail: [], openTasks: [] });
  assert.ok(out.includes("最近事件（0 条）"));
  assert.ok(out.includes("心跳采样（0 条）"));
  assert.ok(out.includes("—"), "缺字段应占位");
  const out2 = render({}); // 三组字段全缺也不崩
  assert.ok(out2.includes("（0 条）"));
});

test("负面：外部文本必须转义，不得原样注入 HTML", () => {
  const render = loadRenderer();
  const evil = '<script>alert(1)</script>';
  const out = render({ agent: evil, reason: evil,
    recentEvents: [{ at: "2026-01-01T00:00:00Z", actor: evil,
      summary: evil, type: "x" }],
    heartbeatTail: [], openTasks: [{ id: 1, title: evil }] });
  assert.ok(!out.includes(evil), "原始注入串不得出现");
  assert.ok(out.includes("&lt;script&gt;"), "应转义");
});

test("边界：单条事件计数为 1，不多不少", () => {
  const render = loadRenderer();
  const out = render({ recentEvents: [{ at: "2026-01-01T00:00:00Z",
    actor: "a", summary: "唯一事件", type: "x" }],
    heartbeatTail: [], openTasks: [] });
  assert.equal(count(out, "唯一事件"), 1);
  assert.ok(out.includes("最近事件（1 条）"));
});
