// tests/test_test_default_paths_guard_949.mjs — 任务 #949 新守卫。
// 扫描 tests/test_*.mjs：凡缺省被测路径字面量指向仓库根裸名
// console.html / server.mjs / core.mjs（path.join(HERE, "..", "console.html")
// 一类），且文件内没有 console/ 优先分支（console/console.html、
// console/server.mjs 对应字面量 + existsSync 选择；core.mjs 对应
// ghostbus-core-938.mjs 优先、core.mjs 回落），即失败并列出文件名。
// 背景：仓库根旧 console.html/server.mjs/core.mjs 会遮蔽现行版
// （console/ 与 ghostbus-core-938.mjs），tests-stubs 33 红根因。
// 运行：node --test tests/test_test_default_paths_guard_949.mjs
// #1891 候选：按 section 扫描（合并布局），白名单按节存活判定，见下。
// 扫描目录可用 TESTS_DIR 覆盖（默认本文件所在目录）；守卫自身文件
// 排除在扫描外（内含自测夹具的违规样本字符串）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SELF = path.basename(fileURLToPath(import.meta.url));
const SCAN_DIR = process.env.TESTS_DIR
  ? path.resolve(process.env.TESTS_DIR)
  : HERE;

const BARE_NAMES = ["console.html", "server.mjs", "core.mjs"];

// 找出源码中指向仓库根裸名的缺省路径字面量：
//   path.join(HERE, "..", "console.html") / path.join(here, '..', 'core.mjs')
//   "../console.html" / '../server.mjs'
function bareDefaults(src) {
  const found = [];
  for (const name of BARE_NAMES) {
    const esc = name.replace(".", "\\.");
    const joinRe = new RegExp(
      `path\\.join\\(\\s*\\w+\\s*,\\s*["']\\.\\.["']\\s*,\\s*["']${esc}["']\\s*\\)`, "g");
    const strRe = new RegExp(`["']\\.\\./${esc}["']`, "g");
    if (joinRe.test(src) || strRe.test(src)) found.push(name);
  }
  return found;
}

