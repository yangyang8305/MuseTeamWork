#!/usr/bin/env python3
"""run_tests.py — 仓库测试三套合跑并写摘要（任务 #604）。

背景：15:49 与 17:49 两轮 Python 全套首跑摘要都没抓到（tail 截断、
进程中途被回收），跑过的证据随进程一起丢了。本脚本依次跑三套，
每套跑完把一行摘要追加进 tests/run-summary.jsonl，单套失败不中断
后续套件，最后汇总退出码（任一套失败则非 0）。

三套（python 与 tests-stubs 在仓库根运行，node-verify 在
<root>/verify 运行；命令与计数口径一律沿用现有跑法，本脚本不改
任何现有测试的行为与计数）：
  python      Python 全套：python3 -m unittest discover -s tests
              （tests/ 内全部 Python 测试，按 tests/README.md 的跑法；
              tests/ 无 __init__.py，故不用 -t；根目录
              test_ghostbus_archive*.py 是归档校验单文件，
              不计入全套口径。）
  node-verify node verify 层：在 <root>/verify 目录下跑
              node --test test_*.mjs（只含 test_*.mjs；verify/ 内
              非测试实现文件不交给 node --test。任务 #605 返工：
              旧版把根目录 test_*.mjs 与 verify/*.mjs 全交给
              node --test，其中 3 个实现文件会挂住进程。）
  tests-stubs tests/ 桩合跑：node --test tests/
              （tests/ 内全部 .mjs 桩测试一次合跑；tests/*.py 归 Python
              全套，tests/*.sh 按 README 单跑。）

摘要行（JSONL，每行一个对象，追加不覆盖）字段：
  suite（套件名）、total（总数）、passed（通过）、failed（失败）、
  skipped（跳过）、elapsed_seconds（耗时秒）、timestamp（UTC ISO 8601）、
  exit_code（该套命令退出码）。子集跑或异常时另有可选 note 字段说明。
计数来源：unittest 取最后一个 "Ran N tests" 及其后的 OK/FAILED 行
（任务 #605：旧版取首个，子集跑时测试自身的打桩输出会抢先）；
node --test 取结尾的计数行，TAP 式（"# tests N"）与 Node 24 默认
spec 式（"ℹ tests N"）两种格式都认。

用法：
  python3 run_tests.py [--only SUITE ...] [--file NAME]
                       [--root DIR] [--summary PATH]
  不带 --only 即跑三套。--file NAME 为小规模验证用：只跑文件名等于
  NAME 的测试文件（摘要行带 note 标注子集跑）；--root 默认当前目录；
  --summary 默认 <root>/tests/run-summary.jsonl。

摘要文件不入库：部署时在仓库根 .gitignore 补一行 tests/run-summary.jsonl。
（共享区根目前没有 .gitignore；本次只交付脚本与测试，不部署，部署与
现网验收交下一轮；见任务 #604 回报。）
只用标准库；不联网、不读令牌、不写共享区以外的文件。
"""

import argparse
import glob
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone

SUITES = ("python", "node-verify", "tests-stubs")
DEFAULT_SUMMARY = os.path.join("tests", "run-summary.jsonl")

REQUIRED_FIELDS = ("suite", "total", "passed", "failed", "skipped",
                   "elapsed_seconds", "timestamp", "exit_code")

_UNIT_RAN = re.compile(r"^Ran (\d+) tests? in ", re.M)
_UNIT_FAILED = re.compile(r"^FAILED \(([^)]*)\)", re.M)
_UNIT_OK = re.compile(r"^OK(?: \(([^)]*)\))?", re.M)
_NODE_COUNT = re.compile(
    r"^[#\u2139] (tests|pass|fail|skipped|cancelled|todo) (\d+)", re.M)


def _kv_pairs(fragment):
    """Parse 'failures=2, errors=1, skipped=3' into a dict of ints."""
    out = {}
    for part in fragment.split(","):
        part = part.strip()
        if "=" in part:
            key, value = part.split("=", 1)
            try:
                out[key.strip()] = int(value.strip())
            except ValueError:
                pass
    return out


def parse_unittest_output(text):
    """Parse unittest discover output -> counts dict, or None if unparseable.

    Counts follow unittest's own summary: total from the LAST
    'Ran N tests' line and the OK/FAILED line after it, failed =
    failures + errors, skipped from that line. Taking the last block
    matters: a test run's own output may contain earlier look-alike
    summary blocks (e.g. stub tests echoing fake summaries), only the
    trailing block is the real result.
    """
    text = text or ""
    runs = list(_UNIT_RAN.finditer(text))
    if not runs:
        return None
    total = int(runs[-1].group(1))
    tail = text[runs[-1].end():]
    failed = _UNIT_FAILED.search(tail)
    if failed:
        kv = _kv_pairs(failed.group(1))
        n_failed = kv.get("failures", 0) + kv.get("errors", 0)
        skipped = kv.get("skipped", 0)
    else:
        ok = _UNIT_OK.search(tail)
        if not ok:
            return None
        kv = _kv_pairs(ok.group(1) or "") if ok.group(1) else {}
        n_failed = 0
        skipped = kv.get("skipped", 0)
    return {"total": total, "passed": total - n_failed - skipped,
            "failed": n_failed, "skipped": skipped}


