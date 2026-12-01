// test_fleet_ws_versions.mjs — fleet-ws 文件版本保留单体测试（任务 #295）。
// 用临时 FLEET_WS_ROOT 起真实 fleet-ws-versions.mjs 服务，跑 PUT/GET 全流程。
// 独立运行：node tests/test_fleet_ws_versions.mjs
// （与 fleet-ws-versions.mjs 的布局一致：本文件在 tests/ 下，服务端在上一级）。
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, "..", "fleet-ws-versions.mjs");
const PORT = 20000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = "test-token-295";
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-versions-"));

let n = 0;
let failed = 0;
function check(name, cond, extra = "") {
  n++;
  if (cond) console.log(`ok ${n} ${name}`);
  else { failed++; console.log(`not ok ${n} ${name} ${extra}`); }
}

const headers = { "x-fleet-token": TOKEN };
async function req(method, p, body) {
  return fetch(BASE + p, { method, headers, body });
}
async function put(rel, text) {
  const r = await req("PUT", "/files/" + rel, text);
  return r.status;
}
async function getText(rel) {
  const r = await req("GET", "/files/" + rel);
  return r.status === 200 ? await r.text() : null;
}
async function versions(rel) {
  const r = await req("GET", "/versions?path=" + encodeURIComponent(rel));
  return { status: r.status, list: r.status === 200 ? await r.json() : null };
}
async function versionBytes(rel, name) {
  const r = await req("GET", `/version?path=${encodeURIComponent(rel)}&name=${encodeURIComponent(name)}`);
  return { status: r.status, text: r.status === 200 ? await r.text() : null };
}

