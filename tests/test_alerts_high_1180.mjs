// test_alerts_high_1180.mjs — 任务 #1180 告警页高严重度 4 件修复测试。
// 覆盖：1) 历史默认最近 50 条 + 展开/收起；2) 390 横滚提示行 +
// 切页/重渲染补算 is-scrollable；3) scan.secret-hit 行内显示文件名
// （path/title/旧 fingerprint 三路，不显密钥值）+ 服务端历史落
// title/path；4) workspace-quota 超限文案（超/恰达/95~100/警告/
// 低于阈值负面）。运行：node --test tests/test_alerts_high_1180.mjs
// 候选默认 ../console-v185.html 与 ../server-v122.mjs；基线对照用
// CONSOLE_1180_SRC / SERVER_1180_SRC 指向 v184/v121（应多项失败）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONSOLE_SRC = process.env.CONSOLE_1180_SRC
  || path.join(HERE, "..", "console-v185.html");
const SERVER_SRC = process.env.SERVER_1180_SRC
  || path.join(HERE, "..", "server-v122.mjs");
const html = fs.readFileSync(CONSOLE_SRC, "utf8");

// ---- console 纯函数抽取实跑 ----
const hStart = html.indexOf("/* alerts-1180:start */");
const hEnd = html.indexOf("/* alerts-1180:end */");
const helper = (hStart >= 0 && hEnd > hStart) ? html.slice(hStart, hEnd) : "";
const api = helper ? new Function(helper
  + ";return {ALERT_HIST_PAGE, alertHistVisible, alertSecretPath};")() : null;

test("历史分页：549 条默认只显最近 50，展开全量", () => {
  assert.ok(api, "alerts-1180 helper 不存在");
  assert.equal(api.ALERT_HIST_PAGE, 50);
  const shown = Array.from({ length: 549 }, (_, i) => ({ id: i }));
  const page = api.alertHistVisible(shown, false);
  assert.equal(page.length, 50);
  assert.equal(page[0].id, 0); // 接口倒序，首条即最近
  assert.equal(page[49].id, 49);
  assert.equal(api.alertHistVisible(shown, true).length, 549);
});

test("历史分页负面：≤50 条全显、空/非数组不抛错", () => {
  assert.ok(api);
  assert.equal(api.alertHistVisible([{ id: 1 }], false).length, 1);
  assert.equal(api.alertHistVisible([], false).length, 0);
  assert.deepEqual(api.alertHistVisible(null, false), []);
  assert.deepEqual(api.alertHistVisible(undefined, true), []);
});

