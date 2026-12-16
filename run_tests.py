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
  probe-console-live 现网 CDP 冒烟探针（任务 #731）：跑
              tests/probe_console_live.py，对现网控制台
              （http://100.126.115.63:8380，经组网代理）报首页状态
              码、逐标签页高度（只在 1600x900 基准视口判上限：总览
              ≤1080、其余 ≤1350）与四视口截图路径；超限判 FAIL。
              探针结果单独写一行进 tests/run-summary.jsonl（含各页
              高度、截图路径与 PASS/FAIL）。单次总时限有界：子进程
              超时上限 120 秒（--probe-timeout /
              RUN_TESTS_PROBE_TIMEOUT 可改小，不可改大；超时记
              exit 124、不阻塞后续套件）；现网不可达时探针快速失败
              （退出码 2）并在摘要 note 里写明原因；探针脚本缺失时
              本层明确报错（退出码 2），不得静默跳过、不得记通过。

摘要行（JSONL，每行一个对象，追加不覆盖）字段：
  suite（套件名）、total（总数）、passed（通过）、failed（失败）、
  skipped（跳过）、elapsed_seconds（耗时秒）、timestamp（UTC ISO 8601）、
  exit_code（该套命令退出码）、title（合跑汇总标题，任务 #733：
  '通过/总数'，有超时文件时分母含超时文件数并注明排除数，如
  '552/561（9 项超时未计入）'；无超时时与总数一致，如 '552/552'）。
  子集跑或异常时另有可选 note 字段说明。
  python 套件有失败时另有 failed_tests 字段：unittest 输出里
  FAIL:/ERROR: 行提取的失败用例名清单（全过时无该字段）；只改摘要，
  不改计数口径（任务 #636）。node-verify 与 tests-stubs 套件有失败
  时同样有 failed_tests 字段：node --test 输出里 "✖ <名> (<耗时>)"
  行（spec 式）或 "not ok N - <名>" 行（TAP 式）提取的失败用例名
  清单（全过时无该字段；只改摘要，不改计数口径，任务 #654）。
  逐文件跑的聚合路径（任务 #651 的 _run_suite_per_file）已汇总各
  文件的 failed_tests，不另起一套。
计数来源：unittest 取最后一个 "Ran N tests" 及其后的 OK/FAILED 行
（任务 #605：旧版取首个，子集跑时测试自身的打桩输出会抢先）；
node --test 取结尾的计数行，TAP 式（"# tests N"）与 Node 24 默认
spec 式（"ℹ tests N"）两种格式都认；node 失败用例名取 "✖ <名>
(<耗时>)" 行（spec 式，含缩进的子用例与失败的父用例；文件级失败
时该行是文件名）或 "not ok N - <名>" 行（TAP 式），首次出现顺序、
去重。

用法：
  python3 run_tests.py [--only SUITE ...] [--file NAME]
                       [--root DIR] [--summary PATH] [--timeout SECONDS]
                       [--file-timeout SECONDS] [--workers N]
  不带 --only 即跑三套。--file NAME 为小规模验证用：只跑文件名等于
  NAME 的测试文件（摘要行带 note 标注子集跑）；--root 默认当前目录；
  --summary 默认 <root>/tests/run-summary.jsonl。

单套超时保护（任务 #607）：每套命令有超时上限，默认 900 秒，可用
--timeout 秒数或环境变量 RUN_TESTS_TIMEOUT 改（命令行优先）。超时
时先 terminate，5 秒后仍不退出再 kill；摘要行 exit_code 记 124
（与 timeout(1) 的超时退出码一致），note 写明 timeout、套件名与
超时秒数，计数记为未知（total/passed/failed/skipped 保持 0），不
阻塞后续套件，汇总退出码非 0。无超时时行为与之前完全一致。

单文件超时（任务 #651）：在 #607 单套超时之外，每层套件再按文件
设超时，逐文件跑、逐文件汇总计数：
  node-verify 与 tests-stubs：逐文件调 node --test，汇总各文件计数
  （total/passed/failed/skipped 相加）；python 层逐文件调
  unittest discover -p，同样汇总。只汇总已完成文件的输出；每个文
  件的输出照常打印，便于留证。无用例文件（如只含现网脚本、无
  TestCase 的 test_385_integration_system.py）单跑时报 "Ran 0
  tests"、退出码 5，计 0、不影响套件退出码（整套跑时它同样无害）。
语义：单文件超时只杀该文件进程，该文件记入摘要新字段
timed_out_files（每项含 file 文件名、timeout_seconds 超时秒数、
last_output_lines 最后输出行），不计入 failed 计数、不影响套件
与整轮退出码；其余文件与后续套件继续跑。原因：挂住多为瞬态环境
问题（如 15:49 的端口竞态），超时本身不判整轮失败，但文件失败状
态与证据必须在摘要里单独可见。
单文件超时值可配：--file-timeout 秒数或环境变量
RUN_TESTS_FILE_TIMEOUT（命令行优先，缺省用每层默认值）；整套上限
仍沿用 --timeout / RUN_TESTS_TIMEOUT。#607 的整套超时（默认 900
秒）作为外层兜底：整套设一个 deadline，每个文件分到的超时取
min(单文件超时, 套件剩余时间)；整套 deadline 耗尽仍按旧行为
（exit 124、note 写 timeout、计数未知、不阻塞后续套件）。
单文件超时默认值（实测依据见各层常量注释）：
  node-verify 180 秒（建议下限 120 秒；正常单文件约 1 至 20 秒，
  15:49 挂住超 9 分钟）；python 层与 tests-stubs 层按现网实测留余
  量（见 DEFAULT_FILE_TIMEOUT_SECONDS）。
