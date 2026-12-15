#!/usr/bin/env python3
"""任务 #408 行为实测：本地桩服务 + 无头 Chromium，真实触发头像上传校验。

跑法：python3 tests/behavior_408.py
  （从 ~/workspace/muse-fleet/work-408/ 下运行；自动起两个本地桩服务，
  分别供基线 console-v39-fix401.html 与修复后 console-v40-fix408.html，
  跑完杀掉桩服务与浏览器。不连现网、不写现网。）
做法：在成员详情页（worker-02）用 DataTransfer 往 #avatar-file 塞文件、
点“上传头像”，读 #avatar-msg，再等 14 秒（跨过一次 10 秒主刷新）
复读；逐项断言。基线先跑同一超限场景作阴性对照（应被清掉），
证明测试本身能检出该 bug。
固定 HTML 通过后才跑基线对照；结果写入 tests/behavior_408_results.json；
退出码 0 = 全部通过。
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
try:
    import console_height_check as chc  # noqa: E402
except ImportError:
    chc = None  # 静态模式不需要浏览器工具；浏览器模式缺它时明确报错

BASE_PORT = 18721
FIXED_PORT = 18722
WAIT_REFRESH = 14  # 秒：跨过一次 10 秒主刷新

OVER_MSG = '图片超过 10MB（已选 11.0MB），请换一张更小的图片'
TYPE_MSG = '请选择图片文件（png/jpg/webp/gif），当前文件不是图片'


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


class Page:
    """一个无头 Chromium 页（复用 console_height_check 的 CDP 工具）。"""

    def __init__(self, url):
        self.proc = None
        self.cdp = None
        self.url = url
        candidates = chc.discover_browsers()
        last_err = '未找到 Chromium'
        for chrome_path in candidates:
            if not (os.path.isfile(chrome_path) and os.access(chrome_path, os.X_OK)):
                continue
            port = chc.free_port()
            profile = tempfile.mkdtemp(prefix="chrome-408-behavior-")
            try:
                self.proc = chc.launch_chrome(chrome_path, port, profile, None)
                ws_url = chc.wait_for_devtools(port)
                if not ws_url:
                    last_err = f"{chrome_path}：DevTools 未起"
                    continue
                self.cdp = chc.CDP(ws_url)
                self.cdp.call("Page.enable")
                self.cdp.call("Emulation.setDeviceMetricsOverride",
                             {"width": 1600, "height": 900,
                              "deviceScaleFactor": 1, "mobile": False})
                self.cdp.call("Page.navigate", {"url": url})
                deadline = time.time() + 15
                while time.time() < deadline:
                    try:
                        if self.cdp.eval_js("document.readyState") == "complete":
                            break
                    except chc.CannotRun:
                        pass
                    time.sleep(0.3)
                time.sleep(2.0)  # 等首轮 /api/state 渲染
                href = self.cdp.eval_js("location.href")
                if href.startswith("chrome-error://"):
                    last_err = f"{chrome_path}：导航被拦（chrome-error 页）"
                    self._kill()
                    continue
                if not self.cdp.eval_js("typeof openMemberDetail === 'function'"):
                    last_err = f"{chrome_path}：页面 JS 未加载（openMemberDetail 不存在）"
                    self._kill()
                    continue
                return
            except chc.CannotRun as e:
                last_err = f"{chrome_path}：{e}"
                self._kill()
        raise RuntimeError(last_err)

    def _kill(self):
        try:
            if self.cdp is not None:
                self.cdp.close()
        except Exception:
            pass
        self.cdp = None
        if self.proc is not None:
            try:
                self.proc.kill()
            except Exception:
                pass
            try:
                self.proc.wait(timeout=5)
            except Exception:
                pass
            self.proc = None

    def close(self):
        self._kill()

    def eval(self, js):
        return self.cdp.eval_js(js)

    def open_member(self, name='worker-02'):
        self.eval(
            f"(function(){{try{{openMemberDetail('{name}');return true}}"
            "catch(e){return 'err:'+e.message}})()")
        deadline = time.time() + 10
        while time.time() < deadline:
            try:
                if self.eval("!!document.getElementById('avatar-file')"):
                    return True
            except chc.CannotRun:
                pass
            time.sleep(0.3)
        return False

    def msg(self):
        return self.eval(
            "(document.getElementById('avatar-msg')||{}).textContent || ''")

    def counts(self):
        return self.eval(
            "JSON.stringify({msg: document.querySelectorAll('#avatar-msg').length,"
            " x: document.querySelectorAll('#avatar-msg-x').length})")

    def set_file_and_upload(self, fname, size, ftype):
        """往 #avatar-file 塞一个指定大小/类型的文件并点上传，返回塞入的文件数。"""
        js = (
            "(function(){"
            "const input=document.getElementById('avatar-file');"
            "if(!input) return -1;"
            "const dt=new DataTransfer();"
            f"dt.items.add(new File([new ArrayBuffer({size})], '{fname}', {{type:'{ftype}'}}));"
            "input.files=dt.files;"
            "input.dispatchEvent(new Event('change',{bubbles:true}));"
            "document.getElementById('avatar-upload').click();"
            "return input.files.length;})()")
        return self.eval(js)

    def click_close(self):
        return self.eval(
            "(function(){const b=document.getElementById('avatar-msg-x');"
            "if(!b) return false; b.click(); return true})()")


