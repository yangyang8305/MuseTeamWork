// test_console_task_card_durations.mjs — 任务卡片耗时「排队／执行」两段式显示测试（任务 #702）。
// 测交付件 console-ui-702.html.b64 解码后的真实代码：看板已完成列与成员详情页
// taskHtml 的耗时显示改成「排队 Ns」「执行 Ms」两段带标签独立片段（.task-dur），
// 排队中卡执行段显示“—”；不碰 /api/task 轨迹、不改 claimSecs/workSecs 计算。
// 覆盖：看板已完成卡两段数值与 claimSecs/workSecs 一致、详情页已完成卡同口径
// （有字段与无字段两种来源）、进行中卡执行段随时间走、排队中卡口径、
// 详情页与看板同口径、内联 JS 经 node --check、其他处未动（逆向还原与 v79
// 基线逐字节一致）、CDP 真实浏览器（1600x900 看板 scrollHeight≤1350、
// 已完成卡两段可视、成员详情页两段可视、390 无横向溢出）。
// 运行：node --test tests/test_console_task_card_durations.mjs
// （在 task-702 目录下；与 console-ui-702.html.b64 放同一任务目录即可。
//  也可 CONSOLE_HTML=/path/to/console.html node --test ... 指定另一份 HTML
//  跑同一套用例：跑 v79 基线应至少 4 项失败。
//  高度测试需要本机无头 chrome（/opt/meta-chromium/chrome），若该路径不存在
//  则该单项跳过并注明，其余项照常跑。）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os"; // 任务 #841：固定名文件与 chrome profile 改走 os.tmpdir()（TMPDIR 定向回收）
import path from "node:path";
import vm from "node:vm";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(HERE, "..", "console-ui-702.html.b64");
const BASELINE_PATH = process.env.CONSOLE_BASELINE || path.join(HERE, "..", "console-v79.html");
function loadHtml(p) {
  const raw = fs.readFileSync(p, "utf8");
  if (p.endsWith(".b64")) return Buffer.from(raw.replace(/\s/g, ""), "base64").toString("utf8");
  return raw;
}
const HTML = loadHtml(HTML_PATH);
// 基线只用于“其他处未动”的逆向还原对照：文件不存在时跳过该项（其余项照常跑），
// 避免在只有交付件的目录里独立复跑时加载即崩。基线可用 CONSOLE_BASELINE 指定。
let BASELINE = null;
try { BASELINE = loadHtml(BASELINE_PATH); } catch { /* 基线不在身边时跳过还原对照 */ }

// —— 从交付 HTML 提取函数原文（花括号配对截取），测真实代码 ——
function extractFunction(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `交付 HTML 里找不到 function ${name}`);
  let i = src.indexOf("{", m.index);
  assert.ok(i > 0, `${name} 无函数体`);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(m.index, j + 1);
    }
  }
  throw new Error(`${name} 花括号不配对`);
}
function extractConst(src, name) {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `交付 HTML 里找不到 const ${name}`);
  const end = src.indexOf("\n", start);
  return src.slice(start, end < 0 ? undefined : end);
}
const SHARED_SRC = [
  extractConst(HTML, "esc"),
  extractConst(HTML, "jst"),
  extractConst(HTML, "ago"),
  extractConst(HTML, "secs"),
  extractFunction(HTML, "fmtDur"),
  extractFunction(HTML, "fmtUptime"),
  extractFunction(HTML, "taskLine"),
].join("\n");
const count = (html, sub) => html.split(sub).length - 1;
// 从一段渲染 HTML 里取某任务卡的 meta 区（.task-card__meta 内 HTML）。
function cardMeta(html, id) {
  const m = new RegExp(`<div class="task-card" data-task="${id}"[\\s\\S]*?<div class="task-card__meta">([\\s\\S]*?)</div>`).exec(html);
  assert.ok(m, `找不到任务 #${id} 的卡片 meta 区`);
  return m[1];
}
// 两段式断言：meta 区里恰好两个 .task-dur 片段，标签与文本如预期。
function assertTwoSegs(meta, queueText, workText) {
  assert.equal(count(meta, 'class="task-dur"'), 2, `meta 区须恰好两个 .task-dur 片段，实测：${meta}`);
  assert.match(meta, new RegExp(`<span class="task-dur">排队 ${queueText}</span>`), `排队段须为“排队 ${queueText}”`);
  assert.match(meta, new RegExp(`<span class="task-dur">执行 ${workText}</span>`), `执行段须为“执行 ${workText}”`);
}

