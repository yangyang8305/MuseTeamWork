// #1301 重写 tests/test_console_overview_avatar.mjs（B 类，src_asserts 25）。
// 规格（#362）：总览成员卡有真实头像时显示约 40px 圆图，无头像用
// 系统名首字占位；详情 lg 更大、列表 sm 更小；缓存命中复用、缓存
// 为 null（头像移除）不残留旧图；名字/URL 转义；图片加载失败回退
// 同档位首字母占位不留破图（#1061）。
// 原测试钉死 console-v26/v27 与 server-v26/v27 基线文件、CSS 声明
// 逐字、接线源码字面量与 diff 逐字节还原，文案/CSS 演进即红、
// 逻辑写反只要字面量还在就绿。本重写抽现行函数实跑构造数据，
// CSS 只做语义解析（尺寸关系/圆形），期望手算。服务端 avatarUrl
// 接线与高度护栏未搬运（见报告）。
// 运行：CONSOLE_HTML=<console.html> node --test 本文件
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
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
  assert.ok(escLine, "esc 应存在");
  const code = [escLine, "const avatarCache = {};",
    ...["avatarInitial", "avatarDefaultHtml", "avatarImgError", "avatarHtml"]
      .map((n) => extractFn(html, n)),
    "return { avatarHtml, avatarInitial, avatarImgError, avatarCache };",
  ].join("\n");
  return { html, ...new Function(code)() };
}

test("有头像：md 约 40px 档、lg 更大、sm/未知档更小，alt 含成员名", () => {
  const { html, avatarHtml } = makeApi();
  const md = avatarHtml("alice-9", "/api/avatar?name=alice-9", "md");
  assert.match(md, /^<img /);
  assert.ok(md.includes('src="/api/avatar?name=alice-9"'));
  assert.ok(md.includes('alt="alice-9的头像"'));
  assert.ok(avatarHtml("alice-9", "/u", "lg").includes("avatar--lg"));
  assert.ok(avatarHtml("alice-9", "/u", "sm").includes("avatar--sm"));
  assert.ok(avatarHtml("alice-9", "/u", "huge").includes("avatar--sm"),
    "未知档位应回落小档而非无尺寸");
  assert.ok(avatarHtml("alice-9", "/u").includes("avatar--sm"), "缺省小档");
  // CSS 语义解析：三档尺寸单调且 md 为规格的 40px、头像为圆形
  const size = (cls) => {
    const m = html.match(new RegExp("\\." + cls + "\\{[^}]*--avatar-size:(\\d+)px"));
    assert.ok(m, `.${cls} 应声明尺寸`);
    return Number(m[1]);
  };
  assert.equal(size("avatar--md"), 40);
  assert.ok(size("avatar--lg") > size("avatar--md"));
  assert.ok(size("avatar--sm") < size("avatar--md"));
  const base = html.match(/\.avatar\{([^}]*)\}/)[1];
  assert.match(base, /border-radius:50%/);
  assert.match(base, /width:var\(--avatar-size\)/);
  assert.match(base, /height:var\(--avatar-size\)/);
});

test("无头像：首字占位（大写/去空白/中文/空名问号）", () => {
  const { avatarHtml, avatarInitial } = makeApi();
  const ph = avatarHtml("bob-7", "", "md");
  assert.match(ph, /^<span /);
  assert.ok(ph.includes("avatar--md") && ph.includes(">B<"), ph);
  assert.ok(ph.includes('title="bob-7"'));
  assert.equal(avatarInitial("  carol"), "C");
  assert.equal(avatarInitial("小明"), "小");
  assert.equal(avatarInitial(""), "?");
  assert.equal(avatarInitial(null), "?");
  assert.ok(avatarHtml("", null, "md").includes(">?</span>"));
});

test("缓存：命中复用、null 不残留旧图、显式 URL 优先", () => {
  const { avatarHtml, avatarCache } = makeApi();
  avatarCache["dora"] = "/cached/dora.png";
  assert.ok(avatarHtml("dora").includes('src="/cached/dora.png"'));
  assert.ok(avatarHtml("dora", "").includes('src="/cached/dora.png"'),
    "空 URL 应回落缓存");
  assert.ok(avatarHtml("dora", "/fresh.png").includes('src="/fresh.png"'));
  avatarCache["dora"] = null; // 头像被移除
  const gone = avatarHtml("dora");
  assert.match(gone, /^<span /);
  assert.ok(!gone.includes("/cached/dora.png"), "移除后不残留旧图");
  assert.match(avatarHtml("never-seen"), /^<span /);
});

test("转义与加载失败回退：恶意名字/URL 不执行，破图换占位", () => {
  const { avatarHtml, avatarImgError } = makeApi();
  const evil = avatarHtml('<img src=x onerror=alert(1)>', '/u?a="b"', "md");
  assert.ok(!evil.includes("<img src=x onerror"), evil);
  assert.ok(evil.includes("&lt;img src=x"));
  assert.ok(evil.includes("&quot;b&quot;"), "URL 引号须转义");
  const evilPh = avatarHtml("<b>加粗</b>", "");
  assert.ok(!evilPh.includes("<b>加粗</b>") && evilPh.includes("&lt;b&gt;"));
  // avatarImgError：用桩 document 验证回退元素
  let replaced = null;
  globalThis.document = { createElement: () => ({
    className: "", title: "", textContent: "", attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
  }) };
  try {
    const img = { className: "avatar avatar--md",
      dataset: { name: "erin", initial: "E" },
      parentNode: {}, replaceWith(el) { replaced = el; } };
    avatarImgError(img);
    assert.ok(replaced, "破图应被替换");
    assert.ok(replaced.className.includes("avatar--md"), "回退同档位");
    assert.equal(replaced.textContent, "E");
    assert.equal(replaced.title, "erin");
    avatarImgError(null); // 负面：无元素不崩
    avatarImgError({ parentNode: null }); // 负面：已脱离 DOM 不崩
  } finally { delete globalThis.document; }
});