只改超时相关处，不改计数口径、套件行为与预检逻辑。
摘要文件不入库：部署时在仓库根 .gitignore 补一行 tests/run-summary.jsonl。
（共享区根目前没有 .gitignore；本次只交付脚本与测试，不部署，部署与
现网验收交下一轮；见任务 #604 回报。）
逐文件有界并发（任务 #656）：#651 的逐文件串行跑让全套耗时由约
6.3 分钟涨到 12.2 分钟（tests-stubs 层 198.1 秒→547.6 秒）。
逐文件跑时加有界并发：默认同时跑 4 个文件，可用 --workers N 或
环境变量 RUN_TESTS_WORKERS 改（命令行优先；workers=1 即串行，
与 #651 一致）。每个文件仍是独立子进程，单文件超时只杀该文件、
摘要列名、其余继续；逐文件输出仍按文件顺序汇总，不乱序；每个
文件分到的超时仍是 min(单文件超时, 套件剩余时间），整套
deadline 耗尽仍按 #607 旧行为（exit 124、note 写 timeout、计数
未知、不阻塞后续套件）。单文件超时默认值不变（每层 180 秒）。
只用标准库；不联网、不读令牌、不写共享区以外的文件。

合跑汇总标题（任务 #733）：逐文件跑只汇总已完成文件的计数，
超时文件不计入 total/passed，旧摘要行只看通过/总数会写成
'552/552'、把 9 个超时文件藏起来。run_all 写摘要行前给每条记录
加 title 字段：无超时时 '通过/总数' 与总数一致；有超时文件时
分母含超时文件数并注明排除数，如 '552/561（9 项超时未计入）'。
只动汇总标题相关处，不改计数口径与套件行为。

夹具预检（任务 #648，#650 返工，#719 扩到 .html）：跑套件前先扫
tests/test_*.mjs 与 verify/test_*.mjs 里约定引用的外部夹具文件
（仓库根 server-*.mjs、core.mjs、tools.mjs、server-v*.mjs.b64，
以及同目录 .html 夹具如 console-ui-706.html／console-v80.html），
缺失时在套件开始前就报缺哪一个文件、哪一行引用它，不进套件；
夹具齐全时不影响正常跑。只改预检相关处，不改计数口径与套件行为。
#650 返工（总管已核实 #648 的基线错版判断误报）：①引用旧版本号
不是错版——旧版本基线是合法的 diff 目标，不再拿引用版本与仓库
最高版本比；②server.mjs 不与最新版本基线比对内容——它是 12 月
3 日钉住的旧版共享夹具；③候选列表（如 resolveBaseline 的候选）
按“任一存在即通过”判，只有同一组候选全部不存在才报缺失，并报
全部候选与引用行。#719（15:49 轮现网发现：#706 界面测试引用的
console-ui-706.html／console-v80.html 缺失时旧预检放行、套件跑
到该文件才在顶层失败）：.html 夹具与 .mjs 夹具不同，引用多在测
试头注里点名或同目录读文件（无 "../"），故另扫一遍——注释行里
出现的裸 .html 文件名、代码行里读文件上下文中的 .html 引用都认，
同目录解析；URL、模板占位符、import 行不认。

夹具从 Git 历史物化（任务 #1003）：仓库根历史版本文件被删除后，
被 tests/／verify/ 引用的夹具在工作区缺失、预检全红。预检发现
缺失夹具时，用 git log 通用查找该路径最近存在过的提交（不写死
任何删除提交号），把内容物化到本次运行的临时目录，再在测试期望
路径建指向临时文件的符号链接（建不了链接时复制临时副本），套件
照常读到；跑完（无论成败）先删链接／副本、再回收临时目录，仓库
根不留历史文件。Git 历史也找不到的夹具仍报真缺失、预检失败、
套件不启动，不静默跳过。预检输出区分现存／已从 Git 历史物化／
真缺失三类计数（按候选组计，可复算）。

临时目录统一回收（任务 #827）：全套测试在 /tmp 留下的 mkdtemp 临时目录
（.mjs 的 fs.mkdtempSync 与 .py 的 tempfile.mkdtemp，共 62 处泄漏点，
各用不同前缀；另有 verify/ 的 1 处）不逐文件补 after()，改为套件级
统一回收：main() 启动时在系统临时目录下建一个专用根目录
run-tests-XXXXXX，把 TMPDIR 指向它（Node 的 os.tmpdir() 与 Python
的 tempfile 都认 TMPDIR），全部子进程的临时目录都落进该根目录；
全套跑完（无论成败）整个删掉，/tmp 不再新增测试临时目录，且只删
自己的子树，不动其他进程的 /tmp 文件。15MB 桩文件目录
（test_console_state_slim.mjs）同样落进该根目录，随整树回收；该文件
自带的 after() 清理保留不动。写死 /tmp 的固定名文件（如
/tmp/webgl-policy-*.txt、console-ui-*.cdp.html，共 5 个文件）不受
TMPDIR 影响：它们是固定名、每轮覆盖、不累积，不在本次清理范围内；
单文件直接跑（node --test / python -m unittest）时仍走 /tmp，
不在本次口径内。只改本文件的 main() 与新增两个小函数，不改计数
口径、套件行为与预检逻辑。
"""

import argparse
import ast
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

SUITES = ("python", "node-verify", "tests-stubs", "probe-console-live")
DEFAULT_SUMMARY = os.path.join("tests", "run-summary.jsonl")

# 现网 CDP 冒烟探针层（任务 #731）：探针脚本相对仓库根的路径、单次
# 总时限上限 120 秒（--probe-timeout / RUN_TESTS_PROBE_TIMEOUT 可
# 改小，不可改大；见 resolve_probe_timeout）。时限在两处 enforcement：
# run_tests 层用子进程超时杀掉超限探针；探针自身也在 probe() 内按
# timeout 设 deadline，独立跑时同样有界。
PROBE_SUITE = "probe-console-live"
PROBE_SCRIPT_REL = os.path.join("tests", "probe_console_live.py")
PROBE_TIMEOUT_SECONDS = 120
PROBE_TIMEOUT_ENV_VAR = "RUN_TESTS_PROBE_TIMEOUT"
PROBE_REFERENCE_VIEWPORT = "1600x900"

# 单套超时保护（任务 #607）：默认上限 900 秒；超时退出码 124 与
# timeout(1) 一致；terminate 后等 TERMINATE_GRACE_SECONDS 再 kill。
DEFAULT_TIMEOUT_SECONDS = 900
TIMEOUT_EXIT_CODE = 124
TERMINATE_GRACE_SECONDS = 5
TIMEOUT_ENV_VAR = "RUN_TESTS_TIMEOUT"

# 单文件超时（任务 #651）：每层默认值（秒），--file-timeout /
# RUN_TESTS_FILE_TIMEOUT 未给时用。实测依据（2026-12-08 复刻仓库
# 逐文件实测，64 个文件全跑完、无超时；见任务 #651 回报）：
#   node-verify：单文件 180 秒（任务指定；建议下限 120 秒，正常
#   单文件约 1 至 20 秒，15:49 挂住超 9 分钟；复刻内唯一文件
#   test_ghostbus_events_headseq.mjs 实测 0.3 秒）。
#   python：180 秒（总管 2026-12-08 18:49 轮修正：#651 的 60 秒是
#   复刻仓库数字，真实仓库里 test_console_height_check.py 单跑
#   79.6 秒、9 项，60 秒下被误杀、9 项静默漏计；180 秒留 2 倍余量）。
#   tests-stubs：180 秒（实测 55 个文件最慢 66.7 秒
#   test_bulk_review_retry.mjs、次慢 66.6 秒
#   test_auto_reassign_readback_v2.mjs，余量约 2.7 倍）。
DEFAULT_FILE_TIMEOUT_SECONDS = {"node-verify": 180,
                                "python": 180,
                                "tests-stubs": 180}
FILE_TIMEOUT_ENV_VAR = "RUN_TESTS_FILE_TIMEOUT"
# 有界并发（任务 #656）：逐文件跑时同时在跑的文件数上限。
# --workers N / RUN_TESTS_WORKERS 未给时用 DEFAULT_WORKERS；
# workers=1 即逐文件串行（与 #651 行为一致）。
DEFAULT_WORKERS = 4
WORKERS_ENV_VAR = "RUN_TESTS_WORKERS"
# 超时文件摘要里留的最后输出行数。
LAST_OUTPUT_LINES = 10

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
# node --test 失败用例名（任务 #654）：spec 式每行 "✖ <名> (<耗时>)"
# （子用例缩进、失败的父用例也有一行；结尾 "✖ failing tests:" 详情段
# 重复同一行，去重后只留一次；"✖ failing tests:" 本身无耗时后缀，
# 不会误入）与 TAP 式 "not ok N - <名>"。仓库内自带 TAP 形回显
# （test_fleet_ws_*.mjs 的 "not ok N <名>"）没有 " - " 分隔符，
# 不会误入。
_NODE_FAIL_SPEC = re.compile(r"\s*✖ (.+) \([^)]*\)$")
_NODE_FAIL_TAP = re.compile(r"\s*not ok \d+ - (.+)$")


# ---- 夹具预检（任务 #648，#650 返工，#719 扩到 .html） ----
# 测试文件约定引用的外部夹具文件：仓库根的 server-*.mjs、core.mjs、
# tools.mjs、server-v*.mjs.b64，以及同目录 .html 夹具
# （console-ui-706.html、console-v80.html 等，见 #719）。
# .mjs 引用通常出现在 path.join(HERE, "..",
# "server-....mjs")、fs.readFileSync("../server.mjs")、BASELINE_*
# 的默认候选路径等引号字符串里；import 语句的模块名（如 "node:test"）
# 不是夹具，不扫。.html 引用见 #719：测试头注点名或同目录读文件。
_FIXTURE_BASENAME = re.compile(
    r"^(?:server(?:-[^/\\]+)?\.mjs(?:\.b64)?|core\.mjs|tools\.mjs)$")
_FIXTURE_VERSIONED = re.compile(r"^server-v(\d+)\.mjs(?:\.b64)?$")
_QUOTED_STRING = re.compile(r"""["']([^"'\n]{1,200})["']""")
_FIXTURE_SCAN_GLOBS = (
    os.path.join("tests", "test_*.mjs"),
    os.path.join("verify", "test_*.mjs"),
)

# ---- .html 夹具（任务 #719，#726 返工） ----
# .html 夹具与 .mjs 夹具不同：引用多在测试头注里点名（如
# "// 夹具：同目录 console-ui-706.html、console-v80.html"）或同目录
# 读文件（如 fs.readFileSync(path.join(HERE, "console-ui-706.html"))），
# 行里没有 "../"，旧的只扫父目录引用的逻辑认不到。
# 只认两类：①注释行里的裸 .html 文件名；②代码行里读文件上下文
# （readFileSync/createReadStream/existsSync/path.join/
# path.resolve/open/readdir）中的引号 .html 引用。URL、模板占位符、import
# 行、非读文件上下文的普通字符串（如 HTML 片段里的 href）不认，
# 避免把测试内联的页面片段误当夹具。任务 #726 删掉旧规则③（引号里
# 的裸 .html 文件名即算引用）：扩展名表里的 "a.html" 等普通字符串
# 不是文件引用。
# 任务 #726（17:49 轮新版预检报 12 个缺失、套件未启动，全是误报）：
# ①注释里的 .html 只是更长点分名的前缀（如 console-ui-701.html.b64、
# console-v36.html.dec，.b64/.dec 才是夹具/基线，.html 只是解码目标）
# 或路径里的一段（如 /tmp/xxx-mut.html、"tools.mjs / board.html" 里
# 的 board.html），不算夹具引用；②规则 ③（引号裸 .html 即算引用）
# 过宽——引号里不在读文件上下文的普通字符串（如扩展名表里的 "a.html"）
# 不是文件引用，删掉，只留读文件上下文；③同一解析器的候选列表
# （如 ["console-v82.html", "console-ui-712.html"] 二选一）算一组，
# 任一存在即通过；写文件行（writeFileSync 往临时目录建桩，如
# board.html）建的是运行时桩，不是既存夹具，不算引用。
_FIXTURE_HTML_BASENAME = re.compile(r"^[^/\\]+\.html$")
_HTML_TOKEN = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_.\-]*\.html\b")
_FILE_ACCESS = (
    "readFileSync", "writeFileSync", "createReadStream", "existsSync",
    "path.join", "path.resolve", "readdir",
)
_COMMENT_START = ("//", "#", "*", "<!--")


def _is_comment_line(line):
    """该行是否为注释行（头注点名 .html 夹具的行）。"""
    stripped = line.lstrip()
    return stripped.startswith(_COMMENT_START)


def _html_basename(reference):
    """引号字符串的 basename 是 .html 文件名时返回它，否则返回 None。"""
    name = reference.replace("\\", "/").rstrip("/").split("/")[-1]
    return name if _FIXTURE_HTML_BASENAME.match(name) else None


def _line_has_file_access(line):
    """该行是否在读文件上下文（读/写/判存/拼路径）。"""
    return any(marker in line for marker in _FILE_ACCESS) or "open(" in line


def _line_writes_file(line):
    """该行是否只写文件（任务 #726）：writeFileSync 往临时目录建桩
    （如 verify/test_ghostbus_events_headseq.mjs 里往 hdir 写 board.html）
    建的是运行时桩，不是既存夹具，不算引用。"""
    return "writeFileSync" in line or "createWriteStream" in line


_READ_MARKERS = ("readFileSync", "createReadStream", "existsSync",
                "readdir", "open(")


def _line_reads_file(line):
    """该行是否有读文件动作（任务 #726）：与只写文件区分开——
    writeFileSync 行里常带 path.join 拼写目标路径，那只是写目标，
    不是读既存夹具；只有带读标记时才算读。"""
    return any(marker in line for marker in _READ_MARKERS)


def _is_exists_guard_line(line):
    """[#1874] existsSync 守卫行：合并候选的
    const __missing... = ["../server-....mjs"].some((p) => !existsSync(...))
    本意是夹具缺失时 skip，守卫字符串不是必填夹具引用，预检不扫。
    只认 __missing 变量 + .some( + existsSync 三者同行，真引用
    （readFileSync 等）不在此列，缺失仍报。"""
    return "__missing" in line and ".some(" in line and "existsSync" in line


def _html_token_false_positive(text, m):
    """注释行里的 .html 词是否误报（任务 #726）。

    两类不算引用：①词后紧跟 "."，它是更长点分名的前缀（如
    console-ui-701.html.b64、console-v36.html.dec，.b64/.dec 才是
    夹具/基线）；②词前是路径里的一段——词前（允许隔空格）是 "/"
    （如 /tmp/xxx-mut.html、"tools.mjs / board.html" 里的 board.html）；
    ③词前紧跟 "="，它是赋值示例（如 CONSOLE_HTML=baseline.html，
    #1870 实证两处注释占位、代码不引用）；④词后紧跟 "（.b64）"
    或 "(.b64)"，它是明文/.b64 二选一的候选说明（如 batch1913
    合入后 console-ui-756.html（.b64）明文，代码候选首项为现行
    console.html，2026-12-16 13:09 轮全套预检误拦实证）。
    其余注释词（如 #706 头注点名的 console-ui-706.html）照旧认。
    """
    if text[m.end():].startswith(("（.b64）", "(.b64)")):
        return True
    if m.end() < len(text) and text[m.end()] == ".":
        return True
    if m.start() > 0 and text[m.start() - 1] == "=":
        return True
    return re.search(r"/\s*$", text[:m.start()]) is not None


# 占位符口径（#957/#960 两例）：测试注释里写方括号占位符形式的
# console 路径（如 [console-vNN.html]、[path/to/console-vNN.html]），
# 那是给读者看的路径形状示例、不是真实夹具引用，旧预检却把其中的
# .html 词当缺失夹具、全套未启动。口径：只忽略明显占位写法——
# 方括号/尖括号/花括号包裹的路径、含 path-to（或 path_to）字样的
# 占位名、引号串本身带方括号的写法；注释头注点名的真实夹具实名
# （如 console-v80.html 这类带版本号的实名，未被占位括号包裹、
# 不含 path-to）照旧认，不得一刀切忽略注释导致真缺失漏报。
# "no-such-" 前缀是负面用例故意指向不存在文件的命名约定
# （2026-12-16 #1891 合入 test_408/410 后预检误拦全套实证）：
# 这类引用期望解析抛错，文件存在反而破坏用例，故不算夹具引用。
_PLACEHOLDER_MARKERS = ("path-to", "path_to", "no-such-")
_PLACEHOLDER_PAIRS = (("[", "]"), ("<", ">"), ("{", "}"))


def _is_placeholder_name(name):
    """文件名本身是否为占位名（含 path-to/path_to 字样）。"""
    lowered = name.lower()
    return any(marker in lowered for marker in _PLACEHOLDER_MARKERS)


def _is_placeholder_reference(raw):
    """引号串是否为占位写法：含 path-to 字样，或串内带方括号
    （如 "[console-vNN.html]"、"../[server-vNN.mjs]"）。真实路径
    字面量不含方括号，故不误伤；候选数组的方括号在引号外，不受
    影响。"""
    if _is_placeholder_name(raw):
        return True
    return "[" in raw or "]" in raw


def _html_token_is_placeholder(text, m):
    """注释行里的 .html 词是否为占位写法（#957/#960）。

    两类不算引用：①词名含 path-to/path_to 字样（如
    path-to-console-vNN.html）；②词被方括号/尖括号/花括号包裹
    （如 [console-vNN.html]、[path/to/console-vNN.html]、
    <console-vNN.html>）——包裹判定看词前最近的开括号与词后
    最近的闭括号，中间不得再有同类括号。头注点名的真实实名
    不在任何占位括号内，照旧认。
    """
    if _is_placeholder_name(m.group(0)):
        return True
    # 词前路径段含 path-to（如 path-to/console-vNN.html）：词前
    # 紧邻的路径段是占位段，整串是占位路径形状。
    before = text[:m.start()]
    if re.search(r"path[-_]to/\s*$", before, re.IGNORECASE):
        return True
    after = text[m.end():]
    for open_ch, close_ch in _PLACEHOLDER_PAIRS:
        open_at = before.rfind(open_ch)
        if open_at < 0:
            continue
        if close_ch in before[open_at:]:
            continue
        close_at = after.find(close_ch)
        if close_at < 0:
            continue
        if open_ch in after[:close_at]:
            continue
        return True
    return False


def _ref_line_text(line):
    """引用行原文（去首尾空白，截断到合理长度），供拦截时定位。"""
    text = line.strip()
    if len(text) > 160:
        text = text[:157] + "..."
    return text


def _html_array_groups(line):
    """同一行里 .html 数组字面量的候选组（任务 #726）。

    如 ["console-v82.html", "console-ui-712.html"]：同一解析器的
    二选一候选列表。返回每组候选的 basename 清单（每组至少 2 个）；
    无数组候选时返回空清单。注释行不走这里（头注点名的多个夹具
    如 #706 的 console-ui-706.html、console-v80.html 是各必填的，
    不成组）。
    """
    groups = []
    for m in re.finditer(r"\[([^\]]*)\]", line):
        names = []
        for q in _QUOTED_STRING.finditer(m.group(1)):
            raw = q.group(1)
            if "${" in raw or raw.startswith(("http://", "https://")):
                continue
            if _is_placeholder_reference(raw):
                continue
            if "/" in raw.replace("\\", "/"):
                continue
            name = _html_basename(raw)
            if name is not None and name not in names:
                names.append(name)
        if len(names) >= 2:
            groups.append(names)
    return groups


def _fixture_basename(reference):
    """引号字符串的 basename 是夹具文件名时返回它，否则返回 None。"""
    name = reference.replace("\\", "/").rstrip("/").split("/")[-1]
    return name if _FIXTURE_BASENAME.match(name) else None


def _resolve_fixture_path(root, test_file, reference):
    """按引用解析夹具文件的实际路径；找不到返回 None。

    依次尝试：相对测试文件所在目录、相对仓库根、basename 落在仓库根、
    basename 落在测试文件所在目录。只认文件，不认目录。
    """
    test_dir = os.path.dirname(os.path.abspath(test_file))
    candidates = [
        os.path.join(test_dir, reference),
        os.path.join(root, reference),
        os.path.join(root, os.path.basename(reference)),
        os.path.join(test_dir, os.path.basename(reference)),
    ]
    for cand in candidates:
        path = os.path.normpath(cand)
        if os.path.isfile(path):
            return path
    return None


def _decode_b64_file(path):
    """读 .b64 文件并解码；解码失败返回 None。"""
    try:
        import base64
        with open(path, "rb") as f:
            return base64.b64decode(f.read().strip(), validate=False)
    except Exception:
        return None


def _check_fixture_baseline(root, resolved_path, basename):
    """已找到的夹具文件做基线核对；无问题返回 None，否则返回说明。

    任务 #650：只剩一条核对——引用 server-v<N>.mjs 时，若同名 .b64
    基线存在且解码内容与该文件不一致，即基线错版。以下两条旧判断
    已删（总管已核实为误报）：
    1. 引用旧版本号即错版：旧版本基线是合法的 diff 目标（quota
       测试以 server-v68.mjs 为基线），不再拿引用版本与仓库最高
       版本比。
    2. server.mjs 与最新版本基线比对内容：仓库根 server.mjs 是
       12 月 3 日钉住的旧版共享夹具，多处测试故意用它当旧基线或
       被测服务端。
    非版本化夹具（server-auto-reassign-live.mjs、core.mjs 等）只查
    存在，不做基线核对。
    """
    versioned = _FIXTURE_VERSIONED.match(basename)
    if versioned and not basename.endswith(".b64"):
        b64_path = os.path.join(root, basename + ".b64")
        if os.path.isfile(b64_path):
            expected = _decode_b64_file(b64_path)
            if expected is not None:
                with open(resolved_path, "rb") as f:
                    actual = f.read()
                if actual != expected:
                    return ("基线版本不对：%s 与同名 .b64 基线解码内容不一致"
                            % basename)
    return None


def _fixture_stem(basename):
    """候选组的键：去掉末尾 .b64 后的夹具名。

    同一测试文件里引用同一 stem 的 .mjs 与 .mjs.b64（如
    resolveBaseline 的候选 server-v64.mjs / server-v64.mjs.b64）
    视为同一组候选：任一存在即通过，只有全部不存在才报缺失。
    """
    if basename.endswith(".b64"):
        return basename[:-len(".b64")]
    return basename


def collect_fixture_references(root):
    """扫测试文件，返回约定的夹具引用清单。

    每条为 dict：test_file（相对仓库根的路径）、line（1 起的引用行）、
    reference（引号里的原串）、basename（夹具文件名）。同一测试文件
    对同一引用的多次出现只记首次出现行；import 行不扫。

    只认指向仓库根的引用：引号串本身含 ../，或同行有 ".." 父目录段
    （如 path.join(HERE, "..", "server-....mjs")）。运行时临时文件
    （如 path.join(tmp, "server-under-test.mjs")）不是仓库根夹具，
    不认——否则 #647 这类测试在夹具齐全时也会被误拦。

    任务 #719（.html 夹具）：另扫一遍 .html 引用——注释行里的裸
    .html 文件名（测试头注点名，如 "// 夹具：同目录
    console-ui-706.html"）、代码行里读文件上下文中的引号 .html
    引用、引号里的裸 .html 文件名；同目录解析（_resolve_fixture_path
    已覆盖测试文件所在目录）。URL、模板占位符、import 行、非读文件
    上下文的普通字符串不认。同一测试文件对同一 .html 文件名的多次
    出现只记首次出现行。

    任务 #726（17:49 轮 12 个误报）：①注释里的 .html 只是更长点分名
    的前缀（.html.b64/.html.dec）或路径里的一段（前面紧跟 "/"，如
    /tmp/xxx-mut.html、"tools.mjs / board.html"）时不认；②删掉规则
    ③——引号裸 .html 不在读文件上下文时不算引用（扩展名表里的
    "a.html" 等）；③同一解析器的候选数组（单行或跨行的 .html 数组
    字面量，如 [console-v82.html, console-ui-712.html]）成一组
    （alt_group），任一存在即通过，组内文件名在同文件别处被点名
    时也并入该组；④只写文件的行（writeFileSync 往临时目录建桩）
    不算引用。
    """
    refs = []
    seen = set()
    # .html 引用按 (test_file, "html:"+basename) 去重后的记录，供候选
    # 组去重合并时回填 alt_group（任务 #726）。
    html_ref_by_key = {}
    # 同一 basename 在多个候选组出现的组员身份（batch1913 实证：
    # console.html 先入一组、后与 console-ui-756.html 同组，去重
    # 只留首次会让后一组只剩缺失成员而误拦）。
    seen_alt_membership = set()
    for pattern in _FIXTURE_SCAN_GLOBS:
        for test_file in sorted(glob.glob(os.path.join(root, pattern))):
            try:
                with open(test_file, encoding="utf-8",
                          errors="replace") as f:
                    lines = f.readlines()
            except OSError:
                continue
            rel = os.path.relpath(test_file, root)
            # [#1874] 本文件 existsSync 守卫声明的可选夹具名：节内
            # 候选数组/注释再点名同一文件也属可选，不算必填引用。
            _guard_basenames = set()
            for _gl in lines:
                if _is_exists_guard_line(_gl):
                    for _qm in _QUOTED_STRING.finditer(_gl):
                        _guard_basenames.add(
                            _qm.group(1).replace("\\", "/").split("/")[-1])
            for lineno, line in enumerate(lines, 1):
                if line.lstrip().startswith("import "):
                    continue
                if _is_exists_guard_line(line):  # [#1874] 守卫行不扫
                    continue
                if ('"../"' not in line and "'../'" not in line
                        and '".."' not in line and "'..'" not in line
                        and "../" not in line):
                    continue
                for m in _QUOTED_STRING.finditer(line):
                    raw = m.group(1)
                    if "${" in raw or raw.startswith(("http://",
                                                      "https://")):
                        continue
                    if _is_placeholder_reference(raw):
                        continue
                    basename = _fixture_basename(raw)
                    if basename is None or basename in _guard_basenames:
                        continue  # [#1874] 守卫声明的可选夹具
                    if ("../" not in raw and '".."' not in line
                            and "'..'" not in line):
                        continue
                    key = (rel, raw)
                    if key in seen:
                        continue
                    seen.add(key)
                    refs.append({"test_file": rel, "line": lineno,
                                 "reference": raw, "basename": basename,
                                 "line_text": _ref_line_text(line)})
            # —— 任务 #719：.html 夹具第二遍 ——
            # 任务 #726：多行候选数组（如 resolveUiSource 里
            # for (const cand of [ path.join(.., "console-v82.html"),
            # path.join(.., "console-ui-712.html"), ])）跨行写，逐行
            # 跟踪方括号深度，数组内的引用属同一候选组。
            alt_array_start = None
            bracket_depth = 0
            for lineno, line in enumerate(lines, 1):
                if line.lstrip().startswith("import "):
                    continue
                if _is_exists_guard_line(line):  # [#1874] 守卫行不扫
                    continue
                if _is_comment_line(line):
                    # 注释行：先去掉 URL，再扫裸 .html 文件名；
                    # #726：更长点分名的前缀与路径里的一段不算引用。
                    text = re.sub(r"https?://\S+", "", line)
                    for m in _HTML_TOKEN.finditer(text):
                        if _html_token_false_positive(text, m):
                            continue
                        if _html_token_is_placeholder(text, m):
                            # #957/#960：方括号占位符/path-to 占位名
                            # 只是路径形状示例，不是夹具引用。
                            continue
                        basename = m.group(0)
                        if basename in _guard_basenames:
                            continue  # [#1874] 守卫声明的可选夹具
                        key = (rel, "html:" + basename)
                        if key in seen:
                            continue
                        seen.add(key)
                        ref = {"test_file": rel, "line": lineno,
                               "reference": basename,
                               "basename": basename,
                               "line_text": _ref_line_text(line)}
                        refs.append(ref)
                        html_ref_by_key[key] = ref
                    continue
                # 非注释行：先算本行方括号深度，决定是否在候选数组内。
                opens = line.count("[")
                closes = line.count("]")
                if bracket_depth == 0 and opens > closes:
                    alt_array_start = lineno
                bracket_depth = max(0, bracket_depth + opens - closes)
                if not _line_has_file_access(line):
                    # 任务 #726：删掉旧规则③——不在读文件上下文的
                    # 代码行（如扩展名表里的 "a.html"）不是文件引用，
                    # 整行跳过。
                    if bracket_depth == 0:
                        alt_array_start = None
                    continue
                if _line_writes_file(line) and not _line_reads_file(line):
                    # 任务 #726：只写文件的行（往临时目录建桩）不算引用。
                    if bracket_depth == 0:
                        alt_array_start = None
                    continue
                # 本行候选组：多行数组用数组起始行分组，单行数组用
                # _html_array_groups 分组；组外引用不带 alt_group。
                line_groups = _html_array_groups(line)
                for m in _QUOTED_STRING.finditer(line):
                    raw = m.group(1)
                    if "${" in raw or raw.startswith(("http://",
                                                      "https://")):
                        continue
                    if _is_placeholder_reference(raw):
                        continue
                    basename = _html_basename(raw)
                    if basename is None or basename in _guard_basenames:
                        continue  # [#1874] 守卫声明的可选夹具
                    # 本次出现的候选组（先算出来：去重时也要用——
                    # 同一文件名先在头注出现、后在候选数组出现时，
                    # 首次记录仍要并入候选组，否则组里缺成员）。
                    alt = None
                    if alt_array_start is not None:
                        alt = ("multi", rel, alt_array_start)
                    else:
                        for names in line_groups:
                            if basename in names:
                                alt = ("single", rel, lineno, tuple(names))
                                break
                    key = (rel, "html:" + basename)
                    if key in seen:
                        if alt is not None:
                            old = html_ref_by_key.get(key)
                            if old is not None and old.get("alt_group") is None:
                                old["alt_group"] = alt
                                seen_alt_membership.add((key, alt))
                            elif (key, alt) not in seen_alt_membership:
                                seen_alt_membership.add((key, alt))
                                refs.append({
                                    "test_file": rel, "line": lineno,
                                    "reference": raw,
                                    "basename": basename,
                                    "line_text": _ref_line_text(line),
                                    "alt_group": alt})
                        continue
                    seen.add(key)
                    if alt is not None:
                        seen_alt_membership.add((key, alt))
                    ref = {"test_file": rel, "line": lineno,
                           "reference": raw, "basename": basename,
                           "line_text": _ref_line_text(line)}
                    if alt is not None:
                        ref["alt_group"] = alt
                    refs.append(ref)
                    html_ref_by_key[key] = ref
                if bracket_depth == 0:
                    alt_array_start = None
    # —— 任务 #726：候选组合并 ——
    # 同一测试文件里，候选组里的文件名在别处（头注、别行）被点名时，
    # 仍属同一组：任一存在即通过。否则头注点名一次就会把候选成员
    # 当成必填，候选组形同虚设（如 #712 的 console-ui-712.html
    # 在头注第 4 行已点名，解析器候选数组在第 34–35 行）。
    group_names = {}
    for ref in refs:
        group = ref.get("alt_group")
        if group is not None:
            group_names.setdefault(group, set()).add(ref["basename"])
    for ref in refs:
        if ref.get("alt_group") is not None:
            continue
        for group, names in group_names.items():
            # alt_group 第 2 元就是所属测试文件：只合并同一文件内的点名。
            if group[1] == ref["test_file"] and ref["basename"] in names:
                ref["alt_group"] = group
                break
    return refs


def _git_toplevel(root):
    """仓库顶层目录；root 不在 Git 仓库里时返回 None。"""
    try:
        out = subprocess.run(
            ["git", "-C", root, "rev-parse", "--show-toplevel"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            timeout=30)
    except (OSError, subprocess.SubprocessError):
        return None
    if out.returncode != 0:
        return None
    top = out.stdout.decode("utf-8", "replace").strip()
    return top or None


def _git_history_content(root, rel_paths):
    """从 Git 历史取回 rel_paths 中第一个可恢复路径的最新内容。

    通用实现（任务 #1003，不写死删除提交号）：对每个候选路径用
    git log --all 列出触碰过它的提交（新到旧），逐个用
    git cat-file -e <提交>:<路径> 确认该提交里文件存在（删除
    提交本身文件已不存在，会被跳过），首个存在者即该路径最近
    存在过的版本，git show 取内容。路径以参数数组传递并加
    --literal-pathspecs，含空格／特殊字符的路径不经 shell、
    不被当 pathspec 通配符。找不到返回 None。
    返回 (commit, rel_path, content_bytes)。
    """
    top = _git_toplevel(root)
    if top is None:
        return None
    # root 相对仓库顶层的前缀（root 即顶层时为空）。
    prefix = os.path.relpath(os.path.abspath(root), top)
    if prefix == ".":
        prefix = ""
    for rel in rel_paths:
        if not rel or rel.startswith(".."):
            continue
        git_rel = os.path.join(prefix, rel) if prefix else rel
        git_rel = git_rel.replace(os.sep, "/")
        try:
            log = subprocess.run(
                ["git", "--literal-pathspecs", "-C", top, "log",
                 "--all", "--format=%H", "--", git_rel],
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                timeout=60)
        except (OSError, subprocess.SubprocessError):
            continue
        if log.returncode != 0:
            continue
        commits = [c.strip() for c in
                   log.stdout.decode("utf-8", "replace").splitlines()
                   if c.strip()]
        for commit in commits:
            spec = "%s:%s" % (commit, git_rel)
            try:
                probe = subprocess.run(
                    ["git", "-C", top, "cat-file", "-e", spec],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL, timeout=30)
                if probe.returncode != 0:
                    continue
                show = subprocess.run(
                    ["git", "-C", top, "show", spec],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL, timeout=60)
            except (OSError, subprocess.SubprocessError):
                continue
            if show.returncode == 0:
                return commit, rel, show.stdout
    return None


def _fixture_candidate_locations(root, members):
    """缺失候选组在工作区里的期望路径清单（去重、限仓库内）。

    与 _resolve_fixture_path 同口径：相对测试目录、相对仓库根、
    basename 落仓库根、basename 落测试目录。裸 basename 引用
    （.html 夹具）两种落点都建链接，测试按任一口径读都能读到。
    """
    root_abs = os.path.abspath(root)
    locations = []
    for ref in members:
        test_dir = os.path.dirname(
            os.path.join(root_abs, ref["test_file"]))
        if "/" in ref["reference"]:
            # 带路径的引用（如 ../server-x.mjs）落点明确，只建该处。
            cands = (os.path.join(test_dir, ref["reference"]),
                     os.path.join(root_abs, ref["reference"]))
        else:
            # 裸 basename（.html 夹具）落点两种口径都建。
            cands = (os.path.join(root_abs, ref["basename"]),
                     os.path.join(test_dir, ref["basename"]))
        for cand in cands:
            path = os.path.normpath(cand)
            if os.path.commonpath([root_abs, path]) != root_abs:
                continue
            if path not in locations:
                locations.append(path)
    return locations


def _materialize_fixture_group(root, members, materialize_dir, report):
    """把一组缺失夹具从 Git 历史物化；成功返回记录，失败返回 None。

    内容写进 materialize_dir（临时目录），期望路径建符号链接
    指向它（链接失败时复制临时副本）；链接／副本逐个记进
    report["links"]，跑完由 cleanup_materialized_fixtures 删除，
    仓库根不留历史文件。已有路径（哪怕是坏链接／目录）绝不覆盖。
    """
    root_abs = os.path.abspath(root)
    # 候选的仓库相对路径：引用解析出的期望路径优先，其次根目录
    # basename、测试目录 basename（历史文件多在根目录）。
    found = None
    chosen = None
    for ref in members:
        rel_paths = []
        for loc in _fixture_candidate_locations(root, [ref]):
            rel = os.path.relpath(loc, root_abs)
            if rel not in rel_paths:
                rel_paths.append(rel)
        found = _git_history_content(root, rel_paths)
        if found is not None:
            chosen = ref
            break
    if found is None:
        # .b64 夹具本身从未进 Git、但同名原文在历史里时（如
        # server-v87.mjs.b64，原文 server-v87.mjs 在删除提交父版），
        # 取原文内容编码成 .b64 物化，测试解码口径不变（17:49 轮实测）。
        import base64 as _b64
        for ref in members:
            if not ref["basename"].endswith(".b64"):
                continue
            rel_paths = []
            for loc in _fixture_candidate_locations(root, [ref]):
                rel = os.path.relpath(loc, root_abs)
                if rel.endswith(".b64"):
                    rel = rel[:-4]
                if rel not in rel_paths:
                    rel_paths.append(rel)
            raw = _git_history_content(root, rel_paths)
            if raw is not None:
                commit, rel_path, raw_content = raw
                found = (commit, rel_path + ".b64",
                         _b64.b64encode(raw_content))
                chosen = ref
                break
    if found is None:
        return None
    commit, rel_path, content = found
    os.makedirs(materialize_dir, exist_ok=True)
    import hashlib
    dest_name = chosen["basename"]
    dest = os.path.join(materialize_dir, dest_name)
    if os.path.exists(dest):
        with open(dest, "rb") as f:
            if f.read() != content:
                dest_name = "%s-%s" % (
                    hashlib.sha256(rel_path.encode()).hexdigest()[:12],
                    dest_name)
                dest = os.path.join(materialize_dir, dest_name)
    if not os.path.exists(dest):
        with open(dest, "wb") as f:
            f.write(content)
    links = []
    for loc in _fixture_candidate_locations(root, [chosen]):
        if os.path.lexists(loc):
            continue
        if not os.path.isdir(os.path.dirname(loc)):
            continue
        try:
            os.symlink(dest, loc)
            kind = "symlink"
        except OSError:
            try:
                with open(loc, "wb") as f:
                    f.write(content)
                kind = "copy"
            except OSError:
                continue
        entry = {"path": loc, "target": dest, "kind": kind}
        links.append(entry)
        report.setdefault("links", []).append(entry)
    if not links:
        return None
    return {"basename": chosen["basename"], "commit": commit,
            "rel_path": rel_path, "materialized_path": dest,
            "bytes": len(content), "links": links,
            "test_file": chosen["test_file"], "line": chosen["line"]}


def cleanup_materialized_fixtures(report):
    """删除物化时建的符号链接／临时副本；返回实际删除个数。

    只删 report 里记录、且仍是链接（或记录为副本的普通文件）的
    路径，不碰其他文件；删完仓库根不新增历史文件。
    """
    removed = 0
    for entry in (report or {}).get("links", []):
        path = entry["path"]
        try:
            if os.path.islink(path):
                os.unlink(path)
                removed += 1
            elif entry.get("kind") == "copy" and os.path.isfile(path):
                os.unlink(path)
                removed += 1
        except OSError:
            continue
    return removed


def format_fixture_precheck_report(report):
    """预检三类计数一行：现存／已从 Git 历史物化／真缺失（按组）。"""
    report = report or {}
    existing = len(report.get("existing", []))
    materialized = len(report.get("materialized", []))
    missing = len(report.get("missing", []))
    lines = ["run_tests: 夹具预检：现存 %d 组，已从 Git 历史物化 "
             "%d 组，真缺失 %d 组（共 %d 组）"
             % (existing, materialized, missing,
                existing + materialized + missing)]
    for item in report.get("materialized", []):
        lines.append(
            "run_tests: 夹具已物化 %s（Git 提交 %s 的 %s，%d 字节，"
            "临时链接 %d 处，跑完清理）"
            % (item["basename"], item["commit"][:12],
               item["rel_path"], item["bytes"], len(item["links"])))
    return "\n".join(lines)


def check_fixtures(root, materialize_dir=None, report=None):
    """夹具预检：返回问题清单，每条为 dict。

    kind 为 "missing"（夹具文件不存在）或 "baseline_mismatch"
    （存在但基线版本不对）。每条带 test_file、line、reference、
    message；夹具齐全时返回空清单。

    候选组（任务 #650）：同一测试文件里同一 stem 的引用（如
    server-v64.mjs 与 server-v64.mjs.b64）是同一组候选，任一存在
    即通过，不做基线核对；只有同一组候选全部不存在才报一条缺失，
    message 里列出全部候选与各自的引用行。直接引用（组内只有一个
    成员）缺失时照旧报缺失文件名与引用行。

    候选组（任务 #726）：带 alt_group 的 .html 引用（如解析器
    [console-v82.html, console-ui-712.html] 二选一）也按组算，
    任一存在即通过，全部缺失才报一条。

    任务 #1003：给了 materialize_dir 时，缺失组先尝试从 Git
    历史物化到该临时目录并在期望路径建临时链接，成功即不报
    问题；历史也找不到仍报 missing。report（dict）回填三类
    清单 existing／materialized／missing 与 links，计数可复算；
    不给 materialize_dir 时行为与旧版一致（只报缺失）。
    """
    if report is None:
        report = {}
    report.setdefault("existing", [])
    report.setdefault("materialized", [])
    report.setdefault("missing", [])
    report.setdefault("links", [])
    problems = []
    groups = {}
    order = []
    for ref in collect_fixture_references(root):
        if ref.get("alt_group") is not None:
            key = ("alt", ref["test_file"], ref["alt_group"])
        else:
            key = (ref["test_file"], _fixture_stem(ref["basename"]))
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(ref)
    for key in order:
        members = groups[key]
        test_file = members[0]["test_file"]
        resolved = None
        for ref in members:
            resolved = _resolve_fixture_path(
                root, os.path.join(root, ref["test_file"]),
                ref["reference"])
            if resolved is not None:
                break
        if resolved is None:
            if materialize_dir is not None:
                record = _materialize_fixture_group(
                    root, members, materialize_dir, report)
                if record is not None:
                    report["materialized"].append(record)
                    continue
            report["missing"].append({
                "basename": members[0]["basename"],
                "candidates": [m["basename"] for m in members],
                "test_file": test_file, "line": members[0]["line"]})
            if len(members) == 1:
                ref = members[0]
                message = ("缺失夹具文件 %s（被 %s 第 %d 行引用：%s）"
                           % (ref["basename"], ref["test_file"],
                              ref["line"],
                              ref.get("line_text", "")))
            else:
                rendered = "、".join(
                    "%s（第 %d 行：%s）"
                    % (m["basename"], m["line"],
                       m.get("line_text", ""))
                    for m in members)
                message = ("缺失夹具文件：候选 %s 均不存在"
                           "（被 %s 引用）" % (rendered, test_file))
            problems.append({
                "kind": "missing",
                "test_file": test_file, "line": members[0]["line"],
                "line_text": members[0].get("line_text", ""),
                "reference": members[0]["reference"],
                "candidates": [{"reference": m["reference"],
                                "basename": m["basename"],
                                "line": m["line"],
                                "line_text": m.get("line_text", "")}
                               for m in members],
                "message": message})
            continue
        report["existing"].append({
            "basename": members[0]["basename"],
            "candidates": [m["basename"] for m in members],
            "test_file": test_file, "line": members[0]["line"],
            "resolved_path": resolved})
        if len(members) == 1:
            ref = members[0]
            detail = _check_fixture_baseline(
                root, resolved, ref["basename"])
            if detail:
                problems.append({
                    "kind": "baseline_mismatch",
                    "test_file": ref["test_file"], "line": ref["line"],
                    "line_text": ref.get("line_text", ""),
                    "reference": ref["reference"],
                    "message": ("%s（被 %s 第 %d 行引用：%s）"
                                % (detail, ref["test_file"], ref["line"],
                                   ref.get("line_text", "")))})
    return problems


def _is_main_guard(node):
    """If 节点是否为 if __name__ == "__main__": 守卫（两种写法）。"""
    if not isinstance(node, ast.If):
        return False
    test = node.test
    if not isinstance(test, ast.Compare) or len(test.ops) != 1:
        return False
    if not isinstance(test.ops[0], ast.Eq):
        return False
    sides = [test.left] + list(test.comparators)
    names = [n.id for n in sides if isinstance(n, ast.Name)]
    consts = [n.value for n in sides if isinstance(n, ast.Constant)]
    return "__name__" in names and "__main__" in consts


def _toplevel_exit_hits(tree):
    """AST 扫模块级顶层退出/用例执行，返回 [(lineno, kind)]。

    任务 #996：test_diag_bundle_forbidden_981.py 曾在顶层执行全部
    用例并 sys.exit，unittest discover import 时抛 SystemExit 记
    loader 红。口径：模块级（不在函数/类定义内、不在 __main__
    守卫内）的 sys.exit 调用、raise SystemExit、以及顶层
    for/while 循环里跑 assert 或调用 test_*/check* 函数的用例
    执行循环，命中即报。注释/字符串里的 sys.exit 不报（AST
    天然满足）。
    """
    hits = []

    def loop_runs_cases(node):
        for sub in ast.walk(node):
            if isinstance(sub, ast.Assert):
                return True
            if isinstance(sub, ast.Call):
                func = sub.func
                name = ""
                if isinstance(func, ast.Name):
                    name = func.id
                elif isinstance(func, ast.Attribute):
                    name = func.attr
                if name.startswith("test_") or name.startswith("check"):
                    return True
        return False

    def walk(node):
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef,
                                  ast.ClassDef)):
                continue
            if _is_main_guard(child):
                continue
            if isinstance(child, ast.Call):
                func = child.func
                if (isinstance(func, ast.Attribute)
                        and func.attr == "exit"
                        and isinstance(func.value, ast.Name)
                        and func.value.id == "sys"):
                    hits.append((child.lineno, "sys.exit"))
            if isinstance(child, ast.Raise) and child.exc is not None:
                exc = child.exc
                name = ""
                if isinstance(exc, ast.Name):
                    name = exc.id
                elif isinstance(exc, ast.Call) and isinstance(
                        exc.func, ast.Name):
                    name = exc.func.id
                if name == "SystemExit":
                    hits.append((child.lineno, "raise SystemExit"))
            if isinstance(child, (ast.For, ast.While)) \
                    and loop_runs_cases(child):
                hits.append((child.lineno, "顶层用例执行循环"))
            walk(child)

    walk(tree)
    return hits


def check_toplevel_exit(root):
    """预检：扫 tests/test_*.py 顶层退出/用例执行（任务 #996）。

    返回与 check_fixtures 同格式的问题清单（kind=
    "toplevel_exit"，带 test_file、line、message）；无命中返回
    空清单。语法错误的文件不在本扫描报（discover 自会报）。
    """
    problems = []
    tests_dir = os.path.join(root, "tests")
    for path in sorted(glob.glob(os.path.join(tests_dir, "test_*.py"))):
        test_file = os.path.relpath(path, root)
        try:
            with open(path, encoding="utf-8") as f:
                tree = ast.parse(f.read(), filename=path)
        except (OSError, SyntaxError, UnicodeDecodeError):
            continue
        for lineno, kind in _toplevel_exit_hits(tree):
            problems.append({
                "kind": "toplevel_exit",
                "test_file": test_file, "line": lineno,
                "message": ("测试文件顶层退出/执行用例 %s"
                            "（%s 第 %d 行）：import 时即执行，"
                            "unittest discover 会记 loader 红；"
                            "请收进 main() 并以 __main__ 守卫调用"
                            % (kind, test_file, lineno))})
    return problems

def format_fixture_problems(problems):
    """把预检问题清单格式化为一行一条的可读文本。"""
    return "\n".join("run_tests: 夹具预检：%s" % p["message"]
                     for p in problems)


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


def _failed_node_test_names(text):
    """Failed test names from `node --test` output (task #654).

    spec 式取每行 "✖ <名> (<耗时>)"（含缩进的子用例与失败的父用
    例；文件级失败时该行是文件名，如 "✖ boom.mjs (90ms)"），TAP
    式取 "not ok N - <名>"。Returns names in first-seen order,
    deduplicated; the detail section after the summary repeats the
    same lines, so they collapse to one entry each. Only call when
    the summary reports failures; an empty result means "no names
    found", never a substitute for the counts.
    """
    seen = set()
    names = []
    for line in (text or "").splitlines():
        match = _NODE_FAIL_SPEC.match(line) or _NODE_FAIL_TAP.match(line)
        if not match:
            continue
        name = match.group(1).strip()
        if name and name not in seen:
            seen.add(name)
            names.append(name)
    return names


def parse_node_output(text):
    """Parse `node --test` summary -> counts dict, or None if unparseable.

    Accepts both the TAP summary ('# tests N') and Node 24's default
    spec summary ('ℹ tests N'). When the summary reports failures,
    the dict also carries 'failed_tests': the failing test names
    taken from the '✖ <name> (<duration>)' lines (spec) or the
    'not ok N - <name>' lines (TAP) (task #654, same convention as
    #636's Python layer); when nothing failed the key is absent, so
    the counts shape is unchanged for passing runs. When failures
    are reported but no name line is found (e.g. a fixture with
    counts only), the key is likewise absent and the counts stand.
    """
    counts = {}
    for key, value in _NODE_COUNT.findall(text or ""):
        counts[key] = int(value)
    if "tests" not in counts or "pass" not in counts:
        return None
    result = {"total": counts["tests"], "passed": counts["pass"],
              "failed": counts.get("fail", 0),
              "skipped": counts.get("skipped", 0)}
    if result["failed"]:
        names = _failed_node_test_names(text)
        if names:
            result["failed_tests"] = names
    return result


def resolve_probe_timeout(cli_value=None):
    """Resolve the probe layer's total timeout in seconds (#731).

    Precedence: --probe-timeout value > RUN_TESTS_PROBE_TIMEOUT env
    var > PROBE_TIMEOUT_SECONDS (120). The value is capped at 120:
    a larger request is clamped to 120 with a stderr warning, so a
    single probe run can never hang the suite past 120 seconds. An
    unset or unparseable env var falls back to the default (with a
    stderr warning when unparseable); a non-positive value likewise
    falls back to the default.
    """
    if cli_value is not None:
        value = cli_value
    else:
        raw = os.environ.get(PROBE_TIMEOUT_ENV_VAR)
        if raw is None or raw.strip() == "":
            return PROBE_TIMEOUT_SECONDS
        try:
            value = float(raw)
        except ValueError:
            print("run_tests: warning: %s=%r is not a number; using %s"
                  % (PROBE_TIMEOUT_ENV_VAR, raw, PROBE_TIMEOUT_SECONDS),
                  file=sys.stderr)
            return PROBE_TIMEOUT_SECONDS
    if value <= 0:
        print("run_tests: warning: probe timeout %r is not positive; "
              "using %s" % (value, PROBE_TIMEOUT_SECONDS), file=sys.stderr)
        return PROBE_TIMEOUT_SECONDS
    if value > PROBE_TIMEOUT_SECONDS:
        print("run_tests: warning: probe timeout %r exceeds the %s "
              "second cap; using %s"
              % (value, PROBE_TIMEOUT_SECONDS, PROBE_TIMEOUT_SECONDS),
              file=sys.stderr)
        return PROBE_TIMEOUT_SECONDS
    return value


def parse_probe_output(text):
    """Parse probe_console_live.py output -> result dict, or None.

    The probe prints one JSON line last (json.dumps of its result
    dict: url, homepageStatus, viewports {label: {heights,
    scrollWidths, screenshot, ...}}, failures, result PASS/FAIL).
    The last line starting with '{' that parses as JSON and carries
    a 'viewports' key is the result; anything else (e.g. the
    '无法执行：...' line when the probe cannot run) is not a result.
    """
    for line in reversed((text or "").splitlines()):
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            parsed = json.loads(line)
        except ValueError:
            continue
        if isinstance(parsed, dict) and "viewports" in parsed:
            return parsed
    return None


def probe_counts(parsed):
    """Counts + per-page heights for a parsed probe result (#731).

    total is the number of tab heights measured at the reference
    viewport (1600x900, where the limits apply); failed is the number
    of over-limit failures the probe reported; passed is the rest.
    When the reference viewport is absent (e.g. a custom --viewports
    run), total falls back to the heights counted over all viewports.
    Returns (counts dict, heights dict, viewports-heights dict).
    """
    viewports = parsed.get("viewports") or {}
    heights_map = {label: (vp.get("heights") or {})
                   for label, vp in viewports.items()}
    failures = parsed.get("failures") or []
    if PROBE_REFERENCE_VIEWPORT in heights_map:
        heights = heights_map[PROBE_REFERENCE_VIEWPORT]
    else:
        heights = {}
        for per_vp in heights_map.values():
            heights.update(per_vp)
    total = len(heights)
    failed = len(failures)
    counts = {"total": total,
              "passed": max(total - failed, 0),
              "failed": failed, "skipped": 0}
    return counts, heights, heights_map

def suite_cwd(suite, root):
    """Working directory for one suite's command.

    node-verify runs inside <root>/verify (its test files live there);
    the other suites run at the repo root.
    """
    if suite == "node-verify":
        return os.path.join(root, "verify")
    return root


def build_command(suite, root, file_filter=None, probe_timeout=None):
    """Build the command list for one suite, or None to skip it.

    file_filter is an exact test filename (e.g. 'test_alert_push.py');
    a suite is skipped when the file does not belong to it.
    node-verify commands are relative to suite_cwd(): only the
    test_*.mjs basenames under <root>/verify are passed (never the
    verify/ implementation files, never repo-root test files).
    tests-stubs commands likewise expand tests/test_*.mjs (sorted,
    full paths) instead of passing the tests/ directory (Node 24
    loads a directory argument as a module and fails).
    probe_timeout is the probe layer's total timeout in seconds
    (#731; None = resolve from --probe-timeout /
    RUN_TESTS_PROBE_TIMEOUT / 120 default, capped at 120).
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
    if suite == PROBE_SUITE:
        # 探针层（任务 #731）：一键跑全套即含探针；--file 只认探针脚本
        # 本身，其他文件名时本层无匹配文件（与另三层同法）。
        if file_filter and file_filter != "probe_console_live.py":
            return None
        return [sys.executable, PROBE_SCRIPT_REL, "--timeout",
                _format_timeout(resolve_probe_timeout(probe_timeout))]
    raise ValueError("unknown suite: %r" % (suite,))


def build_file_commands(suite, root, file_filter=None):
    """Expand one suite into per-file (label, cmd, cwd) triples (#651).

    Returns None when the suite's command is not expandable into
    per-file runs: the caller then falls back to the single-command
    path with the suite-level timeout only (#607 behaviour). Real
    commands expand as:
      python: one `unittest discover -s tests -p <file>` per test_*.py
      node-verify / tests-stubs: one `node --test <file>` per test file
      (the file argument keeps the form build_command produced:
      basenames for node-verify, full paths for tests-stubs).
    The expansion is derived from build_command's own result, so a
    stubbed or otherwise non-standard command is never expanded.
    """
    cmd = build_command(suite, root, file_filter)
    if cmd is None:
        return None
    cwd = suite_cwd(suite, root)
    if suite == "python":
        base = [sys.executable, "-m", "unittest", "discover", "-s",
                "tests"]
        if cmd == base:
            names = sorted(os.path.basename(p) for p in glob.glob(
                os.path.join(root, "tests", "test_*.py")))
            if not names:
                return None
        elif (len(cmd) == len(base) + 2 and cmd[:len(base)] == base
                and cmd[-2] == "-p"):
            names = [cmd[-1]]
        else:
            return None
        return [(name,
                 base + ["-p", name],
                 cwd) for name in names]
    if suite in ("node-verify", "tests-stubs"):
        if len(cmd) < 3 or cmd[:2] != ["node", "--test"]:
            return None
        expanded = []
        for arg in cmd[2:]:
            path = arg if os.path.isabs(arg) else os.path.join(cwd, arg)
            if not os.path.isfile(path):
                return None
            expanded.append((os.path.basename(path),
                             ["node", "--test", arg], cwd))
        if not expanded:
            return None
        return expanded
    return None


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


def resolve_file_timeout(suite, cli_value=None):
    """Resolve the per-file timeout in seconds for one suite (#651).

    Precedence: --file-timeout value > RUN_TESTS_FILE_TIMEOUT env var
    > per-suite default in DEFAULT_FILE_TIMEOUT_SECONDS. An unset or
    unparseable env var falls back to the suite default (with a stderr
    warning when unparseable).
    """
    if cli_value is not None:
        return cli_value
    raw = os.environ.get(FILE_TIMEOUT_ENV_VAR)
    if raw is None or raw.strip() == "":
        return DEFAULT_FILE_TIMEOUT_SECONDS[suite]
    try:
        return float(raw)
    except ValueError:
        print("run_tests: warning: %s=%r is not a number; using %s"
              % (FILE_TIMEOUT_ENV_VAR, raw,
                 DEFAULT_FILE_TIMEOUT_SECONDS[suite]),
              file=sys.stderr)
        return DEFAULT_FILE_TIMEOUT_SECONDS[suite]


def resolve_workers(cli_value=None):
    """Resolve the bounded-parallel worker count (#656).

    Precedence: --workers value > RUN_TESTS_WORKERS env var >
    DEFAULT_WORKERS (4). An unset or unparseable env var falls back
    to the default (with a stderr warning when unparseable); a value
    <= 0 likewise falls back to the default.
    """
    if cli_value is not None:
        if cli_value > 0:
            return cli_value
        print("run_tests: warning: --workers=%r is not positive; "
              "using %s" % (cli_value, DEFAULT_WORKERS), file=sys.stderr)
        return DEFAULT_WORKERS
    raw = os.environ.get(WORKERS_ENV_VAR)
    if raw is None or raw.strip() == "":
        return DEFAULT_WORKERS
    try:
        value = int(raw)
    except ValueError:
        print("run_tests: warning: %s=%r is not a number; using %s"
              % (WORKERS_ENV_VAR, raw, DEFAULT_WORKERS),
              file=sys.stderr)
        return DEFAULT_WORKERS
    if value <= 0:
        print("run_tests: warning: %s=%r is not positive; using %s"
              % (WORKERS_ENV_VAR, raw, DEFAULT_WORKERS),
              file=sys.stderr)
        return DEFAULT_WORKERS
    return value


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


def _last_output_lines(output, limit=LAST_OUTPUT_LINES):
    """Last `limit` lines of a timed-out file's output, for the summary.

    The 'run_tests: timed out after ...' trailer _run_command appends
    is not evidence from the test itself, so it is dropped; the
    remaining tail is what the hung file last printed.
    """
    lines = [ln for ln in (output or "").splitlines()
             if not ln.startswith("run_tests: timed out after")]
    return lines[-limit:]


def _is_no_tests_output(output):
    """True when unittest ran zero tests ('Ran 0 tests' + NO TESTS RAN).

    Some test_*.py files are live scripts, not test modules (e.g.
    test_385_integration_system.py): run alone they print 'Ran 0
    tests', contribute nothing, and exit 5, while the whole-suite run
    treats them as harmless. A zero-test file is not a failure: it
    contributes no counts and must not fail the suite.
    """
    runs = list(_UNIT_RAN.finditer(output or ""))
    return (bool(runs) and int(runs[-1].group(1)) == 0
            and "NO TESTS RAN" in (output or ""))


def _run_suite_per_file(suite, root, record, file_commands, timeout,
                        file_timeout, workers=None):
    """Run one suite file by file (#651) with bounded parallelism
    (#656); return (record, output).

    `timeout` is the #607 per-suite limit (None = no limit) and acts
    as the suite deadline: each file gets
    min(file timeout, suite time left). A file that times out is
    killed, listed in the record's timed_out_files (file name, timeout
    seconds, last output lines), contributes no counts, and does not
    fail the suite; the remaining files and later suites still run.
    Counts are summed over the files that finished; the suite exit
    code is the first non-zero per-file exit code, or 0. The combined
    output of all files is returned so run_all prints every file's
    output as before. When the suite deadline is exhausted between
    files, the old #607 behaviour applies: exit 124, note timeout,
    counts unknown (0); timed_out_files collected so far is kept.

    Bounded parallelism (#656): at most `workers` files run at once
    (default 4; --workers / RUN_TESTS_WORKERS; 1 means serial, as in
    #651). Files are dispatched in file order and each file's
    effective timeout is min(per-file timeout, suite time left when
    it starts); a file is not started once the deadline has passed.
    Results are still processed strictly in file order, so the
    combined output, the summed counts, the failed-test list, the
    first non-zero exit code and timed_out_files all come out exactly
    as in the serial run. A file that reports success but ran longer
    than its effective timeout (only possible when the runner does
    not honour its timeout) means real work ran past the suite
    deadline, so the suite is reported as timed out as well.
    """
    from datetime import timedelta
    per_file = resolve_file_timeout(suite, file_timeout)
    n_workers = resolve_workers(workers)
    deadline = None
    if timeout is not None:
        deadline = (datetime.now(timezone.utc)
                    + timedelta(seconds=timeout))
    parser = parse_unittest_output if suite == "python" \
        else parse_node_output
    totals = {"total": 0, "passed": 0, "failed": 0, "skipped": 0}
    failed_names = []
    timed_out_files = []
    outputs = []
    suite_code = 0
    suite_timed_out = False
    start = datetime.now(timezone.utc)

    def _run_one(index, label, cmd, cwd):
        """Run one file; return (index, code, output, elapsed,
        timed_out, effective, started).

        `started` is False when the suite deadline had already passed
        when this file's turn came: the file never ran. `effective`
        is the timeout this file was given.
        """
        if deadline is not None:
            remaining = (deadline
                         - datetime.now(timezone.utc)).total_seconds()
            if remaining <= 0:
                return (index, None, "", 0.0, False, 0.0, False)
            effective = min(per_file, remaining)
        else:
            effective = per_file
        code, output, elapsed, timed_out = _run_command(
            cmd, cwd, effective)
        return (index, code, output, elapsed, timed_out, effective,
                True)

    with ThreadPoolExecutor(max_workers=n_workers) as pool:
        futures = [pool.submit(_run_one, i, label, cmd, cwd)
                   for i, (label, cmd, cwd)
                   in enumerate(file_commands)]
        results = [f.result() for f in futures]
    for index, code, output, elapsed, timed_out, effective, started \
            in results:
        label = file_commands[index][0]
        if not started:
            suite_timed_out = True
            continue
        outputs.append(output)
        if timed_out:
            timed_out_files.append({
                "file": label,
                "timeout_seconds": round(effective, 3),
                "last_output_lines": _last_output_lines(output)})
            continue
        if elapsed > effective:
            # 成功返回却跑过了分到的超时：分到的超时已是 min(单文件
            # 超时, 套件剩余时间），跑过它意味着真实工作已越过整套
            # deadline（正常 _run_command 会按时杀进程，不会走到
            # 这里；只在桩不遵守超时时触发，如 #651 的 deadline
            # 测试）。按 #607 旧行为记整套超时。
            suite_timed_out = True
            continue
        counts = parser(output)
        if counts is None and _is_no_tests_output(output):
            # 无用例文件（如只含现网脚本的 test_385_integration_system.py）：
            # 计 0，不记 note、不影响套件退出码（整套跑时它同样无害）。
            continue
        if counts is None:
            record["note"] = (record.get("note", "") + " | "
                              if "note" in record else "") + (
                "unparseable output for %s; counts unknown" % label)
        else:
            for key in totals:
                totals[key] += counts[key]
            failed_names.extend(counts.get("failed_tests", []))
        if code != 0 and suite_code == 0:
            suite_code = code
    elapsed = (datetime.now(timezone.utc) - start).total_seconds()
    record["elapsed_seconds"] = round(elapsed, 3)
    if suite_timed_out:
        timeout_note = ("timeout after %s seconds (suite %s)"
                        % (_format_timeout(timeout), suite))
        record["note"] = ((record.get("note", "") + " | ")
                          if "note" in record else "") + timeout_note
        record["exit_code"] = TIMEOUT_EXIT_CODE
    else:
        record.update(totals)
        record["exit_code"] = suite_code
        if failed_names:
            record["failed_tests"] = failed_names
    if timed_out_files:
        record["timed_out_files"] = timed_out_files
    return record, "".join(outputs)


def _run_probe_suite(root, record, cmd, probe_timeout=None, runner=None):
    """Run the probe-console-live suite (#731); return (record, output).

    runner is None for the real run (subprocess with a hard timeout)
    or a stub runner(cmd, cwd) -> (code, output, elapsed) from tests
    (task #605 protocol; no timeout is enforced for a stub run).
    The probe script is checked for existence first: a missing script
    is an explicit failure (exit 2, note says the script is missing),
    never a silent skip and never a pass. The probe runs as one
    subprocess with a hard timeout (default 120 s, capped at 120):
    on timeout exit_code is 124 with a timeout note and unknown
    counts, and later suites still run. Probe exit codes map through
    unchanged: 0 = PASS, 1 = FAIL (over-limit pages), 2 = cannot run
    (live console unreachable, no browser, ...), with the reason on
    the probe's '无法执行：...' line copied into the note. On a
    parsed result the record also carries homepage_status, heights
    (reference-viewport tab heights), viewports (heights per
    viewport), screenshots (path per viewport), failures and
    probe_result (PASS/FAIL), so the summary line alone proves what
    the probe measured. When the probe exits 0 but its JSON result
    cannot be parsed, the suite fails explicitly (exit 2): a PASS
    without heights in the summary is not a pass.
    """
    effective_timeout = resolve_probe_timeout(probe_timeout)
    probe_path = os.path.join(root, PROBE_SCRIPT_REL)
    if not os.path.isfile(probe_path):
        record["exit_code"] = 2
        record["note"] = (record.get("note", "") + " | " if "note" in record
                          else "") + (
            "probe script missing: %s not found; suite failed "
            "explicitly, not skipped" % PROBE_SCRIPT_REL)
        return record, None
    if runner is None:
        code, output, elapsed, timed_out = _run_command(
            cmd, root, effective_timeout)
    else:
        code, output, elapsed = runner(cmd, root)
        timed_out = False
    record["elapsed_seconds"] = round(elapsed, 3)
    record["exit_code"] = code
    if timed_out:
        timeout_note = ("timeout after %s seconds (suite %s)"
                        % (_format_timeout(effective_timeout),
                           PROBE_SUITE))
        record["note"] = ((record.get("note", "") + " | ")
                          if "note" in record else "") + timeout_note
        return record, output
    parsed = parse_probe_output(output)
    if parsed is None:
        if code == 2:
            reason = next(
                (ln for ln in (output or "").splitlines()
                 if ln.startswith("无法执行：")),
                "probe exited 2 without a reason line")
            record["note"] = ((record.get("note", "") + " | ")
                              if "note" in record else "") + (
                "probe cannot run: %s" % reason[:300])
        else:
            record["note"] = ((record.get("note", "") + " | ")
                              if "note" in record else "") + (
                "unparseable probe output; heights unknown")
            if code == 0:
                record["exit_code"] = 2
        return record, output
    counts, heights, heights_map = probe_counts(parsed)
    record.update(counts)
    record["homepage_status"] = parsed.get("homepageStatus")
    record["heights"] = heights
    record["viewports"] = heights_map
    record["screenshots"] = {
        label: (vp.get("screenshot") or "")
        for label, vp in (parsed.get("viewports") or {}).items()}
    record["failures"] = parsed.get("failures") or []
    record["probe_result"] = parsed.get("result")
    return record, output


def run_suite(suite, root, file_filter=None, runner=run_command,
              timeout=None, file_timeout=None, workers=None,
              probe_timeout=None):
    """Run one suite and return its summary record (not yet written).

    timeout is the per-suite limit in seconds (None = no limit). When
    the default runner is used and the suite times out, the record's
    exit_code is TIMEOUT_EXIT_CODE (124) and its note says timeout with
    the suite name and the timeout seconds; counts stay 0 (unknown).
    Stub runners keep the two-argument runner(cmd, cwd) protocol from
    task #605 and are never passed a timeout.
    With the default runner and an expandable command, the suite runs
    file by file instead (#651), with bounded parallelism (#656): see
    _run_suite_per_file. A non-expandable command (e.g. a stubbed
    command in tests) keeps the single-command path above.
    file_timeout is the per-file limit (None = resolve from
    --file-timeout / RUN_TESTS_FILE_TIMEOUT / per-suite default);
    workers is the parallel worker count (None = resolve from
    --workers / RUN_TESTS_WORKERS / default 4).
    probe_timeout is the probe layer's total limit in seconds (#731;
    None = resolve from --probe-timeout / RUN_TESTS_PROBE_TIMEOUT /
    120 default, capped at 120); it only applies to the
    probe-console-live suite.
    """
    record = {"suite": suite, "total": 0, "passed": 0, "failed": 0,
              "skipped": 0, "elapsed_seconds": 0.0,
              "timestamp": datetime.now(timezone.utc).isoformat(
                  timespec="seconds").replace("+00:00", "Z"),
              "exit_code": 0}
    if file_filter:
        record["note"] = "subset run: file=%s" % file_filter
    if suite == PROBE_SUITE:
        cmd = build_command(suite, root, file_filter,
                            probe_timeout=probe_timeout)
    else:
        # probe_timeout 只用于探针层；其余三层保持旧调用签名，
        # 否则 build_command 的桩函数（超时测试用三参数 lambda）
        # 会因多余关键字参数报 TypeError（#731 回归，2026-12-09 19:49 轮修）。
        cmd = build_command(suite, root, file_filter)
    if cmd is None:
        record["exit_code"] = 2
        record["note"] = (record.get("note", "") + " | " if file_filter
                          else "") + "no matching test files; suite skipped"
        return record, None
    if suite == PROBE_SUITE:
        stub = None if runner is run_command else runner
        return _run_probe_suite(root, record, cmd, probe_timeout,
                                runner=stub)
    if runner is run_command:
        expanded = build_file_commands(suite, root, file_filter)
        if expanded is not None:
            return _run_suite_per_file(suite, root, record, expanded,
                                       timeout, file_timeout, workers)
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


def summary_title(record):
    """合跑汇总标题（任务 #733）：'通过/总数'，只读标题，不改计数口径。

    无超时文件时标题与总数一致，如 '552/552'；有超时文件时分母
    含超时文件数并注明排除数，如 '552/561（9 项超时未计入）'——
    超时文件不计入 total/passed（计数未知），但标题不得仍写
    '552/552' 假装全部跑完。分母 = total + 超时文件数。
    """
    total = record.get("total", 0)
    passed = record.get("passed", 0)
    excluded = len(record.get("timed_out_files") or [])
    if excluded:
        return "%d/%d（%d 项超时未计入）" % (
            passed, total + excluded, excluded)
    return "%d/%d" % (passed, total)


def run_all(selected, root, summary_path, file_filter=None,
            runner=run_command, timeout=None, file_timeout=None,
            workers=None, probe_timeout=None):
    """Run the selected suites in order; return the aggregate exit code.

    A failing suite never stops the later ones; every suite appends
    exactly one summary line. Aggregate exit code is 0 only when every
    suite exited 0 (a suite that could not start counts as failed).
    A timed-out suite counts as failed (exit_code 124) and the later
    suites still run. A suite with timed-out files but no failing file
    exits 0 (#651), so it does not fail the aggregate.
    probe_timeout is the probe layer's total limit in seconds (#731;
    None = resolve from --probe-timeout / RUN_TESTS_PROBE_TIMEOUT /
    120 default, capped at 120).
    """
    aggregate = 0
    for suite in selected:
        record, output = run_suite(suite, root, file_filter, runner,
                                   timeout, file_timeout, workers,
                                   probe_timeout=probe_timeout)
        record["title"] = summary_title(record)
        append_summary(summary_path, record)
        if output:
            sys.stdout.write(output)
            if not output.endswith("\n"):
                sys.stdout.write("\n")
        print("run_tests: %s" % json.dumps(record, ensure_ascii=False))
        if record["exit_code"] != 0:
            aggregate = 1
    return aggregate


# ---- 临时目录统一回收（任务 #827） ----
# 全部子进程的临时目录都落进本次运行的专用根目录；全套跑完整个删掉。
RUN_TMPDIR_PREFIX = "run-tests-"


def _make_run_tmpdir():
    """建本次运行的临时目录根（在系统临时目录下），返回绝对路径。"""
    return tempfile.mkdtemp(prefix=RUN_TMPDIR_PREFIX)


def _cleanup_run_tmpdir(path):
    """删本次运行的临时目录根；返回 True 表示已删干净。"""
    shutil.rmtree(path, ignore_errors=True)
    return not os.path.exists(path)


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Run the repo test suites and append one summary "
                    "line per suite to tests/run-summary.jsonl.")
    parser.add_argument("--only", nargs="+", choices=list(SUITES),
                        default=list(SUITES),
                        help="suites to run (default: all four)")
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
    parser.add_argument("--file-timeout", type=float, default=None,
                        metavar="SECONDS",
                        help="per-file timeout in seconds (default: "
                             "180 for node-verify, "
                             "%s for python, %s for tests-stubs; "
                             "or set the %s environment variable)"
                        % (DEFAULT_FILE_TIMEOUT_SECONDS["python"],
                           DEFAULT_FILE_TIMEOUT_SECONDS["tests-stubs"],
                           FILE_TIMEOUT_ENV_VAR))
    parser.add_argument("--workers", type=int, default=None,
                        metavar="N",
                        help="max test files running at once (default: "
                             "%s; or set the %s environment variable; "
                             "1 means serial, as in #651)"
                        % (DEFAULT_WORKERS, WORKERS_ENV_VAR))
    parser.add_argument("--probe-timeout", type=float, default=None,
                        metavar="SECONDS",
                        help="probe-console-live total timeout in seconds "
                             "(default: %s; or set the %s environment "
                             "variable; capped at %s, smaller values "
                             "allowed)"
                        % (PROBE_TIMEOUT_SECONDS, PROBE_TIMEOUT_ENV_VAR,
                           PROBE_TIMEOUT_SECONDS))
    args = parser.parse_args(argv)
    root = os.path.abspath(args.root)
    summary_path = (os.path.abspath(args.summary) if args.summary
                    else os.path.join(root, DEFAULT_SUMMARY))
    timeout = resolve_timeout(args.timeout)
    # 临时目录统一回收（任务 #827）：建专用根目录并把 TMPDIR 指向它，
    # 全部子进程的临时目录都落进该根目录；全套跑完（无论成败）整个删掉。
    # 回收失败只告警，不改汇总退出码（退出码只反映测试结果）。
    # 任务 #1003：临时目录先于预检建，缺失夹具物化进它的 fixtures/
    # 子目录，期望路径的临时链接跑完先删、再回收临时目录。
    run_tmpdir = _make_run_tmpdir()
    old_tmpdir = os.environ.get("TMPDIR")
    os.environ["TMPDIR"] = run_tmpdir
    print("run_tests: 临时目录根 %s（TMPDIR 定向；全套结束回收）"
          % run_tmpdir)
    fixture_report = {}
    try:
        # 夹具预检（任务 #648，#650 返工，#1003 Git 历史物化）：
        # 套件开始前先做；缺失夹具先从 Git 历史物化到临时目录，
        # 历史也找不到才报缺哪一个文件、哪一行引用它，套件不
        # 启动，退出码 2。输出区分现存／已物化／真缺失三类计数。
        problems = check_fixtures(
            root,
            materialize_dir=os.path.join(run_tmpdir, "fixtures"),
            report=fixture_report) + check_toplevel_exit(root)
        print(format_fixture_precheck_report(fixture_report))
        if problems:
            sys.stderr.write(format_fixture_problems(problems) + "\n")
            sys.stderr.write(
                "run_tests: 夹具预检失败：%d 个问题，套件未启动\n"
                % len(problems))
            return 2
        code = run_all(args.only, root, summary_path, args.file,
                       timeout=timeout, file_timeout=args.file_timeout,
                       workers=args.workers,
                       probe_timeout=args.probe_timeout)
    finally:
        removed = cleanup_materialized_fixtures(fixture_report)
        if fixture_report.get("links"):
            print("run_tests: 物化夹具临时链接已清理 %d/%d 处"
                  % (removed, len(fixture_report["links"])))
        if old_tmpdir is None:
            os.environ.pop("TMPDIR", None)
        else:
            os.environ["TMPDIR"] = old_tmpdir
        if _cleanup_run_tmpdir(run_tmpdir):
            print("run_tests: 临时目录根已回收：%s" % run_tmpdir)
        else:
            sys.stderr.write("run_tests: 警告：临时目录根未删干净：%s\n"
                             % run_tmpdir)
    return code


if __name__ == "__main__":
    sys.exit(main())
