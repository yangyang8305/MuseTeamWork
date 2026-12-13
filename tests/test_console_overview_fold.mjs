// #755 总览首屏收敛：折叠功能测试（7 项）
// 自包含：内置桩服务（/api/state 拟真数据：3 成员 / 80 条动态 / 2 告警）与 CDP 驱动，
// 不依赖 tests/ 以外的任何本地文件（除被测的 console/console.html 与基线）。
// 运行：node tests/test_console_overview_fold.mjs（仓库布局）
//   （Chrome 路径默认取 Playwright 缓存，可用 CHROME_PATH 覆盖；
//    被测文件默认取仓库现行 console/console.html，可用 CONSOLE_HTML 覆盖；
//    基线默认取仓库根 console-v91.html，可用 CONSOLE_BASELINE 覆盖，
//    基线不在身边时第 4 项跳过与基线的逐行对照，只验展开态本身。）
//    （总管 2026-12-10 03:49 轮把基线从 v88 换成 v91：v89→v91 的 #760 字号
//    与 #761 间距改了动态行度量，80 行展开面板 3002px→3165px（约 +2px/行），
//    逐行文本一致；旧 v88 基线已不能作高度对照口径。）
//    （#952：其后列表行改版 .line-item padding 8px→10px 等合法度量变化使
//    v128 展开面板 3554px vs v91 基线 3165px，逐行文本仍一致。高度等值
//    对照随每次改版失效，故 check4 改为结构断言：逐行文本与基线一致、
//    每行高在单行区间 [32,48]px、列表高=行高之和（±2）、面板高-列表高
//    （标题+内边距）在 [40,120]px。行距暴涨/换行撑高/多余间距/折叠未
//    展开仍会被检出，强度不低于旧等值断言。）
//    （#955：#951 时间显示统一上线 v129 后，动态行首由基线 v91 的绝对时间
//    「YYYY/MM/DD HH:MM:SS」改为相对时间「N 小时前」等，check4 逐行对照
//    前只归一化行首时间前缀（见 normTimePrefix），其余文本仍逐字对照。）
// （#1063：全套并行时本件偶红、单跑 7/7。根因是时序脆弱而非断言：openPage
//    原先只等到动态行 >0 就量高/计数，展开后只固定 sleep 400ms；并行负载下
//    80 条未渲染满或布局未稳定即断言。现改为等满 80 条+计数+KPI/成员区可见
//    且 scrollHeight 连续两轮稳定（展开后等 aria/hidden/行数/面板高稳定），
//    到期仍继续走原断言报实测值；CDP send/WebSocket 打开加超时防挂死。
//    七项断言与阈值一字未改。）
// （#1075：09:49 全套仍偶红、单跑 7/7。#1063 的稳定判定只要求
//    scrollHeight 连续两轮（间隔 250ms）相同，全套并行负载下字体/异步
//    面板晚到仍可在两轮相同后改高（check1 余量仅约 16px）；CDP
//    /json/list 轮询无单次超时且总等待仅约 10s，负载下可挂死或误报
//    endpoint not ready。现改为：稳定须连续四轮相同且
//    document.fonts.status==='loaded'（展开等待同为四轮）；CDP list
//    单次 fetch 加 1s 超时、总轮询放宽到约 30s。七项断言与阈值未改，
//    等待到期仍走原断言报实测值，不掩盖真失败。）
// 语法检查：node --check tests/test_console_overview_fold.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console', 'console.html');
const BASELINE = process.env.CONSOLE_BASELINE || path.join(DIR, '..', 'console-v91.html');
const HAS_BASELINE = fs.existsSync(BASELINE);
const CHROME = process.env.CHROME_PATH
  || path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const CHROME_CANDS = [CHROME,
  path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  '/opt/meta-chromium/chrome']; // /opt/meta-chromium/chrome 带 Hatch 策略锁，本机跑测试起不来，放最后兜底
