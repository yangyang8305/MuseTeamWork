// tests/test_console_auth_modal_light_822.mjs
// 任务 #822：写接口令牌弹层（.auth-modal）遮罩改浅色。
// 用法：
//   node tests/test_console_auth_modal_light_822.mjs [目标HTML] [基线HTML]
//   默认目标：与 tests 同级的 console-v102.html；默认基线：同级的 console-v99.html。
// 预期：改后 console.html 全过；v99 基线至少 3 项失败（遮罩色值、
// rgba(0,0,0) 残留、浅色亮度三项）。
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const targetPath = resolve(process.argv[2] ?? `${here}/../console-v102.html`);
const baselinePath = resolve(process.argv[3] ?? `${here}/../console-v99.html`);

const html = readFileSync(targetPath, 'utf8');
const baseline = readFileSync(baselinePath, 'utf8');

const results = [];
function test(name, fn) {
  try {
    const ok = fn();
    results.push({ name, ok: !!ok });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  } catch (e) {
    results.push({ name, ok: false });
    console.log(`FAIL  ${name}  (${e.message})`);
  }
}

// 取 .auth-modal 整条规则
const modalRule = (html.match(/\.auth-modal\{[^}]*\}/) ?? [])[0] ?? '';
const modalBoxRule = (html.match(/\.auth-modal__box\{[^}]*\}/) ?? [])[0] ?? '';
const baselineModalRule = (baseline.match(/\.auth-modal\{[^}]*\}/) ?? [])[0] ?? '';
const baselineBoxRule = (baseline.match(/\.auth-modal__box\{[^}]*\}/) ?? [])[0] ?? '';

// 1. 遮罩为浅色雾蓝灰
test('1. 遮罩背景为浅色雾蓝灰 rgba(63,97,136,.18)', () => {
  const m = modalRule.match(/background:rgba\(63,97,136,\.18\)/);
  return !!m;
});

// 2. 全文件无 rgba(0,0,0 残留（基线全文件仅遮罩一处用黑色）
test('2. 全文件无 rgba(0,0,0 / rgba(0, 0, 0 残留', () => {
  return !/rgba\(0,\s*0,\s*0/.test(html);
});

// 3. 遮罩仍全屏覆盖、居中、置顶（只改颜色，不改定位）
test('3. 遮罩仍全屏 fixed + inset:0 + flex 居中 + z-index:200', () => {
  return /position:fixed/.test(modalRule)
    && /inset:0/.test(modalRule)
    && /display:flex/.test(modalRule)
    && /align-items:center/.test(modalRule)
    && /justify-content:center/.test(modalRule)
    && /z-index:200/.test(modalRule);
});

// 4. 弹层 HTML 结构与基线完全一致
test('4. 弹层 HTML 结构与 v99 基线一致', () => {
  const grab = (s) => {
    const m = s.match(/<div id="auth-modal"[\s\S]*?<\/div>\n<\/div>/);
    return m ? m[0] : '';
  };
  const a = grab(html);
  const b = grab(baseline);
  return a.length > 0 && a === b;
});

// 5. 弹层文案与基线完全一致（标题/提示/占位/按钮/说明）
test('5. 弹层文案与 v99 基线一致', () => {
  const texts = ['写接口令牌', '请输入写接口令牌（会话内首次写操作）：',
    '粘贴令牌', '确定', '取消',
    '令牌只保存在当前页面内存中，关闭标签页即清除；不会写入文件或网址。'];
  return texts.every((t) => html.includes(t) && baseline.includes(t));
});

// 6. 弹层本身样式（.auth-modal__box 及子元素）与基线一致
test('6. 弹层本身样式规则与 v99 基线一致', () => {
  const rules = (s) => (s.match(/\.auth-modal__[a-z-]+\{[^}]*\}/g) ?? []).sort().join('\n');
  return modalBoxRule.length > 0 && modalBoxRule === baselineBoxRule
    && rules(html) === rules(baseline);
});

// 7. 390px 宽视口下无横向溢出：弹层盒 width:min(420px,92vw)，
//    390*0.92=358.8px < 390px，且弹层内无固定 px 宽度超过 390 的规则
test('7. 390px 视口下弹层无横向溢出', () => {
  const m = modalBoxRule.match(/width:min\(420px,92vw\)/);
  if (!m) return false;
  const boxWidthAt390 = Math.min(420, 0.92 * 390);
  if (boxWidthAt390 >= 390) return false;
  const modalCss = (html.match(/\.auth-modal[^{]*\{[^}]*\}/g) ?? []).join('\n');
  const fixedWidths = [...modalCss.matchAll(/width:(\d+)px/g)].map((x) => +x[1]);
  return fixedWidths.every((w) => w <= 390);
});

// 8. 遮罩颜色确实是浅色：解析 rgba，亮度高且不透明度低
test('8. 遮罩颜色为浅色（RGB 亮度高、透明度 ≤ 0.25、非黑色系）', () => {
  const m = modalRule.match(/background:rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);
  if (!m) return false;
  const [, r, g, b, a] = m.map(Number);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 80 && a <= 0.25 && !(r < 30 && g < 30 && b < 30);
});

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} passed — ${targetPath}`);
process.exit(passed === results.length ? 0 : 1);
