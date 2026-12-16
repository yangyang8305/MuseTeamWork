# test_fragments_batch1913.py - fragments C group py section (task #1913).
# Sole py fragment: tests/test_console_height_check.py (8673B decoded).
# Body is task-1909/fixed/test_console_height_check.py 10632B verbatim
# (sha256 23f32d46516da35bd86775c3cd34e1c35865823957e8ed2e9c1ef65b4c8db2c9),
# anti-double-count with #1909 candidate: merge one lineage only.
#!/usr/bin/env python3
"""任务 #325 检查器的测试（Python unittest，只用标准库）。

本地 127.0.0.1 http 服务提供桩页面，subprocess 调 console_height_check.py。
桩页结构与真实控制台一致：[data-tab] 按钮切换各标签区、[data-member]、
#proj-sel、details.decided；导航 fixed 不占文档高度，使 scrollHeight
精确等于内容高度（低于视口时取视口高 900）。

运行：python3 -m unittest discover -s tests -v

#1909 判定：原件写死被测 checker 在仓库根 console_height_check.py，现行
共享/合并布局 checker 在 tests/console_height_check.py（根目录无此件，
实查 not found），布局漂移致 9/9 在子进程开文件步红，与高度规格无关。
候选改按候选表解析（根优先、tests/ 次之），显式 env 指错响亮失败不回落；
9 项活规格断言原文保留。
"""

import http.server
import json
import os
import re
import socketserver
import subprocess
import sys
import threading
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def resolve_checker(env=None):
    """被测 checker 路径（#1909）：显式 CONSOLE_HEIGHT_CHECKER 指错响亮
    失败、不回落；缺省依次找根、tests/、tools/、console/ 下同名件，
    全缺失抛明示错误（夹具缺失不凑绿）。"""
    env = os.environ if env is None else env
    explicit = env.get("CONSOLE_HEIGHT_CHECKER") or ""
    if explicit:
        if not os.path.isfile(explicit):
            raise FileNotFoundError(
                f"CONSOLE_HEIGHT_CHECKER 指错（不回落）：{explicit}")
        return explicit
    candidates = [
        os.path.join(ROOT, "console_height_check.py"),
        os.path.join(HERE, "console_height_check.py"),
        os.path.join(ROOT, "tools", "console_height_check.py"),
        os.path.join(ROOT, "console", "console_height_check.py"),
    ]
    for c in candidates:
        if os.path.isfile(c):
            return c
    raise FileNotFoundError(
        "console_height_check.py 未找到：设 CONSOLE_HEIGHT_CHECKER "
        "或把现行 checker 放到仓库根/tests/tools/console 下")


CHECKER = resolve_checker()
TABS = ["overview", "alerts", "audit", "board", "review",
        "inbox", "project", "outputs", "workspace", "usage"]