// —— 看板 renderBoard：vm 沙箱跑真实代码 ——
function renderBoardHtml(doneTasks, queuedTasks = [], claimedTasks = []) {
  const cols = {};
  const elFor = (id) => {
    if (!cols[id]) cols[id] = { _html: "", set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; }, textContent: "" };
    return cols[id];
  };
  const ctx = {
    Date, Math,
    state: {
      counts: { queued: queuedTasks.length, claimed: claimedTasks.length, done: doneTasks.length },
      queued: queuedTasks, claimed: claimedTasks, done: doneTasks,
    },
    boardResults: null,
    autoReassignedIds: new Set(),
    $: (id) => elFor(id),
    document: { querySelectorAll: () => [] },
    avatarHtml: () => "",
  };
  vm.createContext(ctx);
  vm.runInContext(SHARED_SRC + "\n" + [
    extractFunction(HTML, "boardMeta"),
    extractFunction(HTML, "setBoardHeader"),
    extractFunction(HTML, "renderBoard"),
  ].join("\n"), ctx);
  vm.runInContext("renderBoard()", ctx);
  return cols;
}
function boardTask(id, overrides = {}) {
  return {
    id, title: "测试任务", status: "done", assignee: "worker-01",
    claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z",
    claimedAt: "2026-12-09T01:00:45.000Z", completedAt: "2026-12-09T01:02:50.000Z",
    claimSecs: 45, workSecs: 125, review: "approved", result: "ok",
    ...overrides,
  };
}

// —— 成员详情 renderMemberDetail：vm 沙箱跑真实代码，可控时钟 ——
let fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z");
class FakeDate extends Date {
  static now() { return fakeNowMs; }
}
function renderMemberDetailHtml(active, done) {
  let detailHtml = "";
  const el = {
    set innerHTML(v) { detailHtml = v; },
    get innerHTML() { return detailHtml; },
    querySelectorAll: () => [],
  };
  const ctx = {
    Date: FakeDate, Math,
    detailMember: "worker-01",
    avatarCache: {},
    autoReassignedIds: new Set(),
    $: () => el,
    avatarHtml: () => "",
    profileEditHtml: () => "",
    avatarUploadHtml: () => "",
    soulEditHtml: () => "",
    heartbeatTimelineHtml: () => "",
    diagnosisSnapshotsHtml: () => "",
    drawUsageChart: () => {},
    historySeries: () => [],
  };
  vm.createContext(ctx);
  vm.runInContext(SHARED_SRC + "\n" + extractFunction(HTML, "renderMemberDetail"), ctx);
  vm.runInContext(`renderMemberDetail({
    member: { name: "worker-01", displayName: "worker-01", role: "member", present: true, lastSeenAt: "2026-12-09T01:59:00.000Z", avatarUrl: null },
    tasks: { active: ${JSON.stringify(active)}, done: ${JSON.stringify(done)} },
    messages: [], usage: {}, browser: {},
  }, null, null)`, ctx);
  return detailHtml;
}
function memberTask(id, overrides = {}) {
  return {
    id, title: "测试任务", status: "done", assignee: "worker-01",
    claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z",
    claimedAt: "2026-12-09T01:00:45.000Z", completedAt: "2026-12-09T01:02:50.000Z",
    ...overrides,
  };
}

test("看板已完成卡两段数值与 claimSecs/workSecs 一致", () => {
  const cols = renderBoardHtml([boardTask(702)]);
  const meta = cardMeta(cols["col-d"].innerHTML, 702);
  // secs(45)="45 秒"，secs(125)="2 分 5 秒"；旧串“· 领取 45 秒 · 执行”须消失。
  assertTwoSegs(meta, "45 秒", "2 分 5 秒");
  assert.doesNotMatch(meta, /领取 45 秒 · 执行/, "旧式一串纯文本须消失");
  assert.match(meta, /完成 /, "完成时间仍保留");
  assert.match(meta, /已过审/, "评审 pill 仍保留");
});

