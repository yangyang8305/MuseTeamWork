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
  tests-stubs tests/ 桩合跑：node --test tests/test_*.mjs
              （tests/ 内全部 test_*.mjs 展开、排序后逐个传给
              node --test，与 node-verify 同法；目录不能直接交给
              node --test，Node 24 会把目录当模块加载而报
              Cannot find module。tests/*.py 归 Python
              全套，tests/*.sh 按 README 单跑。）

摘要行（JSONL，每行一个对象，追加不覆盖）字段：
  suite（套件名）、total（总数）、passed（通过）、failed（失败）、
  skipped（跳过）、elapsed_seconds（耗时秒）、timestamp（UTC ISO 8601）、
  exit_code（该套命令退出码）。子集跑或异常时另有可选 note 字段说明。
  python 套件有失败时另有 failed_tests 字段：unittest 输出里
  FAIL:/ERROR: 行提取的失败用例名清单（全过时无该字段）；只改摘要，
  不改计数口径（任务 #636）。
计数来源：unittest 取最后一个 "Ran N tests" 及其后的 OK/FAILED 行
（任务 #605：旧版取首个，子集跑时测试自身的打桩输出会抢先）；
node --test 取结尾的计数行，TAP 式（"# tests N"）与 Node 24 默认
spec 式（"ℹ tests N"）两种格式都认。

用法：
  python3 run_tests.py [--only SUITE ...] [--file NAME]
                       [--root DIR] [--summary PATH] [--timeout SECONDS]
  不带 --only 即跑三套。--file NAME 为小规模验证用：只跑文件名等于
  NAME 的测试文件（摘要行带 note 标注子集跑）；--root 默认当前目录；
  --summary 默认 <root>/tests/run-summary.jsonl。

单套超时保护（任务 #607）：每套命令有超时上限，默认 900 秒，可用
--timeout 秒数或环境变量 RUN_TESTS_TIMEOUT 改（命令行优先）。超时
时先 terminate，5 秒后仍不退出再 kill；摘要行 exit_code 记 124
（与 timeout(1) 的超时退出码一致），note 写明 timeout、套件名与
超时秒数，计数记为未知（total/passed/failed/skipped 保持 0），不
阻塞后续套件，汇总退出码非 0。无超时时行为与之前完全一致。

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

# 单套超时保护（任务 #607）：默认上限 900 秒；超时退出码 124 与
# timeout(1) 一致；terminate 后等 TERMINATE_GRACE_SECONDS 再 kill。
DEFAULT_TIMEOUT_SECONDS = 900
TIMEOUT_EXIT_CODE = 124
TERMINATE_GRACE_SECONDS = 5
TIMEOUT_ENV_VAR = "RUN_TESTS_TIMEOUT"

REQUIRED_FIELDS = ("suite", "total", "passed", "failed", "skipped",
                   "elapsed_seconds", "timestamp", "exit_code")

_UNIT_RAN = re.compile(r"^Ran (\d+) tests? in ", re.M)
_UNIT_FAILED = re.compile(r"^FAILED \(([^)]*)\)", re.M)
_UNIT_OK = re.compile(r"^OK(?: \(([^)]*)\))?", re.M)
# unittest 失败详情段的段首行（任务 #636）：
# "FAIL: test_foo (tests.test_x.TestX)" / "ERROR: test_bar (...)"。
_UNIT_FAIL_NAME = re.compile(r"^(?:FAIL|ERROR): (.+)$", re.M)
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


def _failed_test_names(text, runs):
    """Failed test names from the last run block's FAIL:/ERROR: lines.

    In unittest output the FAIL:/ERROR: detail sections print after
    the tests finish and before the final 'Ran N tests' line. Only the
    segment after the previous block's summary line (the last OK/FAILED
    line before the final 'Ran N tests' line, if any) is read, so an
    earlier look-alike block echoed by a stub test cannot leak stale
    names in. The summary search is bounded to the text before the
    final 'Ran' line: an unbounded search could match the final
    summary line itself and push the segment start past the detail
    sections. Returns names in first-seen order, deduplicated; the
    name keeps its class qualifier, e.g.
    'test_foo (tests.test_x.TestX)'.
    """
    last = runs[-1]
    head = text[:last.start()]
    summaries = list(_UNIT_FAILED.finditer(head)) + list(
        _UNIT_OK.finditer(head))
    start = max((m.end() for m in summaries), default=0)
    seen = set()
    names = []
    for name in _UNIT_FAIL_NAME.findall(text[start:last.start()]):
        name = name.strip()
        if name and name not in seen:
            seen.add(name)
            names.append(name)
    return names


def parse_unittest_output(text):
    """Parse unittest discover output -> counts dict, or None if unparseable.

    Counts follow unittest's own summary: total from the LAST
    'Ran N tests' line and the OK/FAILED line after it, failed =
    failures + errors, skipped from that line. Taking the last block
    matters: a test run's own output may contain earlier look-alike
    summary blocks (e.g. stub tests echoing fake summaries), only the
    trailing block is the real result. When the last block has
    failures, the dict also carries 'failed_tests': the failing test
    names taken from that block's FAIL:/ERROR: lines (task #636);
    when nothing failed the key is absent, so the counts shape is
    unchanged for passing runs.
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
    counts = {"total": total, "passed": total - n_failed - skipped,
              "failed": n_failed, "skipped": skipped}
    if n_failed:
        names = _failed_test_names(text, runs)
        if names:
            counts["failed_tests"] = names
    return counts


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
    tests-stubs commands likewise expand tests/test_*.mjs (sorted,
    full paths) instead of passing the tests/ directory (Node 24
    loads a directory argument as a module and fails).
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
        files = sorted(glob.glob(
            os.path.join(root, "tests", "test_*.mjs")))
        if not files:
            return None
        return ["node", "--test"] + files
    raise ValueError("unknown suite: %r" % (suite,))


def resolve_timeout(cli_value=None):
    """Resolve the per-suite timeout in seconds.

    Precedence: --timeout value > RUN_TESTS_TIMEOUT env var >
    DEFAULT_TIMEOUT_SECONDS (900). An unset or unparseable env var
    falls back to the default (with a stderr warning when unparseable).
    """
    if cli_value is not None:
        return cli_value
    raw = os.environ.get(TIMEOUT_ENV_VAR)
    if raw is None or raw.strip() == "":
        return DEFAULT_TIMEOUT_SECONDS
    try:
        return float(raw)
    except ValueError:
        print("run_tests: warning: %s=%r is not a number; using %s"
              % (TIMEOUT_ENV_VAR, raw, DEFAULT_TIMEOUT_SECONDS),
              file=sys.stderr)
        return DEFAULT_TIMEOUT_SECONDS


def _format_timeout(timeout):
    """Format a timeout value for notes ('900' not '900.0')."""
    return "%g" % (timeout,)


def _terminate_process(proc, grace_seconds=TERMINATE_GRACE_SECONDS):
    """Terminate a hung process; kill it if still alive after the grace.

    SIGTERM first so the suite can clean up; SIGKILL only when it
    does not exit within `grace_seconds`.
    """
    proc.terminate()
    try:
        proc.wait(timeout=grace_seconds)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()


def _run_command(cmd, cwd, timeout=None):
    """Run one suite command; return (code, output, elapsed, timed_out).

    timeout=None means no limit (the pre-#607 behaviour: wait forever).
    On timeout the process is terminated (then killed after the grace
    period), code is TIMEOUT_EXIT_CODE (124) and timed_out is True.
    """
    start = datetime.now(timezone.utc)
    timed_out = False
    try:
        proc = subprocess.Popen(cmd, cwd=cwd, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, text=True)
    except FileNotFoundError as exc:
        output = "run_tests: cannot start %s: %s\n" % (cmd[0], exc)
        code = 127
    except OSError as exc:
        output = "run_tests: cannot start %s: %s\n" % (cmd[0], exc)
        code = 127
    else:
        try:
            stdout, stderr = proc.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            timed_out = True
            _terminate_process(proc)
            stdout, stderr = proc.communicate()
            output = (stdout or "") + (stderr or "")
            output += ("run_tests: timed out after %s seconds; "
                       "process terminated\n" % _format_timeout(timeout))
            code = TIMEOUT_EXIT_CODE
        else:
            output = (stdout or "") + (stderr or "")
            code = proc.returncode
    elapsed = (datetime.now(timezone.utc) - start).total_seconds()
    return code, output, elapsed, timed_out


def run_command(cmd, cwd, timeout=None):
    """Run one suite command; return (exit_code, combined_output, elapsed).

    timeout=None means no limit. On timeout exit_code is
    TIMEOUT_EXIT_CODE (124); see _run_command for the kill sequence.
    """
    code, output, elapsed, _timed_out = _run_command(cmd, cwd, timeout)
    return code, output, elapsed


def run_suite(suite, root, file_filter=None, runner=run_command,
              timeout=None):
    """Run one suite and return its summary record (not yet written).

    timeout is the per-suite limit in seconds (None = no limit). When
    the default runner is used and the suite times out, the record's
    exit_code is TIMEOUT_EXIT_CODE (124) and its note says timeout with
    the suite name and the timeout seconds; counts stay 0 (unknown).
    Stub runners keep the two-argument runner(cmd, cwd) protocol from
    task #605 and are never passed a timeout.
    """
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
    if runner is run_command:
        code, output, elapsed, timed_out = _run_command(
            cmd, suite_cwd(suite, root), timeout)
    else:
        code, output, elapsed = runner(cmd, suite_cwd(suite, root))
        timed_out = False
    record["elapsed_seconds"] = round(elapsed, 3)
    record["exit_code"] = code
    if timed_out:
        timeout_note = ("timeout after %s seconds (suite %s)"
                        % (_format_timeout(timeout), suite))
        record["note"] = ((record.get("note", "") + " | ")
                          if "note" in record else "") + timeout_note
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
            runner=run_command, timeout=None):
    """Run the selected suites in order; return the aggregate exit code.

    A failing suite never stops the later ones; every suite appends
    exactly one summary line. Aggregate exit code is 0 only when every
    suite exited 0 (a suite that could not start counts as failed).
    A timed-out suite counts as failed (exit_code 124) and the later
    suites still run.
    """
    aggregate = 0
    for suite in selected:
        record, output = run_suite(suite, root, file_filter, runner, timeout)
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
    parser.add_argument("--timeout", type=float, default=None,
                        metavar="SECONDS",
                        help="per-suite timeout in seconds (default: 900; "
                             "or set the %s environment variable)"
                        % TIMEOUT_ENV_VAR)
    args = parser.parse_args(argv)
    root = os.path.abspath(args.root)
    summary_path = (os.path.abspath(args.summary) if args.summary
                    else os.path.join(root, DEFAULT_SUMMARY))
    timeout = resolve_timeout(args.timeout)
    return run_all(args.only, root, summary_path, args.file,
                   timeout=timeout)


if __name__ == "__main__":
    sys.exit(main())
