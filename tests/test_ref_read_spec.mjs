// #1330 重写 tests/test_ref_read.mjs（B 类，src_asserts 19）。
// 规格（#641）：迁移 ref 记录只存 sidecar 文件名+sha256+bytes；
// 读回须校验 sidecar 内容 sha 一致，篡改/缺失明确失败且不泄漏
// 内容；列表/历史用存储的 sha/bytes 不读 sidecar、不伪造 text；
// 同内容回写转回原文、异内容回写被 CONFLICT 拒绝；text 与 ref
// 共存时 text 优先；畸形 ref（穿越/绝对路径/坏 sha/缺 bytes）
// 校验拒绝。原测试绑外部夹具文件（state-with-refs.json +
// sidecars/ 三件）与历史 core 构建名，本重写自建夹具、只认
// GB_CORE 或 ../ghostbus-core-938.mjs（缺失回落 ../core.mjs）。
// 运行：GB_CORE=<core.mjs> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const corePreferred = path.join(HERE, "..", "ghostbus-core-938.mjs");
const corePath = process.env.GB_CORE
  ? path.resolve(process.env.GB_CORE)
  : fs.existsSync(corePreferred)
    ? corePreferred
    : path.join(HERE, "..", "core.mjs");
const { createBus, JournalStore, validateSnapshot } =
  await import(pathToFileURL(corePath).href);
const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const TEXT = "# 报告\n\n迁移到 sidecar 的正文，含中文。\n";
const REF = "0123456789abcdef_report.md";
function makeState() {
  return {
    workspace: { id: "spec", name: "ref spec",
      createdAt: "2027-01-01T00:00:00.000Z" },
    seq: 1, msgSeq: 0, taskSeq: 0,
    agents: [{ name: "worker-02", role: "worker", capabilities: [],
      joinedAt: "2027-01-01T00:00:00.000Z",
      lastSeenAt: "2027-01-01T00:00:00.000Z" }],
    messages: [], tasks: [], context: null, events: [],
    files: {
      "docs/report.md": { ref: REF, sha256: sha256(TEXT),
        bytes: Buffer.byteLength(TEXT),
        migratedAt: "2027-01-01T00:00:00.000Z",
        updatedBy: "worker-02", updatedAt: "2027-01-01T00:00:00.000Z",
        history: [{ text: "旧版\n", updatedBy: "worker-02",
          updatedAt: "2026-12-31T00:00:00.000Z" }] },
      "notes/todo.md": { text: "- 牛奶\n", updatedBy: "worker-02",
        updatedAt: "2027-01-01T00:00:00.000Z", history: [] },
    },
  };
}
async function fixtureBus(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ref-spec-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "sidecars"));
  fs.writeFileSync(path.join(dir, "sidecars", REF), TEXT);
  fs.writeFileSync(path.join(dir, "state.json"),
    JSON.stringify(makeState()));
  const bus = await createBus(
    new JournalStore(path.join(dir, "state.json")), {}, {});
  return { dir, bus };
}

test("校验：合法 ref 通过，畸形 ref 逐项拒绝", () => {
  assert.equal(validateSnapshot(makeState()), null);
  const bad = (mut) => { const s = makeState();
    mut(s.files["docs/report.md"]); return validateSnapshot(s); };
  assert.ok(bad((f) => { f.ref = "../escape.md"; }), "路径穿越拒绝");
  assert.ok(bad((f) => { f.ref = "/abs/x.md"; }), "绝对路径拒绝");
  assert.ok(bad((f) => { f.sha256 = "xyz"; }), "坏 sha 拒绝");
  assert.ok(bad((f) => { delete f.bytes; }), "缺 bytes 拒绝");
  assert.ok(bad((f) => { f.bytes = -1; }), "负 bytes 拒绝");
  assert.ok(bad((f) => { delete f.ref; }), "无 text 无 ref 拒绝");
});

test("读回：正文/sha/字节（含中文多字节）一致，不暴露 sidecar 名", async (t) => {
  const { bus } = await fixtureBus(t);
  const got = await bus.getFile("docs/report.md");
  assert.equal(got.text, TEXT);
  assert.equal(got.migrated, true);
  assert.equal(got.sha256, sha256(TEXT));
  assert.equal(got.bytes, Buffer.byteLength(TEXT));
  assert.ok(got.bytes > TEXT.length, "字节数按 UTF-8 计");
  assert.equal(got.ref, undefined);
});

test("负面：sidecar 篡改/缺失明确失败且不泄漏内容", async (t) => {
  const { dir, bus } = await fixtureBus(t);
  fs.appendFileSync(path.join(dir, "sidecars", REF), "TAMPERED");
  await assert.rejects(bus.getFile("docs/report.md"), (e) => {
    assert.equal(e.code, "SIDECAR_CHECKSUM");
    assert.ok(!e.message.includes("TAMPERED"));
    assert.ok(!e.message.includes("迁移到 sidecar"));
    return true;
  });
  fs.unlinkSync(path.join(dir, "sidecars", REF));
  await assert.rejects(bus.getFile("docs/report.md"),
    (e) => e.code === "SIDECAR_MISSING");
});

test("列表/历史不读 sidecar：删 sidecar 后仍报存储 sha，不伪造 text", async (t) => {
  const { dir, bus } = await fixtureBus(t);
  fs.unlinkSync(path.join(dir, "sidecars", REF));
  const entry = (await bus.listFiles())
    .find((f) => f.path === "docs/report.md");
  assert.equal(entry.sha256, sha256(TEXT));
  assert.equal(entry.bytes, Buffer.byteLength(TEXT));
  assert.equal(entry.migrated, true);
  const h = await bus.fileHistory("docs/report.md");
  assert.equal(h.current.migrated, true);
  assert.ok(!("text" in h.current), "当前版不伪造 text");
  assert.equal(h.history[0].text, "旧版\n");
});

test("回写：同内容转原文清 ref 字段，异内容 CONFLICT 且记录不变", async (t) => {
  const { bus } = await fixtureBus(t);
  await assert.rejects(
    bus.putFile({ by: "worker-02", path: "docs/report.md",
      text: "别的内容\n" }),
    (e) => e.code === "CONFLICT");
  assert.equal((await bus.getFile("docs/report.md")).text, TEXT);
  await bus.putFile({ by: "worker-02", path: "docs/report.md",
    text: TEXT });
  const entry = (await bus.snapshot()).files["docs/report.md"];
  assert.equal(entry.text, TEXT);
  for (const k of ["ref", "sha256", "bytes", "migratedAt"])
    assert.ok(!(k in entry), `ref 字段 ${k} 应清除`);
  const listed = (await bus.listFiles())
    .find((f) => f.path === "docs/report.md");
  assert.equal(listed.migrated, undefined);
});

test("普通原文文件不受影响：写读往返与搜索摘录", async (t) => {
  const { bus } = await fixtureBus(t);
  assert.equal((await bus.getFile("notes/todo.md")).text, "- 牛奶\n");
  const hit = await bus.search("牛奶");
  assert.equal(hit.files[0].path, "notes/todo.md");
  const byPath = await bus.search("report");
  const refHit = byPath.files.find((f) => f.path === "docs/report.md");
  assert.ok(refHit, "ref 文件可按路径搜到");
  assert.ok(!("excerpt" in refHit), "ref 记录不伪造摘录");
});
