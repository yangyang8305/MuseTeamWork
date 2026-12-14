// #1322 重写 tests/test_console_member_card_hierarchy.mjs（B 类，src_asserts 19）。
// 规格（#696）：成员墙卡片信息层级——名字最突出（字号/字重最高）、
// 状态次之、当前任务居中、用量最轻；渲染含在岗/最近出现/当前任务/
// 用量数值照原值。原测试绑交付件 console-ui-700.html.b64 与 v77
// 基线逆向还原逐字节对照、CDP 高度阈值，且逐字钉死 16/14/13/12
// 与 700/600/500/400 四档数值，对 v191 5 红 1 过 1 跳（字号体系
// 已演进为令牌与半档值：名字 15.5/650、状态 13~13.5/600、任务
// 14/500、用量 13/400）。本重写按层级关系出题：语义解析 CSS
// 有效声明（合并多规则、解析 var(--fs-*) 令牌）断言关系而非
// 钉死数值，并实跑 renderAgents 核数值；不绑历史文件/阈值。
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
const html = loadHtml();
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
  .map((m) => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
function decls(sel) {
  const d = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!m[1].split(",").map((s) => s.trim()).includes(sel)) continue;
    for (const part of m[2].split(";")) {
      const i = part.indexOf(":");
      if (i > 0) d[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
  }
  return d;
}
const rootVars = decls(":root");
function sizePx(sel) {
  let v = decls(sel)["font-size"];
  assert.ok(v, `${sel} 应有 font-size`);
  const varM = v.match(/^var\((--[\w-]+)\)$/);
  if (varM) v = rootVars[varM[1]];
  const n = parseFloat(v);
  assert.ok(Number.isFinite(n), `${sel} 字号应可解析：${v}`);
  return n;
}
function weight(sel) {
  const n = parseInt(decls(sel)["font-weight"], 10);
  assert.ok(Number.isFinite(n), `${sel} 应有 font-weight`);
  return n;
}
const NAME = ".member-card__name", BADGE = ".member-card__head .badge",
  SEEN = ".member-card__seen", TASKS = ".member-card__tasks", USAGE = ".member-card__usage";

test("层级关系：名字字号字重最高，用量字重最轻", () => {
  const sizes = [NAME, BADGE, SEEN, TASKS, USAGE].map(sizePx);
  assert.equal(Math.max(...sizes), sizePx(NAME), "名字字号最大");
  assert.ok(sizePx(NAME) > sizePx(TASKS) && sizePx(TASKS) > sizePx(USAGE),
    "名字 > 当前任务 > 用量");
  assert.ok(weight(NAME) > weight(BADGE), "名字字重高于状态");
  assert.equal(weight(BADGE), weight(SEEN), "状态两处同档");
  assert.ok(weight(BADGE) > weight(TASKS) && weight(TASKS) > weight(USAGE),
    "状态 > 当前任务 > 用量字重逐档递减");
  assert.equal(Math.min(...[NAME, BADGE, SEEN, TASKS, USAGE].map(weight)),
    weight(USAGE), "用量字重最轻");
});

test("可读下限：各档字号不小于 12px、名字不小于 14px", () => {
  for (const sel of [NAME, BADGE, SEEN, TASKS, USAGE]) {
    assert.ok(sizePx(sel) >= 12, `${sel} 字号下限`);
  }
  assert.ok(sizePx(NAME) >= 14, "名字可读下限");
});

// —— renderAgents 结合层（同 #1313 桩法，实跑真实渲染）——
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
function renderAgentsHtml(agents, members) {
  const els = {};
  const mk = () => ({ innerHTML: "", style: {}, querySelectorAll: () => [] });
  const $ = (id) => (els[id] ??= mk());
  const state = { agents, usage: { members, alert_at_pct: 80 } };
  const fn = new Function("state", "$", "avatarHtml", "jst", "openMemberDetail",
    [extractConst(html, "USAGE_STALE_MS"), extractConst(html, "esc"),
     extractConst(html, "fmtNum"), extractConst(html, "fmtPct"),
     extractFn(html, "usageFreshness"), extractFn(html, "usageCardAsof"),
     extractFn(html, "renderAgents"), "return renderAgents;"].join("\n"));
  fn(state, $, () => '<span class="avatar"></span>', () => "2027-01-15 12:00", () => {})();
  return els.agents.innerHTML;
}
const member = (name, extra = {}) => ({ name, role: "member", present: true,
  lastSeenAt: "2027-01-15T03:00:00Z", currentTasks: [], displayName: name,
  avatarUrl: null, ...extra });

test("渲染：名字/状态/最近出现/当前任务/用量各归其档且数值照原值", () => {
  const out = renderAgentsHtml(
    [member("alpha", { currentTasks: [{ id: 777, title: "新任务标题" }] }),
     member("beta", { present: false })],
    [{ name: "alpha", week_pct: 42.5, extra: "3h", reset: "周一", asof: "2027-01-15 11:00 样本" }]);
  assert.match(out, /class="member-card__name" data-member="alpha"/, "名字档");
  assert.ok(out.includes("在岗") && out.includes("离线"), "状态档两态");
  assert.ok(out.includes("最近出现"), "最近出现行");
  assert.ok(out.includes("#777 新任务标题"), "当前任务照原值");
  assert.ok(out.includes("空闲"), "无任务成员显空闲不编造");
  assert.ok(out.includes("本周用量 42.5%") && out.includes("width:42.5%"),
    "用量数值与条宽照原值（一位小数口径）");
});

test("负面：成员名/任务标题注入转义，无用量不编造", () => {
  const out = renderAgentsHtml(
    [member('a"><script>x</script>', { currentTasks: [{ id: 1, title: "<b>粗</b>" }] })], []);
  assert.ok(!out.includes("<script>") && !out.includes("<b>粗</b>"), "注入不得落地");
  assert.ok(out.includes("&lt;b&gt;粗&lt;/b&gt;"), "任务标题手算转义");
  assert.ok(!out.includes("本周用量"), "无用量数据不编造用量行");
});
