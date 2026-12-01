// test_fleet_ws_orphan_fix.mjs — fleet-ws 删文件后旧版仍可达的单体测试（任务 #305）。
// 基线：中转共享区 fleet-ws-versions.mjs.b64（解码后 8991 字节）；修法 (a)：
// /versions 不判原文件是否存在，只按 .versions/ 目录列出。未选 (b)：DELETE
// 一并删 .versions/ 会销毁可恢复的数据，且改变 DELETE 语义。
// 原任务 #295 测试第 25 项（“不存在文件的 /versions 返回空列表”，只覆盖了从未
// 存在过的文件）在本文件按新行为改写为第 7/9 项：从未存在过的文件仍返回空列表，
// 但删文件后有旧版的文件必须仍列出旧版。
// 用临时 FLEET_WS_ROOT 起真实 fleet-ws-orphan-fix.mjs 服务，跑 PUT/DELETE 全流程。
// 独立运行：node tests/test_fleet_ws_orphan_fix.mjs
// （与 fleet-ws-orphan-fix.mjs 的布局一致：本文件在 tests/ 下，服务端在上一级）。
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, "..", "fleet-ws-orphan-fix.mjs");
const PORT = 20000 + Math.floor(Math.random() * 9999);
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = "test-token-305";
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-ws-orphan-fix-"));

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
async function del(rel) {
  const r = await req("DELETE", "/files/" + rel);
  return r.status;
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

  // 1. 新文件无版本；覆盖写后旧版在列表里。
  check("新文件 PUT 成功", (await put("a.txt", "v1")) === 200);
  const v0 = await versions("a.txt");
  check("新文件 /versions 返回空列表", v0.status === 200 && Array.isArray(v0.list) && v0.list.length === 0,
    JSON.stringify(v0));
  check("覆盖写 PUT 成功", (await put("a.txt", "v2")) === 200);
  const v1 = await versions("a.txt");
  check("覆盖后 /versions 有 1 个版本", v1.list && v1.list.length === 1, JSON.stringify(v1.list));
  const old = await versionBytes("a.txt", v1.list[0].name);
  check("旧版内容与覆盖前一致", old.status === 200 && old.text === "v1", JSON.stringify(old));

  // 2. 删文件：GET /files 404，但旧版仍可达（新行为；原第 25 项改写于此）。
  check("DELETE 成功", (await del("a.txt")) === 200);
  check("删文件后 GET /files 返回 404（文件确实删了）", (await getText("a.txt")) === null);
  const vDel = await versions("a.txt");
  check("删文件后 /versions 仍列出 1 个旧版（改写原第 25 项）",
    vDel.status === 200 && vDel.list && vDel.list.length === 1, JSON.stringify(vDel));
  const oldAfterDel = await versionBytes("a.txt", vDel.list[0].name);
  check("删文件后 /version 仍能取回旧版内容",
    oldAfterDel.status === 200 && oldAfterDel.text === "v1", JSON.stringify(oldAfterDel));

  // 3. 从未存在过的文件：仍返回空列表（原第 25 项的另一半，未变）。
  const noVer = await versions("nope.txt");
  check("从未存在过的文件 /versions 仍返回空列表",
    noVer.status === 200 && Array.isArray(noVer.list) && noVer.list.length === 0,
    JSON.stringify(noVer));

  // 4. 删文件后重新 PUT 同名新文件：旧版不丢失，且不产生多余快照。
  check("删后重建同名文件 PUT 成功", (await put("a.txt", "v3")) === 200);
  const vRe = await versions("a.txt");
  check("重建后旧版仍在（仍为 1 个版本）",
    vRe.list && vRe.list.length === 1 && vRe.list[0].name === v1.list[0].name,
    JSON.stringify(vRe.list));
  check("重建后 GET /files 返回新内容", (await getText("a.txt")) === "v3");

  // 5. 子目录文件删后旧版同样可达。
  check("子目录新文件 PUT 成功", (await put("sub/b.txt", "s1")) === 200);
  check("子目录覆盖写成功", (await put("sub/b.txt", "s2")) === 200);
  check("子目录 DELETE 成功", (await del("sub/b.txt")) === 200);
  const vsDel = await versions("sub/b.txt");
  check("子目录文件删后 /versions 仍列出旧版",
    vsDel.list && vsDel.list.length === 1, JSON.stringify(vsDel.list));
  const soldAfterDel = await versionBytes("sub/b.txt", vsDel.list[0].name);
  check("子目录文件删后 /version 仍能取回旧版内容",
    soldAfterDel.status === 200 && soldAfterDel.text === "s1", JSON.stringify(soldAfterDel));

  // 6. 回归：穿越路径、鉴权、/list 不受影响。
  const travVers = await req("GET", "/versions?path=" + encodeURIComponent("../evil.txt"));
  check("GET /versions 穿越路径仍返回 400", travVers.status === 400, String(travVers.status));
  const badAuth = await fetch(BASE + "/versions?path=a.txt", { headers: { "x-fleet-token": "wrong" } });
  check("错误 token 访问 /versions 仍返回 403", badAuth.status === 403, String(badAuth.status));
  const listSub = await req("GET", "/list?dir=sub");
  const subItems = listSub.status === 200 ? await listSub.json() : null;
  check("/list 显示已删文件不在目录中（仅剩存旧版的 .versions 目录）",
    Array.isArray(subItems) && !subItems.some((e) => e.name === "b.txt") &&
    subItems.some((e) => e.name === ".versions"),
    JSON.stringify(subItems));
} finally {
  server.kill();
  await sleep(300);
  fs.rmSync(ROOT, { recursive: true, force: true });
}

console.log(failed === 0 ? `全部通过：${n} 项` : `失败 ${failed}/${n} 项`);
process.exit(failed === 0 ? 0 : 1);
