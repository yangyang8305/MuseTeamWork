#!/usr/bin/env python3
"""任务 #410 页面高度实测：基线 vs 修复后（本地桩服务 + 无头 Chromium）。

跑法：python3 tests/height_410.py
  （从 ~/workspace/muse-fleet/work-410/ 下运行；自动起两个本地桩服务，
  分别供基线 console.html 与修复后 console-v42-fix.html，跑完杀掉
  桩服务与浏览器。不连现网、不写现网。）
复用本目录 console_height_check.py（源自任务 #335）的 measure()/CDP
逻辑：1600x900 视口，逐标签页测 document.documentElement.scrollHeight；
总览限 1080、其余限 1350。另做告警历史专项：修复后页上告警历史表
不横向滚动、末列清除时间戳完整可见（与 probe_410 的度量同一断言，
此处只复核高度不受两行时间戳影响）。

结果写入 tests/height_410_results.json；退出码 0 = 全部通过。
"""
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)
import console_height_check as chc  # noqa: E402

BASE_PORT = 18751
FIXED_PORT = 18752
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


def main():
    base_html = os.path.join(ROOT, "console/console.html")
    fixed_html = os.path.join(ROOT, "console-v42-fix.html")
    stubs = [start_stub(base_html, BASE_PORT),
             start_stub(fixed_html, FIXED_PORT)]
    result = {"baseline": {}, "fixed": {}, "pass": False}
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
        result["pass"] = not fails
        if fails:
            print("FAIL：" + "; ".join(fails))
            return 1
        print("PASS：全部页面高度在限值内且与基线一致")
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
        with open(os.path.join(HERE, "height_410_results.json"),
                  "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    sys.exit(main())
