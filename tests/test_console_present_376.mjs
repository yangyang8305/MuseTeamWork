// test_console_present_376.mjs — 桩测试（任务 #376，在岗判断口径统一）。
// 对 server-v31.mjs 与 console-v33.html 做纯字符串与数值断言，
// 不联网、不起服务、不碰现网文件。
// 基线：server-v30.mjs（146905 字节，sha256 fec1ae290cac34fa094a5874d61b2679c7b62fe7cd4793b55ac99939a567d832）、
// console-v32.html（152954 字节，sha256 c6a886da5901435f438ecefc0817aefed943b3d0754d90a0bb55530ac505db70）。
// 覆盖：1）memberDetail 返回 present 字段且与 online 口径不同；
// 2）lastSeen 3 分钟时 present 为真而 online 为假；
// 3）详情页渲染用 present；4）总览不受影响；
// 5）其余口径（SOUL 防改派、停派守门、自动改派候选）不动；
// 6）只改口径行，结构不变。
// 运行：node --test tests/test_console_present_376.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = fs.readFileSync(path.join(HERE, "..", "server-v31.mjs"), "utf8");
const SERVER_BASE = fs.readFileSync(path.join(HERE, "..", "server-v30-baseline.mjs"), "utf8");
const HTML = fs.readFileSync(path.join(HERE, "..", "console-v33.html"), "utf8");
const HTML_BASE = fs.readFileSync(path.join(HERE, "..", "console-v32-baseline.html"), "utf8");

const constMs = (src, name) => {
  const m = src.match(new RegExp("const " + name + " = ([0-9 *]+);"));
  assert.ok(m, `缺少常量 ${name}`);
  return Function(`"use strict"; return (${m[1]});`)();
};

const memberDetailFn = SERVER.match(/function memberDetail\(name\) \{[\s\S]*?\n\}/);
assert.ok(memberDetailFn, "缺少 memberDetail 函数");
const detailSrc = memberDetailFn[0];

// ---- 1) present 字段存在且与 online 口径不同 ----
test("#376 memberDetail 返回 present（PRESENT_MS），online 保留（ONLINE_MS）", () => {
  assert.ok(/present: now - last <= PRESENT_MS/.test(detailSrc),
    "memberDetail 的 member 应含 present: now - last <= PRESENT_MS");
  assert.ok(/online: now - last <= ONLINE_MS/.test(detailSrc),
    "memberDetail 的 member 应保留 online: now - last <= ONLINE_MS");
  const presentMs = constMs(SERVER, "PRESENT_MS");
  const onlineMs = constMs(SERVER, "ONLINE_MS");
  assert.equal(presentMs, 10 * 60 * 1000, "PRESENT_MS 应为 10 分钟");
  assert.equal(onlineMs, 120 * 1000, "ONLINE_MS 应为 120 秒");
  assert.notEqual(presentMs, onlineMs, "两口径阈值应不同");
  // 与 /api/state 同一常量与口径：state 的成员行同样用这两个常量。
  assert.ok(/online: now - last <= ONLINE_MS, present: now - last <= PRESENT_MS,/.test(SERVER),
    "/api/state 的成员行应仍为 online + present 同一对常量");
});

// ---- 2) lastSeen 3 分钟：present 真、online 假 ----
test("#376 lastSeen 3 分钟时 present 为真而 online 为假", () => {
  const presentMs = constMs(SERVER, "PRESENT_MS");
  const onlineMs = constMs(SERVER, "ONLINE_MS");
  for (const mins of [0, 1, 3, 9]) {
    const gap = mins * 60 * 1000;
    assert.equal(gap <= presentMs, true, `lastSeen ${mins} 分钟时 present 应为真`);
  }
  assert.equal(3 * 60 * 1000 <= onlineMs, false, "lastSeen 3 分钟时 online 应为假（120 秒阈值）");
  assert.equal(11 * 60 * 1000 <= presentMs, false, "lastSeen 11 分钟时 present 应为假");
  assert.equal(1 * 60 * 1000 <= onlineMs, true, "lastSeen 1 分钟时 online 仍为真（回归）");
});

