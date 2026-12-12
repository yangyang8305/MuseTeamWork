#!/usr/bin/env python3
"""test_diag_bundle_forbidden_981.py - diag_bundle forbidden 节测试。

跑法: python3 tests/test_diag_bundle_forbidden_981.py [diag_bundle.py 路径]
缺省测本文件上级目录的 diag_bundle.py；也可给基线路径做对照
（基线应多项失败）。用例从规格出题：计数、倒序、24h 边界、
unknown 不改退出码、坏 JSON、畸形条目、白名单四字段。
"""
import importlib.util
import json
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = None
db = None
NOW = datetime(2026, 12, 12, 12, 0, 0, tzinfo=timezone.utc)
results = []


def check(name, cond, detail=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name
          + ("" if cond else "  " + str(detail)[:300]))


def ev(actor, hours_ago, **kw):
    e = {"type": "forbidden.attempt", "actor": actor,
         "at": (NOW - timedelta(hours=hours_ago)).isoformat()
               .replace("+00:00", "Z")}
    e.update(kw)
    return e


summarize = None
load = None


def cfg(**kw):
    base = dict(cooccur_auto_dirs=(), retention_auto_dirs=(),
                audit_scan_auto_dirs=(), smoke_auto_dirs=(),
                archive_trigger_auto_dirs=())
    base.update(kw)
    try:
        return db.Config(**base)
    except TypeError:
        base.pop("forbidden_path", None)
        return db.Config(**base)


class FakeTransport:
    def __init__(self, events):
        self.events = events

    def get_json(self, url, headers=None):
        if url.endswith("/api/state"):
            data = {"seq": 1, "counts": {}, "wsRoot": [],
                    "agents": [], "relayFiles": []}
            if self.events is not Ellipsis:
                data["events"] = self.events
            return 200, data, 1
        if url.endswith("/api/alerts"):
            return 200, {"alerts": [], "count": 0}, 1
        if url.endswith("/api/audit"):
            return 200, {"audit": []}, 1
        return 404, None, 1

    def tcp_probe(self, host, port):
        return True, 1

    def http_probe(self, url, headers=None):
        return (404 if ":8378" in url else 200), 1

    def run_round_check(self, path, cfg_):
        return 0, "ok\n"


def build(events, **cfg_kw):
    tmp = tempfile.mkdtemp()
    out = os.path.join(tmp, "bundle")
    code, manifest = db.build_bundle(
        out, FakeTransport(events), cfg(**cfg_kw), now=NOW)
    piece_path = os.path.join(out, "forbidden-attempts.json")
    piece = (json.load(open(piece_path, encoding="utf-8"))
             if os.path.isfile(piece_path) else None)
    raw = (open(piece_path, encoding="utf-8").read()
           if os.path.isfile(piece_path) else "")
    return code, manifest, piece, raw


