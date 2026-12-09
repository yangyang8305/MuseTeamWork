# 任务 #733：合跑标题如实反映排除项

## 改法

逐文件跑只汇总已完成文件的计数，超时文件不计入 `total`/`passed`，
旧摘要行只看通过/总数会写成 `552/552`、把 9 个超时文件藏起来。
`run_all` 写摘要行前给每条记录加 `title` 字段（`summary_title`）：

- 无超时文件时标题与总数一致，如 `552/552`；
- 有超时文件时分母含超时文件数并注明排除数，如
  `552/561（9 项超时未计入）`，不得仍写 `552/552`。

标题只读，不改计数口径与套件行为：`total`/`passed`/`failed`/
`skipped` 仍只汇总已完成文件，超时文件仍记
`timed_out_files`、不计入失败、不影响套件与整轮退出码。
标题同时进摘要行（`tests/run-summary.jsonl`）与打印行
（`run_tests: {...}`）。

## 基线对照

取自中转共享区（`workspace_get_file` 取 `text` 字段再 base64
解码，核对 sha256 前缀一致后动手）：

| 文件 | 基线字节数 | 基线 sha256 | 交付字节数 | 交付 sha256 |
| --- | --- | --- | --- | --- |
| `run_tests.py` | 73951 | `1b5c2fd13827` | 75462 | `73784c129d5e` |
| `tests/test_run_tests_summary_title_733.py` | —（新增） | — | 7854 | `f85b00e147e1` |

完整 sha256 见交付文件清单（附后）。改动点：

- `run_tests.py`：新增 `summary_title(record)`；`run_all` 在
  `append_summary` 前写 `record["title"]`；模块 docstring 补
  `title` 字段与 #733 说明。其余计数口径、超时与预检逻辑未动。
- `tests/test_run_tests_summary_title_733.py`：新增 5 项测试（见下）。

## 测试结果

新测试 `tests/test_run_tests_summary_title_733.py`，共 5 项，全部通过
（`python3 -m unittest discover -s tests -p
'test_run_tests_summary_title_733.py'`，3.6 秒）：

| # | 测试 | 结果 |
| --- | --- | --- |
| 1 | `test_stubs_timeout_title_marks_excluded`：挂住的 `.mjs` 桩超时，标题 `1/2（1 项超时未计入）`，计数不变、整轮退出码 0 | 通过 |
| 2 | `test_python_timeout_title_marks_excluded`：挂住的 `.py` 桩超时，标题同样含排除数 | 通过 |
| 3 | `test_normal_title_matches_total`：正常全过时三套标题均为 `1/1`，无 `timed_out_files` | 通过 |
| 4 | `test_title_helper_examples`：`552/552`、`552/561（9 项超时未计入）`、`0/1（1 项超时未计入）` 拼法单测 | 通过 |
| 5 | `test_title_in_printed_line`：打印行 `run_tests: {...}` 里标题与摘要行一致 | 通过 |

回归与全套：

- #651 的 `test_run_tests_timeout_detection.py`（7 项）对新版
  `run_tests.py` 全过（临时目录复跑，未动旧测试）。
- 新测试入套件后用新版 `run_tests.py --only python` 跑全套：
  5/5 通过，摘要行标题 `5/5`，退出码 0。

## 验收对照

- [x] ① 人为造挂住的桩测试文件使之超时，合跑标题含排除数
      （tests-stubs 与 python 两层均为 `1/2（1 项超时未计入）`）。
- [x] ② 正常全过时标题与总数一致（三套均为 `1/1`）。
- [x] ③ 新测试不少于 3 项：共 5 项，独立跑过。
- [x] ④ 测试入套件并随全套跑过（`--only python` 5/5，标题 `5/5`）。
- [x] ⑤ 交付放共享区 `task-733/`（`run_tests.py`、
      `tests/test_*.py`、`README-733.md`），双路同 sha，回报写明
      字节数与 sha256 前缀。
- [x] 只动汇总标题相关处，不改计数口径与套件行为。

## 交付文件清单

共享区 `task-733/`（fleet-ws 与中转双路同 sha）：

| 共享区路径 | 字节数 | sha256 |
| --- | --- | --- |
| `task-733/run_tests.py` | 75462 | `73784c129d5e061962f2e92ac2f63cfd80b12b6474d162497e2faca09c0df324` |
| `task-733/tests/test_run_tests_summary_title_733.py` | 7854 | `f85b00e147e1da9e0cbb84a59243aa5e212b0c74bfbee82051f88481b4c507c4` |
| `task-733/README-733.md` | —（本文档） | 以交付时两路读回核对为准 |

部署说明：把 `run_tests.py` 放仓库根、测试放仓库 `tests/` 相应位置；
`tests/run-summary.jsonl` 不入库。