// ---- 3) 详情页渲染用 present ----
test("#376 详情页在岗/离线显示改读 present", () => {
  const fn = HTML.match(/function renderMemberDetail\(d, prof, soul\)\{[\s\S]*?\n\}/);
  assert.ok(fn, "缺少 renderMemberDetail 函数");
  const src = fn[0];
  assert.ok(/const presentNow = m\.present !== undefined \? m\.present : m\.online;/.test(src),
    "详情页应先取 m.present（缺时回退 m.online）");
  assert.ok(/\$\{presentNow \? 'green' : 'red'\}/.test(src), "详情页徽标颜色应读 presentNow");
  assert.ok(/\$\{presentNow \? '在岗' : '离线'\}/.test(src), "详情页在岗/离线文字应读 presentNow");
  assert.ok(!/\$\{m\.online \? 'green' : 'red'\}/.test(src), "详情页不应再直接读 m.online 画徽标");
  assert.ok(!/\$\{m\.online \? '在岗' : '离线'\}/.test(src), "详情页不应再直接读 m.online 写文字");
});

// ---- 4) 总览不受影响 ----
test("#376 总览页仍用 a.present，不动", () => {
  assert.ok(/const online = state\.agents\.filter\(a => a\.present\)\.length;/.test(HTML),
    "总览在岗计数仍应读 a.present");
  assert.ok(/\$\{a\.present \? '在岗' : '离线'\}/.test(HTML), "总览成员徽标仍应读 a.present");
});

// ---- 5) 其余口径不动 ----
test("#376 SOUL 防改派、停派守门、自动改派候选逻辑不动", () => {
  assert.ok(/const AUTO_REASSIGN_PRESENT_MS = PRESENT_MS;/.test(SERVER),
    "自动改派候选仍用 PRESENT_MS 常量");
  assert.ok(/now - last <= AUTO_REASSIGN_PRESENT_MS/.test(SERVER),
    "自动改派在岗判断仍在");
  assert.ok(/dispatchPaused/.test(SERVER) && /dispatch-pause/.test(SERVER),
    "停派守门逻辑仍在");
  // 派发对话框的离线提示（30 分钟静默口径，#271）与在岗预检（#272）不动。
  assert.ok(/isSilentMember/.test(HTML), "派发下拉离线提示仍在");
  assert.ok(SERVER.includes("dispatch-pause.json") || SERVER.includes("dispatchPaused"),
    "停派状态存储仍在");
});

// ---- 6) 只改口径行，结构不变 ----
test("#376 不动结构：服务端只改一行，界面只增一行改两行", () => {
  const sLines = SERVER.split("\n"), bLines = SERVER_BASE.split("\n");
  assert.equal(sLines.length, bLines.length, "服务端行数应与 v30 基线相同");
  const sChanged = sLines.filter((l, i) => l !== bLines[i]);
  assert.equal(sChanged.length, 1, `服务端应只改 1 行，实际 ${sChanged.length} 行`);
  assert.ok(/present: now - last <= PRESENT_MS/.test(sChanged[0]), "服务端唯一改动行应为 present 字段");

  const hLines = HTML.split("\n"), hbLines = HTML_BASE.split("\n");
  assert.equal(hLines.length, hbLines.length + 1, "界面应只比 v32 基线多 1 行（presentNow 定义）");
  // 剔除新增的 presentNow 定义行后，其余行应与基线逐行一致，只剩注释行与徽标行两处改动。
  const insIdx = hLines.findIndex((l) => /const presentNow = m\.present/.test(l));
  assert.ok(insIdx >= 0, "应找到新增的 presentNow 定义行");
  const hRest = [...hLines.slice(0, insIdx), ...hLines.slice(insIdx + 1)];
  assert.equal(hRest.length, hbLines.length, "剔除新增行后行数应与基线相同");
  const diffs = [];
  for (let i = 0; i < hRest.length; i++) if (hRest[i] !== hbLines[i]) diffs.push(i + 1);
  assert.deepEqual(diffs, [541, 730], `界面除新增行外应只改 2 行（注释 541、徽标 730），实际改动行：${diffs.join(",")}`);
  assert.ok(/present/.test(hRest[540]), "第 541 行改动应为 present 注释");
  assert.ok(/presentNow/.test(hRest[729]), "第 730 行改动应为 presentNow 徽标");
});

// ---- 7) 页面高度不超限：不增定高、不改布局 ----
test("#376 不改布局结构与高度约束", () => {
  assert.ok(/--maxw\s*:\s*1560px/.test(HTML), "限宽 1560px 不变");
  assert.ok(/id="usage-spike"[^>]*>/.test(HTML) && !/id="usage-spike"[^>]*max-height/.test(HTML),
    "#usage-spike 仍无定高（#371 成果保留）");
  assert.ok(!/presentNow/.test(HTML_BASE), "基线不应已有 presentNow（改动确为本次引入）");
});
