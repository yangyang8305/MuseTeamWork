#!/usr/bin/env python3
"""任务 #389 P0 修复桩测试：对本地服务的修复后 console 文件跑无头浏览器断言。

覆盖验收门：① 390 导航可滚＋滚动提示 ② 390 表格可滚、末列可达
③ 1600 告警“次数”列单行 ④ 1600“清除”列完整可见 ⑤ 1600 看板进行中列宽
⑥ 高度门（总览≤1080px、其余≤1350px，1600x900）⑦ 390 收件箱消息头不折行
⑧ 390 告警横幅行距放开 ⑨ 390 看板卡片标题/领取时间不截断。
桩：本地 serve_fixed.py 供修复文件、/api 反代现网（只读），不部署、不改现网。
用法：python3 test_p0fix.py [--url http://127.0.0.1:PORT/console.html]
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
CHROME = "/opt/meta-chromium/chrome"
PORT = 9323
TABS = ["overview", "alerts", "audit", "board", "review", "inbox",
        "project", "outputs", "workspace", "usage", "diagnosis"]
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
    try:
        # 浏览器候选：按 console_height_check.py 的发现顺序逐个尝试；
        # 本机版 chrome 会拦 127.0.0.1 导航（chrome-error），此时换 headless-shell。
        proc = None
        profile = None
        cdp = None
        attempts = []
        for chrome_path in chc.discover_browsers():
            prof = tempfile.mkdtemp(prefix="chrome-389-test-")
            pr = None
            cc = None
            ok = False
            try:
                pr = chc.launch_chrome(chrome_path, PORT, prof, None)
                if chc.wait_for_devtools(PORT, timeout=30):
                    targets = chc.http_get_json("http://127.0.0.1:%d/json/list" % PORT)
                    page = next(t for t in targets if t.get("type") == "page")
                    cc = chc.CDP(page["webSocketDebuggerUrl"], timeout=60)
                    cc.call("Runtime.enable")
                    cc.call("Page.enable")
                    cc.call("Page.navigate", {"url": url})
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
            print("ERROR: console did not become ready; attempts: %s" % attempts,
                  file=sys.stderr)
            return 2
        time.sleep(2.0)
        t = Tester(cdp)
        # 前置：确认测的是修复后文件（updateNavHint 只存在于修复版）
        is_fixed = bool(cdp.eval_js(
            "document.documentElement.outerHTML.indexOf('updateNavHint') >= 0"))
        t.check("setup-fixed-file", "PASS" if is_fixed else "FAIL",
                {"updateNavHint_present": is_fixed, "url": url})
        if not is_fixed:
            return 1

        # 1. 390 导航可滚＋滚动提示
        t.viewport(390, 844)
        nav0 = t.ev(
            "(function(){var n=document.getElementById('nav-list');"
            "if(!n)return {err:'no nav-list'};"
            "return {sw:n.scrollWidth,cw:n.clientWidth,"
            "scrollable:n.scrollWidth>n.clientWidth+1,"
            "hint:n.classList.contains('is-scrollable'),"
            "atEnd:n.classList.contains('is-at-end'),"
            "scrollLeft:n.scrollLeft};})()")
        t.ev("document.getElementById('nav-list').scrollLeft="
             "document.getElementById('nav-list').scrollWidth;")
        time.sleep(0.5)
        nav1 = t.ev(
            "(function(){var n=document.getElementById('nav-list');"
            "var last=document.querySelector('[data-tab=\"diagnosis\"]');"
            "var r=last.getBoundingClientRect(), nr=n.getBoundingClientRect();"
            "return {atEnd:n.classList.contains('is-at-end'),"
            "hint:n.classList.contains('is-scrollable'),"
            "lastRight:r.right,navRight:nr.right,"
            "lastVisible:r.right<=nr.right+1};})()")
        t.check("nav-scrollable-390",
                "PASS" if (nav0.get("scrollable") and nav0.get("hint")
                           and nav1.get("lastVisible")) else "FAIL",
                {"at_start": nav0, "at_end": nav1})

        # 2. 390 表格可滚、末列可达（告警/审计/诊断）
        for tab in ("alerts", "audit", "diagnosis"):
            t.tab(tab)
            r = t.ev(
                "(function(){var p=document.querySelector('[data-pane=\"%s\"]');"
                "var out=[];"
                "p.querySelectorAll('.table-scroll').forEach(function(sc){"
                "var tb=sc.querySelector('table');"
                "if(!tb||!tb.querySelectorAll('tbody tr, tr').length)return;"
                "var ths=sc.querySelectorAll('th');"
                "if(!ths.length)return;"
                "sc.scrollLeft=sc.scrollWidth;"
                "var last=ths[ths.length-1];"
                "var tr=sc.getBoundingClientRect(),"
                "lr=last.getBoundingClientRect();"
                "out.push({cols:ths.length,sw:sc.scrollWidth,cw:sc.clientWidth,"
                "scrollable:sc.scrollWidth>sc.clientWidth+1,"
                "lastCol:last.textContent.trim(),"
                "lastVisible:lr.right<=tr.right+1});});"
                "return out;})()" % tab)
            if not r:
                t.check("table-scrollable-390-" + tab, "SKIP",
                        {"reason": "no data table with rows on this tab"})
            else:
                ok = all(x["scrollable"] and x["lastVisible"] for x in r)
                t.check("table-scrollable-390-" + tab,
                        "PASS" if ok else "FAIL", {"tables": r})

        # 3. 1600 告警“次数”列单行
        t.viewport(1600, 900)
        t.tab("alerts")
        c = t.ev(
            "(function(){var cells=document.querySelectorAll("
            "'[data-pane=\"alerts\"] td.num');"
            "if(!cells.length)return {err:'no td.num (no alert rows)'};"
            "var cell=cells[0];var cs=getComputedStyle(cell);"
            "var rg=document.createRange();rg.selectNodeContents(cell);"
            "return {n:cells.length,h:cell.offsetHeight,"
            "lineH:parseFloat(cs.lineHeight),"
            "rects:rg.getClientRects().length,"
            "text:cell.textContent.trim()};})()")
        if "err" in c:
            t.check("counts-single-line-1600", "SKIP", c)
        else:
            ok = c["rects"] == 1 and c["h"] <= c["lineH"] + 16
            t.check("counts-single-line-1600", "PASS" if ok else "FAIL", c)

        # 4. 1600“清除”列完整可见
        cl = t.ev(
            "(function(){var p=document.querySelector('[data-pane=\"alerts\"]');"
            "var ths=Array.from(p.querySelectorAll('th')).filter(function(x){"
            "return x.textContent.trim()==='清除';});"
            "if(!ths.length)return {err:'no 清除 th (no history rows)'};"
            "var th=ths[0];var sc=th.closest('.table-scroll');"
            "sc.scrollLeft=sc.scrollWidth;"
            "var tr=sc.getBoundingClientRect(),r=th.getBoundingClientRect();"
            "return {scrollable:sc.scrollWidth>sc.clientWidth+1,"
            "visible:r.right<=tr.right+1,"
            "thRight:Math.round(r.right),contRight:Math.round(tr.right)};})()")
        if "err" in cl:
            t.check("clear-col-visible-1600", "SKIP", cl)
        else:
            t.check("clear-col-visible-1600",
                    "PASS" if cl["visible"] else "FAIL", cl)

        # 5. 1600 看板进行中列宽
        t.tab("board")
        b = t.ev(
            "(function(){var c=document.getElementById('col-c');"
            "if(!c)return {err:'no col-c'};"
            "var col=c.closest('.board-column');"
            "var r=col.getBoundingClientRect();"
            "var layout=getComputedStyle("
            "document.querySelector('.board-layout')).gridTemplateColumns;"
            "var titles=Array.from(c.querySelectorAll('.task-card__title .t'));"
            "var worst=null;"
            "titles.forEach(function(el){var cs=getComputedStyle(el);"
            "var lh=parseFloat(cs.lineHeight)||20;"
            "var lines=Math.max(1,Math.round(el.offsetHeight/lh));"
            "if(!worst||lines>worst.lines)worst={lines:lines,"
            "w:Math.round(el.getBoundingClientRect().width),"
            "text:el.textContent.slice(0,24)};});"
            "return {colW:Math.round(r.width),layoutTracks:layout.split(' ').length,"
            "cards:titles.length,worst:worst};})()")
        if "err" in b:
            t.check("board-col-width-1600", "SKIP", b)
        else:
            ok = b["colW"] >= 320 and (not b["worst"] or b["worst"]["lines"] <= 3)
            t.check("board-col-width-1600", "PASS" if ok else "FAIL", b)

        # 6. 高度门 1600x900（与 console_height_check.py 同阈值）
        heights = {}
        for tab in TABS:
            t.tab(tab, wait=0.6)
            heights[tab] = t.ev("document.documentElement.scrollHeight")
        over = {k: v for k, v in heights.items()
                if v > HEIGHT_LIMIT.get(k, 1350)}
        t.check("height-gates-1600",
                "PASS" if not over else "FAIL",
                {"heights": heights, "over_limit": over})

        # 7. 390 收件箱消息头不折行（冒号不单独成行）
        t.viewport(390, 844)
        t.tab("inbox")
        ib = t.ev(
            "(function(){var heads=document.querySelectorAll("
            "'#inbox .line-item .msg-head');"
            "if(!heads.length)return {err:'no msg-head (no messages)'};"
            "var bad=[];"
            "heads.forEach(function(h,i){var rs=h.getClientRects();"
            "var item=h.closest('.line-item').getBoundingClientRect();"
            "if(rs.length!==1)bad.push({i:i,rects:rs.length});"
            "if(h.scrollWidth>h.clientWidth+1)"
            "bad.push({i:i,overflow:h.scrollWidth-h.clientWidth});"
            "if(rs.length&&rs[0].right>item.right+1)"
            "bad.push({i:i,overRight:true});});"
            "return {n:heads.length,bad:bad};})()")
        if "err" in ib:
            t.check("inbox-head-nowrap-390", "SKIP", ib)
        else:
            t.check("inbox-head-nowrap-390",
                    "PASS" if not ib["bad"] else "FAIL", ib)

        # 8. 390 告警横幅行距放开（合成元素测 CSS，不依赖实时告警数据）
        bn = t.ev(
            "(function(){var d=document.createElement('div');"
            "d.className='notice';d.textContent='x';"
            "d.style.position='absolute';d.style.visibility='hidden';"
            "document.body.appendChild(d);"
            "var cs=getComputedStyle(d);"
            "var out={lineHeight:cs.lineHeight,fontSize:cs.fontSize,"
            "ratio:parseFloat(cs.lineHeight)/parseFloat(cs.fontSize)};"
            "d.remove();return out;})()")
        t.check("banner-line-height-390",
                "PASS" if bn["ratio"] >= 1.6 else "FAIL", bn)

        # 9. 390 看板卡片标题/领取时间不截断
        t.tab("board")
        bd = t.ev(
            "(function(){var de=document.documentElement;"
            "var metas=Array.from(document.querySelectorAll("
            "'[data-pane=\"board\"] .task-card__meta span'));"
            "var bad=[];"
            "metas.forEach(function(s,i){"
            "if(s.scrollWidth>s.clientWidth+1)"
            "bad.push({i:i,over:s.scrollWidth-s.clientWidth});});"
            "var titles=Array.from(document.querySelectorAll("
            "'[data-pane=\"board\"] .task-card__title .t'));"
            "titles.forEach(function(el,i){"
            "var card=el.closest('.task-card').getBoundingClientRect();"
            "var r=el.getBoundingClientRect();"
            "if(r.right>card.right+1)"
            "bad.push({i:'title'+i,over:Math.round(r.right-card.right)});});"
            "return {docScrollW:de.scrollWidth,innerW:window.innerWidth,"
            "pageOverflow:de.scrollWidth>window.innerWidth+1,"
            "metas:metas.length,titles:titles.length,bad:bad};})()")
        if not bd["metas"] and not bd["titles"]:
            t.check("board-no-truncation-390", "SKIP",
                    {"reason": "no board cards rendered", "detail": bd})
        else:
            t.check("board-no-truncation-390",
                    "PASS" if (not bd["pageOverflow"] and not bd["bad"])
                    else "FAIL", bd)

        n_pass = sum(1 for r in t.results if r["status"] == "PASS")
        n_fail = sum(1 for r in t.results if r["status"] == "FAIL")
        n_skip = sum(1 for r in t.results if r["status"] == "SKIP")
        print("SUMMARY: %d PASS, %d FAIL, %d SKIP / %d checks"
              % (n_pass, n_fail, n_skip, len(t.results)), flush=True)
        return 1 if n_fail else 0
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
        if server_proc is not None:
            server_proc.terminate()
            try:
                server_proc.wait(timeout=5)
            except Exception:
                server_proc.kill()
        import shutil
        if profile:
            shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
