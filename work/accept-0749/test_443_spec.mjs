// #1380 重写 test_443 原测试（B 类 13）。
// 规格（#443）：改派后通知原成员——正文含任务号、改派
// 原因、新成员与停手句；经 bus_send 发给原成员（agent
// 为 console 服务号）；原成员为空/与新成员相同/为
// console 时跳过不发；发送失败不抛错、返回 ok:false、
// 记一条 auto-reassign.notify-failed 审计且写明改派
// 本身不受影响。
// 原测试绑历史基线 server-v47 与历史交付件、源码级
// diff 逐字节剥离与精确调用点文本；本重写抽取现行
// 服务端同名函数测行为规格，自动/手动改派整机调用
// 链未搬运（明说）。
// 运行：CONSOLE_SERVER=<server.mjs> node --test 本文件
// （缺省 ../console/server.mjs，tests/ 下直接可跑。）

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadServer() {
  const cands = [process.env.CONSOLE_SERVER,
    path.join(HERE, "..", "console", "server.mjs")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console server not found; set CONSOLE_SERVER");
}
const src = loadServer();
function extractFn(name) {
  const re = new RegExp("(async\\s+)?function\\s+" + name + "\\s*\\(");
  const m = src.match(re);
  assert.ok(m, "函数 " + name + " 应存在");
  const start = m.index;
  let paren = src.indexOf("(", start), pd = 0;
  for (; paren < src.length; paren++) {
    if (src[paren] === "(") pd++;
    else if (src[paren] === ")" && --pd === 0) break;
  }
  let i = src.indexOf("{", paren), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error("函数 " + name + " 抽取失败");
}

function makeEnv({ failSend = false } = {}) {
  const calls = [], audits = [];
  const busCall = async (tool, args) => {
    calls.push({ tool, args });
    if (failSend) throw new Error("stub bus down");
    return { ok: true };
  };
  const appendAudit = (action, target, detail, actor) =>
    audits.push({ action, target, detail, actor });
  const api = new Function("busCall", "appendAudit",
    "CONSOLE_AGENT", "console",
    extractFn("buildReassignNotice") + "\n"
    + extractFn("notifyReassign")
    + "\nreturn { buildReassignNotice, notifyReassign };")(
    busCall, appendAudit, "console",
    { error() {}, log() {} });
  return { calls, audits, ...api };
}
const ARGS = { taskId: 501, reason: "领取后超 30 分钟无完成",
  to: "worker-02", from: "worker-01" };

test("正文三要素与停手句", () => {
  const env = makeEnv();
  const body = env.buildReassignNotice(ARGS);
  assert.ok(body.includes("#501"));
  assert.ok(body.includes(ARGS.reason));
  assert.ok(body.includes("worker-02"));
  assert.ok(body.includes("请立即停手，不要再做这件；不用回复"));
});

test("通知成功：bus_send 一次给原成员、无审计", async () => {
  const env = makeEnv();
  const r = await env.notifyReassign(ARGS);
  assert.equal(r.ok, true);
  assert.equal(env.calls.length, 1);
  assert.equal(env.calls[0].tool, "bus_send");
  assert.equal(env.calls[0].args.agent, "console");
  assert.equal(env.calls[0].args.to, "worker-01");
  assert.equal(env.calls[0].args.body,
    env.buildReassignNotice(ARGS));
  assert.equal(env.audits.length, 0);
});

test("通知失败：不抛错、ok:false、审计写明不受影响", async () => {
  const env = makeEnv({ failSend: true });
  const r = await env.notifyReassign(ARGS);
  assert.equal(r.ok, false);
  assert.equal(env.audits.length, 1);
  const a = env.audits[0];
  assert.equal(a.action, "auto-reassign.notify-failed");
  assert.equal(a.target, "task:501");
  assert.ok(a.detail.includes("worker-01"));
  assert.ok(a.detail.includes("改派本身不受影响"));
});

test("跳过三态：同成员/无原成员/console 均不发", async () => {
  for (const [from, skipped] of [
    ["worker-02", "same-member"], ["", "no-from"],
    [null, "no-from"], ["console", "console-agent"]]) {
    const env = makeEnv();
    const r = await env.notifyReassign({ ...ARGS, from });
    assert.equal(r.ok, true, String(from));
    assert.equal(r.skipped, skipped, String(from));
    assert.equal(env.calls.length, 0, String(from));
    assert.equal(env.audits.length, 0, String(from));
  }
});

test("边界：任务号 0 与空原因仍组装并发送", async () => {
  const env = makeEnv();
  const r = await env.notifyReassign(
    { taskId: 0, reason: "", to: "worker-02", from: "worker-01" });
  assert.equal(r.ok, true);
  assert.ok(env.calls[0].args.body.includes("#0"));
});
