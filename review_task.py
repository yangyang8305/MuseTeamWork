#!/usr/bin/env python3
"""review_task.py — 控制台单件评审（POST /api/review），带重试。

用法：python3 review_task.py <任务号> approved|rejected [--note 原因]
走与 fleet_state.py 同一路代理（HTTPS_PROXY 主机 + 3130 端口）。
响应丢失时不直接重发：先 GET /api/review 核对该任务是否已有本地
评审记录，再决定是否重发（#495/#567 教训）。
"""
import json
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
hp = os.environ.get("HTTPS_PROXY", "")
# 3130 组网口不需 egress 凭证：只取 host，不带 userinfo（urllib 会把
# userinfo 转成 Proxy-Authorization 头；凭证轮换过期后请求会被拒，
# 2026-12-09 22:49 轮定位；无凭证的请求始终通过）。
_host = hp.split("://", 1)[-1].split("@")[-1].split(":")[0] if hp else ""
PROXY = "http://%s:3130" % _host if _host else None
OPENER = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY} if PROXY else {}))
CONSOLE = "http://100.126.115.63:8380"


def call(method, path, body=None, timeout=60):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(CONSOLE + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"})
    with OPENER.open(req, timeout=timeout) as r:
        return r.status, json.loads(r.read().decode() or "{}")


def already_reviewed(task_id):
    try:
        _, d = call("GET", "/api/review")
        for rec in d.get("decided", []) + d.get("pending", []):
            if rec.get("id") == task_id and rec.get("status") in (
                    "approved", "rejected"):
                return rec
        # 旧版形状：直接按 id 查
        for rec in d.get("reviews", []) if isinstance(d, dict) else []:
            if rec.get("id") == task_id:
                return rec
    except Exception as e:
        print(f"核对已有评审失败：{e}", file=sys.stderr)
    return None


def main():
    if len(sys.argv) < 3 or sys.argv[2] not in ("approved", "rejected"):
        print("用法：review_task.py <任务号> approved|rejected [--note 原因]",
              file=sys.stderr)
        return 2
    task_id = int(sys.argv[1])
    decision = sys.argv[2]
    note = ""
    if "--note" in sys.argv:
        note = sys.argv[sys.argv.index("--note") + 1]
    if decision == "rejected" and not note.strip():
        print("驳回必须写原因", file=sys.stderr)
        return 2
    body = {"id": task_id, "decision": decision, "by": "总管", "note": note}
    last_err = None
    for attempt in range(2):
        try:
            status, resp = call("POST", "/api/review", body)
            print(json.dumps({"http": status, **resp}, ensure_ascii=False))
            return 0 if status == 200 else 1
        except Exception as e:
            last_err = e
            print(f"第 {attempt + 1} 次 POST 失败：{e}", file=sys.stderr)
            rec = already_reviewed(task_id)
            if rec:
                print(f"已落地（核对 /api/review）：{json.dumps(rec, ensure_ascii=False)}")
                return 0
    print(f"两次 POST 均失败，最后错误：{last_err}；请读中转任务表确认是否已落地，"
          "确认前不要重发", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
