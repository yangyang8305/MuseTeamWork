"""现网探针：#693/#694 部署后总览页核对（1600x900 与 390x844）。
复用 console_height_check.py 的浏览器发现、转发代理与 CDP 驱动。
核对：三张成员卡用量行含 asof 原文；超 24 小时未更新的卡有「数据过期」标记；
每条迷你条含 80/95 两刻度与两小字；截图存同目录供目视审查。"""
import base64
import json
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import console_height_check as chc  # noqa: E402

URL = "http://100.126.115.63:8380/"
OUT = os.path.dirname(os.path.abspath(__file__))

CHECK_JS = r"""
(() => {
  const cards = [...document.querySelectorAll('.agent-card, [data-agent], .member-card')];
  const text = document.body.innerText;
  const meters = [...document.querySelectorAll('.meter')];
  const ticks = [...document.querySelectorAll('.meter__tick')];
  const scales = [...document.querySelectorAll('.meter-scale')];
  const usageRows = [...document.querySelectorAll('.agent-card, .member-card, [data-agent]')]
    .map(el => el.innerText.replace(/\s+/g, ' ').slice(0, 300));
  return JSON.stringify({
    scrollHeight: document.documentElement.scrollHeight,
    hasAsofText: text.includes('数据时间'),
    asofCount: (text.match(/数据时间/g) || []).length,
    staleCount: (text.match(/数据过期/g) || []).length,
    meters: meters.length,
    ticks: ticks.length,
    warnTicks: document.querySelectorAll('.meter__tick--warn').length,
    stopTicks: document.querySelectorAll('.meter__tick--stop').length,
    scales: scales.length,
    scaleTexts: scales.map(s => s.innerText.replace(/\s+/g, ' ')),
    usageRows,
  });
})()
"""


def shot(cdp, path):
    r = cdp.call("Page.captureScreenshot", {"format": "png"})
    open(path, "wb").write(base64.b64decode(r["data"]))
    return os.path.getsize(path)


def run(url, timeout, candidates, proxy_server):
    for chrome_path in candidates:
        port = chc.free_port()
        profile_dir = tempfile.mkdtemp(prefix="chrome-ui-693-694-")
        proc = None
        try:
            proc = chc.launch_chrome(chrome_path, port, profile_dir, proxy_server)
            ws_url = chc.wait_for_devtools(port)
            if not ws_url:
                print(f"{chrome_path}：DevTools 端点未起来")
                continue
            cdp = chc.CDP(ws_url)
            try:
                cdp.call("Page.enable")
                for label, w, h in (("1600x900", 1600, 900), ("390x844", 390, 844)):
                    cdp.call("Emulation.setDeviceMetricsOverride",
                             {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": w < 500})
                    cdp.call("Page.navigate", {"url": url})
                    deadline = time.time() + 20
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
                        print(f"{label}：页面未加载完成")
                        return 1
                    # 等成员卡渲染（异步取数，最多 20 秒）
                    info = None
                    deadline = time.time() + 20
                    while time.time() < deadline:
                        try:
                            info = json.loads(cdp.eval_js(CHECK_JS))
                            if info["asofCount"] >= 3:
                                break
                        except chc.CannotRun:
                            pass
                        time.sleep(1)
                    print(f"== {label} ==")
                    print(json.dumps(info, ensure_ascii=False, indent=1))
                    p = os.path.join(OUT, f"overview-{label}.png")
                    print("截图：", p, shot(cdp, p), "字节")
                return 0
            finally:
                cdp.close()
        except chc.CannotRun as e:
            print(f"{chrome_path}：{e}")
        finally:
            if proc is not None:
                try:
                    proc.kill()
                except Exception:
                    pass
    return 2


def main():
    candidates = chc.discover_browsers()
    if not candidates:
        print("无法执行：未找到可用的 Chromium 浏览器")
        return 2
    host, port, auth = chc.tunnel_proxy_from_env()
    with chc._ForwardProxy(host, port, auth) as fwd:
        return run(URL, 120, candidates, f"127.0.0.1:{fwd.port}")


if __name__ == "__main__":
    raise SystemExit(main())
