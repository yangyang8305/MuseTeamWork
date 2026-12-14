// #1184 排查二高严重度4件修复测试（含负面用例）
// 运行：CONSOLE_HTML=../console-v186.html SERVER_MJS=../server-v123.mjs node tests/test_high4_1184.mjs
// 基线对照：CONSOLE_HTML=../baseline.html SERVER_MJS=../server-baseline.mjs（应多项失败）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.CONSOLE_HTML || path.join(DIR, '..', 'console-v186.html');
const SRV_PATH = process.env.SERVER_MJS || path.join(DIR, '..', 'server-v123.mjs');
const html = fs.readFileSync(HTML_PATH, 'utf8');
const srv = fs.readFileSync(SRV_PATH, 'utf8');
let pass = 0, fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra); }
}

// 1) 对话页 undefined：else 分支不得再 const msgs 遮蔽外层
check('inbox: no inner const msgs shadowing',
  !html.includes('const msgs = groups.map') && html.includes('msgs = groups.map((g, i) => {'));
check('inbox: outer let msgs + channel branch assigns it',
  html.includes('let msgs;') && html.includes("msgs = '<div class=\"group-msgs\">'"));

// 2) 审计分页默认 50 + 表宽适配
check('audit: page size 50', html.includes('const AUDIT_PAGE_SIZE = 50'));
check('audit: renders page slice only',
  html.includes('shownAudit.slice(auditPage * AUDIT_PAGE_SIZE, (auditPage + 1) * AUDIT_PAGE_SIZE)')
  && html.includes('pageAudit.map(') && !html.includes('shownAudit.map(e =>'));
check('audit: pager prev/next + page label',
  html.includes('data-audit-page="prev"') && html.includes('data-audit-page="next"')
  && html.includes('每页 ${AUDIT_PAGE_SIZE} 条'));
check('audit: page clamp (negative/overflow guard)',
  html.includes('if (auditPage >= auditPages) auditPage = auditPages - 1;')
  && html.includes('if (auditPage < 0) auditPage = 0;'));
check('audit: fetch limit=200 for client paging', html.includes("apiFetch('/api/audit?limit=200')"));
check('audit: filter change resets page',
  (html.match(/auditPage = 0; renderAuditLog\(\)/g) || []).length >= 2);
check('audit: desktop table width 100% fixed layout',
  html.includes('#audit-list table.data-table{width:100%;min-width:0;max-width:100%;table-layout:fixed}'));
check('audit: 390 scroll rule preserved (negative: not removed)',
  html.includes('#audit-list table.data-table{width:max-content;min-width:860px'));
const cssBlock = (html.match(/\/\* #1184[\s\S]*?\.ws-usage-fold\{[^}]*\}/) || [''])[0];
check('audit/usage CSS: no new hex colors', cssBlock.length > 0 && !/(?:color|background|border[^:]*):[^;}]*#[0-9a-fA-F]{3,8}\b/.test(cssBlock));

// 3) 用量页折叠默认前 20
check('usage: fold constant 20', html.includes('const WS_USAGE_FOLD = 20'));
check('usage: renders slice(0,20) by default',
  html.includes('allDirs.slice(0, WS_USAGE_FOLD)') && html.includes('shownDirs.map(')
  && !html.includes('(d.dirs || []).map('));
check('usage: expand/collapse toggle with counts',
  html.includes('id="ws-usage-toggle"') && html.includes('展开全部')
  && html.includes('已显示 ${shownDirs.length} / 共 ${allDirs.length} 个'));

// 4) 产出库过滤点文件/.trash（console 纯函数实测，含负面）
const fnSrc = (html.match(/function isHiddenOutputPath\(p\)\{[\s\S]*?\n\}/) || [''])[0];
let isHidden = null;
try { isHidden = eval('(' + fnSrc.replace('function isHiddenOutputPath', 'function') + ')'); } catch {}
check('outputs console: isHiddenOutputPath exists', typeof isHidden === 'function');
if (isHidden) {
  check('outputs console: .trash excluded', isHidden('.trash/perf-probe-840/probe-1.txt') === true);
  check('outputs console: .scan-secret-hits.json excluded', isHidden('.scan-secret-hits.json') === true);
  check('outputs console: nested .versions excluded', isHidden('task-1173/.versions/x.json.20261214') === true);
  check('outputs console: normal dotted name kept (negative)', isHidden('a.b/report.v2.md') === false);
  check('outputs console: normal path kept (negative)', isHidden('task-1184/report.md') === false);
  check('outputs console: empty/null excluded (negative)', isHidden('') === true && isHidden(null) === true);
}
check('outputs console: loadOutputs filters list',
  html.includes('filter(f => f && !isHiddenOutputPath(f.path))'));

// server 侧
check('server: listAudit default 50 + cap 500',
  srv.includes('Math.min(Math.floor(limit), 500) : 50'));
check('server: listOutputs filters hidden before kind',
  srv.includes('(wsWalk("") || []).filter((f) => f && !isHiddenOutputPath(f.path))'));
let srvMod = null, srvErr = '';
try { srvMod = await import(pathToFileURL(path.resolve(SRV_PATH)).href); }
catch (e) { srvErr = String(e && e.message || e).slice(0, 160); }
check('server: exports isHiddenOutputPath/listOutputs/listAudit',
  !!(srvMod && typeof srvMod.isHiddenOutputPath === 'function'
     && typeof srvMod.listOutputs === 'function' && typeof srvMod.listAudit === 'function'), srvErr);
if (srvMod && srvMod.isHiddenOutputPath) {
  const h = srvMod.isHiddenOutputPath;
  check('server: .trash/.scan excluded', h('.trash/a.txt') === true && h('.scan-secret-hits.json') === true);
  check('server: nested dotdir excluded', h('x/.hidden/y.png') === true);
  check('server: normal kept (negative)', h('demo/grassland.jpg') === false && h('a.b/c.txt') === false);
  check('server: empty kept-out (negative)', h('') === true && h(undefined) === true);
  // listAudit 非法 limit 回落 50：结果条数不得超过 50（本机无审计文件时为 0，亦成立）
  const def = srvMod.listAudit(Number('abc'));
  const neg = srvMod.listAudit(-5);
  check('server: listAudit invalid/negative limit falls back <=50 (negative)',
    Array.isArray(def) && def.length <= 50 && Array.isArray(neg) && neg.length <= 50);
}

console.log(`\n${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
