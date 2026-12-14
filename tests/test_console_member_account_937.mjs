// tests/test_console_member_account_937.mjs — 任务 #937 成员账号信息。
// 运行：node --test tests/test_console_member_account_937.mjs
// 基线对照：TEST_CONSOLE_HTML=<console-v121.html> TEST_SERVER_SRC=<server-v115.mjs>
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
// 缺省被测路径（#949）：优先仓库 ../console/ 下现行版（仓库根旧
// console.html/server.mjs 会遮蔽），无 console/ 时回落同级交付布局
// ../console.html、../server.mjs；环境变量覆盖保留。
const consoleHtmlPath = path.join(HERE, "..", "console", "console.html");
const siblingHtmlPath = path.join(HERE, "..", "console.html");
const consoleServerPath = path.join(HERE, "..", "console", "server.mjs");
const siblingServerPath = path.join(HERE, "..", "server.mjs");
const defaultHtmlPath = fs.existsSync(consoleHtmlPath) ? consoleHtmlPath : siblingHtmlPath;
const defaultServerPath = fs.existsSync(consoleServerPath) ? consoleServerPath : siblingServerPath;
const HTML = fs.readFileSync(process.env.TEST_CONSOLE_HTML || defaultHtmlPath, "utf8");
const SERVER_SRC = process.env.TEST_SERVER_SRC || defaultServerPath;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "task937-"));
fs.copyFileSync(path.resolve(SERVER_SRC), path.join(tmp, "server-under-test.mjs"));
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback(){throw new Error('stub')}\n"
  + "export function writeUsageFile(){throw new Error('stub')}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");
const mod = await import(pathToFileURL(path.join(tmp, "server-under-test.mjs")).href);

test("种子已知值：三成员助手名/邮箱/浏览器，账号名未记录不编造", () => {
  assert.equal(typeof mod.profileAccount, "function", "基线无 profileAccount");
  const c = mod.profileAccount("chovy", null);
  assert.equal(c.assistantName, "Chovy");
  assert.equal(c.museMail, "chovy@muse.ai");
  assert.equal(c.accountName, null);
  const w1 = mod.profileAccount("worker-01", null);
  assert.equal(w1.museMail, "chovy-worker-01@muse.ai");
  assert.equal(w1.museMailStatus, "已开通");
  assert.equal(w1.browserProfile, "9222/6081");
  const w2 = mod.profileAccount("worker-02", null);
  assert.equal(w2.assistantName, "Muse");
  assert.equal(w2.museMail, null);
  assert.equal(w2.museMailStatus, "未开通");
  assert.equal(w2.browserProfile, "9223/6080");
  assert.equal(w2.accountName, null);
});

test("保存值优先于种子，显式 null 显示未记录不回种子", () => {
  const saved = mod.profileAccount("worker-02",
    { accountName: "yu@example.com", assistantName: null, joinedDate: "2026-11-30" });
  assert.equal(saved.accountName, "yu@example.com");
  assert.equal(saved.assistantName, null);
  assert.equal(saved.joinedDate, "2026-11-30");
  assert.equal(saved.browserProfile, "9223/6080"); // 未存字段回种子
  const unknown = mod.profileAccount("new-member", null);
  assert.deepEqual(Object.values(unknown), [null, null, null, null, null, null]);
});

test("字段表不含密码/令牌，服务端拒绝存秘密", () => {
  assert.ok(!mod.PROFILE_ACCOUNT_FIELDS.some((k) => /pass|token|secret/i.test(k)));
  const src = fs.readFileSync(path.resolve(SERVER_SRC), "utf8");
  assert.match(src, /档案不存密码或令牌/);
  assert.match(src, /museMailStatus 须为已开通或未开通/);
});

test("成员详情置顶账号信息区，空值未记录", () => {
  assert.match(HTML, /function accountInfoHtml/);
  assert.match(HTML, /账号信息/);
  assert.match(HTML, /未记录/);
  const detailAt = HTML.indexOf("accountInfoHtml(m, prof)");
  const gridAt = HTML.indexOf('<div class="detail-grid">', detailAt);
  assert.ok(detailAt > 0 && gridAt > detailAt, "账号区不在详情网格之前置顶");
});

test("总览成员卡显示账号名一行小字", () => {
  assert.match(HTML, /账号：\$\{esc\(\(a\.account && a\.account\.accountName\) \|\| '未记录'\)\}/);
});

test("编辑保存包含六个账号字段", () => {
  for (const id of ["profile-account-name", "profile-assistant-name", "profile-muse-mail",
                    "profile-muse-mail-status", "profile-browser", "profile-joined"])
    assert.ok(HTML.includes(id), id);
  for (const k of ["accountName", "assistantName", "museMail", "museMailStatus",
                   "browserProfile", "joinedDate"])
    assert.ok(HTML.includes(k + ":"), k);
});
