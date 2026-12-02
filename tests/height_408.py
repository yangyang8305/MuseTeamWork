#!/usr/bin/env python3
"""任务 #408 页面高度实测：基线 vs 修复后（本地桩服务 + 无头 Chromium）。

跑法：python3 tests/height_408.py
  （从 ~/workspace/muse-fleet/work-408/ 下运行；自动起两个本地桩服务，
  分别供基线 console-v39-fix401.html 与修复后 console-v40-fix408.html，
  跑完杀掉桩服务与浏览器。不连现网、不写现网。）
复用本目录 console_height_check.py（源自任务 #335 的同名脚本）的
measure()/CDP 逻辑：1600x900 视口，逐标签页测
document.documentElement.scrollHeight；总览限 1080、其余限 1350。
另做成员详情专项：在两页上各打开 worker-02 详情，断言详情出现头像
上传区、无提示时两页高度一致且在限值内；再在修复后页上用保存态
放一条超限提示重渲染，断言高度仍在限值内（关闭按钮不撑高页面）。

结果写入 tests/height_408_results.json；退出码 0 = 全部通过。
"""
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)
import console_height_check as chc  # noqa: E402

BASE_PORT = 18731
FIXED_PORT = 18732
LIMIT_OVERVIEW = 1080
LIMIT_OTHER = 1350


def start_stub(html, port):
    return subprocess.Popen(
        ["node", os.path.join(HERE, "stub_server.mjs"),
         "--html", html, "--port", str(port)],
        cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def wait_http(port, timeout=15):
    import urllib.request
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=3)
            return True
        except Exception:
            time.sleep(0.3)
    return False


def member_check(url, with_saved_msg=False):
    """打开 worker-02 成员详情，返回 (ok, detail, height)。"""
    candidates = chc.discover_browsers()
    if not candidates:
        return False, "未找到 Chromium", None
    attempts = []
    for chrome_path in candidates:
        if not (os.path.isfile(chrome_path) and os.access(chrome_path, os.X_OK)):
            continue
        port = chc.free_port()
        profile = tempfile.mkdtemp(prefix="chrome-408-member-")
        proc = None
        try:
            proc = chc.launch_chrome(chrome_path, port, profile, None)
            ws_url = chc.wait_for_devtools(port)
            if not ws_url:
                attempts.append(f"{chrome_path}：DevTools 未起")
                continue
            cdp = chc.CDP(ws_url)
            try:
                cdp.call("Page.enable")
                cdp.call("Emulation.setDeviceMetricsOverride",
                         {"width": 1600, "height": 900,
                          "deviceScaleFactor": 1, "mobile": False})
                cdp.call("Page.navigate", {"url": url})
                deadline = time.time() + 15
                while time.time() < deadline:
                    try:
                        if cdp.eval_js("document.readyState") == "complete":
                            break
                    except chc.CannotRun:
                        pass
                    time.sleep(0.3)
                time.sleep(2.0)
                href = cdp.eval_js("location.href")
                if href.startswith("chrome-error://"):
                    attempts.append(f"{chrome_path}：导航被拦（chrome-error 页）")
                    continue
                if not cdp.eval_js("typeof openMemberDetail === 'function'"):
                    attempts.append(f"{chrome_path}：页面 JS 未加载（openMemberDetail 不存在）")
                    continue
                opened = cdp.eval_js(
                    "(function(){try{openMemberDetail('worker-02');return true}"
                    "catch(e){return false}})()")
                deadline = time.time() + 10
                has_avatar = False
                while time.time() < deadline:
                    try:
                        if cdp.eval_js("!!document.getElementById('avatar-file')"):
                            has_avatar = True
                            break
                    except chc.CannotRun:
                        pass
                    time.sleep(0.3)
                if with_saved_msg:
                    cdp.eval_js(
                        "avatarMsgText='图片超过 10MB（已选 11.0MB），请换一张更小的图片';"
                        "avatarMsgName='worker-02';"
                        "loadMemberDetail('worker-02', true);")
                    time.sleep(2.0)
                h = cdp.eval_js("document.documentElement.scrollHeight")
                msg = cdp.eval_js(
                    "(document.getElementById('avatar-msg')||{}).textContent || ''")
                has_x = cdp.eval_js("!!document.getElementById('avatar-msg-x')")
                if with_saved_msg:
                    ok = (opened and has_avatar and h <= LIMIT_OTHER
                          and '图片超过 10MB' in msg and has_x)
                    detail = (f"高度={h}（限 {LIMIT_OTHER}）含提示={'图片超过 10MB' in msg} "
                              f"有关闭按钮={has_x}")
                else:
                    ok = opened and has_avatar and h <= LIMIT_OTHER
                    detail = f"高度={h}（限 {LIMIT_OTHER}）有头像上传区={has_avatar}"
                return ok, detail, h
            finally:
                cdp.close()
        except chc.CannotRun as e:
            attempts.append(f"{chrome_path}：{e}")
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
    return False, "；".join(attempts), None


