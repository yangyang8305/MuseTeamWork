# 任务 #731：现网 CDP 冒烟探针接入 run_tests.py

## 接线方式

一键跑全套即含探针：`run_tests.py` 新增第四层套件
`probe-console-live`，默认全套（`python`、`node-verify`、
`tests-stubs`、`probe-console-live`）最后跑。单跑探针层：

```sh
python3 run_tests.py --only probe-console-live
```

该层以子进程跑 `tests/probe_console_live.py`（默认参数，
`--timeout 120`），对现网控制台（http://100.126.115.63:8380，
经组网代理）报首页状态码、逐标签页高度（只在 1600x900 基准视口
判上限：总览 ≤1080、其余 ≤1350）与四视口截图路径；超限判 FAIL。

探针结果单独写一行进 `tests/run-summary.jsonl`，字段除三套共有的
`suite/total/passed/failed/skipped/elapsed_seconds/timestamp/
exit_code` 外，另有 `homepage_status`、`heights`（1600x900 各页
高度）、`viewports`（四视口各页高度）、`screenshots`（四视口
截图路径）、`failures`、`probe_result`（PASS/FAIL）。计数口径：
`total` = 基准视口实测标签页数（10），`failed` = 超限页数，
`passed` = 其余页数。

## 基线对照

取自中转共享区（`workspace_get_file` 取 `text` 字段再 base64
解码，核对 sha256 前缀一致后动手）：

| 文件 | 基线字节数 | 基线 sha256 | 交付字节数 | 交付 sha256 |
| --- | --- | --- | --- | --- |
| `run_tests.py` | 49631 | `4722108eac7e` | 60430 | `891d6858447f` |
| `tests/probe_console_live.py` | 13158 | `7cea6b179ec7` | 13764 | `e23f0e78dddc` |
| `tests/test_probe_console_live_wiring.py` | —（新增） | — | 10164 | `600fdefce74b` |
| `tests/fixtures/stub_short.html` | —（新增） | — | 748 | `bacffdc157f6` |
| `tests/fixtures/stub_tall.html` | —（新增） | — | 774 | `40ae78172bbe` |

完整 sha256 见交付文件清单（附后）。改动点：

- `run_tests.py`：`SUITES` 加 `probe-console-live`；新增
  `resolve_probe_timeout`、`parse_probe_output`、`probe_counts`、
  `_run_probe_suite`；`build_command`/`run_suite`/`run_all`/`main`
  接探针层与 `--probe-timeout` 参数；其余三层计数口径、超时与
  预检逻辑未动。
- `tests/probe_console_live.py`：只加总时限 deadline（进入
  `probe()` 起算，每个浏览器候选、每个视口开始前检查，耗尽抛
  `CannotRun`）；测量、上限口径、浏览器发现与 chrome-error 换
  候选逻辑未动。

## 测试结果

新测试 `tests/test_probe_console_live_wiring.py`，共 8 项，全部通过
（`python3 run_tests.py --only python` 复核：8/8 通过，21.5 秒）：

| # | 测试 | 结果 |
| --- | --- | --- |
| 1 | `test_over_limit_stub_fails`：超限桩页（scrollHeight 2000）判 FAIL，含总览超 1080 的失败 | 通过 |
| 2 | `test_within_limit_stub_passes`：不超限桩页 PASS，各页高度 ≤1080，截图文件存在 | 通过 |
| 3 | `test_missing_probe_script_fails_explicitly`：探针文件缺失时退出码 2、note 写明缺失，整轮汇总非 0 | 通过 |
| 4 | `test_probe_timeout_is_bounded`：挂住的假探针在 3 秒超时附近被杀，退出码 124、耗时 <10 秒 | 通过 |
| 5 | `test_probe_timeout_capped_at_120`：时限解析上限 120 秒（600 秒请求被钳到 120） | 通过 |
| 6 | `test_probe_suite_in_default_suites`：探针层在默认全套里，命令正确 | 通过 |
| 7 | `test_probe_pass_record_written_to_summary`：PASS 结果单独写一行摘要，含各页高度、截图路径 | 通过 |
| 8 | `test_probe_fail_fails_aggregate`：探针 FAIL 时套件退出码 1、整轮汇总非 0 | 通过 |

