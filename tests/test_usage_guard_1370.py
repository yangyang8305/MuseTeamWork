"""#1370 usage_guard 真源加固单测：注入假来源覆盖三情形。
运行：python3 -m pytest tests/test_usage_guard_1370.py
或 python3 tests/test_usage_guard_1370.py（自带 runner）。
被测文件缺省 ../fleet_send.py，可用 FLEET_SEND_SRC 覆盖；
只抽取 _parse_usage_asof/usage_guard 两函数执行，不读凭证。"""
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("FLEET_SEND_SRC",
                     os.path.join(HERE, "..", "fleet_send.py"))
NOW = datetime(2026, 12, 15, 0, 0, tzinfo=timezone.utc)


def load_guard(usage_file):
    text = open(SRC, encoding="utf-8").read()
    start = text.index("def _parse_usage_asof(")
    end = text.index("\nLIVENESS_MAX_AGE_S", start)
    ns = {"json": json, "os": os, "re": re,
          "datetime": datetime, "timedelta": timedelta,
          "timezone": timezone, "USAGE_FILE": usage_file,
          "_fetch_live_usage_history": lambda: (_ for _ in ()).throw(
              RuntimeError("live down"))}
    exec(text[start:end], ns)
    return ns["usage_guard"], ns["_parse_usage_asof"]


def write_usage(members, mtime=None):
    fd, path = tempfile.mkstemp(suffix=".json")
    with os.fdopen(fd, "w") as f:
        json.dump({"pause_at_pct": 95, "members": members}, f)
    if mtime is not None:
        os.utime(path, (mtime.timestamp(), mtime.timestamp()))
    return path


def test_latest_by_asof_not_list_order():
    guard, _ = load_guard("/nonexistent/usage.json")
    hist = [
        {"member": "worker-02", "week_pct": 12,
         "asof": "2026-12-14 21:04 原始输出"},
        # 旧值排在后面不得覆盖新值（#1369 回显 80 旧值情形）
        {"member": "worker-02", "week_pct": 80,
         "asof": "2026-12-10 09:00 旧自报"},
        {"member": "worker-01", "week_pct": 8,
         "asof": "2026-12-14 19:34"},
    ]
    blocked, info = guard("worker-02", fetch_live=lambda: hist, now=NOW)
    assert blocked is False
    assert info["week_pct"] == 12, info
    assert info["source"] == "live"
    # 反序同样取 asof 最大
    blocked, info = guard("worker-02",
                          fetch_live=lambda: list(reversed(hist)), now=NOW)
    assert info["week_pct"] == 12
    # 新值真到线仍拦
    hist2 = hist + [{"member": "worker-02", "week_pct": 96,
                     "asof": "2026-12-15 08:00 JST"}]
    blocked, info = guard("worker-02", fetch_live=lambda: hist2, now=NOW)
    assert blocked is True and info["week_pct"] == 96


def test_local_fallback_source_and_mtime():
    mtime = NOW - timedelta(hours=1)
    path = write_usage(
        [{"name": "worker-02", "week_pct": 96,
          "asof": "2026-12-15 08:00"}], mtime=mtime)
    guard, _ = load_guard(path)

    def down():
        raise RuntimeError("fetch failed")
    blocked, info = guard("worker-02", fetch_live=down, now=NOW)
    assert blocked is True, info  # 本地新鲜数据到线仍拦
    assert info["source"] == "local-fallback"
    assert info["file_mtime"] == mtime.isoformat(), info


def test_local_stale_over_1h_warns_not_blocks():
    path = write_usage(
        [{"name": "worker-02", "week_pct": 99,
          "asof": "2026-12-13 08:00"}], mtime=NOW - timedelta(hours=49))
    guard, _ = load_guard(path)

    def down():
        raise RuntimeError("fetch failed")
    blocked, info = guard("worker-02", fetch_live=down, now=NOW)
    assert blocked is False, info
    assert info["source"] == "local-fallback"
    assert info["stale"] is True
    assert "warning" in info
    # 规格（主人 2026-12-15 令）：超 1 小时过期。恰 1 小时
    # （asof JST 08:00，NOW=09:00 JST）仍拦；61 分钟不拦。
    path2 = write_usage(
        [{"name": "worker-02", "week_pct": 99,
          "asof": "2026-12-15 08:00"}], mtime=NOW - timedelta(hours=1))
    guard2, _ = load_guard(path2)
    blocked, info = guard2("worker-02", fetch_live=down, now=NOW)
    assert blocked is True, info
    path3 = write_usage(
        [{"name": "worker-02", "week_pct": 99,
          "asof": "2026-12-15 07:59"}], mtime=NOW - timedelta(minutes=61))
    guard3, _ = load_guard(path3)
    blocked, info = guard3("worker-02", fetch_live=down, now=NOW)
    assert blocked is False and info["stale"] is True, info


def test_live_stale_over_1h_warns_not_blocks():
    # 现网源同口径（#1441）：61 分钟前的 99% 不拦，恰 1 小时拦。
    guard, _ = load_guard("/nonexistent/usage.json")
    hist = [{"member": "worker-02", "week_pct": 99,
             "asof": "2026-12-15 07:59"}]
    blocked, info = guard("worker-02", fetch_live=lambda: hist, now=NOW)
    assert blocked is False and info["stale"] is True, info
    hist[0]["asof"] = "2026-12-15 08:00"
    blocked, info = guard("worker-02", fetch_live=lambda: hist, now=NOW)
    assert blocked is True, info


def test_parse_asof_negative():
    _, parse = load_guard("/nonexistent/usage.json")
    assert parse("") is None
    assert parse(None) is None
    assert parse("昨天") is None
    assert parse("2026-02-30 09:00") is None
    assert parse("2026-12-14T21:04:00+09:00") is not None
    # 无时区按 JST：09:00 JST = 00:00 UTC
    assert parse("2026-12-14 09:00").astimezone(timezone.utc) == \
        datetime(2026, 12, 14, 0, 0, tzinfo=timezone.utc)


if __name__ == "__main__":
    tests = [(k, v) for k, v in sorted(globals().items())
             if k.startswith("test_")]
    failed = 0
    for name, fn in tests:
        try:
            fn()
            print("PASS", name)
        except Exception as ex:
            failed += 1
            print("FAIL", name, ex)
    print(f"{len(tests) - failed}/{len(tests)} passed")
    sys.exit(1 if failed else 0)
