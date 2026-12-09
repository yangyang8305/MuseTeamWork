#!/usr/bin/env python3
"""任务 #707：现网 CDP 冒烟脚本（进全套常跑）。

把每轮手工做的现网 CDP 冒烟写成一键脚本：对现网控制台
（http://100.126.115.63:8380，经组网代理）报首页状态码、逐标签页
scrollHeight、四视口截图路径。

高度上限只在基准视口 1600x900 判定（总览 <=1080、其余 <=1350，
与 console_height_check.py 同一口径；基线探针 probe-v80-live.py
也只在 1600x900 判高度，390 只查横向溢出）：控制台是满视口应用
壳，scrollHeight 恒等于视口高，大视口（2560/3840）下数值本身就
超过 1080/1350，用同一绝对上限去判会逢跑必 FAIL。其余视口只报告
高度、留截图，横向溢出记为注意、不判 FAIL。

用法（仓库根目录）：
    python3 tests/probe_console_live.py
    python3 tests/probe_console_live.py --viewports 1600x900,390x844
    python3 tests/probe_console_live.py --url http://127.0.0.1:8000/tests/fixtures/stub_tall.html

四视口：1600x900、390x844、2560x1440、3840x2160。截图存
<仓库根>/work/probe-console-live/overview-<视口>.png（不入库；
可用 --out 改位置）。只测控制台本体，不改任何现网文件。

退出码：0 = PASS（各页高度均在限内），1 = FAIL（有超限页并列出），
2 = 无法执行（无浏览器、浏览器起不来、首页非 200、导航被拦等），并说明原因。

实现：复用仓库根 console_height_check.py 的浏览器发现、转发代理与
CDP 驱动（只用标准库）；视口与标签切换、高度上限与该脚本同一口径。
--url 指向 127.0.0.1/localhost 时不走组网代理（供本地桩页验证超限
判 FAIL 用，桩页夹具见 tests/fixtures/stub_short.html 与
stub_tall.html）；其余地址默认走组网代理（HTTPS_PROXY 环境变量推导，
端口改 3130，与 bus-call.sh 同款），可用 --no-proxy 关掉。
"""

import argparse
import base64
import json
import os
import sys
import tempfile
import time
import urllib.request

# console_height_check.py 在仓库根（tests/ 的上一级）；共享区里 tests/
# 下也有一份。按“仓库根 → 脚本所在目录 → 当前目录”顺序找。
_HERE = os.path.dirname(os.path.abspath(__file__))
for _p in (os.path.dirname(_HERE), _HERE, os.getcwd()):
    if _p not in sys.path:
        sys.path.insert(0, _p)
try:
    import console_height_check as chc
except ImportError:
    print("无法执行：找不到 console_height_check.py（应在仓库根或 tests/ 下）")
    raise SystemExit(2)

DEFAULT_URL = "http://100.126.115.63:8380"
VIEWPORTS = [(1600, 900), (390, 844), (2560, 1440), (3840, 2160)]
# 高度上限只在该基准视口判定；其余视口只报告高度、留截图。
REFERENCE_VIEWPORT = (1600, 900)
TABS = chc.TABS
LIMIT_OVERVIEW = chc.LIMIT_OVERVIEW
LIMIT_OTHER = chc.LIMIT_OTHER

MEASURE_JS = r"""
(() => ({
  scrollHeight: document.documentElement.scrollHeight,
  scrollWidth: document.documentElement.scrollWidth,
  innerWidth: window.innerWidth,
}))()
"""


def parse_viewports(text):
    out = []
    for part in text.split(","):
        part = part.strip()
        if not part:
            continue
        w, _, h = part.partition("x")
        out.append((int(w), int(h)))
    return out


def is_local_url(url):
    host = urllib.request.urlparse(url).hostname or ""
    return host in ("localhost", "127.0.0.1", "::1")


def homepage_status(url, proxy_addr=None, timeout=30):
    """经转发代理（或直连）GET 首页，只取状态码。"""
    handlers = {}
    if proxy_addr:
        handlers = {"http": f"http://{proxy_addr}",
                    "https": f"http://{proxy_addr}"}
    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler(handlers))
    req = urllib.request.Request(url, method="GET")
    try:
        with opener.open(req, timeout=timeout) as r:
            r.read(1)
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception as e:
        raise chc.CannotRun(f"首页请求失败：{e}")


