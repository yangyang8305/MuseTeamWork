// test_console_gate_release_ui.mjs — 高风险任务执行前审批门·界面桩测试（任务 #706）。
// 基线 console-v80.html -> 改后 console-ui-706.html。
// 不起服务端、不联网、不用浏览器：读界面文件，抽出内联 <script>，
// 取其中的纯渲染/接线函数（gateItem / gateListHtml / renderGate /
// loadGate / releaseGate / reviewCountsText，只依赖 esc/jst/$/document/
// fetch/confirm/alert）在沙箱里跑桩数据断言；另做结构与接线检查。
// 覆盖（8 项）：待放行区结构、列表渲染、HTML 转义、loadGate 取数接线
// （成功与失败）、放行按钮点击接线与计数同步、confirm 取消不提交、
// 放行成功/失败流程、计数文本。
// 运行：node --test tests/test_console_gate_release_ui.mjs
// （console-ui-706.html 在 tests/ 上一级，即 out/ 布局；
// UI_UNDER_TEST 环境变量可指定另一界面文件，如基线：
//   UI_UNDER_TEST=../work/console-v80.html node --test tests/test_console_gate_release_ui.mjs
// 换基线跑时 8 项全部失败（无待放行区、无 gate 函数、无 /api/gate 接线）。
// 注意：桩 fetch 只返回 canned JSON，不碰现网；标记常量用 \u 转义写，
// 避免全角括号在文件写入时被处理。）
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MARK = "\u3010\u9ad8\u98ce\u9669\u00b7\u5f85\u653e\u884c\u3011";
const BASELINE_SHA256 = "95cc7f8495a2701a37eed09fe4db4ecb5f745c02ed033f83d9376f3b45cdf789";

function resolveUiSource() {
  if (process.env.UI_UNDER_TEST) return process.env.UI_UNDER_TEST;
  for (const cand of [
    path.join(HERE, "..", "console-ui-706.html"),
    path.join(HERE, "console-ui-706.html"),
  ]) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error("console-ui-706.html not found next to tests/");
}
// 版本化基线优先（#661 教训）：先找 work/console-v80.html，找不到再解码
// 同目录 console-v80.html.b64 并核对 sha256；绝不用其他旧界面文件。
function resolveBaseline() {
  for (const cand of [
    path.join(HERE, "..", "..", "work", "console-v80.html"),
    path.join(HERE, "..", "console-v80.html"),
    path.join(HERE, "console-v80.html"),
  ]) {
    if (fs.existsSync(cand)) {
      const sha = createHash("sha256").update(fs.readFileSync(cand)).digest("hex");
      assert.equal(sha, BASELINE_SHA256, "基线 sha256 不符: " + sha);
      return cand;
    }
  }
  throw new Error("versioned baseline console-v80.html not found");
}
function isBaselineUi() {
  const html = fs.readFileSync(resolveUiSource(), "utf8");
  return !html.includes("review-gate");
}

const html = fs.readFileSync(resolveUiSource(), "utf8");
const scriptMatch = html.match(/<script>\n([\s\S]*?)\n<\/script>/);
const script = scriptMatch ? scriptMatch[1] : "";

function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith(`const ${name} = `));
  return line || null;
}
function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  // async 函数：把前面的 async 一并带上，否则抽出的函数体内 await 非法
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const parts = ["esc", "jst"].map((n) => extractConst(script, n));
const fns = ["gateItem", "gateListHtml", "reviewCountsText", "renderGate", "loadGate", "releaseGate", "ownerDecisionList"]
  .map((n) => extractFn(script, n));