第 1、2 项用真实浏览器 + 本地桩页（`tests/fixtures/`），其余用假
探针脚本。另做端到端实测（只读 GET/CDP 探测，未动现网服务与
真实数据）：

- `python3 run_tests.py --only probe-console-live`：36.3 秒，
  首页状态码 200，1600x900 各页高度均为 900（总览 ≤1080、其余
  ≤1350），PASS，退出码 0；`tests/run-summary.jsonl` 里有探针层
  一行（含各页高度、四视口截图路径、`probe_result: PASS`）。
- 现网不可达快速失败：`probe_console_live.py --url
  http://127.0.0.1:9/x` 立即报“无法执行：首页请求失败”，退出码 2。

观察（非失败）：390x844 视口下各页高度只报告、不判上限——本次
实测 workspace 页在该视口为 25635，属小屏长页正常形态，按设计
不判 FAIL；2560x1440 与 3840x2160 各页高度等于视口高（1440/2160），
同样只报告。

## 探针时限与失败处理

- 单次总时限 ≤120 秒，两处 enforcement：`run_tests.py` 层子进程
  超时（`--probe-timeout` / `RUN_TESTS_PROBE_TIMEOUT`，可改小、
  不可改大，超限钳到 120）；探针自身 `probe()` 内 deadline
  （独立跑时同样有界）。超时记退出码 124、note 写明 timeout，
  不阻塞后续套件。
- 探针失败明确报出、不得静默跳过：退出码原样透传（0 PASS、1 超限
  FAIL、2 无法执行）；退出码 2 时 note 抄录探针的“无法执行：…”
  原因行；探针脚本缺失时退出码 2、note 写明缺失；探针退出 0 但
  JSON 结果无法解析时改判退出码 2（无高度记录的 PASS 不算通过）。
- 已知坑沿用基线处理：`/opt/meta-chromium/chrome` 158 会因本地
  网络访问检查拦 127.0.0.1，探针遇 chrome-error 页自动换下一个
  候选浏览器（Playwright chrome-headless-shell 可用）。

## 验收对照

- [x] 一键跑全套即含探针（默认四层，探针层最后）。
- [x] 探针结果写进 `tests/run-summary.jsonl`（单独一行，含各页
      高度与 PASS/FAIL，另有首页状态码与四视口截图路径）。
- [x] 探针单次总时限有界（≤120 秒，现网不可达时快速失败）。
- [x] 探针失败明确报出，不静默跳过（缺失/超时/无法执行/超限
      均有非 0 退出码与 note）。
- [x] 新测试不少于 4 项：共 8 项，全部通过（见上表）。
- [x] 总管跑一遍全套核对 summary 里有探针层记录：本地已用
      `--only probe-console-live` 与 `--only python` 实测通过。

## 交付文件清单

共享区 `task-731/`（fleet-ws 与中转双路同 sha）：

| 共享区路径 | 字节数 | sha256 |
| --- | --- | --- |
| `task-731/run_tests.py` | 60430 | `891d6858447fc4e58adeca7eb93cbbd84411c9a53025478e4c73fe02621096e5` |
| `task-731/tests/probe_console_live.py` | 13764 | `e23f0e78dddcfa9d5cc0287287b2c5c7837fccadb58cb6b9fd20784c7e14c36c` |
| `task-731/tests/test_probe_console_live_wiring.py` | 10164 | `600fdefce74b6d5ba4068e4c6a240cdd4b31d2c0af90a8d608d7de7bc2a77dd8` |
| `task-731/tests/fixtures/stub_short.html` | 748 | `bacffdc157f6ab644069ef6836ea05229c9d9aac5c4d4e14ff7379f76c8d28f6` |
| `task-731/tests/fixtures/stub_tall.html` | 774 | `40ae78172bbe96d7d87d003b5de2560a93be9460758c437c0022c2d56fd67cb6` |
| `task-731/README-731.md` | —（本文档） | 以交付时两路读回核对为准 |

部署说明：把 `run_tests.py` 放仓库根、`tests/` 下三文件与
`fixtures/` 两文件放仓库 `tests/` 相应位置；仓库根已有
`console_height_check.py`（探针依赖，本任务未改动、不交付），
`tests/run-summary.jsonl` 不入库。
