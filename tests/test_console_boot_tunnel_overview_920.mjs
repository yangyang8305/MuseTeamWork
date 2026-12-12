// test_console_boot_tunnel_overview_920.mjs — 开机自检结果进控制台总览（任务 #920）。
// 抽取 console.html 中 boot-tunnel-920 纯函数块与异常区 computeExceptionZone
// 直接调用断言；不连现网、不调服务端。
// 运行：node --test tests/test_console_boot_tunnel_overview_920.mjs
// 对 v118 基线复跑：CONSOLE_FILE=../console-v118.html node --test tests/test_console_boot_tunnel_overview_920.mjs
// （基线无纯函数块与总览行，应多项失败。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = process.env.CONSOLE_FILE
  ? path.resolve(process.env.CONSOLE_FILE)
  : [path.join(HERE, "..", "console-v119.html"), path.join(HERE, "..", "console", "console.html"), path.join(HERE, "..", "console.html")].find(p => fs.existsSync(p));
const html = fs.readFileSync(FILE, "utf8");

function extract(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a < 0 || b < 0 || b <= a) return null;
  return html.slice(a, b);
}

let api = null;
try {
  const dep = extract("/* dep-cooldown-910:start */", "/* dep-cooldown-910:end */");
  const pure = extract("/* boot-tunnel-920:start */", "/* boot-tunnel-920:end */");
  const exc = extract("const EXC_STUCK_MS", "function excDetail");
  // #1030：#951 时间统一后纯函数块改走 fmtTimeAbs，沙箱须带上
  // 页面真实的 fmtTimeAbs 一组（抽取而非桩，同 changelog_930 #958 法）。
  const ta = html.indexOf("const fmtTimeAbs = ");
  const tb = html.indexOf("const jst = ");
  const timeHelpers = (ta >= 0 && tb > ta) ? html.slice(ta, tb) : "";
  if (dep && pure && exc && timeHelpers) {
    api = new Function(
      timeHelpers + dep + "\n" + pure + "\n" + exc +
      "\nreturn { BOOT_TUNNEL_PATH, bootTunnelModel, bootTunnelParse," +
      " bootTunnelLineText, bootTunnelJst, bootTunnelRedact," +
      " computeExceptionZone, EXC_CATS };"
    )();
  }
} catch (e) { api = null; }

const need = () => assert.ok(api, "boot-tunnel-920 纯函数块缺失或无法求值");
const PASS = { at: "2026-12-11T01:02:03.000Z", result: "PASS", summary: "隧道与中转均通" };
const FAIL = { at: "2026-12-11T01:02:03.000Z", result: "FAIL", summary: "隧道未通" };
const emptyState = { claimed: [], agents: [], done: [] };

test("PASS 显示判定时间（JST）＋结果＋摘要，不进异常区", () => {
  need();
  const m = api.bootTunnelModel(PASS);
  assert.equal(m.known, true);
  assert.equal(api.bootTunnelLineText(m),
    "开机自检 2026-12-11 10:02:03 JST · PASS · 隧道与中转均通");
  const z = api.computeExceptionZone(emptyState, [], 0, null, PASS);
  assert.equal(z.bootTunnel.count, 0);
  assert.equal(z.bootTunnel.known, true);
  assert.equal(z.total, 0);
  assert.equal(z.allOk, true);
});

test("FAIL 进异常区计数（小写 fail 同样认）", () => {
  need();
  for (const data of [FAIL, { ...FAIL, result: "fail" }, { ...FAIL, result: " Fail " }]) {
    const m = api.bootTunnelModel(data);
    assert.equal(m.known, true);
    assert.equal(m.result, "FAIL");
    assert.equal(m.exception, true);
    assert.equal(m.exceptionCount, 1);
    const z = api.computeExceptionZone(emptyState, [], 0, null, data);
    assert.equal(z.bootTunnel.count, 1);
    assert.equal(z.total, 1);
    assert.equal(z.allOk, false);
  }
  assert.ok(api.EXC_CATS.some(c => c.key === "bootTunnel" && c.label === "开机自检"));
});

test("文件缺失（null）显示未知、不进异常区", () => {
  need();
  const m = api.bootTunnelModel(null);
  assert.equal(m.known, false);
  assert.equal(api.bootTunnelLineText(m), "开机自检：暂无结果（设备重启后自检脚本会写这里，不影响使用）");
  const z = api.computeExceptionZone(emptyState, [], 0, null, null);
  assert.equal(z.bootTunnel.count, 0);
  assert.equal(z.bootTunnel.known, false);
  assert.equal(z.total, 0);
});

test("坏 JSON 显示未知", () => {
  need();
  assert.equal(api.bootTunnelParse("{not json").known, false);
  assert.equal(api.bootTunnelParse("").known, false);
  assert.equal(api.bootTunnelLineText(api.bootTunnelParse("[]")), "开机自检：暂无结果（设备重启后自检脚本会写这里，不影响使用）");
});

test("非法 result 显示未知、不进异常区", () => {
  need();
  for (const result of ["OK", "ERROR", "", "PASSED", 1, null]) {
    const m = api.bootTunnelModel({ ...PASS, result });
    assert.equal(m.known, false, String(result));
    assert.equal(m.exceptionCount, 0);
  }
});

test("字段缺失或类型不对显示未知", () => {
  need();
  for (const bad of [
    { result: "PASS", summary: "x" },
    { at: PASS.at, summary: "x" },
    { at: PASS.at, result: "PASS" },
    { ...PASS, at: 12345 },
    { ...PASS, at: "garbage" },
    { ...PASS, summary: 42 },
    [], "x", 42,
  ]) {
    assert.equal(api.bootTunnelModel(bad).known, false, JSON.stringify(bad));
  }
});

test("摘要脱敏：token/key/password/secret/Bearer 值不得原样显示", () => {
  need();
  const raw = "token=abc123 key: def456 password=hunter2 secret='s3cr3t' " +
    '"token": "quoted99" Authorization: Bearer xyz789 隧道未通';
  const m = api.bootTunnelModel({ ...FAIL, summary: raw });
  assert.equal(m.known, true);
  for (const leaked of ["abc123", "def456", "hunter2", "s3cr3t", "quoted99", "xyz789"]) {
    assert.ok(!m.summary.includes(leaked), leaked);
    assert.ok(!api.bootTunnelLineText(m).includes(leaked), leaked);
  }
  assert.ok(m.summary.includes("Bearer ***"));
  assert.ok(m.summary.includes("隧道未通"));
});

test("摘要截断显示", () => {
  need();
  const m = api.bootTunnelModel({ ...PASS, summary: "长".repeat(300) });
  assert.ok(m.summary.length <= 121);
  assert.ok(m.summary.endsWith("…"));
});

test("判定时间 JST 格式化（UTC+9，含跨日）", () => {
  need();
  assert.equal(api.bootTunnelJst("2026-12-11T01:02:03.000Z"), "2026-12-11 10:02:03 JST");
  assert.equal(api.bootTunnelJst("2026-12-11T16:30:00.000Z"), "2026-12-12 01:30:00 JST");
  assert.equal(api.bootTunnelJst("not-a-date"), null);
});

test("总览接线：固定文件路径、总览行元素与主刷新加载", () => {
  need();
  assert.equal(api.BOOT_TUNNEL_PATH, "boot-tunnel-latest.json");
  assert.ok(html.includes('id="ov-boot-tunnel"'));
  assert.ok(html.includes("loadBootTunnel();"));
  assert.ok(html.includes("/api/ws/file?path=' + encodeURIComponent(BOOT_TUNNEL_PATH)"));
});