def main():
    global PATH, db, summarize, load, results
    _arg = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1].endswith(".py") else None
    PATH = (_arg or os.environ.get("DIAG_BUNDLE_981_PATH")
            or os.path.join(os.path.dirname(HERE), "diag_bundle.py"))
    spec = importlib.util.spec_from_file_location("diag_bundle_981", PATH)
    db = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(db)
    summarize = getattr(db, "summarize_forbidden", None)
    load = getattr(db, "load_forbidden", None)
    results = []

    # 1) 2 条尝试：计数 + 正文含调用者/工具/目标，manifest 同步
    try:
        code, manifest, piece, raw = build([
            ev("worker-02", 1, tool="bus_send", target="worker-01"),
            ev("console", 30, summary="forbidden tool=workspace_put_file "
                                      "target=rules/standing.md"),
            {"type": "task.create", "actor": "chovy",
             "at": NOW.isoformat()},
        ])
        check("2条尝试计数 total=2 last24h=1",
              piece and piece["status"] == "ok" and piece["total"] == 2
              and piece["last24h"] == 1, piece)
        check("正文含调用者/工具/目标（显式字段与 summary 键值）",
              piece and piece["recent"][0]["actor"] == "worker-02"
              and piece["recent"][0]["tool"] == "bus_send"
              and piece["recent"][0]["target"] == "worker-01"
              and piece["recent"][1]["tool"] == "workspace_put_file"
              and piece["recent"][1]["target"] == "rules/standing.md", piece)
        check("manifest forbidden_status/total/last24h 同步",
              manifest.get("forbidden_status") == "ok"
              and manifest.get("forbidden_total") == 2
              and manifest.get("forbidden_last24h") == 1, manifest)
        check("退出码 0", code == 0, code)
    except Exception as e:
        check("2条尝试计数 total=2 last24h=1", False, repr(e))
        check("正文含调用者/工具/目标", False, repr(e))
        check("manifest 同步", False, repr(e))
        check("退出码 0", False, repr(e))

    # 2) 0 条：total=0 last24h=0 recent=[] status=ok
    try:
        code, manifest, piece, raw = build(
            [{"type": "file.put", "actor": "chovy", "at": NOW.isoformat()}])
        check("0条计数0 status=ok recent=[]",
              piece and piece["status"] == "ok" and piece["total"] == 0
              and piece["last24h"] == 0 and piece["recent"] == []
              and code == 0, (piece, code))
    except Exception as e:
        check("0条计数0 status=ok recent=[]", False, repr(e))

    # 3) 超 10 条只留最近 10 且倒序（乱序输入）
    try:
        events = [ev("a%02d" % i, i) for i in (5, 1, 12, 3, 0, 20, 2, 8,
                                                4, 6, 7, 9, 10, 11)]
        obj = summarize(events, now=NOW) if summarize else None
        ats = [r["at"] for r in obj["recent"]] if obj else []
        check("超10条只留最近10且时间倒序",
              obj and obj["total"] == 14 and len(obj["recent"]) == 10
              and ats == sorted(ats, reverse=True)
              and obj["recent"][0]["actor"] == "a00"
              and obj["recent"][-1]["actor"] == "a09", obj)
    except Exception as e:
        check("超10条只留最近10且时间倒序", False, repr(e))

    # 4) 24 小时边界内外各一 + 未来事件
    try:
        obj = summarize([
            ev("edge-in", 24),            # 恰好 24h 前：计入
            ev("edge-out", 24 + 1 / 3600),  # 24h 外 1 秒：不计入
            ev("future", -1),             # 未来：只计累计
        ], now=NOW) if summarize else None
        check("24h边界：恰好24h计入、超1秒不计、未来不计",
              obj and obj["total"] == 3 and obj["last24h"] == 1, obj)
    except Exception as e:
        check("24h边界", False, repr(e))

    # 5) --forbidden-file 缺失：unknown 且退出码不变
    try:
        code, manifest, piece, raw = build(
            [ev("worker-02", 1)],
            forbidden_path="/nonexistent/forbidden-events.json")
        check("文件缺失 unknown 计数null 退出码不变(0)",
              piece and piece["status"] == "unknown"
              and piece["total"] is None and piece["last24h"] is None
              and piece["recent"] == [] and code == 0
              and manifest.get("forbidden_total") is None
              and manifest.get("forbidden_last24h") is None,
              (piece, code))
    except Exception as e:
        check("文件缺失 unknown 退出码不变", False, repr(e))

    # 6) 坏 JSON：unknown 不崩
    try:
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False) as f:
            f.write("{not json")
            bad = f.name
        obj, ok = load(cfg(forbidden_path=bad), now=NOW) if load else (None, True)
        check("坏JSON unknown reason=invalid_json",
              obj and not ok and obj["status"] == "unknown"
              and obj["reason_category"] == "invalid_json"
              and obj["total"] is None, obj)
    except Exception as e:
        check("坏JSON unknown", False, repr(e))

    # 7) 畸形条目不崩：非对象/缺 at/坏 at 跳过，actor 缺失写 null
    try:
        obj = summarize([
            None, "x", 42, [], {},
            {"type": "forbidden.attempt"},
            {"type": "forbidden.attempt", "at": "not-a-date", "actor": "a"},
            {"type": "forbidden.attempt",
             "at": (NOW - timedelta(hours=2)).isoformat()},
            ev("ok", 1),
        ], now=NOW) if summarize else None
        check("畸形条目跳过不崩 actor缺失为null",
              obj and obj["total"] == 2 and obj["last24h"] == 2
              and obj["recent"][1]["actor"] is None
              and obj["recent"][1]["tool"] is None
              and obj["recent"][1]["target"] is None, obj)
    except Exception as e:
        check("畸形条目不崩", False, repr(e))

    # 8) --forbidden-file 两种包装：事件数组与 {events:[...]}
    try:
        outs = []
        for payload in ([ev("w", 1)], {"events": [ev("w", 1)]},
                        {"state": {"events": [ev("w", 1)]}}):
            with tempfile.NamedTemporaryFile(
                    "w", suffix=".json", delete=False) as f:
                json.dump(payload, f)
                name = f.name
            outs.append(load(cfg(forbidden_path=name), now=NOW)
                        if load else (None, False))
        check("forbidden-file 数组/{events}/{state.events} 三形可读",
              all(o and ok and o["total"] == 1 for o, ok in outs), outs)
    except Exception as e:
        check("forbidden-file 三形可读", False, repr(e))

    # 9) 白名单四字段：事件其余字段（敏感值）不进包
    try:
        code, manifest, piece, raw = build([
            ev("worker-02", 1, tool="bus_send", target="x",
               secret_note="SENSITIVE-VALUE-981", seq=999)])
        check("每条只带 actor/tool/target/at 其余字段不进包",
              piece and set(piece["recent"][0])
              == {"actor", "tool", "target", "at"}
              and "SENSITIVE-VALUE-981" not in raw
              and "secret_note" not in raw, raw[:300])
    except Exception as e:
        check("白名单四字段", False, repr(e))

    # 10) state.events 缺失：unknown，退出码不变
    try:
        code, manifest, piece, raw = build(Ellipsis)
        check("state.events缺失 unknown 退出码不变(0)",
              piece and piece["status"] == "unknown"
              and piece["total"] is None and code == 0, (piece, code))
    except Exception as e:
        check("state.events缺失 unknown", False, repr(e))

    # 11) 形状不对的本地文件（对象无 events）：unknown invalid_shape
    try:
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False) as f:
            json.dump({"nope": 1}, f)
            name = f.name
        obj, ok = load(cfg(forbidden_path=name), now=NOW) if load else (None, True)
        check("形状不对 unknown reason=invalid_shape",
              obj and not ok and obj["status"] == "unknown"
              and obj["reason_category"] == "invalid_shape", obj)
    except Exception as e:
        check("形状不对 unknown", False, repr(e))


    passed = sum(1 for _, ok in results if ok)
    print("== %d/%d passed (%s)" % (passed, len(results), PATH))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
