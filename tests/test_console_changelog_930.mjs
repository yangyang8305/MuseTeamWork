// test_console_changelog_930.mjs — 控制台更新日志板块（任务 #930）。
// 覆盖：gen_changelog.py 字段/JST 换算/7 天口径/150 上限、服务端
// readChangelog 正常/缺失/坏 JSON 三态、页面更新日志标签/分组渲染/
// 哈希链接/空态与失败文案。不连现网、不部署。
// 运行：node --test tests/test_console_changelog_930.mjs
// 对基线复跑（对应断言应失败）：
//   CONSOLE_FILE=../console_baseline.html SERVER_FILE=../server_baseline.mjs \
//     node --test tests/test_console_changelog_930.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#949）：优先仓库 ../console/ 下现行版，无 console/
// 时回落同级交付布局 ../console.html、../server.mjs、
// ../gen_changelog.py；环境变量覆盖保留。
const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");
const siblingHtmlPath = path.join(HERE, "..", "console.html");
const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");
const siblingServerPath = path.join(HERE, "..", "server.mjs");
const consoleGenPath = path.join(HERE, "..", "console", "gen_changelog.py");
const siblingGenPath = path.join(HERE, "..", "gen_changelog.py");
const CONSOLE = process.env.CONSOLE_FILE
  ? path.resolve(process.env.CONSOLE_FILE)
  : (fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath);
const SERVER = process.env.SERVER_FILE
  ? path.resolve(process.env.SERVER_FILE)
  : (fs.existsSync(consoleServerPath) ? consoleServerPath : siblingServerPath);
const GEN = process.env.GEN_FILE
  ? path.resolve(process.env.GEN_FILE)
  : (fs.existsSync(consoleGenPath) ? consoleGenPath : siblingGenPath);
const html = fs.readFileSync(CONSOLE, "utf8");

function extractPure() {
  const a = html.indexOf("/* changelog-930:start */");
  const b = html.indexOf("/* changelog-930:end */");
  if (a < 0 || b < 0 || b <= a) return null;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const jst = (iso) => (iso ? String(iso) : "—");
  // #958：#951 时间显示统一后 changelogTimeText 改走 timeHtml，
  // 纯函数块不再自带时间格式化；沙箱须带上页面真实的
  // fmtTimeAbs/fmtTimeRel/timeHtml 一组（抽取而非桩，避免测假实现）。
  const ta = html.indexOf("const fmtTimeAbs = ");
  const tb = html.indexOf("const jst = ");
  if (ta < 0 || tb < 0 || tb <= ta) return null;
  const timeHelpers = html.slice(ta, tb);
  // #1030：changelogEmptyHtml 改走 emptyStateHtml，沙箱须带上其真实定义。
  const ea = html.indexOf("function emptyStateHtml(");
  const eb = html.indexOf("/* #850", ea);
  if (ea < 0 || eb <= ea) return null;
  const emptyHelper = html.slice(ea, eb);
  return new Function("esc", "jst",
    timeHelpers + emptyHelper + html.slice(a, b) +
    "\nreturn { changelogEntries, changelogHashUrl, changelogGroups," +
    " changelogMetaText, changelogHtml, changelogTimeText };")(esc, jst);
}
const pure = extractPure();

const SAMPLE = {
  generatedAt: "2026-12-11T22:27:21+09:00",
  count: 3,
  entries: [
    { hash: "f95883dc9884a25bfad109d6951ef4721e2ebd73", shortHash: "f95883d",
      timeJst: "2026-12-11T22:03:43+09:00", dateJst: "2026-12-11",
      title: "最新 <b>提交</b>" },
    { hash: "d8bad6eeecd63d0e302b5de99819dfa9440c971f", shortHash: "d8bad6e",
      timeJst: "2026-12-11T21:00:50+09:00", dateJst: "2026-12-11",
      title: "同日第二条" },
    { hash: "476060117d78217961351f7d559b9e4eb540e643", shortHash: "4760601",
      timeJst: "2026-12-04T22:34:57+09:00", dateJst: "2026-12-04",
      title: "一周前一条" },
  ],
};

test("页面含更新日志标签页（共 14 个）与面板", () => {
  assert.ok(html.includes('data-tab="changelog">更新日志</button>'));
  assert.ok(html.includes('data-pane="changelog"'));
  assert.ok(html.includes('id="changelog-list"'));
  assert.ok(html.includes("changelog:'更新日志'"));
  // #1030：现行版新增 files/terminal 两页，标签 12→14（同 #1024 test_385 口径）。
  assert.equal((html.match(/data-tab=/g) || []).length, 14);
});

test("切换到更新日志页时取数，列表区限高内部滚动", () => {
  assert.ok(html.includes("if (name === 'changelog') loadChangelog();"));
  assert.ok(html.includes("apiFetch('/api/changelog')"));
  assert.ok(/\.changelog-scroll\{[^}]*max-height:[^}]*overflow-y:auto/.test(html));
});

test("纯函数块存在且按 JST 日期分组倒序", () => {
  assert.ok(pure, "changelog-930 纯函数块缺失");
  const groups = pure.changelogGroups(SAMPLE);
  assert.deepEqual(groups.map((g) => [g.date, g.items.length]),
    [["2026-12-11", 2], ["2026-12-04", 1]]);
  assert.equal(groups[0].items[0].shortHash, "f95883d");
});

