// 任务 #435：用量突增告警卡片重复行。
// 基线 console-v45.html -> 改后 console-v46.html。
// 缺陷：告警 detail 本身就是「本周用量上涨 N 个百分点」，spikePoints 又从
// detail 解析出同一 N 生成派生行，卡片内该句出现两次（派生行 + detail 行）。
// 修复：usageSpikeHtml 内去重——detail 与派生句完全相同时略去 detail 行；
// detail 除该句外还有补充信息时略去派生行、保留 detail 行；该句只出现一次。
// 用法：node tests/test_435.mjs（在 work-435/ 下运行）。
// 抽取改后 usageSpikeHtml/spikePoints/esc 实跑，不依赖浏览器与服务端。
// 复现夹具见 tests/fixture_435_alerts.json（与 stub_server.py 的桩数据一致）。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = readFileSync(join(root, 'console-v45.html'), 'utf8');
const fixed = readFileSync(join(root, 'console-v46.html'), 'utf8');
const fixture = JSON.parse(readFileSync(join(root, 'tests', 'fixture_435_alerts.json'), 'utf8'));

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}
const count = (s, sub) => s.split(sub).length - 1;
const PHRASE = '本周用量上涨 12 个百分点';

// 抽取渲染函数：esc + spikePoints + usageSpikeHtml（改后/改前各一份）。
function makeRenderer(html) {
  const start = html.indexOf('function spikePoints(a){');
  const end = html.indexOf('async function loadUsageSpike(){');
  if (start < 0 || end < 0) throw new Error('usageSpikeHtml 源码未找到');
  const code = html.slice(start, end);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fn = new Function('esc', code + '\nreturn usageSpikeHtml;');
  return fn(esc);
}
const renderFixed = makeRenderer(fixed);
const renderBase = makeRenderer(base);
const spikeAlert = fixture.alerts.find(a => a.kind === '用量突增');

// 1. 复现夹具：detail 与派生句完全相同，改后卡片内该句只出现一次。
{
  const html = renderFixed([spikeAlert]);
  check('1 复现夹具：detail 与派生句相同时该句只出现一次', count(html, PHRASE) === 1, html);
}

// 2. 复现夹具：保留的是派生行（深色行），detail 重复行被略去。
{
  const html = renderFixed([spikeAlert]);
  check('2 复现夹具：保留派生行、略去重复 detail 行',
    html.includes(`<span>${PHRASE}</span>`) && !html.includes(`text-dim">${PHRASE}</span>`), html);
}

// 3. detail 含该句 + 补充信息：略去派生行、保留 detail 行，该句仍只出现一次。
{
  const html = renderFixed([{ level: 'warning', kind: '用量突增', agent: 'worker-02',
    points: 12, detail: '本周用量上涨 12 个百分点（49% → 61%）' }]);
  check('3 detail 含该句+补充信息：该句一次、补充信息保留',
    count(html, PHRASE) === 1 && html.includes('49% → 61%') && !html.includes(`<span>${PHRASE}</span>`), html);
}

// 4. detail 与派生句不同（v45 服务端格式）：两行都在，不误删。
{
  const html = renderFixed([{ level: 'warning', kind: '用量突增', agent: 'worker-02',
    spikeFrom: 49, spikeTo: 61, title: '成员 worker-02 本周用量突增 12 个百分点（49% → 61%）',
    detail: '上一记录点 49%（2026-12-01 04:56），最新 61%（2026-12-02 08:27）' }]);
  check('4 detail 不同时两行都在（派生行 + 上一记录点 detail）',
    count(html, PHRASE) === 1 && html.includes('上一记录点 49%') && html.includes('最新 61%'), html);
}

// 5. 无 detail，只有 points 字段：派生行出现一次。
{
  const html = renderFixed([{ level: 'warning', kind: '用量突增', agent: 'worker-01', points: 15 }]);
  check('5 无 detail 时派生行出现一次', count(html, '本周用量上涨 15 个百分点') === 1, html);
}

// 6. 无点数（detail/title 均不含「个百分点」）：无派生行，detail 原样保留。
{
  const html = renderFixed([{ level: 'warning', kind: '用量突增', agent: 'worker-01',
    detail: '用量波动，需关注' }]);
  check('6 无点数时无派生行、detail 原样保留',
    !html.includes('本周用量上涨') && html.includes('用量波动，需关注'), html);
}

// 7. 点数不一致不误删：points=12 但 detail 说 10 点，两行都在。
{
  const html = renderFixed([{ level: 'warning', kind: '用量突增', agent: 'worker-02',
    points: 12, detail: '本周用量上涨 10 个百分点' }]);
  check('7 点数不一致时不去重（12 点行与 10 点行都在）',
    html.includes('本周用量上涨 12 个百分点') && html.includes('本周用量上涨 10 个百分点'), html);
}

// 8. 无突增告警：空态文案不变。
{
  const html = renderFixed([]);
  check('8 无突增告警时显示「本周用量无突增」', html === '<span class="text-dim">本周用量无突增</span>', html);
}

// 9. 多条突增告警：每条卡片内该句各一次，互不干扰。
{
  const html = renderFixed([spikeAlert,
    { level: 'warning', kind: '用量突增', agent: 'worker-01', points: 11, detail: '上一记录点 20%，最新 31%' }]);
  check('9 两条突增告警：各卡该句一次、共两次',
    count(html, PHRASE) === 1 && count(html, '本周用量上涨 11 个百分点') === 1
    && count(html, 'notice notice--warning') === 2, html);
}

// 10. 基线对照：同一夹具在改前渲染下该句出现两次（测试能抓到缺陷）。
{
  const html = renderBase([spikeAlert]);
  check('10 基线对照：改前同一夹具该句出现两次', count(html, PHRASE) === 2, html);
}

// 11. 改动范围：除 usageSpikeHtml 外无其他改动。
{
  const strip = s => s.replace(/\/\* #435[\s\S]*?照旧。 \*\//, '');
  const norm = s => {
    const a = s.indexOf('function spikePoints(a){');
    const b = s.indexOf('async function loadUsageSpike(){');
    return s.slice(0, a) + s.slice(b);
  };
  check('11 改动只限 usageSpikeHtml（含 #435 注释）', norm(base) === norm(strip(fixed)));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
