/**
 * test_console_diagnosis_snapshots_ui.mjs — #478 详情页“停滞诊断快照”区桩测试。
 *
 * 用 node:vm 跑 console-diagnosis-snapshots.html 里真实的 <script>（从文件现取），
 * document/window/localStorage/fetch 全部用桩代替；只测新增的 diagnosisSnapshotsHtml(d)，
 * 不碰服务端（服务端未上线时也可用同一份桩数据开发）。
 *
 * 桩数据夹具 SNAPSHOTS：3 份快照（字段形状与 #477 约定一致：
 * {at, taskId, trigger, silentSeconds, lastSeen, file}）。
 *
 * 断言（共 10 项）：
 *  1. 有快照时渲染标题与 3 行； 2. 每行显示时间； 3. 显示任务号；
 *  4. 显示触发原因； 5. 显示静默秒数； 6. 显示最后心跳；
 *  7. 每行下载链接 href 为 /api/ws/file?path=<file 字段值>；
 *  8. snapshots 缺失与空数组都显示空态“暂无诊断快照”；
 *  9. 超过 10 份只列 10 份并提示余数； 10. file 缺失的行没有下载链接。
 * 用法：node --test tests/test_console_diagnosis_snapshots_ui.mjs；全过 exit 0。
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(__dirname, "..", "console-diagnosis-snapshots.html"), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
assert.ok(script.includes("function diagnosisSnapshotsHtml"), "改后界面缺少 diagnosisSnapshotsHtml");

// ---- 桩数据夹具：与 #477 同一份服务端字段约定 ----
const T0 = Date.now();
const iso = (msAgo) => new Date(T0 - msAgo).toISOString();
const SNAPSHOTS = [
  { at: iso(3600000), taskId: 477, trigger: "silent-10m", silentSeconds: 3600, lastSeen: iso(3660000), file: "diagnosis/worker-02-477.json" },
  { at: iso(7200000), taskId: 470, trigger: "silent-10m", silentSeconds: 900, lastSeen: iso(7209000), file: "diagnosis/worker-02-470.json" },
  { at: iso(86400000), taskId: 465, trigger: "no-heartbeat", silentSeconds: 5400, lastSeen: iso(86454000), file: "diagnosis/worker-02-465.json" },
];
const memberWithSnaps = { member: { name: "worker-02" }, snapshots: SNAPSHOTS };

// ---- 最小 DOM / fetch 桩（只够脚本顶层加载与被测函数运行） ----
class El {
  constructor(id) {
    this.id = id; this.innerHTML = ""; this.textContent = ""; this.value = "";
    this.style = {}; this.dataset = {}; this.clientWidth = 600;
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    this._handlers = {};
  }
  addEventListener(type, fn) { (this._handlers[type] = this._handlers[type] || []).push(fn); }
  querySelectorAll() { return []; }
  querySelector() { return null; }
  getContext() { return new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 0 }) : () => {}), set: () => true }); }
}
const els = {};
const documentStub = {
  body: new El("body"),
  getElementById: (id) => (els[id] = els[id] || new El(id)),
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener: () => {},
};
async function fetchStub() {
  return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
}
const store = new Map();
const sandbox = {
  console, document: documentStub,
  window: { devicePixelRatio: 1, scrollTo() {}, addEventListener: () => {} },
  localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
  fetch: fetchStub,
  alert: () => {}, prompt: () => "",
  MutationObserver: class { constructor() {} observe() {} disconnect() {} },
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  // 定时器在桩里不真实调度：脚本顶层 setInterval(refresh, 10000) 否则会拖住进程不退出
  URLSearchParams, URL, JSON, Date, Math, Promise,
};
vm.createContext(sandbox);
vm.runInContext(script, sandbox);
const render = (d) => vm.runInContext(`diagnosisSnapshotsHtml(${JSON.stringify(d)})`, sandbox);

test("有快照：渲染标题与 3 行", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("停滞诊断快照"), "缺少区标题");
  assert.equal((out.match(/diag-snap-row"/g) || []).length, 3, "应恰好 3 行");
  assert.ok(!out.includes("暂无诊断快照"), "有快照时不应出现空态");
});

test("每行显示时间", () => {
  const out = render(memberWithSnaps);
  // jst() 用 Asia/Tokyo 输出本地时间：期望日期按夹具第一份的 at 实时算，不写死日期
  //（写死 2026/12/4 之类会随日历过期而误红，与“测试把现网数值写死”同类教训）
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(SNAPSHOTS[0].at));
  const get = (t) => parts.find((p) => p.type === t).value;
  const ymd = `${get("year")}/${get("month")}/${get("day")}`;
  assert.ok(out.includes(ymd), `时间未按 JST 渲染，应含 ${ymd}`);
});

test("显示任务号", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("#477") && out.includes("#470") && out.includes("#465"), "任务号缺失");
});

test("显示触发原因", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("silent-10m") && out.includes("no-heartbeat"), "触发原因缺失");
});

test("显示静默秒数", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("3600 秒") && out.includes("900 秒") && out.includes("5400 秒"), "静默秒数未按原值秒数显示");
});

test("显示最后心跳", () => {
  const out = render(memberWithSnaps);
  assert.ok(out.includes("最后心跳"), "缺少最后心跳标签");
  assert.equal((out.match(/最后心跳/g) || []).length, 3, "每行都应有最后心跳");
});

test("每行下载链接指向 file 字段值", () => {
  const out = render(memberWithSnaps);
  for (const s of SNAPSHOTS) {
    const href = `/api/ws/file?path=${encodeURIComponent(s.file)}`;
    assert.ok(out.includes(`href="${href}"`), `缺少下载链接 ${href}`);
  }
  assert.equal((out.match(/>下载<\/a>/g) || []).length, 3, "应恰好 3 个下载链接");
});

test("空态：snapshots 缺失与空数组都显示“暂无诊断快照”", () => {
  assert.ok(render({ member: { name: "worker-02" } }).includes("暂无诊断快照"), "字段缺失时无空态");
  assert.ok(render({ member: { name: "worker-02" }, snapshots: [] }).includes("暂无诊断快照"), "空数组时无空态");
  assert.ok(render({ member: { name: "worker-02" }, snapshots: null }).includes("暂无诊断快照"), "null 时无空态");
});

test("超过 10 份只列 10 份并提示余数", () => {
  const many = Array.from({ length: 12 }, (_, i) => ({
    at: iso(60000 * (i + 1)), taskId: 400 + i, trigger: "silent-10m",
    silentSeconds: 600, lastSeen: iso(60000 * (i + 1)), file: `diagnosis/s-${i}.json`,
  }));
  const out = render({ snapshots: many });
  assert.equal((out.match(/diag-snap-row"/g) || []).length, 10, "应只列 10 份");
  assert.ok(out.includes("另有 2 份快照未列出"), "缺少余数提示");
});

test("file 缺失的行没有下载链接", () => {
  const out = render({ snapshots: [{ at: iso(1000), taskId: 1, trigger: "silent-10m", silentSeconds: 60, lastSeen: iso(2000) }] });
  assert.ok(!out.includes("/api/ws/file?path="), "无 file 时不应出现下载链接");
  assert.ok(out.includes("#1") && out.includes("60 秒"), "无 file 的行仍应显示其余字段");
});
