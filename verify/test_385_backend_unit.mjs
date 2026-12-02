// test_385_backend_unit.mjs — 任务 #385「v36 代码审查加全套测试」后端单体测试（第 3 层）。
//
// 测什么：server.mjs 里可抽出的纯函数（字段校验、路径清洗、模板占位符、
// 告警指纹、审计、ISO 周、CSV、在岗预检、在岗候选、任务搜索、审计分页、
// 心跳采样 uptime、工作区用量/清理），用 node:test + node:assert/strict。
// 出题依据是接口约定与规范（见各用例注释），不是照着现有输出抄答案；
// 含负面与边界用例（空串、超长、非法字符、null/undefined、越界数字、重复键）。
//
// 运行（在 task-385 目录下）：
//   node --test tests/test_385_backend_unit.mjs
// 依赖：基线 server.mjs.dec——优先读本文件同目录下的 server.mjs.dec，
//   若不存在则读 ../baseline/server.mjs.dec；两个位置都找不到时报错并
//   写明缺哪个文件（见 resolveServerFile）。不联网，不调 bus，不改现网文件。
//   抽函数用的沙箱只读写本文件在 os.tmpdir() 下建的临时目录，跑完删除。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
function resolveServerFile() {
  const sameDir = path.join(HERE, "server.mjs.dec");
  if (fs.existsSync(sameDir)) return sameDir;
  const baseline = path.join(HERE, "..", "baseline", "server.mjs.dec");
  if (fs.existsSync(baseline)) return baseline;
  throw new Error(
    "找不到基线 server.mjs.dec：已尝试 " + sameDir + " 与 " + baseline +
    "（测试文件应与 server.mjs.dec 同目录，或放在其 ../baseline/ 下）");
}
const SERVER_FILE = resolveServerFile();
const serverSrc = fs.readFileSync(SERVER_FILE, "utf8");

// ---------- 抽函数进沙箱（与既有 test_dispatch_pause.mjs.dec 同款套路） ----------
function extractConst(src, name) {
  const line = src.split("\n").find((l) => l.startsWith("const " + name + " = "));
  return line || null;
}
function extractFn(src, name) {
  const start = src.indexOf("function " + name + "(");
  if (start < 0) return null;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const CONST_NAMES = ["TEMPLATE_VAR_RE", "LIVENESS_GATE_MS", "PRESENT_MS",
  "CONSOLE_AGENT", "AUTO_REASSIGN_PRESENT_MS", "IMG_EXT", "VID_EXT", "DOC_EXT"];
const FN_NAMES = ["safeUploadName", "safeWsRelPath", "safeVersionName",
  "templateVars", "isTemplateNumber", "renderTemplateBody",
  "alertTaskId", "alertFingerprint", "auditActor", "nonEmptyString",
  "readAudit", "writeAudit", "listAudit", "appendAudit",
  "readHeartbeatLog", "appendHeartbeatSamples", "memberUptime",
  "isoWeekMonday", "isoWeekOf", "parseWeekParam", "inWeek",
  "csvCell", "reportToCsv", "urgencyOf", "sortMessages", "isArchived",
  "fileKind", "profileByName", "reviewOf", "taskOutputs",
  "claimTimes", "searchTasks", "checkMemberLiveness", "livenessRefusalDetail",
  "onDutyWorkers", "resolveSafe", "wsWalk", "wsUsage", "wsCleanupTopDir"];
const constParts = CONST_NAMES.map((n) => extractConst(serverSrc, n));
const fnParts = FN_NAMES.map((n) => extractFn(serverSrc, n));
assert.ok(constParts.every(Boolean),
  "常量可抽出：" + CONST_NAMES.filter((_, i) => !constParts[i]).join(","));
assert.ok(fnParts.every(Boolean),
  "纯函数可抽出：" + FN_NAMES.filter((_, i) => !fnParts[i]).join(","));

// 沙箱要用的文件落点：审计、心跳日志、工作区各一个临时目录，跑完删除。
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "task-385-unit-"));
const AUDIT_FILE = path.join(TMP, "audit.json");
const HEARTBEAT_LOG_FILE = path.join(TMP, "heartbeat-log.json");
const WS_ROOT = path.join(TMP, "ws");
fs.mkdirSync(WS_ROOT, { recursive: true });
const sandbox = new Function("fs", "path", "AUDIT_FILE", "HEARTBEAT_LOG_FILE", "WS_ROOT", [
  ...constParts, ...fnParts,
  "return { " + FN_NAMES.join(", ") + " };",
].join("\n"))(fs, path, AUDIT_FILE, HEARTBEAT_LOG_FILE, WS_ROOT);
const S = sandbox;
test.after(() => { fs.rmSync(TMP, { recursive: true, force: true }); });