test("哈希链接到 GitHub commit 且新窗口打开，标题转义", () => {
  assert.ok(pure);
  assert.equal(pure.changelogHashUrl(SAMPLE.entries[0].hash),
    "https://github.com/yangyang8305/MuseTeamWork/commit/" + SAMPLE.entries[0].hash);
  assert.equal(pure.changelogHashUrl("not-a-hash!"), "");
  const out = pure.changelogHtml(SAMPLE);
  assert.ok(out.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(out.includes("最新 &lt;b&gt;提交&lt;/b&gt;"));
  // #958 期望更新（依据 #951 规格）：列表时间改相对显示、title 悬停
  // 完整绝对时间（Asia/Tokyo），不再是旧的「22:03 JST」常显文本；
  // 样本 timeJst 为 +09:00，绝对时间即 2026-12-11 22:03:43。
  assert.ok(out.includes('class="time-rel" title="2026-12-11 22:03:43"'),
    "changelog 时间应为相对显示＋title 绝对时间");
  assert.ok(out.includes("2026-12-11"));
});

test("顶部口径文案含总条数与生成时间", () => {
  assert.ok(pure);
  const meta = pure.changelogMetaText(SAMPLE);
  assert.ok(meta.includes("共 3 条"));
  assert.ok(meta.includes("2026-12-11 22:27 JST"));
});

test("空数据与加载失败都有明确空状态文案", () => {
  assert.ok(pure);
  assert.ok(pure.changelogHtml({ entries: [] }).includes("暂无更新日志"));
  const fail = pure.changelogHtml({ entries: [], error: "changelog.json missing" });
  assert.ok(fail.includes("更新日志加载失败"));
  assert.ok(fail.includes("changelog.json missing"));
});

test("服务端 readChangelog 正常/缺失/坏 JSON 三态不抛错", () => {
  // server.mjs 还 import 同目录其他模块，单测按控制台纯函数同法抽取
  // readChangelog 函数体直接调用（注入 fs 与缺省路径），不整文件 import。
  const src = fs.readFileSync(SERVER, "utf8");
  const a = src.indexOf("function readChangelog(");
  const b = src.indexOf("\n// 中转写回", a);
  assert.ok(a >= 0 && b > a, "readChangelog 函数缺失");
  const mod = new Function("fs", "CHANGELOG_FILE",
    src.slice(a, b) + "\nreturn { readChangelog };")(
    fs, "/nonexistent/changelog.json");
  assert.equal(typeof mod.readChangelog, "function");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "changelog930-"));
  const good = path.join(dir, "changelog.json");
  fs.writeFileSync(good, JSON.stringify(SAMPLE));
  const ok = mod.readChangelog(good);
  assert.equal(ok.count, 3);
  assert.equal(ok.entries[0].shortHash, "f95883d");
  assert.equal(ok.generatedAt, SAMPLE.generatedAt);
  const missing = mod.readChangelog(path.join(dir, "nope.json"));
  assert.deepEqual(missing.entries, []);
  assert.ok(missing.error.includes("missing"));
  const bad = path.join(dir, "bad.json");
  fs.writeFileSync(bad, "{not json");
  const badOut = mod.readChangelog(bad);
  assert.deepEqual(badOut.entries, []);
  assert.ok(badOut.error.includes("invalid json"));
});

test("服务端路由含 GET /api/changelog 只读接口", () => {
  const src = fs.readFileSync(SERVER, "utf8");
  assert.ok(src.includes('url.pathname === "/api/changelog" && req.method === "GET"'));
  assert.ok(src.includes("readChangelog()"));
});

test("gen_changelog.py：字段、JST 换算、7 天口径与上限", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gen930-"));
  const input = path.join(dir, "gitlog.txt");
  const out = path.join(dir, "changelog.json");
  // now = 2026-12-11T22:19+09:00；7 天边界 = 12-04T22:19+09:00 = 13:19Z
  const lines = [
    // UTC 12-11 16:30 -> JST 12-12 01:30（跨日）但晚于 now，应被口径排除
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\t2026-12-11T16:30:00+00:00\t未来条",
    "f95883dc9884a25bfad109d6951ef4721e2ebd73\t2026-12-11T13:03:43+00:00\t最新条",
    // UTC 12-10 16:30 -> JST 12-11 01:30 跨日换算
    "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\t2026-12-10T16:30:00+00:00\t跨日条",
    // 恰在 7 天边界上，保留
    "cccccccccccccccccccccccccccccccccccccccc\t2026-12-04T13:19:00+00:00\t边界条",
    // 边界外 1 秒，排除
    "dddddddddddddddddddddddddddddddddddddddd\t2026-12-04T13:18:59+00:00\t过期条",
    "坏行没有制表符",
  ];
  fs.writeFileSync(input, lines.join("\n") + "\n");
  execFileSync("python3", [GEN, "--input", input, "--out", out,
    "--now", "2026-12-11T22:19:00+09:00"], { encoding: "utf8" });
  const data = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.equal(data.timezone, "Asia/Tokyo");
  assert.equal(data.days, 7);
  assert.equal(data.limit, 150);
  assert.equal(data.count, 3);
  assert.deepEqual(data.entries.map((e) => e.title), ["最新条", "跨日条", "边界条"]);
  assert.equal(data.entries[0].shortHash, "f95883d");
  assert.equal(data.entries[0].timeJst, "2026-12-11T22:03:43+09:00");
  assert.equal(data.entries[1].timeJst, "2026-12-11T01:30:00+09:00");
  assert.equal(data.entries[1].dateJst, "2026-12-11");
  // 上限：--limit 2 只留最新 2 条
  execFileSync("python3", [GEN, "--input", input, "--out", out,
    "--now", "2026-12-11T22:19:00+09:00", "--limit", "2"], { encoding: "utf8" });
  assert.equal(JSON.parse(fs.readFileSync(out, "utf8")).count, 2);
});
