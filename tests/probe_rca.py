#!/usr/bin/env python3
"""#410 探针补测：用量页告警重复的根因确认。

对照实验：不用 switchTab/点导航，改用直接改 .page 的 is-active 类
切到用量页（截图脚本常见的切页方式），再跨过一次 10 秒主刷新，
看顶部横幅是否仍显示用量突增告警。
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)
import console_height_check as chc  # noqa: E402


def start_stub(html, port):
    return subprocess.Popen(
        ["node", os.path.join(HERE, "stub_server.mjs"),
         "--html", html, "--port", str(port)],
        cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def wait_http(port, timeout=15):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=3)
            return True
        except Exception:
            time.sleep(0.3)
    return False


def wait_for(cdp, expr, timeout=10):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if cdp.eval_js(expr):
                return True
        except chc.CannotRun:
            pass
        time.sleep(0.3)
    return False


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--html", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--port", type=int, default=18743)
    a = ap.parse_args()
    html = os.path.abspath(a.html)
    port = a.port
    out_json = a.out
    stub = start_stub(html, port)
    try:
        if not wait_http(port):
            print("FAIL 桩服务未起来")
            return 2
        url = f"http://127.0.0.1:{port}/"
        for chrome_path in chc.discover_browsers():
            if not (os.path.isfile(chrome_path) and os.access(chrome_path, os.X_OK)):
                continue
            dport = chc.free_port()
            profile = tempfile.mkdtemp(prefix="chrome-410-rca-")
            proc = None
            try:
                proc = chc.launch_chrome(chrome_path, dport, profile, None)
                ws_url = chc.wait_for_devtools(dport)
                if not ws_url:
                    continue
                cdp = chc.CDP(ws_url)
                try:
                    cdp.call("Page.enable")
                    cdp.call("Emulation.setDeviceMetricsOverride",
                             {"width": 1600, "height": 900,
                              "deviceScaleFactor": 1, "mobile": False})
                    cdp.call("Page.navigate", {"url": url})
                    if not wait_for(cdp, "document.readyState === 'complete'", 15):
                        continue
                    time.sleep(2.0)
                    # 等告警加载完：总览页横幅应有 2 条
                    wait_for(cdp, "document.querySelectorAll('#alertbar .notice').length === 2", 10)
                    before = cdp.eval_js("""(function(){
                      const bar = document.getElementById('alertbar');
                      return {activeTab: activeTab, barNotices: bar.querySelectorAll('.notice').length};
                    })()""")
                    print("总览页横幅:", json.dumps(before, ensure_ascii=False))
                    # 直接改类切页，不经过 switchTab
                    cdp.eval_js("""(function(){
                      document.querySelectorAll('.page').forEach(p => p.classList.remove('is-active'));
                      document.querySelector('[data-pane="usage"]').classList.add('is-active');
                      document.querySelectorAll('.nav-item').forEach(t => t.classList.toggle('is-active', t.dataset.tab === 'usage'));
                    })()""")
                    time.sleep(1.5)
                    m1 = cdp.eval_js("""(function(){
                      const bar = document.getElementById('alertbar');
                      const spike = document.getElementById('usage-spike');
                      return {activeTab: activeTab,
                        visiblePane: document.querySelector('.page.is-active').dataset.pane,
                        barNotices: bar.querySelectorAll('.notice').length,
                        barSpikeTitles: (bar.textContent.match(/用量突增/g) || []).length,
                        spikeNotices: spike ? spike.querySelectorAll('.notice').length : -1};
                    })()""")
                    print("直接改类切页后 1.5s:", json.dumps(m1, ensure_ascii=False))
                    # 跨过一次 10 秒主刷新
                    time.sleep(11.0)
                    m2 = cdp.eval_js("""(function(){
                      const bar = document.getElementById('alertbar');
                      const spike = document.getElementById('usage-spike');
                      return {activeTab: activeTab,
                        visiblePane: document.querySelector('.page.is-active').dataset.pane,
                        barNotices: bar.querySelectorAll('.notice').length,
                        barSpikeTitles: (bar.textContent.match(/用量突增/g) || []).length,
                        spikeNotices: spike ? spike.querySelectorAll('.notice').length : -1};
                    })()""")
                    print("直接改类切页 + 跨主刷新:", json.dumps(m2, ensure_ascii=False))
                    with open(os.path.join(HERE, out_json), "w", encoding="utf-8") as f:
                        json.dump({"before": before, "after_class_toggle": m1,
                                   "after_refresh": m2}, f, ensure_ascii=False, indent=2)
                    return 0
                finally:
                    cdp.close()
            except chc.CannotRun as e:
                print("浏览器失败：", e)
                continue
            finally:
                if proc is not None:
                    try:
                        proc.kill()
                    except Exception:
                        pass
                    try:
                        proc.wait(timeout=5)
                    except Exception:
                        pass
        print("FAIL 无可用浏览器")
        return 2
    finally:
        try:
            stub.terminate()
            stub.wait(timeout=5)
        except Exception:
            try:
                stub.kill()
            except Exception:
                pass


if __name__ == "__main__":
    sys.exit(main())
