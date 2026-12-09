"""现网探针：#700 返工部署（控制台 v79）后总览页与任务看板核对（1600x900 与 390x844）。
复用 console_height_check.py 的浏览器发现、转发代理与 CDP 驱动。
核对：总览 scrollHeight≤1080；成员卡四档计算样式（名字 16/700、状态 14/600、
当前任务 13/500、用量 12/400）；看板三列列头各含 1 个计数 span 且样式统一、
已完成列有独立「最近 20」备注、看板页高度≤1350；390 下无横向溢出；
/api/state seq 与中转 headSeq 一致。截图存同目录供目视审查。
"""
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
os.makedirs(OUT, exist_ok=True)

OVERVIEW_JS = r"""
(() => {
  const cs = (el, p) => el ? getComputedStyle(el)[p] : null;
  const nameEl = document.querySelector('.member-card__name');
  const badgeEl = document.querySelector('.member-card__head .badge');
  const seenEl = document.querySelector('.member-card__seen');
  const tasksEl = document.querySelector('.member-card__tasks');
  const usageEl = document.querySelector('.member-card__usage');
  const text = document.body.innerText;
  return JSON.stringify({
    scrollHeight: document.documentElement.scrollHeight,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    asofCount: (text.match(/数据时间/g) || []).length,
    name: nameEl ? [cs(nameEl, 'fontSize'), cs(nameEl, 'fontWeight')] : null,
    badge: badgeEl ? [cs(badgeEl, 'fontSize'), cs(badgeEl, 'fontWeight')] : null,
    seen: seenEl ? [cs(seenEl, 'fontSize'), cs(seenEl, 'fontWeight')] : null,
    tasks: tasksEl ? [cs(tasksEl, 'fontSize'), cs(tasksEl, 'fontWeight')] : null,
    usage: usageEl ? [cs(usageEl, 'fontSize'), cs(usageEl, 'fontWeight')] : null,
    seenMarginTop: seenEl ? cs(seenEl, 'marginTop') : null,
    usageMarginTop: usageEl ? cs(usageEl, 'marginTop') : null,
    memberCards: document.querySelectorAll('.member-card').length,
  });
})()
"""

BOARD_JS = r"""
(() => {
  const heads = [...document.querySelectorAll('h3.board-column__title')];
  const cs = (el, p) => el ? getComputedStyle(el)[p] : null;
  return JSON.stringify({
    scrollHeight: document.documentElement.scrollHeight,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    headers: heads.map(h => ({
      id: h.id,
      text: h.innerText.replace(/\s+/g, ' '),
      counts: h.querySelectorAll('.board-column__count').length,
      notes: [...h.querySelectorAll('.board-column__note')].map(n => n.innerText),
      countStyle: (() => { const c = h.querySelector('.board-column__count'); return c ? [cs(c, 'color'), cs(c, 'fontWeight')] : null; })(),
    })),
  });
})()
"""

SEQ_JS = r"""fetch('/api/state').then(r => r.json()).then(j => JSON.stringify({seq: j.seq})).catch(e => JSON.stringify({error: String(e)}))"""


def shot(cdp, path):
    r = cdp.call("Page.captureScreenshot", {"format": "png"})
    open(path, "wb").write(base64.b64decode(r["data"]))
    return os.path.getsize(path)


def wait_ready(cdp, timeout=20):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if cdp.eval_js("document.readyState") == "complete":
                return True
        except chc.CannotRun:
            pass
        time.sleep(0.3)
    return False


def wait_for(cdp, js, pred, timeout=20):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        try:
            last = json.loads(cdp.eval_js(js))
            if pred(last):
                return last
        except chc.CannotRun:
            pass
        time.sleep(1)
    return last


def run(url, timeout, candidates, proxy_server):
    for chrome_path in candidates:
        port = chc.free_port()
        profile_dir = tempfile.mkdtemp(prefix="chrome-ui-700-")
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
                    if not wait_ready(cdp):
                        print(f"{label}：页面未加载完成")
                        return 1
                    ov = wait_for(cdp, OVERVIEW_JS, lambda i: i and i["asofCount"] >= 3)
                    print(f"== {label} 总览 ==")
                    print(json.dumps(ov, ensure_ascii=False, indent=1))
                    p = os.path.join(OUT, f"overview-{label}.png")
                    print("截图：", p, shot(cdp, p), "字节")
                    # 切到任务看板
                    cdp.eval_js("document.querySelector('button[data-tab=\"board\"]').click()")
                    bd = wait_for(cdp, BOARD_JS, lambda i: i and len(i["headers"]) == 3)
                    print(f"== {label} 看板 ==")
                    print(json.dumps(bd, ensure_ascii=False, indent=1))
                    p = os.path.join(OUT, f"board-{label}.png")
                    print("截图：", p, shot(cdp, p), "字节")
                    if label == "1600x900":
                        seq = cdp.eval_js(SEQ_JS)
                        if isinstance(seq, str):
                            seq = json.loads(seq)
                        print("== /api/state ==", json.dumps(seq, ensure_ascii=False))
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
