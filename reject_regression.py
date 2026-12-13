#!/usr/bin/env python3
"""驳回样本验收回归集（只读）。

内置真实驳回样本，每件含任务号/驳回原因/核对方法/期望判定，并内置
构造输入（坏样本）与对照好输入。判定逻辑能拦住同类问题：
冒烟四格缺失、自报与复跑不一致、基线双路缺失、asof 自由文本解析
NaN、凭证候选只写 worker 一路。

用法：
  reject_regression.py --list [--json]
  reject_regression.py --check <任务号> [--json]
      对内置构造坏输入判定；判定与期望一致退出 0，不一致退出 1。
  reject_regression.py --check <任务号> --input <file.json> [--json]
      对外部构造输入判定；接受退出 0，驳回退出 1。
  reject_regression.py --all [--json]
      逐件复跑全部样本；全部与期望一致退出 0，否则 1。
坏参数/未知任务号/输入不可读或非 JSON 对象退出 2。只读，不改文件，
不读任何凭证内容，输出不含令牌值。

测试桩：环境变量 REJECT_REGRESSION_RELAX=<kind> 可故意放宽一处核对
（逗号分隔多个 kind），对应样本应变红（判定与期望不一致）。
"""
import argparse
import json
import os
import sys
from datetime import datetime

SAMPLES = [
    {
        "id": "1018",
        "task": "#1018",
        "title": "冒烟四格缺失",
        "kind": "smoke_cells",
        "reason": "冒烟源/回写四格（源×两路、回写×两路）全 missing，"
                  "源文件两路均取不到，无法核 sha。",
        "method": "逐格核 source_fleet/source_relay/reply_fleet/"
                  "reply_relay 均为 present，任一 missing 即驳回。",
        "expected": "reject",
        "bad_input": {"source_fleet": "missing", "source_relay": "missing",
                      "reply_fleet": "missing", "reply_relay": "missing"},
        "good_input": {"source_fleet": "present", "source_relay": "present",
                       "reply_fleet": "present", "reply_relay": "present"},
    },
    {
        "id": "714",
        "task": "#714",
        "title": "自报与复跑不符",
        "kind": "self_report",
        "reason": "交付自报的测试/字节等数值与总管复跑结果不一致。",
        "method": "逐字段比对 reported 与 rerun，任一字段不等即驳回，"
                  "并列出不一致字段。",
        "expected": "reject",
        "bad_input": {"reported": {"tests_passed": 12, "bytes": 4096},
                      "rerun": {"tests_passed": 9, "bytes": 4096}},
        "good_input": {"reported": {"tests_passed": 12, "bytes": 4096},
                       "rerun": {"tests_passed": 12, "bytes": 4096}},
    },
    {
        "id": "baseline-dual",
        "task": "基线双路缺失",
        "title": "基线双路缺失",
        "kind": "baseline_dual",
        "reason": "控制台基线只取到一路（fleet 或中转缺失），"
                  "无法双路核对基线一致性就动手改版。",
        "method": "核 baseline_fleet 与 baseline_relay 均在位且 "
                  "sha256 相等，缺一路或 sha 不等即驳回。",
        "expected": "reject",
        "bad_input": {"baseline_fleet": "a" * 64, "baseline_relay": None},
        "good_input": {"baseline_fleet": "a" * 64, "baseline_relay": "a" * 64},
    },
    {
        "id": "580",
        "task": "#580",
        "title": "asof 自由文本",
        "kind": "asof_parse",
        "reason": "asof 写成自由文本而非 ISO 日期/时间，解析得 NaN，"
                  "时效判定失效。",
        "method": "asof 必须能按 ISO 8601 日期或日期时间解析，"
                  "解析失败（NaN）即驳回。",
        "expected": "reject",
        "bad_input": {"asof": "上周三左右"},
        "good_input": {"asof": "2026-12-13T15:53:56+09:00"},
    },
    {
        "id": "1125",
        "task": "#1125",
        "title": "凭证候选写死 worker",
        "kind": "credential_candidate",
        "reason": "脚本把中转令牌候选写死 worker-token.txt、agent 写死 "
                  "worker-01，总管侧实跑失败。",
        "method": "核 token_candidates 同时含 worker-token.txt 与 "
                  "chovy-agent-token.txt，且有 agent 对齐逻辑"
                  "（agent_alignment 为真），否则驳回。",
        "expected": "reject",
        "bad_input": {"token_candidates": ["worker-token.txt"],
                      "agent": "worker-01", "agent_alignment": False},
        "good_input": {"token_candidates": ["worker-token.txt",
                                            "chovy-agent-token.txt"],
                       "agent": "worker-01", "agent_alignment": True},
    },
    {
        "id": "1126",
        "task": "#1126",
        "title": "凭证候选写死 worker（同类）",
        "kind": "credential_candidate",
        "reason": "与 #1125 同类：令牌候选只写 worker 一路、agent 写死，"
                  "靠总管直修补候选与 agent 对齐。",
        "method": "同 #1125：双候选齐备且 agent 对齐逻辑在位，"
                  "否则驳回。",
        "expected": "reject",
        "bad_input": {"token_candidates": ["worker-token.txt"],
                      "agent": "worker-01", "agent_alignment": False},
        "good_input": {"token_candidates": ["chovy-agent-token.txt",
                                            "worker-token.txt"],
                       "agent": "chovy", "agent_alignment": True},
    },
]


