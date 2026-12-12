// 任务 #855：回收站清除入口管理令牌提示（提示型，不发无令牌清除请求）。
// 用法：node tests/test_console_trash_admin_hint_855.mjs [console.html 路径]
// 缺省测交付目录的 ../console.html；传基线路径可做对照（应至少 3 项失败）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2] || join(here, "..", "console", "console.html"); // #1024 缺省指现行版（原 console-v109.html 已删）
const html = readFileSync(target, "utf8");

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log("ok - " + name); }
  else { fail++; console.log("FAIL - " + name); }
}

// 回收站区块与清除函数体
const secStart = html.indexOf('id="ws-trash"');
const secEnd = html.indexOf("</section>", secStart);
const section = secStart >= 0 && secEnd > secStart ? html.slice(secStart, secEnd) : "";
const purgeStart = html.indexOf("function purgeWsTrash(path)");
const purgeEnd = html.indexOf("/* ---------- 用量 ---------- */", purgeStart);
const purgeFn = purgeStart >= 0 && purgeEnd > purgeStart ? html.slice(purgeStart, purgeEnd) : "";

check("回收站区块存在", section.length > 0);
check("区块说明提示彻底清除需总管侧工具带管理令牌执行",
  section.includes("彻底清除需总管侧工具带管理令牌执行"));
check("区块说明提示浏览器不保存管理令牌",
  section.includes("浏览器不保存管理令牌"));
check("清除按钮标明需管理令牌且带 title 提示",
  html.includes("彻底清除（需管理令牌）") &&
  html.includes('title="需总管侧工具带管理令牌执行，浏览器不保存管理令牌"'));
check("清除入口为提示型：函数内有明确中文提示且声明未发送清除请求",
  purgeFn.includes("彻底清除需总管侧工具带管理令牌执行") &&
  purgeFn.includes("未发送清除请求"));
check("清除入口不发请求：函数内无 apiFetch / fetch / DELETE / 清除接口路径",
  purgeFn.length > 0 &&
  !purgeFn.includes("apiFetch") &&
  !purgeFn.includes("fetch(") &&
  !purgeFn.includes("DELETE") &&
  !purgeFn.includes("/api/ws/trash?path="));
check("旧的直接彻底删除确认与成功文案已移除",
  !purgeFn.includes("后无法恢复，确定吗") && !purgeFn.includes("已彻底删除"));
check("页面不含管理令牌头名/环境变量名（更无令牌值）",
  !html.includes("x-fleet-admin-token") && !html.includes("FLEET_WS_ADMIN_TOKEN"));
check("不新增 localStorage 存令牌：localStorage 出现次数不超现行基线 9 且不与令牌相关", // #1024 现行版 7 处 + #1021 草稿 2 处
  (html.match(/localStorage/g) || []).length <= 9 &&
  !/localStorage[^\n]*(token|令牌|admin)/i.test(html));
check("恢复入口不受影响：仍 POST /api/ws/trash/restore",
  html.includes("apiFetch('/api/ws/trash/restore?path='") &&
  html.includes("data-trash-restore"));
check("回收站列表/刷新不受影响：仍 GET /api/ws/trash 且有刷新按钮",
  html.includes("apiFetch('/api/ws/trash')") && section.includes('id="ws-trash-refresh"'));
check("页面高度不增：回收站区块仍只有 1 个说明段与 1 个工具栏行",
  (section.match(/<p /g) || []).length === 1 &&
  (section.match(/class="toolbar"/g) || []).length === 1 &&
  section.includes('<p class="text-dim" style="margin:0 0 8px">'));
check("清除按钮仍在原操作行内（与恢复同行，不新增行）",
  /trash-row__actions[\s\S]{0,400}data-trash-restore[\s\S]{0,400}data-trash-purge/.test(html));

// 内联 JS 可编译
let compiled = false, scriptCount = 0;
try {
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    new vm.Script(m[1]);
    scriptCount++;
  }
  compiled = scriptCount > 0;
} catch { compiled = false; }
check("内联 JS 可编译（" + scriptCount + " 段）", compiled);

console.log(`\n${pass} 通过 / ${fail} 失败（目标：${target}）`);
process.exit(fail ? 1 : 0);