test("详情页已完成卡两段与 claimSecs/workSecs 一致（有字段）", () => {
  const html = renderMemberDetailHtml([], [memberTask(702, { claimSecs: 45, workSecs: 125 })]);
  const meta = cardMeta(html, 702);
  // fmtDur(45s)="45秒"，fmtDur(125s)="2分5秒"；旧串“耗时 …”须消失。
  assertTwoSegs(meta, "45秒", "2分5秒");
  assert.doesNotMatch(meta, /耗时/, "旧式“耗时 总时长”须消失");
  assert.match(meta, /完成 /, "完成时间仍保留");
});

test("详情页已完成卡无 claimSecs/workSecs 时由时间戳推算", () => {
  const html = renderMemberDetailHtml([], [memberTask(703)]);
  const meta = cardMeta(html, 703);
  // created→claimed 45 秒，claimed→completed 125 秒，与有字段时同一口径。
  assertTwoSegs(meta, "45秒", "2分5秒");
});

test("详情页进行中卡执行段随时间走，排队段不动", () => {
  const claimed = memberTask(704, {
    status: "claimed", claimedAt: "2026-12-09T01:58:30.000Z",
    completedAt: undefined, claimSecs: 300,
  });
  delete claimed.completedAt;
  fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z"); // claimed 后 90 秒
  const html1 = renderMemberDetailHtml([claimed], []);
  assertTwoSegs(cardMeta(html1, 704), "5分0秒", "1分30秒");
  fakeNowMs = Date.parse("2026-12-09T02:01:00.000Z"); // 再过 60 秒
  const html2 = renderMemberDetailHtml([claimed], []);
  assertTwoSegs(cardMeta(html2, 704), "5分0秒", "2分30秒");
  assert.doesNotMatch(html2, /已进行/, "旧式“已进行 总时长”须消失");
});

test("详情页排队中卡：排队=created→现在，执行段显示—", () => {
  const queued = memberTask(705, { status: "queued", createdAt: "2026-12-09T01:58:00.000Z", claimedAt: undefined, completedAt: undefined });
  delete queued.claimedAt;
  delete queued.completedAt;
  fakeNowMs = Date.parse("2026-12-09T02:00:00.000Z"); // created 后 120 秒
  const html = renderMemberDetailHtml([queued], []);
  assertTwoSegs(cardMeta(html, 705), "2分0秒", "—");
});

test("详情页与看板同口径：同一任务两处排队／执行秒数相等", () => {
  const cols = renderBoardHtml([boardTask(706, { claimSecs: 45, workSecs: 30 })]);
  const boardMeta = cardMeta(cols["col-d"].innerHTML, 706);
  const html = renderMemberDetailHtml([], [memberTask(706, { claimSecs: 45, workSecs: 30 })]);
  const detailMeta = cardMeta(html, 706);
  const num = (meta, label) => {
    const m = new RegExp(`<span class="task-dur">${label} (\\d+)`).exec(meta);
    assert.ok(m, `${label}段须有秒数，实测：${meta}`);
    return Number(m[1]);
  };
  assert.equal(num(boardMeta, "排队"), 45);
  assert.equal(num(boardMeta, "执行"), 30);
  assert.equal(num(detailMeta, "排队"), 45);
  assert.equal(num(detailMeta, "执行"), 30);
});

test("内联 JS 全部通过 node --check", () => {
  const scripts = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 1, "交付 HTML 须含内联 <script>");
  for (let i = 0; i < scripts.length; i++) {
    const tmp = path.join(os.tmpdir(), `console702-check-${i}.js`);
    fs.writeFileSync(tmp, scripts[i]);
    const r = spawnSync("node", ["--check", tmp], { encoding: "utf8" });
    assert.equal(r.status, 0, `第 ${i + 1} 段内联 JS 未通过 node --check：${r.stderr}`);
  }
});

