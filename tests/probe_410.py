#!/usr/bin/env python3
"""任务 #410 复现探针：基线 vs 修复后，四项问题逐项度量 + 修复前/后截图。

跑法：python3 tests/probe_410.py --html <console html> --tag before|after
  （从 ~/workspace/muse-fleet/work-410/ 下运行；自动起本地桩服务，
  不连现网。截图存 shots/，度量写 tests/probe_410_<tag>.json。）

探针（全部用桩数据，与复审报告同一数据源）：
  1. 工作区 1600x900：长文件名 fleet-browser-template-join-setup.txt.b64
     行的「版本」按钮是否折成两行（offsetHeight 与单行高度比较）。
  2. 项目 390x844：选 demo 项目，长路径文件名 span 行数、是否与
     .file-size 元信息矩形重叠。
  3. 用量 1600x900：切到用量页后，#alertbar 与 #usage-spike 各含几条
     用量突增告警（切页后 1.5s 与跨过一次 10 秒主刷新后各测一次）。
  4. 告警 1600x900：历史表 .table-scroll scrollWidth/clientWidth，
     末列「清除」单元格右缘超出容器多少 px。
"""
import argparse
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
sys.path.insert(0, ROOT)
import console_height_check as chc  # noqa: E402

SHOTS = os.path.join(ROOT, "shots")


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


