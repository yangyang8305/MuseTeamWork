// Task #1061: member avatar size tiers + unified default avatar.
// Default path console/console.html; CONSOLE_HTML can point at baseline
// v155, which must FAIL the new-behaviour cases (no onerror fallback,
// md/lg same font-size, no --avatar-size tiers, no default class).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = process.env.CONSOLE_HTML || path.join(here, '..', 'console', 'console.html');
const html = fs.readFileSync(htmlPath, 'utf8');
function cssRule(sel){ const m = html.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\{([^}]*)\\}')); assert.ok(m, sel+' present'); return m[1]; }
function loadAvatar(){
  const start = html.indexOf('const avatarCache');
  const end = html.indexOf('let avatarUploading');
  assert.ok(start>=0 && end>start);
  const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const factory = new Function('esc','document', html.slice(start,end)+
    '\nreturn {avatarHtml, avatarInitial, avatarImgError: typeof avatarImgError!=="undefined"?avatarImgError:null, avatarCache};');
  return factory(esc, {createElement:()=>({})});
}
test('three size tiers unified via --avatar-size, square, no arbitrary px at call sites',()=>{
  assert.match(cssRule('.avatar'),/width:var\(--avatar-size\)/);
  assert.match(cssRule('.avatar'),/height:var\(--avatar-size\)/);
  assert.match(cssRule('.avatar'),/aspect-ratio:1/);
  assert.match(cssRule('.avatar--sm'),/--avatar-size:22px/);
  assert.match(cssRule('.avatar--md'),/--avatar-size:40px/);
  assert.match(cssRule('.avatar--lg'),/--avatar-size:56px/);
  assert.ok(!/avatarHtml\([^)]*\)\s*[^<]{0,40}style="[^"]*(width|height):\d+px/.test(html));
});
test('font size scales with tier (lg larger than md larger than sm)',()=>{
  const fsOf = sel => parseInt(cssRule(sel).match(/font-size:(\d+)px/)[1],10);
  assert.ok(fsOf('.avatar--lg') > fsOf('.avatar--md'));
  assert.ok(fsOf('.avatar--md') > fsOf('.avatar--sm'));
});
test('default avatar is unified initial colour block, muted theme colours',()=>{
  const {avatarHtml} = loadAvatar();
  const out = avatarHtml('worker-01', null, 'md');
  assert.match(out,/avatar avatar--md avatar--default/);
  assert.match(out,/>W</);
  assert.match(cssRule('.avatar--default'),/background:var\(--accent-soft/);
  assert.match(cssRule('.avatar--default'),/color:var\(--accent\)/);
  assert.match(avatarHtml('总管',null,'lg'),/>总</);
  assert.match(avatarHtml('',null,'sm'),/>\?</);
});
test('image avatar carries onerror fallback to default, same tier',()=>{
  const {avatarHtml} = loadAvatar();
  const out = avatarHtml('chovy','https://example.invalid/a.png','lg');
  assert.match(out,/<img class="avatar avatar--lg"/);
  assert.match(out,/onerror="avatarImgError\(this\)"/);
  assert.match(out,/data-initial="C"/);
  assert.match(html,/function avatarImgError\(el\)/);
  assert.match(html,/avatar--default/);
  assert.match(html,/el\.replaceWith\(span\)/);
});
test('unknown/absent size falls back to sm tier; all call sites name a tier',()=>{
  const {avatarHtml} = loadAvatar();
  assert.match(avatarHtml('a',null),/avatar--sm/);
  assert.match(avatarHtml('a',null,'huge'),/avatar--sm/);
  const calls = [...html.matchAll(/avatarHtml\(([^)]*)\)/g)].map(m=>m[1])
    .filter(a=>!a.startsWith('name, url'));
  for (const c of calls) assert.match(c,/,\s*'(sm|md|lg)'\s*$/, 'explicit tier: '+c);
  assert.ok(calls.length>=6);
});
test('390px: avatar never shrinks/overflows its row (flex none, fixed tier)',()=>{
  assert.match(cssRule('.avatar'),/flex:0 0 auto/);
  assert.match(cssRule('.avatar'),/overflow:hidden/);
  assert.match(cssRule('.member-card__head'),/flex-wrap:wrap/);
});
test('initial handles CJK and trims whitespace',()=>{
  const {avatarInitial} = loadAvatar();
  assert.equal(avatarInitial('  worker-02 '),'W');
  assert.equal(avatarInitial('主人'),'主');
  assert.equal(avatarInitial(null),'?');
});