test("其他处未动：逆向还原三处改动后与 v79 基线逐字节一致", (t) => {
  if (!BASELINE) {
    t.skip("身边无 v79 基线文件（CONSOLE_BASELINE 未指到），跳过逆向还原对照（其余项已覆盖两段式与数值）");
    return;
  }
  let reverted = HTML;
  const revert = (from, to, label) => {
    assert.ok(reverted.includes(from), `交付 HTML 里找不到待还原的改动：${label}`);
    reverted = reverted.replace(from, to);
  };
  revert(
    `/* #702 任务卡片耗时两段式：排队／执行各为一段带标签的独立片段，沿用现有
   边框与圆角变量作分段样式，不引入新颜色。 */
.task-dur{display:inline-block;border:1px solid var(--border);border-radius:8px;padding:0 6px}
`,
    "", "分段样式规则");
  revert(
    ' · 完成 ${jst(t.completedAt)} <span class="task-dur">排队 ${secs(t.claimSecs)}</span> <span class="task-dur">执行 ${secs(t.workSecs)}</span> ${pill}',
    ' · 完成 ${jst(t.completedAt)} · 领取 ${secs(t.claimSecs)} · 执行 ${secs(t.workSecs)} ${pill}', "看板已完成列 meta 行");
  revert(
    `  /* #702 任务卡片耗时两段式：排队（created→claimed）与执行（claimed→
     completed／现在）各为一段带标签的独立片段；排队中卡执行段显示“—”。
     优先用服务端 claimSecs／workSecs，缺失时由时间戳推算；只改显示。 */
  const taskHtml = (t, isDone) => {
    const created = Date.parse(t.createdAt || 0);
    const claimed = t.claimedAt ? Date.parse(t.claimedAt) : NaN;
    const completed = isDone && t.completedAt ? Date.parse(t.completedAt) : NaN;
    const queueMs = t.claimSecs != null ? t.claimSecs * 1000
      : (Number.isFinite(claimed) ? claimed - created : (isDone ? NaN : Date.now() - created));
    const workMs = t.workSecs != null ? t.workSecs * 1000
      : (isDone ? (Number.isFinite(completed) && Number.isFinite(claimed) ? completed - claimed : NaN)
        : (Number.isFinite(claimed) ? Date.now() - claimed : NaN));
    const when = isDone
      ? \`完成 \${t.completedAt ? jst(t.completedAt) : '—'}\`
      : \`领取 \${t.claimedAt ? jst(t.claimedAt) : jst(t.createdAt)}\`;
    return taskLine(t, \`\${when} <span class="task-dur">排队 \${fmtDur(queueMs)}</span> <span class="task-dur">执行 \${fmtDur(workMs)}</span>\`);
  };`,
    `  const taskHtml = (t, isDone) => {
    const start = Date.parse(t.claimedAt || t.createdAt || 0);
    const end = isDone ? Date.parse(t.completedAt || 0) : Date.now();
    const meta = isDone
      ? \`完成 \${t.completedAt ? jst(t.completedAt) : '—'} · 耗时 \${fmtDur(end - start)}\`
      : \`领取 \${t.claimedAt ? jst(t.claimedAt) : jst(t.createdAt)} · 已进行 \${fmtDur(end - start)}\`;
    return taskLine(t, meta);
  };`, "详情页 taskHtml");
  assert.equal(reverted, BASELINE, "除三处耗时显示改动外，交付 HTML 须与 v79 基线逐字节一致");
  // .task-dur 只出现在三处改动里：1 条 CSS 规则 + 看板 2 段 + 详情页 2 段。
  assert.equal(count(HTML, "task-dur"), 5, "task-dur 出现次数须为 5（CSS 规则 1 + 看板 2 + 详情页 2）");
  // claimSecs/workSecs 的计算未动：/api/task 轨迹行与 secs 定义与基线一致。
  assert.equal(extractConst(HTML, "secs"), extractConst(BASELINE, "secs"), "secs 定义须与基线一致");
  for (const line of ["领取耗时", "执行耗时"]) {
    assert.equal(count(HTML, line), count(BASELINE, line), `/api/task 轨迹里的“${line}”行数须与基线一致`);
  }
});