// ---------- 1. 上传文件名清洗 safeUploadName ----------
test("U1 safeUploadName：取 basename，拒绝绝对路径、穿越、NUL 与非字符串", () => {
  assert.equal(S.safeUploadName("a.txt"), "a.txt");
  assert.equal(S.safeUploadName("dir/sub/file.png"), "file.png");
  assert.equal(S.safeUploadName("dir\\sub\\file.png"), "file.png"); // Windows 分隔符也当分隔符
  assert.equal(S.safeUploadName("  spaced.txt  "), "spaced.txt");
  assert.equal(S.safeUploadName("a/./b.txt"), "b.txt");
  assert.equal(S.safeUploadName("a//b.txt"), "b.txt");
  assert.equal(S.safeUploadName("../x.txt"), null);
  assert.equal(S.safeUploadName("a/../../x.txt"), null);
  assert.equal(S.safeUploadName("/abs.txt"), null);
  assert.equal(S.safeUploadName("\\abs.txt"), null);
  assert.equal(S.safeUploadName("C:\\x.txt"), null);
  assert.equal(S.safeUploadName("C:/x.txt"), null);
  assert.equal(S.safeUploadName(".."), null);
  assert.equal(S.safeUploadName("."), null);
  assert.equal(S.safeUploadName(""), null);
  assert.equal(S.safeUploadName("   "), null);
  assert.equal(S.safeUploadName("a\0b.txt"), null);
  assert.equal(S.safeUploadName(null), null);
  assert.equal(S.safeUploadName(undefined), null);
  assert.equal(S.safeUploadName(123), null);
  assert.equal(S.safeUploadName({}), null);
});

// ---------- 2. 工作区相对路径 safeWsRelPath ----------
test("U2 safeWsRelPath：去空段与 . 段，拒绝绝对路径、.. 段、反斜杠", () => {
  assert.equal(S.safeWsRelPath("a/b"), "a/b");
  assert.equal(S.safeWsRelPath("a//b"), "a/b");
  assert.equal(S.safeWsRelPath("./a"), "a");
  assert.equal(S.safeWsRelPath("a/./b/"), "a/b");
  assert.equal(S.safeWsRelPath("  a/b  "), "a/b");
  assert.equal(S.safeWsRelPath("/a/b"), null);
  assert.equal(S.safeWsRelPath("\\a"), null);
  assert.equal(S.safeWsRelPath("a/../b"), null);
  assert.equal(S.safeWsRelPath(".."), null);
  assert.equal(S.safeWsRelPath("../a"), null);
  assert.equal(S.safeWsRelPath("a\\b"), null);
  assert.equal(S.safeWsRelPath(""), null);
  assert.equal(S.safeWsRelPath("   "), null);
  assert.equal(S.safeWsRelPath("."), null);
  assert.equal(S.safeWsRelPath("./"), null);
  assert.equal(S.safeWsRelPath("a\0b"), null);
  assert.equal(S.safeWsRelPath(null), null);
  assert.equal(S.safeWsRelPath(42), null);
});

// ---------- 3. 版本名 safeVersionName ----------
test("U3 safeVersionName：单个文件名才合法，拒绝分隔符与 . / ..", () => {
  assert.equal(S.safeVersionName("v1.json"), "v1.json");
  assert.equal(S.safeVersionName("  v1.json  "), "v1.json");
  assert.equal(S.safeVersionName("a b.txt"), "a b.txt"); // 内部空格允许
  assert.equal(S.safeVersionName("a/b"), null);
  assert.equal(S.safeVersionName("a\\b"), null);
  assert.equal(S.safeVersionName("."), null);
  assert.equal(S.safeVersionName(".."), null);
  assert.equal(S.safeVersionName(""), null);
  assert.equal(S.safeVersionName("   "), null);
  assert.equal(S.safeVersionName("a\0b"), null);
  assert.equal(S.safeVersionName(null), null);
  assert.equal(S.safeVersionName(7), null);
});

// ---------- 4. 模板占位符 ----------
test("U4 templateVars：只认 [A-Za-z_][A-Za-z0-9_]*，去重保序，容忍花括号内空白", () => {
  assert.deepEqual(S.templateVars("做 {{a}} 次，耗时 {{b}} 分钟"), ["a", "b"]);
  assert.deepEqual(S.templateVars("{{a}} 与 {{a}} 重复"), ["a"]);
  assert.deepEqual(S.templateVars("{{ a }} 带空格"), ["a"]);
  assert.deepEqual(S.templateVars("{{_x9}} 下划线开头"), ["_x9"]);
  assert.deepEqual(S.templateVars("无占位符"), []);
  assert.deepEqual(S.templateVars(""), []);
  assert.deepEqual(S.templateVars("{{1a}} 数字开头不认"), []);
  assert.deepEqual(S.templateVars("{{}} 空名字不认"), []);
  assert.deepEqual(S.templateVars("{a} 单花括号不认"), []);
  assert.deepEqual(S.templateVars("{{a-b}} 名字后不是 }} 即整个占位符不认"), []);
});

