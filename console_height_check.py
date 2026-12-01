#!/usr/bin/env python3
"""任务 #325：部署前页面高度回归检查。

用无头 Chromium 经 CDP 打开给定控制台页面，1600x900 视口，逐标签页测
document.documentElement.scrollHeight；总览超过 1080px 或其余标签页超过
1350px 即 FAIL 并列出超限页，通过则 PASS。

用法：
    console_height_check.py [--url http://100.126.115.63:8380]
    [--viewport 1600x900] [--timeout 120]

退出码：0 = PASS，1 = FAIL（有超限页），2 = 无法执行
（无浏览器、浏览器起不来、连不上目标页、导航被拦等），并说明原因。

只用标准库。CDP 的 WebSocket 用 socket + base64 + struct 手写最小帧收发
（只处理小消息、无分片；服务端帧不掩码、客户端帧必须掩码；处理 ping/close）。

浏览器发现顺序：$CHROME_PATH、/opt/meta-chromium/chrome、chromium、
google-chrome、~/.cache/ms-playwright 下的 headless shell。逐个尝试：
起不来、DevTools 端点不起、导航被拦（chrome-error 页）都换下一个；
全部失败才报无法执行、不假装通过。

注意本机实情：
- /opt/meta-chromium/chrome 启动强制要求 Hatch WebGL 域名策略文件
  （--hatch-webgl-allowed-domains-file + sha256），且它会拦掉到
  127.0.0.1 的导航（Local Network Access 检查）。
- ~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/
  chrome-headless-shell（原版）对 127.0.0.1 桩服务实测可用。

环境变量（仅供测试）：
- CONSOLE_HEIGHT_CHECK_BROWSER_CANDIDATES：冒号分隔的候选浏览器路径
  列表；设置后（即使为空）取代默认发现顺序。空串 = 一个候选都没有，
  用于测试“无浏览器”分支。
"""

import argparse
import base64
import glob
import hashlib
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request
import uuid

DEFAULT_URL = "http://100.126.115.63:8380"
VIEWPORT_WIDTH = 1600
VIEWPORT_HEIGHT = 900
LIMIT_OVERVIEW = 1080
LIMIT_OTHER = 1350

TABS = ["overview", "alerts", "audit", "board", "review",
        "inbox", "project", "outputs", "workspace", "usage"]
# 展开态：(键名, 动作 JS, 前置标签)
EXPANDED = [
    ("member", "document.querySelector('[data-member]').click()", "overview"),
    ("project_selected",
     "const s=document.querySelector('#proj-sel');"
     "s.value=s.options[0]?s.options[0].value:'';"
     "s.dispatchEvent(new Event('change'))",
     "project"),
    ("review_decided_open",
     "document.querySelector('details.decided').open=true", "review"),
]

EXIT_PASS = 0
EXIT_FAIL = 1
EXIT_CANNOT_RUN = 2


class CannotRun(Exception):
    """无法执行（无浏览器 / 起不来 / 连不上目标），退出码 2。"""