def run_fixed():
    """修复后页：超限、类型错误、手动关闭、成功提示不受影响。"""
    checks = []
    page = Page(f"http://127.0.0.1:{FIXED_PORT}/")
    try:
        assert page.open_member(), '成员详情未打开（#avatar-file 未出现）'
        # A 超限：触发 → 主刷新后仍在、内容一致、只出现一次
        n = page.set_file_and_upload('big.png', 11 * 1024 * 1024, 'image/png')
        before = page.msg()
        time.sleep(WAIT_REFRESH)
        after1 = page.msg()
        time.sleep(WAIT_REFRESH)
        after2 = page.msg()
        cnt = json.loads(page.counts())
        checks.append(('A 超限提示主刷新后仍在（两次刷新后内容一致、只出现一次）',
                       n == 1 and msg_core(before) == OVER_MSG and msg_core(after1) == OVER_MSG
                       and msg_core(after2) == OVER_MSG
                       and cnt == {'msg': 1, 'x': 1},
                       f"触发前={before!r} 刷新后1={after1!r} 刷新后2={after2!r} counts={cnt}"))
        # B 类型错误：触发 → 主刷新后仍在、内容一致
        n = page.set_file_and_upload('note.txt', 100, 'text/plain')
        before = page.msg()
        time.sleep(WAIT_REFRESH)
        after = page.msg()
        checks.append(('B 类型错误提示主刷新后仍在',
                       n == 1 and msg_core(before) == TYPE_MSG and msg_core(after) == TYPE_MSG,
                       f"触发前={before!r} 刷新后={after!r}"))
        # C 手动关闭：点 × → 消失；再过一次主刷新仍消失
        clicked = page.click_close()
        closed_now = page.msg()
        time.sleep(WAIT_REFRESH)
        closed_after = page.msg()
        cnt = json.loads(page.counts())
        checks.append(('C 提示可手动关闭且关闭后不再出现',
                       clicked and closed_now == '' and closed_after == ''
                       and cnt == {'msg': 1, 'x': 0},
                       f"点击={clicked} 关闭后={closed_now!r} 刷新后={closed_after!r} counts={cnt}"))
        # D 成功提示不受影响：合法小图上传成功 → 提示不粘滞
        n = page.set_file_and_upload('ok.png', 4, 'image/png')
        time.sleep(3)
        succ_now = page.msg()
        time.sleep(WAIT_REFRESH)
        succ_after = page.msg()
        checks.append(('D 正常成功提示不受影响（不粘滞，刷新后仍为空）',
                       n == 1 and succ_now == '' and succ_after == '',
                       f"成功后3秒={succ_now!r} 刷新后={succ_after!r}"))
    finally:
        page.close()
    return checks


