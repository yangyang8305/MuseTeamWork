// test_console_dep_cooldown_910.mjs — 依赖冷却判定进控制台总览（任务 #910）。
// 抽取 console.html 中 dep-cooldown-910 纯函数块与异常区 computeExceptionZone
// 直接调用断言；不连现网、不调服务端。
// 运行：node --test tests/test_console_dep_cooldown_910.mjs
// 对 v117 基线复跑：CONSOLE_FILE=../console-v117.html node --test tests/test_console_dep_cooldown_910.mjs
// （基线无纯函数块与总览行，应多项失败。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = process.env.CONSOLE_FILE
  ? path.resolve(process.env.CONSOLE_FILE)
  : [path.join(HERE, "..", "console-v118.html"), path.join(HERE, "..", "console", "console.html"), path.join(HERE, "..", "console.html")].find(p => fs.existsSync(p));
const html = fs.readFileSync(FILE, "utf8");

function extract(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a < 0 || b < 0 || b <= a) return null;
  return html.slice(a, b);
}

let api = null;
try {
  const pure = extract("/* dep-cooldown-910:start */", "/* dep-cooldown-910:end */");
  const exc = extract("const EXC_STUCK_MS", "function excDetail");
  // #1030：#951 时间统一后纯函数块改走 fmtTimeAbs，沙箱须带上
  // 页面真实的 fmtTimeAbs 一组（抽取而非桩，同 changelog_930 #958 法）。
  const ta = html.indexOf("const fmtTimeAbs = ");
  const tb = html.indexOf("const jst = ");
  const timeHelpers = (ta >= 0 && tb > ta) ? html.slice(ta, tb) : "";
  if (pure && exc && timeHelpers) {
    api = new Function(
      timeHelpers + pure + "\n" + exc +
      "\nreturn { DEP_COOLDOWN_PATH, depCooldownModel, depCooldownParse," +
      " depCooldownLineText, depCooldownJst, computeExceptionZone, EXC_CATS };"
    )();
  }
} catch (e) { api = null; }

const need = () => assert.ok(api, "dep-cooldown-910 纯函数块缺失或无法求值");
const OK = { checkedAt: "2026-12-11T05:49:00.000Z", pendingCooldown: 1, adoptable: 3, exceptionMissingBasis: 0 };
const emptyState = { claimed: [], agents: [], done: [] };

test("待冷却 1 项：显示行三数正确且异常计数加一", () => {
  need();
  const m = api.depCooldownModel(OK);
  assert.equal(m.known, true);
  assert.equal(api.depCooldownLineText(m),
    "旧文件清理核查（2026-12-11 14:49:00 JST）：待观察 1 · 可清理 3 · 缺依据 0");
  const z0 = api.computeExceptionZone(emptyState, [], 0,
    { ...OK, pendingCooldown: 0 });
  const z1 = api.computeExceptionZone(emptyState, [], 0, OK);
  assert.equal(z1.depCooldown.count, 1);
  assert.equal(z1.total, z0.total + 1);
  assert.equal(z1.allOk, false);
});

test("全零不进异常", () => {
  need();
  const data = { ...OK, pendingCooldown: 0, adoptable: 5, exceptionMissingBasis: 0 };
  const m = api.depCooldownModel(data);
  assert.equal(m.known, true);
  assert.equal(m.exception, false);
  const z = api.computeExceptionZone(emptyState, [], 0, data);
  assert.equal(z.depCooldown.count, 0);
  assert.equal(z.total, 0);
  assert.equal(z.allOk, true);
});

test("缺依据 >0 进异常", () => {
  need();
  const data = { ...OK, pendingCooldown: 0, exceptionMissingBasis: 2 };
  const m = api.depCooldownModel(data);
  assert.equal(m.exception, true);
  assert.equal(m.exceptionCount, 2);
  const z = api.computeExceptionZone(emptyState, [], 0, data);
  assert.equal(z.depCooldown.count, 2);
  assert.equal(z.total, 2);
});

test("文件缺失（null）显示未知、不进异常", () => {
  need();
  const m = api.depCooldownModel(null);
  assert.equal(m.known, false);
  assert.equal(api.depCooldownLineText(m), "旧文件清理核查：暂无判定结果（不影响派活，核查脚本跑过后这里会显示）");
  const z = api.computeExceptionZone(emptyState, [], 0, null);
  assert.equal(z.depCooldown.count, 0);
  assert.equal(z.depCooldown.known, false);
  assert.equal(z.total, 0);
});

test("坏 JSON 显示未知", () => {
  need();
  const m = api.depCooldownParse("{not json");
  assert.equal(m.known, false);
  assert.equal(api.depCooldownLineText(m), "旧文件清理核查：暂无判定结果（不影响派活，核查脚本跑过后这里会显示）");
  assert.equal(api.depCooldownParse("").known, false);
});

test("判定时间 JST 格式化（UTC+9，含跨日）", () => {
  need();
  assert.equal(api.depCooldownJst("2026-12-11T05:49:00.000Z"), "2026-12-11 14:49:00 JST");
  assert.equal(api.depCooldownJst("2026-12-11T16:30:00.000Z"), "2026-12-12 01:30:00 JST");
  assert.equal(api.depCooldownJst("not-a-date"), null);
});

test("字段类型异常 / 缺失 / 负数 / 小数按未知", () => {
  need();
  for (const bad of [
    { ...OK, pendingCooldown: "1" },
    { ...OK, adoptable: null },
    { ...OK, exceptionMissingBasis: -1 },
    { ...OK, pendingCooldown: 1.5 },
    { pendingCooldown: 0, adoptable: 0, exceptionMissingBasis: 0 },
    { ...OK, checkedAt: 12345 },
    { ...OK, checkedAt: "garbage" },
    [], "x", 42,
  ]) {
    assert.equal(api.depCooldownModel(bad).known, false, JSON.stringify(bad));
  }
});

test("总览行与取数接线存在（固定文件经 /api/ws/file）", () => {
  need();
  assert.equal(api.DEP_COOLDOWN_PATH, "dep-cooldown-latest.json");
  assert.ok(html.includes('id="ov-dep-cooldown"'), "总览缺 ov-dep-cooldown 行");
  assert.ok(html.includes("'/api/ws/file?path=' + encodeURIComponent(DEP_COOLDOWN_PATH)"),
    "未沿用 /api/ws/file 读固定文件");
  assert.ok(api.EXC_CATS.some(c => c.key === "depCooldown"), "异常区缺依赖冷却类");
});