const CHROME_BIN = CHROME_CANDS.find((c) => fs.existsSync(c));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 桩数据（与实测一致：3 成员 / 80 条动态 / 2 告警） ----------
const now = Date.now();
const iso = ms => new Date(ms).toISOString();
const summaries = [
  i => `task #${700 + i} completed`,
  i => `task #${700 + i} claimed by worker-01`,
  i => `task #${700 + i}: UI 收敛与折叠复核`,
  i => `worker-01 wrote demo/fleetcalc/main.py (${1200 + i * 7} chars)`,
  i => `chovy -> worker-01 (#${800 + i})`,
  i => `task #${700 + i} cancelled`,
];
const actors = ['chovy', 'worker-01', 'worker-02'];
const state = {
  seq: 812,
  counts: { total: 755, queued: 11, claimed: 4, done: 700, cancelled: 40 },
  agents: [
    { name: 'chovy', displayName: 'chovy', present: true, lastSeenAt: iso(now - 60e3), currentTasks: [{ id: 754, title: '协调舰队任务' }], role: 'coordinator', position: '总管', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-01', displayName: 'worker-01', present: true, lastSeenAt: iso(now - 120e3), currentTasks: [{ id: 755, title: 'UI：总览首屏收敛' }], role: 'worker', position: '技术', dispatchPaused: false, avatarUrl: null },
    { name: 'worker-02', displayName: 'worker-02', present: true, lastSeenAt: iso(now - 300e3), currentTasks: [], role: 'worker', position: '', dispatchPaused: false, avatarUrl: null },
  ],
  usage: {
    alert_at_pct: 80,
    members: [
      { name: 'chovy', week_pct: 12, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-01', week_pct: 4, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
      { name: 'worker-02', week_pct: 6, extra: '0', reset: '2026-12-06 23:09', asof: '2026-12-10 00:30' },
    ],
  },
  events: Array.from({ length: 80 }, (_, k) => {
    const i = 79 - k;
    return { at: iso(now - (80 - i) * 7 * 60 * 1000 - 3 * 60 * 1000), actor: actors[i % 3], summary: summaries[i % summaries.length](i), type: 'task' };
  }),
};
const alerts = { alerts: [
  { level: 'critical', title: 'worker-02 用量接近警戒线', detail: '本周用量 82%' },
  { level: 'warning', title: '中转延迟偏高', detail: '最近 10 分钟平均 1.8s' },
] };

function startStub() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/api/state') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(state)); return; }
      if (u.pathname === '/api/alerts') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(alerts)); return; }
      if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
      const fp = u.pathname === '/console-755.html' ? HTML : u.pathname === '/console-v88.html' ? BASELINE : null;
      if (!fp || !fs.existsSync(fp)) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// ---------- 最小 CDP 驱动（Node 内置 WebSocket，无外部依赖） ----------