// 该裸名是否有优先分支：console.html/server.mjs 须有
// path.join(..., "console", "<同名>") 字面量且文件用 existsSync 选择；
// core.mjs 须有 ghostbus-core-938.mjs 字面量且用 existsSync 选择。
function hasPriorityBranch(src, name) {
  if (!/existsSync\s*\(/.test(src)) return false;
  if (name === "core.mjs") return src.includes("ghostbus-core-938.mjs");
  const esc = name.replace(".", "\\.");
  return new RegExp(
    `path\\.join\\([^)]*["']console["']\\s*,\\s*["']${esc}["']`).test(src)
    || src.includes(`console/${name}`);
}


// 总管验收时补（2026-12-12 00:49 轮）：以下 7 件是钉版基线候选列表或旧 core
// 夹具，裸名只是候选回落、且注释写明勿当现行版，属有意钉版不是遮蔽假红。
// 白名单逐件写理由；条目失效（文件消失或已无裸名）时守卫同样失败，防白名单烂掉。
const ALLOWLIST = {
  "test_auto_reassign_toggle_audit.mjs": "候选列表：server-audit-toggle.mjs 优先，裸名 server.mjs 仅回落",
  "test_console_auto_reassign_live.mjs": "基线候选：server-v69.mjs.b64 优先，裸名仅回落且注释写明非 v69",
  "test_console_auto_reassign_progress.mjs": "基线候选：版本化基线优先，裸名仅回落",
  // #1891 退役：test_console_scan_alerts.mjs 在合并布局无文件亦无 section
  // 标记（2026-12-16 实查 run/tests 全件 grep 0 命中），白名单条目已失效，
  // 按守卫自身规则移除；该文件若以未合并形态回来，守卫会响亮红并提示重加。
  "test_console_usage_mini_thresholds.mjs": "夹具候选：console-694.html 优先，裸名仅回落且注释写明勿动",
  "test_list_tasks_pagination.mjs": "旧 core 夹具：测 #641 前后 core.mjs 钉版行为",
  "test_ref_read.mjs": "旧 core 夹具：测 #641 ref 读钉版行为",
};

export function scanSource(src) {
  return bareDefaults(src).filter((name) => !hasPriorityBranch(src, name));
}

// #1891：合并布局下原独立测试文件成为大文件里的 section
// （// ===== section: test_x.mjs (framework) =====）。按节扫描：
// 白名单按节名生效，容器文件其他节的违规不被白名单遮蔽；白名单条目
// 以「文件在场或同名 section 在场」判存活，皆无或节内已无裸名即失效红。
export function splitSections(file, src) {
  const parts = src.split(/^\/\/ ===== section: (\S+).*?=====$/m);
  const sections = [{ file, name: file, src: parts[0] }];
  for (let i = 1; i + 1 < parts.length; i += 2) {
    sections.push({ file, name: parts[i], src: parts[i + 1] });
  }
  return sections;
}

export function collectViolations(entries, { allowlist = ALLOWLIST,
    checkAllowlistPresence = true } = {}) {
  const sections = entries.flatMap((e) => splitSections(e.file, e.src));
  const violations = [];
  for (const sec of sections) {
    if (allowlist[sec.name]) continue;
    for (const name of scanSource(sec.src)) {
      const where = sec.name === sec.file ? sec.file : `${sec.file}[${sec.name}]`;
      violations.push(`${where}: 缺省路径指向仓库根裸名 ${name} 且无优先分支`);
    }
  }
  if (checkAllowlistPresence) {
    for (const f of Object.keys(allowlist)) {
      const alive = sections.filter((sec) => sec.name === f);
      if (alive.length === 0) {
        violations.push(`${f}: 白名单文件不存在（亦无同名 section），请移除白名单`);
      } else if (alive.every((sec) => scanSource(sec.src).length === 0)) {
        violations.push(`${f}: 白名单条目已失效（无裸名缺省），请移除白名单`);
      }
    }
  }
  return violations;
}

test("自测夹具：违规样本能检出", () => {
  const bad = [
    'const HERE = ".";',
    'const HTML = fs.readFileSync(path.join(HERE, "..", "console.html"), "utf8");',
    'const S = path.join(HERE, "..", "server.mjs");',
    "const C = path.join(here, '..', 'core.mjs');",
  ].join("\n");
  assert.deepEqual(scanSource(bad).sort(),
    ["console.html", "core.mjs", "server.mjs"]);
});

test("自测夹具：合规样本不误报", () => {
  const good = [
    'const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");',
    'const siblingHtmlPath = path.join(HERE, "..", "console.html");',
    'const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");',
    'const siblingServerPath = path.join(HERE, "..", "server.mjs");',
    'const core938Path = path.join(here, "..", "ghostbus-core-938.mjs");',
    "const siblingCorePath = path.join(here, '..', 'core.mjs');",
    "const p = fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath;",
  ].join("\n");
  assert.deepEqual(scanSource(good), []);
});

test("自测夹具：合并布局白名单按节生效，其他节违规不被遮蔽（#1891）", () => {
  const container = [
    'const A = path.join(HERE, "..", "server.mjs");',
    "// ===== section: test_ref_read.mjs (framework) =====",
    "const C = path.join(here, '..', 'core.mjs');",
    "// ===== section: test_other.mjs (framework) =====",
    'const H = path.join(HERE, "..", "console.html");',
  ].join("\n");
  const v = collectViolations(
    [{ file: "test_misc_container.mjs", src: container }],
    { allowlist: { "test_ref_read.mjs": "旧 core 夹具" } });
  assert.deepEqual(v.sort(), [
    "test_misc_container.mjs: 缺省路径指向仓库根裸名 server.mjs 且无优先分支",
    "test_misc_container.mjs[test_other.mjs]: 缺省路径指向仓库根裸名 console.html 且无优先分支",
  ]);
});

test("自测夹具：白名单条目失效与缺失都红（#1891 负面边界）", () => {
  const clean = "// ===== section: test_ref_read.mjs (framework) =====\nconst x = 1;";
  assert.deepEqual(collectViolations(
    [{ file: "test_misc_container.mjs", src: clean }],
    { allowlist: { "test_ref_read.mjs": "旧 core 夹具" } }),
    ["test_ref_read.mjs: 白名单条目已失效（无裸名缺省），请移除白名单"]);
  assert.deepEqual(collectViolations(
    [{ file: "test_misc_container.mjs", src: "const x = 1;" }],
    { allowlist: { "test_ref_read.mjs": "旧 core 夹具" } }),
    ["test_ref_read.mjs: 白名单文件不存在（亦无同名 section），请移除白名单"]);
});

test("tests/test_*.mjs 缺省路径不得指向仓库根裸名（无优先分支）", () => {
  const files = fs.readdirSync(SCAN_DIR)
    .filter((f) => /^test_.*\.mjs$/.test(f) && f !== SELF)
    .sort();
  assert.ok(files.length > 0, `扫描目录无 test_*.mjs：${SCAN_DIR}`);
  const entries = files.map((f) => ({
    file: f, src: fs.readFileSync(path.join(SCAN_DIR, f), "utf8") }));
  const violations = collectViolations(entries,
    { checkAllowlistPresence: !process.env.TESTS_DIR });
  assert.deepEqual(violations, [],
    `缺省路径守卫失败（扫描 ${files.length} 件）：\n${violations.join("\n")}`);
});