/* ---------- 桩 DOM / 桩 fetch ---------- */
function makeElement(id) {
  return { id, innerHTML: "", textContent: "", value: "总管", style: {}, onclick: null,
    dataset: {}, classList: { toggle() {}, add() {}, remove() {} } };
}
function makeEnv() {
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  const calls = { fetch: [], confirm: [], alert: [], showTask: [], loadReview: [], refresh: [] };
  let confirmValue = true;
  let gatePayload = null;
  let gateShouldFail = false;
  let releaseShouldFail = false;
  const fetchStub = async (url, opts = {}) => {
    calls.fetch.push({ url, method: opts.method || "GET", body: opts.body });
    if (url === "/api/gate" && (opts.method || "GET") === "GET") {
      if (gateShouldFail) throw new Error("gate fetch boom");
      return { ok: true, json: async () => JSON.parse(JSON.stringify(gatePayload)) };
    }
    const m = String(url).match(/^\/api\/gate\/(\d+)\/release$/);
    if (m && opts.method === "POST") {
      if (releaseShouldFail) return { ok: false, json: async () => ({ error: "gate release failed" }) };
      return { ok: true, json: async () => ({ ok: true, id: Number(m[1]), by: "总管" }) };
    }
    throw new Error("unexpected fetch: " + url);
  };
  // 桩 document：按钮对象按 (selector + 容器 HTML) 缓存，renderGate 绑定的
  // 就是测试随后 click 的同一批对象；容器 HTML 变化时重建。
  const btnCache = new Map();
  const docStub = {
    getElementById: getEl,
    querySelectorAll: (sel) => {
      const gateHtml = getEl("review-gate").innerHTML || "";
      const key = sel + "\n" + gateHtml;
      if (btnCache.has(key)) return btnCache.get(key);
      let out = [];
      if (sel === "[data-gate-release]") {
        out = [...gateHtml.matchAll(/data-gate-release="(\d+)"/g)].map((mm) => ({
          dataset: { gateRelease: mm[1] }, onclick: null,
          click(ev) { if (this.onclick) this.onclick(ev || { stopPropagation() {} }); },
        }));
      } else if (sel === "#review-gate [data-tasklink]") {
        out = [...gateHtml.matchAll(/data-tasklink="(\d+)"/g)].map((mm) => ({
          dataset: { tasklink: mm[1] }, onclick: null,
          click(ev) { if (this.onclick) this.onclick(ev || { stopPropagation() {} }); },
        }));
      }
      btnCache.set(key, out);
      return out;
    },
  };
  const sandboxSrc = [
    "let gateData = null; let reviewData = null;",
    ...parts, ...fns,
    "return { gateItem, gateListHtml, reviewCountsText, renderGate, loadGate, releaseGate,",
    "  setGateData: (v) => { gateData = v; }, setReviewData: (v) => { reviewData = v; },",
    "  getGateData: () => gateData };",
  ].join("\n");
  const factory = new Function("$", "document", "fetch", "confirm", "alert",
    "showTask", "loadReview", "refresh", sandboxSrc);
  const api = factory(
    (id) => getEl(id),
    docStub,
    fetchStub,
    (msg) => { calls.confirm.push(msg); return confirmValue; },
    (msg) => { calls.alert.push(msg); },
    (id) => { calls.showTask.push(id); },
    (keep) => { calls.loadReview.push(keep); },
    () => { calls.refresh.push(true); },
  );
  return { getEl, calls, api, querySelectorAll: docStub.querySelectorAll,
    setConfirm: (v) => { confirmValue = v; },
    setGatePayload: (v) => { gatePayload = v; },
    setGateShouldFail: (v) => { gateShouldFail = v; },
    setReleaseShouldFail: (v) => { releaseShouldFail = v; } };
}

function gateTask(id, title, by) {
  return { id, title, assignee: by, claimedBy: by,
    status: "queued", createdAt: "2026-12-09T05:00:00.000Z",
    body: MARK + "\n\n删库操作", released: false, releasedBy: null, releasedAt: null };
}
function gatePayloadOf(tasks) {
  return { pending: tasks, released: [],
    counts: { pending: tasks.length, released: 0 } };
}

// 1. 待放行区结构
test("1 待放行区结构：待审区有待放行小节、容器与计数 span", () => {
  if (isBaselineUi()) resolveBaseline(); // 核对所跑基线确为 console-v80.html（sha256）
  assert.ok(scriptMatch, "内联 script 块可抽出");
  assert.ok(html.includes('id="rv-gate-section"'), "应有 #rv-gate-section（v80 基线无）");
  assert.ok(html.includes('id="review-gate"'), "应有 #review-gate 容器（v80 基线无）");
  assert.ok(html.includes('id="rv-gate-count"'), "应有 #rv-gate-count 计数（v80 基线无）");
  assert.ok(html.includes("待放行"), "待放行小节标题应为“待放行”");
  assert.ok(script.includes("fetch('/api/gate')") || script.includes('fetch("/api/gate")'),
    "应取 GET /api/gate（v80 基线无）");
  assert.ok(script.includes("/api/gate/"), "应有 POST /api/gate/:id/release 接线（v80 基线无）");
});

// 2. 列表渲染
test("2 列表渲染：两条待放行任务含标题、成员、放行按钮与轨迹按钮，空列表有空态", () => {
  assert.ok(parts.every(Boolean) && fns.every(Boolean),
    "gate 纯函数可抽出（esc/jst/gateItem/gateListHtml/reviewCountsText/renderGate/loadGate/releaseGate/ownerDecisionList）");
  const env = makeEnv();
  const list = env.api.gateListHtml([gateTask(701, "高风险任务 A", "worker-02"), gateTask(702, "高风险任务 B", "worker-01")]);
  assert.ok(list.includes("#701 高风险任务 A"), "应含 #701 标题: " + list);
  assert.ok(list.includes("#702 高风险任务 B"), "应含 #702 标题");
  assert.ok(list.includes('data-gate-release="701"'), "701 行应有放行按钮");
  assert.ok(list.includes('data-gate-release="702"'), "702 行应有放行按钮");
  assert.ok(list.includes("放行</button>"), "放行按钮文案应为“放行”");
  assert.ok(list.includes('data-tasklink="701"'), "701 行应有轨迹按钮");
  assert.ok(list.includes("待放行"), "应有“待放行”徽标");
  assert.ok(list.includes("worker-02"), "应显示成员名");
  assert.ok(env.api.gateListHtml([]).includes("暂无待放行任务"), "空列表应显示空态");
});