def wait_ready(cdp, timeout=15):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if cdp.eval_js("document.readyState") == "complete":
                return True
        except chc.CannotRun:
            pass
        time.sleep(0.3)
    return False


def click_tab(cdp, tab):
    expr = (
        f"!!document.querySelector('[data-tab=\"{tab}\"]') && "
        f"(document.querySelector('[data-tab=\"{tab}\"]').click(), true)"
    )
    return cdp.eval_js(expr)


def shot(cdp, path):
    r = cdp.call("Page.captureScreenshot", {"format": "png"})
    with open(path, "wb") as f:
        f.write(base64.b64decode(r["data"]))
    return os.path.getsize(path)


def probe(url, viewports, out_dir, timeout=120, use_proxy=True):
    """返回结果 dict；失败时抛 chc.CannotRun。

    单次总时限有界（任务 #731）：从进入 probe 起算 deadline，超时
    前在每个浏览器候选、每个视口开始前检查，耗尽即抛 CannotRun；
    run_tests 层另有子进程超时（同为 120 秒）作外层兜底。
    """
    deadline = time.time() + timeout

    def _check_deadline(stage):
        if time.time() > deadline:
            raise chc.CannotRun(
                f"探针总时限 {timeout} 秒已耗尽（{stage}），停止测量")

    candidates = chc.discover_browsers()
    if not candidates:
        raise chc.CannotRun(
            "未找到可用的 Chromium 浏览器：按顺序检查了 $CHROME_PATH、"
            "/opt/meta-chromium/chrome、chromium、google-chrome、"
            "~/.cache/ms-playwright 下的 headless shell，均不存在。")
    os.makedirs(out_dir, exist_ok=True)

    def run_with_proxy(proxy_addr):
        status = homepage_status(url, proxy_addr)
        if status != 200:
            raise chc.CannotRun(f"首页状态码 {status}（非 200），无法继续测量")
        attempts = []
        for chrome_path in candidates:
            _check_deadline(f"尝试浏览器 {chrome_path}")
            if not (os.path.isfile(chrome_path)
                    and os.access(chrome_path, os.X_OK)):
                attempts.append(f"{chrome_path}：不存在或不可执行")
                continue
            port = chc.free_port()
            profile_dir = tempfile.mkdtemp(prefix="chrome-probe-live-")
            proc = None
            try:
                proc = chc.launch_chrome(chrome_path, port, profile_dir,
                                         proxy_addr)
                ws_url = chc.wait_for_devtools(port)
                if not ws_url:
                    attempts.append(f"{chrome_path}：DevTools 端点未在 20 秒内起来")
                    continue
                cdp = chc.CDP(ws_url)
                try:
                    cdp.call("Page.enable")
                    result = {"url": url, "homepageStatus": status,
                              "viewports": {}, "failures": []}
                    for w, h in viewports:
                        _check_deadline(f"视口 {w}x{h}")
                        label = f"{w}x{h}"
                        cdp.call("Emulation.setDeviceMetricsOverride",
                                 {"width": w, "height": h,
                                  "deviceScaleFactor": 1, "mobile": w < 500})
                        cdp.call("Page.navigate", {"url": url})
                        if not wait_ready(cdp):
                            raise chc.CannotRun(
                                f"{chrome_path}：{label} 页面 15 秒内未加载完成")
                        href = cdp.eval_js("location.href")
                        if href.startswith("chrome-error://"):
                            raise chc.CannotRun(
                                f"{chrome_path}：{label} 导航到 {url} 被浏览器拦掉"
                                "（chrome-error 页；可能是 Local Network Access 检查）")
                        time.sleep(1.5)  # 等首轮渲染
                        vp = {"heights": {}, "scrollWidths": {},
                              "missing": [], "screenshot": None}
                        for tab in TABS:
                            if not click_tab(cdp, tab):
                                vp["missing"].append(f"标签 {tab} 不存在，已跳过")
                                continue
                            time.sleep(0.5)
                            m = cdp.eval_js(MEASURE_JS)
                            vp["heights"][tab] = m["scrollHeight"]
                            vp["scrollWidths"][tab] = m["scrollWidth"]
                            limit = (LIMIT_OVERVIEW if tab == "overview"
                                     else LIMIT_OTHER)
                            # 高度上限只在基准视口判定（见模块说明）；
                            # 其余视口的高度只报告，不判 FAIL。
                            if (w, h) == REFERENCE_VIEWPORT and \
                                    m["scrollHeight"] > limit:
                                result["failures"].append(
                                    f"{label} {tab} {m['scrollHeight']}>{limit}")
                            if m["scrollWidth"] > m["innerWidth"]:
                                vp.setdefault("overflow", []).append(
                                    f"{tab} 横向溢出 "
                                    f"scrollWidth={m['scrollWidth']}"
                                    f" innerWidth={m['innerWidth']}")
                        shot_path = os.path.join(
                            out_dir, f"overview-{label}.png")
                        # 截图时回到总览页，保证四张都是总览页截图。
                        click_tab(cdp, "overview")
                        time.sleep(0.5)
                        shot(cdp, shot_path)
                        vp["screenshot"] = shot_path
                        result["viewports"][label] = vp
                    return result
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
                import shutil
                shutil.rmtree(profile_dir, ignore_errors=True)
        raise chc.CannotRun(
            "所有候选浏览器都无法完成测量：\n  - " + "\n  - ".join(attempts))

    if use_proxy:
        host, port, auth = chc.tunnel_proxy_from_env()
        try:
            with chc._ForwardProxy(host, port, auth) as fwd:
                return run_with_proxy(f"127.0.0.1:{fwd.port}")
        except OSError as e:
            raise chc.CannotRun(f"本机转发代理启动失败：{e}")
    return run_with_proxy(None)