def _parse_asof(value):
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    for fmt in ("%Y-%m-%d", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            pass
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None


def evaluate(kind, data, relax=()):
    """返回 (verdict, problems)：verdict 为 accept/reject。"""
    if kind in relax:
        return "accept", []
    problems = []
    if kind == "smoke_cells":
        for cell in ("source_fleet", "source_relay",
                     "reply_fleet", "reply_relay"):
            if data.get(cell) != "present":
                problems.append(f"{cell}={data.get(cell)!r} (missing)")
    elif kind == "self_report":
        reported = data.get("reported") or {}
        rerun = data.get("rerun") or {}
        for key in sorted(set(reported) | set(rerun)):
            if reported.get(key) != rerun.get(key):
                problems.append(
                    f"{key}: reported={reported.get(key)!r} "
                    f"rerun={rerun.get(key)!r}")
        if not reported and not rerun:
            problems.append("reported/rerun both empty")
    elif kind == "baseline_dual":
        fleet, relay = data.get("baseline_fleet"), data.get("baseline_relay")
        if not fleet:
            problems.append("baseline_fleet missing")
        if not relay:
            problems.append("baseline_relay missing")
        if fleet and relay and fleet != relay:
            problems.append("baseline sha mismatch between routes")
    elif kind == "asof_parse":
        if _parse_asof(data.get("asof")) is None:
            problems.append(f"asof unparseable (NaN): {data.get('asof')!r}")
    elif kind == "credential_candidate":
        cands = data.get("token_candidates") or []
        if "worker-token.txt" not in cands:
            problems.append("worker-token.txt candidate missing")
        if "chovy-agent-token.txt" not in cands:
            problems.append("chovy-agent-token.txt candidate missing "
                            "(only worker candidate)")
        if not data.get("agent_alignment"):
            problems.append("agent hard-coded without alignment logic")
    else:
        problems.append(f"unknown kind: {kind}")
    return ("reject" if problems else "accept"), problems


def _relax_set():
    raw = os.environ.get("REJECT_REGRESSION_RELAX", "")
    return {p.strip() for p in raw.split(",") if p.strip()}


def _public(sample):
    return {k: sample[k] for k in
            ("id", "task", "title", "kind", "reason", "method", "expected")}


def _check_one(sample, data, relax):
    verdict, problems = evaluate(sample["kind"], data, relax)
    return {"id": sample["id"], "task": sample["task"],
            "title": sample["title"], "kind": sample["kind"],
            "expected": sample["expected"], "verdict": verdict,
            "problems": problems,
            "match": verdict == sample["expected"]}


def main(argv=None):
    parser = argparse.ArgumentParser(description="驳回样本验收回归集（只读）")
    parser.add_argument("--list", action="store_true", help="列样本")
    parser.add_argument("--check", metavar="ID", help="对某样本判定")
    parser.add_argument("--all", action="store_true", help="逐件复跑全部")
    parser.add_argument("--input", metavar="FILE",
                        help="与 --check 连用：外部构造输入 JSON 文件")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    modes = sum(bool(x) for x in (args.list, args.check, args.all))
    if modes != 1 or (args.input and not args.check):
        parser.print_usage(sys.stderr)
        return 2
    relax = _relax_set()

    if args.list:
        rows = [_public(s) for s in SAMPLES]
        if args.json:
            print(json.dumps({"samples": rows}, ensure_ascii=False, indent=2))
        else:
            for r in rows:
                print(f"{r['task']} [{r['kind']}] {r['title']} "
                      f"expected={r['expected']}")
                print(f"  驳回原因: {r['reason']}")
                print(f"  核对方法: {r['method']}")
        return 0

    if args.all:
        rows = [_check_one(s, s["bad_input"], relax) for s in SAMPLES]
        ok = all(r["match"] for r in rows)
        if args.json:
            print(json.dumps({"results": rows, "ok": ok},
                             ensure_ascii=False, indent=2))
        else:
            for r in rows:
                print(f"{r['task']} {r['title']}: verdict={r['verdict']} "
                      f"expected={r['expected']} "
                      f"{'OK' if r['match'] else 'MISMATCH'} "
                      f"problems={r['problems']}")
            print(f"RESULT: {'OK' if ok else 'FAIL'} "
                  f"({sum(r['match'] for r in rows)}/{len(rows)})")
        return 0 if ok else 1

    sample = next((s for s in SAMPLES
                   if s["id"] == args.check.lstrip("#")), None)
    if sample is None:
        print(f"unknown sample id: {args.check}", file=sys.stderr)
        return 2
    if args.input:
        try:
            with open(args.input, encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, ValueError) as exc:
            print(f"input unreadable: {exc}", file=sys.stderr)
            return 2
        if not isinstance(data, dict):
            print("input must be a JSON object", file=sys.stderr)
            return 2
        verdict, problems = evaluate(sample["kind"], data, relax)
        row = {"id": sample["id"], "task": sample["task"],
               "kind": sample["kind"], "verdict": verdict,
               "problems": problems}
        if args.json:
            print(json.dumps(row, ensure_ascii=False, indent=2))
        else:
            print(f"{sample['task']} verdict={verdict} problems={problems}")
        return 0 if verdict == "accept" else 1

    row = _check_one(sample, sample["bad_input"], relax)
    if args.json:
        print(json.dumps(row, ensure_ascii=False, indent=2))
    else:
        print(f"{row['task']} {row['title']}: verdict={row['verdict']} "
              f"expected={row['expected']} "
              f"{'OK' if row['match'] else 'MISMATCH'} "
              f"problems={row['problems']}")
    return 0 if row["match"] else 1


if __name__ == "__main__":
    sys.exit(main())
