#!/usr/bin/env python3
"""review_task.py — 总管本机评审脚本（任务 #1208 修复版，未部署）。

向本机控制台 POST /api/review 提交评审。鉴权走 #1195 本机中转头：
来源 127.0.0.1 + x-bus-key（relay-key.txt）/ x-agent-token
（console-agent-token.txt），密钥只从本地文件读、只进请求头，
绝不打印、不写日志。外部来源仍须 x-console-token 写令牌，
本脚本不保存也不发送写令牌。

密钥文件查找顺序：环境变量 RELAY_KEY_FILE / CONSOLE_AGENT_TOKEN_FILE，
脚本同目录，脚本同目录/console/，脚本上级目录/console/（脚本部署在
仓库 scripts/、服务端与密钥在同仓 console/ 的布局，#1208）。
任一文件读到即带对应头；两个都读不到时报错退出（不发无鉴权请求）。

#1208：loopback 请求禁用环境代理直连（经代理转发来源非 loopback，
服务端必回 401）；URL 只许 loopback，非本机地址拒绝发送，
密钥绝不发往外部主机。

用法：
  python3 review_task.py <task-id> approved|rejected [--note TEXT]
      [--by NAME] [--verified-by NAME] [--evidence TEXT]
      [--url http://127.0.0.1:8380]
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_URL = os.environ.get("FLEET_CONSOLE_URL", "http://127.0.0.1:8380")


def _secret_candidates(env_name, filename):
    env = os.environ.get(env_name)
    if env:
        yield env
    yield os.path.join(HERE, filename)
    yield os.path.join(HERE, "console", filename)
    yield os.path.join(os.path.dirname(HERE), "console", filename)


def read_local_secret(env_name, filename):
    """读本地密钥文件（strip 后非空才算读到）；读不到返回 None。
    只返回给请求头组装，不打印。"""
    for path in _secret_candidates(env_name, filename):
        try:
            with open(path, "r", encoding="utf-8") as f:
                value = f.read().strip()
        except OSError:
            continue
        if value:
            return value
    return None


def build_headers():
    """组装本机中转头；两个密钥都读不到时抛 RuntimeError（不含值）。"""
    headers = {"Content-Type": "application/json"}
    bus_key = read_local_secret("RELAY_KEY_FILE", "relay-key.txt")
    if bus_key:
        headers["x-bus-key"] = bus_key
    agent_token = read_local_secret(
        "CONSOLE_AGENT_TOKEN_FILE", "console-agent-token.txt")
    if agent_token:
        headers["x-agent-token"] = agent_token
    if "x-bus-key" not in headers and "x-agent-token" not in headers:
        raise RuntimeError(
            "no local relay secret found (relay-key.txt / "
            "console-agent-token.txt); set RELAY_KEY_FILE or "
            "CONSOLE_AGENT_TOKEN_FILE")
    return headers


def direct_opener():
    """禁用环境代理的 opener：loopback 必须直连（#1208）。"""
    return urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _require_loopback_url(url):
    """只许 http loopback 地址；否则抛 RuntimeError（不发请求）。"""
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "http" or parsed.hostname not in (
            "127.0.0.1", "::1", "localhost"):
        raise RuntimeError(
            "refusing non-loopback console URL (relay secrets are "
            "local-only); use http://127.0.0.1:8380")


def post_review(task_id, decision, note="", by="总管", verified_by="",
                evidence="", url=DEFAULT_URL, opener=None):
    """POST /api/review，返回 (status, parsed_json_or_text)。
    opener 可注入供测试；默认禁用代理直连本机控制台。"""
    _require_loopback_url(url)
    payload = {"id": int(task_id), "decision": decision,
               "by": by, "note": note}
    if verified_by:
        payload["verifiedBy"] = verified_by
    if evidence:
        payload["evidence"] = evidence
    req = urllib.request.Request(
        url.rstrip("/") + "/api/review",
        data=json.dumps(payload).encode("utf-8"),
        headers=build_headers(), method="POST")
    open_fn = opener.open if opener is not None else direct_opener().open
    try:
        with open_fn(req, timeout=30) as resp:
            body = resp.read().decode("utf-8", "replace")
            status = resp.status
    except urllib.error.HTTPError as ex:
        body = ex.read().decode("utf-8", "replace")
        status = ex.code
    try:
        return status, json.loads(body)
    except ValueError:
        return status, body


def main(argv=None):
    ap = argparse.ArgumentParser(description="本机控制台评审（中转头鉴权）")
    ap.add_argument("task_id", type=int)
    ap.add_argument("decision", choices=["approved", "rejected"])
    ap.add_argument("--note", default="")
    ap.add_argument("--by", default="总管")
    ap.add_argument("--verified-by", default="")
    ap.add_argument("--evidence", default="")
    ap.add_argument("--url", default=DEFAULT_URL)
    args = ap.parse_args(argv)
    if args.decision == "rejected" and not args.note.strip():
        ap.error("rejected needs --note")
    try:
        status, result = post_review(
            args.task_id, args.decision, note=args.note, by=args.by,
            verified_by=args.verified_by, evidence=args.evidence,
            url=args.url)
    except RuntimeError as ex:
        print(f"review_task: {ex}", file=sys.stderr)
        return 2
    print(json.dumps({"status": status, "result": result},
                     ensure_ascii=False))
    return 0 if status == 200 else 1


if __name__ == "__main__":
    sys.exit(main())