test("U5 isTemplateNumber：只接受有限数字与纯数字字符串", () => {
  for (const v of [5, 0, -3, 2.5, -0.5]) assert.equal(S.isTemplateNumber(v), true, String(v));
  for (const v of ["5", " 2.5 ", "-3", "0", "007"]) assert.equal(S.isTemplateNumber(v), true, JSON.stringify(v));
  for (const v of [NaN, Infinity, -Infinity, "", "   ", "5a", "a5", "1e3", "+5", ".5", "5.",
    "1,000", null, undefined, true, false, {}, [], "NaN", "Infinity"])
    assert.equal(S.isTemplateNumber(v), false, JSON.stringify(v));
});

test("U6 renderTemplateBody：缺值/非数字分流，数字 0 可替换，重复占位符全换", () => {
  // 无占位符：不读 vars、不改正文
  assert.deepEqual(S.renderTemplateBody(" plain ", { a: 1 }), { ok: true, body: " plain ", values: [] });
  assert.deepEqual(S.renderTemplateBody("plain", null), { ok: true, body: "plain", values: [] });
  // 正常替换：number 转字符串，字符串去空白；values 按首次出现顺序
  const r = S.renderTemplateBody("做 {{b}} 次，每次 {{a}} 分，共 {{b}} 次", { a: 3, b: " 2.5 " });
  assert.equal(r.ok, true);
  assert.equal(r.body, "做 2.5 次，每次 3 分，共 2.5 次");
  assert.deepEqual(r.values, [{ name: "b", text: "2.5" }, { name: "a", text: "3" }]);
  // 数字 0 是合法取值（不能当缺值）
  assert.deepEqual(S.renderTemplateBody("{{a}}", { a: 0 }),
    { ok: true, body: "0", values: [{ name: "a", text: "0" }] });
  // 缺值：undefined / null / 空串 / 全空白都算缺；vars 为 null 或数组时一律按缺值
  assert.deepEqual(S.renderTemplateBody("{{a}} {{b}}", { a: 1 }),
    { ok: false, missing: ["b"], invalid: [] });
  assert.deepEqual(S.renderTemplateBody("{{a}}", { a: "" }),
    { ok: false, missing: ["a"], invalid: [] });
  assert.deepEqual(S.renderTemplateBody("{{a}}", { a: "   " }),
    { ok: false, missing: ["a"], invalid: [] });
  assert.deepEqual(S.renderTemplateBody("{{a}}", null),
    { ok: false, missing: ["a"], invalid: [] });
  assert.deepEqual(S.renderTemplateBody("{{a}}", [1]),
    { ok: false, missing: ["a"], invalid: [] });
  // 非数字：缺值与非数字分开报，缺值优先列 missing
  assert.deepEqual(S.renderTemplateBody("{{a}} {{b}}", { a: "x", b: 1 }),
    { ok: false, missing: [], invalid: ["a"] });
  assert.deepEqual(S.renderTemplateBody("{{a}} {{b}}", { a: "x" }),
    { ok: false, missing: ["b"], invalid: ["a"] });
});

// ---------- 5. 告警指纹 ----------
test("U7 alertTaskId / alertFingerprint：标题取 #数字，指纹格式 level:kind:agent[:taskId]", () => {
  assert.equal(S.alertTaskId({ title: "任务 #123 排队超时" }), 123);
  assert.equal(S.alertTaskId({ title: "#7" }), 7);
  assert.equal(S.alertTaskId({ title: "没有编号" }), null);
  assert.equal(S.alertTaskId({ title: "" }), null);
  assert.equal(S.alertTaskId({}), null);
  assert.equal(S.alertTaskId({ title: "#12x" }), 12);
  assert.equal(S.alertFingerprint({ level: "critical", kind: "member-silent", agent: "worker-03", title: "x" }),
    "critical:member-silent:worker-03");
  assert.equal(S.alertFingerprint({ level: "warning", kind: "task-queued-long", agent: "worker-01", title: "任务 #42 排队" }),
    "warning:task-queued-long:worker-01:42");
  assert.equal(S.alertFingerprint({ level: "critical", kind: "usage-line", agent: null, title: "x" }),
    "critical:usage-line:");
});

