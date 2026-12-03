#!/usr/bin/env python3
"""390px 下用量台账六列一次看全探针（v45 待核项：用量页加催报列后六列是否仍一次看全）。

复用 console_height_check.py 的浏览器发现、CDP 与组网代理转发逻辑：
390x844 视口打开控制台，切到「用量与动态」页，量用量表（table.data-table--usage）
的 clientWidth/scrollWidth 与每列表头的左右边界，判定六列是否一次看全、无横向溢出。
只读探针，不写任何现网文件。

用法：python3 probe_usage_390.py [--url http://100.126.115.63:8380]
退出码：0 六列一次看全；1 有列被裁或横向溢出；2 探针本身跑不起来。
"""
import argparse
import sys
import time

sys.path.insert(0, __file__.rsplit("/", 1)[0])
import console_height_check as chc  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://100.126.115.63:8380")
    args = ap.parse_args()
    candidates = chc.discover_browsers()
    if not candidates:
        print("FAIL: no chromium found")
        return 2
    host, port, auth = chc.tunnel_proxy_from_env()
    with chc._ForwardProxy(host, port, auth) as fwd:
        proxy_server = f"127.0.0.1:{fwd.port}"
        for chrome_path in candidates:
            port = chc.free_port()
            import tempfile
            profile_dir = tempfile.mkdtemp(prefix="chrome-usage-390-")
            proc = None
            try:
                proc = chc.launch_chrome(chrome_path, port, profile_dir,
                                         proxy_server)
                ws_url = chc.wait_for_devtools(port)
                if not ws_url:
                    print(f"skip {chrome_path}: devtools not up")
                    continue
                cdp = chc.CDP(ws_url)
                try:
                    cdp.call("Page.enable")
                    cdp.call("Emulation.setDeviceMetricsOverride",
                             {"width": 390, "height": 844,
                              "deviceScaleFactor": 1, "mobile": False})
                    cdp.call("Page.navigate", {"url": args.url})
                    deadline = time.time() + 15
                    ready = False
                    while time.time() < deadline:
                        try:
                            if cdp.eval_js("document.readyState") == "complete":
                                ready = True
                                break
                        except chc.CannotRun:
                            pass
                        time.sleep(0.3)
                    if not ready:
                        print(f"skip {chrome_path}: page not ready")
                        continue
                    if cdp.eval_js("location.href").startswith("chrome-error://"):
                        print(f"skip {chrome_path}: navigation blocked")
                        continue
                    time.sleep(1.5)
                    ok = cdp.eval_js(
                        "!!document.querySelector('[data-tab=\"usage\"]') && "
                        "(document.querySelector('[data-tab=\"usage\"]').click(), true)")
                    if not ok:
                        print("FAIL: usage tab not found")
                        return 2
                    found = False
                    for _ in range(20):
                        time.sleep(0.5)
                        try:
                            if cdp.eval_js(
                                "!!document.querySelector('table.data-table--usage')"):
                                found = True
                                break
                        except chc.CannotRun:
                            pass
                    if not found:
                        print("FAIL: usage table not rendered in 10s")
                        return 2
                    res = cdp.eval_js("""(function(){
                      const t = document.querySelector('table.data-table--usage');
                      if (!t) return JSON.stringify({found:false});
                      const ths = Array.from(t.querySelectorAll('tr:first-child th')).map(th=>{
                        const r = th.getBoundingClientRect();
                        return {text: th.textContent.trim(), left: Math.round(r.left),
                                right: Math.round(r.right),
                                cut: th.scrollWidth > th.clientWidth + 1};
                      });
                      const tds = Array.from(t.querySelectorAll('tr:nth-child(2) td')).map(td=>{
                        const r = td.getBoundingClientRect();
                        return {text: td.textContent.trim().slice(0,12), left: Math.round(r.left),
                                right: Math.round(r.right)};
                      });
                      const wrap = t.closest('.table-scroll');
                      return JSON.stringify({found:true,
                        tableClient: t.clientWidth, tableScroll: t.scrollWidth,
                        wrapClient: wrap ? wrap.clientWidth : null,
                        wrapScroll: wrap ? wrap.scrollWidth : null,
                        pageH: document.documentElement.scrollHeight,
                        headers: ths, cells: tds});
                    })()""")
                    import json
                    d = json.loads(res)
                    if not d.get("found"):
                        print("FAIL: usage table not found")
                        return 2
                    print(f"viewport 390x844, table client={d['tableClient']} "
                          f"scroll={d['tableScroll']}, wrap client={d['wrapClient']} "
                          f"scroll={d['wrapScroll']}, pageH={d['pageH']}")
                    bad = []
                    for h in d["headers"]:
                        print(f"  {h['text']}: left={h['left']} right={h['right']} cut={h['cut']}")
                        if h["right"] > 390 or h["left"] < 0:
                            bad.append(h["text"])
                    for c in d.get("cells", []):
                        print(f"  cell {c['text']}: left={c['left']} right={c['right']}")
                        if c["right"] > 390 or c["left"] < 0:
                            bad.append("cell:" + c["text"])
                    overflow = d["tableScroll"] > d["tableClient"] + 1
                    if overflow:
                        bad.append("(table horizontal overflow)")
                    if bad:
                        print("FAIL: cut/off-screen: " + ", ".join(bad))
                        return 1
                    print("PASS: six columns fit in 390px, no horizontal overflow")
                    return 0
                finally:
                    cdp.close()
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
    print("FAIL: all browsers failed")
    return 2


if __name__ == "__main__":
    sys.exit(main())
