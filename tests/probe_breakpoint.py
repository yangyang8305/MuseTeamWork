#!/usr/bin/env python3
"""#410 探针补测：工作区「版本」按钮在不同视口宽度下的折行临界点。

只测机制：逐档缩小视口，记录 fleet-browser-template-join-setup.txt.b64
行内各子元素宽度与按钮高度，确认按钮何时折成两行。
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
    ap.add_argument("--port", type=int, default=18745)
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
            profile = tempfile.mkdtemp(prefix="chrome-410-bp-")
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
                    cdp.eval_js("document.querySelector('[data-tab=\"workspace\"]').click()")
                    wait_for(cdp, "document.querySelectorAll('#wslist .file-row').length > 5", 10)
                    time.sleep(1.0)
                    out = []
                    for w in (1600, 1585, 1560, 1520, 1480, 1440, 1360):
                        cdp.call("Emulation.setDeviceMetricsOverride",
                                 {"width": w, "height": 900,
                                  "deviceScaleFactor": 1, "mobile": False})
                        time.sleep(0.6)
                        m = cdp.eval_js("""(function(){
                          const row = document.querySelector('[data-name="fleet-browser-template-join-setup.txt.b64"]');
                          if (!row) return {found:false};
                          const btn = row.querySelector('[data-versions]');
                          const nameSpan = row.querySelector('span');
                          const meta = row.querySelector('.file-size');
                          const r = el => { const b = el.getBoundingClientRect(); return Math.round(b.width) + 'x' + Math.round(b.height); };
                          return {vw: window.innerWidth,
                            rowW: Math.round(row.getBoundingClientRect().width),
                            nameW: r(nameSpan), metaW: meta ? r(meta) : null,
                            btnW: r(btn), btnH: btn.offsetHeight,
                            wraps: btn.offsetHeight > 24,
                            hasVScroll: document.documentElement.scrollHeight > window.innerHeight};
                        })()""")
                        out.append(m)
                        print(json.dumps(m, ensure_ascii=False))
                    with open(os.path.join(HERE, out_json), "w", encoding="utf-8") as f:
                        json.dump(out, f, ensure_ascii=False, indent=2)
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