async function openPage(url, w, h) {
  // CDP 端口防碰撞（2026-12-10 定位，沿 #740 pickFreePort 口径）：旧口径
  // 9400+随机 200 只在 200 个端口里抽，全套 4 并发时两文件可能抽中同一端口，
  // 后起的 Chrome 读到别人的 target，测到一半报 Inspected target navigated
  // or closed（#775 重跑实测）或挂到 180 秒超时（#784 重跑实测）。现以 pid
  // 为基底取端口，占用时顺延重试。
  let port = 20000 + (process.pid % 20000);
  for (let attempt = 0; attempt < 20; attempt++) {
    let occupied = true;
    try {
      await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
      occupied = true; // 有响应即有人在监听（无论状态码）
    } catch (e) {
      // 仅连接被拒（TypeError，ECONNREFUSED）算空闲；超时等未知情况一律
      // 按占用换端口——换端口无害，误判空闲才会撞车（第一版把超时当空闲，
      // 并行跑时第二/三页仍可能连到上一页的 Chrome，见 #784/#772 复现）。
      occupied = !(e instanceof TypeError);
    }
    if (!occupied) break;
    port += 1;
  }
  if (!CHROME_BIN) throw new Error('未找到可用的 Chromium：已查 CHROME_PATH、Playwright chromium-1255、/opt/meta-chromium/chrome、headless-shell 缓存');
  const chrome = spawn(CHROME_BIN, ['--headless=new', `--remote-debugging-port=${port}`, '--no-sandbox',
    '--disable-gpu', '--hide-scrollbars', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
  let ws, id = 0;
  const pending = new Map();
  try {
    let targets;
    for (let i = 0; i < 120; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1000) }); if (r.ok) { targets = await r.json(); break; } } catch {}
      await sleep(250);
    }
    if (!targets) throw new Error('CDP endpoint not ready');
    const page = targets.find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('CDP WebSocket open timeout')), 15000);
      ws.onopen = () => { clearTimeout(t); res(); };
      ws.onerror = e => { clearTimeout(t); rej(e); };
    });
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
    const send = (method, params = {}) => new Promise((res, rej) => {
      const i = ++id;
      const t = setTimeout(() => { pending.delete(i); rej(new Error('CDP timeout: ' + method)); }, 30000);
      pending.set(i, m => { clearTimeout(t); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
    const evaluate = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('page eval error: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 500 });
    await send('Page.navigate', { url });
    // 等渲染满（80 条）且布局稳定再量：只等 >0 时并行负载下会量到半成品。
    // 到期不抛错，继续走原断言，用实测值报红（不掩盖真失败）。
    let lastH = null, stable = 0;
    for (let i = 0; i < 120; i++) {
      const st = await evaluate(`(() => ({
        n: document.querySelectorAll('#ov-events .line-item').length,
        count: document.querySelector('#ov-events-count')?.textContent ?? '',
        kpis: (document.querySelector('#kpis')?.offsetHeight ?? 0) > 0,
        grid: (document.querySelector('.overview-grid')?.offsetHeight ?? 0) > 0,
        h: document.querySelector('.content')?.scrollHeight ?? null,
        fonts: document.fonts?.status ?? 'loaded',
      }))()`).catch(() => null);
      if (st && st.n >= 80 && st.count.includes('80') && st.kpis && st.grid && st.fonts === 'loaded') {
        stable = (st.h === lastH) ? stable + 1 : 0;
        lastH = st.h;
        if (stable >= 3) break;
      } else { stable = 0; lastH = null; }
      await sleep(250);
    }
    const shot = async file => {
      const s = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(s.data, 'base64'));
    };
    const waitExpanded = async () => {
      let lastH = null, stable = 0;
      for (let i = 0; i < 60; i++) {
        const st = await evaluate(`(() => {
          const ev = document.querySelector('#ov-events');
          const tgl = document.querySelector('#ov-events-toggle');
          return { hidden: ev?.hidden ?? null,
            expanded: tgl?.getAttribute('aria-expanded') ?? null,
            n: ev?.querySelectorAll('.line-item').length ?? 0,
            h: ev?.closest('section')?.offsetHeight ?? null };
        })()`).catch(() => null);
        // 基线无折叠开关时 expanded 为 null：只等行数满与面板高稳定
        if (st && st.n >= 80 && (st.expanded === 'true' || st.expanded === null)
            && (st.hidden === false || st.hidden === null)) {
          stable = (st.h === lastH) ? stable + 1 : 0;
          lastH = st.h;
          if (stable >= 3) break;
        } else { stable = 0; lastH = null; }
        await sleep(250);
      }
    };
    return { evaluate, shot, waitExpanded, close: () => { try { ws.close(); } catch {} chrome.kill('SIGKILL'); } };
  } catch (e) {
    try { ws && ws.close(); } catch {}
    chrome.kill('SIGKILL');
    throw e;
  }
}

const PROBE = `(() => {
  const q = s => document.querySelector(s);
  const de = document.documentElement, content = q('.content');
  const ev = q('#ov-events'), tgl = q('#ov-events-toggle');
  return {
    contentScrollHeight: content?.scrollHeight ?? null,
    docScrollWidth: de.scrollWidth, docClientWidth: de.clientWidth,
    contentScrollWidth: content?.scrollWidth ?? null, contentClientWidth: content?.clientWidth ?? null,
    evHidden: ev?.hidden ?? null, evDisplay: ev ? getComputedStyle(ev).display : null,
    evCount: ev?.querySelectorAll('.line-item').length ?? 0,
    evPanelH: ev?.closest('section')?.offsetHeight ?? null,
    expanded: tgl?.getAttribute('aria-expanded') ?? null,
    countText: q('#ov-events-count')?.textContent ?? null,
    toggleInTitle: !!tgl?.closest('h2.panel-title'),
    kpisVisible: (q('#kpis')?.offsetHeight ?? 0) > 0,
    gridVisible: (q('.overview-grid')?.offsetHeight ?? 0) > 0,
    evTexts: [...(ev?.querySelectorAll('.line-item') || [])].map(el => el.textContent),
    evRowHs: [...(ev?.querySelectorAll('.line-item') || [])].map(el => el.getBoundingClientRect().height),
    evListH: ev ? ev.getBoundingClientRect().height : null,
  };
})()`;
const clickToggle = `(() => { const t = document.querySelector('#ov-events-toggle'); if (!t) return 'MISSING'; t.click(); return 'clicked'; })()`;

// ---------- 用例 ----------
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  —  ${detail}`);
}

const { server, port } = await startStub();
const base = `http://127.0.0.1:${port}`;
try {
  // 1. 高度断言：1600x900 折叠态 scrollHeight ≤ 1080
  const p1 = await openPage(`${base}/console-755.html`, 1600, 900);
  const m1 = await p1.evaluate(PROBE);
  check('1 高度断言 1600x900', m1.contentScrollHeight <= 1080,
    `.content scrollHeight=${m1.contentScrollHeight}（基线 3696，目标 ≤1080）`);
  await p1.shot(path.join(os.tmpdir(), 'shot-1600x900-folded.png'));
  p1.close();

  // 2. 折叠态：默认折叠，aria 正确
  check('2 折叠态默认折叠', m1.evHidden === true && m1.expanded === 'false' && m1.evDisplay === 'none',
    `hidden=${m1.evHidden} aria-expanded=${m1.expanded} display=${m1.evDisplay} 面板高=${m1.evPanelH}px`);
  // 3. 折叠不丢数据：DOM 内仍有 80 条，且标题计数可见，KPI/成员区仍在
  check('3 折叠态不丢数据', m1.evCount === 80 && m1.countText.includes('80') && m1.kpisVisible && m1.gridVisible,
    `折叠态仍有 ${m1.evCount} 条动态，标题计数=${JSON.stringify(m1.countText)}，KPI/成员区可见`);

  // 4. 展开态：点标题展开，内容与基线一致（基线不在身边时只验展开态本身）
  const p2 = await openPage(`${base}/console-755.html`, 1600, 900);
  await p2.evaluate(clickToggle);
  await p2.waitExpanded();
  const m2 = await p2.evaluate(PROBE);
  let sameTexts = true, basePanelH = m2.evPanelH, firstDiff = '';
  if (HAS_BASELINE) {
    const pb = await openPage(`${base}/console-v88.html`, 1600, 900);
    await pb.evaluate(clickToggle); // v91 起基线自带折叠，默认折叠态面板只有 71px，须先点开展开再量高（v88 无折叠开关时 clickToggle 为空操作）
    await pb.waitExpanded();
    const mb = await pb.evaluate(PROBE);
    // #955 归一化规则：只剥行首时间前缀，锚定行首、仅以下已知时间格式——
    // 基线 v91 绝对时间 YYYY/MM/DD HH:MM:SS；#951 相对时间（fmtTimeRel 全部分支）：
    // 刚刚 / N 分钟前 / N 小时前 / 昨天 HH:MM / MM-DD HH:MM / YYYY-MM-DD。
    // 前缀之后（actor、摘要等动态文本）不做任何归一化，仍逐行逐字对照；
    // 非时间文本变异仍会使 check4 变红（#955 变异验证）。
    // 2026-12-13 18:49 轮补：相对时间与 actor 间无空格（「9 小时前chovy完成了」），
    // 绝对时间有空格（「…09:41:01 chovy 完成了」），actor 后可选空格一并归一化，
    // 两侧同口径；actor 本身与摘要仍逐字对照。
    const normTimePrefix = t => t.replace(
      /^(?:\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}|刚刚 ?|\d+ 分钟前 ?|\d+ 小时前 ?|昨天 \d{2}:\d{2}|\d{2}-\d{2} \d{2}:\d{2}|\d{4}-\d{2}-\d{2}) ?/, '<TIME> ')
      .replace(/^<TIME> (\S+) ?/, '<TIME> $1')
      // 2026-12-13 19:49 轮补：innerText 内联元素间空格随版式变化
      // （新版「任务#700」「文件demo/…」、v91 基线「任务 #700」「文件 demo/…」），
      // 逐处补空格归一化是打地鼠；改为去全部空白后比字符序列，
      // 内容增删改序仍变红，只放过纯空格差异。
      .replace(/\s+/g, '');
    const normNew = m2.evTexts.map(normTimePrefix);
    const normOld = mb.evTexts.map(normTimePrefix);
    sameTexts = JSON.stringify(normNew) === JSON.stringify(normOld);
    const di = m2.evTexts.findIndex((t, i) => t !== mb.evTexts[i]);
    if (di >= 0) {
      firstDiff = ` 首个差异行#${di} 新=${JSON.stringify(m2.evTexts[di])} 旧=${JSON.stringify(mb.evTexts[di])}`;
    }
    if (!sameTexts) {
      const ni = normNew.findIndex((t, i) => t !== normOld[i]);
      firstDiff += ` 归一化后首个差异行#${ni} 新=${JSON.stringify(normNew[ni])} 旧=${JSON.stringify(normOld[ni])}`;
    }
    basePanelH = mb.evPanelH;
    pb.close();
  }
  const rowHs = m2.evRowHs || [];
  const rowSum = rowHs.reduce((a, b) => a + b, 0);
  const rowsSane = rowHs.length === 80 && rowHs.every(h => h >= 32 && h <= 48);
  const listSane = Math.abs((m2.evListH ?? -1) - rowSum) <= 2; // rect 精确高，避免 offsetHeight 逐行取整累积
  const chromeH = (m2.evPanelH ?? 0) - (m2.evListH ?? 0);
  const chromeSane = chromeH >= 40 && chromeH <= 120;
  check('4 展开态内容与基线一致', m2.evHidden === false && m2.expanded === 'true' && m2.evCount === 80 && sameTexts
    && rowsSane && listSane && chromeSane,
    `展开后 hidden=${m2.evHidden} aria-expanded=${m2.expanded} 行数=${m2.evCount} 面板高=${m2.evPanelH}px`
    + (HAS_BASELINE ? `（基线 ${basePanelH}px，度量已合法变更不作等值对照）逐行文本一致(归一化行首时间后)=${sameTexts}` : '（基线不在身边，跳过逐行对照）')
    + `${firstDiff} 行高=${rowHs.length ? Math.min(...rowHs) + '-' + Math.max(...rowHs) : '无'}px 列表高=${m2.evListH}px 行高和=${rowSum}px 面板附加=${chromeH}px`);
  await p2.shot(path.join(os.tmpdir(), 'shot-1600x900-expanded.png'));
  p2.close();

  // 5. 窄屏 390：无横向溢出
  const p3 = await openPage(`${base}/console-755.html`, 390, 844);
  const m3 = await p3.evaluate(PROBE);
  check('5 窄屏 390 无横向溢出', m3.docScrollWidth <= m3.docClientWidth && m3.contentScrollWidth <= m3.contentClientWidth,
    `document scrollWidth=${m3.docScrollWidth}/${m3.docClientWidth}，.content ${m3.contentScrollWidth}/${m3.contentClientWidth}`);
  await p3.shot(path.join(os.tmpdir(), 'shot-390.png'));
  p3.close();

  // 6. 宽屏 2560：无横向溢出
  const p4 = await openPage(`${base}/console-755.html`, 2560, 1440);
  const m4 = await p4.evaluate(PROBE);
  check('6 宽屏 2560 无横向溢出', m4.docScrollWidth <= m4.docClientWidth && m4.contentScrollWidth <= m4.contentClientWidth,
    `document scrollWidth=${m4.docScrollWidth}/${m4.docClientWidth}，.content ${m4.contentScrollWidth}/${m4.contentClientWidth}`);
  await p4.shot(path.join(os.tmpdir(), 'shot-2560.png'));
  p4.close();

  // 7. 折叠控件与现有卡片风格一致：开关在标题内、复用现有变量（无内联新色）、计数与 chevron 齐全
  const p5 = await openPage(`${base}/console-755.html`, 1600, 900);
  const m5 = await p5.evaluate(`(() => {
    const t = document.querySelector('#ov-events-toggle');
    const cs = getComputedStyle(t);
    const chev = getComputedStyle(t.querySelector('.fold-toggle__chev'));
    return { inTitle: !!t.closest('h2.panel-title'), font: cs.fontFamily + '/' + cs.fontSize,
      color: cs.color, chevColor: chev.color, hasCount: !!document.querySelector('#ov-events-count'),
      hasChev: !!t.querySelector('.fold-toggle__chev'), controls: t.getAttribute('aria-controls') };
  })()`);
  const css = fs.readFileSync(HTML, 'utf8');
  const foldCss = (css.match(/\/\* #755[\s\S]*?\.fold-toggle__count\{[^}]*\}/) || [''])[0];
  // 先去掉注释（含 #755 任务号本身）与 var(--*) 变量引用，再查是否还有硬编码色值
  const foldCssBare = foldCss.replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\(--[^)]+\)/g, '');
  const noNewColor = !/#[0-9a-fA-F]{3,8}|rgba?\([^)]*\)/.test(foldCssBare);
  check('7 折叠控件风格一致', m5.inTitle && m5.hasCount && m5.hasChev && m5.controls === 'ov-events' && noNewColor,
    `开关位于 h2.panel-title 内，字体 ${m5.font}，颜色继承卡片（${m5.color}），chevron 辅助色 ${m5.chevColor}，CSS 只用 var(--*) 变量、无新增色值`);
  p5.close();
} finally {
  server.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
if (failed.length) { console.log('失败：' + failed.map(f => f.name).join('；')); process.exit(1); }
