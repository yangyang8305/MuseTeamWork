// #1294 重写 tests/test_console_gate_release_ui.mjs（B 类，src_asserts 27）。
// 规格（#706 高风险待放行）：列表渲染待放行任务与放行按钮、
// 空态；放行须先确认，取消不发请求，确认后 POST 放行并刷新，
// 失败明确提示；计数文本由各计数推导；标题/body 转义。原测试
// 钉死 console-v80 基线 sha、console-ui-706.html 文件与接线
// 字面量，对 v191 直接 ENOENT。本重写抽现行 gate 函数 + 桩
// DOM/fetch/confirm 实跑构造数据。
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
  let start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
function escAndTime(html) {
  const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
  const t0 = html.indexOf("const fmtTimeAbs = ");
  const t1 = html.indexOf("\n", html.indexOf("const jst = "));
  assert.ok(escLine && t0 >= 0 && t1 > t0, "esc/时间链应存在");
  return [escLine, html.slice(t0, t1)];
}

function makeUi() {
  const html = loadHtml();
  const els = {};
  const el = (id) => els[id] ||= { innerHTML: "", textContent: "",
    value: "reviewer-x", onclick: null, querySelectorAll: () => [] };
  const calls = [];
  let confirmAnswer = true, releaseOk = true;
  const apiFetch = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || "GET", body: opts.body });
    if (url === "/api/gate") return { ok: true, json: async () =>
      ({ counts: { pending: 2 }, pending: TASKS }) };
    if (/\/api\/gate\/\d+\/release/.test(url))
      return releaseOk ? { ok: true, json: async () => ({}) }
        : { ok: false, status: 500, json: async () => ({ error: "boom-x" }) };
    return { ok: true, json: async () => ({}) };
  };
  const alerts = [];
  const code = [...escAndTime(html),
    "let gateData = null; let reviewData = null;",
    "const ownerDecisionList = () => [1, 2];",
    "const showTask = () => {}; const loadReview = () => {};",
    "const refresh = () => {}; const showErrorState = () => {};",
    "const taskTitleById = (id) => '任务' + id;",
    ...["gateItem","gateListHtml","reviewCountsText","renderGate",
      "loadGate","releaseGate"].map((n) => extractFn(html, n)),
    "return { gateListHtml, reviewCountsText, renderGate, loadGate,",
    "  releaseGate, setReview: (v) => { reviewData = v; },",
    "  getGate: () => gateData };"].join("\n");
  const api = new Function("$", "document", "apiFetch", "dangerConfirm",
    "alert", code)(el, { querySelectorAll: () => [] }, apiFetch,
    () => confirmAnswer, (m) => alerts.push(m));
  return { els, el, calls, alerts, ...api,
    setConfirm: (v) => { confirmAnswer = v; },
    setReleaseOk: (v) => { releaseOk = v; } };
}
const TASKS = [
  { id: 11, title: "高风险甲 <script>", body: "正文&甲",
    claimedBy: "worker-01", createdAt: "2026-01-01T00:00:00Z" },
  { id: 12, title: "高风险乙", assignee: "worker-02",
    createdAt: "2026-01-01T01:00:00Z" },
];
const tick = () => new Promise((r) => setTimeout(r, 0));
test("列表渲染：两条待放行、放行按钮带 id、转义、空态", () => {
  const ui = makeUi();
  const html = ui.gateListHtml(TASKS);
  assert.ok(html.includes("#11") && html.includes("#12"));
  assert.ok(html.includes('data-gate-release="11"'));
  assert.ok(html.includes('data-gate-release="12"'));
  assert.ok(!html.includes("<script>") && html.includes("&lt;script&gt;"));
  assert.ok(html.includes("正文&amp;甲"));
  assert.ok(ui.gateListHtml([]).length > 0);
  assert.ok(!ui.gateListHtml([]).includes("data-gate-release"));
});
test("放行流程：取消不发请求、确认 POST 并刷新、失败提示", async () => {
  const ui = makeUi();
  ui.setConfirm(false);
  await ui.releaseGate(11);
  assert.equal(ui.calls.length, 0, "取消不得发请求");
  ui.setConfirm(true);
  await ui.releaseGate(11);
  await tick();
  const post = ui.calls.find((c) => c.method === "POST");
  assert.ok(post && post.url === "/api/gate/11/release", JSON.stringify(ui.calls));
  assert.ok(JSON.parse(post.body).by === "reviewer-x");
  assert.ok(ui.calls.some((c) => c.url === "/api/gate"), "放行后刷新列表");
  const ui2 = makeUi();
  ui2.setReleaseOk(false);
  await ui2.releaseGate(12);
  assert.ok(ui2.alerts.some((m) => m.includes("boom-x")), "失败应提示原因");
});
test("loadGate 与计数文本：计数由构造推导", async () => {
  const ui = makeUi();
  await ui.loadGate();
  assert.equal(ui.el("rv-gate-count").textContent, 2);
  assert.ok(ui.el("review-gate").innerHTML.includes("#11"));
  ui.setReview({ counts: { pending: 3, approved: 4, rejected: 1 } });
  const text = ui.reviewCountsText();
  for (const frag of ["待审 3", "待放行 2", "待主人决定 2", "已过审 4", "已驳回 1"])
    assert.ok(text.includes(frag), frag + " in " + text);
});