def parse_node_output(text):
    """Parse `node --test` summary -> counts dict, or None if unparseable.

    Accepts both the TAP summary ('# tests N') and Node 24's default
    spec summary ('ℹ tests N').
    """
    counts = {}
    for key, value in _NODE_COUNT.findall(text or ""):
        counts[key] = int(value)
    if "tests" not in counts or "pass" not in counts:
        return None
    return {"total": counts["tests"], "passed": counts["pass"],
            "failed": counts.get("fail", 0),
            "skipped": counts.get("skipped", 0)}


def suite_cwd(suite, root):
    """Working directory for one suite's command.

    node-verify runs inside <root>/verify (its test files live there);
    the other suites run at the repo root.
    """
    if suite == "node-verify":
        return os.path.join(root, "verify")
    return root


def build_command(suite, root, file_filter=None):
    """Build the command list for one suite, or None to skip it.

    file_filter is an exact test filename (e.g. 'test_alert_push.py');
    a suite is skipped when the file does not belong to it.
    node-verify commands are relative to suite_cwd(): only the
    test_*.mjs basenames under <root>/verify are passed (never the
    verify/ implementation files, never repo-root test files).
    """
    if suite == "python":
        cmd = [sys.executable, "-m", "unittest", "discover", "-s", "tests"]
        if file_filter:
            if not file_filter.endswith(".py"):
                return None
            cmd += ["-p", file_filter]
        return cmd
    if suite == "node-verify":
        files = sorted(glob.glob(
            os.path.join(root, "verify", "test_*.mjs")))
        if file_filter:
            files = [f for f in files
                     if os.path.basename(f) == file_filter]
        if not files:
            return None
        return ["node", "--test"] + [os.path.basename(f) for f in files]
    if suite == "tests-stubs":
        if file_filter:
            if not file_filter.endswith(".mjs"):
                return None
            target = os.path.join(root, "tests", file_filter)
            if not os.path.isfile(target):
                return None
            return ["node", "--test", target]
        return ["node", "--test", os.path.join(root, "tests")]
    raise ValueError("unknown suite: %r" % (suite,))


def run_command(cmd, cwd):
    """Run one suite command; return (exit_code, combined_output, elapsed)."""
    start = datetime.now(timezone.utc)
    try:
        proc = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
        output = (proc.stdout or "") + (proc.stderr or "")
        code = proc.returncode
    except FileNotFoundError as exc:
        output = "run_tests: cannot start %s: %s\n" % (cmd[0], exc)
        code = 127
    except OSError as exc:
        output = "run_tests: cannot start %s: %s\n" % (cmd[0], exc)
        code = 127
    elapsed = (datetime.now(timezone.utc) - start).total_seconds()
    return code, output, elapsed


def run_suite(suite, root, file_filter=None, runner=run_command):
    """Run one suite and return its summary record (not yet written)."""
    record = {"suite": suite, "total": 0, "passed": 0, "failed": 0,
              "skipped": 0, "elapsed_seconds": 0.0,
              "timestamp": datetime.now(timezone.utc).isoformat(
                  timespec="seconds").replace("+00:00", "Z"),
              "exit_code": 0}
    if file_filter:
        record["note"] = "subset run: file=%s" % file_filter
    cmd = build_command(suite, root, file_filter)
    if cmd is None:
        record["exit_code"] = 2
        record["note"] = (record.get("note", "") + " | " if file_filter
                          else "") + "no matching test files; suite skipped"
        return record, None
    code, output, elapsed = runner(cmd, suite_cwd(suite, root))
    record["elapsed_seconds"] = round(elapsed, 3)
    record["exit_code"] = code
    parser = parse_unittest_output if suite == "python" else parse_node_output
    counts = parser(output)
    if counts is None:
        record["note"] = (record.get("note", "") + " | " if "note" in record
                          else "") + "unparseable output; counts unknown"
    else:
        record.update(counts)
    return record, output


def append_summary(summary_path, record):
    """Append one summary record as a JSONL line (never overwrite)."""
    parent = os.path.dirname(os.path.abspath(summary_path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    with open(summary_path, "a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")


def run_all(selected, root, summary_path, file_filter=None,
            runner=run_command):
    """Run the selected suites in order; return the aggregate exit code.

    A failing suite never stops the later ones; every suite appends
    exactly one summary line. Aggregate exit code is 0 only when every
    suite exited 0 (a suite that could not start counts as failed).
    """
    aggregate = 0
    for suite in selected:
        record, output = run_suite(suite, root, file_filter, runner)
        append_summary(summary_path, record)
        if output:
            sys.stdout.write(output)
            if not output.endswith("\n"):
                sys.stdout.write("\n")
        print("run_tests: %s" % json.dumps(record, ensure_ascii=False))
        if record["exit_code"] != 0:
            aggregate = 1
    return aggregate


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Run the repo test suites and append one summary "
                    "line per suite to tests/run-summary.jsonl.")
    parser.add_argument("--only", nargs="+", choices=list(SUITES),
                        default=list(SUITES),
                        help="suites to run (default: all three)")
    parser.add_argument("--file", default=None, metavar="NAME",
                        help="small-scale check: only run the test file "
                             "named NAME in each suite")
    parser.add_argument("--root", default=os.getcwd(),
                        help="repo root (default: current directory)")
    parser.add_argument("--summary", default=None,
                        help="summary JSONL path (default: "
                             "<root>/tests/run-summary.jsonl)")
    args = parser.parse_args(argv)
    root = os.path.abspath(args.root)
    summary_path = (os.path.abspath(args.summary) if args.summary
                    else os.path.join(root, DEFAULT_SUMMARY))
    return run_all(args.only, root, summary_path, args.file)


if __name__ == "__main__":
    sys.exit(main())
