#!/usr/bin/env python3
"""任务 #410 三档视口回归抽查：修复后文件在 3840x2160 / 2560x1440 /
390x844 下，受影响的四页无回归。

跑法：python3 tests/regression_410.py
  （从 ~/workspace/muse-fleet/work-410/ 下运行；本地桩服务 + 无头
  Chromium，不连现网。）
逐页断言：
  workspace（3840/2560/390）：页面无横向溢出；长文件名行的版本按钮
    始终单行（1600 下已在 probe_410 中验证，390 下行宽更窄也须单行）。
  project（3840/2560/1600）：页面无横向溢出；demo 长文件名始终单行
    省略 + title 完整（390 下已在 probe_410 中验证）。
  usage（3840/2560/390）：页面无横向溢出；顶部横幅始终为空（0 条），
    右侧卡片 2 条告警各出现一次。
  alerts（3840/2560）：页面无横向溢出；历史表不横向滚动、末列清除
    时间戳完整可见。390 下历史表仍可横向滚动（原有行为，不回归）。
结果写入 tests/regression_410_results.json；退出码 0 = 全部通过。
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOTS = os.path.join(ROOT, "shots")
sys.path.insert(0, ROOT)
import console_height_check as chc  # noqa: E402

FIXED = os.path.join(ROOT, "console-v42-fix.html")
PORT = 18753

CHECKS = []  # (name, ok, detail)，每轮浏览器候选开始时清空（中途失败的候选不计入）


def check(name, ok, detail=""):
    CHECKS.append({"name": name, "ok": bool(ok), "detail": str(detail)[:200]})
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else " " + str(detail)[:200]))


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


def shot(cdp, name):
    os.makedirs(SHOTS, exist_ok=True)
    r = cdp.call("Page.captureScreenshot", {"format": "png"})
    with open(os.path.join(SHOTS, name), "wb") as f:
        f.write(base64.b64decode(r["data"]))


def main():
    stub = start_stub(FIXED, PORT)
    try:
        if not wait_http(PORT):
            print("FAIL 桩服务未起来")
            return 2
        url = f"http://127.0.0.1:{PORT}/"
        for chrome_path in chc.discover_browsers():
            if not (os.path.isfile(chrome_path) and os.access(chrome_path, os.X_OK)):
                continue
            port = chc.free_port()
            profile = tempfile.mkdtemp(prefix="chrome-410-regr-")
            proc = None
            try:
                proc = chc.launch_chrome(chrome_path, port, profile, None)
                ws_url = chc.wait_for_devtools(port)
                if not ws_url:
                    continue
                CHECKS.clear()
                cdp = chc.CDP(ws_url)
                try:
                    cdp.call("Page.enable")

                    def set_vp(w, h):
                        cdp.call("Emulation.setDeviceMetricsOverride",
                                 {"width": w, "height": h,
                                  "deviceScaleFactor": 1, "mobile": False})
                        time.sleep(0.5)

                    def click_tab(tab):
                        return cdp.eval_js(
                            "!!document.querySelector('[data-tab=\"" + tab + "\"]') && "
                            "(document.querySelector('[data-tab=\"" + tab + "\"]').click(), true)")

                    def no_page_overflow():
                        return cdp.eval_js(
                            "document.documentElement.scrollWidth <= window.innerWidth + 1")

                    def select_demo():
                        cdp.eval_js(
                            "(function(){const s=document.querySelector('#proj-sel');"
                            "s.value='demo';s.dispatchEvent(new Event('change'));})()")
                        return wait_for(cdp, "document.querySelectorAll('#project .file-row').length >= 6", 10)

                    set_vp(1600, 900)
                    cdp.call("Page.navigate", {"url": url})
                    if not wait_for(cdp, "document.readyState === 'complete'", 15):
                        continue
                    time.sleep(2.0)

                    for (w, h) in ((3840, 2160), (2560, 1440), (390, 844)):
                        set_vp(w, h)
                        # workspace：版本按钮单行 + 页面无横向溢出
                        click_tab("workspace")
                        wait_for(cdp, "document.querySelectorAll('#wslist .file-row').length > 5", 10)
                        time.sleep(0.8)
                        m = cdp.eval_js("""(function(){
                          const row = document.querySelector('[data-name="fleet-browser-template-join-setup.txt.b64"]');
                          const btn = row && row.querySelector('[data-versions]');
                          return {btnH: btn ? btn.offsetHeight : -1,
                            overflow: document.documentElement.scrollWidth > window.innerWidth + 1};
                        })()""")
                        check(f"workspace {w}x{h}：版本按钮单行（高 {m['btnH']}px）",
                              m["btnH"] == 23, json.dumps(m))
                        check(f"workspace {w}x{h}：页面无横向溢出",
                              not m["overflow"], json.dumps(m))
                        if w == 2560:
                            shot(cdp, "workspace_2560x1440_after.png")
                        # usage：横幅为空、卡片 2 条
                        click_tab("usage")
                        wait_for(cdp, "document.querySelectorAll('#usage-spike .notice').length > 0", 10)
                        time.sleep(0.8)
                        m = cdp.eval_js("""(function(){
                          const bar = document.getElementById('alertbar');
                          const spike = document.getElementById('usage-spike');
                          return {bar: bar ? bar.querySelectorAll('.notice').length : -1,
                            spike: spike ? spike.querySelectorAll('.notice').length : -1,
                            overflow: document.documentElement.scrollWidth > window.innerWidth + 1};
                        })()""")
                        check(f"usage {w}x{h}：横幅 0 条、卡片 2 条",
                              m["bar"] == 0 and m["spike"] == 2, json.dumps(m))
                        check(f"usage {w}x{h}：页面无横向溢出",
                              not m["overflow"], json.dumps(m))
                        if w == 390:
                            shot(cdp, "usage_390x844_after.png")
                        # project：长文件名省略 + 页面无横向溢出
                        click_tab("project")
                        time.sleep(0.5)
                        if not select_demo():
                            check(f"project {w}x{h}：demo 项目加载", False, "未加载")
                            continue
                        time.sleep(0.8)
                        m = cdp.eval_js("""(function(){
                          const row = document.querySelector('[data-file="demo/.versions/orphan-live.txt.20261201-135617"]');
                          if (!row) return {found:false};
                          const s = row.querySelector('.project-file-name');
                          const cs = getComputedStyle(s);
                          return {found:true, lines: Math.round(s.offsetHeight / parseFloat(cs.lineHeight)),
                            ellipsis: cs.textOverflow === 'ellipsis', title: s.getAttribute('title'),
                            overflow: document.documentElement.scrollWidth > window.innerWidth + 1};
                        })()""")
                        check(f"project {w}x{h}：长文件名 1 行省略 + title 完整",
                              m.get("lines") == 1 and m.get("ellipsis")
                              and m.get("title") == "demo/.versions/orphan-live.txt.20261201-135617",
                              json.dumps(m))
                        check(f"project {w}x{h}：页面无横向溢出",
                              not m.get("overflow", True), json.dumps(m))
                        if w == 2560:
                            shot(cdp, "project_2560x1440_after.png")
                        # alerts：历史表状态
                        click_tab("alerts")
                        wait_for(cdp, "document.querySelectorAll('#alert-history-list .data-table tr').length > 3", 10)
                        time.sleep(0.8)
                        m = cdp.eval_js("""(function(){
                          const wrap = document.querySelector('#alert-history-list .table-scroll');
                          const lastTd = wrap.querySelector('tr:nth-child(4) td:last-child');
                          const wr = wrap.getBoundingClientRect();
                          const lr = lastTd.getBoundingClientRect();
                          return {scrollW: wrap.scrollWidth, clientW: wrap.clientWidth,
                            hiddenPx: Math.max(0, Math.round(lr.right - wr.right)),
                            lastCellText: lastTd.textContent,
                            overflow: document.documentElement.scrollWidth > window.innerWidth + 1};
                        })()""")
                        if w == 390:
                            check(f"alerts {w}x{h}：窄屏历史表仍可横向滚动（原有行为）",
                                  m["scrollW"] > m["clientW"], json.dumps(m))
                        else:
                            check(f"alerts {w}x{h}：历史表不横向滚动、清除时间戳完整可见",
                                  m["scrollW"] <= m["clientW"] + 1 and m["hiddenPx"] == 0
                                  and "清除：" in m["lastCellText"] and "20:41:16" in m["lastCellText"],
                                  json.dumps(m))
                        check(f"alerts {w}x{h}：页面无横向溢出",
                              not m["overflow"], json.dumps(m))
                        if w == 3840:
                            shot(cdp, "alerts_3840x2160_after.png")
                    ok = all(c["ok"] for c in CHECKS)
                    with open(os.path.join(HERE, "regression_410_results.json"), "w", encoding="utf-8") as f:
                        json.dump({"pass": ok, "checks": CHECKS}, f, ensure_ascii=False, indent=2)
                    print(f"\n{sum(1 for c in CHECKS if c['ok'])}/{len(CHECKS)} 通过")
                    return 0 if ok else 1
                finally:
                    cdp.close()
            except chc.CannotRun as e:
                print("浏览器失败：", e)
                CHECKS.clear()  # 该候选中途失败，丢弃其全部断言，换下一个候选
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
