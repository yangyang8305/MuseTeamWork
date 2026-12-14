// #1294 重写 tests/test_console_changelog_930.mjs（B 类，src_asserts 27）。
// 规格（#930 更新日志）：条目按 JST 时间倒序、按日期分组；哈希
// 合法才链 commit 且新窗口、非法不链；标题转义；空/失败空状态
// 区分；meta 条数与生成时间如实。原测试钉死 console.html 基线、
// 标签页序号 12、接线字面量、服务端文件与 gen 脚本路径，对
// v191 直接 ENOENT。本重写抽现行纯函数实跑构造条目。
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
  const baseLine = html.split("\n").find((l) =>
    l.startsWith("const CHANGELOG_COMMIT_BASE = "));
  assert.ok(baseLine, "commit base 应存在");
  const code = [...escAndTime(html), baseLine,
    "const emptyStateHtml = (o) => '<div>' + o.title + ' ' + o.text + '</div>';",
    ...["changelogEntries","changelogHashUrl","changelogDateOf",
      "changelogTimeText","changelogGroups","changelogMetaText",
      "changelogEmptyHtml","changelogHtml"].map((n) => extractFn(html, n)),
    "return { changelogEntries, changelogHashUrl, changelogGroups,",
    "  changelogMetaText, changelogHtml };"].join("\n");
  return new Function(code)();
}
// 构造条目：故意乱序，期望分组/顺序手算：12-11 两条（晚在前）、12-04 一条。
const DATA = { generatedAt: "2026-12-11T22:27:21+09:00", entries: [
  { hash: "476060117d78217961351f7d559b9e4eb540e643", shortHash: "4760601",
    timeJst: "2026-12-04T22:34:57+09:00", dateJst: "2026-12-04", title: "一周前" },
  { hash: "f95883dc9884a25bfad109d6951ef4721e2ebd73", shortHash: "f95883d",
    timeJst: "2026-12-11T22:03:43+09:00", dateJst: "2026-12-11",
    title: "最新 <b>提交</b>" },
  { hash: "d8bad6eeecd63d0e302b5de99819dfa9440c971f", shortHash: "d8bad6e",
    timeJst: "2026-12-11T21:00:50+09:00", dateJst: "2026-12-11", title: "同日第二条" },
  { title: "无哈希应过滤" }, null,
]};
test("分组倒序：日期组与组内顺序由构造推导", () => {
  const ui = makeUi();
  const groups = ui.changelogGroups(DATA);
  assert.deepEqual(groups.map((g) => [g.date, g.items.length]),
    [["2026-12-11", 2], ["2026-12-04", 1]]);
  assert.equal(groups[0].items[0].shortHash, "f95883d");
  assert.equal(ui.changelogEntries(DATA).length, 3, "无哈希/null 过滤");
  assert.deepEqual(ui.changelogGroups(null), []);
  assert.deepEqual(ui.changelogGroups({ entries: "x" }), []);
});
test("哈希链接：合法链 commit 新窗口、非法不链、标题转义", () => {
  const ui = makeUi();
  const h = DATA.entries[1].hash;
  assert.ok(ui.changelogHashUrl(h).endsWith("/commit/" + h));
  assert.equal(ui.changelogHashUrl("not-a-hash!"), "");
  assert.equal(ui.changelogHashUrl("abc123"), "", "短于 7 位不链");
  assert.equal(ui.changelogHashUrl(""), "");
  const out = ui.changelogHtml(DATA);
  assert.ok(out.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(out.includes("最新 &lt;b&gt;提交&lt;/b&gt;"));
  assert.ok(out.indexOf("2026-12-11") < out.indexOf("2026-12-04"));
});
test("meta 与空状态：条数/生成时间如实、空与失败区分", () => {
  const ui = makeUi();
  const meta = ui.changelogMetaText(DATA);
  assert.ok(meta.includes("共 3 条") && meta.includes("2026-12-11 22:27"));
  assert.ok(ui.changelogMetaText({ entries: [] }).includes("共 0 条"));
  const empty = ui.changelogHtml({ entries: [] });
  const fail = ui.changelogHtml({ entries: [], error: "missing-x" });
  assert.ok(empty.length > 0 && !empty.includes("missing-x"));
  assert.ok(fail.includes("missing-x"), "失败应带原因");
  assert.notEqual(empty, fail);
});