def run_baseline_control():
    """基线阴性对照：同一超限场景，主刷新后提示应被清掉。"""
    page = Page(f"http://127.0.0.1:{BASE_PORT}/")
    try:
        assert page.open_member(), '成员详情未打开（#avatar-file 未出现）'
        n = page.set_file_and_upload('big.png', 11 * 1024 * 1024, 'image/png')
        before = page.msg()
        time.sleep(WAIT_REFRESH)
        after = page.msg()
        ok = n == 1 and msg_core(before) == OVER_MSG and after == ''
        return ('E 基线阴性对照：超限提示在基线里会被主刷新清掉'
                '（证明本测试能检出该 bug）',
                ok, f"触发前={before!r} 刷新后={after!r}")
    finally:
        page.close()


def msg_core(text):
    # 现行版提示带 ✕ 前缀（setUploadStatus），规格是核心文案不变
    return text[2:] if text.startswith('✕ ') else text


def run_static(html_path):
    # 无浏览器时的规格静态核对：阈值/类型/文案/粘滞保存/关闭按钮。
    # 这是降级证据，不冒充浏览器行为实测（报告须明说）。
    src = open(html_path, encoding='utf-8').read()
    checks = []
    def add(name, ok, detail=''):
        checks.append((name, bool(ok), detail))
    add('阈值恰为 10MiB 且用 >（恰等于不超限）',
        'MAX_UPLOAD_BYTES = 10 * 1024 * 1024' in src
        and 'f.size > MAX_UPLOAD_BYTES' in src
        and 'f.size >= MAX_UPLOAD_BYTES' not in src)
    add('超限文案含已选 MB 数与换小图指引',
        '图片超过 10MB（已选 ' in src and '请换一张更小的图片' in src)
    add('类型校验认 image/* 或 png/jpg/webp/gif 扩展名（双否才拒）',
        r"/^image\//.test(f.type" in src
        and r'/\.(png|jpe?g|webp|gif)$/i' in src
        and '请选择图片文件（png/jpg/webp/gif），当前文件不是图片' in src)
    add('负面：未选文件明确拒绝', '请先选择图片文件' in src)
    add('错误提示按成员保存、重渲染恢复（主刷新不清除）',
        'avatarMsgName === who' in src and 'avatarMsgText' in src
        and 'id="avatar-msg"' in src)
    add('关闭按钮只随保存的提示出现', 'id="avatar-msg-x"' in src)
    add('文件选择器限定图片', 'id="avatar-file" accept="image/*"' in src)
    add('边界：11MiB 显示 11.0MB 的换算口径为 MiB',
        '(f.size / 1048576).toFixed(1)' in src
        and f"{11*1024*1024/1048576:.1f}" == '11.0')
    return checks


def main():
    if '--static' in sys.argv:
        html = os.environ.get('BEHAVIOR408_FIXED_HTML',
                              os.path.join(ROOT, 'console', 'console.html'))
        checks = run_static(html)
        for name, ok, detail in checks:
            print(f"{'PASS' if ok else 'FAIL'} {name} {detail}")
        print(f"static {sum(1 for c in checks if c[1])}/{len(checks)}")
        return 0 if all(c[1] for c in checks) else 1
    if chc is None:
        print('FAIL 浏览器模式缺 console_height_check；可用 --static 降级核对')
        return 1
    base_html = os.environ.get('BEHAVIOR408_BASE_HTML', '')
    fixed_html = os.environ.get('BEHAVIOR408_FIXED_HTML',
                                os.path.join(ROOT, 'console', 'console.html'))
    stubs = [start_stub(fixed_html, FIXED_PORT)]
    if base_html:
        stubs.append(start_stub(base_html, BASE_PORT))
    result = {"checks": [], "pass": False}
    try:
        for port in ([BASE_PORT] if base_html else []) + [FIXED_PORT]:
            if not wait_http(port):
                print(f"FAIL 桩服务未在 15 秒内起来：{port}")
                return 1
        for name, ok, detail in run_fixed():
            result["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
            print(f"{'PASS' if ok else 'FAIL'} {name} {detail}")
        if base_html:
            name, ok, detail = run_baseline_control()
            result["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
            print(f"{'PASS' if ok else 'FAIL'} {name} {detail}")
        else:
            print('SKIP 基线对照：未给 BEHAVIOR408_BASE_HTML，不冒充已跑')
        result["pass"] = all(c["ok"] for c in result["checks"])
        return 0 if result["pass"] else 1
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
        with open(os.path.join(HERE, "behavior_408_results.json"),
                  "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    sys.exit(main())
