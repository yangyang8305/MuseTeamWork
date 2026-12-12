// Task #1053 (list item 0549): folder icons in the accent outline style.
// Spec: no yellow filled folder anywhere; the shared folder icon is an
// inline SVG outline (no fill, stroke=currentColor) coloured by the
// accent token, sized to align with file rows, used consistently by the
// workspace list, the file-manager tree (root included) and the
// file-manager list; narrow screens truncate names instead of squeezing
// the icon. Run: node --test tests/test_console_folder_icon_0549.mjs
// CONSOLE_HTML env can point at the v153 baseline, which must FAIL the
// new-behaviour cases (it has a neutral-grey filled icon, a glyph root
// row, and untruncated workspace directory names).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const _cands = [path.join(here, '..', 'console', 'console.html'), path.join(here, '..', 'console.html')];
const htmlPath = process.env.CONSOLE_HTML || _cands.find((p) => fs.existsSync(p)) || _cands[0];
const html = fs.readFileSync(htmlPath, 'utf8');

function folderIconDef() {
  const m = html.match(/const FOLDER_ICON = '([^']*)';/);
  assert.ok(m, 'FOLDER_ICON definition present');
  return m[1];
}
function cssRule(selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = html.match(new RegExp(esc + '\\{([^}]*)\\}'));
  assert.ok(m, `CSS rule ${selector} present`);
  return m[1];
}

test('no yellow folder emoji or yellow fill remains', () => {
  assert.ok(!html.includes('\u{1F4C1}') && !html.includes('\u{1F4C2}'),
    'no folder emoji');
  const icon = folderIconDef();
  assert.ok(!/#f[0-9a-f]{2}[0-9a-f]{3}\b|#e[89a-f][0-9a-f]{4}\b|yellow|gold/i.test(icon),
    'folder icon carries no yellow/gold colour value');
  assert.ok(!/yellow|gold/i.test(cssRule('.file-icon')),
    '.file-icon carries no yellow/gold colour value');
});

test('folder icon is an outline SVG: no fill, currentColor stroke', () => {
  const icon = folderIconDef();
  assert.match(icon, /<svg[^>]*fill="none"/, 'svg fill is none (outline, not filled)');
  assert.match(icon, /<svg[^>]*stroke="currentColor"/, 'stroke follows currentColor');
  assert.match(icon, /stroke-width="1\.\d+"/, 'explicit stroke width');
  assert.ok(!/fill="currentColor"/.test(icon), 'not a solid currentColor fill');
});

test('icon colour is the accent token (ink blue), not neutral grey', () => {
  assert.match(html, /--accent:#3f6188;/, 'accent token is the ink blue');
  assert.match(cssRule('.file-icon'), /color:var\(--accent\)/,
    '.file-icon colour is var(--accent)');
});

test('icon size aligns with file rows and never shrinks', () => {
  assert.match(cssRule('.file-icon svg'), /width:16px;height:16px/,
    'svg is 16x16, aligned with the file-row icon height');
  assert.match(cssRule('.file-icon'), /flex:none/,
    'icon does not shrink and squeeze the name');
  assert.match(cssRule('.file-icon'), /vertical-align:-3px/,
    'baseline alignment with the row text');
});

test('one shared icon covers workspace, file-manager tree and list', () => {
  const uses = html.split('FOLDER_ICON').length - 1;
  assert.ok(uses >= 4, `definition + >=3 render sites (found ${uses} mentions)`);
  assert.match(html, /data-dir="\$\{esc\(rel\)\}"><span class="file-name"[^>]*>\$\{FOLDER_ICON\}/,
    'workspace directory row uses the icon');
  assert.match(html, /data-fm-open-dir="\$\{esc\(rel\)\}"[^>]*>\$\{FOLDER_ICON\}/,
    'file-manager list directory row uses the icon');
  assert.ok(!/r\.dir === '' \? '▤' : FOLDER_ICON/.test(html),
    'file-manager tree root row uses the same icon, not a glyph');
  assert.match(html, /data-fm-dir="\$\{esc\(r\.dir\)\}"[^>]*>\$\{FOLDER_ICON\}/,
    'file-manager tree rows use the icon');
});

test('390 narrow screen: names truncate, icon and rows do not overflow', () => {
  assert.match(cssRule('.file-row .file-name'),
    /overflow:hidden;text-overflow:ellipsis;white-space:nowrap/,
    'workspace names single-line ellipsis');
  assert.match(html, /@media \(max-width:720px\)\{[\s\S]*?\.file-row\{flex-wrap:wrap/,
    'narrow file rows wrap instead of overflowing');
  assert.match(cssRule('.fm-tree-row'),
    /white-space:nowrap;overflow:hidden;text-overflow:ellipsis/,
    'tree labels ellipsis on narrow screens');
  assert.match(cssRule('.fm-name__text'),
    /overflow:hidden;text-overflow:ellipsis;white-space:nowrap/,
    'file-manager names ellipsis');
});

test('hover/selected states stay restrained (row background only)', () => {
  assert.match(cssRule('.fm-tree-row:hover'), /background:/,
    'tree hover is a background change');
  assert.match(cssRule('.fm-tree-row.is-active'), /color:var\(--accent\)/,
    'active tree row uses the accent');
  assert.ok(!/\.file-icon:hover|\.is-active \.file-icon|\.file-row:hover \.file-icon/.test(html),
    'icon itself does not recolour on hover/selection');
});

test('icon is decorative for assistive tech', () => {
  assert.match(folderIconDef(), /aria-hidden="true"/,
    'folder icon hidden from assistive tech (name text carries meaning)');
});
