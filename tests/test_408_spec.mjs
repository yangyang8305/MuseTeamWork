// #1301 重写 tests/test_408.mjs（B 类，src_asserts 24）。
// 规格（#408）：头像上传的超限/类型错误提示须存在重渲染之外的
// 保存态里，跨 10 秒主刷新（重建成员详情）仍在、按成员区分不
// 串台、可手动关闭（关闭接线在渲染层，见报告未搬运）、下一次
// 上传尝试先清旧提示；成功/上传中/失败提示不进保存态。超限
// 上限 10MB（恰等于不超），只许图片（MIME 或 png/jpg/webp/gif
// 扩展名）。原测试钉死 console-v39/v40 基线文件、文案与赋值
// 源码字面量、diff 行号范围，另起浏览器测高度；文案演进即红。
// 本重写抽现行 avatarUploadHtml/uploadAvatar 以桩 DOM/接口实跑
// 构造文件，期望手算（11MiB→11.0MB 等）。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIB = 1048576;
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html"),
    path.join(HERE, "..", "console-v191.html"),
    path.join(HERE, "console-v191.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  if (src.slice(Math.max(0, start - 6), start) === "async ") start -= 6;
  let i = src.indexOf("{", start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
function makeApi() {
  const html = loadHtml();
  const escLine = html.split("\n").find((l) => l.startsWith("const esc = "));
  const maxLine = html.split("\n").find((l) => l.startsWith("const MAX_UPLOAD_BYTES = "));
  assert.ok(escLine && maxLine, "esc/MAX_UPLOAD_BYTES 应存在");
  const stub = { file: null, apiCalls: [], status: [], loaded: [],
    apiResult: { ok: true, status: 200, json: async () => ({}) } };
  const code = [escLine, maxLine,
    "let detailMember = 'worker-02';",
    "let avatarUploading = false, avatarMsgText = '', avatarMsgName = '';",
    "const $ = (id) => id === 'avatar-file' ? { files: stub.file ? [stub.file] : [] }",
    "  : id === 'avatar-msg' ? { textContent: '' } : null;",
    "const setUploadStatus = (el, st, text) => stub.status.push([st, text]);",
    "const fileToBase64 = async () => 'FAKEBASE64';",
    "const apiFetch = async (url, opt) => { stub.apiCalls.push([url, opt]); return stub.apiResult; };",
    "const loadMemberDetail = (n) => stub.loaded.push(n);",
    extractFn(html, "avatarUploadHtml"),
    extractFn(html, "uploadAvatar"),
    "return { avatarUploadHtml, uploadAvatar, MAX_UPLOAD_BYTES,",
    "  get saved() { return [avatarMsgName, avatarMsgText]; },",
    "  setSaved(n, t) { avatarMsgName = n; avatarMsgText = t; } };",
  ].join("\n");
  const api = new Function("stub", code)(stub); // 不展开，保住 saved getter
  api.stub = stub;
  return api;
}
const msgOf = (html) => (html.match(/id="avatar-msg"[^>]*>([^<]*)</) || [])[1];

test("保存态：超限提示跨重渲染仍在、不串台、带关闭按钮", async () => {
  const api = makeApi();
  assert.equal(msgOf(api.avatarUploadHtml({ name: "worker-02" })), "");
  assert.ok(!api.avatarUploadHtml({ name: "worker-02" }).includes("avatar-msg-x"));
  api.stub.file = { name: "big.png", type: "image/png", size: 11 * MIB };
  await api.uploadAvatar("worker-02");
  assert.equal(api.stub.apiCalls.length, 0, "超限不发请求");
  // 手算：11MiB 显示 11.0MB；两次重渲染（模拟主刷新）提示都在且不叠加
  for (let i = 0; i < 2; i++) {
    const h = api.avatarUploadHtml({ name: "worker-02" });
    assert.equal(msgOf(h), "图片超过 10MB（已选 11.0MB），请换一张更小的图片");
    assert.equal(h.split("avatar-msg-x").length - 1, 1, "只一份关闭按钮");
  }
  const other = api.avatarUploadHtml({ name: "worker-01" });
  assert.equal(msgOf(other), "", "换成员不串台");
  assert.ok(!other.includes("avatar-msg-x"));
});

test("边界：恰 10MiB 不超、10MiB+1 字节超且不发请求", async () => {
  const api = makeApi();
  assert.equal(api.MAX_UPLOAD_BYTES, 10 * MIB, "上限规格 10MB");
  api.stub.file = { name: "exact.png", type: "image/png", size: 10 * MIB };
  await api.uploadAvatar("worker-02");
  assert.equal(api.stub.apiCalls.length, 1, "恰等于上限应放行上传");
  assert.deepEqual(api.saved, ["", ""], "成功不进保存态");
  api.stub.file = { name: "over.png", type: "image/png", size: 10 * MIB + 1 };
  await api.uploadAvatar("worker-02");
  assert.equal(api.stub.apiCalls.length, 1, "超 1 字节不发请求");
  assert.match(api.saved[1], /图片超过 10MB/);
  assert.equal(api.saved[0], "worker-02");
});

test("类型与空选：非图片拒绝并保存，扩展名/MIME 任一合格放行，无文件清旧提示", async () => {
  const api = makeApi();
  api.stub.file = { name: "notes.txt", type: "text/plain", size: 100 };
  await api.uploadAvatar("worker-02");
  assert.equal(api.stub.apiCalls.length, 0);
  assert.match(msgOf(api.avatarUploadHtml({ name: "worker-02" })), /请选择图片文件/);
  api.stub.file = { name: "photo.PNG", type: "", size: 100 }; // 扩展名大写
  await api.uploadAvatar("worker-02");
  assert.equal(api.stub.apiCalls.length, 1, "扩展名合格应放行");
  api.stub.file = { name: "noext", type: "image/webp", size: 100 };
  await api.uploadAvatar("worker-02");
  assert.equal(api.stub.apiCalls.length, 2, "MIME 合格应放行");
  // 先造一条保存提示，再无文件点击：旧提示须被清、不恢复
  api.setSaved("worker-02", "旧提示");
  api.stub.file = null;
  await api.uploadAvatar("worker-02");
  assert.deepEqual(api.saved, ["", ""]);
  assert.equal(msgOf(api.avatarUploadHtml({ name: "worker-02" })), "");
  assert.ok(api.stub.status.at(-1)[1].includes("请先选择"));
});

test("负面：保存提示转义；上传失败不进保存态；成功刷新详情", async () => {
  const api = makeApi();
  api.setSaved("worker-02", "<script>alert(1)</script>");
  const h = api.avatarUploadHtml({ name: "worker-02" });
  assert.ok(!h.includes("<script>alert") && h.includes("&lt;script&gt;"));
  api.stub.file = { name: "ok.gif", type: "image/gif", size: 100 };
  api.stub.apiResult = { ok: false, status: 500, json: async () => ({ error: "boom" }) };
  await api.uploadAvatar("worker-02");
  assert.deepEqual(api.saved, ["", ""], "失败提示不进保存态");
  assert.ok(api.stub.status.at(-1)[1].includes("上传失败"));
  api.stub.apiResult = { ok: true, status: 200, json: async () => ({}) };
  await api.uploadAvatar("worker-02");
  assert.deepEqual(api.saved, ["", ""]);
  assert.deepEqual(api.stub.loaded, ["worker-02"], "成功后刷新成员详情");
  const body = JSON.parse(api.stub.apiCalls.at(-1)[1].body);
  assert.deepEqual(body, { name: "worker-02", data: "FAKEBASE64" });
});
