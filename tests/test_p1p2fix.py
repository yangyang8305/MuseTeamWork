#!/usr/bin/env python3
"""任务 #393 P1+P2 修复桩测试：对本地服务的修复后 console 文件跑无头浏览器断言。

覆盖验收门：
① 宽屏最大宽度约束（3840 下页面宽 2560 居中；2560/1600 不受影响）
② 成员网格 2560 下 4 卡同行（#2）
③ 横幅冷色调（#28：钢蓝底 + 钢蓝左框，替代米色/琥珀）
④ 用量页告警单处（#23：横幅里用量突增为 0，突增卡片里为 2；切回总览横幅恢复）
⑤ 用量台账进度条（3%/31%/40%）
⑥ 历史曲线无数据时卡片收起（#22）
⑦ 空态有设计（#13 待审区筛选无结果时居中空态；#16 项目默认空态居中 + 入口按钮可跳转）
⑧ 看板三列独立滚动（#12：已完成列内滚，排队/进行中列始终可见）
⑨ 工作区预览区加高且吸顶（#20）
⑩ 高度门（总览≤1080px、其余≤1350px，1600x900，document 滚动高）
桩：本地 serve_fixed.py 供修复文件、/api 反代现网（只读），不部署、不改现网。
用法：python3 test_p1p2fix.py [--url http://127.0.0.1:PORT/console.html]
  不带 --url 时自动起本地服务（需组网代理环境变量 HTTPS_PROXY）。
退出码：0 = 无 FAIL（SKIP 会逐项注明原因），1 = 有 FAIL。
"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
CHC331 = "/home/hatch/workspace/muse-fleet/task-331/console_height_check.py"
PORT = 9224
HEIGHT_LIMIT = {"overview": 1080}


def load_chc():
    spec = importlib.util.spec_from_file_location("chc331", CHC331)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Tester:
    def __init__(self, cdp):
        self.cdp = cdp
        self.results = []

    def ev(self, js):
        return self.cdp.eval_js(js)

    def viewport(self, w, h):
        self.cdp.call("Emulation.setDeviceMetricsOverride",
                      {"width": w, "height": h, "deviceScaleFactor": 1,
                       "mobile": False})
        time.sleep(1.0)

    def tab(self, name, wait=1.5):
        self.ev("document.querySelector('[data-tab=\"%s\"]').click();"
                " window.scrollTo(0, 0);" % name)
        time.sleep(wait)

    def check(self, name, status, detail):
        self.results.append({"name": name, "status": status, "detail": detail})
        print("[%s] %s: %s" % (status, name, json.dumps(detail, ensure_ascii=False)),
              flush=True)


def banner_spike_count(t, where):
    return t.ev("Array.from(document.querySelectorAll('%s .notice'))"
                ".filter(function(n){return n.textContent.indexOf('用量突增') >= 0;})"
                ".length" % where)


def main():
    url = None
    for a in sys.argv[1:]:
        if a.startswith("--url="):
            url = a.split("=", 1)[1]
    chc = load_chc()
    server_proc = None
    if url is None:
        port = chc.free_port()
        server_proc = subprocess.Popen(
            [sys.executable, os.path.join(HERE, "serve_fixed.py"), str(port)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        url = "http://127.0.0.1:%d/console.html" % port
        for _ in range(50):
            time.sleep(0.2)
            try:
                import urllib.request
                with urllib.request.urlopen(url, timeout=2) as r:
                    if r.status == 200:
                        break
            except Exception:
                pass
    proc = None
    profile = None
    cdp = None
    try:
        attempts = []
        for chrome_path in chc.discover_browsers():
            prof = tempfile.mkdtemp(prefix="chrome-393-test-")
            pr = None
            cc = None
            try:
                pr = chc.launch_chrome(chrome_path, PORT, prof, None)
                if chc.wait_for_devtools(PORT, timeout=30):
                    targets = chc.http_get_json("http://127.0.0.1:%d/json/list" % PORT)
                    page = next(t for t in targets if t.get("type") == "page")
                    cc = chc.CDP(page["webSocketDebuggerUrl"], timeout=60)
                    cc.call("Runtime.enable")
                    cc.call("Page.enable")
                    cc.call("Page.navigate", {"url": url})
                    ok = False
                    for _ in range(60):
                        time.sleep(0.5)
                        try:
                            if cc.eval_js("location.href").startswith("chrome-error://"):
                                break
                            if cc.eval_js(
                                    "document.readyState === 'complete' && "
                                    "document.querySelectorAll('[data-tab]').length > 0 && "
                                    "(document.getElementById('kpis')||{textContent:''})"
                                    ".textContent.trim().length > 0"):
                                ok = True
                                break
                        except Exception:
                            pass
                if ok:
                    proc, profile, cdp = pr, prof, cc
                    print("browser: %s" % chrome_path, flush=True)
                    break
                attempts.append("%s: 未就绪或导航被拦" % chrome_path)
            except Exception as e:
                attempts.append("%s: %s" % (chrome_path, e))
            if cc is not None:
                try:
                    cc.close()
                except Exception:
                    pass
            if pr is not None:
                try:
                    pr.kill()
                except Exception:
                    pass
                try:
                    pr.wait(timeout=5)
                except Exception:
                    pass
            import shutil
            shutil.rmtree(prof, ignore_errors=True)
        if cdp is None:
            print("FAIL: console 未就绪；%s" % "; ".join(attempts))
            return 1
        t = Tester(cdp)
        time.sleep(2.0)

        # ① 最大宽度约束：3840 下页面宽 2560 居中；2560/1600 不受影响
        t.viewport(3840, 2160)
        t.tab("overview")
        w3840 = t.ev("Math.round(document.querySelector('[data-pane=\"overview\"]').getBoundingClientRect().width)")
        ml = t.ev("Math.round(document.querySelector('[data-pane=\"overview\"]').getBoundingClientRect().left)")
        t.check("max-width-3840", "PASS" if w3840 == 2560 else "FAIL",
                {"pageW": w3840, "left": ml, "expectW": 2560})
        t.viewport(2560, 1440)
        t.tab("overview")
        w2560 = t.ev("Math.round(document.querySelector('[data-pane=\"overview\"]').getBoundingClientRect().width)")
        t.check("max-width-2560-unchanged", "PASS" if w2560 == 2264 else "FAIL",
                {"pageW": w2560, "expectW": 2264})
        t.viewport(1600, 900)
        t.tab("overview")
        w1600 = t.ev("Math.round(document.querySelector('[data-pane=\"overview\"]').getBoundingClientRect().width)")
        t.check("max-width-1600-unchanged", "PASS" if w1600 == 1312 else "FAIL",
                {"pageW": w1600, "expectW": 1312})

        # ② 成员网格 2560 下 4 卡同行（#2）
        t.viewport(2560, 1440)
        t.tab("overview")
        rows = t.ev("(function(){var r={};Array.from(document.getElementById('agents').children).forEach(function(c){var y=Math.round(c.getBoundingClientRect().top);r[y]=(r[y]||0)+1;});return r;})()")
        t.check("member-grid-2560-one-row", "PASS" if list(rows.values()) == [4] else "FAIL",
                {"rows": rows})

        # ③ 横幅冷色调（#28）：警告级横幅钢蓝，严重级保持红色
        t.viewport(3840, 2160)
        t.tab("overview")
        warn_bg = t.ev("(function(){var n=document.querySelector('#alertbar .notice--warning');return n?getComputedStyle(n).backgroundColor+'|'+getComputedStyle(n).borderLeftColor:null;})()")
        t.check("banner-cold-tone", "PASS" if warn_bg == "rgba(63, 97, 136, 0.09)|rgb(63, 97, 136)" else "FAIL",
                {"warningBannerBg": warn_bg, "expect": "rgba(63, 97, 136, 0.09)|rgb(63, 97, 136)"})
        crit_bg = t.ev("(function(){var n=document.querySelector('#alertbar .notice--critical');return n?getComputedStyle(n).backgroundColor+'|'+getComputedStyle(n).borderLeftColor:null;})()")
        if crit_bg is None:
            t.check("banner-critical-stays-red", "SKIP", {"detail": "当前无严重级告警，未覆盖"})
        else:
            t.check("banner-critical-stays-red", "PASS" if crit_bg == "rgba(172, 75, 62, 0.11)|rgb(172, 75, 62)" else "FAIL",
                    {"criticalBannerBg": crit_bg, "expect": "rgba(172, 75, 62, 0.11)|rgb(172, 75, 62)"})

        # ④ 用量页告警单处（#23）：用量页横幅里用量突增 0 条、突增卡片 2 条；
        #    每条突增告警在用量页全文只出现一次；切回总览横幅恢复
        t.tab("usage")
        b_spike = banner_spike_count(t, "#alertbar")
        s_spike = banner_spike_count(t, "#usage-spike")
        once = t.ev("(function(){var txt=document.querySelector('[data-pane=\"usage\"]').innerText;var a=(txt.match(/用量突增：worker-02/g)||[]).length;var b=(txt.match(/用量突增：worker-01/g)||[]).length;return {w02:a,w01:b};})()")
        t.check("usage-spike-single-place", "PASS" if (b_spike == 0 and s_spike == 2 and once == {"w02": 1, "w01": 1}) else "FAIL",
                {"bannerSpikes": b_spike, "cardSpikes": s_spike, "occurrences": once})
        t.tab("overview")
        b_back = banner_spike_count(t, "#alertbar")
        t.check("banner-restored-off-usage", "PASS" if b_back == 2 else "FAIL",
                {"bannerSpikesOnOverview": b_back})

        # ⑤ 用量台账进度条（与台账动态取值，不写死数值：台账一更新写死断言就误红）
        t.tab("usage")
        meters = t.ev("Array.from(document.querySelectorAll('#usage .meter>i')).map(function(e){return e.style.width;})")
        _usage = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "console", "usage.json")))
        _expected = ["%s%%" % m["week_pct"] for m in _usage["members"]]
        t.check("usage-progress-bars", "PASS" if meters == _expected else "FAIL",
                {"meters": meters, "expected": _expected})

        # ⑥ 历史曲线无数据时卡片收起（#22）
        hidden = t.ev("(function(){var c=document.getElementById('usage-chart');return c?c.closest('.panel').style.display==='none':null;})()")
        canvas_gone = t.ev("document.getElementById('usage-chart').closest('.panel').offsetParent===null")
        t.check("usage-chart-collapsed-when-empty", "PASS" if (hidden and canvas_gone) else "FAIL",
                {"panelDisplayNone": hidden, "notVisible": canvas_gone})

        # ⑦ 空态有设计
        t.tab("project")
        proj = t.ev("(function(){var e=document.querySelector('[data-pane=\"project\"] .empty-state');if(!e)return null;return {icon:e.querySelector('.empty-state__icon').textContent,title:e.querySelector('.empty-state__title').textContent,btns:Array.from(e.querySelectorAll('[data-goto]')).map(function(b){return b.dataset.goto;})};})()")
        t.check("project-empty-state", "PASS" if (proj and proj["btns"] == ["outputs", "workspace"]) else "FAIL",
                {"emptyState": proj})
        # 点空态入口应跳到产出库
        t.ev("document.querySelector('[data-pane=\"project\"] .empty-state [data-goto=\"outputs\"]').click();")
        time.sleep(1.0)
        cur = t.ev("document.querySelector('.page.is-active').dataset.pane")
        t.check("project-empty-goto-outputs", "PASS" if cur == "outputs" else "FAIL",
                {"activePane": cur})
        # 待审区：搜一个不存在的词，空态出现；清空后恢复
        t.tab("review")
        t.ev("var q=document.getElementById('review-q');q.value='不存在的待审zzz';q.dispatchEvent(new Event('input',{bubbles:true}));")
        time.sleep(1.0)
        rv = t.ev("(function(){var e=document.querySelector('[data-pane=\"review\"] .empty-state');if(!e)return null;return {title:e.querySelector('.empty-state__title').textContent,btns:Array.from(e.querySelectorAll('[data-goto]')).map(function(b){return b.dataset.goto;})};})()")
        t.check("review-empty-state", "PASS" if (rv and rv["title"] == "暂无待审任务" and rv["btns"] == ["outputs", "board"]) else "FAIL",
                {"emptyState": rv})
        t.ev("var q=document.getElementById('review-q');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));")
        time.sleep(1.0)
        pend = t.ev("document.querySelectorAll('#review-pending .review-card').length")
        t.check("review-filter-cleared-restores", "PASS" if pend >= 1 else "FAIL",
                {"pendingCards": pend})

        # ⑧ 看板三列独立滚动（#12）
        t.viewport(3840, 2160)
        t.tab("board")
        cols = t.ev("Array.from(document.querySelectorAll('.board-column')).map(function(c){return {sh:c.scrollHeight,ch:c.clientHeight};})")
        done_scroll = cols[2]["sh"] > cols[2]["ch"] + 1
        t.check("board-done-column-scrolls", "PASS" if done_scroll else "FAIL",
                {"columns": cols})
        # 把已完成列滚到底，排队/进行中列仍在视口内
        vis = t.ev("(function(){var d=document.querySelectorAll('.board-column')[2];d.scrollTop=d.scrollHeight;var q=document.querySelectorAll('.board-column')[0].getBoundingClientRect();var c=document.querySelectorAll('.board-column')[1].getBoundingClientRect();return {qTop:Math.round(q.top),qBottom:Math.round(q.bottom),cTop:Math.round(c.top),innerH:window.innerHeight};})()")
        t.check("board-columns-stay-visible", "PASS" if (vis["qBottom"] <= vis["innerH"] and vis["cTop"] >= 0) else "FAIL",
                vis)

        # ⑨ 工作区预览区加高且吸顶（#20）
        t.viewport(3840, 2160)
        t.tab("workspace")
        ph = t.ev("Math.round(document.getElementById('preview').getBoundingClientRect().height)")
        top0 = t.ev("Math.round(document.getElementById('preview').getBoundingClientRect().top)")
        t.ev("document.querySelector('.content').scrollTop = 800;")
        time.sleep(0.8)
        top1 = t.ev("Math.round(document.getElementById('preview').getBoundingClientRect().top)")
        t.ev("document.querySelector('.content').scrollTop = 0;")
        # 吸顶判定：滚 800 后预览框应停在视口顶部附近（56 顶栏 + 24 吸顶 ≈ 80），
        # 而不是跟着滚出视口（未吸顶时会到 topBefore-800 < 0）。top0 取决于预览框上方
        # 内容高度（随工作区文件数变化），不以 top0-top1 的差值断言。
        sticky = ph >= 300 and 0 <= top1 < 200 and top1 > top0 - 800
        t.check("workspace-preview-tall-sticky", "PASS" if sticky else "FAIL",
                {"previewH": ph, "topBefore": top0, "topAfterScroll800": top1})

        # ⑩ 高度门（1600x900）
        t.viewport(1600, 900)
        heights = {}
        for tab in ["overview", "alerts", "audit", "board", "review", "inbox",
                    "project", "outputs", "workspace", "usage", "diagnosis"]:
            t.tab(tab, wait=0.8)
            heights[tab] = t.ev("document.documentElement.scrollHeight")
        bad = {k: v for k, v in heights.items()
               if v > HEIGHT_LIMIT.get(k, 1350)}
        t.check("height-gate-1600x900", "PASS" if not bad else "FAIL",
                {"heights": heights, "overLimit": bad})

        fails = [r for r in t.results if r["status"] == "FAIL"]
        skips = [r for r in t.results if r["status"] == "SKIP"]
        print("summary: %d checks, %d PASS, %d FAIL, %d SKIP"
              % (len(t.results), len(t.results) - len(fails) - len(skips),
                 len(fails), len(skips)))
        with open(os.path.join(HERE, "test_p1p2fix-results.json"), "w") as f:
            json.dump({"results": t.results,
                       "summary": {"total": len(t.results),
                                   "fail": len(fails),
                                   "skip": len(skips)}},
                      f, ensure_ascii=False, indent=2)
        return 1 if fails else 0
    finally:
        if cdp is not None:
            try:
                cdp.close()
            except Exception:
                pass
        if proc is not None:
            try:
                proc.kill()
            except Exception:
                pass
            try:
                proc.wait(timeout=5)
            except Exception:
                pass
        if profile is not None:
            import shutil
            shutil.rmtree(profile, ignore_errors=True)
        if server_proc is not None:
            server_proc.terminate()
            try:
                server_proc.wait(timeout=5)
            except Exception:
                server_proc.kill()


if __name__ == "__main__":
    sys.exit(main())