def build_stub(heights=None, tabs=None, member_extra=0,
               proj_detail=0, decided_extra=0):
    """heights: {tab: 内容高度}，缺省 200。member_extra 等为展开态附加高度。"""
    heights = dict(heights or {})
    tabs = TABS if tabs is None else tabs
    nav = "".join(
        f'<button data-tab="{t}">{t}</button>' for t in tabs)
    sections = []
    for t in tabs:
        h = heights.get(t, 200)
        inner = f'<div class="box" style="height:{h}px">{t}</div>'
        if t == "overview":
            inner += ('<span data-member style="display:block;height:0;'
                      'overflow:hidden">m</span><div id="member-slot"></div>')
        if t == "review":
            inner += ('<details class="decided"><summary style="height:0;'
                      'overflow:hidden">d</summary>'
                      f'<div style="height:{decided_extra}px">decided</div>'
                      '</details>')
        if t == "project":
            inner += ('<select id="proj-sel" style="height:0">'
                      '<option value="项目A">项目A</option></select>'
                      f'<div id="proj-detail" style="height:{proj_detail}px">'
                      'proj</div>')
        cls = ' class="active"' if t == tabs[0] else ""
        sections.append(f'<section data-section="{t}"{cls}>{inner}</section>')
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
html,body{{margin:0;padding:0}}
nav{{position:fixed;top:0;left:0;right:0;height:30px;background:#ddd}}
section{{display:none}}section.active{{display:block}}
.box{{background:#eee}}
</style></head><body><nav>{nav}</nav>{''.join(sections)}
<script>
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{{
  document.querySelectorAll('section').forEach(s=>s.classList.remove('active'));
  document.querySelector('[data-section="'+b.dataset.tab+'"]').classList.add('active');
}}));
var m=document.querySelector('[data-member]');
if(m)m.addEventListener('click',()=>{{
  if(!document.getElementById('member-detail'))
    document.getElementById('member-slot').insertAdjacentHTML('beforeend',
      '<div id="member-detail" style="height:{member_extra}px">member</div>');
}});
</script></body></html>"""


class StubServer:
    """127.0.0.1 随机端口的桩服务，pages: {path: html}。"""

    def __init__(self, pages):
        self.pages = pages
        handler = self._make_handler()
        self.httpd = socketserver.ThreadingTCPServer(
            ("127.0.0.1", 0), handler)
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever,
                                       daemon=True)

    def _make_handler(self):
        pages = self.pages

        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                body = pages.get(self.path)
                if body is None:
                    self.send_response(404)
                    self.end_headers()
                    return
                data = body.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *a):
                pass

        return H

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *a):
        self.httpd.shutdown()
        self.httpd.server_close()

    def url(self, path="/"):
        return f"http://127.0.0.1:{self.port}{path}"


def run_checker(url, env_extra=None):
    env = dict(os.environ)
    env.pop("CHROME_PATH", None)
    if env_extra:
        env.update(env_extra)
    r = subprocess.run([sys.executable, CHECKER, "--url", url],
                       capture_output=True, text=True, timeout=180, env=env)
    return r.returncode, r.stdout + r.stderr


class TestConsoleHeightCheck(unittest.TestCase):
    def test_short_stub_passes(self):
        """矮页：各标签都短 -> PASS，退出码 0。"""
        with open(os.path.join(HERE, "fixtures", "stub_short.html"),
                  encoding="utf-8") as f:
            html = f.read()
        with StubServer({"/": html}) as srv:
            code, out = run_checker(srv.url())
        self.assertEqual(code, 0, out)
        self.assertIn("PASS", out)
        self.assertIn("viewport: 1600x900", out)

    def test_tall_stub_fails(self):
        """高页：总览 2000px > 1080 -> FAIL，退出码 1，列出 overview。
        （总览区还含成员入口行，实测 2024px；断言只认超限判定本身。）"""
        with open(os.path.join(HERE, "fixtures", "stub_tall.html"),
                  encoding="utf-8") as f:
            html = f.read()
        with StubServer({"/": html}) as srv:
            code, out = run_checker(srv.url())
        self.assertEqual(code, 1, out)
        self.assertIn("FAIL", out)
        self.assertRegex(out, r"overview: \d+ > 1080")
        self.assertGreaterEqual(
            int(re.search(r"overview: (\d+) ", out).group(1)), 2000)

    def test_overview_boundary_1080_passes(self):
        """总览恰好 1080（等于阈值）算通过。"""
        with StubServer({"/": build_stub({"overview": 1080})}) as srv:
            code, out = run_checker(srv.url())
        self.assertEqual(code, 0, out)
        self.assertIn("overview: 1080", out)
        self.assertIn("PASS", out)

    def test_overview_boundary_1081_fails(self):
        """总览 1081（超阈值 1px）算 FAIL。"""
        with StubServer({"/": build_stub({"overview": 1081})}) as srv:
            code, out = run_checker(srv.url())
        self.assertEqual(code, 1, out)
        self.assertIn("overview: 1081 > 1080", out)

    def test_other_tab_boundary_1350_passes(self):
        """其余标签恰好 1350（等于阈值）算通过。"""
        with StubServer({"/": build_stub({"alerts": 1350})}) as srv:
            code, out = run_checker(srv.url())
        self.assertEqual(code, 0, out)
        self.assertIn("alerts: 1350", out)
        self.assertIn("PASS", out)

    def test_other_tab_boundary_1351_fails(self):
        """其余标签 1351（超阈值 1px）算 FAIL。"""
        with StubServer({"/": build_stub({"alerts": 1351})}) as srv:
            code, out = run_checker(srv.url())
        self.assertEqual(code, 1, out)
        self.assertIn("alerts: 1351 > 1350", out)

    def test_no_browser_exits_2_with_clear_error(self):
        """无浏览器：明确报错、退出码 2、不崩溃、不假装通过。"""
        with StubServer({"/": build_stub()}) as srv:
            code, out = run_checker(
                srv.url(),
                {"CONSOLE_HEIGHT_CHECK_BROWSER_CANDIDATES": ""})
        self.assertEqual(code, 2, out)
        self.assertIn("未找到可用的 Chromium 浏览器", out)
        self.assertNotIn("PASS", out)

    def test_missing_tabs_skipped_not_failed(self):
        """缺失的标签跳过并注明，不当成失败。"""
        with StubServer({"/": build_stub(tabs=["overview"])}) as srv:
            code, out = run_checker(srv.url())
        self.assertEqual(code, 0, out)
        self.assertIn("跳过：标签 alerts 不存在", out)
        self.assertIn("PASS", out)

    def test_member_expanded_over_limit_fails(self):
        """成员详情展开后 200+1200=1400 > 1350 -> FAIL，列出 member。"""
        with StubServer({"/": build_stub(member_extra=1200)}) as srv:
            code, out = run_checker(srv.url())
        self.assertEqual(code, 1, out)
        self.assertIn("member: 1400 > 1350", out)


    def test_checker_explicit_wrong_path_fails_loudly(self):
        """#1909 负面边界：显式指错不回落到候选表。"""
        with self.assertRaises(FileNotFoundError):
            resolve_checker(
                {"CONSOLE_HEIGHT_CHECKER": "/nonexistent/checker.py"})

    def test_checker_explicit_right_path_not_overridden(self):
        """#1909 负面边界：显式指对不被候选表覆盖。"""
        self.assertEqual(
            resolve_checker({"CONSOLE_HEIGHT_CHECKER": CHECKER}), CHECKER)


if __name__ == "__main__":
    unittest.main()