// ---------- 6. 审计 actor 与分页 ----------
test("U8 auditActor：by 为空/空白/非字符串时默认“总管”，超长截断 20 字", () => {
  assert.equal(S.auditActor({ by: "chovy" }), "chovy");
  assert.equal(S.auditActor({ by: "  chovy  " }), "chovy");
  assert.equal(S.auditActor({}), "总管");
  assert.equal(S.auditActor(null), "总管");
  assert.equal(S.auditActor(undefined), "总管");
  assert.equal(S.auditActor({ by: "" }), "总管");
  assert.equal(S.auditActor({ by: "   " }), "总管");
  assert.equal(S.auditActor({ by: 123 }), "总管");
  assert.equal(S.auditActor({ by: "a".repeat(30) }), "a".repeat(20));
  assert.equal(S.auditActor({ by: "总管大人0123456789ABCDEF" }).length, 20);
});

test("U9 listAudit：倒序返回，limit 越界/非法时默认 100，支持小数下取整", () => {
  if (fs.existsSync(AUDIT_FILE)) fs.unlinkSync(AUDIT_FILE);
  assert.deepEqual(S.listAudit(), []);
  S.appendAudit("a.one", "t:1", "d1", "chovy");
  S.appendAudit("a.two", "t:2", "d2", "chovy");
  S.appendAudit("a.three", "t:3", "d3", "chovy");
  const all = S.listAudit();
  assert.equal(all.length, 3);
  assert.equal(all[0].action, "a.three"); // 最新在前
  assert.equal(all[2].action, "a.one");
  assert.equal(S.listAudit(2).length, 2);
  assert.equal(S.listAudit(2)[0].action, "a.three");
  assert.equal(S.listAudit(1)[0].action, "a.three");
  assert.equal(S.listAudit(0).length, 3); // 0 非法 → 默认 100
  assert.equal(S.listAudit(-5).length, 3);
  assert.equal(S.listAudit(NaN).length, 3);
  assert.equal(S.listAudit("2").length, 3); // 字符串非法 → 默认 100
  assert.equal(S.listAudit(1.7).length, 1); // 下取整
  assert.equal(S.listAudit(100).length, 3);
  // 损坏的审计文件按空数组处理，不抛错
  fs.writeFileSync(AUDIT_FILE, "{not json");
  assert.deepEqual(S.listAudit(), []);
  fs.unlinkSync(AUDIT_FILE);
});

// ---------- 7. ISO 周 ----------
test("U10 isoWeekOf / isoWeekMonday：ISO 周定义——2026-12-02 是 W49，2026-W01 周一是 2025-12-29", () => {
  assert.deepEqual(S.isoWeekOf(new Date(2026, 11, 2)), { year: 2026, week: 49, label: "2026-W49" });
  assert.deepEqual(S.isoWeekOf(new Date(2026, 0, 1)), { year: 2026, week: 1, label: "2026-W01" });
  assert.deepEqual(S.isoWeekOf(new Date(2025, 11, 29)), { year: 2026, week: 1, label: "2026-W01" });
  assert.equal(S.isoWeekMonday(2026, 1).toISOString(), "2025-12-29T00:00:00.000Z");
  assert.equal(S.isoWeekMonday(2026, 53).toISOString(), "2026-12-28T00:00:00.000Z");
  assert.equal(S.isoWeekOf(S.isoWeekMonday(2026, 53)).label, "2026-W53");
});

test("U11 parseWeekParam：缺省为本周；2025 无 W53；W00/W54/格式错回 null", () => {
  const now = S.isoWeekOf(new Date());
  const dflt = S.parseWeekParam(null);
  assert.equal(dflt.label, now.label);
  assert.equal(S.parseWeekParam(undefined).label, now.label);
  assert.equal(S.parseWeekParam("").label, now.label);
  assert.equal(S.parseWeekParam("2026-W01").label, "2026-W01");
  assert.equal(S.parseWeekParam("2026-W01").start.toISOString(), "2025-12-29T00:00:00.000Z");
  assert.equal(S.parseWeekParam("2026-W01").end.toISOString(), "2026-01-05T00:00:00.000Z");
  assert.equal(S.parseWeekParam("2026-W53").label, "2026-W53"); // 2026 有 53 周
  assert.equal(S.parseWeekParam("2025-W53"), null); // 2025 只有 52 周
  assert.equal(S.parseWeekParam("2026-W00"), null);
  assert.equal(S.parseWeekParam("2026-W54"), null);
  assert.equal(S.parseWeekParam("2026-W1"), null);
  assert.equal(S.parseWeekParam("2026-1"), null);
  assert.equal(S.parseWeekParam("abcd"), null);
  assert.equal(S.parseWeekParam("2026-WAB"), null);
  assert.equal(S.parseWeekParam(202601), null);
});

