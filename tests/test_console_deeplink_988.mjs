// #988 控制台深链直达测试。缺省 ../console/console.html（现行版，仓库根 console.html 是旧夹具），
// 同级 ../console.html 回落（交付目录布局）；可传参指定基线（预期多项失败）。
// 跑法: node tests/test_console_deeplink_988.mjs [path-to-console.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const current = path.join(here, '..', 'console', 'console.html');
const target = process.argv[2] || (fs.existsSync(current) ? current : path.join(here, '..', 'console.html'));
const html = fs.readFileSync(target, 'utf8');
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

const mBlock = html.match(/\/\* deeplink-988:start \*\/([\s\S]*?)\/\* deeplink-988:end \*\//);
check('深链逻辑块存在', !!mBlock);
const api = mBlock
  ? new Function(mBlock[1] +
      '; return { parseDeepLink, deepLinkHashForTab, deepLinkHashForTask, deepLinkFallback, taskDeepLinkUrl, syncDeepLinkHash };')()
  : null;

// 页签集合从被测文件自身的 data-pane 出题，不照实现抄名单
const tabs = [...new Set([...html.matchAll(/class="page[^"]*" data-pane="([^"]+)"/g)].map(m => m[1]))];
check('被测文件含多个页签', tabs.length >= 10, tabs.join(','));

check('全部现有页签可深链直达',
  !!api && tabs.every(t => {
    const r = api.parseDeepLink('#' + t, tabs);
    return r.kind === 'tab' && r.tab === t;
  }), tabs.join(','));
check('任务深链解析到看板+任务号',
  !!api && JSON.stringify(api.parseDeepLink('#board/task/988', tabs)) ===
    JSON.stringify({ kind: 'task', tab: 'board', taskId: 988 }));
check('无 hash 与空 hash 为 none（基线行为）',
  !!api && api.parseDeepLink('', tabs).kind === 'none' &&
  api.parseDeepLink('#', tabs).kind === 'none' &&
  api.parseDeepLink(null, tabs).kind === 'none');

const url = api ? api.taskDeepLinkUrl(
  { origin: 'http://console.example:8380', pathname: '/console.html', search: '?token=SECRET&x=1' }, 988) : '';
check('复制链接只含 origin+path+hash，不含令牌参数',
  url === 'http://console.example:8380/console.html#board/task/988' &&
  !url.includes('SECRET') && !url.includes('?'), url);

const badTask = api ? api.parseDeepLink('#board/task/abc', tabs) : null;
const badFb = api && badTask ? api.deepLinkFallback(badTask) : null;
check('无效任务号回退看板并提示不存在/无法识别',
  !!badTask && badTask.kind === 'invalid' && !!badFb && badFb.tab === 'board' &&
  badFb.message.includes('不存在/无法识别'), JSON.stringify(badFb));
check('零/负数/小数任务号均无效',
  !!api && ['#board/task/0', '#board/task/-1', '#board/task/1.5', '#board/task/']
    .every(h => api.parseDeepLink(h, tabs).kind === 'invalid'));

const unknown = api ? api.parseDeepLink('#no-such-tab', tabs) : null;
const unknownFb = api && unknown ? api.deepLinkFallback(unknown) : null;
check('未知页签回退总览并提示',
  !!unknown && unknown.kind === 'invalid' && !!unknownFb && unknownFb.tab === 'overview' &&
  unknownFb.message.includes('不存在/无法识别'), JSON.stringify(unknownFb));
check('格式损坏的 hash 判无效不抛异常',
  !!api && ['#/board', '#board/xyz', '#board/task/1/extra', 'board', '#/']
    .every(h => api.parseDeepLink(h, tabs).kind === 'invalid'));

check('hash 构造与解析往返一致',
  !!api && api.deepLinkHashForTab('board') === '#board' &&
  api.parseDeepLink(api.deepLinkHashForTask(42), tabs).taskId === 42);

// hash 同步：只走 replaceState（不整页刷新），同值不重复写
const calls = [];
const fakeHist = { replaceState: (...a) => calls.push(a) };
const loc = { pathname: '/console.html', search: '', hash: '#overview' };
const changed = api ? api.syncDeepLinkHash('#board/task/988', fakeHist, loc) : false;
const sameLoc = { pathname: '/console.html', search: '', hash: '#board' };
const unchanged = api ? api.syncDeepLinkHash('#board', fakeHist, sameLoc) : true;
check('hash 同步用 replaceState 且同值不重复写',
  changed === true && unchanged === false && calls.length === 1 &&
  calls[0][2] === '/console.html#board/task/988', JSON.stringify(calls));

check('任务详情有复制链接按钮与手动复制兜底文本框',
  html.includes('id="task-copy-link">复制链接</button>') &&
  html.includes('id="task-copy-link-text"') &&
  html.includes('已选中链接文本，请手动复制') &&
  html.includes('链接已复制'));
check('打开带 hash 链接与 hash 变化都会应用深链',
  html.includes("window.addEventListener('hashchange', applyDeepLink)") &&
  /applyDeepLink\(\);\nrefresh\(\);/.test(html));
check('任务不存在（404）回看板并可见提示',
  html.includes("e.status === 404") &&
  html.includes('不存在/无法识别，已回任务看板'));
check('无效深链有可见提示元素',
  html.includes('id="deeplink-notice"') && html.includes('showDeepLinkNotice'));

console.log(`pass ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
