// 任务 #873：清理计划控制台只读预览。
// 用法：node tests/test_console_cleanup_preview_873.mjs [console.html 路径]
// 缺省测仓库 ../console.html（现行版，#1015 改指；原缺省 console-v115.html 已删）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console", "console.html");
const html = readFileSync(target, "utf8");

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 提取纯函数块，用桩 esc/jst/fmtBytes 运行（与页面同名函数等价口径）
const m = html.match(/\/\* cleanup-plan-873:start \*\/([\s\S]*?)\/\* cleanup-plan-873:end \*\//);
check("存在 cleanup-plan-873 纯函数块", !!m);
let api = null;
if (m) {
  const ctx = {
    esc: s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])),
    jst: iso => iso ? "JST(" + iso + ")" : "—",
    fmtBytes: n => n < 1024 ? n + " B" : (n / 1024).toFixed(1) + " KB",
  };
  vm.createContext(ctx);
  vm.runInContext(m[1] + "\nthis.__api = { cleanupPlanSummary, cleanupPlanHtml, CLEANUP_PLAN_PATHS };", ctx);
  api = ctx.__api;
}
check("纯函数可运行", !!api);

// 桩计划：字段与 #859 root_cleanup_plan.py 输出一致
const plan = {
  generated_at: "2026-12-10T15:54:24Z",
  candidate_count: 378,
  candidate_bytes: 10604807,
  by_category: {
    "expired-baseline": { count: 29, bytes: 10590528 },
    "smoke-old": { count: 265, bytes: 14279 },
    "old-task-dir": { count: 84, bytes: 0 },
  },
  candidates: [],
};
const sum = api && api.cleanupPlanSummary(plan);
check("候选总数与文件一致", !!sum && sum.count === 378);
check("总字节与文件一致", !!sum && sum.bytes === 10604807);
check("三类计数与文件逐项一致", !!sum &&
  sum.cats.map(c => c.key + ":" + c.count + ":" + c.bytes).join("|") ===
  "expired-baseline:29:10590528|smoke-old:265:14279|old-task-dir:84:0");
check("生成时间取 generated_at", !!sum && sum.generatedAt === "2026-12-10T15:54:24Z");

const out = api ? api.cleanupPlanHtml(plan) : "";
check("渲染含候选总数与原始总字节", out.includes("候选总数 378") && out.includes("10604807 字节"));
check("渲染含三类计数", out.includes(">29<") && out.includes(">265<") && out.includes(">84<"));
check("渲染含生成时间", out.includes("2026-12-10T15:54:24Z"));
check("渲染无删除/执行按钮", !/<button/i.test(out) && !/删除|执行清理|确认清理/.test(out));

// 缺失/坏数据 → 无计划，不抛错
check("null 计划显示无计划", !!api && api.cleanupPlanHtml(null).includes("无计划"));
check("空对象显示无计划", !!api && api.cleanupPlanHtml({}).includes("无计划"));
check("非对象显示无计划", !!api && api.cleanupPlanHtml("x").includes("无计划"));

// by_category 缺失时由 candidates 推导三类
const derived = api && api.cleanupPlanSummary({
  generated_at: "2026-12-11T00:00:00Z",
  candidates: [
    { path: "a", category: "smoke-old", bytes: 10 },
    { path: "b", category: "smoke-old", bytes: 5 },
    { path: "c", category: "old-task-dir", bytes: 0 },
  ],
});
check("无汇总字段时由 candidates 推导", !!derived && derived.count === 3 && derived.bytes === 15 &&
  derived.cats[1].count === 2 && derived.cats[1].bytes === 15 && derived.cats[2].count === 1);

// 页面结构与接线
check("工作区页有只读预览区", html.includes('id="ws-cleanup-preview"') && html.includes('id="ws-cleanup-plan"'));
check("预览区标题标明只读", html.includes("清理计划（只读预览）"));
const section = (html.match(/id="ws-cleanup-preview"[\s\S]*?<\/section>/) || [""])[0];
check("预览区 HTML 无按钮", !!section && !/<button/i.test(section));
check("经现有 /api/ws/file 读计划", /loadWsCleanupPlan[\s\S]{0,600}\/api\/ws\/file\?path=/.test(html));
check("计划路径含根目录与 task-859 交付目录", !!api &&
  api.CLEANUP_PLAN_PATHS.includes("root-cleanup-plan-live.json") &&
  api.CLEANUP_PLAN_PATHS.includes("task-859/root-cleanup-plan-live.json"));
check("切到工作区页触发加载", html.includes("loadWsCleanupPlan()"));
check("加载失败兜底显示无计划", /loadWsCleanupPlan[\s\S]{0,900}无计划/.test(html));
check("不新造服务端接口（无 cleanup-plan 接口）", !html.includes("/api/ws/cleanup-plan") && !html.includes("/api/cleanup-plan"));

// 内联 JS 可编译
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]).filter(s => s.trim());
let compiles = scripts.length > 0;
for (const s of scripts) { try { new vm.Script(s); } catch { compiles = false; } }
check("内联 JS 可编译（" + scripts.length + " 段）", compiles);

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