def main():
    base_html = os.path.join(ROOT, "console-v39-fix401.html")
    fixed_html = os.path.join(ROOT, "console-v40-fix408.html")
    stubs = [start_stub(base_html, BASE_PORT),
             start_stub(fixed_html, FIXED_PORT)]
    result = {"baseline": {}, "fixed": {}, "member": {}, "pass": False}
    try:
        for port in (BASE_PORT, FIXED_PORT):
            if not wait_http(port):
                print(f"FAIL 桩服务未在 15 秒内起来：{port}")
                return 1
        _, base_h, base_skip, _ = chc.measure(
            f"http://127.0.0.1:{BASE_PORT}/", 120, False)
        _, fixed_h, fixed_skip, _ = chc.measure(
            f"http://127.0.0.1:{FIXED_PORT}/", 120, False)
        result["baseline"] = {"heights": base_h, "skipped": base_skip}
        result["fixed"] = {"heights": fixed_h, "skipped": fixed_skip}
        fails = []
        for name, h in fixed_h.items():
            limit = LIMIT_OVERVIEW if name == "overview" else LIMIT_OTHER
            mark = "OVER" if h > limit else "ok"
            print(f"fixed {name}: {h}（限 {limit}）{'' if mark == 'ok' else ' <- 超限'}")
            if h > limit:
                fails.append(f"{name}: {h} > {limit}")
        for name, h in base_h.items():
            fh = fixed_h.get(name)
            print(f"compare {name}: baseline={h} fixed={fh}")
            if fh != h:
                fails.append(f"{name}：修复后高度 {fh} ≠ 基线 {h}")
        for s in fixed_skip:
            print(f"跳过（fixed）：{s}")
        ok_b, detail_b, h_b = member_check(f"http://127.0.0.1:{BASE_PORT}/")
        ok_f, detail_f, h_f = member_check(f"http://127.0.0.1:{FIXED_PORT}/")
        ok_m, detail_m, h_m = member_check(
            f"http://127.0.0.1:{FIXED_PORT}/", with_saved_msg=True)
        result["member"] = {
            "baseline": {"ok": ok_b, "detail": detail_b, "height": h_b},
            "fixed": {"ok": ok_f, "detail": detail_f, "height": h_f},
            "fixed_with_msg": {"ok": ok_m, "detail": detail_m, "height": h_m},
        }
        print(f"member baseline: {'PASS' if ok_b else 'FAIL'} {detail_b}")
        print(f"member fixed: {'PASS' if ok_f else 'FAIL'} {detail_f}")
        print(f"member fixed+msg: {'PASS' if ok_m else 'FAIL'} {detail_m}")
        if not (ok_b and ok_f and ok_m):
            fails.append("成员详情专项失败")
        if h_b is not None and h_f is not None and h_b != h_f:
            fails.append(f"成员详情高度变化：基线 {h_b} ≠ 修复后 {h_f}")
        result["pass"] = not fails
        if fails:
            print("FAIL：" + "; ".join(fails))
            return 1
        print("PASS：全部页面高度在限值内且与基线一致，成员详情带提示仍在限值内")
        return 0
    finally:
        for p in stubs:
            try:
                p.terminate()
                p.wait(timeout=5)
            except Exception:
                try:
                    p.kill()
                except Exception:
                    pass
        with open(os.path.join(HERE, "height_408_results.json"),
                  "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    sys.exit(main())
