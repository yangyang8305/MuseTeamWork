// 任务 #852：控制台工作区浏览器分页与 ETag 缓存测试。
// 跑法：node tests/test_console_ws_pagination_etag_852.mjs [server.mjs 路径] [console.html 路径]
// 缺省测交付目录的 ../server.mjs 与 ../console.html；基线对照把两个参数
// 指向基线文件即可（分页/ETag/前端控件相关项应失败，全量兼容项应通过）。
// 以子进程跑 server.mjs（临时 WS_ROOT、随机本地端口、桩
// server-usage-nudge-writeback.mjs），只打 GET /api/ws 与读 console.html
// 静态断言，不连现网、不需要任何真实令牌。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import vm from "node:vm";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverSrc = path.resolve(process.argv[2] || path.join(here, "..", "server-v108.mjs"));
const consoleSrc = path.resolve(process.argv[3] || path.join(here, "..", "console-v108.html"));

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, extra); }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ws852-"));
const wsRoot = path.join(tmp, "ws");
fs.mkdirSync(path.join(wsRoot, "d", "aa-dir"), { recursive: true });
for (let i = 1; i <= 7; i++)
  fs.writeFileSync(path.join(wsRoot, "d", `f0${i}.txt`), "x".repeat(i));
fs.copyFileSync(serverSrc, path.join(tmp, "server.mjs"));
fs.writeFileSync(path.join(tmp, "server-usage-nudge-writeback.mjs"),
  "export function runUsageNudgeWriteback(){return {ok:true,results:[]};}\n" +
  "export function writeUsageFile(){}\nexport function isUsageStale(){return false}\nexport function parseUsageResetMs(){return NaN}\n");
fs.writeFileSync(path.join(tmp, "console.html"), "<html></html>");

const port = await new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, [path.join(tmp, "server.mjs")], {
  env: { ...process.env, FLEET_CONSOLE_HOST: "127.0.0.1", FLEET_CONSOLE_PORT: String(port),
    FLEET_WS_ROOT: wsRoot, GHOSTBUS_DATA: path.join(tmp, "no-data.json"),
    RELAY_KEY_FILE: path.join(tmp, "no-relay-key.txt"),
    CONSOLE_AGENT_TOKEN_FILE: path.join(tmp, "no-console-token.txt") },
  stdio: ["ignore", "pipe", "pipe"],
});
let childLog = "";
child.stdout.on("data", (d) => { childLog += d; });
child.stderr.on("data", (d) => { childLog += d; });

async function get(qs, headers = {}) {
  const r = await fetch(`${base}/api/ws${qs}`, { headers });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, etag: r.headers.get("etag"), text, json };
}

