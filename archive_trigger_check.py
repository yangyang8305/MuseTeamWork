#!/usr/bin/env python3
"""archive_trigger_check.py — 冷数据归档触发判定（只判定与报告）。

读 relay_volume_check.py --history 追加的 JSONL 历史（每行一份报告，
含 level / seq / tasks.total），判定是否建议触发冷数据归档。
只做判定与报告：绝不真正归档、删除、移动任何数据，不部署、不挂定时，
不读任何密钥/令牌，不调用任何写接口。

当前体积判定结果的接入方式：缺省以历史最后一行有效报告为最近一次判定；
也可用 --current-report 指向 relay_volume_check.py 本次输出的单份 JSON
报告文件，将其作为最新一次观测并入判定（只读该文件，不回写历史）。

历史路径：--history 可配。#877 基线 relay_volume_check.py 的 --history
缺省为 None（不写历史、须由调用方给路径），无固定缺省文件名；本脚本
缺省取当前目录 relay_volume_history.jsonl，可用 --history 或环境变量
RELAY_VOLUME_HISTORY 覆盖。

判定规则：
  - 最近一次 level 为 critical：立即建议触发（不受连续次数/历史长度限制）。
  - 尾部连续 N 次（--consecutive，缺省 3）level 达到 warn 或以上：
    建议触发；单次 warn 尖峰不触发。
  - 有效历史不足 N 次（且最近一次非 critical）：insufficient-history，不触发。
  - 坏 JSON 行、或 level 缺失/非法的行：跳过并计入 bad_lines。
  - 历史文件读不到（不存在/不可读）：decision=no-trigger 不冒充，
    以 exit 12 报告，reason 写明原因（decision 字段为 "unreadable-history"）。

输出：stdout 一行 JSON，字段 decision / reason / consecutive_warn_or_above /
required_consecutive / latest_level / tasks（最近一次 tasks.total 数值）/
tasks_detail / seq / history_entries / bad_lines / mode。

模式：--dry-run 为缺省且唯一模式；--apply 不存在此功能，传入即明确
拒绝并退出 13（不做任何归档动作）。参数不合法（如 N<1）同样退出 13。

退出码：
  0   no-trigger
  10  trigger
  11  insufficient-history
  12  读不到历史（或 --current-report 读不到/坏 JSON）
  13  --apply 被拒 / 参数不合法
"""
import argparse
import json
import os
import sys

DEFAULT_HISTORY = "relay_volume_history.jsonl"
ENV_HISTORY = "RELAY_VOLUME_HISTORY"
DEFAULT_CONSECUTIVE = 3
LEVELS = ("ok", "warn", "critical")
EXIT = {"no-trigger": 0, "trigger": 10, "insufficient-history": 11,
        "unreadable-history": 12}


def _int_or_none(value):
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return None


def parse_history_text(text):
    """JSONL 文本 -> (有效报告列表, 坏行数)。空行不计坏行。"""
    entries, bad = [], 0
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except Exception:
            bad += 1
            continue
        if not isinstance(obj, dict) or obj.get("level") not in LEVELS:
            bad += 1
            continue
        entries.append(obj)
    return entries, bad


def decide(entries, bad_lines, required):
    """纯判定：entries 为时间升序的有效报告列表。返回结果 dict。"""
    latest = entries[-1] if entries else None
    latest_level = latest.get("level") if latest else None
    tasks_detail = latest.get("tasks") if latest else None
    if not isinstance(tasks_detail, dict):
        tasks_detail = None
    tasks_total = _int_or_none(tasks_detail.get("total")) if tasks_detail else None
    seq = _int_or_none(latest.get("seq")) if latest else None

    consecutive = 0
    for entry in reversed(entries):
        if entry.get("level") in ("warn", "critical"):
            consecutive += 1
        else:
            break

    if latest_level == "critical":
        decision = "trigger"
        reason = "latest level is critical; trigger immediately"
    elif len(entries) < required:
        decision = "insufficient-history"
        reason = ("only %d valid history entries, need %d consecutive "
                  "warn-or-above to decide" % (len(entries), required))
    elif consecutive >= required:
        decision = "trigger"
        reason = ("%d consecutive warn-or-above entries >= required %d"
                  % (consecutive, required))
    else:
        decision = "no-trigger"
        reason = ("consecutive warn-or-above %d < required %d; "
                  "single spike does not trigger" % (consecutive, required))

    return {
        "decision": decision,
        "reason": reason,
        "consecutive_warn_or_above": consecutive,
        "required_consecutive": required,
        "latest_level": latest_level,
        "tasks": tasks_total,
        "tasks_detail": tasks_detail,
        "seq": seq,
        "history_entries": len(entries),
        "bad_lines": bad_lines,
        "mode": "dry-run",
    }