test("历史展开/收起按钮文案与绑定在渲染代码里", () => {
  assert.match(html, /id="alert-hist-toggle"/);
  assert.match(html, /展开全部 ' \+ shownHist\.length \+ ' 条（当前显示最近 '/);
  assert.match(html, /收起，只显示最近 ' \+ ALERT_HIST_PAGE \+ ' 条/);
  assert.match(html, /shownHist\.length > ALERT_HIST_PAGE/);
  assert.match(html, /visibleHist\.map\(h => alertRowHtml/);
});

test("secret-hit 文件名三路：path / title / 旧 fingerprint", () => {
  assert.ok(api);
  assert.equal(api.alertSecretPath({ kind: "scan.secret-hit",
    path: "task-1/a.txt" }), "task-1/a.txt");
  assert.equal(api.alertSecretPath({ kind: "scan.secret-hit",
    title: "共享工作区文件 task-2/b.md 疑似含密钥（aws-key）" }),
    "task-2/b.md");
  // 旧历史记录：无 title/path，fingerprint 带路径与 ISO 时间（含冒号）
  assert.equal(api.alertSecretPath({ kind: "scan.secret-hit",
    fingerprint: "warning:scan.secret-hit:task-3/c.json:2026-12-14T03:00:00.000Z" }),
    "task-3/c.json");
  assert.equal(api.alertSecretPath({ kind: "scan.secret-hit",
    fingerprint: "warning:scan.secret-hit:dir with space/d.txt:2026-12-14T03:00:00+09:00" }),
    "dir with space/d.txt");
});

test("secret-hit 负面：非该 kind / 无信息不显文件名", () => {
  assert.ok(api);
  assert.equal(api.alertSecretPath({ kind: "workspace-quota",
    path: "x.txt", title: "共享工作区文件 x.txt 疑似含密钥" }), "");
  assert.equal(api.alertSecretPath({ kind: "scan.secret-hit" }), "");
  assert.equal(api.alertSecretPath({ kind: "scan.secret-hit",
    fingerprint: "warning:scan.secret-hit:" }), "");
  assert.equal(api.alertSecretPath(null), "");
});

test("行内文件名渲染 + 搜索可按文件名命中", () => {
  assert.match(html, /class="alert-file text-dim">文件：\$\{esc\(file\)\}/);
  assert.match(html, /h\.title, h\.path, h\.fingerprint/);
});

test("390 横滚提示：提示行只在窄屏显示，桌面隐藏", () => {
  assert.match(html, /\.alert-scroll-hint\{display:none\}/);
  assert.match(html, /@media \(max-width:767px\)\{\s*\.alert-scroll-hint\{display:block/);
  const hints = html.match(/alert-scroll-hint text-dim">表格较宽，可左右滑动查看全部列/g) || [];
  assert.equal(hints.length, 2); // 当前告警表 + 历史表
});

test("横滚渐隐补算：切页与历史重渲染后调 updateTableScrollHints", () => {
  const switchStart = html.indexOf("function switchTab(");
  const switchBody = html.slice(switchStart,
    html.indexOf("/* #1108 长页页内锚点", switchStart));
  assert.match(switchBody, /updateTableScrollHints\(\)/);
  const renderBody = html.slice(html.indexOf("function renderAlertHistory()"),
    html.indexOf("function fmtDurMs"));
  assert.match(renderBody, /updateTableScrollHints\(\)/);
  // 既有渐隐规则与窄屏横滚规则不回归
  assert.match(html, /\.table-scroll\.is-scrollable:not\(\.is-at-end\)/);
  assert.match(html, /#alert-history-list \.table-scroll\{overflow-x:auto/);
  assert.match(html, /#alert-active \.table-scroll\{overflow-x:auto/);
});

test("文件名窄屏可换行（不被 td nowrap 截断）", () => {
  assert.match(html, /td \.alert-file[^{]*\{white-space:normal;overflow-wrap:anywhere/);
});

// ---- server 沙箱实跑 ----
const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), "a1180-"));
fs.copyFileSync(SERVER_SRC, path.join(SANDBOX, "server.mjs"));
const WB_CANDIDATES = [
  path.join(HERE, "..", "server-usage-nudge-writeback.mjs"),
  path.join(HERE, "..", "..", "task-1172", "server-usage-nudge-writeback.mjs"),
];
const WB_SRC = WB_CANDIDATES.find((p) => fs.existsSync(p));
assert.ok(WB_SRC, "找不到 server-usage-nudge-writeback.mjs");
fs.copyFileSync(WB_SRC, path.join(SANDBOX, "server-usage-nudge-writeback.mjs"));
// 3 条 secret-hit 命中（只含路径/特征名，无密钥值）
fs.writeFileSync(path.join(SANDBOX, ".scan-secret-hits.json"), JSON.stringify([
  { at: "2026-12-14T01:00:00.000Z", path: "task-a/one.txt",
    features: ["aws-key"], size: 10 },
  { at: "2026-12-14T02:00:00.000Z", path: "task-b/two.md",
    features: ["aws-key"], size: 20 },
  { at: "2026-12-14T03:00:00.000Z", path: "task-c/three.json",
    features: ["aws-key"], size: 30 },
]));
process.env.GHOSTBUS_DATA = path.join(SANDBOX, "ghostbus-data.json");
process.env.FLEET_WS_ROOT = SANDBOX;
const server = await import(pathToFileURL(path.join(SANDBOX, "server.mjs")).href);
const NOW = Date.parse("2026-12-14T04:00:00Z");
const USAGE = { alert_at_pct: 80, pause_at_pct: 95, members: [], history: [] };
function dataWithFiles(n) {
  const files = {};
  for (let i = 0; i < n; i++) files["f" + i] = {};
  return { agents: [], tasks: [], events: [], messages: [], files };
}
function quota(n) {
  return server.computeAlertsFromData(dataWithFiles(n), USAGE, NOW)
    .alerts.filter((a) => a.kind === "workspace-quota");
}

test("quota 超限：2795/2000 报已超上限 795 个，无负数", () => {
  const q = quota(2795);
  assert.equal(q.length, 1);
  assert.equal(q[0].level, "critical");
  assert.match(q[0].title, /2795\/2000（139\.8%）已超上限 795 个/);
  assert.match(q[0].detail, /已超上限 795 个文件/);
  assert.doesNotMatch(q[0].title + q[0].detail, /-\d|再涨/);
});

test("quota 恰达上限：2000/2000 报已达上限/已触顶", () => {
  const q = quota(2000);
  assert.equal(q.length, 1);
  assert.match(q[0].title, /2000\/2000（100%）已达上限$/);
  assert.match(q[0].detail, /已触顶/);
  assert.doesNotMatch(q[0].detail, /再涨 0/);
});

test("quota 负面：95%~100% 保留原口径，再涨数为正", () => {
  const q = quota(1900);
  assert.equal(q.length, 1);
  assert.equal(q[0].level, "critical");
  assert.match(q[0].title, /已达上限 95%/);
  assert.match(q[0].detail, /再涨 100 个文件即触顶/);
});

test("quota 负面：80%~95% warning、低于 80% 无告警", () => {
  const w = quota(1700);
  assert.equal(w.length, 1);
  assert.equal(w[0].level, "warning");
  assert.match(w[0].title, /接近上限/);
  assert.equal(quota(1599).length, 0);
});

test("secret-hit 告警带 path 字段，三条可区分", () => {
  const hits = server.computeAlertsFromData(dataWithFiles(0), USAGE, NOW)
    .alerts.filter((a) => a.kind === "scan.secret-hit");
  assert.equal(hits.length, 3);
  assert.deepEqual(hits.map((h) => h.path).sort(),
    ["task-a/one.txt", "task-b/two.md", "task-c/three.json"]);
  for (const h of hits) assert.ok(h.title.includes(h.path));
});

test("历史落 title/path：新记录与旧记录补齐", () => {
  const now1 = "2026-12-14T04:00:00.000Z";
  const alerts = server.computeAlertsFromData(dataWithFiles(2795), USAGE, NOW).alerts;
  const hist = server.updateAlertsHistory(alerts, now1);
  const hit = hist.find((h) => h.kind === "scan.secret-hit"
    && h.fingerprint.includes("task-a/one.txt"));
  assert.ok(hit, "secret-hit 历史记录不存在");
  assert.equal(hit.path, "task-a/one.txt");
  assert.match(hit.title, /task-a\/one\.txt/);
  const q = hist.find((h) => h.kind === "workspace-quota");
  assert.match(q.title, /已超上限 795 个/);
  // 旧记录（无 title/path）下一轮采样补齐，且 count 累加
  const again = server.updateAlertsHistory(alerts, "2026-12-14T04:05:00.000Z");
  const hit2 = again.find((h) => h.fingerprint === hit.fingerprint);
  assert.equal(hit2.path, "task-a/one.txt");
  assert.equal(hit2.count, hit.count + 1);
});