try {
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    try { up = (await get("?dir=d")).status === 200; } catch {}
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  check("server up", up, childLog.slice(-500));

  // 全量兼容形态（旧调用）：不带分页参数仍是数组。
  const full = await get("?dir=d");
  check("no page params -> full array compat",
    full.status === 200 && Array.isArray(full.json) && full.json.length === 8,
    `status=${full.status} body=${full.text.slice(0, 200)}`);
  const fullNames = Array.isArray(full.json) ? full.json.map((f) => f.name) : [];

  // 分页切片：无重无漏、total 正确。
  const p1 = await get("?dir=d&limit=3&offset=0");
  const p2 = await get("?dir=d&limit=3&offset=3");
  const p3 = await get("?dir=d&limit=3&offset=6");
  const pagedNames = [p1, p2, p3].flatMap((p) =>
    p.json && Array.isArray(p.json.items) ? p.json.items.map((f) => f.name) : []);
  check("paged shape {items,total,limit,offset}",
    p1.status === 200 && p1.json && Array.isArray(p1.json.items) &&
    p1.json.total === 8 && p1.json.limit === 3 && p1.json.offset === 0,
    `status=${p1.status} body=${p1.text.slice(0, 200)}`);
  check("paged slices no dup no gap, same order as full",
    JSON.stringify(pagedNames) === JSON.stringify(fullNames) &&
    new Set(pagedNames).size === 8,
    `paged=${pagedNames} full=${fullNames}`);

  // 缺省值：只带 offset 时 limit 缺省 200；只带 limit 时 offset 缺省 0。
  const onlyOffset = await get("?dir=d&offset=5");
  check("offset only -> default limit=200",
    onlyOffset.json && onlyOffset.json.limit === 200 && onlyOffset.json.offset === 5 &&
    onlyOffset.json.total === 8 && (onlyOffset.json.items||[]).length === 3,
    onlyOffset.text.slice(0, 200));
  const onlyLimit = await get("?dir=d&limit=2");
  check("limit only -> default offset=0",
    onlyLimit.json && onlyLimit.json.offset === 0 && (onlyLimit.json.items||[]).length === 2,
    onlyLimit.text.slice(0, 200));

  // offset 越界：空 items、total 照常、不报错。
  const beyond = await get("?dir=d&limit=10&offset=999");
  check("offset beyond -> empty items, total correct",
    beyond.status === 200 && beyond.json && (beyond.json.items||[]).length === 0 &&
    beyond.json.total === 8, beyond.text.slice(0, 200));

  // 非法参数一律 400。
  for (const qs of ["limit=0", "limit=-1", "limit=1.5", "limit=abc", "limit=",
                    "offset=-1", "offset=abc", "offset=2.5", "limit=3&offset=-2"]) {
    const r = await get(`?dir=d&${qs}`);
    check(`illegal ${qs} -> 400`, r.status === 400, `status=${r.status}`);
  }

  // ETag：分页与全量形态都带强 ETag。
  check("paged response carries quoted ETag",
    !!p1.etag && /^"[^"]+"$/.test(p1.etag), `etag=${p1.etag}`);
  check("full-array response carries quoted ETag",
    !!full.etag && /^"[^"]+"$/.test(full.etag), `etag=${full.etag}`);

  // If-None-Match 未变 -> 304 空正文（两种形态）。
  const nm1 = await get("?dir=d&limit=3&offset=0",
    p1.etag ? { "If-None-Match": p1.etag } : {});
  check("If-None-Match paged -> 304 empty body",
    nm1.status === 304 && nm1.text === "" && nm1.etag === p1.etag,
    `status=${nm1.status} body=${nm1.text.slice(0, 100)}`);
  const nm2 = await get("?dir=d",
    full.etag ? { "If-None-Match": full.etag } : {});
  check("If-None-Match full -> 304 empty body",
    nm2.status === 304 && nm2.text === "", `status=${nm2.status}`);
  const nm3 = await get("?dir=d&limit=3&offset=0",
    { "If-None-Match": '"stale-etag"' });
  check("stale If-None-Match -> 200 with body",
    nm3.status === 200 && nm3.text.length > 0, `status=${nm3.status}`);

  // 目录变化 -> ETag 变、旧 ETag 不再 304、total 更新。
  fs.writeFileSync(path.join(wsRoot, "d", "f08.txt"), "new");
  const after = await get("?dir=d&limit=3&offset=0",
    p1.etag ? { "If-None-Match": p1.etag } : {});
  check("dir change -> 200, ETag differs, total updated",
    after.status === 200 && !!after.etag && after.etag !== p1.etag &&
    after.json && after.json.total === 9,
    `status=${after.status} etag=${after.etag} body=${after.text.slice(0, 200)}`);

  // 前端：翻页控件与总数、按页取数、ETag 刷新与 304 复用。
  const html = fs.readFileSync(consoleSrc, "utf8");
  check("frontend has prev/next/total controls",
    html.includes('id="ws-prev"') && html.includes('id="ws-next"') &&
    html.includes('id="ws-total"') && html.includes("上一页") && html.includes("下一页"));
  check("frontend loadWs fetches by page (limit/offset)",
    /loadWs[\s\S]{0,1200}limit=/.test(html) && html.includes("offset=") &&
    html.includes("WS_PAGE_SIZE"));
  check("frontend refresh sends If-None-Match and handles 304",
    html.includes("If-None-Match") && html.includes("304"));
  // 内联脚本语法可编译（等价 node --check 对页面脚本的检查）。
  let scriptsOk = true, scriptCount = 0;
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    scriptCount++;
    try { new vm.Script(m[1]); } catch (e) { scriptsOk = false; console.log("script error", e.message); }
  }
  check("frontend inline scripts compile", scriptsOk && scriptCount > 0,
    `scripts=${scriptCount}`);
} finally {
  child.kill("SIGTERM");
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
