// #1404 重写 scan_alerts 原测试（C 类 6）。
// 规格：scan.secret-hit 告警行只显文件路径、永不
// 显密钥值；路径优先服务端 path 字段，其次 title
// 「共享工作区文件 <path> 疑似含密钥」，再次旧
// fingerprint warning:scan.secret-hit:<path>:<at>
// 解析（剥时刻后缀）；非该 kind/畸形返回空；
// kind 标签中文映射、未知 kind 原样转义；告警
// 历史默认最近 50 条、展开全量。
// 原测试绑 v82 server 基线+716 patch 精确计数；
// 本重写抽现行 console 逻辑块，服务端 /api/alerts
// 与审计生成未搬运（明说）。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console.html not found; set CONSOLE_HTML");
}
const html = loadHtml();
const mKind = html.match(/const ALERT_KIND_ZH = \{[\s\S]*?\};\nfunction alertKindLabel\(kind\)\{[\s\S]*?\n\}/);
const mBlock = html.match(/\/\* alerts-1180:start \*\/([\s\S]*?)\/\* alerts-1180:end \*\//);
assert.ok(mKind && mBlock, "告警逻辑块应存在");
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;")
  .replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const api = new Function("esc", mKind[0] + "\n" + mBlock[1]
  + "\nreturn { alertKindLabel, alertSecretPath, alertHistVisible,"
  + " ALERT_HIST_PAGE };")(esc);
const hit = (extra) => ({ kind: "scan.secret-hit", ...extra });

test("path 字段优先于 title 与 fingerprint", () => {
  assert.equal(api.alertSecretPath(hit({ path: "a/keys.txt",
    title: "共享工作区文件 b.txt 疑似含密钥",
    fingerprint: "warning:scan.secret-hit:c.txt:2026-12-09T07:00:00.000Z" })),
    "a/keys.txt");
  assert.equal(api.alertSecretPath(hit({ path: 42 })), "42");
});

test("无 path 时从 title 解析路径", () => {
  assert.equal(api.alertSecretPath(hit({
    title: "共享工作区文件 sub/token.txt 疑似含密钥（github-token）" })),
    "sub/token.txt");
  assert.equal(api.alertSecretPath(hit({ title: "别的文件 x 疑似" })), "");
});

test("旧记录从 fingerprint 解析并剥时刻后缀", () => {
  assert.equal(api.alertSecretPath(hit({
    fingerprint: "warning:scan.secret-hit:keys.txt:2026-12-09T07:00:00.000Z" })),
    "keys.txt");
  assert.equal(api.alertSecretPath(hit({
    fingerprint: "warning:scan.secret-hit:sub/a:b.txt:2026-12-09T07:05:00+09:00" })),
    "sub/a:b.txt");
  assert.equal(api.alertSecretPath(hit({
    fingerprint: "critical:scan.secret-hit:keys.txt:2026-12-09T07:00:00Z" })), "");
});

test("非 scan kind 与畸形输入返回空", () => {
  for (const h of [null, undefined, {}, "x", 42,
    { kind: "workspace-quota", path: "x" },
    hit({}), hit({ path: "", title: "", fingerprint: "" })]) {
    assert.equal(api.alertSecretPath(h), "");
  }
});

test("kind 标签：中文映射、未知原样且转义", () => {
  const zh = api.alertKindLabel("scan.secret-hit");
  assert.match(zh, /共享区疑似密钥/);
  assert.match(zh, /scan\.secret-hit/);
  assert.equal(api.alertKindLabel("<b>x</b>"),
    "<strong>&lt;b&gt;x&lt;/b&gt;</strong>");
  assert.equal(api.alertKindLabel(""), "<strong></strong>");
  assert.equal(api.alertKindLabel(null), "<strong></strong>");
});

test("历史分页：默认 50、恰界、展开全量、非数组为空", () => {
  const list = Array.from({ length: 60 }, (_, i) => i);
  assert.equal(api.ALERT_HIST_PAGE, 50);
  assert.equal(api.alertHistVisible(list, false).length, 50);
  assert.equal(api.alertHistVisible(list.slice(0, 50), false).length, 50);
  assert.equal(api.alertHistVisible(list, true).length, 60);
  assert.deepEqual(api.alertHistVisible(null, false), []);
  assert.deepEqual(api.alertHistVisible("x", true), []);
});