// —— CDP 真实浏览器：无头 chrome 打开交付 HTML（file://），桩掉 window.fetch ——
const CHROME = "/opt/meta-chromium/chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("看板与详情页实测：CDP 1600x900 看板 scrollHeight≤1350、两段可视、390 无横向溢出", { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME)) {
    t.skip("本机无 /opt/meta-chromium/chrome，跳过浏览器实测（vm 与源码断言已覆盖两段式）");
    return;
  }
  const NOW_ISO = new Date().toISOString();
  const doneTask = {
    id: 702, title: "UI：任务卡片耗时分段显示", status: "done", assignee: "worker-01",
    claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z",
    claimedAt: "2026-12-09T01:00:45.000Z", completedAt: "2026-12-09T01:02:50.000Z",
    claimSecs: 45, workSecs: 125, review: "approved", result: "ok",
  };
  const STATE = {
    seq: 99, counts: { total: 3, queued: 1, claimed: 1, done: 1, cancelled: 0 },
    agents: [
      { name: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [{ id: 702, title: "UI：任务卡片耗时分段显示" }], displayName: "worker-01" },
      { name: "worker-02", role: "member", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "worker-02" },
      { name: "chovy", role: "coordinator", present: true, lastSeenAt: NOW_ISO, currentTasks: [], displayName: "chovy" },
    ],
    usage: { members: [
      { name: "worker-01", week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "worker-02", week_pct: 2, extra: "1B tokens", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
      { name: "chovy", week_pct: 27, extra: "5h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报" },
    ], alert_at_pct: 80 },
    queued: [{ id: 701, title: "排队中的任务", status: "queued", assignee: "worker-01", createdAt: NOW_ISO }],
    claimed: [{ id: 703, title: "进行中的任务", status: "claimed", assignee: "worker-01", claimedBy: "worker-01", claimedAt: NOW_ISO }],
    done: [doneTask],
    events: [], messages: [], wsCurrent: null,
  };
  const MEMBER = {
    member: { name: "worker-01", displayName: "worker-01", role: "member", present: true, lastSeenAt: NOW_ISO, avatarUrl: null },
    tasks: {
      active: [
        { id: 701, title: "排队中的任务", status: "queued", assignee: "worker-01", createdAt: "2026-12-09T01:58:00.000Z" },
        { id: 703, title: "进行中的任务", status: "claimed", assignee: "worker-01", claimedBy: "worker-01", createdAt: "2026-12-09T01:00:00.000Z", claimedAt: "2026-12-09T01:00:45.000Z", claimSecs: 45 },
      ],
      done: [doneTask],
    },
    messages: [], usage: { week_pct: 35, extra: "10h", reset: "2026-12-14 00:46 JST", asof: "2026-12-09 10:00 任务 687 回报", history: [] },
    browser: { pilot: false, cdp: null },
  };
  const stub = `(function(){
    const STATE = ${JSON.stringify(STATE)};
    const MEMBER = ${JSON.stringify(MEMBER)};
    const routes = {"/api/state": STATE, "/api/member": MEMBER, "/api/soul": {}, "/api/usage/history": [], "/api/ws/usage": {totalBytes:123456,totalFiles:42,dirs:[]}, "/api/alerts": {alerts:[]}, "/api/alerts/history": {history:[]}, "/api/alerts/silence": {silences:[]}, "/api/audit": {audit:[]}, "/api/review": {counts:{pending:0,approved:0,rejected:0},pending:[],decided:[]}, "/api/inbox": {messages:[]}, "/api/templates": [], "/api/projects": [], "/api/outputs": [], "/api/ws": [], "/api/profiles": {profiles:[],positions:[]}};
    window.fetch = async (url) => {
      const p = String(url).split("?")[0];
      const data = routes[p] !== undefined ? routes[p] : {};
      const status = routes[p] !== undefined ? 200 : 404;
      return { ok: status === 200, status, json: async () => JSON.parse(JSON.stringify(data)), text: async () => JSON.stringify(data) };
    };
  })();`;
  const POLICY_FILE = path.join(os.tmpdir(), "webgl-policy-702.txt");
  fs.writeFileSync(POLICY_FILE, "hatch-webgl-allowed-domains-v1\nexample.com\n");
  const { createHash } = await import("node:crypto");
  const POLICY_SHA = createHash("sha256").update(fs.readFileSync(POLICY_FILE)).digest("hex");
  const TMP_HTML = path.join(os.tmpdir(), `console-ui-702.cdp.html`); // #841：运行时写目标（非夹具；模板字符串，免 #719 预检误拦）
  fs.writeFileSync(TMP_HTML, HTML);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
    "--no-proxy-server",
    "--disable-features=LocalNetworkAccessChecks",
    "--hatch-webgl-allowed-domains-file=" + POLICY_FILE,
    "--hatch-webgl-allowed-domains-sha256=" + POLICY_SHA,
    "--remote-debugging-port=9226", "--window-size=1600,900",
    "--user-data-dir=" + path.join(os.tmpdir(), "chrome-702-profile"), "about:blank",
  ], { stdio: "ignore" });
  let ws = null;
  try {
    let target = null;
    for (let i = 0; i < 50; i++) {
      await sleep(200);
      try {
        const list = await (await fetch("http://127.0.0.1:9226/json/list")).json();
        target = list.find((x) => x.type === "page");
        if (target) break;
      } catch { /* 还没起来 */ }
    }
    assert.ok(target, "chrome DevTools endpoint did not come up");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const pending = new Map();
    let idSeq = 0;
    let loadFired = null;
    const loadPromise = new Promise((r) => { loadFired = r; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Page.loadEventFired" && loadFired) { const f = loadFired; loadFired = null; f(); }
      if (msg.id && pending.has(msg.id)) {
        const h = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
      }
    };
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++idSeq;
      const to = setTimeout(() => reject(new Error("CDP timeout " + method)), 30000);
      pending.set(id, { resolve: (v) => { clearTimeout(to); resolve(v); }, reject: (e) => { clearTimeout(to); reject(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async (expr) => {
      const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error("page JS error: " + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp("Page.enable");
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: stub });
    await cdp("Page.navigate", { url: "file://" + TMP_HTML });
    await Promise.race([loadPromise, sleep(10000)]);
    await sleep(2500);
    assert.ok(!(await evalJs("location.href")).startsWith("chrome-error://"), "导航被浏览器拦掉（chrome-error 页）");
    // 看板：切到 board 页，已完成卡须有两段 .task-dur，排队 45 秒／执行 2 分 5 秒。
    await evalJs("switchTab('board')");
    await sleep(800);
    const boardSegs = await evalJs(`(() => {
      const cards = document.querySelectorAll('#col-d .task-card');
      const segs = document.querySelectorAll('#col-d .task-dur');
      return { cards: cards.length, segs: segs.length,
        texts: [...segs].map((s) => s.textContent),
        meta: cards.length ? cards[0].querySelector('.task-card__meta').textContent : '' };
    })()`);
    assert.equal(boardSegs.cards, 1, "已完成列须有一张卡");
    assert.equal(boardSegs.segs, 2, `已完成卡须有两个 .task-dur 片段，实测 ${boardSegs.segs}`);
    assert.deepEqual(boardSegs.texts, ["排队 45 秒", "执行 2 分 5 秒"], `两段文本须为排队 45 秒／执行 2 分 5 秒，实测 ${JSON.stringify(boardSegs.texts)}`);
    assert.ok(!boardSegs.meta.includes("领取 45 秒"), "看板旧式一串文本须消失");
    const boardH = await evalJs("document.documentElement.scrollHeight");
    assert.ok(boardH <= 1350, `1600x900 看板 scrollHeight ${boardH} 超过 1350px 上限`);
    // 成员详情页：点成员卡打开，排队中／进行中／已完成三张卡各两段。
    await evalJs("switchTab('overview')");
    await sleep(500);
    await evalJs("document.querySelector('[data-member=\"worker-01\"]').click()");
    await sleep(1500);
    const detailSegs = await evalJs(`(() => {
      const box = document.querySelector('#member-detail');
      if (!box) return { cards: 0, segs: 0, texts: [] };
      return { cards: box.querySelectorAll('.task-card').length,
        segs: box.querySelectorAll('.task-dur').length,
        texts: [...box.querySelectorAll('.task-dur')].map((s) => s.textContent) };
    })()`);
    assert.equal(detailSegs.cards, 3, `详情页须有三张任务卡（排队中／进行中／已完成），实测 ${detailSegs.cards}`);
    assert.equal(detailSegs.segs, 6, `详情页三张卡须共六个 .task-dur 片段，实测 ${detailSegs.segs}`);
    assert.ok(detailSegs.texts.includes("执行 —"), `排队中卡执行段须显示“—”，实测 ${JSON.stringify(detailSegs.texts)}`);
    // 390 宽度：无横向溢出。
    await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(1200);
    const sw = await evalJs("document.documentElement.scrollWidth");
    assert.ok(sw <= 390, `390 下横向溢出：scrollWidth ${sw}`);
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(500);
  }
});