def shot(cdp, name):
    os.makedirs(SHOTS, exist_ok=True)
    r = cdp.call("Page.captureScreenshot", {"format": "png"})
    data = base64.b64decode(r["data"])
    p = os.path.join(SHOTS, name)
    with open(p, "wb") as f:
        f.write(data)
    return p, len(data)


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
    ap = argparse.ArgumentParser()
    ap.add_argument("--html", required=True)
    ap.add_argument("--tag", required=True)
    ap.add_argument("--port", type=int, default=18741)
    args = ap.parse_args()
    tag = args.tag
    result = {"html": os.path.basename(args.html), "tag": tag, "issues": {}}
    stub = start_stub(os.path.abspath(args.html), args.port)
    try:
        if not wait_http(args.port):
            print("FAIL 桩服务未起来")
            return 2
        url = f"http://127.0.0.1:{args.port}/"
        candidates = chc.discover_browsers()
        ok = False
        attempts = []
        for chrome_path in candidates:
            if not (os.path.isfile(chrome_path)
                    and os.access(chrome_path, os.X_OK)):
                continue
            port = chc.free_port()
            profile = tempfile.mkdtemp(prefix="chrome-410-probe-")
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
                    if not wait_for(cdp, "document.readyState === 'complete'", 15):
                        attempts.append(f"{chrome_path}：页面未加载完成")
                        continue
                    if cdp.eval_js("location.href").startswith("chrome-error://"):
                        attempts.append(f"{chrome_path}：导航被拦")
                        continue
                    time.sleep(2.0)

                    def click_tab(tab):
                        return cdp.eval_js(
                            "!!document.querySelector('[data-tab=\""
                            + tab + "\"]') && (document.querySelector("
                            "'[data-tab=\"" + tab + "\"]').click(), true)")

                    # --- 1. 工作区 1600：版本按钮是否折行 ---
                    click_tab("workspace")
                    wait_for(cdp, "document.querySelectorAll('#wslist .file-row').length > 5", 10)
                    time.sleep(1.0)
                    m1 = cdp.eval_js("""(function(){
                      const row = document.querySelector('[data-name="fleet-browser-template-join-setup.txt.b64"]');
                      if (!row) return {found:false};
                      const btn = row.querySelector('[data-versions]');
                      if (!btn) return {found:false, btn:false};
                      const cs = getComputedStyle(btn);
                      return {found:true, btnText: btn.textContent,
                        btnH: btn.offsetHeight, btnW: btn.offsetWidth,
                        btnScrollW: btn.scrollWidth, btnClientW: btn.clientWidth,
                        lineH: parseFloat(cs.lineHeight), fontSize: parseFloat(cs.fontSize),
                        whiteSpace: cs.whiteSpace, flexShrink: cs.flexShrink,
                        rowW: row.offsetWidth,
                        wraps: btn.offsetHeight > parseFloat(cs.lineHeight) + 8};
                    })()""")
                    p1, b1 = shot(cdp, f"workspace_1600x900_{tag}.png")
                    result["issues"]["1_workspace_badge"] = dict(m1, shot=os.path.basename(p1), shot_bytes=b1)

                    # --- 3. 用量 1600：横幅与卡片各含几条告警 ---
                    click_tab("usage")
                    wait_for(cdp, "document.querySelectorAll('#usage-spike .notice').length > 0", 10)
                    time.sleep(1.0)
                    m3a = cdp.eval_js("""(function(){
                      const bar = document.getElementById('alertbar');
                      const spike = document.getElementById('usage-spike');
                      const count = (el, s) => el ? (el.textContent.match(new RegExp(s, 'g')) || []).length : 0;
                      return {activeTab: (typeof activeTab !== 'undefined' ? activeTab : null),
                        alertsLoaded: (typeof currentAlerts !== 'undefined' ? currentAlerts.length : null),
                        alertKinds: (typeof currentAlerts !== 'undefined' ? currentAlerts.map(x => x.kind) : null),
                        barNotices: bar ? bar.querySelectorAll('.notice').length : -1,
                        barSpikeTitles: count(bar, '用量突增'),
                        spikeNotices: spike ? spike.querySelectorAll('.notice').length : -1,
                        spikeSpikeTitles: count(spike, '用量突增'),
                        barText: bar ? bar.textContent.slice(0, 120) : ''};
                    })()""")
                    # 跨过一次 10 秒主刷新再测
                    time.sleep(11.0)
                    m3b = cdp.eval_js("""(function(){
                      const bar = document.getElementById('alertbar');
                      const spike = document.getElementById('usage-spike');
                      const count = (el, s) => el ? (el.textContent.match(new RegExp(s, 'g')) || []).length : 0;
                      return {activeTab: (typeof activeTab !== 'undefined' ? activeTab : null),
                        barNotices: bar ? bar.querySelectorAll('.notice').length : -1,
                        barSpikeTitles: count(bar, '用量突增'),
                        spikeNotices: spike ? spike.querySelectorAll('.notice').length : -1,
                        spikeSpikeTitles: count(spike, '用量突增')};
                    })()""")
                    p3, b3 = shot(cdp, f"usage_1600x900_{tag}.png")
                    result["issues"]["3_usage_dup"] = {"at_click": m3a, "after_refresh": m3b,
                                                       "shot": os.path.basename(p3), "shot_bytes": b3}

                    # --- 4. 告警 1600：历史表末列清除时间戳是否首屏可见 ---
                    click_tab("alerts")
                    wait_for(cdp, "document.querySelectorAll('#alert-history-list .data-table tr').length > 3", 10)
                    time.sleep(1.0)
                    m4 = cdp.eval_js("""(function(){
                      const wrap = document.querySelector('#alert-history-list .table-scroll');
                      if (!wrap) return {found:false};
                      const table = wrap.querySelector('table');
                      const lastTd = wrap.querySelector('tr:nth-child(2) td:last-child');
                      const wr = wrap.getBoundingClientRect();
                      const lr = lastTd ? lastTd.getBoundingClientRect() : null;
                      return {found:true, wrapClientW: wrap.clientWidth,
                        wrapScrollW: wrap.scrollWidth,
                        scrollable: wrap.scrollWidth > wrap.clientWidth + 1,
                        hiddenPx: wrap.scrollWidth - wrap.clientWidth,
                        lastCellRight: lr ? Math.round(lr.right) : null,
                        wrapRight: Math.round(wr.right),
                        lastCellHiddenPx: lr ? Math.max(0, Math.round(lr.right - wr.right)) : null,
                        lastCellText: lastTd ? lastTd.textContent : '',
                        lastCellLines: lastTd ? Math.round(lastTd.offsetHeight / 20) : null,
                        tableClass: table ? table.className : ''};
                    })()""")
                    p4, b4 = shot(cdp, f"alerts_1600x900_{tag}.png")
                    result["issues"]["4_alerts_clear_col"] = dict(m4, shot=os.path.basename(p4), shot_bytes=b4)

                    # --- 2. 项目 390：长文件名是否与元信息碰撞 ---
                    cdp.call("Emulation.setDeviceMetricsOverride",
                             {"width": 390, "height": 844,
                              "deviceScaleFactor": 1, "mobile": False})
                    time.sleep(0.5)
                    click_tab("project")
                    time.sleep(0.5)
                    cdp.eval_js("""(function(){
                      const s = document.querySelector('#proj-sel');
                      s.value = 'demo'; s.dispatchEvent(new Event('change'));
                    })()""")
                    wait_for(cdp, "document.querySelectorAll('#project .file-row').length >= 6", 10)
                    time.sleep(1.0)
                    m2 = cdp.eval_js("""(function(){
                      const row = document.querySelector('[data-file="demo/.versions/orphan-live.txt.20261201-135617"]');
                      if (!row) return {found:false};
                      const nameSpan = row.querySelector('span');
                      const meta = row.querySelector('.file-size');
                      const nr = nameSpan.getBoundingClientRect();
                      const mr = meta ? meta.getBoundingClientRect() : null;
                      const cs = getComputedStyle(nameSpan);
                      const overlap = mr ? !(nr.right <= mr.left || mr.right <= nr.left || nr.bottom <= mr.top || mr.bottom <= nr.top) : null;
                      return {found:true, nameLines: Math.round(nameSpan.offsetHeight / parseFloat(cs.lineHeight)),
                        nameH: nameSpan.offsetHeight, lineH: parseFloat(cs.lineHeight),
                        nameScrollW: nameSpan.scrollWidth, nameClientW: nameSpan.clientWidth,
                        nameTruncated: nameSpan.scrollWidth > nameSpan.clientWidth + 1,
                        overflowHidden: cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis',
                        textOverflow: cs.textOverflow, whiteSpace: cs.whiteSpace,
                        hasTitle: !!nameSpan.getAttribute('title'),
                        title: nameSpan.getAttribute('title') || '',
                        metaOnFirstLine: mr ? Math.abs(mr.top - nr.top) < 2 : null,
                        rectOverlap: overlap,
                        nameRect: {x: Math.round(nr.x), y: Math.round(nr.y), w: Math.round(nr.width), h: Math.round(nr.height)},
                        metaRect: mr ? {x: Math.round(mr.x), y: Math.round(mr.y), w: Math.round(mr.width), h: Math.round(mr.height)} : null};
                    })()""")
                    p2, b2 = shot(cdp, f"project_390x844_{tag}.png")
                    result["issues"]["2_project_filename"] = dict(m2, shot=os.path.basename(p2), shot_bytes=b2)
                    ok = True
                    break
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
        result["ok"] = ok
        if not ok:
            result["attempts"] = attempts
            print("FAIL：" + "; ".join(attempts))
            return 2
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    finally:
        try:
            stub.terminate()
            stub.wait(timeout=5)
        except Exception:
            try:
                stub.kill()
            except Exception:
                pass
        with open(os.path.join(HERE, f"probe_410_{tag}.json"), "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    sys.exit(main())