// 3. HTML 转义
test("3 HTML 转义：标题/正文里的标签原样转义，不出未转义标签", () => {
  const env = makeEnv();
  const t = gateTask(701, "<script>alert(1)</script>删库", "worker-02");
  t.body = MARK + "\n\nA & B <C>";
  const out = env.api.gateItem(t);
  assert.ok(!out.includes("<script>alert(1)</script>"), "标题里的 script 标签应被转义");
  assert.ok(out.includes("&lt;script&gt;"), "转义后应含 &lt;script&gt;");
  assert.ok(out.includes("A &amp; B &lt;C&gt;"), "正文里的 &<> 应被转义");
});

// 4. loadGate 取数接线
test("4 loadGate 取数：GET /api/gate 成功渲染列表与计数，失败显示读取失败", async () => {
  const env = makeEnv();
  env.setGatePayload(gatePayloadOf([gateTask(701, "高风险任务 A", "worker-02")]));
  await env.api.loadGate();
  assert.equal(env.calls.fetch.length, 1);
  assert.equal(env.calls.fetch[0].url, "/api/gate");
  assert.ok(env.getEl("review-gate").innerHTML.includes("#701 高风险任务 A"), "容器应渲染出任务");
  assert.equal(env.getEl("rv-gate-count").textContent, 1, "计数应为 1");
  env.setGateShouldFail(true);
  await env.api.loadGate();
  assert.ok(String(env.getEl("review-gate").textContent).includes("读取失败"),
    "取数失败容器应显示读取失败: " + env.getEl("review-gate").textContent);
});

// 5. 放行按钮点击接线与计数同步
test("5 放行按钮点击：点 701 的放行按钮即 POST /api/gate/701/release，计数同步进待审行", async () => {
  const env = makeEnv();
  env.setGatePayload(gatePayloadOf([gateTask(701, "高风险任务 A", "worker-02"), gateTask(702, "高风险任务 B", "worker-01")]));
  env.api.setReviewData({ pending: [], ownerDecision: [], decided: [],
    counts: { pending: 3, approved: 1, rejected: 0, ownerDecision: 0 } });
  await env.api.loadGate();
  assert.ok(env.getEl("review-counts").textContent.includes("待放行 2"),
    "待审行计数应同步待放行 2: " + env.getEl("review-counts").textContent);
  // 真点一次放行按钮（renderGate 绑定的 onclick 应触发 releaseGate）
  const btns = env.querySelectorAll("[data-gate-release]");
  assert.equal(btns.length, 2, "应有两个放行按钮");
  assert.equal(btns[0].dataset.gateRelease, "701");
  btns[0].click();
  await new Promise((r) => setTimeout(r, 0));
  const post = env.calls.fetch.find((c) => c.method === "POST");
  assert.ok(post, "点击后应有一次 POST: " + JSON.stringify(env.calls.fetch));
  assert.equal(post.url, "/api/gate/701/release");
  assert.deepEqual(JSON.parse(post.body), { by: "总管" });
  assert.ok(env.calls.fetch.some((c) => c.url === "/api/gate" && c.method === "GET"),
    "放行成功后应重新 GET /api/gate 刷新列表");
  assert.deepEqual(env.calls.loadReview, [true], "放行成功后应 loadReview(true)");
  assert.equal(env.calls.refresh.length, 1, "放行成功后应 refresh()");
});

// 6. confirm 取消不提交
test("6 confirm 取消：点放行后取消确认，不发任何请求", async () => {
  const env = makeEnv();
  env.setConfirm(false);
  await env.api.releaseGate(701);
  assert.equal(env.calls.fetch.length, 0, "取消确认不应发请求");
  assert.equal(env.calls.confirm.length, 1, "应弹一次确认");
  assert.ok(env.calls.confirm[0].includes("#701"), "确认文案应含任务号");
});

// 7. 放行失败流程
test("7 放行失败：POST 不成功时 alert“放行失败”，不刷新列表", async () => {
  const env = makeEnv();
  env.setReleaseShouldFail(true);
  await env.api.releaseGate(701);
  assert.equal(env.calls.fetch.length, 1, "失败也只发一次 POST");
  assert.equal(env.calls.alert.length, 1);
  assert.ok(env.calls.alert[0].includes("放行失败"), "应 alert 放行失败: " + env.calls.alert[0]);
  assert.equal(env.calls.loadReview.length, 0, "失败不应刷新待审列");
  assert.equal(env.calls.refresh.length, 0, "失败不应 refresh");
});

// 8. 计数文本
test("8 计数文本：待审行含待审/待放行/待主人决定/已过审/已驳回，gate 未加载时待放行计 0", () => {
  const env = makeEnv();
  env.api.setReviewData({ pending: [], ownerDecision: [{ id: 100 }], decided: [],
    counts: { pending: 3, approved: 1, rejected: 2, ownerDecision: 1 } });
  assert.equal(env.api.reviewCountsText(), "待审 3 · 待放行 0 · 待主人决定 1 · 已过审 1 · 已驳回 2");
  env.api.setGateData(gatePayloadOf([gateTask(701, "高风险任务 A", "worker-02")]));
  assert.equal(env.api.reviewCountsText(), "待审 3 · 待放行 1 · 待主人决定 1 · 已过审 1 · 已驳回 2");
});