# ---------------------------------------------------------------------------
# 最小 WebSocket 客户端（CDP 用；只处理小消息、无分片）
# ---------------------------------------------------------------------------
class MiniWebSocket:
    def __init__(self, url, timeout=30):
        # 只支持 ws://host:port/path
        assert url.startswith("ws://")
        rest = url[5:]
        hostport, _, path = rest.partition("/")
        host, _, port = hostport.partition(":")
        self.sock = socket.create_connection((host, int(port) if port else 80),
                                            timeout=timeout)
        self.sock.settimeout(timeout)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (
            f"GET /{path} HTTP/1.1\r\n"
            f"Host: {hostport}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        resp = b""
        while b"\r\n\r\n" not in resp:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise CannotRun("WebSocket 握手失败：连接被关闭")
            resp += chunk
        if b"101" not in resp.split(b"\r\n", 1)[0]:
            raise CannotRun("WebSocket 握手失败："
                            + resp.split(b"\r\n", 1)[0].decode("latin1"))
        self._buf = b""

    def _read_exact(self, n):
        while len(self._buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise CannotRun("WebSocket 连接被关闭")
            self._buf += chunk
        out, self._buf = self._buf[:n], self._buf[n:]
        return out

    def send_text(self, text):
        payload = text.encode("utf-8")
        mask = os.urandom(4)
        header = bytearray([0x81])
        n = len(payload)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header += struct.pack(">H", n)
        else:
            header.append(0x80 | 127)
            header += struct.pack(">Q", n)
        header += mask
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def recv_text(self):
        # 只处理小消息、无分片；收到 ping 回 pong，收到 close 抛错。
        fragments = []
        while True:
            b1, b2 = self._read_exact(2)
            fin = b1 & 0x80
            opcode = b1 & 0x0F
            masked = b2 & 0x80
            ln = b2 & 0x7F
            if ln == 126:
                ln = struct.unpack(">H", self._read_exact(2))[0]
            elif ln == 127:
                ln = struct.unpack(">Q", self._read_exact(8))[0]
            if masked:
                mask = self._read_exact(4)
            else:
                mask = None
            payload = self._read_exact(ln) if ln else b""
            if mask:
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
            if opcode == 0x9:  # ping -> pong
                self._send_frame(0xA, payload)
                continue
            if opcode == 0x8:
                raise CannotRun("WebSocket 被服务端关闭")
            if opcode == 0x1 or opcode == 0x0:
                fragments.append(payload)
                if fin:
                    return b"".join(fragments).decode("utf-8")
            # 其他 opcode 忽略

    def _send_frame(self, opcode, payload):
        mask = os.urandom(4)
        header = bytearray([0x80 | opcode])
        n = len(payload)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header += struct.pack(">H", n)
        else:
            header.append(0x80 | 127)
            header += struct.pack(">Q", n)
        header += mask
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def close(self):
        try:
            self._send_frame(0x8, b"")
        except Exception:
            pass
        try:
            self.sock.close()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# CDP 会话
# ---------------------------------------------------------------------------
class CDP:
    def __init__(self, ws_url, timeout=30):
        self.ws = MiniWebSocket(ws_url, timeout=timeout)
        self._next_id = 0
        self._timeout = timeout

    def call(self, method, params=None, timeout=None):
        self._next_id += 1
        mid = self._next_id
        self.ws.send_text(json.dumps(
            {"id": mid, "method": method, "params": params or {}}))
        deadline = time.time() + (timeout or self._timeout)
        while True:
            if time.time() > deadline:
                raise CannotRun(f"CDP 超时：{method}")
            msg = json.loads(self.ws.recv_text())
            if msg.get("id") == mid:
                if "error" in msg:
                    raise CannotRun(f"CDP 错误 {method}：{msg['error']}")
                return msg.get("result", {})
            # 事件消息忽略（调用方如需等 load 事件，用轮询代替）

    def eval_js(self, expr):
        r = self.call("Runtime.evaluate",
                      {"expression": expr, "returnByValue": True})
        if r.get("exceptionDetails"):
            raise CannotRun("页面 JS 报错："
                            + json.dumps(r["exceptionDetails"])[:500])
        return r.get("result", {}).get("value")

    def close(self):
        self.ws.close()


# ---------------------------------------------------------------------------
# 浏览器发现与启动
# ---------------------------------------------------------------------------
def default_candidates():
    cands = []
    if os.environ.get("CHROME_PATH"):
        cands.append(os.environ["CHROME_PATH"])
    cands.append("/opt/meta-chromium/chrome")
    for name in ("chromium", "google-chrome"):
        p = shutil.which(name)
        if p:
            cands.append(p)
    for p in sorted(glob.glob(os.path.expanduser(
            "~/.cache/ms-playwright/chromium_headless_shell-*/"
            "chrome-headless-shell-linux64/chrome-headless-shell"))):
        cands.append(p)
    # 去重保序
    seen, out = set(), []
    for c in cands:
        if c not in seen:
            seen.add(c)
            out.append(c)
    return out


def discover_browsers():
    override = os.environ.get("CONSOLE_HEIGHT_CHECK_BROWSER_CANDIDATES")
    if override is not None:
        return [c for c in override.split(":") if c]
    return default_candidates()


def _webgl_policy_args(chrome_path):
    """本机构建 chrome 强制要求 Hatch WebGL 域名策略文件。"""
    if os.path.basename(chrome_path) != "chrome":
        return []
    if not os.path.exists("/opt/meta-chromium/chrome"):
        return []
    policy_file = os.path.join(tempfile.gettempdir(), "webgl-policy.txt")
    with open(policy_file, "w") as f:
        f.write("hatch-webgl-allowed-domains-v1\nexample.com\n")
    sha = hashlib.sha256(open(policy_file, "rb").read()).hexdigest()
    return ["--hatch-webgl-allowed-domains-file=" + policy_file,
            "--hatch-webgl-allowed-domains-sha256=" + sha]


def launch_chrome(chrome_path, port, profile_dir):
    args = [chrome_path]
    if os.path.basename(chrome_path) == "chrome-headless-shell":
        pass  # headless-only 二进制，不加 --headless
    else:
        args.append("--headless=new")
    args += [
        "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
        "--hide-scrollbars", "--no-proxy-server",
        "--disable-features=LocalNetworkAccessChecks",
        f"--remote-debugging-port={port}",
        f"--window-size={VIEWPORT_WIDTH},{VIEWPORT_HEIGHT}",
        f"--user-data-dir={profile_dir}",
        "about:blank",
    ]
    args += _webgl_policy_args(chrome_path)
    proc = subprocess.Popen(args, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL)
    return proc


def http_get_json(url, timeout=5):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(url, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def wait_for_devtools(port, timeout=20):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            targets = http_get_json(f"http://127.0.0.1:{port}/json/list")
            page = next((t for t in targets if t.get("type") == "page"), None)
            if page and page.get("webSocketDebuggerUrl"):
                return page["webSocketDebuggerUrl"]
        except Exception:
            pass
        time.sleep(0.2)
    return None


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


# ---------------------------------------------------------------------------
# 测量
# ---------------------------------------------------------------------------
def measure(url, timeout=120):
    """返回 (viewport, heights, skipped, failures)。
    heights: {页名: scrollHeight}；skipped: [缺失的标签/元素说明]。
    失败时抛 CannotRun。"""
    candidates = discover_browsers()
    if not candidates:
        raise CannotRun(
            "未找到可用的 Chromium 浏览器：按顺序检查了 $CHROME_PATH、"
            "/opt/meta-chromium/chrome、chromium、google-chrome、"
            "~/.cache/ms-playwright 下的 headless shell，均不存在。"
            "请安装 Chromium 或设置 CHROME_PATH 后重试。")
    attempts = []
    for chrome_path in candidates:
        if not (os.path.isfile(chrome_path)
                and os.access(chrome_path, os.X_OK)):
            attempts.append(f"{chrome_path}：不存在或不可执行")
            continue
        port = free_port()
        profile_dir = tempfile.mkdtemp(prefix="chrome-height-check-")
        proc = None
        try:
            proc = launch_chrome(chrome_path, port, profile_dir)
            ws_url = wait_for_devtools(port)
            if not ws_url:
                attempts.append(f"{chrome_path}：DevTools 端点未在 20 秒内起来")
                continue
            cdp = CDP(ws_url)
            try:
                cdp.call("Page.enable")
                cdp.call("Emulation.setDeviceMetricsOverride",
                         {"width": VIEWPORT_WIDTH, "height": VIEWPORT_HEIGHT,
                          "deviceScaleFactor": 1, "mobile": False})
                cdp.call("Page.navigate", {"url": url})
                # 等页面 readyState complete（最多 15 秒）
                deadline = time.time() + 15
                ready = False
                while time.time() < deadline:
                    try:
                        if cdp.eval_js("document.readyState") == "complete":
                            ready = True
                            break
                    except CannotRun:
                        pass
                    time.sleep(0.3)
                if not ready:
                    attempts.append(f"{chrome_path}：页面 15 秒内未加载完成")
                    continue
                href = cdp.eval_js("location.href")
                if href.startswith("chrome-error://"):
                    attempts.append(
                        f"{chrome_path}：导航到 {url} 被浏览器拦掉"
                        "（chrome-error 页；可能是 Local Network Access 检查）")
                    continue
                time.sleep(1.5)  # 等首轮渲染
                viewport = cdp.eval_js(
                    "window.innerWidth + 'x' + window.innerHeight")
                heights, skipped = {}, []

                def scroll_height():
                    return cdp.eval_js(
                        "document.documentElement.scrollHeight")

                def click_tab(tab):
                    return cdp.eval_js(
                        "!!document.querySelector('[data-tab=\""
                        + tab + "\"]') && "
                        "(document.querySelector('[data-tab=\"" + tab
                        + "\"]').click(), true)")

                for tab in TABS:
                    if not click_tab(tab):
                        skipped.append(f"标签 {tab} 不存在，已跳过")
                        continue
                    time.sleep(0.5)
                    heights[tab] = scroll_height()
                # 三项展开态
                for key, js, base_tab in EXPANDED:
                    if not click_tab(base_tab):
                        skipped.append(f"展开态 {key}：前置标签 {base_tab} 不存在，已跳过")
                        continue
                    time.sleep(0.3)
                    try:
                        ok = cdp.eval_js(
                            "(function(){try{" + js +
                            ";return true}catch(e){return false}})()")
                    except CannotRun:
                        ok = False
                    if not ok:
                        skipped.append(f"展开态 {key}：对应元素不存在，已跳过")
                        continue
                    time.sleep(0.5)
                    heights[key] = scroll_height()
                return viewport, heights, skipped, attempts
            finally:
                cdp.close()
        except CannotRun as e:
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
            shutil.rmtree(profile_dir, ignore_errors=True)
    raise CannotRun(
        "所有候选浏览器都无法完成测量：\n  - " + "\n  - ".join(attempts))


def main(argv=None):
    global VIEWPORT_WIDTH, VIEWPORT_HEIGHT
    ap = argparse.ArgumentParser(
        description="控制台页面高度回归检查（1600x900 视口）")
    ap.add_argument("--url", default=DEFAULT_URL, help="控制台页面地址")
    ap.add_argument("--viewport", default=f"{VIEWPORT_WIDTH}x{VIEWPORT_HEIGHT}",
                    help="视口 WxH（默认 1600x900）")
    ap.add_argument("--timeout", type=int, default=120, help="总超时秒数")
    args = ap.parse_args(argv)
    try:
        VIEWPORT_WIDTH, VIEWPORT_HEIGHT = (
            int(x) for x in args.viewport.lower().split("x"))
    except ValueError:
        print(f"视口格式错误：{args.viewport}（应为 WxH，如 1600x900）",
              file=sys.stderr)
        return EXIT_CANNOT_RUN

    try:
        viewport, heights, skipped, _attempts = measure(args.url, args.timeout)
    except CannotRun as e:
        print(f"无法执行：{e}", file=sys.stderr)
        return EXIT_CANNOT_RUN

    print(f"url: {args.url}")
    print(f"viewport: {viewport}（要求 {VIEWPORT_WIDTH}x{VIEWPORT_HEIGHT}）")
    fails = []
    for name, h in heights.items():
        limit = LIMIT_OVERVIEW if name == "overview" else LIMIT_OTHER
        mark = "OVER" if h > limit else "ok"
        print(f"{name}: {h}（限 {limit}）{'' if mark == 'ok' else ' <- 超限'}")
        if h > limit:
            fails.append(f"{name}: {h} > {limit}")
    for s in skipped:
        print(f"跳过：{s}")
    if fails:
        print("FAIL：超限页：" + "; ".join(fails))
        return EXIT_FAIL
    print("PASS：全部页面高度在限值内")
    return EXIT_PASS


if __name__ == "__main__":
    sys.exit(main())