test("U12 inWeek：左闭右开区间，无效时间回 false", () => {
  const start = Date.parse("2026-11-30T00:00:00.000Z");
  const end = Date.parse("2026-12-07T00:00:00.000Z");
  assert.equal(S.inWeek("2026-11-30T00:00:00.000Z", start, end), true); // 起点含
  assert.equal(S.inWeek("2026-12-06T23:59:59.999Z", start, end), true);
  assert.equal(S.inWeek("2026-12-07T00:00:00.000Z", start, end), false); // 终点不含
  assert.equal(S.inWeek("2026-11-29T23:59:59.999Z", start, end), false);
  assert.equal(S.inWeek("", start, end), false);
  assert.equal(S.inWeek(null, start, end), false);
  assert.equal(S.inWeek("not-a-date", start, end), false);
});

// ---------- 8. CSV ----------
test("U13 csvCell / reportToCsv：含逗号/引号/换行加引号转义，null 变空", () => {
  assert.equal(S.csvCell(null), "");
  assert.equal(S.csvCell(undefined), "");
  assert.equal(S.csvCell(5), "5");
  assert.equal(S.csvCell("abc"), "abc");
  assert.equal(S.csvCell("a,b"), '"a,b"');
  assert.equal(S.csvCell('a"b'), '"a""b"');
  assert.equal(S.csvCell("a\nb"), '"a\nb"');
  const csv = S.reportToCsv({ usage: { members: [
    { name: "w1", week_pct: 45, extra: null, reset: "2026-12-06", asof: "2026-12-02" },
    { name: "w,2", week_pct: null, extra: 3, reset: null, asof: null },
  ] } });
  assert.equal(csv, "member,week_pct,extra,reset,asof\nw1,45,,2026-12-06,2026-12-02\n\"w,2\",,3,,\n");
  assert.equal(S.reportToCsv({ usage: { members: [] } }), "member,week_pct,extra,reset,asof\n");
});

// ---------- 9. 消息与归档 ----------
test("U14 urgencyOf / sortMessages：urgent 在前，组内时间倒序，老消息无字段按 normal", () => {
  assert.equal(S.urgencyOf({ urgency: "urgent" }), "urgent");
  assert.equal(S.urgencyOf({ urgency: "normal" }), "normal");
  assert.equal(S.urgencyOf({}), "normal");
  assert.equal(S.urgencyOf(null), "normal");
  assert.equal(S.urgencyOf({ urgency: "URGENT" }), "normal"); // 大小写敏感
  const sorted = S.sortMessages([
    { id: 1, urgency: "normal", createdAt: "2026-12-02T10:00:00.000Z" },
    { id: 2, urgency: "urgent", createdAt: "2026-12-02T09:00:00.000Z" },
    { id: 3, createdAt: "2026-12-02T11:00:00.000Z" },
    { id: 4, urgency: "urgent", createdAt: "2026-12-02T12:00:00.000Z" },
  ]);
  assert.deepEqual(sorted.map((m) => m.id), [4, 2, 3, 1]);
  assert.deepEqual(S.sortMessages([]), []);
});

test("U15 isArchived：只有 archived 为 true 才算归档", () => {
  assert.equal(S.isArchived({ archived: true }), true);
  assert.equal(S.isArchived({ archived: false }), false);
  assert.equal(S.isArchived({}), false);
  assert.equal(S.isArchived(null), false);
  assert.equal(S.isArchived(undefined), false);
  assert.equal(S.isArchived({ archived: 1 }), true); // 真值即归档
});

// ---------- 10. 文件类型 / 档案 / 评审 / 产出 ----------
test("U16 fileKind：扩展名大小写不敏感，未知与无扩展名归 other", () => {
  for (const n of ["a.jpg", "a.JPEG", "a.png", "a.gif", "a.webp"]) assert.equal(S.fileKind(n), "image", n);
  for (const n of ["a.mp4", "a.webm", "a.mov"]) assert.equal(S.fileKind(n), "video", n);
  for (const n of ["a.txt", "a.md", "a.py", "a.js", "a.mjs", "a.json", "a.html"]) assert.equal(S.fileKind(n), "doc", n);
  for (const n of ["a.zip", "a.pdf", "a", "a.tar.gz", ".hidden"]) assert.equal(S.fileKind(n), "other", n);
});

test("U17 profileByName / reviewOf：未设档案与未评审时取默认值", () => {
  const list = [{ name: "worker-01", displayName: "阿一", position: "技术" }];
  assert.deepEqual(S.profileByName(list, "worker-01"), list[0]);
  assert.equal(S.profileByName(list, "worker-02"), null);
  assert.equal(S.profileByName([], "worker-01"), null);
  const reviews = { 5: { status: "approved" }, 6: { status: "rejected" } };
  assert.equal(S.reviewOf(reviews, 5), "approved");
  assert.equal(S.reviewOf(reviews, 6), "rejected");
  assert.equal(S.reviewOf(reviews, 7), "pending");
  assert.equal(S.reviewOf({}, 5), "pending");
});

