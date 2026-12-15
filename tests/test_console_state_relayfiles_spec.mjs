// #1417 重写 test_console_state_relayfiles.mjs（C 类 1）。
// 规格（relayFiles 瘦身）：列表按名字排序，单项
// {name,bytes,updatedBy,updatedAt}，纯数字登记 bytes
// 取数字、无 bytes 登记为 null；摘要只 {total,
// totalBytes}，totalBytes 只加数字 bytes，无一数字时
// 为 null 不编造 0；分页缺省 limit 50/offset 0，
// limit 上限 200，非法 limit 回落 50、非法 offset
// 回落 0，越界 offset 回空页但 total 不变，字符串
// 数字可接受。
// 原测试绑已不存在的 server-relayfiles-slim.mjs /
// server-v61 基线布局、823 文件精确计数、80KB 体积
// 与缓存读次；本重写抽现行服务端三纯函数，用手算
// 小数据测规格，HTTP/缓存/基线 diff 未搬运。
// 运行：SERVER_MJS=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadServer() {
  const cands = [process.env.SERVER_MJS,
    path.join(HERE, "..", "console", "server.mjs")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("server.mjs not found; set SERVER_MJS");
}
const srcText = loadServer();
function grab(re, name) {
  const m = srcText.match(re);
  assert.ok(m, name + " 应存在");
  return m[0];
}
const src = [
  grab(/function relayFilesList\(d\) \{[\s\S]*?\n\}/, "relayFilesList"),
  grab(/function relayFilesSummary\(d\) \{[\s\S]*?\n\}/, "relayFilesSummary"),
  grab(/function relayFilesPage\(d, limitRaw, offsetRaw\) \{[\s\S]*?\n\}/, "relayFilesPage"),
].join("\n");
const api = new Function(src +
  "\nreturn { relayFilesList, relayFilesSummary, relayFilesPage };")();
// 手算桩：a=10（纯数字）、b=20、c 无 bytes、d=5；
// total=4，totalBytes=10+20+5=35。
const data = { files: {
  "b.txt": { bytes: 20, updatedBy: "worker-01", updatedAt: "T2" },
  "a.txt": 10,
  "c.txt": { updatedBy: "chovy", updatedAt: "T3" },
  "d.txt": { bytes: 5, updatedBy: "worker-02", updatedAt: "T4" },
} };

test("列表按名字排序，三种登记形态单项四字段", () => {
  const list = api.relayFilesList(data);
  assert.deepEqual(list.map((f) => f.name),
    ["a.txt", "b.txt", "c.txt", "d.txt"]);
  assert.deepEqual(list[0],
    { name: "a.txt", bytes: 10, updatedBy: null, updatedAt: null });
  assert.deepEqual(list[1],
    { name: "b.txt", bytes: 20, updatedBy: "worker-01", updatedAt: "T2" });
  assert.equal(list[2].bytes, null);
  assert.equal(list[2].updatedBy, "chovy");
});

test("摘要只 total/totalBytes，totalBytes 手算 35", () => {
  const s = api.relayFilesSummary(data);
  assert.deepEqual(Object.keys(s).sort(), ["total", "totalBytes"]);
  assert.deepEqual(s, { total: 4, totalBytes: 35 });
});

test("摘要边界：空/缺失/全无 bytes 时 totalBytes 为 null", () => {
  assert.deepEqual(api.relayFilesSummary({ files: {} }),
    { total: 0, totalBytes: null });
  assert.deepEqual(api.relayFilesSummary({}),
    { total: 0, totalBytes: null });
  assert.deepEqual(api.relayFilesSummary(null),
    { total: 0, totalBytes: null });
  assert.deepEqual(api.relayFilesSummary(
    { files: { "x.txt": { updatedBy: "chovy" } } }),
    { total: 1, totalBytes: null });
});

test("分页缺省 limit 50/offset 0，摘要随页返回", () => {
  const p = api.relayFilesPage(data, null, null);
  assert.deepEqual(
    { total: p.total, totalBytes: p.totalBytes,
      limit: p.limit, offset: p.offset },
    { total: 4, totalBytes: 35, limit: 50, offset: 0 });
  assert.equal(p.files.length, 4);
});

test("分页切片无重无漏，尾页与越界空页 total 不变", () => {
  const names = [0, 2].flatMap((off) =>
    api.relayFilesPage(data, 2, off).files.map((f) => f.name));
  assert.deepEqual(names, ["a.txt", "b.txt", "c.txt", "d.txt"]);
  assert.deepEqual(api.relayFilesPage(data, 2, 3).files.map((f) => f.name),
    ["d.txt"]);
  const over = api.relayFilesPage(data, 2, 99);
  assert.deepEqual(over.files, []);
  assert.equal(over.total, 4);
});

test("分页容错：limit 上限 200、非法回落，字符串数字可接受", () => {
  const many = { files: Object.fromEntries(
    Array.from({ length: 205 }, (_, i) =>
      ["f" + String(i).padStart(3, "0") + ".txt", 1])) };
  const capped = api.relayFilesPage(many, 500, 0);
  assert.equal(capped.limit, 200);
  assert.equal(capped.files.length, 200);
  assert.equal(capped.total, 205);
  for (const bad of [0, -3, "abc", NaN])
    assert.equal(api.relayFilesPage(data, bad, 0).limit, 50, String(bad));
  for (const bad of [-5, "abc", NaN])
    assert.equal(api.relayFilesPage(data, 2, bad).offset, 0, String(bad));
  const str = api.relayFilesPage(data, "2", "1");
  assert.deepEqual(str.files.map((f) => f.name), ["b.txt", "c.txt"]);
});