def main(argv=None):
    ap = argparse.ArgumentParser(description="现网 CDP 冒烟：首页状态码、"
                                 "各标签页高度、四视口截图")
    ap.add_argument("--url", default=DEFAULT_URL)
    ap.add_argument("--viewports", default=",".join(
        f"{w}x{h}" for w, h in VIEWPORTS),
        help="逗号分隔，如 1600x900,390x844")
    ap.add_argument("--out", default=None,
                    help="截图目录，缺省 <仓库根>/work/probe-console-live")
    ap.add_argument("--timeout", type=int, default=120)
    ap.add_argument("--proxy", dest="proxy", action="store_true",
                    default=None, help="经组网代理（默认：非本地地址走代理）")
    ap.add_argument("--no-proxy", dest="proxy", action="store_false",
                    help="不走组网代理")
    args = ap.parse_args(argv)
    viewports = parse_viewports(args.viewports)
    repo_root = os.path.dirname(_HERE)
    out_dir = args.out or os.environ.get("PROBE_CONSOLE_LIVE_OUT") or \
        os.path.join(repo_root, "work", "probe-console-live")
    use_proxy = args.proxy if args.proxy is not None else not is_local_url(args.url)
    try:
        result = probe(args.url, viewports, out_dir,
                       timeout=args.timeout, use_proxy=use_proxy)
    except chc.CannotRun as e:
        print(f"无法执行：{e}")
        return 2
    result["result"] = "FAIL" if result["failures"] else "PASS"
    print(f"首页 {args.url} 状态码：{result['homepageStatus']}")
    for label, vp in result["viewports"].items():
        print(f"== {label} ==")
        is_ref = label == f"{REFERENCE_VIEWPORT[0]}x{REFERENCE_VIEWPORT[1]}"
        for tab in TABS:
            if tab not in vp["heights"]:
                continue
            if is_ref:
                limit = LIMIT_OVERVIEW if tab == "overview" else LIMIT_OTHER
                mark = "FAIL" if vp["heights"][tab] > limit else "OK"
                print(f"  {tab}: scrollHeight={vp['heights'][tab]} "
                      f"(限 {limit}) {mark}")
            else:
                print(f"  {tab}: scrollHeight={vp['heights'][tab]} "
                      f"(仅报告，不判上限)")
        for note in vp.get("missing", []):
            print(f"  注意：{note}")
        for note in vp.get("overflow", []):
            print(f"  注意：{note}")
        print(f"  截图：{vp['screenshot']}")
    if result["failures"]:
        print("FAIL 超限页：" + "；".join(result["failures"]))
    print(json.dumps(result, ensure_ascii=False))
    return 1 if result["failures"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