const server = spawn("node", [SERVER], {
  env: { ...process.env, FLEET_WS_ROOT: ROOT, FLEET_WS_PORT: String(PORT), FLEET_WS_TOKEN: TOKEN },
  stdio: "ignore",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  // 等服务就绪。
  let ready = false;
  for (let i = 0; i < 50 && !ready; i++) {
    try { if ((await req("GET", "/list?dir=.")).status === 200) ready = true; }
    catch { await sleep(100); }
  }
  check("服务就绪", ready);

  // 1. 新文件无版本。
  check("新文件 PUT 成功", (await put("a.txt", "v1")) === 200);
  const v0 = await versions("a.txt");
  check("新文件 /versions 返回空列表", v0.status === 200 && Array.isArray(v0.list) && v0.list.length === 0,
    JSON.stringify(v0));

  // 2/3/11. 覆盖写后旧版在列表里，内容与覆盖前一致，字段齐全。
  check("覆盖写 PUT 成功", (await put("a.txt", "v2")) === 200);
  const v1 = await versions("a.txt");
  check("覆盖后 /versions 有 1 个版本", v1.list && v1.list.length === 1, JSON.stringify(v1.list));
  const nameRe = /^a\.txt\.\d{8}-\d{6}(-\d+)?$/;
  check("版本名符合 原名.YYYYMMDD-HHMMSS 格式",
    v1.list && nameRe.test(v1.list[0].name), JSON.stringify(v1.list));
  check("版本列表字段 mtime/size 正确",
    v1.list && typeof v1.list[0].mtime === "string" && !Number.isNaN(Date.parse(v1.list[0].mtime)) &&
    v1.list[0].size === Buffer.byteLength("v1"), JSON.stringify(v1.list));
  const old = await versionBytes("a.txt", v1.list[0].name);
  check("旧版内容与覆盖前一致", old.status === 200 && old.text === "v1", JSON.stringify(old));
  check("GET /files 返回最新内容", (await getText("a.txt")) === "v2");

  // 4. 同一秒内两次覆盖产生两个不同版本名。
  await put("a.txt", "v3");
  await put("a.txt", "v4");
  const v2 = await versions("a.txt");
  check("同一秒两次覆盖产生 3 个不同版本",
    v2.list && v2.list.length === 3 && new Set(v2.list.map((e) => e.name)).size === 3,
    JSON.stringify(v2.list));

  // 5. 5 个上限：再覆盖 4 次（共 7 次覆盖写），只留最近 5 个版本，最旧的被清理。
  await put("a.txt", "v5");
  await put("a.txt", "v6");
  await put("a.txt", "v7");
  await put("a.txt", "v8");
  const v3 = await versions("a.txt");
  check("7 次覆盖后只留最近 5 个版本", v3.list && v3.list.length === 5, JSON.stringify(v3.list));
  const kept = [];
  for (const e of v3.list || []) kept.push((await versionBytes("a.txt", e.name)).text);
  check("留下的最旧版本内容是 v3（v1/v2 已被清理）",
    JSON.stringify(kept) === JSON.stringify(["v3", "v4", "v5", "v6", "v7"]),
    JSON.stringify(kept));

  // 6. .versions/ 目录内的文件覆盖不产生版本。
  check("写 .versions 内文件成功", (await put(".versions/manual.txt", "m1")) === 200);
  check("覆盖 .versions 内文件成功", (await put(".versions/manual.txt", "m2")) === 200);
  const vm = await versions(".versions/manual.txt");
  check(".versions 内文件覆盖不产生版本", vm.status === 200 && vm.list.length === 0,
    JSON.stringify(vm.list));

  // 7. 子目录文件同样保留版本。
  check("子目录新文件 PUT 成功", (await put("sub/b.txt", "s1")) === 200);
  check("子目录覆盖写成功", (await put("sub/b.txt", "s2")) === 200);
  const vs = await versions("sub/b.txt");
  check("子目录文件覆盖后有版本", vs.list && vs.list.length === 1, JSON.stringify(vs.list));
  const sold = await versionBytes("sub/b.txt", vs.list[0].name);
  check("子目录旧版内容一致", sold.status === 200 && sold.text === "s1");

  // 8. 穿越路径拒绝（PUT 用原始 HTTP 请求：fetch/new URL 会把 %2e%2e
  // 归一化掉；%2e%2e%2f 能完整到达服务端再被 resolveSafe 拒绝）。
  const travPut = await new Promise((resolve) => {
    const r = http.request({ host: "127.0.0.1", port: PORT, method: "PUT",
      path: "/files/%2e%2e%2fevil-295-traversal.txt", headers }, (res) => resolve(res.statusCode));
    r.on("error", () => resolve(0));
    r.end("x");
  });
  check("PUT 穿越路径返回 400", travPut === 400, String(travPut));
  check("穿越写没有逃出根目录",
    !fs.existsSync(path.join(os.tmpdir(), "evil-295-traversal.txt")));
  const travVers = await req("GET", "/versions?path=" + encodeURIComponent("../evil.txt"));
  check("GET /versions 穿越路径返回 400", travVers.status === 400, String(travVers.status));
  const travVer = await req("GET", "/version?path=" + encodeURIComponent("a.txt") +
    "&name=" + encodeURIComponent("../a.txt.20260101-000000"));
  check("GET /version 穿越名字返回 400", travVer.status === 400, String(travVer.status));

  // 9. 不存在的版本 404；无版本文件的 /versions 为空。
  const missing = await versionBytes("a.txt", "a.txt.20000101-000000");
  check("不存在的版本返回 404", missing.status === 404, String(missing.status));
  const noVer = await versions("nope.txt");
  check("不存在文件的 /versions 返回空列表", noVer.status === 200 && noVer.list.length === 0,
    JSON.stringify(noVer));

  // 10. 旧接口不受影响：/list、鉴权、DELETE。
  const list = await req("GET", "/list?dir=.");
  const items = list.status === 200 ? await list.json() : [];
  check("/list 仍列出文件", items.some((e) => e.name === "a.txt"), JSON.stringify(items));
  const badAuth = await fetch(BASE + "/list?dir=.", { headers: { "x-fleet-token": "wrong" } });
  check("错误 token 仍返回 403", badAuth.status === 403, String(badAuth.status));
  const del = await req("DELETE", "/files/sub/b.txt");
  check("DELETE 仍可用", del.status === 200 && (await getText("sub/b.txt")) === null);
} finally {
  server.kill();
  await sleep(300);
  fs.rmSync(ROOT, { recursive: true, force: true });
}

console.log(failed === 0 ? `全部通过：${n} 项` : `失败 ${failed}/${n} 项`);
process.exit(failed === 0 ? 0 : 1);