test("U18 taskOutputs：标题/结果命中文件名或顶层目录名，最多 10 个", () => {
  const files = [
    { path: "projA/a.png", name: "a.png" },
    { path: "projB/b.md", name: "b.md" },
    { path: "c.txt", name: "c.txt" },
  ];
  assert.deepEqual(S.taskOutputs({ title: "做 projA 的图", result: "" }, files).map((f) => f.path), ["projA/a.png"]);
  assert.deepEqual(S.taskOutputs({ title: "x", result: "产出 b.md 已就绪" }, files).map((f) => f.path), ["projB/b.md"]);
  assert.deepEqual(S.taskOutputs({ title: "无关", result: "" }, files), []);
  const many = Array.from({ length: 12 }, (_, i) => ({ path: `p/f${i}.txt`, name: `f${i}.txt` }));
  assert.equal(S.taskOutputs({ title: "p", result: "" }, many).length, 10);
});

// ---------- 11. 任务搜索 ----------
test("U19 searchTasks：agent 精确匹配，q 标题正文子串不区分大小写，都不给返回全部", () => {
  const d = { events: [], tasks: [
    { id: 1, title: "Alpha 任务", body: "BODY ONE", assignee: "worker-01", status: "queued", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" },
    { id: 2, title: "beta", body: "nothing", assignee: "worker-02", status: "done", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" },
    { id: 3, title: "Gamma", body: "提到 alpha", assignee: "worker-01", status: "claimed", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" },
  ] };
  assert.deepEqual(S.searchTasks(d, "", "").map((t) => t.id), [1, 2, 3]);
  assert.deepEqual(S.searchTasks(d, "worker-01", "").map((t) => t.id), [1, 3]);
  assert.deepEqual(S.searchTasks(d, "worker-0", "").map((t) => t.id), []); // 精确匹配，不含子串
  assert.deepEqual(S.searchTasks(d, "", "ALPHA").map((t) => t.id), [1, 3]); // 大小写不敏感
  assert.deepEqual(S.searchTasks(d, "", "body one").map((t) => t.id), [1]); // 正文也搜
  assert.deepEqual(S.searchTasks(d, "worker-02", "alpha"), []);
  assert.deepEqual(S.searchTasks(d, "nobody", ""), []);
  assert.deepEqual(S.searchTasks(d, "", "zzz"), []);
  const withClaim = { events: [{ type: "task.claim", summary: "task #3 claimed by worker-01", at: "2026-12-01T01:00:00.000Z" }], tasks: d.tasks };
  assert.equal(S.searchTasks(withClaim, "", "")[2].claimedAt, "2026-12-01T01:00:00.000Z");
  assert.equal(S.searchTasks(withClaim, "", "")[0].claimedAt, null);
});

// ---------- 12. 在岗预检 ----------
test("U20 checkMemberLiveness：不存在/无 lastSeen/非法时间拒绝；恰好 30 分钟放行，超 30 分钟拒绝", () => {
  const now = Date.parse("2026-12-02T12:00:00.000Z");
  const iso = (ms) => new Date(ms).toISOString();
  const d = { agents: [
    { name: "w1", lastSeenAt: iso(now - 29 * 60 * 1000) },
    { name: "w2", lastSeenAt: iso(now - 30 * 60 * 1000) },
    { name: "w3", lastSeenAt: iso(now - 31 * 60 * 1000) },
    { name: "w4" },
    { name: "w5", lastSeenAt: "" },
    { name: "w6", lastSeenAt: "not-a-date" },
    { name: "w7", lastSeenAt: iso(now + 5 * 60 * 1000) }, // 未来时间：不算静默
  ] };
  let g = S.checkMemberLiveness(d, "w1", now);
  assert.equal(g.ok, true); assert.equal(g.silentMinutes, 29);
  g = S.checkMemberLiveness(d, "w2", now); // 边界：恰好 30 分钟放行
  assert.equal(g.ok, true); assert.equal(g.silentMinutes, 30);
  g = S.checkMemberLiveness(d, "w3", now);
  assert.equal(g.ok, false); assert.equal(g.silentMinutes, 31);
  assert.match(g.reason, /31 分钟/);
  for (const name of ["w4", "w5", "w6"]) {
    g = S.checkMemberLiveness(d, name, now);
    assert.equal(g.ok, false, name); assert.equal(g.silentMinutes, null, name);
    assert.match(g.reason, /无 lastSeen 记录/, name);
  }
  g = S.checkMemberLiveness(d, "ghost", now);
  assert.equal(g.ok, false); assert.equal(g.silentMinutes, null);
  assert.match(g.reason, /不存在/);
  g = S.checkMemberLiveness(d, "w7", now);
  assert.equal(g.ok, true); assert.equal(g.silentMinutes, 0);
  // nowMs 非法时回落到 Date.now：用当前时间的成员必放行
  const dNow = { agents: [{ name: "w1", lastSeenAt: new Date().toISOString() }] };
  assert.equal(S.checkMemberLiveness(dNow, "w1", NaN).ok, true);
  assert.equal(S.checkMemberLiveness(dNow, "w1").ok, true);
});

test("U21 livenessRefusalDetail：静默未知时写“未知（无 lastSeen 记录）”", () => {
  const gate = { silentMinutes: 45, reason: "成员 w3 已静默 45 分钟（超 30 分钟），拒绝派发" };
  const s = S.livenessRefusalDetail("w3", gate, "派发");
  assert.match(s, /拒绝派发给 w3/); assert.match(s, /静默 45 分钟/); assert.match(s, /未建任务/);
  const unknown = S.livenessRefusalDetail("w4", { silentMinutes: null, reason: "成员 w4 无 lastSeen 记录，按静默处理，拒绝派发" }, "改派");
  assert.match(unknown, /拒绝改派给 w4/); assert.match(unknown, /未知（无 lastSeen 记录）/);
});

// ---------- 13. 在岗候选 ----------
test("U22 onDutyWorkers：只取 10 分钟内在岗 worker，排除 console 服务号、归档与原成员，按进行中任务数升序、同数按名排序", () => {
  const now = Date.now();
  const iso = (msAgo) => new Date(now - msAgo).toISOString();
  const d = { agents: [
    { name: "worker-01", role: "worker", lastSeenAt: iso(60 * 1000) },
    { name: "worker-02", role: "worker", lastSeenAt: iso(60 * 1000) },
    { name: "worker-03", role: "worker", lastSeenAt: iso(45 * 60 * 1000) }, // 静默
    { name: "worker-04", role: "worker", lastSeenAt: iso(60 * 1000), archived: true },
    { name: "chovy", role: "coordinator", lastSeenAt: iso(60 * 1000) },
    { name: "console", role: "worker", lastSeenAt: iso(60 * 1000) }, // 服务号按名字排除
  ], tasks: [
    { status: "queued", assignee: "worker-02" },
    { status: "claimed", assignee: "worker-01", claimedBy: "worker-01" },
    { status: "done", assignee: "worker-01" }, // 已完成不计进行中
    { status: "cancelled", assignee: "worker-02" }, // 已取消不计
    { status: "queued", assignee: "worker-03" },
  ] };
  // worker-01 进行中 1 个，worker-02 进行中 1 个 → 同数按名字排序
  assert.deepEqual(S.onDutyWorkers(d, now, new Set()), ["worker-01", "worker-02"]);
  // 排除原成员
  assert.deepEqual(S.onDutyWorkers(d, now, new Set(["worker-01"])), ["worker-02"]);
  assert.deepEqual(S.onDutyWorkers(d, now, new Set(["worker-01", "worker-02"])), []);
  // 进行中任务数少的优先：给 worker-01 再加一个排队任务
  const d2 = JSON.parse(JSON.stringify(d));
  d2.tasks.push({ status: "queued", assignee: "worker-01" });
  assert.deepEqual(S.onDutyWorkers(d2, now, new Set()), ["worker-02", "worker-01"]);
  // 恰好 10 分钟在岗算在岗（<= PRESENT_MS），11 分钟不算
  const d3 = { agents: [
    { name: "a", role: "worker", lastSeenAt: iso(10 * 60 * 1000) },
    { name: "b", role: "worker", lastSeenAt: iso(10 * 60 * 1000 + 1000) },
  ], tasks: [] };
  assert.deepEqual(S.onDutyWorkers(d3, now, new Set()), ["a"]);
});

// ---------- 14. 心跳采样 uptime ----------
test("U23 memberUptime：窗口内无采样回 null；采样占比按 lastSeen 距采样时刻 ≤10 分钟计", () => {
  if (fs.existsSync(HEARTBEAT_LOG_FILE)) fs.unlinkSync(HEARTBEAT_LOG_FILE);
  const now = Date.now();
  assert.equal(S.memberUptime("w1", 24 * 60 * 60 * 1000, now), null);
  const iso = (t) => new Date(t).toISOString();
  // 三笔采样：当前在岗、5 分钟前在岗、20 分钟前采样但 lastSeen 已是 40 分钟前（缺席）
  S.appendHeartbeatSamples([{ name: "w1", lastSeenAt: iso(now) }], now);
  S.appendHeartbeatSamples([{ name: "w1", lastSeenAt: iso(now - 5 * 60 * 1000) }], now - 5 * 60 * 1000);
  S.appendHeartbeatSamples([{ name: "w1", lastSeenAt: iso(now - 40 * 60 * 1000) }], now - 20 * 60 * 1000);
  // lastSeen 缺失的采样记 null，不算在岗
  S.appendHeartbeatSamples([{ name: "w2", lastSeenAt: null }], now);
  assert.equal(S.memberUptime("w1", 24 * 60 * 60 * 1000, now), 2 / 3);
  assert.equal(S.memberUptime("w1", 10 * 60 * 1000, now), 1); // 窗口只含最新一笔
  assert.equal(S.memberUptime("w2", 24 * 60 * 60 * 1000, now), 0);
  assert.equal(S.memberUptime("ghost", 24 * 60 * 60 * 1000, now), null);
  // 损坏的行跳过不影响计算
  fs.appendFileSync(HEARTBEAT_LOG_FILE, "{broken json\n");
  assert.equal(S.memberUptime("w1", 24 * 60 * 60 * 1000, now), 2 / 3);
});

// ---------- 15. 工作区用量与清理 ----------
test("U24 resolveSafe / wsWalk：根内路径放行，.. 穿越回 null", () => {
  fs.mkdirSync(path.join(WS_ROOT, "a", "sub"), { recursive: true });
  fs.writeFileSync(path.join(WS_ROOT, "a", "f.txt"), "x");
  assert.equal(S.resolveSafe(""), WS_ROOT);
  assert.equal(S.resolveSafe("a/b"), path.join(WS_ROOT, "a", "b"));
  assert.equal(S.resolveSafe(".."), null);
  assert.equal(S.resolveSafe("../x"), null);
  assert.equal(S.resolveSafe("a/../../x"), null);
  assert.deepEqual(S.wsWalk("no-such-dir"), null);
  const walked = S.wsWalk("a");
  assert.equal(walked.length, 1);
  assert.equal(walked[0].path, "a/f.txt");
  assert.equal(walked[0].kind, "doc");
});

test("U25 wsUsage：根文件只计总量不进目录，目录按顶层汇总并按名排序", () => {
  const u = path.join(WS_ROOT, "u1");
  fs.mkdirSync(path.join(u, "projA"), { recursive: true });
  fs.mkdirSync(path.join(u, "projB"), { recursive: true });
  fs.writeFileSync(path.join(u, "projA", "x.png"), Buffer.alloc(10));
  fs.writeFileSync(path.join(u, "projA", "y.txt"), Buffer.alloc(20));
  fs.writeFileSync(path.join(u, "projB", "v.mp4"), Buffer.alloc(100));
  fs.writeFileSync(path.join(u, "root.md"), Buffer.alloc(7));
  const S2 = new Function("fs", "path", "AUDIT_FILE", "HEARTBEAT_LOG_FILE", "WS_ROOT", [
    ...constParts, ...fnParts,
    "return { " + FN_NAMES.join(", ") + " };",
  ].join("\n"))(fs, path, AUDIT_FILE, HEARTBEAT_LOG_FILE, u);
  const usage = S2.wsUsage();
  assert.equal(usage.totalFiles, 4);
  assert.equal(usage.totalBytes, 137);
  assert.deepEqual(usage.dirs, [
    { name: "projA", bytes: 30, files: 2 },
    { name: "projB", bytes: 100, files: 1 },
  ]);
});

test("U26 wsCleanupTopDir：只删超期文件，返回按路径排序的删除清单", () => {
  const c = path.join(WS_ROOT, "c1");
  fs.mkdirSync(path.join(c, "projA"), { recursive: true });
  const oldF = path.join(c, "projA", "old.txt");
  const newF = path.join(c, "projA", "new.txt");
  fs.writeFileSync(oldF, Buffer.alloc(30));
  fs.writeFileSync(newF, Buffer.alloc(20));
  const fortyDaysAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  fs.utimesSync(oldF, fortyDaysAgo, fortyDaysAgo);
  const S3 = new Function("fs", "path", "AUDIT_FILE", "HEARTBEAT_LOG_FILE", "WS_ROOT", [
    ...constParts, ...fnParts,
    "return { " + FN_NAMES.join(", ") + " };",
  ].join("\n"))(fs, path, AUDIT_FILE, HEARTBEAT_LOG_FILE, c);
  const deleted = S3.wsCleanupTopDir("projA", 30);
  assert.deepEqual(deleted, [{ path: "projA/old.txt", bytes: 30 }]);
  assert.equal(fs.existsSync(oldF), false);
  assert.equal(fs.existsSync(newF), true);
  // 不存在的目录删 0 个，不抛错
  assert.deepEqual(S3.wsCleanupTopDir("no-such", 30), []);
  // days=0：截止为现在，把剩余文件的 mtime 明确拨到 1 秒前，避免与截止同毫秒抖动
  const oneSecAgo = new Date(Date.now() - 1000);
  fs.utimesSync(newF, oneSecAgo, oneSecAgo);
  const deleted2 = S3.wsCleanupTopDir("projA", 0);
  assert.deepEqual(deleted2, [{ path: "projA/new.txt", bytes: 20 }]);
});
