// #1351 重写 tests/test_console_position_ui.mjs
// （B 类，src_asserts 17）。
// 规格（#332）：模板派发职位联动——成员职位取档案优先、回退
// agents；按职位筛选只剩该职位成员、清空恢复全部；模板带
// position 时默认选该职位成员，无该职位成员不预选（null）；
// 停派成员不作默认。原测试绑 console-v23 历史文件与整页假
// DOM（现行 v191 直接 ENOENT）；本重写抽取职位纯函数测规格。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
// （缺省 ../console/console.html，tests/ 下直接可跑。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
function loadHtml() {
  const cands = [process.env.CONSOLE_HTML,
    path.join(HERE, "..", "console", "console.html")].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  throw new Error("console html not found; set CONSOLE_HTML");
}
const html = loadHtml();
function extractFn(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `函数 ${name} 应存在`);
  let i = html.indexOf("{", start), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === "{") depth++;
    else if (html[i] === "}" && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`函数 ${name} 抽取失败`);
}
function makeApi({ profiles = [], agents = [], paused = [] } = {}) {
  const factory = new Function("state", "isDispatchPausedMember", [
    "const TPL_MEMBERS = ['worker-01', 'worker-02'];",
    "let tplProfiles = " + JSON.stringify(profiles) + ";",
    "let tplFilter = {};",
    extractFn("tplMemberPosition"),
    extractFn("tplVisibleMembers"),
    extractFn("tplDefaultMember"),
    "return { tplMemberPosition, tplVisibleMembers, tplDefaultMember,",
    "  setFilter(id, f) { tplFilter[id] = f; } };",
  ].join("\n"));
  return factory({ agents }, (n) => paused.includes(n));
}
const profiles = [{ name: "worker-01", position: "技术" },
  { name: "worker-02", position: "管理" }];

test("成员职位：档案优先，回退 agents，未知为空", () => {
  const api = makeApi({ profiles,
    agents: [{ name: "worker-01", position: "财务" },
      { name: "worker-03", position: "秘书" }] });
  assert.equal(api.tplMemberPosition("worker-01"), "技术");
  assert.equal(api.tplMemberPosition("worker-03"), "秘书");
  assert.equal(api.tplMemberPosition("nobody"), "");
  const bare = makeApi({});
  assert.equal(bare.tplMemberPosition("worker-01"), "");
});

test("按职位筛选：只剩该职位，清空恢复全部，未知职位为空", () => {
  const api = makeApi({ profiles });
  assert.deepEqual(api.tplVisibleMembers(1), ["worker-01", "worker-02"]);
  api.setFilter(1, "技术");
  assert.deepEqual(api.tplVisibleMembers(1), ["worker-01"]);
  api.setFilter(1, "管理");
  assert.deepEqual(api.tplVisibleMembers(1), ["worker-02"]);
  api.setFilter(1, "财务");
  assert.deepEqual(api.tplVisibleMembers(1), []);
  api.setFilter(1, "");
  assert.deepEqual(api.tplVisibleMembers(1), ["worker-01", "worker-02"]);
  api.setFilter(2, "技术");
  assert.deepEqual(api.tplVisibleMembers(1), ["worker-01", "worker-02"],
    "筛选按模板隔离");
});

test("模板带职位默认选该职位成员，无该职位不预选", () => {
  const api = makeApi({ profiles });
  const all = ["worker-01", "worker-02"];
  assert.equal(api.tplDefaultMember({ position: "管理" }, all), "worker-02");
  assert.equal(api.tplDefaultMember({ position: "技术" }, all), "worker-01");
  assert.equal(api.tplDefaultMember({ position: "财务" }, all), null);
  assert.equal(api.tplDefaultMember({}, all), "worker-01");
  assert.equal(api.tplDefaultMember(null, all), "worker-01");
});

test("停派成员不作默认：跳过停派，无可用为 null", () => {
  const api = makeApi({ profiles, paused: ["worker-01"] });
  const all = ["worker-01", "worker-02"];
  assert.equal(api.tplDefaultMember({}, all), "worker-02");
  const both = makeApi({ profiles, paused: all });
  assert.equal(both.tplDefaultMember({}, all), null);
  assert.equal(api.tplDefaultMember({ position: "技术" }, []), null);
});

test("负面：档案/成员数据畸形不抛错", () => {
  const api = makeApi({ profiles: [{}, { name: "worker-01" }],
    agents: [{}, { name: "worker-02", position: 123 }] });
  assert.doesNotThrow(() => api.tplMemberPosition("worker-01"));
  assert.doesNotThrow(() => api.tplVisibleMembers(9));
  assert.doesNotThrow(() => api.tplDefaultMember({ position: "技术" },
    ["worker-01"]));
});