def _emit(result, stdout):
    print(json.dumps(result, ensure_ascii=False), file=stdout)


def _unreadable(reason, required, bad_lines=0):
    return {
        "decision": "unreadable-history",
        "reason": reason,
        "consecutive_warn_or_above": 0,
        "required_consecutive": required,
        "latest_level": None,
        "tasks": None,
        "tasks_detail": None,
        "seq": None,
        "history_entries": 0,
        "bad_lines": bad_lines,
        "mode": "dry-run",
    }


def parse_args(argv):
    p = argparse.ArgumentParser(
        description="冷数据归档触发判定（只判定与报告，--dry-run 为唯一模式；"
                    "绝不真正归档/删除/移动数据）。退出码：0 no-trigger / "
                    "10 trigger / 11 insufficient-history / 12 读不到历史 / "
                    "13 --apply 被拒或参数不合法。")
    p.add_argument("--history", default=None,
                   help="relay_volume_check --history JSONL 历史路径"
                        "（缺省环境变量 %s，再缺省 %s；#877 基线本身"
                        "--history 缺省为 None、无固定文件名）"
                        % (ENV_HISTORY, DEFAULT_HISTORY))
    p.add_argument("--current-report", default=None,
                   help="relay_volume_check 本次输出的单份 JSON 报告文件，"
                        "作为最新一次观测并入判定（只读，不回写历史）")
    p.add_argument("--consecutive", "-n", type=int,
                   default=DEFAULT_CONSECUTIVE,
                   help="连续 warn-or-above 触发次数 N（缺省 %d）"
                        % DEFAULT_CONSECUTIVE)
    p.add_argument("--dry-run", action="store_true",
                   help="缺省且唯一模式：只判定与报告")
    p.add_argument("--apply", action="store_true",
                   help="不存在此功能：传入即明确拒绝并退出 13")
    return p.parse_args(argv)


def main(argv=None, stdout=None, stderr=None, env=None):
    stdout = sys.stdout if stdout is None else stdout
    stderr = sys.stderr if stderr is None else stderr
    env = os.environ if env is None else env
    args = parse_args(argv)

    if args.apply:
        print("error: --apply is not supported; this script only decides "
              "and reports (dry-run is the only mode), it never archives, "
              "deletes or moves data", file=stderr)
        _emit({"decision": "refused", "reason": "--apply refused; "
               "dry-run is the only mode", "mode": "dry-run"}, stdout)
        return 13
    if args.consecutive < 1:
        print("error: --consecutive must be >= 1 (got %d)"
              % args.consecutive, file=stderr)
        _emit({"decision": "refused",
               "reason": "--consecutive must be >= 1", "mode": "dry-run"},
              stdout)
        return 13

    history_path = args.history or env.get(ENV_HISTORY) or DEFAULT_HISTORY
    try:
        with open(history_path, "r", encoding="utf-8") as f:
            text = f.read()
    except OSError as e:
        result = _unreadable("cannot read history %s: %s"
                             % (history_path, e), args.consecutive)
        _emit(result, stdout)
        return EXIT[result["decision"]]

    entries, bad = parse_history_text(text)

    if args.current_report:
        try:
            with open(args.current_report, "r", encoding="utf-8") as f:
                current = json.load(f)
        except OSError as e:
            result = _unreadable("cannot read current report %s: %s"
                                 % (args.current_report, e),
                                 args.consecutive, bad)
            _emit(result, stdout)
            return EXIT[result["decision"]]
        except Exception as e:
            result = _unreadable("current report %s is not valid JSON: %s"
                                 % (args.current_report, e),
                                 args.consecutive, bad)
            _emit(result, stdout)
            return EXIT[result["decision"]]
        if not isinstance(current, dict) or current.get("level") not in LEVELS:
            result = _unreadable(
                "current report %s has no valid level" % args.current_report,
                args.consecutive, bad)
            _emit(result, stdout)
            return EXIT[result["decision"]]
        entries = entries + [current]

    result = decide(entries, bad, args.consecutive)
    _emit(result, stdout)
    return EXIT[result["decision"]]


if __name__ == "__main__":
    sys.exit(main())
